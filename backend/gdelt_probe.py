import httpx
import json

BASE_URL = "https://api.gdeltproject.org/api/v2/doc/doc"

params = {
    "query": '"South Korea"',
    "mode": "artlist",
    "format": "json",
    "maxrecords": 10,
    "timespan": "1d",
    "sort": "datedesc"
}

response = httpx.get(
    BASE_URL,
    params=params,
    timeout=30
)

print("Status:", response.status_code)

response.raise_for_status()

data = response.json()
articles = data.get("articles", [])

print("기사 개수:", len(articles))

print(
    json.dumps(
        articles[:2],
        ensure_ascii=False,
        indent=2
    )
)