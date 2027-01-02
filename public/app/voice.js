// 팀 음성 채팅 화면 쪽. 연결은 ../voice/client.js가 맡고, 여기서는 방 상태와 단추, 설정을 이어 준다.
// 직접 연결하면 팀원에게 IP 주소가 보일 수 있으므로, 듣기나 마이크를 켠 사람만 연결한다.
import { S, toast, settings, saveSettings } from './ui.js';
import { send } from './net.js';
import { VoiceClient } from '../voice/client.js';

const client = new VoiceClient(), talking = new Set();
let asking = false, told = null, hadMic = false, queued = false, notify = () => {};
export const onVoice = fn => { notify = fn; };
export const micOn = () => !!client.stream && !client.micMuted;
export const listening = () => client.wanted;
const me = () => S.room?.members.find(m => m.id === S.user?.id);
const teamRoom = () => !!S.room && S.room.mode !== 'practice' && S.room.gameMode !== 'SOLO';
export const mates = () => { const m = me(); return m && teamRoom() ? S.room.members.filter(x => x.id !== m.id && x.team === m.team) : []; };
const usable = () => globalThis.isSecureContext && !!globalThis.RTCPeerConnection && !!navigator.mediaDevices?.getUserMedia;
const HTTPS = '음성 채팅은 https 주소나 localhost에서만 쓸 수 있어요.';

/** 마이크가 켜졌는지 팀원에게 알린다. 서버가 아는 값과 다를 때만 보낸다 */
function tell() { const m = me(), on = micOn(); if (!m || !S.online || m.voice === on) { told = null; return; } if (told !== on && send({ t: 'voice', on })) told = on; }
function changed() { if (queued) return; queued = true; queueMicrotask(() => { queued = false; tell(); notify(); }); }

/** 방 정보나 접속 상태가 바뀔 때마다 부른다 */
export function syncVoice() {
  const m = me();
  client.setGameContext(m && teamRoom() ? { userId: m.id, roomCode: S.room.code, team: m.team, inRoom: true, online: !!S.online } : null);
  if (client.context && S.online && !asking) {
    if (settings.listen && !client.wanted && client.state === 'idle' && usable()) client.join();
    else if (!settings.listen && client.wanted && !client.stream) client.leave();
  }
  tell();
}
export function setListen(on) {
  if (on && !usable()) { toast(HTTPS, 3500); return false; }
  settings.listen = on; saveSettings(); syncVoice(); if (client.wanted) client.resumeAudio(); changed(); return true;
}
export function setPtt(on) { settings.ptt = on; saveSettings(); client.setPushToTalk(on); }
export async function toggleMic() {
  if (asking) return;
  if (client.stream) { hadMic = false; client.stopMicrophone(); syncVoice(); return; }
  if (!usable()) return toast(HTTPS, 3500);
  if (!client.context) return;
  asking = true;
  try {
    if (!client.wanted) client.join();
    await client.enableMicrophone();
    if (client.stream) { client.setMicMuted(false); hadMic = true; toast(settings.ptt ? '마이크를 켰어요. V를 누르는 동안 같은 팀에게 들려요.' : '마이크를 켰어요. 같은 팀에게만 들려요.'); }
  } catch (e) { toast(e.name === 'NotAllowedError' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창에서 허용해 주세요.' : '마이크를 켜지 못했어요. 연결된 마이크를 확인해 주세요.', 3500); }
  asking = false; syncVoice(); changed();
}
/** 설정의 음성 크기, 마이크 크기, 말하기 방식을 지금 연결에 반영한다 */
export function setVoice() { client.setSpeakerVolume(settings.voice); client.setMicVolume(settings.mic * 1.6); if (client.ptt !== !!settings.ptt) client.setPushToTalk(!!settings.ptt); }
export const peerVolume = id => client.preferences.get(id)?.volume ?? 1;
export const setPeerVolume = (id, v) => client.setPeerVolume(id, v);

client.addEventListener('microphone', e => {
  if (!e.detail.available && hadMic) { hadMic = false; if (S.room) toast('음성 연결이 바뀌어 마이크가 꺼졌어요. 다시 켜 주세요.', 3500); }
  changed();
});
for (const t of ['state', 'peer-joined', 'peer-state']) client.addEventListener(t, changed);
client.addEventListener('peer-left', e => { talking.delete(e.detail.id); changed(); });
client.addEventListener('peer-speaking', e => { talking[e.detail.speaking ? 'add' : 'delete'](e.detail.id); });
// 브라우저가 소리를 막으면 다음에 누를 때 다시 튼다
let waiting = false;
client.addEventListener('playback-blocked', () => {
  if (waiting) return; waiting = true;
  const go = () => { waiting = false; for (const t of ['pointerdown', 'keydown']) removeEventListener(t, go, true); if (client.wanted) client.resumeAudio(); };
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, go, true);
});

/** 팀원 한 명의 음성 상태: off 꺼짐, heard 나는 안 듣는 중, wait 연결 중, on 연결됨, talk 말하는 중 */
export function voiceState(m) {
  if (!m.voice || !m.online) return 'off'; if (m.id === S.user.id) return client.speaking ? 'talk' : 'on';
  if (!client.wanted) return 'heard'; if (client.peers.get(m.id)?.state !== 'connected') return 'wait';
  return talking.has(m.id) ? 'talk' : 'on';
}
export const VOICE = { off: '마이크 꺼짐', heard: '마이크 켜짐 · 팀 음성 듣기를 켜면 들려요', wait: '음성 연결 중', on: '음성 연결됨', talk: '말하는 중' };
