import { describe, it as test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { boot, Client } from './client.js';

// 테스트마다 서버를 따로 띄우므로 동시에 돌려도 서로 영향이 없다
describe('계정', { concurrency: true }, () => {
test('계정: 게스트 → 가입 시 전적 유지, 로그인, 로그아웃, 세션', async t => {
  const app = await boot(); t.after(() => app.close());
  const a = new Client(app), g = (await a.api('/api/me')).user;
  assert.ok(g.guest && /^게스트\d{4}$/.test(g.nickname)); assert.equal((await a.api('/api/me')).user.id, g.id);
  assert.equal((await a.api('/api/register', { login: 'ab', password: 'longenough', nickname: '가람' })).status, 400);
  assert.equal((await a.api('/api/register', { login: 'garam', password: 'short', nickname: '가람' })).status, 400);
  const r = await a.api('/api/register', { login: 'garam', password: 'longenough', nickname: '가람' });
  assert.equal(r.user.id, g.id); assert.ok(!r.user.guest);
  const row = await app.db.byLogin('GARAM'); assert.ok(!row.pass.includes('longenough'));
  const b = new Client(app); await b.api('/api/me');
  assert.equal((await b.api('/api/register', { login: 'Garam', password: 'longenough', nickname: '다른' })).status, 409);
  assert.equal((await b.api('/api/register', { login: 'other', password: 'longenough', nickname: '가람' })).status, 409);
  assert.equal((await b.api('/api/login', { login: 'garam', password: 'wrongwrong' })).status, 401);
  assert.equal((await b.api('/api/login', { login: 'garam', password: 'longenough' })).user.id, g.id);
  assert.equal((await b.api('/api/profile', { nickname: '가람이', avatar: 3 })).user.avatar, 3);
  const old = b.cookie; await b.api('/api/logout', {}); const c = new Client(app); c.cookie = old; assert.notEqual((await c.api('/api/me')).user.id, g.id);
});
test('친구 추가와 친구 랭킹, 게스트는 제한', async t => {
  const app = await boot(); t.after(() => app.close()); const a = new Client(app), b = new Client(app);
  for (const [c, n] of [[a, '하나'], [b, '두리']]) { await c.api('/api/me'); await c.api('/api/register', { login: n === '하나' ? 'hana1' : 'duri1', password: 'longenough', nickname: n }); }
  assert.equal((await a.api('/api/friends', { nickname: '두리' })).friends[0].nickname, '두리'); assert.equal((await a.api('/api/friends', { nickname: '없음' })).status, 404);
  assert.equal((await a.api('/api/friends', { nickname: '두리', remove: true })).friends.length, 0);
  const g = new Client(app); await g.api('/api/me'); assert.equal((await g.api('/api/friends', { nickname: '두리' })).status, 403);
});
test('보안: 다른 출처, 경로 탈출, 세션 없는 소켓, 시도 횟수 제한', async t => {
  const app = await boot(); t.after(() => app.close()); const a = new Client(app); await a.api('/api/me');
  assert.equal((await a.api('/api/profile', { nickname: '해커' }, { origin: 'http://evil.example' })).status, 403);
  for (const p of ['/..%2fpackage.json', '/shared/..%2f..%2fpackage.json', '/%2e%2e/data/game.db']) assert.equal((await fetch(a.base + p)).status, 404, p);
  const fails = h => new Promise(r => { const w = new WebSocket(a.base.replace('http', 'ws'), { headers: h }); w.on('error', () => r(true)); w.on('open', () => { w.close(); r(false); }); });
  assert.ok(await fails({})); assert.ok(await fails({ cookie: a.cookie, origin: 'http://evil.example' })); assert.ok(!(await fails({ cookie: a.cookie, origin: a.base })));
  let last; for (let i = 0; i < 17; i++) last = await a.api('/api/login', { login: 'nobody', password: 'xxxxxxxx' }); assert.equal(last.status, 429);
});
test('터널 뒤: 접속자별 횟수 제한, 보안 쿠키, 캐시, 내부 주소 숨김', async t => {
  const { startServer } = await import('../server/app.js'), app = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:', quiet: true }); t.after(() => app.close());
  const base = `http://127.0.0.1:${app.port}`, login = ip => fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: '{"login":"x","password":"y"}' });
  let last; for (let i = 0; i < 16; i++) last = await login('203.0.113.1'); assert.equal(last.status, 429); assert.equal((await login('203.0.113.2')).status, 401);
  const me = await fetch(base + '/api/me', { headers: { 'x-forwarded-proto': 'https' } }); assert.match(me.headers.get('set-cookie'), /; Secure/); assert.deepEqual((await me.json()).lan, []);
  const a = await fetch(base + '/main.js'); assert.equal((await fetch(base + '/main.js', { headers: { 'if-none-match': a.headers.get('etag') } })).status, 304);
  assert.match((await fetch(base + '/fonts/Saira-700.woff2')).headers.get('cache-control'), /max-age/); const no = await fetch(base + '/fonts'); assert.equal(no.status, 404); assert.equal(no.headers.get('cache-control'), 'no-store');
});
test('배포 뒤 예전 파일이 섞이지 않게 화면 파일 주소에 버전이 붙는다', async t => {
  const app = await boot(); t.after(() => app.close()); const base = `http://127.0.0.1:${app.port}`, get = p => fetch(base + p);
  const page = await get('/'), html = await page.text(); assert.equal(page.headers.get('cache-control'), 'no-store');
  const main = /src="(\/v-[0-9a-f]{12}\/)main\.js"/.exec(html); assert.ok(main); const v = main[1];
  assert.ok(!/(href|src)="(?!data:|\/v-)/.test(html), '버전 없는 주소가 없어야 한다');
  for (const p of ['main.js', 'style.css', 'shared/track.js', 'vendor/three/three.module.js', 'vendor/jsm/loaders/GLTFLoader.js', 'assets/sky/kaist.hdr']) { assert.ok(html.includes(v)); const r = await get(v + p); assert.equal(r.status, 200, p); assert.match(r.headers.get('cache-control'), /immutable/); await r.arrayBuffer(); }
  const old = await get('/v-000000000000/main.js'); assert.equal(old.status, 200); assert.equal(old.headers.get('cache-control'), 'no-store'); await old.arrayBuffer();
  assert.equal((await get(v + '../server/db.js')).status, 404); assert.equal((await get(v + '..%2f..%2fserver%2fdb.js')).status, 404);
});
});
