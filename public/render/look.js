// 맵별 겉모습. 주행에 쓰는 값은 shared/maps에 있고, 여기 있는 것은 그림에만 쓴다 (바꿔도 기록과 리플레이에 영향이 없다).
// sunDir은 하늘 사진의 해 방위에 맞췄다.
const sun = (azimuth, height, r = 110) => { const a = azimuth * Math.PI / 180, e = height * Math.PI / 180; return [Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r]; };

export const LOOK = {
  kaist: {
    light: { sky: '#8fbad6', horizon: '#e6dcc8', sun: '#ffe2b4', sunPower: 3.1, sunDir: sun(36, 30), hemiSky: '#c6d6e6', hemiGround: '#5f6048', hemi: 0.3, envPower: 0.6, skyPower: 1.0, exposure: 0.92 },
    weather: { fog: '#cdd3cf', near: 190, far: 760, particles: { type: 'petal', count: 60 } },
    terrain: { ground: 'grass', rock: 'greyrock', shoulder: 'grass', size: 4, tint: '#c3bb9c' },
    avenue: [['broadleaf', 15, 2.6, [0.95, 1.45]], ['pine', 33, 7, [0.9, 1.35]], ['pine', 24, 15, [0.9, 1.5]]],
    line: '#d9d6cc', centre: '#d8a326', kerb: ['#c9c9c4', '#b9b9b4'], sidewalk: true, grass: { count: 5200, color: ['#ffffff', '#e9f0cf', '#f6efcf'], scale: [0.3, 0.6] },
  },
  wasteland: {
    light: { sky: '#c9b394', horizon: '#ecd0a4', sun: '#ffcf94', sunPower: 4.0, sunDir: sun(36, 33), hemiSky: '#f1dcc0', hemiGround: '#9a5c38', hemi: 0.85, envPower: 0.75, skyPower: 1.0, exposure: 0.98 },
    weather: { fog: '#dcb58a', near: 110, far: 720, particles: { type: 'dust', count: 620 }, gust: { period: 44, length: 13, near: 2, far: 78, storm: true }, sheets: { color: '#e9bd8a', count: 46 } },
    terrain: { ground: 'redsand', rock: 'redrock', shoulder: 'desertroad', size: 6, rockSize: 13, tint: '#cfd6dc', rockTint: '#dcd8d4' },
    line: '#b79a76', centre: '#b79a76', kerb: ['#8d5a40', '#a5795a'], grass: { type: 'drygrass', count: 2600, color: ['#ffffff', '#f2dfc0', '#ffeecf'], scale: [0.6, 1.3], dry: true },
    extras: [{ type: 'overpass', p: 5.2 }, { type: 'overpass', p: 25.2 }],
  },
  frozen: {
    light: { sky: '#8fb4d4', horizon: '#e3eef5', sun: '#fff0dc', sunPower: 2.7, skyBand: 0.625, sunDir: [-60, 46, -30], hemiSky: '#cfe2f5', hemiGround: '#8b9db0', hemi: 0.6, envPower: 0.7, skyPower: 0.92, exposure: 0.86 },
    weather: { fog: '#c3d2df', near: 70, far: 520, particles: { type: 'snow', count: 650 }, gust: { period: 30, length: 8, near: 26, far: 170 }, sheets: { color: '#ffffff', count: 34 } },
    terrain: { ground: 'snow', rock: 'greyrock', shoulder: 'snowroad', size: 7, rockSize: 11, tint: '#f3f7fb', rough: 0.82 },
    avenue: [['snowpine', 17, 5, [0.9, 1.5]], ['snowpine', 13, 12, [1.0, 1.9]], ['snowpine', 15, 22, [1.1, 2.1]]],
    line: '#ffffff', centre: '#e9edf0', kerb: ['#1b2f52', '#e6ebef'], grass: { type: 'drygrass', count: 1100, color: ['#e6e0d4', '#d8d2c6'], scale: [0.5, 0.95], dry: true },
  },
  jungle: {
    light: { sky: '#9fb7b0', horizon: '#dfe6cf', sun: '#ffe2a0', sunPower: 4.4, sunDir: sun(43, 50), hemiSky: '#c4d8c4', hemiGround: '#39452a', hemi: 0.5, envPower: 0.55, skyPower: 1.25, exposure: 0.95 },
    weather: { fog: '#b3bd9c', near: 35, far: 330, particles: { type: 'leaf', count: 130 } },
    terrain: { ground: 'jungle', rock: 'mossrock', shoulder: 'dirt', size: 5, rockSize: 9, tint: '#a8a07c', rockTint: '#c4c4a4' },
    avenue: [['palm', 23, 3.5, [0.8, 1.25]], ['giant', 27, 6.5, [0.75, 1.15]], ['broadleaf', 15, 8, [1.1, 1.9]], ['giant', 21, 17, [0.9, 1.4]], ['palm', 19, 13, [0.9, 1.4]], ['broadleaf', 13, 26, [1.5, 2.6]], ['giant', 24, 36, [1, 1.6]]], shafts: 46,
    line: '#c9a874', centre: '#c9a874', kerb: ['#6b4a2c', '#8a6a45'], grass: { count: 5200, color: ['#cfd6a8', '#b9c795', '#dcd9a6'], scale: [0.7, 1.5] },
    falls: [{ p: 18.32, side: 1, d: 17, look: 62, size: { tall: 27, wide: 13 } }],
    extras: [{ type: 'logarch', p: 3.9 }, { type: 'logarch', p: 28.2 }, { type: 'temple', p: 10.2, side: 1, d: 26 }, { type: 'temple', p: 22.9, side: -1, d: 24 }],
  },
};
/** 노면 종류 → 재질 */
export const SURFACE_LOOK = {
  asphalt: { name: 'asphalt', size: 5, rough: 0.86, tint: '#d9dbdd', hard: true }, broken: { name: 'asphalt', size: 6, rough: 0.92, tint: '#c9ab92', ruts: 0.35, rutColor: '#5a3d2c' },
  dirt: { name: 'dirt', size: 4, rough: 0.95, ruts: 0.45, rutColor: '#35261a', wet: 0.35 }, sand: { name: 'redsand', size: 5, rough: 0.97, ruts: 0.3, rutColor: '#6d4029' },
  snow: { name: 'snowroad', size: 6, rough: 0.72, tint: '#e9f4f4', ruts: 0.62, rutColor: '#3d444b' }, ice: { name: 'snow', size: 8, rough: 0.14, metal: 0.12, tint: '#8fb0c2', bump: 0.25 },
  mud: { name: 'mud', size: 4, rough: 0.7, ruts: 0.6, rutColor: '#1d140d', wet: 1, bump: 1.3 }, wood: { name: 'planks', size: 2.6, rough: 0.85, along: true, hard: true }, water: { name: 'mud', size: 5, rough: 0.05, metal: 0.1, tint: '#7f9c90', bump: 0.35 },
};
