/*
 * Aktualizacje z wydań na GitHubie (wtyczka Tauri updater, paczki podpisane kluczem wydań).
 * Nie w buildzie App Store — tam aktualizuje App Store. Nic nie instaluje się bez kliknięcia.
 */
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { openUrl } from "@tauri-apps/plugin-opener";
import { t } from "./i18n";
import { addDialogClose } from "./dialogs";

const RELEASES = "https://github.com/iggy-research/iggy-research-desktop/releases/latest";
const EVERY_MS = 6 * 60 * 60 * 1000;

interface KV { get<T>(k: string): Promise<T | undefined | null>; set(k: string, v: unknown): Promise<void> | void }

let store: KV | null = null;
let timer: number | undefined;
let shownFor = ""; // nie pokazuj drugi raz tej samej wersji w jednej sesji

export async function autoUpdateEnabled(): Promise<boolean> {
  return (await store?.get<boolean>("autoUpdate")) ?? true;
}

export async function setAutoUpdate(on: boolean) {
  await store?.set("autoUpdate", on);
  schedule(on);
}

function schedule(on: boolean) {
  clearInterval(timer);
  if (on) timer = window.setInterval(() => void checkForUpdate(false), EVERY_MS);
}

/** Start: pierwsze sprawdzenie chwilę po uruchomieniu, potem co kilka godzin. */
export async function initUpdater(kv: KV) {
  store = kv;
  const on = await autoUpdateEnabled();
  schedule(on);
  if (on) window.setTimeout(() => void checkForUpdate(false), 15_000);
}

/** Sprawdza aktualizację. `manual` — z przycisku: pokazuje też „masz najnowszą” i błędy. */
export async function checkForUpdate(manual: boolean): Promise<string> {
  let update: Update | null;
  try {
    update = await check();
  } catch (e: any) {
    if (manual) return t("upd.checkFailed", { err: e?.message ?? e });
    return "";
  }
  if (!update) return manual ? t("upd.latest") : "";
  if (!manual && shownFor === update.version) return "";
  shownFor = update.version;
  showUpdateDialog(update);
  return t("upd.available", { version: update.version });
}

function showUpdateDialog(update: Update) {
  const dlg = document.createElement("dialog");
  dlg.className = "update-dialog";
  dlg.innerHTML = `<h2></h2><p class="upd-lead"></p><div class="upd-notes hint"></div>
    <p class="upd-msg hint" role="status" aria-live="polite"></p>
    <menu><button type="button" class="upd-later"></button><button type="button" class="upd-install primary"></button></menu>`;
  document.body.append(dlg);
  addDialogClose(dlg);
  const $ = <T extends HTMLElement>(s: string) => dlg.querySelector(s) as T;
  $("h2").textContent = t("upd.title");
  $(".upd-lead").textContent = t("upd.lead", { version: update.version, current: update.currentVersion });
  const notes = (update.body ?? "").trim();
  $(".upd-notes").textContent = notes.length > 600 ? `${notes.slice(0, 600)}…` : notes;
  $(".upd-later").textContent = t("upd.later");
  const install = $<HTMLButtonElement>(".upd-install");
  install.textContent = t("upd.install");
  const msg = $(".upd-msg");
  $(".upd-later").onclick = () => dlg.close();
  install.onclick = async () => {
    dlg.querySelectorAll("button").forEach((b) => (b.disabled = true));
    let total = 0, got = 0;
    msg.textContent = t("upd.downloading", { pct: 0 });
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        else if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          msg.textContent = t("upd.downloading", { pct: total ? Math.min(100, Math.round((got / total) * 100)) : 0 });
        } else if (ev.event === "Finished") msg.textContent = t("upd.restarting");
      });
      await relaunch();
    } catch (e: any) {
      // np. Linux z paczki .deb/.rpm: tam aktualizuje menedżer pakietów — dajemy link do pobrania
      msg.textContent = t("upd.installFailed", { err: e?.message ?? e });
      install.textContent = t("upd.download");
      install.disabled = false;
      install.onclick = () => { void openUrl(RELEASES); dlg.close(); };
      $<HTMLButtonElement>(".upd-later").disabled = false;
    }
  };
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
}
