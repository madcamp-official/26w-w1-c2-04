// 대기실과 맵 로딩 화면
import { S, $, el, person, avatar, ROLES, GAME_MODES, playable, modeOf, modeName, roleInfo, TEAM, MAPS, mapOf, mapName, route, level, copy, toast, ask, txt, settings } from './ui.js';
import { send } from './net.js';
import { mapCards, LIMIT } from './menu.js';
import { icon } from './icons.js';
import { garage } from './garage.js';
import { toggleMic, micOn, setListen, voiceState, VOICE } from './voice.js';

const isLocal = /^(localhost|127\.|\[::1)/.test(location.hostname);
export const inviteLink = () => `${isLocal && S.lan.length ? S.lan[0] : location.origin}/?room=${S.room.code}`;
const select = (label, opts, value, on) => el('label', { className: 'sel' }, el('span', { textContent: label }), el('select', { onchange: e => on(e.target.value) }, opts.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(v) === String(value) }))));

export function lobby() {
  const r = S.room, KEYS = modeOf(r.gameMode).roles, per = KEYS.length, me = r.members.find(m => m.id === S.user.id), host = r.hostId === me.id, custom = r.origin === 'custom', solo = r.mode === 'practice', full = r.members.length === r.size;
  const swapTo = r.swaps.find(s => s.from === me.id)?.to, swapFrom = r.swaps.filter(s => s.to === me.id).map(s => s.from);
  const seat = (t, role) => {
    const o = r.members.find(m => m.team === t && m.roles.includes(role)), mine = o === me, same = me.team === t;
    let action = null;
    if (!o && same) action = el('button', { 'data-seat': role, textContent: '앉기', onclick: () => send({ t: 'role', role }) });
    else if (mine) action = el('button', { className: 'ghost', textContent: '일어나기', onclick: () => send({ t: 'role', role }) });
    else if (o && same && me.roles.length) action = el('button', { className: swapFrom.includes(o.id) ? 'primary' : 'ghost', 'data-swap': role, textContent: swapFrom.includes(o.id) ? '교환 수락' : swapTo === o.id ? '요청 취소' : '바꾸기', onclick: () => send({ t: 'swap', to: o.id }) });
    return el('li', { className: `seat ${role} ${o ? 'taken' : ''} ${mine ? 'mine' : ''}` }, el('div', { className: `rolepic role-${role}`, 'aria-hidden': 'true' }), mine && el('span', { className: 'chosen', textContent: '내 역할' }), el('div', { className: 'seatname' }, el('strong', { textContent: ROLES[role].name }), el('small', { textContent: roleInfo(r.gameMode, role).job })),
      o ? el('div', { className: 'who' }, person(o), el('span', { className: `tag ${o.online ? (o.ready ? 'ok' : '') : 'bad'}`, textContent: !o.online ? '연결 끊김' : o.ready ? '준비 완료' : '준비 중' }), o.id === r.hostId && el('span', { className: 'tag', textContent: '방장' }), o.voice && same && el('span', { className: `tag mic ${voiceState(o)}`, title: VOICE[voiceState(o)], textContent: '음성' })) : el('div', { className: 'who none', textContent: '비어 있음' }), action);
  };
  const team = t => {
    const loose = r.members.filter(m => m.team === t && !m.roles.length);
    return el('section', { className: `team t${t}` }, r.teams > 1 && el('header', {}, el('h2', { textContent: `${TEAM[t].name} 팀` }), me.team !== t && r.origin === 'custom' && r.members.filter(m => m.team === t).length < per && el('button', { 'data-team': t, textContent: '이 팀으로', onclick: () => send({ t: 'team', team: t }) })),
      el('ul', { className: `s${per}` }, KEYS.map(k => seat(t, k))), loose.length > 0 && el('p', { className: 'loose' }, '역할을 고르는 중: ', loose.map(m => person(m, !m.online && ' (끊김)'))));
  };
  const empty = Array.from({ length: r.teams }, (_, t) => KEYS.filter(k => !r.members.some(m => m.team === t && m.roles.includes(k))).map(k => (r.teams > 1 ? `${TEAM[t].name} ` : '') + ROLES[k].name)).flat();
  const waiting = r.members.filter(m => !m.ready && r.members.length > 1).map(m => m.nickname);
  const status = !full && !solo ? `${r.size - r.members.length}명을 기다리고 있어요.` : empty.length ? `빈 역할: ${empty.join(', ')}` : waiting.length ? `준비를 기다리는 사람: ${waiting.join(', ')}` : host ? '모두 준비됐어요.' : '방장이 출발을 누르면 시작해요.';
  const m = mapOf(r.mapId), cfg = o => send({ t: 'config', ...o });
  const left = r.readyLeft !== null && el('b', { className: 'num count', id: 'readyLeft', textContent: r.readyLeft });
  return el('main', { className: `page lobby teams${r.teams}` },
    el('header', { className: 'roomline' }, el('div', { className: 'roomid' }, el('small', { textContent: '방 코드' }), el('b', { className: 'codebig num', id: 'roomCode', textContent: r.code })),
      custom && el('div', { className: 'invite' }, el('output', { id: 'invite', textContent: inviteLink() }), el('button', { className: 'line', onclick: () => copy(inviteLink(), '초대 링크를 복사했어요.') }, icon('key'), '초대 링크 복사'), el('button', { className: 'line', textContent: '코드 복사', onclick: () => copy(r.code, '방 코드를 복사했어요.') })),
      el('p', { className: 'crewcount' }, icon('users'), el('b', { className: 'num', textContent: `${r.members.length} / ${r.size}` }), '명'), el('p', { className: 'kind', textContent: `${r.mode === 'practice' ? '' : `${r.gameMode} · `}${modeName(r.gameMode, r.mode)}${r.origin === 'ranked' ? ', 순위 점수 경기' : ''}` }), el('button', { className: 'line', id: 'leave', textContent: '나가기', onclick: () => send({ t: 'leave' }) })),
    r.notice && el('p', { className: 'notice', role: 'status', textContent: r.notice }),
    left && el('p', { className: 'notice' }, '매칭됐어요. ', left, '초 안에 준비를 눌러 주세요.'),
    el('div', { className: `teams n${r.teams}` }, Array.from({ length: r.teams }, (_, t) => team(t))),
    el('section', { className: 'mapsec' }, el('div', { className: `bigmap ${m ? `photo-${m.mapId}` : ''}`, role: 'img', 'aria-label': m?.name ?? '무작위 맵' }), el('div', { className: 'mapname' }, el('h2', { textContent: m?.name ?? '무작위 맵' }), m && el('p', {}, level(m.level), ` ${m.difficulty}, ${m.estimate}`), m && route(m.mapId)),
      host && custom ? mapCards(r.mapId, mapId => cfg({ mapId }), true) : null,
      host && custom && el('div', { className: 'row' }, r.mode !== 'practice' && select('공개', [['private', '코드나 링크로만'], ['public', '공개 목록에 표시']], r.visibility, visibility => cfg({ visibility })), select('모드', [...Object.keys(GAME_MODES).flatMap(g => ['coop', 'versus'].filter(k => g !== 'SOLO' && playable(g, k)).map(k => [`${g}:${k}`, `${g} ${modeName(g, k)}`])), ['TRIO:practice', '연습']], `${r.gameMode}:${r.mode}`, v => { const [gameMode, mode] = v.split(':'); cfg({ gameMode, mode }); }), r.mode === 'versus' && select('제한 시간', LIMIT, r.timeLimit, v => cfg({ timeLimit: +v }))),
      !(host && custom) && r.mode === 'versus' && el('p', { textContent: `제한 시간 ${r.timeLimit / 60}분` })),
    custom && el('section', { className: 'carsec' }, el('h2', { textContent: r.teams > 1 ? `${TEAM[me.team].name} 팀의 차` : '차' }), garage({ value: r.cars[me.team], mapId: r.mapId, color: r.mode === 'versus' ? TEAM[me.team].color : undefined, disabled: r.members.some(x => x.team === me.team && x.ready), onpick: car => send({ t: 'car', car }), note: r.members.some(x => x.team === me.team && x.ready) ? '준비를 풀면 차를 바꿀 수 있어요.' : r.mapId === 'random' && !r.cars[me.team] ? '고르지 않으면 맵에 어울리는 차로 달려요.' : null })),
    el('footer', { className: 'bar' }, el('p', { id: 'status', textContent: status }),
      r.mode !== 'practice' && el('button', { id: 'mic2', className: micOn() ? 'line on' : 'line', 'aria-pressed': String(micOn()), textContent: micOn() ? '마이크 끄기' : '마이크 켜기', onclick: toggleMic }),
      r.mode !== 'practice' && el('button', { id: 'listen', className: settings.listen ? 'line on' : 'line', 'aria-pressed': String(!!settings.listen), textContent: settings.listen ? '듣기 끄기' : '팀 음성 듣기', onclick: () => setListen(!settings.listen) }),
      r.members.length > 1 && el('button', { id: 'ready', className: `switch ${me.ready ? 'on' : ''}`, role: 'switch', 'aria-checked': String(me.ready), disabled: !me.roles.length, textContent: me.ready ? '준비 완료' : '준비', onclick: () => send({ t: 'ready', v: !me.ready }) }),
      host && custom && r.mode === 'coop' && r.canStart && el('button', { id: 'teamq', textContent: '이 팀으로 대전 찾기', onclick: async () => { if (await ask(`이 팀으로 ${modeName(r.gameMode, 'versus')} 상대를 찾을까요?`, `이 방은 닫히고 ${per}명이 함께 대기열로 가요. 역할은 그대로예요.`, '찾기')) send({ t: 'queue', mode: 'versus' }); } }),
      host && custom && el('button', { id: 'start', className: 'startrace', disabled: !r.canStart, textContent: '출발', onclick: () => send({ t: 'start' }) })));
}
export function loading() {
  const r = S.room, m = mapOf(r.mapId);
  return el('main', { className: `loading loading-${r.mapId}` }, el('h1', { textContent: m?.name ?? '' }), route(r.mapId), el('p', { textContent: 'LOADING' }), el('ul', {}, r.members.map(x => el('li', { className: x.loaded ? 'ok' : '' }, person(x), el('span', { textContent: x.loaded ? '준비 완료' : '로딩 중' })))));
}
