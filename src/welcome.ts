/*
 * Notatki powitalne. Przy pierwszym uruchomieniu trafiają na dysk do katalogu
 * „Iggy Research” w Dokumentach i są ze sobą połączone przez [[ ]], więc intro
 * od razu pokazuje, jak działa drugi mózg.
 *
 * Zestaw jest jeden, po angielsku, niezależnie od języka interfejsu: dwa zestawy w jednym folderze się dublowały.
 * Polskie notatki z wcześniejszych wersji (nietknięte) przenosimy do Kosza — patrz LEGACY_PL.
 */

import LOGO_SVG from "../icon.svg?raw";
import ATHENS_URL from "./assets/szkola-atenska.jpg?url";
import { WELCOME_NOTES_EN, WELCOME_FILE_EN } from "./welcome-en";

const WELCOME_ASSETS_EN: Record<string, string | { url: string }> = {
  "Attachments/Iggy Research.svg": LOGO_SVG,
  // Raphael, “The School of Athens” (1509–1511), detail: Plato and Aristotle. Public domain (Wikimedia Commons).
  "Attachments/School of Athens.jpg": { url: ATHENS_URL },
};

/** Zestaw notatek powitalnych. */
export function welcomeSet() {
  return { file: WELCOME_FILE_EN, notes: WELCOME_NOTES_EN, assets: WELCOME_ASSETS_EN };
}

/** Dawne polskie notatki powitalne: skróty treści wszystkich wydanych wersji (⌘ i Ctrl). Tylko takie usuwamy. */
export const LEGACY_PL = new Set(["Drugi mózg.md 1oyqpy9bx6ekw", "Drugi mózg.md rd8me2rx2k7u", "Formatowanie.md 1g82zmu73uhmr", "Formatowanie.md qxjqt31po6bmf", "Formatowanie.md x4yypl17kjp3", "Formatowanie.md yp03oy3owwc1", "Redaktor AI.md 122cf0zw3yhkx", "Redaktor AI.md 18s1wlh1pvo0av", "Redaktor AI.md 1eu2qal6dphx", "Redaktor AI.md 47ufb41ex72q7", "Redaktor AI.md 7i88vwpbuwgf", "Redaktor AI.md d5bi8yk8u48z", "Redaktor AI.md echi1v1did8xn", "Redaktor AI.md elvikm1irsmxj", "Redaktor AI.md pi6n0wuxhrih", "Redaktor AI.md rq7erme0fazh", "Sesje pisania.md 15qa7y3p4rgep", "Sesje pisania.md djn7t4kkmvwf", "Skupienie.md 1uta0ag1k4ugkn", "Skupienie.md o07xzrmw4og5", "Tryby AI.md 1ge2te214jxobu", "Tryby AI.md id1zxtis1ss2", "Witaj.md 1a1hd845l062f", "Witaj.md 1w97iw918ioymu", "Witaj.md 3w8yjb24fi2i", "Witaj.md 6n3d6knhmds9"]);
/** Dawne polskie załączniki — folder usuwamy tylko wtedy, gdy nie ma w nim nic innego. */
export const LEGACY_PL_ASSETS = { dir: "Załączniki", files: ["Iggy Research.svg", "Szkoła Ateńska.jpg"] };
