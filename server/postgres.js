import { Pool, types } from 'pg';
import { readFile } from 'node:fs/promises';
import { AsyncLocalStorage } from 'node:async_hooks';
import { gzip, gunzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import { ALL_ROLES } from '../shared/modes.js';
export const MIGRATIONS = ['001-postgres.sql', '002-game-mode.sql', '003-solo.sql', '004-plan.sql', '005-vehicle.sql'];
types.setTypeParser(20, v => { const n=Number(v); if (!Number.isSafeInteger(n)) throw new Error('Integer exceeds JSON safe range'); return n; });
const zip = promisify(gzip);
const pack = async v => zip(JSON.stringify(v));
export const unpack = b => b ? JSON.parse(gunzipSync(b)) : null;
const ROLES = new Set(ALL_ROLES);
export async function openPostgres(connectionString, { schema = 'public' } = {}) {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('Invalid schema');
  const pool = new Pool({ connectionString, max: Math.max(2, Number(process.env.DB_POOL_MAX)||10), connectionTimeoutMillis:5000, idleTimeoutMillis:30000, options:`-c timezone=UTC -c search_path=${schema},public -c statement_timeout=15000` });
  pool.on('error', error => console.error('[postgres pool]', error.message));
  let owner;
  try {
    owner = await pool.connect();
    const lock = await owner.query('SELECT pg_try_advisory_lock(hashtext(current_schema()), 72134902) AS locked');
    if (!lock.rows[0].locked) throw new Error('Another game server owns this database schema');
    for (const f of MIGRATIONS) await owner.query(await readFile(new URL(`../migrations/${f}`,import.meta.url),'utf8'));
    await owner.query("UPDATE matches SET status='aborted',official=0,ended_at=$1 WHERE status='playing'",[Date.now()]);
    await owner.query("UPDATE rooms SET state='CLOSED',closed_at=$1 WHERE closed_at IS NULL",[Date.now()]);
  } catch(e) { owner?.release(); await pool.end(); throw e; }

  const scope = new AsyncLocalStorage(), now = () => Date.now();
  const tx = async fn => {
    if (scope.getStore()) return fn();
    const client = await pool.connect();
    try { await client.query('BEGIN'); const result = await scope.run(client,fn); await client.query('COMMIT'); return result; }
    catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  };
  const q = sql => {
    let index=0;
    const text=sql.replace(/ AS ([a-z]+[A-Z][a-zA-Z]*)/g,' AS "$1"').replace(/\?/g,()=>`$${++index}`);
    const run = async (...params) => {
      const values=await Promise.all(params.map(v=>v instanceof Promise?v:typeof v==='boolean'?Number(v):v));
      const insertId=/^INSERT INTO (users|rooms|matches) \(/.test(text);
      const result=await (scope.getStore()||pool).query(text+(insertId?' RETURNING id':''),values);
      return { rows:result.rows,changes:result.rowCount,lastInsertRowid:result.rows[0]?.id };
    };
    return { run, get:async (...p)=>(await run(...p)).rows[0], all:async (...p)=>(await run(...p)).rows };
  };
  return {
    raw: pool, tx, close: async () => { await owner.query('SELECT pg_advisory_unlock(hashtext(current_schema()),72134902)'); owner.release(); await pool.end(); },
    // ---- 사용자 ----
    async createGuest(nickname, avatar) { return tx(async () => { const r = (await q('INSERT INTO users (nickname, avatar, is_guest, created_at) VALUES (?, ?, 1, ?)').run(nickname, avatar, now())); (await q('INSERT INTO user_statistics (user_id) VALUES (?)').run(r.lastInsertRowid)); return this.user(Number(r.lastInsertRowid)); }); },
    user: async id => (await q('SELECT id, login, nickname, avatar, is_guest AS guest, created_at FROM users WHERE id = ?').get(id)),
    byLogin: async login => (await q('SELECT * FROM users WHERE lower(login COLLATE "C") = lower(? COLLATE "C")').get(login)),
    byNickname: async n => (await q('SELECT id, nickname, avatar FROM users WHERE lower(nickname COLLATE "C") = lower(? COLLATE "C") AND is_guest = 0').get(n)),
    /** 게스트 행을 그대로 계정으로 바꾼다. 게스트로 쌓은 전적이 이어진다 */
    upgrade: async (id, login, pass, nickname) => (await q('UPDATE users SET login = ?, pass = ?, nickname = ?, is_guest = 0 WHERE id = ? AND is_guest = 1').run(login, pass, nickname, id)).changes === 1,
    setProfile: async (id, nickname, avatar) => (await q('UPDATE users SET nickname = ?, avatar = ? WHERE id = ?').run(nickname, avatar, id)),
    // ---- 세션 ----
    addSession: async (hash, user, exp) => (await q('INSERT INTO sessions VALUES (?, ?, ?)').run(hash, user, exp)),
    session: async hash => (await q('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash, now()))?.user_id,
    dropSession: async hash => (await q('DELETE FROM sessions WHERE token_hash = ?').run(hash)),
    prune: async () => (await q('DELETE FROM sessions WHERE expires_at <= ?').run(now())),
    // ---- 친구 ----
    follow: async (a, b) => (await q('INSERT INTO friends VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(a, b, now())),
    unfollow: async (a, b) => (await q('DELETE FROM friends WHERE user_id = ? AND friend_id = ?').run(a, b)),
    friends: async id => (await q('SELECT u.id, u.nickname, u.avatar, s.rating, (SELECT SUM(a.points) FROM user_statistics a WHERE a.user_id = u.id) AS points FROM friends f JOIN users u ON u.id = f.friend_id JOIN user_statistics s ON s.user_id = u.id AND s.game_mode = \'TRIO\' WHERE f.user_id = ? ORDER BY u.nickname').all(id)),
    // ---- 방 ----
    async saveRoom(r) { return Number((await q('INSERT INTO rooms (code, mode, game_mode, origin, visibility, map_id, time_limit, host_id, state, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(r.code, r.mode, r.gameMode ?? 'TRIO', r.origin, r.visibility, r.mapId, r.timeLimit, r.hostId, r.state, now())).lastInsertRowid); },
    updateRoom: async r => (await q('UPDATE rooms SET mode = ?, game_mode = ?, origin = ?, visibility = ?, map_id = ?, time_limit = ?, host_id = ?, state = ? WHERE id = ?').run(r.mode, r.gameMode ?? 'TRIO', r.origin, r.visibility, r.mapId, r.timeLimit, r.hostId, r.state, r.id)),
    closeRoom: async id => (await q("UPDATE rooms SET state = 'CLOSED', closed_at = ? WHERE id = ?").run(now(), id)),
    saveMember: async (room, user, team, role) => (await q('INSERT INTO room_members (room_id, user_id, team, role, joined_at) VALUES (?,?,?,?,?) ON CONFLICT (room_id,user_id) DO UPDATE SET team = excluded.team, role = excluded.role, left_at = NULL').run(room, user, team, role, now())),
    dropMember: async (room, user) => (await q('UPDATE room_members SET left_at = ? WHERE room_id = ? AND user_id = ?').run(now(), room, user)),
    // ---- 경기 ----
    startMatch: async m => Number((await q("INSERT INTO matches (room_id, mode, game_mode, origin, map_id, map_version, time_limit, plan, status, started_at) VALUES (?,?,?,?,?,?,?,?,'playing',?)").run(m.roomId, m.mode, m.gameMode ?? 'TRIO', m.origin, m.mapId, m.mapVersion, m.timeLimit, m.plan ? JSON.stringify(m.plan) : null, now())).lastInsertRowid),
    abortMatch: async id => (await q("UPDATE matches SET status = 'aborted', official = 0, ended_at = ? WHERE id = ?").run(now(), id)),
    /** 결과 전체를 한 트랜잭션으로 저장하고, 선수별 점수 변화를 돌려준다 */
    async finishMatch({ id, gameMode = 'TRIO', official, ranked, mapId, mapRev, teams }) {
      return tx(async () => {
        const match = await q('SELECT id,status FROM matches WHERE id = ? FOR UPDATE').get(id);
        if (!match) throw new Error('Match does not exist');
        const receipt = await q('SELECT gains FROM result_receipts WHERE match_id = ?').get(id);
        if (receipt) return new Map(JSON.parse(receipt.gains));
        if (match.status !== 'playing') throw new Error('Match is not writable');
        const userIds = [...new Set(teams.flatMap(t => t.players.map(p => p.userId)))].sort((a,b)=>a-b);
        for (const userId of userIds) { await q('INSERT INTO user_statistics (user_id, game_mode) VALUES (?, ?) ON CONFLICT DO NOTHING').run(userId, gameMode); await q('SELECT user_id FROM user_statistics WHERE user_id = ? AND game_mode = ? FOR UPDATE').get(userId, gameMode); }
        (await q("UPDATE matches SET status = 'finished', official = ?, ended_at = ? WHERE id = ?").run(official ? 1 : 0, now(), id));
        const out = new Map();
        for (const t of teams) {
          (await q('INSERT INTO match_teams (match_id, team, finished, time, checkpoints, progress, rank, outcome, replay, vehicle) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, t.team, t.finished ? 1 : 0, t.time, t.checkpoints, t.progress, t.rank, t.outcome, pack(t.replay), t.vehicle ?? null));
          const s = t.stats;
          (await q('INSERT INTO match_results (match_id, team, top_speed, avg_speed, crashes, off_count, off_time, shortcuts, respawns, grinds, misses, splits, drifts, boosts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, t.team, s.top, s.avg, s.crash, s.offCount, s.off, s.shortcuts, s.respawn + s.reset, 0, s.miss, JSON.stringify(t.splits), s.drift, s.boost));
          for (const e of t.events) (await q('INSERT INTO match_events VALUES (?,?,?,?)').run(id, t.team, e[0], e[1]));
        }
        const rating = async u => (await q('SELECT rating FROM user_statistics WHERE user_id = ? AND game_mode = ?').get(u, gameMode)).rating;
        const avg = [];
        for (const t of teams) { let sum = 0; for (const p of t.players) sum += await rating(p.userId); avg.push(sum / Math.max(1, t.players.length)); }
        for (const [i, t] of teams.entries()) {
          const expect = ranked ? 1 / (1 + 10 ** ((avg[1 - i] - avg[i]) / 400)) : 0, score = { win: 1, draw: 0.5 }[t.outcome] ?? 0;
          const delta = ranked ? Math.round(32 * (score - expect)) : 0;
          for (const p of t.players) {
            const points = official ? t.points : 0, clean = official && t.finished && !t.covered;
            const old = (await q('SELECT best_time FROM map_records WHERE user_id = ? AND game_mode = ? AND map_id = ? AND map_rev = ?').get(p.userId, gameMode, mapId, mapRev))?.best_time, pb = clean && (old === undefined || t.time < old);
            if (pb) (await q('INSERT INTO map_records (user_id, game_mode, map_id, map_rev, best_time, match_id, team, role, achieved_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (user_id,game_mode,map_id,map_rev) DO UPDATE SET best_time = excluded.best_time, match_id = excluded.match_id, team = excluded.team, role = excluded.role, achieved_at = excluded.achieved_at').run(p.userId, gameMode, mapId, mapRev, t.time, id, t.team, p.role, now()));
            (await q('INSERT INTO match_players VALUES (?,?,?,?,?,?,?,?,?)').run(id, p.userId, t.team, p.role, points, delta, pb ? 1 : 0, p.inputs, pack(p.log)));
            if (official) {
              const vs = teams.length > 1 ? 1 : 0, role = ROLES.has(p.role) ? p.role : 'nav';
              await q(`UPDATE user_statistics SET matches = matches + 1, finishes = finishes + ?, versus = versus + ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, ranked = ranked + ?, rating = GREATEST(0, rating + ?), points = points + ?, ${role} = ${role} + 1 WHERE user_id = ? AND game_mode = ?`)
                .run(t.finished ? 1 : 0, vs, vs && t.outcome === 'win' ? 1 : 0, vs && t.outcome === 'loss' ? 1 : 0, vs && t.outcome === 'draw' ? 1 : 0, ranked ? 1 : 0, delta, points, p.userId, gameMode);
            }
            out.set(p.userId, { points, ratingDelta: delta, personalBest: pb, previousBest: old ?? null });
          }
        }
        await q('INSERT INTO result_receipts VALUES (?,?)').run(id, JSON.stringify([...out]));
        return out;
      });
    },
    // ---- 조회 ----
    async history(user, limit = 20, before = 1e15) {
      const rows = (await q(`SELECT m.id, m.mode, m.game_mode AS gameMode, m.origin, m.map_id AS mapId, m.status, m.official, m.started_at AS at, p.team, p.role, p.points, p.rating_delta AS ratingDelta, p.personal_best AS personalBest, t.finished, t.time, t.outcome, t.checkpoints, r.top_speed AS top, r.avg_speed AS avg, r.crashes
        FROM match_players p JOIN matches m ON m.id = p.match_id JOIN match_teams t ON t.match_id = m.id AND t.team = p.team JOIN match_results r ON r.match_id = m.id AND r.team = p.team WHERE p.user_id = ? AND m.id < ?::bigint ORDER BY m.id DESC LIMIT ?`).all(user, before, limit));
      if (rows.length) {
        const players = await q(`SELECT p.match_id, u.id, u.nickname, u.avatar, p.team, p.role FROM match_players p JOIN users u ON u.id=p.user_id WHERE p.match_id IN (${rows.map(()=>'?').join(',')}) ORDER BY p.team`).all(...rows.map(r=>r.id));
        for (const row of rows) row.players=players.filter(p=>p.match_id===row.id).map(({match_id,...player})=>player);
      }
      return rows;
    },
    async stats(user, gameMode = 'TRIO') {
      return {
        total: (await q('SELECT * FROM user_statistics WHERE user_id = ? AND game_mode = ?').get(user, gameMode)),
        maps: (await q(`SELECT m.map_id AS mapId, COUNT(*) AS plays, SUM(t.finished) AS finishes, MIN(CASE WHEN t.finished = 1 THEN t.time END) AS best, AVG(CASE WHEN t.finished = 1 THEN t.time END) AS average
          FROM match_players p JOIN matches m ON m.id = p.match_id JOIN match_teams t ON t.match_id = m.id AND t.team = p.team WHERE p.user_id = ? AND m.game_mode = ? AND m.official = 1 GROUP BY m.map_id`).all(user, gameMode)),
      };
    },
    timeAttack: async (map, rev, limit = 50, only = null, gameMode = 'TRIO') => (await q(`SELECT u.id, u.nickname, u.avatar, r.best_time AS time, r.role, r.match_id AS matchId, r.team, r.achieved_at AS at FROM map_records r JOIN users u ON u.id = r.user_id
      WHERE r.game_mode = ? AND r.map_id = ? AND r.map_rev = ? AND u.is_guest = 0 ${only ? 'AND (u.id = ? OR u.id IN (SELECT friend_id FROM friends WHERE user_id = ?))' : ''} ORDER BY r.best_time, r.achieved_at LIMIT ?`).all(...[gameMode, map, rev, ...(only ? [only, only] : []), limit])),
    ratingBoard: async (limit = 50, gameMode = 'TRIO') => (await q('SELECT u.id, u.nickname, u.avatar, s.rating, s.ranked, s.wins, s.losses FROM user_statistics s JOIN users u ON u.id = s.user_id WHERE u.is_guest = 0 AND s.game_mode = ? AND s.ranked > 0 ORDER BY s.rating DESC, s.ranked DESC LIMIT ?').all(gameMode, limit)),
    pointsBoard: async (limit = 50, gameMode = 'TRIO') => (await q('SELECT u.id, u.nickname, u.avatar, s.points, s.matches, s.finishes FROM user_statistics s JOIN users u ON u.id = s.user_id WHERE u.is_guest = 0 AND s.game_mode = ? AND s.points > 0 ORDER BY s.points DESC, s.matches LIMIT ?').all(gameMode, limit)),
    async replay(match, team) { const r = (await q('SELECT t.replay, t.time, t.team, t.vehicle, m.map_id AS mapId, m.map_version AS mapVersion, m.plan, r.splits FROM match_teams t JOIN matches m ON m.id = t.match_id JOIN match_results r ON r.match_id = t.match_id AND r.team = t.team WHERE t.match_id = ? AND t.team = ?').get(match, team)); if (r) { const plan = JSON.parse(r.plan ?? 'null'); r.missions = plan?.missions ?? null; r.hazards = plan?.hazards ?? []; r.items = plan?.items ?? []; delete r.plan; } return r && { ...r, splits: JSON.parse(r.splits), replay: unpack(r.replay) }; },
    events: async match => (await q('SELECT team, t, type FROM match_events WHERE match_id = ? ORDER BY t').all(match)),
    played: async (match, user) => !!(await q('SELECT 1 FROM match_players WHERE match_id = ? AND user_id = ?').get(match, user)),
    isRecord: async (match, team) => !!(await q('SELECT 1 FROM map_records WHERE match_id = ? AND team = ?').get(match, team)),
    /** 팀원 중 가장 빠른 개인 최고 기록의 주행 (고스트) */
    async ghost(users, map, rev, gameMode = 'TRIO') { const r = (await q(`SELECT match_id, team FROM map_records WHERE game_mode = ? AND map_id = ? AND map_rev = ? AND user_id IN (${users.map(() => '?').join(',') || 'NULL'}) ORDER BY best_time LIMIT 1`).get(gameMode, map, rev, ...users)); return r ? await this.replay(r.match_id, r.team) : null; },
  };
}
