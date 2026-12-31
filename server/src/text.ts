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

/** Whole words or phrases. Kept to those that are hardly ever innocent, so normal messages are not refused. */
const DEFAULT_BLOCKED = [
  // Slurs
  'nigger', 'niggers', 'nigga', 'niggas', 'faggot', 'faggots', 'fag', 'fags', 'kike', 'kikes', 'spic', 'spics', 'chink', 'chinks',
  'gook', 'gooks', 'wetback', 'wetbacks', 'beaner', 'beaners', 'raghead', 'ragheads', 'towelhead', 'towelheads', 'tranny', 'trannies',
  // Hate
  'heil hitler', 'sieg heil', 'white power', 'gas the jews',
  // Threats and self-harm
  'kill yourself', 'kill urself', 'kys', 'hang yourself', 'slit your wrists', 'i will kill you', 'ill kill you', 'im going to kill you',
  'im gonna kill you', 'i will shoot you', 'ill shoot you', 'rape you', 'rape her', 'rape him', 'shoot up the school',
  // Sexual content and children
  'child porn', 'child pornography', 'kiddie porn', 'child sex', 'underage sex', 'underage nudes', 'sex with minors',
  'send nudes', 'send me nudes', 'send noods', 'selling nudes', 'nudes for sale', 'dick pic', 'dick pics', 'suck my dick',
  // Drugs for sale
  'cocaine for sale', 'selling cocaine', 'fentanyl for sale', 'selling fentanyl', 'meth for sale', 'selling meth',
];
const LOOKALIKE: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

export function isObjectionable(text: string, extra: string[]): boolean {
  // Read twice: as written, and with digits and signs that stand in for letters turned back.
  const plain = text.normalize('NFKC');
  const forms = [plain, plain.replace(/[013457@$!]/g, (c) => LOOKALIKE[c]!)].map((t) => ` ${normalize(t)} `);
  return [...DEFAULT_BLOCKED, ...extra].map(normalize).some((w) => w && forms.some((t) => t.includes(` ${w} `)));
}
