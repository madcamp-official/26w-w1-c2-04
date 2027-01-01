# 세계 뉴스 지도 백엔드

FastAPI + PostgreSQL. 기존 회원가입·로그인·공유 지도·초대 API를 유지하며,
지도 회원에게 세계 뉴스 기사 링크와 마커 좌표를 제공합니다. 프론트엔드는 포함하지 않습니다.

## 실행

```powershell
cd backend
python -m pip install -r requirements.txt
# 최초 설정에만 실행. 이미 존재하는 .env는 변경하지 않습니다.
python setup_env.py
# .env의 DATABASE_URL을 사용 중인 PostgreSQL 주소로 설정
python collector.py                       # 뉴스 수집. 시작할 때 DB 표도 만든다
python -m uvicorn app.main:app --reload   # 웹 서버. 아직 DB 없이 가짜 데이터를 보낸다
```

기존 서버는 의존성 설치 후 재시작하면 됩니다. `collector.py`를 시작하면 `schema.sql`이 새 뉴스 테이블을
추가합니다. 기존 회원·지도 데이터는 삭제하지 않습니다. DB 계정에 스키마/테이블 생성 권한이
필요합니다. API 문서는 `/docs`에서 확인합니다.

## 수집 방식

기본 수집처는 [연합뉴스 세계 RSS](https://www.yna.co.kr/rss/index)와
[BBC World RSS](https://feeds.bbci.co.uk/news/world/rss.xml)입니다.
시작 직후와 이후 30분마다 RSS/Atom을 읽고, 제목·언론사·발행일·원문 링크·대표 좌표만 저장합니다.
기사 본문이나 이미지를 수집하지 않으며, RSS 요약은 위치 판별 후 저장하지 않습니다.
수집처와 주기는 `.env`에서 변경할 수 있습니다. API 키는 필요하지 않습니다.

```dotenv
NEWS_RSS_URLS=https://www.yna.co.kr/rss/international.xml,https://feeds.bbci.co.uk/news/world/rss.xml
NEWS_POLL_SECONDS=1800
```

`NEWS_POLL_SECONDS=0`은 자동 수집을 끕니다. 켜는 경우 최소 300초입니다.
수집 URL은 운영자 설정이며 사용자 요청으로 받지 않습니다. 수집처 사용 조건은
각 제공처에 따릅니다. 연합뉴스 안내는 개인·비상업적 RSS 사용을 허용하며 상업적 사용에는
별도 허가를 요구합니다.

뉴스는 모든 공유 지도에서 같은 공통 카탈로그를 조회합니다. 지도에 가입한 회원만 조회할 수
있고 소유자만 수동 수집을 실행할 수 있습니다. 동시 실행 방지와 5분 대기 제한은 DB를 통해
서버 프로세스 간에도 적용됩니다. 일부 RSS 실패 시 나머지 RSS는 수집하고, 전체 실패 시
수동 요청은 502를 반환합니다. 실패해도 이미 저장된 기사는 유지합니다.
중복 URL은 추가하지 않으며 최초 저장 값을 유지합니다. URL의 추적 파라미터와 fragment는
제거하지만 같은 사건을 다룬 서로 다른 언론사 기사는 별도로 취급합니다.

## 위치 판별 범위와 한계

`news_locations.py`에 등록된 44개 국가와 29개 도시의 한글·영문 별칭을 사용합니다.
제목을 먼저 보고, 지명이 없으면 RSS 요약을 확인합니다. 같은 단계에서 도시가 있으면
도시를 우선하며 여러 도시 또는 여러 국가가 잡히면 제외합니다. 기자의 괄호형 발신지는
요약에서 제거합니다. 미등록 지명만 나오거나 위치를 결정할 수 없는 기사도 제외합니다.
`/news/locations`가 현재 지원하는 지명 목록입니다. 범위를 늘리려면 해당 파일에
대표 좌표와 별칭을 추가하고 서버를 재시작합니다.

좌표는 **국가·도시 대표점**이며 실제 사건 발생 장소가 아닙니다.
`location_accuracy`는 항상 `representative`입니다. 문자열 기반 판별이므로 지명의 동음이의어나
기사에 언급된 장소와 실제 사건 장소의 차이로 오분류할 수 있습니다. 전 세계의 모든 국가와
도시를 자동 지오코딩하는 기능은 포함하지 않습니다. 공급처가 제공하는 최신 RSS 항목부터
수집하므로 과거 기사 전체를 수집하는 기능도 포함하지 않습니다.

## 뉴스 API

> `routers/`의 로그인, 북마크, 뉴스 주소는 아직 웹 서버(`app/main.py`)에 연결하지 않았습니다. 화면에서 쓸 때 연결합니다.

모든 요청에 `Authorization: Bearer <로그인 토큰>`을 포함합니다.
`map_id`는 기존 `POST /api/maps`로 생성하거나 초대로 참여한 지도의 UUID입니다.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/maps/{map_id}/news` | 최신순 기사·마커 목록 |
| GET | `/api/maps/{map_id}/news/locations` | 지원 국가·도시 및 대표 좌표 |
| POST | `/api/maps/{map_id}/news/refresh` | 소유자 수동 수집, 본문 없음 |

목록 쿼리:

| 필드 | 의미 |
|---|---|
| `country_code` | 대문자 ISO 2자리 국가 코드, 예: `JP` |
| `location_id` | 지명 ID, 예: `tokyo`, `US` |
| `west`, `south`, `east`, `north` | 지도 범위, 네 값을 모두 지정. `west > east`이면 날짜변경선 통과 |
| `since` | 발행일 하한(발행일 누락 시 수집일), 시간대 포함 ISO 8601 |
| `limit`, `offset` | 기본 100/0, 최대 limit 200, 최대 offset 100000 |

예: `GET /api/maps/{map_id}/news?west=120&south=20&east=150&north=50&limit=100`

응답 예시(가상 기사):

```json
{
  "items": [{
    "id": "be4099f4-49e5-4c63-bcf7-631e60a58ccb",
    "title": "Tokyo opens a science museum",
    "url": "https://example.com/news/1",
    "publisher": "Example News",
    "published_at": "2026-12-31T00:00:00Z",
    "collected_at": "2026-12-31T00:05:00Z",
    "location_id": "tokyo",
    "location_name": "도쿄",
    "location_kind": "city",
    "country_code": "JP",
    "latitude": 35.6762,
    "longitude": 139.6503,
    "location_accuracy": "representative"
  }],
  "limit": 100,
  "offset": 0,
  "has_more": false
}
```

`published_at`은 피드에 없거나 날짜를 읽을 수 없으면 `null`입니다.
`has_more=true`이면 offset을 limit만큼 늘려 다음 페이지를 읽습니다.
수동 수집 응답에는 `status`, `feeds_succeeded`, `feeds_failed`, `inserted`, `skipped`가
포함됩니다. `status`는 `ok`, `partial`, `busy`, `cooldown` 중 하나입니다.
동시 수집 중이거나 5분 제한 내이면 200 응답에 `busy`/`cooldown`을 반환합니다.

## 검증

```powershell
python -m pip install -r requirements-dev.txt
python -m unittest test_news -v
```

위 테스트는 DB/네트워크 없이 파싱·권한·조회 조건·오류 응답을 검증합니다.
실제 PostgreSQL 통합 검증에는 운영 DB와 별개인 `_test`로 끝나는 폐기 가능한 DB가 필요합니다.

```powershell
$env:HISTORY_TEST_DATABASE_URL = 'postgresql://USER:PASSWORD@HOST:5432/history_test'
python test_backend.py
```

통합 테스트는 그 DB에 계정·지도·뉴스 데이터를 생성합니다. 수집 피드는 가상 데이터로
대체하며 실제 PostgreSQL 저장·중복 방지·접근 권한·범위 조회를 검증합니다.
