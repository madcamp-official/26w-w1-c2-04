// 팀 음성 채팅 (WebRTC). 마이크를 켠 팀원끼리만 직접 연결한다. 서버는 연결 정보를 같은 팀에게만 전달하고 소리는 거치지 않는다.
import { S, toast, settings } from './ui.js';
import { send } from './net.js';

const peers = new Map(); // 팀원 id → { pc, audio, making, polite, level }
let stream = null, raw = null, micGain = null, asking = false, ctx = null, notify = () => {};
export const onVoice = fn => { notify = fn; };
export const micOn = () => !!stream;
const me = () => S.room?.members.find(m => m.id === S.user.id);
const mates = () => { const m = me(); return m ? S.room.members.filter(x => x.id !== m.id && x.team === m.team && x.voice && x.online) : []; };

export async function toggleMic() {
  if (stream) return stopMic();
  if (asking) return;
  if (!navigator.mediaDevices?.getUserMedia) return toast('음성 채팅은 https 주소나 localhost에서만 쓸 수 있어요.', 3500);
  asking = true;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { toast(e.name === 'NotAllowedError' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창에서 허용해 주세요.' : '마이크를 찾지 못했어요.', 3500); }
  asking = false;
  if (!stream) return;
  if (!S.room) return stopMic();
  // 마이크 크기를 조절할 수 있게 증폭기를 거친 소리를 보낸다
  ctx ??= new AudioContext(); ctx.resume(); raw = stream; micGain = ctx.createGain(); setVoice(); const out = ctx.createMediaStreamDestination(); ctx.createMediaStreamSource(raw).connect(micGain); micGain.connect(out); stream = out.stream;
  send({ t: 'voice', on: true }); toast('마이크를 켰어요. 같은 팀에게만 들려요.'); syncVoice();
}
export function stopMic() {
  for (const s of [raw, stream]) s?.getTracks().forEach(t => t.stop()); raw = stream = null; micGain?.disconnect(); micGain = null; for (const id of [...peers.keys()]) drop(id);
  if (S.room) send({ t: 'voice', on: false }); notify();
}
/** 설정의 음성 크기와 마이크 크기를 지금 연결에 반영한다 */
export function setVoice() { for (const p of peers.values()) p.audio.volume = settings.voice; if (micGain) micGain.gain.value = settings.mic * 1.6; }
function drop(id) { const p = peers.get(id); if (!p) return; peers.delete(id); p.pc.close(); p.audio.srcObject = null; p.source?.disconnect(); }

/** 방 정보가 바뀔 때마다 부른다. 연결할 사람과 끊을 사람을 맞춘다 */
export function syncVoice() {
  if (!S.room && stream) return stopMic();
  const want = stream ? mates() : [], ids = new Set(want.map(m => m.id));
  for (const id of [...peers.keys()]) if (!ids.has(id)) drop(id);
  for (const m of want) if (!peers.has(m.id)) open(m.id);
  // 재접속하면 서버는 꺼진 것으로 안다. 마이크가 살아 있으면 다시 알린다
  if (stream && me() && !me().voice && !syncVoice.sent) { syncVoice.sent = true; send({ t: 'voice', on: true }); } if (me()?.voice) syncVoice.sent = false;
  notify();
}
function open(id) {
  const pc = new RTCPeerConnection({ iceServers: S.ice ?? [] }), p = { pc, audio: new Audio(), making: false, polite: S.user.id > id, ignore: false, level: null, source: null };
  peers.set(id, p); p.audio.autoplay = true; p.audio.volume = settings.voice;
  for (const t of stream.getTracks()) pc.addTrack(t, stream);
  pc.onicecandidate = e => e.candidate && send({ t: 'rtc', to: id, data: { candidate: e.candidate } });
  pc.onnegotiationneeded = async () => { try { p.making = true; await pc.setLocalDescription(); send({ t: 'rtc', to: id, data: { sdp: pc.localDescription } }); } catch (e) { console.warn('음성 연결', e); } finally { p.making = false; } };
  pc.ontrack = e => { const s = e.streams[0] ?? new MediaStream([e.track]); p.audio.srcObject = s; p.audio.play().catch(() => {}); const a = ctx.createAnalyser(); a.fftSize = 256; p.source = ctx.createMediaStreamSource(s); p.source.connect(a); p.level = [a, new Uint8Array(a.fftSize)]; notify(); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce(); notify(); };
  return p;
}
export async function onRtc({ from, data }) {
  if (!stream) return; const p = peers.get(from) ?? open(from), { pc } = p;
  try {
    if (data.sdp) {
      const clash = data.sdp.type === 'offer' && (p.making || pc.signalingState !== 'stable'); p.ignore = !p.polite && clash; if (p.ignore) return;
      await pc.setRemoteDescription(data.sdp); if (data.sdp.type === 'offer') { await pc.setLocalDescription(); send({ t: 'rtc', to: from, data: { sdp: pc.localDescription } }); }
    } else if (data.candidate) await pc.addIceCandidate(data.candidate).catch(e => { if (!p.ignore) throw e; });
  } catch (e) { console.warn('음성 연결', e); }
}
/** 팀원 한 명의 음성 상태: off 꺼짐, wait 연결 중, on 연결됨, talk 말하는 중 */
export function voiceState(m) {
  if (!m.voice || !m.online) return 'off'; if (m.id === S.user.id) return 'on';
  const p = peers.get(m.id); if (!stream) return 'heard'; if (p?.pc.connectionState !== 'connected') return 'wait';
  if (p.level) { const [a, b] = p.level; a.getByteTimeDomainData(b); let k = 0; for (const v of b) k = Math.max(k, Math.abs(v - 128)); if (k > 9) return 'talk'; } return 'on';
}
export const VOICE = { off: '마이크 꺼짐', heard: '마이크 켜짐 · 내 마이크를 켜면 연결', wait: '음성 연결 중', on: '음성 연결됨', talk: '말하는 중' };
