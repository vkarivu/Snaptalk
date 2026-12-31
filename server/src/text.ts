/** Words that carry no reason of their own. They are dropped only from the two ends. */
const FILLER = new Set(
  ('i im am ive we were are is at in on for the a an my our to today now here currently right ' +
    'this morning afternoon evening tonight going having attending waiting got have hi hello').split(' '),
);

/** Lower case, no punctuation, single spaces. Keeps accents and Indic vowel signs. */
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/**
 * The key that decides who shares a group. "I am in visa interview today" and "Visa Interview!"
 * both become "visa interview". "Visa appointment" stays different: only the same words match.
 */
export function reasonKey(s: string): string {
  const words = normalize(s).split(' ').filter(Boolean);
  let a = 0;
  let b = words.length;
  while (a < b && FILLER.has(words[a]!)) a++;
  while (b > a && FILLER.has(words[b - 1]!)) b--;
  return words.slice(a, b).join(' ') || words.join(' ');
}

/** Padded so that "% visa interview %" matches whole words only. */
export const searchText = (reason: string, body: string) =>
  ` ${normalize(reason)} | ${normalize(body)} `;

const DEFAULT_BLOCKED = ['kill yourself', 'kys', 'nigger', 'faggot', 'rape you', 'child porn', 'send nudes'];

export function isObjectionable(text: string, extra: string[]): boolean {
  const t = ` ${normalize(text)} `;
  return [...DEFAULT_BLOCKED, ...extra].some((w) => t.includes(` ${normalize(w)} `));
}
