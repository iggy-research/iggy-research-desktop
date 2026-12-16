import { t } from "./i18n";
import { readDir, readTextFile, writeTextFile, exists, mkdir } from "@tauri-apps/plugin-fs";
import { kindOf } from "./media";
import { parseFrontmatter, frontmatterTags } from "./frontmatter";

/** Notatka w katalogu (vault). `name` to nazwa pliku bez rozszerzenia, po niej działają linki [[ ]]. */
export interface Note { path: string; rel: string; name: string; }

const MD = /\.(md|markdown)$/i;
const SKIP = /^(\.|node_modules$)/; // ukryte katalogi (np. .git) i node_modules

export const LINK_RE = /\[\[([^\[\]\n]+?)\]\]/g;

/** "Notatka#Nagłówek|alias" -> "Notatka" */
export const linkTarget = (inner: string) => inner.split("|")[0].split("#")[0].trim();

const sep = (root: string) => (root.includes("\\") && !root.includes("/") ? "\\" : "/");
export const join = (root: string, ...parts: string[]) => [root.replace(/[\\/]+$/, ""), ...parts].join(sep(root));

// #tag i #zagnieżdżony/tag (jak w podglądzie na żywo); bez nagłówków („# Tytuł”) i bez kodu
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gmu;
export function tagsOf(text: string): string[] {
  const fm = parseFrontmatter(text);
  const clean = text.slice(fm.end).replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  return [...new Set([...frontmatterTags(fm), ...[...clean.matchAll(TAG_RE)].map((m) => m[2].replace(/\/+$/, "").toLowerCase())])].filter(Boolean);
}

export interface SearchHit { note: Note; snippet?: { before: string; match: string; after: string } }

export class Vault {
  root: string | null = null;
  notes: Note[] = [];
  /** Obrazy, wideo, audio i PDF-y w katalogu (name = nazwa z rozszerzeniem). */
  assets: Note[] = [];
  /** Wszystkie katalogi (także puste) jako ścieżki względne "a/b". */
  dirs: string[] = [];
  private contents = new Map<string, string>(); // path -> tekst (do linków zwrotnych)

  private scanning: Promise<void> | null = null;
  private rescan = false;

  /**
   * Skanuje katalog. Wywołania w trakcie trwającego skanu nie startują równoległego
   * (który dopisywałby notatki drugi raz), tylko zlecają jeden kolejny skan po nim.
   */
  scan(): Promise<void> {
    if (this.scanning) { this.rescan = true; return this.scanning; }
    this.scanning = (async () => {
      do {
        this.rescan = false;
        await this.scanOnce();
      } while (this.rescan);
    })().finally(() => { this.scanning = null; });
    return this.scanning;
  }

  private async scanOnce(): Promise<void> {
    const notes: Note[] = [], assets: Note[] = [], dirs: string[] = [];
    const contents = new Map<string, string>();
    const root = this.root;
    if (root) {
      const walk = async (dir: string, rel: string) => {
        let entries;
        try { entries = await readDir(dir); } catch { return; }
        for (const e of entries) {
          if (SKIP.test(e.name)) continue;
          const path = join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory) { dirs.push(r); await walk(path, r); }
          else if (MD.test(e.name)) notes.push({ path, rel: r, name: e.name.replace(MD, "") });
          else if (kindOf(e.name)) assets.push({ path, rel: r, name: e.name });
        }
      };
      await walk(root, "");
      notes.sort((a, b) => a.rel.localeCompare(b.rel, "pl"));
      await Promise.all(notes.map(async (n) => {
        try { contents.set(n.path, await readTextFile(n.path)); } catch { /* nieczytelny plik */ }
      }));
    }
    // podmieniamy całość naraz, więc lista nigdy nie jest w połowie zbudowana
    this.notes = notes;
    this.assets = assets;
    this.dirs = dirs;
    this.contents = contents;
  }

  /** Aktualizuje treść jednej notatki w indeksie bez pełnego skanowania. */
  updateContent(path: string, text: string) { if (this.contents.has(path)) this.contents.set(path, text); }

  resolve(target: string): Note | undefined {
    const t = target.toLowerCase();
    return this.notes.find((n) => n.name.toLowerCase() === t)
      ?? this.notes.find((n) => n.rel.toLowerCase().replace(MD, "") === t);
  }

  /** Załącznik po nazwie pliku ("kot.png") albo ścieżce względnej ("Załączniki/kot.png"). */
  resolveAsset(ref: string): Note | undefined {
    const t = ref.toLowerCase();
    return this.assets.find((a) => a.rel.toLowerCase() === t) ?? this.assets.find((a) => a.name.toLowerCase() === t);
  }

  /** Wszystkie tagi z liczbą notatek, od najczęstszych. */
  tags(): [string, number][] {
    const count = new Map<string, number>();
    for (const n of this.notes) for (const tag of tagsOf(this.contents.get(n.path) ?? "")) count.set(tag, (count.get(tag) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  /**
   * Wyszukiwanie: „#tag” = notatki z tagiem (także zagnieżdżonym #tag/pod),
   * w pozostałych przypadkach nazwa i ścieżka (najpierw) oraz treść, z fragmentem wokół trafienia.
   */
  search(query: string, limit = 200): SearchHit[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    if (q.startsWith("#") && q.length > 1 && !/\s/.test(q)) {
      const tag = q.slice(1).replace(/\/+$/, "");
      return this.notes.filter((n) => tagsOf(this.contents.get(n.path) ?? "").some((x) => x === tag || x.startsWith(tag + "/")))
        .slice(0, limit).map((note) => ({ note }));
    }
    const byName: SearchHit[] = [], byText: { hit: SearchHit; n: number }[] = [];
    for (const note of this.notes) {
      if (note.rel.toLowerCase().includes(q)) { byName.push({ note }); continue; }
      const text = this.contents.get(note.path) ?? "";
      const low = text.toLowerCase();
      const i = low.indexOf(q);
      if (i < 0) continue;
      let n = 0;
      for (let j = i; j >= 0 && n < 99; j = low.indexOf(q, j + q.length)) n++;
      const a = Math.max(0, i - 40), z = Math.min(text.length, i + q.length + 60);
      const flat = (x: string) => x.replace(/\s+/g, " ");
      byText.push({ n, hit: { note, snippet: {
        before: (a > 0 ? "…" : "") + flat(text.slice(a, i)).trimStart(),
        match: flat(text.slice(i, i + q.length)),
        after: flat(text.slice(i + q.length, z)).trimEnd() + (z < text.length ? "…" : ""),
      } } });
    }
    byText.sort((x, y) => y.n - x.n);
    return [...byName, ...byText.map((x) => x.hit)].slice(0, limit);
  }

  /** Treść notatki z indeksu (bez czytania z dysku). */
  textOf(path: string): string { return this.contents.get(path) ?? ""; }

  /**
   * Niepowiązane wzmianki: notatki, w których nazwa (albo alias) pada zwykłym tekstem, poza [[linkami]].
   * Jedna wzmianka na notatkę — pierwsza; `index` to pozycja w treści notatki.
   */
  unlinkedMentions(names: string[], exceptPath?: string | null): { note: Note; index: number; match: string; snippet: string }[] {
    const words = names.map((n) => n.trim()).filter((n) => n.length >= 3);
    if (!words.length) return [];
    const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(${words.map(esc).join("|")})(?![\\p{L}\\p{N}_])`, "giu");
    const out: { note: Note; index: number; match: string; snippet: string }[] = [];
    for (const n of this.notes) {
      if (n.path === exceptPath) continue;
      const text = this.contents.get(n.path) ?? "";
      const skip: [number, number][] = [[0, parseFrontmatter(text).end]];
      for (const m of text.matchAll(/!?\[\[[^\]\n]*\]\]|```[\s\S]*?```|`[^`\n]*`|\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/\S+/g)) skip.push([m.index!, m.index! + m[0].length]);
      for (const m of text.matchAll(re)) {
        const i = m.index!;
        if (skip.some(([a, z]) => i >= a && i < z)) continue;
        const a = text.lastIndexOf("\n", i) + 1, zRaw = text.indexOf("\n", i);
        out.push({ note: n, index: i, match: m[0], snippet: text.slice(a, zRaw < 0 ? undefined : zRaw).trim().slice(0, 160) });
        break;
      }
      if (out.length >= 30) break;
    }
    return out;
  }

  /** Notatki, które zawierają [[name]]. */
  backlinks(name: string, exceptPath?: string | null): { note: Note; snippet: string }[] {
    const t = name.toLowerCase(), out: { note: Note; snippet: string }[] = [];
    for (const n of this.notes) {
      if (n.path === exceptPath) continue;
      const text = this.contents.get(n.path) ?? "";
      for (const m of text.matchAll(LINK_RE)) {
        if (linkTarget(m[1]).toLowerCase() !== t) continue;
        const a = text.lastIndexOf("\n", m.index!) + 1;
        const zRaw = text.indexOf("\n", m.index!);
        out.push({ note: n, snippet: text.slice(a, zRaw < 0 ? undefined : zRaw).trim().slice(0, 160) });
        break;
      }
    }
    return out;
  }

  /** Tworzy notatkę "<root>/<name>.md" (z podkatalogami, jeśli nazwa zawiera "/"). */
  async create(name: string): Promise<Note> {
    if (!this.root) throw new Error(t("lib.pickFirst"));
    const parts = name.split("/").map((p) => p.trim().replace(/[\\:*?"<>|]/g, "-")).filter(Boolean);
    const file = parts.pop()! + ".md";
    const dir = parts.length ? join(this.root, ...parts) : this.root;
    if (parts.length) await mkdir(dir, { recursive: true });
    const path = join(dir, file);
    if (!(await exists(path))) await writeTextFile(path, `# ${file.replace(MD, "")}\n\n`);
    await this.scan();
    return this.notes.find((n) => n.path === path)!;
  }
}
