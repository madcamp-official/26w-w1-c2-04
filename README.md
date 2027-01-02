# Who's Driving?

세 사람이 기어(시야), 핸들, 페달을 나눠 맡아 차 한 대를 모는 온라인 협동 레이싱 게임입니다.

## 실행

Node 24 이상이 필요합니다. 배포 DB는 PostgreSQL이며 `DATABASE_URL`을 설정합니다. 기존 SQLite 이관·백업·복구는 [MIGRATION.md](MIGRATION.md)를 참고하세요.

```
npm install
npm start
```

- 이 PC: http://localhost:3000
- 다른 기기: 실행할 때 나오는 "같은 네트워크" 주소, 또는 대기실의 초대 링크
- 포트 변경: 환경 변수 `PORT`. SQLite 복구 모드에서만 `DATABASE_URL`을 비우고 `DB_FILE`을 설정합니다.
- KCLOUD는 VPN 안에서 접근하며 22·80·443 방화벽 정책을 유지합니다. 음성용 HTTPS/WSS 설정과 VPN P2P 검증은 [VOICE_API.md](VOICE_API.md)를 참고하세요.
- 인터넷에 공개하려면 HTTPS를 처리하는 리버스 프록시 뒤에 두세요. `x-forwarded-proto: https`가 오면 세션 쿠키에 Secure가 붙습니다.

## 배경음악

`public/assets/audio/bgm/`의 사용자 제공 MP3만 사용합니다: KAIST CAMPUS → `kaist.mp3`, WASTELAND → `wasteland.mp3`, FROZEN PEAK → `frozen.mp3`, JUNGLE RUSH → `jungle.mp3`.

모든 경기의 시작/재개 경로에서 선택된 맵만 불러와 반복 재생하고, 완주·경기 종료·방 퇴장 시 600ms 동안 페이드아웃합니다. 기본 음량은 25%이며 설정 화면의 배경음악 음량·음소거를 localStorage에 보관합니다. 효과음/M키 및 음성 채팅 음량과 분리되어 있습니다. 브라우저가 자동 재생을 막으면 다음 클릭·터치·키 입력에서 진행 중인 경기의 음악만 재개합니다. 리플레이에는 BGM을 추가하지 않습니다.

`npm run test:bgm`은 실제 MP3의 재생·반복·맵 전환·자동 재생 제한·설정 저장·페이드 중 재경기·각 모드의 경기 이벤트 연동을 Chrome에서 확인합니다. 다른 Chromium 계열 설치 경로는 `BGM_BROWSER` 환경변수로 지정할 수 있습니다.

## 조작

| 역할 | 보이는 것 | 조작 |
|---|---|---|
| 기어 | 도로, 미니맵, 속도, 기어, 미션 | Q/E 기어, R 복귀, C 시점, 미션은 스페이스, 방향키, 숫자 |
| 핸들 | 핸들 각도, 좌우 이탈 경고, 암호 앞 두 자리 | A/D, 드래그 |
| 페달 | 속도계, 회전수, 기어, 암호 뒤 두 자리 | W/S, 터치 |

숫자 키는 빠른 외침, M은 소리입니다.

## 기준

- 완주: 체크포인트를 순서대로 모두 지나고 결승선 통과. 복귀와 낙하는 3초 정지.
- 3대3: 먼저 완주한 팀 승리. 첫 완주 뒤 30초 유예. 시간이 끝나면 체크포인트 수, 그다음 진행 거리. 전원이 30초 넘게 끊기면 기권.
- 맵 기록: 세 명이 한 역할씩 맡은 공식 완주만. 역할을 이어받은 팀은 제외. 같은 맵 데이터 `version`끼리만 비교.
- 순위 점수: 자동 3대3만. Elo(K=32), 1000점 시작.
- 누적 점수: 완주 10, 금/은/동 30/20/10, 대전 승리 25, 무승부 12, 패배 5. 협동 방과 사용자 지정 대전도 포함.
- 연습과 중단된 경기는 통계, 랭킹, 점수에서 제외. 게스트 기록은 저장되지만 계정을 만들어야 랭킹에 보입니다.

## 구조

```
shared/   track.js 맵 로더, sim.js 차량 물리, maps/ 맵 4종, calls.js 외침
server/   app.js HTTP+WS, rooms.js 방과 상태 머신, match.js 경기와 판정, matchmaking.js 대기열,
          db.js PostgreSQL/SQLite 복구, auth.js 계정, api.js HTTP API, voice.js 팀 음성 Signaling
public/   main.js 화면 전환, app/ 화면, scene.js와 render/ 3D
test/     자동 테스트
```

새 맵은 `shared/maps/`에 데이터 파일을 만들고 `index.js`의 `MAPS`에 추가하면 됩니다. 썸네일은 `public/img/<mapId>.jpg`. 코스를 바꾸면 `version`을 올리세요. 기록이 새로 시작됩니다.

### 방 상태

`ROOM_LOBBY ⇄ ROLE_SELECTION ⇄ READY → LOADING → COUNTDOWN → PLAYING → FINISHED → RESULT → ROOM_LOBBY`

서버만 바꿉니다. 메인 메뉴와 매칭 대기는 방이 없는 상태입니다.

### DB (PostgreSQL / SQLite 복구)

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
| GET /api/stats | 통계, 맵별 기록 |
| GET /api/ranking?kind=time\|friends\|rating\|points&map= | 랭킹 |
| GET, POST /api/friends | 목록, `{nickname, remove?}` |
| GET /api/replay?match=&team= | 주행 경로, 이벤트 |
| GET /api/metrics | 접속 수, 틱 시간, 왕복 지연, 거부한 입력 수 |

### WebSocket

받는 메시지 (클라이언트 → 서버)

| t | 내용 |
|---|---|
| create | `mode, visibility, mapId, timeLimit` |
| join, leave | `code` |
| queue, unqueue | `mode: coop\|versus, pref` |
| role, team, swap, ready | `role` / `team` / `to` / `v` |
| config, start | 방장 전용 |
| loaded | `version` (맵 버전이 다르면 거절) |
| steer, pedal, gear, act, reset | 주행 입력. 자기 역할만 |
| call, cover, again, ping | 외침, 빈 역할 이어받기, 다시 하기, 지연 측정 |

보내는 메시지: `hello, room, left, queue, load, start, resume, s`(초당 30회, 역할별로 다른 내용)`, call, result, error, replaced, stale, pong`

## 시험

```
npm test              # 단위, 서버 통합 (약 10초)
npm run test:online   # 네 맵을 WebSocket 조작만으로 완주 (약 4분)
npm run test:load 30  # 3대3 방 30개, 180명 접속
```

## 출처

- KAIST 맵의 도로와 건물: © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). 게임용으로 지름길, 장애물, 높낮이를 바꿨습니다.
- 글꼴: Barlow Condensed, Pretendard, Saira Semi Condensed (SIL OFL 1.1, `public/fonts`)
- three.js, ws (MIT)
