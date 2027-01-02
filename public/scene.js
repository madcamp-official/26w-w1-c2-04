import * as THREE from 'three';
import { wrap } from '/shared/track.js';
import { buildWorld } from './render/world.js';
import { poseCar } from './render/vehicles.js';
import { buildCar, NEON } from './render/concept.js';
import { createWeather, createSpray } from './render/weather.js';
import { createMaterials, createSky } from './render/materials.js';
import { LOOK } from './render/look.js';
import { createBoxes, createShield } from './render/items.js';
import { CINE, coast, party, shoot } from './render/cinema.js';

/** 캔버스 하나에 맵 하나. 맵이 바뀌면 dispose 후 다시 만든다. */
export function createScene(canvas, track, { quality = 'medium', color, gates = false, missions = null, items = null, vehicle = track.data.vehicleType, motion = !matchMedia('(prefers-reduced-motion:reduce)').matches } = {}) {
  const calm = !motion; // 카메라 효과(출발 연출, 시야각 변화, 흔들림)를 끈 상태
  const { data } = track, look = LOOK[data.mapId] ?? LOOK.kaist, L = look.light;
  if (!['low', 'medium', 'high'].includes(quality)) quality = 'medium';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' }), mats = createMaterials(data.mapId, quality, renderer), { Q } = mats;
  let ratio = Math.min(devicePixelRatio, Q.ratio);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 3200);
  const sky = createSky(scene, renderer, data.mapId, L, look.weather.fog);
  scene.add(new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemi));
  const sun = new THREE.DirectionalLight(L.sun, L.sunPower), dir = new THREE.Vector3(...L.sunDir);
  const reach = quality === 'high' ? 52 : 40;
  sun.castShadow = Q.shadow > 0; sun.shadow.mapSize.set(Q.shadow || 1, Q.shadow || 1); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 });
  scene.add(sun, sun.target);
  const world = buildWorld(track, mats, { gates, missions }); scene.add(world.root); const boxes = createBoxes(track, items, mats), shield = createShield(mats); scene.add(boxes.root, shield.o);
  const weather = createWeather(scene, look.weather, Q.particles), spray = createSpray(scene, Q.particles), dust = { wasteland: '#d3955a', frozen: '#f2f7fa', jungle: '#8f7355' }[data.mapId] ?? '#c9bda6'; // 길 밖의 흙먼지. 풀 색을 쓰면 연기가 초록빛이 된다

  const car = buildCar(vehicle, color, { quality });
  const tall = { jeep: 0.5, buggy: 0.25 }[vehicle] ?? 0, [eyeZ, eyeY] = { jeep: [1, 1.6], buggy: [0.95, 1.42] }[vehicle] ?? [0.5, 1.75]; // 키 큰 차는 뒤 카메라를 올리고, 앞 카메라는 보닛 위에 둔다
  let rival = null, ghost = null; // 상대와 고스트는 나타날 때 가벼운 모델로 만든다
  scene.add(car.g);

  const view = { yaw: 0, pitch: 0, zoom: 1, held: false, idle: 9 }; // 마우스로 돌려 본 시점
  let film = null, base = 60, fov = 60, cockpit = false, disposed = false, shake = 0, camH = null, camY = null, t = 0, slow = 0, frames = 0;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; base = w < h ? 76 : 60; camera.fov = fov = base; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);

  // 그림자 영역을 텍셀 단위로 옮겨 달릴 때 그림자 가장자리가 떨리지 않게 한다
  const ldir = dir.clone().normalize(), lx = new THREE.Vector3(0, 1, 0).cross(ldir).normalize(), ly = ldir.clone().cross(lx), step = reach * 2 / (Q.shadow || 1024), at3 = new THREE.Vector3();
  const follow = (x, y, z, fx, fz) => {
    at3.set(x + fx * reach * 0.5, y, z + fz * reach * 0.5); const u = at3.dot(lx), v = at3.dot(ly);
    at3.addScaledVector(lx, Math.round(u / step) * step - u).addScaledVector(ly, Math.round(v / step) * step - v);
    sun.target.position.copy(at3); sun.position.copy(at3).addScaledVector(ldir, 130);
  };
  const lens = (want, dt) => { const next = fov + (want - fov) * (1 - Math.exp(-dt * 3.2)); if (Math.abs(next - camera.fov) > 0.02) { camera.fov = next; camera.updateProjectionMatrix(); } fov = next; };
  function world_(s, dt) {
    world.blockers.forEach((b, i) => { b.p = s.solved?.[i] ? Math.min(1, b.p + dt / 1.1) : 0; if (Math.hypot(b.g.position.x - s.x, b.g.position.z - s.z) < 420) b.update(b.p, t, s.m?.i === i ? s.m : null); });
    world.obstacles.forEach((h, i) => { h.p = s.hit?.[i] && (!h.oil || s.hit[i] === 2) ? Math.min(1, h.p + dt * 2) : 0; h.g.visible = h.p < 1; h.g.position.y = h.y + Math.sin(h.p * Math.PI) * 3; h.g.rotation.z = h.p * 5; });
    world.gates.forEach((b, i) => { b.p = s.gates?.[i] ? Math.min(1, b.p + dt / 0.9) : 0; b.arm.rotation.z = b.p * b.p * (3 - 2 * b.p) * 1.35; });
    world.cps.forEach((ms, i) => ms.forEach(m => { const on = i === (s.cp ?? 0); m.visible = on || i === (s.cp ?? 0) - 1; m.material.color.set(on ? '#f36c32' : '#9ed6b5'); m.material.opacity = on ? 0.14 + Math.sin(t * 4) * 0.05 : 0.12; }));
    boxes.update(s.taken, dt, t); shield.update(s, dt); world.events(s.hz); world.anim.forEach(f => f(dt, t, s));
  }
  /** 느린 기기에서는 해상도 → 그림자 순으로 자동으로 낮춘다 */
  function adapt(dt) {
    if (++frames < 90) return;
    slow = dt > 0.029 ? slow + 1 : Math.max(0, slow - 1);
    if (slow < 50) return;
    slow = 0;
    if (ratio > 0.8) { ratio = Math.max(0.75, ratio - 0.25); renderer.setPixelRatio(ratio); resize(); } else if (sun.castShadow) sun.castShadow = false;
  }

  const api = {
    scene, world, sun, mapId: track.id, get gust() { return weather.gust; }, renderer,
    toggleCam() { cockpit = !cockpit; },
    bump(v) { if (!calm) shake = Math.max(shake, v); },
    /** 화면을 끌면 차 둘레로 시점이 돈다. 놓고 나서 잠시 뒤 제자리로 돌아온다 */
    look(dx, dy) { view.held = true; view.idle = 0; view.yaw = wrap(view.yaw - dx * 0.0055); view.pitch = Math.max(-0.28, Math.min(1.15, view.pitch + dy * 0.004)); },
    lookEnd() { view.held = false; view.idle = 0; },
    zoom(d) { view.zoom = Math.max(0.62, Math.min(1.9, view.zoom * (1 + d * 0.0009))); },
    resetLook() { view.yaw = view.pitch = 0; view.zoom = 1; },
    blast(x, y, z) { weather.blast(x, y, z); },
    /** 완주 시네마틱을 시작한다. 이후 render는 서버 위치 대신 이 장면을 그린다 */
    finish() { if (film) return; const q = track.at(0, track.finish), half = track.main.half; film = { t: 0, line: q, room: track.main.closed ? 34 : Math.max(14, track.main.length - track.finish - 7), party: party(scene, q, track.main.wall - 0.6) }; void half; },
    get gust() { return weather.gust; },
    get filming() { return film && film.t < CINE; },
    setColor(c2) { car.setColor(c2); },
    /** 이 맵의 텍스처와 모델을 모두 받고 셰이더까지 준비되면 끝난다. 느린 회선에서도 출발을 막지 않게 상한이 있다 */
    ready: null,
    restart() { film?.party.dispose(); film = null; camH = camY = null; api.resetLook(); world.blockers.forEach(b => { b.p = 0; }); world.obstacles.forEach(h => { h.p = 0; }); },
    dispose() {
      disposed = true; ro.disconnect();
      const materials = new Set();
      scene.traverse(o => { o.geometry?.dispose?.(); if (o.isInstancedMesh) o.dispose(); for (const m of o.material ? [o.material].flat() : []) materials.add(m); });
      for (const m of materials) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); }
      mats.dispose(); sky.dispose(); renderer.dispose();
    },
    /** 메인 화면용: 차가 코스를 달리고 카메라가 주위를 돈다 */
    attract(dt, { side = 1 } = {}) {
      t += dt;
      const s = track.spawn.s + 30 + (t * 13) % (track.main.length * 0.9), p = track.at(0, s), q = track.at(0, s + 10), a = p.h + Math.PI + 0.75 + Math.sin(t * 0.11) * 0.45;
      poseCar(car, { ...p, v: 13, steer: Math.max(-1, Math.min(1, -wrap(q.h - p.h) * 2)), brk: 0 }, dt);
      world_({ ...p, cp: 0, solved: world.blockers.map(() => true) }, dt);
      const cx = p.x + Math.sin(a) * 9.5, cz = p.z + Math.cos(a) * 9.5;
      camera.position.set(cx, Math.max(p.y + 2.6, world.gridY(cx, cz) + 1.5), cz);
      const rx = Math.cos(a), rz = -Math.sin(a);
      camera.lookAt(p.x + rx * 3.4 * side, p.y + 1.5, p.z + rz * 3.4 * side);
      follow(p.x, p.y, p.z, 0, 0); weather.update(dt, t % 15, camera.position); spray({ ...p, v: 13 }, dt, dust); world.lod(camera.position);
      renderer.render(scene, camera);
    },
    render(s, dt, { trace, ghostCar, other, otherColor, otherCar } = {}) {
      t += dt; adapt(dt);
      if (film) { // 결승선을 느린 화면으로 지나 미끄러져 멈추고, 카메라가 차를 돌아 앞모습을 잡는다
        film.t += dt; const c = coast(film.t, film.room), q = track.at(0, track.finish + c.along), pose = { ...s, ...q, h: q.h + c.yaw, v: c.v, steer: c.drift ? -0.8 : 0, brk: film.t > 1.8 ? 1 : 0, boost: 0, drift: c.drift ? 1 : 0, air: false, lat: c.drift ? 5 : 0, off: false, surface: q.surface };
        poseCar(car, pose, dt); world_({ ...pose, cp: track.checkpoints.length, solved: world.blockers.map(() => true), hit: [] }, dt); if (ghost) ghost.g.visible = false; if (rival) rival.g.visible = false;
        shoot(camera, film.t, pose, film.line, calm); camera.position.y = Math.max(camera.position.y, world.gridY(camera.position.x, camera.position.z) + 0.35); fov = camera.fov;
        film.party.update(film.t, pose); follow(q.x, q.y, q.z, 0, 0); weather.update(dt, t, camera.position, pose); spray(pose, dt, dust); world.lod(camera.position); return renderer.render(scene, camera);
      }
      poseCar(car, s, dt); world_(s, dt);
      const gi = Math.floor(s.time * 10), a = trace?.[gi], b = trace?.[gi + 1];
      if (trace && !ghost) { ghost = buildCar(ghostCar ?? data.vehicleType, '#ffffff', { ghost: true, quality: 'low' }); scene.add(ghost.g); }
      if (ghost) ghost.g.visible = !!(a && b) && s.phase === 'race';
      if (ghost?.g.visible) { const f = s.time * 10 - gi, m = i => a[i] + (b[i] - a[i]) * f; ghost.g.position.set(m(0), m(3), m(1)); ghost.g.rotation.y = a[2] + wrap(b[2] - a[2]) * f; }
      if (other && !rival) { rival = buildCar(otherCar ?? data.vehicleType, otherColor, { quality: quality === 'high' ? 'medium' : quality, lite: true, flame: NEON.rival }); scene.add(rival.g); }
      if (rival) { rival.g.visible = !!other; if (other) poseCar(rival, { steer: 0, brk: 0, ...other }, dt); }

      if (camH === null) { camH = s.h; camY = s.y; }
      camH = wrap(camH + wrap(s.h - camH) * (1 - Math.exp(-dt * (cockpit ? 30 : 6))));
      camY += (s.y - camY) * (1 - Math.exp(-dt * (cockpit ? 40 : 9)));
      const fx = Math.sin(camH), fz = Math.cos(camH), rise = (s.air ? 0 : s.grade ?? 0) * 9;
      shake = Math.max(0, shake - dt * 1.8);
      const amp = shake * shake * 0.22, jx = Math.sin(t * 47) * amp, jy = Math.sin(t * 39 + 1) * amp, fast = Math.min(1, Math.abs(s.v) / 34);
      lens(base + (calm ? 0 : fast * fast * 9 + (s.boost > 0 ? 8 : 0)), dt);
      view.idle += view.held ? 0 : dt; if (!view.held && view.idle > 1.3 && Math.abs(s.v) > 3) { const k = Math.exp(-dt * 2.6); view.yaw *= k; view.pitch *= k; }
      if (cockpit) { const a = camH + view.yaw, b = Math.sin(-view.pitch * 0.8) * 20; camera.position.set(s.x + fx * eyeZ + jx, camY + eyeY + jy, s.z + fz * eyeZ); camera.lookAt(s.x + Math.sin(a) * 20, camY + 1.3 + rise * 2 + b, s.z + Math.cos(a) * 20); }
      else {
        // 출발 전 3초: 차 앞에서 시작해 옆을 지나 뒤로 돌아온다. 달릴 때는 뒤 7m에서 따라간다
        const intro = s.phase === 'countdown' && !calm && s.cd > 0.35 ? 1 - Math.min(1, (3 - s.cd) / 2.5) : 0, e = intro * intro * (3 - 2 * intro), turn = Math.min(1, Math.abs(view.yaw) / 1.2 + Math.abs(view.pitch)), a = camH + Math.PI - e * 2.5 + view.yaw, D = (7.1 - e * 1.1) * view.zoom * Math.cos(Math.max(0, view.pitch) * 0.85), X = Math.sin(a) * D, Z = Math.cos(a) * D, far = 9 * (1 - e) ** 3 * (1 - turn);
        const y = Math.max(camY + tall * (1 - e) + 3.05 * (0.55 + view.zoom * 0.45) - e * 1.75 - rise * 0.5 + Math.sin(view.pitch) * 7.1 * view.zoom, world.gridY(s.x + X, s.z + Z) + 0.8);
        camera.position.set(s.x + X + jx, y + jy, s.z + Z + jx); camera.lookAt(s.x + fx * far, camY + 1.15 + tall * 0.7 - e * 0.3 + rise * 0.6, s.z + fz * far);
      }
      follow(s.x, s.y, s.z, fx, fz); weather.update(dt, t, camera.position, s); spray(s, dt, dust); world.lod(camera.position);
      renderer.render(scene, camera);
    },
  };
  api.ready = Promise.race([
    Promise.all([mats.ready(), sky.ready, car.ready]).then(() => { if (disposed) return; camera.position.set(car.g.position.x, 4, car.g.position.z - 8); return renderer.compileAsync(scene, camera); }).catch(e => console.warn(e)),
    new Promise(done => setTimeout(done, 15000)),
  ]);
  return api;
}
