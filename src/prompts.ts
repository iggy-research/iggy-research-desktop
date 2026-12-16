/*
 * Gotowe pytania pomocnicze do sesji pisania: pojawiają się, gdy autor przestaje pisać.
 * Lokalne (bez AI, bez wysyłania tekstu). Inspiracje: freewriting i looping (Peter Elbow),
 * expressive writing (James Pennebaker), nazywanie emocji (affect labeling), mind sweep (David Allen).
 */

export type Purpose = "free" | "dump" | "emotions" | Exercise;
/**
 * Ćwiczenia zaczerpnięte z terapii, z dobrze opisanymi badaniami. Samopomoc, nie terapia:
 * - expressive — pisanie ekspresyjne (James Pennebaker): 15–20 minut o najtrudniejszym, najlepiej 3–4 dni z rzędu,
 * - thought — zapis myśli z terapii poznawczo-behawioralnej (CBT): sytuacja → emocja → myśl → dowody → inne spojrzenie,
 * - compassion — list współczujący do siebie (Kristin Neff, terapia skoncentrowana na współczuciu),
 * - letter — niewysłany list do osoby, z którą coś zostało niedomknięte (technika z terapii żałoby i terapii par),
 * - obituary — „nekrolog → cele”: własny nekrolog (Warren Buffett; „zaczynaj z wizją końca” Stephena Coveya),
 *   z niego wartości, luka między „dziś” a „chcę”, cele na rok, krok na tydzień i data przeglądu.
 */
/**
 * GTD (David Allen, „Getting Things Done”):
 * - sweep — zrzut z głowy (mind sweep): lista wszystkiego, co „wisi”, prowadzona po liście wyzwalaczy
 *   (incompletion trigger list), jedna pozycja w linii jako „- [ ]”, potem przetwarzanie,
 * - horizons — sześć horyzontów skupienia: cel i zasady → wizja → cele → obszary → projekty → następne czynności.
 */
export type Exercise = "expressive" | "thought" | "compassion" | "letter" | "obituary" | "sweep" | "horizons";
export const EXERCISES: Exercise[] = ["expressive", "thought", "compassion", "letter", "obituary", "sweep", "horizons"];
export const isExercise = (p: Purpose): p is Exercise => (EXERCISES as string[]).includes(p);
/** Ćwiczenia z terapii — tylko przy nich pokazujemy informację o pomocy w kryzysie. */
export const isTherapy = (p: Purpose) => ["expressive", "thought", "compassion", "letter", "obituary"].includes(p);
/** Domyślny czas ćwiczenia w minutach (ćwiczenia mierzymy czasem, nie słowami). */
export const EXERCISE_MINUTES: Record<Exercise, number> = { expressive: 20, thought: 15, compassion: 15, letter: 20, obituary: 45, sweep: 20, horizons: 45 };

const PL: Record<Purpose, string[]> = {
  sweep: [
    "Projekty rozpoczęte i niedokończone — w pracy i w domu?",
    "Co komuś obiecałeś? Szefowi, zespołowi, klientom, rodzinie, przyjaciołom?",
    "Telefony i wiadomości, na które trzeba odpowiedzieć?",
    "Maile do napisania, decyzje do podjęcia, sprawy do odpisania?",
    "Spotkania do umówienia, przygotowania lub podsumowania?",
    "Na co czekasz od innych — odpowiedzi, dostawy, zwroty?",
    "Pieniądze: rachunki, podatki, budżet, oszczędności, kredyt, ubezpieczenia?",
    "Dokumenty i urzędy: umowy, pisma, terminy, dowód, paszport?",
    "Dom: naprawy, sprzątanie, rzeczy do kupienia, meble, ogród?",
    "Samochód i transport: przegląd, opony, ubezpieczenie?",
    "Zdrowie: lekarz, dentysta, badania, sport, sen?",
    "Rodzina i dzieci: szkoła, zajęcia, wizyty, prezenty, urodziny?",
    "Przyjaciele i ludzie, z którymi dawno nie rozmawiałeś?",
    "Sprawunki: zakupy, poczta, odbiory, zwroty?",
    "Komputer i telefon: kopie zapasowe, porządki, hasła, aktualizacje?",
    "Nauka i rozwój: kursy, książki, umiejętności do zdobycia?",
    "Pomysły, które chodzą za Tobą — „kiedyś chciałbym…”?",
    "Wydarzenia: wyjazdy, urlop, święta, imprezy?",
    "Praca: raporty, prezentacje, rekrutacja, oceny, plany?",
    "Rzeczy, które Cię niepokoją, nawet jeśli nie wiesz, co z nimi zrobić?",
    "Co jeszcze? Przejdź wzrokiem po pokoju, kalendarzu, skrzynce.",
  ],
  horizons: [],
  expressive: [
    "Napisz o tym, co jest dla Ciebie teraz najtrudniejsze — także o tym, czego nikomu nie mówiłeś.",
    "Co wtedy czułeś? A co czujesz teraz, kiedy o tym piszesz?",
    "Jak to się łączy z Twoim dzieciństwem, rodzicami, bliskimi?",
    "Jak to wpływa na to, kim jesteś — i kim chciałbyś być?",
    "Co w tej historii jest dla Ciebie najbardziej bolesne?",
    "Napisz to, czego jeszcze nie napisałeś, bo wydawało się zbyt trudne.",
    "Opisz jedną konkretną chwilę: gdzie byłeś, co widziałeś, co słyszałeś.",
    "Co z tego rozumiesz dziś, czego nie rozumiałeś wtedy?",
  ],
  thought: [
    "Opisz sytuację jak kamera: gdzie, kiedy, kto, co się stało — bez ocen.",
    "Jakie emocje się pojawiły? Oceń każdą od 0 do 100.",
    "Jaka myśl przemknęła Ci wtedy przez głowę? Zapisz ją dosłownie.",
    "Jakie fakty przemawiają za tą myślą?",
    "Jakie fakty jej przeczą? Co by powiedział ktoś, kto Cię dobrze zna?",
    "Czy to nie czytanie w myślach, katastrofizowanie albo „wszystko albo nic”?",
    "Jak brzmiałaby myśl bardziej wyważona — prawdziwa, a nie tylko pocieszająca?",
    "Jak silne są te emocje teraz, od 0 do 100?",
  ],
  compassion: [
    "Napisz do siebie list z perspektywy bliskiej, życzliwej osoby, która zna wszystkie Twoje słabości.",
    "Za co się dziś krytykujesz? Jak powiedziałby to ktoś, kto Cię kocha?",
    "Wiele osób czuje to samo — co was łączy?",
    "Czego potrzebujesz usłyszeć? Napisz to do siebie.",
    "Co zrobiłeś najlepiej, jak umiałeś, mając to, co wtedy wiedziałeś?",
    "Jaki jeden mały, dobry krok możesz dla siebie zrobić jutro?",
  ],
  obituary: [
    "Jak chcesz, żeby opisali Cię najbliżsi? Napisz ich słowami.",
    "Co powiedziałby o Tobie ktoś, z kim pracowałeś latami?",
    "Co powiedziałby przyjaciel — za co Cię cenił, z czego się śmialiście?",
    "Co po Tobie zostało — w ludziach, w pracy, w miejscu, w którym żyłeś?",
    "Jakim byłeś rodzicem, partnerem, synem lub córką?",
    "Czego się nie bałeś? Z czego zrezygnowałeś, bo było ważniejsze coś innego?",
  ],
  letter: [
    "Do kogo piszesz? Zacznij od imienia — tego listu nikt nie przeczyta.",
    "Co chciałeś tej osobie powiedzieć, a nie powiedziałeś?",
    "Za co masz do niej żal? Napisz wprost.",
    "Za co jesteś jej wdzięczny — nawet jeśli to trudne?",
    "Czego od niej potrzebowałeś?",
    "Co chcesz zatrzymać, a co odłożyć?",
  ],
  emotions: [
    "Jak nazwałbyś tę emocję jednym słowem? A teraz dokładniej?",
    "Gdzie czujesz ją w ciele?",
    "Co dokładnie ją uruchomiło — jaka chwila, zdanie, myśl?",
    "Kiedy czułeś to samo wcześniej? Co łączy te sytuacje?",
    "Jaką potrzebę ta emocja próbuje chronić?",
    "O czym ta emocja Cię informuje?",
    "Co myślisz o sobie, kiedy to czujesz?",
    "Jaka myśl wraca najczęściej? Zapisz ją dokładnie tak, jak brzmi.",
    "Co jest pod spodem — czy pod złością nie ma smutku albo lęku?",
    "Czego się boisz, że się stanie?",
    "Jak opisałby tę sytuację ktoś z boku, bez emocji?",
    "Co w tej sytuacji zależy od Ciebie, a co nie?",
    "Co powiedziałbyś przyjacielowi, który czuje to samo?",
    "Dokończ zdanie: „Czuję …, bo …”",
    "Dokończ zdanie: „Tak naprawdę potrzebuję…”",
  ],
  dump: [
    "Co jeszcze wiesz o tym temacie, a czego nie zapisałeś?",
    "Jaki przykład z Twojego doświadczenia to pokazuje?",
    "Skąd to wiesz? Kto albo co Cię tego nauczyło?",
    "Z czym byś się tu nie zgodził?",
    "Jak wytłumaczyłbyś to komuś, kto zaczyna?",
    "Jaki błąd popełniłeś, zanim to zrozumiałeś?",
    "Co jest najczęstszym nieporozumieniem w tym temacie?",
    "Jakie pytanie zadałby Ci tu sceptyk?",
    "Gdzie ten temat łączy się z czymś zupełnie innym?",
    "Co z tego jest naprawdę ważne, a co tylko wygląda na ważne?",
    "Czego jeszcze nie wiesz i chciałbyś się dowiedzieć?",
    "Wypisz narzędzia, ludzi, książki, liczby — wszystko, co przychodzi do głowy.",
    "Dokończ zdanie: „Większość ludzi myśli, że…, ale…”",
  ],
  free: [
    "Pisz dalej o tym, co było w ostatnim zdaniu.",
    "Co Cię dziś zaskoczyło?",
    "O czym nie chcesz pisać? Napisz o tym.",
    "Co by było, gdyby było odwrotnie?",
    "Opisz jedną rzecz bardzo dokładnie — kolor, dźwięk, zapach.",
    "Jakie pytanie chodzi Ci po głowie od rana?",
    "Nie wiesz, co pisać? Napisz „nie wiem, co pisać”, aż coś przyjdzie.",
    "Wróć do zdania, które napisałeś najszybciej, i rozwiń je.",
    "Dokończ zdanie: „Tak naprawdę chodzi mi o to, że…”",
  ],
};

const EN: Record<Purpose, string[]> = {
  sweep: [
    "Projects started but not finished — at work and at home?",
    "What did you promise someone? Your boss, team, clients, family, friends?",
    "Calls and messages to return?",
    "Emails to write, decisions to make, things to reply to?",
    "Meetings to set up, prepare for or follow up on?",
    "What are you waiting for from others — answers, deliveries, refunds?",
    "Money: bills, taxes, budget, savings, loans, insurance?",
    "Paperwork: contracts, letters, deadlines, ID, passport?",
    "Home: repairs, cleaning, things to buy, furniture, garden?",
    "Car and transport: service, tyres, insurance?",
    "Health: doctor, dentist, tests, exercise, sleep?",
    "Family and kids: school, activities, visits, presents, birthdays?",
    "Friends and people you haven't talked to in a while?",
    "Errands: shopping, post, pick-ups, returns?",
    "Computer and phone: backups, clean-up, passwords, updates?",
    "Learning: courses, books, skills to pick up?",
    "Ideas that keep following you — “some day I'd like to…”?",
    "Events: trips, holidays, celebrations, parties?",
    "Work: reports, presentations, hiring, reviews, plans?",
    "Things that worry you, even if you don't know what to do about them?",
    "What else? Look around the room, your calendar, your inbox.",
  ],
  horizons: [],
  expressive: [
    "Write about what is hardest for you right now — including what you have never told anyone.",
    "What did you feel then? And what do you feel now, writing about it?",
    "How does it connect to your childhood, your parents, the people close to you?",
    "How does it affect who you are — and who you would like to be?",
    "What is the most painful part of this story for you?",
    "Write what you haven't written yet because it seemed too hard.",
    "Describe one specific moment: where you were, what you saw and heard.",
    "What do you understand about it today that you didn't then?",
  ],
  thought: [
    "Describe the situation like a camera: where, when, who, what happened — no judgements.",
    "Which emotions came up? Rate each from 0 to 100.",
    "Which thought went through your head? Write it down word for word.",
    "Which facts support this thought?",
    "Which facts go against it? What would someone who knows you well say?",
    "Is this mind reading, catastrophising or all-or-nothing thinking?",
    "What would a more balanced thought sound like — true, not just comforting?",
    "How strong are those emotions now, from 0 to 100?",
  ],
  compassion: [
    "Write yourself a letter as a close, kind person who knows all your weaknesses.",
    "What are you criticising yourself for today? How would someone who loves you put it?",
    "Many people feel the same — what do you have in common?",
    "What do you need to hear? Write it to yourself.",
    "What did you do as well as you could with what you knew then?",
    "Which one small, kind step can you take for yourself tomorrow?",
  ],
  obituary: [
    "How do you want the people closest to you to describe you? Write it in their words.",
    "What would someone who worked with you for years say?",
    "What would a friend say — what did they value in you, what did you laugh about?",
    "What did you leave behind — in people, in your work, in the place you lived?",
    "What kind of parent, partner, son or daughter were you?",
    "What were you not afraid of? What did you give up because something else mattered more?",
  ],
  letter: [
    "Who are you writing to? Start with their name — no one will read this letter.",
    "What did you want to tell them but never did?",
    "What do you hold against them? Say it plainly.",
    "What are you grateful to them for — even if it's hard?",
    "What did you need from them?",
    "What do you want to keep, and what do you want to put down?",
  ],
  emotions: [
    "What would you call this emotion in one word? Now more precisely?",
    "Where do you feel it in your body?",
    "What exactly triggered it — which moment, sentence, thought?",
    "When did you feel the same before? What do those situations share?",
    "Which need is this emotion trying to protect?",
    "What is this emotion telling you?",
    "What do you think about yourself when you feel this?",
    "Which thought keeps coming back? Write it exactly as it sounds.",
    "What is underneath — is there sadness or fear under the anger?",
    "What are you afraid will happen?",
    "How would someone on the outside, without the emotion, describe this?",
    "What here depends on you, and what doesn't?",
    "What would you tell a friend who feels the same?",
    "Finish the sentence: “I feel … because …”",
    "Finish the sentence: “What I really need is…”",
  ],
  dump: [
    "What else do you know about this that you haven't written down?",
    "Which example from your own experience shows it?",
    "How do you know? Who or what taught you this?",
    "What would you disagree with here?",
    "How would you explain it to a beginner?",
    "What mistake did you make before you understood this?",
    "What is the most common misunderstanding about it?",
    "What would a sceptic ask you here?",
    "Where does this connect to something completely different?",
    "What here really matters, and what only looks important?",
    "What don't you know yet and want to find out?",
    "List tools, people, books, numbers — anything that comes to mind.",
    "Finish the sentence: “Most people think…, but…”",
  ],
  free: [
    "Keep going with whatever was in your last sentence.",
    "What surprised you today?",
    "What don't you want to write about? Write about it.",
    "What if it were the other way round?",
    "Describe one thing in great detail — colour, sound, smell.",
    "What question has been on your mind since morning?",
    "Don't know what to write? Write “I don't know what to write” until something comes.",
    "Go back to the sentence you wrote fastest and expand it.",
    "Finish the sentence: “What I really mean is…”",
  ],
};

/** Pierwsze pytanie ćwiczenia — pokazujemy je od razu na starcie. */
export const firstPrompt = (lang: string, ex: Exercise) => (lang === "pl" ? PL : EN)[ex][0];

/** Zapis myśli to kolejne kroki: kolejne pytanie odpowiada kolejnemu nagłówkowi szablonu. */
export const thoughtStep = (lang: string, step: number) => (lang === "pl" ? PL : EN).thought[Math.min(step, 7)];

/** Nekrolog → cele: pytania do kroków 2–5 (krok 1 to losowe pytania z zestawu „obituary”). */
const OBIT_STEPS: Record<"pl" | "en", string[][]> = {
  pl: [
    [],
    ["Przeczytaj nekrolog. Które 3–5 rzeczy powtarzają się albo poruszają Cię najbardziej?", "Nazwij każdą wartość jednym słowem i dopisz zdanie z nekrologu, z którego się wzięła."],
    ["Gdzie jesteś dziś w tej dziedzinie, od 0 do 10? A gdzie chcesz być?", "Co uczciwie napisano by o Tobie, gdybyś odszedł dziś?", "Gdzie luka jest największa — i co ją utrzymuje?"],
    ["Wybierz 2–3 dziedziny z największą luką. Co ma się zmienić w tym roku?", "Jaki jeden konkretny krok zrobisz w tym tygodniu? Kiedy dokładnie?", "Co może Ci przeszkodzić i co wtedy zrobisz?"],
    ["Kiedy przeczytasz to jeszcze raz? Wpisz datę do kalendarza."],
  ],
  en: [
    [],
    ["Read the obituary. Which 3–5 things repeat or move you most?", "Name each value in one word and add the sentence from the obituary it came from."],
    ["Where are you today in this area, from 0 to 10? And where do you want to be?", "What would honestly be written about you if you died today?", "Where is the gap largest — and what keeps it there?"],
    ["Pick 2–3 areas with the largest gap. What should change this year?", "Which one concrete step will you take this week? When exactly?", "What could get in the way, and what will you do then?"],
    ["When will you read this again? Put the date in your calendar."],
  ],
};
/** Sześć horyzontów skupienia: pytania do każdego kroku szablonu (od góry: cel i zasady → następne czynności). */
const HORIZON_STEPS: Record<"pl" | "en", string[][]> = {
  pl: [
    ["Po co to wszystko? Co jest dla Ciebie naprawdę ważne?", "Jakimi zasadami chcesz się kierować — nawet gdy jest trudno?", "Jeśli zrobiłeś ćwiczenie „Nekrolog → cele”, co z niego tu pasuje?"],
    ["Jak wygląda Twoje życie za 3–5 lat, jeśli wszystko pójdzie dobrze? Praca, dom, ludzie, zdrowie.", "Co robisz w zwykły wtorek za pięć lat?"],
    ["Co ma się wydarzyć w ciągu roku–dwóch, żeby ta wizja była bliżej?", "Który cel zmieniłby najwięcej?"],
    ["Za jakie obszary odpowiadasz? Np. zdrowie, rodzina, finanse, dom, rozwój, rola w pracy.", "Który obszar jest dziś zaniedbany? Jaki standard chcesz w nim utrzymać?"],
    ["Jakie projekty (rzeczy z więcej niż jednym krokiem) są w toku albo powinny się zacząć?", "Który projekt wynika z celów wyżej, a który tylko z przyzwyczajenia?", "Co możesz świadomie odłożyć na „kiedyś/może”?"],
    ["Jaka jest następna fizyczna, widoczna czynność dla każdego projektu?", "Co zrobisz jutro rano jako pierwsze?"],
  ],
  en: [
    ["What is it all for? What really matters to you?", "Which principles do you want to live by — even when it's hard?", "If you did “Obituary → goals”, what from it belongs here?"],
    ["What does your life look like in 3–5 years if it all goes well? Work, home, people, health.", "What do you do on an ordinary Tuesday five years from now?"],
    ["What has to happen within a year or two to bring that vision closer?", "Which goal would change the most?"],
    ["Which areas are you responsible for? E.g. health, family, finances, home, growth, your role at work.", "Which area is neglected today? What standard do you want to keep in it?"],
    ["Which projects (anything with more than one step) are underway or should start?", "Which project follows from the goals above, and which only from habit?", "What can you consciously move to “someday/maybe”?"],
    ["What is the next physical, visible action for each project?", "What will you do first thing tomorrow morning?"],
  ],
};

/** Pytanie dla kroku szablonu, w którym stoi kursor (zapis myśli, nekrolog → cele, horyzonty). */
export function stepPrompt(lang: string, ex: "thought" | "obituary" | "horizons", step: number, avoid: string[]): string {
  if (ex === "thought") return thoughtStep(lang, step);
  if (ex === "horizons") {
    const l = HORIZON_STEPS[lang === "pl" ? "pl" : "en"][Math.min(step, 5)];
    return l.find((q) => !avoid.includes(q)) ?? l[0];
  }
  const list = OBIT_STEPS[lang === "pl" ? "pl" : "en"][Math.min(step, 4)];
  if (!list.length) return pickPrompt(lang, "obituary", avoid);
  return list.find((q) => !avoid.includes(q)) ?? list[0];
}
export const hasSteps = (p: Purpose): p is "thought" | "obituary" | "horizons" => p === "thought" || p === "obituary" || p === "horizons";

/** Szablon nowej notatki dla ćwiczenia ("" = pusta notatka). `review` = data następnego przeglądu (nekrolog). */
export function exerciseTemplate(lang: string, ex: Exercise, review = ""): string {
  if (ex === "sweep") return lang === "pl"
    ? `## Zrzut z głowy\n\n- [ ] \n\n## Po zrzucie\n\n> [!tip] Przetwórz każdą pozycję (GTD)\n> Czy to wymaga działania? **Nie** → usuń, przenieś do „kiedyś/może” albo zachowaj jako materiał.\n> **Tak** → zajmie mniej niż 2 minuty? Zrób od razu. Więcej niż jeden krok? To **projekt** — zapisz jego następną czynność.\n> Zrobi to ktoś inny? Deleguj i dopisz do „czekam na”. Ma termin? Do kalendarza. Reszta → lista następnych czynności.\n`
    : `## Mind sweep\n\n- [ ] \n\n## After the sweep\n\n> [!tip] Process each item (GTD)\n> Is it actionable? **No** → delete it, move it to “someday/maybe” or keep it as reference.\n> **Yes** → under 2 minutes? Do it now. More than one step? It's a **project** — write down its next action.\n> Someone else's? Delegate it and add it to “waiting for”. Has a date? Calendar. The rest → your next actions list.\n`;
  if (ex === "horizons") {
    const h = lang === "pl"
      ? ["Horyzont 5 — cel i zasady", "Horyzont 4 — wizja (3–5 lat)", "Horyzont 3 — cele (1–2 lata)", "Horyzont 2 — obszary odpowiedzialności", "Horyzont 1 — projekty", "Pas startowy — następne czynności"]
      : ["Horizon 5 — purpose and principles", "Horizon 4 — vision (3–5 years)", "Horizon 3 — goals (1–2 years)", "Horizon 2 — areas of focus", "Horizon 1 — projects", "Runway — next actions"];
    return h.map((x) => `## ${x}\n\n`).join("") + `${lang === "pl" ? "Następny przegląd" : "Next review"}: ${review}\n`;
  }
  if (ex === "obituary") return lang === "pl"
    ? `## 1. Mój nekrolog\n\n\n\n## 2. Wartości\n\n\n\n## 3. Luka\n\n| Dziedzina | Dziś (0–10) | Chcę (0–10) | Co napisano by dziś |\n|---|---|---|---|\n| Bliscy | | | |\n| Praca | | | |\n| Przyjaciele | | | |\n| Zdrowie | | | |\n| Co po mnie zostanie | | | |\n\n## 4. Cele\n\n- Na ten rok:\n- Krok na ten tydzień:\n- Co może przeszkodzić i co wtedy zrobię:\n\n## 5. Następny przegląd\n\n${review} — przeczytam nekrolog jeszcze raz i ocenię lukę od nowa.\n`
    : `## 1. My obituary\n\n\n\n## 2. Values\n\n\n\n## 3. The gap\n\n| Area | Today (0–10) | Want (0–10) | What would be written today |\n|---|---|---|---|\n| People close to me | | | |\n| Work | | | |\n| Friends | | | |\n| Health | | | |\n| What I leave behind | | | |\n\n## 4. Goals\n\n- This year:\n- A step this week:\n- What could get in the way, and what I will do then:\n\n## 5. Next review\n\n${review} — I will read the obituary again and rate the gap anew.\n`;
  if (ex !== "thought") return "";
  const h = lang === "pl"
    ? ["Sytuacja", "Emocje (0–100)", "Myśl, która się pojawiła", "Co za nią przemawia", "Co jej przeczy", "Pułapki myślenia", "Bardziej wyważone spojrzenie", "Emocje teraz (0–100)"]
    : ["Situation", "Emotions (0–100)", "The thought that came up", "What supports it", "What goes against it", "Thinking traps", "A more balanced view", "Emotions now (0–100)"];
  return h.map((x) => `## ${x}\n\n`).join("");
}

/** Losowe pytanie z zestawu, inne niż ostatnio pokazane. */
export function pickPrompt(lang: string, purpose: Purpose, avoid: string[]): string {
  const list = (lang === "pl" ? PL : EN)[purpose];
  if (purpose === "sweep") return list.find((q) => !avoid.includes(q)) ?? list[list.length - 1]; // lista wyzwalaczy po kolei
  const fresh = list.filter((q) => !avoid.includes(q));
  const pool = fresh.length ? fresh : list;
  return pool[Math.floor(Math.random() * pool.length)];
}
