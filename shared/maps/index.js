import kaist from './kaist.js';
import wasteland from './wasteland.js';
import frozen from './frozen.js';
import jungle from './jungle.js';
import { loadMap } from '../track.js';

// 새 맵은 같은 형식의 데이터 파일을 만들어 여기에 추가하면 된다
export const MAPS = [kaist, wasteland, frozen, jungle];
const cache = new Map();
/** 맵은 불변이므로 한 번만 만든다 */
export function getTrack(id) {
  const data = MAPS.find(m => m.mapId === id);
  if (!data) throw new Error(`알 수 없는 맵: ${id}`);
  if (!cache.has(id)) cache.set(id, loadMap(data));
  return cache.get(id);
}
