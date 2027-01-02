import * as THREE from 'three';

// Small, deterministic textures are generated locally; no network assets are needed in a race.
export function grainTexture(size = 256) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(size, size);
  let seed = 17481;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const value = 190 + seed % 65;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value; pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 4;
  return texture;
}

export function surfaceMaterial({ roughness = .9, bumpScale = .04, offset = 0, side = THREE.FrontSide } = {}) {
  const grain = grainTexture();
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: .015, map: grain, bumpMap: grain, bumpScale, side,
    polygonOffset: !!offset, polygonOffsetFactor: -offset, polygonOffsetUnits: -offset * 2 });
}

export function environmentMap(renderer, lighting) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d'), gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, lighting.sky); gradient.addColorStop(.45, lighting.horizon);
  gradient.addColorStop(.53, '#e4e1da'); gradient.addColorStop(.58, lighting.hemiGround); gradient.addColorStop(1, '#22282c');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 512, 256);
  const glow = ctx.createRadialGradient(370, 65, 0, 370, 65, 44);
  glow.addColorStop(0, '#fff9eccc'); glow.addColorStop(1, '#ffffff00');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 512, 256);
  const texture = new THREE.CanvasTexture(canvas); texture.mapping = THREE.EquirectangularReflectionMapping; texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromEquirectangular(texture);
  texture.dispose(); pmrem.dispose();
  return target;
}

export function softParticle() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d'), gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(.2, '#ffffffc0'); gradient.addColorStop(1, '#ffffff00');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
