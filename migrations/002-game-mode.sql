-- DUO(2인)와 TRIO(3인)를 구분한다. 지금까지의 기록은 모두 3인 경기이므로 TRIO로 남는다.
-- 여러 번 실행해도 안전하다. 서버가 시작할 때마다 001 다음에 실행한다.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS game_mode TEXT NOT NULL DEFAULT 'TRIO' CHECK (game_mode IN ('DUO','TRIO'));
ALTER TABLE matches ADD COLUMN IF NOT EXISTS game_mode TEXT NOT NULL DEFAULT 'TRIO' CHECK (game_mode IN ('DUO','TRIO'));
ALTER TABLE map_records ADD COLUMN IF NOT EXISTS game_mode TEXT NOT NULL DEFAULT 'TRIO' CHECK (game_mode IN ('DUO','TRIO'));
ALTER TABLE user_statistics ADD COLUMN IF NOT EXISTS game_mode TEXT NOT NULL DEFAULT 'TRIO' CHECK (game_mode IN ('DUO','TRIO'));
ALTER TABLE user_statistics ADD COLUMN IF NOT EXISTS drive INTEGER NOT NULL DEFAULT 0;

-- 최고 기록과 통계는 모드마다 한 줄씩 갖는다
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid = 'map_records'::regclass AND i.indisprimary AND a.attname = 'game_mode') THEN
    ALTER TABLE map_records DROP CONSTRAINT map_records_pkey, ADD PRIMARY KEY (user_id, game_mode, map_id, map_rev);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid = 'user_statistics'::regclass AND i.indisprimary AND a.attname = 'game_mode') THEN
    ALTER TABLE user_statistics DROP CONSTRAINT user_statistics_pkey, ADD PRIMARY KEY (user_id, game_mode);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS records_mode_board ON map_records(game_mode, map_id, map_rev, best_time, achieved_at);
CREATE INDEX IF NOT EXISTS stats_mode_rating ON user_statistics(game_mode, rating DESC, ranked DESC) WHERE ranked > 0;
CREATE INDEX IF NOT EXISTS stats_mode_points ON user_statistics(game_mode, points DESC, matches) WHERE points > 0;
