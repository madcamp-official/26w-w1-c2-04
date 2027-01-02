// 식생. 스캔한 실제 식물(assets/veg, CC0)을 여덟 방향에서 찍은 사진과 법선을 쓴다.
// 한 그루는 카메라를 바라보는 판 한 장이고, 보는 방향에 가까운 두 사진을 섞으므로 돌아가며 봐도 모양이 이어진다.
import * as THREE from 'three';
import { instances } from './kit.js';

// [사진, 폭, 높이(사진 칸의 비), 게임에서의 높이 m, 땅에 묻히는 비율]
const PLANT = {
  broadleaf: [['tree_a', 1.041, 7.2], ['tree_b', 1.265, 7.8]], cherry: [['tree_c', 1.465, 5.2], ['tree_a', 1.041, 5.6]],
  snowpine: [['pine_a', 0.646, 7.4], ['pine_b', 0.591, 7.4]], pine: [['pine_ag', 0.646, 8.4], ['pine_bg', 0.591, 9]], giant: [['giant', 1.265, 20]], palm: [['palm', 0, 6.6]],
  bush: [['bush', 0, 2.3]], fern: [['fern', 3.487, 0.95]], shrub: [['shrub', 1.365, 1.35]], quiver: [['quiver', 0.611, 5.2]], grass: [['grass', 0, 0.62]], drygrass: [['drygrass', 2.376, 0.72]],
};
const COMMON = `
  uniform vec3 uSun; uniform vec3 uBox; varying vec2 vA, vB; varying float vMix, vYaw; varying vec2 vQ; varying vec3 vSide, vFace;
  vec2 cellUv(float i, vec2 q) { i = mod(i, 8.0); return vec2((mod(i, 4.0) + q.x) / 4.0, 1.0 - (floor(i / 4.0) + 1.0 - q.y) / 2.0); }`;
const FACE = `
  vec3 iP = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz; float iK = length(instanceMatrix[0].xyz), iY = length(instanceMatrix[1].xyz);
  // 해가 보는 그림자 단계는 평행 투영이므로 방향만 쓴다
  vec2 D = projectionMatrix[3][3] == 1.0 ? vec2(viewMatrix[0][2], viewMatrix[2][2]) : (-transpose(mat3(viewMatrix)) * viewMatrix[3].xyz).xz - iP.xz; D = normalize(D + 1e-5);
  vSide = vec3(D.y, 0.0, -D.x); vFace = vec3(D.x, 0.0, D.y); vYaw = atan(-instanceMatrix[0].z, instanceMatrix[0].x);
  float f = (atan(D.x, D.y) - vYaw) / 6.2831853 * 8.0; vQ = uv; vec2 q = mix(vec2(0.004), vec2(0.996), uv); vA = cellUv(floor(f), q); vB = cellUv(floor(f) + 1.0, q); vMix = smoothstep(0.25, 0.75, fract(f));
  vec3 transformed = iP + vSide * position.x * iK + vec3(0.0, position.y * iY, 0.0);`;

export function createVegetation(mats, sunDir) {
  const { Q } = mats, sun = new THREE.Vector3(...sunDir).normalize(), made = new Map();
  const kind = ([name, aspect, height]) => {
    if (made.has(name + height)) return made.get(name + height);
    const map = mats.tex(`veg/${name}_d.webp`, { srgb: true }), nor = Q.normals ? mats.tex(`veg/${name.replace(/g$/, name.startsWith('pine') ? '' : 'g')}_n.webp`) : null, low = name === 'grass' || name === 'drygrass' || name === 'fern', W = height * (aspect || SHAPE[name]);
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const geo = new THREE.PlaneGeometry(W, height); geo.translate(0, height / 2 - height * 0.02, 0);
    const uni = { uSun: { value: sun.clone().multiplyScalar(low ? 0 : W * 0.55) }, uBox: { value: new THREE.Vector3(W, height, 0) }, tN: { value: nor } };
    const paint = (m, depth) => { m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}`).replace('#include <begin_vertex>', FACE)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;' + (depth ? '' : ' if (projectionMatrix[3][3] == 0.0 && length((viewMatrix * vec4(iP + vec3(0.0, 1.0, 0.0), 1.0)).xyz) < 3.4) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);')) // 카메라가 수풀 속에 들어가면 그 그루는 그리지 않는다
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed + uSun * iK, 1.0);'); // 자기 판에 스스로 그늘지지 않게 해 쪽으로 옮겨서 잰다
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}\nuniform sampler2D tN;`)
        .replace('#include <map_fragment>', `vec4 leaf = mix(texture2D(map, vA), texture2D(map, vB), vMix); vec2 tx = fwidth(vA) * vec2(textureSize(map, 0)); leaf.a *= 1.0 + clamp(log2(max(tx.x, tx.y)), 0.0, 4.0) * 0.28; diffuseColor *= leaf;`);
      if (!depth) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `float faceDirection = 1.0;
        ${nor ? 'vec3 on = mix(texture2D(tN, vA).xyz, texture2D(tN, vB).xyz, vMix) * 2.0 - 1.0; float cy = cos(vYaw), sy = sin(vYaw); on = vec3(on.x * cy + on.z * sy, on.y, on.z * cy - on.x * sy);' : 'vec3 on = vSide * (vQ.x - 0.5) * 1.6 + vec3(0.0, vQ.y + 0.1, 0.0) + vFace * 0.7;'}
        vec3 normal = normalize((viewMatrix * vec4(normalize(on + vec3(0.0, 0.12, 0.0)), 0.0)).xyz), nonPerturbedNormal = normal;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.30, 0.31, 0.24);'); // 잎을 지나온 빛
    }; m.customProgramCacheKey = () => `veg${depth}${!!nor}`; return m; };
    const o = { geo, mat: mats.keep(paint(new THREE.MeshLambertMaterial({ map, color: new THREE.Color(...(TONE[name] ?? [1, 1, 1])), alphaTest: 0.4, alphaToCoverage: Q.aa, side: THREE.DoubleSide }), false)), depth: mats.keep(paint(new THREE.MeshDepthMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide }), true)) };
    made.set(name + height, o); return o;
  };
  /** 반환값은 장면에 넣을 그룹. range를 주면 그 거리 안에서만 보인다 */
  return (type, list, { range, cast = true, tint } = {}) => {
    const K = PLANT[type]; if (!K || !list.length) return null; const out = new THREE.Group();
    K.forEach((k, v) => {
      const L = list.filter((_, i) => i % K.length === v); if (!L.length) return; const { geo, mat, depth } = kind(k);
      const g = instances(geo, L, { material: mat, cell: range ? 70 : 110, cast: cast && Q.shadow > 0, receive: true, tint, ...(range ? { range: [0, range] } : {}) }); for (const m of g.children) m.customDepthMaterial = depth; out.add(g);
    });
    return out;
  };
}
const SHAPE = { palm: 0.769, bush: 1.935, grass: 4.4 }, TONE = { grass: [2.1, 2.2, 1.7], fern: [0.8, 0.85, 0.75], tree_c: [0.86, 1, 0.8], drygrass: [1.25, 1.2, 1.1] };
