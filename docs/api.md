# 뉴스 지도 API (팀 명세서 v1.1 기준, API-01~11)

기준 문서는 팀 Notion의 API 명세서 v1.1입니다. 이 파일은 먼저 만들 API-01~11을 옮겨 적은 것이며(2027-01-01 13시대), 둘이 다르면 v1.1이 맞습니다. API-12~23(로그인, 스크랩, 관심 지역, 맞춤 피드, 비교, 동향)은 필수가 끝난 뒤에 합니다. 예시 값은 모두 설명용입니다.

## 공통 규칙

- 공개 API는 로그인이 필요 없습니다. 관리자 API(10, 11)만 `X-Admin-Key` 헤더를 확인합니다.
- 성공이면 `success`는 true, `error`는 **null로 들어 있습니다**(빠지지 않음). 실패면 `data`가 null입니다. `error`에는 `code`와 `message`만 있습니다.

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "INVALID_DATE_RANGE",
    "message": "조회 가능한 날짜는 오늘을 포함한 최근 7일입니다."
  }
}
```

- 시각은 UTC이고 `2026-12-31T09:15:00Z` 모양입니다. 화면에서 한국 시간으로 바꿉니다.
- `date`는 한국 시간 날짜입니다. 그날 0시 이상 다음 날 0시 미만에 수집된 기사만 셉니다. 응답의 `from`, `to`는 이 구간을 UTC로 바꾼 값입니다.
- 사건과 신고의 번호는 숫자를 담은 **문자열**, 기사 번호는 **UUID**입니다.
- 목록은 기간 안 마지막 수집 시각이 최근인 순서이고, 같으면 사건 번호가 큰 것이 먼저입니다.
- 날짜를 바꾸면 고른 지역과 지도 확대는 그대로 두고, 커서와 이전 요청은 버립니다.
- `coverage_status`: `complete`(지난 날짜의 예상 파일을 모두 처리), `partial`(일부 처리 또는 오늘), `pending`(처리한 파일 없음). 결과가 비어도 200입니다.

### 오류 코드

| 상태 | 코드 | 언제 |
| --- | --- | --- |
| 400 | `INVALID_DATE_RANGE` | 날짜가 최근 7일 밖(미래 포함) |
| 400 | `INVALID_CURSOR` | 커서가 잘못됐거나 조회 조건이 달라짐 |
| 401 | `UNAUTHORIZED` | 관리자 키가 없거나 틀림 |
| 404 | `NOT_FOUND` | 없는 장소, 사건, 기사, 신고 |
| 409 | `ALREADY_REVIEWED` | 이미 처리한 신고 |
| 422 | `INVALID_INPUT` | 요청값의 형식이나 허용 범위가 틀림 |
| 429 | `TOO_MANY_REPORTS` | 신고 횟수 초과 |
| 500 | `INTERNAL_ERROR` | "서버 오류가 발생했습니다." |
| 503 | `SERVICE_UNAVAILABLE` | "서비스에 일시적으로 연결할 수 없습니다." |

날짜의 **형식**이 틀린 경우(`2027-13-01` 등)는 v1.1에 따로 적혀 있지 않습니다. 422의 설명("요청값의 형식")에 해당한다고 보고 422 `INVALID_INPUT`으로 합니다.

### 함께 쓰는 모양

- **Place:** `id`, `name`, `level`(country/sido/sigungu/city), `country_code`(두 글자), `lat`, `lng`
- **StorySummary:** `id`, `title`, `place_status`(located/none/hold), `place`(Place 또는 null), `article_count`, `outlet_count`, `first_seen_at`, `last_seen_at`. 개수와 시각은 고른 날짜 안의 값이고, 기사가 없으면 시각은 null
- **Article:** `id`, `title`, `outlet_name`, `url`, `seen_at`, `published_at`(null 가능), `place_status`, `place`(null 가능)
- **PageInfo:** `limit`, `next_cursor`(없으면 null), `has_more`

### 명세서와 다른 것

2027-01-01에 팀이 정한 것입니다. **Notion 명세서에는 아직 없어 함께 고쳐야 합니다.**

- 조회 범위를 30일에서 7일로 줄였습니다. 아래 표에도 7일로 적었습니다.
- `GET /api/stories/{id}/countries?date=`: 사건의 기사에 나온 나라들. 응답은 `{"items": [Place, ...]}`이고 대표 장소의 나라가 맨 앞입니다. 없는 사건은 404입니다. 지도에서 나라를 포물선으로 잇는 데 씁니다.
- `GET /api/links?date=&category=`: 같은 사건에 함께 나온 나라의 짝. 사건이 많은 순서로 15개까지입니다. 응답은 `/api/map`처럼 `date`, `from`, `to`가 있고 `items`는 `[{"places": [Place, Place], "story_count": 3}, ...]`입니다. 지도에 기본으로 그리는 포물선에 씁니다.
- 요청값 `category`: 아래와 같습니다.

### 명세서에 없는 요청값: `category`

분류 탭을 만들며 더했습니다. 응답의 모양은 바뀌지 않습니다.

- 받는 곳: `/api/map`, `/api/links`, `/api/places/{id}/stories`, `/api/stories/unplaced`, `/api/search`
- 값: `politics`, `economy`, `society`, `culture`, `science_tech`, `sports`, `other`. 생략하면 전체이고, 다른 값은 422입니다.
- 사건의 분류(`stories.category`)로 거릅니다. 값은 `backend/news_categories.py`가 정합니다.

## API-01 `GET /api/map` 지역별 사건 집계

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| query | `date` | 아니요 | `YYYY-MM-DD`. 한국 시간 기준 최근 7일. 생략하면 오늘 |
| query | `level` | 아니요 | `country`(기본), `sido`, `sigungu` |

```json
{
  "success": true,
  "data": {
    "level": "sido",
    "date": "2026-12-31",
    "from": "2026-12-30T15:00:00Z",
    "to": "2026-12-31T15:00:00Z",
    "last_updated_at": "2026-12-31T09:30:00Z",
    "coverage_status": "partial",
    "places": [
      {
        "id": "KR-26",
        "name": "부산",
        "lat": 35.18,
        "lng": 129.07,
        "place_level": "sido",
        "is_fallback": false,
        "story_count": 1,
        "article_count": 2,
        "top_story": {
          "id": "812",
          "title": "부산 북항 개발 관련 소식"
        }
      }
    ]
  },
  "error": null
}
```

- 사건 하나는 원 하나에만 셉니다. 장소 미확정 사건은 뺍니다.
- 단계별로 `country`는 모든 나라, `sido`는 국내 시도와 해외 나라, `sigungu`는 국내 시군구와 해외 도시입니다. 더 좁은 장소를 모르는 사건은 시도나 나라에 남습니다.
- `is_fallback`: "기대 단계보다 넓은 장소에 남은 사건만 집계했는지 여부". `sigungu`에서 부산에 남은 원, 해외 나라에 남은 원이 true라고 해석했습니다.
- `top_story`는 기간 안에서 기사가 가장 최근에 나온 사건입니다. 같으면 번호가 큰 사건입니다.
- 지도 장소의 단위 이름은 `place_level`이고 `country_code`가 없습니다. 다른 API의 Place는 `level`입니다.
- 오류: 400 `INVALID_DATE_RANGE`, 422

## API-02 `GET /api/dates` 날짜 목록

요청값은 없습니다. `dates`는 **정확히 7개**이고 오래된 날짜부터입니다(아래 예시는 가운데 5개를 줄임).

```json
{
  "success": true,
  "data": {
    "available_from": "2026-12-25",
    "available_to": "2026-12-31",
    "timezone": "Asia/Seoul",
    "dates": [
      { "date": "2026-12-25", "story_count": 0, "article_count": 0, "coverage_status": "pending" },
      { "date": "2026-12-31", "story_count": 2, "article_count": 3, "coverage_status": "partial" }
    ]
  },
  "error": null
}
```

- 사건 수에는 장소 미확정 사건도 들어갑니다. 그래서 지도의 합계와 다를 수 있습니다.

## API-03 `GET /api/places/{id}/stories` 지역의 사건 목록

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| path | `id` | 예 | 장소 번호. `KR-26` |
| query | `date` | 아니요 | `YYYY-MM-DD`. 한국 시간 기준 최근 7일. 생략하면 오늘 |
| query | `map_level` | 아니요 | `country`, `sido`, `sigungu`. 지도에서 누른 원과 같은 사건만. 없으면 하위 지역 포함 |
| query | `limit` | 아니요 | 기본 20, 1~50 |
| query | `cursor` | 아니요 | 이전 응답의 `next_cursor`. 첫 페이지는 생략 |

```json
{
  "success": true,
  "data": {
    "place": {
      "id": "KR-26",
      "name": "부산",
      "level": "sido",
      "country_code": "KR",
      "lat": 35.18,
      "lng": 129.07
    },
    "map_level": "sido",
    "date": "2026-12-31",
    "from": "2026-12-30T15:00:00Z",
    "to": "2026-12-31T15:00:00Z",
    "total_count": 1,
    "items": [
      {
        "id": "812",
        "title": "부산 북항 개발 관련 소식",
        "place_status": "located",
        "place": {
          "id": "KR-26",
          "name": "부산",
          "level": "sido",
          "country_code": "KR",
          "lat": 35.18,
          "lng": 129.07
        },
        "article_count": 2,
        "outlet_count": 2,
        "first_seen_at": "2026-12-30T16:00:00Z",
        "last_seen_at": "2026-12-31T09:15:00Z"
      }
    ],
    "page": {
      "limit": 20,
      "next_cursor": null,
      "has_more": false
    }
  },
  "error": null
}
```

- 지도 원의 `story_count`와 `total_count`가 같아야 합니다.
- 오류: 400 `INVALID_DATE_RANGE`, 400 `INVALID_CURSOR`, 404, 422

## API-04 `GET /api/stories/{id}` 사건 상세

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| path | `id` | 예 | 사건 번호 |
| query | `date` | 아니요 | `YYYY-MM-DD`. 한국 시간 기준 최근 7일. 생략하면 오늘 |
| query | `limit` | 아니요 | 기본 20, 1~50 |
| query | `cursor` | 아니요 | 이전 응답의 `next_cursor`. 첫 페이지는 생략 |

```json
{
  "success": true,
  "data": {
    "story": {
      "id": "812",
      "title": "부산 북항 개발 관련 소식",
      "place_status": "located",
      "place": {
        "id": "KR-26",
        "name": "부산",
        "level": "sido",
        "country_code": "KR",
        "lat": 35.18,
        "lng": 129.07
      },
      "article_count": 2,
      "outlet_count": 2,
      "first_seen_at": "2026-12-30T16:00:00Z",
      "last_seen_at": "2026-12-31T09:15:00Z"
    },
    "date": "2026-12-31",
    "from": "2026-12-30T15:00:00Z",
    "to": "2026-12-31T15:00:00Z",
    "articles": [
      {
        "id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
        "title": "부산 북항 개발 관련 소식",
        "outlet_name": "예시언론",
        "url": "https://example.com/news/812",
        "seen_at": "2026-12-31T09:15:00Z",
        "published_at": null,
        "place_status": "located",
        "place": {
          "id": "KR-26",
          "name": "부산",
          "level": "sido",
          "country_code": "KR",
          "lat": 35.18,
          "lng": 129.07
        }
      },
      {
        "id": "c59bd07f-744a-42e8-b40a-569bd2922f15",
        "title": "부산 북항 개발 계획 관련 보도",
        "outlet_name": "예시언론2",
        "url": "https://example.org/news/400",
        "seen_at": "2026-12-30T16:00:00Z",
        "published_at": null,
        "place_status": "located",
        "place": {
          "id": "KR-26",
          "name": "부산",
          "level": "sido",
          "country_code": "KR",
          "lat": 35.18,
          "lng": 129.07
        }
      }
    ],
    "page": {
      "limit": 20,
      "next_cursor": null,
      "has_more": false
    }
  },
  "error": null
}
```

- 고른 날짜의 기사만 옵니다. **`date`를 꼭 함께 보내세요.** 생략하면 오늘 기사만 나와, 어제 사건은 빈 목록(200)이 됩니다.
- 오류: 400 `INVALID_DATE_RANGE`, 400 `INVALID_CURSOR`, 404, 422

## API-05 `GET /api/stories/unplaced` 장소 없음·보류 사건

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| query | `date` | 아니요 | `YYYY-MM-DD`. 한국 시간 기준 최근 7일. 생략하면 오늘 |
| query | `status` | 아니요 | `none`, `hold`. 생략하면 둘 다 |
| query | `limit` | 아니요 | 기본 20, 1~50 |
| query | `cursor` | 아니요 | 이전 응답의 `next_cursor`. 첫 페이지는 생략 |

```json
{
  "success": true,
  "data": {
    "date": "2026-12-31",
    "from": "2026-12-30T15:00:00Z",
    "to": "2026-12-31T15:00:00Z",
    "status": "hold",
    "total_count": 1,
    "items": [
      {
        "id": "813",
        "title": "지역 미확정 경제 소식",
        "place_status": "hold",
        "place": null,
        "article_count": 1,
        "outlet_count": 1,
        "first_seen_at": "2026-12-30T16:00:00Z",
        "last_seen_at": "2026-12-31T09:15:00Z"
      }
    ],
    "page": {
      "limit": 20,
      "next_cursor": null,
      "has_more": false
    }
  },
  "error": null
}
```

- 서버에서 이 주소를 `/api/stories/{id}`보다 먼저 등록합니다.
- 오류: 400 `INVALID_DATE_RANGE`, 400 `INVALID_CURSOR`, 422

## API-06 `GET /api/search` 제목 검색

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| query | `q` | 예 | 앞뒤 공백을 뺀 2~50자 |
| query | `date` | 아니요 | `YYYY-MM-DD`. 한국 시간 기준 최근 7일. 생략하면 오늘 |
| query | `limit` | 아니요 | 기본 20, 1~50 |
| query | `cursor` | 아니요 | 이전 응답의 `next_cursor`. 첫 페이지는 생략 |

```json
{
  "success": true,
  "data": {
    "q": "부산 북항",
    "date": "2026-12-31",
    "from": "2026-12-30T15:00:00Z",
    "to": "2026-12-31T15:00:00Z",
    "total_count": 1,
    "items": [
      {
        "story": {
          "id": "812",
          "title": "부산 북항 개발 관련 소식",
          "place_status": "located",
          "place": {
            "id": "KR-26",
            "name": "부산",
            "level": "sido",
            "country_code": "KR",
            "lat": 35.18,
            "lng": 129.07
          },
          "article_count": 2,
          "outlet_count": 2,
          "first_seen_at": "2026-12-30T16:00:00Z",
          "last_seen_at": "2026-12-31T09:15:00Z"
        },
        "matched_article_id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
        "matched_title": "부산 북항 개발 관련 소식"
      }
    ],
    "page": {
      "limit": 20,
      "next_cursor": null,
      "has_more": false
    }
  },
  "error": null
}
```

- `%`와 `_`는 글자 그대로 찾습니다.
- 오류: 400 `INVALID_DATE_RANGE`, 400 `INVALID_CURSOR`, 422

## API-07 `GET /api/places` 장소 찾기

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| query | `q` | 예 | 공백을 뺀 1~50자 |
| query | `limit` | 아니요 | 기본 20, 1~50 |

```json
{
  "success": true,
  "data": {
    "q": "부산",
    "items": [
      {
        "place": {
          "id": "KR-26",
          "name": "부산",
          "level": "sido",
          "country_code": "KR",
          "lat": 35.18,
          "lng": 129.07
        },
        "display_name": "대한민국 부산광역시",
        "matched_alias": "부산"
      }
    ]
  },
  "error": null
}
```

- 완전히 같은 이름, 앞부분이 같은 이름, 그 밖의 부분 일치 순서입니다. 같으면 이름, 번호 순입니다.
- `display_name`은 상위 지역을 붙인 이름입니다. `matched_alias`는 별칭이 맞으면 그 별칭, 이름이 맞으면 null입니다. (v1.1의 예시는 이름도 "부산"인데 별칭이 들어 있어 설명과 어긋납니다. 설명을 따릅니다.)
- 오류: 422

## API-08 `POST /api/reports` 위치 오류 신고

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| body | `article_id` | 예 | 기사 UUID |
| body | `reason_type` | 예 | `wrong_region`, `no_location`, `ambiguous`, `other` |
| body | `reason` | 예 | 공백을 뺀 1~500자 |
| body | `suggested_place_id` | 아니요 | 맞는 장소 번호. 생략하거나 null |

```json
{
  "article_id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
  "reason_type": "wrong_region",
  "reason": "제목의 지역을 다시 확인해 주세요.",
  "suggested_place_id": "KR-26"
}
```

응답 201

```json
{
  "success": true,
  "data": {
    "id": "501",
    "status": "open",
    "created_at": "2026-12-31T09:40:00Z"
  },
  "error": null
}
```

- 같은 접속 주소에서 1분에 5번까지입니다. 접속 주소는 DB에 저장하지 않습니다.
- 오류: 404(없는 기사나 제안 장소), 422, 429 `TOO_MANY_REPORTS`

## API-09 `GET /api/status` 수집 상태

요청값은 없습니다.

```json
{
  "success": true,
  "data": {
    "last_success_at": "2026-12-31T09:30:00Z",
    "latest_seen_at": "2026-12-31T09:15:00Z",
    "last_attempt_at": "2026-12-31T09:28:00Z",
    "article_count_24h": 3,
    "story_count_24h": 2,
    "pending_file_count": 120,
    "available_from": "2026-12-25",
    "available_to": "2026-12-31",
    "backfill_status": "running",
    "stale": false,
    "checked_at": "2026-12-31T10:00:00Z"
  },
  "error": null
}
```

- `stale`은 최신 기사 시각이 2시간 이상 지났거나 기사가 없으면 true입니다.
- `backfill_status`: `pending`, `running`, `complete`, `failed`. `pending_file_count`는 셀 수 없으면 null입니다.

## API-10 `GET /api/admin/reports` 신고 목록

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| header | `X-Admin-Key` | 예 | 관리자 키. 브라우저 코드에 넣지 않음 |
| query | `status` | 아니요 | `open`(기본), `applied`, `rejected`, `all` |
| query | `limit` | 아니요 | 기본 20, 1~50 |
| query | `cursor` | 아니요 | 이전 응답의 `next_cursor`. 첫 페이지는 생략 |

```json
{
  "success": true,
  "data": {
    "status": "open",
    "total_count": 1,
    "items": [
      {
        "report": {
          "id": "501",
          "article_id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
          "reason_type": "wrong_region",
          "reason": "제목의 지역을 다시 확인해 주세요.",
          "suggested_place_id": "KR-26",
          "status": "open",
          "created_at": "2026-12-31T09:40:00Z",
          "reviewed_at": null,
          "resolution": null
        },
        "article": {
          "id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
          "title": "부산 북항 개발 관련 소식",
          "outlet_name": "예시언론",
          "url": "https://example.com/news/812",
          "seen_at": "2026-12-31T09:15:00Z",
          "published_at": null,
          "place_status": "located",
          "place": {
            "id": "KR-26",
            "name": "부산",
            "level": "sido",
            "country_code": "KR",
            "lat": 35.18,
            "lng": 129.07
          }
        }
      }
    ],
    "page": {
      "limit": 20,
      "next_cursor": null,
      "has_more": false
    }
  },
  "error": null
}
```

- 최근에 접수한 신고부터입니다.
- 오류: 400 `INVALID_CURSOR`, 401, 422

## API-11 `PATCH /api/admin/reports/{id}` 신고 처리

| 위치 | 이름 | 필수 | 설명 |
| --- | --- | --- | --- |
| header | `X-Admin-Key` | 예 | 관리자 키 |
| path | `id` | 예 | 신고 번호 |
| body | `status` | 예 | `applied`, `rejected` |
| body | `place_status` | 조건부 | `applied`이면 필수: `located`, `none`, `hold` |
| body | `place_id` | 조건부 | `applied`이고 `located`이면 필수 |
| body | `resolution` | 예 | 검토 사유 1~500자 |

```json
{
  "success": true,
  "data": {
    "report": {
      "id": "501",
      "article_id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
      "reason_type": "wrong_region",
      "reason": "제목의 지역을 다시 확인해 주세요.",
      "suggested_place_id": "KR-26",
      "status": "applied",
      "created_at": "2026-12-31T09:40:00Z",
      "reviewed_at": "2026-12-31T09:50:00Z",
      "resolution": "기사 제목과 지역 정보를 확인해 부산으로 확정함."
    },
    "article": {
      "id": "d42af573-8073-48c4-9f8a-9b8eb2d8b907",
      "title": "부산 북항 개발 관련 소식",
      "outlet_name": "예시언론",
      "url": "https://example.com/news/812",
      "seen_at": "2026-12-31T09:15:00Z",
      "published_at": null,
      "place_status": "located",
      "place": {
        "id": "KR-26",
        "name": "부산",
        "level": "sido",
        "country_code": "KR",
        "lat": 35.18,
        "lng": 129.07
      }
    },
    "story_id": "812",
    "story_place_status": "located",
    "story_place": {
      "id": "KR-26",
      "name": "부산",
      "level": "sido",
      "country_code": "KR",
      "lat": 35.18,
      "lng": 129.07
    }
  },
  "error": null
}
```

- 기사의 위치와 사건의 대표 장소를 한 트랜잭션으로 고치고, 수집기가 덮어쓰지 않게 `manual_override`를 true로 둡니다.
- 오류: 401, 404, 409 `ALREADY_REVIEWED`, 422
