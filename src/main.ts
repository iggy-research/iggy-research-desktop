import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/700.css";
import "@fontsource/ibm-plex-mono/400-italic.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "katex/dist/katex.min.css";
import "./style.css";
import { marked } from "marked";
import { open, save, ask } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile, writeFile, copyFile, rename, exists, mkdir, readDir } from "@tauri-apps/plugin-fs";
import { load, Store } from "@tauri-apps/plugin-store";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createEditor, paragraphAt, Paragraph, FocusMode } from "./editor";
import { analyzeParagraph, splitFixes, TextFix, sessionTool, parseCandidates, nudgeQuestion, summarizeNote, suggestLinks, findCliches, readDraft, devilsAdvocate, pastSelf, parseCliches, textTool, socraticTurn, ChatMessage, notesTool, conversationTool, voiceToBullets, AiSettings, DEFAULT_SETTINGS, migrateSettings, missingConfig, setIggyAccount, setOnIggyUsage, refreshIggyUsage, autoAiAllowed, viaIggy, IggyUsage, iggyUsage, modelFor, setOnModelUsed, Task, TASK_LIST, taskLabel, defaultPrompt, isDefaultPrompt, analyzePrompt } from "./ai";
import { t, setUiLang, applyI18n, uiLang, UI_LANGS } from "./i18n";
import { addDialogClose } from "./dialogs";
import { showWelcomeViewer } from "./welcomeview";
import { initUpdater, checkForUpdate, autoUpdateEnabled, setAutoUpdate, initUpdateMenu, refreshUpdateTexts } from "./updater";
import { detectLanguage, DOC_LANGS } from "./lang";
import { Sync } from "./sync";
import { PlanRequiredError } from "./plan";
import { clicheField, setCliches, locate } from "./cliches";
import { relatedNotes, distantNotes } from "./related";
import { listSnapshots, readSnapshot, snapshot } from "./history";
import { invoke } from "@tauri-apps/api/core";
import { stat } from "@tauri-apps/plugin-fs";
import * as pub from "./publish";
import * as rss from "./rss";
import { openUrl } from "@tauri-apps/plugin-opener";
import { onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { Telemetry } from "./telemetry";
import { Recorder } from "./audio";
import { Vault, Note, LINK_RE, linkTarget, join as joinPath } from "./vault";
import { wikilinks, refreshLinks } from "./wikilinks";
import { calloutColor, footnotes, CODE_RE } from "./livepreview";
import { renderMath } from "./blocks";
import { welcomeSet, LEGACY_PL, LEGACY_PL_ASSETS } from "./welcome";
import { Appearance, DEFAULT_APPEARANCE, BODY_FONTS, HEADING_FONTS, applyAppearance, fillSelect } from "./appearance";
import { documentDir, homeDir } from "@tauri-apps/api/path";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { EditorView } from "@codemirror/view";
import { Transaction, EditorState, Prec } from "@codemirror/state";
import { parseFrontmatter, stripFrontmatter } from "./frontmatter";
import { openSearchPanel } from "@codemirror/search";
import { pickPrompt, Purpose, isExercise, isTherapy, EXERCISE_MINUTES, exerciseTemplate, firstPrompt, stepPrompt, hasSteps } from "./prompts";
import { loadCatalog, modelInfo, formatPrice, CatalogCache } from "./models";
import { createModelPicker } from "./modelpicker";
import { setMediaResolver, embedHtml, kindOf, parseEmbed, mediaUrl } from "./media";
import { appStore, initAppStore, rememberDir, reopenDir, restore as restorePurchases, showPlanDialog } from "./appstore";

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

let store: Store;
let settings: AiSettings = { ...DEFAULT_SETTINGS };
let appearance: Appearance = { ...DEFAULT_APPEARANCE };
let autosave = true;
let filePath: string | null = null;
let draftName = "dokument.md"; // nazwa dla jeszcze niezapisanego pliku
let dirty = false;
let favorites = new Set<string>(); // ścieżki ulubionych plików
let langPrefs = { ui: "auto", doc: "auto" }; // język interfejsu i dokumentu ("auto" = system / wykrywanie)
let detectedLang: string | null = null;
const docLang = () => (langPrefs.doc === "auto" ? detectedLang : langPrefs.doc);
let modelFavorites = new Set<string>(); // klucze ulubionych modeli
let modelRecent: string[] = []; // ostatnio używane modele, najnowszy pierwszy
const vault = new Vault();
const ui = { library: false, live: true, focus: "off" as FocusMode, typewriter: false, preview: false, ai: true, dark: matchMedia("(prefers-color-scheme: dark)").matches };

// ---------- AI ----------
// AI w planie Iggy Research: bez własnego klucza zapytania idą przez serwer konta (z limitem planu)
setIggyAccount(() => sync.account && { server: sync.account.server, token: sync.account.token });
setOnIggyUsage(showIggyUsage);

function showIggyUsage(u: IggyUsage | null) {
  const el = $("#ai-quota");
  el.hidden = !u || !u.enabled || !viaIggy(settings, "analyze");
  if (el.hidden || !u) return;
  el.textContent = u.kind === "requests" ? t("ai.quotaFree", { used: u.used ?? 0, limit: u.limit ?? 0 }) : t("ai.quotaPaid", { percent: u.percent });
  el.title = u.kind === "requests" ? t("ai.quotaFreeHint", { limit: u.limit ?? 0 }) : t("ai.quotaPaidHint");
  el.classList.toggle("full", !u.allowed);
}

const analyzed = new Map<string, string>(); // tekst akapitu -> wynik
let timer: number | undefined;
let lastPara: Paragraph | null = null;

function scheduleAnalysis(p: Paragraph | null, immediate = false) {
  clearTimeout(timer);
  if (!p || !settings.autoAnalyze || !ui.ai || session) return; // w sesji pisania AI milczy
  if (!autoAiAllowed(settings, "analyze")) return; // plan Free: tylko ręcznie (przycisk „Analizuj”)
  timer = window.setTimeout(() => runAnalysis(p), immediate ? 0 : settings.debounceMs);
}

/** Wynik dla akapitu, który różni się od już przeanalizowanego najwyżej kilkoma słowami (literówka, przecinek). */
function nearlyAnalyzed(text: string): string | undefined {
  const a = text.split(/\s+/);
  for (const [prev, result] of analyzed) {
    const b = prev.split(/\s+/);
    if (Math.abs(a.length - b.length) > 3) continue;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    if (Math.max(a.length, b.length) - i - j <= 3) return result;
  }
}

let analyzing = ""; // akapit, którego analiza właśnie trwa — nie wysyłamy go drugi raz
/** Wynik analizy: tekst + przyciski poprawek mechanicznych (po zakończeniu odpowiedzi). */
const appliedFixes = new Set<string>(); // poprawki już wstawione do tekstu — nie pokazujemy ich drugi raz
const fixKey = (f: TextFix) => `${f.from}\u0000${f.to}`;
function showAnalysis(text: string, raw: string, final = true) {
  const cur = $("#ai-current");
  const parsed = splitFixes(raw);
  cur.innerHTML = renderAi(parsed.md);
  if (!final) return;
  // Poprawki już wstawione: ich uwagi w analizie przekreślamy z ✓, żeby nie wisiały jak aktualne błędy
  const done = parsed.fixes.filter((f) => appliedFixes.has(fixKey(f)));
  if (done.length) {
    cur.querySelectorAll("li").forEach((li) => {
      const q = /[„"“]([^”"]+)[”"]/.exec(li.textContent ?? "")?.[1]?.trim();
      if (q && done.some((f) => q.includes(f.from) || f.from.includes(q))) li.classList.add("ai-fixed");
    });
    const note = document.createElement("p");
    note.className = "ai-fixed-note";
    note.textContent = t("ai.fixedNote", { n: done.length });
    cur.prepend(note);
  }
  // tylko poprawki, które jeszcze nie weszły i których fragment wciąż jest w akapicie
  const fixes = parsed.fixes.filter((f) => !appliedFixes.has(fixKey(f)) && text.includes(f.from));
  if (!fixes.length) return;
  const state = { text }; // bieżąca treść akapitu — zmienia się po każdej poprawce
  const redraw = () => showAnalysis(state.text, raw);
  const box = document.createElement("div");
  box.className = "ai-fixes";
  const head = document.createElement("p");
  head.textContent = t("ai.fixesTitle");
  const list = document.createElement("ul");
  for (const f of fixes) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "ai-fix";
    b.title = t("ai.fixOne");
    b.innerHTML = `<del>${escapeHtml(f.from)}</del> → <ins>${escapeHtml(f.to)}</ins>`;
    b.onclick = () => { applyFixes(state, [f], raw); redraw(); };
    li.append(b);
    list.append(li);
  }
  const all = document.createElement("button");
  all.className = "primary";
  all.textContent = t("ai.fixAll", { n: fixes.length });
  all.onclick = () => { applyFixes(state, fixes, raw); redraw(); };
  box.append(head, list, all);
  cur.append(box);
}

/** Wstawia poprawki do akapitu jedną transakcją (⌘Z cofa całość). false = akapit zmienił się od analizy. */
function applyFixes(state: { text: string }, fixes: TextFix[], raw: string): boolean {
  const status = $("#ai-status");
  const start = editor.getContent().indexOf(state.text);
  if (start < 0) { status.textContent = t("ai.fixStale"); return false; }
  const edits: { at: number; from: string; to: string }[] = [];
  for (const f of fixes) {
    const at = state.text.indexOf(f.from);
    if (at >= 0) edits.push({ at, from: f.from, to: f.to });
  }
  for (const f of fixes) appliedFixes.add(fixKey(f));
  edits.sort((a, b) => a.at - b.at);
  const ok = edits.filter((e, i) => i === 0 || e.at >= edits[i - 1].at + edits[i - 1].from.length); // bez nakładania się
  if (!ok.length) { status.textContent = t("ai.fixStale"); return false; }
  editor.view.dispatch({ changes: ok.map((e) => ({ from: start + e.at, to: start + e.at + e.from.length, insert: e.to })) });
  let next = state.text;
  for (const e of [...ok].reverse()) next = next.slice(0, e.at) + e.to + next.slice(e.at + e.from.length);
  state.text = next;
  analyzed.set(next.trim(), raw); // poprawiony akapit nie idzie ponownie do AI
  status.textContent = "";
  return true;
}

async function runAnalysis(p: Paragraph, manual = false) {
  const text = p.text.trim();
  if (text === analyzing) return;
  const cur = $("#ai-current"), status = $("#ai-status");
  if (text.length < 40 || /^(#|```|\|)/.test(text)) { // pomijamy nagłówki, kod, tabele, krótkie
    if (manual) { cur.classList.remove("ai-empty"); cur.textContent = t("ai.paraTooShort"); }
    return;
  }
  // „Analizuj” kliknięte ręcznie: podobny (nie identyczny) akapit sprawdzamy od nowa
  const cached = analyzed.get(text) ?? (manual ? undefined : nearlyAnalyzed(text));
  if (cached) { $("#ai-title").textContent = taskLabel("analyze"); showAnalysis(text, cached); return; }
  const missing = missingConfig(settings, "analyze");
  if (missing) { cur.textContent = missing; return; }
  $("#ai-title").textContent = taskLabel("analyze");
  status.textContent = `${t("ai.analyzing")} · ${modelInfo(modelFor(settings, "analyze")).name}`;
  cur.classList.remove("ai-empty");
  try {
    const doc = editor.getContent();
    // kontekst: tekst wokół akapitu zamiast początku notatki — mniej tokenów, trafniejszy
    const context = doc.slice(Math.max(0, p.from - 3000), Math.min(doc.length, p.to + 1000));
    analyzing = text;
    const result = await analyzeParagraph(settings, docLang(), text, context, (partial) => showAnalysis(text, partial, false));
    analyzed.set(text, result);
    telemetry.track("ai.analyze");
    showAnalysis(text, result);
    pushHistory(text, splitFixes(result).md);
    status.textContent = "";
  } catch (e: any) {
    if (e?.name === "AbortError") return;
    status.textContent = t("ai.error");
    cur.textContent = String(e?.message ?? e);
  } finally {
    if (analyzing === text) analyzing = "";
  }
}

/** Podsumowanie albo sugestie linków dla całej notatki — na żądanie, nie w trakcie pisania. */
async function runNoteTask(task: Exclude<Task, "analyze">) {
  ui.ai = true; apply();
  const cur = $("#ai-current"), status = $("#ai-status");
  const doc = editor.getContent().trim();
  $("#ai-title").textContent = taskLabel(task);
  cur.classList.remove("ai-empty");
  if (doc.length < 40) { cur.textContent = t("ai.tooShort"); return; }
  const missing = missingConfig(settings, task);
  if (missing) { cur.textContent = missing; return; }
  if (task === "links" && !vault.notes.length) { cur.textContent = t("ai.needLibrary"); return; }
  status.textContent = `${t(task === "summary" ? "ai.summarizing" : "ai.linking")} · ${modelInfo(modelFor(settings, task)).name}`;
  cur.textContent = "";
  const onToken = (partial: string) => { cur.innerHTML = renderAi(partial); };
  try {
    const result = task === "summary"
      ? await summarizeNote(settings, docLang(), doc, onToken)
      : await suggestLinks(settings, docLang(), doc, currentNoteName(), vault.notes.map((n) => n.name), onToken);
    pushHistory(`${taskLabel(task)}: ${currentNoteName()}`, result);
    telemetry.track(task === "summary" ? "ai.summary" : "ai.links");
    status.textContent = "";
  } catch (e: any) {
    if (e?.name === "AbortError") return;
    status.textContent = t("ai.error");
    cur.textContent = String(e?.message ?? e);
  }
}
const currentNoteName = () => (filePath ?? draftName).split(/[\\/]/).pop()!.replace(/\.(md|markdown)$/i, "");

/** Markdown z odpowiedzi AI; [[Notatka]] staje się klikalnym linkiem. */
function renderAi(md: string): string {
  return (marked.parse(md) as string).replace(/\[\[([^\[\]<>\n]+?)\]\]/g, (_, inner) =>
    `<a class="ai-link" data-link="${inner.replace(/"/g, "&quot;")}">${inner.split("|").pop()}</a>`);
}
$("#ai-analyze").onclick = () => {
  ui.ai = true; apply();
  const p = paragraphAt(editor.view.state.doc, editor.view.state.selection.main.head);
  if (!p) { const cur = $("#ai-current"); cur.classList.remove("ai-empty"); cur.textContent = t("ai.noParagraph"); return; }
  clearTimeout(timer);
  void runAnalysis(p, true);
};
$("#ai-summary").onclick = () => runNoteTask("summary");
$("#ai-links").onclick = () => runNoteTask("links");
$("#ai-read").onclick = () => runRead();
$("#ai-cliche").onclick = () => runCliches();
$("#ai-devil").onclick = () => runDevil();
$("#ai-past").onclick = () => runPast();
const moreMenu = $("#ai-more-menu");
$("#ai-more").onclick = (e) => { e.stopPropagation(); moreMenu.hidden = !moreMenu.hidden; };
document.addEventListener("click", () => { moreMenu.hidden = true; });
moreMenu.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((b) => (b.onclick = () => {
  moreMenu.hidden = true;
  if (b.dataset.tool === "socratic") runSocratic();
  else if (b.dataset.tool === "conversation") runConversation();
  else if (b.dataset.tool === "voice") runVoice();
  else if (b.dataset.tool === "connections" || b.dataset.tool === "resurface") runNotesTool(b.dataset.tool);
  else if (b.dataset.tool === "session") openSessionDialog();
  else if (b.dataset.tool === "center" || b.dataset.tool === "outline" || b.dataset.tool === "atomize") runSessionTool(b.dataset.tool);
  else runTool(b.dataset.tool as Parameters<typeof runTool>[0]);
}));

/** Notatka głosowa: nagrywasz myśli, AI spisuje je jako luźne punkty (bez prozy); wstawiasz do notatki. */
function runVoice() {
  return runTask("voice", "ai.working", async (cur) => {
    const rec = new Recorder();
    try { await rec.start(); }
    catch (e: any) { cur.textContent = t("ai.voiceMic", { err: e?.message ?? e }); return null; }
    cur.innerHTML = `<p class="voice-rec"><span class="rec-dot"></span> ${escapeHtml(t("ai.voiceRecording"))} <span class="rec-time">0:00</span></p>
      <div class="dialog-actions"><button type="button" class="primary voice-stop">${escapeHtml(t("ai.voiceStop"))}</button>
      <button type="button" class="voice-cancel">${escapeHtml(t("set.cancel"))}</button></div>`;
    const timeEl = cur.querySelector<HTMLElement>(".rec-time")!;
    const tick = window.setInterval(() => {
      const s = Math.floor((Date.now() - rec.started) / 1000);
      timeEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (s >= 600) cur.querySelector<HTMLButtonElement>(".voice-stop")?.click(); // maks. 10 minut
    }, 500);
    const action = await new Promise<"stop" | "cancel">((ok) => {
      cur.querySelector<HTMLButtonElement>(".voice-stop")!.onclick = () => ok("stop");
      cur.querySelector<HTMLButtonElement>(".voice-cancel")!.onclick = () => ok("cancel");
    });
    clearInterval(tick);
    if (action === "cancel") { rec.cancel(); cur.textContent = ""; return null; }
    cur.textContent = t("ai.voiceProcessing");
    const wav = await rec.stop();
    const result = await voiceToBullets(settings, docLang(), wav, (partial) => { cur.innerHTML = renderAi(partial); });
    const insert = document.createElement("button");
    insert.type = "button"; insert.textContent = t("ai.voiceInsert");
    insert.onclick = () => {
      const pos = editor.view.state.selection.main.head;
      const text = `\n${result.trim()}\n`;
      editor.view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length } });
      editor.view.focus();
      insert.remove();
    };
    cur.append(insert);
    return result;
  }, true);
}

/** Rozmowa: odpowiedzi czytelników na opublikowany wpis z tej notatki → wątki i pytania; zapis jako notatka. */
function runConversation() {
  return runTask("conversation", "ai.working", async (cur) => {
    const acc = sync.account;
    if (!acc) { cur.textContent = t("pub.needLogin"); return null; }
    if (!filePath) { cur.textContent = t("pub.needSaved"); return null; }
    const rel = historyTarget(filePath).rel;
    const res = await fetch(`${acc.server}/api/replies?source=${encodeURIComponent(rel)}`, { headers: { Authorization: `Token ${acc.token}` } });
    if (!res.ok) throw new Error(`${res.status}`);
    const replies: { name: string; text: string; created_at: string }[] = await res.json();
    if (!replies.length) { cur.textContent = t("ai.conversationNone"); return null; }
    const head = `<p class="hint">${escapeHtml(t("ai.conversationCount", { n: replies.length }))}</p>`;
    const result = await conversationTool(settings, docLang(), editor.getContent(), replies, (partial) => { cur.innerHTML = head + renderAi(partial); });
    const save = document.createElement("button");
    save.type = "button"; save.textContent = t("ai.socraticSave");
    save.onclick = async () => {
      const source = currentNoteName(), stamp = new Date().toISOString().slice(0, 10);
      const quotes = replies.map((r) => `> ${r.text.replace(/\n/g, "\n> ")}\n> — ${r.name || t("ai.conversationAnon")}`).join("\n\n");
      await leaveCurrent();
      const note = await vault.create(`${t("ai.socraticFolder")}/${t("task.conversation")} — ${source} ${stamp}`);
      await writeTextFile(note.path, `# ${t("task.conversation")}: ${source}\n\n${t("ai.conversationFrom")} [[${source}]]\n\n${result}\n\n## ${t("ai.conversationReplies")}\n\n${quotes}\n`);
      await refreshVault();
      await openPath(note.path, true);
    };
    cur.append(save);
    return result;
  });
}

/** Nieoczywiste połączenia (notatki z innych dziedzin) i wskrzeszanie (notatki nieruszane od 60+ dni). */
function runNotesTool(task: "connections" | "resurface") {
  return runTask(task, "ai.working", async (cur) => {
    if (!vault.notes.length) { cur.textContent = t("ai.needLibrary"); return null; }
    const doc = editor.getContent();
    const others = vault.notes.filter((n) => n.path !== filePath).map((n) => ({ name: n.name, path: n.path, text: vault.textOf(n.path) }));
    let picked: { name: string; excerpt: string; note?: string }[];
    if (task === "connections") {
      picked = distantNotes(doc, others);
    } else {
      const cutoff = Date.now() - 60 * 24 * 3600 * 1000, old: typeof others = [], when = new Map<string, Date>();
      for (const n of others) {
        const m = (await stat(n.path).catch(() => null))?.mtime;
        if (m && m.getTime() < cutoff) { old.push(n); when.set(n.path, m); }
      }
      picked = relatedNotes(doc, old, { top: 6, chars: 1200 }).map((r) => ({ ...r, note: when.get(r.path)!.toLocaleDateString(uiLang()) }));
    }
    if (!picked.length) { cur.textContent = t(task === "connections" ? "ai.connectionsNone" : "ai.resurfaceNone"); return null; }
    const head = `<p class="hint">${escapeHtml(t("ai.pastCompared", { names: picked.map((r) => r.name).slice(0, 12).join(", ") + (picked.length > 12 ? "…" : "") }))}</p>`;
    cur.innerHTML = head;
    return notesTool(settings, task, docLang(), doc, currentNoteName(), picked, (partial) => { cur.innerHTML = head + renderAi(partial); });
  });
}

/**
 * Dialog sokratejski: AI zadaje jedno pytanie naraz, autor odpowiada w panelu.
 * Zakończony dialog zapisuje się jako notatka „Dialogi/…” z linkiem do notatki źródłowej.
 */
function runSocratic() {
  const sourceName = currentNoteName();
  const doc = editor.getContent();
  const turns: ChatMessage[] = [];
  return runTask("socratic", "ai.working", async (cur) => {
    cur.innerHTML = `<div class="dialog-log"></div>
      <textarea class="dialog-input" rows="3" placeholder="${escapeHtml(t("ai.socraticPh"))}"></textarea>
      <div class="dialog-actions"><button type="button" class="primary dialog-send">${escapeHtml(t("ai.socraticSend"))}</button>
      <button type="button" class="dialog-save">${escapeHtml(t("ai.socraticSave"))}</button></div>`;
    const log = cur.querySelector<HTMLElement>(".dialog-log")!, input = cur.querySelector<HTMLTextAreaElement>(".dialog-input")!;
    const sendBtn = cur.querySelector<HTMLButtonElement>(".dialog-send")!, saveBtn = cur.querySelector<HTMLButtonElement>(".dialog-save")!;
    const bubble = (role: "user" | "assistant", text: string) => {
      const d = document.createElement("div");
      d.className = `dialog-turn ${role}`;
      d.innerHTML = role === "assistant" ? renderAi(text) : escapeHtml(text).replace(/\n/g, "<br>");
      log.append(d);
      d.scrollIntoView({ block: "end" });
      return d;
    };
    const ask = async () => {
      const live = bubble("assistant", "…");
      sendBtn.disabled = true;
      try {
        const q = await socraticTurn(settings, docLang(), doc, turns, (partial) => { live.innerHTML = renderAi(partial); });
        turns.push({ role: "assistant", content: q });
      } catch (e: any) { if (e?.name !== "AbortError") live.textContent = String(e?.message ?? e); }
      finally { sendBtn.disabled = false; input.focus(); }
    };
    sendBtn.onclick = async () => {
      const a = input.value.trim();
      if (!a) return;
      input.value = "";
      bubble("user", a);
      turns.push({ role: "user", content: a });
      await ask();
    };
    input.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendBtn.click(); } };
    saveBtn.onclick = async () => {
      if (!turns.length) return;
      if (!vault.root) { await pickRoot(); if (!vault.root) return; }
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "-");
      const body = turns.map((m) => `**${m.role === "assistant" ? t("ai.socraticQ") : t("ai.socraticA")}:** ${String(m.content).trim()}`).join("\n\n");
      await leaveCurrent();
      const note = await vault.create(`${t("ai.socraticFolder")}/${t("task.socratic")} — ${sourceName} ${stamp}`);
      await writeTextFile(note.path, `# ${t("task.socratic")}: ${sourceName}\n\n${t("ai.socraticFrom")} [[${sourceName}]]\n\n${body}\n`);
      await refreshVault();
      await openPath(note.path, true);
    };
    await ask();
    return null;
  });
}

/** Wspólny przebieg zadania AI na żądanie: tytuł, status z nazwą modelu, błędy, historia. */
async function runTask(task: Task, statusKey: Parameters<typeof t>[0], body: (cur: HTMLElement) => Promise<string | null>, allowShort = false) {
  ui.ai = true; apply();
  const cur = $("#ai-current"), status = $("#ai-status");
  $("#ai-title").textContent = taskLabel(task);
  cur.classList.remove("ai-empty");
  if (!allowShort && editor.getContent().trim().length < 40) { cur.textContent = t("ai.tooShort"); return; }
  const missing = missingConfig(settings, task);
  if (missing) { cur.textContent = missing; return; }
  status.textContent = `${t(statusKey)} · ${modelInfo(modelFor(settings, task)).name}`;
  cur.textContent = "";
  try {
    const result = await body(cur);
    if (result !== null) pushHistory(`${taskLabel(task)}: ${currentNoteName()}`, result);
    telemetry.track(`ai.${task}` as Parameters<typeof telemetry.track>[0]);
    status.textContent = "";
  } catch (e: any) {
    if (e?.name === "AbortError") return;
    status.textContent = t("ai.error");
    cur.textContent = String(e?.message ?? e);
  }
}

/** Wykrywacz banału: lista zdań z powodem + podkreślenia w edytorze. AI niczego nie poprawia. */
function runCliches() {
  return runTask("cliche", "ai.cliching", async (cur) => {
    const doc = editor.getContent();
    const raw = await findCliches(settings, docLang(), doc, () => {});
    const items = parseCliches(raw);
    if (!items) { cur.textContent = t("ai.clicheBad"); return null; }
    return showQuotes(cur, doc, items, "cm-cliche", "ai.clicheFound", "ai.clicheNone");
  });
}

/** „Przeczytaj mój szkic”: kilka komentarzy do całości, widocznych w tekście pod akapitami. AI niczego nie pisze za autora. */
function runRead() {
  return runTask("read", "ai.reading", async (cur) => {
    const doc = editor.getContent(), path = filePath;
    const raw = await readDraft(settings, docLang(), stripFrontmatter(doc), currentNoteName());
    const items = parseCliches(raw)?.slice(0, 5);
    if (!items) { cur.textContent = t("ai.clicheBad"); return null; }
    if (filePath !== path) return items.map((c) => `- „${c.quote}” — ${c.why}`).join("\n"); // w międzyczasie otwarto inną notatkę
    return showQuotes(cur, editor.getContent(), items.map((c) => ({ ...c, author: t("ai.noteAuthor") })), "cm-draft", "ai.readFound", "ai.readNone");
  });
}

/** Lista cytatów z powodem + podkreślenia w edytorze (banały, czytelnik-amator). */
function showQuotes(cur: HTMLElement, doc: string, items: { quote: string; why: string; author?: string }[], cls: string,
  foundKey: Parameters<typeof t>[0], noneKey: Parameters<typeof t>[0]): string {
  {
    // komentarz bez cytatu dotyczy całości: pokazujemy go pod tekstem
    const whole = { from: doc.length, to: doc.length };
    const found = items.map((c) => ({ ...c, at: c.quote ? locate(doc, c.quote) : whole }));
    editor.view.dispatch({ effects: setCliches.of(found.filter((c) => c.at).map((c) => ({ ...c.at!, why: c.why, cls, note: c.author ? { author: c.author, close: t("ai.noteClose") } : undefined }))) });
    if (!found.length) { cur.textContent = t(noneKey); return t(noneKey); }
    cur.innerHTML = `<p>${escapeHtml(t(foundKey, { n: found.length }))}</p><ol class="cliche-list">${found.map((c, i) =>
      `<li data-i="${i}" class="${c.at ? "" : "missing"}"><q>${escapeHtml(c.quote || t("draft.whole"))}</q><small>${c.author && c.author !== t("ai.noteAuthor") ? `<b>${escapeHtml(c.author)}:</b> ` : ""}${escapeHtml(c.why)}${c.at ? "" : " " + escapeHtml(t("ai.clicheMissing"))}</small></li>`).join("")}</ol>` +
      `<button type="button" class="cliche-clear">${escapeHtml(t("ai.clicheClear"))}</button>`;
    cur.querySelectorAll<HTMLLIElement>(".cliche-list li").forEach((li) => (li.onclick = () => {
      const at = found[+li.dataset.i!].at;
      if (!at) return;
      editor.view.dispatch({ selection: { anchor: at.from, head: at.to }, scrollIntoView: true });
      editor.view.focus();
    }));
    cur.querySelector<HTMLButtonElement>(".cliche-clear")!.onclick = () => {
      editor.view.dispatch({ effects: setCliches.of([]) });
      cur.querySelector(".cliche-clear")?.remove();
    };
    return found.map((c) => `- „${c.quote}” — ${c.why}`).join("\n");
  }
}

/** Fragment, na którym działa narzędzie: zaznaczenie, bieżący akapit (gdy dłuższy) albo cała notatka. */
function toolTarget(paragraphOk: boolean) {
  const doc = editor.getContent(), sel = editor.view.state.selection.main;
  if (!sel.empty && sel.to - sel.from > 20) return { doc, target: doc.slice(sel.from, sel.to), scope: t("ai.devilSelection") };
  const p = paragraphAt(editor.view.state.doc, sel.head);
  if (paragraphOk && p && p.text.trim().length >= 80) return { doc, target: p.text.trim(), scope: t("ai.devilParagraph") };
  return { doc, target: doc, scope: t("ai.devilNote") };
}

/** Narzędzia z menu „Więcej”. */
function runTool(task: "claim" | "assumptions" | "lay" | "starter" | "precheck") {
  return runTask(task, "ai.working", async (cur) => {
    const { doc, target, scope } = toolTarget(task === "assumptions");
    if (task === "lay") {
      const raw = await textTool(settings, "lay", docLang(), target, doc, () => {});
      const items = parseCliches(raw);
      if (!items) { cur.textContent = t("ai.clicheBad"); return null; }
      return showQuotes(cur, doc, items, "cm-lay", "ai.layFound", "ai.layNone");
    }
    const head = task === "starter" ? "" : `<p class="hint">${escapeHtml(scope)}</p>`;
    const source = task === "starter" ? `${currentNoteName()}\n\n${doc.slice(0, 3000)}` : target;
    const result = await textTool(settings, task, docLang(), source, task === "starter" ? source : doc, (partial) => { cur.innerHTML = head + renderAi(partial); });
    if (task === "starter") {
      // pytania wstawiamy jako szkielet do odpowiedzi — tekst pisze autor
      const btn = document.createElement("button");
      btn.type = "button"; btn.textContent = t("ai.starterInsert");
      btn.onclick = () => {
        const qs = result.split("\n").map((l) => l.trim()).filter((l) => /^\d+[.)]\s/.test(l)).map((l) => `### ${l.replace(/^\d+[.)]\s*/, "")}\n\n`);
        const end = editor.view.state.doc.length;
        const insert = `${end ? "\n\n" : ""}## ${t("ai.starterHeading")}\n\n${qs.join("")}`;
        editor.view.dispatch({ changes: { from: end, insert }, selection: { anchor: end + insert.length } });
        editor.view.focus();
        btn.remove();
      };
      cur.append(btn);
    }
    return result;
  }, task === "starter");
}

/** Adwokat diabła: zaznaczenie, a bez niego bieżący akapit (albo cała notatka, gdy akapit jest krótki). */
function runDevil() {
  return runTask("devil", "ai.deviling", async (cur) => {
    const doc = editor.getContent(), sel = editor.view.state.selection.main;
    const p = paragraphAt(editor.view.state.doc, sel.head);
    let target = doc, scope = t("ai.devilNote");
    if (!sel.empty && sel.to - sel.from > 20) { target = doc.slice(sel.from, sel.to); scope = t("ai.devilSelection"); }
    else if (p && p.text.trim().length >= 80) { target = p.text.trim(); scope = t("ai.devilParagraph"); }
    const head = `<p class="hint">${escapeHtml(scope)}</p>`;
    const result = await devilsAdvocate(settings, docLang(), target, doc, (partial) => { cur.innerHTML = head + renderAi(partial); });
    return result;
  });
}

/** „Kiedyś myślałeś inaczej”: najbliższe tematycznie dawne notatki (wybrane lokalnie) kontra bieżący tekst. */
function runPast() {
  return runTask("past", "ai.pastSearching", async (cur) => {
    if (!vault.notes.length) { cur.textContent = t("ai.needLibrary"); return null; }
    const doc = editor.getContent();
    const related = relatedNotes(doc, vault.notes.filter((n) => n.path !== filePath).map((n) => ({ name: n.name, path: n.path, text: vault.textOf(n.path) })));
    if (!related.length) { cur.textContent = t("ai.pastNone"); return null; }
    const head = `<p class="hint">${escapeHtml(t("ai.pastCompared", { names: related.map((r) => r.name).join(", ") }))}</p>`;
    cur.innerHTML = head;
    return pastSelf(settings, docLang(), doc, currentNoteName(), related, (partial) => { cur.innerHTML = head + renderAi(partial); });
  });
}
$("#ai-panel").addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>("a.ai-link");
  if (a) { e.preventDefault(); openLink(linkTarget(a.dataset.link!)); }
});

function pushHistory(text: string, result: string) {
  const li = document.createElement("li");
  li.innerHTML = `<blockquote>${escapeHtml(text.slice(0, 140))}${text.length > 140 ? "…" : ""}</blockquote>${renderAi(result)}`;
  $("#ai-history").prepend(li);
}
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

// ---------- Konspekt ----------
// Nagłówki otwartej notatki w bibliotece; klik przenosi do nagłówka, podświetlony jest ten, w którym stoi kursor.
let outlineTimer: number | undefined;
let outlineHeads: { pos: number; level: number; text: string }[] = [];
function scheduleOutline() { clearTimeout(outlineTimer); outlineTimer = window.setTimeout(renderOutline, 250); }
function renderOutline() {
  const doc = editor.getContent();
  const heads: typeof outlineHeads = [];
  let inCode = false, pos = parseFrontmatter(doc).end;
  for (const line of doc.slice(pos).split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const m = !inCode && /^(#{1,6})[ \t]+(.+?)[ \t#]*$/.exec(line);
    if (m) heads.push({ pos, level: m[1].length, text: m[2].replace(/[*_`=]|\[\[|\]\]/g, "") });
    pos += line.length + 1;
  }
  outlineHeads = heads;
  const box = $("#lib-outline"), ul = $("#outline");
  box.hidden = heads.length < 2; // jeden nagłówek (tytuł) to jeszcze nie konspekt
  ul.innerHTML = "";
  const min = Math.min(...heads.map((h) => h.level));
  for (const h of heads) {
    const li = document.createElement("li");
    li.textContent = h.text;
    li.style.paddingLeft = `${8 + (h.level - min) * 12}px`;
    li.onclick = () => {
      editor.view.dispatch({ selection: { anchor: h.pos }, effects: EditorView.scrollIntoView(h.pos, { y: "start", yMargin: 40 }) });
      editor.view.focus();
    };
    ul.append(li);
  }
  markOutline();
}
function markOutline() {
  const head = editor.view.state.selection.main.head;
  let cur = -1;
  outlineHeads.forEach((h, i) => { if (h.pos <= head) cur = i; });
  $("#outline").querySelectorAll("li").forEach((li, i) => li.classList.toggle("active", i === cur));
}

// Tryb bez cofania w sesji pisania (handler zdefiniowany niżej, w sekcji sesji)
// Tryb „bez cofania”: odrzucamy każdą zmianę użytkownika, która coś usuwa — Backspace/Delete (też z Alt/⌘),
// wycinanie, cofanie, przeciąganie i nadpisanie zaznaczenia. Filtr transakcji łapie wszystkie te drogi naraz,
// niezależnie od kolejności map klawiszy. Zmiany programowe (otwarcie notatki, szablon) nie mają userEvent.
function nope() {
  const box = $("#session-status");
  box.classList.add("nope"); setTimeout(() => box.classList.remove("nope"), 300);
}
const strictFilter = EditorState.transactionFilter.of((tr) => {
  if (!session?.strict || !tr.docChanged) return tr;
  const ev = tr.annotation(Transaction.userEvent);
  if (!ev || tr.isUserEvent("input.type.compose") || tr.isUserEvent("input.complete")) return tr; // programowe zmiany i składanie znaków (IME, polskie ogonki)
  let removes = false;
  tr.changes.iterChanges((fromA, toA) => { if (toA > fromA) removes = true; });
  if (!removes && !tr.isUserEvent("undo") && !tr.isUserEvent("redo")) return tr;
  setTimeout(nope);
  return [];
});

// ⌘/Ctrl + klik w #tag: biblioteka z notatkami z tym tagiem (zwykły klik stawia kursor, jak przy linkach)
const tagClicks = EditorView.domEventHandlers({
  mousedown(e, view) {
    if (!(e.metaKey || e.ctrlKey)) return false;
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos == null) return false;
    const line = view.state.doc.lineAt(pos);
    for (const m of line.text.matchAll(/(^|[\s(])#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gu)) {
      const a = line.from + m.index! + m[1].length, z = a + 1 + m[2].length;
      if (pos >= a && pos <= z) { e.preventDefault(); searchFor(`#${m[2].replace(/\/+$/, "")}`); return true; }
    }
    return false;
  },
});

// ---------- Editor ----------
const editor = createEditor($("#editor"), (view, u) => {
  const doc = view.state.doc;
  const p = paragraphAt(doc, view.state.selection.main.head);
  if (u.docChanged) {
    scheduleOutline();
    if (session) { session.lastTyped = Date.now(); session.asked = false; hidePrompt(); updateSession(); }
  } else markOutline();
  if (u.docChanged) {
    setDirty(true);
    scheduleAutosave();
    updateStats();
    if (ui.preview) renderPreview();
  }
  // Zmiana bez akcji użytkownika (otwarcie notatki, przeładowanie z dysku) nie jest pisaniem: nic nie analizujemy.
  if (u.docChanged && !u.transactions.some((tr) => tr.annotation(Transaction.userEvent))) {
    clearTimeout(timer); lastPara = p; return;
  }
  // Akapit, w którym ostatnio był kursor (pozycja przesunięta o zmiany w tekście).
  const prev = lastPara ? paragraphAt(doc, Math.min(u.changes.mapPos(lastPara.from), doc.length)) : null;
  const done = (q: Paragraph) => analyzed.has(q.text.trim()) || !!nearlyAnalyzed(q.text.trim());
  const finish = (q: Paragraph) => { if (!done(q)) { clearTimeout(timer); void runAnalysis(q); } };
  if (p) {
    // Kursor w innym akapicie (nowy akapit po pustej linii albo kliknięcie gdzie indziej) -> poprzedni jest
    // skończony: analiza od razu i poza timerem, żeby pisanie nowego akapitu jej nie skasowało.
    if (prev && prev.from !== p.from) finish(prev);
    if (u.docChanged) scheduleAnalysis(p); // albo po pauzie w pisaniu bieżącego akapitu
    lastPara = p;
  } else if (prev) {
    // Pusta linia. Po Enterze jeszcze nie wiadomo, czy akapit jest skończony (może to złamanie linii) —
    // rozstrzyga dalsze pisanie albo pauza. Przejście kursorem na pustą linię kończy akapit od razu.
    if (u.docChanged) scheduleAnalysis(prev);
    else finish(prev);
    lastPara = prev;
  }
}, [clicheField, mediaDrop(), tagClicks, Prec.highest(strictFilter), wikilinks({
  names: () => vault.notes.map((n) => n.name),
  exists: (t) => !!vault.resolve(t) || !!vault.resolveAsset(t),
  open: (t) => openLink(t),
})]);

function updateStats() {
  const text = editor.getContent();
  const words = (text.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;
  $("#stats").textContent = t("stats", { words, chars: text.length, min: Math.max(1, Math.round(words / 200)) });
  scheduleLangDetect(text);
}
// Język dokumentu: wykrywany chwilę po zmianie; ustawia też język sprawdzania pisowni w edytorze
let langTimer: number | undefined;
function scheduleLangDetect(text: string) {
  clearTimeout(langTimer);
  langTimer = window.setTimeout(() => {
    detectedLang = detectLanguage(text);
    editor.setSpellLang(docLang() ?? uiLang());
  }, 600);
}

function renderPreview() {
  // Kod odkładamy na bok, żeby przykłady składni w nim nie zamieniły się w formatowanie
  const code: string[] = [];
  const src = stripFrontmatter(editor.getContent()).replace(CODE_RE, (m) => `IGGYCODE${code.push(m) - 1}Q`);
  // ![[obraz.png|300]] -> obraz/wideo/audio, [[Notatka|alias]] -> klikalny link
  const md = src.replace(/(!?)\[\[([^\[\]\n]+?)\]\]/g, (all, bang: string, inner: string) => {
    if (bang) {
      const e = parseEmbed(inner);
      if (kindOf(e.ref)) return embedHtml(e.ref, e);
    }
    return all;
  }).replace(LINK_RE, (_, inner: string) => {
    const target = linkTarget(inner), label = inner.split("|")[1]?.trim() || inner.split("|")[0].trim();
    const cls = vault.resolve(target) ? "wikilink" : "wikilink missing";
    return `<a href="#" class="${cls}" data-target="${escapeHtml(target)}">${escapeHtml(label)}</a>`;
  });
  // Przypisy: [^id] -> indeks górny z kotwicą, definicje trafiają na koniec dokumentu
  const fn = footnotes(md);
  const withNotes = md
    .replace(/^\[\^([^\]\s]+)\]:[ \t]*.*$/gm, "")
    .replace(/\[\^([^\]\s]+)\]/g, (_, id: string) => {
      const n = fn.order.get(id) ?? "?";
      return `<sup class="fnref"><a href="#fn-${n}" title="${escapeHtml(fn.defs.get(id) ?? "")}">${n}</a></sup>`;
    })
    // Wzory: najpierw bloki $$…$$, potem $…$ w linii
    .replace(/^\$\$([\s\S]+?)\$\$[ \t]*$/gm, (_, tex: string) => `\n<div class="math-block">${renderMath(tex.trim(), true)}</div>\n`)
    .replace(/(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g, (_, tex: string) => renderMath(tex, false));
  const notes = [...fn.order].map(([id, n]) =>
    `<li id="fn-${n}">${marked.parseInline(fn.defs.get(id) ?? "")}</li>`).join("");
  const extra = (withNotes + (notes ? `\n\n<section class="footnotes"><hr><ol>${notes}</ol></section>\n` : ""))
    .replace(/%%[\s\S]*?%%/g, "")                                   // komentarze
    .replace(/==([^=\n]+)==/g, "<mark>$1</mark>")                    // zaznaczenia
    .replace(/(^|[\s(])#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gmu, '$1<span class="tag">#$2</span>')
    .replace(/IGGYCODE(\d+)Q/g, (_, i: string) => code[+i]);
  const root = $("#preview");
  root.innerHTML = marked.parse(extra) as string;
  // ![opis](ścieżka): lokalne ścieżki na adresy asset, a pliki wideo/audio na odtwarzacze
  root.querySelectorAll("img").forEach((img) => {
    const ref = img.getAttribute("src") ?? "";
    if (/^(https?:|data:|blob:|asset:)/i.test(ref)) return;
    const kind = kindOf(ref);
    if (kind && kind !== "image") { img.outerHTML = embedHtml(ref); return; }
    const url = mediaUrl(ref);
    if (url) img.src = url;
  });
  // > [!typ] Tytuł  ->  callout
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
$("#preview").addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.wikilink");
  if (!a) return;
  e.preventDefault();
  openLink(a.dataset.target!);
});

function setDirty(d: boolean) {
  dirty = d;
  const name = filePath ? filePath.split(/[\\/]/).pop()! : draftName;
  $("#filename").textContent = name;
  // Kropka stanu: czerwona = brak pliku na dysku, żółta = niezapisane zmiany, zielona = zapisane
  const dot = $("#save-dot");
  const state = !filePath ? "new" : dirty ? "dirty" : "saved";
  dot.className = state;
  const star = $("#fav-star");
  const fav = !!filePath && favorites.has(filePath);
  star.classList.toggle("on", fav);
  star.hidden = !filePath;
  star.title = t(fav ? "fav.remove" : "fav.add");
  dot.title = t(`dot.${state}`);
  getCurrentWindow().setTitle(`${name}${dirty ? t("file.edited") : ""} — Iggy Research`).catch(() => {});
}

// ---------- Files ----------
const mdFilter = [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }];
let saveTimer: number | undefined;
// Autozapis (włączany w ustawieniach): plik, który już jest na dysku, zapisuje się sam chwilę po zmianie.
// Nowa notatka nadal wymaga pierwszego Ctrl+S, a pliku usuniętego z dysku nie odtwarzamy.
function scheduleAutosave() {
  clearTimeout(saveTimer);
  if (!autosave || !filePath) return;
  const p = filePath;
  saveTimer = window.setTimeout(async () => {
    if (p === filePath && dirty && (await exists(p))) await saveFile();
  }, AUTOSAVE_IDLE_MS);
}
const AUTOSAVE_IDLE_MS = 1500; // zapis po chwili bezczynności, nie po każdym znaku
/** Przed przejściem do innego pliku: zapisz bieżący. Zwraca false, gdy użytkownik anulował. */
async function leaveCurrent(): Promise<boolean> {
  clearTimeout(saveTimer);
  if (!dirty) return true;
  if (filePath && autosave && (await exists(filePath))) { await saveFile(); return true; }
  if (!filePath && !editor.getContent().trim()) return true;
  const keep = await ask(t("ask.unsavedOpen"), {
    title: "Iggy Research", kind: "warning", okLabel: t("ask.save"), cancelLabel: t("ask.discard"),
  });
  if (keep) await saveFile();
  return true;
}
/**
 * Gdzie postawić kursor po otwarciu pliku. Podgląd na żywo pokazuje surowy Markdown w linii z kursorem,
 * więc nie stawiamy go na osadzeniu (logo, obraz) na początku notatki:
 * - notatka powitalna (Welcome / Witaj): pusta linia pod wyróżnionym „==This place is for it.==”,
 * - notatka zaczynająca się od osadzeń: początek pierwszej zwykłej linii tekstu,
 * - w pozostałych przypadkach początek pliku.
 */
function initialCursor(text: string, path: string): number {
  const lines = text.split("\n");
  const offsetOf = (i: number) => lines.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
  if (/(^|[\\/])(Welcome|Witaj)\.md$/.test(path)) {
    const i = lines.findIndex((l) => /^==.+==\s*$/.test(l.trim()));
    if (i >= 0) return offsetOf(i + 1);
  }
  const isEmbed = (l: string) => /^!\[\[.*\]\]$|^!\[.*\]\(.*\)$/.test(l.trim());
  if (lines.length && isEmbed(lines[0])) {
    const i = lines.findIndex((l) => l.trim() && !isEmbed(l) && !/^#{1,6}\s/.test(l));
    if (i >= 0) return offsetOf(i);
  }
  // właściwości (YAML) na początku: kursor za nimi, żeby było widać tabelkę, a nie surowy YAML
  const fmEnd = parseFrontmatter(text).end;
  if (fmEnd) return Math.min(text.length, fmEnd);
  return 0;
}

// Wstecz / dalej po otwieranych notatkach (⌘⌥← / ⌘⌥→ i boczne przyciski myszy), jak w przeglądarce
const navBack: string[] = [], navFwd: string[] = [];
let navigating = false;
async function navigate(dir: "back" | "fwd") {
  const from = dir === "back" ? navBack : navFwd, to = dir === "back" ? navFwd : navBack;
  while (from.length) {
    const p = from.pop()!;
    if (p === filePath || !(await exists(p))) continue; // usunięta albo przeniesiona — pomijamy
    if (filePath) to.push(filePath);
    navigating = true;
    try { await openPath(p); } finally { navigating = false; }
    return;
  }
}
window.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || !e.altKey) return;
  if (e.key === "ArrowLeft") { e.preventDefault(); void navigate("back"); }
  if (e.key === "ArrowRight") { e.preventDefault(); void navigate("fwd"); }
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 3) { e.preventDefault(); void navigate("back"); }
  if (e.button === 4) { e.preventDefault(); void navigate("fwd"); }
});

async function openPath(p: string, reload = false) {
  if (p === filePath && !reload) { editor.view.focus(); return; }
  if (!navigating && filePath && p !== filePath) {
    navBack.push(filePath);
    if (navBack.length > 100) navBack.shift();
    navFwd.length = 0;
  }
  await leaveCurrent();
  const text = await readTextFile(p);
  editor.setContent(text, initialCursor(text, p));
  filePath = p;
  analyzed.clear();
  setDirty(false);
  store.set("lastFile", filePath);
  updateStats();
  if (ui.preview) renderPreview();
  revealCurrent();
  renderLibrary();
  editor.view.focus();
}
async function openFile() {
  const p = await open({ multiple: false, filters: mdFilter, defaultPath: vault.root ?? undefined });
  if (typeof p === "string") await openPath(p);
}
/** Otwiera notatkę z linku [[target]], a gdy jej nie ma, tworzy ją w katalogu biblioteki. */
async function openLink(target: string) {
  let note: Note | undefined = vault.resolve(target);
  if (!note) {
    if (!vault.root) { await pickRoot(); if (!vault.root) return; }
    await leaveCurrent();
    note = await vault.create(target);
    editor.view.dispatch({ effects: refreshLinks.of(null) });
  }
  await openPath(note.path);
}
async function saveFile(as = false) {
  if (!filePath || as) {
    const p = await save({ filters: mdFilter, defaultPath: draftName });
    if (!p) return;
    filePath = p;
  }
  const text = editor.getContent();
  await writeTextFile(filePath, text);
  setDirty(false);
  store.set("lastFile", filePath);
  const h = historyTarget(filePath);
  snapshot(h.base, h.rel, text).catch((e) => console.warn("historia:", e));
  sync.afterSave();
  if (vault.notes.some((n) => n.path === filePath)) {
    vault.updateContent(filePath, text);
  } else if (vault.root && filePath.startsWith(vault.root)) {
    await vault.scan(); // nowy plik w bibliotece
    renderLibrary();
  }
}
async function newFile() {
  await leaveCurrent();
  filePath = null; draftName = "dokument.md"; editor.setContent(""); analyzed.clear(); setDirty(false);
  renderLibrary();
}

// ---------- Media ----------
const dirOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")));
const isAbsolute = (p: string) => /^(\/|[a-z]:[\\/]|\\\\)/i.test(p);

// ![[kot.png]] szuka pliku w całej bibliotece, ![](obrazy/kot.png) względem bieżącej notatki
setMediaResolver((raw) => {
  let ref = raw;
  try { ref = decodeURI(raw); } catch { /* zostaw jak jest */ }
  if (isAbsolute(ref)) return ref;
  const asset = vault.resolveAsset(ref);
  if (asset) return asset.path;
  const base = filePath ? dirOf(filePath) : vault.root;
  return base ? joinPath(base, ...ref.split(/[\\/]/)) : null;
});

/** Katalog na wklejone i przeciągnięte pliki: „Załączniki” w bibliotece albo obok bieżącej notatki. */
async function attachmentsDir(): Promise<string | null> {
  const dir = vault.root ? joinPath(vault.root, t("lib.attachments")) : filePath ? dirOf(filePath) : null;
  if (dir) await mkdir(dir, { recursive: true });
  return dir;
}
async function uniquePath(dir: string, name: string) {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  let p = joinPath(dir, name), i = 1;
  while (await exists(p)) p = joinPath(dir, `${base} ${++i}${ext}`);
  return p;
}
const baseName = (p: string) => p.split(/[\\/]/).pop()!;
function insertEmbeds(names: string[], pos?: number) {
  const view = editor.view;
  const at = pos ?? view.state.selection.main.head;
  const line = view.state.doc.lineAt(at);
  const text = names.map((n) => `![[${n}]]`).join("\n");
  // osadzenie w osobnej linii, żeby nie rozrywać zdania
  const where = line.text.trim() ? line.to : at;
  const insert = (line.text.trim() ? "\n" : "") + text + "\n";
  view.dispatch({ changes: { from: where, insert }, selection: { anchor: where + insert.length } });
  view.focus();
}
function mediaError(msg: string) {
  ui.ai = true; apply();
  $("#ai-current").textContent = msg;
}
const NO_DIR = () => t("media.noDir");

// Przeciąganie plików z menedżera plików: media kopiujemy do załączników, notatki .md otwieramy
let dropPos: number | undefined;
getCurrentWebview().onDragDropEvent(async (ev) => {
  const p = ev.payload;
  if (p.type === "over" || p.type === "enter") {
    const r = window.devicePixelRatio || 1;
    dropPos = editor.view.posAtCoords({ x: p.position.x / r, y: p.position.y / r }) ?? undefined;
    return;
  }
  if (p.type !== "drop") return;
  const media = p.paths.filter((x) => kindOf(x));
  if (!media.length) {
    const md = p.paths.find((x) => /\.(md|markdown|txt)$/i.test(x));
    if (md) openPath(md);
    return;
  }
  try {
    const dir = await attachmentsDir();
    if (!dir) { mediaError(NO_DIR()); return; }
    const names: string[] = [];
    for (const src of media) {
      // plik już leży w bibliotece -> nie kopiujemy drugi raz
      const inVault = !!vault.root && src.startsWith(vault.root);
      const target = inVault ? src : await uniquePath(dir, baseName(src));
      if (!inVault) await copyFile(src, target);
      names.push(baseName(target));
    }
    await refreshVault();
    insertEmbeds(names, dropPos);
  } catch (e: any) {
    mediaError(t("media.addFail", { err: e?.message ?? e }));
  }
}).catch(() => {});

// Wklejanie obrazka ze schowka (np. zrzutu ekranu)
function mediaDrop() {
  return EditorView.domEventHandlers({
    paste(e) {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return false;
      e.preventDefault();
      (async () => {
        try {
          const dir = await attachmentsDir();
          if (!dir) { mediaError(NO_DIR()); return; }
          const names: string[] = [];
          for (const f of files) {
            const stamp = new Date().toISOString().slice(0, 19).replace("T", " ").replace(/:/g, "");
            const ext = f.type.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg");
            const target = await uniquePath(dir, `Wklejony obraz ${stamp}.${ext}`);
            await writeFile(target, new Uint8Array(await f.arrayBuffer()));
            names.push(baseName(target));
          }
          await refreshVault();
          insertEmbeds(names);
        } catch (err: any) {
          mediaError(t("media.pasteFail", { err: err?.message ?? err }));
        }
      })();
      return true;
    },
  });
}

// ---------- Ulubione ----------
function toggleFavorite() {
  if (!filePath) return;
  if (favorites.has(filePath)) favorites.delete(filePath);
  else favorites.add(filePath);
  store.set("favorites", [...favorites]);
  setDirty(dirty);
  renderLibrary();
}
$("#fav-star").onclick = toggleFavorite;

// ---------- Biblioteka ----------
const fileName = (p: string) => p.split(/[\\/]/).pop()!;
async function pickRoot() {
  const dir = await open({ directory: true, multiple: false, defaultPath: vault.root ?? undefined });
  if (typeof dir !== "string") return;
  vault.root = dir;
  store.set("rootDir", dir);
  await rememberDir(store, dir); // App Sandbox: dostęp do katalogu po ponownym uruchomieniu
  await refreshVault();
}
async function refreshVault() {
  await vault.scan();
  renderLibrary();
  editor.view.dispatch({ effects: refreshLinks.of(null) });
}
async function newNote() {
  if (!vault.root) { await pickRoot(); if (!vault.root) return; }
  let base = t("lib.newNote"), i = 1;
  while (vault.resolve(base)) base = `${t("lib.newNote")} ${++i}`;
  await leaveCurrent();
  if (selectedDir && !vault.dirs.includes(selectedDir)) selectedDir = "";
  const note = await vault.create(selectedDir ? `${selectedDir}/${base}` : base);
  telemetry.track("note.new");
  await openPath(note.path);
  startRename();
}

// ---------- Drzewo katalogów (jak w Obsidianie) ----------
let expanded = new Set<string>(); // rozwinięte katalogi (ścieżki względne)
let selectedDir = ""; // tu powstają nowe notatki i katalogi: ostatnio kliknięty katalog albo katalog otwartej notatki
let dragging: { path: string; rel: string; isDir: boolean } | null = null;
const saveExpanded = () => store.set("libExpanded", [...expanded]);
const parentRel = (rel: string) => (rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
const relOf = (path: string) => (vault.root && path.startsWith(vault.root) ? path.slice(vault.root.length).replace(/^[\\/]+/, "").replace(/\\/g, "/") : null);
const absOf = (rel: string) => (rel ? joinPath(vault.root!, ...rel.split("/")) : vault.root!);

/** Rozwija katalogi nad otwartą notatką i ustawia jej katalog jako miejsce na nowe notatki. */
function revealCurrent() {
  const rel = filePath ? relOf(filePath) : null;
  if (rel === null) return;
  selectedDir = parentRel(rel);
  for (let d = selectedDir; d; d = parentRel(d)) expanded.add(d);
  saveExpanded();
}

// Komunikat nad drzewem (błąd albo informacja); przeżywa przerysowanie biblioteki i znika po 5 s
let libNotice: { msg: string; cls: string; until: number } | null = null;
function notice(msg: string, cls: string) {
  libNotice = { msg, cls, until: Date.now() + 5000 };
  renderLibrary();
  setTimeout(() => { if (libNotice && Date.now() >= libNotice.until) { libNotice = null; renderLibrary(); } }, 5100);
}
const libError = (msg: string) => notice(msg, "lib-error");
const libInfo = (msg: string) => notice(msg, "lib-info");

/** Przenosi albo zmienia nazwę pliku/katalogu i aktualizuje wszystko, co trzyma stare ścieżki. */
/**
 * Po zmianie nazwy albo przeniesieniu: poprawia [[linki]] i ![[osadzenia]] we wszystkich notatkach (jak Obsidian).
 * Linki po nazwie zmieniamy tylko, gdy nazwa była jednoznaczna; linki ze ścieżką („katalog/Notatka”) — gdy zmieniła się ścieżka.
 * Wywoływać po rename na dysku, ale przed odświeżeniem indeksu (potrzebna stara lista notatek i treści).
 */
async function rewriteLinks(src: string, dest: string, isDir: boolean) {
  const remap = (p: string) => (p === src || p.startsWith(src + "/") || p.startsWith(src + "\\") ? dest + p.slice(src.length) : p);
  const noExt = (x: string) => x.replace(/\.(md|markdown)$/i, "");
  const moved = vault.notes.filter((n) => (isDir ? remap(n.path) !== n.path : n.path === src));
  const byName = new Map<string, string>(), byRel = new Map<string, string>();
  for (const n of moved) {
    const to = remap(n.path), newName = noExt(fileName(to)), newRel = relOf(to);
    const unique = vault.notes.filter((x) => x.name.toLowerCase() === n.name.toLowerCase()).length === 1;
    if (unique && newName !== n.name) byName.set(n.name.toLowerCase(), newName);
    if (newRel !== null && noExt(newRel) !== noExt(n.rel)) byRel.set(noExt(n.rel).toLowerCase(), noExt(newRel));
  }
  if (!byName.size && !byRel.size) return;
  let links = 0, notes = 0;
  for (const n of vault.notes) {
    const isOpen = n.path === filePath;
    const text = isOpen ? editor.getContent() : vault.textOf(n.path);
    const edits: { from: number; to: number; insert: string }[] = [];
    for (const m of text.matchAll(LINK_RE)) {
      const inner = m[1], target = linkTarget(inner), key = target.toLowerCase();
      const repl = byRel.get(key) ?? byName.get(key);
      if (!repl) continue;
      const at = m.index! + 2 + inner.indexOf(target);
      edits.push({ from: at, to: at + target.length, insert: repl });
    }
    if (!edits.length) continue;
    links += edits.length; notes++;
    if (isOpen) { editor.view.dispatch({ changes: edits }); continue; } // otwarta notatka: zapisze ją autozapis
    let next = text;
    for (const e of [...edits].reverse()) next = next.slice(0, e.from) + e.insert + next.slice(e.to);
    try { await writeTextFile(remap(n.path), next); } catch { /* nieczytelny plik — zostawiamy */ }
  }
  if (links) libInfo(t("lib.linksUpdated", { n: links, notes }));
}

async function movePath(src: string, dest: string, isDir: boolean) {
  if (src === dest) return;
  if (await exists(dest)) { libError(t("lib.exists", { name: fileName(dest) })); return; }
  try { await rename(src, dest); } catch (e: any) { libError(t("lib.moveFail", { err: e?.message ?? e })); return; }
  await rewriteLinks(src, dest, isDir);
  const remap = (p: string) => (p === src || p.startsWith(src + "/") || p.startsWith(src + "\\") ? dest + p.slice(src.length) : p);
  for (const list of [navBack, navFwd]) list.splice(0, list.length, ...list.map(remap));
  if (filePath) { filePath = remap(filePath); store.set("lastFile", filePath); }
  favorites = new Set([...favorites].map(remap)); store.set("favorites", [...favorites]);
  if (isDir) {
    const sr = relOf(src)!, dr = relOf(dest)!;
    expanded = new Set([...expanded].map((d) => (d === sr || d.startsWith(sr + "/") ? dr + d.slice(sr.length) : d)));
    if (selectedDir === sr || selectedDir.startsWith(sr + "/")) selectedDir = dr + selectedDir.slice(sr.length);
  }
  const parent = parentRel(relOf(dest)!);
  if (parent) expanded.add(parent);
  saveExpanded();
  await refreshVault();
  if (dirty) scheduleAutosave(); // otwarta notatka mogła dostać poprawione linki
}

/** Upuszczenie przeciąganej notatki albo katalogu do katalogu `targetRel` ("" = katalog główny). */
/** Przeciąganie w drzewie biblioteki myszą (zdarzenia wskaźnika, nie HTML5 drag and drop:
 *  w Tauri natywne upuszczanie plików z Findera przechwytuje zdarzenia drop w oknie).
 *  Upuszczenie na katalog = przeniesienie do niego, w puste miejsce drzewa = do katalogu głównego. */
function makeDraggable(li: HTMLElement, item: { path: string; rel: string; isDir: boolean }, label: string) {
  li.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input, textarea")) return;
    const tree = $("#lib-tree");
    const sx = e.clientX, sy = e.clientY;
    let ghost: HTMLElement | null = null, over: HTMLElement | null = null;
    const targetAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!el || !tree.contains(el)) return null;
      return el.closest<HTMLElement>("li.folder") ?? tree;
    };
    const setOver = (t: HTMLElement | null) => { if (t === over) return; over?.classList.remove("drop"); over = t; over?.classList.add("drop"); };
    const move = (ev: PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        ghost = document.createElement("div");
        ghost.className = "lib-ghost";
        ghost.textContent = `${item.isDir ? "📁 " : ""}${label}`;
        document.body.append(ghost);
        document.body.classList.add("lib-dragging");
      }
      ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 10}px)`;
      setOver(targetAt(ev.clientX, ev.clientY));
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!ghost) return; // zwykłe kliknięcie
      ghost.remove();
      document.body.classList.remove("lib-dragging");
      // kliknięcie, które przeglądarka wyśle po puszczeniu przycisku, nie ma otwierać notatki / zwijać katalogu
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      const target = ev.type === "pointerup" ? over : null;
      setOver(null);
      if (!target) return;
      dragging = item;
      void dropInto(target === tree ? "" : target.dataset.dir ?? "");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  });
}

async function dropInto(targetRel: string) {
  const d = dragging; dragging = null;
  if (!d || !vault.root) return;
  if (parentRel(d.rel) === targetRel) return;
  if (d.isDir && (targetRel === d.rel || targetRel.startsWith(d.rel + "/"))) return; // katalog do samego siebie
  const name = d.rel.split("/").pop()!;
  await movePath(d.path, absOf(targetRel ? `${targetRel}/${name}` : name), d.isDir);
}

/** Pole do wpisania nazwy w miejscu elementu drzewa. */
function inlineName(li: HTMLElement, current: string, commit: (name: string) => void) {
  const input = document.createElement("input");
  input.className = "lib-rename";
  input.value = current;
  input.style.marginLeft = li.style.paddingLeft;
  li.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = (ok: boolean) => {
    if (done) return; done = true;
    const v = input.value.trim().replace(/[\\/:*?"<>|]/g, "-");
    if (ok && v && v !== current) commit(v); else renderLibrary();
  };
  input.onkeydown = (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
  input.onblur = () => finish(true);
}

function renameEntry(li: HTMLElement, path: string, isDir: boolean) {
  const name = fileName(path), shown = isDir ? name : name.replace(/\.(md|markdown)$/i, "");
  inlineName(li, shown, (v) => {
    const next = isDir || /\.(md|markdown)$/i.test(v) ? v : `${v}.md`;
    void movePath(path, joinPath(dirOf(path), next), isDir);
  });
}

async function newFolder() {
  if (!vault.root) { await pickRoot(); if (!vault.root) return; }
  const base = t("lib.newFolderName");
  let name = base, i = 1;
  const taken = (n: string) => vault.dirs.includes(selectedDir ? `${selectedDir}/${n}` : n);
  while (taken(name)) name = `${base} ${++i}`;
  const rel = selectedDir ? `${selectedDir}/${name}` : name;
  await mkdir(absOf(rel), { recursive: true });
  if (selectedDir) expanded.add(selectedDir);
  saveExpanded();
  await refreshVault();
  const li = $("#lib-tree").querySelector<HTMLElement>(`li.folder[data-rel="${CSS.escape(rel)}"]`);
  if (li) renameEntry(li, absOf(rel), true);
}

// menu kontekstowe drzewa
const libMenu = document.createElement("div");
libMenu.id = "lib-menu";
libMenu.hidden = true;
document.body.append(libMenu);
let libMenuAt = 0;
const closeLibMenu = () => { libMenu.hidden = true; };
// klik, który właśnie otworzył menu (np. z palety poleceń), nie może go od razu zamknąć
document.addEventListener("click", () => { if (Date.now() - libMenuAt > 250) closeLibMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLibMenu(); });
function showLibMenu(e: MouseEvent, items: [string, () => void][]) {
  e.preventDefault(); e.stopPropagation();
  libMenu.replaceChildren(...items.map(([label, fn]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => { closeLibMenu(); fn(); };
    return b;
  }));
  libMenu.hidden = false;
  libMenuAt = Date.now();
  libMenu.style.left = `${Math.min(e.clientX, innerWidth - 200)}px`;
  libMenu.style.top = `${e.clientY}px`;
  const h = libMenu.getBoundingClientRect().height;
  if (e.clientY + h > innerHeight - 4) libMenu.style.top = `${Math.max(4, innerHeight - h - 4)}px`;
}

/** Usuwa notatkę albo katalog do Kosza (po potwierdzeniu w tym samym menu). */
function deleteMenu(e: MouseEvent, path: string, rel: string, isDir: boolean) {
  const inside = (p: string) => p === path || p.startsWith(path + "/") || p.startsWith(path + "\\");
  const count = isDir ? vault.notes.filter((n) => inside(n.path)).length : 0;
  const name = isDir ? rel.split("/").pop()! : rel.split("/").pop()!.replace(/\.(md|markdown)$/i, "");
  showLibMenu(e, [
    [isDir ? t("lib.deleteDirConfirm", { name, n: count }) : t("lib.deleteConfirm", { name }), () => void trashPath(path, rel, isDir)],
    [t("lib.cancel"), () => {}],
  ]);
  libMenu.firstElementChild?.classList.add("danger");
}
async function trashPath(path: string, rel: string, isDir: boolean) {
  const inside = (p: string) => p === path || p.startsWith(path + "/") || p.startsWith(path + "\\");
  if (filePath && inside(filePath)) { // otwarta notatka znika: bez zapisu, żeby autozapis jej nie odtworzył
    clearTimeout(saveTimer);
    filePath = null; draftName = "dokument.md"; editor.setContent(""); analyzed.clear(); setDirty(false);
    store.set("lastFile", null);
  }
  try { await invoke("move_to_trash", { path }); }
  catch (err: any) { libError(t("lib.deleteFail", { err: err?.message ?? err })); return; }
  favorites = new Set([...favorites].filter((p) => !inside(p))); store.set("favorites", [...favorites]);
  if (isDir) { expanded = new Set([...expanded].filter((d) => d !== rel && !d.startsWith(rel + "/"))); saveExpanded(); }
  if (isDir && (selectedDir === rel || selectedDir.startsWith(rel + "/"))) selectedDir = parentRel(rel);
  await refreshVault();
}

/** Otwiera bibliotekę z wpisanym wyszukiwaniem (np. „#tag” po ⌘-kliknięciu tagu). */
function searchFor(query: string) {
  ui.library = true; apply();
  const f = $("#lib-filter") as HTMLInputElement;
  f.value = query;
  renderLibrary();
}

/** „Przenieś do…”: lista katalogów w tym samym menu (działa też tam, gdzie przeciąganie nie działa). */
function moveToMenu(e: MouseEvent, path: string, rel: string, isDir: boolean) {
  const targets = ["", ...[...vault.dirs].sort((a, b) => a.localeCompare(b, uiLang()))]
    .filter((d) => d !== parentRel(rel) && !(isDir && (d === rel || d.startsWith(rel + "/"))));
  showLibMenu(e, targets.map((d) => [d ? d : `/ ${fileName(vault.root!)}`, () => { dragging = { path, rel, isDir }; void dropInto(d); }]));
}

function renderLibrary() {
  $("#lib-root").textContent = vault.root ? fileName(vault.root) : t("lib.noRoot");
  const tree = $("#lib-tree");
  tree.innerHTML = "";
  if (!vault.root) {
    tree.innerHTML = `<li class="empty">${t("lib.pickHint")}</li>`;
    renderBacklinks();
    return;
  }
  if (libNotice && Date.now() < libNotice.until) {
    const li = document.createElement("li");
    li.className = `empty ${libNotice.cls}`;
    li.textContent = libNotice.msg;
    tree.append(li);
  }
  const q = ($("#lib-filter") as HTMLInputElement).value.trim().toLowerCase();
  const pad = (depth: number, extra = 0) => `${8 + depth * 14 + extra}px`;
  const sortNotes = (list: Note[]) => list.sort((a, b) => Number(favorites.has(b.path)) - Number(favorites.has(a.path)) || welcomeRank(a) - welcomeRank(b) || a.name.localeCompare(b.name, uiLang()));
  const item = (n: Note, depth = 0, hint = "") => {
    const li = document.createElement("li");
    li.className = "note";
    li.textContent = n.name;
    if (hint) { const s = document.createElement("small"); s.textContent = hint; li.append(s); }
    li.title = n.rel;
    li.style.paddingLeft = pad(depth, 14);
    li.classList.toggle("active", n.path === filePath);
    li.classList.toggle("fav", favorites.has(n.path));
    li.onclick = () => openPath(n.path);
    makeDraggable(li, { path: n.path, rel: n.rel, isDir: false }, n.name);
    li.oncontextmenu = (e) => showLibMenu(e, [
      [t("lib.rename"), () => renameEntry(li, n.path, false)],
      [t("lib.moveTo"), () => setTimeout(() => moveToMenu(e, n.path, n.rel, false))],
      [t("lib.delete"), () => setTimeout(() => deleteMenu(e, n.path, n.rel, false))],
      [t("lib.newNoteHere"), () => { selectedDir = parentRel(n.rel); void newNote(); }],
      [t("lib.newFolderHere"), () => { selectedDir = parentRel(n.rel); void newFolder(); }],
    ]);
    return li;
  };

  if (q === "#") { // sam „#”: lista tagów
    const tags = vault.tags();
    for (const [tag, n] of tags) {
      const li = document.createElement("li");
      li.className = "tag-item";
      li.innerHTML = `<span class="tag">#${escapeHtml(tag)}</span><small>${n}</small>`;
      li.onclick = () => searchFor(`#${tag}`);
      tree.append(li);
    }
    if (!tags.length) tree.innerHTML = `<li class="empty">${t("lib.noTags")}</li>`;
    renderBacklinks();
    return;
  }
  if (q) { // wyszukiwanie w nazwach i treści: płaska lista z katalogiem i fragmentem
    const hits = vault.search(q);
    for (const h of hits) {
      const li = item(h.note, 0, parentRel(h.note.rel));
      if (h.snippet) {
        // otwarcie wyniku zaznacza trafienie w tekście
        li.onclick = async () => {
          await openPath(h.note.path);
          const doc = editor.getContent(), i = doc.toLowerCase().indexOf(q);
          if (i >= 0) editor.view.dispatch({ selection: { anchor: i, head: i + q.length }, effects: EditorView.scrollIntoView(i, { y: "center" }) });
        };
        const sn = document.createElement("div");
        sn.className = "snippet";
        sn.append(h.snippet.before);
        const m = document.createElement("mark"); m.textContent = h.snippet.match; sn.append(m);
        sn.append(h.snippet.after);
        li.append(sn);
        li.classList.add("with-snippet");
      }
      tree.append(li);
    }
    if (!hits.length) tree.innerHTML = `<li class="empty">${t("lib.noMatch")}</li>`;
    renderBacklinks();
    return;
  }

  // Ulubione: osobna sekcja na samej górze
  const favNotes = vault.notes.filter((n) => favorites.has(n.path));
  if (favNotes.length) {
    const h = document.createElement("li");
    h.className = "dir dir-fav";
    h.textContent = t("lib.favorites");
    tree.append(h);
    for (const n of favNotes) tree.append(item(n));
    const sep = document.createElement("li");
    sep.className = "lib-sep";
    tree.append(sep);
  }

  const renderDir = (rel: string, depth: number) => {
    const dirs = vault.dirs.filter((d) => parentRel(d) === rel).sort((a, b) => a.localeCompare(b, uiLang()));
    for (const d of dirs) {
      const open = expanded.has(d);
      const li = document.createElement("li");
      li.className = "folder";
      li.dataset.rel = d;
      li.classList.toggle("open", open);
      li.classList.toggle("selected", d === selectedDir);
      li.style.paddingLeft = pad(depth);
      li.innerHTML = `<span class="chev" aria-hidden="true"></span>`;
      li.append(d.split("/").pop()!);
      li.title = d;
      li.onclick = () => {
        if (open) expanded.delete(d); else expanded.add(d);
        selectedDir = d;
        saveExpanded();
        renderLibrary();
      };
      li.dataset.dir = d;
      makeDraggable(li, { path: absOf(d), rel: d, isDir: true }, d.split("/").pop()!);
      li.oncontextmenu = (e) => showLibMenu(e, [
        [t("lib.newNoteHere"), () => { selectedDir = d; expanded.add(d); void newNote(); }],
        [t("lib.newFolderHere"), () => { selectedDir = d; expanded.add(d); void newFolder(); }],
        [t("pal.fromTemplate"), () => setTimeout(() => { selectedDir = d; expanded.add(d); templateMenu(e, d); })],
        [t("lib.rename"), () => renameEntry(li, absOf(d), true)],
        [t("lib.moveTo"), () => setTimeout(() => moveToMenu(e, absOf(d), d, true))],
        [t("lib.delete"), () => setTimeout(() => deleteMenu(e, absOf(d), d, true))],
      ]);
      tree.append(li);
      if (open) renderDir(d, depth + 1);
    }
    for (const n of sortNotes(vault.notes.filter((n) => parentRel(n.rel) === rel))) tree.append(item(n, depth));
  };
  renderDir("", 0);
  if (!vault.notes.length && !vault.dirs.length) tree.innerHTML = `<li class="empty">${t("lib.noFiles")}</li>`;
  renderBacklinks();
}

function renderBacklinks() {
  const ul = $("#backlinks");
  ul.innerHTML = "";
  const name = filePath ? fileName(filePath).replace(/\.(md|markdown|txt)$/i, "") : null;
  const links = name ? vault.backlinks(name, filePath) : [];
  if (!links.length) ul.innerHTML = `<li class="empty">${t("lib.noBacklinks")}</li>`;
  for (const { note, snippet } of links) {
    const li = document.createElement("li");
    li.innerHTML = `${escapeHtml(note.name)}<small>${escapeHtml(snippet)}</small>`;
    li.onclick = () => openPath(note.path);
    ul.append(li);
  }
  renderMentions(name);
}

/** Niepowiązane wzmianki: nazwa notatki (albo alias z właściwości) zwykłym tekstem w innych notatkach. */
function renderMentions(name: string | null) {
  const ul = $("#mentions");
  ul.innerHTML = "";
  if (!name || !filePath) { $("#lib-mentions").hidden = true; return; }
  const aliases = parseFrontmatter(editor.getContent()).props.find(([k]) => /^alias(es)?$/i.test(k))?.[1];
  const names = [name, ...(Array.isArray(aliases) ? aliases : aliases ? [aliases] : [])];
  const found = vault.unlinkedMentions(names, filePath);
  $("#lib-mentions").hidden = !found.length;
  for (const m of found) {
    const li = document.createElement("li");
    li.innerHTML = `${escapeHtml(m.note.name)}<small>${escapeHtml(m.snippet)}</small>`;
    li.title = m.note.rel;
    li.onclick = () => openPath(m.note.path);
    const b = document.createElement("button");
    b.className = "mention-link";
    b.textContent = t("lib.linkMention");
    b.title = t("lib.linkMentionHint", { name });
    b.onclick = async (e) => {
      e.stopPropagation();
      try {
        const text = await readTextFile(m.note.path);
        // treść mogła się zmienić od skanu: szukamy tej samej wzmianki najbliżej starej pozycji
        const i = text.slice(m.index, m.index + m.match.length) === m.match ? m.index : text.indexOf(m.match);
        if (i < 0) { await refreshVault(); return; }
        const link = m.match === name ? `[[${name}]]` : `[[${name}|${m.match}]]`;
        const next = text.slice(0, i) + link + text.slice(i + m.match.length);
        await writeTextFile(m.note.path, next);
        vault.updateContent(m.note.path, next);
        renderBacklinks();
      } catch (err: any) { libError(String(err?.message ?? err)); }
    };
    li.append(b);
    ul.append(li);
  }
}

$("#lib-pick").onclick = pickRoot;
$("#lib-new").onclick = newNote;
$("#lib-new-folder").onclick = () => void newFolder();
$("#lib-collapse").onclick = () => { expanded.clear(); selectedDir = ""; saveExpanded(); renderLibrary(); };
// prawy klik w puste miejsce: nowa notatka / katalog w katalogu głównym
$("#lib-tree").addEventListener("contextmenu", (e) => {
  if ((e.target as Element).closest?.("li.folder, li.note") || !vault.root) return;
  showLibMenu(e, [[t("lib.newNoteHere"), () => { selectedDir = ""; void newNote(); }], [t("lib.newFolderHere"), () => { selectedDir = ""; void newFolder(); }],
    [t("pal.fromTemplate"), () => setTimeout(() => templateMenu(e, ""))]]);
});
$("#lib-filter").addEventListener("input", renderLibrary);
$("#lib-filter").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { (document.querySelector("#lib-tree li.note, #lib-tree li.tag-item") as HTMLElement | null)?.click(); }
  if (e.key === "Escape") { (e.target as HTMLInputElement).value = ""; renderLibrary(); editor.view.focus(); }
});
// Pliki mogły się zmienić poza aplikacją, więc odświeżamy po powrocie do okna
window.addEventListener("focus", () => { if (vault.root) refreshVault(); });

// ---------- Notatka dnia i szablony ----------
// Katalogi i szablon z ustawień; puste = domyślne w języku interfejsu („Dziennik”, „Szablony”).
let notesPrefs = { dailyFolder: "", templatesFolder: "", dailyTemplate: "" };
const dailyFolder = () => notesPrefs.dailyFolder.trim().replace(/^\/+|\/+$/g, "") || t("daily.folder");
const templatesFolder = () => notesPrefs.templatesFolder.trim().replace(/^\/+|\/+$/g, "") || t("tpl.folder");
const pad2 = (n: number) => String(n).padStart(2, "0");
const today = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** {{date}}, {{time}}, {{title}} w treści szablonu. */
function fillTemplate(text: string, title: string): string {
  const d = new Date();
  return text.replace(/\{\{\s*date\s*\}\}/gi, today(d)).replace(/\{\{\s*time\s*\}\}/gi, `${pad2(d.getHours())}:${pad2(d.getMinutes())}`)
    .replace(/\{\{\s*title\s*\}\}/gi, title);
}
const templates = () => vault.notes.filter((n) => parentRel(n.rel) === templatesFolder() || n.rel.startsWith(templatesFolder() + "/"));

/** Tworzy plik notatki (z katalogami) i otwiera go z kursorem na końcu. */
async function createAndOpen(rel: string, text: string) {
  const path = absOf(`${rel}.md`);
  await mkdir(dirOf(path), { recursive: true });
  if (!(await exists(path))) await writeTextFile(path, text);
  await leaveCurrent();
  await refreshVault();
  await openPath(path);
  editor.view.dispatch({ selection: { anchor: editor.view.state.doc.length } });
}

/** Notatka dnia: „Dziennik/2026-11-29.md”; jeśli jest — otwiera, jeśli nie — tworzy z szablonu. */
async function openDailyNote() {
  if (!vault.root) { await pickRoot(); if (!vault.root) return; }
  const date = today(), rel = `${dailyFolder()}/${date}`;
  const existing = absOf(`${rel}.md`);
  if (await exists(existing)) { await openPath(existing); return; }
  let tpl = `# {{date}}\n\n`;
  const name = notesPrefs.dailyTemplate.trim();
  if (name) {
    const n = templates().find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (n) { try { tpl = await readTextFile(n.path); } catch { /* zostaje domyślny */ } }
  }
  telemetry.track("note.daily");
  await createAndOpen(rel, fillTemplate(tpl, date));
}

/** Nowa notatka z szablonu w katalogu `dirRel`; bez szablonów — tworzy katalog z przykładem. */
async function newFromTemplate(tpl: Note, dirRel: string) {
  let base = t("lib.newNote"), i = 1;
  while (vault.resolve(base)) base = `${t("lib.newNote")} ${++i}`;
  let text = "";
  try { text = await readTextFile(tpl.path); } catch { /* pusty */ }
  await createAndOpen(dirRel ? `${dirRel}/${base}` : base, fillTemplate(text, base));
  startRename();
}
async function createExampleTemplate() {
  if (!vault.root) { await pickRoot(); if (!vault.root) return; }
  await createAndOpen(`${templatesFolder()}/${t("tpl.exampleName")}`, t("tpl.exampleText"));
}
function templateMenu(e: MouseEvent, dirRel: string) {
  const list = templates().sort((a, b) => a.name.localeCompare(b.name, uiLang()));
  if (!list.length) { showLibMenu(e, [[t("tpl.none", { folder: templatesFolder() }), () => void createExampleTemplate()]]); return; }
  showLibMenu(e, list.map((n) => [n.name, () => void newFromTemplate(n, dirRel)]));
}
$("#lib-daily").onclick = () => void openDailyNote();

// ---------- Paleta poleceń (⌘K) ----------
// Wszystkie polecenia w jednym miejscu: przyciski paska i panelu AI (zbierane z DOM-u, więc nowe dochodzą same)
// plus akcje bez przycisków. Szukanie po słowach, bez polskich znaków i wielkości liter.
interface PaletteCmd { label: string; hint?: string; run: () => void }
const fold = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L").toLowerCase();
function paletteCommands(): PaletteCmd[] {
  const mod = /Mac/.test(navigator.platform) ? "⌘" : "Ctrl+";
  const fromTitle = (title: string) => { const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(title); return m ? { label: m[1], hint: m[2] } : { label: title }; };
  const list: PaletteCmd[] = [
    { label: t("pal.newNote"), hint: `${mod}⇧N`, run: () => void newNote() },
    { label: t("lib.newFolder"), run: () => void newFolder() },
    { label: t("lib.daily"), hint: `${mod}⇧J`, run: () => void openDailyNote() },
    { label: t("pal.fromTemplate"), run: () => { const r = $("#lib-tree").getBoundingClientRect(); templateMenu(new MouseEvent("contextmenu", { clientX: r.left + 20, clientY: r.top + 20 }), selectedDir); } },
    { label: t("pal.searchNotes"), hint: `${mod}⇧O`, run: () => { ui.library = true; apply(); ($("#lib-filter") as HTMLInputElement).focus(); } },
    { label: t("pal.tags"), run: () => searchFor("#") },
    { label: t("pal.findInNote"), hint: `${mod}F`, run: () => { editor.view.focus(); openSearchPanel(editor.view); } },
    { label: t("pal.back"), hint: `${mod}⌥←`, run: () => void navigate("back") },
    { label: t("pal.forward"), hint: `${mod}⌥→`, run: () => void navigate("fwd") },
    { label: t("pal.rename"), hint: "F2", run: () => startRename() },
    { label: t("pal.favorite"), hint: `${mod}⇧D`, run: () => toggleFavorite() },
    { label: t("lib.collapse"), run: () => $("#lib-collapse").click() },
    { label: t("pal.newFile"), hint: `${mod}N`, run: () => void newFile() },
    { label: t("pal.openFile"), hint: `${mod}O`, run: () => void openFile() },
    { label: t("pal.save"), hint: `${mod}S`, run: () => void saveFile() },
    { label: t("pal.saveAs"), hint: `${mod}⇧S`, run: () => void saveFile(true) },
    { label: t("lib.pick"), run: () => void pickRoot() },
    { label: t("set.welcomeDir"), run: () => void openWelcome() },
    ...(appStore.build ? [] : [{ label: t("upd.checkNow"), run: checkUpdatesNow }]),
  ];
  document.querySelectorAll<HTMLButtonElement>("[data-cmd]").forEach((b) => {
    const title = b.title || b.getAttribute("aria-label") || b.dataset.cmd!;
    list.push({ ...fromTitle(title), run: () => b.click() });
  });
  document.querySelectorAll<HTMLButtonElement>(".ai-actions > button, #ai-more-menu button").forEach((b) => {
    const label = b.textContent?.trim();
    if (label) list.push({ label: `AI: ${label}`, hint: b.id === "ai-analyze" ? `${mod}⇧L` : undefined, run: () => { ui.ai = true; apply(); b.click(); } });
  });
  return list;
}
const palette = document.createElement("div");
palette.id = "palette";
palette.hidden = true;
palette.innerHTML = `<input type="text" autocomplete="off" spellcheck="false" /><ul></ul>`;
document.body.append(palette);
let paletteItems: PaletteCmd[] = [], paletteSel = 0;
function renderPalette() {
  const q = fold((palette.querySelector("input") as HTMLInputElement).value).split(/\s+/).filter(Boolean);
  const all = paletteCommands();
  paletteItems = q.length ? all.filter((c) => { const l = fold(c.label); return q.every((w) => l.includes(w)); }) : all;
  paletteSel = Math.min(paletteSel, Math.max(0, paletteItems.length - 1));
  const ul = palette.querySelector("ul")!;
  ul.innerHTML = "";
  paletteItems.forEach((c, i) => {
    const li = document.createElement("li");
    li.classList.toggle("sel", i === paletteSel);
    li.innerHTML = `<span>${escapeHtml(c.label)}</span>${c.hint ? `<kbd>${escapeHtml(c.hint)}</kbd>` : ""}`;
    li.onmousedown = (e) => { e.preventDefault(); runPalette(i); };
    ul.append(li);
  });
  if (!paletteItems.length) ul.innerHTML = `<li class="empty">${t("pal.none")}</li>`;
  ul.querySelector("li.sel")?.scrollIntoView({ block: "nearest" });
}
function openPalette() {
  const input = palette.querySelector("input") as HTMLInputElement;
  input.placeholder = t("pal.placeholder");
  input.value = ""; paletteSel = 0;
  palette.hidden = false;
  renderPalette();
  input.focus();
}
function closePalette(refocus = true) { palette.hidden = true; if (refocus) editor.view.focus(); }
function runPalette(i: number) { const c = paletteItems[i]; closePalette(false); c?.run(); }
palette.querySelector("input")!.addEventListener("input", () => { paletteSel = 0; renderPalette(); });
palette.querySelector("input")!.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); paletteSel = Math.min(paletteSel + 1, paletteItems.length - 1); renderPalette(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); paletteSel = Math.max(paletteSel - 1, 0); renderPalette(); }
  else if (e.key === "Enter") { e.preventDefault(); runPalette(paletteSel); }
  else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
});
palette.querySelector("input")!.addEventListener("blur", () => setTimeout(() => { if (!palette.hidden) closePalette(false); }, 100));
window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (palette.hidden) openPalette(); else closePalette(); }
});

// ---------- Sesja pisania (freewriting / „2k words”) ----------
// Faza 1: piszesz do celu (słowa albo minuty) bez AI, bez biblioteki, opcjonalnie bez cofania.
// Faza 2: po zakończeniu AI pomaga uporządkować surowy tekst — niczego nie przepisuje.
// Statystyki (słowa, minuty, seria dni) zostają lokalnie; tekst sesji nie trafia nigdzie bez Twojego kliknięcia.
interface SessionRecord { date: string; words: number; minutes: number; goal: number; kind: "words" | "minutes"; reached: boolean }
let session: null | {
  start: number; base: number; goal: number; kind: "words" | "minutes"; strict: boolean; reached: boolean;
  note: string | null; restore: { ai: boolean; library: boolean };
  purpose: Purpose; prompts: "off" | "local" | "ai";
  lastTyped: number; asked: boolean; shown: string[]; lastAi: number;
} = null;
// Pytania pomocnicze: po przerwie w pisaniu (gotowe: 20 s, od AI: 30 s), znikają, gdy piszesz dalej
const PROMPT_PAUSE = { local: 20_000, ai: 30_000 };
function showPrompt(q: string) {
  if (!session) return;
  session.shown.push(q);
  const box = $("#session-prompt");
  box.querySelector(".q")!.textContent = q;
  box.hidden = false;
}
function hidePrompt() { $("#session-prompt").hidden = true; }
async function askPrompt(force = false) {
  const s0 = session;
  if (!s0 || s0.prompts === "off") return;
  s0.asked = true;
  if (s0.prompts === "ai" && !missingConfig(settings, "nudge") && autoAiAllowed(settings, "nudge") && (force || Date.now() - s0.lastAi > 60_000)) {
    s0.lastAi = Date.now();
    try {
      const q = (await nudgeQuestion(settings, docLang(), s0.purpose, editor.getContent())).trim().replace(/^["„“]|["”]$/g, "");
      if (session === s0 && q && Date.now() - s0.lastTyped > 3000) showPrompt(q.split("\n")[0].slice(0, 200));
      return;
    } catch { /* bez sieci albo bez klucza — gotowe pytanie */ }
  }
  showPrompt(hasSteps(s0.purpose) ? stepPrompt(uiLang(), s0.purpose, thoughtSection(), s0.shown.slice(-8)) : pickPrompt(uiLang(), s0.purpose, s0.purpose === "sweep" ? s0.shown : s0.shown.slice(-8)));
}
/** Numer kroku ćwiczenia z szablonem = ile nagłówków „## ” jest nad kursorem (0 = pierwszy krok). */
function thoughtSection() {
  const st = editor.view.state;
  const before = st.doc.sliceString(0, st.selection.main.head);
  return Math.max(0, (before.match(/^## /gm) ?? []).length - 1);
}
$("#session-prompt .again").addEventListener("click", () => void askPrompt(true));
$("#session-prompt .close").addEventListener("click", () => { hidePrompt(); editor.view.focus(); });
let sessionTick: number | undefined;
const wordCount = (text: string) => (stripFrontmatter(text).match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;
const sessionWords = () => (session ? Math.max(0, wordCount(editor.getContent()) - session.base) : 0);
const sessionMinutes = () => (session ? (Date.now() - session.start) / 60000 : 0);

// Enter w polu okna z przyciskiem głównym (Zapisz, Start) zatwierdza okno. Domyślnie formularz
// method="dialog" wysyła pierwszy przycisk — czyli „Anuluj” — i po cichu porzuca zmiany.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return;
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || ["button", "submit", "reset", "file"].includes(el.type)) return;
  const primary = el.closest("dialog[open]")?.querySelector<HTMLButtonElement>("menu button.primary");
  if (!primary) return;
  e.preventDefault();
  primary.click();
});

/** „1 day / 3 days”, „1 dzień / 3 dni” */
const dayCount = (n: number) => uiLang() === "pl" ? `${n} ${n === 1 ? "dzień" : "dni"}` : `${n} ${n === 1 ? "day" : "days"}`;

function openSessionDialog() {
  const dlg = $("#session-dialog") as HTMLDialogElement;
  const f = dlg.querySelector("form")!;
  const last = (sessionStats().last ?? { goal: 2000, kind: "words" }) as { goal: number; kind: "words" | "minutes" };
  (f.goal as HTMLInputElement).value = String(last.goal);
  (f.kind as HTMLSelectElement).value = last.kind;
  void store.get<{ purpose: Purpose; prompts: string }>("sessionPrefs").then((p) => {
    if (p) { (f.purpose as HTMLSelectElement).value = (p.purpose as string) === "vent" ? "emotions" : p.purpose; (f.prompts as HTMLSelectElement).value = p.prompts; }
  });
  $("#session-exercises").setAttribute("label", t("session.exercises"));
  $("#session-gtd").setAttribute("label", t("session.gtd"));
  const purposeSel = f.purpose as HTMLSelectElement;
  const showGuide = () => {
    const p = purposeSel.value as Purpose, ex = isExercise(p);
    $("#session-guide").hidden = !ex;
    if (ex) $("#session-guide .guide").textContent = t(`session.guide.${p}`);
    ($("#session-guide .safety") as HTMLElement).hidden = !isTherapy(p);
  };
  // Ćwiczenia mierzymy czasem i pozwalamy poprawiać (zapis myśli to wypełnianie kroków)
  purposeSel.onchange = () => {
    const p = purposeSel.value as Purpose;
    if (isExercise(p)) {
      (f.goal as HTMLInputElement).value = String(EXERCISE_MINUTES[p]);
      (f.kind as HTMLSelectElement).value = "minutes";
      (f.strict as HTMLInputElement).checked = false;
    }
    showGuide();
  };
  showGuide();
  // Pytania od AI a plan: czy liczą się do limitu i ile zostało (gotowe pytania nic nie zużywają)
  const promptsSel = f.prompts as HTMLSelectElement;
  const showPromptsNote = () => {
    const note = $("#session-prompts-note");
    let text = "";
    if (promptsSel.value === "ai") {
      const missing = missingConfig(settings, "nudge"), u = iggyUsage;
      if (missing) text = missing;
      else if (!autoAiAllowed(settings, "nudge")) text = t("session.aiFree");
      else if (viaIggy(settings, "nudge") && u && !u.allowed)
        text = t("session.aiLimit", { when: u.resets_at ? new Date(u.resets_at).toLocaleString(uiLang()) : "—" });
      else if (viaIggy(settings, "nudge")) text = t("session.aiPlan", { percent: Math.round(u?.percent ?? 0) });
    }
    note.textContent = text;
    note.hidden = !text;
  };
  promptsSel.onchange = showPromptsNote;
  showPromptsNote();
  void store.get("sessionPrefs").then(() => { showGuide(); showPromptsNote(); });
  void refreshIggyUsage().then(showPromptsNote);
  dlg.onclose = () => {
    if (dlg.returnValue !== "start") return;
    const goal = Math.max(1, Number((f.goal as HTMLInputElement).value) || 2000);
    const purpose = (f.purpose as HTMLSelectElement).value as Purpose, prompts = (f.prompts as HTMLSelectElement).value as "off" | "local" | "ai";
    store.set("sessionPrefs", { purpose, prompts });
    void startSession(goal, (f.kind as HTMLSelectElement).value as "words" | "minutes",
      (f.querySelector<HTMLInputElement>("input[name=where]:checked")?.value ?? "new") === "new", (f.strict as HTMLInputElement).checked, purpose, prompts);
  };
  dlg.showModal();
}

async function startSession(goal: number, kind: "words" | "minutes", newNote: boolean, strict: boolean, purpose: Purpose = "free", prompts: "off" | "local" | "ai" = "local") {
  if (session) endSession();
  if (newNote && vault.root) {
    const d = new Date();
    const name = `${today(d)} ${pad2(d.getHours())}.${pad2(d.getMinutes())}`;
    const tags = isExercise(purpose) ? `${t("session.tag")}, ${t(`session.tag.${purpose}`)}` : t("session.tag");
    if (purpose === "obituary" || purpose === "horizons") { // procesy celów: własny folder i data przeglądu we właściwościach
      const r = new Date(d); r.setMonth(r.getMonth() + 3);
      const folder = purpose === "obituary" ? t("session.goalsFolder") : t("session.gtdFolder");
      const file = purpose === "obituary" ? today(d) : `${t("session.ex.horizons")} ${today(d)}`;
      await createAndOpen(`${folder}/${file}`, `---\ntags: [${t(`session.tag.${purpose}`)}]\nreview: ${today(r)}\n---\n\n${exerciseTemplate(uiLang(), purpose, today(r))}`);
    } else if (purpose === "sweep") { // zrzut z głowy GTD: lista zadań w folderze GTD
      await createAndOpen(`${t("session.gtdFolder")}/${t("session.ex.sweep")} ${name}`, `---\ntags: [${t("session.tag.sweep")}]\n---\n\n${exerciseTemplate(uiLang(), purpose)}`);
    } else
    await createAndOpen(`${t("session.folder")}/${name}`, `---\ntags: [${tags}]\n---\n\n${isExercise(purpose) ? exerciseTemplate(uiLang(), purpose) : ""}`);
  }
  session = {
    start: Date.now(), base: wordCount(editor.getContent()), goal, kind, strict, reached: false, note: filePath,
    restore: { ai: ui.ai, library: ui.library },
    purpose, prompts, lastTyped: Date.now(), asked: false, shown: [], lastAi: 0,
  };
  ui.ai = false; ui.library = false; apply(); // nic nie rozprasza
  clearTimeout(timer);
  editor.view.dispatch({ selection: { anchor: editor.view.state.doc.length }, effects: EditorView.scrollIntoView(editor.view.state.doc.length, { y: "center" }) });
  editor.view.focus();
  $("#session-status").hidden = false;
  $('[data-cmd="session"]').classList.add("on");
  sessionTick = window.setInterval(updateSession, 1000);
  updateSession();
  if (isExercise(purpose)) {
    if ((hasSteps(purpose) || purpose === "sweep") && newNote) { // kursor w pierwszym kroku szablonu (w zrzucie: za „- [ ] ”)
      const doc = editor.view.state.doc.toString();
      let pos = doc.indexOf("\n\n", doc.indexOf("## ")) + 2;
      if (doc.startsWith("- [ ] ", pos)) pos += 6;
      if (pos > 1) editor.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: "center" }) });
    }
    session.asked = true; // pierwsze pytanie od razu; kolejne po przerwach w pisaniu
    showPrompt(hasSteps(purpose) ? stepPrompt(uiLang(), purpose, thoughtSection(), []) : firstPrompt(uiLang(), purpose));
    if (purpose === "sweep") session.shown.push(firstPrompt(uiLang(), purpose));
  }
  telemetry.track("session.start");
}

function updateSession() {
  if (!session) return;
  const words = sessionWords(), min = sessionMinutes();
  const done = session.kind === "words" ? words / session.goal : min / session.goal;
  const box = $("#session-status");
  (box.querySelector("progress") as HTMLProgressElement).value = Math.min(1, done);
  const time = `${Math.floor(min)}:${pad2(Math.floor((min * 60) % 60))}`;
  box.querySelector("span")!.textContent = session.kind === "words"
    ? t("session.progressWords", { n: words, goal: session.goal, time })
    : t("session.progressMinutes", { n: words, time, goal: session.goal });
  if (session.prompts !== "off" && !session.asked && Date.now() - session.lastTyped > PROMPT_PAUSE[session.prompts]) void askPrompt();
  if (!session.reached && done >= 1) {
    session.reached = true;
    box.classList.add("reached");
    telemetry.track("session.goal");
  }
}

/** Kończy sesję: zapisuje statystyki, przywraca widok i pokazuje narzędzia porządkowania. */
function endSession() {
  if (!session) return;
  clearInterval(sessionTick);
  const s0 = session, words = sessionWords(), minutes = Math.round(sessionMinutes());
  session = null;
  hidePrompt();
  const box = $("#session-status");
  box.hidden = true; box.classList.remove("reached");
  $('[data-cmd="session"]').classList.remove("on");
  const list = (sessionStats().all as SessionRecord[]);
  list.push({ date: today(), words, minutes, goal: s0.goal, kind: s0.kind, reached: s0.reached });
  store.set("writingSessions", list.slice(-1000));
  sessionCache = list.slice(-1000);
  ui.ai = true; ui.library = s0.restore.library; apply();
  if (dirty && filePath) void saveFile();
  showSessionSummary(words, minutes, s0.reached);
}

let sessionCache: SessionRecord[] = [];
function sessionStats() {
  const all = sessionCache;
  const days = new Set(all.map((r) => r.date));
  let streak = 0;
  for (let d = new Date(); ; d.setDate(d.getDate() - 1)) {
    if (days.has(today(d))) streak++;
    else if (streak || today(d) !== today()) break; // dziś jeszcze bez sesji nie przerywa serii
  }
  return {
    all, streak, last: all.length ? all[all.length - 1] : null,
    total: all.reduce((n, r) => n + r.words, 0),
    todayWords: all.filter((r) => r.date === today()).reduce((n, r) => n + r.words, 0),
  };
}

function showSessionSummary(words: number, minutes: number, reached: boolean) {
  const cur = $("#ai-current"), st = sessionStats();
  $("#ai-title").textContent = t("session.title");
  cur.classList.remove("ai-empty");
  cur.innerHTML = `<p class="session-done${reached ? " reached" : ""}">${escapeHtml(t(reached ? "session.doneReached" : "session.done", { n: words, min: minutes }))}</p>
    <p class="hint">${escapeHtml(t("session.stats", { streak: dayCount(st.streak), today: st.todayWords, total: st.total }))}</p>
    <p>${escapeHtml(t("session.next"))}</p>`;
  const row = document.createElement("div");
  row.className = "btn-row session-tools";
  for (const task of ["center", "outline", "atomize"] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t(`ai.${task}`);
    b.title = t(`ai.${task}Hint`);
    b.onclick = () => runSessionTool(task);
    row.append(b);
  }
  cur.append(row);
}

/** Narzędzia porządkowania — działają na całej notatce (także poza sesją). */
function runSessionTool(task: "center" | "outline" | "atomize") {
  return runTask(task, "ai.working", async (cur) => {
    const doc = stripFrontmatter(editor.getContent());
    const names = vault.notes.filter((n) => n.path !== filePath).map((n) => n.name);
    if (task !== "atomize") return await sessionTool(settings, task, docLang(), doc, names, (partial) => { cur.innerHTML = renderAi(partial); });
    cur.innerHTML = `<p class="hint">${escapeHtml(t("ai.working"))}</p>`;
    const raw = await sessionTool(settings, "atomize", docLang(), doc, names, () => {});
    const items = parseCandidates(raw);
    if (!items) { cur.textContent = t("ai.clicheBad"); return null; }
    if (!items.length) { cur.textContent = t("session.noCandidates"); return raw; }
    cur.innerHTML = `<p class="hint">${escapeHtml(t("session.candidatesLead"))}</p>`;
    const source = currentNoteName();
    for (const c of items) {
      const card = document.createElement("div");
      card.className = "candidate";
      const links = c.links.filter((l) => vault.resolve(l));
      card.innerHTML = `<strong>${escapeHtml(c.title)}</strong>` +
        (c.why ? `<p class="hint">${escapeHtml(c.why)}</p>` : "") +
        (c.quote ? `<blockquote>${escapeHtml(c.quote)}</blockquote>` : "") +
        (links.length ? `<p class="small">${links.map((l) => `<a class="ai-link" data-link="${escapeHtml(l)}">${escapeHtml(l)}</a>`).join(" · ")}</p>` : "");
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = t("session.createNote");
      b.onclick = async () => {
        if (!vault.root) { await pickRoot(); if (!vault.root) return; }
        const name = c.title.replace(/[\\/:*?"<>|#^\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
        if (vault.resolve(name)) { b.textContent = t("session.exists"); b.disabled = true; return; }
        // tylko Twoje słowa (cytat) i linki — resztę piszesz sam
        const body = `# ${name}\n\n${c.quote ? `> ${c.quote.replace(/\n/g, "\n> ")}\n\n` : ""}\n\n---\n${t("session.from")} [[${source}]]${links.length ? " · " + links.map((l) => `[[${l}]]`).join(" · ") : ""}\n`;
        await vault.create(name);
        const n = vault.resolve(name);
        if (n) { await writeTextFile(n.path, body); await refreshVault(); }
        b.textContent = t("session.created", { name }); b.disabled = true;
      };
      card.append(b);
      cur.append(card);
    }
    return raw;
  });
}
$("#session-end").onclick = () => endSession();
// ---------- Rename ----------
// Kliknięcie nazwy pliku na pasku zamienia ją w pole edycji. Enter zatwierdza, Esc anuluje.
// Zapisany plik jest od razu przemianowywany na dysku, niezapisany dostaje nazwę do okna zapisu.
const nameEl = $("#filename");
nameEl.title = t("file.renameHint");
function startRename() {
  const current = filePath ? filePath.split(/[\\/]/).pop()! : draftName;
  const input = document.createElement("input");
  input.id = "filename-input";
  input.value = current;
  nameEl.replaceWith(input);
  input.focus();
  input.setSelectionRange(0, current.replace(/\.(md|markdown|txt)$/i, "").length);
  let done = false;
  const finish = async (commit: boolean) => {
    if (done) return; done = true;
    let next = input.value.trim().replace(/[\\/]/g, "-");
    input.replaceWith(nameEl);
    if (commit && next && next !== current) {
      if (!/\.(md|markdown|txt)$/i.test(next)) next += ".md";
      try {
        if (filePath) {
          const target = filePath.slice(0, filePath.length - current.length) + next;
          if (await exists(target)) throw new Error(t("rename.exists", { name: next }));
          await rename(filePath, target);
          await rewriteLinks(filePath, target, false);
          if (favorites.delete(filePath)) { favorites.add(target); store.set("favorites", [...favorites]); }
          filePath = target;
          store.set("lastFile", filePath);
          await refreshVault();
          if (dirty) scheduleAutosave();
        } else {
          draftName = next;
        }
      } catch (e: any) {
        $("#ai-status").textContent = "";
        $("#ai-current").textContent = t("rename.fail", { err: e?.message ?? e });
      }
    }
    setDirty(dirty);
    editor.view.focus();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    if (e.key === "Escape") { e.preventDefault(); finish(false); }
    e.stopPropagation();
  };
  input.onblur = () => finish(true);
}
nameEl.onclick = startRename;
window.addEventListener("keydown", (e) => { if (e.key === "F1") { e.preventDefault(); showWelcomeViewer(() => void openWelcome()); } });
window.addEventListener("keydown", (e) => { if (e.key === "F2") { e.preventDefault(); startRename(); } });

// ---------- UI toggles ----------
function apply() {
  editor.setFocus(ui.focus);
  editor.setTypewriter(ui.typewriter);
  editor.setLive(ui.live);
  document.documentElement.dataset.theme = ui.dark ? "dark" : "light";
  $("#preview").hidden = !ui.preview;
  $("#editor").hidden = ui.preview;
  $("#ai-panel").hidden = !ui.ai;
  $("#library").hidden = !ui.library;
  if (ui.preview) renderPreview();
  document.querySelectorAll<HTMLButtonElement>("[data-cmd]").forEach((b) => {
    const k = b.dataset.cmd as keyof typeof ui;
    if (k in ui) b.classList.toggle("on", k === "focus" ? ui.focus !== "off" : !!ui[k]);
  });
  $('[data-cmd="focus"]').textContent = t(`focus.${ui.focus}`);
  store?.set("ui", ui);
}
const toggle = (k: "typewriter" | "preview" | "ai" | "library" | "live") => { ui[k] = !ui[k]; apply(); if (!ui.preview) editor.view.focus(); };

const RSS_ENABLED = false;
const cmds: Record<string, () => void> = {
  focus: () => {
    const order: FocusMode[] = ["off", "paragraph", "sentence"];
    ui.focus = order[(order.indexOf(ui.focus) + 1) % order.length];
    apply(); editor.view.focus();
  },
  typewriter: () => toggle("typewriter"),
  preview: () => toggle("preview"),
  ai: () => toggle("ai"),
  library: () => toggle("library"),
  live: () => toggle("live"),
  theme: () => { ui.dark = !ui.dark; apply(); },
  settings: openSettings,
  help: () => showWelcomeViewer(() => void openWelcome()),
  history: () => { openHistory(); },
  publish: () => { openPublish(); },
  // Czytnik RSS tymczasowo wyłączony (przycisk ukryty w index.html); włącz: RSS_ENABLED = true i usuń hidden
  reader: () => { if (RSS_ENABLED) openReader(); },
  sync: () => { openSync(); },
  session: () => (session ? endSession() : openSessionDialog()),
};
document.querySelectorAll<HTMLButtonElement>("[data-cmd]").forEach((b) => (b.onclick = () => cmds[b.dataset.cmd!]()));

window.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!mod) return;
  const k = e.key.toLowerCase();
  const map: Record<string, () => void> = e.shiftKey
    ? { w: () => (session ? endSession() : openSessionDialog()), j: () => void openDailyNote(), u: () => openPublish(), d: toggleFavorite, m: cmds.live, e: cmds.library, n: newNote, o: () => { ui.library = true; apply(); ($("#lib-filter") as HTMLInputElement).focus(); }, f: cmds.focus, t: cmds.typewriter, a: cmds.ai, s: () => saveFile(true), l: () => { const p = paragraphAt(editor.view.state.doc, editor.view.state.selection.main.head); if (p) { analyzed.delete(p.text.trim()); runAnalysis(p); } } }
    : { s: () => saveFile(), o: openFile, n: newFile, p: cmds.preview, ",": openSettings };
  if (map[k]) { e.preventDefault(); map[k](); }
});

// ---------- Notatki powitalne ----------
/** Krótki skrót treści (FNV, dwa przebiegi) — tylko do rozpoznania, czy plik jest nietknięty. */
const textHash = (s: string) => {
  let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
/** Skróty dawnych wersji notatek powitalnych (⌘ i Ctrl), które zmieniły się w nowszych wersjach aplikacji. */
const LEGACY_WELCOME = new Set([
  "Attachments/Iggy Research.svg fdg9zb14xr1tn", // logo do wersji 0.1.3
  "AI editor.md 1cfm53vffqvym", "AI editor.md gkzutx1n12m9u",
  "Redaktor AI.md 122cf0zw3yhkx", "Redaktor AI.md 18s1wlh1pvo0av", "Redaktor AI.md 1eu2qal6dphx", "Redaktor AI.md 7i88vwpbuwgf",
  "Redaktor AI.md d5bi8yk8u48z", "Redaktor AI.md echi1v1did8xn", "Redaktor AI.md pi6n0wuxhrih", "Redaktor AI.md rq7erme0fazh",
  "Welcome.md 1o65gvj1vrxgt0", "Welcome.md fxlkinx8ht16", "Witaj.md 1w97iw918ioymu", "Witaj.md 3w8yjb24fi2i",
]);
// Przy pierwszym uruchomieniu w Dokumentach powstaje katalog „Iggy Research” z notatkami
// połączonymi przez [[ ]]. Intro jest zwykłym plikiem, który można edytować albo usunąć.
// W katalogu powitalnym notatki idą w kolejności czytania (Witaj → … → Formatowanie), nie alfabetycznie
const WELCOME_ORDER = Object.keys(welcomeSet().notes);
let welcomeDir: string | null = null;
function welcomeRank(n: Note): number {
  if (!welcomeDir || n.path !== joinPath(welcomeDir, n.rel) || n.rel.includes("/")) return WELCOME_ORDER.length;
  const i = WELCOME_ORDER.indexOf(n.rel);
  return i < 0 ? WELCOME_ORDER.length : i;
}

/** Biblioteka zawsze przechodzi na katalog powitalny: inaczej obrazki się nie wczytują, a [[linki]] tworzą puste notatki w innym folderze. */
async function openWelcome() {
  let dir = (await store.get<string>("welcomeDir")) ?? null;
  if (!dir) {
    let base: string;
    try { base = await documentDir(); } catch { base = await homeDir(); }
    dir = joinPath(base, "Iggy Research");
    store.set("welcomeDir", dir);
  }
  welcomeDir = dir;
  await syncWelcomeDir(dir);
  vault.root = dir; store.set("rootDir", dir);
  ui.library = true; apply(); // widać, że biblioteka zmieniła folder
  await refreshVault();
  await openPath(joinPath(dir, welcomeSet().file), true);
}

/** Uzupełnia i aktualizuje folder powitalny (także przy każdym starcie, w tle — bez zmiany otwartego folderu). */
async function syncWelcomeDir(dir: string) {
  await mkdir(dir, { recursive: true });
  // brakujące notatki odtwarzamy, istniejących (być może zmienionych) nie ruszamy; zestaw w języku interfejsu
  const welcome = welcomeSet();
  for (const [rel, text] of Object.entries(welcome.assets)) {
    const p = joinPath(dir, ...rel.split("/"));
    await mkdir(dirOf(p), { recursive: true });
    if (await exists(p)) {
      // dawne logo, którego nie zmieniałeś, podmieniamy na nowe; inne załączniki zostają
      if (typeof text !== "string" || !LEGACY_WELCOME.has(`${rel} ${textHash(await readTextFile(p))}`)) continue;
    }
    if (typeof text === "string") await writeTextFile(p, text);
    else await writeFile(p, new Uint8Array(await (await fetch(text.url)).arrayBuffer()));
  }
  // Aktualizacja: notatkę, której nie zmieniałeś (ta sama treść, którą zapisaliśmy, albo jedna z dawnych wersji),
  // podmieniamy na nową. Zmienionej przez Ciebie nie ruszamy nigdy.
  const written = (await store.get<Record<string, string>>("welcomeHashes")) ?? {};
  for (const [name, text] of Object.entries(welcome.notes)) {
    const p = joinPath(dir, name);
    if (!(await exists(p))) { await writeTextFile(p, text); written[name] = textHash(text); continue; }
    const cur = textHash(await readTextFile(p));
    if (cur === textHash(text)) { written[name] = cur; continue; }
    if (written[name] === cur || LEGACY_WELCOME.has(`${name} ${cur}`)) { await writeTextFile(p, text); written[name] = textHash(text); }
  }
  // Dawny polski zestaw: nietknięte notatki (i folder załączników, jeśli nie ma w nim nic Twojego) idą do Kosza
  for (const name of [...new Set([...LEGACY_PL].map((x) => x.slice(0, x.lastIndexOf(" "))))]) {
    const p = joinPath(dir, name);
    if (!(await exists(p))) continue;
    const cur = textHash(await readTextFile(p));
    if (LEGACY_PL.has(`${name} ${cur}`) || written[name] === cur) {
      try { await invoke("move_to_trash", { path: p }); delete written[name]; } catch { /* zostaw */ }
    }
  }
  try {
    const ad = joinPath(dir, LEGACY_PL_ASSETS.dir);
    if (await exists(ad)) {
      const names = (await readDir(ad)).map((e) => e.name).filter((n) => n !== ".DS_Store");
      if (names.every((n) => LEGACY_PL_ASSETS.files.includes(n))) await invoke("move_to_trash", { path: ad });
    }
  } catch { /* zostaw */ }
  store.set("welcomeHashes", written);
}
/** Z menu i palety: gdy nie ma okna aktualizacji, wynik idzie do komunikatu. */
const checkUpdatesNow = () => void checkForUpdate(true).then((m) => { if (m && !document.querySelector(".update-dialog")) libInfo(m); });
$("#check-updates").onclick = async () => {
  const btn = $("#check-updates") as HTMLButtonElement, msg = $("#check-updates-msg");
  btn.disabled = true; msg.textContent = t("upd.checking");
  try { msg.textContent = await checkForUpdate(true); } finally { btn.disabled = false; }
};
$("#open-welcome-dir").onclick = async () => {
  ($("#settings-dialog") as HTMLDialogElement).close();
  await openWelcome();
};

// ---------- Modele ----------
async function refreshCatalog(localUrls = settings.localUrls, local = settings.local, force = false) {
  const fresh = await loadCatalog((await store.get<CatalogCache>("modelCatalog")) ?? null, localUrls, local, force);
  if (fresh) await store.set("modelCatalog", fresh);
}
setOnModelUsed((key) => {
  modelRecent = [key, ...modelRecent.filter((k) => k !== key)].slice(0, 8);
  store.set("modelRecent", modelRecent);
});
const picker = createModelPicker($("#model-picker"), {
  favorites: modelFavorites,
  recent: () => modelRecent,
  saveFavorites: () => store.set("modelFavorites", [...modelFavorites]),
  refresh: () => {
    const f = ($("#settings-dialog") as HTMLDialogElement).querySelector("form")!;
    return refreshCatalog(
      { ollama: f.ollamaUrl.value.trim(), lmstudio: f.lmstudioUrl.value.trim() },
      { ollama: f.localOllama.checked, lmstudio: f.localLmstudio.checked }, true);
  },
});

// ---------- Synchronizacja ----------
const sync = new Sync({
  store: () => store,
  root: () => vault.root,
  notes: () => vault.notes,
  assets: () => vault.assets,
  included: (rel) => isSynced(rel),
  device: navigator.platform || "desktop",
  status: (msg, error, onClick) => {
    const el = $("#sync-status");
    el.textContent = `☁ ${msg}`;
    el.classList.toggle("error", !!error);
    el.classList.toggle("clickable", !!onClick);
    el.onclick = onClick ?? null;
  },
  openPlan: (url) => openPlan(url),
  changed: async (paths) => {
    await refreshVault();
    // otwarty plik zmienił się na innym urządzeniu: wczytaj go, o ile nie ma tu niezapisanych zmian
    if (filePath && paths.includes(filePath) && !dirty) {
      try { editor.setContent(await readTextFile(filePath)); setDirty(false); updateStats(); } catch { /* usunięty */ }
    }
  },
});
/**
 * Zakres synchronizacji: lista wyłączeń — folder „Nazwa/” albo pojedyncza notatka „Nazwa/plik.md”.
 * Wyłączone notatki zostają tylko na tym komputerze.
 */
let syncExcluded: string[] = [];
const isSynced = (rel: string) => !syncExcluded.some((e) => (e.endsWith("/") ? rel.startsWith(e) : rel === e));

function renderSyncScope() {
  const box = $("#sync-scope");
  // kopie wyłączonych notatek, które już są na serwerze
  const purge = $("#sync-purge") as HTMLButtonElement;
  sync.excludedOnServer().then((rels) => {
    purge.hidden = !rels.length;
    purge.textContent = t("sync.purge", { n: rels.length });
    purge.onclick = async () => {
      if (!(await ask(t("sync.purgeConfirm", { n: rels.length }), { title: "Iggy Research", kind: "warning" }))) return;
      purge.disabled = true;
      try { const n = await sync.purgeExcluded(); $("#sync-msg").textContent = t("sync.purged", { n }); }
      catch (e: any) { $("#sync-msg").textContent = String(e?.message ?? e); }
      finally { purge.disabled = false; renderSyncScope(); }
    };
  }).catch(() => { purge.hidden = true; });
  box.innerHTML = "";
  if (!vault.root || !vault.notes.length) { box.innerHTML = `<p class="hint">${escapeHtml(t("sync.noRoot"))}</p>`; return; }
  const groups = new Map<string, Note[]>();
  for (const n of vault.notes) {
    if (n.rel.startsWith(".")) continue;
    const top = n.rel.includes("/") ? n.rel.split("/")[0] : "";
    groups.set(top, [...(groups.get(top) ?? []), n]);
  }
  const save = async (widened: boolean) => {
    await store.set("syncExcluded", syncExcluded);
    if (widened) await sync.rewind(); // poszerzony zakres: dociągnij to, co wcześniej pomijaliśmy
    renderSyncScope();
    sync.sync().catch(() => {});
  };
  const toggle = (entry: string, on: boolean) => {
    syncExcluded = on ? syncExcluded.filter((e) => e !== entry) : [...syncExcluded.filter((e) => !(entry.endsWith("/") && e.startsWith(entry))), entry];
    save(on);
  };
  const row = (label: string, entry: string, checked: boolean, disabled = false, cls = "") => {
    const l = document.createElement("label");
    l.className = `row scope-row ${cls}`;
    l.innerHTML = `<input type="checkbox" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}/> <span>${escapeHtml(label)}</span>`;
    l.querySelector("input")!.onchange = (e) => toggle(entry, (e.target as HTMLInputElement).checked);
    return l;
  };
  for (const [top, notes] of [...groups].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, uiLang())))) {
    const det = document.createElement("details");
    det.className = "scope-folder";
    const folderOn = !top || !syncExcluded.includes(`${top}/`);
    const sum = document.createElement("summary");
    if (top) sum.append(row(`📁 ${top}`, `${top}/`, folderOn));
    else sum.textContent = t("sync.rootNotes");
    const off = notes.filter((n) => !isSynced(n.rel)).length;
    sum.insertAdjacentHTML("beforeend", `<small class="hint"> ${notes.length - off}/${notes.length}</small>`);
    det.append(sum);
    for (const n of notes) det.append(row(n.rel.slice(top ? top.length + 1 : 0).replace(/\.(md|markdown)$/i, ""), n.rel, isSynced(n.rel), !folderOn, "scope-note"));
    box.append(det);
  }
}

/** Ustawienia, które jadą między urządzeniami (klucz API zostaje lokalnie). */
const syncedSettings = () => ({
  ai: { models: settings.models, prompt: settings.prompt, debounceMs: settings.debounceMs, autoAnalyze: settings.autoAnalyze, reviewMode: settings.reviewMode },
  appearance, language: langPrefs, autosave, notes: notesPrefs, modelFavorites: [...modelFavorites],
});
async function applySyncedSettings(r: Record<string, any>) {
  if (!r || !r.ai) return;
  settings = migrateSettings({ ...settings, ...r.ai, apiKey: settings.apiKey, local: settings.local, localUrls: settings.localUrls });
  if (r.appearance) { appearance = { ...DEFAULT_APPEARANCE, ...r.appearance }; applyAppearance(appearance); store.set("appearance", appearance); }
  if (r.language) { langPrefs = { ...langPrefs, ...r.language }; store.set("language", langPrefs); applyLanguage(); }
  if (typeof r.autosave === "boolean") { autosave = r.autosave; store.set("autosave", autosave); }
  if (r.notes) { notesPrefs = { ...notesPrefs, ...r.notes }; store.set("notesPrefs", notesPrefs); }
  for (const k of r.modelFavorites ?? []) modelFavorites.add(k);
  store.set("modelFavorites", [...modelFavorites]);
  await store.set("settings", settings);
}

function openSync() {
  const dlg = $("#sync-dialog") as HTMLDialogElement;
  const f = dlg.querySelector("form")!;
  const msg = $("#sync-msg"), gitMsg = $("#git-msg");
  const show = async () => {
    const acc = sync.account;
    void refreshIggyUsage(); // logowanie / wylogowanie zmienia dostęp do AI w planie
    $("#sync-out").hidden = !!acc; $("#sync-in").hidden = !acc;
    $("#sync-scope-wrap").hidden = !acc;
    if (acc) renderSyncScope();
    msg.textContent = "";
    if (!acc) return;
    $("#sync-who").textContent = t("sync.who", { user: acc.username, server: acc.server });
    const unlockBtn = $("#sync-unlock"), offBtn = $("#sync-e2e-off"), state = $("#sync-e2e-state");
    try {
      const st = await sync.serverState();
      state.textContent = t(!st.e2e ? "sync.e2eOffState" : sync.e2eUnlocked ? "sync.e2eOnState" : "sync.e2eLocked");
      unlockBtn.textContent = t(st.e2e ? "sync.unlock" : "sync.enable");
      unlockBtn.hidden = !!st.e2e && sync.e2eUnlocked;
      (f.passphrase as HTMLInputElement).hidden = unlockBtn.hidden;
      offBtn.hidden = !st.e2e;
    } catch (e: any) { showError(msg, e); }
  };
  const run = async (fn: () => Promise<unknown>) => {
    dlg.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try { await fn(); } catch (e: any) { showError(msg, e); }
    finally { dlg.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
  };
  // serwer: na stałe iggy-research.com; własny tylko w zwiniętej opcji „zaawansowane” (puste = domyślny)
  const customServer = sync.account && sync.account.server !== DEFAULT_SERVER ? sync.account.server : "";
  (f.server as HTMLInputElement).value = customServer || (f.server as HTMLInputElement).value;
  (dlg.querySelector(".sync-advanced") as HTMLDetailsElement).open = !!(f.server as HTMLInputElement).value;
  (f.gitRemote as HTMLInputElement).value = gitRemote;
  // Logowanie bez haseł: e-mail → 6-cyfrowy kod z maila (konto powstaje przy pierwszym logowaniu)
  const codeRow = $("#sync-code-row"), loginBtn = $("#sync-login"), resendBtn = $("#sync-resend");
  const resetLogin = () => { codeRow.hidden = true; resendBtn.hidden = true; loginBtn.textContent = t("sync.sendCode"); (f.code as HTMLInputElement).value = ""; };
  if (!sync.account) resetLogin();
  const sendCode = () => run(async () => {
    const server = f.server.value.trim() || DEFAULT_SERVER, email = f.email.value.trim();
    if (!email) { msg.textContent = t("sync.fillFields"); return; }
    // link z maila zaloguje aplikację: verifier zostaje tutaj, serwer dostaje sha256(verifier)
    const { verifier, challenge } = await newHandoff();
    pendingHandoff = { server, verifier };
    await sync.requestCode(server, email, uiLang(), challenge);
    codeRow.hidden = false; resendBtn.hidden = false;
    loginBtn.textContent = t("sync.login");
    msg.textContent = t("sync.codeSent", { email });
    (f.code as HTMLInputElement).focus();
  });
  // Google / Apple: logowanie w przeglądarce, powrót przez iggyresearch://auth?code=… (patrz handleDeepLink)
  const socialRow = $("#sync-social"), browserBtn = $("#sync-browser");
  sync.providers(f.server.value.trim() || DEFAULT_SERVER).then((p) => {
    const names = [p.google && "Google", p.apple && "Apple"].filter(Boolean);
    socialRow.hidden = !names.length || !!sync.account;
    browserBtn.textContent = t("sync.browserLogin", { providers: names.join(" / ") });
  }).catch(() => { socialRow.hidden = true; });
  browserBtn.onclick = () => run(async () => {
    const server = f.server.value.trim() || DEFAULT_SERVER;
    const { verifier, challenge } = await newHandoff();
    pendingHandoff = { server, verifier };
    await openUrl(`${server}/login?desktop=1&challenge=${challenge}`);
    msg.textContent = t("sync.browserWaiting");
  });
  const login = () => run(async () => {
    if (codeRow.hidden) return sendCode();
    const server = f.server.value.trim() || DEFAULT_SERVER, email = f.email.value.trim(), code = (f.code as HTMLInputElement).value.trim();
    if (!/^\d{6}$/.test(code)) { msg.textContent = t("sync.codeFormat"); return; }
    await sync.login(server, email, code);
    resetLogin();
    await afterLogin();
  });
  afterLoginHook = async () => { await afterLogin(); };
  const afterLogin = async () => {
    const remote = await sync.pullSettings().catch(() => null);
    if (remote && Object.keys(remote).length) await applySyncedSettings(remote);
    else await sync.pushSettings(syncedSettings());
    sync.startAuto();
    await show();
    await sync.sync().catch(() => {});
  };
  loginBtn.onclick = () => login();
  resendBtn.onclick = () => { (f.code as HTMLInputElement).value = ""; codeRow.hidden = true; sendCode(); };
  (f.code as HTMLInputElement).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); login(); } };
  (f.email as HTMLInputElement).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); login(); } };
  $("#sync-now").onclick = async () => {
    telemetry.track("sync.run");
    const btn = $("#sync-now") as HTMLButtonElement, st = $("#sync-now-status");
    const say = (cls: string, text: string, spin = false) => {
      st.hidden = false; st.className = `sync-now-status ${cls}`;
      st.innerHTML = spin ? `<span class="spinner" aria-hidden="true"></span>` : "";
      st.append(text);
    };
    msg.textContent = "";
    btn.classList.add("busy");
    say("busy", t("sync.busy"), true);
    dlg.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      const r = await sync.sync();
      const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (!r.ok) say("err", r.message);
      else say("ok", `✓ ${t("sync.okAt", { time })} · ${r.down || r.up ? t("sync.counts", { down: r.down, up: r.up }) : t("sync.upToDate")}`);
    } catch (e: any) {
      say("err", t("sync.failed", { err: e?.message ?? e }));
    } finally {
      btn.classList.remove("busy");
      dlg.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  };
  $("#sync-plan").onclick = () => openPlan(`${(sync.account?.server ?? "https://iggy-research.com").replace(/\/+$/, "")}/app/plan`, t("iap.intro"));
  $("#sync-logout").onclick = () => run(async () => { await sync.logout(); $("#sync-status").textContent = ""; await show(); });
  $("#sync-delete").onclick = async () => {
    if (!(await ask(t("sync.deleteAsk"), { title: "Iggy Research", kind: "warning" }))) return;
    $("#sync-delete-row").hidden = false;
    (f.deleteConfirm as HTMLInputElement).placeholder = sync.account?.username ?? "";
    (f.deleteConfirm as HTMLInputElement).focus();
  };
  $("#sync-delete-confirm").onclick = () => run(async () => {
    const apple = await sync.deleteAccount((f.deleteConfirm as HTMLInputElement).value);
    (f.deleteConfirm as HTMLInputElement).value = "";
    $("#sync-delete-row").hidden = true;
    $("#sync-status").textContent = "";
    await show();
    $("#sync-msg").textContent = t(apple ? "sync.deletedApple" : "sync.deleted");
  });
  $("#sync-unlock").onclick = () => run(async () => {
    const pass = (f.passphrase as HTMLInputElement).value;
    if (pass.length < 8) { msg.textContent = t("sync.passphrase") + ": min. 8"; return; }
    const st = await sync.serverState();
    if (!st.e2e && !(await ask(t("sync.e2eOnConfirm"), { title: "Iggy Research", kind: "warning" }))) return;
    await sync.unlock(pass);
    (f.passphrase as HTMLInputElement).value = "";
    await show();
    await sync.sync();
  });
  $("#sync-e2e-off").onclick = () => run(async () => {
    if (!(await ask(t("sync.e2eOffConfirm"), { title: "Iggy Research", kind: "warning" }))) return;
    await sync.disableE2E();
    await show();
    await sync.sync();
  });
  $("#git-sync").onclick = () => run(async () => {
    if (!vault.root) { gitMsg.textContent = t("sync.noRoot"); return; }
    gitRemote = (f.gitRemote as HTMLInputElement).value.trim();
    store.set("gitRemote", gitRemote);
    if (dirty && filePath) await saveFile();
    gitMsg.textContent = t("sync.gitRunning");
    telemetry.track("sync.git");
    try {
      gitMsg.textContent = await invoke<string>("git_sync", {
        root: vault.root, remote: gitRemote || null, message: `Iggy: ${new Date().toLocaleString()}`,
      });
      await refreshVault();
    } catch (e: any) { gitMsg.textContent = String(e); }
  });
  show();
  dlg.showModal();
}
let gitRemote = "";

// Logowanie przez przeglądarkę (Google/Apple) i linkiem z maila: verifier zna tylko ta aplikacja;
// strona i serwer dostają sha256(verifier)
let pendingHandoff: { server: string; verifier: string } | null = null;
async function newHandoff() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" }[c]!));
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { verifier, challenge };
}
let afterLoginHook: (() => Promise<void>) | null = null;
async function handleDeepLink(urls: string[]) {
  for (const raw of urls) {
    let u: URL;
    try { u = new URL(raw); } catch { continue; }
    if (u.protocol !== "iggyresearch:" || u.hostname !== "auth") continue;
    const code = u.searchParams.get("code");
    if (!code || !pendingHandoff) continue;
    const { server, verifier } = pendingHandoff;
    pendingHandoff = null;
    try {
      await sync.redeemHandoff(server, code, verifier);
      await getCurrentWindow().setFocus().catch(() => {});
      if (afterLoginHook) await afterLoginHook();
      else { sync.startAuto(); sync.sync().catch(() => {}); }
    } catch (e: any) {
      $("#sync-status").textContent = `☁ ${e?.message ?? e}`;
    }
  }
}
onOpenUrl(handleDeepLink).catch(() => {});
/** Błąd w okienku; gdy serwer wymaga planu — z przyciskiem do strony planu. */
function showError(el: HTMLElement, e: any) {
  el.textContent = String(e?.message ?? e);
  if (e instanceof PlanRequiredError) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "link";
    b.textContent = t("plan.see");
    b.onclick = () => openPlan(e.url);
    el.append(" ", b);
  }
}

/** Plan: w buildzie Mac App Store okno zakupu w aplikacji, w pozostałych strona planu w przeglądarce. */
function openPlan(url: string, intro?: string) {
  if (appStore.build) {
    const acc = sync.account;
    void showPlanDialog(acc && { server: acc.server, token: acc.token }, () => { sync.sync().catch(() => {}); }, intro);
  } else openUrl(url).catch(() => {});
}

const DEFAULT_SERVER = "https://iggy-research.com"; // serwer Iggy; własny (self-hosting) w opcjach zaawansowanych
const telemetry = new Telemetry(() => store, DEFAULT_SERVER);

// ---------- Publikacja ----------
/** Rozwiązywanie osadzeń względem dowolnej notatki (jak podgląd, ale nie tylko dla otwartego pliku). */
const resolveFor = (notePath: string) => (raw: string): string | null => {
  let ref = raw;
  try { ref = decodeURI(raw); } catch { /* */ }
  if (isAbsolute(ref)) return ref;
  const asset = vault.resolveAsset(ref);
  if (asset) return asset.path;
  return joinPath(dirOf(notePath), ...ref.split(/[\\/]/));
};
let publishCfg = { wp: { url: "", user: "", appPassword: "" }, ghost: { url: "", adminKey: "" }, site: { title: "", url: "" } };

async function openPublish() {
  const dlg = $("#publish-dialog") as HTMLDialogElement;
  const f = dlg.querySelector("form")!;
  const msg = $("#pub-msg");
  msg.textContent = "";
  const tabs = dlg.querySelectorAll<HTMLButtonElement>("[data-pub]");
  const showTab = (name: string) => {
    tabs.forEach((b) => b.classList.toggle("active", b.dataset.pub === name));
    dlg.querySelectorAll<HTMLElement>("[data-pub-pane]").forEach((p) => (p.hidden = p.dataset.pubPane !== name));
  };
  tabs.forEach((b) => (b.onclick = () => showTab(b.dataset.pub!)));
  showTab(sync.account ? "iggy" : "export");
  dlg.showModal();
  if (dirty && filePath) await saveFile();
  if (!filePath) { msg.textContent = t("pub.needSaved"); return; }
  const path = filePath, text = editor.getContent();
  const target = historyTarget(path);
  const name = fileName(path).replace(/\.(md|markdown|txt)$/i, "");
  const meta = pub.noteMeta(text, name);
  $("#pub-note").textContent = target.rel;
  const resolve = resolveFor(path);
  const run = async (fn: () => Promise<string | void>) => {
    dlg.querySelectorAll<HTMLButtonElement>("button").forEach((b) => (b.disabled = true));
    msg.textContent = t("pub.working");
    try { msg.textContent = (await fn()) ?? ""; } catch (e: any) { showError(msg, e); }
    finally { dlg.querySelectorAll<HTMLButtonElement>("button").forEach((b) => (b.disabled = false)); }
  };
  const linkMsg = (key: "pub.published" | "pub.sent", url: string) => t(key, { url });

  // Szkic do komentowania
  const acc = sync.account;
  $("#draft-login").hidden = !!acc;
  $("#draft-form").hidden = !acc;
  let draft: pub.SharedDraft | null = null;
  const syncDraft = () => {
    $("#draft-share").textContent = t(draft ? "draft.update" : "draft.share");
    for (const id of ["#draft-link", "#draft-copy", "#draft-show", "#draft-close"]) $(id).hidden = !draft;
    ($("#draft-url") as HTMLInputElement).value = draft?.url ?? "";
    $("#draft-show").textContent = t("draft.show", { n: draft?.comments.length ?? 0 });
  };
  syncDraft();
  if (acc) {
    pub.findDraft(acc, target.rel).then((d) => { if (filePath === path) { draft = d; syncDraft(); } }).catch(() => {});
    $("#draft-share").onclick = () => run(async () => {
      draft = await pub.shareDraft(acc, target.rel, meta.title, meta.body);
      telemetry.track("draft.share");
      syncDraft();
      return t(pub.embedRefs(meta.body).length ? "draft.sharedImages" : "draft.shared");
    });
    $("#draft-copy").onclick = () => run(async () => { await navigator.clipboard.writeText(draft!.url); return t("draft.copied"); });
    $("#draft-show").onclick = () => run(async () => {
      draft = await pub.findDraft(acc, target.rel);
      syncDraft();
      if (!draft?.comments.length) return t("draft.noComments");
      dlg.close();
      ui.ai = true; apply();
      const cur = $("#ai-current");
      cur.classList.remove("ai-empty");
      $("#ai-title").textContent = t("draft.tab");
      $("#ai-status").textContent = "";
      showQuotes(cur, editor.getContent(), draft.comments.map((c) => ({ quote: c.quote, why: c.text, author: c.name })), "cm-draft", "draft.comments", "draft.noComments");
    });
    $("#draft-close").onclick = () => run(async () => {
      if (!draft || !(await ask(t("draft.closeConfirm", { n: draft.comments.length }), { title: "Iggy Research" }))) return "";
      await pub.closeDraft(acc, draft.id);
      draft = null; syncDraft();
      return t("draft.closed");
    });
  }

  // Blog Iggy
  $("#pub-iggy-login").hidden = !!acc;
  $("#pub-iggy-form").hidden = !acc;
  let existing: pub.IggyPost | null = null;
  const btn = $("#pub-iggy"), off = $("#pub-iggy-off");
  $("#pub-tags").textContent = meta.tags.length ? t("pub.tags", { tags: meta.tags.map((x) => "#" + x).join(" ") }) : "";
  // Blog = folder główny notatki w bibliotece (Eseje/2026/Plik.md → blog „Eseje”); notatka bez folderu wybiera blog sama
  const topFolder = target.inVault && target.rel.includes("/") ? target.rel.split("/")[0] : "";
  const blogInput = f.pubBlog as HTMLInputElement, urlEl = $("#pub-url");
  const showUrl = () => {
    const blog = pub.slugify(blogInput.value || ""), post = pub.slugify((f.pubSlug as HTMLInputElement).value || name);
    urlEl.textContent = acc && blogInput.value.trim() ? `${acc.server.replace(/^https?:\/\//, "")}/@${acc.username}/${blog}/${post}` : t("pub.needBlog");
  };
  blogInput.oninput = showUrl;
  (f.pubSlug as HTMLInputElement).oninput = showUrl;
  const fill = () => {
    blogInput.value = blogInput.value || topFolder; // przy istniejącym wpisie nadpisze to folder jego bloga (lista niżej)
    (f.pubTitle as HTMLInputElement).value = existing?.title ?? meta.title;
    (f.pubSlug as HTMLInputElement).value = existing?.slug ?? pub.slugify(name);
    (f.pubKind as HTMLSelectElement).value = existing?.kind ?? "post";
    (f.pubVisibility as HTMLSelectElement).value = existing && existing.visibility !== "private" ? existing.visibility : "public";
    btn.textContent = t(existing ? "pub.update" : "pub.publish");
    off.hidden = !existing || existing.visibility === "private";
    showUrl();
  };
  fill();
  if (acc) {
    existing = await pub.findIggyPost(acc, target.rel).catch(() => null);
    // podpowiedzi: istniejące blogi autora
    pub.listIggyBlogs(acc).then((blogs) => {
      $("#pub-blogs").innerHTML = blogs.map((b) => `<option value="${escapeHtml(b.folder || b.title)}">${escapeHtml(b.base_url)}</option>`).join("");
      const mine = existing && blogs.find((b) => b.id === existing!.blog);
      if (mine) { blogInput.value = mine.folder || mine.title; showUrl(); }
    }).catch(() => {});
    fill();
    if (existing && existing.visibility !== "private") msg.textContent = linkMsg("pub.published", existing.url);
    btn.onclick = () => run(async () => {
      const title = f.pubTitle.value.trim(), slug = pub.slugify(f.pubSlug.value || name);
      const blogFolder = blogInput.value.trim();
      if (!blogFolder) return t("pub.needBlog");
      const kind = f.pubKind.value as "post" | "garden";
      telemetry.track("publish.iggy");
      existing = await pub.publishIggy(acc, {
        // notatka w ogrodzie ma tytuł = nazwa pliku, żeby [[linki]] innych notatek do niej trafiały
        title: kind === "garden" && !f.pubTitle.value.trim() ? name : title || name, slug, kind,
        visibility: f.pubVisibility.value, tags: meta.tags, blogFolder, md: meta.body, source: target.rel, resolve, date: meta.date,
      }, existing);
      fill();
      if (existing.visibility === "private") return t("pub.unpublished");
      let extra = "";
      if ((f.pubNewsletter as HTMLInputElement).checked && existing.kind === "post" && existing.visibility === "public") {
        const r = await fetch(`${acc.server}/api/posts/${existing.id}/send-newsletter`, { method: "POST", headers: { Authorization: `Token ${acc.token}` } });
        const body = await r.json().catch(() => ({}));
        extra = r.ok ? ` · ${t("pub.newsletterQueued", { n: body.queued ?? 0 })}` : ` · ${body.detail ?? r.status}`;
        (f.pubNewsletter as HTMLInputElement).checked = false;
      }
      return linkMsg("pub.published", existing.url) + extra;
    });
    off.onclick = () => run(async () => {
      if (!existing) return;
      existing = await pub.unpublishIggy(acc, existing);
      fill();
      return t("pub.unpublished");
    });

    // Cały folder jednym kliknięciem: każda notatka z folderu głównego jako wpis w blogu o nazwie folderu
    const folderBtn = $("#pub-folder") as HTMLButtonElement;
    const folderNotes = topFolder ? vault.notes.filter((n) => n.rel.startsWith(`${topFolder}/`)) : [];
    folderBtn.hidden = folderNotes.length < 2;
    folderBtn.textContent = t("pub.folder", { folder: topFolder, n: folderNotes.length });
    folderBtn.onclick = () => run(async () => {
      const kind = f.pubKind.value as "post" | "garden", visibility = f.pubVisibility.value as pub.IggyPost["visibility"];
      if (!(await ask(t("pub.folderConfirm", { n: folderNotes.length, folder: topFolder, visibility: t(`pub.${visibility}`) }), { title: "Iggy Research" }))) return "";
      if (dirty && filePath) await saveFile();
      telemetry.track("publish.iggy");
      const failed: string[] = [];
      let done = 0;
      for (const n of folderNotes) {
        msg.textContent = t("pub.folderProgress", { done, n: folderNotes.length });
        try {
          const md = await readTextFile(n.path);
          const m = pub.noteMeta(md, n.name);
          const prev = await pub.findIggyPost(acc, n.rel).catch(() => null);
          await pub.publishIggy(acc, {
            title: kind === "garden" ? n.name : m.title, slug: prev?.slug ?? pub.slugify(n.name), kind, visibility,
            tags: m.tags, blogFolder: topFolder, md, source: n.rel, resolve: resolveFor(n.path), date: m.date,
          }, prev);
          done++;
        } catch (e: any) {
          if (e instanceof PlanRequiredError) throw e;
          failed.push(`${n.name}: ${e?.message ?? e}`);
        }
      }
      existing = await pub.findIggyPost(acc, target.rel).catch(() => existing);
      fill();
      return t("pub.folderDone", { done, n: folderNotes.length }) + (failed.length ? ` · ${failed.join(" · ")}` : "");
    });
  }

  // Eksport
  const note = { path, rel: target.rel, name, text };
  const pickDir = () => open({ directory: true, multiple: false, defaultPath: vault.root ?? undefined }) as Promise<string | null>;
  $("#exp-md").onclick = () => run(async () => {
    const dir = await pickDir(); if (!dir) return "";
    telemetry.track("publish.export"); await pub.exportMarkdown(note, dir, resolve); return t("pub.exported", { dir });
  });
  $("#exp-html").onclick = () => run(async () => {
    const dir = await pickDir(); if (!dir) return "";
    telemetry.track("publish.export"); await pub.exportHtml(note, dir, resolve); return t("pub.exported", { dir });
  });
  (f.siteTitle as HTMLInputElement).value = publishCfg.site.title || (vault.root ? fileName(vault.root) : "");
  (f.siteUrl as HTMLInputElement).value = publishCfg.site.url;
  $("#exp-site").onclick = () => run(async () => {
    if (!vault.root) return t("sync.noRoot");
    const dir = await pickDir(); if (!dir) return "";
    publishCfg.site = { title: f.siteTitle.value.trim(), url: f.siteUrl.value.trim() };
    store.set("publishCfg", publishCfg);
    const notes: pub.ExportNote[] = [];
    for (const n of vault.notes) {
      try { notes.push({ ...n, text: await readTextFile(n.path), mtime: (await stat(n.path)).mtime ?? undefined }); } catch { /* */ }
    }
    const count = await pub.exportSite(notes, dir, { title: publishCfg.site.title || "Iggy", siteUrl: publishCfg.site.url, resolveFor: (n) => resolveFor(n.path) });
    return t("pub.exportedSite", { n: count, dir });
  });

  // WordPress i Ghost
  (f.wpUrl as HTMLInputElement).value = publishCfg.wp.url; (f.wpUser as HTMLInputElement).value = publishCfg.wp.user;
  (f.wpPass as HTMLInputElement).value = publishCfg.wp.appPassword;
  (f.ghostUrl as HTMLInputElement).value = publishCfg.ghost.url; (f.ghostKey as HTMLInputElement).value = publishCfg.ghost.adminKey;
  $("#pub-wp").onclick = () => run(async () => {
    publishCfg.wp = { url: f.wpUrl.value.trim(), user: f.wpUser.value.trim(), appPassword: f.wpPass.value };
    if (!publishCfg.wp.url || !publishCfg.wp.user || !publishCfg.wp.appPassword) return t("pub.fill");
    store.set("publishCfg", publishCfg);
    telemetry.track("publish.wordpress");
    return linkMsg("pub.sent", await pub.publishWordPress(publishCfg.wp, meta.title, text, resolve, f.wpStatus.value));
  });
  $("#pub-ghost").onclick = () => run(async () => {
    publishCfg.ghost = { url: f.ghostUrl.value.trim(), adminKey: f.ghostKey.value.trim() };
    if (!publishCfg.ghost.url || !publishCfg.ghost.adminKey) return t("pub.fill");
    store.set("publishCfg", publishCfg);
    telemetry.track("publish.ghost");
    return linkMsg("pub.sent", await pub.publishGhost(publishCfg.ghost, meta.title, meta.tags, text, resolve, f.ghostStatus.value));
  });
  $("#pub-copy").onclick = () => run(async () => { telemetry.track("publish.substack"); await pub.copyHtml(meta.title, text); return t("pub.copied"); });
}

// ---------- Czytnik RSS ----------
let feeds: rss.Feed[] = [];
let readItems = new Set<string>();
const feedItems = new Map<string, rss.Item[]>();

async function openReader() {
  const dlg = $("#reader-dialog") as HTMLDialogElement;
  const f = dlg.querySelector("form")!;
  const feedList = $("#rss-feeds"), itemList = $("#rss-items"), article = $("#rss-article"), msg = $("#rss-msg");
  const openBtn = $("#rss-open") as HTMLButtonElement, noteBtn = $("#rss-note") as HTMLButtonElement;
  let current: string | null = null; // null = wszystkie kanały
  let chosen: rss.Item | null = null;
  const saveFeeds = () => { store.set("rssFeeds", feeds); };
  const renderFeeds = () => {
    feedList.innerHTML = "";
    if (!feeds.length) { feedList.innerHTML = `<li class="empty">${escapeHtml(t("rss.noFeeds"))}</li>`; return; }
    const unread = (url: string | null) => [...feedItems.entries()].filter(([u]) => !url || u === url)
      .reduce((n, [, items]) => n + items.filter((i) => !readItems.has(i.id)).length, 0);
    const entry = (label: string, url: string | null) => {
      const li = document.createElement("li");
      const n = unread(url);
      li.innerHTML = `<span>${escapeHtml(label)}</span>${n ? `<small>${n}</small>` : ""}`;
      li.classList.toggle("selected", current === url);
      li.onclick = () => { current = url; renderFeeds(); renderItems(); };
      if (url) {
        const rm = document.createElement("button");
        rm.type = "button"; rm.className = "rss-rm"; rm.textContent = "×"; rm.title = t("rss.remove");
        rm.onclick = (e) => { e.stopPropagation(); feeds = feeds.filter((x) => x.url !== url); feedItems.delete(url); if (current === url) current = null; saveFeeds(); renderFeeds(); renderItems(); };
        li.append(rm);
      }
      feedList.append(li);
    };
    entry(t("rss.all"), null);
    for (const fd of feeds) entry(fd.title, fd.url);
  };
  const renderItems = () => {
    itemList.innerHTML = "";
    const items = [...feedItems.entries()].filter(([u]) => !current || u === current).flatMap(([, i]) => i)
      .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0)).slice(0, 300);
    for (const it of items) {
      const li = document.createElement("li");
      const feedTitle = feeds.find((x) => x.url === it.feed)?.title ?? "";
      li.innerHTML = `${escapeHtml(it.title || it.link)}<small>${escapeHtml(feedTitle)}${it.date ? " · " + it.date.toLocaleDateString(uiLang()) : ""}</small>`;
      li.classList.toggle("unread", !readItems.has(it.id));
      li.classList.toggle("selected", chosen?.id === it.id);
      li.onclick = () => {
        chosen = it;
        readItems.add(it.id); store.set("rssRead", [...readItems].slice(-5000));
        telemetry.track("rss.read");
        article.classList.remove("hint");
        article.innerHTML = `<h3>${escapeHtml(it.title)}</h3><p class="hint">${escapeHtml([it.author, it.date?.toLocaleString(uiLang())].filter(Boolean).join(" · "))}</p>${rss.sanitize(it.html, it.link || it.feed)}`;
        openBtn.disabled = !it.link; noteBtn.disabled = false;
        renderFeeds(); renderItems();
      };
      itemList.append(li);
    }
  };
  const refresh = async () => {
    msg.textContent = t("rss.loading");
    const failed: string[] = [];
    await Promise.all(feeds.map(async (fd) => {
      try { feedItems.set(fd.url, await rss.fetchFeed(fd)); } catch { failed.push(fd.title); }
    }));
    msg.textContent = failed.length ? t("rss.failed", { feeds: failed.join(", ") }) : "";
    renderFeeds(); renderItems();
  };
  $("#rss-add").onclick = async () => {
    const url = (f.feedUrl as HTMLInputElement).value.trim();
    if (!url) return;
    msg.textContent = t("rss.loading");
    try {
      const fd = await rss.discover(url);
      if (!feeds.some((x) => x.url === fd.url)) feeds.push(fd);
      saveFeeds();
      feedItems.set(fd.url, await rss.fetchFeed(fd));
      (f.feedUrl as HTMLInputElement).value = "";
      current = fd.url; msg.textContent = "";
      renderFeeds(); renderItems();
    } catch (e: any) { msg.textContent = e?.message === "not-found" ? t("rss.notFound") : String(e?.message ?? e); }
  };
  (f.feedUrl as HTMLInputElement).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("#rss-add").click(); } };
  $("#rss-refresh").onclick = refresh;
  // linki w artykule otwieramy w przeglądarce systemowej, nie w oknie aplikacji
  article.onclick = (e) => {
    const a = (e.target as HTMLElement).closest("a");
    if (a?.href) { e.preventDefault(); openUrl(a.href).catch(() => {}); }
  };
  openBtn.onclick = () => { if (chosen?.link) openUrl(chosen.link).catch(() => {}); };
  noteBtn.onclick = async () => {
    if (!chosen) return;
    if (!vault.root) { await pickRoot(); if (!vault.root) return; }
    const it = chosen, feedTitle = feeds.find((x) => x.url === it.feed)?.title ?? it.feed;
    const name = (it.title || t("rss.source")).replace(/[\\/:*?"<>|#^\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    await leaveCurrent();
    const note = await vault.create(`${t("rss.sources")}/${name}`);
    telemetry.track("rss.save");
    const meta = [`[${feedTitle}](${it.link || it.feed})`, it.author, it.date?.toLocaleDateString(uiLang())].filter(Boolean).join(" · ");
    const body = rss.htmlToMarkdown(it.html).split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n");
    await writeTextFile(note.path, `# ${it.title || name}\n\n${t("rss.from")}: ${meta}\n\n${body}\n\n## ${t("rss.myThoughts")}\n\n`);
    await refreshVault();
    dlg.close();
    await openPath(note.path, true);
    const end = editor.view.state.doc.length;
    editor.view.dispatch({ selection: { anchor: end } });
    editor.view.focus();
  };
  renderFeeds(); renderItems();
  dlg.showModal();
  if (feeds.length && !feedItems.size) await refresh();
}

// ---------- Historia wersji ----------
/** Gdzie trzymać historię pliku: w bibliotece, jeśli do niej należy, inaczej obok pliku. */
function historyTarget(path: string) {
  const rel = vault.root && path.startsWith(vault.root) ? path.slice(vault.root.length).replace(/^[\\/]+/, "").replace(/\\/g, "/") : null;
  return rel ? { base: vault.root!, rel, inVault: true } : { base: dirOf(path), rel: fileName(path), inVault: false };
}

async function openHistory() {
  const dlg = $("#history-dialog") as HTMLDialogElement;
  const list = $("#hist-list"), preview = $("#hist-preview"), restore = $("#hist-restore") as HTMLButtonElement;
  list.innerHTML = ""; preview.textContent = t("hist.pick"); restore.disabled = true;
  dlg.showModal();
  if (!filePath) { preview.textContent = t("hist.unsaved"); $("#hist-file").textContent = ""; return; }
  const target = historyTarget(filePath);
  $("#hist-file").textContent = target.rel;
  type Item = { label: string; sub: string; date: Date; load: () => Promise<string> };
  const items: Item[] = [];
  for (const snap of await listSnapshots(target.base, target.rel).catch(() => [])) {
    items.push({ label: snap.date.toLocaleString(), sub: t("hist.local"), date: snap.date, load: () => readSnapshot(snap) });
  }
  if (sync.account && target.inVault) {
    try {
      for (const v of await sync.versions(target.rel)) {
        if (v.current) continue;
        items.push({
          label: new Date(v.created_at).toLocaleString(),
          sub: t("hist.server", { v: v.version, device: v.device ? ` · ${v.device}` : "" }) + (v.deleted ? ` ${t("hist.deleted")}` : ""),
          date: new Date(v.created_at), load: async () => v.content,
        });
      }
    } catch { /* offline albo notatki nie ma jeszcze na serwerze */ }
  }
  items.sort((a, b) => b.date.getTime() - a.date.getTime());
  if (!items.length) { preview.textContent = t("hist.empty"); return; }
  let chosen: string | null = null;
  for (const it of items) {
    const li = document.createElement("li");
    li.innerHTML = `${escapeHtml(it.label)}<small>${escapeHtml(it.sub)}</small>`;
    li.onclick = async () => {
      list.querySelectorAll("li").forEach((x) => x.classList.toggle("selected", x === li));
      chosen = await it.load();
      preview.textContent = chosen;
      restore.disabled = false;
    };
    list.append(li);
  }
  restore.onclick = async () => {
    if (chosen === null || !filePath) return;
    await snapshot(target.base, target.rel, editor.getContent(), true); // bieżąca treść też trafia do historii
    telemetry.track("history.restore");
    editor.setContent(chosen);
    setDirty(true);
    await saveFile();
    updateStats();
    dlg.close();
  };
}

// ---------- Settings ----------
function openSettings() {
  const dlg = $("#settings-dialog") as HTMLDialogElement;
  const f = dlg.querySelector("form")!;
  // Wygląd: zmiany widać od razu, „Anuluj” przywraca poprzednie
  const before = { ...appearance };
  const bodySel = f.bodyFont as HTMLSelectElement, headSel = f.headingFont as HTMLSelectElement;
  const bodyCustom = f.bodyCustom as HTMLInputElement, headCustom = f.headingCustom as HTMLInputElement;
  const size = f.fontSize as HTMLInputElement;
  fillSelect(bodySel, BODY_FONTS);
  fillSelect(headSel, HEADING_FONTS);
  bodySel.value = appearance.bodyFont; headSel.value = appearance.headingFont;
  bodyCustom.value = appearance.bodyCustom; headCustom.value = appearance.headingCustom;
  size.value = String(appearance.fontSize);
  const readAppearance = (): Appearance => ({
    bodyFont: bodySel.value, bodyCustom: bodyCustom.value,
    headingFont: headSel.value, headingCustom: headCustom.value,
    fontSize: Number(size.value),
  });
  const preview = () => {
    bodyCustom.hidden = bodySel.value !== "custom";
    headCustom.hidden = headSel.value !== "custom";
    $("#font-size-label").textContent = t("set.fontSize", { size: size.value });
    applyAppearance(readAppearance());
  };
  [bodySel, headSel, bodyCustom, headCustom, size].forEach((el) => (el.oninput = preview));
  preview();

  (f.apiKey as HTMLInputElement).value = settings.apiKey;
  // Modele: wersja robocza, zapisywana dopiero po „Zapisz”
  const draftModels = { ...settings.models };
  const rows = $("#task-models");
  const renderRows = () => {
    picker.close();
    rows.after($("#model-picker")); // picker bywa wewnątrz listy wierszy — wyjmij go, zanim ją wyczyścimy
    rows.innerHTML = "";
    for (const task of TASK_LIST) {
      const label = taskLabel(task);
      const key = draftModels[task];
      const m = modelInfo(key || draftModels.analyze);
      const row = document.createElement("div");
      row.className = "task-row";
      row.innerHTML = `<span>${label}</span><button type="button"></button>`;
      const btn = row.querySelector("button")!;
      btn.innerHTML = `${escapeHtml(key ? m.name : t("task.inheritNamed", { name: m.name }))} <small>· ${escapeHtml(m.vendor)} · ${escapeHtml(formatPrice(m))}</small>`;
      btn.title = m.key;
      btn.onclick = () => picker.open(row, key, task === "analyze" ? null : t("task.inherit"), (k) => {
        draftModels[task] = k || (task === "analyze" ? draftModels.analyze : "");
        renderRows();
      });
      rows.append(row);
    }
  };
  // Modele lokalne: zmiana przełącznika albo adresu od razu odświeża listę
  const localOllama = f.localOllama as HTMLInputElement, localLm = f.localLmstudio as HTMLInputElement;
  const ollamaUrl = f.ollamaUrl as HTMLInputElement, lmUrl = f.lmstudioUrl as HTMLInputElement;
  localOllama.checked = settings.local.ollama; localLm.checked = settings.local.lmstudio;
  ollamaUrl.value = settings.localUrls.ollama; lmUrl.value = settings.localUrls.lmstudio;
  const readLocal = () => ({
    local: { ollama: localOllama.checked, lmstudio: localLm.checked },
    localUrls: { ollama: ollamaUrl.value.trim(), lmstudio: lmUrl.value.trim() },
  });
  let localTimer: number | undefined;
  const reloadLocal = () => {
    clearTimeout(localTimer);
    localTimer = window.setTimeout(async () => {
      const l = readLocal();
      await refreshCatalog(l.localUrls, l.local, false);
      picker.render(); renderRows();
    }, 400);
  };
  [localOllama, localLm, ollamaUrl, lmUrl].forEach((el) => (el.oninput = reloadLocal));
  renderRows();
  (f.debounceMs as HTMLInputElement).value = String(settings.debounceMs);
  // Pusty prompt = domyślny w języku dokumentu; pokazujemy go, żeby było co edytować
  (f.prompt as HTMLTextAreaElement).value = settings.prompt || analyzePrompt(settings, docLang());
  (f.reviewMode as HTMLSelectElement).value = settings.reviewMode;
  // zmiana trybu podmienia pokazany prompt domyślny (własny zostaje)
  (f.reviewMode as HTMLSelectElement).onchange = () => {
    const ta = f.prompt as HTMLTextAreaElement;
    if (!ta.value.trim() || isDefaultPrompt(ta.value)) ta.value = analyzePrompt({ ...settings, reviewMode: (f.reviewMode as HTMLSelectElement).value as "point" | "fix" }, docLang());
  };
  // Język
  const uiSel = f.uiLang as HTMLSelectElement, docSel = f.docLang as HTMLSelectElement;
  uiSel.innerHTML = `<option value="auto">${t("set.uiLangAuto")}</option>` +
    Object.entries(UI_LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  docSel.innerHTML = `<option value="auto">${t("set.docLangAuto")}</option>` +
    Object.entries(DOC_LANGS).map(([k, v]) => `<option value="${k}">${v.native}</option>`).join("");
  uiSel.value = langPrefs.ui; docSel.value = langPrefs.doc;
  $("#doc-lang-detected").textContent = detectedLang ? `(${t("set.docLangDetected", { lang: DOC_LANGS[detectedLang].native })})` : "";
  (f.autoAnalyze as HTMLInputElement).checked = settings.autoAnalyze;
  (f.autosave as HTMLInputElement).checked = autosave;
  for (const k of ["dailyFolder", "templatesFolder", "dailyTemplate"] as const) {
    const el = f[k] as HTMLInputElement;
    el.value = notesPrefs[k];
    el.placeholder = k === "dailyFolder" ? t("daily.folder") : k === "templatesFolder" ? t("tpl.folder") : "";
  }
  (f.telemetry as HTMLInputElement).checked = telemetry.enabled;
  void autoUpdateEnabled().then((on) => ((f.autoUpdate as HTMLInputElement).checked = on));
  $("#check-updates-msg").textContent = "";
  dlg.onclose = async () => {
    picker.close();
    if (dlg.returnValue !== "save") {
      applyAppearance(before);
      refreshCatalog(settings.localUrls, settings.local, false); // cofnij podgląd modeli lokalnych
      return;
    }
    appearance = readAppearance();
    applyAppearance(appearance);
    store.set("appearance", appearance);
    settings = {
      apiKey: f.apiKey.value.trim(),
      models: { ...draftModels, analyze: draftModels.analyze || DEFAULT_SETTINGS.models.analyze },
      ...readLocal(),
      debounceMs: Number(f.debounceMs.value) || DEFAULT_SETTINGS.debounceMs,
      prompt: isDefaultPrompt(f.prompt.value) ? "" : f.prompt.value.trim(),
      autoAnalyze: f.autoAnalyze.checked,
      reviewMode: (f.reviewMode as HTMLSelectElement).value as "point" | "fix",
    };
    autosave = (f.autosave as HTMLInputElement).checked;
    notesPrefs = { dailyFolder: f.dailyFolder.value.trim(), templatesFolder: f.templatesFolder.value.trim(), dailyTemplate: f.dailyTemplate.value.trim() };
    store.set("notesPrefs", notesPrefs);
    await telemetry.setEnabled((f.telemetry as HTMLInputElement).checked);
    if (!appStore.build) await setAutoUpdate((f.autoUpdate as HTMLInputElement).checked);
    store.set("autosave", autosave);
    if (autosave && dirty) scheduleAutosave(); else if (!autosave) clearTimeout(saveTimer);
    analyzed.clear();
    const uiChanged = uiSel.value !== langPrefs.ui;
    langPrefs = { ui: uiSel.value, doc: docSel.value };
    store.set("language", langPrefs);
    editor.setSpellLang(docLang() ?? uiLang());
    if (uiChanged) applyLanguage();
    await store.set("settings", settings);
    await store.save();
    sync.pushSettings(syncedSettings());
  };
  dlg.showModal();
}

// ---------- Język ----------
/** Ustawia język interfejsu i odświeża wszystko, co ma tekst. */
// panel ⌘F po polsku (CodeMirror tłumaczy przez „phrases”)
const SEARCH_PL: Record<string, string> = {
  "Find": "Szukaj", "Replace": "Zamień na", "next": "dalej", "previous": "wstecz", "all": "wszystkie",
  "match case": "wielkość liter", "regexp": "wyrażenie reg.", "by word": "całe słowa", "replace": "zamień",
  "replace all": "zamień wszystkie", "close": "zamknij", "current match": "bieżące trafienie",
  "replaced $ matches": "zamieniono: $", "replaced match on line $": "zamieniono w linii $",
  "on line": "w linii", "Go to line": "Idź do linii", "go": "idź",
};
document.querySelectorAll<HTMLDialogElement>("dialog").forEach(addDialogClose);

function applyLanguage() {
  setUiLang(langPrefs.ui);
  applyI18n();
  refreshUpdateTexts();
  nameEl.title = t("file.renameHint");
  editor.setPhrases(uiLang() === "pl" ? SEARCH_PL : {});
  apply();
  setDirty(dirty);
  renderLibrary();
  updateStats();
  if ($("#ai-current").classList.contains("ai-empty")) $("#ai-current").textContent = t("ai.empty");
  picker.rebuild();
}

// ---------- Init ----------
(async () => {
  store = await load("settings.json", { autoSave: true, defaults: {} });
  // zanim cokolwiek wywoła apply(), które zapisuje `ui` — inaczej domyślny widok nadpisałby zapisany
  Object.assign(ui, (await store.get("ui")) ?? {});
  if (typeof ui.focus !== "string") ui.focus = ui.focus ? "paragraph" : "off"; // stary format ustawień
  await initAppStore();
  if (appStore.build) $("#git-section").hidden = true; // App Sandbox nie uruchamia zewnętrznego git
  // aktualizacje: w buildzie App Store robi to App Store
  if (appStore.build) $("#updates-section").hidden = true;
  else {
    void initUpdater(store);
    if (/Mac/.test(navigator.platform)) void initUpdateMenu(checkUpdatesNow).catch(console.error);
  }
  await sync.init();
  if (appStore.build && sync.account) {
    // Subskrypcje z App Store (np. kupione na innym Macu) trafiają na serwer
    const acc = sync.account;
    void restorePurchases({ server: acc.server, token: acc.token }).catch(() => {});
  }
  void refreshIggyUsage();
  gitRemote = (await store.get<string>("gitRemote")) ?? "";
  syncExcluded = (await store.get<string[]>("syncExcluded")) ?? [];
  feeds = (await store.get<rss.Feed[]>("rssFeeds")) ?? [];
  readItems = new Set((await store.get<string[]>("rssRead")) ?? []);
  publishCfg = { ...publishCfg, ...((await store.get<typeof publishCfg>("publishCfg")) ?? {}) };
  settings = migrateSettings(await store.get("settings"));
  langPrefs = { ...langPrefs, ...((await store.get<typeof langPrefs>("language")) ?? {}) };
  applyLanguage();
  for (const k of (await store.get<string[]>("modelFavorites")) ?? []) modelFavorites.add(k);
  modelRecent = (await store.get<string[]>("modelRecent")) ?? [];
  refreshCatalog(); // w tle: lista modeli z OpenRoutera (cache 24 h) i modele lokalne
  welcomeDir = (await store.get<string>("welcomeDir")) ?? null;
  autosave = (await store.get<boolean>("autosave")) ?? true;
  notesPrefs = { ...notesPrefs, ...((await store.get<typeof notesPrefs>("notesPrefs")) ?? {}) };
  sessionCache = (await store.get<SessionRecord[]>("writingSessions")) ?? [];
  appearance = { ...DEFAULT_APPEARANCE, ...((await store.get<Appearance>("appearance")) ?? {}) };
  applyAppearance(appearance);
  favorites = new Set((await store.get<string[]>("favorites")) ?? []);
  expanded = new Set((await store.get<string[]>("libExpanded")) ?? []);
  vault.root = (await store.get<string>("rootDir")) ?? null;
  if (vault.root) await reopenDir(store, vault.root); // App Sandbox: zapamiętany dostęp do katalogu
  await vault.scan();
  const last = await store.get<string>("lastFile");
  if (last) {
    try { const text = await readTextFile(last); editor.setContent(text, initialCursor(text, last)); filePath = last; } catch { /* plik zniknął */ }
  }
  setDirty(false);
  apply();
  renderLibrary();
  editor.view.dispatch({ effects: refreshLinks.of(null) });
  updateStats();
  editor.view.focus();
  if (sync.account) { sync.startAuto(); sync.sync().catch(() => {}); }
  await telemetry.init();
  telemetry.track("app.open");
  const missing = missingConfig(settings, "analyze");
  if (missing) $("#ai-current").textContent = missing;
  // Pierwsze uruchomienie: otwórz notatki powitalne
  if (!(await store.get<boolean>("welcomeNotes"))) {
    store.set("welcomeNotes", true);
    await openWelcome();
  } else if (welcomeDir && (await exists(welcomeDir))) {
    // po aktualizacji aplikacji: nowe notatki powitalne, odświeżone nietknięte, dawne polskie do Kosza
    syncWelcomeDir(welcomeDir).then(() => (vault.root === welcomeDir ? refreshVault() : undefined)).catch(() => {});
  }
})();

// Zamknięcie okna: autozapis zapisuje bez pytania, w pozostałych przypadkach pytamy o niezapisane zmiany
getCurrentWindow().onCloseRequested(async (e) => {
  clearTimeout(saveTimer);
  if (!dirty) return;
  e.preventDefault();
  try {
    if (filePath && autosave && (await exists(filePath))) await saveFile();
    else if (filePath || editor.getContent().trim()) {
      const keep = await ask(t("ask.unsavedClose"), {
        title: "Iggy Research", kind: "warning", okLabel: t("ask.save"), cancelLabel: t("ask.closeNoSave"),
      });
      if (keep) { await saveFile(); if (dirty) return; } // anulowane okno „Zapisz jako” = zostajemy
    }
  } catch (err) { console.error(err); }
  await getCurrentWindow().destroy();
});
