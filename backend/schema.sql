CREATE SCHEMA IF NOT EXISTS history_app;

CREATE TABLE IF NOT EXISTS history_app.users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    nickname TEXT NOT NULL CHECK (char_length(nickname) BETWEEN 1 AND 30),
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS history_app.maps (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    owner_id UUID NOT NULL REFERENCES history_app.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS history_app.map_members (
    map_id UUID NOT NULL REFERENCES history_app.maps(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES history_app.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('owner', 'member')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (map_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_owner_per_map
    ON history_app.map_members (map_id) WHERE role = 'owner';
CREATE INDEX IF NOT EXISTS idx_member_user ON history_app.map_members(user_id);

CREATE TABLE IF NOT EXISTS history_app.invitations (
    id UUID PRIMARY KEY,
    map_id UUID NOT NULL REFERENCES history_app.maps(id) ON DELETE CASCADE,
    creator_id UUID NOT NULL REFERENCES history_app.users(id),
    code_hash TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL,
    used_by UUID REFERENCES history_app.users(id),
    used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CHECK (expires_at > created_at),
    CHECK ((used_by IS NULL) = (used_at IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_invitation_map ON history_app.invitations(map_id);

CREATE TABLE IF NOT EXISTS history_app.news_articles (
    id UUID PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    publisher TEXT NOT NULL,
    published_at TIMESTAMPTZ,
    collected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    location_id TEXT NOT NULL,
    location_name TEXT NOT NULL,
    location_kind TEXT NOT NULL CHECK (location_kind IN ('country', 'city')),
    country_code TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180)
);
CREATE INDEX IF NOT EXISTS idx_news_published
    ON history_app.news_articles ((COALESCE(published_at, collected_at)) DESC, id);
CREATE INDEX IF NOT EXISTS idx_news_country ON history_app.news_articles(country_code);
CREATE INDEX IF NOT EXISTS idx_news_location ON history_app.news_articles(location_id);
CREATE TABLE IF NOT EXISTS history_app.news_crawl_state (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    attempted_at TIMESTAMPTZ NOT NULL
);
