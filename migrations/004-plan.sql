-- 경기마다 달라지는 미니게임 배치와 시드(JSON). 리플레이가 같은 배치를 다시 그리는 데 쓴다.
-- 비어 있으면 배치가 고정이던 때의 경기다. 여러 번 실행해도 안전하다.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS plan TEXT;
