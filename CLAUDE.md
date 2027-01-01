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

- 시간 막대 대신 날짜 하루를 고른다. 최근 30일, 한국 시간 0시부터 다음 날 0시까지다.
- 지도 조회에는 로그인이 필요 없다. API 12~23번(로그인, 스크랩 등)은 1~11번이 끝난 뒤에 한다.
- 유료 LLM API를 쓰지 않는다.
- 배경 지도는 외부 지도 서버 없이 `frontend/public`의 경계 파일로 그린다.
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

웹 서버는 `app.main:app` 하나다. 뉴스 수집(`collector.py`)은 따로 실행하고, 둘은 DB로만 이어진다. `routers/`(로그인, 북마크, `/api/news`)는 화면에서 쓸 때까지 연결하지 않는다.

요청 하나는 `App.tsx` → `useApi.ts` → `routes.py` → `repository.py` 순서로 흐른다.

| 파일 | 하는 일 |
| --- | --- |
| `backend/app/routes.py` | 주소와 함수를 잇고 요청값을 확인한다 |
| `backend/app/repository.py` | 데이터를 꺼낸다. **DB 연결은 여기 안쪽만 바꾼다** |
| `backend/app/fake_data.py` | 가짜 사건 20개. DB가 생기면 지운다 |
| `backend/app/places.py`, `places.json` | 나라, 시도, 시군구, 도시 목록과 지도 단계별로 묶는 규칙 |
| `backend/app/schemas.py` | 응답의 모양. 명세서와 이름이 같다 |
| `backend/app/pagination.py`, `errors.py`, `rate_limit.py` | 목록 나누기, 공통 오류 모양, 신고 횟수 제한 |
| `frontend/src/App.tsx` | 날짜, 지도 단계, 옆 칸의 상태를 모두 가진다 |
| `frontend/src/NewsMap.tsx` | MapLibre 지구본과 핀, 평면 지도와 원. 확대 5 이상은 시도, 8 이상은 시군구 |
| `frontend/src/mapStyle.ts`, `dot.ts` | 배경 지도와 확대 단계, 원과 핀 만들기 |
| `frontend/src/StoryList.tsx`, `StoryDetail.tsx` | 사건 목록(지역, 미확정, 검색이 함께 씀)과 상세 |
| `frontend/src/ReportForm.tsx`, `PlacePicker.tsx` | 위치 신고와 맞는 장소 고르기 |

헷갈리기 쉬운 것:

- 지도에서 원을 누르면 그 지도의 `level`을 `map_level`로 보낸다. 그래야 원의 숫자와 목록의 사건 수가 같다. `test_stories.py`가 모든 원에서 확인한다.
- `is_fallback`은 더 자세한 위치를 모르는 사건을 모은 원이다. 점선 원으로 그린다.
- `/api/stories/unplaced`는 `/api/stories/{id}`보다 먼저 등록해야 한다.
- 지도 응답만 장소 단위의 이름이 `place_level`이고, 다른 응답은 `level`이다.

## 이어서 할 일

1. `news.py`가 `fetch_feed` 중간에서 잘려 올라와 `collector.py`가 켜지지 않는다. 팀원이 온전한 파일을 다시 올려야 한다.
2. `repository.py`를 DB 조회로 바꾼다. 신고도 지금은 메모리에만 있어 서버를 끄면 사라진다. 목록 순서, 검색의 `%`와 `_` 처리는 `docs/api.md`를 따른다. 그 전에 명세서와 다른 표를 팀원과 맞춘다.
   - 사건 번호: 명세서는 숫자 문자열, `stories.id`는 UUID
   - 신고: 명세서는 로그인 없이 받지만, `reports`는 회원 번호가 꼭 있어야 한다
   - 장소 상태: 명세서는 `located`/`none`/`hold`, 표는 `resolved`/`unresolved`
3. 장소 번호는 두 쪽이 같은 규칙을 쓴다. `backend/places.json`과 `backend/app/places.json`은 같은 내용의 복사본이라 함께 고치고, 나중에 하나로 합친다. 번호를 바꿀 때는 `frontend/public/korea-*.geojson`의 `id`, `fake_data.py`, 테스트도 고친다.
4. 진짜 데이터가 들어오면 화면의 "(예시 데이터)" 문구(`App.tsx`)를 지운다.
5. 수집 상태(`/api/status`)가 생기면 `stale`일 때 "갱신이 늦어지고 있습니다"를 화면에 띄운다.
6. `README.md`의 빈 칸(기획안, 기능 명세, 배포 주소, 회고)을 채운다.

서버를 여러 프로세스로 띄우면 `rate_limit.py`의 신고 제한이 프로세스마다 따로 센다.
