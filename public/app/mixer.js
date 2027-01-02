// 소리 조절판: 설정 화면과 경기 화면이 같이 쓴다
import { el, settings, saveSettings, $ } from './ui.js';
import { initAudio, setMix, toggleMute, isMuted, fx } from '../audio.js';
import { bgm } from '../bgm.js';
import { setVoice } from './voice.js';

const ROWS = [['volume', '전체 소리'], ['engine', '엔진'], ['effects', '효과음'], ['ambient', '환경음'], ['bgmVolume', '배경음악'], ['voice', '음성 채팅'], ['mic', '내 마이크']];
/** 배경음악은 전체 소리와 따로 조절하지만, 모두 음소거(M)에는 같이 꺼진다 */
export const applyBgm = () => { bgm.setVolume(settings.bgmVolume); bgm.setMuted(settings.bgmMuted || isMuted()); };
export const applySound = () => { setMix(settings); setVoice(); applyBgm(); };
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
