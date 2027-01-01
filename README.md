# 26w-w1-c2-04

## 공통과제 I : 웹 기반 프로젝트 (2인 1팀)

**목적:** 공통 과제를 함께 수행하며 웹 개발의 전체 흐름을 빠르게 익히고 협업에 적응하기

**결과물:** 기획부터 배포까지 완료된 웹 서비스와 관련 문서 일체

---

## 팀원

| 이름 | 학교 | GitHub | 역할 |
|---|---|---|---|
| 팀원 1 |  |  |  |
| 팀원 2 |  |  |  |

---

## 기획안

- **주제:**
- **목적:**
- **핵심 기능:**
  -
  -
  -
- **예상 사용자:**
- **팀원별 역할:**


### 개발 일정

| 날짜 | 목표 |
|---|---|
| Day 1 |  |
| Day 2 |  |
| Day 3 |  |
| Day 4 |  |
| Day 5 |  |
| Day 6 |  |
| Day 7 |  |

---

## 기능 명세서

| 기능 | 설명 | 우선순위 |
|---|---|---|
|  |  | 필수 |
|  |  | 필수 |
|  |  | 선택 |
|  |  | 선택 |

---

## IA 및 화면 설계서

### 서비스 구조 (IA)

<!-- Figma 링크 또는 이미지 첨부 -->

### 페이지별 화면 설계

| 페이지 | 주요 UI 요소 | 사용자 행동 | 비고 |
|---|---|---|---|
| 메인 |  |  |  |
|  |  |  |  |
|  |  |  |  |

---

## DB 스키마

<!-- ERD 이미지 또는 테이블 정의 -->

### 테이블 목록

| 테이블명 | 설명 |
|---|---|
|  |  |
|  |  |

### 주요 테이블 스키마

```sql
-- 예시
CREATE TABLE users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  ...
);
```

---

## API 문서

| Method | Endpoint | 설명 | 요청 | 응답 | 인증 |
|---|---|---|---|---|---|
| GET |  |  |  |  |  |
| POST |  |  |  |  |  |
| PUT |  |  |  |  |  |
| DELETE |  |  |  |  |  |

---

## 배포 결과물

- **서비스 URL:** https://newsmap.madcamp-kaist.org
- **시연 영상:** (선택)

### 실행 방법

Python 3.11 이상과 Node.js 22.12 이상이 필요합니다. 터미널 두 개를 엽니다. (Windows PowerShell 기준)

진짜 뉴스는 캠프 VM의 PostgreSQL에 있습니다. PC에 PostgreSQL을 설치하지 않고, VPN을 켠 뒤 SSH로 이어서 씁니다. `news-map`은 `~/.ssh/config`에 등록한 VM의 이름입니다.

```powershell
# 처음 한 번: DB 비밀번호가 든 설정 파일을 받는다. 커밋하지 않는다.
scp news-map:news-map/backend/.env backend/.env

# 처음 한 번: 배경 지도(약 140MB)를 map-tiles 폴더에 받는다. 없으면 지도가 파랗게만 보인다.
python scripts/download_map.py

# 터미널 0: DB 연결. 켜 둔 채로 둔다. 아무 말도 안 나오면 연결된 것이다.
ssh -N -L 5432:127.0.0.1:5432 news-map
```

```powershell
# 터미널 1: API 서버
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --reload
```

```powershell
# 터미널 2: 화면
cd frontend
npm install
npm run dev
```

- 화면: http://localhost:5173
- API 문서: http://localhost:8000/docs
- API 명세서: [docs/api.md](docs/api.md)
- API 테스트: `backend`에서 `.venv\Scripts\python -m unittest`
- 화면 검사: `frontend`에서 `npm run lint`와 `npm run build`

API 테스트는 `backend/tests/fake_data.py`의 가짜 사건 20개를 써서 DB 없이도 돌아갑니다.

뉴스 수집(`collector.py`)은 VM에서 `news-collector` 서비스로 계속 돌고 있어 PC에서 켤 필요가 없습니다. 따로 DB를 만들어 돌릴 때는 준비하는 방법은 [backend/README.md](backend/README.md)에 있습니다.

### 배포용 실행

화면을 먼저 빌드하면 API 서버가 화면까지 같은 주소에서 보냅니다. 서버 하나만 실행하면 됩니다.

```powershell
cd frontend
npm ci
npm run build
cd ../backend
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- 화면과 API: http://localhost:8000
- 리눅스에서는 `.venv\Scripts\python` 대신 `.venv/bin/python`을 씁니다.
- 화면 코드를 고치면 다시 빌드하고, 서버 코드를 고치면 서버를 다시 켭니다.
- 신고 횟수 제한이 메모리에 있으므로 `--workers`로 프로세스를 늘리지 않습니다.

### 다시 배포하기

캠프 VM의 `~/news-map`에 코드와 빌드한 화면을 올리고, `news-map` 서비스(systemd)로 실행합니다. 공개 주소는 Cloudflare 터널이 VM의 8000번으로 이어 줍니다.

커밋한 코드가 올라갑니다. VPN을 켜고 레포 폴더에서 실행합니다. `news-map`은 각자 `~/.ssh/config`에 등록한 VM의 이름입니다.

```powershell
npm --prefix frontend run build
git archive -o "$env:TEMP\backend.tar" HEAD backend scripts
scp "$env:TEMP\backend.tar" news-map:backend.tar
ssh news-map "rm -rf ~/news-map/backend/app ~/news-map/frontend/dist && tar -xf backend.tar -C ~/news-map"
scp -r frontend/dist news-map:news-map/frontend/
ssh news-map "cd ~/news-map/backend && .venv/bin/python -m pip install -q -r requirements.txt && sudo systemctl restart news-map news-collector"
```

- 배경 지도는 VM에서 처음 한 번만 받습니다: `ssh news-map "python3 ~/news-map/scripts/download_map.py"`
- 상태: `ssh news-map "systemctl status news-map"`
- 기록: `ssh news-map "journalctl -u news-map -n 50"`
- 뉴스 수집은 `news-map` 대신 `news-collector`로 봅니다.

### 지도 자료 출처

- 배경 지도와 해외 지명: © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자(ODbL), [Protomaps](https://protomaps.com)가 만든 지도 조각. 세계는 확대 6, 국내는 확대 12까지 받습니다.
- 별: [예일 밝은 별 목록 5판](http://tdc-www.harvard.edu/catalogs/bsc5.html)에서 5등급보다 밝은 1,630개. `scripts/make_stars.py`로 만들었습니다.
- 낮과 밤, 해와 달: 지금 시각의 위치를 미국 해군성 천문대(해)와 Astronomical Almanac(달)의 근사식으로 계산합니다. 해와 달은 잘 보이도록 실제보다 3배 크게 그립니다.
- 도시 불빛: NASA Earth Observatory의 [Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)(NASA Suomi NPP VIIRS). `scripts/make_earth.py`로 불빛만 골랐습니다.
- 위성 사진: NASA Earth Observatory의 [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/) 1월 사진. 같은 스크립트로 지도에 맞게 펴고 조각으로 나눴습니다.
- 국내 시도·시군구 깃발: [위키미디어 공용](https://commons.wikimedia.org/wiki/Category:Flags_of_municipalities_in_South_Korea)(퍼블릭 도메인 표시). 파일마다의 원래 이름은 `frontend/public/marks/SOURCES.json`에 있습니다.
- 국기: [flag-icons](https://github.com/lipis/flag-icons) 7.10.0 (MIT)
- 시도·시군구 경계와 이름: 통계청 SGIS(공공누리 제1유형), [vuski/admdongkor](https://github.com/vuski/admdongkor) (CC BY 4.0), 2026-10-01 기준. npm `@makechart/koreamapadv`에 담긴 자료를 경위도로 되돌려 썼습니다.

### 기술 스택

| 분류 | 사용 기술 |
|---|---|
| Frontend |  |
| Backend |  |
| Database |  |
| Deployment |  |
| 기타 |  |

---

## 회고 문서

> [KPT 방법론 참고](https://velog.io/@habwa/%EB%8B%A8%EA%B8%B0-%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8-%ED%9A%8C%EA%B3%A0-KPT-%EB%B0%A9%EB%B2%95%EB%A1%A0)

### Keep — 잘 된 점, 다음에도 유지할 것

-
-
-

### Problem — 아쉬웠던 점, 개선이 필요한 것

-
-
-

### Try — 다음번에 시도해볼 것

-
-
-

### 팀원별 소감

**팀원 1:**

> 

**팀원 2:**

> 

---

## 참고 자료

- [SDD(스펙 주도 개발) 이해하기](https://news.hada.io/topic?id=21338)
- [Software Design Document Best Practices](https://www.atlassian.com/work-management/project-management/design-document)
- [IA 정보구조도 작성 방법](https://brunch.co.kr/@nyonyo/7)
- [기획자 화면설계서 작성법](https://brunch.co.kr/@soup/10)
- [Figma 와이어프레임 가이드](https://www.figma.com/ko-kr/resource-library/what-is-wireframing/)
- [무료 Figma 와이어프레임 키트](https://www.figma.com/ko-kr/templates/wireframe-kits/)
- [와이어프레임 실전](https://www.elancer.co.kr/blog/view?seq=164)
- [ERD/DB 설계 총정리](https://inpa.tistory.com/entry/DB-%F0%9F%93%9A-%EB%8D%B0%EC%9D%B4%ED%84%B0-%EB%AA%A8%EB%8D%B8%EB%A7%81-%EA%B0%9C%EB%85%90-ERD-%EB%8B%A4%EC%9D%B4%EC%96%B4%EA%B7%B8%EB%9E%A8)
- [API 명세서 작성 가이드라인](https://velog.io/@sebinChu/BackEnd-API-%EB%AA%85%EC%84%B8%EC%84%9C-%EC%9E%91%EC%84%B1-%EA%B0%80%EC%9D%B4%EB%93%9C-%EB%9D%BC%EC%9D%B8)
- [좋은 README 작성하는 방법](https://velog.io/@sabo/good-readme)
- [단기 프로젝트 회고 KPT 방법론](https://velog.io/@habwa/%EB%8B%A8%EA%B8%B0-%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8-%ED%9A%8C%EA%B3%A0-KPT-%EB%B0%A9%EB%B2%95%EB%A1%A0)
