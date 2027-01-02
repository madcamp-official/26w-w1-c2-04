import * as THREE from 'three';
import { wrap } from '/shared/track.js';
import { buildWorld } from './render/world.js';
import { buildCar, poseCar } from './render/vehicles.js';
import { createWeather, createSpray } from './render/weather.js';
import { environmentMap } from './render/materials.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

/** 캔버스 하나에 맵 하나. 맵이 바뀌면 dispose 후 다시 만든다. */
export function createScene(canvas, track, { quality = 1, color } = {}) {
  const { data } = track, L = data.lightingConfig;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality >= 1, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, quality >= 1 ? 1.5 : 1);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .98;
  renderer.shadowMap.enabled = quality >= 1;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.4, 2400);
  const environment = environmentMap(renderer, L); scene.environment = environment.texture; scene.environmentIntensity = .7;
  const c = document.createElement('canvas'); c.width = 2; c.height = 128; const g2 = c.getContext('2d'), gr = g2.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, L.sky); gr.addColorStop(0.55, L.horizon); gr.addColorStop(1, data.weatherConfig.fog); g2.fillStyle = gr; g2.fillRect(0, 0, 2, 128);
  scene.background = new THREE.CanvasTexture(c); scene.background.colorSpace = THREE.SRGBColorSpace;
  let disposed = false;
  const panorama = data.mapId === 'frozen' ? new THREE.TextureLoader().load('/img/alpine-panorama.webp', texture => {
    if (disposed) return texture.dispose();
    texture.mapping = THREE.EquirectangularReflectionMapping; texture.colorSpace = THREE.SRGBColorSpace;
    scene.background.dispose(); scene.background = texture;
  }) : null;
  scene.add(new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemi));
  const sun = new THREE.DirectionalLight(L.sun, L.sunPower), dir = new THREE.Vector3(...L.sunDir);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, far: 220 });
  scene.add(sun, sun.target);
  const world = buildWorld(track, quality); scene.add(world.root);
  const weather = createWeather(scene, data.weatherConfig, quality), spray = createSpray(scene);

  const car = buildCar(data.vehicleType, color ?? data.vehicleColor), ghost = buildCar(data.vehicleType, '#ffffff', { ghost: true });
  let rival = null;
  ghost.g.visible = false; scene.add(car.g, ghost.g);

  let cockpit = false, shake = 0, camH = null, camY = null, t = 0, slow = 0, frames = 0;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 78 : 62; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);

  const follow = (x, y, z, fx, fz) => { sun.target.position.set(x + fx * 22, y, z + fz * 22); sun.position.copy(sun.target.position).add(dir); };
  function world_(s, dt) {
    world.blockers.forEach((b, i) => { b.p = s.solved?.[i] ? Math.min(1, b.p + dt / 1.1) : 0; if (Math.hypot(b.g.position.x - s.x, b.g.position.z - s.z) < 420) b.update(b.p, t); });
    world.obstacles.forEach((h, i) => { h.p = s.hit?.[i] && !h.oil ? Math.min(1, h.p + dt * 2) : 0; h.g.visible = h.p < 1; h.g.position.y = h.y + Math.sin(h.p * Math.PI) * 3; h.g.rotation.z = h.p * 5; });
    world.cps.forEach((ms, i) => ms.forEach(m => { const on = i === (s.cp ?? 0); m.visible = on || i === (s.cp ?? 0) - 1; m.material.color.set(on ? '#f36c32' : '#9ed6b5'); m.material.opacity = on ? 0.14 + Math.sin(t * 4) * 0.05 : 0.12; }));
    world.anim.forEach(f => f(dt, t));
  }
  /** 느린 기기에서는 해상도 → 그림자 순으로 자동으로 낮춘다 */
  function adapt(dt) {
    if (++frames < 90) return;
    slow = dt > 0.029 ? slow + 1 : Math.max(0, slow - 1);
    if (slow < 50) return;
    slow = 0;
    if (ratio > 0.8) { ratio = Math.max(0.75, ratio - 0.25); renderer.setPixelRatio(ratio); resize(); } else if (sun.castShadow) sun.castShadow = false;
  }

  return {
    mapId: track.id, get gust() { return weather.gust; }, renderer,
    toggleCam() { cockpit = !cockpit; },
    bump(v) { if (!calm) shake = v; },
    setColor(c2) { if (c2) car.body.material.color.set(c2); },
    restart() { camH = camY = null; world.blockers.forEach(b => { b.p = 0; }); world.obstacles.forEach(h => { h.p = 0; }); },
    dispose() {
      disposed = true; ro.disconnect();
      const materials = new Set(), textures = new Set();
      scene.traverse(o => {
        o.geometry?.dispose?.(); if (o.isInstancedMesh) o.dispose();
        for (const material of o.material ? [o.material].flat() : []) materials.add(material);
      });
      for (const material of materials) {
        // Cached world materials and prefabs are shared between races.
        if (!material.userData.vehicle && !material.map && !material.bumpMap) continue;
        for (const value of Object.values(material)) if (value?.isTexture && value !== environment.texture) textures.add(value);
        material.dispose();
      }
      textures.forEach(texture => texture.dispose()); scene.background?.dispose(); panorama?.dispose(); environment.dispose(); renderer.dispose();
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
      follow(p.x, p.y, p.z, 0, 0); weather.update(dt, t % 15, camera.position); spray({ ...p, v: 13 }, dt, data.terrain.corridor);
      renderer.render(scene, camera);
    },
    render(s, dt, { trace, other, otherColor } = {}) {
      t += dt; adapt(dt);
      poseCar(car, s, dt); world_(s, dt);
      const gi = Math.floor(s.time * 10), a = trace?.[gi], b = trace?.[gi + 1];
      ghost.g.visible = !!(a && b) && s.phase === 'race';
      if (ghost.g.visible) { const f = s.time * 10 - gi, m = i => a[i] + (b[i] - a[i]) * f; ghost.g.position.set(m(0), m(3), m(1)); ghost.g.rotation.y = a[2] + wrap(b[2] - a[2]) * f; }
      if (other && !rival) { rival = buildCar(data.vehicleType, otherColor); scene.add(rival.g); }
      if (rival) { rival.g.visible = !!other; if (other) poseCar(rival, { steer: 0, brk: 0, ...other }, dt); }

      if (camH === null) { camH = s.h; camY = s.y; }
      camH = wrap(camH + wrap(s.h - camH) * (1 - Math.exp(-dt * (cockpit ? 30 : 6))));
      camY += (s.y - camY) * (1 - Math.exp(-dt * (cockpit ? 40 : 9)));
      const fx = Math.sin(camH), fz = Math.cos(camH), rise = (s.air ? 0 : s.grade ?? 0) * 9;
      shake = Math.max(0, shake - dt * 1.6);
      const j = () => (Math.random() - 0.5) * shake;
      if (cockpit) { camera.position.set(s.x + fx * 0.5 + j(), camY + 1.75 + j(), s.z + fz * 0.5); camera.lookAt(s.x + fx * 20, camY + 1.3 + rise * 2, s.z + fz * 20); }
      else { const y = Math.max(camY + 3.5 - rise * 0.5, world.gridY(s.x - fx * 7.5, s.z - fz * 7.5) + 1); camera.position.set(s.x - fx * 7.5 + j(), y + j(), s.z - fz * 7.5 + j()); camera.lookAt(s.x + fx * 9, camY + 1.1 + rise * 0.6, s.z + fz * 9); }
      follow(s.x, s.y, s.z, fx, fz); weather.update(dt, t, camera.position); spray(s, dt, data.terrain.corridor);
      renderer.render(scene, camera);
    },
  };
}
