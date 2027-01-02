# 외부 에셋과 라이선스

게임에 들어간 외부 3D 모델, 텍스처, 사진, 글꼴의 출처입니다. 유료 에셋과 유료 API는 쓰지 않았습니다.
`reference_img/`의 원본 사진은 저장소와 게임에 넣지 않습니다. 이 가운데 라이선스를 확인한 공개 사진 여덟 장만 아래처럼 가공해 KAIST 건물 외벽에 썼습니다. 플레이어는 `public/credits.html`(게임 방법 화면에서 연결)에서 같은 출처를 볼 수 있습니다.

## KAIST 캠퍼스 사진

외벽만 잘라 원근을 펴고, 밝기를 고르게 맞추고, 이음매를 다듬었습니다. CC BY-SA 사진으로 만든 텍스처(`facade-red`, `facade-granite`, `facade-grid`, `facade-brick`, `gate`, 지평선)는 **CC BY-SA 4.0**으로 배포합니다 (https://creativecommons.org/licenses/by-sa/4.0/deed.ko).

| `public/assets/kaist/`, `sky/`에서 쓴 곳 | 원본 | 저작자 | 라이선스 |
| --- | --- | --- | --- |
| facade-red, facade-granite (정문술빌딩) | [Rainy day, KAIST, August 2019](https://commons.wikimedia.org/wiki/File:Rainy_day,_KAIST,_August_2019.jpg) | AhmedAlElq | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko) |
| facade-grid (학술문화관) | [Jang Yeong-sil, KAIST](https://commons.wikimedia.org/wiki/File:Jang_Yeong-sil,_KAIST.jpg) | AhmadElq | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko) |
| facade-tile (전산학부), facade-brick의 창문 | [KAIST School of Computing](https://commons.wikimedia.org/wiki/File:KAIST_School_of_Computing.jpg) | revi | [CC BY 2.0 KR](https://creativecommons.org/licenses/by/2.0/kr/) |
| facade-dorm (나들관·여울관) | [KAIST Newly built Hall](https://commons.wikimedia.org/wiki/File:KAIST_Newly_built_Hall.jpg) | Dr.aleks | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) |
| facade-hall (창의학습관) | [KAIST-Lecture Hall-01](https://commons.wikimedia.org/wiki/File:KAIST-Lecture_Hall-01.jpg) | Dr.aleks | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) |
| facade-stone (구 과학도서관) | [KAIST-Science Library-01](https://commons.wikimedia.org/wiki/File:KAIST-Science_Library-01.jpg) | Dr.aleks | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) |
| facade-brick의 벽돌 색 (인문사회과학부) | [School of Humanities and Social Sciences, KAIST](https://commons.wikimedia.org/wiki/File:School_of_Humanities_and_Social_Sciences,_KAIST.jpg) | AhmadElq | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko) |
| gate (정문 기둥) | [KAIST entrance October, 2019 01](https://commons.wikimedia.org/wiki/File:KAIST_entrance_October,_2019_01.jpg) | AhmedAlElq | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko) |
| kaist 하늘의 지평선 | [KAIST fountains view](https://commons.wikimedia.org/wiki/File:KAIST_fountains_view.jpg) | AhmadElq | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko) |

`facade-ki`(KI빌딩 유리)는 사진을 보고 코드로 그린 것입니다.

네이버, 카카오, 구글의 로드뷰 이미지는 약관상 추출해서 쓸 수 없어 사용하지 않았습니다.

## CC BY 4.0: 차량 모델

| 게임 파일 | 원본 | 저작자 | 바꾼 점 |
| --- | --- | --- | --- |
| `public/assets/car/*.glb`, `public/assets/models/parked.glb` | [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) | © 2024 Darmstadt Graphics Group GmbH, Eric Chadwick (CC BY 4.0). 바탕이 된 모델은 Unity Fan의 "Free Concept Car 004" (CC0) | 로고와 번호판을 지움, 다각형 수를 줄이고 차체·바퀴·운전석·핸들·페달로 나눔, 맵마다 다른 도색과 흙먼지, 실행할 때 세단·랠리의 윤곽을 바꾸고 부품을 더함. 지프·버기의 차체와 네 차의 핸들은 직접 만든 것이고 바퀴만 이 모델 |

라이선스: https://creativecommons.org/licenses/by/4.0/deed.ko. 게임 안에서는 `게임 방법` 화면 아래에 표시합니다. 원본에 든 Khronos 상표는 이 라이선스에 포함되지 않아 모두 뺐습니다.

## CC BY 4.0: 동물과 소품 모델 (Sketchfab)

크기와 다각형 수를 줄이고 텍스처를 WebP로 바꿨습니다.

| `public/assets/models/` | 원본 | 저작자 | 더 바꾼 점 |
| --- | --- | --- | --- |
| `goose.glb` 거위 | [Sketchfab](https://sketchfab.com/3d-models/fb805fb7f45541ee9b3e9e478c949268) | Yichun.Lin0226 | - |
| `goat.glb` 산양 | [Sketchfab](https://sketchfab.com/3d-models/goat-2624ac2ce2364930ba2d5f70eb7aa1ea) | hendrikReyneke | - |
| `penguin.glb` 펭귄 | [Sketchfab](https://sketchfab.com/3d-models/black-footed-penguin-b10454cd501d4d7187842f471de153b7) | Innovation Studio | - |
| `emperor.glb` 황제펭귄 | [Sketchfab](https://sketchfab.com/3d-models/emperor-penguin-c698d3e3f4564103a7bbf1ce4b9fdf3e) | darwinmuseum.ru | - |
| `polarbear.glb` 북극곰 | [Sketchfab](https://sketchfab.com/3d-models/none-da9b588f7a7346519f391c3eb9532226) | SDPM Esare | 갈색 곰을 흰색으로 다시 칠함 |
| `komodo.glb` 코모도왕도마뱀 | [Sketchfab](https://sketchfab.com/3d-models/none-fd320d76108d4cf2a87c863fae9454bd) | SDPM Esare | - |
| `lizard.glb` 도마뱀 | [Sketchfab](https://sketchfab.com/3d-models/none-2405fa5c4338474ebb646a21aaf81f2d) | Froggreen | - |
| `macaque.glb` 원숭이 | [Sketchfab](https://sketchfab.com/3d-models/none-6805de96391f4ad7b1933c041d756d27) | seirogan | - |
| `buck.glb` 사슴 | [Sketchfab](https://sketchfab.com/3d-models/none-339b8902625e4f458882aeb764ecfb0c) | TheCaitasaurus | - |
| `camel.glb` 낙타 | [Sketchfab](https://sketchfab.com/3d-models/none-44ef2ea4b50a49e395e5e3ebbdc99f98) | omarme37 | - |
| `vulture.glb` 독수리 | [Sketchfab](https://sketchfab.com/3d-models/none-e08e8ccef02f4c99948c8f4a3132c8fa) | Innovation Studio | - |
| `parrot.glb` 앵무새 | [Sketchfab](https://sketchfab.com/3d-models/none-eedf3a271ae742129282ff74ab8603f9) | SDPM Esare | - |
| `seal.glb` 물범 | [Sketchfab](https://sketchfab.com/3d-models/none-676115a924214e8289b9e03fb9b9a4ab) | Kugatsu Tsukai 3D Model Hub | - |
| `jaguar.glb` 재규어 | [Sketchfab](https://sketchfab.com/3d-models/none-91c61c329d2a4668816f81f08dfcd492) | Ear.Rodriguez | - |
| `bicycle.glb` 자전거 (Old Bicycle) | [Sketchfab](https://sketchfab.com/3d-models/none-17ab00cb733443a2b552a2b620a68087) | Tidominer | - |
| `scooter.glb` 전동 킥보드 (Electric Scooter) | [Sketchfab](https://sketchfab.com/3d-models/none-f3785071e9244d83ba311b7da48a1085) | Gest.lt | - |
| `robot.glb` 배달 로봇 (Starship Delivery Robot Model) | [Sketchfab](https://sketchfab.com/3d-models/none-4aef60939c3743cdbaece6b1e5bda21a) | Jack Condra | 로고를 지움 |
| `snowmobile.glb` 설상차 (HCR2 Snowmobile) | [Sketchfab](https://sketchfab.com/3d-models/none-b401b7ee6127461bb338ec1ab2c6e9c9) | oakar258 | - |
| `snowman.glb` 눈사람 (Snowman - Low Poly) | [Sketchfab](https://sketchfab.com/3d-models/none-1390c6cae6b34933a06a88502e284236) | Bharad | - |
| `busstop.glb` 버스 정류장 (Bus Stop) | [Sketchfab](https://sketchfab.com/3d-models/none-367bdb5ca8c745978410c6e3ffd9b910) | bloooob | - |
| `totem.glb` 토템 (Totem Pole) | [Sketchfab](https://sketchfab.com/3d-models/none-5b0ded8fb51c4e89b0018d42f9ea3192) | dudemeister | - |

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
| `pine_a`, `pine_b`, `pine_ag`, `pine_bg` (눈 없는 것) | fir_sapling_medium |
| `palm`, `bush`, `fern` | pachira_aquatica_01, fern_02, shrub_02 |
| `shrub`, `hedge` | searsia_lucida |
| `quiver` | quiver_tree_02 |
| `grass`, `drygrass` | grass_medium_01, grass_medium_02 |

## 지도 데이터: ODbL 1.0

KAIST 도로, 건물 외곽선, 횡단보도, 연못, 운동장: © OpenStreetMap contributors (https://www.openstreetmap.org/copyright). `shared/maps/kaist-osm.js`. 주차장, 보행로, 자전거 거치대, 버스 정류장, 쉼터, 산울타리, 가로수, 숲: `public/render/kaist-data.js`.

## 팀에서 만든 이미지

`public/img/vegetation-atlas.webp`는 지금 쓰지 않습니다. 나머지 `public/img/` 이미지와 그 내력은 `public/img/README.md`에 있습니다. `public/assets/sky/frozen.webp`는 `public/img/alpine-panorama.webp`의 좌우 이음매를 다듬은 것입니다.

`public/assets/sky/frozen-wide.webp`는 같은 그림을 직접 학습시킨 작은 초해상도 망으로 6144 × 1920까지 키우고 바위와 숲의 잔무늬를 더한 것입니다. `public/img/map/`, `hero/`, `ctl/`은 이 게임 화면과 모델을 렌더링한 그림입니다.

## 코드로 만든 것

길가 절벽, 다리, 터널, 표지판, 유적, 폭포는 `public/render/`의 코드가 그립니다. 외부 모델이 아닙니다.

## 글꼴과 라이브러리

- Barlow Condensed, Pretendard, Saira Semi Condensed: SIL OFL 1.1 (`public/fonts/*-OFL.txt`)
- three.js, ws: MIT
