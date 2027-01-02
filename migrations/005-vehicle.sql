-- 팀이 고른 차. 비어 있으면 차를 고를 수 없던 때의 경기이고, 맵의 원래 차로 본다. 여러 번 실행해도 안전하다.
ALTER TABLE match_teams ADD COLUMN IF NOT EXISTS vehicle TEXT;
