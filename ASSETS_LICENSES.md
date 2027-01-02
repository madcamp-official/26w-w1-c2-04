# 외부 에셋과 라이선스

게임에 들어간 외부 3D 모델, 텍스처, 사진, 글꼴의 출처입니다. 유료 에셋과 유료 API는 쓰지 않았습니다.
`reference_img/`의 사진은 조명과 색을 참고하는 데만 썼고, 게임이나 저장소에 넣지 않았습니다.

## CC BY-SA 4.0: 저작자 표시, 같은 조건으로 공유

KAIST 캠퍼스를 찍은 실제 사진입니다. 아래 결과물도 **CC BY-SA 4.0**으로 배포합니다 (https://creativecommons.org/licenses/by-sa/4.0/deed.ko). 게임 안에서는 `게임 방법` 화면 아래에 저작자를 표시합니다.

| 게임 파일 | 원본 | 저작자 | 바꾼 점 |
| --- | --- | --- | --- |
| `public/assets/kaist/facade-red*.webp`, `facade-granite*.webp` | [Rainy day, KAIST, August 2019](https://commons.wikimedia.org/wiki/File:Rainy_day,_KAIST,_August_2019.jpg) | AhmedAlElq | 외벽만 잘라 원근을 펴고, 밝기를 고르게 맞추고, 이어 붙일 수 있게 만듦. `-orm`은 여기서 계산한 거칠기·금속 지도 |
| `public/assets/kaist/gate.webp` | [KAIST entrance October, 2019 01](https://commons.wikimedia.org/wiki/File:KAIST_entrance_October,_2019_01.jpg) | AhmedAlElq | 정문 돌기둥 면만 잘라 원근을 폄 |
| `public/assets/sky/kaist.webp`의 지평선 부분 | [KAIST fountains view](https://commons.wikimedia.org/wiki/File:KAIST_fountains_view.jpg) | AhmadElq | 스카이라인만 오려 아래의 CC0 하늘 사진에 합성 |

네이버, 카카오, 구글의 로드뷰 이미지는 약관상 추출해서 쓸 수 없어 사용하지 않았습니다.

## CC BY 4.0: 차량 모델

| 게임 파일 | 원본 | 저작자 | 바꾼 점 |
| --- | --- | --- | --- |
| `public/assets/car/*.glb`, `public/assets/models/parked.glb` | [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) | © 2024 Darmstadt Graphics Group GmbH, Eric Chadwick (CC BY 4.0). 바탕이 된 모델은 Unity Fan의 "Free Concept Car 004" (CC0) | 로고와 번호판을 지움, 다각형 수를 줄이고 차체·바퀴·운전석·핸들·페달로 나눔, 맵마다 다른 도색과 흙먼지 |

라이선스: https://creativecommons.org/licenses/by/4.0/deed.ko. 게임 안에서는 `게임 방법` 화면 아래에 표시합니다. 원본에 든 Khronos 상표는 이 라이선스에 포함되지 않아 모두 뺐습니다.

## CC0 1.0: Poly Haven (https://polyhaven.com/license)

원본은 `https://polyhaven.com/a/<이름>`에 있습니다. 모두 크기를 줄여 WebP 또는 GLB로 다시 저장했습니다.

| 게임 파일 | Poly Haven 이름 |
| --- | --- |
| `assets/tex/grass` | leafy_grass |
| `assets/tex/asphalt` | clean_asphalt, asphalt_02 |
| `assets/tex/concrete` | concrete_wall_008 |
| `assets/tex/paving` | herringbone_pavement |
| `assets/tex/redsand` | red_sand, cracked_red_ground |
| `assets/tex/desertroad` | gravel_road |
| `assets/tex/redrock` | cliff_side |
| `assets/tex/snow` | snow_02 |
| `assets/tex/snowroad` | snow_field_aerial |
| `assets/tex/greyrock` | marble_cliff_05 |
| `assets/tex/jungle` | brown_mud_leaves_01, forest_leaves_02 |
| `assets/tex/dirt` | brown_mud_dry |
| `assets/tex/mud` | brown_mud |
| `assets/tex/mossrock` | mossy_rock, aerial_rocks_02 |
| `assets/tex/bark` | bark_brown_02 |
| `assets/tex/rust` | rusty_metal_02 |
| `assets/tex/planks` | weathered_planks |
| `assets/tex/plaster` | damaged_plaster |
| `assets/sky/kaist` (지평선 제외) | wasteland_clouds_puresky |
| `assets/sky/wasteland` | qwantani_late_afternoon_puresky |
| `assets/sky/jungle`, `assets/sky/frozen.hdr` | kloofendal_misty_morning_puresky |
| `assets/models/namaqualand_boulder_03·04·06.glb` | namaqualand_boulder_03, _04, _06 (다각형 수를 줄임) |
| `assets/models/rock_moss_set_01.glb` | rock_moss_set_01 (다각형 수를 줄임) |
| `assets/models/barrel_stove.glb`, `old_tyre.glb` | barrel_stove, old_tyre (다각형 수를 줄임) |
| `assets/models/namaqualand_cliff_02.glb` | namaqualand_cliff_02 (다각형 수를 줄임) |
| `assets/models/covered_car.glb`, `wooden_crate_01.glb`, `dead_tree_trunk.glb`, `concrete_road_barrier_02.glb` | 같은 이름 (다각형 수를 줄임) |

식물(`assets/veg`, `assets/tex/hedge`)은 아래 스캔 모델을 여덟 방향에서 찍은 사진과 법선 지도입니다. 소나무의 눈은 찍을 때 얹었습니다.

| 게임 파일 | Poly Haven 이름 |
| --- | --- |
| `tree_a`, `tree_b`, `tree_c` | island_tree_01, tree_small_02, island_tree_02 |
| `giant` | tree_small_02, island_tree_01 |
| `pine_a`, `pine_b` | fir_sapling_medium |
| `palm`, `bush`, `fern` | pachira_aquatica_01, fern_02, shrub_02 |
| `shrub`, `hedge` | searsia_lucida |
| `quiver` | quiver_tree_02 |
| `grass`, `drygrass` | grass_medium_01, grass_medium_02 |

## 지도 데이터: ODbL 1.0

KAIST 도로, 건물 외곽선, 횡단보도, 연못, 운동장: © OpenStreetMap contributors (https://www.openstreetmap.org/copyright). `shared/maps/kaist-osm.js`.

## 팀에서 만든 이미지

`public/img/vegetation-atlas.webp`는 지금 쓰지 않습니다. 나머지 `public/img/` 이미지와 그 내력은 `public/img/README.md`에 있습니다. `public/assets/sky/frozen.webp`는 `public/img/alpine-panorama.webp`의 좌우 이음매를 다듬은 것입니다.

## 코드로 만든 것

유리·콘크리트 외벽, 길가 절벽, 다리, 터널, 표지판, 유적, 폭포는 `public/render/`의 코드가 그립니다. 외부 모델이 아닙니다.

## 글꼴과 라이브러리

- Barlow Condensed, Pretendard, Saira Semi Condensed: SIL OFL 1.1 (`public/fonts/*-OFL.txt`)
- three.js, ws: MIT
