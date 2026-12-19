/**
 * Build Mac App Store: plany kupowane w aplikacji (StoreKit 2) i dostęp do katalogu notatek w App Sandbox.
 * W innych buildach (DMG, Windows, Linux) appStore.build = false i nic tu się nie dzieje: plan kupuje się na stronie.
 */
import { addDialogClose } from "./dialogs";
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

export const appStore = { build: false };

interface Acc { server: string; token: string }
interface StoreProduct { id: string; name: string; price: string }
type Tier = "plus" | "pro";

export async function initAppStore() {
  try { appStore.build = await invoke<boolean>("appstore_build"); } catch { appStore.build = false; }
}

// ---------- App Sandbox: zakładki z zakresem bezpieczeństwa ----------
type Bookmarks = Record<string, string>;
interface KV { get<T>(k: string): Promise<T | undefined | null>; set(k: string, v: unknown): Promise<void> | void }

/** Po wyborze katalogu w oknie systemowym: zapamiętuje dostęp, żeby działał po ponownym uruchomieniu. */
export async function rememberDir(store: KV, path: string) {
  if (!appStore.build) return;
  try {
    const b64 = await invoke<string>("bookmark_create", { path });
    if (!b64) return;
    const all = ((await store.get<Bookmarks>("bookmarks")) ?? {}) as Bookmarks;
    all[path] = b64;
    await store.set("bookmarks", all);
  } catch { /* bez zakładki dostęp działa do końca sesji */ }
}

/** Przy starcie: otwiera dostęp do zapamiętanego katalogu. false — trzeba go wybrać jeszcze raz. */
export async function reopenDir(store: KV, path: string): Promise<boolean> {
  if (!appStore.build) return true;
  const all = ((await store.get<Bookmarks>("bookmarks")) ?? {}) as Bookmarks;
  if (!all[path]) return false;
  try {
    const r = JSON.parse(await invoke<string>("bookmark_resolve", { bookmark: all[path] }));
    if (r.error) return false;
    if (r.stale) await rememberDir(store, r.path);
    return true;
  } catch { return false; }
}

// ---------- Zakupy ----------
async function api<T>(acc: Acc, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${acc.server.replace(/\/+$/, "")}/api/${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Token ${acc.token}`, ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail ?? `${res.status}`);
  return body as T;
}

const sendTransaction = (acc: Acc, jws: string) =>
  api(acc, "billing/apple/transaction", { method: "POST", body: JSON.stringify({ signed_transaction: jws }) });

/** Kupuje plan. true — plan aktywny; false — anulowano albo czeka na zgodę (Ask to Buy). */
export async function purchase(acc: Acc, productId: string): Promise<boolean> {
  const { app_account_token } = await api<{ app_account_token: string }>(acc, "billing/apple/token");
  const r = JSON.parse(await invoke<string>("iap_purchase", { productId, accountToken: app_account_token }));
  if (r.error) throw new Error(r.error);
  if (r.status !== "success") return false;
  await sendTransaction(acc, r.jws);
  return true;
}

/** Wysyła aktywne subskrypcje z App Store na serwer (przy starcie i „Przywróć zakupy”). Zwraca ich liczbę. */
export async function restore(acc: Acc, syncWithStore = false): Promise<number> {
  if (!appStore.build) return 0;
  const r = JSON.parse(await invoke<string>("iap_entitlements", { sync: syncWithStore }));
  if (r.error) throw new Error(r.error);
  for (const jws of r.transactions as string[]) await sendTransaction(acc, jws).catch(() => {});
  return r.transactions.length;
}

/** Okno planów w buildzie App Store (zamiast strony planu w przeglądarce). */
export async function showPlanDialog(acc: Acc | null, onChange: () => void, intro = t("plan.required")) {
  const dlg = document.createElement("dialog");
  dlg.innerHTML = `<h2>${t("iap.title")}</h2><p class="iap-intro"></p><div class="iap-list"></div>
    <p class="iap-msg muted"></p><p class="small muted iap-legal"></p>
    <menu><button type="button" class="iap-restore link"></button><button type="button" class="iap-close"></button></menu>`;
  document.body.append(dlg);
  addDialogClose(dlg);
  const $ = <T extends HTMLElement>(s: string) => dlg.querySelector(s) as T;
  const msg = $(".iap-msg");
  $(".iap-intro").textContent = intro;
  $(".iap-legal").innerHTML = t("iap.legal");
  $(".iap-restore").textContent = t("iap.restore");
  $(".iap-close").textContent = t("iap.close");
  $(".iap-close").onclick = () => dlg.close();
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
  if (!acc) { msg.textContent = t("iap.login"); return; }

  const busy = (on: boolean) => dlg.querySelectorAll("button").forEach((b) => (b.disabled = on && !b.classList.contains("iap-close")));
  const fail = (e: any) => { msg.textContent = String(e?.message ?? e); busy(false); };
  $(".iap-restore").onclick = async () => {
    busy(true); msg.textContent = t("iap.working");
    try {
      const n = await restore(acc, true);
      msg.textContent = t(n ? "iap.restored" : "iap.nothing");
      if (n) onChange();
      busy(false);
    } catch (e) { fail(e); }
  };
  try {
    const plan = await api<{ tier: string; apple: { enabled: boolean; products: Record<Tier, string> } }>(acc, "billing/plan");
    if (!plan.apple?.enabled) { msg.textContent = t("iap.unavailable"); return; }
    const ids = plan.apple.products;
    const r = JSON.parse(await invoke<string>("iap_products", { ids: [ids.plus, ids.pro] }));
    if (r.error) throw new Error(r.error);
    const list = $(".iap-list");
    for (const tier of ["plus", "pro"] as Tier[]) {
      const p = (r as StoreProduct[]).find((x) => x.id === ids[tier]);
      if (!p) continue;
      const row = document.createElement("div");
      row.className = "iap-row";
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = t("iap.buy", { name: p.name, price: p.price });
      if (plan.tier === tier) { b.disabled = true; b.textContent = t("iap.current", { name: p.name }); }
      const d = document.createElement("p");
      d.className = "small muted";
      d.textContent = t(tier === "pro" ? "iap.descPro" : "iap.descPlus");
      b.onclick = async () => {
        busy(true); msg.textContent = t("iap.working");
        try {
          const ok = await purchase(acc, p.id);
          msg.textContent = t(ok ? "iap.done" : "iap.pending");
          if (ok) { onChange(); setTimeout(() => dlg.close(), 1200); } else busy(false);
        } catch (e) { fail(e); }
      };
      row.append(b, d);
      list.append(row);
    }
    if (!list.children.length) msg.textContent = t("iap.unavailable");
  } catch (e) { fail(e); }
}
