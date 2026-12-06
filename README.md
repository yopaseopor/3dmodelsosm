# 3DModelsOSM 🏗️🗺️

**Turn OpenStreetMap data into 3D models on a real 3D globe.**

[![License: GPL-2.0](https://img.shields.io/badge/License-GPL--2.0-green.svg)](LICENSE)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000)]()
[![OpenLayers](https://img.shields.io/badge/OpenLayers-7.5.2-blue)]()
[![CesiumJS](https://img.shields.io/badge/CesiumJS-1.95-orange)]()
[![GitHub stars](https://img.shields.io/github/stars/yopaseopor/3dmodelsosm)](https://github.com/yopaseopor/3dmodelsosm/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/yopaseopor/3dmodelsosm/network/members)](https://github.com/yopaseopor/3dmodelsosm/network/members)

> **Demo:** [https://yopaseopor.github.io/3dmodelsosm](https://yopaseopor.github.io/3dmodelsosm)
>
> **Announcement thread:** [Introducing 3dmodelsOSM – render 3d models with OSM data](https://community.openstreetmap.org/t/introducing-3dmodelsosm-render-3d-models-with-osm-data/143494)

![3DModelsOSM rendering OpenStreetMap data as 3D models on a Cesium globe](docs/images/01-overview.jpeg)

3DModelsOSM is a *generic model renderer proof of concept* that reads OpenStreetMap data and
shows it as 3D objects on a 3D map: benches, bus stops, traffic lights, trees, street lamps,
buildings, barriers, recycling containers, road surfaces, stairs, doors, indoor rooms and
Barcelona landmarks — all placed on real terrain.

It runs **entirely in your browser**. There is no backend, no database and no build step: the
page loads OpenLayers for 2D and CesiumJS for 3D from a CDN, fetches OSM data from public APIs,
and loads GLB/glTF models and textures straight from `src/`. Fork it and replace the models or
textures with your own.

> **Status:** alpha proof of concept. It is not Streets.gl and it does not try to be; the point
> is to see how far "plain OSM data + simple generic models" can go, and to make it easy to
> improve by forking.

---

## Table of contents

1. [What you can do](#what-you-can-do)
2. [Screenshots](#screenshots)
3. [How it works](#how-it-works)
4. [Features in detail](#features-in-detail)
5. [Rendered tag catalogue](#rendered-tag-catalogue)
6. [Quick start](#quick-start)
7. [Project structure](#project-structure)
8. [Configuration](#configuration)
9. [Adding your own models](#adding-your-own-models)
10. [Console and debugging helpers](#console-and-debugging-helpers)
11. [Data sources and APIs](#data-sources-and-apis)
12. [Troubleshooting](#troubleshooting)
13. [Credits](#credits)
14. [License](#license)

---

## What you can do

- **See the map in 2D and 3D** — OSM, satellite and national orthophoto basemaps; switch to a
  Cesium globe with real terrain and tilt/rotate around the models.
- **Search OpenStreetMap by tag** — type a key (`amenity`) and a value (`bench`), pick nodes /
  ways / relations and render every match. Autocomplete comes from Taginfo.
- **Load ready-made GeoJSON packs** — the sidebar ships with overlay groups and sample
  GeoJSON extracts (Barcelona, Berlin, Paris, Sant Joan de Vilatorrada, Molivent, and more).
- **Bring your own data** — load any `.geojson`/`.json` file, or download the current map
  extent from OSM from zoom 18 upwards.
- **Use your own elevation** — load a GeoTIFF (+ optional TFW world file) to override the
  global DEM locally.
- **See inside buildings** — Simple Indoor Tagging support with levels, rooms, corridors,
  walls, doors, windows and level-tagged POIs.
- **Use 3D models from 3DMR** — browse the [3D Model Repository](https://3dmr.eu) around the
  map, load its glTF models in 3D, and rotate/reseat them to fit reality.
- **Read the OSM data behind an object** — click a rendered 3D object and inspect its tags.
- **Read signs in your language** — coloured 3D POI plaques with emoji, name, ref, OSM tag and
  a localized tag description from CSV files.
- **Navigate like a pedestrian or a drone** — an on-screen 3D pad plus WASD pointer
  navigation with walk/fly modes and adjustable height and speed.
- **Switch language** — 11 interface languages, including Catalan, Spanish, Basque, Galician,
  Aragonese and Asturian.

---

## Screenshots

All screenshots below are from the [announcement thread](https://community.openstreetmap.org/t/introducing-3dmodelsosm-render-3d-models-with-osm-data/143494)
by [yopaseopor](https://github.com/yopaseopor).

### 3D scene

![3D models over OpenStreetMap data](docs/images/01-overview.jpeg)

*Street furniture, trees, road surfaces and buildings rendered on the terrain.*

### From tag search to 3D

![Choosing the Overpass server and searching a tag](docs/images/02-overpass-selector.jpeg)

*Overpass server selector together with the CSV-driven predictive key/value search.*

![Query results on the 2D map](docs/images/03-query-results.jpeg)

*The matching OSM objects appear on the 2D map; the cube button in the top-right enters 3D.*

![The same place rendered in 3D](docs/images/04-models-applied.jpeg)

*After switching to 3D the matched objects are replaced by their models.*

### GeoJSON packs and loaders

![GeoJSON overlay packs in the sidebar](docs/images/05-geojson-overlays.png)

*The overlays selector under the layers list contains ready-made GeoJSON extracts.*

![GeoJSON and GeoTIFF loader panels](docs/images/06-loaders.png)

*GeoJSON loader and the optional Terrain Control panel (GeoTIFF + TFW).*

### Indoor mapping

![Indoor rooms, corridors and levels in 3D](docs/images/07-indoor.jpeg)

*Simple Indoor Tagging: rooms, corridors, walls and floor plates per level.*

![Indoor steps and elevators](docs/images/08-steps-elevators.jpeg)

*Multi-level stairs and elevator shafts spanning their whole level range.*

### Object information

![Information panel for a selected 3D object](docs/images/09-info-panel.jpeg)

*Click a rendered object to read its OSM tags in a draggable popup.*

### 3D Model Repository (3DMR)

![3DMR models loaded and rotated to fit reality](docs/images/10-3dmr.jpeg)

*Models from 3dmr.eu placed on their published coordinates, rotated and height-corrected.*

### Sidebar layout

![Sidebar with the numbered buttons](docs/images/11-menu-order.png)

*The main actions are numbered: GeoJSON downloader, GeoJSON loader, 3D models, optional
Terrain Control.*

### Doors and entrances

![Door models](docs/images/12-doors.jpeg)

*Hinged, sliding, revolving and generic doors plus garages and entrances.*

![Door model key](docs/images/19-door-key.jpeg)

*`door=hinged|sliding|revolving|yes` and `entrance=yes|garage` are rendered as point models.*

### Multilingual interface

![Interface in several languages](docs/images/13-multilanguage.jpeg)

*The UI and the CSV tag descriptions follow the selected language.*

### Zone boundaries

![Models and surfaces differing at a boundary](docs/images/14-boundaries.jpeg)

*GeoJSON zone overrides: models, textures and signs can change inside a named boundary.*

### Highway signs and ref colours

![Highway sign models](docs/images/15-highway-signs.jpeg)

*Traffic sign models and road ref plates.*

![Colour ref and images via CSV and zones](docs/images/16-colour-ref-csv.png)

*`taginfo_simple_ref.csv` paints the ref line in the road's own colours, optionally per zone.*

### Stairs and conveying

![Stairs at different levels](docs/images/17-stairs-levels.jpeg)

*`highway=steps` follows the way, including handrails and multi-level indoor stairs.*

![Conveying steps](docs/images/18-stairs-conveying.png)

*`highway=steps` + `conveying=*` uses the escalator/travelator model.*

---

## How it works

There are **three ways** to get data into the 3D scene:

1. **Overpass tag search** — search a `key=value` in Overpass (choose the server that works
   best for you and do not query too much) and render the results. The predictive key and
   value lists come from CSV files, so they can be translated and customized.
2. **GeoJSON packs / custom Overpass queries** — use the overlays selector under the layers
   list, or run a custom Overpass query for a specific group of tags or a specific place.
3. **Your own files** — load your own GeoJSON and your own GeoTIFF (they do not need to come
   from OSM; use at your own risk).

Then click the **cube button in the top-right** to switch to 3D and wait a little. Open the
browser console if you want to follow the models and textures loading one by one.

You can make it evolve by:

- forking and contributing models, textures and rendering systems;
- mapping OSM in the most micromapping-friendly way you can — more information means a better
  representation of reality.

---

## Features in detail

### 🗺️ Base maps and layers

| Basemap | Notes |
|---------|-------|
| OpenStreetMap | Default OSM raster tiles |
| OpenStreetMap DE | German OSM style |
| OpenStreetMap FR | French OSM style |
| MapTiler Basic | Vector tiles |
| Versatiles colorful | Shortbread vector tiles with a colorful style |
| OSM Customyopaseopor | Custom earth-tone / sky-blue style |
| Esri Satellite | World imagery |
| IGN PNOA | Spanish orthophoto (WMS) |
| ICGC | Catalan orthophoto (WMS) |
| Generated national WMS layers | Additional DE / ES / GB layers from `src/layers/generated/` |

- Layer switcher with icons and a searchable layer list.
- A single attribution control replaces the separate OpenLayers, Cesium and 3DMR credit
  strips; it shows the credits of the visible layers and of active optional services, and has a
  static mode listing every configured source.

### 🔍 Tag search and query builder

- **Key search** with Taginfo autocomplete (`amenity`, `highway`, `building`…).
- **Value search** with Taginfo autocomplete, plus a *Use yes/no definitions* checkbox that
  switches to a definitions-focused CSV.
- **Element type filters**: nodes, ways and relations can be toggled independently.
- **Query statistics**: current query, execution time and node/way/relation counts.
- **Multiple Overpass servers**: seven public endpoints, selectable in the UI and stored in
  `localStorage`; the app can fall back to the next one when a server fails.
- **Configurable timeout** for Overpass queries (default 25 s).
- **Permalinks**: the URL is kept in sync with the active tag queries and the map view.
- **Zonal overrides**: a tag search can also be scoped by a GeoJSON boundary (see below).

### 🏗️ 3D model rendering

More than 90 model files (`.glb` / `.gltf`) live in `src/models/`. They are used in four ways:

- **Point models** — one object at a node/point: benches, bus stops, street lamps, traffic
  lights, trees, bins, recycling containers, defibrillators, playground equipment, doors,
  entrances, elevators, speed cameras, parking ticket machines, Spanish traffic signs and
  Barcelona landmarks.
- **Line models** — repeated along ways: kerbs, fences and walls, guard rails, road and path
  surfaces, cycleways, footways, steps, railway track, streams and drains, platforms.
- **Area repetitions** — textures or models filling polygons: parking lots and parking spaces,
  roads and area highways, sidewalks, crossings, gardens, grassland, playgrounds, water,
  platforms, road markings, plus a default grass fill.
- **Landmark models** — matched by `wikidata` or `name`: Sagrada Família, Casa Batlló,
  Casa Milà (La Pedrera), Torre Glòries, Hotel Arts and Torre Mapfre.

Rendering behaviour:

- Models sit **on** the terrain: heights are sampled from the same DEM grid that is rendered,
  with slope tilt and re-seating when new terrain tiles arrive.
- **Orientation rules** in `src/model_orientation.js` decide whether a model faces *toward* a
  way, runs *along* it, or keeps its authored rotation (`none`).
- Any model setting can read an OSM tag: `scale: { tag: 'height', default: 1 }`,
  `heightOffset: { tag: 'min_height', default: 0 }`, etc.
- **Per-zone overrides**: the same tag can use a different model, scale or texture inside a
  GeoJSON polygon (see [Zone boundaries](#-zone-boundaries-and-local-overrides)).
- **Buildings** are extruded from footprints with support for:
  - `building:part` (parts carry the volumes; the outline is not extruded),
  - `height`, `building:height`, `min_height`, `building:levels`, `building:min_level`,
  - `building:colour`, `building:material`,
  - `roof:shape`, `roof:height`, `roof:levels`, `roof:colour`, `roof:material`,
    `roof:direction`, `roof:orientation`, `roof:texture`,
  - `layer=*` stacking (including underground parts) and a buried wall skirt so buildings never
    float on convex terrain.
- **Level of detail and streaming**: models load within a radius, unload farther away, and are
  placed in time-sliced batches so the tab stays responsive.
- **Hide toggles** in the 3D panel: buildings, signs and house numbers can be hidden
  independently.

### 🧊 3D Model Repository (3DMR)

The optional 3DMR layer browses [3dmr.eu](https://3dmr.eu) models around the current view
(minimum zoom 10, at most 100 models per view):

- In 2D it shows one marker per repository model with its title and author.
- In 3D the same features carry a model descriptor, so models load through the normal renderer
  (terrain placement, streaming, memory budget).
- Clicking a 3DMR model in 3D shows a **round rotate handle** and a small editor for its turn
  and height offset. Both are stored locally per 3DMR id and survive map movement.
- **⬇ Download 3DMR GeoJSON** exports the models currently on the map with their rotation and
  height offset; loading that file back restores the same models and transforms.
- 3DMR models are CC0 1.0 or CC BY 4.0, credited to the 3D Model Repository.

### 🏢 Indoor mapping (Simple Indoor Tagging)

`src/indoor.js` renders the *inside* of buildings, compatible with the `building:part` volumes
in `buildings.js`:

- `indoor=room` / `indoor=area` / `indoor=corridor` with `level=*` become volumes on that
  level (3 m floor height; 2.7 m default room height; optional `height` / `min_height`).
- `indoor=wall` ways become thin wall ribbons; `indoor=wall` + `area=yes` become thin wall
  volumes.
- `indoor=level` areas become translucent floor plates.
- `highway=steps` and `highway=elevator` with multi-level `level=0-3` lists span the whole
  level range.
- `indoor=door` / `door=*` nodes and `window=*` nodes become slabs on their level;
  `repeat_on=*` duplicates them per level.
- POI nodes with `level=*` and a `name`/`ref` get a marker and label.
- Buildings with `min_level`/`max_level` get a translucent shell and one plate per level, so
  level-tagged POIs make sense even without mapped rooms.
- Colour coding by kind (room, corridor, wall, level, steps, elevator, escalator, door,
  window, POI) and by purpose (`shop`, `food`, `office`, `education`, `health`, `service`,
  `sport`, `technical`, `parking`, `entrance`).
- Multi-level lists follow the wiki syntax: `level=1;2`, `level=-1-5`, `level=-4--2`.
- In the 3D panel the 🏢 button toggles the indoor view, a **Level** selector filters the
  active level and an **Opacity** selector fades indoor surfaces from 100 % to 0 %.

### 🚪 Doors, entrances and vertical circulation

- `door=hinged`, `door=sliding`, `door=revolving` and `door=yes` render dedicated door models.
- `entrance=yes` and `entrance=garage` render entrance and garage-door models.
- `highway=elevator` renders an elevator (as a point, a line and an area where applicable).
- `highway=steps` follows the way; `handrail=yes` adds a handrail model and `conveying=*`
  switches to the escalator/travelator model.
- Indoor stairs and elevators span their tagged level range.

### 🪧 POI signs, emoji and localized tag descriptions

`src/poi_signs.js` creates coloured 3D plaques for named points of interest:

- A sign is created for features with one of `amenity`, `tourism`, `leisure`, `shop`,
  `office`, `highway` **and** a `name` or `ref`. Roads and paths count too; a road known only
  by its `ref` gets a sign showing the ref.
- The sign shows an **emoji or image**, the name (or ref), the ref when both exist, the OSM
  tag and the tag definition from `taginfo_simple_<lang>.csv` (English as fallback).
- Emoji come from `taginfo_simple_emoji.csv` (`key,value,emoji`), including per-place emoji for
  `name=<value>` rows and image URLs/data URIs in the emoji column.
- `taginfo_simple_ref.csv` (`key,value,ref,colour,colour_tx,colour_bg,geojson`) paints the ref
  line as a plate in the road's own colours, e.g. black on yellow for `C-246a`.
- Address labels: `addr:housenumber` is rendered as a blue door-height label (1.6 m).
- Signs can be hidden with the 🏷 button in the 3D panel.
- Everything is configurable at runtime through `window.poiSigns.config` (colours, emoji,
  `showTag`, …) and rebuildable with `window.poiSigns.refresh()`.

### 📍 Zone boundaries and local overrides

Every model, texture and sign table accepts a `geojson` column/field. When it names a polygon
file in `src/` (for example `limit_molivent` or `limit_santjoan`), that row only applies inside
the polygon; rows without a zone stay global. Several zones can be listed with `;`, and when
zones overlap the row further down the file wins.

This is how the same OSM tag can look different in two districts: a bench can use another
model, a parking area another texture, a shop another emoji, or a road another ref colour.
Missing or unreadable files are ignored, so the global row keeps working.

### 🔎 Object information panel

`src/object_info.js` turns the 3D scene into an inspector. Click a rendered object (entity or
primitive) and a draggable popup shows its OSM tags:

- Picking first uses the OL feature attached to the clicked Cesium object; if that fails it
  takes the picked position and finds the most specific visible feature containing or nearest
  to it (20 m tolerance).
- Primary tags are ordered (`indoor`, `area:highway`, `building`, `highway`, `amenity`, `shop`,
  `tourism`, `leisure`, `landuse`, `natural`, `public_transport`, `railway`, `barrier`,
  `man_made`, `office`, `craft`, `historic`, `place`, `emergency`, `healthcare`), and internal
  rendering keys are hidden.
- Enable or disable it with the 🔍 button in the 3D navigation panel; the popup is independent
  of the navigation panel, so it can stay open while you keep clicking.

### 🏔️ Terrain and elevation

- **Mapterhorn global DEM** — terrarium-encoded WebP tiles, resampled to Cesium heightmaps;
  works at every zoom by slicing the z15 ancestor tile.
- **Slope-aware models** — models tilt perpendicular to the terrain surface on slopes.
- **GeoTIFF terrain** — load a local `.tif`/`.tiff` DEM from the Terrain Control panel
  (`Ctrl+T`, or the sidebar button). Optional `.tfw` world file for exact placement; otherwise
  bounds are read from GeoTIFF metadata, then a sample area.
- The panel reports bounds, pixel dimensions and elevation range.
- A local GeoTIFF overrides the DEM only where it *is* the rendered ground; otherwise it is
  used in elevation-only mode so models keep matching the visible surface.
- **DEM OFF** in the 3D panel switches to flat ground (useful for city plans); **Reset to
  Default** unloads the GeoTIFF and restores the global DEM.
- Area/way textures are clamped to the ground, and buildings and models re-seat when terrain
  tiles refine.

### 🧾 GeoJSON tools

- **GeoJSON downloader** (sidebar button 1): downloads the current map extent as GeoJSON
  from zoom **18** upwards. It asks the selected Overpass server (with the configured
  timeout) for every visible way and node plus their relations, and converts the result.
- **GeoJSON loader** (sidebar button 2, `Ctrl+G`): load a `.json`/`.geojson` file with Point,
  LineString, Polygon and Multi* geometries; optionally name the layer.
- The layer list lets you zoom to a loaded layer or remove it, and *Clear all* removes every
  uploaded layer.
- Parsing runs in a **Web Worker** (`geojson_parser_worker.js`) and is split into time slices,
  so a large file does not freeze the tab.
- Loaded features are matched against the same model/texture rules as OSM data, and a feature
  that already carries a model descriptor (for example a 3DMR export) is loaded as-is.

### 🧭 3D navigation and pointer mode

The draggable **3D navigation** panel appears only in 3D:

- Pan forward/back/left/right, rotate heading, roll, tilt up/down, zoom in/out and reset
  (north up, 45° tilt).
- Movements glide smoothly; holding a button keeps moving. Rotate/tilt orbit around the ground
  point under the screen centre at a constant range.
- **Pointer navigation**: *Walk* or *Car / drone* mode, enabled with the `P` button or the pad.
  Move with `WASD` / arrow keys, drag to look, `Q`/`E` change flight height in fly mode.
- Adjustable button strength, speed, walk height (0.4 m to 2.4 m) and flight height (near
  ground to high sky).
- **↩ Return to last safe view**.
- **Layer selector** inside the panel, and the 🏢 indoor / 🏙 buildings / 🏷 signs / **DEM OFF**
  toggles.

### ⚡ Performance and memory

Large city extracts are the hard case, so the app is built around budgets rather than hopes:

- **Time-sliced scheduler** (`progressive.js`): every bulk loop yields to the browser between
  slices, sized from the previous slice's measured cost. One bad feature never aborts a file.
- **Streaming model placement** with LOD distances and a hard ceiling on live primitives
  (60,000 by default; override with `?primitives=60000` or
  `modelRenderer.setBudget(60000)`).
- **Background precharge** (`precharge.js`): HEAD-checks overlay files and pre-fetches large
  ones one at a time while you are still choosing.
- **Central memory manager** (`resource_budget.js`): every cache registers an account with a
  byte/count budget, LRU eviction is enforced per account, and heap pressure trims every
  evictable cache. A single **Memory & data** panel shows quantities, bytes, percentages, the
  JS heap and the download breakdown, plus the 3D scene build progress (placement, terrain,
  bytes, ETA).
- **Off-thread parsing** for GeoJSON in a Web Worker.

### 🌍 Languages

Interface translations live in `src/i18n/` and cover **11 languages**:

| Code | Language |
|------|----------|
| ca | Català |
| es | Español |
| en | English |
| fr | Français |
| it | Italiano |
| de | Deutsch |
| da | Dansk |
| eu | Euskera |
| gl | Galego |
| an | Aragonés |
| ast | Asturianu |

The language selector sits at the top of the sidebar; `?lang=xx` selects a language from a
link. The same language code is used for the `taginfo_simple_<lang>.csv` descriptions shown on
POI signs and in the search lists.

### 🛣️ Routing and street-level imagery

- **Routing** uses OSRM with **car**, **bike** and **foot** profiles; the resulting route is
  drawn on the map and can be exported as **GPX**. Route search boxes are geocoded through
  Nominatim.
- **Nominatim search control** for addresses and place names.
- **Mapillary** street-level imagery (coverage layer + viewer; needs a client token in
  `src/config.js`).
- **Panoramax** street-level imagery viewer (no key required).

### 🧩 Overlays

- Overlay groups for **animal / veterinary services** and **government offices**, plus the
  GeoJSON sample packs and generated national WMS layers.
- Overlay entries can be Overpass queries or direct GeoJSON files, each with its own icon,
  style and metadata popup.

### 📱 Responsive and keyboard-friendly

- Desktop, tablet and phone layouts with a collapsible sidebar.
- Keyboard: `Ctrl+G` GeoJSON loader, `Ctrl+T` Terrain Control, `WASD`/arrows in pointer mode,
  `Q`/`E` flight height, `Escape` closes the attribution panel.
- All floating panels (GeoJSON, terrain, 3D navigation, statistics, info popup) can be dragged
  out of the way.

---

## Rendered tag catalogue

Anything not listed here can still be queried; it just has no model or texture yet.

### Point models

| OSM tag(s) | Model / effect |
|------------|----------------|
| `amenity=bench` | Bench |
| `amenity=bicycle_parking` | Bike rack |
| `amenity=charging_station` | EV charger |
| `amenity=drinking_water` | Drinking fountain |
| `amenity=post_box` | Mailbox |
| `amenity=waste_basket` | Litter bin |
| `emergency=defibrillator` | AED cabinet |
| `door=hinged` / `sliding` / `revolving` / `yes` | Door models |
| `entrance=yes` / `entrance=garage` | Entrance / garage door |
| `highway=bus_stop` | Bus shelter |
| `highway=elevator` | Elevator |
| `highway=speed_camera` | Speed camera |
| `highway=street_lamp` | Street lamp |
| `highway=street_lamp` + `lamp_mount=straight_mast` | Straight-mast lamp |
| `highway=traffic_signals` | Traffic light |
| `highway=traffic_signals` + `traffic_signals=cyclist_crossing` | Cyclist signal |
| `highway=traffic_signals` + `traffic_signals=pedestrian_crossing` | Pedestrian signal |
| `man_made=pole` | Utility pole |
| `natural=tree` | Tree |
| `playground=slide` / `springy` / `swing` | Playground equipment |
| `power=pole` / `power=tower` | Power pole / pylon |
| `recycling:plastic=yes` / `glass=yes` / `organic=yes` / `waste=yes` / `paper=yes` | Recycling containers |
| `vending=parking_tickets` | Parking ticket machine |
| `traffic_sign=ES:R2` / `ES:R101` | Spanish traffic signs |
| `manhole=drain` | Manhole cover |
| `addr:housenumber` | Door-height address label |
| `wikidata=Q48435` | Sagrada Família |
| `wikidata=Q575953`, `name=Casa Batlló` | Casa Batlló |
| `wikidata=Q207870`, `name=La Pedrera` | Casa Milà |
| `wikidata=Q336246` | Torre Glòries |
| `wikidata=Q1425790` | Hotel Arts |
| `wikidata=Q2689231`, `name=Torre Mapfre` | Torre Mapfre |

### Line models (repeated along ways)

| OSM tag(s) | Effect |
|------------|--------|
| `highway=footway`, `footway=sidewalk` | Footway surface |
| `highway=cycleway` | Cycleway surface |
| `highway=residential`, `motorway`, `motorway_link` | Road surface |
| `highway=path`, `highway=track` | Track surface |
| `highway=steps` | Steps |
| `highway=steps` + `handrail=yes` | Steps with handrail |
| `highway=steps` + `conveying=*` | Escalator / travelator |
| `barrier=kerb` | Kerb stones |
| `barrier=wall` (+ `material=brick`) | Walls |
| `barrier=retaining_wall` | Retaining wall |
| `barrier=fence` (+ `fence_type=railing/metal/wood/chain_link/wire/pole`) | Fences |
| `barrier=guard_rail` (+ `bridge=yes`) | Guard rails |
| `railway=rail` | Railway track |
| `public_transport=platform` | Platform edge |
| `waterway=stream` / `waterway=drain` | Water channel |
| `natural=beach`, `natural=coastline` | Beach / shoreline |
| `road_markings=edge_line` + `stroke=solid` | Solid road marking |
| `road_markings=lane_divider` + `stroke=dashed` | Dashed road marking |

### Area textures and fills

| OSM tag(s) | Texture / effect |
|------------|------------------|
| `amenity=parking` (+ `orientation=parallel/diagonal`) | Asphalt with parking layout |
| `amenity=parking_space`, `parking_space=disabled`, `parking_space=delivery` | Parking space surfaces |
| `amenity=motorcycle_parking` | Motorcycle parking surface |
| `area:highway=*` (`motorway`, `trunk`, `primary`, `secondary`, `tertiary`, `residential`, `service`, `unclassified`, links) | Asphalt |
| `area:highway=footway` (+ `footway=sidewalk`, `footway=crossing`) | Paving / crossing |
| `area:highway=cycleway` | Cycleway surface |
| `area:highway=steps` | Step model |
| `area:barrier=kerb` | Kerb texture |
| `highway=footway`, `highway=residential`, `highway=motorway`, `highway=motorway_link` | Road/path fills |
| `leisure=garden` | Grass |
| `natural=grassland` | Grass |
| `leisure=playground` | Playground surface |
| `natural=wood` | Wooded area |
| `waterway=stream` | Water |
| `public_transport=platform` | Platform surface |
| `building`, `building=residential` | Building areas |
| `manhole=drain` | Manhole texture |
| `road_marking=restriction`, `road_restriction=*` | Restriction marking |
| `*` (fallback) | Default grass fill |

### Buildings

`building=*` is extruded with `height`, `building:height`, `min_height`, `building:levels`,
`building:min_level`, `building:colour`, `building:material`, `building:part`, `roof:shape`,
`roof:height`, `roof:levels`, `roof:colour`, `roof:material`, `roof:direction`,
`roof:orientation`, `roof:texture` and `layer`, as described above.

### Indoor

`indoor=room|area|corridor|wall|level|door|yes`, `level=*` (including lists and ranges),
`repeat_on=*`, `height`, `min_height`, `window=*`, `highway=steps|elevator` with level ranges,
`min_level` / `max_level`, and any `level`-tagged POI with a name or ref.

---

## Quick start

### Option A — GitHub Pages (easiest)

1. Fork this repository.
2. Go to **Settings → Pages → Source: Deploy from a branch → main / root**.
3. Wait a couple of minutes; the site is served at `https://<username>.github.io/3dmodelsosm`.
4. Optionally add your own [Mapillary token](https://www.mapillary.com/developer/) to
   `src/config.js` (`apiKeys.mapillary`) for street imagery.

No build step, no server and no database are needed.

### Option B — Local development server

```bash
git clone https://github.com/yopaseopor/3dmodelsosm.git
cd 3dmodelsosm

# No-cache dev server; serves the parent folder so the app is at /3dmodelsosm/
python serve_dev.py
# → http://localhost:8000/3dmodelsosm/
```

Any static server works, but the app must be reachable under a folder prefix because model and
asset paths are absolute (`/3dmodelsosm/src/...`):

```bash
python -m http.server 8000
# → http://localhost:8000/3dmodelsosm/
```

`serve_dev.py` sends `Cache-Control: no-store`, which is handy while editing models or shaders:
a normal reload always loads the current files.

### Option C — Production hosting

Copy the repository to any static host — GitHub Pages, Netlify, Vercel, Cloudflare Pages, nginx
or Apache. The app is purely client-side; all OSM data comes from public APIs.

### Requirements

- A modern browser (Chrome 90+, Firefox 88+, Safari 14+, Edge 90+).
- Internet access for the CDN libraries and the OSM APIs.
- No Node.js, npm or bundler.

---

## Project structure

```
3dmodelsosm/
├── index.html                 # Single-page entry point (loads CDN libraries and modules)
├── index.json                 # Small app manifest
├── serve_dev.py               # No-cache local dev server
├── README.md
├── README_old.md
├── LICENSE                    # GPL-2.0
│
├── src/
│   ├── index.js               # Main application logic
│   ├── config.js              # App configuration (API keys, initial view, layers, overlays)
│   ├── init.js                # Bootstrap / shared URL handling
│   ├── precharge.js           # Background pre-fetch of large GeoJSON
│   ├── progressive.js         # Time-sliced scheduler
│   ├── resource_budget.js     # Central memory/data budget manager
│   ├── loading_progress.js    # 3D build progress (published into the memory panel)
│   │
│   ├── models.js              # Point model tag → model mappings
│   ├── model_renderer.js      # Core GLB/glTF renderer (placement, LOD, streaming)
│   ├── model_orientation.js   # Model facing rules (toward / along / none)
│   ├── model_repetition.js    # Repeated model placement helpers
│   ├── line_repetition.js     # Models repeated along ways
│   ├── area_repetition.js     # Textures/models filling areas
│   ├── buildings.js           # Building extrusion, building:part and roofs
│   ├── indoor.js              # Simple Indoor Tagging renderer
│   ├── poi_signs.js           # Coloured POI plaques, emoji, ref plates
│   ├── object_info.js         # Click a 3D object to read its OSM tags
│   ├── threedmr.js            # 3D Model Repository integration
│   │
│   ├── geojson_loader.js      # GeoJSON parsing and layer creation
│   ├── geojson_parser_worker.js
│   ├── geojson_ui.js          # GeoJSON panel (Ctrl+G) + downloader
│   ├── geotiff_terrain.js     # GeoTIFF terrain provider
│   ├── geotiff_ui.js          # Terrain Control panel (Ctrl+T)
│   ├── mapterhorn_terrain.js  # Global DEM terrain provider
│   │
│   ├── nav_controls_3d.js     # 3D navigation pad and pointer navigation
│   ├── cesium_models.js       # Cesium-specific model setup
│   ├── draggable_panel.js     # Shared drag helper for floating panels
│   ├── attributions.js        # Single credits control
│   │
│   ├── key_search.js          # OSM key search
│   ├── value_search.js        # OSM value search / tag queries
│   ├── taginfo_api.js         # Taginfo API wrapper
│   ├── nominatim_search.js    # Nominatim geocoder
│   ├── layer_search.js        # Layer filtering
│   ├── overlay_search.js      # Overlay filtering
│   ├── overlay_integration.js # Overlay system integration
│   ├── router.js              # OSRM routing + GPX export
│   ├── mapillary_viewer.js    # Mapillary imagery
│   ├── panoramax_viewer.js    # Panoramax imagery
│   │
│   ├── language_init.js       # i18n bootstrap
│   ├── components/LanguageSelector.js
│   ├── i18n/                  # 11 translation files
│   ├── css/                   # Stylesheets (desktop + mobile)
│   ├── api/                   # jQuery UI and other local vendor widgets
│   ├── vendor/                # opening_hours.js, geotiff.js
│   ├── icons/                 # SVG icons
│   ├── img/                   # UI images and texture sources
│   ├── models/                # 90+ GLB/GLTF models and textures
│   ├── layers/                # Generated WMS/TMS layer definitions
│   ├── overlays/              # Overlay groups and translations
│   ├── assets/                # Vector tile styles
│   └── *.geojson              # Sample extracts used by the overlay packs
│
├── docs/
│   ├── images/                # Screenshots from the announcement thread
│   ├── GEOTIFF_INTEGRATION.md
│   └── translations.md
├── sources/                   # Source textures, Blender files and reference art
├── scripts/                   # Taginfo/CSV/translation helper scripts
└── changelog2/                # Version history
```

---

## Configuration

Edit `src/config.js`:

```javascript
var config = {
    apiKeys: {
        mapillary: 'YOUR_MAPILLARY_CLIENT_TOKEN', // https://www.mapillary.com/developer/
    },

    initialConfig: {
        lon: 1.59647,        // initial centre
        lat: 41.69689,
        rotation: 0,         // radians, 0 = north
        zoom: 8,
        zoomGeolocation: 17,
        units: 'metric',
    },

    // Public Overpass endpoints, selectable in the UI and used for fallback
    _overpassServers: [ /* ... */ ],
    overpassTimeoutSeconds: 25,

    layers: [ /* basemaps */ ],
    overlays: [ /* Overpass queries and GeoJSON packs */ ],
};
```

Useful URL parameters:

| Parameter | Meaning |
|-----------|---------|
| `?lat=`, `?lon=`, `?zoom=` | Initial map view |
| `?base=N` | Basemap index |
| `?lang=ca` | Interface language |
| `?key=amenity&value=bench` | Pre-fill a tag query |
| `?tag=amenity:bench[nwr]` | Pre-fill a tag query with element types |
| `#map=zoom/lat/lon/rotation` | Hash form of the map view |
| `?primitives=60000` | Override the live 3D primitive budget |

The permalink is kept up to date with the active queries; tag queries found in a URL are loaded
into the search boxes and run when you press **Execute**.

---

## Adding your own models

1. Put the model in `src/models/` (GLB or glTF; keep it small, origin at the bottom centre).

2. Add a mapping:

   - **Point** — `nodeModelMappings` in `src/models.js`
   - **Line** — `lineModelMappings` in `src/line_repetition.js`
   - **Area** — `areaRepetitionConfigs` in `src/area_repetition.js`

   ```javascript
   { tags: ['amenity=bench'], model: 'w_amenity_bench.gltf', geometryType: 'point',
     config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },
   ```

   Tag formats:

   - single tag: `'amenity=bench'`
   - several tags (AND): `['highway=traffic_signals', 'traffic_signals=pedestrian_crossing']`
   - name-based: `['name=Sagrada Família']`
   - wikidata-based: `['wikidata=Q48435']`

3. Adjust the facing rule in `src/model_orientation.js` if the model should face the street
   (`toward`), run along it (`along`) or keep its rotation (`none`).

4. Optional per-zone variant: copy the entry, keep the tags and add `geojson`:

   ```javascript
   { tags: ['amenity=bench'], geojson: 'limit_molivent',
     model: 'w_amenity_bench.gltf', geometryType: 'point',
     config: { scale: 2.0, heightOffset: 0.0, rotation: [0, 0, 0] } },
   ```

5. Optional sign customization in `src/poi_signs.js` (or at runtime):

   ```javascript
   window.poiSigns.config.colors.amenity = '#ff0000';
   window.poiSigns.config.emoji['shop=pawnbroker'] = '💍';
   window.poiSigns.config.showTag = false;
   window.poiSigns.refresh();
   ```

6. Hard-refresh (`Ctrl+Shift+R`) to pick up the changes.

Textures live in `src/img/` and `src/models/`; CSV files used by the search, signs and ref
plates are in the repository root (`taginfo_simple_*.csv`).

---

## Console and debugging helpers

| Call | What it does |
|------|--------------|
| `mapterhornDiag()` | Diagnose the DEM/terrain chain |
| `modelRenderer.setBudget(60000)` | Change the live primitive budget |
| `window.resourceBudget` | Inspect memory/data accounts and budgets |
| `window.loadingProgress` | 3D build progress API |
| `window.poiSigns.config` / `.refresh()` | Customize and rebuild POI signs |
| `window.attributions.get('dynamic' \| 'static')` | Read the credit lists |
| `window.globalDebugConfig` | Per-module debug switches |
| `?debug=geojsonLoader` (and friends) | Verbose module logging |

---

## Data sources and APIs

| Service | Purpose | Key |
|---------|---------|-----|
| [OpenStreetMap](https://www.openstreetmap.org) | Map data | none |
| [Overpass API](https://overpass-api.de) | Live OSM queries | none |
| [Taginfo](https://taginfo.openstreetmap.org) | Key/value autocomplete and counts | none |
| [Nominatim](https://nominatim.openstreetmap.org) | Geocoding | none |
| [3D Model Repository](https://3dmr.eu) | Community 3D models (CC0 / CC BY) | none |
| [Mapterhorn](https://mapterhorn.com) | Global DEM terrain | none |
| [Mapillary](https://www.mapillary.com) | Street-level imagery | client token |
| [Panoramax](https://panoramax.xyz) | Open street-level imagery | none |
| [OSRM](https://project-osrm.org) | Routing (car/bike/foot) | none |
| Esri, IGN, ICGC, MapTiler, Versatiles | Basemaps and orthophotos | MapTiler key in `config.js` |

Libraries: OpenLayers 7.5.2, CesiumJS 1.95, ol-cesium 2.15.1, jQuery 3.7.1 + jQuery UI,
osmtogeojson, ol-mapbox-style, proj4, opening_hours.js, geotiff.js, Font Awesome.

---

## Troubleshooting

### Nothing appears in 3D

- Enter 3D with the cube button (or the **3D Models** button) and give the scene a moment;
  watch the console and the progress panel.
- Make sure the data is loaded first: tag search, a GeoJSON pack, or your own file.
- Start with a small, well-mapped area; a huge extract takes longer and uses much more memory.

### A model does not appear

- Check the browser console for a missing model file.
- Verify the OSM element really carries the mapped tag combination (some mappings require two
  tags, for example `highway=traffic_signals` + `traffic_signals=pedestrian_crossing`).
- Hard-refresh to bypass cached JavaScript.
- Confirm the element is inside the loaded area and within the render distance.

### Overpass errors or timeouts

- Select another Overpass server in the selector; the app remembers your choice.
- Raise the timeout for heavy queries.
- Do not query huge areas by tag. For a whole neighbourhood use the GeoJSON downloader
  (zoom 18+) or a GeoJSON exported from JOSM.

### GeoJSON download disabled

- The downloader requires **zoom 18 or higher**. Zoom in until the button stops reporting
  "Zoom to level 18 or higher".

### Models float or sink into the terrain

- Wait for the DEM tiles to finish loading; models re-seat when terrain refines.
- Try **DEM OFF** to compare against flat ground.
- If you loaded a GeoTIFF, check its coordinate system and world file; a wrong TFW shifts
  everything.

### Indoor view is empty

- The building needs indoor data (`indoor=*` with `level=*`) or `min_level`/`max_level`.
- Enable the indoor view with the 🏢 button; pick a level in the **Level** selector.
- Set the indoor opacity above 0 %.

### Signs are missing

- A sign needs a `name` or `ref`, and one of `amenity`, `tourism`, `leisure`, `shop`, `office`
  or `highway`.
- Check that the 🏷 toggle did not hide signs and house numbers.
- The CSV description falls back to English; verify the language code exists in `src/i18n/`.

### Street imagery does not load

- Add a Mapillary client token in `src/config.js`; Panoramax needs no key.

### The tab becomes slow with a big file

- Keep GeoJSON files under roughly 1 MB, reload after heavy sessions, and use a smaller area.
- Lower the primitive budget with `?primitives=...` if needed, and watch the **Memory & data**
  panel to see which cache is heavy.

---

## Credits

Created with ❤️ and vibe coding by [yopaseopor](https://github.com/yopaseopor), with
contributions from the OpenStreetMap community. Based on the `osmpoismap` and `osmutils`
lineage.

Built with [OpenLayers](https://openlayers.org), [CesiumJS](https://cesium.com),
[ol-cesium](https://github.com/cgarriga/ol-cesium), [jQuery UI](https://jqueryui.com),
[Font Awesome](https://fontawesome.com), [opening_hours.js](https://opening-hours.js.org) and
[geotiff.js](https://github.com/geotiffjs/geotiff.js).

Data and models: © OpenStreetMap contributors, Taginfo, Mapillary, Panoramax, Mapterhorn and
the [3D Model Repository](https://3dmr.eu) (CC0 1.0 / CC BY 4.0).

Screenshots in `docs/images/` are from the
[announcement thread](https://community.openstreetmap.org/t/introducing-3dmodelsosm-render-3d-models-with-osm-data/143494)
and are used to document the project.

---

## License

This project is licensed under the **GNU General Public License v2.0** — see the
[`LICENSE`](LICENSE) file. You are free to use, study, share and modify the software; derivative
works must carry the same license.

---

*3DModelsOSM — bringing OpenStreetMap into the third dimension.*
