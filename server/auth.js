// 계정과 세션. 비밀번호는 scrypt로, 세션 토큰은 SHA-256 해시로만 저장한다.
import { randomBytes, scrypt, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { promisify } from 'node:util';

const kdf = promisify(scrypt), DAY = 86400e3, SESSION = 60 * DAY, COOKIE = 'sid';
export const AVATARS = 8;
const sha = t => createHash('sha256').update(t).digest('hex');
export class UserError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

export const cleanNick = v => {
  const n = String(v ?? '').normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
  if (n.length < 2 || n.length > 12) throw new UserError('닉네임은 2~12자로 정해 주세요.');
  return n;
};
export const cleanAvatar = v => (Number.isInteger(v) && v >= 0 && v < AVATARS ? v : 0);

export function createAuth(db) {
  const tries = new Map();
  const limit = (key, max, ms) => { const now = Date.now(), t = (tries.get(key) ?? []).filter(x => x > now - ms); if (t.length >= max) throw new UserError('시도가 너무 많아요. 잠시 뒤 다시 해 주세요.', 429); t.push(now); tries.set(key, t); if (tries.size > 5000) tries.clear(); };
  const token = req => /(?:^|;\s*)sid=([\w-]{43})/.exec(req.headers.cookie ?? '')?.[1];
  const issue = async (req, res, userId) => {
    const t = randomBytes(32).toString('base64url'); await db.addSession(sha(t), userId, Date.now() + SESSION);
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('set-cookie', `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION / 1000}${secure ? '; Secure' : ''}`);
  };
  const hash = async pw => { const s = randomBytes(16); return `${s.toString('hex')}:${(await kdf(pw, s, 64)).toString('hex')}`; };
  const check = async (pw, stored) => { const [s, h] = stored.split(':'); return timingSafeEqual(Buffer.from(h, 'hex'), await kdf(pw, Buffer.from(s, 'hex'), 64)); };
  const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
  const creds = b => {
    const login = String(b.login ?? '').trim(), pw = String(b.password ?? '');
    if (!/^[A-Za-z0-9_]{4,20}$/.test(login)) throw new UserError('아이디는 영문, 숫자, 밑줄로 4~20자입니다.');
    if (pw.length < 8 || pw.length > 100) throw new UserError('비밀번호는 8자 이상이어야 합니다.');
    return [login, pw];
  };
  return {
    async user(req) { const t = token(req), id = t && await db.session(sha(t)); return id ? db.user(id) : null; },
    async guest(req, res, ip) { limit(`g${ip}`, 200, 60e3); const u = await db.createGuest(`게스트${randomInt(1000, 10000)}`, randomInt(AVATARS)); await issue(req, res, u.id); return u; },
    async register(req, res, user, body, ip) {
      limit(`r${ip}`, 20, 60e3);
      const [login, pw] = creds(body), nick = cleanNick(body.nickname ?? user.nickname);
      if (!user.guest) throw new UserError('이미 로그인되어 있어요.');
      if (await db.byLogin(login)) throw new UserError('이미 쓰고 있는 아이디예요.', 409);
      if (await db.byNickname(nick)) throw new UserError('이미 쓰고 있는 닉네임이에요.', 409);
      const h = await hash(pw);
      try { if (!(await db.upgrade(user.id, login, h, nick))) throw new UserError('이미 로그인되어 있어요.'); } catch (e) { if (e instanceof UserError) throw e; throw new UserError('이미 쓰고 있는 아이디나 닉네임이에요.', 409); }
      return db.user(user.id);
    },
    async login(req, res, body, ip) {
      limit(`l${ip}`, 15, 60e3);
      const row = await db.byLogin(String(body.login ?? '').trim()), ok = await check(String(body.password ?? '').slice(0, 100), row?.pass ?? DUMMY);
      if (!row || !ok) throw new UserError('아이디 또는 비밀번호가 맞지 않아요.', 401);
      const old = token(req); if (old) await db.dropSession(sha(old));
      await issue(req, res, row.id); return db.user(row.id);
    },
    async logout(req, res) { const t = token(req); if (t) await db.dropSession(sha(t)); res.setHeader('set-cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`); },
    async profile(user, body) {
      const nick = body.nickname === undefined ? user.nickname : cleanNick(body.nickname), other = await db.byNickname(nick);
      if (!user.guest && other && other.id !== user.id) throw new UserError('이미 쓰고 있는 닉네임이에요.', 409);
      await db.setProfile(user.id, nick, body.avatar === undefined ? user.avatar : cleanAvatar(body.avatar)); return db.user(user.id);
    },
  };
}
