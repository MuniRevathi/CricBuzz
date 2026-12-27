import type { Ball, ChatMessage, CommentarySource, LeaderboardEntry } from './contractTypes.js';

/**
 * Frames sent over `/ws`, discriminated on `type`.
 * Only `ball` frames carry a sequence number that advances the replay cursor.
 */

/** Required by the brief: `"type": "ball"` and an increasing integer `"seq"`. */
export interface BallFrame extends Ball {
  type: 'ball';
}

/** Late AI commentary for an already-delivered ball, matched by `seq`. */
export interface CommentaryFrame {
  type: 'commentary';
  matchId: string;
  seq: number;
  commentary: string;
  source: CommentarySource;
}

export interface LeaderboardFrame {
  type: 'leaderboard';
  matchId: string;
  leaderboard: LeaderboardEntry[];
}

export interface ChatFrame {
  type: 'chat';
  message: ChatMessage;
}

export interface SummaryFrame {
  type: 'summary';
  matchId: string;
  innings: number;
  highlights: string[];
}

export type SocketFrame = BallFrame | CommentaryFrame | LeaderboardFrame | ChatFrame | SummaryFrame;

export type SocketFrameType = SocketFrame['type'];
