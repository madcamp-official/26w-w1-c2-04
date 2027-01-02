import * as THREE from 'three';
import { instances } from './kit.js';

const species = {
  broadleaf: { column: 0, width: 5.5, height: 7 },
  cherry: { column: 0, width: 4.6, height: 5.5 },
  snowpine: { column: 1, width: 4.2, height: 7 },
  giant: { column: 2, width: 12, height: 20 },
  palm: { column: 3, width: 6.5, height: 9 },
};

/** Crossed alpha cutout planes retain dense leaf detail while keeping forests inexpensive. */
export function createVegetation() {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: .45, opacity: 0, vertexColors: false });
  material.map = new THREE.TextureLoader().load('/img/vegetation-atlas.webp', () => { material.opacity = 1; });
  material.map.colorSpace = THREE.SRGBColorSpace; material.map.anisotropy = 4;
  const geometries = new Map();
  return (type, list) => {
    const spec = species[type]; if (!spec || !list.length) return null;
    if (!geometries.has(type)) {
      const positions = [], uv = [], indices = [], count = 3;
      for (let i = 0; i < count; i++) {
        const angle = i * Math.PI / count, x = Math.cos(angle) * spec.width / 2, z = Math.sin(angle) * spec.width / 2, base = positions.length / 3;
        positions.push(-x, -.25, -z, x, -.25, z, x, spec.height, z, -x, spec.height, -z);
        // Trim the gutters so a neighboring tree cannot bleed into the cutout.
        const left = spec.column / 4 + .015, right = (spec.column + 1) / 4 - .015;
        uv.push(left, 0, right, 0, right, 1, left, 1);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals(); geometries.set(type, geometry);
    }
    const group = instances(geometries.get(type), list, { cast: false, material });
    group.traverse(mesh => { if (mesh.isMesh) mesh.receiveShadow = true; });
    return group;
  };
}
