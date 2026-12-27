/**
 * The full database schema. Every statement is idempotent, so running it on each
 * start is safe. It lives in a TypeScript module rather than a `.sql` file so the
 * compiled build needs no extra file-copy step.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  name          text NOT NULL,
  role          text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));

CREATE TABLE IF NOT EXISTS matches (
  id         text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS balls (
  match_id   text NOT NULL REFERENCES matches (id),
  seq        integer NOT NULL CHECK (seq > 0),
  innings    integer NOT NULL CHECK (innings > 0),
  over       integer NOT NULL CHECK (over > 0),
  ball       integer NOT NULL CHECK (ball >= 0),
  legal      boolean NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('run', 'wide', 'no-ball', 'wicket')),
  runs       integer NOT NULL CHECK (runs >= 0),
  extras     integer NOT NULL CHECK (extras >= 0),
  wicket     boolean NOT NULL,
  batter     text NOT NULL,
  score      jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
CREATE INDEX IF NOT EXISTS balls_over_idx ON balls (match_id, innings, over);

CREATE TABLE IF NOT EXISTS commentary (
  match_id   text NOT NULL,
  seq        integer NOT NULL,
  text       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq),
  FOREIGN KEY (match_id, seq) REFERENCES balls (match_id, seq)
);

-- Added after the first release, so existing databases gain it on the next start.
ALTER TABLE commentary ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'template'
  CHECK (source IN ('ai', 'template'));

CREATE TABLE IF NOT EXISTS predictions (
  match_id   text NOT NULL REFERENCES matches (id),
  user_id    uuid NOT NULL REFERENCES users (id),
  innings    integer NOT NULL CHECK (innings > 0),
  over       integer NOT NULL CHECK (over > 0),
  bucket     text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'settled', 'void')),
  points     integer,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, user_id, innings, over)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         bigserial PRIMARY KEY,
  match_id   text NOT NULL REFERENCES matches (id),
  user_id    uuid NOT NULL REFERENCES users (id),
  text       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_match_idx ON chat_messages (match_id, id);

CREATE TABLE IF NOT EXISTS chat_attempts (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_attempts_user_idx ON chat_attempts (user_id, created_at);

CREATE TABLE IF NOT EXISTS innings_summaries (
  match_id   text NOT NULL REFERENCES matches (id),
  innings    integer NOT NULL CHECK (innings > 0),
  highlights jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, innings)
);
`;
