CREATE SCHEMA IF NOT EXISTS newsmap_app;

-- 사용자
CREATE TABLE IF NOT EXISTS newsmap_app.users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    nickname TEXT NOT NULL
        CHECK (char_length(nickname) BETWEEN 1 AND 30),
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 뉴스 기사
CREATE TABLE IF NOT EXISTS newsmap_app.news_articles (
    id UUID PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT,
    publisher TEXT NOT NULL,
    category TEXT,
    image_url TEXT,
    gdelt_themes TEXT,
    ingestion_source TEXT NOT NULL DEFAULT 'rss',
    published_at TIMESTAMPTZ,
    observed_at TIMESTAMPTZ,
    collected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 기존 데이터베이스 마이그레이션
ALTER TABLE newsmap_app.news_articles
    ADD COLUMN IF NOT EXISTS summary TEXT,
    ADD COLUMN IF NOT EXISTS gdelt_themes TEXT;

CREATE INDEX IF NOT EXISTS idx_news_date
    ON newsmap_app.news_articles (
        (COALESCE(published_at, observed_at, collected_at)) DESC,
        id
    );

CREATE INDEX IF NOT EXISTS idx_news_category
    ON newsmap_app.news_articles(category);

-- 기사 관련 지역
CREATE TABLE IF NOT EXISTS newsmap_app.article_locations (
    article_id UUID NOT NULL
        REFERENCES newsmap_app.news_articles(id)
        ON DELETE CASCADE,

    location_id TEXT NOT NULL,
    location_name TEXT NOT NULL,

    location_kind TEXT NOT NULL
        CHECK (location_kind IN (
            'country', 'city', 'admin1', 'admin2'
        )),

    country_code TEXT NOT NULL
        CHECK (country_code ~ '^[A-Z]{2}$'),

    admin1_code TEXT,

    latitude DOUBLE PRECISION NOT NULL
        CHECK (latitude BETWEEN -90 AND 90),

    longitude DOUBLE PRECISION NOT NULL
        CHECK (longitude BETWEEN -180 AND 180),

    PRIMARY KEY (article_id, location_id)
);

CREATE INDEX IF NOT EXISTS idx_location_country
    ON newsmap_app.article_locations(country_code, article_id);

CREATE INDEX IF NOT EXISTS idx_location_id
    ON newsmap_app.article_locations(location_id);

CREATE INDEX IF NOT EXISTS idx_location_admin1
    ON newsmap_app.article_locations(admin1_code);

-- 북마크
CREATE TABLE IF NOT EXISTS newsmap_app.bookmarks (
    user_id UUID NOT NULL
        REFERENCES newsmap_app.users(id) ON DELETE CASCADE,

    article_id UUID NOT NULL
        REFERENCES newsmap_app.news_articles(id) ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (user_id, article_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmark_user_date
    ON newsmap_app.bookmarks(user_id, created_at DESC);

-- 뉴스 수집 상태
CREATE TABLE IF NOT EXISTS newsmap_app.news_crawl_state (
    source TEXT PRIMARY KEY,
    attempted_at TIMESTAMPTZ NOT NULL,
    succeeded_at TIMESTAMPTZ,

    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'ok', 'partial', 'failed'))
);