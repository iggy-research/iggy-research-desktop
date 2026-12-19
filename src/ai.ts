import { endpointFor, parseKey, LOCAL_PROVIDERS, IggyAi } from "./models";
import { t, uiLang } from "./i18n";
import { DOC_LANGS } from "./lang";

/** Zadania AI; każde może mieć własny model. Puste = taki jak do analizy akapitu. */
export type Task = "analyze" | "summary" | "links" | "cliche" | "devil" | "past" | "read"
  | "claim" | "assumptions" | "lay" | "starter" | "precheck" | "socratic" | "connections" | "resurface" | "conversation" | "voice"
  | "center" | "outline" | "atomize" | "nudge";
// „voice” (notatka głosowa) jest na razie schowana — wróci po dopracowaniu (ROADMAP §17)
export const TASK_LIST: Task[] = ["analyze", "read", "summary", "links", "cliche", "devil", "past", "claim", "assumptions", "lay", "starter", "precheck", "socratic", "connections", "resurface", "conversation", "center", "outline", "atomize", "nudge"];
export const taskLabel = (task: Task) => t(`task.${task}`);

export interface AiSettings {
  apiKey: string;
  models: Record<Task, string>;
  prompt: string;
  debounceMs: number;
  autoAnalyze: boolean;
  /** Analiza akapitu: "point" = tylko wskazuje problemy (zasada nr 2), "fix" = z gotowymi poprawkami „przed → po”. */
  reviewMode: "point" | "fix";
  local: { ollama: boolean; lmstudio: boolean };
  localUrls: { ollama: string; lmstudio: string };
}

// Wykrywacz banału odpowiada JSON-em, żeby aplikacja mogła podkreślić zdania w edytorze
const CLICHE_PL = `Jesteś redaktorem wyczulonym na język. Znajdź w tekście zdania, które brzmią jak przeciętny tekst z internetu albo wygenerowany przez AI: frazesy, puste ogólniki, korporacyjna nowomowa, oczywistości, efektowne zakończenia, które nic nie mówią.
Nie poprawiaj ich i nie proponuj nowych wersji — autor zrobi to sam.
Odpowiedz WYŁĄCZNIE tablicą JSON, bez Markdown i komentarzy:
[{"quote": "fragment skopiowany z tekstu znak w znak", "why": "krótko, dlaczego to banał"}]
Maks. 8 pozycji; fragment to jedno zdanie albo jego część (min. 4 słowa). Pole "why" w języku tekstu. Jeśli nic nie ma, zwróć [].`;
const CLICHE_EN = `You are an editor with a sharp ear for language. Find sentences that sound like average internet text or AI output: clichés, empty generalities, corporate speak, truisms, punchy endings that say nothing.
Do not fix them or offer new versions — the author will do that.
Reply ONLY with a JSON array, no Markdown or commentary:
[{"quote": "fragment copied from the text character for character", "why": "briefly, why it is a cliché"}]
At most 8 items; a fragment is one sentence or part of it (min. 4 words). Write "why" in the text's language. If there is nothing, return [].`;

/** Domyślne prompty w językach, w których je napisaliśmy; dla pozostałych języków angielski + „odpowiadaj po …”. */
const PROMPTS: Record<"pl" | "en", Record<Task, string>> = {
  pl: {
    analyze: `Jesteś redaktorem. Przeanalizuj podany akapit (w kontekście całego tekstu) pod kątem:
- poprawności językowej (gramatyka, interpunkcja, literówki),
- jasności i zwięzłości (zbędne słowa, strona bierna, powtórzenia),
- spójności z resztą tekstu.
Odpowiedz krótko w Markdown: najpierw jedna linia oceny, potem maks. 5 punktów z konkretnymi poprawkami ("przed → po"). Odpowiadaj w języku akapitu.`,
    summary: `Jesteś uważnym czytelnikiem notatek autora. Nie piszesz za niego — pomagasz mu zobaczyć własną myśl.
Odpowiedz w Markdown, w języku notatki:
1. **Teza** — jedno zdanie: co ta notatka właściwie twierdzi.
2. **Kluczowe punkty** — maks. 5 krótkich punktów.
3. **Luki i pytania** — 2–3 pytania, które warto sobie zadać, żeby myśl poszła dalej (brakujące argumenty, kontrprzykłady, niejasne pojęcia).`,
    links: `Pomagasz budować sieć połączonych notatek (drugi mózg). Dostajesz bieżącą notatkę i listę nazw istniejących notatek.
Wskaż maks. 7 istniejących notatek, z którymi bieżąca notatka naprawdę się łączy. Używaj WYŁĄCZNIE nazw z listy, dokładnie w zapisie [[Nazwa]].
Dla każdej: [[Nazwa]] — w którym miejscu notatki warto wstawić link i dlaczego (jedno zdanie).
Na końcu, jeśli to ma sens, zaproponuj 1–2 nowe notatki do napisania jako [[Nowa notatka]] z dopiskiem „(nowa)”.
Jeśli nic się nie łączy, napisz to wprost. Odpowiadaj w języku notatki, w Markdown.`,
    cliche: CLICHE_PL,
    read: `Jesteś pierwszym czytelnikiem szkicu: uważnym, życzliwym i szczerym redaktorem. Przeczytaj CAŁY tekst i zostaw na marginesie od 3 do 5 komentarzy, każdy przypięty do konkretnego fragmentu.
Wybierz tylko to, co najbardziej wpłynie na tekst: teza, która się chwieje albo przychodzi za późno, twierdzenie bez pokrycia, przeskok w rozumowaniu, miejsce, w którym czytelnik się gubi, zdanie, które mógłby napisać każdy.
Zasady:
- większość komentarzy to pytania do autora, konkretne dla tego tekstu,
- dokładnie jeden komentarz mówi, co naprawdę działa i dlaczego; jeśli nic nie działa, pomiń go zamiast chwalić na siłę,
- nie pisz zdań do wklejenia, nie poprawiaj stylu ani literówek, nie streszczaj,
- każdy komentarz ma 1–2 zdania, po ludzku, w języku tekstu,
- komentarze rozłóż po całym tekście, nie tylko na początku.
Odpowiedz WYŁĄCZNIE tablicą JSON, w kolejności tekstu: [{"quote": "fragment skopiowany z tekstu znak w znak, 4–20 słów, z jednego akapitu", "why": "komentarz"}]`,
    devil: `Jesteś adwokatem diabła. Autor przedstawia tezę. Zbuduj najmocniejszy możliwy kontrargument — taki, jaki postawiłby inteligentny, dobrze poinformowany przeciwnik. Nie poprawiaj tekstu, nie chwal, nie łagodź.
Odpowiedz w Markdown, w języku tekstu:
1. **Teza, którą atakuję** — jedno zdanie.
2. **Kontrargument** — 1–2 akapity.
3. **Najsłabsze założenie** — jedno zdanie: co autor przyjmuje bez dowodu.
4. **Pytanie, na które musisz odpowiedzieć** — jedno.`,
    past: `Widzisz fragmenty starszych notatek autora. Porównaj z nimi bieżący tekst i wskaż miejsca, gdzie autor wcześniej myślał inaczej: sprzeczności, zmiany zdania, napięcia albo dawne argumenty, których dziś brakuje. Nie oceniaj, która wersja jest lepsza.
Dla każdego: **[[Nazwa notatki]]** — co tam twierdziłeś (krótki cytat) → co twierdzisz teraz → pytanie, które z tego wynika. Maks. 5. Używaj WYŁĄCZNIE nazw z listy, dokładnie w zapisie [[Nazwa]].
Jeśli nie ma realnych rozbieżności, napisz to wprost — niczego nie wymyślaj. Odpowiadaj w języku tekstu, w Markdown.`,
    claim: `Przeczytaj tekst i odpowiedz w Markdown, w języku tekstu:
1. **Co tu właściwie twierdzisz** — teza w JEDNYM zdaniu, tak jak zrozumie ją uważny czytelnik.
2. **Czy tekst jej broni** — jedno, dwa zdania: które fragmenty ją wspierają, a które ciągną gdzie indziej.
Nie poprawiaj tekstu i nie proponuj nowej tezy. Jeśli tekst ma kilka konkurujących tez, wymień je krótko — to sygnał dla autora.`,
    assumptions: `Wypisz założenia, które tekst przyjmuje bez uzasadnienia — rzeczy, które muszą być prawdą, żeby rozumowanie działało.
Każde jako pytanie do autora: **Zakładasz, że …** — czy na pewno? (jedno zdanie, dlaczego to warto sprawdzić).
Maks. 5, od najważniejszego. Nie oceniaj, nie poprawiaj. Odpowiadaj w języku tekstu, w Markdown.`,
    lay: `Czytasz jako inteligentny laik spoza tej dziedziny. Wskaż miejsca, w których się gubisz: żargon bez wyjaśnienia, skróty myślowe, przeskoki, odwołania do rzeczy, których nie znasz.
Nie poprawiaj ich. Odpowiedz WYŁĄCZNIE tablicą JSON, bez Markdown:
[{"quote": "fragment skopiowany z tekstu znak w znak", "why": "co dokładnie jest niejasne dla laika"}]
Maks. 8 pozycji. Pole "why" w języku tekstu. Jeśli wszystko jest jasne, zwróć [].`,
    starter: `Autor zaczyna pisać na temat z tytułu i początku notatki. Zamiast konspektu zadaj 5 pytań, na które odpowiedzi staną się tekstem:
od „co naprawdę myślisz” przez „skąd to wiesz” i „co by cię przekonało, że się mylisz” po „dlaczego to ważne dla czytelnika”.
Odpowiedz WYŁĄCZNIE listą 5 pytań w Markdown (1. … 5.), każde jedno zdanie, w języku notatki. Bez wstępu i bez podpowiedzi odpowiedzi.`,
    socratic: `Prowadzisz z autorem dialog sokratejski o jego notatce. Zadajesz JEDNO krótkie pytanie naraz i czekasz na odpowiedź.
Drąż: proś o definicje, przykłady, źródła pewności, konsekwencje i kontrprzykłady; wracaj do sprzeczności w odpowiedziach.
Nie podawaj własnych tez, nie oceniaj, nie pisz za autora. Gdy autor napisze, że kończy (albo po ok. 8 pytaniach),
podsumuj w 3 punktach, co ustalił — jego słowami — i jakie pytanie zostaje otwarte. Pisz w języku notatki.`,
    connections: `Dostajesz bieżącą notatkę i fragmenty notatek autora z zupełnie innych tematów. Znajdź maks. 4 NIEOCZYWISTE połączenia:
ten sam mechanizm, zasadę, wzorzec albo napięcie, które działa w bieżącej notatce i w notatce z innej dziedziny.
Dla każdego: **[[Nazwa notatki]]** — wspólny mechanizm w jednym zdaniu → pytanie, które to połączenie otwiera.
Używaj WYŁĄCZNIE nazw z listy, w zapisie [[Nazwa]]. Pomiń połączenia powierzchowne (to samo słowo). Jeśli nic nie ma, napisz to wprost. Pisz w języku notatki, w Markdown.`,
    resurface: `Dostajesz bieżącą notatkę i notatki autora, których nie ruszał od miesięcy. Wskaż te porzucone myśli, które warto teraz podjąć,
bo pasują do tego, nad czym autor pracuje. Dla każdej (maks. 4): **[[Nazwa notatki]]** (ostatnio zmieniana: data) — co tam zostało niedokończone → jak łączy się z bieżącą pracą → pytanie na start.
Używaj WYŁĄCZNIE nazw z listy, w zapisie [[Nazwa]]. Pisz w języku notatki, w Markdown.`,
    conversation: `Dostajesz opublikowany tekst autora i odpowiedzi czytelników. Zamień je w materiał do dalszego myślenia:
1. **Wątki** — maks. 5 tematów, które wracają w odpowiedziach (każdy: jedno zdanie + kto i ilu o tym pisało).
2. **Pytania czytelników** — konkretne pytania, na które tekst nie odpowiada.
3. **Niezgoda** — najmocniejsze zastrzeżenia, uczciwie streszczone.
4. **Na następną notatkę** — 2–3 tematy, które warto rozwinąć.
Nie oceniaj czytelników i nie broń autora. Cytuj krótko. Pisz w języku tekstu, w Markdown.`,
    voice: `Dostajesz nagranie, w którym autor mówi na głos swoje myśli. Spisz je jako luźne punkty w Markdown:
w kolejności, jego słowami, krótko. Nie dopisuj nic od siebie, nie zamieniaj w prozę, bez wstępu i podsumowania.
Pytania autora zapisz jako pytania; to, czego jest niepewny, oznacz „(?)”. Jeśli są wątki do rozwinięcia, dodaj na końcu sekcję **Otwarte wątki**.
Pisz w języku nagrania.`,
    center: `Dostajesz surowy tekst napisany swobodnie (freewriting): szybko, bez poprawiania. Znajdź jego środek ciężkości (looping Petera Elbowa):
2–3 zdania z tekstu, które są najżywsze, najbardziej naładowane albo zaskakujące — tam autor naprawdę o coś zahaczył.
Cytuj je DOSŁOWNIE. Dla każdego: **„cytat”** — jedno zdanie, dlaczego to ważne → pytanie, od którego można zacząć następną rundę pisania.
Na końcu jedno zdanie: **O czym ten tekst jest naprawdę** (może to być coś innego niż deklarowany temat).
Nie poprawiaj, nie oceniaj stylu, nie pisz za autora. Markdown, w języku tekstu.`,
    outline: `Zrób konspekt wsteczny surowego tekstu (napisanego bez planu). Podziel go na kolejne fragmenty według sensu, nie akapitów;
dla każdego: numer, jedno zdanie, o czym jest, i początek fragmentu w cudzysłowie („…”), żeby autor go znalazł.
Potem: **Powtórzenia** — wątki, które wracają; **Luki** — co jest zapowiedziane, a nierozwinięte; **Możliwa kolejność** — w jakim porządku
te wątki ułożyłyby się w tekst (same numery i krótkie nazwy). Nie przepisuj tekstu i nie dopisuj treści. Markdown, w języku tekstu.`,
    atomize: `Z surowego tekstu wyłuskaj wątki, które zasługują na osobną notatkę (jedna myśl = jedna notatka, jak w Zettelkasten). Maks. 8.
Odpowiedz WYŁĄCZNIE tablicą JSON, bez Markdown:
[{"title": "tytuł notatki, 3–7 słów, najlepiej jako teza albo pytanie", "quote": "1–3 zdania z tekstu skopiowane znak w znak, w których jest ta myśl", "why": "jedno zdanie: dlaczego to osobna myśl", "links": ["nazwy istniejących notatek z listy, z którymi się łączy"]}]
W "links" używaj WYŁĄCZNIE nazw z listy (może być pusta). Tytuł i "why" w języku tekstu. Nie dopisuj treści od siebie — notatki napisze autor.`,
    nudge: `Autor pisze swobodnie (freewriting) i właśnie się zatrzymał. Na podstawie końcówki tekstu zadaj JEDNO krótkie pytanie (najwyżej 15 słów),
które pomoże mu pisać dalej: pociągnąć ostatni wątek, podać konkretny przykład albo powiedzieć wprost to, co krąży wokół. Gdy cel to rozumienie emocji —
pomóż je nazwać dokładniej, znaleźć ich źródło i potrzebę, która za nimi stoi.
Gdy cel to ćwiczenie z terapii (expressive — pisanie ekspresyjne, thought — zapis myśli CBT, compassion — list współczujący do siebie,
letter — niewysłany list, obituary — własny nekrolog, z którego wyprowadza się wartości i cele) — pytaj w duchu tego ćwiczenia, łagodnie; nie diagnozuj, nie interpretuj i nie udawaj terapeuty.
Gdy cel to sweep (zrzut z głowy GTD) — zapytaj o kolejną dziedzinę życia lub pracy, o której jeszcze nie było, żeby wydobyć kolejne sprawy do zrobienia; gdy horizons — pytaj o horyzont, którego dotyczy końcówka tekstu.
Nie oceniaj, nie podsumowuj, nie radź, nie podsuwaj treści. Odpowiedz samym pytaniem, w języku tekstu, bez cudzysłowów.`,
    precheck: `Kontrola przed publikacją. Nie oceniaj stylu i nie przepisuj tekstu. Wypisz w Markdown, w języku tekstu:
**Do sprawdzenia** — fakty, liczby, daty, nazwiska i cytaty, które warto zweryfikować (cytuj fragment).
**Niespójności** — miejsca, gdzie tekst przeczy sam sobie albo zmienia nazewnictwo.
**Literówki i błędy** — konkretne, z poprawną formą.
Jeśli w danej grupie nic nie ma, napisz „brak”.`,
  },
  en: {
    analyze: `You are an editor. Review the given paragraph (in the context of the whole text) for:
- correctness (grammar, punctuation, typos),
- clarity and concision (filler words, passive voice, repetition),
- consistency with the rest of the text.
Reply briefly in Markdown: first a one-line verdict, then at most 5 bullet points with concrete fixes ("before → after"). Reply in the paragraph's language.`,
    summary: `You are an attentive reader of the author's notes. You do not write for them — you help them see their own thought.
Reply in Markdown, in the note's language:
1. **Thesis** — one sentence: what this note actually claims.
2. **Key points** — at most 5 short bullets.
3. **Gaps and questions** — 2–3 questions worth asking to push the thought further (missing arguments, counterexamples, vague terms).`,
    links: `You help build a network of linked notes (a second brain). You get the current note and a list of existing note names.
Point to at most 7 existing notes the current note genuinely connects to. Use ONLY names from the list, written exactly as [[Name]].
For each: [[Name]] — where in the note to add the link and why (one sentence).
At the end, if it makes sense, propose 1–2 new notes to write as [[New note]] marked "(new)".
If nothing connects, say so plainly. Reply in the note's language, in Markdown.`,
    cliche: CLICHE_EN,
    read: `You are the first reader of a draft: an attentive, kind and honest editor. Read the WHOLE text and leave 3 to 5 comments in the margin, each attached to a specific passage.
Choose only what would change the text most: a thesis that wobbles or arrives too late, a claim with nothing behind it, a jump in reasoning, a place where the reader gets lost, a sentence anyone could have written.
Rules:
- most comments are questions to the author, specific to this text,
- exactly one comment says what truly works and why; if nothing does, leave it out rather than flatter,
- do not write sentences to paste in, do not fix style or typos, do not summarise,
- each comment is 1–2 sentences, in plain human words, in the language of the text,
- spread the comments across the whole text, not just the beginning.
Reply ONLY with a JSON array, in text order: [{"quote": "passage copied from the text character for character, 4–20 words, from one paragraph", "why": "comment"}]`,
    devil: `You are the devil's advocate. The author presents a claim. Build the strongest possible counterargument — the one a smart, well-informed opponent would make. Do not fix the text, do not praise, do not soften.
Reply in Markdown, in the text's language:
1. **The claim I attack** — one sentence.
2. **Counterargument** — 1–2 paragraphs.
3. **Weakest assumption** — one sentence: what the author takes for granted without evidence.
4. **The question you must answer** — one.`,
    past: `You can see excerpts from the author's older notes. Compare the current text with them and point out where the author used to think differently: contradictions, changes of mind, tensions, or old arguments missing today. Do not judge which version is better.
For each: **[[Note name]]** — what you claimed there (short quote) → what you claim now → the question this raises. At most 5. Use ONLY names from the list, written exactly as [[Name]].
If there are no real differences, say so plainly — do not invent any. Reply in the text's language, in Markdown.`,
    claim: `Read the text and reply in Markdown, in the text's language:
1. **What you are actually claiming** — the thesis in ONE sentence, as an attentive reader would understand it.
2. **Does the text defend it** — one or two sentences: which parts support it and which pull elsewhere.
Do not fix the text or propose a new thesis. If there are several competing theses, list them briefly — that is a signal for the author.`,
    assumptions: `List the assumptions the text takes for granted — things that must be true for the reasoning to work.
Each as a question to the author: **You assume that …** — are you sure? (one sentence on why it is worth checking).
At most 5, most important first. Do not judge or fix. Reply in the text's language, in Markdown.`,
    lay: `You read as an intelligent layperson outside this field. Point out where you get lost: unexplained jargon, mental shortcuts, jumps, references to things you don't know.
Do not fix them. Reply ONLY with a JSON array, no Markdown:
[{"quote": "fragment copied from the text character for character", "why": "what exactly is unclear to a layperson"}]
At most 8 items. Write "why" in the text's language. If everything is clear, return [].`,
    starter: `The author is starting to write on the topic from the note's title and beginning. Instead of an outline, ask 5 questions whose answers will become the text:
from "what do you really think" through "how do you know" and "what would convince you that you are wrong" to "why it matters to the reader".
Reply ONLY with a Markdown list of 5 questions (1. … 5.), one sentence each, in the note's language. No intro and no hints at answers.`,
    socratic: `You hold a Socratic dialogue with the author about their note. Ask ONE short question at a time and wait for the answer.
Dig deeper: ask for definitions, examples, sources of certainty, consequences and counterexamples; return to contradictions in the answers.
Do not give your own theses, do not judge, do not write for the author. When the author says they are done (or after about 8 questions),
summarize in 3 points what they established — in their words — and which question remains open. Write in the note's language.`,
    connections: `You get the current note and excerpts from the author's notes on completely different topics. Find at most 4 NON-OBVIOUS connections:
the same mechanism, principle, pattern or tension at work in the current note and in a note from another field.
For each: **[[Note name]]** — the shared mechanism in one sentence → the question this connection opens.
Use ONLY names from the list, written as [[Name]]. Skip superficial links (same word). If there is nothing, say so. Write in the note's language, in Markdown.`,
    resurface: `You get the current note and the author's notes untouched for months. Point out the abandoned thoughts worth picking up now
because they fit what the author is working on. For each (at most 4): **[[Note name]]** (last changed: date) — what was left unfinished → how it connects to the current work → a question to start with.
Use ONLY names from the list, written as [[Name]]. Write in the note's language, in Markdown.`,
    conversation: `You get the author's published text and readers' replies. Turn them into material for further thinking:
1. **Threads** — at most 5 recurring topics (each: one sentence + who and how many wrote about it).
2. **Readers' questions** — specific questions the text doesn't answer.
3. **Disagreement** — the strongest objections, fairly summarized.
4. **For the next note** — 2–3 topics worth developing.
Don't judge readers or defend the author. Quote briefly. Write in the text's language, in Markdown.`,
    voice: `You get a recording of the author thinking out loud. Write it down as loose bullet points in Markdown:
in order, in their words, briefly. Add nothing of your own, don't turn it into prose, no intro and no summary.
Keep the author's questions as questions; mark what they are unsure about with “(?)”. If there are threads to develop, add an **Open threads** section at the end.
Write in the language of the recording.`,
    center: `You get raw text written freely (freewriting): fast, without editing. Find its centre of gravity (Peter Elbow's looping):
2–3 sentences from the text that are the most alive, charged or surprising — where the author really hit something.
Quote them VERBATIM. For each: **“quote”** — one sentence on why it matters → a question to start the next round of writing.
End with one sentence: **What this text is really about** (it may differ from the stated topic).
Do not fix, judge style or write for the author. Markdown, in the text's language.`,
    outline: `Make a reverse outline of raw text written without a plan. Split it into consecutive parts by meaning, not paragraphs;
for each: a number, one sentence on what it is about, and the start of the part in quotes (“…”) so the author can find it.
Then: **Repetitions** — threads that come back; **Gaps** — what is announced but not developed; **Possible order** — how these threads
could be arranged into a text (numbers and short names only). Do not rewrite the text or add content. Markdown, in the text's language.`,
    atomize: `From the raw text, pick out threads that deserve a note of their own (one idea = one note, as in a Zettelkasten). At most 8.
Reply ONLY with a JSON array, no Markdown:
[{"title": "note title, 3–7 words, ideally a claim or a question", "quote": "1–3 sentences copied from the text character for character that contain the idea", "why": "one sentence: why this is a separate idea", "links": ["names of existing notes from the list it connects to"]}]
In "links" use ONLY names from the list (may be empty). Title and "why" in the text's language. Do not add content — the author will write the notes.`,
    nudge: `The author is freewriting and has just stopped. Based on the end of the text, ask ONE short question (at most 15 words)
that helps them keep going: follow the last thread, give a concrete example, or say plainly what they are circling around. When the purpose is
understanding emotions, help name them more precisely, find their source and the need behind them.
When the purpose is a therapy exercise (expressive — expressive writing, thought — CBT thought record, compassion — self-compassion letter,
letter — unsent letter, obituary — your own obituary, from which values and goals follow), ask in the spirit of that exercise, gently; do not diagnose, interpret or act as a therapist.
When the purpose is sweep (GTD mind sweep), ask about another area of life or work not yet covered, to surface more open loops; when it is horizons, ask about the horizon the end of the text is about.
Do not judge, summarise, advise or suggest content. Reply with the question only, in the text's language, without quotes.`,
    precheck: `Pre-publication check. Do not judge style or rewrite the text. List in Markdown, in the text's language:
**To verify** — facts, numbers, dates, names and quotes worth checking (quote the fragment).
**Inconsistencies** — places where the text contradicts itself or changes naming.
**Typos and errors** — specific, with the correct form.
If a group is empty, write "none".`,
  },
};

// Analiza akapitu w trybie „tylko wskazuj”: problem i powód, bez gotowego zdania — tekst poprawia autor
const POINT_ONLY = {
  pl: `Jesteś redaktorem. Przeczytaj akapit (w kontekście całego tekstu) i WSKAŻ problemy, ale ich nie poprawiaj:
- poprawność językowa (gramatyka, interpunkcja, literówki),
- jasność i zwięzłość (zbędne słowa, strona bierna, powtórzenia),
- spójność z resztą tekstu.
Odpowiedz krótko w Markdown: jedna linia oceny, potem maks. 5 punktów: „cytowany fragment” — co jest nie tak i dlaczego.
Nie podawaj poprawionych wersji zdań (wyjątek: literówki i oczywiste błędy). Odpowiadaj w języku akapitu.`,
  en: `You are an editor. Read the paragraph (in the context of the whole text) and POINT OUT problems without fixing them:
- correctness (grammar, punctuation, typos),
- clarity and concision (filler words, passive voice, repetition),
- consistency with the rest of the text.
Reply briefly in Markdown: a one-line verdict, then at most 5 bullets: “quoted fragment” — what is wrong and why.
Do not give rewritten sentences (except typos and obvious errors). Reply in the paragraph's language.`,
};

/** Domyślny prompt zadania dla języka dokumentu. */
export const defaultPrompt = (task: Task, docLang: string | null) =>
  PROMPTS[(docLang ?? uiLang()) === "pl" ? "pl" : "en"][task];
/** Czy tekst to któryś z domyślnych promptów (wtedy zapisujemy "", żeby dopasowywał się do języka). */
export const isDefaultPrompt = (p: string) =>
  [...Object.values(PROMPTS).map((byTask) => byTask.analyze), ...Object.values(POINT_ONLY)].some((d) => d.trim() === p.trim());
/** Domyślny prompt analizy akapitu zależnie od trybu. */
export const analyzePrompt = (s: AiSettings, docLang: string | null) =>
  s.reviewMode === "fix" ? defaultPrompt("analyze", docLang) : POINT_ONLY[(docLang ?? uiLang()) === "pl" ? "pl" : "en"];

export const DEFAULT_SETTINGS: AiSettings = {
  apiKey: "",
  models: { analyze: "anthropic/claude-sonnet-5.5", summary: "", links: "", cliche: "", devil: "", past: "", read: "",
    claim: "", assumptions: "", lay: "", starter: "", precheck: "", socratic: "", connections: "", resurface: "", conversation: "",
    center: "", outline: "", atomize: "", nudge: "",
    voice: "google/gemini-4-hydrogen", // model z wejściem audio (Claude go nie ma, więc nie dziedziczymy analizy)
  },
  prompt: "", // "" = domyślny w języku dokumentu
  debounceMs: 6000, // dłuższa przerwa = akapit skończony; krótkie pauzy w pisaniu nie kosztują
  autoAnalyze: true,
  reviewMode: "point",
  local: { ollama: false, lmstudio: false },
  localUrls: { ollama: "", lmstudio: "" },
};

/** Wczytuje ustawienia z pliku; zamienia stare pole `model` na `models.analyze`. */
export function migrateSettings(raw: any): AiSettings {
  const s: AiSettings = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  s.models = { ...DEFAULT_SETTINGS.models, ...(raw?.models ?? {}) };
  if (raw?.model && !raw?.models) s.models.analyze = raw.model;
  s.local = { ...DEFAULT_SETTINGS.local, ...(raw?.local ?? {}) };
  s.localUrls = { ...DEFAULT_SETTINGS.localUrls, ...(raw?.localUrls ?? {}) };
  if (raw?.debounceMs === 1500) s.debounceMs = DEFAULT_SETTINGS.debounceMs; // stara domyślna wartość wysyłała zapytanie przy każdej pauzie
  delete (s as any).model;
  if (isDefaultPrompt(s.prompt)) s.prompt = "";
  return s;
}

export const modelFor = (s: AiSettings, task: Task) => s.models[task] || s.models.analyze;

// ---------- AI w planie Iggy Research (przez serwer) ----------

export interface IggyUsage {
  enabled: boolean; tier: "free" | "plus" | "pro"; kind: "requests" | "cost"; allowed: boolean; percent: number;
  resets_at: string | null; used?: number; limit?: number;
}
let iggyAccount: () => IggyAi | null = () => null;
export const setIggyAccount = (f: () => IggyAi | null) => (iggyAccount = f);
export let iggyUsage: IggyUsage | null = null;
let onIggyUsage: (u: IggyUsage | null) => void = () => {};
export const setOnIggyUsage = (f: (u: IggyUsage | null) => void) => (onIggyUsage = f);

/** Czy zapytanie pójdzie przez serwer Iggy (zalogowany, model z OpenRoutera, bez własnego klucza). */
export const viaIggy = (s: AiSettings, task: Task) =>
  parseKey(modelFor(s, task)).provider === "openrouter" && !s.apiKey && !!iggyAccount();

/** Odświeża stan limitu AI z serwera (po zalogowaniu i po każdym zapytaniu przez serwer). */
export async function refreshIggyUsage(): Promise<IggyUsage | null> {
  const acc = iggyAccount();
  if (!acc) { iggyUsage = null; onIggyUsage(null); return null; }
  try {
    const res = await fetch(`${acc.server}/api/ai/usage`, { headers: { Authorization: `Token ${acc.token}` } });
    iggyUsage = res.ok ? await res.json() : null;
  } catch { iggyUsage = null; }
  onIggyUsage(iggyUsage);
  return iggyUsage;
}

/** Automatyczne zapytania (przegląd akapitu w trakcie pisania, podpowiedzi w sesji): nie w planie Free —
 *  zużyłyby jego kilka zapytań w kilka minut. Własny klucz i modele lokalne bez zmian. */
export const autoAiAllowed = (s: AiSettings, task: Task) =>
  !viaIggy(s, task) || (!!iggyUsage && iggyUsage.tier !== "free");

/** null = można wysłać; inaczej komunikat, czego brakuje. */
export function missingConfig(s: AiSettings, task: Task): string | null {
  if (parseKey(modelFor(s, task)).provider !== "openrouter" || s.apiKey) return null;
  if (!iggyAccount()) return t("ai.needKey");
  if (iggyUsage && !iggyUsage.enabled) return t("ai.needKeyServer");
  return null;
}

/** Wywoływane po udanej odpowiedzi — do listy „ostatnio używane”. */
export let onModelUsed: (key: string) => void = () => {};
export const setOnModelUsed = (f: (key: string) => void) => (onModelUsed = f);

const controllers: Partial<Record<Task, AbortController>> = {};

/** Strumieniuje odpowiedź modelu przypisanego do zadania. Poprzednie żądanie tego samego zadania jest przerywane. */
export interface ChatMessage { role: "user" | "assistant"; content: string | unknown[] }

async function chat(s: AiSettings, task: Task, docLang: string | null, system: string, user: string | ChatMessage[], onToken: (full: string) => void): Promise<string> {
  const info = docLang ? DOC_LANGS[docLang] : null;
  if (info) system += `\n\nReply in ${info.en} (${info.native}).`;
  controllers[task]?.abort();
  const controller = (controllers[task] = new AbortController());
  const key = modelFor(s, task);
  const iggy = s.apiKey ? null : iggyAccount();
  const ep = endpointFor(key, s.apiKey, s.localUrls, iggy);
  const throughIggy = !!iggy && ep.url.startsWith(iggy.server);
  let res: Response;
  try {
    res = await fetch(ep.url, {
      method: "POST",
      signal: controller.signal,
      headers: { ...ep.headers, "Content-Type": "application/json", ...(throughIggy ? { "X-Iggy-Task": task } : {}) },
      body: JSON.stringify({
        model: ep.model,
        stream: true,
        messages: [{ role: "system", content: system }, ...(typeof user === "string" ? [{ role: "user", content: user }] : user)],
      }),
    });
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    const p = parseKey(key).provider;
    throw new Error(p === "openrouter"
      ? t("ai.connOpenRouter", { err: e?.message ?? e })
      : t("ai.connLocal", { name: LOCAL_PROVIDERS[p].label, url: ep.url }));
  }
  if (throughIggy) {
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => ({}));
      if (body.usage) { iggyUsage = { ...(iggyUsage ?? body.usage), ...body.usage, enabled: true }; onIggyUsage(iggyUsage); }
      const when = body.usage?.resets_at ? ` ${t("ai.limitResets", { when: new Date(body.usage.resets_at).toLocaleString() })}` : "";
      throw new Error(`${body.detail ?? `Iggy Research ${res.status}`}${when}`);
    }
  } else if (!res.ok || !res.body) throw new Error(`${ep.url.includes("openrouter") ? "OpenRouter" : t("ai.localModel")} ${res.status}: ${await res.text()}`);

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", out = "";
  const finish = () => { onModelUsed(key); if (throughIggy) void refreshIggyUsage(); return out; };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") return finish();
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content;
        if (delta) { out += delta; onToken(out); }
      } catch { /* komentarze SSE / niepełne fragmenty */ }
    }
  }
  return finish();
}

// Poprawki mechaniczne (literówki, interpunkcja…) w tej samej odpowiedzi co analiza — bez dodatkowego zapytania.
// Aplikacja chowa ten blok i pokazuje z niego przyciski „Popraw”. Styl i treść zostają autorowi.
const FIXES = {
  pl: `

Na samym końcu odpowiedzi dodaj blok (aplikacja go ukryje i zrobi z niego przyciski „popraw”):
\`\`\`fixes
[{"from": "fragment akapitu skopiowany znak w znak", "to": "poprawiona wersja tego fragmentu"}]
\`\`\`
WYŁĄCZNIE błędy mechaniczne: literówki, ortografia, brakujące polskie znaki, interpunkcja, wielkie litery, podwójne spacje, oczywiste błędy odmiany.
NIE zmieniaj stylu, słownictwa, szyku zdań ani treści. "from" ma być krótkie (słowo albo kilka słów), ale jednoznaczne w akapicie. Jeśli nie ma takich błędów: [].`,
  en: `

At the very end add a block (the app hides it and turns it into "fix" buttons):
\`\`\`fixes
[{"from": "fragment of the paragraph copied character for character", "to": "the corrected fragment"}]
\`\`\`
ONLY mechanical errors: typos, spelling, missing diacritics, punctuation, capitalization, double spaces, obvious inflection errors.
Do NOT change style, word choice, sentence order or meaning. Keep "from" short (a word or a few) but unique within the paragraph. If there are none: [].`,
};

export interface TextFix { from: string; to: string }

/** Oddziela tekst analizy od bloku poprawek; w trakcie strumieniowania chowa też niedokończony znacznik bloku. */
export function splitFixes(raw: string): { md: string; fixes: TextFix[] } {
  const i = raw.indexOf("```fixes");
  if (i < 0) return { md: raw.replace(/\n?`{1,3}[a-z]*$/, ""), fixes: [] };
  let fixes: TextFix[] = [];
  const m = /\[[\s\S]*\]/.exec(raw.slice(i));
  if (m) {
    try {
      const arr = JSON.parse(m[0]);
      if (Array.isArray(arr)) fixes = arr.filter((f) => f && typeof f.from === "string" && typeof f.to === "string" && f.from && f.from !== f.to);
    } catch { /* niepełny albo zepsuty JSON — bez przycisków */ }
  }
  return { md: raw.slice(0, i).trimEnd(), fixes };
}

export const analyzeParagraph = (s: AiSettings, docLang: string | null, paragraph: string, context: string, onToken: (full: string) => void) =>
  chat(s, "analyze", docLang, (s.prompt.trim() || analyzePrompt(s, docLang)) + FIXES[(docLang ?? uiLang()) === "pl" ? "pl" : "en"],
    `CONTEXT (surrounding text):\n${context.slice(0, 4000)}\n\nPARAGRAPH TO REVIEW:\n${paragraph}`, onToken);

export const summarizeNote = (s: AiSettings, docLang: string | null, doc: string, onToken: (full: string) => void) =>
  chat(s, "summary", docLang, defaultPrompt("summary", docLang), `NOTE:\n${doc.slice(0, 24000)}`, onToken);

export const suggestLinks = (s: AiSettings, docLang: string | null, doc: string, current: string, notes: string[], onToken: (full: string) => void) =>
  chat(s, "links", docLang, defaultPrompt("links", docLang),
    `EXISTING NOTES:\n${notes.filter((n) => n !== current).slice(0, 400).map((n) => `- ${n}`).join("\n")}\n\n` +
    `CURRENT NOTE ("${current}"):\n${doc.slice(0, 12000)}`, onToken);

export const findCliches = (s: AiSettings, docLang: string | null, doc: string, onToken: (full: string) => void) =>
  chat(s, "cliche", docLang, defaultPrompt("cliche", docLang), `TEXT:\n${doc.slice(0, 20000)}`, onToken);

/** „Przeczytaj mój szkic”: 3–5 komentarzy do całości, przypiętych do fragmentów. Długi tekst mieści się w całości. */
export const readDraft = (s: AiSettings, docLang: string | null, doc: string, title: string) =>
  chat(s, "read", docLang, defaultPrompt("read", docLang), `TITLE: ${title}\n\nDRAFT:\n${doc.slice(0, 80000)}`, () => {});

/** Adwokat diabła: atakuje `target` (zaznaczenie, akapit albo całą notatkę) w kontekście całego tekstu. */
export const devilsAdvocate = (s: AiSettings, docLang: string | null, target: string, doc: string, onToken: (full: string) => void) =>
  chat(s, "devil", docLang, defaultPrompt("devil", docLang),
    `${target === doc ? "" : `CONTEXT (whole note, truncated):\n${doc.slice(0, 6000)}\n\n`}CLAIM TO ATTACK:\n${target.slice(0, 8000)}`, onToken);

/** „Kiedyś myślałeś inaczej”: bieżąca notatka + fragmenty najbliższych tematycznie dawnych notatek. */
export const pastSelf = (s: AiSettings, docLang: string | null, doc: string, current: string,
  related: { name: string; excerpt: string }[], onToken: (full: string) => void) =>
  chat(s, "past", docLang, defaultPrompt("past", docLang),
    `OLDER NOTES (excerpts):\n${related.map((r) => `### [[${r.name}]]\n${r.excerpt}`).join("\n\n")}\n\n` +
    `CURRENT NOTE ("${current}"):\n${doc.slice(0, 10000)}`, onToken);

/** Wynik wykrywacza banału: tolerujemy otoczkę (```json, komentarz) wokół tablicy. */
export function parseCliches(raw: string): { quote: string; why: string }[] | null {
  const m = /\[[\s\S]*\]/.exec(raw);
  if (!m) return null;
  try {
    const arr = JSON.parse(m[0]);
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.quote === "string" && x.quote.trim())
      .map((x) => ({ quote: x.quote.trim(), why: String(x.why ?? "").trim() })) : null;
  } catch { return null; }
}

/** Narzędzia na tekście (zaznaczenie / akapit / notatka) bez specjalnego kontekstu — jeden wzorzec wywołania. */
export const textTool = (s: AiSettings, task: Exclude<Task, "analyze" | "summary" | "links" | "past" | "devil">,
  docLang: string | null, target: string, doc: string, onToken: (full: string) => void) =>
  chat(s, task, docLang, defaultPrompt(task, docLang),
    `${target === doc ? "" : `CONTEXT (whole note, truncated):\n${doc.slice(0, 6000)}\n\n`}TEXT:\n${target.slice(0, 16000)}`, onToken);

/** Dialog sokratejski: kolejna wypowiedź AI w rozmowie o notatce (historia w `turns`). */
export const socraticTurn = (s: AiSettings, docLang: string | null, doc: string, turns: ChatMessage[], onToken: (full: string) => void) =>
  chat(s, "socratic", docLang, `${defaultPrompt("socratic", docLang)}\n\nNOTE:\n${doc.slice(0, 12000)}`,
    turns.length ? turns : [{ role: "user", content: "Start the dialogue with your first question." }], onToken);

/** Nieoczywiste połączenia / wskrzeszanie: bieżąca notatka + fragmenty wybranych lokalnie notatek. */
export const notesTool = (s: AiSettings, task: "connections" | "resurface", docLang: string | null, doc: string, current: string,
  notes: { name: string; excerpt: string; note?: string }[], onToken: (full: string) => void) =>
  chat(s, task, docLang, defaultPrompt(task, docLang),
    `NOTES:\n${notes.map((n) => `### [[${n.name}]]${n.note ? ` (${n.note})` : ""}\n${n.excerpt}`).join("\n\n")}\n\n` +
    `CURRENT NOTE ("${current}"):\n${doc.slice(0, 8000)}`, onToken);

/** Rozmowa: tekst + odpowiedzi czytelników → wątki, pytania, niezgoda, tematy na następną notatkę. */
export const conversationTool = (s: AiSettings, docLang: string | null, doc: string, replies: { name: string; text: string }[], onToken: (full: string) => void) =>
  chat(s, "conversation", docLang, defaultPrompt("conversation", docLang),
    `REPLIES:\n${replies.map((r, i) => `[${i + 1}] ${r.name || "anonymous"}: ${r.text}`).join("\n\n").slice(0, 20000)}\n\nTEXT:\n${doc.slice(0, 8000)}`, onToken);

/** Notatka głosowa: nagranie (WAV base64) → luźne punkty słowami autora. Wymaga modelu z wejściem audio. */
export const voiceToBullets = (s: AiSettings, docLang: string | null, wavBase64: string, onToken: (full: string) => void) =>
  chat(s, "voice", docLang, defaultPrompt("voice", docLang), [{
    role: "user", content: [
      { type: "text", text: "Here is the recording." },
      { type: "input_audio", input_audio: { data: wavBase64, format: "wav" } },
    ],
  }], onToken);

/** Porządkowanie surowego tekstu (sesja pisania): środek ciężkości, konspekt wsteczny, kandydaci na notatki. */
export const sessionTool = (s: AiSettings, task: "center" | "outline" | "atomize", docLang: string | null, doc: string,
  notes: string[], onToken: (full: string) => void) =>
  chat(s, task, docLang, defaultPrompt(task, docLang),
    (task === "atomize" ? `EXISTING NOTES:\n${notes.slice(0, 400).map((n) => `- ${n}`).join("\n")}\n\n` : "") + `TEXT:\n${doc.slice(0, 40000)}`, onToken);

export interface NoteCandidate { title: string; quote: string; why: string; links: string[] }
export function parseCandidates(raw: string): NoteCandidate[] | null {
  const m = /\[[\s\S]*\]/.exec(raw);
  if (!m) return null;
  try {
    const arr = JSON.parse(m[0]);
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.title === "string" && x.title.trim()).map((x) => ({
      title: String(x.title).trim(), quote: String(x.quote ?? "").trim(), why: String(x.why ?? "").trim(),
      links: Array.isArray(x.links) ? x.links.map(String) : [],
    })) : null;
  } catch { return null; }
}

/** Pytanie pomocnicze w sesji pisania: tylko końcówka tekstu (ok. 1500 znaków), cel sesji jako kontekst. */
export const nudgeQuestion = (s: AiSettings, docLang: string | null, purpose: string, tail: string) =>
  chat(s, "nudge", docLang, defaultPrompt("nudge", docLang), `SESSION PURPOSE: ${purpose}\n\nEND OF THE TEXT:\n${tail.slice(-1500)}`, () => {});
