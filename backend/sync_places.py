from db import connect, init_db
from news_locations import LOCATIONS, locate_all


def sync_places():

    init_db()

    with connect() as db:
        with db.transaction():

            db.execute("""
                LOCK TABLE
                    newsmap_app.news_articles,
                    newsmap_app.article_locations
                IN SHARE ROW EXCLUSIVE MODE
            """)

            db.execute("""
                DROP TRIGGER IF EXISTS trg_location_admin2
                ON newsmap_app.article_locations
            """)

            db.execute("""
                DROP TRIGGER IF EXISTS trg_location_status
                ON newsmap_app.article_locations
            """)

            # 기존 테이블도 admin2를 허용하도록 변경
            db.execute("""
                ALTER TABLE newsmap_app.article_locations
                DROP CONSTRAINT IF EXISTS
                    article_locations_location_kind_check
            """)

            db.execute("""
                ALTER TABLE newsmap_app.article_locations
                ADD CONSTRAINT article_locations_location_kind_check
                CHECK (
                    location_kind IN (
                        'country', 'city', 'admin1', 'admin2'
                    )
                )
            """)

            # 상위 지역부터 등록
            order = {
                "country": 0,
                "admin1": 1,
                "city": 1,
                "admin2": 2
            }

            for loc in sorted(
                LOCATIONS,
                key=lambda x: order[x.kind]
            ):

                db.execute("""
                    INSERT INTO newsmap_app.geo_places (
                        id, name, kind, parent_id,
                        country_code, admin1_code,
                        admin2_code, map_region_code,
                        latitude, longitude
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        kind = EXCLUDED.kind,
                        parent_id = EXCLUDED.parent_id,
                        country_code = EXCLUDED.country_code,
                        admin1_code = EXCLUDED.admin1_code,
                        admin2_code = EXCLUDED.admin2_code,
                        map_region_code = EXCLUDED.map_region_code,
                        latitude = EXCLUDED.latitude,
                        longitude = EXCLUDED.longitude
                """, (
                    loc.id,
                    loc.name,
                    loc.kind,
                    loc.parent_id,
                    loc.country_code,
                    loc.admin1_code,
                    loc.admin2_code,
                    loc.admin1_code or loc.country_code,
                    loc.latitude,
                    loc.longitude
                ))

            articles = db.execute("""
                SELECT id, title, summary
                FROM newsmap_app.news_articles
            """).fetchall()

            print(f"Total articles: {len(articles)}")

            # 기사 본문은 유지하고 기존 지역 연결만 초기화
            db.execute("""
                DELETE FROM newsmap_app.article_locations
            """)

            links = []
            resolved = 0

            for index, article in enumerate(articles, 1):

                locations = locate_all(
                    article["title"],
                    article["summary"] or ""
                )

                if locations:
                    resolved += 1

                for loc in locations:

                    links.append((
                        article["id"],
                        loc.id,
                        loc.name,
                        loc.kind,
                        loc.country_code,
                        loc.admin1_code,
                        loc.admin2_code,
                        loc.latitude,
                        loc.longitude
                    ))

                if index % 200 == 0:
                    print(f"Classified: {index}")

            with db.cursor() as cursor:

                cursor.executemany("""
                    INSERT INTO newsmap_app.article_locations (
                        article_id, location_id, location_name,
                        location_kind, country_code,
                        admin1_code, admin2_code,
                        latitude, longitude
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s
                    )
                    ON CONFLICT DO NOTHING
                """, links)

            db.execute("""
                UPDATE newsmap_app.news_articles
                SET
                    place_status = 'unresolved',
                    primary_location_id = NULL
            """)

            # 장소가 하나일 때만 대표 장소 확정
            db.execute("""
                UPDATE newsmap_app.news_articles a
                SET
                    place_status = 'resolved',
                    primary_location_id = CASE
                        WHEN counts.total = 1
                        THEN counts.only_id
                        ELSE NULL
                    END
                FROM (
                    SELECT
                        article_id,
                        COUNT(*) AS total,
                        MIN(location_id) AS only_id
                    FROM newsmap_app.article_locations
                    GROUP BY article_id
                ) counts
                WHERE a.id = counts.article_id
            """)

            # 신규 기사 수집 시 행정구역 코드 자동 저장
            db.execute("""
                CREATE OR REPLACE FUNCTION
                    newsmap_app.fill_admin2_code()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $$
                BEGIN
                    IF NEW.location_kind = 'admin2' THEN
                        NEW.admin2_code := NEW.location_id;
                    ELSE
                        NEW.admin2_code := NULL;
                    END IF;

                    RETURN NEW;
                END;
                $$
            """)

            db.execute("""
                CREATE TRIGGER trg_location_admin2
                BEFORE INSERT OR UPDATE
                ON newsmap_app.article_locations
                FOR EACH ROW
                EXECUTE FUNCTION newsmap_app.fill_admin2_code()
            """)

            # 신규 지역 연결 시 장소 확정 상태 갱신
            db.execute("""
                CREATE OR REPLACE FUNCTION
                    newsmap_app.refresh_place_status()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $$
                DECLARE
                    target_id UUID;
                BEGIN
                    IF TG_OP = 'DELETE' THEN
                        target_id := OLD.article_id;
                    ELSE
                        target_id := NEW.article_id;
                    END IF;

                    UPDATE newsmap_app.news_articles a
                    SET
                        place_status = CASE
                            WHEN c.total > 0 THEN 'resolved'
                            ELSE 'unresolved'
                        END,
                        primary_location_id = CASE
                            WHEN c.total = 1 THEN c.only_id
                            ELSE NULL
                        END
                    FROM (
                        SELECT
                            COUNT(*) AS total,
                            MIN(l.location_id) AS only_id
                        FROM newsmap_app.article_locations l
                        JOIN newsmap_app.geo_places p
                            ON p.id = l.location_id
                        WHERE l.article_id = target_id
                    ) c
                    WHERE a.id = target_id;

                    RETURN NULL;
                END;
                $$
            """)

            db.execute("""
                CREATE TRIGGER trg_location_status
                AFTER INSERT OR UPDATE OR DELETE
                ON newsmap_app.article_locations
                FOR EACH ROW
                EXECUTE FUNCTION newsmap_app.refresh_place_status()
            """)

    print("\n===== Place Sync Result =====")
    print(f"Places: {len(LOCATIONS)}")
    print(f"Articles: {len(articles)}")
    print(f"Resolved: {resolved}")
    print(f"Unresolved: {len(articles) - resolved}")
    print(f"Location links: {len(links)}")


if __name__ == "__main__":
    sync_places()