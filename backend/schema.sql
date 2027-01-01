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

-- 지도 및 행정구역 기준 데이터
CREATE TABLE IF NOT EXISTS newsmap_app.geo_places (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,

    kind TEXT NOT NULL
        CHECK (kind IN (
            'country',
            'city',
            'admin1',
            'admin2'
        )),

    parent_id TEXT
        REFERENCES newsmap_app.geo_places(id),

    country_code TEXT NOT NULL,
    admin1_code TEXT,
    admin2_code TEXT,

    map_region_code TEXT,

    latitude DOUBLE PRECISION
        CHECK (latitude BETWEEN -90 AND 90),

    longitude DOUBLE PRECISION
        CHECK (longitude BETWEEN -180 AND 180),

    CHECK (
        (latitude IS NULL) = (longitude IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_geo_parent
    ON newsmap_app.geo_places(parent_id);

CREATE INDEX IF NOT EXISTS idx_geo_admin2
    ON newsmap_app.geo_places(admin2_code);

-- 사건 그룹
CREATE TABLE IF NOT EXISTS newsmap_app.stories (
    id UUID PRIMARY KEY,

    title TEXT NOT NULL,
    category TEXT,

    primary_location_id TEXT
        REFERENCES newsmap_app.geo_places(id),

    place_status TEXT NOT NULL DEFAULT 'unresolved'
        CHECK (place_status IN (
            'resolved',
            'unresolved'
        )),

    first_reported_at TIMESTAMPTZ NOT NULL,
    last_reported_at TIMESTAMPTZ NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK (last_reported_at >= first_reported_at),

    CHECK (
        (place_status = 'resolved')
        = (primary_location_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_story_date
    ON newsmap_app.stories(last_reported_at DESC);

CREATE INDEX IF NOT EXISTS idx_story_location
    ON newsmap_app.stories(primary_location_id);

CREATE INDEX IF NOT EXISTS idx_story_place_status
    ON newsmap_app.stories(place_status);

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

-- 기존 기사 테이블 확장
ALTER TABLE newsmap_app.news_articles

    ADD COLUMN IF NOT EXISTS summary TEXT,

    ADD COLUMN IF NOT EXISTS gdelt_themes TEXT,

    ADD COLUMN IF NOT EXISTS story_id UUID
        REFERENCES newsmap_app.stories(id),

    ADD COLUMN IF NOT EXISTS source_language TEXT,

    ADD COLUMN IF NOT EXISTS primary_location_id TEXT
        REFERENCES newsmap_app.geo_places(id),

    ADD COLUMN IF NOT EXISTS place_status TEXT
        NOT NULL DEFAULT 'unresolved'
        CHECK (place_status IN (
            'resolved',
            'unresolved'
        )),

    ADD COLUMN IF NOT EXISTS click_count BIGINT
        NOT NULL DEFAULT 0
        CHECK (click_count >= 0);

CREATE INDEX IF NOT EXISTS idx_news_date
    ON newsmap_app.news_articles (
        (COALESCE(published_at, observed_at, collected_at)) DESC,
        id
    );

CREATE INDEX IF NOT EXISTS idx_news_category
    ON newsmap_app.news_articles(category);

CREATE INDEX IF NOT EXISTS idx_news_language
    ON newsmap_app.news_articles(source_language);

CREATE INDEX IF NOT EXISTS idx_news_story_clicks
    ON newsmap_app.news_articles(
        story_id,
        click_count DESC
    );

CREATE INDEX IF NOT EXISTS idx_news_place_status
    ON newsmap_app.news_articles(place_status);

-- 기사 관련 지역
CREATE TABLE IF NOT EXISTS newsmap_app.article_locations (
    article_id UUID NOT NULL
        REFERENCES newsmap_app.news_articles(id)
        ON DELETE CASCADE,

    location_id TEXT NOT NULL,
    location_name TEXT NOT NULL,

    location_kind TEXT NOT NULL
        CHECK (location_kind IN (
            'country',
            'city',
            'admin1',
            'admin2'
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

ALTER TABLE newsmap_app.article_locations
    ADD COLUMN IF NOT EXISTS admin2_code TEXT;

CREATE INDEX IF NOT EXISTS idx_location_country
    ON newsmap_app.article_locations(country_code, article_id);

CREATE INDEX IF NOT EXISTS idx_location_id
    ON newsmap_app.article_locations(location_id);

CREATE INDEX IF NOT EXISTS idx_location_admin1
    ON newsmap_app.article_locations(admin1_code);

CREATE INDEX IF NOT EXISTS idx_location_admin2
    ON newsmap_app.article_locations(admin2_code);

-- 북마크
CREATE TABLE IF NOT EXISTS newsmap_app.bookmarks (
    user_id UUID NOT NULL
        REFERENCES newsmap_app.users(id)
        ON DELETE CASCADE,

    article_id UUID NOT NULL
        REFERENCES newsmap_app.news_articles(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (user_id, article_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmark_user_date
    ON newsmap_app.bookmarks(user_id, created_at DESC);

-- 기사 또는 사건 신고
CREATE TABLE IF NOT EXISTS newsmap_app.reports (
    id UUID PRIMARY KEY,

    reporter_user_id UUID NOT NULL
        REFERENCES newsmap_app.users(id)
        ON DELETE CASCADE,

    article_id UUID
        REFERENCES newsmap_app.news_articles(id)
        ON DELETE CASCADE,

    story_id UUID
        REFERENCES newsmap_app.stories(id)
        ON DELETE CASCADE,

    reason TEXT NOT NULL,
    description TEXT,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending',
            'reviewed',
            'resolved',
            'rejected'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK (
        (article_id IS NOT NULL)
        <> (story_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_reports_status
    ON newsmap_app.reports(status, created_at DESC);

-- 수집기 실행 상태
CREATE TABLE IF NOT EXISTS newsmap_app.news_crawl_state (
    source TEXT PRIMARY KEY,
    attempted_at TIMESTAMPTZ NOT NULL,
    succeeded_at TIMESTAMPTZ,

    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN (
            'running',
            'ok',
            'partial',
            'failed'
        ))
);

-- GDELT 파일 단위 수집 이력 및 재처리 관리
CREATE TABLE IF NOT EXISTS newsmap_app.gdelt_batches (
    archive_at TIMESTAMPTZ NOT NULL,

    file_kind TEXT NOT NULL DEFAULT 'translation',

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending',
            'running',
            'completed',
            'failed'
        )),

    attempts INTEGER NOT NULL DEFAULT 0,

    scanned_count INTEGER NOT NULL DEFAULT 0,
    korean_count INTEGER NOT NULL DEFAULT 0,
    inserted_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,

    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    next_retry_at TIMESTAMPTZ,

    error_message TEXT,

    PRIMARY KEY (archive_at, file_kind)
);

CREATE INDEX IF NOT EXISTS idx_gdelt_batch_status
    ON newsmap_app.gdelt_batches(
        status,
        next_retry_at,
        archive_at
    );