# Implementation Plan

## Overview

This plan implements Krikbuzz Live as specified in `requirements.md` and `design.md`: a real-time cricket match centre with sequenced ball storage, WebSocket fan-out with reconnect replay, over-by-over predictions, moderated chat, and grounded AI commentary and Q&A.

**22 tasks across six phases.** Ordered by dependency first, then by evaluation weight. The foundation (tasks 1–4) carries few points itself, but Requirement 3 (realtime, 20 points) and Requirement 6 (AI, 18 points) cannot be built without it, so it comes first.

| Phase | Tasks | Delivers | Points at stake |
|---|---|---|---|
| Foundation | 1–4 | Scaffolding, schema, pure domain logic, auth | 10 (Req 1) |
| Live feed and realtime | 5–6 | Simulator, `seq`, hub, replay handover | 32 (Req 2, 3) |
| Predictions, chat and AI | 7–10 | Locking, settlement, moderation, grounding | 43 (Req 4, 5, 6) |
| Client | 11–15 | Socket service, features, accessibility | included above, plus Req 7 |
| Verification and delivery | 16–19 | Contract tests, load test, deployment config, docs | 15 (Req 8) |
| Optional | 20–22 | Redis, innings summary, bonus features | +30 bonus |

**Method.** Each task follows the mandated TDD loop: write the failing test, watch it fail, implement the smallest change to green, then refactor. Tasks are sized to roughly one merge request each, and every task cites the acceptance criteria it satisfies.

**Highest-risk task: 6.2**, the replay-to-live handover. It is the one place a ball can be silently duplicated or dropped, it gates the largest single block of points, and it is what walkthrough question 1 examines.

**Traceability.** All 70 acceptance criteria across the 11 requirements are referenced by at least one task, and all 12 correctness properties from `design.md` are referenced by the task that establishes them. Tasks additionally carrying a `_Validates:_` line are the ones where an invariant is first enforced rather than merely used.

## Task Dependency Graph

```mermaid
graph TD
    T1[1 Scaffold monorepo]
    T2[2 Schema + repositories]
    T31[3.1 Scoring + overs]
    T32[3.2 Prediction scoring]
    T41[4.1 Health + app wiring]
    T42[4.2 Signup + login]
    T43[4.3 Bearer + role checks]
    T51[5.1 Ball gen + seq]
    T52[5.2 Scheduler]
    T53[5.3 Balls REST]
    T61[6.1 Hub fan-out]
    T62[6.2 Replay handover]
    T63[6.3 Backpressure]
    T71[7.1 Predictions + lock]
    T72[7.2 Settlement + leaderboard]
    T8[8 Fan chat]
    T91[9.1 LLM adapter]
    T92[9.2 Commentary]
    T93[9.3 Ask the match]
    T94[9.4 Moderation]
    T10[10 Admin simulate]
    T111[11.1 Socket service]
    T112[11.2 API client + states]
    T12[12 Auth + match shell]
    T13[13 Scoreboard + feed]
    T14[14 Predictions/chat/ask UI]
    T15[15 Responsive + a11y]
    T16[16 Contract tests]
    T17[17 Realtime load test]
    T18[18 Deployment config]
    T19[19 Documentation]
    T20[20 Redis two-instance]
    T21[21 Innings summary]
    T22[22 Bonus features]

    T1 --> T2
    T1 --> T31
    T1 --> T32
    T1 --> T41
    T1 --> T91
    T1 --> T112
    T2 --> T42
    T41 --> T42
    T42 --> T43
    T2 --> T51
    T31 --> T51
    T51 --> T52
    T51 --> T53
    T41 --> T53
    T51 --> T61
    T52 --> T61
    T61 --> T62
    T53 --> T62
    T61 --> T63
    T43 --> T71
    T32 --> T71
    T51 --> T71
    T71 --> T72
    T61 --> T72
    T43 --> T8
    T61 --> T8
    T91 --> T92
    T61 --> T92
    T91 --> T93
    T2 --> T93
    T91 --> T94
    T8 --> T94
    T43 --> T10
    T51 --> T10
    T62 --> T111
    T112 --> T12
    T42 --> T12
    T111 --> T13
    T31 --> T13
    T112 --> T13
    T111 --> T14
    T72 --> T14
    T8 --> T14
    T93 --> T14
    T12 --> T15
    T13 --> T15
    T14 --> T15
    T43 --> T16
    T53 --> T16
    T72 --> T16
    T93 --> T16
    T10 --> T16
    T62 --> T17
    T63 --> T17
    T2 --> T18
    T16 --> T19
    T17 --> T19
    T18 --> T19
    T15 --> T19
    T62 --> T20
    T18 --> T20
    T91 --> T21
    T31 --> T21
    T13 --> T22
    T15 --> T22
```

### Execution waves

Each wave contains tasks whose dependencies are fully satisfied by earlier waves, so every task within a wave can run in parallel.

```json
{
  "waves": [
    {
      "wave": 1,
      "name": "Scaffold",
      "tasks": ["1"],
      "dependsOnWaves": [],
      "unlocks": "All four parallel tracks"
    },
    {
      "wave": 2,
      "name": "Foundations in parallel",
      "tasks": ["2", "3.1", "3.2", "4.1", "9.1", "11.2"],
      "dependsOnWaves": [1],
      "unlocks": "Schema, pure domain logic, HTTP skeleton, LLM adapter, client shell"
    },
    {
      "wave": 3,
      "name": "Auth and sequenced persistence",
      "tasks": ["4.2", "5.1", "9.3", "18", "21"],
      "dependsOnWaves": [2],
      "unlocks": "Token issuance and the seq invariant that realtime depends on"
    },
    {
      "wave": 4,
      "name": "Role enforcement and ball endpoints",
      "tasks": ["4.3", "5.2", "5.3", "12"],
      "dependsOnWaves": [3],
      "unlocks": "The always-live demo match and the replay data source"
    },
    {
      "wave": 5,
      "name": "Hub and prediction locking",
      "tasks": ["6.1", "7.1", "10"],
      "dependsOnWaves": [4],
      "unlocks": "WebSocket fan-out"
    },
    {
      "wave": 6,
      "name": "Replay handover and feature logic",
      "tasks": ["6.2", "6.3", "7.2", "8", "9.2"],
      "dependsOnWaves": [5],
      "unlocks": "The 20-point realtime guarantee",
      "criticalTask": "6.2"
    },
    {
      "wave": 7,
      "name": "Client socket and server verification",
      "tasks": ["9.4", "11.1", "16", "17", "20"],
      "dependsOnWaves": [6],
      "unlocks": "Contract and load evidence"
    },
    {
      "wave": 8,
      "name": "Client features",
      "tasks": ["13", "14"],
      "dependsOnWaves": [7],
      "unlocks": "The full match centre UI"
    },
    {
      "wave": 9,
      "name": "Responsive and accessible pass",
      "tasks": ["15"],
      "dependsOnWaves": [8],
      "unlocks": "Requirement 7 sign-off"
    },
    {
      "wave": 10,
      "name": "Documentation and bonus",
      "tasks": ["19", "22"],
      "dependsOnWaves": [9],
      "unlocks": "Walkthrough readiness"
    }
  ],
  "criticalPath": ["1", "2", "5.1", "5.2", "6.1", "6.2", "11.1", "13", "15", "19"],
  "notes": {
    "parentTasks": "Tasks 3, 4, 5, 6, 7, 9 and 11 are grouping containers; their sub-tasks are scheduled individually.",
    "optional": "Tasks 20, 21 and 22 are optional. Their wave placement reflects only their dependencies, not their priority — attempt them after task 19 is green.",
    "deployment": "Wave 10 assumes a public deployment exists. See the note at the end of this file."
  }
}
```

### Critical path

`1 → 2 → 5.1 → 5.2 → 6.1 → 6.2 → 11.1 → 13 → 15 → 19`

This path runs through the 20-point realtime requirement. Task 6.2 (the replay-to-live handover) is the single highest-risk step: it is the one place where a ball can be silently duplicated or dropped, and it is what walkthrough question 1 examines. Schedule it when you have uninterrupted time.

### Parallel tracks

Once task 1 lands, four tracks can proceed independently:

| Track | Tasks | Blocked only by |
|---|---|---|
| A — Realtime core | 2 → 5.x → 6.x | task 1 |
| B — Pure domain logic | 3.1, 3.2 | task 1 |
| C — AI adapter | 9.1 | task 1 |
| D — Client shell | 11.2 | task 1 |

Track B has no I/O and no dependency on the database, so it can be written entirely in parallel with track A. Tracks A and B converge at task 5.1, which needs `domain/scoring.ts`.

### Forward dependency to watch

Task 8 (fan chat) states the 422 moderation behaviour, but full moderation lands in task 9.4, which depends on the adapter in 9.1. Resolve this by shipping task 8 with the local abuse check only, satisfying criterion 5.3 deterministically, then having 9.4 layer the LLM check on top. This avoids a cycle and keeps task 8 independently testable.

## Tasks

### Foundation

- [ ] 1. Scaffold the monorepo and shared contract types
  - Keep the assignment brief in `docs/brief/README.md`
  - Create `client/` (React + TypeScript + Vite) and `server/` (Node + TypeScript + Express) with `tsconfig`, lint and test runners
  - Define the contract types once — `Ball`, `Match`, `Score`, `Prediction`, `ChatMessage`, `User` — and make them importable by both sides
  - Define `socketTypes.ts` as a discriminated union on `type` with the five frame kinds, where only `ball` carries a `seq`
  - Add `shared/constants/endpoints.ts` as a frozen object holding every contract path
  - Initialise git with a `.gitignore` covering `.env`, `node_modules` and build output, and adopt a conventional commit format so history stays incremental and readable
  - _Requirements: 8.4, 8.5, 8.6_

- [x] 2. Create the database schema and repositories
  - Write the schema (`schema.ts`) for `users`, `balls`, `commentary`, `predictions`, `chat_messages`, `chat_attempts`, `innings_summaries`
  - Put a unique constraint on `(match_id, seq)` and the composite primary key `(match_id, user_id, innings, over)` on `predictions`
  - Write a repository per table with parameterised queries only, never string concatenation
  - Seed the always-live `demo` match on startup, and make the seed idempotent
  - Write integration tests proving the prediction primary key rejects a second insert for the same fan and over
  - _Requirements: 2.1, 4.5, 4.6_

- [x] 3. Implement the pure domain logic
- [x] 3.1 Scoring and over formatting
  - Write unit tests first for runs, wickets, extras and run rate
  - Write unit tests for legal-ball counting that assert a wide and a no-ball add runs without advancing the over
  - Implement `domain/scoring.ts` and `domain/overs.ts` as pure functions with no I/O
  - Format overs as `completedOvers.legalBallsInCurrentOver`
  - _Requirements: 2.3, 2.4, 2.5, 2.6, 8.2_
  - _Validates: Property 8_

- [x] 3.2 Prediction bucket classification and settlement
  - Write unit tests covering every bucket boundary: 0, 5, 6, 10, 11 and above
  - Write unit tests for 10 points on the correct bucket, 3 on an adjacent bucket, 0 otherwise
  - Write a unit test for an innings ending before a predicted over, which must void rather than score zero
  - Implement `domain/predictionScoring.ts`
  - _Requirements: 4.2, 4.8, 4.9, 8.2_

- [x] 4. Build the HTTP skeleton and auth
- [x] 4.1 Health endpoint and app wiring
  - Implement `GET /api/health` returning `{"status":"ok"}`
  - Wire the Express app, JSON body parsing, helmet and error middleware
  - _Requirements: 8.1_

- [x] 4.2 Signup, login and token issuance
  - Write contract tests for `/api/auth/signup` and `/api/auth/login` asserting the `{token, user}` shape
  - Hash passwords with a salted KDF and compare in constant time
  - Force the `fan` role on signup and ignore any client-supplied role field
  - Omit the password hash from every response body
  - Return an identical rejection whether the email is unknown or the password is wrong
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8_

- [x] 4.3 Bearer middleware and server-side role checks
  - Implement `requireAuth` rejecting a missing, malformed or expired token
  - Implement `requireAdmin` reading the role from the database on each request, never from a token claim
  - Write a test asserting a fan's token cannot reach `POST /api/matches/:id/simulate`
  - Write a test asserting a forged role claim in the token body grants nothing
  - _Requirements: 1.6, 1.7_
  - _Validates: Property 12_

### Live feed and realtime

- [ ] 5. Implement ball generation and sequenced persistence
- [ ] 5.1 Ball generator and transactional seq allocation
  - Allocate `seq` per match inside the same transaction as the ball insert
  - Write a test asserting `seq` values form a gapless ascending run under concurrent inserts
  - Write a test asserting a ball is readable from the database before it is handed to the broadcast path
  - Implement `simulator/ballGenerator.ts` producing runs, extras, wides, no-balls and wickets
  - _Requirements: 2.1, 2.2_
  - _Validates: Property 1, Property 2_

- [ ] 5.2 Scheduler for the always-live demo match
  - Drive one delivery at an interval at or under 3 seconds, looping forever
  - Write a test asserting the first delivery arrives within 3 seconds of a cold start
  - Handle innings and match rollover without resetting `seq`
  - _Requirements: 2.8_

- [ ] 5.3 Balls REST endpoint
  - Implement `GET /api/matches/:id/balls?since=<seq>` returning `{balls: [...]}` in ascending `seq` order
  - Write a contract test asserting every ball after `since` is returned and none at or before it
  - Implement `GET /api/matches` and return 404 for an unknown match id
  - _Requirements: 2.7_

- [ ] 6. Build the WebSocket hub — highest-weighted task
- [ ] 6.1 Connection registry and fan-out
  - Accept connections at `/ws?matchId=<id>&since=<seq>`
  - Emit each ball as a JSON frame with `"type":"ball"` and an increasing integer `"seq"`
  - Write a test asserting a committed ball reaches a connected client within 1 second
  - _Requirements: 3.1, 3.5_

- [ ] 6.2 Replay and the replay-to-live handover
  - Mark a new connection replaying and buffer live frames for it
  - Send every stored ball with `seq > since` in ascending order, then flush the buffer dropping already-covered frames, then mark the connection live
  - Keep the flush and promote in one synchronous block so no ball interleaves at the boundary
  - Write a test that commits a ball *during* replay and asserts the client receives it exactly once, neither duplicated nor dropped
  - Write a test asserting `since=0` replays from the first ball
  - _Requirements: 3.3, 3.4, 3.6_
  - _Validates: Property 3, Property 4_

- [ ] 6.3 Backpressure protection
  - Disconnect a client whose send buffer passes a bounded threshold rather than buffering without limit
  - Write a test asserting a stalled consumer is dropped and does not slow delivery to other clients
  - _Requirements: 3.9_

### Predictions, chat and AI

- [ ] 7. Implement predictions and the leaderboard
- [ ] 7.1 Prediction submission and over locking
  - Implement `POST /api/matches/:id/predictions` accepting `{innings, over, bucket}` from an authenticated fan
  - Reject any bucket outside `0-5`, `6-10` and `11+` with 400
  - Derive lock state from stored deliveries so it survives restart and cannot regress
  - Lock an over on its first delivery, including when that delivery is a wide or a no-ball
  - Expose which over is currently open for predictions
  - Write tests for a locked over returning 409 and a duplicate prediction returning 409
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Validates: Property 5, Property 6_

- [ ] 7.2 Settlement and leaderboard
  - Total an over's runs including extras, then settle every prediction for it exactly once, guarded by `settled_at`
  - Write a test asserting a second settlement pass does not change awarded points
  - Implement `GET /api/matches/:id/leaderboard`
  - Push a `leaderboard` frame when standings change
  - _Requirements: 4.7, 4.8, 4.10_
  - _Validates: Property 7_

- [ ] 8. Implement fan chat
  - Implement `POST /api/matches/:id/chat` persisting and broadcasting the message
  - Enforce 5 messages per 10 seconds per user via `chat_attempts`, keyed by `user_id` not by connection
  - Evaluate the rate limit before any LLM call, and return 429 when exceeded
  - Return 422 for a message moderation classifies as abusive, without persisting or broadcasting it
  - Write a test asserting two concurrent tabs share one allowance
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  - _Validates: Property 11_

- [ ] 9. Implement the AI layer
- [ ] 9.1 LLM adapter with timeout and fallback
  - Build one adapter interface with a request timeout, a concurrency cap and a cooldown on quota or auth errors
  - Read the API key from the environment and never expose it to the client
  - Write tests against a mocked provider for the success, timeout and error paths
  - _Requirements: 6.9_

- [ ] 9.2 Non-blocking ball commentary
  - Generate one line per delivery from that delivery's own data only
  - Commit and broadcast the ball before any LLM call, then send commentary as a separate frame keyed by `seq`
  - Fall back to deterministic template commentary when the provider is slow or failing
  - Write a test asserting delivery cadence holds at full speed while the provider is stalled
  - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - _Validates: Property 10_

- [ ] 9.3 Grounded Ask the match
  - Run the database query first, then pass only the resulting facts to the model
  - Refuse a question with no matching query before calling the model
  - Refuse a question outside the match's scope
  - Respond as `{"answer": "..."}`
  - Write tests asserting no figure appears in an answer that was not read from the database
  - _Requirements: 6.5, 6.6, 6.7, 6.8_
  - _Validates: Property 9_

- [ ] 9.4 Chat moderation with a local fallback
  - Run a cheap local check first, then the LLM for messages that pass it
  - Fall back to the local check when the provider is unreachable, never accepting a message unchecked
  - _Requirements: 5.3, 5.6_

- [ ] 10. Implement the admin simulate endpoint
  - Implement `POST /api/matches/:id/simulate` behind `requireAdmin`
  - Append deliveries through the same transactional path as the scheduler, so `seq` integrity holds
  - Write a test asserting a non-admin receives 403
  - _Requirements: 1.6_

### Client

- [ ] 11. Build the shared client layer
- [ ] 11.1 Socket service — the single WebSocket owner
  - Implement `shared/services/socketService.ts` as the only socket in the app
  - Track the highest contiguous `seq` as the replay cursor
  - Reconnect with backoff, always re-sending the cursor
  - Discard a duplicate `seq`, and re-synchronise through `GET /balls?since=` on a detected gap
  - Dispatch frames by the `type` discriminant and merge `commentary` into an existing ball by `seq`
  - Write tests for reconnect, duplicate handling and gap recovery
  - _Requirements: 3.7, 3.8_

- [ ] 11.2 API client and shared states
  - Implement `apiClient.ts` with Bearer injection and normalised errors that preserve 422 and 429 distinctly
  - Implement `normalizeApiResponse.ts` converting `null` to `undefined` at the boundary
  - Build `LoadingState`, `EmptyState`, `ErrorState` and `LiveRegion` with unit tests, as the standard requires for `shared/components`
  - _Requirements: 7.2, 7.5_

- [ ] 12. Build auth and the match page shell
  - Build the `auth` feature: form, validation, token persistence, current-user hook
  - Build `AuthPage` and `MatchPage`, wire routes in `app/routes.ts` and the store in `app/store.ts`
  - Add the dev harness with a mock ball stream for offline UI work
  - _Requirements: 1.1, 1.2_

- [ ] 13. Build the live scoreboard and ball feed
  - Build `live-scoreboard` showing runs, wickets, overs and run rate from the socket stream
  - Build `ball-feed` with `mergeBallsBySeq` handling dedupe, ordering and gap detection
  - Render late-arriving commentary into the matching ball row without reordering the feed
  - Write integration tests for ordering and gap detection using a fake socket
  - _Requirements: 2.3, 2.4, 3.8, 6.1_

- [ ] 14. Build predictions, leaderboard, chat and ask
  - Build `predictions` with the bucket picker, the open-over indicator and a locked state
  - Build `leaderboard` updating from its socket frame
  - Build `fan-chat` with a composer that distinguishes 422 blocked from 429 too-fast
  - Build `ask-match` with its answer and refusal states
  - Write a feature integration test per module using `msw`
  - _Requirements: 4.1, 4.3, 4.10, 5.1, 5.2, 5.3, 6.5, 6.7_

- [ ] 15. Make the UI responsive and accessible
  - Verify no horizontal scrolling at a 390 px viewport
  - Give every interactive control an accessible name and a visible focus indicator, and confirm keyboard operability
  - Announce score and feed changes through the polite live region
  - Run an axe-core pass per page and clear every critical and serious finding
  - Clear all browser console errors and warnings
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

### Verification and delivery

- [ ] 16. Complete the contract test suite
  - Assert every row of the contract table in `requirements.md` Appendix A: path, method, auth, request shape, response shape
  - Assert the full status code table: 400, 401, 403, 404, 409, 422, 429
  - _Requirements: 8.1_

- [ ] 17. Write the realtime load test
  - Connect 50 concurrent clients and assert every ball reaches all 50 within 1 second
  - Disconnect one client, reconnect it with its cursor, and assert the missed balls arrive in ascending order before any live ball
  - Make the test target a configurable base URL so it can run against the deployed host, not only localhost
  - _Requirements: 3.1, 3.2, 3.3, 8.3_

- [ ] 18. Prepare the Railway deployment
  - Make the server serve the built client files in production, so the page, API and WebSocket share one origin and one URL
  - Add a root build script that builds the client, then builds the server, and a start script that runs migrations then starts the server
  - Read `PORT`, `DATABASE_URL`, `JWT_SECRET`, `LLM_API_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the environment, bind to `0.0.0.0`, and commit none of them
  - Run exactly one server instance, because the simulator is a single timer
  - Document the build command, start command, health path `/api/health` and the required variables in the README
  - _Requirements: 8.4, 8.6_

- [ ] 19. Write the documentation
  - Write the README covering local setup, environment variables and architecture
  - Answer the three walkthrough questions: how a reconnecting fan gets missed balls, how the AI is kept from inventing stats, and what breaks first at 100,000 fans
  - State the limitations honestly, including anything unimplemented
  - _Requirements: 8.4, 8.7_

### Optional — attempt only after tasks 1–19 are green

- [ ] 20. Scale the hub across two instances with Redis pub/sub
  - Publish committed balls to a Redis channel and have each instance fan out to its own connections
  - Assert a ball committed on either instance reaches clients connected to both
  - Assert replay stays correct and ordered regardless of which instance accepts the reconnect
  - _Requirements: 9.1, 9.2_

- [ ] 21. Generate the AI innings summary
  - Produce exactly 3 highlights when an innings ends, each traceable to stored deliveries
  - Broadcast it as a `summary` frame
  - _Requirements: 10.1, 10.2_

- [ ] 22. Add the bonus features
  - Send a push notification on a wicket to subscribed fans
  - Make the app a PWA that renders the last known scorecard offline with writes disabled
  - Accept a spoken question for Ask the match where the browser supports it, degrading gracefully where it does not
  - _Requirements: 11.1, 11.2, 11.3_

---

## Notes

### Deployment is not a coding task, but 20 points depend on it

The realtime evaluation runs "50 clients on your live link". A public deployment with WebSocket upgrade support, persistent storage and no scale-to-zero is a prerequisite for Requirement 3's 20 points, and no amount of code satisfies it. Task 18 prepares the configuration; the deploy itself is a manual step to schedule well before the walkthrough. Task 17's load test takes a configurable base URL so it can be pointed at the deployed host, because a localhost pass is not the thing being graded.

### Where the points actually sit

Phase 3 (tasks 7–10) is worth 43 points, more than the foundation and realtime phases combined. Realtime is the largest single requirement at 20, but predictions, chat and AI together outweigh it. If time runs short, a working chat and grounded AI beats a perfect hub with nothing attached to it.

### Scope discipline

Requirements 9, 10 and 11 are explicitly optional in the brief. Tasks 20–22 sit at their dependency position in the wave plan, not their priority position. Do not start them while any of tasks 1–19 is red. The brief awards bonus points only for a bonus feature "working live", so a half-finished PWA scores nothing and costs time that mandatory requirements need.

### Known gaps in the brief

Three contract details are unspecified and were decided in `design.md` §Error Handling rather than given: every status code except chat moderation's 422, the `user` object's fields, and the ball object's fields beyond `type` and `seq`. If the evaluator's tests assert something different, these are the first places to look.
