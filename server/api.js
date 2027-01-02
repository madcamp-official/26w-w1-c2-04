// HTTP API. 모두 JSON이며, 바꾸는 요청은 같은 출처의 POST만 받는다.
import { MAPS } from '../shared/maps/index.js';
import { UserError } from './auth.js';
import { GAME_MODES } from '../shared/modes.js';

const gm = url => { const m = url.searchParams.get('gameMode') ?? 'TRIO'; if (!Object.hasOwn(GAME_MODES, m)) throw new UserError('없는 게임 모드예요.'); return m; };

const readBody = req => new Promise((ok, no) => {
  let n = 0; const parts = [];
  req.on('data', c => { if ((n += c.length) > 4096) { no(new UserError('요청이 너무 커요.', 413)); req.destroy(); } else parts.push(c); });
  req.on('end', () => { try { const v = parts.length ? JSON.parse(Buffer.concat(parts)) : {}; ok(v && typeof v === 'object' ? v : {}); } catch { no(new UserError('잘못된 요청이에요.')); } }); req.on('error', no);
});
export const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };
const pub = u => u && { id: u.id, nickname: u.nickname, avatar: u.avatar, guest: !!u.guest, login: u.login ?? null };

export function createApi({ db, auth, rooms, queue, metrics, lan, onProfile }) {
  const routes = {
    'GET /api/me': async ({ user }) => ({ user: pub(user), lan: lan() }),
    'POST /api/register': async ({ req, res, user, body, ip }) => { const u = await auth.register(req, res, user, body, ip); onProfile(u); return { user: pub(u) }; },
    'POST /api/login': async ({ req, res, body, ip }) => ({ user: pub(await auth.login(req, res, body, ip)) }),
    'POST /api/logout': async ({ req, res }) => { await auth.logout(req, res); return { ok: true }; },
    'POST /api/profile': async ({ user, body }) => { const u = await auth.profile(user, body); onProfile(u); return { user: pub(u) }; },
    'GET /api/rooms': async () => ({ rooms: rooms.publicRooms() }),
    'GET /api/history': async ({ user, url }) => ({ matches: await db.history(user.id, 20, Number(url.searchParams.get('before')) || undefined) }),
    'GET /api/stats': async ({ user, url }) => ({ user: pub(user), gameMode: gm(url), ...(await db.stats(user.id, gm(url))) }),
    'GET /api/friends': async ({ user }) => ({ friends: await db.friends(user.id) }),
    'POST /api/friends': async ({ user, body }) => {
      if (user.guest) throw new UserError('친구 목록은 계정을 만들면 쓸 수 있어요.', 403);
      const f = await db.byNickname(String(body.nickname ?? '').trim()); if (!f) throw new UserError('그런 닉네임의 계정이 없어요.', 404); if (f.id === user.id) throw new UserError('자기 자신은 추가할 수 없어요.');
      await (body.remove ? db.unfollow(user.id, f.id) : db.follow(user.id, f.id)); return { friends: await db.friends(user.id) };
    },
    'GET /api/ranking': async ({ user, url }) => {
      const kind = url.searchParams.get('kind');
      if (kind === 'rating') return { rows: await db.ratingBoard(50, gm(url)) }; if (kind === 'points') return { rows: await db.pointsBoard(50, gm(url)) };
      const map = MAPS.find(m => m.mapId === url.searchParams.get('map')) ?? MAPS[0];
      return { map: map.mapId, rows: await db.timeAttack(map.mapId, map.version, 50, kind === 'friends' ? user.id : null, gm(url)) };
    },
    'GET /api/replay': async ({ user, url }) => {
      const id = Number(url.searchParams.get('match')), team = Number(url.searchParams.get('team'));
      if (!await db.played(id, user.id) && !await db.isRecord(id, team)) throw new UserError('볼 수 없는 리플레이예요.', 403);
      const r = await db.replay(id, team); if (!r) throw new UserError('리플레이가 없어요.', 404); return { ...r, events: (await db.events(id)).filter(e => e.team === team) };
    },
    'GET /api/metrics': async () => ({ ...metrics(), queue: queue.sizes() }),
  };
  return async (req, res, url, ip) => {
    const send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
    try {
      const fn = Object.hasOwn(routes, `${req.method} ${url.pathname}`) && routes[`${req.method} ${url.pathname}`]; if (!fn) return send(404, { error: '없는 주소예요.' });
      if (req.method === 'POST' && (!sameOrigin(req) || !/^application\/json/.test(req.headers['content-type'] ?? ''))) return send(403, { error: '허용되지 않은 요청이에요.' });
      const body = req.method === 'POST' ? await readBody(req) : {};
      const user = await auth.user(req) ?? (url.pathname === '/api/metrics' || url.pathname === '/api/login' || url.pathname === '/api/logout' ? null : await auth.guest(req, res, ip));
      send(200, await fn({ req, res, url, body, user, ip }));
    } catch (e) { if (e instanceof UserError) return send(e.status, { error: e.message }); console.error('[api]', url.pathname, e); if (!res.headersSent) send(500, { error: '서버에서 문제가 생겼어요.' }); }
  };
}
