// 대기실 차 미리보기. 고른 차 한 대만 받아서 천천히 돌린다. 화면에서 사라지면 스스로 정리한다.
import * as THREE from 'three';
import { RoomEnvironment } from '/vendor/jsm/environments/RoomEnvironment.js';
import { buildCar } from './concept.js';

export function createShowroom({ quality = 'medium', spin = true } = {}) {
  const canvas = document.createElement('canvas'), R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setPixelRatio(Math.min(devicePixelRatio, 1.5)); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(27, 16 / 9, 0.1, 40), pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.03); scene.environment = env.texture; scene.environmentIntensity = 0.75;
  const sun = new THREE.DirectionalLight('#fff4e2', 2.6); sun.position.set(3, 6, 4); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 14 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 })); floor.receiveShadow = true; scene.add(floor);
  let car = null, key = '', yaw = 0.62, drag = null, last = 0, gone = 0, raf = 0, dead = false, still = false;
  const free = g => { g.removeFromParent(); g.traverse(o => { o.geometry?.dispose?.(); for (const m of o.material ? [o.material].flat() : []) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } }); };
  const draw = () => { const w = canvas.clientWidth || 480, h = canvas.clientHeight || 270, r = R.getPixelRatio(); if (canvas.width !== Math.floor(w * r) || canvas.height !== Math.floor(h * r)) { R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } cam.position.set(Math.sin(yaw) * 8.3, 2.4, Math.cos(yaw) * 8.3); cam.lookAt(0, 0.95, 0); R.render(scene, cam); };
  const loop = now => {
    if (dead) return; raf = requestAnimationFrame(loop); if (!canvas.isConnected) { if (!gone) gone = now; else if (now - gone > 1500) dispose(); return; } gone = 0;
    if (now - last < 32 || document.hidden) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; if (spin && !drag) yaw += dt * 0.35; else if (!drag && !still) return; still = false; draw();
  };
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, yaw }; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', e => { if (drag) yaw = drag.yaw - (e.clientX - drag.x) * 0.012; }); for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { drag = null; still = true; });
  function dispose() { dead = true; cancelAnimationFrame(raf); if (car) free(car.g); env.dispose(); pm.dispose(); R.dispose(); R.forceContextLoss(); api.dead = true; }
  const api = { canvas, dead: false, dispose, draw,
    async show(type, color) { const k = `${type}|${color}`; if (k === key) return; key = k; const c = buildCar(type, color, { quality }); await c.ready; if (dead || key !== k) return free(c.g); if (car) free(car.g); car = c; scene.add(c.g); still = true; canvas.classList.add('on'); } };
  raf = requestAnimationFrame(loop); return api;
}
