import { generateOverCommentary, templateCommentary } from '../ai/commentary.js';
import type { Llm } from '../ai/llm.js';
import type { Ball, CommentarySource } from '../contract/index.js';
import { listInningsBalls, saveCommentary } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { BALLS_PER_OVER } from '../domain/index.js';
import { logger } from '../logger.js';
import type { Hub } from '../realtime/hub.js';
import type { MatchSimulator } from '../simulator/matchSimulator.js';
import { getLeaderboard, settleAfterBall } from './predictionService.js';

const MAX_WICKETS = 10;

interface PipelineDeps {
  simulator: MatchSimulator;
  hub: Hub;
  db: Db;
  llm: Llm;
  maxOvers: number;
}

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** True when this ball finishes an over: its last legal ball, or the end of the innings. */
const endsOver = (ball: Ball, maxOvers: number): boolean =>
  (ball.legal && ball.score.legalBalls % BALLS_PER_OVER === 0) ||
  ball.score.wickets >= MAX_WICKETS ||
  ball.score.legalBalls >= maxOvers * BALLS_PER_OVER;

async function publishCommentary(
  deps: PipelineDeps,
  ball: Ball,
  commentary: string,
  source: CommentarySource,
): Promise<void> {
  await saveCommentary(deps.db, ball.matchId, ball.seq, commentary, source);
  deps.hub.publish(ball.matchId, {
    type: 'commentary',
    matchId: ball.matchId,
    seq: ball.seq,
    source,
    commentary,
  });
}

/** How many times a backfill may retry one over before giving up on its rejected lines. */
const MAX_BACKFILL_ATTEMPTS = 2;
/** The attempt counter only needs recent overs; reset it before it can grow without bound. */
const MAX_TRACKED_OVERS = 500;

const overKey = (ball: Ball): string => `${ball.matchId}:${ball.innings}:${ball.over}`;

/** Writes AI lines for `over`, replacing only balls that do not already have one. */
async function writeOverCommentary(deps: PipelineDeps, over: Ball[]): Promise<void> {
  const lines = await generateOverCommentary(deps.llm, over);
  for (const ball of over) {
    const line = lines.get(ball.seq);
    if (line !== undefined && ball.commentarySource !== 'ai') {
      await publishCommentary(deps, ball, line, 'ai');
    }
  }
}

/**
 * Finds the oldest over of the current match, either innings, that still has template lines:
 * overs bowled while nobody was watching, or single lines the guards rejected.
 */
async function nextOverToBackfill(
  deps: PipelineDeps,
  last: Ball,
  attempts: Map<string, number>,
): Promise<Ball[] | undefined> {
  const firstInnings = last.innings % 2 === 0 ? last.innings - 1 : last.innings;
  const balls = (
    await Promise.all(
      [firstInnings, last.innings]
        .filter((innings, index, all) => all.indexOf(innings) === index)
        .map((innings) => listInningsBalls(deps.db, last.matchId, innings)),
    )
  ).flat();
  const justDone = overKey(last);
  const target = balls.find(
    (ball) =>
      ball.commentarySource !== 'ai' &&
      overKey(ball) !== justDone &&
      (attempts.get(overKey(ball)) ?? 0) < MAX_BACKFILL_ATTEMPTS,
  );
  return target === undefined
    ? undefined
    : balls.filter((ball) => overKey(ball) === overKey(target));
}

/**
 * When an over ends: one AI call for that over, then one more to catch up the oldest
 * template over in the current match, so both innings end up fully AI-written.
 */
async function upgradeOver(
  deps: PipelineDeps,
  last: Ball,
  attempts: Map<string, number>,
): Promise<void> {
  // Nobody watching: keep the templates and save the LLM quota for real viewers.
  if (deps.hub.clientCount() === 0) {
    return;
  }
  const innings = await listInningsBalls(deps.db, last.matchId, last.innings);
  await writeOverCommentary(
    deps,
    innings.filter((ball) => ball.over === last.over),
  );

  const backlog = await nextOverToBackfill(deps, last, attempts);
  if (backlog !== undefined && backlog[0] !== undefined) {
    const key = overKey(backlog[0]);
    if (attempts.size > MAX_TRACKED_OVERS) {
      attempts.clear();
    }
    attempts.set(key, (attempts.get(key) ?? 0) + 1);
    await writeOverCommentary(deps, backlog);
  }
}

/**
 * What happens after each stored ball, in order of urgency:
 * 1. the ball goes to every fan at once;
 * 2. predictions are settled and the leaderboard pushed;
 * 3. a template line is shown at once, then AI lines replace the over's templates once
 *    the over ends, and older template overs of the match are backfilled.
 * Steps 2 and 3 run in the background, so a slow database query or LLM can never delay
 * the next ball or the live feed.
 */
export function attachBallPipeline(deps: PipelineDeps): void {
  const { simulator, hub, db, maxOvers } = deps;
  const backfillAttempts = new Map<string, number>();
  simulator.subscribe(hub.publishBall);

  simulator.subscribe((ball: Ball) => {
    void (async () => {
      if (await settleAfterBall(db, ball, maxOvers)) {
        hub.publish(ball.matchId, {
          type: 'leaderboard',
          matchId: ball.matchId,
          leaderboard: await getLeaderboard(db, ball.matchId),
        });
      }
    })().catch((error: unknown) =>
      logger.error('Settlement failed', { error: describeError(error) }),
    );
  });

  simulator.subscribe((ball: Ball) => {
    void (async () => {
      // The template is saved first, so an AI line for this ball can never be overwritten by it.
      await publishCommentary(deps, ball, templateCommentary(ball), 'template');
      if (endsOver(ball, maxOvers)) {
        await upgradeOver(deps, ball, backfillAttempts);
      }
    })().catch((error: unknown) =>
      logger.error('Commentary failed', { error: describeError(error) }),
    );
  });
}
