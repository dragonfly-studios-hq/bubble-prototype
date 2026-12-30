// Who a post names. The words stay as they were typed; a tag remembers which of them are somebody.
export type Tag = { id: string; /** Exactly how the post puts it, "@Mira" or "Mira". */ said: string };
type Person = { id: string; name: string };

const LETTER = /[\p{L}\p{N}]/u;
/** Where these words are, and not as part of a longer one: "Dev" is not in "Devon". */
export function whereIs(text: string, said: string): number {
  for (let at = text.indexOf(said); said && at >= 0; at = text.indexOf(said, at + 1)) {
    if (!LETTER.test(text[at - 1] ?? '') && !LETTER.test(text[at + said.length] ?? '')) return at;
  }
  return -1;
}

/** The part of a name being typed after an @, or null when nobody is being named. */
export const naming = (text: string): string | null => /(?:^|\s)@([^\s@!?,;:()"]*(?: [^\s@!?,;:()"]+){0,2})$/.exec(text)?.[1] ?? null;
/** People with a name, or any word of it, that starts this way. */
export const matching = (people: Person[], query: string) => people.filter(({ name }) => ` ${name.toLowerCase()}`.includes(` ${query.toLowerCase()}`));

/** Everyone tagged in these words: the ones picked, while their name is still there, and any @name typed out in full. */
export function tagged(text: string, picked: Tag[], people: Person[]): Tag[] {
  const all = picked.filter((tag) => whereIs(text, tag.said) >= 0);
  let rest = text;
  // Longest first, so "@Sam Lee" is never taken for Sam.
  for (const { id, name } of [...people].sort((a, b) => b.name.length - a.name.length)) {
    const at = whereIs(rest.toLowerCase(), `@${name.toLowerCase()}`);
    if (at < 0) continue;
    const said = text.slice(at, at + name.length + 1);
    rest = rest.slice(0, at) + ' '.repeat(said.length) + rest.slice(at + said.length);
    // Two people with one name: only a tap says which.
    if (all.some((tag) => tag.id === id || tag.said === said) || people.filter((one) => one.name.toLowerCase() === name.toLowerCase()).length > 1) continue;
    all.push({ id, said });
  }
  return all;
}

/** The @ is only for typing, so it goes when the post does. */
export function sending(text: string, tags: Tag[]): { text: string; tags: Tag[] } {
  let words = text;
  for (const { said } of tags) {
    const at = said.startsWith('@') ? whereIs(words, said) : -1;
    if (at >= 0) words = words.slice(0, at) + words.slice(at + 1);
  }
  return { text: words, tags: tags.map(({ id, said }) => ({ id, said: said.replace(/^@/, '') })) };
}

export type Mark<T> = { at: number; said: string; what: T };
/** The text cut up around what is marked in it, in order. Marks that overlap an earlier one are left out. */
export function pieces<T>(text: string, marks: Mark<T>[]): { text: string; what?: T }[] {
  const out: { text: string; what?: T }[] = [];
  let from = 0;
  for (const { at, said, what } of [...marks].sort((a, b) => a.at - b.at)) {
    if (at < from) continue;
    if (at > from) out.push({ text: text.slice(from, at) });
    out.push({ text: said, what });
    from = at + said.length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}
export const tagMarks = (text: string, tags: Tag[]): Mark<string>[] => tags.map(({ id, said }) => ({ at: whereIs(text, said), said, what: id })).filter((mark) => mark.at >= 0);
