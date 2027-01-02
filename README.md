# Who's Driving?

여러 사람이 역할을 나눠 차 한 대를 모는 온라인 협동 레이싱 게임입니다. 팀 모드에서 길은 네비게이터만 봅니다. 처음 들어오면 닉네임을 정합니다.

| 모드 | 팀 | 역할 | 협동 | 대전 |
|---|---|---|---|---|
| SOLO | 1명 | 모든 조작 | 기록 도전 | - |
| DUO | 2명 | 네비게이터, 운전자 | 2명 | 2대2 |
| TRIO | 3명 | 네비게이터, 핸들, 페달 | 3명 | 3대3 |

## 실행

Node 24 이상이 필요합니다. 배포 DB는 PostgreSQL이며 `DATABASE_URL`을 설정합니다. 기존 SQLite 이관·백업·복구는 [MIGRATION.md](MIGRATION.md)를 참고하세요.
Node 24 이상이 필요합니다. 운영 DB는 PostgreSQL이고, 로컬에서는 내장 SQLite로도 실행할 수 있습니다.

`.env.example`을 `.env`로 복사해 `DATABASE_URL`을 채우세요. SQLite로 실행하려면 `.env`에 `DB_FILE=data/game.db` 한 줄만 적습니다. 둘 다 없으면 서버가 시작되지 않습니다.

```
npm install
npm start
```

- 이 PC: http://localhost:3000
- 다른 기기: 실행할 때 나오는 "같은 네트워크" 주소, 또는 대기실의 초대 링크
- 포트 변경: 환경 변수 `PORT`. SQLite 복구 모드에서만 `DATABASE_URL`을 비우고 `DB_FILE`을 설정합니다.
- KCLOUD는 VPN 안에서 접근하며 22·80·443 방화벽 정책을 유지합니다. 음성용 HTTPS/WSS 설정과 VPN P2P 검증은 [VOICE_API.md](VOICE_API.md)를 참고하세요.
- 포트 변경: 환경 변수 `PORT`. DB 설정과 이관 방법: [MIGRATION.md](MIGRATION.md)
- 학교 와이파이처럼 기기끼리 막힌 망에서는 한 PC의 모바일 핫스팟을 켜고 `http://192.168.137.1:3000`으로 접속하세요.
- 인터넷에 공개하려면 HTTPS를 처리하는 리버스 프록시 뒤에 두세요. `x-forwarded-proto: https`가 오면 세션 쿠키에 Secure가 붙습니다.

## 배경음악

`public/assets/audio/bgm/`의 사용자 제공 MP3만 사용합니다: KAIST CAMPUS → `kaist.mp3`, WASTELAND → `wasteland.mp3`, FROZEN PEAK → `frozen.mp3`, JUNGLE RUSH → `jungle.mp3`.

모든 경기의 시작/재개 경로에서 선택된 맵만 불러와 반복 재생하고, 완주·경기 종료·방 퇴장 시 600ms 동안 페이드아웃합니다. 기본 음량은 25%이며 설정 화면의 배경음악 음량·음소거를 localStorage에 보관합니다. 효과음과 음성 채팅 음량과는 따로 조절하고, M키(모두 음소거)에는 함께 꺼집니다. 경기 중 소리 조절판에서도 바꿀 수 있습니다. 브라우저가 자동 재생을 막으면 다음 클릭·터치·키 입력에서 진행 중인 경기의 음악만 재개합니다. 리플레이에는 BGM을 추가하지 않습니다.

`npm run test:bgm`은 실제 MP3의 재생·반복·맵 전환·자동 재생 제한·설정 저장·페이드 중 재경기·각 모드의 경기 이벤트 연동을 Chrome에서 확인합니다. 다른 Chromium 계열 설치 경로는 `BGM_BROWSER` 환경변수로 지정할 수 있습니다.

## 조작

### SOLO

혼자 전부 조작합니다. W/S 가속·브레이크, A/D 조향, 스페이스 드리프트, Shift 부스터, Q 아이템, R 복귀, C 시점. 미션이 뜨면 화면에 적힌 키를 누릅니다.

마우스로 화면을 끌면 어느 모드에서나 시점이 돌고, 휠로 거리를 바꿉니다. 잠시 놓아두면 제자리로 돌아옵니다.

### TRIO

| 역할 | 보이는 것 | 조작 |
|---|---|---|
| 네비게이터 | 도로, 속도, 부스터, 미션, 아이템 | E 부스터, Q 아이템, R 복귀, C 시점, 미션은 스페이스, 방향키, 숫자 |
| 핸들 | 운전석 안(핸들, 계기판), 핸들 각도, 좌우 이탈 경고, 암호 앞 두 자리 | A/D, 드래그, 스페이스 드리프트 (혼자 연습할 때는 Shift) |
| 페달 | 미니맵(팀에서 혼자 봄), 뒷바퀴와 바닥, 속도계, 회전수, 기어, 암호 뒤 두 자리 | W/S, 터치. 변속은 자동, 멈춘 뒤 S를 계속 누르면 후진 |

### DUO

| 역할 | 보이는 것 | 조작 |
|---|---|---|
| 네비게이터 | 도로, 미니맵, 속도, 미션, 운전자의 조작 상태 | F 지름길 열기, Q 아이템, R 복구, C 시점, 미션은 스페이스, 방향키, 숫자 |
| 운전자 | 운전석 안(핸들, 계기판, 페달 상태), 순위, 진행률, 암호 네 자리 | A/D 조향, W/S 가속·브레이크, 스페이스 드리프트, Shift 부스터 |

DUO의 지름길은 차단기로 막혀 있고 네비게이터가 260 m 안에서 열 수 있습니다.

숫자 키는 빠른 외침, M은 음소거, V는 마이크입니다. `소리` 버튼에서 전체, 엔진, 효과음, 환경음, 상대 음성, 내 마이크를 따로 조절합니다. 음성 채팅은 같은 팀끼리만 들립니다. 대기실이나 `소리` 버튼에서 팀 음성 듣기를 켜면 마이크 없이 듣기만 할 수 있고, V를 누르는 동안만 말하기와 팀원별 음성 크기도 고를 수 있습니다. 소리는 서버를 거치지 않고 브라우저끼리 직접 오가므로, 연결된 팀원에게 IP 주소가 보일 수 있습니다. 그래서 듣기나 마이크를 켠 사람만 연결합니다.

드리프트를 누르고 꺾으면 0.3초에 걸쳐 뒤가 미끄러지기 시작해 일반 조향의 60% 안팎 반경으로 돕니다. 반대로 꺾으면 펴지고, 손을 떼면 약 0.55초에 걸쳐 접지가 돌아옵니다. 드리프트로 게이지를 채우면 부스터가 생기고(최대 2개), TRIO는 네비게이터, DUO는 운전자가 써서 2.2초 동안 가속합니다. 계산은 모두 서버가 합니다.

## 장애물과 미션

- 맵마다 막는 것이 다릅니다. KAIST는 신호 제어함, 주차 차단기, 배달 로봇, 거위 떼, 설원은 산양, 눈 더미, 얼음벽, 철창, 수정, 황무지는 철조망, 레이저, 고철 더미, 압착기, 정글은 덩굴, 원숭이, 돌문, 매달린 거목 같은 것들입니다. 모양은 `public/render/blockers.js`, 동물의 움직임은 `herd.js`, 돌과 얼음 조각은 `carve.js`, 낡은 쇠와 칠은 `finish.js`에 있습니다.
- 정글의 큰 폭포는 `public/render/falls.js`가 그리고, 물소리는 `public/audio.js`의 `torrent`가 거리에 맞춰 냅니다.
- 미니게임 창 안의 계기판, 파형, 나팔은 `public/app/stage.js`가 그립니다. 판정은 서버가 합니다.
- 막는 자리는 맵마다 여섯 곳으로 정해져 있고, 무엇이 놓이는지는 판마다 바뀝니다. 맵별 후보 여덟 종에서 여섯을 겹치지 않게 뽑고, DUO와 TRIO에는 암호가 꼭 들어갑니다. 대전 두 팀은 같은 배치와 같은 문제를 받습니다 (`shared/missions.js`).
- 미션 창은 맵의 재질을 따릅니다. `public/ui.css`의 `#mission[data-map=…]`에서 `--m-*` 변수만 바꾸면 됩니다.
- 미션 종류: 경적, 방향키, 타이밍, 암호, 기억, 퀴즈, 전선 자르기, 주파수 맞추기, 두더지 잡기, 균형 잡기.
- 맵 이벤트가 한 판에 두세 번 일어납니다 (`shared/events.js`). 130m 앞에서 시작하고, 2.5초 동안은 경고만 나옵니다. 네비게이터에게는 그림 표지가, 다른 역할에게는 소리와 진동만 갑니다.

| 맵 | 이벤트 | 피하는 법 | 맞으면 |
|---|---|---|---|
| KAIST | 배달 로봇 행렬 | 줄이거나 가운데 빈 틈으로 | 감속, 피해 15 |
| 설원 | 눈사태 | 부스터로 먼저 지나가거나 앞에서 멈춤 | 크게 감속, 피해 30 |
| 정글 | 원숭이의 바나나 | 표지의 초록 차선 | 잠깐 미끄러짐, 피해 15 |
| 황무지 | 낙석 | 표지의 초록 차선, 그림자 피하기 | 감속, 피해 25 |

- 차량 피해는 0~100. 이벤트와 센 충돌(속도 7m/s 이상)로 쌓이고, 살짝 긁힌 것은 세지 않습니다. 50부터 최고 속도가 8% 낮고 흰 연기가 나며, 100이면 3초 동안 응급 수리를 하고 40으로 돌아옵니다. 탈락은 없고, 체크포인트마다 20 회복합니다.
- 차는 세단, 랠리, 지프, 버기 네 종입니다. 능력치는 맵의 `physicsConfig`에 곱하는 배수(모두 ±8% 안, `shared/vehicles.js`)이고 부딪히는 크기는 같습니다. 대기실에서 팀원 누구나 자기 팀 차를 바꾸고(준비한 사람이 있으면 불가), 솔로는 메인 화면에서 고릅니다. 고르지 않은 팀과 자동 매칭은 맵의 원래 차로 달립니다.
- 충돌, 부스터 부족, 미끄러짐은 알림 창 대신 화면 전체 효과와 소리로 알립니다. Windows에서 애니메이션을 꺼 두었어도 게임 안 연출은 나오며, 설정의 `주행 연출`에서 끌 수 있습니다.

### 아이템

상자는 맵마다 판마다 대여섯 곳에 놓입니다 (`shared/items.js`). 지나가면 하나를 얻고, 팀당 하나만 들 수 있어 이미 있으면 먹지 않습니다. 상자는 팀마다 따로이고, 대전 두 팀은 같은 상자에서 같은 아이템을 얻습니다. DUO와 TRIO에서는 네비게이터만 보고 씁니다.

| 아이템 | 효과 | 상자에서 보호막으로 바뀌는 경우 |
|---|---|---|
| 보호막 | 5초 안의 첫 충돌·이벤트 피해를 막음 | - |
| 부스터 충전 | 부스터 하나 추가 | 이미 2개 |
| 수리 키트 | 차량 상태 40 회복 | 피해 20 미만 |
| 청소차 | 앞 80 m의 작은 장애물 제거 | - |
| 힌트 | 다음 미니게임이 절반 풀린 채로 시작 | 남은 미니게임 없음 |
| 먹물 (대전만) | 상대 네비게이터의 화면 가장자리를 3초 가림 | - |

## 기준

- 완주: 체크포인트를 순서대로 모두 지나고 결승선 통과. 복귀와 낙하는 3초 정지.
- 대전: 먼저 완주한 팀 승리. 첫 완주 뒤 30초 유예. 시간이 끝나면 체크포인트 수, 그다음 진행 거리. 전원이 30초 넘게 끊기면 기권.
- 맵 기록: SOLO, DUO, TRIO를 따로 집계. 모두가 한 역할씩 맡은 공식 완주만. 역할을 이어받은 팀은 제외. 같은 맵 데이터 `version`끼리만 비교.
- 순위 점수: 자동 매칭 대전만, 모드별로 따로. Elo(K=32), 1000점 시작.
- 누적 점수: 완주 10, 금/은/동 30/20/10, 대전 승리 25, 무승부 12, 패배 5. 협동 방과 사용자 지정 대전도 포함.
- 연습과 중단된 경기는 통계, 랭킹, 점수에서 제외. 게스트 기록은 저장되지만 계정을 만들어야 랭킹에 보입니다.

## 구조

```
shared/   modes.js 모드별 인원·역할·권한, track.js 맵 로더, sim.js 차량 물리, missions.js 판마다 다른 미션 배치, events.js 맵 이벤트의 배치와 판정·차량 피해 기준, vehicles.js 차 네 종의 배수, items.js 아이템 상자의 배치와 내용, maps/ 맵 4종, calls.js 외침
server/   app.js HTTP+WS, rooms.js 방과 상태 머신, match.js 경기와 판정, matchmaking.js 대기열,
          db.js PostgreSQL/SQLite 복구, auth.js 계정, api.js HTTP API, voice.js 팀 음성 Signaling
public/   main.js 화면 전환, app/ 화면, scene.js와 render/ 3D
          db.js 저장소 선택 (postgres.js, sqlite.js), persistence.js 저장 큐, auth.js 계정, api.js HTTP API
public/   main.js 화면 전환, app/ 화면, scene.js와 render/ 맵 3D, booth.js 운전석과 뒷바퀴 3D
test/     자동 테스트
```

새 맵은 `shared/maps/`에 데이터 파일을 만들고 `index.js`의 `MAPS`에 추가하면 됩니다. 메인 사진은 `public/img/hero/<mapId>.webp`(가로 2560)와 작은 화면용 `<mapId>-s.webp`, 미니맵 배경은 `public/img/map/<mapId>.webp`. 코스를 바꾸면 `version`을 올리세요. 기록이 새로 시작됩니다.

### 방 상태

`ROOM_LOBBY ⇄ ROLE_SELECTION ⇄ READY → LOADING → COUNTDOWN → PLAYING → FINISHED → RESULT → ROOM_LOBBY`

서버만 바꿉니다. 메인 메뉴와 매칭 대기는 방이 없는 상태입니다.

### DB (PostgreSQL / SQLite 복구)
### DB

`migrations/`의 SQL은 서버가 시작할 때 차례로 적용되고, 여러 번 실행해도 안전합니다. `002`가 `rooms`, `matches`, `map_records`, `user_statistics`에 `game_mode`를 더합니다. 그전 기록은 TRIO로 남습니다. `004`는 `matches.plan`에 그 판의 미션 배치, 이벤트 계획(`hazards`), 시드를 저장하며, 비어 있으면 배치가 고정이던 때의 경기입니다. `005`가 `match_teams`에 팀이 고른 차(`vehicle`)를 더하고, 비어 있으면 맵의 원래 차로 봅니다.

`users`, `sessions`, `friends`, `rooms`, `room_members`, `matches`, `match_teams`(주행 경로 포함), `match_players`(입력 기록 포함), `match_results`, `match_events`, `map_records`, `user_statistics`

### HTTP API

모두 JSON, 세션은 HttpOnly 쿠키. 세션이 없으면 게스트가 자동으로 생깁니다.

| 주소 | 내용 |
|---|---|
| GET /api/me | 내 정보, 접속 주소 |
| POST /api/register, /api/login, /api/logout | 가입(게스트 기록 유지), 로그인, 로그아웃 |
| POST /api/profile | `{nickname, avatar}` |
| GET /api/rooms | 공개 방 목록 |
| GET /api/history?before=id | 내 경기 20개씩 |
| GET /api/stats?gameMode=DUO\|TRIO | 통계, 맵별 기록. 기본은 TRIO |
| GET /api/ranking?kind=time\|friends\|rating\|points&map=&gameMode= | 랭킹 |
| GET, POST /api/friends | 목록, `{nickname, remove?}` |
| GET /api/replay?match=&team= | 주행 경로, 이벤트, 미션 배치, 맵 이벤트 계획, 아이템 상자 |
| GET /api/metrics | 접속 수, 틱 시간, 왕복 지연, 거부한 입력 수 |

### WebSocket

받는 메시지 (클라이언트 → 서버)

| t | 내용 |
|---|---|
| create | `gameMode: DUO\|TRIO, mode, visibility, mapId, timeLimit` |
| join, leave | `code` |
| queue, unqueue | `gameMode, mode: coop\|versus, pref` |
| role, team, swap, ready | `role` / `team` / `to` / `v` |
| car | `car` (`sedan`, `rally`, `jeep`, `buggy`, 또는 맵의 원래 차로 돌리는 `null`). 항상 보낸 사람의 팀에 적용 |
| config, start | 방장 전용 |
| loaded | `version` (맵 버전이 다르면 거절) |
| steer, drift, pedal, boost, act, reset, open, item | 주행 입력. 자기 역할에 허락된 것만 |
| voice | `on`. 마이크를 켰는지 방에 알림. 음성 연결은 따로 `/voice` 소켓을 씀 ([VOICE_API.md](VOICE_API.md)) |
| call, cover, again, ping | 외침, 빈 역할 이어받기, 다시 하기, 지연 측정 |

보내는 메시지: `hello, room, left, queue, load, start, resume, s`(초당 30회, 역할별로 다른 내용)`, call, rtc, result, error, replaced, stale, pong`

`load`, `start`, `resume`의 `missions`는 도로를 보는 네비게이터와 솔로에게만 갑니다. `items`는 상자의 자리만 담고, 내용은 먹은 뒤 `s.item`으로 네비게이터와 솔로에게만 갑니다. 시드와 정답은 보내지 않습니다. 맵 이벤트 자리도 미리 보내지 않고, 시작하면 `s.hz`로 네비게이터와 솔로에게만 보냅니다. `s.dmg`는 차량 피해입니다.

## 시험

```
npm test              # 단위, 서버 통합 (약 10초)
npm run test:online   # 네 맵을 WebSocket 조작만으로 완주 (약 4분)
npm run test:load 30  # 3대3 방 30개, 180명 접속
```

## 그래픽

- `public/render/look.js`: 맵별 햇빛, 안개, 재질, 가로수. 그림에만 쓰는 값이라 바꿔도 기록과 리플레이는 그대로입니다.
- `materials.js` 텍스처와 하늘, `concept.js`와 `vehicles.js` 차량, `bodies.js` 차종별 차체(세단·랠리는 실사 모델의 윤곽 변형, 지프·버기는 코드로 만든 차체), `steering.js` 핸들(화면 아래 그림 `img/ctl/wheel-*.webp`도 이 모델을 찍은 것), `showroom.js` 대기실 미리보기, `vegetation.js` 나무와 풀(스캔한 식물 사진), `buildings.js` KAIST 건물, `world.js` 지형과 길.
- `structures.js` 덩굴, 밧줄 다리, 눈 쌓인 철교, 천막 관문, `wildlife.js` 동물, `items.js` 아이템 상자와 보호막.
- 설정에서 높음, 중간, 낮음을 고를 수 있습니다. 해상도, 그림자, 나무 거리, 입자 수만 달라지고 물리와 통신은 같습니다.
- 텍스처와 모델은 그 맵을 열 때만 받습니다. 길을 못 보는 역할은 맵을 아예 만들지 않고 차의 일부만 그립니다.

## 출처

- KAIST 맵의 도로와 건물: © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). 게임용으로 지름길, 장애물, 높낮이를 바꿨습니다.
- 글꼴: Barlow Condensed, Pretendard, Saira Semi Condensed (SIL OFL 1.1, `public/fonts`)
- three.js, ws (MIT)
- 텍스처, 모델, KAIST 사진: [ASSETS_LICENSES.md](ASSETS_LICENSES.md)
