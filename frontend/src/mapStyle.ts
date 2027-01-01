// 배경 지도와 확대 단계.
import { setWorkerUrl } from 'maplibre-gl'
import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import { nightUrl } from './sun'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapLevel, Place, PlaceLevel } from './api'

// MapLibre는 지도 계산을 별도 작업자(worker)에 맡긴다. 그 파일의 위치를 알려 준다.
setWorkerUrl(workerUrl)

// 확대 정도가 이 값을 넘으면 국내를 시도, 시군구로 나눈다.
const SIDO_ZOOM = 5
const SIGUNGU_ZOOM = 8

export function levelOfZoom(zoom: number): MapLevel {
  if (zoom >= SIGUNGU_ZOOM) return 'sigungu'
  if (zoom >= SIDO_ZOOM) return 'sido'
  return 'country'
}

// 검색 결과로 옮겨 갈 때, 장소가 넓을수록 덜 확대한다.
export const FOCUS_ZOOM: Record<PlaceLevel, number> = {
  country: 3.5,
  sido: 7,
  sigungu: 9,
  city: 9,
}

/** 지도가 움직여 갈 곳. 같은 장소를 다시 골라도 움직이도록 매번 새 객체로 만든다. */
export interface Focus {
  place: Place
}

const LAND = '#1b2c42'
const WATER = '#0a1a31'
const FOREST = '#1b3a42'
const TEXT = '#c3d3e2'
const WATER_TEXT = '#6fa6c9'

// 땅의 종류마다 색을 정한다. 점이 먼저 보이도록 모두 어둡게 둔다.
const LAND_COLOR: ExpressionSpecification = [
  'match',
  ['get', 'kind'],
  ['forest', 'wood', 'national_park', 'nature_reserve'],
  FOREST,
  ['grassland', 'scrub', 'park', 'golf_course', 'wetland'],
  '#1f3b40',
  ['barren', 'sand', 'beach'],
  '#33383f',
  ['urban_area', 'residential', 'commercial', 'industrial', 'aerodrome'],
  '#26384f',
  'glacier',
  '#8fa6ba',
  LAND,
]

// 지도 자료의 이름 가운데 우리 장소 목록(places.json)과 다른 것은 목록의 이름으로 바꾼다.
const RENAME = {
  조선민주주의인민공화국: '북한',
  타이완: '대만',
  오스트레일리아: '호주',
  남아프리카: '남아프리카공화국',
  '아랍에미리트 연합': '아랍에미리트',
  '팔레스타인 영토': '팔레스타인',
  콩고민주공화국: '콩고 민주 공화국',
  '중앙 아프리카 공화국': '중앙아프리카 공화국',
  에리트리아: '에리트레아',
  기네비쏘: '기니비사우',
  까뽀베르데: '카보베르데',
  '마샬 군도': '마셜 제도',
  도미니카: '도미니카 연방',
  서울특별시: '서울',
  도쿄도: '도쿄',
  황해: '서해',
}
const MAP_NAME: ExpressionSpecification = [
  'coalesce',
  ['get', 'name:ko'],
  ['get', 'name:en'],
  ['get', 'name'],
  '',
]
const KOREAN_NAME: ExpressionSpecification = [
  'coalesce',
  ['get', MAP_NAME, ['literal', RENAME]],
  MAP_NAME,
]

// 강은 선으로도 들어 있어, 면으로 된 물만 골라 칠한다.
const IS_AREA: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon']

const FONT = ['Pretendard Variable', 'Malgun Gothic']
const HALO = { 'text-halo-color': '#050d1c', 'text-halo-width': 1.4 }

// 국내 지명은 korea-labels가 맡으므로, 확대하면 지도 자료의 국내 도시 이름을 뺀다.
const OUTSIDE_KOREA: ExpressionSpecification = [
  '!',
  [
    'within',
    {
      type: 'Polygon',
      coordinates: [
        [
          [125.5, 33],
          [129.2, 33.9],
          [131, 37],
          [128.4, 38.6],
          [126.6, 37.8],
          [124.5, 38],
          [125.5, 33],
        ],
      ],
    },
  ],
]

// 확대 4.5부터 흐려져 6에서 사라진다.
const FADE_OUT: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  4.5,
  1,
  6,
  0,
]

// 도로는 멀리서는 고속도로만, 가까이서는 국도와 지방도까지 보인다. 아래에 어두운 색을 먼저 깔아 테두리를 만든다.
function road(
  id: string,
  source: string,
  kind: string,
  minzoom: number,
  color: string,
  width: number,
): LayerSpecification[] {
  const line = (
    name: string,
    lineColor: string,
    extra: number,
  ): LayerSpecification => ({
    id: name,
    type: 'line',
    source,
    'source-layer': 'roads',
    minzoom,
    filter: ['==', ['get', 'kind'], kind],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': lineColor,
      'line-width': [
        'interpolate',
        ['exponential', 1.5],
        ['zoom'],
        minzoom,
        0.4 + extra,
        12,
        width + extra,
      ],
    },
  })
  return [line(`${id}-edge`, '#0c1829', 1), line(id, color, 0)]
}

/** 지명 하나하나를 쓰는 레이어. 자리가 모자라면 서로 겹치지 않게 알아서 숨는다. */
function label(
  layer: Omit<SymbolLayerSpecification, 'type'>,
  size: number,
  color = TEXT,
): LayerSpecification {
  return {
    ...layer,
    type: 'symbol',
    layout: {
      'text-field': KOREAN_NAME,
      'text-font': FONT,
      'text-size': size,
      'text-max-width': 7,
      ...layer.layout,
    },
    paint: { 'text-color': color, ...HALO },
  }
}

// 점 옆에도 이름이 나오므로, 점이 있는 곳은 지도의 지명에서 뺀다. NewsMap이 pinned에 이름과 번호를 넣는다.
const notPinned = (value: ExpressionSpecification): ExpressionSpecification => [
  '!',
  ['in', value, ['global-state', 'pinned']],
]

/** 국내 시도·시군구 이름 */
function koreaLabel(
  id: string,
  minzoom: number,
  maxzoom: number,
  size: number,
  filter: ExpressionSpecification,
) {
  return label(
    {
      id,
      source: 'labels',
      minzoom,
      maxzoom,
      filter: ['all', filter, notPinned(['get', 'id'])],
      layout: { 'text-field': ['get', 'name'] },
    },
    size,
  )
}

// 외부 지도 서버 없이 우리 서버의 지도 조각(/tiles)으로 그린다. 조각은 scripts/download_map.py로 받는다.
// 뒤에 적은 레이어가 위에 그려진다.
export const mapStyle: StyleSpecification = {
  version: 8,
  // 지도 안의 지명도 화면과 같은 글꼴 파일로 그린다.
  'font-faces': {
    'Pretendard Variable': `${location.origin}/fonts/PretendardVariable.woff2`,
  },
  state: { pinned: { default: [] } },
  sources: {
    world: {
      type: 'vector',
      tiles: [`${location.origin}/tiles/{z}/{x}/{y}`],
      maxzoom: 6,
      attribution:
        '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>',
    },
    korea: {
      type: 'vector',
      tiles: [`${location.origin}/tiles/{z}/{x}/{y}`],
      minzoom: 7,
      maxzoom: 12,
      bounds: [124.5, 33, 131, 38.7],
    },
    sido: {
      type: 'geojson',
      data: '/korea-sido.geojson',
      attribution: '통계청 SGIS, vuski/admdongkor (CC BY 4.0)',
    },
    sigungu: { type: 'geojson', data: '/korea-sigungu.geojson' },
    labels: { type: 'geojson', data: '/korea-labels.geojson' },
    day: {
      type: 'raster',
      tiles: [`${location.origin}/earth/{z}/{x}/{y}.webp`],
      tileSize: 256, // 조각은 512픽셀이다. 절반 크기로 놓아 고해상도 화면에서도 선명하게 한다.
      maxzoom: 5,
      attribution: 'NASA Earth Observatory',
    },
    // 세계 전체를 그린 그림 한 장. 조각으로 넣어야 북극과 남극까지 덮인다.
    night: { type: 'raster', tiles: [nightUrl()], tileSize: 256, maxzoom: 0 },
  },
  layers: [
    // 땅과 바다
    { id: 'sea', type: 'background', paint: { 'background-color': WATER } },
    {
      id: 'land',
      type: 'fill',
      source: 'world',
      'source-layer': 'earth',
      paint: { 'fill-color': LAND },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'world',
      'source-layer': 'water',
      filter: IS_AREA,
      paint: { 'fill-color': WATER },
    },
    {
      id: 'korea-land',
      type: 'fill',
      source: 'korea',
      'source-layer': 'earth',
      paint: { 'fill-color': LAND },
    },
    {
      id: 'landcover',
      type: 'fill',
      source: 'world',
      'source-layer': 'landcover',
      paint: { 'fill-color': LAND_COLOR },
    },
    {
      id: 'korea-landuse',
      type: 'fill',
      source: 'korea',
      'source-layer': 'landuse',
      paint: { 'fill-color': LAND_COLOR },
    },
    {
      id: 'korea-water',
      type: 'fill',
      source: 'korea',
      'source-layer': 'water',
      filter: IS_AREA,
      paint: { 'fill-color': WATER },
    },
    {
      id: 'korea-river',
      type: 'line',
      source: 'korea',
      'source-layer': 'water',
      filter: ['==', ['get', 'kind'], 'river'],
      paint: { 'line-color': WATER, 'line-width': 1.5 },
    },

    // 멀리서는 위성 사진을 보여 주고, 확대하면 사라져 아래의 지도가 드러난다.
    {
      id: 'day',
      type: 'raster',
      source: 'day',
      maxzoom: 6,
      paint: {
        'raster-opacity': FADE_OUT,
        'raster-saturation': 0.15,
        'raster-brightness-min': 0.04,
      },
    },

    // 길
    {
      id: 'rail',
      type: 'line',
      source: 'korea',
      'source-layer': 'roads',
      minzoom: 9,
      filter: ['==', ['get', 'kind'], 'rail'],
      paint: {
        'line-color': '#4b5d73',
        'line-width': 1.2,
        'line-dasharray': [4, 2],
      },
    },
    ...road('major-road', 'korea', 'major_road', 9, '#4a6079', 3),
    ...road('highway', 'korea', 'highway', 7, '#b98f45', 4),

    // 경계
    {
      id: 'country-border',
      type: 'line',
      source: 'world',
      'source-layer': 'boundaries',
      filter: ['==', ['get', 'kind'], 'country'],
      paint: {
        'line-color': '#5fe3ee',
        'line-width': 0.8,
        'line-opacity': 0.6,
      },
    },
    {
      id: 'sigungu-border',
      type: 'line',
      source: 'sigungu',
      minzoom: SIGUNGU_ZOOM,
      paint: {
        'line-color': '#4a8fa3',
        'line-width': 0.8,
        'line-dasharray': [3, 2],
      },
    },
    {
      id: 'sido-border',
      type: 'line',
      source: 'sido',
      minzoom: SIDO_ZOOM,
      paint: {
        'line-color': '#4fc3d0',
        'line-width': 1.2,
        'line-opacity': 0.8,
      },
    },

    // 밤인 곳의 그늘과 도시 불빛
    {
      id: 'night',
      type: 'raster',
      source: 'night',
      maxzoom: 6,
      paint: { 'raster-opacity': FADE_OUT, 'raster-fade-duration': 0 },
    },

    // 이름. 아래에 적은 것일수록 먼저 자리를 차지한다.
    label(
      {
        id: 'label-town',
        source: 'korea',
        'source-layer': 'places',
        minzoom: 10.5,
        filter: ['==', ['get', 'kind_detail'], 'town'],
      },
      11,
      '#8ea2b5',
    ),
    label(
      {
        id: 'label-river',
        source: 'korea',
        'source-layer': 'water',
        minzoom: 9,
        filter: ['==', ['get', 'kind'], 'river'],
        layout: { 'symbol-placement': 'line' },
      },
      11,
      WATER_TEXT,
    ),
    label(
      {
        id: 'label-sea',
        source: 'world',
        'source-layer': 'water',
        filter: [
          'in',
          ['get', 'kind'],
          ['literal', ['ocean', 'sea', 'bay', 'strait', 'lake']],
        ],
      },
      12,
      WATER_TEXT,
    ),
    label(
      {
        id: 'label-city',
        source: 'world',
        'source-layer': 'places',
        minzoom: 2.5,
        filter: [
          'all',
          ['==', ['get', 'kind'], 'locality'],
          ['any', ['<', ['zoom'], SIDO_ZOOM], OUTSIDE_KOREA],
          notPinned(KOREAN_NAME),
        ],
        layout: { 'symbol-sort-key': ['-', 0, ['get', 'population_rank']] },
      },
      11,
    ),
    label(
      {
        id: 'label-country',
        source: 'world',
        'source-layer': 'places',
        maxzoom: SIGUNGU_ZOOM,
        filter: [
          'all',
          ['==', ['get', 'kind'], 'country'],
          notPinned(KOREAN_NAME),
        ],
        layout: { 'symbol-sort-key': ['-', 0, ['get', 'population_rank']] },
      },
      13,
      '#eaf2f9',
    ),
    koreaLabel('label-si', 6.5, SIGUNGU_ZOOM, 11, [
      'all',
      ['==', ['get', 'level'], 'sigungu'],
      ['==', ['slice', ['get', 'name'], -1], '시'],
      ['!=', ['get', 'name'], '세종시'], // 시도 이름 '세종'과 겹친다
    ]),
    koreaLabel('label-sido', SIDO_ZOOM, SIGUNGU_ZOOM, 14, [
      '==',
      ['get', 'level'],
      'sido',
    ]),
    koreaLabel('label-sigungu', SIGUNGU_ZOOM, 24, 13, [
      '==',
      ['get', 'level'],
      'sigungu',
    ]),
  ],
}

export const globeStyle: StyleSpecification = {
  ...mapStyle,
  projection: { type: 'vertical-perspective' }, // 끝까지 확대해도 평면으로 바뀌지 않는 지구본
  sky: { 'atmosphere-blend': 0.35 },
}
