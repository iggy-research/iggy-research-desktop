import { t } from "./i18n";

/** Serwer odpowiedział 402: synchronizacja i publikacja wymagają planu (Plus albo Pro). Lokalnie wszystko działa. */
export class PlanRequiredError extends Error {
  constructor(public server: string) {
    super(t("plan.required"));
    this.name = "PlanRequiredError";
  }
  get url() { return `${this.server.replace(/\/+$/, "")}/app/plan`; }
}

export function checkPlan(res: Response, server: string) {
  if (res.status === 402) throw new PlanRequiredError(server);
}
