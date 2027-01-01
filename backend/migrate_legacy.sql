BEGIN;

DO $$
BEGIN
    IF to_regclass('history_app.users') IS NOT NULL THEN

        INSERT INTO newsmap_app.users (
            id, email, nickname, password_hash, created_at
        )
        SELECT
            id, email, nickname, password_hash, created_at
        FROM history_app.users
        ON CONFLICT DO NOTHING;

    END IF;

    IF to_regclass('history_app.news_articles') IS NOT NULL THEN

        INSERT INTO newsmap_app.news_articles (
            id, url, title, publisher,
            published_at, collected_at,
            category, image_url, ingestion_source, observed_at
        )
        SELECT
            a.id, a.url, a.title, a.publisher,
            a.published_at, a.collected_at,
            to_jsonb(a)->>'category',
            to_jsonb(a)->>'image_url',
            COALESCE(to_jsonb(a)->>'ingestion_source', 'rss'),
            (to_jsonb(a)->>'observed_at')::TIMESTAMPTZ
        FROM history_app.news_articles a
        ON CONFLICT DO NOTHING;

        INSERT INTO newsmap_app.article_locations (
            article_id,
            location_id,
            location_name,
            location_kind,
            country_code,
            latitude,
            longitude
        )
        SELECT
            n.id,
            a.location_id,
            a.location_name,
            a.location_kind,
            a.country_code,
            a.latitude,
            a.longitude
        FROM history_app.news_articles a
        JOIN newsmap_app.news_articles n ON n.url = a.url
        ON CONFLICT DO NOTHING;

        IF to_regclass('history_app.article_locations') IS NOT NULL THEN

            INSERT INTO newsmap_app.article_locations (
                article_id,
                location_id,
                location_name,
                location_kind,
                country_code,
                latitude,
                longitude
            )
            SELECT
                n.id,
                l.location_id,
                l.location_name,
                l.location_kind,
                l.country_code,
                l.latitude,
                l.longitude
            FROM history_app.article_locations l
            JOIN history_app.news_articles a ON a.id = l.article_id
            JOIN newsmap_app.news_articles n ON n.url = a.url
            ON CONFLICT DO NOTHING;

        END IF;

        IF to_regclass('history_app.bookmarks') IS NOT NULL THEN

            INSERT INTO newsmap_app.bookmarks (
                user_id, article_id, created_at
            )
            SELECT b.user_id, n.id, b.created_at
            FROM history_app.bookmarks b
            JOIN history_app.news_articles a ON a.id = b.article_id
            JOIN newsmap_app.news_articles n ON n.url = a.url
            JOIN newsmap_app.users u ON u.id = b.user_id
            ON CONFLICT DO NOTHING;

        END IF;

    END IF;
END $$;

COMMIT;