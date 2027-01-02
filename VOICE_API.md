# Who's Driving? 팀 음성 채팅

## 구현 범위와 기존 코드 분석

기존 구성은 Vanilla JavaScript ES modules, Node HTTP 서버, `ws`, PostgreSQL `pg`이다. 게임 WebSocket은 `/`와 `{t: 이벤트명}` 형식을 사용한다. `sid` 쿠키로 사용자를 식별하고 `RoomManager`의 메모리 상태에 실제 방·팀·온라인 상태가 있다.

이 구조를 사용하되 음성 Signaling은 **동일 HTTP 서버의 `/voice` WebSocket**으로 분리했다. 게임 소켓의 1 KB 제한과 차량 이벤트 처리 경로는 유지한다. 음성 패킷은 브라우저끼리 DTLS-SRTP로 전송하며 서버·PostgreSQL을 통과하지 않는다. 별도 SaaS, 녹음, 음성 보관은 없다.

| 파일 | 변경 내용 |
| --- | --- |
| `server/voice.js` 신규 | 인증, 팀 검증, Signaling, 상태 전달, 제한, 선택적 TURN 인증 |
| `server/app.js` | 음성 서버 생성/종료, `/voice` upgrade 분기, 방 변경 시 검증 예약 |
| `public/voice/client.js` 신규 | UI 없는 음성 API, 캡처·음소거·재접속·리소스 정리 |
| `public/voice/peer.js` 신규 | 1:1 연결, Opus, 협상 충돌 및 ICE 복구 |
| `public/voice/meter.js` 신규 | 저장 없는 RMS 기반 발화 감지 |
| `compose.voice.yaml` | 기존 KCLOUD HTTPS/Tunnel을 유지하는 음성 환경변수 overlay |
| `compose.voice-https.optional.yaml`, `deploy/voice/Caddyfile` | 현재 사용하지 않는 내부 CA HTTPS 대안 |
| `compose.turn.optional.yaml`, `deploy/voice/start-turn.sh` | 다른 승인된 네트워크에서만 쓰는 선택적 coturn 예시 |
| `scripts/check-voice-https.mjs` 신규 | 지정한 VM 한 곳의 인증서 및 HTTPS/WSS 검사 |
| `test/voice*` 신규 | 독립 시험 페이지, 서버·실제 브라우저 자동 시험 |
| `.env.example`, `.gitignore`, `.dockerignore`, `package*.json` | 환경변수, 인증서 제외, 개발용 Playwright 및 시험 명령 |
| `README.md` | PostgreSQL/음성 문서 연결, KCLOUD 접근 안내 |
| `MIGRATION.md` | 로컬 PostgreSQL 실행 파일 분리 및 정상 종료 백업 위치 기록. DB 스키마 변경 없음 |

기존 UI, CSS, 그래픽, `public/app/*`, 게임 루프, 차량 동기화, DB 스키마·마이그레이션은 수정하지 않았다. **이후 `public/app/voice.js`가 이 API를 게임 화면(마이크 단추, 팀 음성 듣기, 소리 조절판)에 연결했다.** 이전에 게임 소켓으로 주고받던 `rtc` 이벤트는 없앴다. 시험 페이지는 `public/`에 배포되지 않으며 Playwright가 시험 중에만 제공한다.

## UI 연동

```js
import { VoiceClient } from '/voice/client.js';
const voice = new VoiceClient(); // 같은 origin의 wss://호스트/voice

// 기존 room 이벤트를 처리하는 곳에 추가한다. 기존 핸들러를 교체하지 않는다.
function onRoom(room, userId) {
  const member = room.members.find(m => m.id === userId);
  voice.setGameContext(member ? {
    userId, roomCode: room.code, team: member.team,
    inRoom: true, online: member.online
  } : null);
}

// 사용자가 음성 참가를 누른 경우: 수신 연결만 생성, 마이크 요청 없음.
joinVoiceButton.onclick = async () => {
  try { voice.join(); await voice.resumeAudio(); }
  catch (error) { showVoiceError(error.message); }
};

// 반드시 직접 누른 버튼에서 호출한다. 자동 캡처 금지.
enableMicButton.onclick = async () => {
  try {
    await voice.enableMicrophone(); // 권한 요청. 승인 후에도 초기 음소거.
    // 이후 사용자의 음소거 해제 조작에서 voice.setMicMuted(false)
  } catch (error) { showVoiceError(error.name); } // 게임 종료/중단 처리 금지
};

muteMicButton.onclick = () => voice.setMicMuted(!voice.micMuted);
pttToggle.onchange = e => voice.setPushToTalk(e.target.checked);
muteSpeakerButton.onclick = () => voice.setSpeakerMuted(!voice.speakerMuted);

// 기존 게임 소켓 close: 현재 context를 유지하면서 online:false 전달.
// 방 퇴장/로그아웃: voice.setGameContext(null)
// 화면/앱 완전 해제: voice.destroy()
```

`enableMicrophone()`은 참가 후 사용자 동작에서만 호출한다. 자동 재접속은 마이크를 정지하고 **수신 전용**으로 복구한다. 다시 말하려면 사용자가 마이크를 활성화하고 음소거를 해제해야 한다. 처음부터 마이크 권한을 요구하지 않는다. 오디오 출력이 브라우저 정책으로 정지하면 사용자 버튼에서 `resumeAudio()`를 호출한다.

| 메서드 | 동작 |
| --- | --- |
| `setGameContext(context 또는 null)` | 기존 게임의 방·팀·온라인 상태 반영. 팀/방 변경은 퇴장 처리 |
| `join()` | 수신 채널 참가. secure context·방 소속 필요 |
| `enableMicrophone()` | 명시적 권한 요청, mono audio만 캡처. 초기 muted |
| `setMicMuted(boolean)` | 마이크 송신 제어. 캡처 없이 해제하면 오류 |
| `setPushToTalk(boolean)` | 켜면 V를 누르는 동안만 송신. 마이크 음소거 해제도 필요 |
| `setSpeakerMuted(boolean)` | 팀원 음성 전체 출력 음소거 |
| `setSpeakerVolume(volume)` | 0~1. 팀원 음성 전체 크기 |
| `setMicVolume(volume)` | 0~2. 보내는 마이크 크기 |
| `setPeerMuted(id, boolean)` | 해당 팀원 출력만 음소거 |
| `setPeerVolume(id, volume)` | 0~2. 기본 1, 1 초과는 클리핑에 주의 |
| `resumeAudio()` | 사용자 동작에서 출력 재개 |
| `getStats()` | Promise: 연결별 RTP, codec, candidate-pair, candidate 통계 |
| `leave()` / `destroy()` | 트랙 정지, PC·소켓·오디오 노드·타이머 정리 / DOM 이벤트도 해제 |

PTT는 `KeyboardEvent.code === 'KeyV'`를 사용한다. 텍스트 입력, 편집 가능한 영역, Ctrl/Alt/Meta 조합은 무시한다. 키를 놓거나 창 포커스를 잃거나 숨겨지면 송신을 멈춘다. 브라우저 단축키 이벤트 자체를 가로채지 않으므로 기존 게임 V 기능이 있다면 UI 담당자가 키 충돌을 조정해야 한다.

음성 출력은 전용 AudioContext/GainNode를 쓴다. BGM·효과음의 볼륨이나 기존 게임 오디오 코드는 수정하지 않는다. 팀원별 음량/음소거는 수신자의 로컬 설정이며 상대에게 전달하지 않는다.

Chromium의 수신 디코딩 활성화를 위해 화면에 표시하지 않는 Audio 객체도 유지한다. 이 객체는 항상 muted이고 실제 출력/볼륨/발화 분석은 Web Audio 경로에서 처리한다. 퇴장 시 객체의 srcObject도 해제한다.

## 클라이언트 이벤트

모두 `voice.addEventListener(name, e => { /* e.detail */ })` 형태다.

| 이벤트 | `detail` |
| --- | --- |
| `state` | `{state}`: idle, connecting, joined, reconnecting, waiting-game, replaced |
| `microphone` | `{available, muted, transmitting?, pushToTalk?}` |
| `speaker` | `{muted}` |
| `peer-joined` | `{id, nickname, session, status}` |
| `peer-left` | `{id}` |
| `peer-state` | `{id, state}`: WebRTC connectionState |
| `peer-status` | `{id, status:{muted,deafened,speaking,state}}` |
| `speaking` | `{speaking}` 로컬 발화 감지 |
| `peer-speaking` | `{id,speaking}` 수신 오디오의 로컬 발화 감지 |
| `playback-blocked` | `{}` 사용자 동작에서 출력 재개 필요 |
| `ice-config` | `{turnConfigured, expiresAt}` |
| `error` | `{code,message?}` |
| `peer-error` | `{id,code}` |

발화 감지는 80 ms 간격의 짧은 RMS 분석이며 샘플을 저장하지 않는다. 감지 임계값/홀드는 `meter.js`에 있다. 발화 표시는 권한이나 소속 증명이 아니며 서버가 실제 소속을 검증한다.

## Signaling 명세

기존 `{t:...}` 규칙을 사용한다. 기존 `/` 게임 WebSocket과 이벤트는 그대로다. `/voice`는 동일 origin 쿠키 인증이 필요하고, 실제 게임 소켓이 온라인이며 방에 소속되어 있어야 한다. 클라이언트가 제출한 방·팀 값으로 채널에 들어가지 않는다. 채널당 최대 3명, 각 브라우저 PC 최대 2개다. 3vs3은 서로 독립된 두 mesh다.

| 방향 | 이벤트 | 주요 필드 |
| --- | --- | --- |
| C→S | `voice:join` | 없음. 초기 참가/ICE 설정 갱신 |
| S→C | `voice:joined` | self, session, channel, peers[], iceServers[], expiresAt, turnConfigured |
| C→S | `voice:leave` | 없음 |
| S→C | `voice:leave` | reason: left/replaced/disconnected/room-left/channel-changed/game-offline |
| S→C | `voice:peer-joined` / `voice:peer-left` | peer / id,session,reason |
| C→S | `voice:offer` / `voice:answer` | session, to, toSession, description:{type,sdp} |
| C→S | `voice:ice-candidate` | session, to, toSession, candidate: RTCIceCandidateInit 또는 null |
| S→C | 위 세 중계 이벤트 | from, session(송신자), toSession(수신자), description 또는 candidate |
| C→S | `voice:status` | session, status:{muted,deafened,speaking,state} |
| S→C | `voice:status` | from, session, status |
| S→C | `voice:error` | code |

서버 발급 session은 재참가 시 바뀐다. 낡은 from/to session과 다른 팀 대상은 거부한다. 재연결 중 같은 사용자 소켓은 최신 것 하나만 유효하다. 초기 Offer는 ID가 작은 쪽에서 생성하고, 재협상에서는 ID가 큰 쪽이 polite 역할을 맡아 충돌을 처리한다. ICE 후보는 remote description 적용 전 잠시 대기하며 무제한 쌓지 않는다. 연결 장애는 제한된 지수 backoff로 ICE 재시작 후 Signaling 재참가를 시도한다.

서버는 방·팀 변경 즉시 Signaling을 차단하고 정상 클라이언트는 기존 PC도 종료한다. P2P 미디어가 서버를 지나지 않으므로 이미 연결된 양쪽을 모두 악의적으로 수정한 경우의 미디어 흐름을 서버에서 강제로 끊는 구조는 아니다.

SDP는 audio m-section 하나와 Opus를 요구한다. 영상·data channel 추가를 거부한다. 음성 메시지 최대 32 KB, SDP 최대 16 KB, 후보 최대 2 KB, 송신 대기 128 KB 제한이다. 사용자별 token bucket은 burst 100, 초당 20 충전, join 20, offer/answer 5, 나머지 1을 소비한다. 소켓 재접속으로 제한이 초기화되지 않는다. 유휴 제한 정보는 정리한다.

주요 오류: NOT_IN_TEAM, TEAM_FULL, NOT_JOINED, STALE_SESSION, INVALID_PEER, INVALID_STATUS, INVALID_ICE, AUDIO_OPUS_ONLY, RATE_LIMIT, INVALID_MESSAGE. 브라우저 오류는 NotAllowedError(권한 거부), NotFoundError, NotReadableError 등이 될 수 있다. UI에서는 음성 상태만 갱신하고 게임 연결을 끊지 않는다.

## KCLOUD 배포: HTTPS 먼저

현재 운영 경로는 `https://newsmap.madcamp-kaist.org` → 기존 Cloudflare Tunnel → VM `127.0.0.1:8000`이다. **기존 HTTPS를 그대로 사용하며 새 터널, Caddy, 외부 TURN, 방화벽 규칙은 추가하지 않는다.**

읽기 전용으로 인증서 검증을 유지한 HTTPS GET/HEAD에 성공했고 `/`에서 HTTP 200과 `Who's Driving?` 제목을 확인했다. `/voice/client.js`는 HTTP 404였다. 익명 WSS 요청은 `/`와 `/voice` 모두 HTTP 401로 거부되었다. 이는 기존 서버에 도달했다는 확인이며, **새 음성 Signaling 배포/인증된 WSS Upgrade/P2P 성공을 뜻하지 않는다**.

사용자가 설명한 SSH 설정은 이 작업 PC에 없고 별도 접속 수단도 없다고 확인했다. 따라서 SSH 연결, VM 내부 설정 조회, 코드 배포, 실제 VPN 기기 간 시험은 수행하지 못했다. VM IP는 이 문서나 저장소에 기록하지 않는다. 팀원은 각자 자신의 SSH 키/설정과 VM에 등록한 공개키로 접속해야 하며 개인키를 공유하지 않는다.

HTTPS와 인증서 신뢰가 마이크 사용의 선행 조건이다. localhost 시험의 secure-context 예외는 VPN VM의 HTTP 주소에 적용되지 않는다. 브라우저에서 `window.isSecureContext === true`, `navigator.mediaDevices` 존재, 인증서 경고가 없는지를 확인한다. [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

기존 Tunnel에서 WebSocket Upgrade와 공개 Host/Origin 전달을 유지한다. `/voice`를 게임 origin과 같은 호스트에 연결해야 쿠키/Origin 검증이 유지된다. Cloudflare/Tunnel 설정을 임의로 바꾸거나 새 터널로 네트워크 정책을 우회하지 않는다. HTTPS 인증서 경고 무시나 브라우저 보안 해제도 사용하지 않는다.

배포 담당자는 VM의 코드가 PostgreSQL 이관 결과와 일치하는지 먼저 확인하고, DB/팀원의 UI 작업을 보존한 상태에서 백엔드와 신규 `public/voice/`만 반영한다. 운영 DB를 로컬 테스트 DB로 바꾸지 않는다. 기존 VM DB가 아직 SQLite라면 `MIGRATION.md`의 백업·이관·검증을 먼저 수행해야 한다. 원격 DB 상태는 이 작업에서 확인하지 못했다.

인계용 변경 패치는 로컬 `data/voice-release/voice.patch`에 준비했다. VM의 대응하는 PostgreSQL 이관 코드에서 `git apply --check /path/to/voice.patch`가 통과한 경우에만 `git apply /path/to/voice.patch`로 반영한다. 충돌 시 강제 적용하지 않고 해당 변경을 검토한다. 패치에는 기존 UI/CSS/그래픽 파일과 `.env`, DB, 인증서, VM IP, 키가 포함되지 않는다. UI 담당자는 앞의 API를 별도로 연동해야 한다. 이 패치를 적용했다고 음성 버튼이 자동 추가되지는 않는다.

VM의 비공개 `.env`에서 기존 `DATABASE_URL`을 유지하고 다음 값을 설정한다.

```dotenv
PORT=8000
APP_BIND=127.0.0.1
VOICE_STUN_URLS=stun:stun.l.google.com:19302
VOICE_TURN_URLS=
TURN_SHARED_SECRET=
VOICE_TURN_TTL=600
```

기존 Node 배포라면 현재 프로세스 관리자에서 8000 서버를 재시작한다. 서비스 이름을 확인하지 않고 새 프로세스를 중복으로 띄우지 않는다. Docker를 사용하는 경우 아래처럼 기존 Compose에 음성 overlay만 합친다. 컨테이너 내부는 3000, 호스트는 loopback 8000으로 매핑된다.

```sh
# VM에서 현재 origin listener 확인 (읽기 전용)
ss -ltnp '( sport = :8000 )'
docker compose -f compose.yaml -f compose.voice.yaml config --quiet
docker compose -f compose.yaml -f compose.voice.yaml up -d --build app
docker compose -f compose.yaml -f compose.voice.yaml ps
```

8000은 외부에 공개하지 않는다. `IP:8000` 접속이나 방화벽 추가 허용을 요구하지 않는다. PostgreSQL은 Docker 내부망에 둔다. 기존 SSH 22·웹 80/443 정책을 유지한다.

```sh
# 새 코드 배포 후 VPN 클라이언트에서 실행
npm run voice:check-https -- https://newsmap.madcamp-kaist.org
```

이 검사는 인증서 검증을 유지하며 `/`, `/voice/client.js`, 새 `/voice`의 익명 연결 거부(403)를 확인한다. 현재 모듈 404는 아직 미배포 상태다. 사용자 생성/DB 쓰기/포트 스캔은 하지 않는다. 브라우저 권한과 실제 음성 연결 시험은 별도로 필요하다.

`compose.voice-https.optional.yaml`의 Caddy 내부 CA 대안은 **현재 배포에 사용하지 않는다**. 향후 기존 HTTPS가 없는 승인된 환경에서만 사용하며, 그때는 `VOICE_HOST`와 공개 root.crt의 클라이언트 신뢰 설치가 필요하다. CA 개인키를 배포하지 않는다. [Caddy 내부 HTTPS](https://caddyserver.com/docs/automatic-https)

## VPN P2P 검증 및 장애 분류

기존 HTTPS/Tunnel 접속 성공은 **브라우저 간 미디어 경로 허용과 별개**다. Signaling은 기존 WSS origin을 지나지만 미디어는 각 브라우저가 선택한 ICE 후보의 IP/포트로 직접 흐른다. 일반 HTTP Tunnel이 WebRTC UDP 미디어를 중계하지 않는다. VPN 클라이언트 간 라우팅·격리, 사용자 OS 방화벽, 브라우저의 후보 노출/mDNS 정책에 따라 실패할 수 있다. STUN은 주소 발견 역할이며 차단된 미디어를 중계하지 않는다. [MDN WebRTC 연결](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity)

실제 서로 다른 VPN 기기 2대부터 시험하고 3대, 3vs3으로 늘린다. 양쪽 모두 HTTPS 신뢰·게임방·팀·음성 참가·사용자 마이크 활성화를 완료한 뒤 다음을 기록한다.

```js
const stats = await voice.getStats(); // UI 통합 후 디버거에서
// 각 peer.reports의 candidate-pair에서 state==='succeeded', nominated 확인.
// localCandidateId/remoteCandidateId로 candidate 보고서와 연결한다.
// protocol, candidateType(host/srflx/relay), currentRoundTripTime,
// inbound-rtp.packetsReceived, outbound-rtp.packetsSent의 증가량을 비교한다.
```

candidate 정보는 사용자 IP를 포함할 수 있다. 진단 목적으로 기기에서만 확인하며 서버에 자동 전송하거나 공개 로그/이슈에 원문을 붙이지 않는다. Chrome/Edge `chrome://webrtc-internals`/`edge://webrtc-internals`, Firefox `about:webrtc`도 사용할 수 있다.

| 관측 | 다음 확인 |
| --- | --- |
| secure context 아님/권한 API 없음 | 인증서 SAN·신뢰·만료, HTTPS origin, Permissions-Policy |
| WSS 실패 | 443 접근, proxy Upgrade, Origin/Host 일치, sid 쿠키, 실제 게임 온라인 |
| voice:joined 이후 SDP 없음 | 같은 팀인지, session/toSession, 서버 오류 코드, rate limit |
| ICE checking → failed, 성공 pair 없음 | VPN peer 격리/라우팅, 후보 주소의 VPN 경로, mDNS 해석 가능 여부, OS 방화벽 정책 |
| ICE connected, RTP 증가 없음 | 마이크 권한/송신 muted/PTT, negotiated codec, 양방향 패킷 증가 |
| RTP 증가하지만 소리 없음 | AudioContext running 여부, 출력 장치, speaker/peer gain, 오디오 장치 |

VPN 기기 간 연결이 정책으로 막혀 있으면 임의 포트 허용, 포트 위장, TURN-over-443 터널링, VPN 우회로 해결하지 않는다. 원인을 학교 네트워크 담당자에게 확인하고 해당 정책 안에서 다음 대안을 평가한다.

## WSS 음성 중계 대안: 검토만 수행

실제 VPN P2P 실패 근거가 아직 없으므로 자동 WSS 미디어 중계는 구현하지 않았다. 필요하면 **동일 VM의 허용된 HTTPS 443 애플리케이션 경로**에 별도 음성 WSS 채널을 두는 방식을 검토할 수 있다. 학교 정책이 이 사용을 허용하는지 확인해야 한다. 게임 소켓/게임 루프와 분리하고 동일 인증·팀 검사·패킷 및 전송률 제한·backpressure·폐기를 적용한다.

브라우저 캡처 → 짧은 Opus 프레임 인코딩 → 별도 WSS → 서버가 같은 팀 두 명에게 전달 → jitter buffer/디코더 출력 구조다. 서버 녹음이나 DB 저장은 하지 않는다. MediaRecorder 청크를 단순 이어붙이는 방식은 브라우저별 컨테이너·지연 문제로 실시간 대체재로 확정하지 않았다. WebCodecs AudioEncoder/Decoder 지원과 필요시 Opus WASM 라이선스·CPU 비용을 먼저 검증해야 한다.

TCP head-of-line blocking과 서버 송수신 대역폭 증가, 암호화가 브라우저 간 SRTP가 아닌 TLS 구간 단위가 된다는 차이가 있다. 3인 팀당 송신 스트림 3개·전달 6개이며 서버 규모 시험이 필요하다. 443이 열려 있다는 사실만으로 저지연 음성 품질이나 정책 허용을 단정하지 않는다.

## 선택적 TURN 지원

`VOICE_STUN_URLS`를 정하지 않으면 공개 STUN(`stun:stun.l.google.com:19302`)만 쓰고, 빈 값으로 두면 `iceServers: []`다. coturn을 실행하거나 기다리지 않는다. 미디어 실패가 게임 진행을 막지 않는다. `compose.turn.optional.yaml`은 **현재 KCLOUD 방화벽과 호환되지 않아 사용하지 않는** 별도 예시다. 3478/5349 및 relay UDP 범위를 필요로 하므로 KCLOUD 배포 명령에 합치지 않는다. 외부 유료 TURN도 사용하지 않는다.

향후 별도로 승인된 환경에서 TURN_URL/공유 비밀을 설정하면 인증된 참가자에게만 HMAC-SHA1 coturn REST 인증 정보를 발급한다. 사용자·참가 session·만료가 username에 포함되고 기본 TTL 600초(60~3600), 만료 전 갱신한다. 공유 비밀은 브라우저로 보내지 않는다. TURN TLS는 별도 인증서가 있어야 한다. 구성 예시는 private/link-local/loopback relay 대상 거부와 사용자/전체 할당량 제한을 포함한다. 이 선택적 컨테이너와 실제 TURN relay는 실행 검증하지 않았다.

## 검증 실행

```sh
npm ci
npm test
# 격리된 테스트 schema를 생성/제거한다. 운영 DB 대신 전용 테스트 DB 사용.
TEST_DATABASE_URL=postgresql://.../test_database npm test

# 설치된 Chrome 사용. 실제 오디오 대신 합성 마이크를 사용한다.
npm run test:voice:browser
# Windows Edge
# $env:VOICE_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
# $env:VOICE_REPORT='edge'; npm run test:voice:browser

# Firefox는 Playwright 브라우저 설치 후 실행
npx playwright install firefox
# $env:VOICE_ENGINE='firefox'; $env:VOICE_REPORT='firefox'
# npm run test:voice:browser
```

시험 결과 파일은 Git에서 제외되는 `data/voice-tests/*.json`이다. npm 배포 의존성에 Playwright는 포함되지 않는다(`devDependencies`). 다른 OS에서는 `VOICE_BROWSER`에 설치된 Chromium 계열 실행 파일을 지정한다. `VOICE_RENDER=0`이면 3D 성능 측정을 생략하고 음성 기능만 빠르게 검사한다. `VOICE_ENGINE`, `VOICE_BROWSER`, `VOICE_REPORT`, `VOICE_RENDER`는 시험용 설정이며 서버 환경변수가 아니다.

### 실제 확인 결과

검증 결과와 성능 수치는 아래에 최종 시험 결과를 기록한다. **미검증 항목은 성공으로 취급하지 않는다.**

| 항목 | 상태 |
| --- | --- |
| PostgreSQL 기반 기존 API·게임·결과 저장 회귀 | 70/70 통과 |
| 서버 인증·3vs3 격리·다른 팀/낡은 session/영상 거부·퇴장·팀 변경·중복 연결·rate limit | 통과 |
| Chrome 159 / Edge 159 / Firefox 162 로컬 2인·3인·3vs3 | PostgreSQL 기반 양방향 Opus RTP·수신 오디오 에너지·Web Audio 발화 감지·팀별 PC 목록 검증 통과 |
| Chrome/Edge PTT·개별/전체 출력 음소거·재접속·ICE Offer 충돌·트랙 정리 | 통과 |
| Chrome/Edge 실제 브라우저 마이크 권한 거부 후 차량 snapshot 계속 수신 | 통과 |
| Firefox 162 | 2인·3인·3vs3 양방향 RTP·팀 격리·PTT·볼륨·재접속·ICE Offer 충돌·정리 통과. 권한 거부 및 렌더링 성능은 미검증 |
| Compose 파싱 | KCLOUD overlay 및 별도 optional TURN 예시 통과 |
| Docker 서비스 실제 실행 | 미검증: 로컬 Docker 엔진 사용 불가 |
| 운영 주소 HTTPS | 인증서 검증을 유지한 HTTP 200과 게임 제목 확인 |
| 운영 주소 새 음성 모듈/Signaling | 미배포: 모듈 404, 익명 WSS 401(기존 서버). 인증된 음성 Upgrade 미검증 |
| VM 접속/배포 | 진행 불가: 이 PC에 해당 SSH 설정/접속 수단 없음 |
| 서로 다른 VPN 기기·외부 네트워크 간 P2P, VPN peer 격리 여부 | 미검증 |
| 실제 마이크/헤드셋의 청감·반향·잡음 억제 품질 | 미검증: 자동 시험은 합성 마이크 |
| Safari/iOS/Android·Chrome/Firefox 상호 연결 | 미검증 |
| TURN relay/WSS 미디어 중계 | 미검증 / WSS 미디어는 검토만 수행 |
| 제품 UI에서 조작 | 미연동: 팀원의 UI 변경과 분리 |

성능 시험은 한 Windows PC의 headless 브라우저 6개, 합성 마이크, localhost 네트워크, 실제 게임 1경기, 기존 Three.js 장면 1개(640×360, SwiftShader 소프트웨어 렌더링) 조건이다. FPS·게임 ping RTT·브라우저 및 Node CPU·서버 loopAvgMs·lateTicks를 비교한다. 1코어 기준 CPU 100%이며 브라우저 CPU는 여러 프로세스 합계라 100%를 넘는다. 짧은 로컬 측정은 KCLOUD 성능 예측이나 FPS 개선 근거가 아니다. VPN·다른 PC·하드웨어 GPU 환경에서 같은 방법으로 반복 측정해야 한다.

Chrome 159, 장면 20프레임 준비 후 각 5초 측정한 실제 결과:

| 지표 | 음성 꺼짐 | 6명 음성 켜짐 |
| --- | ---: | ---: |
| 장면 FPS | 7.42 | 4.36 |
| 게임 ping 평균 RTT (ms) | 5.41 | 1.98 |
| Node CPU (1코어 기준 %) | 0.94 | 0.00* |
| 브라우저 CPU 합계 (%) | 660.28 | 647.67 |
| 서버 loopAvgMs | 0.38 | 0.35 |
| 해당 구간 lateTicks 증가 | 0 | 0 |

이 수치는 수신 디코딩 활성화 보완 후 실제 오디오 에너지 증가를 확인한 재측정이다. 소프트웨어 렌더링에 CPU가 포화되어 FPS 자체가 낮고 짧은 구간의 분산이 크다. 음성 활성화 시 FPS 하락이 관측되었으며 **성능 영향이 없다는 검증은 아니다**. *Node CPU의 0.00은 이 구간에서 `process.cpuUsage()`로 관측된 값이며 CPU 사용이 없다는 뜻이 아니다. Node CPU/RTT가 낮게 나온 것도 성능 향상으로 해석하지 않는다. GPU와 분리된 여러 사용자 기기의 KCLOUD 재측정 전까지 운영 성능 판단을 보류한다. Edge의 기능 시험도 통과했으나 초기 warm-up 없는 성능 표본은 비교 자료에서 제외했다. Firefox 성능 측정은 수행하지 않았다.

KCLOUD 재시험에서는 같은 경기/인원/기기로 voice off/on 각각 60초 이상 3회 측정하고 median/p95 RTT, loopAvgMs/lateTicks, 클라이언트 FPS, VM CPU·RSS·송수신량을 기록한다. 음성 장애·권한 거부 후 게임 차량 패킷이 계속 도착하는지도 확인한다. 서버는 미디어를 처리하지 않지만 Signaling과 상태 처리는 게임과 같은 Node 이벤트 루프를 공유하므로 영향이 완전히 없다고 보장하지 않는다.

## 음성만 비활성화/복구

UI에서 `voice.destroy()` 후 음성 버튼 연동을 제거하면 기존 게임은 그대로 동작한다. 음성 설정은 DB를 변경하지 않으므로 DB 이관/롤백은 필요 없다. HTTPS를 운영 중이면 음성 비활성화 때문에 인증서나 proxy를 제거하지 않는다. 새 overlay의 proxy를 내릴 때는 기존 웹 접속에 영향을 주지 않는지 확인하고 `docker compose down -v`로 PostgreSQL/Caddy 볼륨을 삭제하지 않는다. 기존 DB 복구는 `MIGRATION.md` 절차를 따른다.
