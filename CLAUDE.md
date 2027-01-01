# 뉴스 지도

수집한 뉴스를 사건으로 묶어 세계지도 위에 보여 주는 웹 서비스. 국내는 확대하면 시도, 시군구까지 나뉜다.
2인 팀의 1주 프로젝트이고 발표는 2027-01-07 10시다. 답변, 주석, 커밋 메시지는 한국어로 쓴다.
팀원이 발표에서 코드를 직접 설명해야 하므로, 짧고 읽기 쉬운 코드를 쓰고 새 라이브러리는 꼭 필요할 때만 더한다.

## 지켜야 할 것

- API의 기준은 팀 Notion의 API 명세서 v1.1이고, `docs/api.md`에 1~11번을 옮겨 두었다. 이름과 모양을 그대로 따른다. 명세서에 없는 값을 응답에 더하거나 명세서를 마음대로 고치지 않는다.
- 이 레포는 공개다. 비밀번호, 키, 서버·VPN·DNS 접속 정보는 커밋하지 않는다. `.env`에 두고 예시만 `.env.example`에 적는다.
- `main`에 바로 올리지 않는다. 작업마다 `main`에서 새 브랜치를 만든다.
- `backend`에서 `app/`과 `tests/`를 뺀 나머지(`collector.py`, `db.py`, `schema.sql`, `routers/` 등)는 팀원이 만든 코드다. 함께 정하기 전에는 고치지 않는다.

## 정한 것

- 시간 막대 대신 날짜 하루를 고른다. 최근 7일(Notion 명세서에는 아직 30일), 한국 시간 0시부터 다음 날 0시까지다.
- 지도 조회에는 로그인이 필요 없다. API 12~23번(로그인, 스크랩 등)은 1~11번이 끝난 뒤에 한다.
- 유료 LLM API를 쓰지 않는다.
- 배경 지도는 외부 지도 서버 없이 우리 서버의 OpenStreetMap 조각(`/tiles`)으로 그린다. 조각은 커밋하지 않고 `scripts/download_map.py`로 `map-tiles/`에 받는다. 화면의 © OpenStreetMap 표시는 지우지 않는다.
- 역할: 웹 담당은 화면, API 1~8번, 배포. 데이터 담당은 DB, 뉴스 수집, 위치 추출, 사건 묶기, API 9~11번.

## 실행과 확인

Windows PowerShell 기준. 처음 설치하는 방법은 `README.md`에 있다.

```powershell
cd backend;  .venv\Scripts\python -m uvicorn app.main:app --reload   # API, 8000번
cd frontend; npm run dev                                             # 화면, 5173번. /api는 8000번으로 넘긴다
cd backend;  .venv\Scripts\python -m unittest                        # API 테스트
cd backend;  .venv\Scripts\python collector.py                       # 뉴스 수집. PostgreSQL과 .env 필요
cd frontend; npm run lint; npm run build                             # 화면 검사
```

코드를 고치면 테스트와 화면 검사를 모두 통과시키고, 화면을 바꿨으면 브라우저에서 직접 확인한다.

## 구조

웹 서버는 `app.main:app` 하나다. 뉴스 수집(`collector.py`)은 따로 실행하고, 둘은 DB로만 이어진다. DB와 수집기는 VM에서 계속 돌고, PC에서는 SSH로 이어 쓴다(`README.md`). `routers/`의 로그인·북마크·기사·DB 신고 API도 같은 웹 서버에 연결되어 있다. 웹 서버 시작 시 신고 마이그레이션을 적용한다.

요청 하나는 `App.tsx` → `useApi.ts` → `routes.py` → `repository.py` → `queries.py` 순서로 흐른다.

| 파일 | 하는 일 |
| --- | --- |
| `backend/app/routes.py` | 주소와 함수를 잇고 요청값을 확인한다 |
| `backend/app/repository.py` | 하루치 사건을 지도 단계로 묶고, 정렬하고, 나눈다 |
| `backend/app/queries.py` | DB에서 읽는 SQL. 표의 값을 명세서의 이름으로 바꾼다 |
| `backend/tests/fake_data.py` | 테스트용 가짜 사건 20개. `queries.py`와 같은 이름의 함수를 둔다 |
| `backend/app/places.py`, `backend/places.json` | 나라, 시도, 시군구, 도시 목록과 지도 단계별로 묶는 규칙 |
| `backend/app/schemas.py` | 응답의 모양. 명세서와 이름이 같다 |
| `backend/app/pagination.py`, `errors.py`, `rate_limit.py` | 목록 나누기, 공통 오류 모양, 신고 횟수 제한 |
| `scripts/make_earth.py` | NASA 사진으로 위성 사진 조각(`public/earth`)과 도시 불빛을 만든다. 결과는 커밋돼 있어 다시 실행할 일이 거의 없다 |
| `scripts/download_map.py` | 배경 지도 조각을 받는다. PC와 VM에서 처음 한 번만 실행한다 |
| `frontend/src/App.tsx` | 날짜, 지도 단계, 옆 칸의 상태를 모두 가진다 |
| `frontend/src/NewsMap.tsx` | MapLibre 지구본과 평면 지도, 그 위의 점. 확대 5 이상은 시도, 8 이상은 시군구 |
| `frontend/src/mapStyle.ts`, `dot.ts` | 위성 사진과 배경 지도의 색·길·지명, 확대 단계, 사건이 있는 점과 이름표 |
| `frontend/src/CategoryTabs.tsx`, `DateTabs.tsx` | 지도 위쪽의 분류 상자와 아래쪽의 날짜 상자. 색과 모양은 모두 `index.css`에 있다 |
| `frontend/src/sun.ts`, `sky.ts` | 해와 달의 위치 계산, 낮과 밤과 도시 불빛, 지구본 뒤의 별과 해와 달 |
| `frontend/src/links.ts` | 같은 사건에 함께 나온 나라를 띄운 포물선으로 잇는다. 평소에는 많은 짝 15개, 사건을 펼치면 그 사건의 나라만 |
| `frontend/src/Flag.tsx` | 나라는 국기(`public/flags`), 국내 지역은 깃발(`public/marks`). 없으면 시도, 태극기 순으로 대신한다 |
| `frontend/src/StoryList.tsx`, `StoryDetail.tsx` | 사건 목록(지역, 미확정, 검색이 함께 씀)과 상세 |
| `frontend/src/ReportForm.tsx`, `PlacePicker.tsx` | 위치 신고와 맞는 장소 고르기 |

헷갈리기 쉬운 것:

- 사건 번호는 DB의 UUID를 정수로 바꾼 값이다. 명세서의 번호가 숫자이기 때문이다.
- 장소를 정하지 못한 사건 중 후보 지명이 있으면 `hold`, 없으면 `none`이다.
- 날짜는 기사의 발행 시각이 아니라 수집 시각으로 나눈다.
- 날짜 범위와 SQL 수집 시각은 `backend/news_dates.py`를 지도와 기사 API가 함께 사용한다. 기본값은 오늘, 범위는 최근 7일이다.
- 지도에서 원을 누르면 그 지도의 `level`을 `map_level`로 보낸다. 그래야 원의 숫자와 목록의 사건 수가 같다. `test_stories.py`가 모든 원에서 확인한다.
- 점이 있는 곳은 점 옆에 이름이 나오므로 배경 지도의 지명을 숨긴다(`mapStyle.ts`의 `pinned`).
- `category`, `/api/links`, `/api/stories/{id}/countries`는 Notion 명세서에 없다(`docs/api.md`). 분류를 더하거나 바꾸면 `news_categories.py`, `schemas.py`, `api.ts`를 함께 고친다.
- 나라 연결은 기사에 이름이 나온 나라를 모두 잇는다. 사건이 일어난 나라라는 뜻은 아니다.
- 조회 범위를 바꾸면 `routes.py`의 `SELECTABLE_DAYS`와 수집기의 `HISTORY_DAYS`를 함께 바꾼다.
- 낮과 밤은 고른 날짜가 아니라 늘 지금 시각이다. 국내로 확대하면 그늘이 사라진다.
- `is_fallback`은 더 자세한 위치를 모르는 사건을 모은 원이다. 점선 원으로 그린다.
- 이름표가 겹치면 사건이 많은 쪽만 보인다(`dot.ts`의 `hideOverlaps`). 가려진 것은 마우스를 올리면 나온다.
- 위성 사진과 밤은 확대 4.5부터 흐려져 6에서 사라지고, 그 아래의 배경 지도가 드러난다.
- `/api/stories/unplaced`는 `/api/stories/{id}`보다 먼저 등록해야 한다.
- 지도 응답만 장소 단위의 이름이 `place_level`이고, 다른 응답은 `level`이다.

## 이어서 할 일

1. 신고는 `routers/reports.py`에서 DB에 저장한다. 메모리 신고 경로를 다시 추가하지 않는다. 관리자 검토에는 서버의 `ADMIN_KEY`가 필요하며 프론트엔드로 보내지 않는다.
2. 장소 번호를 바꿀 때는 `backend/places.json`, `frontend/public/korea-*.geojson`의 `id`(지명은 `korea-labels.geojson`), `tests/fake_data.py`, 테스트를 함께 고친다.
3. 수집 상태(`/api/status`)가 생기면 `stale`일 때 "갱신이 늦어지고 있습니다"를 화면에 띄운다.
4. `README.md`의 빈 칸(기획안, 기능 명세, 배포 주소, 회고)을 채운다.

서버를 여러 프로세스로 띄우면 `rate_limit.py`의 신고 제한이 프로세스마다 따로 센다.
