import type { Ball } from '../contract/index.js';
import { getLatestBall, listInningsBalls } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { deliveryLabel } from '../domain/index.js';
import { restoreInnings } from '../simulator/innings.js';
import { batterAt, rosterFor } from '../simulator/rosters.js';
import type { Llm } from './llm.js';

interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
}

/** Everything an answer may use, computed from stored balls. The model never sees raw data. */
interface Facts {
  team: string;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  extras: number;
  batters: BatterLine[];
  striker?: string;
  nonStriker?: string;
  lastBall?: Ball;
  lastWicket?: Ball;
  target?: number;
}

const BOUNDARY_FOUR = 4;
const BOUNDARY_SIX = 6;

/** Runs off the bat for one delivery. Wides give the batter nothing. */
const batRuns = (ball: Ball): number => (ball.kind === 'wide' ? 0 : ball.runs - ball.extras);

function battingCard(balls: Ball[]): BatterLine[] {
  const lines = new Map<string, BatterLine>();
  for (const ball of balls) {
    const line = lines.get(ball.batter) ?? {
      name: ball.batter,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    };
    const runs = batRuns(ball);
    lines.set(ball.batter, {
      ...line,
      runs: line.runs + runs,
      // A wide is not a ball faced; a no-ball is.
      balls: line.balls + (ball.kind === 'wide' ? 0 : 1),
      fours: line.fours + (runs === BOUNDARY_FOUR ? 1 : 0),
      sixes: line.sixes + (runs === BOUNDARY_SIX ? 1 : 0),
      out: line.out || ball.wicket,
    });
  }
  return [...lines.values()];
}

async function loadFacts(db: Db, matchId: string): Promise<Facts | undefined> {
  const latest = await getLatestBall(db, matchId);
  if (latest === undefined) {
    return undefined;
  }
  const balls = await listInningsBalls(db, matchId, latest.innings);
  const state = restoreInnings(latest.innings, balls);
  const facts: Facts = {
    team: latest.score.team,
    innings: latest.innings,
    runs: latest.score.runs,
    wickets: latest.score.wickets,
    overs: latest.score.overs,
    runRate: latest.score.runRate,
    extras: balls.reduce((total, ball) => total + ball.extras, 0),
    batters: battingCard(balls),
    striker: batterAt(latest.score.team, state.strikerIdx),
    nonStriker: batterAt(latest.score.team, state.nonStrikerIdx),
    lastBall: latest,
    lastWicket: [...balls].reverse().find((ball) => ball.wicket),
  };
  // Even innings chase the innings before them.
  if (latest.innings % 2 === 0) {
    const previous = (await listInningsBalls(db, matchId, latest.innings - 1)).at(-1);
    if (previous !== undefined) {
      facts.target = previous.score.runs + 1;
    }
  }
  return facts;
}

const INTENTS = [
  'top_scorer',
  'score',
  'run_rate',
  'wickets',
  'overs',
  'extras',
  'sixes',
  'fours',
  'batting_now',
  'last_ball',
  'last_wicket',
  'target',
  'batter',
] as const;
type Intent = (typeof INTENTS)[number];

interface Classified {
  intent: Intent;
  batter?: string;
}

const PATTERNS: [Intent, RegExp][] = [
  [
    'top_scorer',
    /\b(top|highest|leading|best)\s*(run\s*)?scorer\b|\bmost runs\b|\bscored the most\b|\b(batting|playing|doing) (the )?best\b|\bbest bat(ter|sman)\b/,
  ],
  ['target', /\btarget\b|\bneed(s|ed)?\b|\bto win\b|\bchas/],
  ['run_rate', /\brun\s*rate\b|\brpo\b|\bruns per over\b/],
  ['sixes', /\bsix(es)?\b|\bmaximums?\b/],
  ['fours', /\bfours?\b|\bboundar(y|ies)\b/],
  ['extras', /\bextras?\b|\bwides?\b|\bno[\s-]?balls?\b/],
  [
    'last_wicket',
    /\blast wicket\b|\bwho (got|is|was) out\b|\bwho got dismissed\b|\bfall of wicket\b/,
  ],
  ['wickets', /\bwickets?\b|\bhow many (are )?out\b/],
  ['overs', /\bovers?\b|\bhow many balls\b/],
  [
    'batting_now',
    /\bwho('s| is) (batting|on strike|at the crease)\b|\bat the crease\b|\bon strike\b|\bbatting now\b/,
  ],
  ['last_ball', /\blast ball\b|\bjust happened\b|\blatest ball\b|\bprevious ball\b/],
  ['score', /\bscore\b|\btotal\b|\bhow many runs\b|\bwhat'?s the situation\b/],
];

const allBatterNames = (): string[] => [...rosterFor('HYD'), ...rosterFor('MUM')];

function findBatter(question: string): string | undefined {
  const lower = question.toLowerCase();
  return allBatterNames().find((name) =>
    name
      .toLowerCase()
      .split(' ')
      .some((part) => part.length > 2 && new RegExp(`\\b${part}\\b`).test(lower)),
  );
}

function classifyLocally(question: string): Classified | undefined {
  const lower = question.toLowerCase();
  const batter = findBatter(question);
  const matched = PATTERNS.find(([, pattern]) => pattern.test(lower))?.[0];
  if (batter !== undefined && (matched === undefined || matched === 'score')) {
    return { intent: 'batter', batter };
  }
  return matched === undefined ? undefined : { intent: matched };
}

const CLASSIFIER_SYSTEM = [
  'Classify a cricket fan question about the live match.',
  `Reply with exactly one of these words and nothing else: ${INTENTS.join(', ')}, unknown.`,
  'Use "batter" only when the question asks about one named player.',
  'Use "unknown" for anything else, including predictions, opinions, other matches, or history.',
].join(' ');

/** The model only chooses a label from a fixed list. It never writes the answer. */
async function classifyWithLlm(llm: Llm, question: string): Promise<Classified | undefined> {
  const label = (await llm({ system: CLASSIFIER_SYSTEM, prompt: question, maxTokens: 5 }))
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z_]/g, '');
  const intent = INTENTS.find((candidate) => candidate === label);
  if (intent === undefined) {
    return undefined;
  }
  if (intent === 'batter') {
    const batter = findBatter(question);
    return batter === undefined ? undefined : { intent, batter };
  }
  return { intent };
}

const IRREGULAR_PLURALS: Record<string, string> = { six: 'sixes' };

const plural = (count: number, word: string): string =>
  `${count} ${count === 1 ? word : (IRREGULAR_PLURALS[word] ?? `${word}s`)}`;

const describeLine = (line: BatterLine): string =>
  `${line.name} has ${plural(line.runs, 'run')} off ${plural(line.balls, 'ball')}` +
  ` (${plural(line.fours, 'four')}, ${plural(line.sixes, 'six')})${line.out ? ' and is out' : ''}.`;

const ANSWERS: Record<Intent, (facts: Facts, batter?: string) => string> = {
  top_scorer: (facts) => {
    const best = Math.max(0, ...facts.batters.map((line) => line.runs));
    if (best === 0) {
      return `No batter has scored yet for ${facts.team}.`;
    }
    const leaders = facts.batters.filter((line) => line.runs === best);
    if (leaders.length > 1) {
      const names = leaders.map((line) => line.name);
      const joined = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
      return `${joined} are joint top scorers for ${facts.team} with ${plural(best, 'run')} each.`;
    }
    const [top] = leaders as [BatterLine];
    return `The top scorer for ${facts.team} is ${top.name} with ${plural(top.runs, 'run')} off ${plural(top.balls, 'ball')}.`;
  },
  score: (facts) => `${facts.team} are ${facts.runs}/${facts.wickets} after ${facts.overs} overs.`,
  run_rate: (facts) => `${facts.team}'s run rate is ${facts.runRate} runs per over.`,
  wickets: (facts) => `${facts.team} have lost ${plural(facts.wickets, 'wicket')}.`,
  overs: (facts) => `${facts.overs} overs have been bowled in this innings.`,
  extras: (facts) => `${facts.team} have ${plural(facts.extras, 'extra')} in this innings.`,
  sixes: (facts) =>
    `${facts.team} have hit ${plural(
      facts.batters.reduce((t, b) => t + b.sixes, 0),
      'six',
    )} this innings.`,
  fours: (facts) =>
    `${facts.team} have hit ${plural(
      facts.batters.reduce((t, b) => t + b.fours, 0),
      'four',
    )} this innings.`,
  batting_now: (facts) =>
    `${facts.striker} is on strike, with ${facts.nonStriker} at the other end.`,
  last_ball: (facts) =>
    facts.lastBall === undefined
      ? 'No ball has been bowled yet.'
      : `On ball ${deliveryLabel(facts.lastBall)}, ${facts.lastBall.batter} ${
          facts.lastBall.wicket
            ? 'was out'
            : `got ${plural(facts.lastBall.runs, 'run')}${
                facts.lastBall.kind === 'run' ? '' : ` (${facts.lastBall.kind})`
              }`
        }.`,
  last_wicket: (facts) =>
    facts.lastWicket === undefined
      ? `No wicket has fallen yet for ${facts.team}.`
      : `The last wicket was ${facts.lastWicket.batter}, out at ${facts.lastWicket.score.runs}/${facts.lastWicket.score.wickets}.`,
  target: (facts) =>
    facts.target === undefined
      ? `${facts.team} are batting first in this innings, so there is no target yet.`
      : `${facts.team} need ${Math.max(facts.target - facts.runs, 0)} more runs to reach the target of ${facts.target}.`,
  batter: (facts, batter) => {
    const line = facts.batters.find((entry) => entry.name === batter);
    return line === undefined
      ? `${batter} has not batted in this innings yet.`
      : describeLine(line);
  },
};

export const REFUSAL =
  "I can only answer from this match's live scorecard, such as the score, top scorer, run rate, wickets or a batter's runs. I don't have data to answer that.";
const NO_DATA = 'The match has not started yet, so there is no data to answer from.';
const MAX_QUESTION_LENGTH = 300;

/**
 * Answers a question about the match from stored data only. The answer text, including
 * every number, is assembled here from database facts; the LLM can only pick which of the
 * supported questions was asked. Anything else is refused rather than guessed.
 */
export async function answerQuestion(
  db: Db,
  llm: Llm,
  matchId: string,
  question: string,
): Promise<string> {
  const trimmed = question.trim().slice(0, MAX_QUESTION_LENGTH);
  const classified = classifyLocally(trimmed) ?? (await classifyWithLlm(llm, trimmed));
  if (classified === undefined) {
    return REFUSAL;
  }
  const facts = await loadFacts(db, matchId);
  if (facts === undefined) {
    return NO_DATA;
  }
  return ANSWERS[classified.intent](facts, classified.batter);
}
