// 길 위의 아이템 상자와 차를 감싸는 보호막. 무엇이 들었는지는 서버만 알기 때문에 상자는 모두 같은 모양이다.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '/vendor/jsm/geometries/RoundedBoxGeometry.js';
import { softParticle } from './materials.js';

function face() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#15191f'; x.fillRect(0, 0, 256, 256); const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, '#ff8a3c'); g.addColorStop(1, '#ff4d12'); x.strokeStyle = g; x.lineWidth = 20; x.beginPath(); x.roundRect(18, 18, 220, 220, 38); x.stroke();
  x.fillStyle = '#f6f1e4'; x.font = 'italic 900 168px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 126, 138); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** items: [{ s, d }]. update(taken, dt, t): 먹은 상자는 튀어 오르며 사라진다 */
export function createBoxes(track, items, mats) {
  const root = new THREE.Group(); if (!items?.length) return { root, update() {} };
  const map = face(), box = new RoundedBoxGeometry(0.95, 0.95, 0.95, 3, 0.13), skin = mats.keep(new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.1, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55 })), ring = new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2);
  const glow = mats.keep(new THREE.SpriteMaterial({ map: softParticle(), color: '#ff8a45', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })), mark = mats.keep(new THREE.MeshBasicMaterial({ color: '#ffb27a', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -14 }));
  const list = items.map(({ s, d }, i) => { const q = track.at(0, s, d), g = new THREE.Group(), b = new THREE.Mesh(box, skin), h = new THREE.Sprite(glow), r = new THREE.Mesh(ring, mark); b.castShadow = true; h.scale.setScalar(3); h.position.y = b.position.y = 1.1; r.position.y = 0.05; r.rotation.set(-Math.atan(q.grade ?? 0), q.h, 0, 'YXZ'); g.add(b, h, r); g.position.set(q.x, q.y, q.z); root.add(g); return { g, b, h, r, p: 0, i }; });
  return { root, restart() { for (const o of list) o.p = 0; }, update(taken, dt, t) {
    for (const o of list) { o.p = taken?.[o.i] ? Math.min(1, o.p + dt * 3) : 0; o.g.visible = o.p < 1; if (!o.g.visible) continue; const k = Math.sin(Math.min(1, o.p * 1.3) * Math.PI) * 0.5 + 1 - o.p; o.b.rotation.y = t * 1.6 + o.i + o.p * 9; o.b.rotation.z = 0.16; o.b.position.y = o.h.position.y = 1.1 + Math.sin(t * 2.4 + o.i) * 0.12 + o.p * 1.9; o.b.scale.setScalar(Math.max(0.01, k)); o.h.scale.setScalar(3 + o.p * 4); o.r.visible = o.p === 0; }
  } };
}
/** 보호막: 가장자리가 밝은 얇은 막. 끝나기 1초 전부터 깜빡인다 */
export function createShield(mats) {
  const u = { k: { value: 0 }, t: { value: 0 } }, m = mats.keep(new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n,v,p;void main(){vec4 q=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-q.xyz);p=position;gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform float k,t;varying vec3 n,v,p;void main(){float f=pow(1.-abs(dot(n,v)),2.4),w=smoothstep(.92,1.,sin(p.y*5.-t*5.));gl_FragColor=vec4(vec3(.35,.8,1.),(f*1.3+w*.22+.07)*k);}' }));
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m); o.scale.set(1.75, 1.45, 2.9); o.visible = false; let a = 0;
  return { o, update(s, dt) { const on = s.shield > 0; a += ((on ? 1 : 0) - a) * Math.min(1, dt * 9); o.visible = a > 0.02; if (!o.visible) return; u.t.value += dt; u.k.value = a * (on && s.shield < 1 ? 0.55 + 0.45 * Math.sin(u.t.value * 22) : 1); o.position.set(s.x, s.y + 0.75, s.z); o.rotation.y = s.h; } };
}
