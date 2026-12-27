import type { Ball } from '../contract/index.js';
import { deliveryLabel } from '../domain/index.js';
import type { Llm } from './llm.js';

const MAX_COMMENTARY_LENGTH = 160;
/** Enough room for a full over plus extras, at roughly 40 tokens a line. */
const MAX_OVER_TOKENS = 600;

/** A plain, accurate line built only from the ball. Shown at once, and kept if AI is unavailable. */
export function templateCommentary(ball: Ball): string {
  const { batter, runs, score } = ball;
  const total = `${score.team} ${score.runs}/${score.wickets} (${score.overs})`;
  switch (ball.kind) {
    case 'wicket':
      return `OUT! ${batter} is gone. ${total}.`;
    case 'wide':
      return `Wide ball, ${runs} extra. ${total}.`;
    case 'no-ball':
      return runs > 1
        ? `No-ball, and ${batter} hits it for ${runs - 1}. ${total}.`
        : `No-ball called. ${total}.`;
    default:
      break;
  }
  if (runs === 6) {
    return `SIX! ${batter} clears the rope. ${total}.`;
  }
  if (runs === 4) {
    return `FOUR! ${batter} finds the boundary. ${total}.`;
  }
  if (runs === 0) {
    return `Dot ball, ${batter} defends. ${total}.`;
  }
  return `${batter} takes ${runs === 1 ? 'a single' : `${runs} runs`}. ${total}.`;
}

/**
 * What happened, stated plainly by the server so the model never has to interpret raw
 * fields. A wide, for example, is spelled out as runs to the team, not off the bat.
 */
function describeEvent(ball: Ball): string {
  switch (ball.kind) {
    case 'wicket':
      return `${ball.batter} is out. The way they got out is not known.`;
    case 'wide':
      return `A wide: ${ball.runs} extra run to ${ball.score.team}, not off the bat. ${ball.batter} did not score.`;
    case 'no-ball':
      return ball.runs > ball.extras
        ? `A no-ball. ${ball.batter} hit it for ${ball.runs - ball.extras}, plus 1 extra.`
        : `A no-ball: 1 extra run to ${ball.score.team}.`;
    default:
      return ball.runs === 0
        ? `A dot ball: ${ball.batter} scores no run.`
        : `${ball.batter} scores ${ball.runs} off the bat.`;
  }
}

/** The facts the model may use about one ball. Nothing else about the match is given to it. */
const ballFacts = (ball: Ball) => ({
  seq: ball.seq,
  ball: deliveryLabel(ball),
  event: describeEvent(ball),
  team: ball.score.team,
  score: `${ball.score.runs}/${ball.score.wickets}`,
});

const SYSTEM = [
  'You are a lively cricket commentator.',
  'You get a JSON list of deliveries. Write ONE short, vivid sentence (under 25 words) for EACH delivery,',
  'about its "event" only. Name the batter when the event names one, sound like live TV commentary,',
  'and vary the wording from line to line.',
  'Reply with JSON: {"lines":[{"seq":<seq>,"text":"<sentence>"}]}, one entry per delivery, same seq values.',
  'Use only the facts given for that delivery. Write numbers as digits, and add no number that is not given.',
  'Never name a way of getting out (bowled, caught, lbw, run out, stumped), a bowler, a fielder, a shot,',
  "a batter's personal score, or a team's full name: none of these are known.",
  'Never say a batter "gets off the mark", is "underway" or is "given out": first runs and umpire decisions are not known.',
].join(' ');

/** Phrases that describe facts the model was never given. */
const INVENTED_DETAIL =
  /\b(bowled|caught|lbw|run out|stumped|given out|bowler|fielder|keeper|umpire|off the mark|underway|opens (his|the) account|first run|for a duck|departs for \d+|mumbai|hyderabad)\b/i;

/** Numbers written as words slip past the digit check, so they are rejected outright. */
const NUMBER_WORDS =
  /\b(zero|nil|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(-\w+)?\b/i;

/** Cricket words that happen to be number words: "a six", "for four", "a single". */
const CRICKET_NUMBER_WORDS =
  /\b(a|another|big|huge|massive|maximum|for|hits?|smashes|clears?) (six|four)\b/gi;

/** True when every number in the line appears in the ball's own facts. */
function usesOnlyKnownNumbers(line: string, ball: Ball): boolean {
  const known = new Set(JSON.stringify(ballFacts(ball)).match(/\d+(\.\d+)?/g) ?? []);
  return (line.match(/\d+(\.\d+)?/g) ?? []).every((number) => known.has(number));
}

/** "Out" as a dismissal, but not "blocks it out" or "runs out of this". */
const SAYS_OUT =
  /\b((?<!\bit )out(?! of)|departs?|dismissed|wicket|walks? back|walk off|has to (go|walk|depart)|gone|falls?|perish(es)?|sent back)\b/i;
const SAYS_SIX = /\b(six|sixes|maximum|over the rope|clears the rope|into the stands)\b/i;
const SAYS_FOUR = /\b(four|fours|fence)\b/i;
/** "Boundary" covers a four or a six. */
const SAYS_BOUNDARY = /\b(boundary|boundaries|to the rope)\b/i;
const SAYS_DOT =
  /\b(dot|no run|scoreless|nothing|defends|blocks|leaves it|beaten|swings and misses)\b/i;
const SAYS_WIDE = /\bwide\b/i;
const SAYS_NO_BALL = /\bno[\s-]?ball\b/i;

/**
 * True when the words agree with what actually happened on this ball: no "out" on a ball
 * that was not a wicket, no "six" on a single, no "wide" on a legal ball, and so on.
 */
function matchesWhatHappened(line: string, ball: Ball): boolean {
  const batRuns = ball.kind === 'wide' ? 0 : ball.runs - ball.extras;
  const checks: [RegExp, boolean][] = [
    [SAYS_OUT, ball.wicket],
    [SAYS_SIX, batRuns === 6],
    [SAYS_FOUR, batRuns === 4],
    [SAYS_BOUNDARY, batRuns === 4 || batRuns === 6],
    [SAYS_DOT, ball.kind === 'run' && ball.runs === 0],
    [SAYS_WIDE, ball.kind === 'wide'],
    [SAYS_NO_BALL, ball.kind === 'no-ball'],
  ];
  // A phrase may appear only when it is true for this ball.
  if (checks.some(([pattern, isTrue]) => pattern.test(line) && !isTrue)) {
    return false;
  }
  // A wicket, wide or no-ball must be named, so the line cannot describe something else.
  if (ball.wicket && !SAYS_OUT.test(line)) {
    return false;
  }
  if (ball.kind === 'wide' && !SAYS_WIDE.test(line)) {
    return false;
  }
  return ball.kind !== 'no-ball' || SAYS_NO_BALL.test(line);
}

/**
 * Numbers in the line may only be this ball's runs or extras, or the exact score. The score's
 * parts cannot be borrowed: with the score at 22/4, "hits 4" on a dot ball is rejected.
 */
function numbersMatchBall(line: string, ball: Ball): boolean {
  // The score may be written "22/4" or "22 for 4"; either way it must be the exact score.
  const scores = [
    `${ball.score.runs}/${ball.score.wickets}`,
    `${ball.score.runs} for ${ball.score.wickets}`,
  ];
  const withoutScore = scores
    .reduce((text, score) => text.split(score).join(' '), line)
    .replace(/\b\d+\.\d\b/g, ' ');
  if (/\d+\s*\/\s*\d+/.test(withoutScore)) {
    return false;
  }
  const batRuns = ball.kind === 'wide' ? 0 : ball.runs - ball.extras;
  const allowed = new Set([String(ball.runs), String(batRuns), String(ball.extras)]);
  return (withoutScore.match(/\d+/g) ?? []).every((number) => allowed.has(number));
}

/** Every check an AI line must pass. Anything that fails keeps the template instead. */
export function isAcceptableLine(line: string, ball: Ball): boolean {
  const withoutCricketTerms = line.replace(CRICKET_NUMBER_WORDS, '');
  return (
    line !== '' &&
    line.length <= MAX_COMMENTARY_LENGTH &&
    !INVENTED_DETAIL.test(line) &&
    !NUMBER_WORDS.test(withoutCricketTerms) &&
    usesOnlyKnownNumbers(line, ball) &&
    numbersMatchBall(line, ball) &&
    matchesWhatHappened(line, ball)
  );
}

interface OverReply {
  lines?: { seq?: unknown; text?: unknown }[];
}

const parseReply = (raw: string | undefined): OverReply => {
  try {
    return raw === undefined ? {} : (JSON.parse(raw) as OverReply);
  } catch {
    return {};
  }
};

/**
 * AI commentary for a whole over in one call, so every ball can have an AI line within the
 * free tier's per-minute limit. Returns only the lines that pass every check, keyed by seq;
 * balls missing from the result keep their template.
 */
export async function generateOverCommentary(
  llm: Llm,
  balls: Ball[],
): Promise<Map<number, string>> {
  const accepted = new Map<number, string>();
  if (balls.length === 0) {
    return accepted;
  }
  const raw = await llm({
    system: SYSTEM,
    prompt: JSON.stringify(balls.map(ballFacts)),
    maxTokens: MAX_OVER_TOKENS,
    priority: 'low',
    json: true,
  });
  const bySeq = new Map(balls.map((ball) => [ball.seq, ball]));
  for (const entry of parseReply(raw).lines ?? []) {
    const ball = typeof entry.seq === 'number' ? bySeq.get(entry.seq) : undefined;
    const text =
      typeof entry.text === 'string' ? entry.text.trim().replace(/^["']|["']$/g, '') : '';
    if (ball !== undefined && isAcceptableLine(text, ball)) {
      accepted.set(ball.seq, text);
    }
  }
  return accepted;
}
