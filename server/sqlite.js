// 저장소. Node에 내장된 SQLite를 쓴다 (추가 설치 없음). 파일: data/game.db
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { ALL_ROLES } from '../shared/modes.js';
import { gzipSync, gunzipSync } from 'node:zlib';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, login TEXT UNIQUE COLLATE NOCASE, pass TEXT, nickname TEXT NOT NULL, avatar INTEGER NOT NULL DEFAULT 0,
  is_guest INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS users_nick ON users(nickname COLLATE NOCASE) WHERE is_guest = 0;
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS friends (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, friend_id));
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL, mode TEXT NOT NULL, origin TEXT NOT NULL, visibility TEXT NOT NULL, map_id TEXT, time_limit INTEGER,
  host_id INTEGER, state TEXT NOT NULL, created_at INTEGER NOT NULL, closed_at INTEGER);
CREATE TABLE IF NOT EXISTS room_members (room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), team INTEGER, role TEXT, joined_at INTEGER NOT NULL, left_at INTEGER, PRIMARY KEY (room_id, user_id));
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY, room_id INTEGER REFERENCES rooms(id), mode TEXT NOT NULL, origin TEXT NOT NULL, map_id TEXT NOT NULL, map_version TEXT NOT NULL,
  time_limit INTEGER, status TEXT NOT NULL, official INTEGER NOT NULL DEFAULT 0, started_at INTEGER NOT NULL, ended_at INTEGER);
CREATE TABLE IF NOT EXISTS match_teams (
  match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE, team INTEGER NOT NULL, finished INTEGER NOT NULL, time REAL NOT NULL, checkpoints INTEGER NOT NULL,
  progress REAL NOT NULL, rank INTEGER NOT NULL, outcome TEXT NOT NULL, replay BLOB, PRIMARY KEY (match_id, team));
CREATE TABLE IF NOT EXISTS match_players (
  match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), team INTEGER NOT NULL, role TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0, rating_delta INTEGER NOT NULL DEFAULT 0, personal_best INTEGER NOT NULL DEFAULT 0, inputs INTEGER NOT NULL DEFAULT 0, input_log BLOB, PRIMARY KEY (match_id, user_id));
CREATE INDEX IF NOT EXISTS match_players_user ON match_players(user_id, match_id);
CREATE TABLE IF NOT EXISTS match_results (
  match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE, team INTEGER NOT NULL, top_speed REAL NOT NULL, avg_speed REAL NOT NULL, crashes INTEGER NOT NULL,
  off_count INTEGER NOT NULL, off_time REAL NOT NULL, shortcuts INTEGER NOT NULL, respawns INTEGER NOT NULL, grinds INTEGER NOT NULL, misses INTEGER NOT NULL, splits TEXT NOT NULL, PRIMARY KEY (match_id, team));
CREATE TABLE IF NOT EXISTS match_events (match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE, team INTEGER NOT NULL, t REAL NOT NULL, type TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS match_events_match ON match_events(match_id);
CREATE TABLE IF NOT EXISTS map_records (
  user_id INTEGER NOT NULL REFERENCES users(id), map_id TEXT NOT NULL, map_rev INTEGER NOT NULL, best_time REAL NOT NULL, match_id INTEGER NOT NULL REFERENCES matches(id), team INTEGER NOT NULL, role TEXT NOT NULL, achieved_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, map_id, map_rev));
CREATE INDEX IF NOT EXISTS map_records_rank ON map_records(map_id, map_rev, best_time);
CREATE TABLE IF NOT EXISTS user_statistics (
  user_id INTEGER PRIMARY KEY REFERENCES users(id), matches INTEGER NOT NULL DEFAULT 0, finishes INTEGER NOT NULL DEFAULT 0, versus INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0, ranked INTEGER NOT NULL DEFAULT 0, rating INTEGER NOT NULL DEFAULT 1000, points INTEGER NOT NULL DEFAULT 0,
  nav INTEGER NOT NULL DEFAULT 0, steer INTEGER NOT NULL DEFAULT 0, pedal INTEGER NOT NULL DEFAULT 0);
PRAGMA user_version = 1;
`;
const pack = v => gzipSync(JSON.stringify(v));
export const unpack = b => (b ? JSON.parse(gunzipSync(b)) : null);
const ROLES = new Set(ALL_ROLES);

/** DUO와 TRIO 구분을 더한다. 예전 기록은 모두 TRIO다. PostgreSQL의 migrations/002-game-mode.sql 과 같은 일을 한다 */
function gameModes(db) {
  const has = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c), col = "TEXT NOT NULL DEFAULT 'TRIO' CHECK (game_mode IN ('DUO','TRIO'))";
  for (const t of ['rooms', 'matches']) if (!has(t, 'game_mode')) db.exec(`ALTER TABLE ${t} ADD COLUMN game_mode ${col}`);
  if (!has('user_statistics', 'drive')) db.exec('ALTER TABLE user_statistics ADD COLUMN drive INTEGER NOT NULL DEFAULT 0');
  // SQLite는 기본 키를 바꿀 수 없어서 새 표로 옮긴다
  for (const [t, old, key] of [['map_records', /PRIMARY KEY \(user_id, map_id, map_rev\)/, 'PRIMARY KEY (user_id, game_mode, map_id, map_rev)'], ['user_statistics', /user_id INTEGER PRIMARY KEY/, 'PRIMARY KEY (user_id, game_mode)']]) {
    if (has(t, 'game_mode')) continue;
    const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql, cols = db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name).join(', ');
    if (!old.test(sql)) throw new Error(`예상과 다른 표 구조: ${t}`);
    const body = t === 'map_records' ? sql.replace(old, `game_mode ${col}, ${key}`) : sql.replace(old, 'user_id INTEGER NOT NULL').replace(/\)\s*$/, `, game_mode ${col}, ${key})`);
    db.exec('BEGIN IMMEDIATE');
    try { db.exec(`ALTER TABLE ${t} RENAME TO ${t}_old; ${body}; INSERT INTO ${t} (${cols}) SELECT ${cols} FROM ${t}_old; DROP TABLE ${t}_old;`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  if (!has('user_statistics', 'solo')) db.exec('ALTER TABLE user_statistics ADD COLUMN solo INTEGER NOT NULL DEFAULT 0');
  // 솔로가 없던 때의 CHECK를 넓힌다. SQLite는 CHECK를 고칠 수 없어서 같은 내용의 새 표로 바꾼다 (migrations/003-solo.sql)
  db.exec('PRAGMA foreign_keys = OFF');
  for (const t of ['rooms', 'matches', 'map_records', 'user_statistics']) {
    const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql; if (!sql.includes("IN ('DUO','TRIO')")) continue;
    const extra = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(t).map(x => x.sql).join(';');
    const body = sql.replace(/^CREATE TABLE\s+"?\w+"?/, `CREATE TABLE ${t}_new`).replace("IN ('DUO','TRIO')", "IN ('SOLO','DUO','TRIO')"), cols = db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name).join(', ');
    db.exec('BEGIN IMMEDIATE');
    try { db.exec(`${body}; INSERT INTO ${t}_new (${cols}) SELECT ${cols} FROM ${t}; DROP TABLE ${t}; ALTER TABLE ${t}_new RENAME TO ${t}; ${extra}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('CREATE INDEX IF NOT EXISTS records_mode_board ON map_records(game_mode, map_id, map_rev, best_time)');
}

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;');
  db.exec(SCHEMA);
  // 드리프트·부스터 횟수는 나중에 더한 열이라, 예전 DB에도 붙여 준다 (grinds는 수동 변속 시절 기록)
  const cols = new Set(db.prepare('PRAGMA table_info(match_results)').all().map(c => c.name));
  for (const c of ['drifts', 'boosts']) if (!cols.has(c)) db.exec(`ALTER TABLE match_results ADD COLUMN ${c} INTEGER NOT NULL DEFAULT 0`);
  gameModes(db);
  if (!db.prepare('PRAGMA table_info(matches)').all().some(c => c.name === 'plan')) db.exec('ALTER TABLE matches ADD COLUMN plan TEXT'); // migrations/004-plan.sql
  if (!db.prepare('PRAGMA table_info(match_teams)').all().some(c => c.name === 'vehicle')) db.exec('ALTER TABLE match_teams ADD COLUMN vehicle TEXT'); // migrations/005-vehicle.sql
  const now = () => Date.now(), stmts = new Map();
  const q = sql => stmts.get(sql) ?? stmts.set(sql, db.prepare(sql)).get(sql);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // 이전 실행에서 끝나지 못한 경기와 방을 정리한다
  db.exec(`UPDATE matches SET status = 'aborted', official = 0, ended_at = ${now()} WHERE status = 'playing'; UPDATE rooms SET state = 'CLOSED', closed_at = ${now()} WHERE closed_at IS NULL;`);

  return {
    raw: db, tx, close: () => db.close(),
    // ---- 사용자 ----
    createGuest(nickname, avatar) { const r = q('INSERT INTO users (nickname, avatar, is_guest, created_at) VALUES (?, ?, 1, ?)').run(nickname, avatar, now()); q('INSERT INTO user_statistics (user_id) VALUES (?)').run(r.lastInsertRowid); return this.user(Number(r.lastInsertRowid)); },
    user: id => q('SELECT id, login, nickname, avatar, is_guest AS guest, created_at FROM users WHERE id = ?').get(id),
    byLogin: login => q('SELECT * FROM users WHERE login = ?').get(login),
    byNickname: n => q('SELECT id, nickname, avatar FROM users WHERE nickname = ? COLLATE NOCASE AND is_guest = 0').get(n),
    /** 게스트 행을 그대로 계정으로 바꾼다. 게스트로 쌓은 전적이 이어진다 */
    upgrade: (id, login, pass, nickname) => q('UPDATE users SET login = ?, pass = ?, nickname = ?, is_guest = 0 WHERE id = ? AND is_guest = 1').run(login, pass, nickname, id).changes === 1,
    setProfile: (id, nickname, avatar) => q('UPDATE users SET nickname = ?, avatar = ? WHERE id = ?').run(nickname, avatar, id),
    // ---- 세션 ----
    addSession: (hash, user, exp) => q('INSERT INTO sessions VALUES (?, ?, ?)').run(hash, user, exp),
    session: hash => q('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash, now())?.user_id,
    dropSession: hash => q('DELETE FROM sessions WHERE token_hash = ?').run(hash),
    prune: () => q('DELETE FROM sessions WHERE expires_at <= ?').run(now()),
    // ---- 친구 ----
    follow: (a, b) => q('INSERT OR IGNORE INTO friends VALUES (?, ?, ?)').run(a, b, now()),
    unfollow: (a, b) => q('DELETE FROM friends WHERE user_id = ? AND friend_id = ?').run(a, b),
    friends: id => q('SELECT u.id, u.nickname, u.avatar, s.rating, (SELECT SUM(a.points) FROM user_statistics a WHERE a.user_id = u.id) AS points FROM friends f JOIN users u ON u.id = f.friend_id JOIN user_statistics s ON s.user_id = u.id AND s.game_mode = \'TRIO\' WHERE f.user_id = ? ORDER BY u.nickname').all(id),
    // ---- 방 ----
    saveRoom(r) { return Number(q('INSERT INTO rooms (code, mode, game_mode, origin, visibility, map_id, time_limit, host_id, state, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(r.code, r.mode, r.gameMode ?? 'TRIO', r.origin, r.visibility, r.mapId, r.timeLimit, r.hostId, r.state, now()).lastInsertRowid); },
    updateRoom: r => q('UPDATE rooms SET mode = ?, game_mode = ?, origin = ?, visibility = ?, map_id = ?, time_limit = ?, host_id = ?, state = ? WHERE id = ?').run(r.mode, r.gameMode ?? 'TRIO', r.origin, r.visibility, r.mapId, r.timeLimit, r.hostId, r.state, r.id),
    closeRoom: id => q("UPDATE rooms SET state = 'CLOSED', closed_at = ? WHERE id = ?").run(now(), id),
    saveMember: (room, user, team, role) => q('INSERT INTO room_members (room_id, user_id, team, role, joined_at) VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET team = excluded.team, role = excluded.role, left_at = NULL').run(room, user, team, role, now()),
    dropMember: (room, user) => q('UPDATE room_members SET left_at = ? WHERE room_id = ? AND user_id = ?').run(now(), room, user),
    // ---- 경기 ----
    startMatch: m => Number(q("INSERT INTO matches (room_id, mode, game_mode, origin, map_id, map_version, time_limit, plan, status, started_at) VALUES (?,?,?,?,?,?,?,?,'playing',?)").run(m.roomId, m.mode, m.gameMode ?? 'TRIO', m.origin, m.mapId, m.mapVersion, m.timeLimit, m.plan ? JSON.stringify(m.plan) : null, now()).lastInsertRowid),
    abortMatch: id => q("UPDATE matches SET status = 'aborted', official = 0, ended_at = ? WHERE id = ?").run(now(), id),
    /** 결과 전체를 한 트랜잭션으로 저장하고, 선수별 점수 변화를 돌려준다 */
    finishMatch({ id, gameMode = 'TRIO', official, ranked, mapId, mapRev, teams }) {
      return tx(() => {
        q("UPDATE matches SET status = 'finished', official = ?, ended_at = ? WHERE id = ?").run(official ? 1 : 0, now(), id);
        const out = new Map();
        for (const t of teams) {
          q('INSERT INTO match_teams (match_id, team, finished, time, checkpoints, progress, rank, outcome, replay, vehicle) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, t.team, t.finished ? 1 : 0, t.time, t.checkpoints, t.progress, t.rank, t.outcome, pack(t.replay), t.vehicle ?? null);
          const s = t.stats;
          q('INSERT INTO match_results (match_id, team, top_speed, avg_speed, crashes, off_count, off_time, shortcuts, respawns, grinds, misses, splits, drifts, boosts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, t.team, s.top, s.avg, s.crash, s.offCount, s.off, s.shortcuts, s.respawn + s.reset, 0, s.miss, JSON.stringify(t.splits), s.drift, s.boost);
          for (const e of t.events) q('INSERT INTO match_events VALUES (?,?,?,?)').run(id, t.team, e[0], e[1]);
        }
        for (const t of teams) for (const p of t.players) q('INSERT OR IGNORE INTO user_statistics (user_id, game_mode) VALUES (?, ?)').run(p.userId, gameMode);
        const rating = u => q('SELECT rating FROM user_statistics WHERE user_id = ? AND game_mode = ?').get(u, gameMode).rating;
        const avg = teams.map(t => t.players.reduce((a, p) => a + rating(p.userId), 0) / Math.max(1, t.players.length));
        teams.forEach((t, i) => {
          const expect = ranked ? 1 / (1 + 10 ** ((avg[1 - i] - avg[i]) / 400)) : 0, score = { win: 1, draw: 0.5 }[t.outcome] ?? 0;
          const delta = ranked ? Math.round(32 * (score - expect)) : 0;
          for (const p of t.players) {
            const points = official ? t.points : 0, clean = official && t.finished && !t.covered;
            const old = q('SELECT best_time FROM map_records WHERE user_id = ? AND game_mode = ? AND map_id = ? AND map_rev = ?').get(p.userId, gameMode, mapId, mapRev)?.best_time, pb = clean && (old === undefined || t.time < old);
            if (pb) q('INSERT INTO map_records (user_id, game_mode, map_id, map_rev, best_time, match_id, team, role, achieved_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET best_time = excluded.best_time, match_id = excluded.match_id, team = excluded.team, role = excluded.role, achieved_at = excluded.achieved_at').run(p.userId, gameMode, mapId, mapRev, t.time, id, t.team, p.role, now());
            q('INSERT INTO match_players VALUES (?,?,?,?,?,?,?,?,?)').run(id, p.userId, t.team, p.role, points, delta, pb ? 1 : 0, p.inputs, pack(p.log));
            if (official) {
              const vs = teams.length > 1 ? 1 : 0, role = ROLES.has(p.role) ? p.role : 'nav';
              q(`UPDATE user_statistics SET matches = matches + 1, finishes = finishes + ?, versus = versus + ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, ranked = ranked + ?, rating = MAX(0, rating + ?), points = points + ?, ${role} = ${role} + 1 WHERE user_id = ? AND game_mode = ?`)
                .run(t.finished ? 1 : 0, vs, vs && t.outcome === 'win' ? 1 : 0, vs && t.outcome === 'loss' ? 1 : 0, vs && t.outcome === 'draw' ? 1 : 0, ranked ? 1 : 0, delta, points, p.userId, gameMode);
            }
            out.set(p.userId, { points, ratingDelta: delta, personalBest: pb, previousBest: old ?? null });
          }
        });
        return out;
      });
    },
    // ---- 조회 ----
    history(user, limit = 20, before = 1e15) {
      const rows = q(`SELECT m.id, m.mode, m.game_mode AS gameMode, m.origin, m.map_id AS mapId, m.status, m.official, m.started_at AS at, p.team, p.role, p.points, p.rating_delta AS ratingDelta, p.personal_best AS personalBest, t.finished, t.time, t.outcome, t.checkpoints, r.top_speed AS top, r.avg_speed AS avg, r.crashes
        FROM match_players p JOIN matches m ON m.id = p.match_id JOIN match_teams t ON t.match_id = m.id AND t.team = p.team JOIN match_results r ON r.match_id = m.id AND r.team = p.team WHERE p.user_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`).all(user, before, limit);
      for (const r of rows) r.players = q('SELECT u.id, u.nickname, u.avatar, p.team, p.role FROM match_players p JOIN users u ON u.id = p.user_id WHERE p.match_id = ? ORDER BY p.team').all(r.id);
      return rows;
    },
    stats(user, gameMode = 'TRIO') {
      return {
        total: q('SELECT * FROM user_statistics WHERE user_id = ? AND game_mode = ?').get(user, gameMode),
        maps: q(`SELECT m.map_id AS mapId, COUNT(*) AS plays, SUM(t.finished) AS finishes, MIN(CASE WHEN t.finished THEN t.time END) AS best, AVG(CASE WHEN t.finished THEN t.time END) AS average
          FROM match_players p JOIN matches m ON m.id = p.match_id JOIN match_teams t ON t.match_id = m.id AND t.team = p.team WHERE p.user_id = ? AND m.game_mode = ? AND m.official = 1 GROUP BY m.map_id`).all(user, gameMode),
      };
    },
    timeAttack: (map, rev, limit = 50, only = null, gameMode = 'TRIO') => q(`SELECT u.id, u.nickname, u.avatar, r.best_time AS time, r.role, r.match_id AS matchId, r.team, r.achieved_at AS at FROM map_records r JOIN users u ON u.id = r.user_id
      WHERE r.game_mode = ? AND r.map_id = ? AND r.map_rev = ? AND u.is_guest = 0 ${only ? 'AND (u.id = ? OR u.id IN (SELECT friend_id FROM friends WHERE user_id = ?))' : ''} ORDER BY r.best_time, r.achieved_at LIMIT ?`).all(...[gameMode, map, rev, ...(only ? [only, only] : []), limit]),
    ratingBoard: (limit = 50, gameMode = 'TRIO') => q('SELECT u.id, u.nickname, u.avatar, s.rating, s.ranked, s.wins, s.losses FROM user_statistics s JOIN users u ON u.id = s.user_id WHERE u.is_guest = 0 AND s.game_mode = ? AND s.ranked > 0 ORDER BY s.rating DESC, s.ranked DESC LIMIT ?').all(gameMode, limit),
    pointsBoard: (limit = 50, gameMode = 'TRIO') => q('SELECT u.id, u.nickname, u.avatar, s.points, s.matches, s.finishes FROM user_statistics s JOIN users u ON u.id = s.user_id WHERE u.is_guest = 0 AND s.game_mode = ? AND s.points > 0 ORDER BY s.points DESC, s.matches LIMIT ?').all(gameMode, limit),
    replay(match, team) { const r = q('SELECT t.replay, t.time, t.team, t.vehicle, m.map_id AS mapId, m.map_version AS mapVersion, m.plan, r.splits FROM match_teams t JOIN matches m ON m.id = t.match_id JOIN match_results r ON r.match_id = t.match_id AND r.team = t.team WHERE t.match_id = ? AND t.team = ?').get(match, team); if (r) { const plan = JSON.parse(r.plan ?? 'null'); r.missions = plan?.missions ?? null; r.hazards = plan?.hazards ?? []; r.items = plan?.items ?? []; delete r.plan; } return r && { ...r, splits: JSON.parse(r.splits), replay: unpack(r.replay) }; },
    events: match => q('SELECT team, t, type FROM match_events WHERE match_id = ? ORDER BY t').all(match),
    played: (match, user) => !!q('SELECT 1 FROM match_players WHERE match_id = ? AND user_id = ?').get(match, user),
    isRecord: (match, team) => !!q('SELECT 1 FROM map_records WHERE match_id = ? AND team = ?').get(match, team),
    /** 팀원 중 가장 빠른 개인 최고 기록의 주행 (고스트) */
    ghost(users, map, rev, gameMode = 'TRIO') { const r = q(`SELECT match_id, team FROM map_records WHERE game_mode = ? AND map_id = ? AND map_rev = ? AND user_id IN (${users.map(Number).join(',') || 0}) ORDER BY best_time LIMIT 1`).get(gameMode, map, rev); return r ? this.replay(r.match_id, r.team) : null; },
  };
}
