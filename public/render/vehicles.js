// 차량 외형. 물리 크기는 모두 같고 모양만 다르다. 로컬 +z가 앞.
import * as THREE from 'three';
import { Geo } from './kit.js';
import { softParticle } from './materials.js';

const D = '#1c2422', GL = '#8fb9c4', CR = '#f5e8cd';
const SHAPES = {
  sedan: { r: 0.36, w: 0.26, z: 1.35, x: 0.88, body: (g, c, c2) => g.box(1.82, 0.5, 4.4, c, 0, 0.66).box(1.84, 0.14, 4.42, c2, 0, 0.5).box(1.58, 0.26, 2.5, GL, 0, 1.03, -0.25).box(1.44, 0.3, 1.9, GL, 0, 1.27, -0.3).box(1.42, 0.08, 1.7, c, 0, 1.45, -0.3).box(0.06, 0.5, 2, c, 0.74, 1.15, -0.3).box(0.06, 0.5, 2, c, -0.74, 1.15, -0.3)
    .box(0.9, 0.16, 0.06, D, 0, 0.62, 2.21).box(0.44, 0.16, 0.08, '#fff8dc', 0.62, 0.78, 2.19).box(0.44, 0.16, 0.08, '#fff8dc', -0.62, 0.78, 2.19).box(0.2, 0.14, 0.24, c, 0.98, 1.05, 0.7).box(0.2, 0.14, 0.24, c, -0.98, 1.05, 0.7).box(0.6, 0.16, 0.05, CR, 0, 0.66, -2.22) },
  buggy: { r: 0.52, w: 0.42, z: 1.5, x: 1.02, body: (g, c, c2) => { g.box(1.3, 0.4, 3.6, c, 0, 0.85).box(0.9, 0.3, 1.1, c, 0, 1.02, 1.7, 0.18).box(1.5, 0.12, 2.2, '#6d4a34', 0, 0.62, 0).box(0.9, 0.5, 0.8, D, 0, 1.15, -1.5).cyl(0.12, 0.12, 0.9, '#8d8f88', 0.42, 1.55, -1.7, [-0.3, 0, 0], 6).cyl(0.12, 0.12, 0.9, '#8d8f88', -0.42, 1.55, -1.7, [-0.3, 0, 0], 6);
    for (const s of [-1, 1]) g.box(0.1, 1.2, 0.1, c2, s * 0.68, 1.55, 0.75, 0.35).box(0.1, 1.2, 0.1, c2, s * 0.68, 1.55, -0.8, -0.2).box(0.1, 0.1, 1.5, c2, s * 0.68, 2.1, -0.1).box(0.1, 0.1, 1.7, c2, s * 0.8, 1.1, 0).cyl(0.17, 0.17, 0.12, '#fff3c0', s * 0.35, 2.25, 0.55, [1.57, 0, 0], 8).box(0.5, 0.5, 0.45, '#3a302a', s * 0.33, 1.25, -0.35);
    return g.box(1.4, 0.1, 0.1, c2, 0, 2.1, 0.6).box(1.4, 0.1, 0.1, c2, 0, 2.1, -0.85).box(1.3, 0.08, 1.2, c, 0, 2.17, -0.15).box(1.7, 0.14, 0.14, '#8d8f88', 0, 0.75, 2.3).box(0.5, 0.3, 0.1, CR, 0, 1.25, 1.4, -0.9); } },
  rally: { r: 0.38, w: 0.3, z: 1.3, x: 0.9, body: (g, c, c2) => { g.box(1.85, 0.55, 4.1, c, 0, 0.68).box(1.87, 0.18, 4.12, c2, 0, 0.56).box(1.55, 0.52, 1.95, GL, 0, 1.2, -0.25).box(1.58, 0.1, 1.75, c, 0, 1.5, -0.25).box(0.5, 0.03, 1.25, c2, 0, 0.97, 1.35).box(0.5, 0.03, 1.7, c2, 0, 1.57, -0.25).box(1.8, 0.1, 0.45, c2, 0, 1.55, -1.95).box(0.1, 0.55, 0.3, D, 0.75, 1.25, -1.9).box(0.1, 0.55, 0.3, D, -0.75, 1.25, -1.9).box(0.6, 0.18, 0.5, D, 0, 1.65, 0.25);
    for (let i = 0; i < 4; i++) g.cyl(0.15, 0.15, 0.12, '#fff3c0', -0.57 + i * 0.38, 0.98, 2.05, [1.57, 0, 0], 8); return g.box(2, 0.3, 0.9, c, 0, 0.72, 1.3).box(2, 0.3, 0.9, c, 0, 0.72, -1.3).box(0.5, 0.35, 0.04, CR, 0.95, 0.8, 0).box(0.04, 0.4, 0.7, CR, 0.95, 0.8, 0).box(0.04, 0.4, 0.7, CR, -0.95, 0.8, 0); } },
  jeep: { r: 0.48, w: 0.36, z: 1.35, x: 0.95, body: (g, c, c2) => { g.box(1.75, 0.6, 3.9, c, 0, 0.95).box(1.5, 0.28, 1.3, c, 0, 1.36, 1.2).box(1.6, 0.6, 0.08, GL, 0, 1.75, 0.5, -0.12).box(1.7, 0.09, 2.1, c2, 0, 2.15, -0.65).box(2.15, 0.14, 1.1, D, 0, 1.05, 1.35).box(2.15, 0.14, 1.1, D, 0, 1.05, -1.35).box(0.14, 0.9, 0.05, D, 0, 1.15, 1.97).box(1.2, 0.5, 0.06, D, 0, 1.15, 1.96);
    for (let i = 0; i < 5; i++) g.box(0.1, 0.44, 0.08, CR, -0.4 + i * 0.2, 1.15, 1.98); for (const s of [-1, 1]) g.cyl(0.17, 0.17, 0.1, '#fff3c0', s * 0.68, 1.2, 1.98, [1.57, 0, 0], 8).box(0.09, 0.9, 0.09, c2, s * 0.78, 1.7, -1.65).box(0.09, 0.9, 0.09, c2, s * 0.78, 1.7, 0.42, -0.12);
    return g.cyl(0.46, 0.46, 0.3, D, 0, 1.25, -2.1, [1.57, 0, 0], 10).box(1.9, 0.2, 0.2, '#4b5556', 0, 0.72, 2.1).cyl(0.06, 0.06, 1.3, D, 0.95, 2, 0.35, [0, 0, 0], 5).box(1.2, 0.35, 0.9, '#8a6840', 0, 2.38, -0.8); } },
};
function coachwork(sections, base = .4, shoulder = .75) {
  const vertices = [], indices = [];
  for (const [z, w, y] of sections) {
    for (const [x, h] of [[-.83 * w, base], [-w, base + .1], [-w, shoulder], [-.91 * w, y], [-.64 * w, y + .025], [0, y + .04], [.64 * w, y + .025], [.91 * w, y], [w, shoulder], [w, base + .1], [.83 * w, base], [0, base]]) vertices.push(x, h, z);
  }
  for (let i = 0; i < sections.length - 1; i++) for (let j = 0; j < 12; j++) {
    const a = i * 12 + j, b = i * 12 + (j + 1) % 12, c = b + 12, d = a + 12;
    indices.push(a, b, d, b, c, d);
  }
  for (let i = 1; i < 11; i++) { indices.push(0, i + 1, i); const a = (sections.length - 1) * 12; indices.push(a, a + i, a + i + 1); }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function detailedBody(type, color, ghost) {
  const rally = type === 'rally', paint = new THREE.MeshPhysicalMaterial({ color, metalness: .32, roughness: .24, clearcoat: 1, clearcoatRoughness: .16, envMapIntensity: 1.2, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: '#111820', roughness: .67, metalness: .2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#203746', metalness: .35, roughness: .11, clearcoat: 1, envMapIntensity: 1.5, side: THREE.DoubleSide });
  const silver = new THREE.MeshStandardMaterial({ color: '#aeb8be', metalness: .85, roughness: .24 });
  const stripe = new THREE.MeshStandardMaterial({ color: rally ? '#ec432c' : '#18232e', roughness: .36, metalness: .18 });
  const white = new THREE.MeshStandardMaterial({ color: '#eef2f3', roughness: .32, metalness: .22 });
  const body = new THREE.Mesh(coachwork([[-2.12, .73, .82], [-1.91, .88, .95], [-1.3, .95, 1.01], [-.55, .9, 1.02], [.6, .91, .99], [1.3, .96, .94], [1.9, .87, .83], [2.12, .72, .76]]), paint);
  const box = (w, h, d, material, x, y, z, rx = 0, ry = 0) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, 0); body.add(mesh); return mesh; };
  const cabin = new THREE.Mesh(coachwork([[-1.45, .72, 1.06], [-.85, .65, 1.47], [.36, .65, 1.47], [1.12, .73, 1.04]], .97, 1.03), glass); body.add(cabin);
  box(1.31, .045, 1.22, paint, 0, 1.515, -.25);
  box(1.72, .13, 4.13, black, 0, .43, 0);
  box(1.66, .15, .1, black, 0, .55, 2.12);
  box(1.12, .22, .055, black, 0, .7, 2.135);
  box(1.7, .1, .13, black, 0, .49, -2.12);
  box(.65, .2, .065, black, 0, .7, -2.14);
  for (const s of [-1, 1]) {
    // Window pillars, door handles, mirrors and wheel arch trim.
    box(.035, .48, .055, paint, s * .73, 1.26, .75, -.82);
    box(.035, .44, .045, black, s * .69, 1.25, -.15);
    box(.04, .48, .06, paint, s * .73, 1.25, -1.12, .73);
    box(.055, .035, .17, silver, s * .914, 1.01, -.47);
    box(.22, .12, .26, paint, s * 1.01, 1.1, .65);
    box(.025, .085, .2, silver, s * 1.125, 1.1, .65);
    box(.06, .15, 2.5, black, s * .93, .48, 0);
    for (const z of [-1.3, 1.3]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(.44, .055, 8, 28, Math.PI), rally ? black : paint);
      arch.rotation.y = Math.PI / 2; arch.position.set(s * .95, .38, z); body.add(arch);
    }
    const lamp = new THREE.MeshStandardMaterial({ color: '#e7eff3', emissive: '#e2eaff', emissiveIntensity: 1.5, metalness: .35, roughness: .1 });
    box(.43, .13, .075, black, s * .61, .85, 1.99);
    box(.35, .075, .08, lamp, s * .61, .86, 2.03);
    box(.035, .14, .085, lamp, s * .8, .79, 1.97);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .22, 16), silver); exhaust.rotation.x = Math.PI / 2; exhaust.position.set(s * .64, .45, -2.12); body.add(exhaust);
  }
  if (rally) {
    box(.48, .015, .98, white, 0, .992, 1.36, .1);
    box(.12, .02, 1.08, stripe, -.15, 1.003, 1.36, .1);
    box(.12, .015, 1.22, stripe, -.15, 1.545, -.25);
    box(.36, .03, .32, black, 0, 1.57, -.1);
    box(1.9, .085, .44, black, 0, 1.63, -1.86);
    box(1.8, .025, .1, stripe, 0, 1.685, -1.69);
    for (const s of [-1, 1]) { box(.06, .55, .18, black, s * .71, 1.31, -1.85); box(.02, .28, 1.25, white, s * .952, .76, -.1); box(.026, .075, 1.4, stripe, s * .955, .63, -.1); }
  }
  const plateCanvas = document.createElement('canvas'); plateCanvas.width = 256; plateCanvas.height = 64;
  const ctx = plateCanvas.getContext('2d'); ctx.fillStyle = '#dbe2e3'; ctx.fillRect(0, 0, 256, 64); ctx.fillStyle = '#18202c'; ctx.font = '700 38px sans-serif'; ctx.textAlign = 'center'; ctx.fillText("WHO'S  03", 128, 46);
  const plateTexture = new THREE.CanvasTexture(plateCanvas); plateTexture.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.52, .13), new THREE.MeshStandardMaterial({ map: plateTexture, roughness: .5 })); plate.position.set(0, .72, -2.181); plate.rotation.y = Math.PI; body.add(plate);
  body.traverse(mesh => { if (mesh.isMesh) { mesh.castShadow = !ghost; mesh.receiveShadow = true; mesh.material.userData.vehicle = true; if (ghost) { mesh.material.transparent = true; mesh.material.opacity = .28; mesh.material.depthWrite = false; } } });
  return body;
}

export function buildCar(type, color, { ghost = false, second = '#f5e8cd' } = {}) {
  const S = SHAPES[type] ?? SHAPES.rally, g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .2, ...(ghost ? { transparent: true, opacity: 0.35, depthWrite: false } : {}) }); mat.userData.vehicle = true;
  const body = ['sedan', 'rally'].includes(type) ? detailedBody(type, color, ghost) : S.body(new Geo(), color, second).mesh(mat, { cast: !ghost }); g.add(body);
  const tail = new THREE.MeshStandardMaterial({ color: '#7a1c10', emissive: '#db2a16', emissiveIntensity: .35, roughness: .25, transparent: ghost, opacity: ghost ? 0.35 : 1 }); tail.userData.vehicle = true;
  for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), tail); t.position.set(s * 0.64, type === 'sedan' ? 0.78 : 0.95, type === 'sedan' ? -2.22 : -2.06); g.add(t); }
  const tireMaterial = new THREE.MeshStandardMaterial({ color: '#141619', roughness: .97, transparent: ghost, opacity: ghost ? .28 : 1 }); tireMaterial.userData.vehicle = true;
  const tireGeometry = new THREE.TorusGeometry(S.r * .78, S.r * .22, 10, 36); tireGeometry.scale(1, 1, S.w / (S.r * .44)); tireGeometry.rotateY(Math.PI / 2);
  const wheelGeometry = new Geo().cyl(S.r * .62, S.r * .62, S.w + .01, '#3b444c', 0, 0, 0, [0, 0, Math.PI / 2], 28);
  for (let i = 0; i < 10; i++) wheelGeometry.box(S.w + .03, S.r * .085, S.r * .94, '#c5cbd0', 0, 0, 0, i * Math.PI / 5);
  wheelGeometry.cyl(S.r * .18, S.r * .18, S.w + .04, '#e3e7e9', 0, 0, 0, [0, 0, Math.PI / 2], 16);
  const rim = wheelGeometry.build();
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const w = new THREE.Group(), spin = new THREE.Group(), tire = new THREE.Mesh(tireGeometry, tireMaterial), hub = new THREE.Mesh(rim, mat);
    tire.castShadow = hub.castShadow = !ghost; spin.add(tire, hub); w.add(spin); w.position.set(x * S.x, S.r, z * S.z); g.add(w); return { w, spin, r: S.r };
  });
  if (!ghost) {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.8), new THREE.MeshBasicMaterial({ color: '#000000', map: softParticle(), transparent: true, opacity: .3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = .025; shadow.material.userData.vehicle = true; g.add(shadow);
  }
  return { g, body, wheels, tail };
}
/** 상태(위치, 자세, 조향)를 차량 모델에 반영한다 */
export function poseCar(car, s, dt) {
  const k = Math.min(1, dt * 10), slope = s.air ? Math.atan2(s.vy ?? 0, Math.max(6, Math.abs(s.v))) * 0.6 : Math.atan(s.grade ?? 0);
  car.g.position.set(s.x, s.y, s.z); car.g.rotation.order = 'YXZ'; car.g.rotation.y = s.h;
  car.g.rotation.x += (-slope - car.g.rotation.x) * k;
  car.body.rotation.z += (-(s.steer ?? 0) * Math.min(1, Math.abs(s.v) / 20) * 0.06 - car.body.rotation.z) * k;
  car.body.rotation.x += ((s.brk ?? 0) * Math.min(1, Math.abs(s.v) / 12) * 0.03 - car.body.rotation.x) * k;
  car.wheels.forEach(({ w, spin, r }, i) => { if (i < 2) w.rotation.y = -(s.steer ?? 0) * 0.45; spin.rotation.x += s.v * dt / r; });
  car.tail.color.set((s.brk ?? 0) > 0.1 ? '#ff3a1c' : '#7a1c10');
  car.tail.emissiveIntensity = (s.brk ?? 0) > .1 ? 2 : .35;
}
