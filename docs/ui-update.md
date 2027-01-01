# 뉴스 지도 UI 개편

## 화면과 변경 파일

기존 React·MapLibre를 유지했다. 새로운 화면 구성에 별도의 런타임 라이브러리는 추가하지 않았다.
최초 화면은 홈이며, `#home`, `#map`, `#saved`, `#search`로 화면을 구분한다.

| 파일 | 역할 |
|---|---|
| `frontend/src/App.tsx` | 화면 전환, 날짜·카테고리·지역·상세 패널 상태 |
| `Header.tsx`, `Button.tsx`, `Icon.tsx` | 공통 내비게이션, 버튼, SVG 아이콘 |
| `Home.tsx` | 실시간 지구본, 오늘의 기사 4개, 국가별 현황, 최근 스크랩 |
| `NewsFeed.tsx` | 실제 기사 목록과 페이지 조회, 서버 제목 검색 결과 연결 |
| `ArticleCard.tsx`, `articleFormat.ts` | 기사 카드, 언론사 표시, 카테고리, 발행·수집 시각 구분 |
| `SidePanel.tsx`, `ArticleDetail.tsx` | 데스크톱 슬라이딩 패널·모바일 하단 시트, 상세·원문·신고 |
| `SavedPage.tsx` | 최근 저장순 스크랩, 국가·카테고리·검색 필터, 삭제·상세·지도 이동 |
| `AuthModal.tsx` | 이메일 로그인·8자 이상 회원가입, 기존 Google 인증 연동 |
| `Session.tsx`, `sessionContext.ts` | 로그인 복원·만료·로그아웃, 스크랩 상태·중복 저장 방지 |
| `LocationSearch.tsx` | 기존 장소 검색 API로 국가·도시를 찾아 지도와 목록 이동 |
| `api.ts`, `useApi.ts` | 두 기존 API 응답 형식 처리, 204·오류 처리, 동시 요청 합치기·30초 캐시 |
| `NewsMap.tsx`, `dot.ts`, `mapStyle.ts` | 기존 지도 기능 유지, 작은 화면 시작 배율, 주요 3개 지역만 파동, 지명 폰트 |
| `index.css`, `main.tsx`, `frontend/index.html`, `frontend/public/fonts/` | 디자인 토큰·반응형·인증 제공자·Pretendard 로컬 폰트와 OFL 라이선스 |
| `backend/app/main.py` | 지도 서버에 기존 인증·기사·스크랩 라우터 연결, 공개 Google 클라이언트 ID 조회 |
| `backend/tests/test_app_wiring.py` | 서버 진입점에 필요한 API가 연결됐는지, 비밀번호 최소 길이·공개 설정 검증 |

이번 작업 전부터 있던 `backend/db.py`, `backend/main.py`, `backend/pipeline.py`,
신고 라우터·마이그레이션·신고 테스트의 미커밋 변경은 보존했다.

## 데이터 연결

- 지도·국가 현황·최근 7일: `/api/map`, `/api/links`, `/api/dates`.
- 기사 목록·상세: `/api/news`, `/api/news/{article_id}`. 홈의 기사도 실제 목록 API에서 가져온다.
- 검색: `/api/search`의 실제 검색 결과와 `matched_article_id`로 기사 API를 조회한다.
  검색 페이지 크기는 8건이며 캐시로 동일 기사의 재요청을 줄인다.
- 지역 선택: `/api/places` 검색과 지도 마커. 날짜·지역·카테고리가 바뀌면 해당 조건으로 다시 조회한다.
- 인증: 기존 `/api/auth/signup`, `/login`, `/me`, `/google`을 사용한다.
- Google 공개 설정: `/api/auth/config`는 `google_client_id`만 반환한다. JWT 비밀키와 관리자 키는 반환하지 않는다.
- 스크랩: 기존 `/api/bookmarks`와 `/api/bookmarks/{article_id}`의 GET·POST·DELETE를 사용한다.
  API가 필터를 제공하지 않아 저장 목록의 모든 페이지를 받아 국가·카테고리·검색을 브라우저에서 처리한다.
  정렬은 서버가 반환하는 최근 저장순을 유지한다.
- 위치 신고: 기존 `ReportForm.tsx`와 `/api/reports`를 유지한다.

이미지·요약·발행 시각은 API에 값이 있을 때만 표시한다. 발행 시각이 없으면 시각을 생략하며
수집 시각은 화면에 표시하지 않는다. 기사 수·기사·이미지는 생성하지 않는다.
점 크기 설명과 별도의 지도 이동 문구를 제거했다. 상세와 스크랩의 지역 이름을 누르면
그 이름에 해당하는 지역으로 지도와 목록을 이동한다.

목록은 상세를 보는 동안 DOM에 숨겨 보존한다. 뒤로 가면 기존 스크롤과 더 보기 상태가 유지된다.
날짜·카테고리·지역을 변경하면 새 목록이 생성된다.

## 로그인 설정과 제약

서버의 기존 `GOOGLE_CLIENT_ID`를 사용한다. Google Identity Services가 반환한 ID 토큰을
기존 `/api/auth/google`로 전달하며 검증은 서버에서 한다. Google 콘솔에는 실제 접속 주소를
승인된 JavaScript 출처로 등록해야 한다. 클라이언트 ID는 공개 식별자이며 비밀키가 아니다.

로그인 토큰은 만료 시각과 함께 이 기기의 localStorage에 저장한다. 현재 백엔드는 유효기간
60분의 액세스 토큰을 제공하고 갱신 토큰은 제공하지 않는다. 따라서 새로고침 복원은 가능하지만
만료 후에는 다시 로그인해야 한다. 401 응답과 만료 타이머는 저장 상태를 지우고 재로그인을 안내한다.

Google 실제 계정 선택·동의와 성공 로그인은 자동 테스트하지 않았다. 설정 조회 및 브라우저
인증 연결은 구현했으며, 이메일 인증은 별도 테스트 DB에서 실제 API로 검증했다.

## 별도 백엔드 작업

### 스크랩 보존

현재 저장소에서 7일이 지난 `news_articles`를 자동 삭제하는 작업은 발견하지 못했다.
최근 7일 조회·수집 범위와 실제 행 삭제는 다르다. 스크랩 조회 자체에는 날짜 제한이 없다.

그러나 `schema.sql`의 `bookmarks.article_id`는 원본 기사를 `ON DELETE CASCADE`로 참조한다.
임시 테스트 DB에서도 9일 전 날짜로 바꾸는 것만으로는 스크랩이 사라지지 않지만,
기사 행을 삭제하면 해당 스크랩도 삭제되는 것을 확인했다. 향후 보관 기간에 따라 기사를 정리할 경우
**스크랩된 기사는 삭제 대상에서 제외하거나**, 별도 보존 테이블에 제목·URL·언론사·날짜·지역을
보관하도록 정책과 마이그레이션을 정해야 한다. 이번 UI 작업에서 팀원 소유 DB 스키마는 변경하지 않았다.

### 날짜 기준 통일 완료

`backend/news_dates.py`의 최근 7일·한국 시간 0시 이상 다음 날 0시 미만 범위를 공유한다.
지도 SQL과 기사 목록·집계 SQL 모두 `date_trunc('second', LEAST(observed_at, collected_at))`을
사용한다. 날짜를 생략하면 양쪽 모두 오늘을 조회한다. 발행 시각은 이 필터에 영향을 주지 않는다.
발행일이 오래된 기사, 저장일보다 미래인 관측 시각, 한국 시간 자정 경계를 실제 테스트 DB에서 확인했다.

### 신고 서버 통합 완료

`app/routes.py`의 메모리 신고 경로와 `repository.py`의 신고 목록을 제거했다.
`app.main`과 기존 `main`은 같은 `routers/reports.py`를 사용해 DB에 저장한다.
웹 서버 시작 시 `db.init_reports()`가 `reports_upgrade.sql`을 멱등 적용한다.
기존 신고 데이터는 유지하며 비로그인 신고를 위한 nullable 사용자 ID와 관리용 필드를 준비한다.
미리보기도 신고 전용 프록시 없이 하나의 API 서버로 연결한다.
별도 프로세스를 종료한 뒤 다시 실행해 DB 신고 조회·반려·중복 처리 방지를 검증했다.

## 검증

```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
cd backend
.venv\Scripts\python -m unittest discover -s tests -t . -q
```

브라우저에서는 실제 API 데이터로 홈·지도·검색·상세·날짜·지역·카테고리·평면 전환·낮밤·신고 폼을
확인했다. 데스크톱 1440px와 모바일 390px에서 가로 넘침 없이 동작하는지 확인했다.

운영 DB와 분리된 로컬 PostgreSQL `_test` DB에 실제 기사 응답 40건을 복사해 이메일 회원가입
(7자 차단·8자 허용), 로그인, 새로고침 후 세션 복원, 스크랩 저장·조회·국가/분류/검색 필터·삭제,
상세 원문 새 탭 링크, 목록 스크롤 복원, 로그아웃과 잘못된 비밀번호를 확인했다.
테스트용 계정·스크랩은 운영 DB에 생성하지 않았다. 임시 테스트 서버와 DB는 검증 후 정리했다.
백엔드 테스트는 날짜 통일과 단일 DB 신고 경로 검사를 포함해 48개가 통과했다. 프론트 린트 경고는 없다.

빌드는 성공하며 MapLibre를 포함한 번들의 크기 경고가 남아 있다. 라이브러리를 바꾸지 않고
추후 지도 화면을 지연 로딩하는 최적화를 적용할 수 있다.
