import type { Llm } from './llm.js';

/**
 * Terms that are abusive wherever they appear: slurs, sexual insults, threats and strong
 * swearing at someone. These block on their own.
 */
const ALWAYS_BLOCKED = [
  'fuck you',
  'fuck off',
  'bitch',
  'bastard',
  'asshole',
  'kill yourself',
  'kys',
  'retard',
  'slut',
  'whore',
  'chutiya',
  'madarchod',
  'bhenchod',
  'gandu',
  'harami',
];

/**
 * Mild insults. "What a stupid shot" is criticism of play and is allowed, so these only
 * block when the message is aimed at a person ("you are an idiot", "ur so dumb").
 */
const INSULTS = ['idiot', 'stupid', 'moron', 'loser', 'dumb', 'fool', 'pathetic', 'useless'];
const AIMED_AT_PERSON = /\b(you|u|ur|your|youre|ya)\b/;

/** Letters people swap in to dodge a filter: f*ck, sh1t, @ss. */
const normalise = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/[*]/g, 'u')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ');

const containsTerm = (cleaned: string, term: string): boolean =>
  cleaned.includes(` ${term} `) || cleaned.includes(` ${term}s `);

/**
 * Catches obvious abuse instantly and keeps moderation working when the LLM is down. It
 * cannot judge context or every language, which is what the LLM check adds.
 */
export function isLocallyAbusive(text: string): boolean {
  const cleaned = ` ${normalise(text)} `;
  if (ALWAYS_BLOCKED.some((term) => containsTerm(cleaned, term))) {
    return true;
  }
  return AIMED_AT_PERSON.test(cleaned) && INSULTS.some((term) => containsTerm(cleaned, term));
}

const SYSTEM = [
  'You moderate a live cricket fan chat.',
  'Reply with exactly one word: BLOCK if the message is abusive, hateful, harassing, sexual,',
  'threatening, or a personal attack, in any language. Otherwise reply ALLOW.',
  'Banter about teams and players, and criticism of play, is ALLOW.',
].join(' ');

export type ModerationVerdict = 'allow' | 'block';

/**
 * Blocks a message when the local list matches, or when the LLM says so. If the LLM is
 * unavailable the local verdict stands, so a message is never let through unchecked.
 */
export async function moderate(llm: Llm, text: string): Promise<ModerationVerdict> {
  if (isLocallyAbusive(text)) {
    return 'block';
  }
  const answer = await llm({ system: SYSTEM, prompt: text, maxTokens: 3 });
  return answer?.trim().toUpperCase().startsWith('BLOCK') === true ? 'block' : 'allow';
}
