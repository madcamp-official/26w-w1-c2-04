# SQLite → PostgreSQL

## 범위와 분석

기존 저장소는 ORM 없이 `node:sqlite.DatabaseSync`, 준비된 쿼리, WAL 모드를 사용했다. 12개 테이블에 계정·세션·친구·방·경기·기록·압축 리플레이를 저장했다. 동기 DB 호출이 방 상태 전환과 게임 루프에도 포함되어 있었다.

변경 파일은 `server/{db,postgres,sqlite,persistence,auth,api,app,rooms,matchmaking}.js`, `migrations/001-postgres.sql`, `scripts/migrate-sqlite.mjs`, 서버 테스트, package 설정, Dockerfile, compose.yaml, 환경변수 예시와 이 문서다. `public/`, `shared/`는 수정하지 않았다. 기존 REST 경로, JSON 필드·숫자 형식, WebSocket 이벤트와 게임 물리는 유지한다.

## 저장소

- 드라이버: `pg`, 커넥션 풀 기본 10개. ORM은 도입하지 않았다.
- 트랜잭션은 풀에서 빌린 동일한 연결을 사용하고 예외 시 ROLLBACK 한다. AsyncLocalStorage로 트랜잭션 연결을 전파한다.
- 내부 SQL의 `?`는 실행 전에 PostgreSQL `$1…`로 변환된다. 사용자 값은 모두 파라미터로 전달하며, 동적 테이블·역할·스키마 이름은 고정 목록 또는 검증된 값만 허용한다.
- ID는 BIGINT identity, 시간은 **UTC Unix epoch milliseconds BIGINT**다. JSON에는 기존과 같은 숫자를 반환한다. JavaScript 안전 정수 범위 초과 시 조용히 반올림하지 않고 오류로 처리한다. 초 단위 경기 시간은 DOUBLE PRECISION으로 유지한다.
- `COLLATE NOCASE`는 C collation의 ASCII 소문자 비교 및 표현식 UNIQUE 인덱스로 치환했다. SQLite 기본 NOCASE와 같은 ASCII 대소문자 규칙이다.
- `BLOB` → `BYTEA`, `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`, 명시적 upsert 충돌 키, `MAX` → `GREATEST`, INSERT ID → RETURNING으로 변환했다.
- FK·PK·UNIQUE·NOT NULL을 유지하고 세션 만료/사용자, 방·경기 FK, 기록 정렬, 랭킹 조회용 인덱스를 추가했다. 대전 기록은 커서 페이지네이션과 참가자 일괄 조회를 사용한다.
- 차량 위치·입력·물리·경기 상태는 메모리에 유지한다. DB 쓰기는 `persistence.js`가 다음 이벤트 루프 턴에 순서대로 수행한다. 게임 tick 안에서는 DB 쿼리를 실행하지 않는다. 경기 ID 생성과 고스트 조회는 경기 시작 전에 완료한다.
- 종료 결과는 루프 밖에서 하나의 트랜잭션으로 저장한다. 경기 행 잠금 → 참가자 통계 행을 ID 순으로 잠금 → 결과·점수·개인 최고 기록·저장 영수증을 커밋한다. 같은 경기의 재요청은 저장 영수증을 반환하므로 점수가 중복 가산되지 않는다. 압축은 비동기 zlib을 사용한다.
- 현재 게임방은 단일 프로세스 메모리 구조다. PostgreSQL 스키마당 게임 서버 하나만 advisory lock으로 허용한다. 여러 서버로 확장하려면 별도로 방 라우팅과 소유권을 설계해야 한다. 시작 시 이전 실행의 미완료 경기와 방을 정리한다.
- 저장 큐 실패 시 후속 저장을 중단하고 로그를 남긴다. DB 장애 복구 뒤 서버를 재시작한다. 메모리에서 진행 중인 경기는 서버 재시작 후 복원하지 않는다.

## 환경변수

`.env.example`을 `.env`로 복사한다. `.env`, DB 파일과 백업은 Git 및 Docker 빌드 컨텍스트에서 제외된다. 실제 비밀번호를 커밋하지 않는다.

| 변수 | 의미 |
|---|---|
| DATABASE_URL | PostgreSQL 연결 문자열. 정상 운영 시 필수 |
| POSTGRES_PASSWORD | Compose PostgreSQL 초기 비밀번호 |
| DB_POOL_MAX | 기본 10, 최소 2. 한 연결은 서버 소유권 잠금에 사용 |
| PORT | HTTP 포트, 기본 3000 |
| APP_BIND | Compose HTTP 바인딩, 기본 127.0.0.1 |
| DB_FILE | DATABASE_URL이 없을 때만 사용하는 명시적 SQLite 복구 경로 |
| TEST_DATABASE_URL | 격리된 PostgreSQL 테스트 DB. 스키마 생성/삭제 권한 필요 |

URL 안 비밀번호의 특수 문자는 percent encoding 한다. 원격 DB는 제공자의 TLS 연결 설정을 사용한다. 로컬 Node 실행은 접근 가능한 DB 호스트를 지정한다. Compose에서는 호스트를 `postgres`로 지정한다.

## Docker 실행 및 이관

기존 Docker 설정은 없어서 새 구성을 추가했다. PostgreSQL은 외부 포트를 공개하지 않고 Compose 내부 네트워크에서만 접근한다. 데이터는 `postgres_data` 볼륨에 보존된다. `pg_isready` healthcheck 후 앱이 시작된다. 기본 HTTP는 로컬에만 공개된다.

1. 기존 SQLite 서버를 종료하고 입력·가입·결과 저장을 중단한다. 운영자가 더 이상 쓰지 않는지 확인한다.
2. `.env`를 설정하고, `data/game.db`와 WAL/SHM을 포함한 원본 디렉터리를 보존한다.
3. 아래 명령을 실행한다. **앱보다 이관을 먼저 실행**한다.

```sh
docker compose up -d postgres
docker compose --profile tools run --rm migrate
docker compose up -d app
```

이관 도구는 SQLite 온라인 backup API로 일관된 스냅샷을 `data/backups/sqlite-<timestamp>.db`에 먼저 만든다. Docker에서는 `/migration/backups/`가 호스트의 `data/backups/`에 대응한다. WAL이 존재하는 DB 파일을 단순 복사하지 않는다. 이관 컨테이너는 마운트된 백업 디렉터리에 쓰기 위해 root로 실행되고, 일반 앱은 node 사용자로 실행된다.

원본 integrity_check와 foreign_key_check → 빈 대상 확인 → FK 순서대로 전체 데이터 복사 → 테이블별 행 수 및 SHA-256 내용 지문 비교 → identity 시퀀스 복구 → COMMIT 순서다. 실패하면 PostgreSQL 트랜잭션을 롤백한다. 대상에 데이터가 있으면 덮어쓰지 않고 중단한다. 비밀번호 해시·세션·바이너리 리플레이도 원본 값 그대로 이관한다. 검증 보고서는 백업 옆 `.report.json`으로 저장한다. 메모리에 있던 진행 중 경기는 DB 이관만으로 이어지지 않는다.

로컬 PostgreSQL에 직접 이관할 때:

```sh
npm ci
# .env의 DATABASE_URL을 로컬에서 접근 가능한 주소로 설정
npm run db:migrate -- data/game.db
npm start
```

보고서의 모든 source/target 수가 일치하고 지문 검증이 성공한 뒤 앱을 시작한다. **검증·인수 완료 전 SQLite 원본과 백업을 삭제하지 않는다.** PostgreSQL 운영 시작 후에는 pg_dump 등 별도 백업 정책도 적용한다. `docker compose down -v`는 데이터 볼륨을 삭제하므로 사용하지 않는다.

## 검증

```sh
# SQLite 복구 경로와 기존 물리/API/WebSocket 테스트
npm test
# 전용 테스트 DB로 설정한 뒤 PostgreSQL에서도 동일 테스트 실행
# PowerShell: $env:TEST_DATABASE_URL='postgresql://.../test_database'
# POSIX: export TEST_DATABASE_URL='postgresql://.../test_database'
npm test
npm run test:load -- 5
```

테스트는 실행마다 무작위 스키마를 생성하고 해당 스키마만 정리한다. `postgres.test.js`는 동일 경기 동시 재저장, 여러 경기의 공유 참가자 통계 갱신, 실패 시 부분 결과 롤백, SQL 파라미터 처리, 바이너리 이관, 대상 덮어쓰기 거절을 확인한다. PostgreSQL 테스트 URL이 없으면 PostgreSQL 전용 테스트는 명시적으로 skip 된다.

이번 작업에서 기존 SQLite 실데이터 12개 테이블을 별도의 로컬 PostgreSQL 검증 DB로 이관했다. users 14, sessions 14, rooms 6, room_members 8, matches 5, match_teams 1, match_players 1, match_results 1, match_events 55, user_statistics 14, friends/map_records 0건이었다. 모든 행 수와 내용 지문이 일치했다. 백업·보고서는 `data/backups/`에 남아 있다.

기존 SQLite 경로 66개 테스트, PostgreSQL 경로 기존 66개 테스트, PostgreSQL 저장/이관 추가 테스트 2개를 검증했다. PostgreSQL 30명·5경기 부하 시험은 평균 tick 2.16ms, 지연 tick 0회, 약 59.8 tick/s였다. 이 수치는 로컬 환경의 단기 결과이며 운영 수용량 보장은 아니다.

이 환경은 Docker 데몬이 실행되지 않아 Compose 컨테이너 실제 기동은 검증하지 못했다. 실제 PostgreSQL 검증은 별도의 로컬 PostgreSQL 19 인스턴스로 수행했다. Compose는 PostgreSQL 17 이미지로 구성했으며 배포 환경에서 위 명령으로 기동 확인해야 한다.

로컬 앱은 검증된 이관 DB로 전환해 `http://localhost:3000`에서 실행했다. 로컬 PostgreSQL은 127.0.0.1:55439에만 바인딩되어 있고 데이터는 `data/pg-migration-test/`에 보존된다. 앱 전용 DB 사용자와 무작위 비밀번호를 만들고 접속 정보는 Git에서 제외된 `.env`에만 기록했다. 이 PostgreSQL은 작업 중 띄운 개발용 프로세스이므로 재부팅 뒤 자동 시작하지 않는다. 배포 시에는 `.env.example`을 기준으로 Compose용 접속 정보와 POSTGRES_PASSWORD를 설정하고 Docker 볼륨 기반 DB를 사용한다. 개발용 `.env`의 접속 주소를 배포용으로 그대로 사용하지 않는다.

음성 개발 도구 설치 시 패키지 정리가 로컬 PostgreSQL 실행 파일에 영향을 줄 수 있어, 개발용 실행 파일을 Git에서 제외된 `data/pg-runtime/`으로 분리했다. DB를 정상 종료한 상태의 물리 백업은 `data/backups/postgres-before-voice-runtime-*/`에 보관했고 기존 데이터 디렉터리는 그대로 사용한다. 로컬 개발 DB 재시작은 PowerShell에서 `& ./data/pg-runtime/bin/postgres.exe -D data/pg-migration-test -p 55439 -h 127.0.0.1`로 실행한 뒤 다른 터미널에서 `npm start`한다. 이는 현재 PC의 개발용 PostgreSQL 19 실행 환경이며, 배포용 PostgreSQL 17 Compose 구성을 바꾸지 않았다.

## SQLite 복구

PostgreSQL 앱을 먼저 종료한다. DATABASE_URL을 제거하고, 보존한 SQLite 원본 또는 검증 백업을 새 복구 파일명으로 지정한다. 기존 파일을 덮어쓰지 않는다.

```powershell
docker compose stop app
$env:DATABASE_URL = ''
Copy-Item -LiteralPath 'data/backups/sqlite-<timestamp>.db' -Destination 'data/game-recovered.db'
$env:DB_FILE = 'data/game-recovered.db'
# .env의 DATABASE_URL이 다시 로드되지 않도록 env-file 옵션 없이 실행
node server/index.js
```

POSIX에서는 백업을 새 파일 `data/game-recovered.db`로 복사한 뒤 `env -u DATABASE_URL DB_FILE=data/game-recovered.db node server/index.js`를 사용한다. 복구 파일이 이미 있으면 다른 새 파일명을 사용한다. SQLite 어댑터는 기존 `server/sqlite.js`로 유지했다.

복구 시점은 백업 시점이다. **PostgreSQL 전환 이후 새로 저장한 데이터는 SQLite 백업에 없으며 자동 역이관하지 않는다.** 그런 경우 PostgreSQL을 먼저 별도 백업하고 추가 데이터를 대조·병합해야 한다. PostgreSQL 데이터나 볼륨을 지우는 방식으로 롤백하지 않는다.

참고: [pg 트랜잭션](https://node-postgres.com/features/transactions), [PostgreSQL INSERT](https://www.postgresql.org/docs/current/sql-insert.html).
