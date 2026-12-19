import { t } from "./i18n";

/** Krzyżyk w prawym górnym rogu okna dialogowego; działa jak Esc / „Anuluj”. */
export function addDialogClose(dlg: HTMLDialogElement) {
  if (dlg.querySelector(":scope > .dlg-x")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "dlg-x";
  b.tabIndex = -1; // showModal ma ustawić fokus na pierwszym polu, nie na krzyżyku
  b.dataset.i18nTitle = "common.close";
  b.dataset.i18nAria = "common.close";
  b.title = t("common.close");
  b.setAttribute("aria-label", t("common.close"));
  b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  b.onclick = () => dlg.close("cancel");
  dlg.prepend(b);
}
