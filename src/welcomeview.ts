/*
 * Notatki powitalne w oknie podglądu (przycisk „?” / F1). Nie zmienia folderu biblioteki:
 * notatki renderujemy z pamięci, linki [[…]] przechodzą między nimi w tym samym oknie.
 * „Otwórz jako folder” zostaje dla tych, którzy chcą je edytować.
 */
import { marked } from "marked";
import { t } from "./i18n";
import { welcomeSet } from "./welcome";
import { calloutColor } from "./livepreview";
import { addDialogClose } from "./dialogs";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const noteName = (file: string) => file.replace(/\.(md|markdown)$/i, "");

function assetUrl(name: string): string | null {
  const assets = welcomeSet().assets;
  const key = Object.keys(assets).find((k) => k.split("/").pop()!.toLowerCase() === name.toLowerCase());
  if (!key) return null;
  const a = assets[key];
  return typeof a === "string" ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(a)}` : a.url;
}

function render(md: string, notes: Record<string, string>): string {
  // kod odkładamy na bok, żeby przykłady składni nie zamieniły się w formatowanie
  const code: string[] = [];
  let src = md.replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => `IGGYCODE${code.push(m) - 1}Q`);
  src = src
    .replace(/!\[\[([^\[\]\n|]+)(?:\|(\d+))?\]\]/g, (all, ref: string, w?: string) => {
      const url = assetUrl(ref.trim());
      return url ? `<img src="${esc(url)}" alt="${esc(ref)}"${w ? ` width="${w}"` : ""}>` : all;
    })
    .replace(/\[\[([^\[\]\n]+?)\]\]/g, (_, inner: string) => {
      const [target, alias] = inner.split("|");
      const name = target.split("#")[0].trim();
      const label = esc((alias ?? target).trim());
      return `${name}.md` in notes ? `<a href="#" class="wv-link" data-note="${esc(name)}.md">${label}</a>` : label;
    })
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/==([^=\n]+)==/g, "<mark>$1</mark>")
    .replace(/(^|[\s(])#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gmu, '$1<span class="tag">#$2</span>')
    .replace(/IGGYCODE(\d+)Q/g, (_, i: string) => code[+i]);
  return marked.parse(src) as string;
}

function callouts(root: HTMLElement) {
  root.querySelectorAll("blockquote").forEach((bq) => {
    const p = bq.querySelector("p");
    const m = p && /^\[!(\w+)\][+-]?\s*([^\n]*)\n?/.exec(p.innerHTML);
    if (!p || !m) return;
    const type = m[1].toLowerCase();
    p.innerHTML = p.innerHTML.slice(m[0].length);
    if (!p.innerHTML.trim()) p.remove();
    bq.className = "callout";
    bq.dataset.callout = calloutColor(type);
    const title = document.createElement("div");
    title.className = "callout-title";
    title.textContent = m[2] || type[0].toUpperCase() + type.slice(1);
    bq.prepend(title);
  });
}

/** Okno z notatkami powitalnymi; `openFolder` przełącza bibliotekę na folder powitalny (do edycji). */
export function showWelcomeViewer(openFolder: () => void) {
  const { file: first, notes } = welcomeSet();
  const dlg = document.createElement("dialog");
  dlg.className = "wide welcome-view";
  dlg.innerHTML = `<h2>${esc(t("wv.title"))}</h2>
    <div class="wv-wrap"><nav class="wv-list"></nav><article class="wv-body"></article></div>
    <menu><button type="button" class="wv-folder"></button><button type="button" class="wv-close primary"></button></menu>`;
  document.body.append(dlg);
  addDialogClose(dlg);
  const list = dlg.querySelector<HTMLElement>(".wv-list")!, body = dlg.querySelector<HTMLElement>(".wv-body")!;
  const folderBtn = dlg.querySelector<HTMLButtonElement>(".wv-folder")!, closeBtn = dlg.querySelector<HTMLButtonElement>(".wv-close")!;
  folderBtn.textContent = t("wv.openFolder");
  folderBtn.title = t("wv.openFolderHint");
  closeBtn.textContent = t("common.close");

  const show = (file: string) => {
    body.innerHTML = render(notes[file], notes);
    callouts(body);
    body.scrollTop = 0;
    list.querySelectorAll("a").forEach((a) => a.classList.toggle("on", a.dataset.note === file));
  };
  for (const file of Object.keys(notes)) {
    const a = document.createElement("a");
    a.href = "#"; a.dataset.note = file; a.textContent = noteName(file);
    list.append(a);
  }
  dlg.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-note]");
    if (!a) return;
    e.preventDefault();
    show(a.dataset.note!);
  });
  closeBtn.onclick = () => dlg.close();
  folderBtn.onclick = () => { dlg.close(); openFolder(); };
  dlg.addEventListener("close", () => dlg.remove());
  show(first);
  dlg.showModal();
}
