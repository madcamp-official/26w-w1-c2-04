// 소리 조절판: 설정 화면과 경기 화면이 같이 쓴다
import { el, settings, saveSettings, $ } from './ui.js';
import { initAudio, setMix, toggleMute, isMuted, fx } from '../audio.js';
import { bgm } from '../bgm.js';
import { setVoice, setListen, setPtt, mates, peerVolume, setPeerVolume } from './voice.js';

const ROWS = [['volume', '전체 소리'], ['engine', '엔진'], ['effects', '효과음'], ['ambient', '환경음'], ['bgmVolume', '배경음악'], ['voice', '음성 채팅'], ['mic', '내 마이크']];
/** 배경음악은 전체 소리와 따로 조절하지만, 모두 음소거(M)에는 같이 꺼진다 */
export const applyBgm = () => { bgm.setVolume(settings.bgmVolume); bgm.setMuted(settings.bgmMuted || isMuted()); };
export const applySound = () => { setMix(settings); setVoice(); applyBgm(); };
/** 팀 음성 선택지. 방 안에서는 팀원마다 크기도 따로 조절한다 */
export function voiceBox() {
  const check = (name, on, fn) => el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: on, 'aria-label': name, onchange: e => { if (fn(e.target.checked) === false) e.target.checked = false; e.target.blur(); } }), ` ${name}`);
  const row = m => {
    const num = el('output', { className: 'num' }), bar = el('input', { type: 'range', min: 0, max: 200, step: 5, value: Math.round(peerVolume(m.id) * 100), 'aria-label': `${m.nickname} 음성 크기` });
    const fill = () => { num.textContent = bar.value; bar.style.setProperty('--p', `${bar.value / 2}%`); }; fill();
    bar.oninput = () => { setPeerVolume(m.id, bar.value / 100); fill(); }; bar.onchange = () => bar.blur();
    return el('label', { className: 'mixrow' }, el('span', { className: 'cut', textContent: m.nickname, title: m.nickname }), bar, num);
  };
  return el('div', { className: 'mixer voicebox' }, check('팀 음성 듣기', settings.listen, setListen), !matchMedia('(hover:none)').matches && check('V를 누르는 동안만 말하기', settings.ptt, setPtt), mates().map(row));
}
export function mixer({ mute = false } = {}) {
  const row = ([k, name]) => {
    const num = el('output', { className: 'num', textContent: Math.round(settings[k] * 100) }), bar = el('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round(settings[k] * 100), 'aria-label': k === 'bgmVolume' ? '배경음악 음량' : `${name} 크기`, 'data-mix': k });
    const fill = () => bar.style.setProperty('--p', `${bar.value}%`); fill();
    bar.oninput = () => { settings[k] = bar.value / 100; num.textContent = bar.value; fill(); initAudio(); applySound(); saveSettings(); }; bar.onchange = () => { if (['volume', 'effects'].includes(k)) fx('checkpoint'); bar.blur(); };
    return el('label', { className: 'mixrow' }, el('span', { textContent: name }), bar, num);
  };
  const b = mute && el('button', { id: 'mute', type: 'button' }); if (b) { const t = () => b.replaceChildren(isMuted() ? '소리 켜기 ' : '모두 음소거 ', el('kbd', { textContent: 'M' })); t(); b.onclick = () => { initAudio(); toggleMute(); applyBgm(); t(); b.blur(); $('sound')?.classList.toggle('off', isMuted()); }; }
  return el('div', { className: 'mixer' }, ROWS.map(row), b);
}
