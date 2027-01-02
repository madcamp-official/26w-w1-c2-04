// 결과, 대전 기록, 통계, 랭킹
import { S, el, person, avatar, MAPS, modeName, modeOf, modePicker, pick, ROLES, TEAM, MEDAL, OUTCOME, mapOf, mapName, fmt, fmt2, when, toast, getTrack } from './ui.js';
import { api, send } from './net.js';
import { nav, head } from './menu.js';
import { icon } from './icons.js';
import { openReplay } from './race.js';

const rows = list => el('dl', { className: 'stats' }, list.filter(Boolean).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { className: 'num', textContent: v }))));
const signed = n => (n > 0 ? `+${n}` : `${n}`);

export async function watch(matchId, team, teams = 1, back = S.screen) {
  try {
    const order = teams > 1 ? [team, 1 - team] : [team], runs = [];
    for (const t of order) { const r = await api(`/api/replay?match=${matchId}&team=${t}`).catch(e => { if (t === team) throw e; return null; }); if (r && r.replay.length > 2) runs.push(r); }
    if (!runs.length || runs[0].team !== team) throw new Error('다시 볼 만큼 달린 기록이 없어요.');
    if (runs[0].mapVersion !== getTrack(runs[0].mapId).version) throw new Error('맵이 바뀌어서 이 리플레이는 볼 수 없어요.');
    if (S.room && !['RESULT', 'ROOM_LOBBY', 'ROLE_SELECTION', 'READY'].includes(S.room.state)) return;
    nav.showGame(); openReplay(runs[0].mapId, runs, () => nav.go(back));
  } catch (e) { toast(e.message); }
}

/** 월계관을 두른 트로피. 색은 메달마다 CSS에서 바꾼다 */
const LAUREL = Array.from({ length: 9 }, (_, i) => [1, -1].map(k => { const f = 14 + i * 15.5, r = f * Math.PI / 180, R = 27 + k * 2.3; return [32 - R * Math.sin(r), 31 + R * Math.cos(r), f + k * 27]; })).flat();
const trophy = m => { const s = el('span', { className: `trophy md${m}`, 'aria-hidden': 'true' }), id = `tg${m}`; const leaf = flip => LAUREL.map(([x, y, a]) => { const X = (flip ? 64 - x : x).toFixed(1); return `<path d="M-4.8 0Q0-3.4 4.8 0 0 3.4-4.8 0z" transform="translate(${X} ${y.toFixed(1)}) rotate(${(flip ? -a : a).toFixed(0)})"/>`; }).join('');
  s.innerHTML = `<svg viewBox="0 0 64 64"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--m1)"/><stop offset=".45" stop-color="var(--m2)"/><stop offset=".55" stop-color="var(--m1)"/><stop offset="1" stop-color="var(--m3)"/></linearGradient></defs><g fill="url(#${id})">${leaf(false)}${leaf(true)}<path d="M21 16h22v2.5h6c0 8-3 12.600-8.600 13.300-1.700 3.200-4 5.200-6.800 6v5.400h4.400v3.300H26v-3.300h4.400v-5.400c-2.800-.8-5.100-2.800-6.800-6C18 31.100 15 26.500 15 18.500h6zm0 5h-3.300c.4 4.200 1.900 6.900 4.300 7.900-.6-2.200-.9-4.900-1-7.900zm22 0c-.1 3-.4 5.700-1 7.900 2.400-1 3.900-3.700 4.300-7.900z"/></g></svg>`; return s; };
const clock = t => `0${fmt2(t)}`.slice(-8), COMPLETE = { win: 'VICTORY', loss: 'DEFEAT', draw: 'DRAW' }, PODIUM = ['GOLD MEDAL', 'SILVER MEDAL', 'BRONZE MEDAL'];
const big = (k, v, unit) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, el('b', { className: 'num', textContent: v }), unit && el('small', { textContent: unit })));

/** 경기가 끝난 뒤의 화면. 위에는 시간과 메달, 가운데에는 세 가지 숫자, 나머지 기록은 접어 둔다 */
export function result() {
  const r = S.result, mineT = r.teams.find(t => t.players.some(p => p.id === S.user.id)) ?? r.teams[0], g = r.me, vs = r.teams.length > 1, map = mapOf(r.mapId), t = mineT;
  const title = r.aborted ? 'RACE STOPPED' : vs ? COMPLETE[t.outcome] : t.finished ? 'RACE COMPLETE' : 'DID NOT FINISH', medal = !r.aborted && t.medal >= 0;
  const host = S.room?.hostId === S.user.id, again = ready => () => { S.resultOpen = false; if (S.room?.state === 'RESULT') send({ t: 'again', ready }); else if (ready) send({ t: 'ready', v: true }); nav.route(); };
  const best = !r.aborted && t.finished && g && (g.personalBest ? (g.previousBest !== null ? `개인 최고 기록을 ${(g.previousBest - t.time).toFixed(2)}초 앞당겼어요` : '이 맵의 첫 기록이에요') : r.official && !t.covered && g.previousBest !== null ? `개인 최고 기록 ${fmt2(g.previousBest)}` : '');
  const notes = [best, !r.aborted && !r.official && '연습이라 공식 기록에는 들어가지 않아요', r.aborted && '기록과 점수에 들어가지 않아요', t.covered && '한 사람이 두 역할을 이어받아서 맵 기록에는 올라가지 않아요'].filter(Boolean);
  const pts = r.official && g ? `+${g.points} PTS` : '', award = medal ? PODIUM[t.medal] : t.forfeit ? 'FORFEIT' : t.finished ? 'FINISHED' : `${Math.floor(t.progress * 100)}% COMPLETE`;
  const team = t => el('section', { className: `teamres ${vs ? `t${t.team}` : ''} ${t === mineT ? 'mine' : ''}` },
    vs && el('header', {}, el('h2', { textContent: `${TEAM[t.team].name} 팀` }), el('b', { textContent: t.forfeit ? '기권' : t.outcome === 'draw' ? '무승부' : `${t.rank}위` })), vs && el('p', { className: 'bigtime num', textContent: t.finished ? fmt2(t.time) : '미완주' }),
    el('ul', { className: 'crewres' }, t.players.map(p => el('li', {}, person(p), el('span', { textContent: p.role.split('+').map(k => ROLES[k]?.name).join(', ') })))),
    rows([['충돌', `${t.stats.crash}회`], ['도로 이탈', `${t.stats.offCount}회, ${t.stats.off}초`], ['지름길', `${t.stats.shortcuts}회`], ['복귀', `${t.stats.reset + t.stats.respawn}회`], ['드리프트', `${t.stats.drift}회`], ['부스터', `${t.stats.boost}회`], ['미션 실수', `${t.stats.miss}회`], vs && ['최고 속도', `${Math.round(t.stats.top)} km/h`], vs && ['평균 속도', `${Math.round(t.stats.avg)} km/h`], !t.finished && ['진행', `${Math.floor(t.progress * 100)}%`]]),
    t.splits.length > 0 && el('ol', { className: 'splits' }, t.splits.map((s, i) => el('li', {}, el('span', { textContent: getTrack(r.mapId).checkpoints[i].name }), el('b', { className: 'num', textContent: fmt2(s) })))));
  return el('main', { className: `page result ${t.outcome}` },
    el('section', { className: `fin fin-${r.mapId}` }, el('h1', { textContent: title }), el('p', { className: 'where', textContent: `${r.mode === 'practice' ? modeName(r.gameMode, r.mode) : r.gameMode ?? 'TRIO'}${vs ? ' VERSUS' : ''} / ${map.name}` }),
      el('div', { className: 'score' }, el('p', { className: 'clock num', textContent: t.finished ? clock(t.time) : '--:--.--' }), el('div', { className: 'award' }, medal && trophy(t.medal), el('p', {}, el('span', { textContent: award }), pts && el('b', { textContent: pts }), r.official && g && r.ranked && el('small', { textContent: `RATING ${signed(g.ratingDelta)}` })))),
      notes.length > 0 && el('p', { className: 'note', textContent: notes.join(', ') })),
    el('dl', { className: 'trio' }, big('MAX SPEED', Math.round(t.stats.top), 'km/h'), big('AVG SPEED', Math.round(t.stats.avg), 'km/h'), big('CHECKPOINTS', `${t.checkpoints}/${t.checkpointTotal}`)),
    el('details', { className: 'more', open: vs }, el('summary', {}, 'Detailed race stats', el('i', { 'aria-hidden': 'true' })), el('div', { className: `teams n${r.teams.length}` }, r.teams.map(team))),
    el('footer', { className: 'acts' }, S.room && el('button', { className: 'primary', id: 'again', textContent: 'RACE AGAIN', onclick: again(true) }), S.room && r.gameMode !== 'SOLO' && el('button', { id: 'newmap', textContent: host ? 'CHANGE MAP' : 'LOBBY', onclick: again(false) }),
      !r.aborted && el('button', { id: 'watch', textContent: 'WATCH REPLAY', onclick: () => watch(r.matchId, t.team, r.teams.length, 'result') }), el('button', { textContent: 'MAIN MENU', onclick: () => { S.resultOpen = false; S.room ? send({ t: 'leave' }) : nav.go('home'); } })));
}

const tabs = (list, on, pick) => el('div', { className: 'tabs', role: 'tablist' }, list.map(([k, t]) => el('button', { role: 'tab', 'aria-selected': String(k === on), 'data-tab': k, textContent: t, onclick: () => pick(k) })));
const load = (fn, box = el('div', { className: 'loaded' }, el('p', { textContent: '불러오는 중이에요.' }))) => { fn().then(k => box.replaceChildren(...[k].flat()), e => box.replaceChildren(el('p', { textContent: e.message }))); return box; };
const who = (u, rest) => person(u, u.id === S.user.id ? el('span', { className: 'tag ok', textContent: '나' }) : rest);
const table = (cols, data, empty) => (data.length ? el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, cols.map(c => el('th', { textContent: c[0], className: c[2] ?? '' })))), el('tbody', {}, data.map((d, i) => el('tr', { className: d.id === S.user.id ? 'mine' : '' }, cols.map(c => el('td', { className: c[2] ?? '' }, c[1](d, i)))))))) : el('p', { className: 'empty', textContent: empty }));

export const pages = {
  history(tab = 'list', G = pick.mode) {
    const list = async () => {
      const box = el('div', { className: 'list' }), more = el('button', { textContent: '더 보기', hidden: true }); let before = '';
      const add = async () => {
        const { matches } = await api(`/api/history${before}`); before = `?before=${matches.at(-1)?.id}`; more.hidden = matches.length < 20;
        box.append(...matches.map(m => el('article', { className: `match ${m.outcome}` }, el('div', { className: `record-photo photo-${m.mapId}`, role: 'img', 'aria-label': mapName(m.mapId) }),
          el('div', { className: 'm1' }, el('strong', { textContent: mapName(m.mapId) }), el('span', { textContent: `${m.mode === 'practice' ? '' : `${m.gameMode} · `}${modeName(m.gameMode, m.mode)}${m.origin === 'ranked' ? ' (순위)' : ''}, ${when(m.at)}` })),
          el('div', { className: 'm2' }, el('b', { textContent: OUTCOME[m.outcome] }), el('span', { className: 'num', textContent: m.finished ? fmt2(m.time) : `체크포인트 ${m.checkpoints}` }), !!m.personalBest && el('span', { className: 'tag ok', textContent: '최고 기록' })),
          el('div', { className: 'm3' }, el('span', { textContent: `내 역할 ${m.role.split('+').map(k => ROLES[k]?.name).join(', ')}` }), el('span', { textContent: `함께: ${m.players.filter(p => p.team === m.team && p.id !== S.user.id).map(p => p.nickname).join(', ') || '혼자'}` })),
          el('div', { className: 'm4' }, el('span', { textContent: `최고 ${Math.round(m.top)} km/h, 충돌 ${m.crashes}회` }), m.official ? el('span', { textContent: `+${m.points}점${m.ratingDelta ? `, 순위 ${signed(m.ratingDelta)}` : ''}` }) : el('span', { textContent: '비공식' })),
          el('button', { 'data-replay': m.id, textContent: '리플레이', onclick: () => watch(m.id, m.team, m.mode === 'versus' ? 2 : 1, 'history') }))));
        if (!box.children.length) box.append(el('p', { className: 'empty', textContent: '대전 기록 없음' }));
      };
      more.onclick = () => add().catch(e => toast(e.message)); await add(); return [box, more];
    };
    const stats = async () => {
      const { total: t, maps } = await api(`/api/stats?gameMode=${G}`), roles = modeOf(G).roles;
      if (!t?.matches) return el('p', { className: 'empty', textContent: `${G} 공식 경기 기록 없음` });
      const top = Math.max(1, ...roles.map(r => t[r]));
      return [rows([['경기', t.matches], ['완주', `${t.finishes}회, ${Math.round(t.finishes / t.matches * 100)}%`], ['대전 승률', t.versus ? `${Math.round(t.wins / t.versus * 100)}% (${t.wins}승 ${t.losses}패${t.draws ? ` ${t.draws}무` : ''})` : '대전 기록 없음'], ['순위 점수', t.ranked ? t.rating : '순위 경기 없음'], ['누적 점수', t.points]]),
        el('h2', { textContent: '맡은 역할' }), el('div', { className: 'bars' }, roles.map(r => el('div', {}, el('span', { textContent: ROLES[r].name }), el('i', { className: r, style: `width:${t[r] / top * 60}%` }), el('b', { className: 'num', textContent: `${t[r]}회` })))),
        el('h2', { textContent: '맵별 기록' }), table([['맵', m => mapName(m.mapId)], ['경기', m => m.plays, 'num'], ['완주', m => m.finishes, 'num'], ['최고', m => (m.best ? fmt2(m.best) : '없음'), 'num'], ['평균', m => (m.average ? fmt2(m.average) : '없음'), 'num']], maps, '')];
    };
    return el('main', { className: 'page' }, head('Records', '대전 기록'), tabs([['list', '최근 경기'], ['stats', '통계']], tab, k => nav.go('history', k, G)), tab === 'stats' && modePicker(G, v => nav.go('history', 'stats', v), 'gamemode', true), load(tab === 'stats' ? stats : list));
  },
  ranking(tab = 'time', mapId = 'kaist', G = pick.mode) {
    const maps = el('div', { className: 'trackpick', role: 'radiogroup', 'aria-label': '맵' }, MAPS.map(m => el('label', { className: `photo-${m.mapId}` }, el('input', { type: 'radio', name: 'rmap', checked: m.mapId === mapId, 'aria-label': m.name, onchange: () => nav.go('ranking', tab, m.mapId, G) }), el('b', { textContent: m.name }))));
    const place = ['순위', (d, i) => String(i + 1).padStart(2, '0'), 'num rank'], name = ['드라이버', d => who(d)];
    const time = kind => async () => { const { rows: r } = await api(`/api/ranking?kind=${kind}&map=${mapId}&gameMode=${G}`); if (kind === 'time') aside(r[0]); return table([place, name, ['기록', d => fmt2(d.time), 'num'], ['역할', d => d.role.split('+').map(k => ROLES[k]?.name).join(', ')], ['날짜', d => when(d.at)], ['', d => el('button', { className: 'ghost', textContent: '리플레이', onclick: () => watch(d.matchId, d.team, 1, 'ranking') })]], r, '등록된 기록 없음'); };
    // 오른쪽 판: 이 맵의 가장 빠른 기록과 내 기록
    const best = el('div', { className: 'plate' }, el('h2', {}, el('span', { textContent: '최고 기록' }))), my = el('div', { className: 'plate' }, el('h2', {}, el('span', { textContent: '내 기록' })));
    const lap = (v, by) => el('div', { className: 'lap' }, v ? [icon('clock'), el('b', { className: 'num', textContent: fmt2(v) })] : el('p', { className: 'none', textContent: '아직 기록이 없어요' }), v && by && el('small', { textContent: by }));
    const aside = top => { best.append(el('div', { className: `platepic photo-${mapId}` }, el('b', { textContent: mapName(mapId) })), lap(top?.time, top?.nickname)); api(`/api/stats?gameMode=${G}`).then(({ maps: l }) => my.append(lap(l?.find(m => m.mapId === mapId)?.best))).catch(() => my.append(lap())); };
    const body = { time: () => [maps, el('div', { className: 'board' }, load(time('time')), el('aside', {}, best, my))],
      rating: () => [load(async () => table([place, name, ['순위 점수', d => d.rating, 'num'], ['전적', d => `${d.wins}승 ${d.losses}패`, 'num']], (await api(`/api/ranking?kind=rating&gameMode=${G}`)).rows, '등록된 기록 없음'))],
      points: () => [load(async () => table([place, name, ['점수', d => d.points, 'num'], ['경기', d => d.matches, 'num'], ['완주', d => d.finishes, 'num']], (await api(`/api/ranking?kind=points&gameMode=${G}`)).rows, '등록된 기록 없음'))],
      friends: () => (S.user.guest ? [el('p', { className: 'empty', textContent: '로그인 필요' }), el('button', { className: 'primary', textContent: '계정 만들기', onclick: () => nav.go('account') })] : [friends(mapId), maps, load(time('friends'))]) }[tab]();
    return el('main', { className: 'page ranking' }, head('Leaderboard', '리더보드', modePicker(G, v => nav.go('ranking', v === 'SOLO' && tab === 'rating' ? 'time' : tab, mapId, v), 'gamemode', true)), tabs([['time', '맵 기록'], ...(G === 'SOLO' ? [] : [['rating', '팀 대전']]), ['points', '누적 점수'], ['friends', '친구']], tab, k => nav.go('ranking', k, mapId, G)), body);
  },
};
function friends(mapId) {
  const input = el('input', { maxLength: 12, placeholder: '친구 닉네임', 'aria-label': '친구 닉네임', autocomplete: 'off' });
  const change = async b => { try { await api('/api/friends', b); nav.go('ranking', 'friends', mapId); } catch (e) { toast(e.message); } };
  return el('section', {}, el('form', { className: 'codeform', onsubmit: e => { e.preventDefault(); change({ nickname: input.value }); } }, input, el('button', { textContent: '추가' })),
    load(async () => { const { friends: f } = await api('/api/friends'); return el('div', { className: 'row' }, f.length ? f.map(u => el('span', { className: 'friend' }, person(u), el('button', { className: 'ghost', textContent: '빼기', 'aria-label': `${u.nickname} 빼기`, onclick: () => change({ nickname: u.nickname, remove: true }) }))) : el('p', { textContent: '등록된 친구 없음' })); }));
}
