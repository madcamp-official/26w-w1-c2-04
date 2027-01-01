from news_locations import LOCATIONS


KOREA_REGIONS = [
    (
        loc.id,
        loc.name,
        loc.latitude,
        loc.longitude,
        loc.aliases
    )
    for loc in LOCATIONS
    if loc.kind == "admin1"
]


KOREA_DISTRICTS = [
    loc
    for loc in LOCATIONS
    if loc.kind == "admin2"
]