// 공통 맵 로더. 맵 데이터(shared/maps/*.js)를 서버 물리와 클라이언트 렌더링이 함께 쓰는 Track으로 바꾼다.
// 맵 데이터 좌표: [동쪽, 북쪽, 높이]. 월드 좌표: x = -동쪽, z = 북쪽, y = 높이.
// 월드에서 전방 = (sin h, cos h), 왼쪽 = (cos h, -sin h), 횡위치 d는 오른쪽이 +.
// 도로 위의 위치는 모두 "제어점 번호 p"로 적는다 (p 3.5 = 3번과 4번 제어점의 중간).
export const STEP = 2;
export const START_LINE = 12;

// 노면: g 마찰, drag 구름저항, acc 구동력, bite 미끄러짐이 잡히는 정도
export const SURFACES = {
  asphalt: { g: 1, drag: 0, acc: 1, bite: 1 },
  broken: { g: 0.95, drag: 0.01, acc: 1, bite: 0.9 },
  dirt: { g: 0.88, drag: 0.02, acc: 0.95, bite: 0.65 },
  sand: { g: 0.72, drag: 0.1, acc: 0.82, bite: 0.35 },
  snow: { g: 0.8, drag: 0.02, acc: 0.92, bite: 0.5 },
  ice: { g: 0.5, drag: 0, acc: 0.85, bite: 0.22 },
  mud: { g: 0.74, drag: 0.12, acc: 0.62, bite: 0.4 },
  wood: { g: 0.95, drag: 0.01, acc: 1, bite: 0.9 },
  water: { g: 0.72, drag: 0.2, acc: 0.75, bite: 0.5 },
};
// 작은 장애물: w 반폭, l 반길이, keep 충돌 뒤 남는 속도 비율, fx 이벤트
export const OBSTACLES = {
  cone: { w: 0.4, l: 0.4, keep: 0.8, fx: 'cone' },
  crate: { w: 0.7, l: 0.7, keep: 0.65, fx: 'cone' },
  barrel: { w: 0.5, l: 0.5, keep: 0.65, fx: 'cone' },
  drift: { w: 1.8, l: 1.4, keep: 0.55, fx: 'cone' },
  rock: { w: 1.1, l: 1.1, keep: 0.3, fx: 'crash' },
  wreck: { w: 1.1, l: 2.2, keep: 0.25, fx: 'crash' },
  barricade: { w: 1.7, l: 0.5, keep: 0.4, fx: 'crash' },
  log: { w: 2.4, l: 0.5, keep: 0.3, fx: 'crash' },
  oil: { w: 1.8, l: 1.8, keep: 1, fx: 'oil' },
  // 맵마다 다른 것들
  scooter: { w: 0.5, l: 0.7, keep: 0.75, fx: 'cone' }, bike: { w: 0.5, l: 0.9, keep: 0.7, fx: 'cone' },
  tyres: { w: 1, l: 1, keep: 0.6, fx: 'cone' }, mine: { w: 0.7, l: 0.7, keep: 0.4, fx: 'blast' },
  iceblock: { w: 1.1, l: 1.1, keep: 0.35, fx: 'crash' }, snowman: { w: 0.7, l: 0.7, keep: 0.65, fx: 'cone' }, blackice: { w: 2, l: 2.6, keep: 1, fx: 'oil' },
  stump: { w: 0.9, l: 0.9, keep: 0.3, fx: 'crash' }, totem: { w: 0.7, l: 0.7, keep: 0.45, fx: 'crash' }, mudpit: { w: 2, l: 2.2, keep: 0.85, fx: 'oil' },
};
export const PHYSICS = {
  grip: 14, offroadGrip: 8, offroadDrag: 0.3, accel: 1, brake: 13, topSpeed: 1,
  steer: 1, bite: 0, impact: 1, slope: 0.6,
};

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const lerp = (a, b, f) => a + (b - a) * f;

// 주행 규칙이 바뀌면 올린다. 예전 규칙으로 세운 기록과 섞이지 않게 버전에 함께 들어간다
const RULES = 3;
export function mapVersion(data) {
  let h = 2166136261;
  for (const c of JSON.stringify(data)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return `${data.version}.${RULES}-${(h >>> 0).toString(16)}`;
}

/** 완만한 언덕들의 합. 지형 렌더링과, roadFollows 맵의 도로 높이가 같은 함수를 쓴다. */
export function hills(terrain, e, n) {
  let y = terrain.base ?? 0;
  for (const [he, hn, r, h] of terrain.hills ?? []) y += h * Math.exp(-((e - he) ** 2 + (n - hn) ** 2) / (r * r));
  return y;
}

// 간격이 들쭉날쭉한 제어점에서도 꼬이지 않는 centripetal Catmull-Rom
function curve(points, closed, linear) {
  const n = points.length, out = [], segs = closed ? n : n - 1;
  const P = i => {
    if (closed) return points[((i % n) + n) % n];
    if (i < 0) return points[0].map((v, k) => 2 * v - points[1][k]);
    if (i >= n) return points[n - 1].map((v, k) => 2 * v - points[n - 2][k]);
    return points[i];
  };
  for (let i = 0; i < segs; i++) {
    const p = [P(i - 1), P(i), P(i + 1), P(i + 2)], t = [0];
    for (let k = 0; k < 3; k++) t.push(t[k] + Math.max(1e-3, Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1])) ** 0.5);
    if (linear) { for (let j = 0; j < 40; j++) out.push([...p[1].map((v, k) => lerp(v, p[2][k], j / 40)), i + j / 40]); continue; }
    for (let j = 0; j < 40; j++) {
      const u = t[1] + (t[2] - t[1]) * j / 40;
      const mix = (a, b, ta, tb) => a.map((v, k) => lerp(v, b[k], (u - ta) / (tb - ta)));
      const a1 = mix(p[0], p[1], t[0], t[1]), a2 = mix(p[1], p[2], t[1], t[2]), a3 = mix(p[2], p[3], t[2], t[3]);
      out.push([...mix(mix(a1, a2, t[0], t[2]), mix(a2, a3, t[1], t[3]), t[1], t[2]), i + j / 40]);
    }
  }
  out.push(closed ? [...out[0].slice(0, 3), n] : [...points[n - 1], n - 1]);
  return out;
}

function buildPath(def, index, terrain) {
  const closed = !!def.closed;
  const dense = curve(def.points.map(([e, n, y = 0]) => [-e, n, y]), closed, def.linear), cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const count = Math.round(cum.at(-1) / STEP), raw = [];
  for (let i = 0, j = 0; i < (closed ? count : count + 1); i++) {
    const s = Math.min(i * cum.at(-1) / count, cum.at(-1) - 1e-6);
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j]);
    raw.push(dense[j].map((v, k) => lerp(v, dense[j + 1][k], f)));
  }
  const N = raw.length, idx = i => (closed ? ((i % N) + N) % N : Math.max(0, Math.min(N - 1, i)));
  // 실제 도로의 꺾인 모서리를 차가 돌 수 있는 곡선으로 깎는다
  const sg = (def.smooth ?? 0) / STEP, R = Math.ceil(sg * 2.5);
  const pts = raw.map((p, i) => {
    if (!R) return p;
    const r = closed ? R : Math.min(R, i, N - 1 - i), a = [0, 0, 0];
    let w = 0;
    for (let k = -r; k <= r; k++) { const g = Math.exp(-k * k / (2 * sg * sg)), q = raw[idx(i + k)]; w += g; a[0] += q[0] * g; a[1] += q[1] * g; a[2] += q[2] * g; }
    return [a[0] / w, a[1] / w, a[2] / w, p[3]];
  });
  const ss = [0];
  for (let i = 1; i < N; i++) ss.push(ss[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const length = closed ? ss[N - 1] + Math.hypot(pts[0][0] - pts[N - 1][0], pts[0][1] - pts[N - 1][1]) : ss[N - 1];
  const ds = length / (closed ? N : N - 1);
  const samples = pts.map(([x, z, y, p]) => ({ x, z, y: terrain.roadFollows ? hills(terrain, -x, z) : y, p, surface: def.surface ?? 'asphalt' }));
  const path = { id: def.id, name: def.name ?? '', index, closed, half: def.half, wall: def.wall, edge: def.edge ?? 'rail', samples, length, ds, def, N };
  path.sOf = p => {
    let i = samples.findIndex(q => q.p >= p);
    if (i < 0) return length;
    if (i > 0 && samples[i].p - samples[i - 1].p > 0) return (i - 1 + (p - samples[i - 1].p) / (samples[i].p - samples[i - 1].p)) * ds;
    return i * ds;
  };
  const range = (z, fn) => { const a = path.sOf(z.from) / ds, b = path.sOf(z.to) / ds; for (let i = Math.ceil(a); i <= b && i < N; i++) fn(samples[i], i); };
  for (const z of def.zones ?? []) range(z, q => { q.surface = z.surface; });
  for (const z of def.structures ?? []) range(z, q => { q.struct = z.type; });
  for (const z of def.edges ?? []) range(z, q => { q.edge = z.edge; });
  for (const r of def.ramps ?? []) {
    const e = Math.round(path.sOf(r.at) / ds), n = Math.round((r.len ?? 16) / ds);
    for (let i = 0; i <= n; i++) if (samples[e - n + i]) samples[e - n + i].y += r.h * (i / n) ** 1.3;
    for (let i = -1; i <= 3; i++) if (samples[e + i]) samples[e + i].lip = true; // 차가 뜰 수 있는 곳
    if (!r.gap) { if (samples[e + 1]) samples[e + 1].y += r.h * 0.35; }
    else for (let i = 1; i <= Math.round(r.gap / ds); i++) samples[e + i].gap = true;
  }
  for (let i = 0; i < N; i++) {
    const a = samples[idx(i - 1)], b = samples[idx(i + 1)], m = idx(i + 1) === i || idx(i - 1) === i ? ds : 2 * ds;
    samples[i].h = Math.atan2(b.x - a.x, b.z - a.z);
    samples[i].grade = (b.y - a.y) / m;
  }
  for (let i = 0; i < N; i++) samples[i].k = -wrap(samples[idx(i + 2)].h - samples[idx(i - 2)].h) / ((closed ? 4 : idx(i + 2) - idx(i - 2)) * ds);
  return path;
}

export function loadMap(data) {
  const main = buildPath(data.roadSegments[0], 0, data.terrain);
  const paths = [main];

  const at = (pi, s, d = 0) => {
    const P = paths[pi], n = P.N;
    let u = s / P.ds, i, f;
    if (P.closed) { u = ((u % n) + n) % n; i = Math.floor(u) % n; f = u - Math.floor(u); } else { i = Math.max(0, Math.min(n - 2, Math.floor(u))); f = u - i; }
    const a = P.samples[i], b = P.samples[(i + 1) % n], g = Math.max(0, Math.min(1, f)), h = a.h + wrap(b.h - a.h) * g;
    const q = g < 0.5 ? a : b;
    return { x: lerp(a.x, b.x, f) - Math.cos(h) * d, z: lerp(a.z, b.z, f) + Math.sin(h) * d, y: lerp(a.y, b.y, g), h, k: lerp(a.k, b.k, g), grade: lerp(a.grade, b.grade, g), surface: q.surface, struct: q.struct, gap: !!(a.gap || b.gap), lip: !!(a.lip || b.lip) };
  };
  /** 좌표를 경로에 투영한다. hint 근처만 탐색해 겹치거나 가까운 다른 구간으로 튀지 않는다. */
  const project = (pi, x, z, hint, win = 15) => {
    const P = paths[pi], n = P.N, c = Math.round(hint / P.ds);
    let best = null, bd = Infinity;
    for (let i = c - win; i <= c + win; i++) {
      if (!P.closed && (i < 0 || i >= n)) continue;
      const p = P.samples[((i % n) + n) % n], q = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (q < bd) { bd = q; best = i; }
    }
    if (best === null) best = c < 0 ? 0 : n - 1;
    const p = P.samples[((best % n) + n) % n], dx = x - p.x, dz = z - p.z;
    return { s: best * P.ds + dx * Math.sin(p.h) + dz * Math.cos(p.h), d: -(dx * Math.cos(p.h) - dz * Math.sin(p.h)), h: p.h };
  };

  // 지름길: 양 끝 제어점을 본선 중심선에 정확히 붙인다
  const snap = ([e, n]) => {
    let b = 0, bd = Infinity;
    main.samples.forEach((p, i) => { const q = (p.x + e) ** 2 + (p.z - n) ** 2; if (q < bd) { bd = q; b = i; } });
    return b;
  };
  for (const sc of data.shortcuts ?? []) {
    const a = snap(sc.points[0]), b = snap(sc.points.at(-1)), pt = i => [-main.samples[i].x, main.samples[i].z, main.samples[i].y];
    const P = buildPath({ ...sc, points: [pt(a), ...sc.points.slice(1, -1), pt(b)] }, paths.length, data.terrain);
    Object.assign(P, { from: a * main.ds, to: b * main.ds });
    paths.push(P);
  }
  const progOf = (pi, s) => (pi === 0 ? s : paths[pi].from + s / paths[pi].length * (paths[pi].to - paths[pi].from));

  // 충돌 판정용 격자: 현재 경로 밖이라도 다른 도로 위라면 벽으로 치지 않는다
  const CELL = 24, grid = new Map(), cell = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  paths.forEach((P, pi) => P.samples.forEach((p, i) => { const k = cell(p.x, p.z); (grid.get(k) ?? grid.set(k, []).get(k)).push([pi, i]); }));
  const near = (x, z, r = 1) => {
    const out = [], cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const c = grid.get(`${cx + i},${cz + j}`); if (c) out.push(...c); }
    return out;
  };
  /** (x,z)를 덮는 다른 도로 구간이 있으면 돌려준다. skip(pi,i)이 참인 샘플은 무시. */
  const covering = (x, z, y, margin, skip) => {
    for (const [pi, i] of near(x, z)) {
      const P = paths[pi], p = P.samples[i];
      if (skip?.(pi, i) || Math.abs(p.y - y) > 3.5) continue;
      const dx = x - p.x, dz = z - p.z;
      if (Math.abs(dx * Math.sin(p.h) + dz * Math.cos(p.h)) <= P.ds && Math.abs(dx * Math.cos(p.h) - dz * Math.sin(p.h)) < P.wall - margin) return [pi, i];
    }
    return null;
  };

  /** 지름길 입구에서 본선과 완전히 갈라진 첫 지점. 차단기가 서는 곳이다 */
  const gates = [];
  const gateAt = pi => gates[pi] ??= (() => {
    const P = paths[pi];
    for (let s = 8; s < Math.min(70, P.length * 0.4); s += 2) { const p = at(pi, s); if (Math.abs(project(0, p.x, p.z, P.from + s, 40).d) > main.half + P.half + 1) return s; }
    return Math.min(40, P.length * 0.3);
  })();

  const finish = main.closed ? main.length + START_LINE : main.sOf(data.finish);
  const checkpoints = data.checkpoints.map((c, i) => {
    const s = main.sOf(c.p), alt = [];
    for (const P of paths.slice(1)) if (s > P.from && s < P.to) alt.push({ path: P.index, s: (s - P.from) / (P.to - P.from) * P.length });
    return { i, name: c.name ?? '', s, alt };
  });
  const blockers = data.blockers.map(b => ({ ...b, s: main.sOf(b.p) }));
  const obstacles = data.obstacles.map(([type, p, d, on = 'main']) => {
    const P = paths.find(q => q.id === on), s = P.sOf(p);
    return { type, path: P.index, s, d, ...OBSTACLES[type], ...(({ x, y, z, h }) => ({ x, y, z, h }))(at(P.index, s, d)) };
  });
  const track = {
    data, id: data.mapId, version: mapVersion(data), paths, main, finish, checkpoints, blockers, obstacles,
    at, project, progOf, near, covering, gateAt, physics: { ...PHYSICS, ...data.physicsConfig },
    spawn: { path: 0, s: main.sOf(data.spawnPosition?.p ?? 0), d: data.spawnPosition?.d ?? 0 },
  };
  track.minimap = minimap(track);
  return track;
}

/** 미니맵은 실제 주행에 쓰는 샘플에서 바로 만든다. 단위 정사각형(0..1), 북쪽이 위. */
function minimap(t) {
  const all = t.paths.flatMap(p => p.samples), X = all.map(p => -p.x), Z = all.map(p => p.z);
  const x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z);
  const pad = t.data.minimapData?.padding ?? 0.07, k = (1 - 2 * pad) / Math.max(x1 - x0, z1 - z0);
  const to = (x, z) => [0.5 + (-x - (x0 + x1) / 2) * k, 0.5 - (z - (z0 + z1) / 2) * k];
  const line = P => P.samples.filter((_, i) => i % 4 === 0 || i === P.N - 1).map(p => to(p.x, p.z));
  const spot = s => { const p = t.at(0, s); return to(p.x, p.z); };
  return {
    to, main: line(t.main), closed: t.main.closed, shortcuts: t.paths.slice(1).map(line),
    checkpoints: t.checkpoints.map(c => spot(c.s)), blockers: t.blockers.map(b => spot(b.s)), start: spot(t.spawn.s), finish: spot(t.finish),
    bounds: { x0: -x1, x1: -x0, z0, z1 },
  };
}
