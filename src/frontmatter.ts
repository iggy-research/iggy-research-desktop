/*
 * Właściwości notatki (YAML frontmatter, jak w Obsidianie):
 *
 *   ---
 *   title: Tytuł
 *   tags: [esej, pomysł]      albo lista „- esej” w kolejnych liniach
 *   date: 2026-11-29
 *   aliases: [Inna nazwa]
 *   ---
 *
 * Obsługujemy prosty podzbiór YAML-a: klucz: wartość, listy [a, b] i listy z myślnikami.
 * Wystarcza na właściwości notatek i nie ciągnie biblioteki YAML.
 */

export type PropValue = string | string[];
export interface Frontmatter {
  /** Właściwości w kolejności z pliku. */
  props: [string, PropValue][];
  /** Koniec bloku (pozycja za zamykającym „---” i znakiem nowej linii); 0 = brak bloku. */
  end: number;
}

const FM_RE = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

const unquote = (s: string) => {
  const v = s.trim();
  return (v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")) ? v.slice(1, -1) : v;
};

export function parseFrontmatter(text: string): Frontmatter {
  const m = FM_RE.exec(text);
  if (!m) return { props: [], end: 0 };
  const props: [string, PropValue][] = [];
  for (const raw of m[1].split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const item = /^\s+-\s*(.*)$/.exec(raw) ?? /^-\s+(.*)$/.exec(raw);
    if (item && props.length) { // kolejny element listy z myślnikami
      const last = props[props.length - 1];
      const list = Array.isArray(last[1]) ? last[1] : last[1] ? [last[1]] : [];
      list.push(unquote(item[1]));
      last[1] = list;
      continue;
    }
    const kv = /^([^:\s][^:]*):\s*(.*)$/.exec(raw);
    if (!kv) continue;
    const value = kv[2].trim();
    props.push([kv[1].trim(), value.startsWith("[") && value.endsWith("]")
      ? value.slice(1, -1).split(",").map(unquote).filter(Boolean)
      : unquote(value)]);
  }
  return { props, end: m[0].length };
}

const asList = (v: PropValue | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : v.split(/[,\s]+/)).map((x) => x.trim()).filter(Boolean);
export const prop = (fm: Frontmatter, key: string) => fm.props.find(([k]) => k.toLowerCase() === key)?.[1];

/** Tagi z właściwości (tags / tag), bez „#”, małymi literami. */
export const frontmatterTags = (fm: Frontmatter) =>
  [...asList(prop(fm, "tags")), ...asList(prop(fm, "tag"))].map((x) => x.replace(/^#/, "").toLowerCase());

/** Treść bez bloku właściwości (do publikacji, eksportu i podglądu). */
export const stripFrontmatter = (text: string) => text.slice(parseFrontmatter(text).end);
