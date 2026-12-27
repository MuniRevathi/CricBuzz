# Requirements Document

## Introduction

India watches cricket on its phone. When a match is on, millions of fans open the same screen at the same second: the score must update in under a second for everyone, a fan who loses network must catch up without missing a ball, and the app should feel alive with commentary, predictions and chat.

**Krikbuzz Live** is a real-time match centre that any fan would keep open through a match. It consists of a mobile-first web client, a REST API, a WebSocket hub that fans out every ball to every connected fan, a ball simulator driving an always-live `demo` match, persistent storage, and an LLM used for commentary, grounded Q&A and chat moderation.

**Source of truth:** the assignment brief, transcribed word for word in `docs/brief/README.md`. Everything in this document that is **not** quoted from the brief is marked `[inferred]`.

**Architecture expected** (verbatim from the brief):

- Web client (mobile-first) with a live scoreboard, ball-by-ball feed, predictions, leaderboard, fan chat and "Ask the match".
- API (auth, matches, predictions, chat, ask) and a WebSocket hub that fans out every ball to every connected fan.
- A ball simulator (you build it) that drives an always-live demo match with id `demo`, at least one ball every 3 seconds, looping forever.
- Persistent storage for users, balls, predictions and chat. An LLM for commentary, Q&A and moderation (Gemini, Groq, OpenRouter, Bedrock...).

**Tech stack** — the brief says "Any", and suggests: Next.js or React, Node (Express or NestJS) or Python (FastAPI) or Java (Spring Boot), Postgres or MongoDB, `ws` / Socket.IO / native WebSockets, Redis for pub/sub if you scale out. The stack chosen here is React + TypeScript + Vite on the client, Node + TypeScript + Express on the server, `ws` for realtime, Postgres for storage, and Gemini or Groq for the LLM. `ws` is chosen over Socket.IO because the contract specifies raw JSON frames on `/ws`, which Socket.IO's envelope protocol would not satisfy for a plain-WebSocket test client `[inferred]`.

**Scope note:** the realtime evaluation runs "50 clients on your live link", so a deployed public URL with WebSocket upgrade support, persistent storage and no scale-to-zero is a prerequisite for 20 of the 100 points.

## Glossary

| Term | Meaning |
|---|---|
| `seq` | Per-match, strictly increasing integer assigned to every stored delivery. The replay cursor. |
| Legal ball | A delivery that advances the over count. Wides and no-balls are **not** legal balls. `[inferred — the brief says "overs (legal balls only)" without defining it; this is the standard cricket meaning]` |
| Bucket | A prediction band for an over's runs: `0-5`, `6-10`, or `11+`. |
| Prediction window | The single over currently open for predictions — the over after the one in play. |
| Fan-out | Pushing one stored ball to every connected WebSocket client for that match. |

## Requirements

### Requirement 1: Auth and Roles

**User Story:** As a fan, I want to sign up and log in, so that my predictions and chat messages are attributed to me.

> Brief (M1): "Auth and roles: sign up and log in; roles `fan` and `admin` enforced on the server."

#### Acceptance Criteria

1. WHEN a client POSTs valid `{email, password, name}` to `/api/auth/signup` THEN the system SHALL create a user and respond with `{token, user}`.
2. WHEN a client POSTs valid `{email, password}` to `/api/auth/login` THEN the system SHALL respond with `{token, user}`.
3. IF submitted credentials do not match a stored user THEN the system SHALL reject the request without revealing whether the email exists.
4. The system SHALL store passwords only as a salted hash, never in plaintext or in a reversible form.
5. WHEN a signup succeeds THEN the system SHALL assign the `fan` role and SHALL ignore any client-supplied role field.
6. WHEN a request reaches `POST /api/matches/:id/simulate` without an `admin` role THEN the system SHALL refuse it, and SHALL determine the role from server-side state rather than from the request body or an unverified token claim.
7. IF a protected endpoint receives a missing, malformed or expired Bearer token THEN the system SHALL refuse the request.
8. The system SHALL NOT include the password hash in any response body.

### Requirement 2: Live Feed and Data Model

**User Story:** As a fan, I want a scoreboard that is correct to the ball, so that I trust what I am reading.

> Brief (M2): "Live feed: every delivery stored with a sequence number; scoreboard with runs, wickets, overs (legal balls only) and run rate, correct to the ball."

#### Acceptance Criteria

1. WHEN a delivery is generated THEN the system SHALL persist it with a `seq` strictly greater than every prior `seq` for that match, with no gaps and no reuse.
2. WHEN a delivery is broadcast THEN the system SHALL have already persisted it durably, so that a restart does not lose a ball a fan has seen.
3. The scoreboard SHALL report runs, wickets, overs and run rate.
4. The overs figure SHALL count legal deliveries only, formatted as `completedOvers.legalBallsInCurrentOver`.
5. WHEN a delivery is a wide or a no-ball THEN the system SHALL add its runs to the total and SHALL NOT advance the legal-ball count.
6. The system SHALL compute run rate from runs scored and legal deliveries faced.
7. WHEN a client GETs `/api/matches/:id/balls?since=<seq>` THEN the system SHALL return `{balls: [...]}` containing every stored ball with `seq > since`, in ascending `seq` order.
8. The ball simulator SHALL produce a delivery at least once every 3 seconds for match `demo`, and SHALL loop forever without manual restart.

### Requirement 3: Realtime Fan-out and Reconnect Replay

**User Story:** As a fan on a flaky phone connection, I want to miss nothing when my network drops, so that I can follow the match without re-reading the whole feed.

> Brief (M3): "Realtime: WebSocket fan-out to every fan of a match within 1 second; a reconnecting client sends its last `seq` and gets every missed ball, in order, before live ones."
>
> Evaluation: "Our test: 50 clients on your live link, every ball to every client within 1 s; reconnect replay." **(20 points — the highest-weighted area.)**

#### Acceptance Criteria

1. WHEN a delivery is committed THEN the system SHALL deliver it to every connected client of that match within 1 second.
2. WHEN 50 clients are connected concurrently THEN acceptance criterion 3.1 SHALL hold for all 50.
3. WHEN a client connects to `/ws?matchId=<id>&since=<seq>` THEN the system SHALL send every stored ball with `seq > since` in ascending order before sending any live ball.
4. WHILE a client is receiving replay THEN the system SHALL NOT interleave a live ball into the replay stream, and SHALL NOT drop a ball committed during the replay-to-live handover.
5. WHEN the system emits a ball frame THEN that frame SHALL be a JSON message with `"type": "ball"` and an increasing integer `"seq"`.
6. WHEN a client connects with `since=0` THEN the system SHALL replay the match from the first ball.
7. WHEN the socket closes unexpectedly THEN the client SHALL reconnect automatically using its highest contiguous `seq` as the cursor.
8. IF the client receives a duplicate `seq` THEN it SHALL discard the duplicate, and IF it detects a gap THEN it SHALL re-synchronise rather than render a feed with a hole.
9. IF a client's send buffer grows beyond a bounded threshold THEN the system SHALL disconnect that client rather than buffer without limit. `[inferred — backpressure protection, not stated in the brief]`

### Requirement 4: Predictions and Leaderboard

**User Story:** As a fan, I want to predict the next over's runs and see myself on a leaderboard, so that watching feels like playing.

> Brief (M4): "Predictions: before each over, fans predict the runs bucket for the next over. Locked when the over starts, one prediction per fan per over, scored after the over (10 for the right bucket, 3 for the next one), live leaderboard."
>
> Evaluation: "Locking, scoring, no double predictions." (15 points)

#### Acceptance Criteria

1. WHEN an authenticated fan POSTs `{innings, over, bucket}` to `/api/matches/:id/predictions` THEN the system SHALL record the prediction.
2. IF `bucket` is not exactly `0-5`, `6-10` or `11+` THEN the system SHALL reject the request.
3. The system SHALL expose which over is currently open for predictions.
4. WHEN the first delivery of an over is committed THEN the system SHALL lock that over and SHALL refuse every later prediction for it, including when that delivery is a wide or a no-ball.
5. The system SHALL accept at most one prediction per fan per innings per over, enforced by a database constraint rather than by an application-level read-then-write.
6. WHEN two requests from the same fan for the same over arrive concurrently THEN the system SHALL persist exactly one.
7. WHEN an over completes THEN the system SHALL total all runs scored in it, including extras, and settle every prediction for it exactly once.
8. WHEN a prediction is settled THEN the system SHALL award 10 points for the correct bucket and 3 points for an adjacent bucket.
9. IF an innings ends before a predicted over is bowled THEN the system SHALL void that prediction rather than score it as wrong. `[inferred — the brief does not cover this case]`
10. WHEN the leaderboard changes THEN connected clients SHALL see the update without a manual refresh.

### Requirement 5: Fan Chat with Rate Limit and Moderation

**User Story:** As a fan, I want to talk to other fans during the match, so that it feels social, without the room filling with abuse.

> Brief (M5): "Fan chat: realtime chat per match, a rate limit (5 messages per 10 seconds), and AI moderation that blocks abuse (HTTP 422)."

#### Acceptance Criteria

1. WHEN an authenticated fan POSTs `{text}` to `/api/matches/:id/chat` THEN the system SHALL persist the message and push it to every connected client of that match.
2. IF a fan has already sent 5 messages within the preceding 10 seconds THEN the system SHALL refuse the message.
3. IF moderation classifies a message as abusive THEN the system SHALL respond with HTTP 422 and SHALL NOT persist or broadcast it.
4. The system SHALL apply the rate limit per user rather than per connection, so that opening extra tabs does not multiply the allowance. `[inferred]`
5. WHEN a chat message is received THEN the system SHALL apply the rate limit before calling the LLM, so that a flood cannot drive up moderation cost. `[inferred]`
6. IF the moderation provider is unreachable or times out THEN the system SHALL fall back to a local check rather than accept the message unchecked. `[inferred]`

### Requirement 6: Grounded AI Commentary and Ask the Match

**User Story:** As a fan, I want a line of commentary on each ball and trustworthy answers to my questions, so that the feed reads like a broadcast and I can look things up.

> Brief (M6): "AI: (a) one line of AI commentary for every ball, generated from the ball data only and never blocking the live feed; (b) 'Ask the match' answers questions like 'who is the top scorer?' from your stored data, never inventing a number, and refusing what the data can't answer."
>
> Evaluation: "Grounded commentary and answers, guardrails." (18 points)

#### Acceptance Criteria

1. WHEN a delivery is committed THEN the system SHALL generate one line of commentary for it.
2. WHEN generating commentary THEN the system SHALL use that delivery's own data only.
3. WHEN a delivery is committed THEN the system SHALL commit and broadcast it before any LLM call for it, and SHALL deliver the commentary as a later, separate message keyed by `seq`.
4. IF the LLM is slow, rate-limited or failing THEN the live feed SHALL continue at full cadence and the system SHALL fall back to deterministic template commentary.
5. WHEN a question arrives at `POST /api/matches/:id/ask` THEN the system SHALL answer from stored match data and SHALL respond as `{ "answer": "..." }`.
6. WHEN an answer contains a figure THEN that figure SHALL have been read from the database and supplied to the model, and the system SHALL NOT allow the model to originate it. `[inferred mechanism; "never inventing a number" is verbatim]`
7. IF the stored data cannot answer a question THEN the system SHALL refuse it rather than guess.
8. IF a question is outside the match's scope THEN the system SHALL refuse it.
9. The system SHALL make every LLM call server-side and SHALL NOT expose the API key to the client.

### Requirement 7: Product Quality and Accessibility

**User Story:** As a fan on a phone, possibly using a screen reader, I want the app to be usable and to tell me what it is doing, so that I am never stuck on a blank screen.

> Brief (M7): "Product quality: responsive mobile UI, loading, empty and error states, keyboard and screen-reader basics."

#### Acceptance Criteria

1. The UI SHALL be usable down to a 390 px viewport with no horizontal scrolling. `[inferred — the brief says "responsive mobile UI" without naming a width]`
2. WHERE a view loads data asynchronously THEN it SHALL have a distinct loading state, empty state and error state.
3. Every interactive control SHALL be reachable and operable by keyboard, with a visible focus indicator.
4. Every interactive control SHALL have an accessible name.
5. WHEN the live score or the feed updates THEN the system SHALL announce the change to a screen reader via a polite live region.
6. The browser console SHALL be free of errors and warnings in normal operation. `[inferred — team coding standard]`

### Requirement 8: Engineering, Tests and Documentation

**User Story:** As an evaluator, I want to see tests, docs and clean commits, so that I can judge the engineering rather than just the demo.

> Evaluation: "Engineering: contract tests, unit tests, docs, commits, UX." (15 points)

#### Acceptance Criteria

1. The repository SHALL contain automated tests asserting every row of the required contract (see Appendix A).
2. The repository SHALL contain unit tests for scoring, legal-ball counting, prediction settlement and bucket classification.
3. The repository SHALL contain an automated test proving 50-client fan-out within 1 second and ordered reconnect replay.
4. The repository SHALL contain a README covering local setup, environment variables and architecture.
5. Commits SHALL be incremental, and commit messages SHALL describe the change.
6. The repository SHALL NOT contain a committed secret, and API keys and the JWT secret SHALL come from the environment.
7. The README SHALL answer the three walkthrough questions (see Appendix C).

### Requirement 9: Multi-instance Fan-out with Redis (Good to Have)

**User Story:** As an operator, I want the WebSocket hub to run on more than one instance, so that the service survives a single process.

> Brief (G1, good to have): "Scale the WebSocket hub across 2 instances with Redis pub/sub."

#### Acceptance Criteria

1. WHEN two server instances run behind a load balancer THEN a ball committed on either instance SHALL reach clients connected to both.
2. WHEN a client reconnects THEN replay SHALL remain correct and ordered regardless of which instance accepts the connection.

### Requirement 10: AI Innings Summary (Good to Have)

**User Story:** As a fan who missed an innings, I want a short summary, so that I can catch up quickly.

> Brief (G2, good to have): "An AI innings summary with 3 highlights when an innings ends."

#### Acceptance Criteria

1. WHEN an innings ends THEN the system SHALL produce a summary containing exactly 3 highlights.
2. Each highlight SHALL be traceable to stored deliveries.

### Requirement 11: Push, Offline PWA and Voice (Bonus)

**User Story:** As a fan, I want notifications, offline access and voice input, so that the app keeps working when I am away from it or offline.

> Brief (Bonus, +30): "Push notifications for wickets. A PWA that works offline for the scorecard. Voice 'Ask the match'."

#### Acceptance Criteria

1. WHEN a wicket falls THEN subscribed fans SHALL receive a push notification.
2. WHILE the device is offline THEN the app SHALL render the last known scorecard and SHALL disable writes.
3. WHERE the browser supports speech recognition THEN the app SHALL accept a spoken question for "Ask the match", and SHALL degrade gracefully where it does not.

## Appendix A — Required contract (their tests use it)

Paths and payload shapes are verbatim from the brief and must not be renamed.

| Method | Path | Auth | Request → Response |
|---|---|---|---|
| GET | `/api/health` | Public | → `{ "status": "ok" }` |
| POST | `/api/auth/signup` | Public | `{email, password, name}` → `{ "token": "...", "user": {...} }` |
| POST | `/api/auth/login` | Public | `{email, password}` → `{ "token": "...", "user": {...} }` |
| GET | `/api/matches` | Public | → match list |
| GET | `/api/matches/:id/balls?since=<seq>` | Public | → `{ "balls": [...] }`, every ball after `seq` |
| WS | `/ws?matchId=<id>&since=<seq>` | Public `[inferred]` | Every ball is a JSON message with `"type": "ball"` and an increasing integer `"seq"` |
| POST | `/api/matches/:id/predictions` | Bearer | `{innings, over, bucket}`, bucket is `0-5` \| `6-10` \| `11+` |
| GET | `/api/matches/:id/leaderboard` | Public `[inferred]` | → leaderboard |
| POST | `/api/matches/:id/chat` | Bearer | `{text}` |
| POST | `/api/matches/:id/ask` | Public `[inferred]` | `{question}` → `{ "answer": "..." }` |
| POST | `/api/matches/:id/simulate` | Admin only | Appends deliveries |

Auth is Bearer token.

**Contract gaps.** The brief fixes the paths and the payload shapes above, but does not specify the `user` object's fields, the ball object's fields beyond `type` and `seq`, the leaderboard row shape, the `/api/matches` response envelope, or any status code other than chat moderation's 422. Those are design decisions — see `design.md` §3.1.

## Appendix B — Evaluation checklist (verbatim from the brief)

| Area | What we look for | Points |
|---|---|---|
| Auth and roles | Secure auth, roles on the server | 10 |
| Live feed and data model | Sequenced balls, replay, correct scorecard | 12 |
| Realtime | Our test: 50 clients on your live link, every ball to every client within 1 s; reconnect replay | 20 |
| Predictions and leaderboard | Locking, scoring, no double predictions | 15 |
| Fan chat | Realtime, rate limit, AI moderation | 10 |
| AI features | Grounded commentary and answers, guardrails | 18 |
| Engineering | Contract tests, unit tests, docs, commits, UX | 15 |
| Bonus | Any bonus feature, working live | +30 |

Total: 100 plus 30 bonus. Build order should follow the weighting — Requirement 3 (realtime, 20) and Requirement 6 (AI, 18) first, then Requirements 4 and 8 (15 each).

## Appendix C — Walkthrough questions (verbatim from the brief)

> "Walkthrough will ask about: how a reconnecting fan gets missed balls, how you stop the AI from inventing stats, and what breaks first at 100,000 fans."

These must be answerable from the implementation, with written answers in the README:

1. **How a reconnecting fan gets missed balls** — satisfied by acceptance criteria 3.3 through 3.8.
2. **How you stop the AI from inventing stats** — satisfied by acceptance criteria 6.6 through 6.8.
3. **What breaks first at 100,000 fans** — a written scaling analysis naming the first bottleneck and the evidence for it.
