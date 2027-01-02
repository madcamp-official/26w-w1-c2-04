-- 솔로(혼자서 모든 조작)를 더한다. 여러 번 실행해도 안전하다.
ALTER TABLE user_statistics ADD COLUMN IF NOT EXISTS solo INTEGER NOT NULL DEFAULT 0;
DO $$ DECLARE t TEXT; c TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['rooms','matches','map_records','user_statistics'] LOOP
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t::regclass AND conname = t || '_game_mode_check' AND pg_get_constraintdef(oid) LIKE '%SOLO%') THEN CONTINUE; END IF;
    FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = t::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%game_mode%' LOOP
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, c);
    END LOOP;
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (game_mode IN (''SOLO'',''DUO'',''TRIO''))', t, t || '_game_mode_check');
  END LOOP;
END $$;
