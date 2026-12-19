/** Podkreślenia w edytorze (banały, komentarze do szkicu). Zakresy przesuwają się razem z edycją tekstu. */
import { StateEffect, StateField, Range } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";

export interface Cliche { from: number; to: number; why: string; cls?: string; /** Komentarz widoczny pod akapitem (nie trafia do pliku). */ note?: { author: string; close: string } }

export const setCliches = StateEffect.define<Cliche[]>();

/** Usuwa jeden komentarz razem z jego podkreśleniem. */
const dropNote = StateEffect.define<Cliche>();

class NoteWidget extends WidgetType {
  constructor(readonly c: Cliche) { super(); }
  eq(o: NoteWidget) { return o.c === this.c; }
  toDOM(view: EditorView) {
    const el = document.createElement("div");
    el.className = "cm-note";
    const who = document.createElement("strong"), text = document.createElement("span"), close = document.createElement("button");
    who.textContent = this.c.note!.author;
    text.textContent = this.c.why;
    close.type = "button"; close.textContent = "×"; close.title = this.c.note!.close; close.setAttribute("aria-label", close.title);
    close.onmousedown = (e) => e.preventDefault(); // kursor zostaje w tekście
    close.onclick = () => view.dispatch({ effects: dropNote.of(this.c) });
    el.append(who, text, close);
    return el;
  }
  ignoreEvent() { return true; }
}

export const clicheField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    if (tr.docChanged) {
      // otwarcie innego pliku podmienia całą treść — komentarze do poprzedniego znikają
      let whole = false;
      tr.changes.iterChangedRanges((from, to) => { whole ||= from === 0 && to === tr.startState.doc.length; });
      deco = whole ? Decoration.none : deco.map(tr.changes);
    }
    for (const e of tr.effects) {
      if (e.is(dropNote)) deco = deco.update({ filter: (_f, _t, d) => d.spec.c !== e.value });
      if (!e.is(setCliches)) continue;
      const out: Range<Decoration>[] = [];
      for (const c of e.value) {
        if (c.to > c.from) out.push(Decoration.mark({ class: c.cls ?? "cm-cliche", attributes: { title: c.why }, c }).range(c.from, c.to));
        if (c.note) out.push(Decoration.widget({ widget: new NoteWidget(c), block: true, side: 1, c }).range(tr.state.doc.lineAt(c.to).to));
      }
      deco = Decoration.set(out, true);
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Pozycja cytatu w dokumencie: najpierw dokładnie, potem z luźnymi odstępami i cudzysłowami. */
export function locate(doc: string, quote: string): { from: number; to: number } | null {
  const exact = doc.indexOf(quote);
  if (exact >= 0) return { from: exact, to: exact + quote.length };
  const pattern = quote.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+").replace(/["„”“'’‘]/g, "[\"„”“'’‘]").replace(/[-–—]/g, "[-–—]");
  try {
    const m = new RegExp(pattern, "i").exec(doc);
    if (m) return { from: m.index, to: m.index + m[0].length };
  } catch { /* dziwny cytat — próbujemy niżej */ }
  return locatePlain(doc, quote);
}

/** Cytat bez znaczników Markdown (czytelnik zaznacza gotową stronę, a w pliku jest np. **słowo** albo [link](adres)). */
function locatePlain(doc: string, quote: string): { from: number; to: number } | null {
  const plain = (s: string) => {
    let out = "";
    const at: number[] = [];
    // adres linku, cel [[celu|etykiety]], znaczniki, cudzysłowy i odstępy nie biorą udziału w porównaniu
    const skip = /\]\([^)\s]*\)|\[\[[^\[\]|\n]*\||^[ \t]*(?:[-+]|\d+\.)[ \t]|[*_~=`#>[\]"„”“'’‘\s]/gm;
    let i = 0;
    const add = (to: number) => { for (; i < to; i++) { out += s[i].toLowerCase().charAt(0); at.push(i); } };
    for (const m of s.matchAll(skip)) { add(m.index); i = m.index + m[0].length; }
    add(s.length);
    return { out, at };
  };
  const q = plain(quote).out;
  if (q.length < 3) return null;
  const d = plain(doc), i = d.out.indexOf(q);
  return i < 0 ? null : { from: d.at[i], to: d.at[i + q.length - 1] + 1 };
}
