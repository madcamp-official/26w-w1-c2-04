// HTTP API와 WebSocket. 끊기면 스스로 다시 붙고, 서버가 지금 상태를 돌려준다.
import { S } from './ui.js';

export async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? '서버에서 문제가 생겼어요.'); return d;
}
export const net = { on: {}, rtt: null, status: () => {} };
let ws = null, tries = 0, timer = null, stopped = false;
export const send = o => { if (ws?.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };
export async function connect() {
  clearTimeout(timer); stopped = false;
  try { const me = await api('/api/me'); S.user = me.user; S.lan = me.lan; } catch { return retry(); }
  const w = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  w.onmessage = e => { if (w !== ws) return; const d = JSON.parse(e.data); if (d.t === 'hello') { tries = 0; S.online = true; net.status(true); } if (d.t === 'pong') { net.rtt = Math.round(performance.now() - d.c); return; } if (d.t === 'replaced') stopped = true; net.on[d.t]?.(d); };
  w.onclose = () => { if (w !== ws) return; ws = null; S.online = false; if (!stopped) { net.status(false); retry(); } };
}
function retry() { S.online = false; net.status(false); timer = setTimeout(connect, Math.min(5000, 400 * 2 ** tries++)); }
/** 로그인처럼 사용자가 바뀌면 새 세션으로 다시 연결한다 */
export function reconnect() { const old = ws; ws = null; old?.close(); return connect(); }
setInterval(() => send({ t: 'ping', c: performance.now(), rtt: net.rtt ?? undefined }), 3000);
