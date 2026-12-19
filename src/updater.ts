/*
 * Aktualizacje z wydań na GitHubie (wtyczka Tauri updater, paczki podpisane kluczem wydań).
 * Nie w buildzie App Store — tam aktualizuje App Store. Nic nie instaluje się bez kliknięcia.
 */
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { Menu, MenuItem, type Submenu } from "@tauri-apps/api/menu";
import { openUrl } from "@tauri-apps/plugin-opener";
import { t } from "./i18n";
import { addDialogClose } from "./dialogs";

const RELEASES = "https://github.com/iggy-research/iggy-research-desktop/releases/latest";
const EVERY_MS = 60 * 60 * 1000;

interface KV { get<T>(k: string): Promise<T | undefined | null>; set(k: string, v: unknown): Promise<void> | void }

let store: KV | null = null;
let timer: number | undefined;
let shownFor = ""; // nie pokazuj drugi raz tej samej wersji w jednej sesji
let lastCheck = 0;
let pending: Update | null = null; // znaleziona, jeszcze nie zainstalowana
let menuItem: MenuItem | undefined;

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
  // Uśpiony Mac albo aplikacja w tle: sprawdź po powrocie do okna, najwyżej raz na EVERY_MS
  window.addEventListener("focus", async () => {
    if (lastCheck && Date.now() - lastCheck >= EVERY_MS && (await autoUpdateEnabled())) void checkForUpdate(false);
  });
  badge().onclick = () => { if (pending) showUpdateDialog(pending); };
}

const badge = () => document.querySelector("#update-badge") as HTMLButtonElement;

/** macOS: „Sprawdź aktualizacje…” w menu aplikacji, pod „O programie”. */
export async function initUpdateMenu(onClick: () => void) {
  const menu = await Menu.default();
  const app = (await menu.items())[0] as Submenu;
  menuItem = await MenuItem.new({ text: `${t("upd.checkNow")}…`, action: onClick });
  await app.insert(menuItem, 1);
  await menu.setAsAppMenu();
  refreshUpdateTexts(); // język mógł się wczytać w międzyczasie
}

/** Po zmianie języka: teksty poza `data-i18n`. */
export function refreshUpdateTexts() {
  if (pending) badge().textContent = t("upd.badge", { version: pending.version });
  void menuItem?.setText(`${t("upd.checkNow")}…`);
}

/** Sprawdza aktualizację. `manual` — z przycisku: pokazuje też „masz najnowszą” i błędy. */
export async function checkForUpdate(manual: boolean): Promise<string> {
  let update: Update | null;
  lastCheck = Date.now();
  try {
    update = await check();
  } catch (e: any) {
    if (manual) return t("upd.checkFailed", { err: e?.message ?? e });
    return "";
  }
  pending = update;
  badge().hidden = !update;
  refreshUpdateTexts();
  if (!update) return manual ? t("upd.latest") : "";
  if (!manual && shownFor === update.version) return "";
  shownFor = update.version;
  showUpdateDialog(update);
  return t("upd.available", { version: update.version });
}

function showUpdateDialog(update: Update) {
  if (document.querySelector(".update-dialog")) return;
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
