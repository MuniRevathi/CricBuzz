# Krikbuzz Live

A real-time cricket match centre. An always-live simulated match pushes every ball to every connected fan within a second, a fan who loses network catches up without missing a ball, and the feed comes alive with AI commentary, over-by-over predictions, a live leaderboard, moderated fan chat and grounded "Ask the match" answers.

**Live:** https://cricbuzz-production-3c45e0d1.up.railway.app
**Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md) (diagram, data model, trade-offs)

### Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.dev` | `FanDemo#2026` |
| Admin | `<ADMIN_EMAIL set on Railway>` | `<ADMIN_PASSWORD set on Railway>` |

You can also sign up with any email; new accounts are always fans. Only the admin sees the "Simulate 1 ball" and "Simulate an over" controls, and `POST /api/matches/demo/simulate` returns 403 for a fan.

---

## Feature status

| Brief | Status | What it does |
|---|---|---|
| **M1 Auth and roles** | ✅ Done | Email and password sign-up and login, Bearer tokens. Roles `fan` and `admin` are read from the database on every request, so a role in a token or request body grants nothing. |
| **M2 Live feed** | ✅ Done | Every delivery is stored with a per-match, gapless `seq`. The scoreboard shows runs, wickets, overs (legal balls only) and run rate, correct to the ball. |
| **M3 Realtime** | ✅ Done | One WebSocket fans out each ball to every fan of the match. A reconnecting client sends its last `seq` and receives every missed ball, in order, before live ones. Tested with 50 clients: every ball reached all of them within 3 ms of each other. |
| **M4 Predictions** | ✅ Done | Fans pick `0-5`, `6-10` or `11+` for the next over. It locks when the over's first ball is bowled, one prediction per fan per over, scored after the over (10 for the right range, 3 for the one next to it), with a live leaderboard. |
| **M5 Fan chat** | ✅ Done | Realtime chat, at most 5 messages per 10 seconds per fan, and AI moderation that blocks abuse with HTTP 422. |
| **M6 AI** | ✅ Done | One line of AI commentary for every ball, built only from that ball's data and never blocking the feed. "Ask the match" answers from stored data and refuses what the data cannot answer. |
| **M7 Product quality** | ✅ Done | Mobile-first layout, loading, empty and error states, keyboard navigation and screen-reader announcements. |
| **G1 Redis multi-instance** | ❌ Not done | Single instance; the scale-out path is in the walkthrough answers below. |
| **G2 AI innings summary** | ❌ Not done | The `innings_summaries` table exists; generation is not wired up. |
| **Bonus** (push, offline PWA, voice) | ❌ Not done | |

---

## Architecture

Full diagram, data model and trade-offs: **[ARCHITECTURE.md](ARCHITECTURE.md)**.

```
  React client (Vite, TypeScript, Redux Toolkit)
        |  REST /api/*                ^  WS /ws?matchId=demo&since=<seq>
        v                             |
  Express API  ---- one process ----  WebSocket hub
        |                             ^
        v                             | committed balls only
     Postgres  <----------------  ball simulator (one ball every 2.5 s, forever)
        ^
        |  facts in, wording out
  Gemini adapter: commentary, Ask classification, moderation (off the feed path)
```

- **One service, one URL.** The Express server also serves the built React app, so the page, the API and the WebSocket share one origin. There is no CORS setup and no separate socket URL.
- **The simulator is the only writer of balls.** It stores a ball, and only then hands it to the hub, so a fan can never hold a `seq` the database does not have.
- **Gapless `seq` under concurrency.** Each append locks the match row inside a transaction, so `MAX(seq) + 1` cannot be read twice. A test fires 25 simultaneous appends and checks for 1 to 25 with no gap or repeat.
- **AI is never on the feed path.** Settlement, the leaderboard push and commentary all run in the background after the ball is broadcast.

### Repository layout

```
client/   React app, Feature-Sliced Design: app -> pages -> features -> shared
server/   Express + ws + Postgres
  src/domain/       pure scoring rules (overs, run rate, prediction points), unit tested
  src/simulator/    ball generator and scheduler
  src/realtime/     WebSocket hub: fan-out, replay, backpressure, heartbeat
  src/ai/           Gemini adapter, commentary, Ask the match, moderation
  src/services/     prediction settlement, chat rate limit, the after-ball pipeline
.kiro/specs/krikbuzz-live/   requirements, design and task plan
docs/brief/       the original assignment brief (README.md)
```

---

## Run locally

**Prerequisites:** Node.js 24 or newer, PostgreSQL 17.

```bash
# 1. Database (macOS with Homebrew)
brew install postgresql@17 && brew services start postgresql@17
psql -d postgres -c "CREATE ROLE krikbuzz LOGIN PASSWORD 'krikbuzz'"
createdb -O krikbuzz krikbuzz
createdb -O krikbuzz krikbuzz_test

# 2. Install
npm install --prefix server
npm install --prefix client

# 3. Configure
cp server/.env.example server/.env
#    then set JWT_SECRET (openssl rand -hex 32), ADMIN_PASSWORD and, for AI, LLM_API_KEY.
#    server/.env.example lists every variable with a comment; the table below explains them.

# 4. Run (two terminals)
npm run dev --prefix server    # API, WebSocket and simulator on :4000
npm run dev --prefix client    # http://localhost:5173, proxies /api and /ws to :4000
```

The schema is created on start, the `demo` match is seeded, and the admin account is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` if it does not exist.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `JWT_SECRET` | yes | At least 32 characters; signs login tokens |
| `PORT` | no | Defaults to 4000; Railway sets it |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | no | Seeds one admin account; set both or neither |
| `LLM_API_KEY` | no | Gemini key. Without it, commentary uses templates and moderation uses the local list |
| `LLM_PROVIDER` | no | `gemini` (default) or `groq` |
| `LLM_MODEL` | no | Defaults to `gemini-3.5-flash-lite` |
| `LLM_MAX_PER_MINUTE` | no | Our own cap, kept under the provider's limit. Default 10 |
| `MATCH_OVERS` | no | Overs per innings, 1 to 20. Default 5 |
| `BALL_INTERVAL_MS` | no | 100 to 3000. Default 2500 (the brief needs a ball at least every 3 s) |
| `TEST_DATABASE_URL` | tests | Must end in `_test`, so a test run can never wipe real data |

Secrets come only from the environment. `.env` is ignored by git and by Railway uploads.

---

## Deploy (Railway)

1. Create a project, add **PostgreSQL**, and add an empty service.
2. Set the variables above on the service, with `DATABASE_URL` set to `${{Postgres.DATABASE_URL}}`.
3. Use the **Hobby** plan. The free plan sleeps idle services, which would stop the always-live match.
4. From the repository root: `railway link`, then `railway up`.
5. Generate a public domain under Settings, Networking.

Railway runs `npm run build` (builds the client, then the server) and `npm start`. Health check: `GET /api/health`. Run exactly **one** instance: the simulator is a single timer, and two would interleave balls.

---

## API contract

| Method | Path | Auth | Request → response |
|---|---|---|---|
| GET | `/api/health` | — | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | — | `{email, password, name}` → `{token, user}` (201) |
| POST | `/api/auth/login` | — | `{email, password}` → `{token, user}` |
| GET | `/api/matches` | — | `{matches: [...]}` with `seq`, `score`, `predictionWindow` |
| GET | `/api/matches/:id/balls?since=<seq>` | — | `{balls: [...]}`, every ball after `seq`, ascending |
| WS | `/ws?matchId=<id>&since=<seq>` | — | Missed balls in order, then live. Each ball is `{"type":"ball","seq":n,...}` |
| POST | `/api/matches/:id/predictions` | Bearer | `{innings, over, bucket}` → 201, or 409 if locked or already predicted |
| GET | `/api/matches/:id/leaderboard` | — | `{leaderboard: [...]}` |
| POST | `/api/matches/:id/chat` | Bearer | `{text}` → 201; 422 if blocked; 429 if over the rate limit |
| POST | `/api/matches/:id/ask` | — | `{question}` → `{answer}` |
| POST | `/api/matches/:id/simulate` | Admin | `{count?}` → 201; 403 for a fan |

Other WebSocket frames: `commentary` (`seq`, text and `source: "ai" | "template"`), `chat` and `leaderboard`. Only `ball` frames carry the replay `seq`.

---

## Tests

```bash
npm test --prefix server   # 258 tests against krikbuzz_test
npm test --prefix client   # 34 tests
```

The server suite covers the contract, auth and roles (including a forged admin claim in a validly signed token), gapless `seq` under 25 concurrent writers, legal-ball and run-rate rules, prediction locking, settlement and voiding, the chat rate limit across tabs, the AI guards, and simulator resume after a restart. Key behaviours were also mutation-checked: removing the row lock, the admin check or the JWT algorithm pin makes tests fail.

---

## Walkthrough answers

### How does a reconnecting fan get the balls they missed?

The client keeps a cursor, the highest `seq` it has delivered, and reconnects to `/ws?matchId=demo&since=<cursor>` with exponential backoff (0.5 s up to 10 s, and at once when the browser comes back online).

On the server, a new connection starts in a **replaying** state. Any live ball that arrives meanwhile is held in a per-client buffer. The hub reads every stored ball after the cursor in pages of 500 and sends them in order. It then flushes the buffer, skipping anything the replay already covered, and marks the client live. The flush and the switch to live run in one synchronous block on the Node event loop, so no ball can slip in between, and a ball that lands mid-replay is delivered exactly once.

The client also defends itself: it drops any `seq` at or below its cursor, and on a gap it fetches `GET /balls?since=` before showing anything newer. Because every ball is committed before it is broadcast, a replay can always find what a fan missed.

### How do you stop the AI from inventing stats?

The model never supplies a fact.

- **Ask the match.** The server first works out which supported question was asked, by keyword match or by asking Gemini to choose one label from a fixed list. It then reads the answer from the database and writes the sentence itself, every number included. A question with no matching label is refused before any figure is produced. Gemini can understand "kitne run bane hai abhi?", but it can never say "Patil has 47".
- **Commentary.** For each finished over, Gemini receives only that over's deliveries, each described in plain words by the server ("A wide: 1 extra run to HYD, not off the bat"). Every line it returns must pass guards, or that ball keeps its template:
  - numbers must be this ball's runs or extras, or the exact score
  - the words must agree with the ball: no "six" on a single, no "out" when there was no wicket, a wide must say "wide"
  - no details the model was not given: no "bowled", "caught", "given out", bowler or fielder names, "gets off the mark", full team names, or numbers written as words

  Against 272 real Gemini lines, the guards kept 98.5% and rejected only lines that invented something.
- **Moderation.** A local list catches obvious abuse instantly; Gemini judges the rest. If Gemini is unavailable, the local verdict stands, so no message is ever let through unchecked.

### What breaks first at 100,000 fans?

**The single Node process holding every WebSocket.** Each ball is converted to JSON and written to every open socket, so per-ball work grows with the audience. (Serialising once per ball instead of once per socket is the first cheap fix.) At 100,000 fans that is about 100,000 writes every 2.5 seconds on one event loop, plus 100,000 connections' worth of memory and file descriptors, so outbound bandwidth and event-loop time run out first. Reconnect storms make it worse: after a deploy or network blip, many fans replay at once, and each replay is a database read.

The next limits, in order: the Postgres connection pool (every replay and REST catch-up queries it), then the LLM quota (only one call per over, regardless of audience, so this one does not grow with fans).

**The path to scale:**
1. Split the simulator, which must stay a single writer, from stateless WebSocket gateways, and run many gateways behind a load balancer that supports upgrades.
2. Fan out through Redis pub/sub or a stream (good-to-have G1), so a ball stored once reaches every gateway.
3. Serve replays from an in-memory ring buffer of recent balls on each gateway, falling back to Postgres only for long gaps, with jittered reconnect backoff to spread storms.
4. Put the REST reads (`/matches`, `/balls`, `/leaderboard`) behind a short-lived cache.

The current hub already protects itself: it drops a client whose send buffer passes 1 MB instead of buffering without limit, and pings clients every 30 seconds to clear dead connections.

---

## Design notes and limitations

- **Free-tier AI.** Gemini's free tier allows 15 requests a minute on this project. Calling it once per ball (about 24 a minute) would fail, so commentary is generated once per over (about 4 a minute). Each ball shows an accurate line at once, then the AI line fades in when the over ends. With no fans connected, no AI calls are made.
- **Looping match.** The demo match never ends: a 5-over innings for each side, then a new match. Innings numbers keep rising, so predictions and replay stay unambiguous; the UI shows them as "Match 12 · 2nd innings".
- **Not implemented:** the good-to-have items (G1 Redis multi-instance, G2 innings summary) and the bonus items (push notifications, offline PWA, voice). A chase does not end early when the target is passed, and no result is announced.

---

## AI usage log

### AI inside the product (Gemini)

| Where | Model | What the model does | What it never does |
|---|---|---|---|
| Ball commentary | `gemini-3.5-flash-lite` | Rewrites one finished over's lines from server-written facts, as JSON `{"lines":[{seq,text}]}` | Supply a number or detail it wasn't given; guards reject such lines and the template line stays |
| Ask the match | same | Picks one intent label from a fixed list when keywords don't match | Write the answer; the server builds it from SQL |
| Chat moderation | same | Judges messages the local word list didn't catch: allow or block | Decide alone when unavailable; the local verdict stands |

Budget on the free tier (15 requests a minute, 500 a day): one call per over, a self-imposed cap of 10 a minute with 3 kept for moderation and Ask, one retry on a 503, and no AI calls while no fans are connected. With no key set, the app runs entirely on templates and the local word list.

### AI used while building it

I used an AI coding assistant (Kiro) as a pair programmer. I wrote the requirements and decided the design; the assistant drafted code and tests in small steps, and I reviewed, ran and corrected each one.

| Stage | What the assistant did | What I decided or checked |
|---|---|---|
| Spec | Drafted requirements, design and the task plan from the brief | Stack (React + TS, Express + `ws`, Postgres), the `client/` + `server/` layout, single-service deploy, scope order: mandatory first |
| Server | Drafted the schema, repositories, scoring rules, auth, simulator, WebSocket hub and routes, with tests first for the core rules | Gapless `seq` via a row lock, commit-before-broadcast, roles read from the database; mutation checks (removing the lock, the admin check or the JWT pin makes tests fail) |
| AI features | Drafted the Gemini adapter, commentary guards, Ask intents and moderation | Switched from per-ball to per-over commentary after reading the free-tier limits; added guards after spotting template/AI contradictions; tested the guards on 272 real Gemini lines |
| Client | Drafted the React features, socket bridge and styles | UX review in the browser on desktop and mobile; fixed duplicate delivery labels (`3.3`), layout white space, and removed an "AI" badge that looked out of place |
| Verification | Ran lint, tests, the production build and a live audit (50 clients, reconnect replay, predictions, chat 422/429, Ask refusals) | Read the results and fixed what failed before moving on |
