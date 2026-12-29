// Model Renderer - Handles 3D model rendering in Cesium
// Moved from index.js to separate file for better organization

// Memory management configuration
const memoryConfig = {
    maxModelsPerFrame: 40,           // Limit models added per frame
    loadDistance: 2500,              // Load models within this distance (meters)
    unloadDistance: 5000,            // Unload models beyond this distance (meters)
    lodDistances: {                  // Level of Detail distances
        high: 200,                    // High detail within 200m
        medium: 500,                  // Medium detail within 500m
        low: 2500                     // Low detail within 2500m
    },
    cameraUpdateThrottle: 100,       // Throttle camera updates (ms)

    // Hard ceiling on live Cesium primitives created by this renderer
    // (GLTF models + repetition models + area-texture primitives).
    //
    // This was `maxTotalModels: 400`, compared against `this.totalModelsAdded`
    // — a counter that NOTHING in the file ever incremented. Its only
    // assignment anywhere was `= 0` on teardown. The cap therefore never fired
    // once, on any file of any size: a >1MB GeoJSON placed every model it could
    // and the two `>= memoryConfig.maxTotalModels` guards were dead code.
    // The budget is now measured from live tracking, which cannot drift.
    //
    // 30000, not 8000, and raised together with the ranges below. With
    // streaming in place the live count is bounded by WHAT IS IN VIEW, not by
    // the size of the file, so a bigger ceiling is affordable. A 5km
    // placement radius over a dense city extract is a lot of models, and the
    // point of the ceiling is to stop a runaway, not to keep the view thin.
    //
    // Override it without editing this file:
    //   ?primitives=60000     in the URL, or
    //   modelRenderer.setBudget(60000)  in the console.
    maxLivePrimitives: 60000,

    // Evict down to this fraction of the budget rather than by one, so the
    // scan that finds the farthest entries is amortised over many placements.
    evictToRatio: 0.9,

    // Placement stops at loadDistance * 2 = 5km and unloading starts at 9km.
    // The gap between them is a hysteresis band: something evicted for being
    // far can never be re-placed on the very next sweep, so eviction cannot
    // thrash. Keep unloadDistance comfortably above this product or the two
    // ranges overlap and a sweep re-creates what the last one just destroyed.
    placementRangeFactor: 2
};

// ---------------------------------------------------------------------------
// Draw order between the groups of primitives this renderer places
// ---------------------------------------------------------------------------
// Cesium gives a 3D model no z-index. Two surfaces in the same place - a garage
// door node standing on the building wall, a kerb under a road, a bench inside
// a hedge - fight over the depth buffer and one of them is swallowed whole, so
// "which one is in front" has to come from the data, not from a style rule.
//
// The only lever that works from every viewing angle is to nudge the primitive
// TOWARD THE CAMERA before the depth test runs; that is exactly what the
// house-number plaques do with billboard `eyeOffset`, but a mesh has no such
// option, so the nudge is applied to its modelMatrix every frame instead.
//
// Values are METRES of horizontal nudge, so:
//   bigger = drawn in front of the other groups, and of the wall it shares
//   0      = group left exactly where the data puts it (feature off)
//
// 0.4 m clears a facade the model is coplanar with, and is a couple of pixels
// at street distance. Tunable while the app runs, no reload:
//
//   modelRenderer.setRenderOrder({ pointModels: 0.8 })
//   window.renderOrderConfig.pointModels = 0.8
const DEFAULT_RENDER_ORDER = {
    pointModels: 0.4,        // single models: poles, trees, benches… (models.js)
    // Doors (entrance=garage / entrance=yes) lie flat ON the building wall, so
    // they have nothing but their own thickness between them and the facade.
    // They get their own, larger nudge: 1 m is still only a step's width, and it
    // is what makes the garage door readable instead of a sliver in the wall.
    doors: 0.6,
    lineRepetitions: 0,      // models repeated along a way: kerbs, markings… (line_repetition.js)
    areaRepetitions: 0       // model instances filling a polygon (area_repetition.js)
};

const renderOrderConfig = Object.assign({}, DEFAULT_RENDER_ORDER);
const RENDER_ORDER_GROUPS = ['pointModels', 'doors', 'lineRepetitions', 'areaRepetitions'];

// Ways a parking row can be parallel to. A bay tagged parking=lane/street_side
// belongs to the carriageway it sits on, so the street itself is a valid
// reference for its texture rotation — the nearest kerb is not always the right
// one (a kerb on the next street can be nearer than this street's carriageway
// and point tens of degrees away).
const PARKING_ROW_HIGHWAYS = [
    'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
    'unclassified', 'residential', 'service', 'living_street', 'pedestrian'
];
window.renderOrderConfig = renderOrderConfig;

// Scratch vectors: the nudge runs once per rendered frame, so it must not
// allocate. Built on demand rather than at load, so this file still loads in
// the headless harnesses (tools/*.js) that stub Cesium.
let renderOrderScratch = null;
function renderOrderScratchState() {
    if (!renderOrderScratch) {
        renderOrderScratch = {
            up: new Cesium.Cartesian3(),
            direction: new Cesium.Cartesian3(),
            translation: new Cesium.Cartesian3(),
            targets: {
                pointModels: new Cesium.Cartesian3(),
                doors: new Cesium.Cartesian3(),
                lineRepetitions: new Cesium.Cartesian3(),
                areaRepetitions: new Cesium.Cartesian3()
            },
            deltas: {
                pointModels: new Cesium.Cartesian3(),
                doors: new Cesium.Cartesian3(),
                lineRepetitions: new Cesium.Cartesian3(),
                areaRepetitions: new Cesium.Cartesian3()
            }
        };
    }
    return renderOrderScratch;
}

/** Metres of nudge for one group; non-numbers and negatives mean "off". */
function renderOrderMetres(group) {
    const metres = Number(renderOrderConfig[group]);
    return isFinite(metres) && metres > 0 ? metres : 0;
}

/**
 * Unit vector, world space, pointing from the scene back at the camera and
 * flattened onto the local horizontal plane.
 *
 * Flat on purpose: the surface a model has to clear is a WALL, which is
 * vertical, so a nudge with a vertical component would only lift the base of
 * the model off the ground. Returns null when the camera looks straight down -
 * no wall is in the way then.
 */
function horizontalTowardCamera(camera, result) {
    const scratch = renderOrderScratchState();
    const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(camera.positionWC, scratch.up);
    const direction = camera.directionWC;
    const pitch = Cesium.Cartesian3.dot(direction, up);
    Cesium.Cartesian3.multiplyByScalar(up, pitch, result);
    Cesium.Cartesian3.subtract(direction, result, result);   // horizontal part, still pointing into the scene
    const length = Cesium.Cartesian3.magnitude(result);
    if (!(length > 1e-6)) return null;
    Cesium.Cartesian3.divideByScalar(result, length, result);
    return Cesium.Cartesian3.negate(result, result);         // flip: now points at the camera
}

/** Shift a placed primitive by `delta` in world space; rotation is untouched. */
function nudgeModelMatrix(model, delta) {
    if (!model || !model.modelMatrix || !delta) return;
    const translation = Cesium.Matrix4.getTranslation(model.modelMatrix, renderOrderScratchState().translation);
    Cesium.Cartesian3.add(translation, delta, translation);
    Cesium.Matrix4.setTranslation(model.modelMatrix, translation, model.modelMatrix);
}

/**
 * Which draw-order group a repetition belongs to: a polygon filled with model
 * instances is an AREA repetition, anything repeated along a way is a LINE
 * repetition.
 */
/**
 * Which draw-order group a single model belongs to. Doors sit flush on a
 * facade, so `entrance=*` features are pulled forward harder than the rest.
 */
function pointModelRenderOrderGroup(feature) {
    if (!feature || typeof feature.get !== 'function') return 'pointModels';
    const entrance = feature.get('entrance');
    return entrance ? 'doors' : 'pointModels';
}

function repetitionRenderOrderGroup(feature) {
    const geometry = feature && typeof feature.getGeometry === 'function' ? feature.getGeometry() : null;
    const type = geometry && typeof geometry.getType === 'function' ? geometry.getType() : null;
    return (type === 'Polygon' || type === 'MultiPolygon') ? 'areaRepetitions' : 'lineRepetitions';
}

// Feature property holding this renderer's stable internal identity.
//
// The dedupe map (loadedModels) has to survive repeated sweeps: addAllModels()
// is called from six call sites plus a guaranteed +4.5s retry plus the
// tagOverlayLoaded event, and each call walks every feature again. Without a
// key that is the SAME on every sweep, a sweep cannot tell "already placed"
// from "never placed" and duplicates the whole scene.
//
// It used to synthesise `feature_<layerName>_<fidx>_<geometryHash>`, which has
// three problems: addRepetitionModel() is not handed a layer or a feature index
// so it could not build it at all, and geojson_loader.js rebuilt it from
// `geometry.getExtent().join('_')` WITHOUT the rounding the renderer applied —
// so the unload-on-layer-removal path never matched a single key and destroyed
// nothing. OL's per-object uid is stable, unique and needs no arguments, so it
// is what we cache here.
const OSM3D_KEY_PROPERTY = 'osm3dKey';

/** Parse a plain numeric OSM value (levels, layer) */
function parseOsNumber(value) {
    if (value === undefined || value === null || value === '') return NaN;
    if (typeof value === 'number') return isFinite(value) ? value : NaN;
    const match = String(value).trim().replace(',', '.').match(/(-?\d+(?:\.\d+)?)/);
    return match ? parseFloat(match[1]) : NaN;
}

function normalizeOsmLayer(value) {
    if (value === undefined || value === null || String(value).trim() === '') return '0';
    const text = String(value).trim();
    const numeric = text.replace(',', '.');
    if (/^[+-]?\d+(?:\.\d+)?$/.test(numeric)) {
        const number = Number(numeric);
        return number === 0 ? '0' : String(number);
    }
    return text.toLowerCase();
}

function getOsmLayerValue(properties) {
    if (!properties || typeof properties !== 'object') return undefined;
    if (properties.layer !== undefined && properties.layer !== null && String(properties.layer).trim() !== '') {
        return properties.layer;
    }
    const tagSets = [properties.tags, properties.osmTags, properties.buildingTags,
        properties.extrudedBuilding && properties.extrudedBuilding.tags];
    for (let i = 0; i < tagSets.length; i++) {
        const tags = tagSets[i];
        if (tags && typeof tags === 'object' && tags.layer !== undefined &&
            tags.layer !== null && String(tags.layer).trim() !== '') {
            return tags.layer;
        }
    }
    return undefined;
}

function getOsmLayer(feature) {
    if (!feature) return '0';
    let value;
    if (typeof feature.get === 'function') value = feature.get('layer');
    if (value === undefined || value === null || String(value).trim() === '') {
        const properties = typeof feature.getProperties === 'function'
            ? feature.getProperties()
            : feature;
        value = getOsmLayerValue(properties);
    }
    return normalizeOsmLayer(value);
}

function isTunnelFeature(feature) {
    if (!feature || typeof feature.get !== 'function') return false;
    const tunnel = String(feature.get('tunnel') || '').trim().toLowerCase();
    return tunnel === 'yes' && parseOsNumber(feature.get('layer')) === -1;
}

function isFlatGroundMode() {
    return !!(window.mapterhornTerrain &&
        typeof window.mapterhornTerrain.isFlatGroundMode === 'function' &&
        window.mapterhornTerrain.isFlatGroundMode());
}

function isUndergroundFeature(feature) {
    if (!feature || typeof feature.get !== 'function') return false;
    const tunnel = String(feature.get('tunnel') || '').trim().toLowerCase();
    const location = String(feature.get('location') || '').trim().toLowerCase();
    return tunnel === 'yes' || parseOsNumber(feature.get('layer')) === -1 ||
        location === 'underground';
}

function getTunnelElevation() {
    if (isFlatGroundMode()) return 0;
    // Treat OSM layer -1 as one storey below a flat, DEM-independent datum.
    return -3;
}

function isUndergroundViewEnabled() {
    return !!(window.indoor && typeof window.indoor.isUndergroundEnabled === 'function' &&
        window.indoor.isUndergroundEnabled());
}

// ---------------------------------------------------------------------------
// Location filter (3D nav panel): all / underground / overground / overhead
//
// A feature's location comes from the OSM `location` tag first
// (underground / overground / overhead), then from the `layer` tag
// (layer < 0 = underground, layer 0 = overground, layer > 0 = overhead).
// A feature with neither tag is a wildcard (*) and matches every mode.
// ---------------------------------------------------------------------------
function normalizeLocationMode(value) {
    if (value === undefined || value === null) return null;
    const text = String(value).trim().toLowerCase();
    if (text === 'underground' || text === 'overground' || text === 'overhead') return text;
    return null; // 'all', empty or unknown -> no filter
}

function getExplicitLocation(feature) {
    if (!feature || typeof feature.get !== 'function') return null;
    const rawLocation = feature.get('location');
    const location = rawLocation === undefined || rawLocation === null
        ? '' : String(rawLocation).trim().toLowerCase();
    if (location === 'underground' || location === 'overground' || location === 'overhead') {
        return location;
    }
    const layer = parseOsNumber(feature.get('layer'));
    if (isFinite(layer)) {
        if (layer < 0) return 'underground';
        if (layer > 0) return 'overhead';
        return 'overground';
    }
    return null; // wildcard (*)
}

function featureMatchesLocation(feature, locationMode) {
    const mode = normalizeLocationMode(locationMode);
    if (!mode) return true;
    const explicit = getExplicitLocation(feature);
    if (explicit === null) return true; // no location info: wildcard matches all
    return explicit === mode;
}

/** Category used by the 3D nav panel model list. */
function modelVisibilityCategory(key, entry) {
    if (!entry) return null;
    if (entry.kind === 'model') return 'model';
    if (entry.kind === 'repetition') {
        return entry.orderGroup === 'areaRepetitions' ? 'area_repetition' : 'line_repetition';
    }
    if (entry.kind === 'texture') {
        return typeof key === 'string' && key.indexOf('reptex_') === 0
            ? 'area_repetition' : 'area_texture';
    }
    return null;
}

/** True when the entry's category (models, repetitions, textures) is switched off. */
function isEntryCategoryHidden(entry) {
    return !!(entry && entry.visibilityCategory && window.modelVisibility &&
        typeof window.modelVisibility.isCategoryHidden === 'function' &&
        window.modelVisibility.isCategoryHidden(entry.visibilityCategory));
}

/** True when the entry's model group is switched off in the model list. */
function isEntryHidden(entry) {
    return !!(entry && entry.visibilityGroup && window.modelVisibility &&
        typeof window.modelVisibility.isGroupHidden === 'function' &&
        window.modelVisibility.isGroupHidden(entry.visibilityGroup));
}

/**
 * Whether a feature belongs to the indoor level being viewed.
 *
 * Returns `true` / `false` against the selected level, and `null` when
 * the feature says nothing about levels at all. That third answer is
 * the one that matters here: a shop sign, a bench or a road with no
 * `level` tag is not "on floor 3" — it is surface scenery, so in a
 * floor view it must not be drawn, while a feature that really is on
 * the floor must be drawn normally.
 *
 * @param {ol.Feature} feature
 * @param {String|Number|null} activeLevel
 * @returns {Boolean|null}
 */
function featureMatchesIndoorLevel(feature, activeLevel) {
    if (!feature || typeof feature.get !== 'function') return null;
    if (activeLevel === null || activeLevel === undefined || activeLevel === '') return true;
    const levelTags = [feature.get('level'), feature.get('repeat_on')]
        .filter(value => value !== undefined && value !== null && value !== '')
        .map(String);
    const hasLevelRange = feature.get('min_level') !== undefined ||
        feature.get('max_level') !== undefined;
    const floorFeature = !!(feature.get('indoor') || feature.get('door') ||
        feature.get('window') || feature.get('highway') === 'steps' ||
        feature.get('highway') === 'elevator');
    if (!levelTags.length && !hasLevelRange && !floorFeature) return null;

    const selectedLabel = String(activeLevel).trim().toLowerCase();
    const selectedNumbers = window.indoor && window.indoor.parseLevelList
        ? window.indoor.parseLevelList(activeLevel) : null;
    const selectedNumber = selectedNumbers && selectedNumbers.length
        ? selectedNumbers[0] : parseOsNumber(activeLevel);
    const taggedLevels = [];
    levelTags.forEach(value => {
        if (window.indoor && window.indoor.parseLevelList) {
            const parsed = window.indoor.parseLevelList(value);
            if (parsed) taggedLevels.push.apply(taggedLevels, parsed);
        }
        value.split(/[;,]/).forEach(tagged => {
            if (tagged.trim()) taggedLevels.push(tagged.trim().toLowerCase());
        });
    });
    const hasExplicitLevels = levelTags.length > 0;
    const matchesExplicit = taggedLevels.some(tagged => {
        if (typeof tagged === 'number' && isFinite(selectedNumber)) return tagged === selectedNumber;
        if (String(tagged) === selectedLabel) return true;
        const number = parseOsNumber(tagged);
        return isFinite(number) && isFinite(selectedNumber) && number === selectedNumber;
    });
    let matchesRange = false;
    if (hasLevelRange && isFinite(selectedNumber)) {
        const minimum = window.indoor && window.indoor.parseLevelList
            ? window.indoor.parseLevelList(feature.get('min_level')) : null;
        const maximum = window.indoor && window.indoor.parseLevelList
            ? window.indoor.parseLevelList(feature.get('max_level')) : null;
        if (minimum && maximum && minimum.length && maximum.length) {
            matchesRange = selectedNumber >= Math.min.apply(null, minimum) &&
                selectedNumber <= Math.max.apply(null, maximum);
        }
    }
    const defaultGroundLevel = !hasExplicitLevels && !hasLevelRange && floorFeature &&
        (selectedLabel === '0' || selectedLabel === 'g' || selectedLabel === 'ground');
    return !!(matchesExplicit || matchesRange || defaultGroundLevel);
}

/**
 * Height of the floor a feature sits on, in metres above ground.
 *
 * A sign tagged `level=3` belongs at the third storey. Placed at the
 * fixed sign height instead it ends up inside the first floor slab or
 * behind a wall, which is what makes it look like a dark rectangle
 * rather than a plaque. Level 0, negatives and untagged features keep
 * the normal height (0), so surface signs are untouched.
 *
 * The same lift now seats indoor MODELS (doors, windows, POIs) on their
 * floor instead of on the ground.
 *
 * `repeat_on` is used when `level` is absent: such an element exists on
 * every floor of the list, and one model can stand on only one of them,
 * so the floor being viewed wins, and the lowest listed floor otherwise.
 *
 * @param {ol.Feature} feature
 * @param {Number[]} lonLat
 * @returns {Number} metres to add to the sign height
 */
function indoorLevelLiftMeters(feature, lonLat) {
    if (!feature || typeof feature.get !== 'function' || !lonLat) return 0;
    if (!window.indoor || typeof window.indoor.levelBaseFor !== 'function') return 0;
    const level = indoorModelLevel(feature);
    if (!isFinite(level) || level <= 0) return 0;
    try {
        const base = window.indoor.levelBaseFor(lonLat, level);
        return isFinite(base) && base > 0 ? base : 0;
    } catch (e) { return 0; }
}

/**
 * The floor a level-tagged feature must stand on right now.
 *
 * The floor being viewed wins when the feature exists on it (a
 * `repeat_on=2-3` door exists on both), so a door shown with level 3 stands
 * on level 3 and not one storey below the room it opens into. With no level
 * selected, or a feature that is not on the selected one, the lowest listed
 * floor is used. Returns null for features that carry no floor at all.
 *
 * @param {ol.Feature} feature
 * @returns {Number|null}
 */
function indoorModelLevel(feature) {
    if (!feature || typeof feature.get !== 'function') return null;
    if (!window.indoor || typeof window.indoor.parseLevelList !== 'function') return null;
    const levelTag = [feature.get('level'), feature.get('repeat_on')]
        .find(value => value !== undefined && value !== null && value !== '');
    if (levelTag === undefined) return null;
    const levels = window.indoor.parseLevelList(levelTag);
    if (!levels || !levels.length) return null;
    const active = typeof window.indoor.getActiveLevel === 'function'
        ? Number(window.indoor.getActiveLevel()) : NaN;
    if (isFinite(active) && levels.indexOf(active) !== -1) return active;
    return levels[0];
}

/**
 * Move a placed model to the floor of the level being viewed.
 *
 * Models are placed once, when the layer loads. Showing one level then
 * raises the rooms of that level, so a model left on its own floor sat one
 * storey below a room that is repeated on several levels. Only the
 * translation changes: rotation and terrain tilt stay as placed.
 *
 * @param {Object} entry loaded-model entry
 * @param {String|Number|null} activeLevel
 * @returns {Boolean} true when the model moved
 */
function seatEntryOnIndoorLevel(entry, activeLevel) {
    if (!entry || !entry.model || !entry.model.modelMatrix) return false;
    if (entry.isBridge || entry.isUnderBridge || entry.isTunnel) return false;
    if (!window.indoor || typeof window.indoor.levelBaseFor !== 'function') return false;
    const own = indoorModelLevel(entry.feature);
    if (!isFinite(own) || own <= 0) return false;   // surface or no floor tag
    const hasActive = activeLevel !== null && activeLevel !== undefined &&
        String(activeLevel).trim() !== '';
    const active = hasActive ? Number(activeLevel) : NaN;
    // A feature that is not on the selected floor keeps its own floor.
    if (hasActive && isFinite(active) && own !== active) return false;
    const level = own;
    const lon = entry.lon, lat = entry.lat;
    if (typeof lon !== 'number' || typeof lat !== 'number') return false;
    try {
        const base = window.indoor.levelBaseFor([lon, lat], level);
        if (!isFinite(base)) return false;
        const raw = (entry.heightOffset !== undefined && entry.heightOffset !== null)
            ? Number(entry.heightOffset) : 0;
        const target = sampleGroundElevation(lon, lat) + raw + base;
        const matrix = entry.model.modelMatrix;
        const current = Cesium.Cartographic.fromCartesian(
            Cesium.Matrix4.getTranslation(matrix, new Cesium.Cartesian3())).height;
        if (!isFinite(current)) return false;
        const delta = target - current;
        if (Math.abs(delta) < 0.05) return false;
        const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(
            Cesium.Cartesian3.fromDegrees(lon, lat), new Cesium.Cartesian3());
        const move = Cesium.Matrix4.fromTranslation(
            Cesium.Cartesian3.multiplyByScalar(up, delta, new Cesium.Cartesian3()));
        entry.model.modelMatrix = Cesium.Matrix4.multiply(move, matrix, new Cesium.Matrix4());
        return true;
    } catch (e) { return false; }
}

/**
 * Scale that makes an indoor model fit the storey it stands on.
 *
 * The rooms and walls of a level are drawn 2.7 m tall above its floor
 * (indoor.ROOM_HEIGHT). The door panels are 4.0-4.5 m tall, so a door on
 * level 2 (floor at 6 m) reached 10 m and its top stood through the slab of
 * level 3: the model poked out of the room it belongs to. A model taller than
 * the room is shrunk to the room height and keeps its bottom on the floor.
 * Surface models (level 0, or no level tag at all) keep their authored size.
 *
 * @param {ol.Feature} feature
 * @param {String} modelUrl
 * @returns {Number} scale factor; 1 when nothing must change
 */
function indoorStoreyFitScale(feature, modelUrl) {
    if (!feature || typeof feature.get !== 'function' || !modelUrl) return 1;
    if (!window.indoor || typeof window.indoor.ROOM_HEIGHT !== 'number') return 1;
    const levelTag = [feature.get('level'), feature.get('repeat_on')]
        .find(value => value !== undefined && value !== null && value !== '');
    if (levelTag === undefined) return 1;
    const levels = window.indoor.parseLevelList
        ? window.indoor.parseLevelList(levelTag) : null;
    if (!levels || !levels.length || !(levels[0] > 0)) return 1;
    const name = String(modelUrl).split('/').pop();
    const real = window.models && typeof window.models.getModelHeight === 'function'
        ? window.models.getModelHeight(name) : null;
    if (!real) return 1;
    const room = window.indoor.ROOM_HEIGHT;
    return real > room ? room / real : 1;
}

/**
 * World height of a POI sign: the ground under it, plus the floor its
 * feature is tagged on, plus the sign height above that floor.
 *
 * @param {ol.Feature} feature
 * @param {Number[]} lonLat
 * @returns {Number} metres above sea level
 */
function poiSignHeightMeters(feature, lonLat) {
    const config = (window.poiSigns && window.poiSigns.config) || {};
    const ground = sampleGroundElevation(lonLat[0], lonLat[1]);
    return ground + indoorLevelLiftMeters(feature, lonLat) + (config.heightMeters || 4.4);
}

/**
 * The size a sign billboard must have, in the coordinates Cesium uses.
 *
 * A billboard of scale 0 is invisible and cannot be picked, and that is how a
 * hidden sign is kept: Cesium DROPS a billboard whose `show` is false
 * (BillboardVisualizer.returnPrimitive -> cluster.removeBillboard) and builds a
 * new one on the way back. The new one has to load the sign image from its data
 * URL again, and until that picture is ready it draws with no texture — a
 * black sign. Keeping the billboard and its picture in place, only shrunk to 0,
 * makes the sign come back exactly as it was, in the same frame.
 */
function signScaleFor(value, entity) {
    if (typeof value === 'number' && value > 0) return value;
    const current = entity && entity.billboard && entity.billboard.scale
        ? entity.billboard.scale._value
        : null;
    return typeof current === 'number' && current > 0 ? current : 1;
}

/**
 * Check whether a feature has a positive OSM bridge value.
 * @param {ol.Feature} feature - OpenLayers feature with OSM tags as properties
 * @returns {boolean} True when the feature is tagged as a bridge
 */
function isBridgeFeature(feature) {
    if (!feature || typeof feature.get !== 'function') return false;
    const bridge = feature.get('bridge');
    if (bridge === true || bridge === 1) return true;
    if (typeof bridge !== 'string') return false;
    const value = bridge.trim().toLowerCase();
    return value !== '' && !['no', 'false', '0'].includes(value);
}

function getFeatureKey(feature) {
    if (!feature || typeof feature.get !== 'function') return null;
    const cached = feature.get(OSM3D_KEY_PROPERTY);
    if (cached) return cached;

    let uid = null;
    try { if (typeof feature.getUid === 'function') uid = feature.getUid(); } catch (e) { /* not an OL object */ }
    if ((uid === null || uid === undefined) && typeof ol !== 'undefined' && typeof ol.getUid === 'function') {
        try { uid = ol.getUid(feature); } catch (e) { /* not an OL object */ }
    }
    if (uid === null || uid === undefined) {
        // Last resort: geometry extent. Same weakness the old key had (two
        // coincident features collide), but it is stable, which is what the
        // dedupe actually needs.
        const geometry = feature.getGeometry && feature.getGeometry();
        const hash = geometry && geometry.getExtent
            ? geometry.getExtent().map(c => Math.round(c * 1000000) / 1000000).join('_')
            : 'no_geom';
        uid = 'h' + hash;
    }
    const key = String(uid);
    feature.set(OSM3D_KEY_PROPERTY, key);
    return key;
}

window.OSM3D_KEY_PROPERTY = OSM3D_KEY_PROPERTY;
window.getFeatureKey = getFeatureKey;

/**
 * Has this Cesium primitive already been destroyed?
 *
 * Written as a typeof guard on purpose. The earlier form,
 * `!p.isDestroyed && !p.isDestroyed()`, evaluates `undefined()` on any object
 * without that method, throws, and the surrounding try/catch swallows the
 * throw — so the primitive is never removed from the scene while the caller
 * believes it was. That failure is invisible: the census goes down and the GPU
 * memory does not.
 */
function isPrimitiveDestroyed(p) {
    return !!(p && typeof p.isDestroyed === 'function' && p.isDestroyed());
}

/**
 * Centre of an OL geometry, as lon/lat.
 *
 * The OL geometry is in the VIEW projection (EPSG:3857 metres), not degrees,
 * so it must go through the view transform. Averaging the raw coordinates, or
 * treating them as degrees, puts the point on Null Island — which then fails
 * every range test for the wrong reason.
 */
function areaGeometryCentreLonLat(geometry) {
    if (!geometry || typeof geometry.getExtent !== 'function') return null;
    let centre = null;
    try {
        const extent = geometry.getExtent();
        if (extent && extent.length === 4 && isFinite(extent[0]) && isFinite(extent[2])) {
            centre = ol.extent.getCenter(extent);
        }
    } catch (e) { /* unusable geometry */ }
    if (!centre) return null;
    try {
        const lonLat = ol.proj.toLonLat(centre);
        return (lonLat && isFinite(lonLat[0]) && isFinite(lonLat[1])) ? lonLat : null;
    } catch (e) { /* no view projection */ }
    return null;
}

/** Mean position of a polygon ring, as lon/lat. Used to range-gate an area. */
function areaCentroidLonLat(coordinates) {
    if (!coordinates || !coordinates.length) return null;
    let lon = 0, lat = 0, n = 0;
    for (let i = 0; i < coordinates.length; i++) {
        const c = coordinates[i];
        if (!c || c.length < 2) continue;
        lon += c[0]; lat += c[1]; n++;
    }
    return n ? [lon / n, lat / n] : null;
}

// Import centralized debug configuration
if (typeof window !== 'undefined' && window.globalDebugConfig) {
    var debugConfig = window.globalDebugConfig.modelRenderer;
} else {
    // Fallback debug configuration if centralized config not available
    var debugConfig = {
        enabled: false,
        maxRepetitionLogs: 5,
        logModelLoading: false,
        logRepetitionModels: false,
        logTextureProcessing: false
    };
}

function modelRendererTexLog() {
    return debugConfig.enabled && debugConfig.logTextureProcessing;
}

// ---------------------------------------------------------------------------
// Plain results: query features with no model and no texture
// ---------------------------------------------------------------------------
// These used to be left entirely to ol-cesium's VectorSynchronizer, which
// converts OL geometry straight to Cesium positions at ellipsoid height 0 —
// sea level. With globe.depthTestAgainstTerrain disabled they were not hidden
// underground, so on sloping ground they appeared displaced from the terrain
// ("a few metres", 3D only, points and lines alike). They are markers, not
// models, and they must always lie ON the ground: hills, valleys and inclines
// included. Cesium's ground-conforming primitives do that natively and keep
// following the surface as the DEM tiles refine, so no manual re-seating is
// needed here (unlike the model path, which places an explicit height).
//
//   point   -> Entity + heightReference: CLAMP_TO_GROUND
//   line    -> Entity + polyline.clampToGround
//   area    -> Entity + polygon.heightReference: CLAMP_TO_GROUND
//
// Plain markers keep Cesium's clamp; MODEL primitives deliberately do not (see
// addModelForFeature). The clamp is only honoured for entities/graphics and
// only when the terrain provider exposes `availability`; the MapTerhorn
// provider does not, so on a Model primitive it is a silent no-op.

// ---------------------------------------------------------------------------
// Plain marker configuration — overrideable at runtime:
//   window.plainMarkerConfig.size = 12;
//   window.plainMarkerConfig.color = '#ff0000';
//   window.plainMarkerConfig.lineAlpha = 0.9;
//   window.plainMarkerConfig.areaAlpha = 0.15;
//   Or via URL: ?plainMarkerSize=12&plainMarkerColor=red&plainMarkerLineAlpha=0.5
// ---------------------------------------------------------------------------
const plainMarkerConfig = (function () {
    const defaults = {
        size: 7,
        color: '#e6a01a',
        lineAlpha: 0.9,
        areaAlpha: 0.15
    };

    // Allow URL parameter overrides: ?plainMarkerSize=12&plainMarkerColor=red
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.has('plainMarkerSize')) defaults.size = parseFloat(params.get('plainMarkerSize'));
        if (params.has('plainMarkerColor')) defaults.color = params.get('plainMarkerColor');
        if (params.has('plainMarkerLineAlpha')) defaults.lineAlpha = parseFloat(params.get('plainMarkerLineAlpha'));
        if (params.has('plainMarkerAreaAlpha')) defaults.areaAlpha = parseFloat(params.get('plainMarkerAreaAlpha'));
    } catch (e) { /* URLSearchParams not available */ }

    // Allow runtime override via window.plainMarkerConfig before this module loads
    if (window.plainMarkerConfig) {
        if (window.plainMarkerConfig.size !== undefined) defaults.size = window.plainMarkerConfig.size;
        if (window.plainMarkerConfig.color !== undefined) defaults.color = window.plainMarkerConfig.color;
        if (window.plainMarkerConfig.lineAlpha !== undefined) defaults.lineAlpha = window.plainMarkerConfig.lineAlpha;
        if (window.plainMarkerConfig.areaAlpha !== undefined) defaults.areaAlpha = window.plainMarkerConfig.areaAlpha;
    }

    const hasCesium = typeof Cesium !== 'undefined';
    return {
        size: defaults.size,
        color: hasCesium ? Cesium.Color.fromCssColorString(defaults.color) : null,
        lineColor: hasCesium ? Cesium.Color.fromCssColorString(defaults.color).withAlpha(defaults.lineAlpha) : null,
        areaColor: hasCesium ? Cesium.Color.fromCssColorString(defaults.color).withAlpha(defaults.areaAlpha) : null
    };
})();

// Expose for runtime override and inspection
window.plainMarkerConfig = plainMarkerConfig;

// ---------------------------------------------------------------------------
// addr:housenumber wall labels — blue square with white number, stuck to walls
// ---------------------------------------------------------------------------
const houseNumberCanvasCache = new Map();

const HOUSE_NUMBER_CONFIG = {
    bgColor: '#0066cc',       // blue background
    textColor: '#ffffff',     // white text
    outlineColor: '#000000',  // black outline around white text for readability
    canvasSize: 256,          // px height (and minimum width) of the plaque
    maxWidth: 1024,           // px cap for very long numbers like '110-114'
    borderRadius: 32,         // rounded corners
    fontSize: 120,            // px, same height for every number; width grows
    heightAboveGroundMeters: 4.5, // plaque height above ground (above the door)
    scale: 0.13,              // Cesium billboard scale (a little bigger than the original 0.10)
    duplicateRadiusMeters: 2.5, // same number this close = same entrance
    signGapPx: 8,             // screen gap between plaque and a POI sign above it
    // The address/entrance point lies ON the building footprint, so the wall is
    // at the same depth as the plaque and wins the depth test. Shifting the
    // billboard this far towards the viewer in eye space keeps it depth-tested
    // (so other buildings still hide it) while always sitting in front of the
    // wall it is mounted on.
    depthOffsetMeters: 1.0
};

/**
 * Screen-space lift that keeps a house-number plaque above the POI sign of
 * the same feature (a shop node can carry both addr:housenumber and
 * shop=*). Signs are screen-sized billboards, so a world-space offset would
 * still overlap them at some zoom levels; lifting the plaque by the sign's
 * displayed height keeps the two apart at every zoom.
 *
 * @returns {number} pixels to move the plaque up, 0 when there is no sign
 */
/** On-screen sign width in pixels, including poiSigns.config.signScale. */
function poiSignDisplayWidthPx() {
    if (window.poiSigns && typeof window.poiSigns.getDisplayWidthPx === 'function') {
        return window.poiSigns.getDisplayWidthPx();
    }
    const config = (window.poiSigns && window.poiSigns.config) || {};
    return (config.displayWidthPx || 300) * (config.signScale || 1);
}

/**
 * Cesium billboard scale for a sign image. It does not depend on the image
 * width, so a minimal sign with a narrower image does not get bigger letters.
 */
function poiSignBillboardScale() {
    if (window.poiSigns && typeof window.poiSigns.getBillboardScale === 'function') {
        return window.poiSigns.getBillboardScale();
    }
    const config = (window.poiSigns && window.poiSigns.config) || {};
    return Math.max(0.1, config.signScale || 1) / 3;
}

function houseNumberSignLiftPx(feature) {
    if (!window.poiSigns || typeof window.poiSigns.describe !== 'function' ||
        typeof window.poiSigns.buildImage !== 'function') {
        return 0;
    }
    const info = window.poiSigns.describe(feature);
    if (!info) return 0;
    const image = window.poiSigns.buildImage(info);
    if (!image || !image.width || !image.height) return 0;
    const signHeightPx = image.height * poiSignBillboardScale();
    return signHeightPx + HOUSE_NUMBER_CONFIG.signGapPx;
}

/**
 * Generate a blue plaque with a white number, cached per text.
 *
 * The canvas height is fixed and the plaque grows sideways for long numbers.
 * Because the billboard scale therefore multiplies the font by the same
 * factor for every house number, all plaques show the number at the same
 * readable height instead of shrinking long ones to nothing.
 */
function createHouseNumberCanvas(text) {
    if (houseNumberCanvasCache.has(text)) return houseNumberCanvasCache.get(text);

    const label = String(text);
    const height = HOUSE_NUMBER_CONFIG.canvasSize;
    const padding = 34;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let fontSize = HOUSE_NUMBER_CONFIG.fontSize;
    ctx.font = `bold ${fontSize}px Arial, sans-serif`;
    let textWidth = ctx.measureText(label).width;
    let width = Math.max(height, Math.ceil(textWidth + padding * 2));

    // A number too long for even the widest plaque shrinks to fit instead of
    // producing a ribbon across the street.
    const maxWidth = HOUSE_NUMBER_CONFIG.maxWidth;
    if (width > maxWidth) {
        width = maxWidth;
        fontSize = Math.max(24, Math.floor(fontSize * (maxWidth - padding * 2) / textWidth));
    }

    canvas.width = width;
    canvas.height = height;

    // Setting canvas.width resets the context state, so restate the font.
    ctx.font = `bold ${fontSize}px Arial, sans-serif`;

    // Blue rounded plaque background
    ctx.fillStyle = HOUSE_NUMBER_CONFIG.bgColor;
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, HOUSE_NUMBER_CONFIG.borderRadius);
    ctx.fill();

    // White number text with black outline for maximum readability
    ctx.fillStyle = HOUSE_NUMBER_CONFIG.textColor;
    ctx.strokeStyle = HOUSE_NUMBER_CONFIG.outlineColor;
    ctx.lineWidth = fontSize * 0.14;   // thick black outline
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const y = height / 2 + fontSize * 0.05;
    ctx.strokeText(label, width / 2, y);
    ctx.fillText(label, width / 2, y);

    const dataUrl = canvas.toDataURL('image/png');
    houseNumberCanvasCache.set(text, dataUrl);
    return dataUrl;
}

/** Check if a feature carries an addr:housenumber tag. */
function getHouseNumber(feature) {
    if (!feature || typeof feature.get !== 'function') return null;
    const value = feature.get('addr:housenumber');
    if (value === undefined || value === null || String(value).trim() === '') return null;
    return String(value).trim();
}

/** Best-effort read of the OL style so the 3D marker resembles the 2D one. */
function readPlainStyle(feature, layer) {
    let style = null;
    try { style = feature.getStyle(); } catch (e) { /* no style on the feature */ }
    if (!style && layer && typeof layer.getStyle === 'function') {
        try { style = layer.getStyleFunction()(feature, 0); } catch (e) { /* no layer style */ }
    }
    if (Array.isArray(style)) style = style[0];
    return style || null;
}

/** OL [r,g,b,a] (0-255) -> Cesium.Color, falling back when unusable. */
function olColorToCesium(olColor, fallback) {
    if (!olColor || olColor.length < 3) return fallback;
    return new Cesium.Color(
        olColor[0] / 255, olColor[1] / 255, olColor[2] / 255,
        olColor.length > 3 ? olColor[3] : 1);
}

/**
 * OL coordinates -> Cesium.Cartesian3.
 *
 * OL geometries are in the VIEW projection (EPSG:3857 metres), NOT degrees.
 * Cesium.Cartesian3.fromDegrees() must only ever receive lon/lat — feeding it
 * metres puts everything near null island, which is exactly the "result data
 * is offset" symptom we are fixing. Same transform the model path uses.
 */
function plainCoordsToCartesian(coords) {
    return coords.map(c => {
        const lonLat = ol.proj.toLonLat(c);
        return Cesium.Cartesian3.fromDegrees(lonLat[0], lonLat[1]);
    });
}

/** All vertices of a (possibly nested) OL coordinate array, flattened. */
function plainFlattenCoords(coords, out) {
    out = out || [];
    if (!coords || !coords.length) return out;
    if (typeof coords[0] === 'number') { out.push(coords); return out; }
    for (const c of coords) plainFlattenCoords(c, out);
    return out;
}

/**
 * Feature property holding this app's 3D model descriptor.
 *
 * ol-cesium's VectorSynchronizer interprets a feature property literally named
 * 'model' and creates its OWN Cesium model for it. Storing our descriptor under
 * that name therefore rendered every model twice: once by this renderer
 * (ground-clamped on the DEM, correctly placed) and once by ol-cesium
 * (positioned at height 0, so it appeared to be flying above the terrain).
 *
 * Our descriptor lives under 'osm3dModel', which ol-cesium ignores, so this
 * renderer is the only producer. getFeatureModelOptions() still accepts 'model'
 * for backward compatibility with any feature that already carries it.
 */
const OSM3D_MODEL_PROPERTY = 'osm3dModel';

function getFeatureModelOptions(feature) {
    if (!feature || typeof feature.get !== 'function') return null;
    return feature.get(OSM3D_MODEL_PROPERTY) || feature.get('model') || null;
}

// Expose for modules loaded after this one (repetitions, geojson loader, ...).
window.OSM3D_MODEL_PROPERTY = OSM3D_MODEL_PROPERTY;
window.getFeatureModelOptions = getFeatureModelOptions;

/**
 * Apply a feature's [x, yaw, z] rotation to an ENU model matrix.
 *
 * The existing convention (models.js, model_repetition.js) stores the
 * horizontal heading in index 1 and rotates around the local Z axis. Keeping
 * that in one helper means the live rotation control cannot drift from the
 * placement path.
 */
function applyFeatureRotationToMatrix(modelMatrix, modelRotation) {
    if (!modelMatrix || !modelRotation || !Array.isArray(modelRotation) || modelRotation.length < 3) {
        return modelMatrix;
    }
    if (modelRotation[1] !== 0) {
        const bearingRotation = Cesium.Matrix3.fromRotationZ(modelRotation[1]);
        modelMatrix = Cesium.Matrix4.multiplyByMatrix3(modelMatrix, bearingRotation, new Cesium.Matrix4());
    }
    if (modelRotation[0] !== 0) {
        const xRotation = Cesium.Matrix3.fromRotationX(modelRotation[0]);
        modelMatrix = Cesium.Matrix4.multiplyByMatrix3(modelMatrix, xRotation, new Cesium.Matrix4());
    }
    if (modelRotation[2] !== 0) {
        const zRotation = Cesium.Matrix3.fromRotationZ(modelRotation[2]);
        modelMatrix = Cesium.Matrix4.multiplyByMatrix3(modelMatrix, zRotation, new Cesium.Matrix4());
    }
    return modelMatrix;
}

/**
 * Ground elevation (metres) for a lon/lat, from whichever DEM is in use.
 *
 * The local GeoTIFF terrain manager keeps priority when one is loaded, but the
 * MapTerhorn global DEM is what the Cesium globe actually renders when no
 * GeoTIFF is active. Reading only terrainManager meant every model created
 * outside the GeoTIFF workflow (Overpass/tag queries, plain 3D activation)
 * was placed at elevation 0 — i.e. at sea level — until the async
 * `repositionModelsOnDem` hook rescued it. Worse, isPositionVisible /
 * getDistanceFromCamera measured the camera-to-model distance with the same
 * zero elevation, so on a 1200 m mountain the distance was short by the whole
 * elevation and models fell outside lodDistances/unloadDistance and never
 * loaded at all.
 *
 * Returns 0 while the DEM tile is still decoding; the onTilesLoaded hook
 * re-seats the model as soon as the real value is known.
 *
 * @param {number} lon
 * @param {number} lat
 * @returns {number} elevation in metres
 */
function sampleGroundElevation(lon, lat) {
    if (isFlatGroundMode()) return 0;
    if (window.terrainManager && window.terrainManager.getElevation) {
        const local = window.terrainManager.getElevation(lon, lat);
        if (local !== null && local !== undefined && isFinite(local)) return local;
    }
    if (window.mapterhornTerrain && window.mapterhornTerrain.getElevation) {
        const dem = window.mapterhornTerrain.getElevation(lon, lat);
        if (dem !== null && dem !== undefined && isFinite(dem)) return dem;
    }
    return 0;
}

const bridgeSurfaceFeatureCache = new WeakMap();
const BRIDGE_SURFACE_MATCH_DISTANCE_METERS = 30;
const UNDER_BRIDGE_CONFIG = {
    // How far along the ground the under-bridge fade extends beyond the deck
    // edge, at minimum. It is widened further to keep the ramp gentle (see
    // maxRampSlope / underBridgeTransitionMeters) so entering or leaving the
    // under-bridge zone never reads as a steep incline on the textures,
    // repeated models or area textures of the way.
    transitionMeters: 15,
    // Steepest acceptable ramp of the under-bridge transition, as a
    // rise:run ratio. The fade run is widened until the deck headroom is
    // spread over at least headroom / maxRampSlope metres (~0.35 is ~19°).
    maxRampSlope: 0.35,
    defaultClearanceMeters: 4.5,
    defaultWidthMeters: 7,
    highwayRules: {
        motorway: { widthMeters: 20, clearanceMeters: 10 },
        motorway_link: { widthMeters: 20, clearanceMeters: 10 },
        trunk: { widthMeters: 14, clearanceMeters: 8 },
        trunk_link: { widthMeters: 14, clearanceMeters: 8 },
        primary: { widthMeters: 12, clearanceMeters: 7 },
        primary_link: { widthMeters: 12, clearanceMeters: 7 },
        secondary: { widthMeters: 10, clearanceMeters: 6 },
        secondary_link: { widthMeters: 10, clearanceMeters: 6 },
        tertiary: { widthMeters: 8, clearanceMeters: 5 },
        tertiary_link: { widthMeters: 8, clearanceMeters: 5 },
        residential: { widthMeters: 3, clearanceMeters: 4.5 },
        cycleway: { widthMeters: 3, demOnly: true },
        footway: { widthMeters: 3, demOnly: true },
        path: { widthMeters: 3, demOnly: true },
        pedestrian: { widthMeters: 3, demOnly: true },
        crossing: { widthMeters: 3, demOnly: true },
        bridleway: { widthMeters: 3, demOnly: true },
        corridor: { widthMeters: 3, demOnly: true },
        steps: { widthMeters: 3, demOnly: true },
        service: { widthMeters: 5, clearanceMeters: 4 },
        living_street: { widthMeters: 5, clearanceMeters: 4 }
    }
};

function getHighwayType(feature) {
    return String(feature && feature.get &&
        (feature.get('highway') || feature.get('area:highway')) || '').trim().toLowerCase();
}

function getHighwayWidthMeters(feature) {
    const rule = UNDER_BRIDGE_CONFIG.highwayRules[getHighwayType(feature)];
    return rule ? rule.widthMeters : UNDER_BRIDGE_CONFIG.defaultWidthMeters;
}

function getUnderBridgeClearanceMeters(feature) {
    const rule = UNDER_BRIDGE_CONFIG.highwayRules[getHighwayType(feature)];
    return rule ? rule.clearanceMeters : UNDER_BRIDGE_CONFIG.defaultClearanceMeters;
}

function isDemOnlyFeature(feature) {
    if (!feature || !feature.get) return false;
    const highwayTypes = [
        feature.get('highway'),
        feature.get('area:highway')
    ].map(value => String(value || '').trim().toLowerCase());
    return highwayTypes.some(highway => {
        const rule = UNDER_BRIDGE_CONFIG.highwayRules[highway];
        return !!(rule && rule.demOnly);
    });
}

function getBridgeCrossingInfo(feature, bridge, position, projection) {
    // OSM bridge=yes also appears on railings; they cannot be overhead surfaces.
    if (!getHighwayType(bridge) && !bridge.get('railway')) return null;
    if (isDemOnlyFeature(feature)) return null;
    const bridgeLines = getGeometryLines(bridge.getGeometry && bridge.getGeometry());
    const edgeMargin = getHighwayWidthMeters(bridge) / 2;
    const crossings = getFeatureBridgeCrossings(feature, bridge, projection).filter(crossing => {
        let closestEndpointDistance = Infinity;
        for (const line of bridgeLines) {
            if (line.length === 0) continue;
            const start = ol.proj.transform(line[0], projection, 'EPSG:4326');
            const end = ol.proj.transform(line[line.length - 1], projection, 'EPSG:4326');
            closestEndpointDistance = Math.min(
                closestEndpointDistance,
                distanceBetweenLonLat(crossing, start),
                distanceBetweenLonLat(crossing, end)
            );
        }
        return closestEndpointDistance > edgeMargin;
    });
    if (crossings.length === 0) return null;

    // Find the minimum distance from position to any segment of the bridge centerline
    let minBridgeDistance = Infinity;
    let closestBridgePoint = crossings[0];

    for (const line of bridgeLines) {
        for (let i = 0; i < line.length - 1; i++) {
            const start = ol.proj.transform(line[i], projection, 'EPSG:4326');
            const end = ol.proj.transform(line[i + 1], projection, 'EPSG:4326');
            const dist = window.modelRenderer.pointToSegmentDistanceMeters(position, start, end);
            if (dist < minBridgeDistance) {
                minBridgeDistance = dist;
            }
        }
    }

    let closestPosition = crossings[0];
    let closestDistance = isFinite(minBridgeDistance) ? minBridgeDistance : distanceBetweenLonLat(position, crossings[0]);
    for (let i = 1; i < crossings.length; i++) {
        const d = distanceBetweenLonLat(position, crossings[i]);
        if (d < distanceBetweenLonLat(position, closestPosition)) {
            closestPosition = crossings[i];
        }
    }

    const innerRadius = getHighwayWidthMeters(bridge) / 2;
    // Widen the fade as far as the headroom requires so the ramp stays gentle.
    // Use a wider transition zone and a smoother ramp function.
    const bridgeHeight = getBridgeReferenceHeight(bridge, position);
    const localGround = sampleGroundElevation(position[0], position[1]);
    const headroom = Math.max(0, bridgeHeight - getUnderBridgeClearanceMeters(feature) - localGround);

    // Increased transition width for a softer, longer incline
    const transition = Math.max(
        UNDER_BRIDGE_CONFIG.transitionMeters * 2, // Doubled for softer entry
        innerRadius * 1.5,
        headroom / (UNDER_BRIDGE_CONFIG.maxRampSlope * 0.5) // Lower slope requirement
    );

    // Use a smoother ramp function: Cubic Hermite spline (smoothstep)
    // progress is already clipped 0-1, so this will create a soft s-curve
    const progress = Math.max(0, Math.min(1, (closestDistance - innerRadius) / transition));
    const smoothProgress = progress * progress * progress * (progress * (progress * 6 - 15) + 10);

    return {
        position: closestPosition,
        distance: closestDistance,
        influence: 1 - smoothProgress,
        maxDistance: innerRadius + transition
    };
}

function findBridgeSurfaceFeature(feature, position) {
    if (!feature || !position || !window.map || !window.modelRenderer) return feature;
    const featureGeometry = feature.getGeometry && feature.getGeometry();
    if (getHighwayType(feature) && featureGeometry &&
        ['LineString', 'MultiLineString'].includes(featureGeometry.getType())) return feature;
    const cached = bridgeSurfaceFeatureCache.get(feature);
    if (cached) return cached;

    const featureLayer = parseOsNumber(feature.get('layer'));
    const featureLevel = isFinite(featureLayer) ? featureLayer : 0;
    const projection = window.map.getView().getProjection();
    let closest = null;
    let closestDistance = BRIDGE_SURFACE_MATCH_DISTANCE_METERS;
    const layers = window.modelRenderer.getAllMapLayers(window.map.getLayers().getArray());

    for (const layer of layers) {
        const source = layer && layer.getSource && layer.getSource();
        if (!source || !source.getFeatures) continue;
        for (const candidate of source.getFeatures()) {
            if (candidate === feature || !isBridgeFeature(candidate) ||
                !getHighwayType(candidate)) continue;
            const candidateLayer = parseOsNumber(candidate.get('layer'));
            if ((isFinite(candidateLayer) ? candidateLayer : 0) !== featureLevel) continue;

            const geometry = candidate.getGeometry && candidate.getGeometry();
            if (!geometry || !['LineString', 'MultiLineString'].includes(geometry.getType())) continue;
            let distance = Infinity;
            for (const line of getGeometryLines(geometry)) {
                for (let i = 0; i < line.length - 1; i++) {
                    const start = ol.proj.transform(line[i], projection, 'EPSG:4326');
                    const end = ol.proj.transform(line[i + 1], projection, 'EPSG:4326');
                    distance = Math.min(
                        distance,
                        window.modelRenderer.pointToSegmentDistanceMeters(position, start, end)
                    );
                    if (distance === 0) break;
                }
                if (distance === 0) break;
            }
            if (distance < closestDistance) {
                closest = candidate;
                closestDistance = distance;
            }
        }
    }

    if (closest) bridgeSurfaceFeatureCache.set(feature, closest);
    return closest || feature;
}

function getBridgeReferenceHeight(feature, lonLat) {
    const surfaceFeature = findBridgeSurfaceFeature(feature, lonLat);
    const surfaceAnchor = surfaceFeature === feature
        ? lonLat
        : (getFeatureAnchorLonLat(surfaceFeature) || lonLat);
    if (isFlatGroundMode()) return 0;
    let referenceHeight = surfaceFeature.get('bridgeRefHeight');
    if (referenceHeight === undefined || referenceHeight === null || !isFinite(referenceHeight)) {
        if (window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
            try { window.mapterhornTerrain.warmUp(surfaceAnchor[0], surfaceAnchor[1]); } catch (e) { /* no DEM yet */ }
        }
        referenceHeight = sampleFeatureMedianGroundElevation(surfaceFeature, surfaceAnchor);
        if (referenceHeight === null || !isFinite(referenceHeight)) referenceHeight = 0;
        surfaceFeature.set('bridgeRefHeight', referenceHeight);
        surfaceFeature.set('bridgeRefPosition', surfaceAnchor.slice(0, 2));
    }
    const referencePosition = surfaceFeature.get('bridgeRefPosition') || surfaceAnchor;
    feature.set('bridgeRefHeight', referenceHeight);
    feature.set('bridgeRefPosition', referencePosition.slice(0, 2));
    return referenceHeight;
}

window.getBridgeReferenceHeight = getBridgeReferenceHeight;

function getGeometryLines(geometry) {
    if (!geometry || typeof geometry.getType !== 'function') return [];
    const type = geometry.getType();
    if (type === 'LineString') return [geometry.getCoordinates()];
    if (type === 'MultiLineString' || type === 'Polygon') return geometry.getCoordinates();
    if (type === 'MultiPolygon') return geometry.getCoordinates().flat();
    if (type === 'GeometryCollection' && geometry.getGeometries) {
        return geometry.getGeometries().flatMap(getGeometryLines);
    }
    return [];
}

function geometriesIntersect(first, second) {
    if (!first || !second || !ol.extent.intersects(first.getExtent(), second.getExtent())) return false;
    const firstLines = getGeometryLines(first);
    const secondLines = getGeometryLines(second);
    const intersectsCoordinate = (geometry, coordinate) => {
        try {
            return typeof geometry.intersectsCoordinate === 'function' &&
                geometry.intersectsCoordinate(coordinate);
        } catch (e) {
            return false;
        }
    };

    for (const line of firstLines) {
        for (const coordinate of line) {
            if (intersectsCoordinate(second, coordinate)) return true;
        }
    }
    for (const line of secondLines) {
        for (const coordinate of line) {
            if (intersectsCoordinate(first, coordinate)) return true;
        }
    }
    for (const firstLine of firstLines) {
        for (let i = 0; i < firstLine.length - 1; i++) {
            for (const secondLine of secondLines) {
                for (let j = 0; j < secondLine.length - 1; j++) {
                    if (window.modelRenderer.linesIntersect(
                        firstLine[i], firstLine[i + 1], secondLine[j], secondLine[j + 1]
                    )) return true;
                }
            }
        }
    }
    return false;
}

const underBridgeCandidateCache = new WeakMap();

function findBridgeAboveFeature(feature, lonLatPosition = null) {
    if (!feature || isBridgeFeature(feature) || !window.map || !window.modelRenderer) return null;
    if (isDemOnlyFeature(feature)) return null;
    const geometry = feature.getGeometry && feature.getGeometry();
    if (!geometry) return null;
    const featureLayer = parseOsNumber(feature.get('layer'));
    const featureLevel = isFinite(featureLayer) ? featureLayer : 0;
    const projection = window.map.getView().getProjection();
    const point = lonLatPosition
        ? ol.proj.transform(lonLatPosition, 'EPSG:4326', projection)
        : null;
    const layers = window.modelRenderer.getAllMapLayers(window.map.getLayers().getArray());
    const revision = layers.map((layer) => {
        const source = layer && layer.getSource && layer.getSource();
        return source && source.getRevision ? source.getRevision() : '';
    }).join(':');
    let cached = underBridgeCandidateCache.get(feature);
    if (!cached || cached.revision !== revision) {
        const candidates = [];
        for (const layer of layers) {
            const source = layer && layer.getSource && layer.getSource();
            if (!source || !source.getFeatures) continue;
            for (const bridge of source.getFeatures()) {
                if (bridge === feature || !isBridgeFeature(bridge)) continue;
                const bridgeGeometry = bridge.getGeometry && bridge.getGeometry();
                if (!bridgeGeometry || !geometriesIntersect(geometry, bridgeGeometry)) continue;
                const bridgeLayer = parseOsNumber(bridge.get('layer'));
                const bridgeLevel = isFinite(bridgeLayer) ? bridgeLayer : 1;
                if (bridgeLevel > featureLevel) candidates.push(bridge);
            }
        }
        cached = { revision, candidates };
        underBridgeCandidateCache.set(feature, cached);
    }

    for (const bridge of cached.candidates) {
        if (!lonLatPosition) return bridge;
        const crossing = getBridgeCrossingInfo(feature, bridge, lonLatPosition, projection);
        if (crossing && crossing.distance <= crossing.maxDistance) return bridge;
    }
    return null;
}

function getFeatureAnchorLonLat(feature) {
    const geometry = feature && feature.getGeometry && feature.getGeometry();
    if (!geometry) return null;
    const type = geometry.getType();
    if (type === 'Point') return ol.proj.toLonLat(geometry.getCoordinates());
    if (type === 'LineString') {
        const coordinates = geometry.getCoordinates();
        if (coordinates.length === 0) return null;
        return ol.proj.toLonLat(coordinates[Math.floor(coordinates.length / 2)]);
    }
    const extent = geometry.getExtent();
    return ol.proj.toLonLat(ol.extent.getCenter(extent));
}

function sampleFeatureMedianGroundElevation(feature, fallbackPosition) {
    const geometry = feature && feature.getGeometry && feature.getGeometry();
    const projection = window.map && window.map.getView
        ? window.map.getView().getProjection()
        : 'EPSG:4326';
    const positions = [];
    if (geometry) {
        for (const line of getGeometryLines(geometry)) {
            for (const coordinate of line) {
                if (!Array.isArray(coordinate) || !isFinite(coordinate[0]) || !isFinite(coordinate[1])) continue;
                const lonLat = ol.proj.transform(coordinate, projection, 'EPSG:4326');
                positions.push(lonLat);
            }
        }
        if (positions.length === 0 && geometry.getType() === 'Point') {
            positions.push(ol.proj.toLonLat(geometry.getCoordinates(), projection));
        }
    }
    if (positions.length === 0 && fallbackPosition &&
        isFinite(fallbackPosition[0]) && isFinite(fallbackPosition[1])) {
        positions.push(fallbackPosition);
    }

    const elevations = positions
        .map(position => sampleGroundElevation(position[0], position[1]))
        .filter(height => isFinite(height))
        .sort((a, b) => a - b);
    if (elevations.length === 0) return 0;

    const middle = Math.floor(elevations.length / 2);
    return elevations.length % 2 === 0
        ? (elevations[middle - 1] + elevations[middle]) / 2
        : elevations[middle];
}

function getSegmentIntersection(firstStart, firstEnd, secondStart, secondEnd) {
    const firstX = firstEnd[0] - firstStart[0];
    const firstY = firstEnd[1] - firstStart[1];
    const secondX = secondEnd[0] - secondStart[0];
    const secondY = secondEnd[1] - secondStart[1];
    const denominator = firstX * secondY - firstY * secondX;
    if (Math.abs(denominator) < 1e-9) return null;

    const deltaX = secondStart[0] - firstStart[0];
    const deltaY = secondStart[1] - firstStart[1];
    const firstFraction = (deltaX * secondY - deltaY * secondX) / denominator;
    const secondFraction = (deltaX * firstY - deltaY * firstX) / denominator;
    if (firstFraction < -1e-9 || firstFraction > 1 + 1e-9 ||
        secondFraction < -1e-9 || secondFraction > 1 + 1e-9) return null;
    return [
        firstStart[0] + firstFraction * firstX,
        firstStart[1] + firstFraction * firstY
    ];
}

function getFeatureBridgeCrossings(feature, bridge, projection) {
    const featureGeometry = feature && feature.getGeometry && feature.getGeometry();
    const bridgeGeometry = bridge && bridge.getGeometry && bridge.getGeometry();
    if (!featureGeometry || !bridgeGeometry) return [];
    const crossings = [];
    const featureLines = getGeometryLines(featureGeometry);
    const bridgeLines = getGeometryLines(bridgeGeometry);
    for (const featureLine of featureLines) {
        for (let i = 0; i < featureLine.length - 1; i++) {
            for (const bridgeLine of bridgeLines) {
                for (let j = 0; j < bridgeLine.length - 1; j++) {
                    const crossing = getSegmentIntersection(
                        featureLine[i], featureLine[i + 1],
                        bridgeLine[j], bridgeLine[j + 1]
                    );
                    if (crossing) crossings.push(ol.proj.toLonLat(crossing, projection));
                }
            }
        }
    }

    if (crossings.length === 0 && featureGeometry.intersectsCoordinate) {
        for (const line of bridgeLines) {
            for (const coordinate of line) {
                if (featureGeometry.intersectsCoordinate(coordinate)) {
                    crossings.push(ol.proj.toLonLat(coordinate, projection));
                }
            }
        }
    }
    return crossings;
}

function distanceBetweenLonLat(first, second) {
    const radians = Math.PI / 180;
    const lat1 = first[1] * radians;
    const lat2 = second[1] * radians;
    const deltaLat = lat2 - lat1;
    const deltaLon = (second[0] - first[0]) * radians;
    const haversine = Math.sin(deltaLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

function findUnderBridgeWayFeature(areaFeature, bridge, areaCentre) {
    const areaGeometry = areaFeature.getGeometry && areaFeature.getGeometry();
    if (!areaGeometry || !bridge) return null;
    const projection = window.map.getView().getProjection();
    const bridgeLayer = parseOsNumber(bridge.get('layer'));
    const bridgeLevel = isFinite(bridgeLayer) ? bridgeLayer : 1;
    let closestFeature = null;
    let closestDistance = Infinity;
    const layers = window.modelRenderer.getAllMapLayers(window.map.getLayers().getArray());

    for (const layer of layers) {
        const source = layer && layer.getSource && layer.getSource();
        if (!source || !source.getFeatures) continue;
        for (const candidate of source.getFeatures()) {
            if (candidate === areaFeature || isBridgeFeature(candidate)) continue;
            const geometry = candidate.getGeometry && candidate.getGeometry();
            if (!geometry || !['LineString', 'MultiLineString'].includes(geometry.getType())) continue;
            if (!geometriesIntersect(areaGeometry, geometry)) continue;
            const candidateLayer = parseOsNumber(candidate.get('layer'));
            if (isDemOnlyFeature(candidate) ||
                (isFinite(candidateLayer) ? candidateLayer : 0) >= bridgeLevel) continue;
            const crossing = getBridgeCrossingInfo(candidate, bridge, areaCentre, projection);
            if (!crossing || crossing.distance > crossing.maxDistance) continue;
            if (crossing.distance < closestDistance) {
                closestFeature = candidate;
                closestDistance = crossing.distance;
            }
        }
    }
    return closestFeature;
}

function findUnderBridgeSupportFeature(feature, bridge, position) {
    // Ancillary ways such as guardrails should share the nearby underpass road's
    // height rather than receive an unrelated default clearance of their own.
    if (!feature || getHighwayType(feature) || feature.get('railway') ||
        !bridge || !position || !window.map || !window.modelRenderer) return feature;

    const projection = window.map.getView().getProjection();
    const bridgeLayer = parseOsNumber(bridge.get('layer'));
    const bridgeLevel = isFinite(bridgeLayer) ? bridgeLayer : 1;
    const maxFeaturesDistance = 12;
    let closestFeature = null;
    let closestDistance = maxFeaturesDistance;
    const layers = window.modelRenderer.getAllMapLayers(window.map.getLayers().getArray());

    for (const layer of layers) {
        const source = layer && layer.getSource && layer.getSource();
        if (!source || !source.getFeatures) continue;
        for (const candidate of source.getFeatures()) {
            if (candidate === feature || isBridgeFeature(candidate) ||
                (!getHighwayType(candidate) && !candidate.get('railway'))) continue;
            if (isDemOnlyFeature(candidate)) continue;
            const candidateLayer = parseOsNumber(candidate.get('layer'));
            if ((isFinite(candidateLayer) ? candidateLayer : 0) >= bridgeLevel) continue;
            const geometry = candidate.getGeometry && candidate.getGeometry();
            if (!geometry || !['LineString', 'MultiLineString'].includes(geometry.getType())) continue;

            const crossing = getBridgeCrossingInfo(candidate, bridge, position, projection);
            if (!crossing || crossing.distance > crossing.maxDistance) continue;

            let distance = Infinity;
            for (const line of getGeometryLines(geometry)) {
                for (let i = 0; i < line.length - 1; i++) {
                    const start = ol.proj.transform(line[i], projection, 'EPSG:4326');
                    const end = ol.proj.transform(line[i + 1], projection, 'EPSG:4326');
                    distance = Math.min(
                        distance,
                        window.modelRenderer.pointToSegmentDistanceMeters(position, start, end)
                    );
                }
            }
            const maxDistance = Math.min(
                maxFeaturesDistance,
                Math.max(6, getHighwayWidthMeters(candidate) / 2 + 3)
            );
            if (distance <= maxDistance && distance < closestDistance) {
                closestFeature = candidate;
                closestDistance = distance;
            }
        }
    }
    return closestFeature || feature;
}

/**
 * The STABLE base height of an under-bridge run: the median DEM of the
 * underpass way, cached once per (support feature, bridge).
 *
 * Every instance of a repeated model / point model / texture used to sample the
 * DEM at its own position, and the noise between neighbouring samples drew the
 * way under the bridge as a series of visible vertical steps. The median of the
 * whole way is a single constant, so every instance agrees on the base height;
 * the smooth influence fade in getUnderBridgeSurface is then the only thing
 * that varies with position, and the surface runs clean under the deck.
 *
 * @param {boolean} [forceRefresh] re-sample even when a value is already
 *   cached. The DEM re-seat hook uses this so late-arriving terrain still
 *   refines the under-bridge height instead of keeping an early (0) value.
 */
function underBridgeGroundRef(surfaceFeature, bridge, position, forceRefresh) {
    if (!surfaceFeature || !surfaceFeature.get || !position) return 0;
    const refKey = 'underBridgeGroundRef_' + (getFeatureKey(bridge) || 'bridge');
    const cached = surfaceFeature.get(refKey);
    if (!forceRefresh && cached !== undefined && cached !== null && isFinite(cached)) return cached;
    if (window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
        try { window.mapterhornTerrain.warmUp(position[0], position[1]); } catch (e) { /* no DEM yet */ }
    }
    const value = sampleFeatureMedianGroundElevation(surfaceFeature, position);
    const result = (value === null || value === undefined || !isFinite(value)) ? 0 : value;
    surfaceFeature.set(refKey, result);
    return result;
}

function getUnderBridgeSurface(feature, bridge, lonLatPosition, forceRefresh) {
    if (!feature || !bridge || !lonLatPosition) {
        return {
            bridge,
            bridgeKey: null,
            feature,
            height: lonLatPosition
                ? sampleGroundElevation(lonLatPosition[0], lonLatPosition[1])
                : 0,
            position: lonLatPosition && lonLatPosition.slice(0, 2)
        };
    }
    const bridgeId = getFeatureKey(bridge) || 'bridge';
    const projection = window.map && window.map.getView
        ? window.map.getView().getProjection()
        : 'EPSG:4326';
    const surfaceFeature = findUnderBridgeSupportFeature(feature, bridge, lonLatPosition);
    const crossing = getBridgeCrossingInfo(surfaceFeature, bridge, lonLatPosition, projection);
    const featureCrossing = crossing || getBridgeCrossingInfo(feature, bridge, lonLatPosition, projection);
    const surfacePosition = featureCrossing ? featureCrossing.position : lonLatPosition;
    const bridgeKey = bridgeId + '_' +
        surfacePosition[0].toFixed(5) + '_' + surfacePosition[1].toFixed(5) + '_' +
        lonLatPosition[0].toFixed(5) + '_' + lonLatPosition[1].toFixed(5);
    const cached = feature.get('underBridgeSurfaces') || {};
    if (window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
        window.mapterhornTerrain.warmUp(lonLatPosition[0], lonLatPosition[1]);
        if (crossing) {
            window.mapterhornTerrain.warmUp(surfacePosition[0], surfacePosition[1]);
        }
    }
    const bridgeHeight = getBridgeReferenceHeight(bridge, surfacePosition);
    const influence = featureCrossing ? featureCrossing.influence : 0;
    const clearance = getUnderBridgeClearanceMeters(surfaceFeature);
    // Base height: the LOCAL DEM at this point, blending to the STABLE median
    // of the whole underpass way as you move under the deck (both driven by the
    // same `influence`). At the band edge influence is 0, so the base IS the
    // local DEM — exactly what the DEM-followed zone just outside the band
    // uses — which is what removes the vertical step where you enter/leave the
    // under-bridge area. Under the deck influence is ~1, so the base is the
    // stable median, keeping the interior flat instead of riding the DEM noise
    // that drew the way as a chain of vertical steps. forceRefresh lets the DEM
    // re-seat hook refine the median once later terrain tiles arrive.
    const localGround = sampleGroundElevation(lonLatPosition[0], lonLatPosition[1]);
    const medianGround = underBridgeGroundRef(surfaceFeature, bridge, surfacePosition, forceRefresh);
    const base = localGround + (medianGround - localGround) * influence;
    // Lift up to clear the deck, over the same wide ramp (see
    // getBridgeCrossingInfo), so entry and exit are gentle inclines instead of
    // a cliff to the deck underside.
    const underBridgeHeight = base + (bridgeHeight - clearance - base) * influence;
    cached[bridgeKey] = {
        height: underBridgeHeight,
        position: lonLatPosition.slice(0, 2),
        bridgePosition: surfacePosition.slice(0, 2)
    };
    feature.set('underBridgeSurfaces', cached);
    return {
        bridge,
        bridgeKey,
        feature,
        height: underBridgeHeight,
        position: lonLatPosition.slice(0, 2)
    };
}

function getFeatureHeightOffset(feature) {
    const offset = feature && feature.get && feature.get('modelHeightOffset');
    return typeof offset === 'number' && isFinite(offset) ? offset : 0;
}

// Live primitives reported to the central memory panel. The renderer owns its
// own ceiling (memoryConfig.maxLivePrimitives); this account makes the same
// number visible next to every other cache, with the current count and its
// percentage of the budget.
const primitiveBudget = window.resourceBudget && window.resourceBudget.account
    ? window.resourceBudget.account('primitives', {
        label: 'Live 3D primitives',
        unit: 'primitives',
        budgetCount: memoryConfig.maxLivePrimitives,
        note: 'Cesium models, repetitions and area textures in the scene',
        priority: 140
    })
    : null;

function publishPrimitiveCensus(count) {
    if (primitiveBudget) primitiveBudget.sample(count);
}

/**
 * Corner positions of a small ground tile centred on a point.
 * The tile turns with `yaw` (radians) in the local east/north plane.
 */
function pointImageRingPositions(center, widthMeters, heightMeters, yaw) {
    const lon = center[0];
    const lat = center[1];
    const halfW = widthMeters / 2;
    const halfH = heightMeters / 2;
    const cosYaw = Math.cos(yaw || 0);
    const sinYaw = Math.sin(yaw || 0);
    const metersPerLon = 111320 * Math.cos(lat * Math.PI / 180);
    const metersPerLat = 110540;
    // Counter-clockwise ring: SW, SE, NE, NW.
    const corners = [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]];
    return corners.map(function(corner) {
        const x = corner[0] * cosYaw - corner[1] * sinYaw;
        const y = corner[0] * sinYaw + corner[1] * cosYaw;
        return Cesium.Cartesian3.fromDegrees(lon + x / metersPerLon, lat + y / metersPerLat);
    });
}

window.modelRenderer = {

    loadedModels: new Map(),          // Track live primitives by stable key
    activeOsmLayer: null,
    activeLocation: null,
    activeIndoorLevel: null,
    activeUndergroundView: false,
    _layerFilterTerrainScene: null,
    _layerFilterTerrainProvider: null,
    _layerFilterFlatProvider: null,

    // Live primitive census, maintained by trackEntry/untrackEntry so it can
    // never drift away from loadedModels the way the old `totalModelsAdded`
    // counter did.
    liveByKind: { model: 0, repetition: 0, texture: 0 },
    liveTotal: 0,
    _pendingAssets: 0,
    _assetReadinessSeen: new WeakSet(),
    _assetSessionId: 0,
    cameraUpdateTimeout: null,        // Throttle camera updates
    modelPool: new Map(),             // Pool of reusable model instances
    backgroundTasks: [],              // Background loading tasks
    isProcessing: false,              // Prevent concurrent processing
    totalModelsAdded: 0,              // DEPRECATED: never incremented by anything. Use liveTotal.
    batchLogStats: {                  // Batch logging to reduce console spam
        modelsAdded: 0,
        repetitionsAdded: 0,
        lastLogTime: Date.now(),
        batchInterval: 5000           // Log summary every 5 seconds
    },

    /**
     * Model Pooling System - Reuse Cesium model instances
     */
    getModelFromPool: function(modelUrl, cesiumScene) {
        // Check if this is an image file - don't pool images as GLTF models
        const isImageFile = modelUrl && (modelUrl.toLowerCase().endsWith('.png') || modelUrl.toLowerCase().endsWith('.jpg') || modelUrl.toLowerCase().endsWith('.jpeg'));
        if (isImageFile) {
            if (debugConfig.enabled) console.log(`♻️ Skipping model pooling for image file: ${modelUrl}`);
            return null;
        }
        
        if (!this.modelPool.has(modelUrl)) {
            this.modelPool.set(modelUrl, []);
        }
        
        const pool = this.modelPool.get(modelUrl);
        const availableModel = pool.find(model => !model.isVisible);
        
        if (availableModel) {
            availableModel.isVisible = true;
            if (debugConfig.enabled) console.log(`♻️ Reused model from pool: ${modelUrl}`);
            return availableModel;
        }
        
        // Clean up pool before creating new model if it's getting large
        if (pool.length > 15) {
            this.cleanupModelPool();
        }
        
        // Create new model if pool is empty.
        //
        // cacheKey is what makes repeated models cheap. A city has thousands of
        // instances of the same handful of .glb files, and without a cache key
        // Cesium decodes each glTF separately: one JSON parse, texture decode
        // and buffer upload per street lamp. With it, every instance of the
        // same url shares the decoded asset, so placing the 500th lamp is
        // almost free. This is the single biggest cost in model loading.
        const newModel = cesiumScene.primitives.add(Cesium.Model.fromGltf({
            url: modelUrl,
            cacheKey: modelUrl,
            show: true
        }));
        this.trackModelReadiness(newModel, modelUrl);
        
        pool.push({
            model: newModel,
            isVisible: true,
            scene: cesiumScene
        });
        
        if (debugConfig.enabled) console.log(`🆕 Created new pooled model: ${modelUrl}`);
        return { model: newModel, isVisible: true };
    },

    trackModelReadiness: function(model, label) {
        if (!model || !model.readyPromise || this._assetReadinessSeen.has(model)) return;
        this._assetReadinessSeen.add(model);
        const sessionId = this._session3dId;
        this._pendingAssets++;
        this._publishAssetReadiness();
        const self = this;
        model.readyPromise.then(function() {
            self._settleModelReadiness(sessionId);
        }, function(error) {
            console.error('🎯 3D model failed to load (' + label + '):', error);
            self._settleModelReadiness(sessionId);
        });
    },

    _settleModelReadiness: function(sessionId) {
        if (sessionId !== this._session3dId) return;
        this._pendingAssets = Math.max(0, this._pendingAssets - 1);
        this._publishAssetReadiness();
    },

    _publishAssetReadiness: function() {
        if (window.loadingProgress && window.loadingProgress.assetsPending) {
            window.loadingProgress.assetsPending(this._pendingAssets);
        }
        window.dispatchEvent(new CustomEvent('osm3d:modelAssetsChanged', {
            detail: { pending: this._pendingAssets }
        }));
    },

    getPendingAssetCount: function() {
        return this._pendingAssets;
    },

    /**
     * Return model to pool (hide instead of destroy)
     */
    returnModelToPool: function(modelUrl, modelInstance) {
        if (this.modelPool.has(modelUrl)) {
            const pool = this.modelPool.get(modelUrl);
            const pooledModel = pool.find(item => item.model === modelInstance);
            if (pooledModel) {
                pooledModel.isVisible = false;
                pooledModel.model.show = false;
                pooledModel.model._olFeature = null;
                if (debugConfig.enabled) console.log(`♻️ Returned model to pool: ${modelUrl}`);
                // Clean up pool periodically when returning models
                if (Math.random() < 0.1) { // 10% chance to clean up
                    this.cleanupModelPool();
                }
            }
        }
    },

    /**
     * Clean up model pool to prevent unlimited growth
     * Removes oldest unused models when pool exceeds limit
     */
    cleanupModelPool: function() {
        const maxPoolSize = 60; // Maximum total pooled primitives (memory)
        let totalPoolSize = 0;
        
        // Calculate total pool size
        this.modelPool.forEach((pool) => {
            totalPoolSize += pool.length;
        });
        
        if (totalPoolSize > maxPoolSize) {
            if (debugConfig.enabled) console.log(`♻️ Cleaning up model pool: ${totalPoolSize} models, reducing to ${maxPoolSize}`);
            
            // Remove oldest unused models from each pool
            this.modelPool.forEach((pool, modelUrl) => {
                const unusedModels = pool.filter(item => !item.isVisible);
                const toRemove = Math.max(0, unusedModels.length - Math.floor(maxPoolSize / this.modelPool.size));
                
                for (let i = 0; i < toRemove; i++) {
                    const pooledModel = unusedModels[i];
                    const index = pool.indexOf(pooledModel);
                    if (index > -1) {
                        try {
                            if (pooledModel.scene && pooledModel.scene.primitives) {
                                pooledModel.scene.primitives.remove(pooledModel.model);
                            }
                        } catch (error) {
                            console.error('🎯 Could not destroy an unused pooled model:', error);
                        }
                        pool.splice(index, 1);
                        if (debugConfig.enabled) console.log(`♻️ Removed unused model from pool: ${modelUrl}`);
                    }
                }
            });
        }
    },

    /**
     * Background loading system to prevent frame drops
     */
    addBackgroundTask: function(task) {
        this.backgroundTasks.push(task);
        if (!this.isProcessing) {
            this.processBackgroundTasks();
        }
    },

    /**
     * Process background tasks without blocking main thread
     */
    processBackgroundTasks: function() {
        if (this.isProcessing || this.backgroundTasks.length === 0) return;
        
        this.isProcessing = true;
        
        const processBatch = () => {
            const batchSize = 10; // Process 10 tasks per frame
            for (let i = 0; i < Math.min(batchSize, this.backgroundTasks.length); i++) {
                const task = this.backgroundTasks.shift();
                try {
                    task();
                } catch (error) {
                    // Background task error silently handled
                }
            }
            
            if (this.backgroundTasks.length > 0) {
                requestAnimationFrame(processBatch);
            } else {
                this.isProcessing = false;
            }
        };
        
        requestAnimationFrame(processBatch);
    },

    /**
     * Camera ground point in degrees: [lon, lat] or null.
     */
    _cameraLonLat: function(cesiumScene) {
        if (!cesiumScene || !cesiumScene.camera) return null;
        const carto = cesiumScene.camera.positionCartographic;
        if (!carto) return null;
        return [Cesium.Math.toDegrees(carto.longitude), Cesium.Math.toDegrees(carto.latitude)];
    },

    /**
     * True when a feature is part of what the user is looking at now.
     *
     * Checks three things, because a feature can be on screen in more than
     * one way:
     *  - any sampled vertex is inside the camera frustum (points, lines,
     *    small polygons)
     *  - the point under the camera is inside the geometry (a big polygon
     *    that covers the view but has all its vertices far outside)
     *  - the feature already has a loaded primitive inside the view
     */
    isFeatureInView: function(feature, cesiumScene) {
        if (!feature || !cesiumScene || !cesiumScene.camera) return false;
        let geometry = null;
        try { geometry = feature.getGeometry ? feature.getGeometry() : null; } catch (e) { geometry = null; }

        // Only features with a model, repetitions, texture or marker can place anything.
        if (geometry) {
            const cameraLonLat = this._cameraLonLat(cesiumScene);
            if (cameraLonLat && geometry.intersectsCoordinate &&
                typeof ol.proj.fromLonLat === 'function' &&
                geometry.intersectsCoordinate(ol.proj.fromLonLat(cameraLonLat))) {
                return true;
            }
            const coordinates = geometry.getCoordinates ? geometry.getCoordinates() : null;
            const points = [];
            const collect = function (value) {
                if (!Array.isArray(value)) return;
                if (typeof value[0] === 'number' && typeof value[1] === 'number') {
                    points.push(value);
                    return;
                }
                for (let i = 0; i < value.length; i++) collect(value[i]);
            };
            collect(coordinates);
            if (points.length) {
                // Sample evenly, at most 16 points per feature (big polygons/lines).
                const maxSamples = 16;
                const step = points.length > maxSamples ? Math.ceil(points.length / maxSamples) : 1;
                const samples = [];
                for (let i = 0; i < points.length; i += step) samples.push(points[i]);
                const last = points[points.length - 1];
                if (samples.indexOf(last) === -1) samples.push(last);
                for (let i = 0; i < samples.length; i++) {
                    let lonLat = null;
                    try { lonLat = ol.proj.toLonLat(samples[i]); } catch (e) { lonLat = null; }
                    if (!lonLat) continue;
                    if (this.isPositionVisible(lonLat[0], lonLat[1], cesiumScene)) return true;
                }
            }
        }

        // A feature already visible on screen stays in the set even if none
        // of its sampled vertices passed the test (e.g. a long curved line).
        if (this.loadedModels && typeof window.getFeatureKey === 'function') {
            const base = window.getFeatureKey(feature);
            if (base) {
                let found = false;
                this.loadedModels.forEach(function (entry, key) {
                    if (found) return;
                    if (key !== base && key.indexOf('rep_' + base + '_') !== 0 &&
                        key !== 'reptex_' + base && key !== 'areatex_' + base) return;
                    if (entry.lon !== undefined && entry.lat !== undefined &&
                        this.isPositionVisible(entry.lon, entry.lat, cesiumScene)) {
                        found = true;
                    }
                }, this);
                if (found) return true;
            }
        }
        return false;
    },

    /**
     * Reload only the place the user is looking at.
     *
     * 1. Unload every tracked primitive (the model budget is freed at once).
     * 2. Sweep only features that intersect the current camera view, so the
     *    model budget goes to the place on screen instead of the whole region.
     *
     * @returns {number} how many primitives were unloaded before the sweep
     */
    reloadCurrentView: function() {
        if (!window.ol3d || typeof window.ol3d.getCesiumScene !== 'function') return 0;
        let scene = null;
        try { scene = window.ol3d.getCesiumScene(); } catch (e) { return 0; }
        if (!scene || !scene.camera || !scene.primitives) return 0;
        if (this._placing) {
            this._pendingReloadView = true;
            return 0;
        }

        // Unload everything (3DMR is a small user layer and stays). Visible
        // primitives are reloaded too, so the view really refreshes.
        let removed = 0;
        if (this.loadedModels) {
            const keys = Array.from(this.loadedModels.keys());
            for (let i = 0; i < keys.length; i++) {
                const key = keys[i];
                const entry = this.loadedModels.get(key);
                if (!entry) continue;
                if (entry.feature && entry.feature.get && entry.feature.get('3dmr:id')) continue;
                this.unloadEntry(key, scene);
                removed++;
            }
        }

        const layers = window.map && window.map.getLayers
            ? window.map.getLayers().getArray() : [];
        const groups = this.collectPlaceGroups(layers, scene, []);
        const visibleGroups = [];
        groups.forEach(function (group) {
            const features = group.features.filter(function (feature) {
                return this.isFeatureInView(feature, scene);
            }, this);
            if (features.length) {
                visibleGroups.push({
                    features: features,
                    layer: group.layer,
                    cesiumScene: group.cesiumScene
                });
            }
        }, this);
        const total = visibleGroups.reduce(function (count, group) {
            return count + group.features.length;
        }, 0);
        console.log('🔄 Reload view: unloaded ' + removed + ' primitive(s), ' + total +
            ' feature(s) in view of ' + groups.reduce(function (c, g) { return c + g.features.length; }, 0));
        this._progressTotal = total;
        if (window.loadingProgress && window.loadingProgress.phase) {
            window.loadingProgress.phase('Reloading 3D models in this view');
        }
        if (window.loadingProgress && window.loadingProgress.total) {
            window.loadingProgress.total(total);
        }
        this.runPlaceSlices(visibleGroups);
        if (scene.requestRender) scene.requestRender();
        return removed;
    },

        // -----------------------------------------------------------------------
    // Lantern: gold outline glow around the models near the mouse cursor
    // -----------------------------------------------------------------------
    // Cesium 1.95 has no point light, and tinting Model.color (ColorBlendMode)
    // made some models vanish. The lantern only changes the model silhouette:
    // a gold outline whose width grows as the cursor gets closer. The model
    // surface itself is never touched, so models stay visible at all times
    // and come back exactly as they were when the lantern is off.
    lanternEnabled: false,
    lanternRadiusPx: 170,
    lanternGlowColor: [1.0, 0.76, 0.20],
    _lanternPointer: null,
    _lanternRaf: 0,
    _lanternLastPaint: 0,
    _lanternListenersInstalled: false,

    _lanternScene: function() {
        if (!window.ol3d || typeof window.ol3d.getCesiumScene !== 'function') return null;
        let scene = null;
        try { scene = window.ol3d.getCesiumScene(); } catch (e) { return null; }
        return scene || null;
    },

    _lanternSupported: function() {
        return !!(Cesium.Color && Cesium.SceneTransforms &&
            typeof Cesium.SceneTransforms.wgs84ToWindowCoordinates === 'function');
    },

    _installLanternListeners: function() {
        if (this._lanternListenersInstalled) return;
        this._lanternListenersInstalled = true;
        const self = this;
        const track = function (ev) {
            self._lanternPointer = { x: ev.clientX, y: ev.clientY };
        };
        window.addEventListener('pointermove', track, { passive: true });
        window.addEventListener('mousemove', track, { passive: true });
    },

    /** Reset any model colour settings an older lantern build may have left. */
    _resetLanternModelLook: function (model) {
        if (!model) return;
        try {
            if (model.silhouetteSize !== undefined) model.silhouetteSize = 0;
            if (Cesium.ColorBlendMode && Cesium.Color && Cesium.Color.WHITE) {
                if (model.colorBlendMode !== undefined) {
                    model.colorBlendMode = Cesium.ColorBlendMode.HIGHLIGHT;
                }
                if (model.color !== undefined) model.color = Cesium.Color.WHITE;
            }
        } catch (e) { /* model gone */ }
    },

    _paintLantern: function() {
        const scene = this._lanternScene();
        if (!scene || !scene.canvas || !this.loadedModels) return;
        if (!this._lanternSupported()) return;
        const pointer = this._lanternPointer;
        if (!pointer) return;
        const rect = scene.canvas.getBoundingClientRect ? scene.canvas.getBoundingClientRect()
            : { left: 0, top: 0 };
        const px = pointer.x - (rect.left || 0);
        const py = pointer.y - (rect.top || 0);
        const radius = this.lanternRadiusPx;
        const glowColor = this.lanternGlowColor;
        let changed = false;
        this.loadedModels.forEach(function (entry) {
            if (!entry || !entry.model || entry.kind === 'texture') return;
            if (entry.lon === undefined || entry.lat === undefined) return;
            let win = null;
            try {
                const pos = Cesium.Cartesian3.fromDegrees(entry.lon, entry.lat, entry.elevation || 0);
                win = Cesium.SceneTransforms.wgs84ToWindowCoordinates(scene, pos);
            } catch (e) { win = null; }
            let strength = 0;
            if (win && isFinite(win.x) && isFinite(win.y)) {
                const dx = win.x - px;
                const dy = win.y - py;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < radius) {
                    strength = Math.pow(1 - dist / radius, 1.1);
                }
            }
            // Outline width in pixels: 0 = no glow, up to 4 px at the cursor.
            const size = Math.round(strength * 4 * 2) / 2;
            if (entry._lanternSize === size) return;
            entry._lanternSize = size;
            try {
                if (size > 0) {
                    entry.model.silhouetteColor = new Cesium.Color(
                        glowColor[0], glowColor[1], glowColor[2], 1.0);
                    entry.model.silhouetteSize = size;
                } else {
                    entry.model.silhouetteSize = 0;
                }
                changed = true;
            } catch (e) { /* model gone */ }
        }, this);
        if (changed && scene.requestRender) scene.requestRender();
    },

    _lanternLoop: function() {
        this._lanternRaf = 0;
        if (!this.lanternEnabled) return;
        const now = Date.now();
        if (now - this._lanternLastPaint >= 60) {
            this._lanternLastPaint = now;
            this._paintLantern();
        }
        this._lanternRaf = window.requestAnimationFrame
            ? window.requestAnimationFrame(() => this._lanternLoop())
            : 0;
    },

    setLanternEnabled: function(enabled) {
        const on = enabled !== false;
        if (on === this.lanternEnabled) return this.lanternEnabled;
        this.lanternEnabled = on;
        if (on) {
            this._installLanternListeners();
            if (!this._lanternRaf) this._lanternLoop();
        } else {
            if (this._lanternRaf && window.cancelAnimationFrame) {
                window.cancelAnimationFrame(this._lanternRaf);
            }
            this._lanternRaf = 0;
            // Turn off the glow and restore normal model colours.
            if (this.loadedModels) {
                this.loadedModels.forEach(function (entry) {
                    if (!entry || !entry.model) return;
                    entry._lanternSize = 0;
                    this._resetLanternModelLook(entry.model);
                }, this);
            }
            const scene = this._lanternScene();
            if (scene && scene.requestRender) scene.requestRender();
        }
        return this.lanternEnabled;
    },

    isLanternEnabled: function() {
        return !!this.lanternEnabled;
    },

    /**
     * Check if a position is visible in the current camera view (viewport culling)
     */
    isPositionVisible: function(lon, lat, cesiumScene) {
        if (!cesiumScene || !cesiumScene.camera) return false;

        const camera = cesiumScene.camera;
        const position = Cesium.Cartesian3.fromDegrees(lon, lat,
            sampleGroundElevation(lon, lat));
        const frustum = camera.frustum;

        // Check if position is in camera frustum
        return frustum.computeCullingVolume(camera.position, camera.direction, camera.up).computeVisibility(new Cesium.BoundingSphere(position, 10)) !== Cesium.Intersect.OUTSIDE;
    },

    /**
     * Calculate distance from camera to position
     */
    getDistanceFromCamera: function(lon, lat, cesiumScene) {
        if (!cesiumScene || !cesiumScene.camera) return Infinity;

        const camera = cesiumScene.camera;
        const cameraPosition = camera.positionCartographic;
        const position = Cesium.Cartographic.fromDegrees(lon, lat,
            sampleGroundElevation(lon, lat));

        return Cesium.Cartesian3.distance(
            Cesium.Cartographic.toCartesian(cameraPosition),
            Cesium.Cartographic.toCartesian(position)
        );
    },

    /**
     * Get appropriate LOD level based on distance
     */
    getLODLevel: function(distance) {
        if (distance <= memoryConfig.lodDistances.high) return 'high';
        if (distance <= memoryConfig.lodDistances.medium) return 'medium';
        if (distance <= memoryConfig.lodDistances.low) return 'low';
        return 'none'; // Too far, don't load
    },

    // -----------------------------------------------------------------------
    // Live primitive accounting
    // -----------------------------------------------------------------------
    // Every primitive this renderer creates is reachable from loadedModels, so
    // it can be counted and — this is the part that was missing — DESTROYED.
    // Before this, area-texture GroundPrimitives were added straight to
    // scene.primitives with no record anywhere (addAreaTexture returned
    // nothing), which meant no cleanup path could ever reach them and the
    // "placed N models" console line did not even count them.

    /** Adjust the census. `previousKind` of null means "nothing was there". */
    _trackLive: function(previousKind, newKind) {
        if (previousKind) this.liveByKind[previousKind] = Math.max(0, this.liveByKind[previousKind] - 1);
        if (newKind) this.liveByKind[newKind] = (this.liveByKind[newKind] || 0) + 1;
        this.liveTotal = this.liveByKind.model + this.liveByKind.repetition + this.liveByKind.texture;
        publishPrimitiveCensus(this.liveTotal);
    },

    /** Record a live primitive under `key`. Replaces any entry already there. */
    trackEntry: function(key, entry) {
        const previous = this.loadedModels.get(key);
        if (!entry.visibilityCategory) entry.visibilityCategory = modelVisibilityCategory(key, entry);
        if (window.modelVisibility && typeof window.modelVisibility.getEntryGroup === 'function') {
            entry.visibilityGroup = window.modelVisibility.getEntryGroup(key, entry);
        }
        // Let the Object info popup show model / repetition details on click.
        const entryInfo = {
            key: String(key),
            kind: entry.kind || 'model',
            modelUrl: entry.modelUrl || '',
            orderGroup: entry.orderGroup || ''
        };
        const pickedItems = entry.kind === 'texture'
            ? (Array.isArray(entry.primitives) ? entry.primitives : [entry.primitives])
            : [entry.model];
        pickedItems.forEach(function (item) {
            if (item) item._olEntryInfo = entryInfo;
        });
        this._trackLive(previous ? (previous.kind || 'model') : null, entry.kind || 'model');
        this.loadedModels.set(key, entry);
        this.setUndergroundEntryVisibility(entry, isUndergroundViewEnabled());
        this.setActiveLevelEntryVisibility(entry, window.indoor && window.indoor.isEnabled()
            ? window.indoor.getActiveLevel() : null);
        // A primitive created after the last nudge pass would otherwise sit at
        // the un-nudged spot until the camera moved again.
        this.applyRenderOrderToEntry(entry);
        return entry;
    },

    setUndergroundEntryVisibility: function(entry, undergroundVisible) {
        this.activeUndergroundView = !!undergroundVisible;
        this.setActiveLevelEntryVisibility(entry, this.activeIndoorLevel);
    },

    setUndergroundVisibility: function(undergroundVisible) {
        if (!this.loadedModels) return;
        this.activeUndergroundView = !!undergroundVisible;
        this.loadedModels.forEach(function(entry) {
            this.setActiveLevelEntryVisibility(entry, this.activeIndoorLevel);
        }, this);
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene()
            : null;
        if (scene && scene.requestRender) scene.requestRender();
    },

    setActiveLevelEntryVisibility: function(entry, activeLevel) {
        if (!entry || !entry.feature || typeof entry.feature.get !== 'function') return;
        this.activeIndoorLevel = activeLevel;
        const feature = entry.feature;
        const underground = isUndergroundFeature(feature);
        const undergroundVisible = this.activeUndergroundView || isUndergroundViewEnabled();
        const locationMode = normalizeLocationMode(this.activeLocation);
        let visible;
        if (this.activeOsmLayer !== null) {
            visible = getOsmLayer(feature) === this.activeOsmLayer;
        } else if (!locationMode) {
            visible = underground === undergroundVisible;
        } else {
            visible = true;
        }
        if (visible && locationMode) {
            visible = featureMatchesLocation(feature, locationMode);
        }
        if (isEntryCategoryHidden(entry) || isEntryHidden(entry)) visible = false;
        if (activeLevel !== null && activeLevel !== undefined && activeLevel !== '') {
            // Only what the tags put on this floor stays visible. A model
            // with no level information at all is surface scenery: before,
            // the filter only ran for features that already had level tags,
            // so one untagged sign stayed inside every storey of its
            // building no matter which level was selected.
            visible = visible && featureMatchesIndoorLevel(feature, activeLevel) === true;
        }
        const items = entry.kind === 'texture'
            ? (Array.isArray(entry.primitives) ? entry.primitives : [entry.primitives])
            : [entry.model];
        items.forEach(item => {
            if (item) item.show = visible;
        });
        // The rooms of the viewed level rise to it; the model must rise with
        // them, or a door repeated on two levels sits one storey too low.
        if (visible) seatEntryOnIndoorLevel(entry, activeLevel);
    },

    /**
     * Show only the POI signs and house-number plaques that belong to the
     * floor being viewed.
     *
     * Signs are plain billboards in their own data source, so the model
     * filter above never reached them: they were placed at sign height and
     * stayed there for every level of the building. In a floor view that
     * reads as the same plaque sitting inside all the storeys at once.
     * The 3D nav panel switch is still respected — an entity is only shown
     * when the switch is on AND its feature is on the active floor.
     *
     * @param {String|Number|null} activeLevel
     */
    setActiveLevelSignVisibility: function(activeLevel) {
        const signsShown = this._signsVisible !== false;
        // Read once: the loops below run plain callbacks, where `this` is not
        // the renderer. `this._session3dId` in them read `window._session3dId`
        // (undefined), so every house-number plaque was skipped and stayed
        // visible for the whole session whatever the switch said.
        const sessionId = this._session3dId;
        const apply = function(entity, feature, lonLat, ownScale) {
            if (!entity || !entity.billboard) return;
            const onLevel = featureMatchesIndoorLevel(feature, activeLevel) === true;
            const shown = signsShown && onLevel;
            // Hide with `scale`, never with `show`: see signScaleFor().
            try {
                entity.billboard.show = true;
                entity.billboard.scale = shown ? signScaleFor(ownScale, entity) : 0;
            } catch (e) { /* scene already gone */ }
            // Buildings register their min_level/max_level when the indoor
            // visuals are built, which happens after the first placement
            // sweep: re-seat the plaque now that its floor is known, so a
            // level-3 sign is drawn at level 3 instead of at pavement
            // height (where it used to sit inside the first floor slab).
            if (shown && lonLat) {
                try {
                    entity.position = Cesium.Cartesian3.fromDegrees(
                        lonLat[0], lonLat[1], poiSignHeightMeters(feature, lonLat));
                } catch (e) { /* scene already gone */ }
            }
        };

        if (this._poiSigns) {
            this._poiSigns.forEach(function(entry, feature) {
                if (!entry || entry.sessionId !== sessionId) return;
                apply(entry.entity, feature, entry.lonLat, entry.scale);
            });
        }
        if (this._houseNumberIndex) {
            this._houseNumberIndex.forEach(function(bucket) {
                (bucket || []).forEach(function(placed) {
                    if (!placed || placed.sessionId !== sessionId) return;
                    apply(placed.entity, placed.feature, null, placed.scale);
                });
            });
        }
    },

    setActiveLevelVisibility: function(activeLevel) {
        this.activeIndoorLevel = activeLevel;
        // Signs live outside loadedModels, so they are filtered even when
        // no model was ever placed.
        this.setActiveLevelSignVisibility(activeLevel);
        if (!this.loadedModels) return;
        this.loadedModels.forEach(function(entry) {
            this.setActiveLevelEntryVisibility(entry, activeLevel);
        }, this);
        this.setActiveLevelSignVisibility(activeLevel);
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene()
            : null;
        if (scene && scene.requestRender) scene.requestRender();
    },

    /** Show or hide primitives by category (3D nav panel model list). */
    applySourceVisibility: function() {
        if (this.loadedModels) {
            this.loadedModels.forEach(function(entry) {
                this.setActiveLevelEntryVisibility(entry, this.activeIndoorLevel);
            }, this);
        }
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene()
            : null;
        if (scene && scene.requestRender) scene.requestRender();
    },

    getAvailableOsmLayers: function() {
        const values = new Set();
        const layers = window.map && window.map.getLayers
            ? this.getAllMapLayers(window.map.getLayers().getArray())
            : [];
        layers.forEach(function(layer) {
            const source = layer.getSource && layer.getSource();
            if (!source || typeof source.getFeatures !== 'function') return;
            source.getFeatures().forEach(function(feature) {
                values.add(getOsmLayer(feature));
            });
        });
        if (this.loadedModels) {
            this.loadedModels.forEach(function(entry) {
                if (entry && entry.feature) values.add(getOsmLayer(entry.feature));
            });
        }
        if (this.activeOsmLayer !== null) values.add(this.activeOsmLayer);
        if (!values.size) values.add('0');
        return Array.from(values).sort(function(a, b) {
            const an = Number(a), bn = Number(b);
            if (isFinite(an) && isFinite(bn)) return an - bn;
            if (isFinite(an)) return -1;
            if (isFinite(bn)) return 1;
            return a.localeCompare(b);
        });
    },

    setActiveOsmLayer: function(layer) {
        this.activeOsmLayer = layer === undefined || layer === null || String(layer) === ''
            ? null : normalizeOsmLayer(layer);
        this.setLayerFilterTerrainVisible(this.activeOsmLayer === null);
        if (this.loadedModels) {
            this.loadedModels.forEach(function(entry) {
                this.setActiveLevelEntryVisibility(entry, this.activeIndoorLevel);
            }, this);
        }
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene()
            : null;
        if (scene && scene.requestRender) scene.requestRender();
        return this.activeOsmLayer;
    },

    /**
     * Filter loaded models by vertical location (3D nav panel selector).
     * null / 'all' = no location filter (default: underground view gate).
     * 'underground' / 'overground' / 'overhead' = only that location plus
     * features with no location or layer tag (wildcard *).
     */
    setActiveLocation: function(location) {
        this.activeLocation = normalizeLocationMode(location);
        if (this.loadedModels) {
            this.loadedModels.forEach(function(entry) {
                this.setActiveLevelEntryVisibility(entry, this.activeIndoorLevel);
            }, this);
        }
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene()
            : null;
        this._applyLocationGlobeTranslucency(scene);
        if (scene && scene.requestRender) scene.requestRender();
        return this.activeLocation;
    },

    /**
     * In the Underground location view the ground turns translucent, so the
     * models placed below the terrain (location=underground, heightOffset -1)
     * can be seen. Other location views restore the opaque ground.
     */
    _applyLocationGlobeTranslucency: function(scene) {
        if (!scene) {
            scene = window.ol3d && window.ol3d.getCesiumScene
                ? window.ol3d.getCesiumScene() : null;
        }
        if (!scene || !scene.globe || !scene.globe.translucency) return;
        try {
            const translucency = scene.globe.translucency;
            if (normalizeLocationMode(this.activeLocation) === 'underground') {
                if (!this._locationTranslucencySaved) {
                    this._locationTranslucencySaved = {
                        enabled: translucency.enabled,
                        frontFaceAlpha: translucency.frontFaceAlpha
                    };
                }
                translucency.enabled = true;
                translucency.frontFaceAlpha = 0.45;
            } else if (this._locationTranslucencySaved) {
                const indoorUnderground = isUndergroundViewEnabled() ||
                    !!(window.indoor && typeof window.indoor.isEnabled === 'function' &&
                        window.indoor.isEnabled() &&
                        typeof window.indoor.getActiveLevel === 'function' &&
                        (function (level) {
                            const n = parseOsNumber(level);
                            return isFinite(n) && n < 0;
                        })(window.indoor.getActiveLevel()));
                translucency.enabled = indoorUnderground
                    ? true : this._locationTranslucencySaved.enabled;
                if (!indoorUnderground) {
                    translucency.frontFaceAlpha = this._locationTranslucencySaved.frontFaceAlpha;
                }
                this._locationTranslucencySaved = null;
            }
        } catch (e) { /* older Cesium without globe translucency */ }
    },

    getActiveLocation: function() {
        return normalizeLocationMode(this.activeLocation);
    },

    setLayerFilterTerrainVisible: function(visible) {
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene()
            : null;
        if (!scene) return;

        if (!visible) {
            if (this._layerFilterTerrainScene !== scene) {
                this._layerFilterTerrainScene = scene;
                this._layerFilterTerrainProvider = scene.terrainProvider;
                this._layerFilterFlatProvider = new Cesium.EllipsoidTerrainProvider();
            }
            if (scene.terrainProvider !== this._layerFilterFlatProvider) {
                scene.terrainProvider = this._layerFilterFlatProvider;
            }
        } else if (this._layerFilterTerrainScene === scene) {
            scene.terrainProvider = this._layerFilterTerrainProvider;
            this._layerFilterTerrainScene = null;
            this._layerFilterTerrainProvider = null;
            this._layerFilterFlatProvider = null;
        } else {
            this._layerFilterTerrainScene = null;
            this._layerFilterTerrainProvider = null;
            this._layerFilterFlatProvider = null;
        }
        if (scene.requestRender) scene.requestRender();
    },

    /**
     * Change a model's horizontal rotation without reloading its glb.
     *
     * Used by the 3DMR rotation handle. The feature property is updated even
     * when the primitive has not been placed yet (it may be far away or still
     * loading), so the next renderer pass picks the new orientation up.
     *
     * @returns {boolean} true when a live primitive was updated as well
     */
    setFeatureRotation: function(feature, rotation, cesiumScene) {
        if (!feature || typeof feature.set !== 'function') return false;
        const normalized = Array.isArray(rotation)
            ? rotation.slice(0, 3).map(function (value) { return Number(value) || 0; })
            : [0, 0, 0];
        feature.set('modelRotation', normalized);

        const key = getFeatureKey(feature);
        const entry = key && this.loadedModels ? this.loadedModels.get(key) : null;
        if (!entry || !entry.model || entry.kind !== 'model') {
            // Point image tiles live in plainResults as draped polygons.
            const plain = this.plainResults ? this.plainResults.get(feature) : null;
            const entity = plain && Array.isArray(plain.entities) ? plain.entities[0] : null;
            if (!plain || !plain.pointImage || !entity || !entity.polygon) return false;
            const tile = plain.pointImage;
            entity.polygon.hierarchy = new Cesium.PolygonHierarchy(
                pointImageRingPositions(tile.center, tile.widthMeters, tile.heightMeters, normalized[1])
            );
            const scene = cesiumScene || (window.ol3d && window.ol3d.getCesiumScene
                ? window.ol3d.getCesiumScene() : null);
            if (scene && scene.requestRender) scene.requestRender();
            return true;
        }

        try {
            const matrix = entry.model.modelMatrix;
            if (!matrix) return false;
            const translation = Cesium.Matrix4.getTranslation(matrix, new Cesium.Cartesian3());
            let base = Cesium.Transforms.eastNorthUpToFixedFrame(translation);
            if (!entry.isTunnel && !entry.isBridge && !entry.isUnderBridge &&
                window.mapterhornTerrain && window.mapterhornTerrain.applySlopeTilt) {
                try {
                    base = window.mapterhornTerrain.applySlopeTilt(base, entry.lon, entry.lat);
                } catch (e) { /* no DEM tile yet */ }
            }
            entry.model.modelMatrix = applyFeatureRotationToMatrix(base, normalized);
            const scene = cesiumScene || (window.ol3d && window.ol3d.getCesiumScene
                ? window.ol3d.getCesiumScene() : null);
            if (scene && scene.requestRender) scene.requestRender();
            return true;
        } catch (e) {
            return false;
        }
    },

    /**
     * Change a placed model's vertical offset without reloading its glb.
     * The translation is the only part of the matrix that moves; rotation and
     * slope tilt stay untouched.
     *
     * @returns {boolean} true when a live primitive was updated as well
     */
    setFeatureHeightOffset: function(feature, offset, cesiumScene) {
        if (!feature || typeof feature.set !== 'function') return false;
        const next = Number(offset);
        if (!isFinite(next)) return false;
        const previous = Number(feature.get('modelHeightOffset')) || 0;
        feature.set('modelHeightOffset', next);

        const key = getFeatureKey(feature);
        const entry = key && this.loadedModels ? this.loadedModels.get(key) : null;
        if (!entry || !entry.model || entry.kind !== 'model') return false;

        try {
            const matrix = entry.model.modelMatrix;
            if (!matrix || entry.lon === undefined || entry.lat === undefined) return false;
            const oldOffset = entry.heightOffset !== undefined && entry.heightOffset !== null
                ? Number(entry.heightOffset) : previous;
            const oldHeight = Cesium.Cartographic.fromCartesian(
                Cesium.Matrix4.getTranslation(matrix, new Cesium.Cartesian3())).height;
            if (!isFinite(oldHeight)) return false;

            const updated = Cesium.Matrix4.clone(matrix);
            Cesium.Matrix4.setTranslation(
                updated,
                Cesium.Cartesian3.fromDegrees(entry.lon, entry.lat, oldHeight + (next - oldOffset)),
                updated
            );
            entry.model.modelMatrix = updated;
            entry.heightOffset = next;
            const scene = cesiumScene || (window.ol3d && window.ol3d.getCesiumScene
                ? window.ol3d.getCesiumScene() : null);
            if (scene && scene.requestRender) scene.requestRender();
            return true;
        } catch (e) {
            return false;
        }
    },

    /** Stop counting `key` and forget it. Does NOT destroy the primitive. */
    untrackEntry: function(key) {
        const entry = this.loadedModels.get(key);
        if (!entry) return null;
        this._trackLive(entry.kind || 'model', null);
        this.loadedModels.delete(key);
        return entry;
    },

    /** Forget everything without destroying (the scene is already gone). */
    resetLive: function() {
        this.loadedModels.clear();
        this.liveByKind = { model: 0, repetition: 0, texture: 0 };
        this.liveTotal = 0;
        publishPrimitiveCensus(0);
        if (window.modelVisibility && typeof window.modelVisibility.resetGroups === 'function') {
            window.modelVisibility.resetGroups();
        }
    },

    /** Rebuild the census from loadedModels. Defensive: catches any drift. */
    recountLive: function() {
        this.liveByKind = { model: 0, repetition: 0, texture: 0 };
        this.loadedModels.forEach(function(entry) {
            const kind = entry.kind || 'model';
            this.liveByKind[kind] = (this.liveByKind[kind] || 0) + 1;
        }, this);
        this.liveTotal = this.liveByKind.model + this.liveByKind.repetition + this.liveByKind.texture;
        publishPrimitiveCensus(this.liveTotal);
        return this.liveTotal;
    },

    // -----------------------------------------------------------------------
    // Releasing memory
    // -----------------------------------------------------------------------
    /** Forget a pooled primitive so it is not handed out again. */
    dropFromPool: function(modelUrl, modelInstance) {
        const pool = this.modelPool.get(modelUrl);
        if (!pool) return;
        const i = pool.findIndex(item => item.model === modelInstance);
        if (i > -1) pool.splice(i, 1);
    },

    /**
     * Destroy the primitive behind an entry and stop counting it.
     *
     * `unloadDistance` had zero readers before, so nothing placed was ever
     * released: on a 7MB file with 197km of ways, every primitive built during
     * the session stayed in scene.primitives for the life of the scene.
     */
    unloadEntry: function(key, cesiumScene) {
        const entry = this.loadedModels.get(key);
        if (!entry) return false;

        // An entry from an older 3D session points at a primitive that died
        // with the old scene. Just stop counting it.
        if (entry.sessionId !== undefined && entry.sessionId !== this._session3dId) {
            this.untrackEntry(key);
            return true;
        }

        const scene = entry.scene || cesiumScene ||
            (window.ol3d && window.ol3d.getCesiumScene ? window.ol3d.getCesiumScene() : null);

        try {
            if (entry.kind === 'texture') {
                const list = Array.isArray(entry.primitives) ? entry.primitives
                    : (entry.primitives ? [entry.primitives] : []);
                for (let i = 0; i < list.length; i++) {
                    const p = list[i];
                    if (p && p.polygon && entry.entityCollection) {
                        entry.entityCollection.remove(p);
                    } else if (scene && scene.primitives && p && !isPrimitiveDestroyed(p)) {
                        scene.primitives.remove(p);
                    }
                }
                // createAreaEntity() early-returns on this property, so it has
                // to be cleared or the area can never be built again.
                if (entry.feature && typeof entry.feature.set === 'function') {
                    entry.feature.set('areaEntity', undefined);
                }
                // Drop the generated data URL / canvas reference with the entry.
                entry.primitives = null;
            } else if (entry.model) {
                // Pooled base models: leaving them in the pool keeps the GPU
                // memory, so remove them from BOTH the pool and the scene.
                // Cesium caches the parsed glTF by url, so re-placing later is
                // cheap rather than a re-download.
                this.dropFromPool(entry.modelUrl, entry.model);
                if (scene && scene.primitives && !isPrimitiveDestroyed(entry.model)) {
                    scene.primitives.remove(entry.model);
                }
            }
        } catch (e) {
            // Already destroyed / scene gone. Still stop counting it.
        }

        this.untrackEntry(key);
        return true;
    },

    /** Cheap planar distance in metres; avoids per-entry Cesium maths. */
    _roughDistance: function(entry, camLon, camLat, camHeight) {
        const dy = (entry.lat - camLat) * 110540;
        const dx = (entry.lon - camLon) * 111320 * Math.cos(camLat * Math.PI / 180);
        const dh = (entry.elevation || 0) - camHeight;
        return Math.sqrt(dx * dx + dy * dy + dh * dh);
    },

    /**
     * Destroy every tracked primitive beyond unloadDistance.
     * Called from the throttled camera hook.
     */
    unloadDistantModels: function(cesiumScene) {
        if (!cesiumScene || !cesiumScene.camera) return 0;
        const carto = cesiumScene.camera.positionCartographic;
        if (!carto) return 0;
        const camLon = Cesium.Math.toDegrees(carto.longitude);
        const camLat = Cesium.Math.toDegrees(carto.latitude);
        const camHeight = carto.height;

        const stale = [];
        this.loadedModels.forEach(function(entry, key) {
            if (entry.lon === undefined || entry.lat === undefined) return;
            // 3DMR is an explicitly enabled, capped (100 models) layer. Its
            // models must not be dropped by the generic camera range cleanup:
            // the camera flight into 3D can put a model outside unloadDistance
            // after it has rendered, and it then vanishes without a way to
            // place it again until the layer is refreshed. The layer itself
            // releases models when they leave its search results or are
            // disabled.
            if (entry.feature && entry.feature.get && entry.feature.get('3dmr:id')) return;
            if (this._roughDistance(entry, camLon, camLat, camHeight) > memoryConfig.unloadDistance) {
                stale.push(key);
            }
        }, this);

        for (let i = 0; i < stale.length; i++) this.unloadEntry(stale[i], cesiumScene);
        return stale.length;
    },

    /**
     * Enforce the hard primitive budget, farthest first.
     *
     * Only entries that are ALREADY outside unloadDistance are eligible. If
     * everything still on screen is within it, there is nothing safe to drop,
     * ensureBudget() returns false and the caller places nothing — the budget
     * is respected even when that means fewer models than ideal.
     *
     * Because eviction only touches what is beyond unloadDistance and placement
     * only accepts what is within loadDistance * placementRangeFactor, the two ranges never
     * overlap, so an evicted primitive is not immediately re-created.
     */
    ensureBudget: function(cesiumScene) {
        // Every placement path calls this, so it is the one place that can
        // install the draw-order hook without repeating the call six times.
        this.ensureRenderOrderHook(cesiumScene);
        if (this.liveTotal < memoryConfig.maxLivePrimitives) return true;
        this.evictFarthest(cesiumScene);
        return this.liveTotal < memoryConfig.maxLivePrimitives;
    },

    evictFarthest: function(cesiumScene) {
        if (!cesiumScene || !cesiumScene.camera) return 0;
        const carto = cesiumScene.camera.positionCartographic;
        if (!carto) return 0;
        const camLon = Cesium.Math.toDegrees(carto.longitude);
        const camLat = Cesium.Math.toDegrees(carto.latitude);
        const camHeight = carto.height;

        const eligible = [];
        this.loadedModels.forEach(function(entry, key) {
            if (entry.lon === undefined || entry.lat === undefined) return;
            // See unloadDistantModels: a user-enabled 3DMR layer stays resident
            // across camera moves; only a 3DMR refresh or disabling the layer
            // releases it.
            if (entry.feature && entry.feature.get && entry.feature.get('3dmr:id')) return;
            const d = this._roughDistance(entry, camLon, camLat, camHeight);
            if (d > memoryConfig.unloadDistance) eligible.push([d, key]);
        }, this);
        if (!eligible.length) return 0;

        eligible.sort(function(a, b) { return b[0] - a[0]; });   // farthest first
        const target = Math.floor(memoryConfig.maxLivePrimitives * memoryConfig.evictToRatio);
        let removed = 0;
        for (let i = 0; i < eligible.length && this.liveTotal > target; i++) {
            this.unloadEntry(eligible[i][1], cesiumScene);
            removed++;
        }
        if (removed > 0) {
            // Counted so the report can say whether the ceiling is being hit
            // regularly or only on the first sweep.
            this.evictions = (this.evictions || 0) + 1;
            this._lastEvicted = removed;
        }
        return removed;
    },

    // -----------------------------------------------------------------------
    // Camera-driven streaming
    // -----------------------------------------------------------------------
    // Placements are range-gated, but without this nothing ever REMOVED one, so
    // the peak was the whole file rather than the view. The hook is throttled
    // because camera.changed fires on every mouse pixel.

    hookCameraStreaming: function() {
        if (this._cameraStreamingHooked) return;
        if (!window.ol3d || !window.ol3d.getCesiumScene) return;
        let scene = null;
        try { scene = window.ol3d.getCesiumScene(); } catch (e) { return; }
        if (!scene || !scene.camera || !scene.camera.changed) return;

        const self = this;
        scene.camera.changed.addEventListener(function() { self.requestStreamingUpdate(); });
        this._cameraStreamingHooked = true;
    },

    requestStreamingUpdate: function() {
        if (this._streamPending) return;
        const now = Date.now();
        const wait = memoryConfig.cameraUpdateThrottle - (now - (this._lastStreamAt || 0));
        if (wait > 0) {
            const self = this;
            this._streamPending = setTimeout(function() {
                self._streamPending = null;
                self.streamingUpdate();
            }, wait);
            return;
        }
        this._lastStreamAt = now;
        this.streamingUpdate();
    },

    streamingUpdate: function() {
        if (this._streaming) return;
        if (!window.ol3d || !window.ol3d.getCesiumScene) return;
        let scene = null;
        try { scene = window.ol3d.getCesiumScene(); } catch (e) { return; }
        if (!scene) return;

        this._streaming = true;
        try {
            const removed = this.unloadDistantModels(scene);
            // Only re-sweep if something actually went away; a camera nudge
            // inside the loaded area must not trigger a full walk.
            if (removed > 0) this.addAllModels();
        } catch (error) {
            console.error('🎯 streaming update failed:', error);
        } finally {
            this._streaming = false;
        }
    },

    evictions: 0,                    // how often the ceiling has forced a sacrifice

    /** One line of truth about what is currently resident. */
    memoryReport: function() {
        let text = this.liveTotal + ' live primitive(s): models ' + this.liveByKind.model +
            ', repetitions ' + this.liveByKind.repetition + ', area textures ' + this.liveByKind.texture +
            ' (budget ' + memoryConfig.maxLivePrimitives +
            ', range ' + Math.round(memoryConfig.loadDistance * memoryConfig.placementRangeFactor) + 'm' +
            ', unload ' + memoryConfig.unloadDistance + 'm)';
        // If the ceiling ever actually bites, say so and say how often. A budget
        // that silently refuses placements reads as "the data ends here".
        if (this.evictions > 0) {
            text += ' — at budget ' + this.evictions + ' time(s), last freed ' + this._lastEvicted + ' farthest';
        }
        return text;
    },

    /**
     * Raise or lower the live-primitive ceiling while the app is running.
     *
     * @param {number} value  new ceiling, in primitives
     * @returns {number} the ceiling now in force
     */
    setBudget: function(value) {
        const next = parseInt(value, 10);
        if (!isFinite(next) || next < 0) {
            console.warn('🎯 setBudget: expected a non-negative number, got ' + value);
            return memoryConfig.maxLivePrimitives;
        }
        memoryConfig.maxLivePrimitives = next;
        if (primitiveBudget) primitiveBudget.configure({ budgetCount: next });
        console.log('🎯 budget now ' + next + ' primitive(s) — was ' + this.liveTotal + ' live');
        // Deliberately does NOT kick off a sweep.
        //
        // addAllModels() opens a new 3D session whenever the scene object is
        // not the one it saw last time, and opening a session calls resetLive()
        // — which forgets every tracked primitive. If the scene identity ever
        // differs from the last sweep (ol-cesium handing back a fresh wrapper),
        // calling a sweep from here would silently stop tracking every live
        // primitive while leaving them all in the scene: the exact leak this
        // whole mechanism exists to prevent.
        //
        // The next camera move, or the +4.5s retry, picks up the new ceiling.
        return next;
    },
    
    // -----------------------------------------------------------------------
    // Draw order against buildings, line and area repetitions
    // (DEFAULT_RENDER_ORDER, top of file)
    // -----------------------------------------------------------------------
    _renderOrderScene: null,
    _renderOrderRemove: null,
    _renderOrderApplied: null,   // per group: the nudge already baked into the matrices

    /**
     * Change a group's draw order while the app is running.
     *
     *   modelRenderer.setRenderOrder({ pointModels: 0.8 })
     *
     * Values are metres of nudge toward the camera (0 switches the group off).
     * Takes effect on the next rendered frame - no reload, no re-placement.
     *
     * @param {Object} overrides  partial map of group name → metres
     * @returns {Object} the live config object (also window.renderOrderConfig)
     */
    setRenderOrder: function(overrides) {
        if (!overrides || typeof overrides !== 'object') return renderOrderConfig;
        RENDER_ORDER_GROUPS.forEach(function(group) {
            if (!(group in overrides)) return;
            const metres = Number(overrides[group]);
            if (!isFinite(metres) || metres < 0) {
                console.warn('🎯 setRenderOrder: ' + group +
                    ' expects metres >= 0, got ' + overrides[group]);
                return;
            }
            renderOrderConfig[group] = metres;
        });
        return renderOrderConfig;
    },

    /** Start nudging placed primitives on every frame (idempotent per scene). */
    ensureRenderOrderHook: function(cesiumScene) {
        if (!cesiumScene || cesiumScene === this._renderOrderScene || !cesiumScene.preUpdate) return;
        if (this._renderOrderRemove) {
            try { this._renderOrderRemove(); } catch (e) { /* previous scene gone */ }
        }
        this._renderOrderScene = cesiumScene;
        this._renderOrderApplied = null;
        const self = this;
        this._renderOrderRemove = cesiumScene.preUpdate.addEventListener(function() {
            self.applyRenderOrder(cesiumScene);
        });
    },

    /**
     * Move every participating primitive to its group's current nudge.
     *
     * Deltas, not absolutes: a Cesium mesh keeps its position only in its
     * modelMatrix, so whatever is already baked in has to be subtracted before
     * the new value goes in - otherwise a moving camera would drag every model
     * away by the whole offset again on every frame. A delta of zero (camera
     * still, config untouched) costs one comparison and nothing else.
     */
    applyRenderOrder: function(cesiumScene) {
        const camera = cesiumScene && cesiumScene.camera;
        if (!camera || !camera.directionWC || !this.loadedModels) return;

        const scratch = renderOrderScratchState();
        const towardCamera = horizontalTowardCamera(camera, scratch.direction);
        if (!towardCamera) return;

        const applied = this._renderOrderApplied || {};
        let moving = false;
        RENDER_ORDER_GROUPS.forEach(function(group) {
            const target = scratch.targets[group];
            const metres = renderOrderMetres(group);
            if (metres === 0) {
                Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, target);
            } else {
                Cesium.Cartesian3.multiplyByScalar(towardCamera, metres, target);
            }
            const delta = scratch.deltas[group];
            const previous = applied[group];
            if (previous) {
                Cesium.Cartesian3.subtract(target, previous, delta);
            } else {
                Cesium.Cartesian3.clone(target, delta);
            }
            if (Cesium.Cartesian3.magnitudeSquared(delta) > 1e-8) moving = true;
        });
        if (!moving) return;

        this.loadedModels.forEach(function(entry) {
            const delta = scratch.deltas[entry.orderGroup];
            if (!delta) return;
            // Groups that did not move are left untouched: only the ones whose
            // metres changed pay for the matrix rewrite.
            if (delta.x === 0 && delta.y === 0 && delta.z === 0) return;
            nudgeModelMatrix(entry.model, delta);
        });

        const next = {};
        RENDER_ORDER_GROUPS.forEach(function(group) {
            next[group] = Cesium.Cartesian3.clone(scratch.targets[group], new Cesium.Cartesian3());
        });
        this._renderOrderApplied = next;
        if (cesiumScene.requestRender) cesiumScene.requestRender();
    },

    /**
     * Bake the group's current nudge into a primitive placed AFTER the last
     * applyRenderOrder() pass - otherwise it would stay at the un-nudged spot
     * until the camera moved again.
     */
    applyRenderOrderToEntry: function(entry) {
        if (!entry || !entry.orderGroup || !this._renderOrderApplied) return;
        nudgeModelMatrix(entry.model, this._renderOrderApplied[entry.orderGroup]);
    },

    // -----------------------------------------------------------------------
    // Pre-load panel reporting + sliced placement
    // -----------------------------------------------------------------------
    // The per-feature work below (placeFeature) is exactly what it always was.
    // The only difference is WHEN it runs: instead of one blocking loop that
    // freezes the page (and freezes the progress bar with it), the walk is done
    // in slices of a few dozen features, handing control back to the browser
    // between them so the panel really repaints at 10%, 25%, 60%… and the map
    // stays usable while a big query is built.
    _progressTotal: 0,
    _progressDone: 0,
    _placing: false,             // a pass is in flight
    _pendingSweep: false,        // addAllModels() was called again while it ran

    /**
     * Features placed before the browser is given a turn. Small enough that the
     * bar moves visibly, large enough that the per-slice hand-off costs
     * nothing measurable.
     */
    placeSliceSize: 40,

    /**
     * Flatten the layer tree into the list of things to place. Same walk as
     * before (groups recurse, leaf layers contribute their features) — it just
     * collects instead of placing, so the total is known before any work.
     */
    collectPlaceGroups: function(layers, cesiumScene, out) {
        const self = this;
        (layers || []).forEach(function(layer) {
            if (!layer) return;
            // A group: descend, whatever its type.
            if (typeof layer.getLayers === 'function') {
                self.collectPlaceGroups(layer.getLayers().getArray(), cesiumScene, out);
                return;
            }
            if (!layer.getSource || typeof layer.getSource !== 'function') return;
            let features = null;
            try {
                const source = layer.getSource();
                if (source && source.getFeaturesCollection) {
                    const collection = source.getFeaturesCollection();
                    if (collection && collection.getArray) {
                        features = collection.getArray();
                    }
                }
                if (!features && source && source.getFeatures) {
                    features = source.getFeatures();
                }
            } catch (e) {
                // Layer source access failed. Log instead of swallowing: an
                // empty catch here hid the failure of every model in the layer.
                console.error(`🎯 Could not read layer "${layer.get && layer.get('title') || 'unnamed'}" features:`, e);
                return;
            }
            if (!features) return;
            if (debugConfig.enabled) console.log(`🎯 Found ${features.length} features in layer`);
            if (features.length) out.push({ features: features, layer: layer, cesiumScene: cesiumScene });
        });
        return out;
    },

    /**
     * Run the placement in slices. Each slice is the original feature body; the
     * hand-off between slices is what lets the browser paint the progress bar
     * and keep answering clicks.
     */
    runPlaceSlices: function(groups) {
        const self = this;
        const total = groups.reduce(function(count, group) { return count + group.features.length; }, 0);
        let index = 0;
        let groupIndex = 0;
        let featureIndex = 0;
        this._placing = true;

        function slice() {
            const started = index;
            const deadline = (window.progressive && window.progressive.nowMs
                ? window.progressive.nowMs() : Date.now()) + 8;
            let processed = 0;
            while (index < total && processed < self.placeSliceSize &&
                (window.progressive && window.progressive.nowMs
                    ? window.progressive.nowMs() : Date.now()) < deadline) {
                const group = groups[groupIndex];
                const feature = group.features[featureIndex];
                try {
                    // Isolate every feature. addPlainResult / the repetition
                    // helpers are NOT wrapped individually, so a single throw
                    // would abort the whole sweep and silently cost the rest of
                    // the layer its models.
                    self.placeFeature(feature, featureIndex, group.cesiumScene, group.layer);
                } catch (featureError) {
                    console.error(`🎯 Feature ${featureIndex} in layer "${group.layer.get('title') || 'unnamed'}" failed, skipping:`, featureError);
                }
                index++;
                featureIndex++;
                processed++;
                if (featureIndex >= group.features.length) {
                    groupIndex++;
                    featureIndex = 0;
                }
            }
            self._progressDone = index;
            if (window.loadingProgress && window.loadingProgress.step) {
                window.loadingProgress.step(index - started, index, total);
            }

            if (index < total) {
                setTimeout(slice, 0);          // let the browser breathe
                return;
            }
            self._placing = false;
            // Reconcile the census against the map once per pass. Incremental
            // counting cannot drift as long as everything goes through
            // trackEntry/untrackEntry; this makes that self-checking rather than
            // merely true, and it is where the memory line gets its number.
            self.recountLive();
            self._progressSummary();
            // A query that arrived while this pass was running gets its own
            // sweep now; it is idempotent, so it only places what is missing.
            if (self._pendingSweep) {
                self._pendingSweep = false;
                self.addAllModels();
            } else if (self._pendingReloadView) {
                self._pendingReloadView = false;
                self.reloadCurrentView();
            }
        }

        if (total === 0) { this._placing = false; this.recountLive(); this._progressSummary(); return; }
        slice();
    },

    _progressSummary: function() {
        const live = this.loadedModels ? this.loadedModels.size : 0;
        if (window.loadingProgress) {
            if (window.loadingProgress.summary) window.loadingProgress.summary(live);
        }
        console.log('🎯 placed ' + live + ' model(s) for ' + this._progressTotal + ' feature(s)');
        // Second line, and the only one that was truthful: `live` above counts
        // map entries, which never included the area-texture GroundPrimitives
        // (nothing tracked them) and was compared against a budget that never
        // fired. Not gated on debugConfig on purpose — the whole point of a
        // memory ceiling is being able to see it without turning on logging.
        console.log('🎯   ' + this.memoryReport());
        this._progressTotal = 0;
        this._progressDone = 0;
        window.dispatchEvent(new CustomEvent('osm3d:modelsPlaced', { detail: { placed: live } }));
    },

    /** Start a sweep over one layer (kept as the module's entry point). */
    addModelsFromLayer: function(layer, cesiumScene) {
        const groups = this.collectPlaceGroups([layer], cesiumScene, []);
        this._progressTotal = groups.reduce(function(count, group) { return count + group.features.length; }, 0);
        if (window.loadingProgress && window.loadingProgress.total) {
            window.loadingProgress.total(this._progressTotal);
        }
        this.runPlaceSlices(groups);
    },

    /**
     * Place everything that belongs to one feature: its model, its repetitions,
     * its area texture, or a draped marker when it has none of those.
     * This is the original per-feature body of the layer loop, unchanged.
     */
    placeFeature: function(feature, fidx, cesiumScene, layer) {
        const model = getFeatureModelOptions(feature);
        const hasRepetitions = feature.get('repetition_0');
        const hasAreaTextureRepetition = feature.get('repetition_0_type') === 'polygon_texture';
        const geometry = feature.getGeometry();
        const hasLineRepetitions = !!hasRepetitions && geometry && geometry.getType &&
            (geometry.getType() === 'LineString' || geometry.getType() === 'MultiLineString');

        // Address plaques belong on every point that carries addr:housenumber,
        // even when the point already has a model (entrance/garage doors do).
        // This is deliberately outside the model/marker branches below, which
        // used to be the only place a house number was ever drawn.
        if (geometry && geometry.getType && geometry.getType() === 'Point') {
            try { this.addHouseNumberLabel(feature, cesiumScene, layer); }
            catch (e) { console.error('🏠 House-number label failed, skipping:', e); }
        }

        // Colored POI signs (amenity/tourism/leisure/shop/office/highway),
        // independent of whether the feature also has a 3D model. Roads and
        // paths are lines, so they are offered too: describe() only accepts
        // named or ref-bearing highway features.
        if (geometry && geometry.getType &&
            (geometry.getType() === 'Point' || geometry.getType() === 'Polygon' ||
             geometry.getType() === 'MultiPolygon' || geometry.getType() === 'LineString' ||
             geometry.getType() === 'MultiLineString')) {
            try { this.addPoiSign(feature, cesiumScene, layer); }
            catch (e) { console.error('🏷️ POI sign failed, skipping:', e); }
        }

        if (geometry && geometry.getType && (geometry.getType() === 'Polygon' || geometry.getType() === 'MultiPolygon')) {
            const hasImageModel = model && model.uri && /\.(jpg|jpeg|png|gif|bmp|tiff|tif)$/i.test(model.uri);
            if (hasImageModel && !hasAreaTextureRepetition) {
                if (debugConfig.enabled) console.log(`🎯 Feature ${fidx} has area texture: ${model.uri}`);
                this.addAreaTextureForFeature(feature, model, fidx, cesiumScene);
            } else {
                if (model && typeof model === 'object' && model.uri && !hasImageModel && !hasAreaTextureRepetition) {
                    this.addModelForFeature(feature, fidx, cesiumScene, layer);
                }
                this.addRepetitionModels(feature, cesiumScene);
                // Neither model nor texture: drape the outline on the terrain
                // instead of letting ol-cesium draw it at sea level.
                if (!model && !hasAreaTextureRepetition) this.addPlainResult(feature, fidx, cesiumScene, layer);
            }
        } else {
            if (model && typeof model === 'object' && model.uri &&
                !hasAreaTextureRepetition && !hasLineRepetitions) {
                this.addModelForFeature(feature, fidx, cesiumScene, layer);
            }
            this.addRepetitionModels(feature, cesiumScene);
            // No model for this result: draw it as a marker/line that follows
            // the ground (see addPlainResult).
            if (!model && !hasAreaTextureRepetition) this.addPlainResult(feature, fidx, cesiumScene, layer);
        }
    },

    // Add individual model for a feature
    addModelForFeature: function(feature, fidx, cesiumScene, layer) {
        const geometry = feature.getGeometry();
        if (!geometry) return;

        // Get proper coordinates for positioning
        let lonLat;
        const geometryType = geometry.getType();

        if (geometryType === 'Point') {
            // For point features, use the point coordinates
            lonLat = ol.proj.toLonLat(geometry.getCoordinates());
        } else if (geometryType === 'LineString') {
            // For line features, use the midpoint
            const coordinates = geometry.getCoordinates();
            const midIndex = Math.floor(coordinates.length / 2);
            lonLat = ol.proj.toLonLat(coordinates[midIndex]);
        } else if (geometryType === 'Polygon') {
            // For polygon features, use the centroid
            const extent = geometry.getExtent();
            const center = ol.extent.getCenter(extent);
            lonLat = ol.proj.toLonLat(center);
        } else {
            // Fallback to extent center for other geometry types
            const extent = geometry.getExtent();
            const center = ol.extent.getCenter(extent);
            lonLat = ol.proj.toLonLat(center);
        }

        // Memory management: Check if model should be loaded
        const distance = this.getDistanceFromCamera(lonLat[0], lonLat[1], cesiumScene);
        const isVisible = this.isPositionVisible(lonLat[0], lonLat[1], cesiumScene);
        const lodLevel = this.getLODLevel(distance);

        // Skip if too far or not visible - but be less aggressive with LOD
        // Same gate as every other primitive kind. This line carried its own hardcoded
        // `* 1.5` while repetitions and area textures used
        // memoryConfig.placementRangeFactor, so base models stopped being placed
        // 1.25km before the rest of the scene did — an invisible seam where a
        // lamp post vanished but the kerb beside it stayed.
        const loadDistance = memoryConfig.loadDistance * memoryConfig.placementRangeFactor;
        if (distance > loadDistance && !isVisible) {
            return;
        }

        // Create a stable feature ID that doesn't change between calls.
        // Cached on the feature, so every sweep — and every repetition — agrees
        // on the same key (see getFeatureKey).
        const featureId = getFeatureKey(feature) || ('feature_' + fidx);

        // Hard memory budget. This guard used to read
        // `this.totalModelsAdded >= memoryConfig.maxTotalModels`, and
        // totalModelsAdded was never incremented by anything, so it never fired.
        if (!this.ensureBudget(cesiumScene)) return;

        // Debug logging
        if (debugConfig.enabled) {
            console.log(`🎯 Processing feature ${fidx} with ID: ${featureId}`);
            console.log(`🎯 Already loaded: ${this.loadedModels.has(featureId)}`);
            console.log(`🎯 Total loaded models: ${this.loadedModels.size}`);
        }

        // Skip if already loaded in THIS 3D session. The map is cleared when 3D
        // mode ends (primitives are destroyed with the scene) so re-entering 3D
        // rebuilds everything — persistent entries pointed at dead primitives.
        const tracked = this.loadedModels.get(featureId);
        if (tracked && tracked.sessionId === this._session3dId) {
            if (debugConfig.enabled) console.log(`🎯 Skipping already loaded feature: ${featureId}`);
            return;
        }

        // Use model pooling instead of creating new instances
        const model = getFeatureModelOptions(feature);
        if (!model || !model.uri) {
            if (debugConfig.enabled) console.log(`🎯 Feature ${fidx} has no valid model URI, skipping`);
            return;
        }
        
        const modelUrl = model.uri;
        
        // Image models (.jpg/.png) cannot be loaded with Cesium.Model.fromGltf.
        // Draw them as a ground tile centred on the feature instead.
        const isImageFile = modelUrl && (modelUrl.toLowerCase().endsWith('.png') || modelUrl.toLowerCase().endsWith('.jpg') || modelUrl.toLowerCase().endsWith('.jpeg'));
        if (isImageFile) {
            this.addPointImageModel(feature, lonLat, model, fidx, cesiumScene, layer);
            return;
        }
        
        const pooledModel = this.getModelFromPool(modelUrl, cesiumScene);
        
        // If pooledModel is null (image file), skip processing
        if (!pooledModel) {
            return;
        }
        
        // Create model matrix for positioning BEFORE setting on model
        const heightOffset = feature.get('modelHeightOffset') || 0.0;
        // Indoor models sit ON their floor. A door tagged `level=2` must stand
        // two storeys up, not on the pavement: without this lift every indoor
        // point model (doors, windows, POIs) was placed on the ground while
        // the rooms around it rose with their levels. The base uses the same
        // building and min_level convention indoor.js uses for the slabs.
        const levelLift = indoorLevelLiftMeters(feature, lonLat);
        // A model taller than the room it stands in is shrunk to the room
        // height, so it stays inside that storey (see indoorStoreyFitScale).
        const indoorScale = indoorStoreyFitScale(feature, modelUrl);

        // Bridge / layer awareness:
        // - Bridge ways: keep their models at one sampled terrain height so
        //   they do not undulate along the way.
        // - Ordinary ways follow the DEM; true underpasses use a blended
        //   bridge clearance, shared with nearby ancillary features.
        const isTunnel = isTunnelFeature(feature);
        const isBridge = !isTunnel && isBridgeFeature(feature);
        const bridgeAbove = (isBridge || isTunnel) ? null : findBridgeAboveFeature(feature, lonLat);
        const underBridge = bridgeAbove
            ? getUnderBridgeSurface(feature, bridgeAbove, lonLat)
            : null;
        if (isFlatGroundMode() && underBridge) return;

        let terrainElevation;
        if (isTunnel) {
            terrainElevation = getTunnelElevation();
        } else if (isBridge) {
            terrainElevation = getBridgeReferenceHeight(feature, lonLat);
        } else if (underBridge) {
            terrainElevation = underBridge.height;
        } else {
            // Non-bridge way: sample DEM at this position (ground level).
            // Prime the DEM tile before sampling.
            if (window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
                try { window.mapterhornTerrain.warmUp(lonLat[0], lonLat[1]); } catch (e) { /* no DEM yet */ }
            }
            terrainElevation = sampleGroundElevation(lonLat[0], lonLat[1]);
        }
        
        const totalHeight = heightOffset + levelLift + terrainElevation;
        let modelMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(
            Cesium.Cartesian3.fromDegrees(lonLat[0], lonLat[1], totalHeight)
        );
        
        // Tilt the model to follow the terrain slope so it stands correctly
        // inclined on mountains (MapTerhorn DEM surface normal)
        if (!isTunnel && !isBridge && !underBridge && window.mapterhornTerrain && window.mapterhornTerrain.applySlopeTilt) {
            try {
                modelMatrix = window.mapterhornTerrain.applySlopeTilt(modelMatrix, lonLat[0], lonLat[1]);
            } catch (e) { /* no DEM data yet */ }
        }
        
        if (debugConfig.enabled && terrainElevation > 0) {
            console.log(`🎯 Model positioned at terrain elevation: ${terrainElevation.toFixed(1)}m + offset: ${heightOffset.toFixed(1)}m = ${totalHeight.toFixed(1)}m`);
        }
        
        // Apply model rotation if specified
        const modelRotation = feature.get('modelRotation');
        modelMatrix = applyFeatureRotationToMatrix(modelMatrix, modelRotation);
        if (debugConfig.enabled && modelRotation && Array.isArray(modelRotation) && modelRotation.length >= 3) {
            console.log(`🎯 Applied rotation to model: [${modelRotation.map(r => (r * 180 / Math.PI).toFixed(2) + '°').join(', ')}]`);
        }
        
        // IMPORTANT: no distance-based scaling. Shrinking far models made them
        // inconsistent with identical models placed near the camera and with
        // real-world sizes on terrain; real size must stay constant.
        
        // Update pooled model with ALL properties at once to prevent flashing
        pooledModel.model.modelMatrix = modelMatrix;
        pooledModel.model.scale = (model.scale || 1.0) * indoorScale;
        // Keep the sampled height explicit. Cesium's ground clamp can snap a
        // way beneath a bridge onto the bridge surface.
        pooledModel.model.heightReference = Cesium.HeightReference.NONE;
        pooledModel.model.show = true; // Ensure it's visible
        // Object inspector support: a Cesium.Model has no entity properties, so
        // keep the OL feature here too. Pooled models are reassigned to a new
        // feature on every placement, so this always reflects the visible model.
        pooledModel.model._olFeature = feature;

        // Track loaded model for the current 3D session only
        this.trackEntry(featureId, {
            kind: 'model',
            model: pooledModel.model,
            feature: feature,
            // Which draw-order group this primitive belongs to; see
            // DEFAULT_RENDER_ORDER at the top of this file.
            orderGroup: pointModelRenderOrderGroup(feature),
            sessionId: this._session3dId,
            // Recorded explicitly: the re-seat hook must not depend on the
            // feature property still being readable at re-seat time.
            heightOffset: heightOffset,
            isBridge: isBridge,
            isUnderBridge: !!underBridge,
            underBridgeKey: underBridge && underBridge.bridgeKey,
            bridgeFeature: underBridge && underBridge.bridge,
            surfacePosition: underBridge && underBridge.position,
            lon: lonLat[0],
            lat: lonLat[1],
            elevation: terrainElevation,
            isTunnel: isTunnel,
            distance: distance,
            lodLevel: lodLevel,
            modelUrl: modelUrl,
            lastUpdate: Date.now() // Track when it was last updated
        });

        if (debugConfig.enabled) console.log(`🎯 Added memory-managed GLTF model at:`, lonLat, `(LOD: ${lodLevel}, Distance: ${Math.round(distance)}m)`);

        // Listen for loading
        pooledModel.model.readyPromise.then(function(model) {
            if (debugConfig.enabled) console.log(`🎯 Memory-managed GLTF Model ${fidx} loaded successfully:`, model);
        }).catch(function(error) {
            // Model loading error silently handled
        });

        // NOTE: repetition models are NOT added here. addModelsFromLayer()
        // already calls addRepetitionModels() for every feature (both the
        // polygon and the non-polygon branch), and calling it a second time
        // from here added every repeated model twice — the residual duplicates
        // seen along roads (bus stops, benches, fences) after the base model
        // itself had been de-duplicated. Repetition primitives are not tracked
        // in loadedModels, so the per-session dedupe never covered them.
    },

    // Add repetition models for a feature
    addRepetitionModels: function(feature, cesiumScene) {
        // Check if this is a fence feature
        const hasFenceRepetitions = feature.get('fence_repetition_0');
        
        const isRepetition = feature.get('isRepetition');
        const hasRepetitions = feature.get('repetition_0'); // Check if this feature has repetition models
        
        if (isRepetition || hasRepetitions || hasFenceRepetitions) {
            // Determine repetition type for logging
            let repType = 'unknown';
            if (isRepetition) {
                repType = 'kerb';
            } else if (feature.get('fence_repetition_0')) {
                repType = 'fence';
            } else {
                repType = 'highway/footway';
            }
            
            if (debugConfig.enabled && debugConfig.logRepetitionModels) console.log(`Processing repetition models for ${repType} feature`);
            
            if (isRepetition) {
                // Kerb repetition: model data is stored directly on the feature
                const modelData = getFeatureModelOptions(feature);
                if (modelData && modelData.uri && modelData.position) {
                    try {
                        this.addRepetitionModel(feature, 0, modelData, cesiumScene);
                    } catch (error) {
                        // Kerb repetition model error silently handled
                    }
                } else {
                    if (debugConfig.enabled) console.warn('Kerb repetition feature missing model data');
                }
            } else {
                // Highway/Footway/Fence repetition: find all repetition models on this feature
                let repIndex = 0;
                let loggedCount = 0;
                while (true) {
                    // Check for fence repetitions first, then regular repetitions
                    const fenceRepModel = feature.get(`fence_repetition_${repIndex}`);
                    const repModel = fenceRepModel || feature.get(`repetition_${repIndex}`);
                    if (!repModel) break;
                    
                    try {
                        this.addRepetitionModel(feature, repIndex, repModel, cesiumScene);
                        repIndex++;
                    } catch (error) {
                        // Repetition model error silently handled
                        repIndex++;
                    }
                }
            }
        }
    },

    // Add individual repetition model
    addRepetitionModel: function(feature, repIndex, repModel, cesiumScene) {
        // Stable key for this (feature, repetition) pair. It used to be
        // `'rep_' + repIndex + '_' + this._repSeq` with a MONOTONIC counter, so
        // the key was different on every sweep and no sweep could ever dedupe.
        // With addAllModels() called from six places plus a guaranteed +4.5s
        // retry, each pass rebuilt every repetition primitive and stacked a
        // second copy on top of the first — doubling the scene each time.
        const featureKey = getFeatureKey(feature);
        const textureKey = featureKey ? 'reptex_' + featureKey + '_' + repIndex : null;

        // Check if this is a polygon texture instead of individual model instances
        const repType = feature.get(`repetition_${repIndex}_type`);
        if (repType === 'polygon_texture') {
            const polygonCoordinates = feature.get(`repetition_${repIndex}_polygonCoordinates`);
            const polygonHoles = feature.get(`repetition_${repIndex}_polygonHoles`) || [];
            const spacing = feature.get(`repetition_${repIndex}_spacing`);
            const imageUri = repModel.uri;

            if (polygonCoordinates && imageUri) {
                // Already built this one: the old key made every sweep add
                // another copy of the same canvas.
                if (textureKey) {
                    const built = this.loadedModels.get(textureKey);
                    if (built && built.sessionId === this._session3dId) return;
                }

                // Same range gate as every other primitive; repeated image
                // textures still allocate a GPU primitive.
                const centre = areaCentroidLonLat(polygonCoordinates);
                if (centre) {
                    const texDistance = this.getDistanceFromCamera(centre[0], centre[1], cesiumScene);
                    const texVisible = this.isPositionVisible(centre[0], centre[1], cesiumScene);
                    if (texDistance > memoryConfig.loadDistance * memoryConfig.placementRangeFactor && !texVisible) return;
                }
                if (!this.ensureBudget(cesiumScene)) return;
                let flatSurfaceHeight = null;
                let flatSurfacePosition = null;
                let surfaceHeightOffset = 0;
                let underBridgeKey = null;
                let underBridgeFeature = null;
                let bridgeAbove = null;
                if (isTunnelFeature(feature)) {
                    flatSurfaceHeight = getTunnelElevation();
                } else if (isBridgeFeature(feature) && centre) {
                    if (window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
                        try { window.mapterhornTerrain.warmUp(centre[0], centre[1]); } catch (e) { /* no DEM yet */ }
                    }
                    flatSurfaceHeight = getBridgeReferenceHeight(feature, centre);
                    flatSurfacePosition = feature.get('bridgeRefPosition');
                } else if (centre) {
                    bridgeAbove = findBridgeAboveFeature(feature, centre);
                    if (bridgeAbove) {
                        underBridgeFeature = findUnderBridgeWayFeature(feature, bridgeAbove, centre) || feature;
                        const underBridge = getUnderBridgeSurface(underBridgeFeature, bridgeAbove, centre);
                        surfaceHeightOffset = getFeatureHeightOffset(underBridgeFeature);
                        flatSurfaceHeight = underBridge.height + surfaceHeightOffset;
                        flatSurfacePosition = underBridge.position;
                        underBridgeKey = underBridge.bridgeKey;
                    }
                }
                if (isFlatGroundMode() && underBridgeKey !== null) return;

                // Area repetitions store polygon coordinates and their bearing
                // in WGS84 when generated. Preserve that bearing instead of
                // transforming the already-geographic coordinates a second time.
                const textureRotation = Number.isFinite(repModel.rotation)
                    ? repModel.rotation
                    : this.calculateTextureRotation(
                        polygonCoordinates,
                        imageUri,
                        feature.getProperties ? feature.getProperties() : {}
                    );
                if (modelRendererTexLog()) console.log(`🖼️ Using stored repetition rotation ${repIndex}: ${(textureRotation * 180 / Math.PI).toFixed(1)}° ${imageUri}`);
                
                if (debugConfig.enabled) console.log(`🖼️ Adding polygon texture for ${repIndex} with ${polygonCoordinates.length} coordinates and rotation: ${(textureRotation * 180 / Math.PI).toFixed(1)}°`);
                const created = this.addAreaTexture(
                    {
                        outer: polygonCoordinates,
                        holes: polygonHoles
                    },
                    imageUri,
                    {
                        spacing: spacing,
                        textureRepeatCount: repModel.textureRepeatCount,
                        rotation: textureRotation,
                        textureRotationOffsetDegrees: repModel.textureRotationOffsetDegrees,
                        scale: repModel.scale,
                        renderOrder: repModel.renderOrder,
                        bridgeSurfaceHeight: isTunnelFeature(feature) ? null : flatSurfaceHeight,
                        fixedSurfaceHeight: isTunnelFeature(feature) ? getTunnelElevation() : null,
                        undergroundFeature: feature,
                        bridgeFeature: (!isTunnelFeature(feature) && isBridgeFeature(feature)) ? feature : bridgeAbove,
                        underBridgeFeature: underBridgeFeature,
                        underBridgeKey: underBridgeKey,
                        surfaceHeightOffset: surfaceHeightOffset,
                        underBridgeSurfaceHeightOffset: surfaceHeightOffset
                    },
                    cesiumScene
                );
                if (debugConfig.enabled) console.log(`🖼️ polygon_texture rep ${repIndex} model=${imageUri} textureRepeatCount=${repModel?.textureRepeatCount}`);
                // addAreaTexture used to return nothing, so these primitives
                // were unreachable: nothing could count them, destroy them, or
                // notice a second sweep had made another one.
                const usesOrderedGroundTexture = Number.isFinite(repModel.renderOrder) &&
                    !isTunnelFeature(feature) &&
                    !Number.isFinite(flatSurfaceHeight);
                const textureDataSource = usesOrderedGroundTexture && window.areaTextureManager
                    ? window.areaTextureManager.getDataSource()
                    : null;
                if (textureKey) {
                    this.trackEntry(textureKey, {
                        kind: 'texture',
                        primitives: created,
                        entityCollection: textureDataSource ? textureDataSource.entities : null,
                        feature: feature,
                        modelUrl: imageUri,
                        isTunnel: isTunnelFeature(feature),
                        surfaceFeature: underBridgeFeature,
                        bridgeFeature: underBridgeFeature && bridgeAbove,
                        sessionId: this._session3dId,
                        bridgeSurfaceHeight: isTunnelFeature(feature) ? null : flatSurfaceHeight,
                        isUnderBridge: underBridgeKey !== null,
                        underBridgeKey: underBridgeKey,
                        surfaceHeightOffset: surfaceHeightOffset,
                        surfacePosition: flatSurfacePosition,
                        lon: centre ? centre[0] : undefined,
                        lat: centre ? centre[1] : undefined,
                        elevation: 0,
                        distance: 0,
                        lodLevel: 'texture',
                        lastUpdate: Date.now()
                    });
                }
                return;
            }
        }

        // Budget check, before any expensive placement work.
        if (!this.ensureBudget(cesiumScene)) return;

        // Original individual model logic continues below
        // Use the stored position from repetition generation
        const repPosition = repModel.position || 
                           feature.get(`fence_repetition_${repIndex}_position`) || 
                           feature.get(`repetition_${repIndex}_position`);
        if (!repPosition) {
            if (debugConfig.enabled) console.warn(`No position found for repetition model ${repIndex}`);
            return;
        }
        
        // The repPosition is already in lon/lat format (from line_repetition.js)
        // No need to convert again
        const repLonLat = repPosition;

        // Distance gate.
        //
        // This gate — and the `const repScene = ...` that used to follow it —
        // were swallowed into the end of this comment by a bad edit:
        //
        //     // lamps — that were never unloaded. Base models already had this gate.const repScene = ...
        //
        // so the code compiled, the comment described a check that did not
        // exist, and repetitions were placed at ANY distance from the camera.
        // Base models were range-gated; repetitions were not. On pedrola.geojson
        // that is 197km of ways at 20-50cm spacing, so the live primitive count
        // scaled with the FILE, not with the view.
        const repDistance = this.getDistanceFromCamera(repLonLat[0], repLonLat[1], cesiumScene);
        const repVisible = this.isPositionVisible(repLonLat[0], repLonLat[1], cesiumScene);
        if (repDistance > memoryConfig.loadDistance * memoryConfig.placementRangeFactor && !repVisible) {
            return;
        }

        const repKey = featureKey ? 'rep_' + featureKey + '_' + repIndex : null;
        if (repKey) {
            const built = this.loadedModels.get(repKey);
            if (built && built.sessionId === this._session3dId) return;
        }

        if (debugConfig.enabled) console.log(`🚶 Repetition model ${repIndex} using stored position: [${repPosition[0].toFixed(6)}, ${repPosition[1].toFixed(6)}] (already lon/lat)`);
        
        // Check if model is an image file (PNG/JPG)
        const modelUri = repModel.uri;
        const isRepImageFile = modelUri && (modelUri.toLowerCase().endsWith('.png') || modelUri.toLowerCase().endsWith('.jpg') || modelUri.toLowerCase().endsWith('.jpeg'));
        
        if (isRepImageFile) {
            // Handle image files using billboards
            if (debugConfig.enabled) console.log(`🚶 Loading image file as billboard: ${modelUri}`);
            this.addImageBillboard(repLonLat, modelUri, repModel, cesiumScene);
            return;
        }
        
        // Keep bridges level; ordinary repetitions follow the DEM and only
        // true underpasses receive bridge clearance.
        const repIsTunnel = isTunnelFeature(feature);
        const repIsBridge = !repIsTunnel && isBridgeFeature(feature);
        const bridgeAbove = (repIsBridge || repIsTunnel) ? null : findBridgeAboveFeature(feature, repLonLat);
        const underBridge = bridgeAbove
            ? getUnderBridgeSurface(feature, bridgeAbove, repLonLat)
            : null;
        if (isFlatGroundMode() && underBridge) return;

        // Create model matrix for repetition model - GROUND LEVEL (like footway)
        let repHeightOffset = feature.get(`fence_repetition_${repIndex}_heightOffset`) ||
                              feature.get(`repetition_${repIndex}_heightOffset`) || 0;
        if (underBridge) {
            // Match the flat under-bridge texture surface; per-instance offsets
            // would create visible steps between the repeated models and road.
            repHeightOffset = getFeatureHeightOffset(feature);
        }

        // Prime the DEM tile before sampling (see addModelForFeature): without it
        // repetitions placed early in a session are built at elevation 0.
        if (!repIsTunnel && window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
            try { window.mapterhornTerrain.warmUp(repLonLat[0], repLonLat[1]); } catch (e) { /* no DEM yet */ }
        }

        // Get terrain elevation. For bridges: cache reference DEM height on
        // first repetition so the whole bridge stays FLAT at one elevation
        // (no undulation down mountains). Non-bridge ways sample per-position
        // (ground level) and must NOT climb up to meet the bridge.
        let repTerrainElevation;
        if (repIsTunnel) {
            repTerrainElevation = getTunnelElevation();
        } else if (repIsBridge) {
            repTerrainElevation = getBridgeReferenceHeight(feature, repLonLat);
        } else if (underBridge) {
            repTerrainElevation = underBridge.height;
        } else {
            if (window.mapterhornTerrain && window.mapterhornTerrain.warmUp) {
                try { window.mapterhornTerrain.warmUp(repLonLat[0], repLonLat[1]); } catch (e) { /* no DEM yet */ }
            }
            repTerrainElevation = sampleGroundElevation(repLonLat[0], repLonLat[1]);
        }
        
        const repTotalHeight = repHeightOffset + repTerrainElevation;
        let repModelMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(
            Cesium.Cartesian3.fromDegrees(repLonLat[0], repLonLat[1], repTotalHeight)
        );

        // Follow terrain slope so poles/fences stand perpendicular to the ground
        if (!repIsTunnel && !repIsBridge && !underBridge && window.mapterhornTerrain && window.mapterhornTerrain.applySlopeTilt) {
            try {
                repModelMatrix = window.mapterhornTerrain.applySlopeTilt(repModelMatrix, repLonLat[0], repLonLat[1]);
            } catch (e) { /* no DEM data yet */ }
        }
        
        if (debugConfig.enabled && repTerrainElevation > 0) {
            console.log(`🚶 Repetition model ${repIndex} positioned at terrain elevation: ${repTerrainElevation.toFixed(1)}m + offset: ${repHeightOffset.toFixed(1)}m = ${repTotalHeight.toFixed(1)}m`);
        }
        
        // Apply repetition model rotation
        let repModelRotation = null;
        
        // For kerb repetitions, rotation is stored as 'modelRotation'
        if (feature.get('isRepetition')) {
            repModelRotation = feature.get('modelRotation');
        } else {
            // Check for fence repetitions first, then highway/footway repetitions
            repModelRotation = feature.get(`fence_repetition_${repIndex}_rotation`) || 
                              feature.get(`repetition_${repIndex}_rotation`);
        }
        
        // Note: textureRotationOffsetDegrees is already baked into the rotation field
        // during applyAreaRepetitions/generateAreaRepetitions calculation of effectiveBearing.

        if (repModelRotation && Array.isArray(repModelRotation) && repModelRotation.length >= 3) {
            if (repModelRotation[1] !== 0) {
                const bearingRotation = Cesium.Matrix3.fromRotationZ(repModelRotation[1]);
                repModelMatrix = Cesium.Matrix4.multiplyByMatrix3(repModelMatrix, bearingRotation, new Cesium.Matrix4());
            }
            if (repModelRotation[0] !== 0) {
                const xRotation = Cesium.Matrix3.fromRotationX(repModelRotation[0]);
                repModelMatrix = Cesium.Matrix4.multiplyByMatrix3(repModelMatrix, xRotation, new Cesium.Matrix4());
            }
            if (repModelRotation[2] !== 0) {
                const zRotation = Cesium.Matrix3.fromRotationZ(repModelRotation[2]);
                repModelMatrix = Cesium.Matrix4.multiplyByMatrix3(repModelMatrix, zRotation, new Cesium.Matrix4());
            }
        }
        
        if (debugConfig.enabled) console.log(`🚶 Applied rotation to repetition model ${repIndex}: [${(repModelRotation || [0, 0, 0]).map(r => (r * 180 / Math.PI).toFixed(2) + '°').join(', ')}]`);
        
        if (debugConfig.enabled) console.log(`🚶 Repetition model url: ${repModel.uri}`);
        
        // Check if this is an image file - skip GLTF loading for images
        const isRepModelImageFile = repModel.uri && (repModel.uri.toLowerCase().endsWith('.png') || repModel.uri.toLowerCase().endsWith('.jpg') || repModel.uri.toLowerCase().endsWith('.jpeg'));
        if (isRepModelImageFile) {
            if (debugConfig.enabled) console.log(`🚶 Skipping GLTF loading for image file: ${repModel.uri}`);
            return;
        }
        
        const sceneToUse = cesiumScene || window.ol3d.getCesiumScene();
        const repCesiumModel = sceneToUse.primitives.add(Cesium.Model.fromGltf({
            url: repModel.uri,
            // Repetitions are the worst case for duplicate decoding: fences and
            // kerbs repeat the same glb dozens of times along one way.
            cacheKey: repModel.uri,
            modelMatrix: repModelMatrix,
            scale: repModel.scale || 1.0,
            show: true
        }));
        // Each repetition is its own primitive, so it can carry its own feature.
        repCesiumModel._olFeature = feature;
        this.trackModelReadiness(repCesiumModel, repModel.uri);
        
        // Keep the sampled height explicit. Ground-clamping can snap an
        // under-bridge way onto the bridge surface.
        repCesiumModel.heightReference = Cesium.HeightReference.NONE;

        // Track repetition models so the DEM re-seat hook can re-ground them
        // when terrain tiles refine AFTER placement (without this, kerbs,
        // fences and lamps placed before fine tiles arrived stayed floating).
        this._repSeq = (this._repSeq || 0) + 1;
        this.trackEntry(repKey || ('rep_' + repIndex + '_' + this._repSeq), {
            kind: 'repetition',
            model: repCesiumModel,
            scene: sceneToUse,
            feature: feature,
            // Area repetitions and line repetitions can be told apart by the
            // geometry they came from; they get their own draw order.
            orderGroup: repetitionRenderOrderGroup(feature),
            sessionId: this._session3dId,
            heightOffset: repHeightOffset,
            isBridge: repIsBridge,
            isUnderBridge: !!underBridge,
            underBridgeKey: underBridge && underBridge.bridgeKey,
            bridgeFeature: underBridge && underBridge.bridge,
            surfacePosition: underBridge && underBridge.position,
            lon: repLonLat[0],
            lat: repLonLat[1],
            elevation: repTerrainElevation,
            distance: repDistance,
            lodLevel: 'rep',
            modelUrl: repModel.uri,
            isTunnel: repIsTunnel,
            lastUpdate: Date.now()
        });
        
        if (debugConfig.enabled && debugConfig.logRepetitionModels) console.log(`🚶 Added repetition GLTF model ${repIndex} at ground position:`, repLonLat);
    },

    // Add area texture for polygon features
    addAreaTextureForFeature: function(feature, model, fidx, cesiumScene) {
        if (debugConfig.enabled) console.log(`🎨 Adding area texture for polygon feature ${fidx} with model: ${model.uri}`);

        const geometry = feature.getGeometry();
        if (!geometry || !geometry.getType || (geometry.getType() !== 'Polygon' && geometry.getType() !== 'MultiPolygon')) {
            if (debugConfig.enabled) console.warn(`🎨 Feature ${fidx} is not a polygon, skipping area texture`);
            return;
        }

        // Get feature properties and create tags object
        const properties = feature.getProperties();
        const tagsObj = {};

        // Extract OSM tags from properties
        Object.keys(properties).forEach(prop => {
            if (!['geometry', 'id', 'type', 'originalType', 'fixedGeometry', 'members', 'memberOf', 'member', 'membership', 'role', 'version', 'timestamp', 'changeset', 'user', 'uid', 'visible'].includes(prop)) {
                tagsObj[prop] = properties[prop];
            }
        });

        // Range gate and budget, BEFORE anything is built.
        //
        // This path had neither. The polygon_texture branch of
        // addRepetitionModel() gates on distance and calls ensureBudget();
        // this one went straight into createAreaEntity, so on a large file every
        // tagged polygon in the file got a canvas and a GroundPrimitive
        // regardless of where it was, and it could push the scene past the
        // budget no matter how many were already resident.
        const areaCentre = areaGeometryCentreLonLat(geometry);
        const isTunnel = isTunnelFeature(feature);
        const bridgeAbove = isTunnel || isBridgeFeature(feature) || !areaCentre
            ? null
            : findBridgeAboveFeature(feature, areaCentre);
        const underBridgeFeature = bridgeAbove
            ? (findUnderBridgeWayFeature(feature, bridgeAbove, areaCentre) || feature)
            : null;
        const underBridge = bridgeAbove
            ? getUnderBridgeSurface(underBridgeFeature, bridgeAbove, areaCentre)
            : null;
        if (isFlatGroundMode() && underBridge) return;
        const underBridgeHeightOffset = underBridge
            ? getFeatureHeightOffset(underBridgeFeature)
            : 0;
        if (areaCentre) {
            const areaDistance = this.getDistanceFromCamera(areaCentre[0], areaCentre[1], cesiumScene);
            const areaVisible = this.isPositionVisible(areaCentre[0], areaCentre[1], cesiumScene);
            if (areaDistance > memoryConfig.loadDistance * memoryConfig.placementRangeFactor && !areaVisible) return;
        }
        if (!this.ensureBudget(cesiumScene)) return;

        // Check if model URI is valid
        if (!model || !model.uri || model.uri.trim() === '') {
            console.warn(`🎨 Feature ${fidx} has invalid model URI, skipping area texture`);
            return;
        }

        // Check if area texture manager is available
        if (!window.areaTextureManager) {
            console.error(`🎨 Area texture manager not available for feature ${fidx}`);
            return;
        }

        if (debugConfig.enabled) {
            console.log(`🎨 Creating area entity for feature ${fidx} with texture: ${model.uri}`);
            console.log(`🎨 Feature tags:`, tagsObj);
            console.log(`🎨 Model config:`, model);
        }

        // Use the area texture manager to create the entity
        try {
            const textureModel = isTunnel
                ? Object.assign({}, model, {
                    fixedSurfaceHeight: getTunnelElevation(),
                    tunnelSurface: true
                })
                : (underBridge
                    ? Object.assign({}, model, {
                        underBridgeSurfaceHeight: underBridge.height + underBridgeHeightOffset,
                        underBridgeSurfacePosition: underBridge.position,
                        underBridgeBridgeKey: underBridge.bridgeKey,
                        underBridgeSurfaceHeightOffset: underBridgeHeightOffset,
                        underBridgeSurfaceFeature: underBridgeFeature
                    })
                    : model);
            const areaEntity = window.areaTextureManager.createAreaEntity(
                feature,
                model.uri, // This is the texture filename
                textureModel,
                tagsObj,
                properties
            );

            if (areaEntity) {
                if (debugConfig.enabled) console.log(`🎨 Successfully created area texture entity for feature ${fidx}`);
                // createAreaEntity() does its own "already has one" early-return,
                // so this cannot double-build; it just makes the texture
                // visible to the census and to the unload path.
                //
                // Deliberately NOT inside the surrounding try. If tracking threw,
                // that catch would swallow it and leave a GroundPrimitive in
                // the scene that nothing owns — the precise leak this tracking
                // exists to remove.
                const key = getFeatureKey(feature);
                if (key) {
                    const areaEntities = Array.isArray(areaEntity) ? areaEntity : [areaEntity];
                    const entityCollection = areaEntities.some(item => item && item.polygon)
                        ? window.areaTextureManager.getDataSource().entities
                        : null;
                    this.trackEntry('areatex_' + key, {
                        kind: 'texture',
                        primitives: areaEntity,
                        entityCollection: entityCollection,
                        feature: feature,
                        modelUrl: model.uri,
                        isTunnel: isTunnel,
                        surfaceFeature: underBridgeFeature,
                        bridgeFeature: underBridge && underBridge.bridge,
                        sessionId: this._session3dId,
                        bridgeSurfaceHeight: isBridgeFeature(feature)
                            ? feature.get('bridgeRefHeight')
                            : (underBridge
                                ? underBridge.height + underBridgeHeightOffset
                                : null),
                        isUnderBridge: !!underBridge,
                        underBridgeKey: underBridge && underBridge.bridgeKey,
                        surfaceHeightOffset: underBridgeHeightOffset,
                        surfacePosition: isBridgeFeature(feature)
                            ? (feature.get('bridgeRefPosition') || areaCentre)
                            : (underBridge ? underBridge.position : null),
                        lon: areaCentre ? areaCentre[0] : undefined,
                        lat: areaCentre ? areaCentre[1] : undefined,
                        elevation: 0,
                        distance: 0,
                        lodLevel: 'texture',
                        lastUpdate: Date.now()
                    });
                }
            } else {
                console.warn(`🎨 Failed to create area texture entity for feature ${fidx} - createAreaEntity returned null`);
            }
        } catch (error) {
            console.error(`🎨 Error creating area texture entity for feature ${fidx}:`, error);
        }
    },

    /**
     * Draw an image model (.jpg/.png) mapped to a point as a small ground
     * tile centred on the point. The short side of the image is `scale`
     * metres and the other side follows the image aspect ratio. The tile is
     * clamped to the terrain and turns by the feature's model rotation.
     */
    addPointImageModel: function(feature, lonLat, model, fidx, cesiumScene, layer) {
        if (!feature || !lonLat || !model || !model.uri) return;
        if (!this.plainResults) this.plainResults = new Map();
        const existing = this.plainResults.get(feature);
        if (existing && existing.sessionId === this._session3dId) return;

        const dataSource = this.getPlainDataSource(cesiumScene);
        if (!dataSource) return;

        const imageUrl = model.uri;
        const scaleMeters = Number.isFinite(model.scale) && model.scale > 0 ? model.scale : 1.0;
        const rotation = feature.get('modelRotation');
        const yaw = Array.isArray(rotation) && Number.isFinite(rotation[1]) ? rotation[1] : 0;
        const lon = lonLat[0];
        const lat = lonLat[1];
        const sessionId = this._session3dId;
        const self = this;

        // Reserve the slot BEFORE the image finishes loading. The dedupe check
        // above is synchronous, but the entry used to be written only in
        // img.onload. Two sweeps racing in that gap each saw "no entry yet"
        // and each spawned a tile — invisible while both shared the default
        // (north) yaw, then a rotated tile plus a stale north tile once the
        // rotation control updated only the newest one. The reservation is what
        // makes this idempotent across the async load.
        const slot = { entities: [], layer: layer, sessionId: sessionId, pointImage: null };
        self.plainResults.set(feature, slot);
        // If this image (or tile creation) fails, release the slot so a later
        // sweep may retry instead of being stuck on the placeholder forever.
        const releaseSlot = function() {
            if (self.plainResults && self.plainResults.get(feature) === slot) {
                self.plainResults.delete(feature);
            }
        };

        const img = new Image();
        img.onload = function() {
            if (self._session3dId !== sessionId) return;
            // The slot may have been released in the meantime (the layer was
            // cleared, or a 3D session ended). Adding the entity then would
            // strand it in the data source with no plainResults entry to
            // release it, so bail instead of re-adding.
            if (self.plainResults.get(feature) !== slot) return;
            const width = img.naturalWidth || img.width || 1;
            const height = img.naturalHeight || img.height || 1;
            const shortSide = Math.min(width, height);
            const tileWidth = scaleMeters * width / shortSide;
            const tileHeight = scaleMeters * height / shortSide;
            // Re-read the turn: the reservation above is what blocks a second
            // tile, so a rotation applied while this image was still loading
            // must not be dropped — `setFeatureRotation` wrote the property,
            // and the property is the source of truth the tile is built from.
            const liveRotation = feature.get ? feature.get('modelRotation') : null;
            const liveYaw = Array.isArray(liveRotation) && Number.isFinite(liveRotation[1])
                ? liveRotation[1] : yaw;
            const positions = pointImageRingPositions([lon, lat], tileWidth, tileHeight, liveYaw);
            let entity;
            try {
                entity = dataSource.entities.add({
                    id: self._nextPlainId(),
                    polygon: {
                        hierarchy: new Cesium.PolygonHierarchy(positions),
                        material: new Cesium.ImageMaterialProperty({
                            image: imageUrl,
                            repeat: new Cesium.Cartesian2(1, 1)
                        }),
                        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                        outline: false
                    }
                });
            } catch (e) {
                console.error('🖼️ Failed to create point image tile:', e);
                releaseSlot();
                return;
            }
            entity._olFeature = feature;
            slot.entities = [entity];
            slot.pointImage = {
                center: [lon, lat],
                widthMeters: tileWidth,
                heightMeters: tileHeight
            };
            if (cesiumScene && cesiumScene.requestRender) cesiumScene.requestRender();
        };
        img.onerror = function() {
            if (self._session3dId !== sessionId) return;
            console.warn('🖼️ Point image failed to load: ' + imageUrl);
            releaseSlot();
        };
        img.src = imageUrl;
    },

    // Add image billboard for PNG/JPG files
    addImageBillboard: function(position, imageUri, repModel, cesiumScene) {
        if (debugConfig.enabled) {
            console.warn('🖼️ addImageBillboard is deprecated; use addAreaTexture for polygon coverage');
        }
    },

    // Add textured polygon for area coverage
    addAreaTexture: function(polygonData, imageUri, repModel, cesiumScene) {
        // Returns the area texture primitives it created, so the caller can
        // record them. It used to return nothing at all, which is why nothing
        // in this file could ever count, evict or destroy an area texture.
        const created = [];
        const polygonCoordinates = Array.isArray(polygonData) ? polygonData : polygonData.outer;
        const polygonHoles = Array.isArray(polygonData) ? [] : (polygonData.holes || []);
        if (debugConfig.enabled) console.log(`🖼️ addAreaTexture called with ${polygonCoordinates.length} outer coordinates and ${polygonHoles.length} hole(s), texture: ${imageUri}`);
        
        // Scale debug removed

        const sceneToUse = cesiumScene || window.ol3d.getCesiumScene();

        // Convert polygon coordinates to Cartesian3 WITHOUT explicit heights:
        // the polygon is ground-clamped (see entity below), so Cesium drapes it
        // over the rendered terrain (MapTerhorn DEM) and the base imagery
        // exactly — no step edges, no z-fighting, always aligned with ways on
        // slopes. (Per-vertex heights were tried here and broke rendering:
        // sparse OSM vertices made the triangulation cut into convex terrain.)
        let bridgeSurfaceHeight = repModel && isFinite(repModel.bridgeSurfaceHeight)
            ? repModel.bridgeSurfaceHeight
            : null;
        if (repModel && isFinite(repModel.fixedSurfaceHeight)) {
            bridgeSurfaceHeight = repModel.fixedSurfaceHeight;
        }
        const bridgeFeature = repModel && repModel.bridgeFeature;
        const underBridgeFeature = repModel && repModel.underBridgeFeature;
        const underBridgeKey = repModel && repModel.underBridgeKey;

        const createPolygonHierarchy = (surfaceHeight) => {
            const positions = polygonCoordinates.map(coord => {
                let h = surfaceHeight;
                if (bridgeFeature && underBridgeFeature && h !== null) {
                    // Evaluate smooth blended under-bridge height per vertex
                    const sub = getUnderBridgeSurface(underBridgeFeature, bridgeFeature, coord);
                    if (sub && isFinite(sub.height)) {
                        h = sub.height + (repModel.surfaceHeightOffset || 0);
                    }
                }
                return h === null
                    ? Cesium.Cartesian3.fromDegrees(coord[0], coord[1])
                    : Cesium.Cartesian3.fromDegrees(coord[0], coord[1], h);
            });
            const holeHierarchies = polygonHoles.map(holeRing =>
                new Cesium.PolygonHierarchy(holeRing.map(coord => {
                    let h = surfaceHeight;
                    if (bridgeFeature && underBridgeFeature && h !== null) {
                        const sub = getUnderBridgeSurface(underBridgeFeature, bridgeFeature, coord);
                        if (sub && isFinite(sub.height)) {
                            h = sub.height + (repModel.surfaceHeightOffset || 0);
                        }
                    }
                    return h === null
                        ? Cesium.Cartesian3.fromDegrees(coord[0], coord[1])
                        : Cesium.Cartesian3.fromDegrees(coord[0], coord[1], h);
                })));
            return new Cesium.PolygonHierarchy(positions, holeHierarchies);
        };

        // Calculate bounding box in degrees
        let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
        polygonCoordinates.forEach(coord => {
            minLon = Math.min(minLon, coord[0]);
            maxLon = Math.max(maxLon, coord[0]);
            minLat = Math.min(minLat, coord[1]);
            maxLat = Math.max(maxLat, coord[1]);
        });

        // Calculate center latitude for accurate meter conversion
        const centerLat = (minLat + maxLat) / 2;

        // Convert degree differences to meters
        const widthMeters = (maxLon - minLon) * 111320 * Math.cos(centerLat * Math.PI / 180);
        const heightMeters = (maxLat - minLat) * 111320;

        // Use provided rotation or calculate new one
        let textureRotation;
        if (repModel && repModel.rotation !== undefined) {
            textureRotation = repModel.rotation;
            if (modelRendererTexLog()) console.log(`🖼️ Using provided rotation from repModel: ${(textureRotation * 180 / Math.PI).toFixed(1)}°`);
        } else {
            textureRotation = this.calculateTextureRotation(
                polygonCoordinates,
                imageUri,
                repModel && repModel.featureTags ? repModel.featureTags : {}
            );
            if (modelRendererTexLog()) console.log(`🖼️ Calculated texture rotation: ${(textureRotation * 180 / Math.PI).toFixed(1)}°`);
        }

        // Load image to get dimensions for proper scaling
        const img = new Image();
        let texturedPolygon; // Declare for scope

        img.onload = () => {
            if (bridgeFeature) {
                const refinedHeight = bridgeFeature.get('bridgeRefHeight');
                if (refinedHeight !== undefined && refinedHeight !== null && isFinite(refinedHeight)) {
                    bridgeSurfaceHeight = refinedHeight;
                    polygonHierarchy = createPolygonHierarchy(bridgeSurfaceHeight);
                }
            } else if (repModel && repModel.underBridgeFeature && repModel.underBridgeKey) {
                const surfaces = repModel.underBridgeFeature.get('underBridgeSurfaces') || {};
                const surface = surfaces[repModel.underBridgeKey];
                if (surface && isFinite(surface.height)) {
                    bridgeSurfaceHeight = surface.height + (repModel.underBridgeSurfaceHeightOffset || 0);
                    polygonHierarchy = createPolygonHierarchy(bridgeSurfaceHeight);
                }
            }
            const imageWidth = img.naturalWidth || img.width;
            const imageHeight = img.naturalHeight || img.height;
            if (!imageWidth || !imageHeight) {
                console.error(`🖼️ Texture ${imageUri} has invalid dimensions: ${imageWidth}x${imageHeight}`);
                return;
            }

            // Repeat the original texture on the GPU. The short image side maps
            // to the configured tile size; the other side follows its aspect.
            const baseTextureSizeMeters = repModel.spacing || 1.0;
            const textureScale = repModel.scale || 1.0;
            const desiredTileSize = baseTextureSizeMeters * textureScale;
            if (!Number.isFinite(desiredTileSize) || desiredTileSize <= 0) {
                throw new RangeError('Area texture tile size must be a positive number');
            }
            const textureRepeatCount = repModel && repModel.textureRepeatCount;
            if (imageUri.includes('i_parking_space') || (repModel && repModel.uri && repModel.uri.includes('i_parking_space'))) {
                console.warn(`🖼️ [DEBUG] i_parking_space texture path reached: textureRepeatCount=${textureRepeatCount}, spacing=${repModel?.spacing}, scale=${repModel?.scale}, imageUri=${imageUri}`);
            }
            let tileWidthMeters;
            let tileHeightMeters;
            let textureOffset = new Cesium.Cartesian2(0, 0);
            if (textureRepeatCount !== undefined) {
                if (!Number.isInteger(textureRepeatCount) || textureRepeatCount < 1) {
                    throw new RangeError('Area texture repeat count must be a positive integer');
                }
                tileWidthMeters = widthMeters / textureRepeatCount;
                tileHeightMeters = heightMeters / textureRepeatCount;
                textureOffset = new Cesium.Cartesian2(textureRepeatCount / 2, textureRepeatCount / 2);
                console.warn(`🖼️ [DEBUG] Using textureRepeatCount ${textureRepeatCount}: bbox=${widthMeters.toFixed(2)}x${heightMeters.toFixed(2)}m → tile=${tileWidthMeters.toFixed(3)}x${tileHeightMeters.toFixed(3)}m`);
            } else {
                const shortImageSide = Math.min(imageWidth, imageHeight);
                tileWidthMeters = desiredTileSize * imageWidth / shortImageSide;
                tileHeightMeters = desiredTileSize * imageHeight / shortImageSide;
                console.warn(`🖼️ [DEBUG] Fallback native-resolution: tileSize=${desiredTileSize}m, img=${imageWidth}x${imageHeight}px → tile=${tileWidthMeters.toFixed(2)}x${tileHeightMeters.toFixed(2)}m across ${widthMeters.toFixed(2)}x${heightMeters.toFixed(2)}m area`);
            }
            const textureRotationOffsetDegrees = Number.isFinite(repModel.textureRotationOffsetDegrees)
                ? repModel.textureRotationOffsetDegrees
                : 0;
            const finalRotation = textureRotation;

            if (debugConfig.enabled) {
                console.log(`🖼️ Native-resolution repeat: ${tileWidthMeters.toFixed(2)}m x ${tileHeightMeters.toFixed(2)}m tiles across ${widthMeters.toFixed(2)}m x ${heightMeters.toFixed(2)}m area`);
            }

            const textureScene = cesiumScene ||
                (window.ol3d && window.ol3d.getCesiumScene ? window.ol3d.getCesiumScene() : null);
            if (textureScene && polygonHierarchy) {
                try {
                    const renderOrder = Number.isFinite(repModel && repModel.renderOrder)
                        ? repModel.renderOrder
                        : null;
                    if (bridgeSurfaceHeight === null && renderOrder !== null) {
                        if (!window.areaTextureManager ||
                            !window.areaTextureManager.getDataSource()) {
                            throw new Error('Area texture data source is not available');
                        }
                        const showTexture = !repModel.undergroundFeature ||
                            isUndergroundFeature(repModel.undergroundFeature) === isUndergroundViewEnabled();
                        const entity = window.areaTextureManager.createOrderedGroundTexture(
                            polygonHierarchy,
                            {
                                imageUrl: imageUri,
                                areaSizeMeters: new Cesium.Cartesian2(widthMeters, heightMeters),
                                tileSizeMeters: new Cesium.Cartesian2(tileWidthMeters, tileHeightMeters),
                                textureOffset,
                                textureRotation: -finalRotation +
                                    textureRotationOffsetDegrees * Math.PI / 180
                            },
                            renderOrder,
                            showTexture
                        );
                        created.push(entity);
                        return;
                    }

                    const texturePrimitive = bridgeSurfaceHeight === null
                        ? Cesium.GroundPrimitive
                        : Cesium.Primitive;
                    // PolygonGeometry clamps stRotation against its unrotated
                    // bounds. Rotate in meter space in the material instead,
                    // so angled tiles keep the same dimensions without clipping.
                    const primitive = new texturePrimitive({
                        geometryInstances: new Cesium.GeometryInstance({
                            geometry: new Cesium.PolygonGeometry({
                                polygonHierarchy,
                                vertexFormat: Cesium.MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat,
                                perPositionHeight: bridgeSurfaceHeight !== null
                            })
                        }),
                        appearance: new Cesium.MaterialAppearance({
                            material: new Cesium.Material({
                                fabric: {
                                    type: 'WorldScaleImage',
                                    uniforms: {
                                        image: imageUri,
                                        areaSizeMeters: new Cesium.Cartesian2(widthMeters, heightMeters),
                                        tileSizeMeters: new Cesium.Cartesian2(tileWidthMeters, tileHeightMeters),
                                        textureOffset,
                                        textureRotation: -finalRotation +
                                            textureRotationOffsetDegrees * Math.PI / 180
                                    },
                                    source: `
                                        czm_material czm_getMaterial(czm_materialInput materialInput) {
                                            czm_material material = czm_getDefaultMaterial(materialInput);
                                            vec2 localPosition = (materialInput.st - vec2(0.5)) * areaSizeMeters;
                                            float cosine = cos(textureRotation);
                                            float sine = sin(textureRotation);
                                            vec2 rotatedPosition = vec2(
                                                cosine * localPosition.x - sine * localPosition.y,
                                                sine * localPosition.x + cosine * localPosition.y
                                            );
                                            vec2 textureSt = rotatedPosition / tileSizeMeters + textureOffset;
                                            vec4 texel = texture2D(image, fract(textureSt));
                                            material.diffuse = czm_gammaCorrect(texel.rgb);
                                            material.alpha = texel.a;
                                            return material;
                                        }
                                    `
                                }
                            }),
                            translucent: true
                        }),
                        asynchronous: false
                    });
                    if (repModel && repModel.undergroundFeature) {
                        primitive.show = isUndergroundFeature(repModel.undergroundFeature) === isUndergroundViewEnabled();
                    }
                    textureScene.primitives.add(primitive);
                    created.push(primitive);
                    if (modelRendererTexLog()) {
                        console.log(`🖼️ Created repeated texture with rotation ${(finalRotation * 180 / Math.PI).toFixed(1)}°`);
                    }
                } catch (error) {
                    console.error('🖼️ Failed to create repeated area texture:', error);
                }
            }
        };

        // Everything the onload handler needs is built BEFORE `img.src` is
        // assigned.
        //
        // `polygonHierarchy` used to be declared ten lines below `img.src`. The
        // handler reads it, so the ordering only held together because setting
        // `src` is normally asynchronous. Anything that completes the load
        // synchronously — an already-decoded image in the browser cache — runs
        // the handler while `polygonHierarchy` is still in its temporal dead
        // zone; the ReferenceError is thrown inside the handler's own
        // try/catch, so it is swallowed and the area texture silently never
        // appears. Building it first removes the ordering dependency entirely.

        // Create polygon hierarchy
        let polygonHierarchy = createPolygonHierarchy(bridgeSurfaceHeight);

        img.src = imageUri;

        // Terrain-following textures use GroundPrimitive; bridge surfaces use
        // a flat Primitive at their reference height. Both are created inside
        // img.onload above, once the texture image has loaded.
        //
        // `created` is returned by reference and filled in by the handler when
        // the image arrives, so the caller's array ends up holding every
        // primitive that was made — including ones built a moment later.
        return created;
    },

    /**
     * Calculate texture rotation based on nearby ways that cross or are adjacent to the texture area
     * @param {Array<Array<number>>} polygonCoordinates - Polygon coordinates [lon, lat]
     * @param {string} textureName - Name of the texture file
     * @returns {number} Rotation angle in radians (0 if no rotation needed)
     */
    calculateTextureRotation: function(polygonCoordinates, textureName, tagsObj = {}) {
        if (modelRendererTexLog()) console.log(`🖼️ calculateTextureRotation: ${textureName}`);

        const isFootwayTexture = textureName.toLowerCase().includes('i_llamborda.jpg');
        const textureTags = tagsObj || {};
        const isStepsArea = textureName.toLowerCase().includes('w_highway_steps.glb');
        const isFootwayArea = isFootwayTexture && (
            textureTags['area:highway'] === 'footway' ||
            textureTags.highway === 'footway' ||
            textureTags.footway === 'sidewalk'
        ) || isStepsArea;
        const isCrossingTexture = textureName.toLowerCase().includes('i_crossing.png') ||
                                textureName.toLowerCase().includes('crossing');
        const isParkingTexture = textureName.toLowerCase().includes('i_parking');
        const isPlatformArea = textureName.toLowerCase().includes('platform') ||
            textureTags.railway === 'platform' ||
            textureTags.highway === 'platform' ||
            textureTags['public_transport'] === 'platform';

        // `railway=platform` (a station platform, drawn with the platform
        // model) is the one platform that has a track to align with:
        // `public_transport=platform` areas are bus/tram platforms and already
        // take their bearing from the street below.
        const isRailwayPlatformArea = isPlatformArea && (
            textureTags.railway === 'platform' || /platform.*\.glb$/i.test(textureName)
        );

        if (modelRendererTexLog()) console.log(`🖼️ isCrossingTexture: ${isCrossingTexture}`);

        if (isCrossingTexture) {
            if (modelRendererTexLog()) console.log(`🖼️ crossing texture path`);
            const crossingRotation = this.calculateCrossingTextureRotation(polygonCoordinates, textureName);
            if (modelRendererTexLog()) console.log(`🖼️ crossing rotation: ${crossingRotation}`);
            if (crossingRotation !== null) {
                if (modelRendererTexLog()) console.log(`🖼️ crossing bearing °: ${(crossingRotation * 180 / Math.PI).toFixed(1)}`);
                return crossingRotation;
            }
        } else {
            const isLimitTexture = textureName.toLowerCase().includes('i_llamborda.jpg') ||
                                  textureName.toLowerCase().includes('i_parking.png') ||
                                  textureName.toLowerCase().includes('i_parking.jpg') ||
                                  textureName.toLowerCase().includes('i_parking_space.jpg') ||
                                  textureName.toLowerCase().includes('i_parking_space_disabled.jpg') ||
                                  textureName.toLowerCase().includes('i_asfalt.jpg') ||
                                  textureName.toLowerCase().includes('i_gespa.jpg') ||
                                  textureName.toLowerCase().includes('i_manhole_drain.jpg') ||
                                  textureName.toLowerCase().includes('i_aigua.jpg') ||
                                  textureName.toLowerCase().includes('i_terra_verd.jpg');

            if (modelRendererTexLog()) console.log(`🖼️ isLimitTexture: ${isLimitTexture}`);

            if (isLimitTexture && !isFootwayArea && !isParkingTexture) {
                if (modelRendererTexLog()) console.log(`🖼️ limit/adjacent texture path (polygon longest edge)`);
                const limitRotation = this.calculateCrossingTextureRotation(polygonCoordinates, textureName);
                if (modelRendererTexLog()) console.log(`🖼️ limit rotation: ${limitRotation}`);
                if (limitRotation !== null) {
                    if (modelRendererTexLog()) console.log(`🖼️ limit bearing °: ${(limitRotation * 180 / Math.PI).toFixed(1)}`);
                    return limitRotation;
                }
            }
        }

        try {
            const layers = this.getAllMapLayers(window.map.getLayers().getArray());

            // Railway platforms stand beside their track, so the track is what
            // gives them their direction. The generic scan below cannot do that
            // job: it only accepts ways within 10 m of the polygon and then
            // picks the closest one, so a platform whose front is along a street
            // took the street's bearing, and one with no way matched at all fell
            // through to rotation 0 — i.e. every model facing north. Look for the
            // railway way directly instead, ignoring the adjacency margin, and
            // only if no track is loaded (yet) fall back to the platform's own
            // long axis, which also runs along the rails.
            if (isRailwayPlatformArea) {
                let bestTrack = null;
                layers.forEach((layer) => {
                    if (!layer.getSource || typeof layer.getSource !== 'function') return;
                    const source = layer.getSource();
                    if (!source || !source.getFeatures) return;

                    source.getFeatures().forEach((feature) => {
                        if (!feature.get || feature.get('railway') === undefined) return;
                        // The platform polygon itself is a railway feature too.
                        if (feature.get('railway') === 'platform') return;
                        const geometry = feature.getGeometry();
                        if (!geometry || (geometry.getType() !== 'LineString' && geometry.getType() !== 'MultiLineString')) {
                            return;
                        }
                        const coords = geometry.getType() === 'LineString'
                            ? geometry.getCoordinates()
                            : geometry.getCoordinates().flat();
                        const lonLatCoords = coords.map(coord =>
                            ol.proj.transform(coord, window.map.getView().getProjection(), 'EPSG:4326')
                        );

                        for (let i = 0; i < lonLatCoords.length - 1; i++) {
                            const start = lonLatCoords[i];
                            const end = lonLatCoords[i + 1];
                            const bearing = this.calculateSegmentBearing(start, end);
                            if (bearing === null) continue;
                            const distance = this.lineSegmentDistanceToPolygonMeters([start, end], polygonCoordinates);
                            if (distance > 100) continue;
                            if (!bestTrack || distance < bestTrack.distance - 0.001) {
                                bestTrack = { distance, bearing };
                            }
                        }
                    });
                });

                if (bestTrack) {
                    if (modelRendererTexLog()) console.log(`🖼️ railway platform: track °=${(bestTrack.bearing * 180 / Math.PI).toFixed(1)} d=${bestTrack.distance.toFixed(1)}m`);
                    return -bestTrack.bearing;
                }

                const axisRotation = this.calculateCrossingTextureRotation(
                    polygonCoordinates,
                    textureName
                );
                if (axisRotation !== null) {
                    if (modelRendererTexLog()) console.log(`🖼️ railway platform: no track in view, long axis °=${(axisRotation * 180 / Math.PI).toFixed(1)}`);
                    return axisRotation;
                }
            }

            const nearbyWays = [];

            if (modelRendererTexLog()) console.log(`🖼️ scanning ${layers.length} layers for ways`);

            layers.forEach((layer, layerIndex) => {
                if (layer.getSource && typeof layer.getSource === 'function') {
                    const source = layer.getSource();
                    if (source && source.getFeatures) {
                        const features = source.getFeatures();
                        if (modelRendererTexLog()) console.log(`🖼️ layer ${layerIndex}: ${features.length} features`);

                        features.forEach((feature, featureIndex) => {
                            const geometry = feature.getGeometry();
                            if (geometry && (geometry.getType() === 'LineString' || geometry.getType() === 'MultiLineString')) {
                                if (this.wayIntersectsOrAdjacentToPolygon(geometry, polygonCoordinates)) {
                                    nearbyWays.push(feature);
                                    if (modelRendererTexLog()) console.log(`🖼️ nearby way L${layerIndex} F${featureIndex}`);
                                }
                            }
                        });
                    }
                }
            });

            if (modelRendererTexLog()) console.log(`🖼️ nearby ways: ${nearbyWays.length}`);

            let sourceWays = nearbyWays;
            if (isFootwayArea) {
                const footwayWays = nearbyWays.filter(feature =>
                    feature.get && (
                        feature.get('highway') === 'footway' ||
                        feature.get('footway') === 'sidewalk' ||
                        feature.get('area:highway') === 'footway' ||
                        feature.get('highway') === 'steps' ||
                        feature.get('area:highway') === 'steps'
                    )
                );
                sourceWays = footwayWays;
            }
            if (isParkingTexture) {
                // A parking row runs parallel to the STREET it is parked on, not to
                // whatever kerb happens to be nearest: kerb lines carry rounded
                // corner arcs, and one 0.5 m sliver of such an arc (206 deg) rotated
                // a whole 18 m parallel row 49 deg off its own street. Prefer a
                // carriageway — the street itself — and use kerbs only when no
                // street way is in range.
                const streetWays = nearbyWays.filter(f => f.get && PARKING_ROW_HIGHWAYS.includes(f.get('highway')));
                const kerbWays = nearbyWays.filter(f => f.get && f.get('barrier') === 'kerb');
                const rowWays = streetWays.length ? streetWays : kerbWays;
                if (rowWays.length > 0) {
                    if (modelRendererTexLog()) console.log(`🖼️ parking: using ${rowWays.length} street way(s)`);
                    sourceWays = rowWays;
                }
            }

            if (sourceWays.length === 0) {
                if (isFootwayArea) {
                    const polygonRotation = this.calculateCrossingTextureRotation(
                        polygonCoordinates,
                        textureName
                    );
                    if (polygonRotation !== null) return polygonRotation;
                }
                const closestFallbackSegment = this.findClosestWaySegmentToPolygon(
                    layers,
                    polygonCoordinates,
                    40,
                    isParkingTexture ? { key: 'barrier', value: 'kerb' } : null
                );
                if (closestFallbackSegment) {
                    if (modelRendererTexLog()) console.log(`🖼️ fallback segment d=${closestFallbackSegment.distance.toFixed(2)}m °=${(closestFallbackSegment.bearing * 180 / Math.PI).toFixed(1)}`);
                    return -closestFallbackSegment.bearing;
                }
                if (modelRendererTexLog()) console.log(`🖼️ no ways → rotation 0`);
                return 0;
            }

            // Pick the closest relevant way segment instead of averaging many ways.
            // Averaging can cancel out opposite directions and default texture to north.
            let bestSegment = null;
            const segmentCandidates = [];
            sourceWays.forEach((feature, index) => {
                const geometry = feature.getGeometry();
                const coords = geometry.getType() === 'LineString' ?
                    geometry.getCoordinates() :
                    geometry.getCoordinates().flat();

                if (modelRendererTexLog()) console.log(`🖼️ way ${index}: ${coords.length} coords`);

                // Convert to EPSG:4326 if needed
                const lonLatCoords = coords.map(coord =>
                    ol.proj.transform(coord, window.map.getView().getProjection(), 'EPSG:4326')
                );

                if (modelRendererTexLog()) console.log(`🖼️ way ${index} sample`, lonLatCoords.slice(0, 2));

                for (let i = 0; i < lonLatCoords.length - 1; i++) {
                    const start = lonLatCoords[i];
                    const end = lonLatCoords[i + 1];
                    const segment = [start, end];
                    const segmentDistance = this.lineSegmentDistanceToPolygonMeters(segment, polygonCoordinates);
                    const segmentLength = this.haversineDistance(start, end);
                    const segmentBearing = this.calculateSegmentBearing(start, end);

                    if (segmentBearing === null) continue;

                    segmentCandidates.push({
                        distance: segmentDistance,
                        length: segmentLength,
                        bearing: segmentBearing,
                        wayIndex: index
                    });
                }
            });

            // Closest segment, but never a degenerate one: for parking, a 0.5 m
            // stub of a rounded kerb corner must not outvote the 20 m kerb or
            // street alongside the row. Among the segments within 3 m of the
            // closest, keep the longest.
            //
            // Length alone is not enough: at a bend the SAME street continues in
            // another direction, and a 77 m stretch of it passed 2.35 m from the
            // tip of a 38 m bay whose own road ran 59 deg only 1.38 m away, so
            // "longest" picked the bend and drew the row 47 deg across the
            // street. A bay is mapped along the street it is parked on, so its
            // own long edge is the direction to match: when segments run that
            // way, only those may win.
            if (isParkingTexture && segmentCandidates.length) {
                const rowAxis = this.getPolygonLongAxisBearing(polygonCoordinates);
                let pool = segmentCandidates;
                if (rowAxis !== null) {
                    const aligned = segmentCandidates.filter(c =>
                        this.bearingDifference(c.bearing, rowAxis) <= Math.PI / 9
                    );
                    if (aligned.length) pool = aligned;
                }
                let minDistance = Infinity;
                for (const candidate of pool) {
                    if (candidate.distance < minDistance) minDistance = candidate.distance;
                }
                bestSegment = pool
                    .filter(c => c.distance <= minDistance + 3)
                    .reduce((a, b) => (b.length > a.length ? b : a));
            } else {
                bestSegment = segmentCandidates.reduce((a, b) => (
                    !a || b.distance < a.distance - 0.001 ||
                    (Math.abs(b.distance - a.distance) < 0.001 && b.length > a.length) ? b : a
                ), null);
            }

            if (!bestSegment) {
                if (modelRendererTexLog()) console.log(`🖼️ no best segment → 0`);
                return 0;
            }

            if (modelRendererTexLog()) {
                console.log(`🖼️ best seg way ${bestSegment.wayIndex} d=${bestSegment.distance.toFixed(2)}m °=${(bestSegment.bearing * 180 / Math.PI).toFixed(1)}`);
            }

            // For textures, we want the texture to flow in the direction of the way
            // So we rotate the texture to align with the way's bearing
            // Cesium texture rotation: positive values rotate clockwise
            return -bestSegment.bearing;

        } catch (error) {
            // Texture rotation calculation error silently handled
            return 0;
        }
    },

    /**
     * Calculate rotation for crossing textures by finding the parent footway
     * @param {Array<Array<number>>} polygonCoordinates - Crossing polygon coordinates [lon, lat]
     * @param {string} textureName - Name of the texture file
     * @returns {number|null} Rotation angle in radians, or null if not found
     */
    calculateCrossingTextureRotation: function(polygonCoordinates, textureName) {
        // Calculate rotation from the polygon's own geometry
        // For crossing areas, the polygon represents the crossing itself
        // We calculate the bearing of its longest segment to determine orientation
        
        if (!polygonCoordinates || polygonCoordinates.length < 2) {
            return null;
        }

        // Convert to EPSG:4326 if needed
        const coords4326 = polygonCoordinates.map(coord => {
            if (coord.length === 2) {
                return coord; // Already [lon, lat]
            } else {
                return ol.proj.transform(coord, window.map.getView().getProjection(), 'EPSG:4326');
            }
        });

        // Find the longest segment to determine orientation
        let maxDistance = 0;
        let bestStart, bestEnd;
        
        for (let i = 0; i < coords4326.length - 1; i++) {
            const start = coords4326[i];
            const end = coords4326[i + 1];
            
            const dLat = (end[1] - start[1]) * Math.PI / 180;
            const dLon = (end[0] - start[0]) * Math.PI / 180;
            const lat1 = start[1] * Math.PI / 180;
            const lat2 = end[1] * Math.PI / 180;
            
            const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                      Math.cos(lat1) * Math.cos(lat2) *
                      Math.sin(dLon/2) * Math.sin(dLon/2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            const distance = 6371000 * c; // Earth's radius in meters
            
            if (distance > maxDistance) {
                maxDistance = distance;
                bestStart = start;
                bestEnd = end;
            }
        }

        if (!bestStart || !bestEnd) {
            return 0;
        }

        // Calculate bearing from start to end
        const dLat = (bestEnd[1] - bestStart[1]) * Math.PI / 180;
        const dLon = (bestEnd[0] - bestStart[0]) * Math.PI / 180;
        const lat1 = bestStart[1] * Math.PI / 180;
        const lat2 = bestEnd[1] * Math.PI / 180;
        
        const y = Math.sin(dLon) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
        const bearing = Math.atan2(y, x);
        
        if (modelRendererTexLog()) {
            console.log(`🖼️ polygon-edge bearing °: ${(bearing * 180 / Math.PI).toFixed(1)} (seg ${maxDistance.toFixed(1)}m)`);
        }

        // For textures, we want them to align with the bearing direction
        // Cesium rotation is clockwise, so we negate the bearing
        return -bearing;
    },

    /**
     * Check if a way intersects or is adjacent to a polygon
     * @param {ol.geom.LineString|ol.geom.MultiLineString} wayGeometry - The way geometry
     * @param {Array<Array<number>>} polygonCoords - Polygon coordinates
     * @param {Array<Array<number>>} polygonCoords - Polygon coordinates [lon, lat]
     * @returns {boolean} True if the way intersects or is adjacent
     */
    wayIntersectsOrAdjacentToPolygon: function(wayGeometry, polygonCoords) {
        try {
            const wayCoords = wayGeometry.getType() === 'LineString' ?
                wayGeometry.getCoordinates() :
                wayGeometry.getCoordinates().flat();

            // Convert to EPSG:4326 if needed
            const wayLonLat = wayCoords.map(coord =>
                ol.proj.transform(coord, window.map.getView().getProjection(), 'EPSG:4326')
            );

            // Check if any way segment crosses the polygon
            for (let i = 0; i < wayLonLat.length - 1; i++) {
                const segment = [wayLonLat[i], wayLonLat[i + 1]];
                if (this.lineIntersectsPolygon(segment, polygonCoords)) {
                    return true;
                }
                // Also treat segments that run very close to (or along) polygon limits as adjacent.
                if (this.lineAdjacentToPolygon(segment, polygonCoords, 10)) {
                    return true;
                }
            }

            // Check if way is adjacent (within 10 meters) to polygon
            const polygonBounds = this.getPolygonBounds(polygonCoords);
            for (const wayPoint of wayLonLat) {
                if (this.pointNearPolygon(wayPoint, polygonCoords, polygonBounds, 10)) {
                    return true;
                }
            }

            return false;
        } catch (error) {
            // Way intersection check error silently handled
            return false;
        }
    },

    /**
     * Check if a line segment intersects a polygon
     * @param {Array<Array<number>>} lineSegment - [[lon1, lat1], [lon2, lat2]]
     * @param {Array<Array<number>>} polygonCoords - Polygon coordinates
     * @returns {boolean} True if line intersects polygon
     */
    lineIntersectsPolygon: function(lineSegment, polygonCoords) {
        const [p1, p2] = lineSegment;

        // Check intersection with each polygon edge
        for (let i = 0; i < polygonCoords.length; i++) {
            const j = (i + 1) % polygonCoords.length;
            const edge = [polygonCoords[i], polygonCoords[j]];

            if (this.linesIntersect(p1, p2, edge[0], edge[1])) {
                return true;
            }
        }

        // Check if line segment is completely inside polygon
        return this.isPointInPolygon(p1, polygonCoords) && this.isPointInPolygon(p2, polygonCoords);
    },

    /**
     * Check if two line segments intersect
     */
    linesIntersect: function(a, b, c, d) {
        const eps = 1e-10;
        const orientation = (p, q, r) => {
            const value = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1]);
            if (Math.abs(value) < eps) return 0;
            return value > 0 ? 1 : 2;
        };

        const onSegment = (p, q, r) => {
            return q[0] <= Math.max(p[0], r[0]) + eps &&
                   q[0] >= Math.min(p[0], r[0]) - eps &&
                   q[1] <= Math.max(p[1], r[1]) + eps &&
                   q[1] >= Math.min(p[1], r[1]) - eps;
        };

        const o1 = orientation(a, b, c);
        const o2 = orientation(a, b, d);
        const o3 = orientation(c, d, a);
        const o4 = orientation(c, d, b);

        if (o1 !== o2 && o3 !== o4) {
            return true;
        }

        // Colinear / touching endpoints are also intersections for area-edge matching.
        if (o1 === 0 && onSegment(a, c, b)) return true;
        if (o2 === 0 && onSegment(a, d, b)) return true;
        if (o3 === 0 && onSegment(c, a, d)) return true;
        if (o4 === 0 && onSegment(c, b, d)) return true;

        return false;
    },

    /**
     * Check whether a line segment is adjacent to any polygon edge within threshold meters.
     * Useful for ways that run next to or along polygon limits without crossing.
     */
    lineAdjacentToPolygon: function(lineSegment, polygonCoords, thresholdMeters = 10) {
        const [a, b] = lineSegment;

        for (let i = 0; i < polygonCoords.length; i++) {
            const j = (i + 1) % polygonCoords.length;
            const c = polygonCoords[i];
            const d = polygonCoords[j];

            // Intersections (including colinear overlap / touching) are handled as adjacent too.
            if (this.linesIntersect(a, b, c, d)) {
                return true;
            }

            const minDistance = Math.min(
                this.pointToSegmentDistanceMeters(a, c, d),
                this.pointToSegmentDistanceMeters(b, c, d),
                this.pointToSegmentDistanceMeters(c, a, b),
                this.pointToSegmentDistanceMeters(d, a, b)
            );

            if (minDistance <= thresholdMeters) {
                return true;
            }
        }

        return false;
    },

    /**
     * Distance from point P to segment AB in meters.
     */
    pointToSegmentDistanceMeters: function(point, segStart, segEnd) {
        const toMeters = (lon, lat, refLat) => {
            const x = lon * 111320 * Math.cos(refLat * Math.PI / 180);
            const y = lat * 111320;
            return [x, y];
        };

        const refLat = (point[1] + segStart[1] + segEnd[1]) / 3;
        const p = toMeters(point[0], point[1], refLat);
        const a = toMeters(segStart[0], segStart[1], refLat);
        const b = toMeters(segEnd[0], segEnd[1], refLat);

        const abx = b[0] - a[0];
        const aby = b[1] - a[1];
        const apx = p[0] - a[0];
        const apy = p[1] - a[1];
        const abLenSq = abx * abx + aby * aby;

        if (abLenSq === 0) {
            const dx = p[0] - a[0];
            const dy = p[1] - a[1];
            return Math.sqrt(dx * dx + dy * dy);
        }

        const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
        const closestX = a[0] + t * abx;
        const closestY = a[1] + t * aby;
        const dx = p[0] - closestX;
        const dy = p[1] - closestY;
        return Math.sqrt(dx * dx + dy * dy);
    },

    /**
     * Minimum distance from line segment to polygon edges in meters.
     */
    lineSegmentDistanceToPolygonMeters: function(lineSegment, polygonCoords) {
        const [a, b] = lineSegment;
        let minDistance = Infinity;

        for (let i = 0; i < polygonCoords.length; i++) {
            const j = (i + 1) % polygonCoords.length;
            const c = polygonCoords[i];
            const d = polygonCoords[j];

            if (this.linesIntersect(a, b, c, d)) {
                return 0;
            }

            const distance = Math.min(
                this.pointToSegmentDistanceMeters(a, c, d),
                this.pointToSegmentDistanceMeters(b, c, d),
                this.pointToSegmentDistanceMeters(c, a, b),
                this.pointToSegmentDistanceMeters(d, a, b)
            );

            if (distance < minDistance) {
                minDistance = distance;
            }
        }

        return Number.isFinite(minDistance) ? minDistance : Infinity;
    },

    /**
     * Find closest line segment from any way to the target polygon.
     */
            findClosestWaySegmentToPolygon: function(layers, polygonCoordinates, maxDistanceMeters = 40, preferredTag = null) {
        let bestSegment = null;

            layers.forEach((layer) => {
            if (!layer.getSource || typeof layer.getSource !== 'function') return;
            const source = layer.getSource();
            if (!source || !source.getFeatures) return;

            source.getFeatures().forEach((feature) => {
                const geometry = feature.getGeometry();
                if (!geometry || (geometry.getType() !== 'LineString' && geometry.getType() !== 'MultiLineString')) {
                    return;
                }

                const coords = geometry.getType() === 'LineString'
                    ? geometry.getCoordinates()
                    : geometry.getCoordinates().flat();
                const lonLatCoords = coords.map(coord =>
                    ol.proj.transform(coord, window.map.getView().getProjection(), 'EPSG:4326')
                );

                for (let i = 0; i < lonLatCoords.length - 1; i++) {
                    const start = lonLatCoords[i];
                    const end = lonLatCoords[i + 1];
                    const bearing = this.calculateSegmentBearing(start, end);
                    if (bearing === null) continue;

                    const distance = this.lineSegmentDistanceToPolygonMeters([start, end], polygonCoordinates);
                    const length = this.haversineDistance(start, end);
                    if (distance > maxDistanceMeters) continue;

                    // If a preferred tag is requested (e.g. barrier=kerb for parking),
                    // favor segments coming from those features.
                    const isPreferred = preferredTag &&
                        feature.get &&
                        feature.get(preferredTag.key) === preferredTag.value;

                    if (!bestSegment) {
                        bestSegment = { distance, length, bearing, isPreferred };
                    } else {
                        const betterByPreference = isPreferred && !bestSegment.isPreferred;
                        const closer = distance < bestSegment.distance - 0.001;
                        const similarDistanceLonger = Math.abs(distance - bestSegment.distance) < 0.001 && length > bestSegment.length;
                        if (betterByPreference || closer || (similarDistanceLonger && (!betterByPreference && !bestSegment.isPreferred))) {
                            bestSegment = { distance, length, bearing, isPreferred };
                        }
                    }
                }
            });
        });

        return bestSegment;
    },

    /**
     * Flatten map layers recursively to include layers inside groups.
     */
    getAllMapLayers: function(layers) {
        const result = [];
        (layers || []).forEach((layer) => {
            if (layer && layer.getLayers && typeof layer.getLayers === 'function') {
                result.push(...this.getAllMapLayers(layer.getLayers().getArray()));
            } else {
                result.push(layer);
            }
        });
        return result;
    },

    /**
     * Bearing for a single segment [start -> end].
     */
    calculateSegmentBearing: function(start, end) {
        if (!start || !end) return null;
        if (start[0] === end[0] && start[1] === end[1]) return null;

        const dLon = (end[0] - start[0]) * Math.PI / 180;
        const lat1 = start[1] * Math.PI / 180;
        const lat2 = end[1] * Math.PI / 180;
        const y = Math.sin(dLon) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
        const bearing = Math.atan2(y, x);
        return (bearing + 2 * Math.PI) % (2 * Math.PI);
    },

    /**
     * Bearing of the polygon's longest edge: the direction the area runs.
     * A parking row is mapped along its street, so this is the direction a
     * segment must match.
     * @returns {number|null} Bearing in radians, or null if it cannot be computed
     */
    getPolygonLongAxisBearing: function(polygonCoordinates) {
        if (!polygonCoordinates || polygonCoordinates.length < 2) return null;

        let longest = 0;
        let axis = null;
        for (let i = 0; i < polygonCoordinates.length - 1; i++) {
            const bearing = this.calculateSegmentBearing(polygonCoordinates[i], polygonCoordinates[i + 1]);
            if (bearing === null) continue;
            const length = this.haversineDistance(polygonCoordinates[i], polygonCoordinates[i + 1]);
            if (length > longest) {
                longest = length;
                axis = bearing;
            }
        }
        return axis;
    },

    /**
     * Smallest angle between two bearings, ignoring the direction of travel.
     * @returns {number} Angle in radians, 0 to PI/2
     */
    bearingDifference: function(a, b) {
        const raw = Math.abs(a - b) % Math.PI;
        return Math.min(raw, Math.PI - raw);
    },

    /**
     * Check if point is inside polygon using ray casting
     */
    isPointInPolygon: function(point, polygon) {
        const x = point[0], y = point[1];
        let inside = false;

        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i][0], yi = polygon[i][1];
            const xj = polygon[j][0], yj = polygon[j][1];

            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                inside = !inside;
            }
        }

        return inside;
    },

    /**
     * Get bounding box of polygon
     */
    getPolygonBounds: function(polygonCoords) {
        let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
        polygonCoords.forEach(coord => {
            minLon = Math.min(minLon, coord[0]);
            maxLon = Math.max(maxLon, coord[0]);
            minLat = Math.min(minLat, coord[1]);
            maxLat = Math.max(maxLat, coord[1]);
        });
        return { minLon, maxLon, minLat, maxLat };
    },

    /**
     * Check if point is near polygon (within distance in meters)
     */
    pointNearPolygon: function(point, polygonCoords, bounds, maxDistanceMeters) {
        const [lon, lat] = point;

        // Quick bounds check
        if (lon < bounds.minLon - 0.001 || lon > bounds.maxLon + 0.001 ||
            lat < bounds.minLat - 0.001 || lat > bounds.maxLat + 0.001) {
            return false;
        }

        // Calculate distance from point to polygon edges
        for (let i = 0; i < polygonCoords.length; i++) {
            const j = (i + 1) % polygonCoords.length;
            const edge = [polygonCoords[i], polygonCoords[j]];
            const distance = this.pointToLineDistance(point, edge[0], edge[1]);
            if (distance <= maxDistanceMeters) {
                return true;
            }
        }

        return false;
    },

    /**
     * Calculate distance from point to line segment in meters
     */
    pointToLineDistance: function(point, lineStart, lineEnd) {
        const [px, py] = point;
        const [x1, y1] = lineStart;
        const [x2, y2] = lineEnd;

        const dx = x2 - x1;
        const dy = y2 - y1;
        const length = Math.sqrt(dx * dx + dy * dy);

        if (length === 0) return this.haversineDistance(point, lineStart);

        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (length * length)));
        const closestX = x1 + t * dx;
        const closestY = y1 + t * dy;

        return this.haversineDistance(point, [closestX, closestY]);
    },

    /**
     * Calculate haversine distance between two points in meters
     */
    haversineDistance: function(point1, point2) {
        const R = 6371000; // Earth's radius in meters
        const [lon1, lat1] = point1;
        const [lon2, lat2] = point2;

        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

        return R * c;
    },

    /**
     * Calculate bearing (direction) of a way from its coordinates
     * @param {Array<Array<number>>} coords - Array of [lon, lat] coordinates
     * @returns {number|null} Bearing in radians, or null if cannot calculate
     */
    calculateWayBearing: function(coords) {
        if (!coords || coords.length < 2) return null;

        // Use the first segment to determine direction
        const start = coords[0];
        const end = coords[1];

        const dLon = (end[0] - start[0]) * Math.PI / 180;
        const lat1 = start[1] * Math.PI / 180;
        const lat2 = end[1] * Math.PI / 180;

        const y = Math.sin(dLon) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

        const bearing = Math.atan2(y, x);

        // Normalize to 0-2π
        return (bearing + 2 * Math.PI) % (2 * Math.PI);
    },

    // Main entry point for adding all models
    // Data source for plain (non-model) results, created on demand per scene.
    _plainDataSource: null,
    _plainIdSeq: 0,

    /**
     * Unique entity id for a plain result. Cesium's EntityCollection throws on
     * a duplicate id, and fidx repeats across layers, so ids come from a
     * monotonic counter instead.
     */
    _nextPlainId: function() {
        this._plainIdSeq = (this._plainIdSeq || 0) + 1;
        return 'plain-' + this._session3dId + '-' + this._plainIdSeq;
    },

    /**
     * The Cesium DataSourceCollection holding the plain-result entities.
     *
     * `cesiumScene` is ol-cesium's CesiumScene WRAPPER, not a real
     * Cesium.Scene: it proxies `primitives`/`camera`, but it has no
     * `dataSources` at all (the string does not appear anywhere in
     * ol-cesium). Reading `cesiumScene.dataSources.add(...)` therefore threw
     * "Cannot read properties of undefined" for the first model-less feature
     * of every layer — and, before the per-feature try/catch, that silently
     * aborted the whole layer, which is what left GeoJSON-loaded overlays
     * with no models and no textures.
     *
     * The collection lives on the OLCesium instance instead, which is the
     * accessor the rest of this codebase (buildings.js, cesium_models.js)
     * already uses.
     */
    getPlainDataSource: function(cesiumScene) {
        const ol3d = window.ol3d;
        if (!ol3d || typeof ol3d.getDataSources !== 'function') {
            if (debugConfig.enabled) {
                console.warn('➖ Skipping plain result: OLCesium data sources unavailable');
            }
            return null;
        }
        const dataSources = ol3d.getDataSources();
        if (!dataSources) return null;

        const previous = this._plainDataSource;
        if (previous && typeof dataSources.contains === 'function' &&
            dataSources.contains(previous)) {
            return previous;
        }
        // Reuse a 'PlainResults' source that is already in the collection.
        // Sign billboards live in this source, and a second source of the same
        // name left the first one's billboards outside the rendered scene:
        // no texture, so the sign draws black. Seen after a layer reload: the
        // collection held six 'PlainResults' sources at once.
        for (let i = 0; i < dataSources.length; i++) {
            const existingSource = dataSources.get(i);
            if (existingSource && existingSource.name === 'PlainResults') {
                this._plainDataSource = existingSource;
                return existingSource;
            }
        }
        const dataSource = new Cesium.CustomDataSource('PlainResults');
        dataSources.add(dataSource);
        this._plainDataSource = dataSource;
        return dataSource;
    },

    /**
     * Put an addr:housenumber plaque exactly on the feature's point — on the
     * door when the point is an entrance node — instead of offsetting it to
     * one side. Called for every feature, independently of whether it also
     * matched a 3D model, because entrance=* / door nodes carry the number
     * too and used to lose it to the door model.
     *
     * Idempotent per 3D session: the entity is recorded in plainResults, which
     * is cleared with the scene and with its layer.
     */
    addHouseNumberLabel: function(feature, cesiumScene, layer) {
        const geometry = feature && feature.getGeometry && feature.getGeometry();
        if (!geometry || !geometry.getType || geometry.getType() !== 'Point') return false;
        const houseNumber = getHouseNumber(feature);
        if (!houseNumber) return false;

        if (!this.plainResults) this.plainResults = new Map();
        const existing = this.plainResults.get(feature);
        if (existing && existing.sessionId === this._session3dId) return true;

        const dataSource = this.getPlainDataSource(cesiumScene);
        if (!dataSource) return false;
        const canvasDataUrl = createHouseNumberCanvas(houseNumber);
        if (!canvasDataUrl) return false;

        const pointCoords = geometry.getCoordinates();
        const lonLat = ol.proj.toLonLat(pointCoords);

        // One plaque per entrance. OSM commonly has an address node AND an
        // entrance node carrying the same number a metre or two apart, and
        // loading the same file twice produces an exact copy; both used to
        // stack two plaques on the same door.
        if (!this._houseNumberIndex) this._houseNumberIndex = new Map();
        const near = this._houseNumberIndex.get(houseNumber) || [];
        const metersPerLon = 111320 * Math.cos(lonLat[1] * Math.PI / 180);
        const duplicate = near.some(function (placed) {
            if (placed.sessionId !== this._session3dId) return false;
            const dx = (placed.lon - lonLat[0]) * metersPerLon;
            const dy = (placed.lat - lonLat[1]) * 110540;
            return Math.hypot(dx, dy) <= HOUSE_NUMBER_CONFIG.duplicateRadiusMeters;
        }, this);
        if (duplicate) {
            // Record the feature as handled so no plain marker is drawn over
            // the existing plaque either.
            this.plainResults.set(feature, { entities: [], layer: layer, sessionId: this._session3dId });
            return true;
        }

        const plaqueScale = HOUSE_NUMBER_CONFIG.scale;
        const visibleNow = this._signsVisible !== false &&
            featureMatchesIndoorLevel(feature, this.activeIndoorLevel) === true;
        const billboardOptions = {
            image: canvasDataUrl,
            // NONE, not CLAMP_TO_GROUND: clamping discards the height we
            // just computed and lays the plaque on the ground in front of
            // the door. A free position keeps it at door height.
            heightReference: Cesium.HeightReference.NONE,
            // Real size; 0 while hidden, so the plaque keeps its picture.
            scale: visibleNow ? plaqueScale : 0,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            // Depth-tested against the models in the scene. Infinity drew the
            // plaque over every building; 0 lets an opaque model in front of
            // it hide the plaque (fully when behind a wall, partially when
            // only part of the plaque is covered).
            disableDepthTestDistance: 0,
            // ...and a small nudge towards the camera so the plaque wins
            // against the very wall it is mounted on (the point is on the
            // footprint, i.e. exactly on the façade plane).
            eyeOffset: new Cesium.Cartesian3(0, 0, -HOUSE_NUMBER_CONFIG.depthOffsetMeters),
            // Signs and house numbers share one switch in the 3D nav panel, so
            // one placed while they are hidden comes in hidden too. Always
            // shown here: hiding is done with `scale` (see signScaleFor).
            show: true
        };
        // Above the sign when the same feature is a POI, so the blue plaque
        // never covers the sign's emoji, name or description.
        const signLiftPx = houseNumberSignLiftPx(feature);
        if (signLiftPx > 0) {
            billboardOptions.pixelOffset = new Cesium.Cartesian2(0, -signLiftPx);
        }

        const entity = dataSource.entities.add({
            id: `housenumber-${getFeatureKey(feature)}-${houseNumber}`,
            position: Cesium.Cartesian3.fromDegrees(
                lonLat[0], lonLat[1],
                sampleGroundElevation(lonLat[0], lonLat[1]) + HOUSE_NUMBER_CONFIG.heightAboveGroundMeters
            ),
            billboard: billboardOptions
        });
        entity._olFeature = feature;
        this.plainResults.set(feature, { entities: [entity], layer: layer, sessionId: this._session3dId });
        const placedHere = this._houseNumberIndex.get(houseNumber) || [];
        placedHere.push({
            lon: lonLat[0], lat: lonLat[1], layer: layer, sessionId: this._session3dId,
            // Kept so setSignsVisible() and the level filter can reach the
            // billboard again, and so the plaque can be tested against the
            // floor it belongs to.
            entity: entity,
            feature: feature,
            // Real size, restored when the plaque is shown again.
            scale: plaqueScale
        });
        this._houseNumberIndex.set(houseNumber, placedHere);
        if (debugConfig.enabled) {
            console.log('🏠 House-number label on door: ' + houseNumber);
        }
        return true;
    },

    /**
     * Add a colored POI sign (emoji + name + tag + localized description) for
     * features of the amenity/tourism/leisure/shop/office keys.
     *
     * The sign is a billboard anchored on the feature: its point for nodes,
     * the bounding-box centre for areas. Keeping this outside the model branch
     * means POIs that also have a 3D model still get their sign.
     */
    // Signs and house numbers on/off, toggled from the 3D nav panel. Entities
    // placed while hidden are created at scale 0 (see signScaleFor), so the
    // flag has to be read at placement time as well.
    _signsVisible: true,

    /**
     * Show or hide every POI sign and house-number plaque in the scene.
     * Cheap: billboards are only resized, nothing is rebuilt or re-placed, and
     * signs placed later inherit the flag. Resizing keeps each sign's picture
     * in place (see signScaleFor), so a sign comes back with its picture and
     * not as a black rectangle.
     *
     * @param {Boolean} visible
     * @returns {Boolean} the state actually applied
     */
    setSignsVisible: function(visible) {
        const show = visible !== false;
        this._signsVisible = show;
        // Turning signs back on must not resurrect the ones that belong to
        // another storey, so the floor filter is re-applied here too.
        this.setActiveLevelSignVisibility(this.activeIndoorLevel);

        const scene = window.ol3d && window.ol3d.getCesiumScene && window.ol3d.getCesiumScene();
        if (scene && scene.requestRender) scene.requestRender();
        return show;
    },

    /** Whether POI signs and house numbers are currently shown. */
    areSignsVisible: function() {
        return this._signsVisible !== false;
    },

    addPoiSign: function(feature, cesiumScene, layer) {
        if (!window.poiSigns || typeof window.poiSigns.describe !== 'function') return false;
        const info = window.poiSigns.describe(feature);
        if (!info) return false;

        if (!this._poiSigns) this._poiSigns = new Map();
        const existing = this._poiSigns.get(feature);
        if (existing && existing.sessionId === this._session3dId) return true;

        const geometry = feature.getGeometry && feature.getGeometry();
        if (!geometry || !geometry.getType) return false;
        const type = geometry.getType();
        let coords;
        if (type === 'Point') {
            coords = geometry.getCoordinates();
        } else if (type === 'Polygon' || type === 'MultiPolygon') {
            coords = ol.extent.getCenter(geometry.getExtent());
        } else if (type === 'LineString' || type === 'MultiLineString') {
            // Roads and paths: sign the middle of their longest part, the same
            // anchor poi_signs.js uses to test emoji zones.
            const parts = type === 'LineString'
                ? [geometry.getCoordinates()]
                : geometry.getCoordinates();
            let longest = null;
            for (let i = 0; i < (parts || []).length; i++) {
                if (parts[i] && (!longest || parts[i].length > longest.length)) longest = parts[i];
            }
            if (!longest || !longest.length) return false;
            coords = longest[Math.floor(longest.length / 2)];
        } else {
            return false;
        }
        const lonLat = ol.proj.toLonLat(coords);

        const dataSource = this.getPlainDataSource(cesiumScene);
        if (!dataSource) return false;
        const image = window.poiSigns.buildImage(info);
        if (!image) return false;

        const config = window.poiSigns.config || {};
        // The real size of this sign. A sign placed while the switch is off,
        // or while another storey is viewed, is created at scale 0 (invisible,
        // unpickable) and gets this size back when it is shown.
        const signScale = poiSignBillboardScale();
        const visibleNow = this._signsVisible !== false &&
            featureMatchesIndoorLevel(feature, this.activeIndoorLevel) === true;
        const entity = dataSource.entities.add({
            id: `poi-sign-${getFeatureKey(feature)}`,
            position: Cesium.Cartesian3.fromDegrees(
                lonLat[0], lonLat[1], poiSignHeightMeters(feature, lonLat)
            ),
            billboard: {
                image: image.dataUrl,
                // Free height, like the house-number plaque: clamping would
                // lay the sign on the ground instead of at sign height.
                heightReference: Cesium.HeightReference.NONE,
                scale: visibleNow ? signScale : 0,
                verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                // Same as the house-number plaque: respect the depth buffer so
                // a building in front of the POI hides the sign instead of
                // letting it shine through the walls.
                disableDepthTestDistance: 0,
                // ...and the same small nudge towards the camera, so a sign
                // anchored on (or inside) its own building's footprint still
                // shows in front of that wall.
                eyeOffset: new Cesium.Cartesian3(0, 0, -(config.depthOffsetMeters || 4.0)),
                // Always shown: hiding is done with `scale` (see
                // signScaleFor), which keeps the picture and avoids the
                // black sign Cesium draws while a re-shown image loads.
                show: true
            }
        });
        entity._olFeature = feature;
        this._poiSigns.set(feature, {
            entity: entity, layer: layer, sessionId: this._session3dId,
            // Anchor, so the level filter can re-seat the plaque on its
            // own floor once the indoors are known.
            lonLat: lonLat,
            // Real size, restored when the sign is shown again.
            scale: signScale
        });
        if (debugConfig.enabled) {
            console.log('🏷️ POI sign placed: ' + info.name + ' (' + info.tag + ')');
        }
        return true;
    },

    /**
     * Rebuild every POI sign already in the scene — used when the language
     * CSV for descriptions finishes loading or the user changes language.
     */
    refreshPoiSigns: function() {
        if (!this._poiSigns || !window.poiSigns) return;
        const config = window.poiSigns.config || {};
        const self = this;
        this._poiSigns.forEach(function (entry, feature) {
            if (!entry || entry.sessionId !== self._session3dId || !entry.entity) return;
            const info = window.poiSigns.describe(feature);
            if (!info) return;
            const image = window.poiSigns.buildImage(info);
            if (!image) return;
            try {
                const signScale = poiSignBillboardScale();
                const shown = self._signsVisible !== false &&
                    featureMatchesIndoorLevel(feature, self.activeIndoorLevel) === true;
                entry.scale = signScale;
                entry.entity.billboard.image = image.dataUrl;
                entry.entity.billboard.scale = shown ? signScale : 0;
            } catch (e) { /* scene already gone */ }
        });
    },

    /**
     * Draw a query result that has neither a model nor a texture, conforming it
     * to the terrain. Called for every such feature, so it must be idempotent:
     * an entity already created for this feature in this 3D session is reused.
     */
    addPlainResult: function(feature, fidx, cesiumScene, layer) {
        const geometry = feature.getGeometry && feature.getGeometry();
        if (!geometry || !geometry.getType) return;
        const type = geometry.getType();

        // Only the geometry types ol-cesium was drawing for us at sea level.
        if (type !== 'Point' && type !== 'LineString' && type !== 'MultiLineString' &&
            type !== 'Polygon' && type !== 'MultiPolygon' && type !== 'LinearRing') {
            return;
        }
        if (!this.plainResults) this.plainResults = new Map();
        const existing = this.plainResults.get(feature);
        if (existing && existing.sessionId === this._session3dId) return;  // already drawn

        let positions;
        try {
            if (type === 'Point') {
                positions = plainCoordsToCartesian([geometry.getCoordinates()]);
            } else {
                positions = plainCoordsToCartesian(plainFlattenCoords(geometry.getCoordinates()));
            }
        } catch (e) { return; }
        if (!positions || !positions.length) return;

        const dataSource = this.getPlainDataSource(cesiumScene);
        if (!dataSource) return;   // no 3D scene/datasources: nothing to draw into
        const style = readPlainStyle(feature, layer);
        let graphics = null;

        if (type === 'Point') {
            const image = style && style.getImage && style.getImage();
            if (image && image.src) {
                graphics = { billboard: { image: image.src, heightReference: Cesium.HeightReference.CLAMP_TO_GROUND } };
            } else {
                // addr:housenumber points are handled by addHouseNumberLabel()
                // before this marker fallback, on their own door node.
                let size = plainMarkerConfig.size;
                let color = plainMarkerConfig.color;
                if (style && style.getImage && style.getImage()) {
                    const img = style.getImage();
                    if (img.size) size = Math.max(3, Math.round(img.size[0]));
                }
                if (style && style.getFill && style.getFill()) {
                    const fill = style.getFill();
                    const olColor = fill.getColor ? fill.getColor() : null;
                    if (olColor) color = olColorToCesium(olColor, color);
                }
                graphics = {
                    point: {
                        pixelSize: size,
                        color: color,
                        // CLAMP_TO_GROUND keeps the marker sitting on the surface
                        // instead of at sea level, and re-seats it as the DEM refines.
                        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                        outlineColor: Cesium.Color.BLACK,
                        outlineWidth: 1
                    }
                };
            }
        } else if (type === 'LineString' || type === 'MultiLineString' || type === 'LinearRing') {
            const stroke = style && style.getStroke && style.getStroke();
            let width = 3;
            let color = plainMarkerConfig.lineColor;
            if (stroke) {
                if (stroke.getWidth && stroke.getWidth()) width = Math.max(1, stroke.getWidth());
                if (stroke.getColor && stroke.getColor()) color = olColorToCesium(stroke.getColor(), color);
            }
            // A MultiLineString yields several paths, but Cesium takes one
            // position list per polyline: draw each path as its own entity.
            const paths = type === 'MultiLineString'
                ? geometry.getCoordinates().map(coords => plainCoordsToCartesian(coords))
                : [positions];
            const created = [];
            paths.forEach(path => {
                if (!path || path.length < 2) return;
                const entity = dataSource.entities.add({
                    id: this._nextPlainId(),
                    polyline: {
                        positions: path,
                        width: width,
                        material: color,
                        // Drapes the line over hills, valleys and inclines.
                        clampToGround: true
                    }
                });
                entity._olFeature = feature;
                created.push(entity);
            });
            if (!created.length) return;
            this.plainResults.set(feature, { entities: created, layer: layer, sessionId: this._session3dId });
            if (debugConfig.enabled) {
                console.log('➖ Plain line draped on ground: ' + created.length + ' path(s)');
            }
            return;
        } else {
            // Polygon / MultiPolygon: let Cesium build a ground primitive that
            // follows the surface exactly. The outer ring and the holes must stay
            // separate, so the raw ring structure is used rather than the flat
            // vertex list.
            const rings = (type === 'MultiPolygon' ? geometry.getCoordinates()[0] : geometry.getCoordinates())
                .filter(r => r && r.length > 2)
                .map(r => plainCoordsToCartesian(r));
            if (!rings.length) return;
            const fill = style && style.getFill && style.getFill();
            let color = plainMarkerConfig.areaColor;
            if (fill && fill.getColor && fill.getColor()) color = olColorToCesium(fill.getColor(), color);
            graphics = {
                polygon: {
                    hierarchy: new Cesium.PolygonHierarchy(
                        rings[0], rings.slice(1).map(r => new Cesium.PolygonHierarchy(r))),
                    material: color,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND
                }
            };
        }

        const entity = dataSource.entities.add(Object.assign({
            id: this._nextPlainId(),
            position: positions[0]
        }, graphics));
        entity._olFeature = feature;
        this.plainResults.set(feature, { entities: [entity], layer: layer, sessionId: this._session3dId });
        if (debugConfig.enabled) console.log('➖ Plain ' + type + ' draped on ground');
    },

    /**
     * Remove plain-result entities from the scene, not just from the map.
     *
     * This used to be `plainResults.clear(); _plainDataSource = null;` — which
     * is a no-op for memory. The entities live in a Cesium.CustomDataSource
     * that was added to ol3d's dataSources collection; dropping the reference
     * leaves both the collection and every entity in it alive, and the next
     * call to getPlainDataSource() sees the old source is still "contained"
     * and hands it straight back. The only thing that actually went away was
     * the bookkeeping.
     */
    clearPlainResults: function() {
        const dataSource = this._plainDataSource;
        // Every source of this name goes, not just the tracked one: the
        // duplicates hold sign billboards of their own, and a left-over source
        // kept a dead billboard that drew as a black rectangle.
        try {
            const ol3d = window.ol3d;
            const collection = ol3d && typeof ol3d.getDataSources === 'function'
                ? ol3d.getDataSources() : null;
            if (collection && typeof collection.remove === 'function') {
                for (let i = collection.length - 1; i >= 0; i--) {
                    const source = collection.get(i);
                    if (source && source.name === 'PlainResults') {
                        if (source.entities && typeof source.entities.removeAll === 'function') {
                            source.entities.removeAll();
                        }
                        collection.remove(source);
                    }
                }
            }
        } catch (e) { /* scene already gone */ }
        if (dataSource) {
            try {
                if (dataSource.entities && typeof dataSource.entities.removeAll === 'function') {
                    dataSource.entities.removeAll();
                }
            } catch (e) { /* scene already gone */ }
        }
        if (this.plainResults) this.plainResults.clear();
        if (this._poiSigns) this._poiSigns.clear();
        if (this._houseNumberIndex) this._houseNumberIndex.clear();
        this._plainDataSource = null;
    },

    /**
     * Place one layer's features without waiting for an in-flight sweep.
     *
     * Only used for small, user-invoked layers such as 3DMR. The normal
     * addAllModels() path is still responsible for the full pass and its
     * progress reporting; placing already-tracked features is a no-op there.
     */
    placeLayerImmediately: function(layer, cesiumScene) {
        if (!layer || !cesiumScene) return 0;
        const groups = this.collectPlaceGroups([layer], cesiumScene, []);
        let placed = 0;
        groups.forEach(function(group) {
            group.features.forEach(function(feature, index) {
                try {
                    this.placeFeature(feature, index, cesiumScene, group.layer);
                    placed++;
                } catch (error) {
                    console.error('🎯 Priority layer feature failed, skipping:', error);
                }
            }, this);
        }, this);
        this.recountLive();
        return placed;
    },

    /**
     * Release the plain markers that belong to one layer.
     *
     * Removing a GeoJSON layer frees its models and textures through
     * loadedModels, but plain markers were not in that map and had no release
     * path at all: a feature with no model draped a billboard or polyline that
     * survived the layer it came from, for the rest of the session. On a
     * >1MB file that is most of the features.
     *
     * @returns {number} how many entries were released
     */
    unloadPlainResultsForLayer: function(layer) {
        if (!layer) return 0;
        const dataSource = this._plainDataSource;
        let released = 0;
        if (this.plainResults) this.plainResults.forEach(function (entry, feature) {
            if (!entry || entry.layer !== layer) return;
            const entities = Array.isArray(entry.entities) ? entry.entities
                : (entry.entities ? [entry.entities] : []);
            if (dataSource && dataSource.entities && typeof dataSource.entities.remove === 'function') {
                for (let i = 0; i < entities.length; i++) {
                    try { dataSource.entities.remove(entities[i]); } catch (e) { /* already gone */ }
                }
            }
            this.plainResults.delete(feature);
            released++;
        }, this);

        // Forget the duplicate-number anchors of this layer: a later load of
        // the same addresses must be able to place its plaques again.
        if (this._houseNumberIndex) {
            this._houseNumberIndex.forEach(function (bucket, number) {
                const kept = bucket.filter(function (placed) { return placed.layer !== layer; });
                if (kept.length) this._houseNumberIndex.set(number, kept);
                else this._houseNumberIndex.delete(number);
            }, this);
        }

        // POI signs live in their own map but in the same data source.
        if (this._poiSigns) {
            this._poiSigns.forEach(function (entry, feature) {
                if (!entry || entry.layer !== layer) return;
                if (dataSource && dataSource.entities && typeof dataSource.entities.remove === 'function') {
                    try { dataSource.entities.remove(entry.entity); } catch (e) { /* already gone */ }
                }
                this._poiSigns.delete(feature);
                released++;
            }, this);
        }
        return released;
    },

    /**
     * Release the 3D content that belongs to one layer that is leaving the
     * map.
     *
     * A tag-query layer is recreated from scratch on every re-run, and its
     * 3D content lives OUTSIDE the layer: glb primitives in scene.primitives
     * (loadedModels) and markers/tiles in the shared 'PlainResults' data
     * source (plainResults / poiSigns). Removing the OL layer therefore left
     * all of it behind, and the next sweep placed a fresh copy over it —
     * the visible symptom was two models per point, the old one keeping the
     * heading the user had set and the new one standing north at the
     * default rotation. GeoJSON layers release this through
     * geojson_loader.removeLayer(); this is the same release for everything
     * else that removes a layer directly (query overlays, 3DMR, ...).
     *
     * @returns {number} how many primitives were released
     */
    releaseLayerFeature3D: function(layer) {
        if (!layer) return 0;
        const self = this;
        const scene = window.ol3d && window.ol3d.getCesiumScene
            ? window.ol3d.getCesiumScene() : null;
        let released = 0;

        let features = [];
        if (layer.getSource && typeof layer.getSource === 'function') {
            const source = layer.getSource();
            if (source && source.getFeatures) {
                try { features = source.getFeatures(); } catch (e) { features = []; }
            }
        }

        // The same key/owned-key walk geojson_loader.removeLayer uses: base
        // model, its area/repetition textures and every `rep_…` index of it.
        const ownedKeys = new Set();
        const repetitionBases = [];
        features.forEach(function (feature) {
            const base = window.getFeatureKey ? window.getFeatureKey(feature) : null;
            if (!base) return;
            ownedKeys.add(base);
            ownedKeys.add('reptex_' + base);
            ownedKeys.add('areatex_' + base);
            repetitionBases.push(base);
        });
        this.loadedModels.forEach(function (entry, key) {
            for (let i = 0; i < repetitionBases.length; i++) {
                if (key.indexOf('rep_' + repetitionBases[i] + '_') === 0) ownedKeys.add(key);
            }
        });
        ownedKeys.forEach(function (featureId) {
            if (!self.loadedModels.has(featureId)) return;
            if (self.unloadEntry) self.unloadEntry(featureId, scene);
            else self.loadedModels.delete(featureId);
            released++;
        });

        // Plain results (point image tiles, draped markers, plaques, POI
        // signs) are tracked by the LAYER, not by a key.
        if (typeof self.unloadPlainResultsForLayer === 'function') {
            released += self.unloadPlainResultsForLayer(layer);
        }
        return released;
    },

    addAllModels: function(options) {
        if (debugConfig.enabled) console.log('🎯 addAllModels: scanning layers for 3D models');
        if (!window.ol3d) {
            if (debugConfig.enabled) console.log('🎯 ol3d unavailable');
            return;
        }

        const cesiumScene = window.ol3d.getCesiumScene();

        // A NEW scene means every tracked primitive died with the previous one,
        // so start a new session exactly once. This used to bump the session id
        // on EVERY call, which silently defeated the dedupe check below
        // (tracked.sessionId === this._session3dId): all 6 addAllModels() call
        // sites re-processed every feature, and because pooled models are still
        // flagged visible the renderer created a SECOND primitive per feature
        // and left the first one in the scene. The result was every model drawn
        // twice — the older copy stranded at its first-pass height, which is
        // what looked like a second model "flying" above the terrain.
        if (this._sceneRef !== cesiumScene) {
            this._sceneRef = cesiumScene;
            this._session3dId = (this._session3dId || 0) + 1;
            this.resetLive();
            this._pendingAssets = 0;
            this._assetReadinessSeen = new WeakSet();
            this.modelPool.clear();
            // The camera listener is bound to the OLD scene's camera. Unhook so
            // hookCameraStreaming() re-binds to the new one; otherwise streaming
            // silently stops working after the first 3D session ends.
            this._cameraStreamingHooked = false;
            // A pass in flight belongs to the previous scene; its primitives are
            // about to be destroyed with it.
            this._placing = false;
            this._pendingSweep = false;
            if (this.clearPlainResults) this.clearPlainResults();
            if (debugConfig.enabled) console.log('🎯 New 3D session ' + this._session3dId + ' — tracking reset');
        }

        this.setLayerFilterTerrainVisible(this.activeOsmLayer === null);

        // Hook DEM tile loads once: models placed before MapTerhorn tiles were
        // decoded (elevation 0) must be re-seated on the ground when they arrive
        if (window.mapterhornTerrain && window.mapterhornTerrain.onTilesLoaded && !this._demRepositionHooked) {
            this._demRepositionHooked = true;
            window.mapterhornTerrain.onTilesLoaded(() => this.repositionModelsOnDem());
        }

        if (cesiumScene && cesiumScene.primitives) {
            try {
                // Start streaming: from now on, moving the camera releases what
                // falls outside unloadDistance instead of letting the scene
                // grow for the whole session.
                if (this.hookCameraStreaming) this.hookCameraStreaming();
                if (debugConfig.enabled) console.log('🎯 Cesium scene available, processing layers...');
                // One pass at a time: a second sweep arriving mid-pass (a new
                // query, the +3s retry) waits for this one instead of placing
                // the same features concurrently.
                if (this._placing) {
                    // A GeoJSON file can keep a sweep busy for a long time. When
                    // the user ticks 3DMR while that is happening, placing its
                    // layer now is the difference between the model appearing
                    // immediately and appearing after every GeoJSON feature.
                    if (options && options.priorityLayer) {
                        this.placeLayerImmediately(options.priorityLayer, cesiumScene);
                    }
                    this._pendingSweep = true;
                    return;
                }

                const layers = window.map.getLayers().getArray();
                const groups = this.collectPlaceGroups(layers, cesiumScene, []);
                // 3DMR is a small, explicitly enabled layer. Walk it before
                // large GeoJSON/OSM layers so its glbs are not queued behind
                // thousands of other features or lose the primitive budget race.
                groups.sort(function(a, b) {
                    const aPriority = a.layer && a.layer.get && a.layer.get('is3dmr') ? 0 : 1;
                    const bPriority = b.layer && b.layer.get && b.layer.get('is3dmr') ? 0 : 1;
                    return aPriority - bPriority;
                });
                const featureTotal = groups.reduce(function(count, group) { return count + group.features.length; }, 0);
                // Tell the panel the real total BEFORE any work starts, so the
                // percentage it shows is a percentage of something.
                this._progressTotal = featureTotal;
                if (window.loadingProgress && window.loadingProgress.phase) {
                    window.loadingProgress.phase('Placing 3D models');
                }
                if (window.loadingProgress && window.loadingProgress.total) {
                    window.loadingProgress.total(featureTotal);
                }
                this.runPlaceSlices(groups);
                if (debugConfig.enabled) console.log('🎯 Layer processing started (' + featureTotal + ' features)');
            } catch (error) {
                console.error('🎯 Model renderer error:', error);
            }
        } else if (debugConfig.enabled) {
            console.log('🎯 Cesium scene unavailable');
        }
    },

    // Re-seat tracked models on the DEM ground when new terrain tiles arrive.
    // Keeps the original rotation/tilt baked in the matrix and only updates the
    // translation height, so nothing flips when the elevation refines.
    repositionModelsOnDem: function() {
        if (isFlatGroundMode()) return;
        // No DEM source at all: sampleGroundElevation would answer 0 and we
        // would actively drag every model down to sea level. Do nothing.
        const hasDem = (window.terrainManager && window.terrainManager.getElevation) ||
                       (window.mapterhornTerrain && window.mapterhornTerrain.getElevation);
        if (!hasDem) return;
        if (!this.loadedModels || this.loadedModels.size === 0) return;
        if (!window.ol3d || !window.ol3d.getCesiumScene) return;

        let updated = 0;
        this.loadedModels.forEach((entry) => {
            try {
                if (!entry.feature) return;
                // Skip entries from older 3D sessions — their primitives were
                // destroyed with the previous scene and must not be touched.
                if (entry.sessionId !== undefined && entry.sessionId !== this._session3dId) return;
                if (isTunnelFeature(entry.feature)) return;
                if (entry.kind === 'texture') {
                    if (typeof entry.bridgeSurfaceHeight !== 'number' ||
                        !isFinite(entry.bridgeSurfaceHeight) || !entry.surfacePosition) return;
                    const surfacePosition = entry.surfacePosition;
                    const surfaceFeature = entry.surfaceFeature || entry.feature;
                    const groundHeight = entry.isUnderBridge
                        ? getUnderBridgeSurface(
                            surfaceFeature,
                            entry.bridgeFeature,
                            surfacePosition,
                            true
                        ).height
                        : sampleFeatureMedianGroundElevation(surfaceFeature, surfacePosition);
                    if (!isFinite(groundHeight)) return;
                    const refinedHeight = groundHeight + (entry.surfaceHeightOffset || 0);
                    const delta = refinedHeight - entry.bridgeSurfaceHeight;
                    if (Math.abs(delta) < 0.5) return;

                    const primitives = Array.isArray(entry.primitives)
                        ? entry.primitives
                        : (entry.primitives ? [entry.primitives] : []);
                    if (primitives.length > 0) {
                        const anchor = Cesium.Cartesian3.fromDegrees(surfacePosition[0], surfacePosition[1]);
                        const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(anchor, new Cesium.Cartesian3());
                        const translation = Cesium.Matrix4.fromTranslation(
                            Cesium.Cartesian3.multiplyByScalar(up, delta, new Cesium.Cartesian3())
                        );
                        primitives.forEach((primitive) => {
                            if (!primitive || !primitive.modelMatrix) return;
                            primitive.modelMatrix = Cesium.Matrix4.multiply(
                                translation,
                                primitive.modelMatrix,
                                new Cesium.Matrix4()
                            );
                        });
                    }
                    entry.bridgeSurfaceHeight = refinedHeight;
                    if (entry.isUnderBridge && entry.underBridgeKey) {
                        const surfaces = surfaceFeature.get('underBridgeSurfaces') || {};
                        const surface = surfaces[entry.underBridgeKey];
                        if (surface) surface.height = groundHeight;
                        surfaceFeature.set('underBridgeSurfaces', surfaces);
                    } else {
                        entry.feature.set('bridgeRefHeight', refinedHeight);
                    }
                    updated++;
                    return;
                }
                if (!entry.model) return;
                // Nothing is skipped here any more. Models used to be marked
                // CLAMP_TO_GROUND and skipped on that basis, but the clamp is a
                // no-op with the MapTerhorn provider (it exposes no
                // `availability`), so the skipped models were exactly the ones
                // that needed re-seating — they stayed frozen at elevation 0.
                // Rotation/tilt are preserved: only the translation is rewritten.
                const lon = entry.lon, lat = entry.lat;
                const heightOffset = (entry.heightOffset !== undefined && entry.heightOffset !== null)
                    ? entry.heightOffset
                    : (entry.feature.get('modelHeightOffset') || 0.0);
                const isBridge = (entry.isBridge !== undefined) ? entry.isBridge : isBridgeFeature(entry.feature);

                // Sample exactly the same way placement did. Reading
                // mapterhornTerrain directly here fought the placement path,
                // which prefers terrainManager (local GeoTIFF) when one is
                // loaded: the two sources disagreed and the model was dragged
                // between them on every tile callback. Same sampler, same answer.
                const referencePosition = isBridge
                    ? (entry.feature.get('bridgeRefPosition') || [lon, lat])
                    : (entry.isUnderBridge && entry.surfacePosition
                        ? entry.surfacePosition
                        : [lon, lat]);
                const demHeight = isBridge
                    ? sampleFeatureMedianGroundElevation(entry.feature, referencePosition)
                    : (entry.isUnderBridge
                        ? getUnderBridgeSurface(
                            entry.feature,
                            entry.bridgeFeature,
                            referencePosition,
                            true
                        ).height
                        : sampleGroundElevation(referencePosition[0], referencePosition[1]));
                if (demHeight === null || demHeight === undefined || !isFinite(demHeight)) return;
                if (isBridge) entry.feature.set('bridgeRefHeight', demHeight);
                if (entry.isUnderBridge && entry.underBridgeKey) {
                    const surfaceFeature = entry.surfaceFeature || entry.feature;
                    const surfaces = surfaceFeature.get('underBridgeSurfaces') || {};
                    const surface = surfaces[entry.underBridgeKey];
                    if (surface) surface.height = demHeight;
                    surfaceFeature.set('underBridgeSurfaces', surfaces);
                }
                // Re-seat must keep the floor the model was given at placement.
                const levelLift = indoorLevelLiftMeters(entry.feature, [lon, lat]);
                const totalHeight = heightOffset + levelLift + demHeight;

                const matrix = entry.model.modelMatrix;
                const translation = Cesium.Matrix4.getColumn(matrix, 3, new Cesium.Cartesian4());
                const currentHeight = Cesium.Cartographic.fromCartesian(
                    new Cesium.Cartesian3(translation.x, translation.y, translation.z)).height;
                if (!isFinite(currentHeight)) return;

                // Soft re-seat: only move when the correction is clearly beyond
                // sampling noise (0.5m). Corrections are safe in both directions
                // now that getElevation returns the RENDERED surface.
                const delta = totalHeight - currentHeight;
                if (Math.abs(delta) < 0.5) return;

                Cesium.Matrix4.setTranslation(
                    matrix,
                    Cesium.Cartesian3.fromDegrees(lon, lat, totalHeight),
                    matrix
                );
                updated++;
            } catch (e) { /* skip this model */ }
        });

        if (updated > 0 && debugConfig.enabled) {
            console.log(`🎯 Re-seated ${updated} model(s) on MapTerhorn DEM ground`);
        }
    },
};

window.addEventListener('mapterhornFlatGroundChanged', function () {
    const renderer = window.modelRenderer;
    if (!renderer || !renderer.loadedModels || !window.is3d ||
        !window.ol3d || !window.ol3d.getEnabled || !window.ol3d.getEnabled()) return;

    const scene = window.ol3d.getCesiumScene && window.ol3d.getCesiumScene();
    if (!scene) return;

    // Model matrices contain absolute DEM heights; changing terrain providers
    // alone does not move them. Recreate tracked primitives against the new datum.
    Array.from(renderer.loadedModels.keys()).forEach(function (key) {
        renderer.unloadEntry(key, scene);
    });
    renderer.addAllModels();
});

if (typeof debugConfig !== 'undefined' && debugConfig.enabled) {
    console.log('🎯 model_renderer.js loaded');
}

// A key search dispatches 'tagOverlayLoaded' once its Overpass results are
// parsed, and those results almost always arrive AFTER 3D mode was entered — the
// one-shot init below had already swept the layers and found nothing, because the
// query had not run yet. Nothing in the app listened for this event name (only
// 'tagQueryAdded', which value search fires and key search does not), so results
// loaded during a 3D session were never re-scanned and stayed flat.
//
// addAllModels() re-walks every layer and is idempotent: addModelForFeature()
// skips features already tracked in the current 3D session, and re-entering 3D
// bumps the session id. Same pattern as the tagQueryAdded/overlayFeaturesLoaded
// listeners in buildings.js.
window.addEventListener('tagOverlayLoaded', function () {
    if (window.is3d && window.ol3d && window.ol3d.getEnabled && window.ol3d.getEnabled()) {
        window.modelRenderer.addAllModels();
    }
});

// POI signs are built from the language CSV asynchronously: when the
// descriptions arrive (or the language changes), redraw the signs already in
// the scene so they show the current language instead of an empty description.
window.addEventListener('poiSignsReady', function () {
    if (window.modelRenderer && window.modelRenderer.refreshPoiSigns) {
        window.modelRenderer.refreshPoiSigns();
    }
});

// When 3D mode ends the Cesium scene is replaced on the next 3D session.
// All tracked primitives and pooled models from the old scene are dead:
// forget them so re-entering 3D rebuilds everything in the new scene
// instead of reusing primitives that belong to a destroyed scene.
window.addEventListener('ol3dDestroyed', function () {
    if (window.modelRenderer) {
        window.modelRenderer.resetLive();
        window.modelRenderer._session3dId = (window.modelRenderer._session3dId || 0) + 1;
        window.modelRenderer._pendingAssets = 0;
        window.modelRenderer._assetReadinessSeen = new WeakSet();
        window.modelRenderer._publishAssetReadiness();
        window.modelRenderer.modelPool.clear();
        window.modelRenderer._placing = false;
        window.modelRenderer._pendingSweep = false;
        // The draw-order hook lives on the scene's preUpdate event: detach it
        // from the dead scene and forget the nudges that were baked into it.
        if (window.modelRenderer._renderOrderRemove) {
            try { window.modelRenderer._renderOrderRemove(); } catch (e) { /* already gone */ }
        }
        window.modelRenderer._renderOrderRemove = null;
        window.modelRenderer._renderOrderScene = null;
        window.modelRenderer._renderOrderApplied = null;
                if (window.modelRenderer.clearPlainResults) window.modelRenderer.clearPlainResults();
        window.modelRenderer._locationTranslucencySaved = null;
        // Forget the dead scene so the next addAllModels() starts a new session
        // even if ol-cesium hands back an equivalent object.
        window.modelRenderer._sceneRef = null;
        if (debugConfig.enabled) console.log('🎯 Cleared model tracking after 3D mode ended');
    }
});

// How many models, textures and repetitions to allow.
// -----------------------------------------------------
// A hard number in memoryConfig is the wrong shape for this: the right ceiling
// depends on the machine, and the only way to find it is to watch the frame
// rate while raising it. Two overrides, neither requiring a file edit:
//
//   ?primitives=60000            in the URL, read once at load
//   modelRenderer.setBudget(60000)  in the console, takes effect immediately
//
// Both only raise the CEILING. The ranges that decide how much of the file is
// worth placing are separate numbers in memoryConfig (loadDistance,
// placementRangeFactor, unloadDistance) and are deliberately not reachable from
// the URL — changing those changes what the map looks like, which is a
// decision to make in the file rather than by typo in an address bar.
(function applyPrimitiveBudgetOverride() {
    if (typeof window === 'undefined' || !window.location) return;
    const deviceMemory = Number(window.navigator && window.navigator.deviceMemory) || 4;
    const deviceBudget = deviceMemory <= 2 ? 6000 : (deviceMemory <= 4 ? 14000 : (deviceMemory <= 8 ? 24000 : 30000));
    memoryConfig.maxLivePrimitives = Math.min(memoryConfig.maxLivePrimitives, deviceBudget);
    console.log('🎯 primitive budget set to ' + memoryConfig.maxLivePrimitives +
        ' for a device reporting ' + deviceMemory + ' GB of memory');
    var match = /[?&]primitives=(\d+)/.exec(window.location.search || '');
    if (!match) return;
    var requested = parseInt(match[1], 10);
    if (!isFinite(requested) || requested <= 0) return;
    memoryConfig.maxLivePrimitives = requested;
    console.log('🎯 primitive budget set to ' + requested + ' from the URL');
})();
