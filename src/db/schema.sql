CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('fan','creator','brand','admin')),
  is_member BOOLEAN NOT NULL DEFAULT FALSE,
  country TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS weeks (
  id SERIAL PRIMARY KEY,
  starts_at TIMESTAMPTZ NOT NULL,
  closes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','closed','picked'))
);
CREATE TABLE IF NOT EXISTS clusters (
  id SERIAL PRIMARY KEY,
  canonical_title TEXT NOT NULL,
  norm_key TEXT NOT NULL,
  category TEXT NOT NULL,
  merged_count INT NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS suggestions (
  id SERIAL PRIMARY KEY,
  week_id INT NOT NULL REFERENCES weeks(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  reason TEXT,
  category TEXT NOT NULL,
  cluster_id INT REFERENCES clusters(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','hidden','picked','filmed')),
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  reports INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS votes (
  user_id TEXT NOT NULL REFERENCES users(id),
  suggestion_id INT NOT NULL REFERENCES suggestions(id),
  week_id INT NOT NULL REFERENCES weeks(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, suggestion_id)
);
CREATE TABLE IF NOT EXISTS episodes (
  id SERIAL PRIMARY KEY,
  cluster_id INT REFERENCES clusters(id),
  week_id INT REFERENCES weeks(id),
  title TEXT NOT NULL,
  suggested_by TEXT REFERENCES users(id),
  video_url TEXT,
  sponsored BOOLEAN NOT NULL DEFAULT FALSE,
  brand_request_id INT,
  bite_open BOOLEAN NOT NULL DEFAULT TRUE,
  picked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS verdict_cards (
  episode_id INT PRIMARY KEY REFERENCES episodes(id),
  stars NUMERIC(2,1) NOT NULL,
  cry_level INT NOT NULL,
  one_liner TEXT NOT NULL,
  share_svg TEXT,
  fan_summary JSONB,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bite_ratings (
  id SERIAL PRIMARY KEY,
  episode_id INT NOT NULL REFERENCES episodes(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  stars NUMERIC(2,1),
  cry_level INT,
  one_liner TEXT,
  phase TEXT NOT NULL CHECK (phase IN ('blind','after_video')),
  cant_get BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (episode_id, user_id)
);
CREATE TABLE IF NOT EXISTS badges (
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  episode_id INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, type, episode_id)
);
CREATE TABLE IF NOT EXISTS brand_requests (
  id SERIAL PRIMARY KEY,
  brand_user_id TEXT REFERENCES users(id),
  brand_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  category TEXT NOT NULL,
  product TEXT NOT NULL,
  desired_week TEXT,
  budget_cents INT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','refunded')),
  fee_payment_id INT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  user_id TEXT,
  brand_request_id INT,
  type TEXT NOT NULL CHECK (type IN ('subscription','pin','brand_fee','sponsorship','refund')),
  amount_cents INT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  keys JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  link TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS job_runs (
  id SERIAL PRIMARY KEY,
  task TEXT NOT NULL,
  args JSONB NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  run_id TEXT,
  result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS demand_snapshots (
  day DATE NOT NULL,
  category TEXT NOT NULL,
  requests INT NOT NULL,
  cant_get INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, category)
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS suggestions_week_idx ON suggestions(week_id, status);
CREATE INDEX IF NOT EXISTS votes_week_idx ON votes(week_id, suggestion_id);
CREATE INDEX IF NOT EXISTS bite_episode_idx ON bite_ratings(episode_id);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, created_at DESC);
