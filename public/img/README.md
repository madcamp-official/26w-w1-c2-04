# Who's Driving? visual assets

Created with the built-in imagegen tool for this project. The scenes are illustrative racing environments; the campus image is not a documentary photograph of KAIST. Existing map geometry, physics, and OpenStreetMap attribution remain in the game.

- `rally-hero.webp`: Photorealistic, cinematic 16:9 motorsport photograph. White rally hatchback with red and black livery drifting through an icy Alpine hairpin, detailed snow spray, realistic paint and glass. Car placed in the right half with open, dark mountain valley on the left for interface text. Low camera, natural sunlight, cool grading. No readable logos, UI, watermarks, or text.
- `track-atlas.webp`: Four equal photos in a 2 × 2 grid without gutters. Top left: leafy Korean university road and a white sedan. Top right: desert canyon and rally buggy at sunset. Bottom left: snowy Alpine hairpin and white/red rally hatchback. Bottom right: lush tropical dirt trail and blue offroad jeep. Natural, cinematic commercial photography, no captions or readable logos. The interface selects each quadrant through CSS.
- `vegetation-atlas.webp`: Four isolated photographic trees on a transparent background in equal columns: temperate broadleaf, snow-covered Alpine spruce, tall tropical broadleaf, and palm. Full trunks and detailed natural foliage, a common ground baseline, natural daylight, no background or text. Used for instanced alpha cutout vegetation in the game.
- `alpine-panorama.webp`: Photorealistic 360° equirectangular Alpine winter panorama, continuous edges, snow-covered jagged mountains, distant conifer forest, pale blue sky and thin clouds. Horizon at mid-height, early afternoon light, no foreground objects, vehicles, buildings, roads, or text. Used as the Frozen Peak environment background.

- `logo.svg`, `mark.svg`: the game logo and icon, drawn from scratch as vector shapes (no font or screenshot inside).
- `map/`, `hero/`, `ctl/`: rendered from this game (top-down minimap backgrounds, menu photos, pedal/wheel/booster sprites). `hero/` replaces the earlier `rally-hero.webp` and `track-atlas.webp` in the menus.

Terrain, road and sky textures live in `public/assets`; their sources and licences are in `ASSETS_LICENSES.md`.
- `role/*.webp`: screenshots rendered from this game (navigator road view, steering cockpit, driver cockpit, pedal rear wheel), used on role cards.
- `car/*.webp`: thumbnails of the four vehicles, rendered from this game (`render/showroom.js`).
