ALTER TABLE newsmap_app.article_locations
    DROP CONSTRAINT IF EXISTS article_locations_location_kind_check;

ALTER TABLE newsmap_app.article_locations
    ADD CONSTRAINT article_locations_location_kind_check
    CHECK (
        location_kind IN ('country', 'city', 'admin1', 'admin2')
    );

DROP TRIGGER IF EXISTS trg_location_admin2
    ON newsmap_app.article_locations;

DROP TRIGGER IF EXISTS trg_location_status
    ON newsmap_app.article_locations;

ALTER TABLE newsmap_app.gdelt_batches
    ADD COLUMN IF NOT EXISTS skipped_count
        INTEGER NOT NULL DEFAULT 0,

    ADD COLUMN IF NOT EXISTS without_location_count
        INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS newsmap_app.article_clicks (
    article_id UUID NOT NULL
        REFERENCES newsmap_app.news_articles(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES newsmap_app.users(id)
        ON DELETE CASCADE,

    click_date DATE NOT NULL,

    PRIMARY KEY (article_id, user_id, click_date)
);

CREATE INDEX IF NOT EXISTS idx_news_story_time
    ON newsmap_app.news_articles (
        story_id,
        (COALESCE(published_at, observed_at, collected_at)),
        id
    );

CREATE INDEX IF NOT EXISTS idx_news_korean_date
    ON newsmap_app.news_articles (
        (COALESCE(published_at, observed_at, collected_at)) DESC,
        id
    )
    WHERE source_language = 'kor';

CREATE INDEX IF NOT EXISTS idx_reports_user
    ON newsmap_app.reports (
        reporter_user_id,
        created_at DESC
    );
 
-- Google 계정으로 가입한 사용자는 비밀번호가 없다.
ALTER TABLE newsmap_app.users
    ALTER COLUMN password_hash DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
    ON newsmap_app.users(google_sub);
