/**
 * Shapes exchanged with the API.
 *
 * The brief fixes only `type`, `seq`, `{token, user}`, `{balls}`, `{answer}` and the
 * prediction bucket values. Every other field below is a design decision, recorded in
 * design.md. Absence is expressed with an optional field (`undefined`), never `null`.
 */

export type Role = 'fan' | 'admin';

/** The runs band a fan predicts for an over. Values are fixed by the brief. */
export type Bucket = '0-5' | '6-10' | '11+';

export type BallKind = 'run' | 'wide' | 'no-ball' | 'wicket';

/** Who wrote a commentary line: the LLM, or the instant template shown first. */
export type CommentarySource = 'ai' | 'template';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AuthResponse {
  token: string;
  user: User;
}

/** Scoreboard snapshot taken after a delivery. */
export interface Score {
  innings: number;
  team: string;
  runs: number;
  wickets: number;
  /** Legal deliveries only, formatted `completedOvers.ballsInCurrentOver`, e.g. "12.4". */
  overs: string;
  legalBalls: number;
  runRate: number;
}

/** One stored delivery. `seq` is per match, gapless and strictly increasing. */
export interface Ball {
  matchId: string;
  seq: number;
  innings: number;
  /** One-based over number. */
  over: number;
  /** One-based legal ball within the over; wides and no-balls do not advance it. */
  ball: number;
  legal: boolean;
  kind: BallKind;
  /** All runs from this delivery, extras included. */
  runs: number;
  extras: number;
  wicket: boolean;
  batter: string;
  score: Score;
  /** Arrives later than the ball itself and may be absent. */
  commentary?: string;
  commentarySource?: CommentarySource;
}

/** The single over currently open for predictions. */
export interface PredictionWindow {
  innings: number;
  over: number;
}

export interface Match {
  id: string;
  /** Highest `seq` stored so far. */
  seq: number;
  score?: Score;
  predictionWindow?: PredictionWindow;
  /** Overs per innings, so a client can tell when an innings ends. */
  maxOvers?: number;
}

export type PredictionStatus = 'pending' | 'settled' | 'void';

export interface Prediction {
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: Bucket;
  status: PredictionStatus;
  /** Set once the over is settled. */
  points?: number;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  rank: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

export interface AskResponse {
  answer: string;
}
