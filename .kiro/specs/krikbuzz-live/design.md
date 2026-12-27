# Design Document

## Overview

Krikbuzz Live is a real-time cricket match centre. A ball simulator commits one delivery at least every 3 seconds to an always-live match with id `demo`. Each delivery is persisted with a per-match sequence number, then fanned out over WebSocket to every connected fan within 1 second. Fans predict each over's runs bucket, chat, and ask grounded questions about the match.

This document covers the repository layout, the frontend folder structure, the component boundaries, the data model, and the decisions the brief leaves open. It is the companion to `requirements.md`.

**Frontend structure follows** a Feature-Sliced Design folder standard: Layers plus Public APIs.

### Design goals, by weight

The evaluation weighting drives the design. Realtime is 20 points and AI is 18, so two decisions dominate everything else:

1. **A delivery is committed and broadcast before any LLM call touches it.** Commentary arrives later as a separate message keyed by `seq`. The feed can never wait on a model.
2. **Replay and live traffic are sequenced through one handover point** so a reconnecting fan can neither miss a ball nor see one twice.

### Repository layout

```
CrickBuzz/
 ├─ client/                  # React + TypeScript + Vite
 ├─ server/                  # Node + TypeScript + Express
 ├─ .kiro/specs/krikbuzz-live/
 ├─ docs/brief/              # the assignment brief (README.md)
 └─ README.md                # setup, env vars, architecture, walkthrough answers
```

In production a single Railway service runs the server, which also serves the built client, so the page, the API and the WebSocket share one origin. No Docker is used. Postgres runs locally for development and as a Railway database in production.

`client` / `server` is chosen over `frontend` / `backend`: shorter, conventional for a React plus Node monorepo, and consistent with the brief's own "client" terminology in the realtime test.

### Technology choices

| Layer | Choice | Rationale |
|---|---|---|
| Frontend | React + TypeScript + Vite | Shares contract types with the server |
| Backend | Node + TypeScript + Express | Same language, so one `shared/types` definition serves both |
| Realtime | `ws` | The contract specifies raw JSON frames on `/ws`; Socket.IO's envelope protocol would not satisfy a plain-WebSocket test client |
| Database | Postgres | Relational fit for balls, predictions and leaderboard; supports a per-match monotonic `seq` inside a transaction |
| LLM | Gemini or Groq | Free tier; Groq's latency suits a 3-second ball cadence |
| Scaling | Redis pub/sub | Requirement 9 only, not in the baseline |

## Architecture

### System view

```
   React client (mobile-first)
        |                         ^
        | REST /api/*             | WS /ws?matchId=demo&since=<seq>
        v                         |
   Express API  <---------->  WebSocket hub
        |                         ^
        |                         | committed deliveries
        v                         |
     Postgres  <----------  ball simulator (one delivery every <= 3 s)
        ^
        |  facts only
        v
   LLM adapter (commentary, ask, moderation) -- async, never on the feed path
```

The simulator is the only writer of deliveries. The hub never generates a ball; it only reads committed ones. The LLM sits off to the side of the feed path, never in it.

### Frontend layer rules

From the folder standard:

```
app (1) → pages (2) → features (3) → shared (4)
```

Imports travel **downward only**. `shared/` may import only from `shared/`. Every cross-folder import goes through a barrel file — never drill into a folder.

```typescript
// ✅ import through the public API
import { Predictions } from '../../features';

// ❌ bypasses the public API
import Predictions from '../../features/predictions/component/Predictions';
```

| From ↓ To → | app (1) | pages (2) | features (3) | shared (4) |
|---|---|---|---|---|
| **app (1)** | self | ✅ | ✅ | ✅ |
| **pages (2)** | ❌ | self | ✅ | ✅ |
| **features (3)** | ❌ | ❌ | self | ✅ |
| **shared (4)** | ❌ | ❌ | ❌ | self |

### Frontend naming rules

| Category | Casing | Example |
|---|---|---|
| React components and classes — files **and** folders | PascalCase | `BallFeed/`, `BallFeed.tsx` |
| Remaining folder names | kebab-case | `data-sources/`, `ask-match/` |
| Hooks and remaining files | camelCase | `useLiveMatch.ts`, `formatOvers.ts` |
| Tool-specific files | as the tool requires | `README.md`, `vite.config.ts` |

**Single-file rule:** a folder holding one file is replaced by a file of the same name — `app/routes/routes.ts` becomes `app/routes.ts`.

**Shared rule:** code enters `shared/` only once 2 or more features use it. Every entry below is justified under "Shared code justification".

### Frontend folder structure

```
client/
 ├─ index.html
 ├─ vite.config.ts
 ├─ tsconfig.json
 ├─ package.json
 ├─ public/                        # PWA manifest, icons, service worker (Req 11)
 └─ src/
    ├─ index.ts                    # Exports route collection + combined reducer
    ├─ main.tsx                    # Vite entry: mounts App
    │
    ├─ app/                        # 1. Top-level composition
    │  ├─ App.tsx                  #    Providers: store, router, intl, error boundary
    │  ├─ store.ts                 #    Redux store; combines feature reducers
    │  ├─ routes.ts                # 1.2. Route → Page map, no logic (single-file rule)
    │  ├─ dev-harness/             # 1.1. Local dev env: mock WS + mock API
    │  │  ├─ DevHarness.tsx
    │  │  ├─ mockBallStream.ts
    │  │  └─ index.ts
    │  └─ index.ts
    │
    ├─ pages/                      # 2. Coordinate route info + features, no other logic
    │  ├─ MatchPage/               #    /match/:matchId — the match centre
    │  │  ├─ MatchPage.tsx         #    Composes scoreboard, feed, predictions,
    │  │  ├─ MatchPage.module.css  #    leaderboard, chat, ask
    │  │  └─ index.ts
    │  ├─ AuthPage/                #    /login, /signup
    │  │  ├─ AuthPage.tsx
    │  │  ├─ AuthPage.module.css
    │  │  └─ index.ts
    │  └─ index.ts
    │
    ├─ features/                   # 3. Self-contained features
    │  ├─ layers.md                #    (Optional) declares intra-features layer order
    │  ├─ index.ts                 #    Exports combined reducer + each feature component
    │  │
    │  ├─ auth/                    # 3.1. Req 1 — signup, login, session, role
    │  │  ├─ index.ts
    │  │  ├─ tests/                #      REQUIRED integration tests
    │  │  │  └─ auth.test.tsx
    │  │  ├─ component/
    │  │  │  ├─ AuthForm/
    │  │  │  │  ├─ AuthForm.tsx
    │  │  │  │  ├─ AuthForm.module.css
    │  │  │  │  ├─ validateCredentials.ts
    │  │  │  │  ├─ messages.ts
    │  │  │  │  └─ index.ts
    │  │  │  └─ index.ts
    │  │  ├─ hooks/
    │  │  │  └─ useCurrentUser.ts
    │  │  ├─ state/
    │  │  │  └─ slice.ts           #      token, user, role
    │  │  ├─ data-sources/
    │  │  │  ├─ api.ts             #      POST /api/auth/signup | /login
    │  │  │  └─ storage.ts         #      token persistence
    │  │  └─ types/
    │  │     └─ authTypes.ts
    │  │
    │  ├─ live-scoreboard/         # 3.2. Req 2 — runs, wickets, overs, run rate
    │  │  ├─ index.ts
    │  │  ├─ tests/
    │  │  │  └─ liveScoreboard.test.tsx
    │  │  ├─ component/
    │  │  │  ├─ LiveScoreboard/
    │  │  │  │  ├─ LiveScoreboard.tsx
    │  │  │  │  ├─ LiveScoreboard.module.css
    │  │  │  │  └─ index.ts
    │  │  │  └─ index.ts
    │  │  ├─ hooks/
    │  │  │  └─ useScore.ts
    │  │  ├─ state/
    │  │  │  └─ slice.ts           #      score derived from the ball stream
    │  │  └─ utils/
    │  │     ├─ formatOvers.ts     #      legal balls → "12.4"
    │  │     └─ calculateRunRate.ts
    │  │
    │  ├─ ball-feed/               # 3.3. Req 2 + 6 — ball-by-ball list + commentary
    │  │  ├─ index.ts
    │  │  ├─ tests/
    │  │  │  └─ ballFeed.test.tsx  #      asserts gap detection + ordering
    │  │  ├─ component/
    │  │  │  ├─ BallFeed/
    │  │  │  │  ├─ BallFeed.tsx
    │  │  │  │  ├─ BallFeed.module.css
    │  │  │  │  └─ index.ts
    │  │  │  ├─ BallRow/
    │  │  │  │  ├─ BallRow.tsx
    │  │  │  │  ├─ BallRow.module.css
    │  │  │  │  └─ index.ts
    │  │  │  └─ index.ts
    │  │  ├─ state/
    │  │  │  └─ slice.ts           #      balls by seq; late commentary merged by seq
    │  │  ├─ data-sources/
    │  │  │  └─ api.ts             #      GET /api/matches/:id/balls?since=
    │  │  └─ utils/
    │  │     └─ mergeBallsBySeq.ts #      dedupe, order, detect gaps
    │  │
    │  ├─ predictions/             # 3.4. Req 4 — bucket pick, lock, result
    │  │  ├─ index.ts
    │  │  ├─ tests/
    │  │  │  └─ predictions.test.tsx
    │  │  ├─ component/
    │  │  │  ├─ PredictionCard/
    │  │  │  │  ├─ PredictionCard.tsx
    │  │  │  │  ├─ PredictionCard.module.css
    │  │  │  │  └─ index.ts
    │  │  │  └─ index.ts
    │  │  ├─ hooks/
    │  │  │  └─ usePredictionWindow.ts
    │  │  ├─ state/
    │  │  │  └─ slice.ts
    │  │  ├─ data-sources/
    │  │  │  └─ api.ts             #      POST /api/matches/:id/predictions
    │  │  └─ constants/
    │  │     └─ buckets.ts         #      Object.freeze — '0-5' | '6-10' | '11+'
    │  │
    │  ├─ leaderboard/             # 3.5. Req 4 — live standings
    │  │  ├─ index.ts
    │  │  ├─ tests/
    │  │  ├─ component/Leaderboard/
    │  │  ├─ state/slice.ts
    │  │  └─ data-sources/api.ts   #      GET /api/matches/:id/leaderboard
    │  │
    │  ├─ fan-chat/                # 3.6. Req 5 — chat, rate limit, 422 handling
    │  │  ├─ index.ts
    │  │  ├─ tests/
    │  │  ├─ component/
    │  │  │  ├─ ChatPanel/
    │  │  │  └─ ChatComposer/      #      surfaces 422 blocked + 429 throttled
    │  │  ├─ state/slice.ts
    │  │  └─ data-sources/api.ts   #      POST /api/matches/:id/chat
    │  │
    │  └─ ask-match/               # 3.7. Req 6 — grounded Q&A (+ voice, Req 11)
    │     ├─ index.ts
    │     ├─ tests/
    │     ├─ component/AskPanel/
    │     ├─ hooks/
    │     │  └─ useVoiceInput.ts   #      degrades when unsupported
    │     ├─ state/slice.ts
    │     └─ data-sources/api.ts   #      POST /api/matches/:id/ask
    │
    └─ shared/                     # 4. MUST BE USED BY 2+ FEATURES
       ├─ components/              # 4.1. UTs REQUIRED
       │  ├─ LoadingState/         #      Req 7 — used by every async feature
       │  ├─ EmptyState/
       │  ├─ ErrorState/
       │  ├─ LiveRegion/           #      Req 7 — aria-live announcer
       │  └─ index.ts
       ├─ hooks/                   # 4.2.
       │  ├─ useMatchSocket.ts     #      subscribe to typed WS events
       │  └─ index.ts
       ├─ services/                # 4.3. stateful
       │  ├─ socketService.ts      #      ONE socket; reconnect + seq cursor + replay
       │  ├─ apiClient.ts          #      fetch + Bearer + error normalisation
       │  └─ index.ts
       ├─ utils/                   # 4.4.
       │  ├─ normalizeApiResponse.ts  #   null → undefined at the boundary
       │  └─ index.ts
       ├─ types/                   # 4.5.
       │  ├─ contractTypes.ts      #      Ball, Match, Score, Prediction, ChatMessage
       │  ├─ socketTypes.ts        #      discriminated union on `type`
       │  └─ index.ts
       ├─ constants/               # 4.6.
       │  ├─ endpoints.ts          #      Object.freeze of the required paths
       │  └─ index.ts
       └─ styles/                  # 4.7. tokens, resets, breakpoints
```

### Backend folder structure

Mirrors the feature slicing so the two sides stay navigable together.

```
server/
 └─ src/
    ├─ index.ts                 # startup, graceful shutdown
    ├─ app.ts                   # express app, middleware, route mounting
    ├─ routes/                  # one file per contract group
    │  ├─ health.ts
    │  ├─ auth.ts
    │  ├─ matches.ts
    │  ├─ predictions.ts
    │  ├─ chat.ts
    │  └─ ask.ts
    ├─ realtime/
    │  ├─ hub.ts                # connection registry, fan-out, backpressure
    │  └─ replay.ts             # since-cursor replay + live handover
    ├─ simulator/
    │  ├─ ballGenerator.ts      # delivery shape, extras, wickets
    │  └─ scheduler.ts          # one delivery every <= 3 s, forever
    ├─ domain/                  # pure, unit-tested — no I/O
    │  ├─ scoring.ts            # runs, wickets, legal balls, run rate
    │  ├─ overs.ts              # legal-ball → over formatting
    │  └─ predictionScoring.ts  # bucket classification, 10/3/0 settlement
    ├─ ai/
    │  ├─ commentary.ts         # non-blocking, template fallback
    │  ├─ ask.ts                # query-first grounding
    │  └─ moderation.ts         # local check, then LLM
    ├─ db/
    │  ├─ schema.ts             # idempotent SQL in a module, so the build needs no file copy
    │  └─ repositories/
    └─ middleware/
       ├─ requireAuth.ts
       ├─ requireAdmin.ts       # role read from DB, not from the token claim
       └─ rateLimit.ts          # 5 per 10 s, per user
```

`domain/` holds pure functions with no I/O. It carries the logic most worth unit testing: scoring, legal-ball counting, and prediction settlement.

## Components and Interfaces

### One socket, many features

The brief's realtime requirement is a single multiplexed stream, so **`shared/services/socketService.ts` owns the only WebSocket**. It is not duplicated per feature.

Responsibilities:

- Connect to `/ws?matchId=<id>&since=<seq>`.
- Hold the replay cursor: the highest **contiguous** `seq` received.
- Reconnect with backoff, always re-sending the cursor.
- Parse frames and dispatch by the `type` discriminant. `ball` frames fan out to ball-feed and live-scoreboard; `leaderboard` to leaderboard; `chat` to fan-chat; `commentary` is merged into an existing ball by `seq`.
- Discard a duplicate `seq`. On a detected gap, re-synchronise through `GET /balls?since=` rather than render a hole.

Features subscribe through `useMatchSocket` and never open a socket themselves.

### Shared code justification

The standard requires 2 or more consuming features before extraction. Each entry qualifies:

| Shared item | Consumed by |
|---|---|
| `socketService` + `useMatchSocket` | live-scoreboard, ball-feed, predictions, leaderboard, fan-chat |
| `apiClient` | all 7 features |
| `contractTypes` | all 7 features |
| `LoadingState` / `EmptyState` / `ErrorState` | ball-feed, leaderboard, fan-chat, ask-match |
| `LiveRegion` | live-scoreboard, ball-feed |
| `endpoints` | every feature with a data source |

Nothing else is pre-emptively shared. A util used by one feature stays in that feature's `utils/`.

### Replay-to-live handover

The sequence that satisfies acceptance criteria 3.3 and 3.4, and answers walkthrough question 1:

1. Client connects with `since=N`.
2. Server marks the connection **replaying** and buffers live frames for it.
3. Server reads and sends every stored ball with `seq > N`, ascending.
4. Server flushes the buffer, dropping any frame whose `seq` step 3 already covered.
5. Server marks the connection **live**.

Steps 4 and 5 run in one synchronous block on the Node event loop, so no ball can interleave at the boundary.

### Keeping the AI out of the numbers

Two rules, which together answer walkthrough question 2:

- **Commentary** receives only the one delivery's fields and must return a sentence. If the call is slow or fails, a deterministic template renders instead. The live feed never waits, because commentary is a follow-up message keyed by `seq`.
- **Ask the match** runs a database query first, then passes the resulting facts to the model as the only permitted source. The model composes wording; it never supplies a figure. If no query matches the question, the server refuses before any model call.

### Endpoint ownership

| Contract endpoint | Server module | Client data source |
|---|---|---|
| `GET /api/health` | `routes/health.ts` | — |
| `POST /api/auth/signup` · `/login` | `routes/auth.ts` | `features/auth/data-sources/api.ts` |
| `GET /api/matches` | `routes/matches.ts` | `features/live-scoreboard` |
| `GET /api/matches/:id/balls?since=` | `routes/matches.ts` | `features/ball-feed/data-sources/api.ts` |
| `WS /ws?matchId=&since=` | `realtime/hub.ts` + `realtime/replay.ts` | `shared/services/socketService.ts` |
| `POST /api/matches/:id/predictions` | `routes/predictions.ts` | `features/predictions/data-sources/api.ts` |
| `GET /api/matches/:id/leaderboard` | `routes/predictions.ts` | `features/leaderboard/data-sources/api.ts` |
| `POST /api/matches/:id/chat` | `routes/chat.ts` | `features/fan-chat/data-sources/api.ts` |
| `POST /api/matches/:id/ask` | `routes/ask.ts` | `features/ask-match/data-sources/api.ts` |
| `POST /api/matches/:id/simulate` | `routes/matches.ts` + `middleware/requireAdmin.ts` | admin-only UI |

## Data Models

### `seq` allocation

`seq` is allocated **per match** inside the same transaction that inserts the ball, so it is gapless and monotonic. It is not a global auto-increment shared across matches, because replay is scoped to one match. The ball is committed before it is broadcast, so a crash can never leave a fan holding a `seq` the database does not have.

### Tables

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id`, `email` unique, `password_hash`, `name`, `role` | `role` is the server's authority for admin checks |
| `balls` | `(match_id, seq)` unique, `innings`, `over`, `ball`, `legal`, `runs`, `wicket`, `extras`, `batter` | `seq` ascending per match; the replay source |
| `commentary` | `(match_id, seq)` FK to `balls` | Written after the ball, so it can lag or be absent |
| `predictions` | **PK `(match_id, user_id, innings, over)`**, `bucket`, `points`, `settled_at` | The composite PK is what enforces "no double predictions" |
| `chat_messages` | `id`, `match_id`, `user_id`, `text`, `created_at` | |
| `chat_attempts` | `user_id`, `created_at` | Backs the 5-per-10-second limit across restarts |
| `innings_summaries` | `match_id`, `innings`, `highlights` | Requirement 10 |

The prediction primary key is load-bearing. Acceptance criterion 4.5 requires a database constraint rather than a read-then-write, so two concurrent requests from the same fan resolve to one insert and one constraint violation.

### Typed socket frames

`shared/types/socketTypes.ts` defines a discriminated union on `type`. Only `ball` frames consume a sequence number:

| `type` | Payload | Consumes `seq` |
|---|---|---|
| `ball` | delivery + derived score | Yes |
| `commentary` | `seq` + the generated line | No |
| `leaderboard` | standings | No |
| `chat` | one message | No |
| `summary` | innings highlights | No |

### `null` versus `undefined`

Per the team convention: `undefined` for absence everywhere in client code, with `null` from any external payload normalised at the service boundary in `shared/utils/normalizeApiResponse.ts`. Empty collections are `[]`, never `null`. No `| null | undefined` unions in new code.

## Correctness Properties

Invariants that must hold at all times. Each names the mechanism that enforces it, so a reviewer can check the mechanism rather than take the claim on trust. These are the properties worth property-based testing.

### Property 1: Sequence integrity

For any match, the set of stored `seq` values is exactly `{1..N}` with no gap and no reuse, and `seq` increases monotonically with commit order.

*Enforced by:* allocation inside the same transaction as the ball insert, scoped per match.

**Validates: Requirements 2.1**

### Property 2: Durability precedes visibility

No fan ever holds a `seq` the database does not have. A ball is committed before it enters the broadcast path.

*Enforced by:* the simulator commits, then hands the committed row to the hub. The hub has no path to an uncommitted ball.

**Validates: Requirements 2.2**

### Property 3: Replay completeness

A client connecting with `since=N` receives every ball with `seq > N`, in ascending order, exactly once, with no live ball interleaved before replay finishes.

*Enforced by:* the five-step handover under "Replay-to-live handover", whose flush-and-promote runs in one synchronous block.

**Validates: Requirements 3.3, 3.4, 3.6**

### Property 4: Handover loses nothing

A ball committed during a client's replay is delivered to that client exactly once: either by the replay read or by the buffer flush, never both and never neither.

*Enforced by:* buffering live frames from the moment the connection is marked replaying, then dropping only frames whose `seq` the replay read already covered.

**Validates: Requirements 3.4**

### Property 5: Over lock is monotonic

Once an over is locked it never reopens. The lock is triggered by the first delivery of that over, including a wide or a no-ball.

*Enforced by:* lock state derived from stored deliveries rather than held in memory, so it survives restart and cannot regress.

**Validates: Requirements 4.4**

### Property 6: At most one prediction per fan per over

For any `(match_id, user_id, innings, over)` there is at most one prediction row, regardless of request concurrency.

*Enforced by:* the composite primary key on `predictions`. Not by an application-level read-then-write.

**Validates: Requirements 4.5, 4.6**

### Property 7: Settlement happens exactly once

Each prediction transitions from unsettled to settled at most once, and its points never change afterwards.

*Enforced by:* `settled_at` guarding the settlement update.

**Validates: Requirements 4.7**

### Property 8: Legal-ball accounting

The over figure counts only legal deliveries. A wide or no-ball adds runs to the total and leaves the legal-ball count unchanged. Runs and legal balls are each monotonically non-decreasing within an innings.

*Enforced by:* a single derivation in `domain/scoring.ts`; no caller recomputes it.

**Validates: Requirements 2.4, 2.5, 2.6**

### Property 9: No model-originated figures

Every number in an AI answer traces to a database read. The model receives facts and composes wording; it is never the source of a figure.

*Enforced by:* query-first grounding in `ai/ask.ts` — the query runs before the model call, and a question with no matching query is refused without calling the model.

**Validates: Requirements 6.6, 6.7, 6.8**

### Property 10: Feed liveness is independent of the LLM

The interval between committed deliveries stays within the 3-second bound regardless of LLM latency, errors, or rate limiting.

*Enforced by:* commentary generation sits off the commit-and-broadcast path and arrives as a separate `commentary` frame keyed by `seq`.

**Validates: Requirements 2.8, 6.3, 6.4**

### Property 11: Rate limit is per user

A fan's chat allowance is 5 messages per 10 seconds across all of their connections, and the limit is evaluated before any LLM call.

*Enforced by:* `chat_attempts` keyed by `user_id`, checked in `middleware/rateLimit.ts` ahead of `ai/moderation.ts`.

**Validates: Requirements 5.2, 5.4, 5.5**

### Property 12: Role authority is server-side

An admin-only action succeeds only if the acting user's stored role is `admin`. No client-supplied field or unverified token claim can grant it.

*Enforced by:* `middleware/requireAdmin.ts` reading the role from the database on each request.

**Validates: Requirements 1.5, 1.6**

## Error Handling

### Status codes

The brief mandates only 422. The rest follow HTTP convention.

| Case | Code | Source |
|---|---|---|
| Abusive chat | **422** | Brief, verbatim |
| Invalid body or bad bucket | 400 | Decision |
| Missing or invalid Bearer | 401 | Decision |
| Non-admin calling `simulate` | 403 | Decision |
| Unknown match id | 404 | Decision |
| Duplicate or locked prediction | 409 | Decision |
| Chat rate limit exceeded | 429 | Decision |

### Degradation rules

| Failure | Behaviour |
|---|---|
| LLM slow, rate-limited or failing | Feed continues at full cadence; deterministic template commentary renders instead (criterion 6.4) |
| Moderation provider unreachable | Fall back to a local check; never accept a message unchecked (criterion 5.6) |
| Question unanswerable from stored data | Refuse before any model call (criteria 6.7, 6.8) |
| Client send buffer exceeds threshold | Disconnect that client rather than buffer without limit (criterion 3.9) |
| Client detects a `seq` gap | Re-synchronise through `GET /balls?since=` rather than render a hole (criterion 3.8) |
| Socket closes unexpectedly | Reconnect with backoff using the highest contiguous `seq` (criterion 3.7) |

### Client-facing states

Every async view renders one of loading, empty, error, or data, using the shared `LoadingState` / `EmptyState` / `ErrorState` components. The chat composer distinguishes 422 (message blocked) from 429 (too fast), because they call for different user messages.

## Testing Strategy

Weighted toward the evaluation: contract tests prove the 100-point surface, unit tests cover the pure logic, and one load test covers the 20-point realtime claim.

### Contract tests

One assertion per row of the required contract table in `requirements.md` Appendix A: path, method, auth requirement, request shape, and response shape. These are the tests most likely to mirror the evaluator's own, so they run first in CI.

### Unit tests (pure `domain/`)

| Module | Covers |
|---|---|
| `scoring.ts` | runs, wickets, extras, run rate |
| `overs.ts` | legal-ball counting; wides and no-balls not advancing the over (criterion 2.5) |
| `predictionScoring.ts` | bucket classification, 10 / 3 / 0 settlement, voided over (criteria 4.8, 4.9) |

### Realtime test

A single test asserting criteria 3.1 through 3.4: 50 concurrent clients, every ball reaching all 50 within 1 second, then one client disconnecting, reconnecting with its cursor, and receiving the missed balls in ascending order before any live ball.

This test must also run against the deployed URL, not only localhost, since the evaluator runs it on "your live link".

### Integration tests (client)

Per the folder standard, every feature has a `tests/` directory. Each uses `msw` to mock the API and a fake socket to drive frames. The highest-value cases are gap detection and ordering in `ball-feed`, and lock behaviour in `predictions`.

### Accessibility and responsive checks

Requirement 7 is verified with an axe-core pass per page, keyboard traversal of every control, and a 390 px viewport check for horizontal overflow.
