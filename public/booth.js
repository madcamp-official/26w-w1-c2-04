// 길이 보이지 않는 역할의 화면. 맵은 만들지도 받지도 않는다: 운전석(핸들, DRIVER)과 뒷바퀴(페달).
// 서버가 이 역할에 위치와 경로를 보내지 않으므로, 여기서 그릴 수 있는 것은 차와 바로 밑의 바닥뿐이다.
import * as THREE from 'three';
import { HDRLoader } from '/vendor/jsm/loaders/HDRLoader.js';
import { AXLE, buildCar, createPaint, exhaust, loadPart, NEON, roll, trimOf } from './render/concept.js';
import { CODED, parts, reshape, WHEEL } from './render/bodies.js';
import { createSteering } from './render/steering.js';
import { coast, party, shoot } from './render/cinema.js';
import { poseCar } from './render/vehicles.js';
import { createSpray } from './render/weather.js';
import { LOOK, SURFACE_LOOK } from './render/look.js';
import { QUALITY, softParticle } from './render/materials.js';

const ROOT = new URL('.', import.meta.url).pathname, TURN = 120 * Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (dt, k) => 1 - Math.exp(-dt * k);
const UP = new THREE.Vector3(0, 1, 0), gearName = g => (g < 0 ? 'R' : `D${g}`);

export function createBooth(canvas, { kind, mapId, type, color, quality = 'medium', motion = true, speed = false, pedals = false }) {
  const Q = QUALITY[quality] ?? QUALITY.medium, renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.ratio)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.03, 60), look = LOOK[mapId] ?? LOOK.kaist, made = []; const eye = { yaw: 0, pitch: 0, fov: 1, held: false, idle: 9 }; let film = null, next = null, dead = false, shake = 0, t = 0, throb = 0;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new HDRLoader().loadAsync(`${ROOT}assets/sky/${mapId}.hdr`).then(x => { if (dead) return x.dispose(); x.mapping = THREE.EquirectangularReflectionMapping; const e = pmrem.fromEquirectangular(x); made.push(e); x.dispose(); scene.environment = e.texture; if (kind === 'wheel') scene.background = e.texture; }).catch(() => {});
  const view = (kind === 'wheel' ? rearWheel : cockpit)({ THREE, scene, camera, renderer, look, mapId, type, color, quality, Q, made, speed, pedals });
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; view.frame(w / h); camera.fov *= eye.fov; next?.size(w / h); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
  view.frame(16 / 9); const ro = new ResizeObserver(resize); ro.observe(canvas); // 크기가 정해지기 전에 그려도 카메라는 있어야 한다
  function stage() {
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 900), L = look.light, load = new THREE.TextureLoader(), own = []; let u = 0, over = false;
    const pic = (f, k) => { const q = load.load(`${ROOT}assets/${f}.webp`); q.colorSpace = THREE.SRGBColorSpace; if (k) { q.wrapS = q.wrapT = THREE.RepeatWrapping; q.repeat.set(k[0], k[1]); q.anisotropy = Q.aniso; } own.push(q); return q; };
    const sky = pic(`sky/${mapId}`); sky.mapping = THREE.EquirectangularReflectionMapping; sc.background = sky; sc.environment = scene.environment; sc.fog = new THREE.Fog(look.weather.fog, 60, 330); renderer.toneMappingExposure = L.exposure;
    const sun = new THREE.DirectionalLight(L.sun, L.sunPower); sun.position.set(-14, 22, -12); sun.castShadow = Q.shadow > 0; sun.shadow.mapSize.set(Q.shadow || 1, Q.shadow || 1); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 40, bottom: -40, near: 1, far: 90 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sc.add(sun, sun.target, new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemi));
    const S = SURFACE_LOOK[{ wasteland: 'dirt', frozen: 'snow', jungle: 'dirt' }[mapId] ?? 'asphalt'], n = mapId === 'wasteland' ? 'desertroad' : S.name, flat = (w, l, mat, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), mat); m.position.y = y; m.receiveShadow = true; sc.add(m); return m; };
    flat(900, 900, new THREE.MeshStandardMaterial({ color: { kaist: '#5f7a3c', wasteland: '#b06a3c', frozen: '#eef3f7', jungle: '#3f5a2a' }[mapId], roughness: 1 }), -0.03); flat(18, 400, new THREE.MeshStandardMaterial({ map: pic(`tex/${n}_d`, [18 / (S.size ?? 5), 400 / (S.size ?? 5)]), roughness: 0.9 }), 0);
    const ck = document.createElement('canvas'); ck.width = 256; ck.height = 32; const x = ck.getContext('2d'); for (let i = 0; i < 32; i++) { x.fillStyle = (i + Math.floor(i / 16)) % 2 ? '#f5f3ee' : '#111'; x.fillRect((i % 16) * 16, Math.floor(i / 16) * 16, 16, 16); } const ct = new THREE.CanvasTexture(ck); ct.colorSpace = THREE.SRGBColorSpace; own.push(ct); flat(18, 2.2, new THREE.MeshStandardMaterial({ map: ct, roughness: 0.8 }), 0.012);
    const steel = new THREE.MeshStandardMaterial({ color: '#23262a', metalness: 0.7, roughness: 0.4 }), box = (w, h, d, px, py, m = steel) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(px, py, 0); b.castShadow = true; sc.add(b); return b; }; for (const s of [-1, 1]) { box(0.5, 7, 0.5, s * 9, 3.5); box(0.5, 7, 0.5, s * 9, 3.5).position.z = 1.4; } box(18.5, 1.5, 1.8, 0, 6.8, steel); const b = box(18.6, 1.1, 1.9, 0, 6.8, new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6 })); void b;
    const car = buildCar(type, color, { quality }); sc.add(car.g); const line = { x: 0, y: 0, z: 0, h: 0 }, P = party(sc, line, 8), spray = createSpray(sc, Q.particles);
    return {
      size(a) { cam.aspect = a; cam.updateProjectionMatrix(); },
      render(dt) { u += dt; const c = coast(u), pose = { x: 0, y: 0, z: c.along, h: c.yaw, v: c.v, steer: c.drift ? -0.8 : 0, brk: u > 1.8 ? 1 : 0, lat: c.drift ? 5 : 0, drift: c.drift ? 1 : 0, boost: 0, surface: { wasteland: 'sand', frozen: 'snow', jungle: 'dirt' }[mapId] ?? 'asphalt' }; poseCar(car, pose, dt); shoot(cam, u, pose, line, !motion); cam.position.y = Math.max(0.3, cam.position.y); sun.position.set(pose.x - 14, 22, pose.z - 12); sun.target.position.set(0, 0, pose.z); P.update(u, pose); spray(pose, dt, '#a8896f'); renderer.render(sc, cam); },
      warm() { // 셰이더와 텍스처를 한 번에 올리면 멈추므로 쉬는 틈마다 하나씩 올린다
        const idle = globalThis.requestIdleCallback ?? (f => setTimeout(f, 60)), q = own.slice(); setTimeout(() => { if (over || dead) return; renderer.compileAsync(sc, cam).catch(() => {}); (function one() { if (over || dead) return; const x = q.shift(); if (!x) return; if (x.image) renderer.initTexture(x); idle(one); })(); }, 1200); },
      dispose() { if (over) return; over = true; P.dispose(); own.forEach(q => q.dispose()); sc.environment = sc.background = null; sc.traverse(o => { o.geometry?.dispose?.(); for (const m of o.material ? [o.material].flat() : []) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } }); },
    };
  }
  return {
    renderer, scene, kind,
    ready: Promise.race([Promise.all([env, view.ready]).then(() => { if (!dead) { resize(); return renderer.compileAsync(scene, camera); } }).catch(e => console.warn(e)), new Promise(r => setTimeout(r, 15000))]),
    bump(v) { if (motion) shake = Math.max(shake, v); },
    /** 마우스로 끌어 둘러본다. 차 안(또는 바퀴 옆)에서 볼 수 있는 만큼만 */
    look(dx, dy) { const w = kind === 'wheel' ? 0.34 : 1.15; eye.held = true; eye.idle = 0; eye.yaw = clamp(eye.yaw + dx * 0.0032, -w, w); eye.pitch = clamp(eye.pitch + dy * 0.0026, kind === 'wheel' ? -0.14 : -0.45, kind === 'wheel' ? 0.2 : 0.62); },
    lookEnd() { eye.held = false; eye.idle = 0; }, zoom(d) { eye.fov = clamp(eye.fov * (1 + d * 0.0006), 0.7, 1.25); resize(); }, resetLook() { eye.yaw = eye.pitch = 0; eye.fov = 1; resize(); },
    /** 완주 시네마틱. 이 역할에는 맵이 없으므로 결승선만 있는 작은 무대를 세운다 */
    prepare() { if (!next) { next = stage(); next.warm(); } }, finish() { if (!film) { this.prepare(); film = next; } }, restart() { next?.dispose(); film = next = null; this.resetLook(); },
    /** 핸들이 화면에서 차지하는 자리 (캔버스 기준 픽셀). 마우스로 잡을 때 쓴다 */
    grip: () => view.grip?.(canvas.clientWidth, canvas.clientHeight),
    render(s, input, dt) {
      t += dt; if (film) return film.render(dt); shake = Math.max(0, shake - dt * 1.9);
      eye.idle += eye.held ? 0 : dt; if (!eye.held && eye.idle > 1.5) { const k = Math.exp(-dt * 3); eye.yaw *= k; eye.pitch *= k; }
      // 엔진 떨림 + 노면 떨림 + 충격. 속도를 모르는 역할은 엔진 회전수만큼만 떤다
      const rough = s.off || s.rough || s.offL || s.offR ? 1 : ['dirt', 'mud', 'sand', 'broken', 'snow', 'wood'].includes(s.ground) ? 0.45 : 0.08, v = s.kmh !== undefined ? Math.min(1, s.kmh / 120) : Math.min(1, s.rpm ?? 0);
      throb += dt * (26 + (s.rpm ?? 0) * 60);
      const amp = motion ? 0.0011 * (0.25 + (s.rpm ?? 0) * 0.7 + (s.thr ?? 0) * 0.8 + (s.boost > 0 ? 1.4 : 0)) + rough * v * 0.006 + shake * shake * 0.05 : 0;
      view.render(s, input, dt, { t, v, eye, jx: Math.sin(throb) * amp * 0.6 + Math.sin(t * 31) * amp, jy: Math.sin(throb * 1.31 + 1) * amp + Math.sin(t * 43 + 2) * amp * 0.9, roll: motion ? Math.sin(t * 7.3) * rough * v * 0.004 : 0 });
    },
    dispose() {
      dead = true; ro.disconnect(); next?.dispose(); view.dispose?.(); pmrem.dispose(); made.forEach(m => m.dispose());
      scene.traverse(o => { o.geometry?.dispose?.(); for (const m of o.material ? [o.material].flat() : []) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } }); renderer.dispose();
    },
  };
}

// ---------- 운전석: 카메라는 핸들과 계기판을 내려다본다. 앞유리 밖은 장면에 없다 ----------
function cockpit({ scene, camera, renderer, type, quality, Q, mapId, look, speed, pedals }) {
  scene.background = new THREE.Color('#030404'); scene.environmentIntensity = 0.34; renderer.toneMappingExposure = 1.05;
  const paint = createPaint('sedan', '#17191c', { quality, accent: { sedan: '#57200b', rally: '#3a3d42', jeep: '#5b3d26', buggy: '#8a3a12' }[type] ?? '#57200b' }), L = look.light;
  // 옆창으로 드는 빛. 세기와 방향만 흔들리고, 차의 방향이나 위치는 담지 않는다
  const sun = new THREE.SpotLight(L.sun, 26, 6, 0.62, 0.75, 1.5); sun.position.set(1.7, 1.75, 0.15); sun.target.position.set(-0.1, 0.5, 1.15); sun.castShadow = Q.shadow > 0; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.006; sun.shadow.camera.near = 0.3; scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(L.sky, 0.55); fill.position.set(-1, 2, -0.6); scene.add(fill);
  const glow = new THREE.PointLight('#ff8a3c', 0.16, 1.1, 1.6); glow.position.set(0, 0.79, 1.08); scene.add(glow);
  const foot = new THREE.PointLight('#ffd9b8', pedals ? 0.5 : 0.22, 1.3, 1.7); foot.position.set(0, 0.5, 1.38); scene.add(foot);

  // 계기판 화면
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400; const x = c.getContext('2d'), screen = new THREE.CanvasTexture(c); screen.colorSpace = THREE.SRGBColorSpace; screen.anisotropy = 4; screen.flipY = false;
  const pivot = new THREE.Vector3(0.001, 0.551, 1.163), axis = new THREE.Vector3(0, 0.369, -0.929).normalize(), hub = pivot.clone().addScaledVector(axis, 0.2);
  const wheel = new THREE.Group(), gas = new THREE.Group(), brake = new THREE.Group(); wheel.position.copy(pivot); gas.position.set(-0.075, 0.43, 1.42); brake.position.set(0.076, 0.43, 1.4); scene.add(wheel, gas, brake);
  // 핸들은 차마다 다르다 (steering.js). 실사 모델에서는 기둥만 쓴다
  const turner = createSteering(type, { shadow: Q.shadow > 0 }); { const up = UP.clone().addScaledVector(axis, -axis.y).normalize(); turner.g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(axis), up, axis)); } turner.g.position.copy(axis).multiplyScalar(0.255); wheel.add(turner.g);
  const put = (root, g) => { root.position.copy(g.position).multiplyScalar(-1); g.add(root); };
  const ready = Promise.all(['cabin', 'steering', 'pedalgas', 'pedalbrake'].map(loadPart)).then(([cabin, steer, pg, pb]) => {
    for (const r of [cabin, steer, pg, pb]) { paint.apply(r); r.traverse(o => { if (o.isMesh) o.castShadow = Q.shadow > 0; }); }
    for (const m of paint.get('Dashboard')) { m.emissiveMap = screen; m.emissive.set('#ffffff'); m.emissiveIntensity = 1.5; m.map = null; m.needsUpdate = true; }
    for (const m of paint.get('Trim')) { m.color.set('#16181b'); m.roughness = 0.62; } for (const m of paint.get('Interior 1')) { m.color.set('#15171a'); m.roughness = 0.62; } for (const m of paint.get('Interior 2')) m.color.set('#121416'); for (const m of paint.get('Floormat')) m.color.set('#1b1d20');
    cabin.traverse(o => { if (o.isMesh && o.material.name === 'Dashboard') o.castShadow = false; });
    const old = []; steer.traverse(o => { if (o.isMesh && /SteeringWheel|Emblem/.test(o.name)) old.push(o); }); old.forEach(o => o.removeFromParent());
    scene.add(cabin); put(steer, wheel); put(pg, gas); put(pb, brake); return turner.ready;
  });

  let a = 0, drawn = '', lit = 0.5, sweep = 0;
  const q0 = new THREE.Quaternion();
  function cluster(s) {
    const deg = Math.round(a * 120), key = [speed ? s.kmh : '', s.gear, Math.round((s.rpm ?? 0) * 40), Math.round(deg / 2), s.boosts, Math.round((s.gauge ?? 0) * 20), s.boost > 0, s.drift, s.oil, s.rough || s.offL || s.offR, s.hold > 0].join(); if (key === drawn) return; drawn = key;
    const W = 1024, H = 400, or = '#ff7a33', wh = '#f2ede6', dim = '#4a3a30'; x.fillStyle = '#050505'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const T = (v, px, py, size, col = wh, w = 700) => { x.fillStyle = col; x.font = `${w} ${size}px "Barlow Condensed", sans-serif`; x.fillText(v, px, py); };
    // 회전계
    for (let i = 0; i < 32; i++) { const on = i / 32 < (s.rpm ?? 0); x.fillStyle = on ? (i > 26 ? '#ff3a22' : i > 21 ? '#ffb04a' : wh) : dim; const h = 26 + i * 1.5; x.fillRect(150 + i * 23, 92 - h, 15, h); }
    T('RPM', 102, 90, 34, '#b9a89a', 600);
    if (speed) { T(String(s.kmh ?? 0), 512, 300, 210, wh, 800); T('km/h', 512, 352, 42, '#b9a89a', 600); } else { T(`${Math.abs(deg)}°`, 524, 290, 176, wh, 800); T(Math.abs(deg) < 3 ? 'CENTER' : deg < 0 ? '◀  LEFT' : 'RIGHT  ▶', 512, 352, 42, Math.abs(deg) > 116 ? '#ff5a30' : '#b9a89a', 600); }
    T(gearName(s.gear ?? 1), 218, 270, 132, or, 800); T('AUTO', 218, 326, 38, '#b9a89a', 600);
    // 부스터: 모은 양과 남은 개수
    x.strokeStyle = dim; x.lineWidth = 20; x.beginPath(); x.arc(812, 238, 74, Math.PI * 0.75, Math.PI * 2.25); x.stroke(); const g = s.boost > 0 ? s.boost / 2.2 : s.boosts > 1 ? 1 : s.gauge ?? 0;
    if (g > 0.01) { x.strokeStyle = s.boost > 0 || s.boosts ? NEON.own : or; x.beginPath(); x.arc(812, 238, 74, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * clamp(g, 0, 1))); x.stroke(); } T(String(s.boosts ?? 0), 812, 266, 84, s.boosts ? '#b8fdff' : wh, 800); T('BOOST', 812, 352, 38, '#b9a89a', 600);
    const warn = s.hold > 0 ? 'RESET' : s.oil ? 'SLIP' : s.rough || s.offL || s.offR ? 'OFF ROAD' : s.drift ? 'DRIFT' : ''; if (warn) { x.fillStyle = s.drift && warn === 'DRIFT' ? '#2b9fd8' : '#e0421f'; x.fillRect(412, 112, 200, 46); T(warn, 512, 148, 40, '#0b0b0b', 800); }
    screen.needsUpdate = true;
  }
  return {
    ready,
    frame(aspect) { camera.fov = aspect < 1 ? 66 : aspect < 1.5 ? 52 : 45; camera.position.set(0, 1.075, 0.5); camera.lookAt(0, pedals ? 0.545 : 0.6, 1.14); this.home = camera.position.clone(); this.q = camera.quaternion.clone(); },
    grip(w, h) { const p = hub.clone().project(camera), e = hub.clone().add(new THREE.Vector3(0.17, 0, 0)).project(camera); return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, r: Math.abs(e.x - p.x) / 2 * w * 1.15 }; },
    render(s, input, dt, { t, v, jx, jy, roll, eye }) {
      a += (clamp(input.steer, -1, 1) - a) * ease(dt, 26); wheel.quaternion.copy(q0.setFromAxisAngle(axis, -a * TURN));
      const press = (g, k, want, far) => { g.rotation.x += (want * far - g.rotation.x) * ease(dt, 20); void k; }; press(gas, 'thr', input.thr ?? s.thr ?? 0, 0.3); press(brake, 'brk', input.brk ?? s.brkp ?? 0, 0.24);
      cluster(s);
      // 가로수와 구조물 그늘이 실내를 훑고 지나간다
      sweep += dt * (0.25 + v * 5.2); const shade = 0.5 + 0.5 * Math.sin(sweep) * Math.sin(sweep * 0.61 + 1.7); lit += (shade - lit) * ease(dt, 7); sun.intensity = (5 + lit * 19) * Math.min(1.5, L.sunPower / 3); sun.position.z = 0.15 + Math.sin(sweep * 0.5) * 0.45 - a * 0.2; fill.intensity = 0.4 + lit * 0.35;
      glow.color.set(s.boost > 0 ? NEON.own : '#ff8a3c'); glow.intensity = s.boost > 0 ? 0.55 : 0.16;
      camera.position.copy(this.home); camera.position.x += jx * 1.4 - a * 0.012; camera.position.y += jy * 1.4; camera.position.z -= (s.boost > 0 ? 0.03 : 0) * Math.min(1, s.boost ?? 0); camera.quaternion.copy(this.q); camera.rotateOnWorldAxis(UP, eye.yaw); camera.rotateX(eye.pitch); camera.rotateZ(roll - a * 0.014);
      renderer.render(scene, camera);
      if (pedals) { // 발밑: 실제 페달이 눌리는 모습을 오른쪽 아래에 작게 보여 준다
        const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight, b = this.inset; if (b && W > 700) { toe.aspect = b.w / b.h; toe.updateProjectionMatrix(); renderer.setScissorTest(true); renderer.setScissor(b.x, H - b.y - b.h, b.w, b.h); renderer.setViewport(b.x, H - b.y - b.h, b.w, b.h); foot.intensity = 1.1; renderer.shadowMap.autoUpdate = false; renderer.render(scene, toe); renderer.shadowMap.autoUpdate = true; foot.intensity = 0.5; renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); }
      }
    },
    dispose() { screen.dispose(); turner.dispose(); },
    inset: null,
  };
}
const toe = new THREE.PerspectiveCamera(38, 1.6, 0.03, 10); toe.position.set(0, 0.46, 0.98); toe.lookAt(0, 0.2, 1.47);

// ---------- 뒷바퀴: 카메라는 차 뒤쪽 아래에 붙어 있다. 바닥은 바퀴 둘레 몇 미터뿐이고 그 너머는 흐려진다 ----------
function rearWheel({ scene, camera, renderer, look, mapId, type, color, quality, Q, made }) {
  const L = look.light, fog = new THREE.Color(look.weather.fog).multiplyScalar(0.5); scene.background = fog; scene.backgroundBlurriness = 0.55; scene.backgroundIntensity = 0.75; scene.environmentIntensity = 0.75; renderer.toneMappingExposure = L.exposure;
  const T = trimOf(type), paint = createPaint(type, color ?? T.color, { quality }), W = WHEEL[type] ?? WHEEL.sedan, big = W.r, r = AXLE.r * big;
  const sun = new THREE.DirectionalLight(L.sun, L.sunPower * 1.05); sun.position.set(4.2, 5, -4.6); sun.target.position.set(0.6, 0.2, -1.4); sun.castShadow = Q.shadow > 0; sun.shadow.mapSize.set(Q.shadow || 1, Q.shadow || 1); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 16 }); scene.add(sun, sun.target, new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemi * 0.8));
  const body = new THREE.Group(), spin = new THREE.Group(), pad = new THREE.Group(); spin.position.set(AXLE.x, r, AXLE.rear); pad.position.copy(spin.position); scene.add(body, spin, pad);
  const ready = Promise.all([CODED.has(type) ? null : loadPart('rear'), loadPart('rearwheel')]).then(([b, w]) => {
    if (b) { reshape(b, type); paint.apply(b); const up = new THREE.Group(); up.position.y = T.lift; up.add(b); body.add(up); } const own = parts(type); paint.apply(own); body.add(own); roll(w, type); paint.apply(w);
    const f = w.clone(); f.position.set(0, (big - 1) * AXLE.r, AXLE.front - AXLE.rear); scene.add(f); // 앞바퀴는 가장자리에만 살짝 보인다
    w.position.set(-AXLE.x, -AXLE.r, -AXLE.rear); const turn = new THREE.Group(); turn.add(w); turn.scale.set(W.w, big, big); spin.add(turn); spin.updateMatrixWorld(true);
    w.traverse(o => { if (o.isMesh && o.material.name === 'Brake') o.userData.still = true; }); const still = []; w.traverse(o => { if (o.userData.still) still.push(o); }); still.forEach(o => pad.attach(o)); // 캘리퍼는 돌지 않는다
  });
  const red = new THREE.PointLight('#ff2413', 0, 3.4, 1.4); red.position.set(0.55, 0.85 + T.lift, -2.15); scene.add(red);
  const flames = exhaust(type === 'buggy' ? 0.58 : type === 'jeep' ? 0.45 : 0.24 + T.lift, type === 'jeep' ? -2.2 : -1.92); scene.add(flames); const blue = new THREE.PointLight(NEON.own, 0, 4, 1.4); blue.position.set(0.45, 0.35, -2.5); scene.add(blue);

  // 바닥: 달린 거리만큼 텍스처를 밀고, 한 프레임에 지나간 길이만큼 번지게 한다
  const load = new THREE.TextureLoader(), tex = new Map(), get = (n, srgb) => { if (!tex.has(n)) { const q = load.load(`${ROOT}assets/tex/${n}.webp`); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.anisotropy = Q.aniso; if (srgb) q.colorSpace = THREE.SRGBColorSpace; tex.set(n, q); made.push(q); } return tex.get(n); };
  const nameOf = k => (mapId === 'wasteland' && k === 'dirt' ? 'desertroad' : (SURFACE_LOOK[k] ?? SURFACE_LOOK.asphalt).name);
  const u = { uGo: { value: 0 }, uSmear: { value: 0 }, uSize: { value: 2.2 } }, mat = new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, map: get(`${nameOf('asphalt')}_d`, true), normalMap: Q.normals ? get(`${nameOf('asphalt')}_n`) : null });
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.0)).xz;');
    const N = quality === 'high' ? 14 : quality === 'low' ? 5 : 9;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vG; uniform float uGo, uSmear, uSize;\nvec2 gUv(float k) { return vec2(vG.x, vG.y + uGo + uSmear * k) / uSize; }`)
      .replace('#include <map_fragment>', `vec3 gc = vec3(0.0); for (int i = 0; i < ${N}; i++) gc += texture2D(map, gUv(float(i) / ${N}.0 - 0.5)).rgb; diffuseColor.rgb *= gc / ${N}.0; diffuseColor.a = 1.0 - smoothstep(3.0, 8.5, length(vG - vec2(1.0, -1.9)));`)
      .replace('#include <normal_fragment_maps>', Q.normals ? `vec3 gn = vec3(0.0); for (int i = 0; i < 4; i++) gn += texture2D(normalMap, gUv(float(i) / 4.0 - 0.5)).xyz * 2.0 - 1.0; gn *= 0.25; normal = normalize((viewMatrix * vec4(normalize(vec3(gn.x, 1.0, -gn.y)), 0.0)).xyz);` : ''); };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40, 1, 1).rotateX(-Math.PI / 2), mat); { const n = ground.geometry.attributes; n.uv.needsUpdate = true; } ground.receiveShadow = true; ground.position.z = -3; scene.add(ground);
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 1.5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#cfccc2', roughness: 0.8, transparent: true, opacity: 0.85 })), dashes = [0, 1, 2, 3].map(() => { const d = dash.clone(); d.position.set(1.75, 0.006, 0); d.receiveShadow = true; scene.add(d); return d; });
  const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(0.27 * big, 40).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#16181a', transparent: true, opacity: 0, depthWrite: false })); blurDisc.position.set(AXLE.x + 0.135, r, AXLE.rear); scene.add(blurDisc); // 빨리 돌면 살이 뭉개져 보인다
  const spray = createSpray(scene, Q.particles);  let surface = '', go = 0, heat = 0, back = 0;
  const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: softParticle(), color: '#f4f4f4', fog: false, transparent: true, opacity: 0, depthWrite: false })); smoke.position.set(AXLE.x + 0.1, 0.35, AXLE.rear - 0.6); scene.add(smoke);
  return {
    ready,
    frame(aspect) { camera.fov = aspect < 1 ? 64 : aspect < 1.5 ? 52 : 44; camera.position.set(2.02, 0.5, -3.02); camera.lookAt(0.72, 0.43, -1.42); this.home = camera.position.clone(); this.q = camera.quaternion.clone(); },
    render(s, input, dt, { t, v, jx, jy, roll, eye }) {
      const ms = (s.kmh ?? 0) / 3.6 * (s.gear < 0 ? -1 : 1), k = s.ground ?? 'asphalt', brk = s.brkp ?? 0, thr = s.thr ?? 0;
      if (k !== surface) { surface = k; const S = SURFACE_LOOK[k] ?? SURFACE_LOOK.asphalt, n = nameOf(k); mat.map = get(`${n}_d`, true); if (Q.normals) mat.normalMap = get(`${n}_n`); mat.color.set(S.tint ?? '#ffffff'); mat.roughness = S.rough ?? 0.9; mat.metalness = S.metal ?? 0; u.uSize.value = Math.min(3.2, (S.size ?? 5) * 0.55); for (const d of dashes) d.visible = ['asphalt', 'broken'].includes(k); }
      go = (go + ms * dt) % (u.uSize.value * 120); u.uGo.value = go; u.uSmear.value = ms / 75;
      dashes.forEach((d, i) => { const z = ((i * 5 - go) % 20 + 20) % 20 - 13; d.position.z = z; d.scale.z = 1 + Math.abs(ms) / 40; });
      spin.rotation.x += ms * dt / r; blurDisc.material.opacity = clamp((Math.abs(ms) - 9) / 22, 0, 0.62);
      // 밟으면 뒤가 가라앉고, 제동하면 들린다
      back += ((thr * 0.022 - brk * Math.min(1, v * 3) * 0.03) - back) * ease(dt, 6); body.position.set(jx * 1.6, -back + jy * 2.2, 0); body.rotation.x = -back * 0.25; body.rotation.z = (s.drift ?? 0) * 0.018 + roll; spin.position.y = pad.position.y = r + jy * 0.5;
      for (const m of paint.get('Brakelight')) m.emissiveIntensity += ((brk > 0.05 ? 7 : 0.5) - m.emissiveIntensity) * ease(dt, 24); red.intensity += ((brk > 0.05 ? 9 : 0) - red.intensity) * ease(dt, 24);
      heat = clamp(heat + (brk * v * 0.9 - 0.25) * dt, 0, 1); for (const m of paint.get('Disc')) { m.emissive.set('#ff4a12'); m.emissiveIntensity = heat * 1.6; }
      const on = s.boost > 0; flames.visible = on; if (on) flames.scale.set(1, 1, 0.22 + Math.random() * 0.12); blue.intensity = on ? 4 + Math.random() * 2 : 0;
      spray({ x: 0, y: 0, z: 0.1, h: 0, v: ms, surface: k, drift: s.drift }, dt, '#a8896f');
      const slip = s.drift || (brk > 0.9 && v > 0.35); smoke.material.opacity += ((slip ? 0.34 : 0) - smoke.material.opacity) * ease(dt, 5); smoke.scale.setScalar(1 + (t * 2.3 % 1) * 0.5); smoke.position.y = 0.3 + (t * 2.3 % 1) * 0.15;
      camera.position.copy(this.home); camera.position.x += jx; camera.position.y += jy; camera.position.z -= on ? 0.12 : 0; camera.quaternion.copy(this.q); camera.rotateOnWorldAxis(UP, eye.yaw); camera.rotateX(eye.pitch); camera.rotateZ(roll * 1.5);
      renderer.render(scene, camera);
    },
  };
}
