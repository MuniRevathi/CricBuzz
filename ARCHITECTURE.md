# Krikbuzz Live: architecture

## Diagram

```mermaid
flowchart TB
  subgraph Browser["Browser (React + TypeScript + Redux Toolkit)"]
    UI["Scoreboard · Ball feed · Predictions<br/>Leaderboard · Fan chat · Ask the match"]
    SEQ["Ball sequencer<br/>(cursor, drops duplicates, fills gaps)"]
  end

  subgraph Service["One Railway service, one Node process"]
    STATIC["Static client (client/dist)"]
    API["Express REST API<br/>/api/auth · /api/matches · predictions · chat · ask · simulate"]
    HUB["WebSocket hub /ws<br/>replay → live, backpressure, heartbeat"]
    SIM["Ball simulator<br/>one ball every 2.5 s, loops forever"]
    PIPE["After-ball pipeline<br/>settle predictions · leaderboard · commentary"]
    AI["LLM adapter (Gemini)<br/>per-minute cap, retry, guards"]
  end

  DB[("Postgres<br/>users · balls · commentary<br/>predictions · chat")]
  GEM["Gemini API"]

  UI -- "REST (Bearer token)" --> API
  UI -- "page load" --> STATIC
  SEQ <-- "ws?matchId=demo&since=seq" --> HUB
  SIM -- "1. append ball (row lock)" --> DB
  SIM -- "2. broadcast committed ball" --> HUB
  SIM -- "3. after broadcast" --> PIPE
  PIPE --> DB
  PIPE -- "commentary / leaderboard frames" --> HUB
  PIPE --> AI
  API --> DB
  API -- "Ask intent, moderation" --> AI
  HUB -- "replay since seq" --> DB
  AI --> GEM
```

### What happens on each ball

1. The simulator generates the next delivery and appends it in a transaction that locks the match row, so `seq` is gapless and never repeats.
2. Only after the commit does the hub broadcast `{"type":"ball","seq":n,...}` to every fan of the match. A fan can never hold a `seq` the database doesn't have.
3. Off the feed path, the pipeline stores an instant template commentary line, settles predictions when an over ends, pushes the new leaderboard, and asks Gemini to rewrite the finished over's commentary. A slow or failed AI call never delays a ball.

### How a reconnecting fan catches up

The client reconnects with `since=<last seq>`. The hub marks the connection as *replaying*, buffers live balls that arrive meanwhile, sends every stored ball after the cursor in pages of 500, then flushes the buffer (skipping anything already sent) and switches to live in one synchronous step. The client also drops any `seq` at or below its cursor and calls `GET /balls?since=` if it ever sees a gap.

---

## Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  users ||--o{ chat_attempts : "rate-limit log"
  matches ||--o{ balls : has
  matches ||--o{ predictions : for
  matches ||--o{ chat_messages : in
  balls ||--o| commentary : "one line per ball"

  users {
    uuid id PK
    text email "unique, case-insensitive"
    text password_hash "scrypt, random salt"
    text name
    text role "fan | admin"
  }
  matches {
    text id PK "demo"
  }
  balls {
    text match_id PK
    int seq PK "gapless per match"
    int innings
    int over
    int ball
    bool legal "wides and no-balls are not"
    text kind "run | wide | no-ball | wicket"
    int runs
    int extras
    bool wicket
    text batter
    jsonb score "scoreboard after this ball"
  }
  commentary {
    text match_id PK
    int seq PK
    text text
    text source "ai | template"
  }
  predictions {
    text match_id PK
    uuid user_id PK
    int innings PK
    int over PK
    text bucket "0-5 | 6-10 | 11+"
    text status "pending | settled | void"
    int points "10 exact, 3 adjacent"
  }
  chat_messages {
    bigint id PK
    text match_id
    uuid user_id
    text text
  }
  chat_attempts {
    bigint id PK
    uuid user_id
    timestamptz created_at
  }
```

Key constraints:

- `balls (match_id, seq)` is the primary key. Replay is a range scan on it.
- `predictions (match_id, user_id, innings, over)` is the primary key, so the database itself rejects a second prediction for the same over.
- Each ball stores the scoreboard *after* it (`score` jsonb). The scoreboard, replay and Ask answers never recompute from scratch, and any ball shows the score exactly as it was.
- `commentary` is a separate table keyed by the ball, so the AI line can replace the template line later without touching the ball.
- The `innings_summaries` table exists in the schema for the G2 innings summary, which is not implemented yet.

---

## Trade-offs

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Deployment shape | One service: Express serves the API, the WebSocket and the built client | Separate frontend host (e.g. Vercel) plus API host | One URL and one origin: no CORS, no separate socket URL. Serverless frontends limit long-lived WebSockets. |
| Realtime transport | `ws` library on the same HTTP server | Socket.IO | The contract fixes plain JSON frames on `/ws`; `ws` adds no protocol of its own on top. |
| Ordering and replay | Gapless `seq` from a row-locked `MAX(seq)+1` in Postgres | In-memory counter, Postgres sequence | A counter is lost on restart. A sequence can leave gaps after a rollback, and the client treats a gap as missing data. |
| Broadcast timing | Commit first, then broadcast | Broadcast first for speed | Commit-first guarantees replay can always find any ball a fan saw. The extra latency is milliseconds. |
| Scale | Single instance | Redis pub/sub across instances (G1) | The simulator must be a single writer. One instance passes the 50-client test within 1 s. Redis is the next step, see the README. |
| AI commentary | One Gemini call per over; template line first, AI line replaces it | One call per ball | Per ball is about 24 calls a minute, over the free tier's 15. Per over is about 4. Fans still see an accurate line instantly. |
| AI facts | The server computes every number; the model only writes wording, and guards reject lines that invent details | Let the model answer from raw data | Models invent stats. Ask the match uses the model only to pick an intent from a fixed list, then answers from SQL. |
| Moderation | Local word list first, then Gemini; local verdict if Gemini is down | Gemini only | Instant for obvious abuse, keeps working when the quota is used up, and never lets a message through unchecked. |
| Chat rate limit | Postgres advisory lock plus an attempts table | In-memory counter | Holds across tabs and restarts, with no extra infrastructure. |
| Roles | Role read from the database on every request | Role inside the JWT | A forged or stale role claim in a token grants nothing. |
| Shared types | Server keeps its own copy of the contract types, with a test that fails if they drift from the client | npm workspace package | Simpler build and deploy; drift is still caught. |
| Database | Postgres | MongoDB | Composite primary keys and transactions give gapless `seq` and one-prediction-per-over for free. |

### Known limits

- A chase does not stop when the target is passed, and no result is announced.
- G1 (Redis multi-instance) and G2 (AI innings summary) are not implemented. Neither are the bonus features.
- What breaks first at 100,000 fans, and the path to scale, are covered in the README walkthrough answers.
