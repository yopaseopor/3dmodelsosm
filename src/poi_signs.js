/**
 * POI signs — colored 3D plaques for named Points of Interest.
 *
 * A sign is created for features that carry one of CATEGORY_KEYS and have a
 * name or a ref; a feature with neither is never signed. Highway roads and
 * paths count too (highway=residential, steps, elevator, ...), and a road
 * that is only known by its ref gets a sign showing that ref. It shows the
 * emoji, the feature name (or ref), the ref when the feature also has a
 * name, the OSM tag, and the tag definition taken from the per-language
 * `taginfo_simple_<lang>.csv` (English used as fallback).
 *
 * The emoji of a sign comes from `taginfo_simple_emoji.csv` (columns
 * key,value,emoji), so tags are connected to emojis by that file instead of
 * this one. A `name=<value>` row gives that one place its own emoji
 * (`name,Vila net,☀️`), and it wins over the category tag's emoji even when
 * the feature also has shop/amenity tags. Many rows there have no emoji at
 * all: those fall back to the `config.emoji` table below and finally to 📍.
 * When a row's third column is an image URL (http(s):// or data:image/) the
 * image is drawn on the sign in the same box an emoji would occupy.
 *
 * The fourth column, `geojson`, scopes a row to a polygon: when it names a
 * geojson file (e.g. `limit_molivent`, read from `src/`), the row only applies
 * to signs whose point is inside that polygon. A row with an empty column is
 * a global default, so the same CSV holds both the normal emoji of a tag and
 * the local look of that tag inside a district:
 *
 *   amenity,bench,🪑,              <- everywhere
 *   amenity,bench,🛋️,limit_molivent <- only inside src/limit_molivent.geojson
 *
 * Several zones can share a row by listing them with `;`. When zones overlap
 * the row further down the file wins. Unreadable files are ignored, so the
 * global rows keep applying and nothing breaks without a geojson.
 *
 * `taginfo_simple_ref.csv` (columns key,value,ref,colour,colour_tx,
 * colour_bg,geojson) paints the ref line of a sign as a plate in the road's
 * own colours, e.g. `highway,tertiary,C-246a,#F5D327,#000000,#F5D327,` for
 * black on yellow. A sign whose tag and ref have no row keeps the plain
 * white line, and the geojson column scopes a row exactly like it does in
 * the emoji table.
 *
 * Everything visual is configurable at runtime, and the letters are fully
 * customizable per line kind (`name`, `ref`, `tag`, `description`):
 *
 *   window.poiSigns.config.colors.amenity = '#ff0000';
 *   window.poiSigns.config.emoji['shop=pawnbroker'] = '💍';  // CSV fallback
 *   window.poiSigns.config.emoji.shop = '🛍️';
 *   window.poiSigns.config.showTag = false;
 *   // Letters: size, font, weight, style, colour, transform, spacing, shadow
 *   window.poiSigns.config.textSizePx = 20;
 *   window.poiSigns.config.fonts.name = 'Georgia, serif';
 *   window.poiSigns.config.fontWeights.name = 'bold';
 *   window.poiSigns.config.fontStyles.name = 'italic';
 *   window.poiSigns.config.textColors.name = '#ffe680';
 *   window.poiSigns.config.textTransform.name = 'uppercase';
 *   window.poiSigns.config.letterSpacingPx.name = 1;
 *   window.poiSigns.config.textShadow = {
 *       color: 'rgba(0,0,0,0.7)', blurPx: 2, offsetXPx: 1, offsetYPx: 1
 *   };
 *   // Sign size and content:
 *   window.poiSigns.config.signScale = 1.5;       // resize every sign
 *   window.poiSigns.config.displayWidthPx = 300;  // default on-screen width
 *   window.poiSigns.config.signMode = 'minimal';  // emoji + name + key=value
 *   window.poiSigns.config.showEmoji = true;      // false = no emoji
 *   window.poiSigns.config.showName = true;       // false = no name line
 *   window.poiSigns.config.showRef = true;        // false = no ref line
 *   window.poiSigns.config.showOperator = true;   // false = no operator line
 *   window.poiSigns.refresh();          // rebuild the signs already in 3D
 *
 * A `window.poiSignConfig` declared before this script loads is merged in, so
 * colours and emojis can also be set without touching this file.
 */
(function () {
    'use strict';

    const CATEGORY_KEYS = ['amenity', 'tourism', 'leisure', 'shop', 'office', 'highway'];

    const config = {
        // OSM keys that get a sign. Add keys here (e.g. 'historic') to make
        // signs for other families of features too; they use the default
        // colour unless an entry is added to `colors` as well.
        categories: CATEGORY_KEYS.slice(),

        // Per-key value filter: a key listed here only signs features whose
        // value is in its list. `highway` is restricted to the road/path kinds
        // worth a plaque (footway, cycleway, ... stay unsignposted). Remove a
        // key (or override it in window.poiSignConfig.values) to widen it.
        values: {
            highway: [
                'service', 'steps', 'escalator', 'elevator', 'unclassified',
                'pedestrian', 'living_street', 'residential', 'tertiary',
                'secondary', 'primary', 'trunk', 'motorway', 'track', 'path'
            ]
        },

        // One colour per OSM key; `default` is used for any other key.
        colors: {
            amenity: '#c2410c',
            tourism: '#1d4ed8',
            leisure: '#15803d',
            shop: '#7e22ce',
            office: '#475569',
            highway: '#334155',
            default: '#0f766e'
        },

        // Fallback emojis: `taginfo_simple_emoji.csv` is consulted first, and
        // this table only supplies entries that file has no emoji for.
        // `key=value` wins over `key`. An image URL is accepted wherever an
        // emoji is (drawn at emoji size), e.g. 'shop=bakery': 'https://…/bread.png'.
        // Entries declared in `window.poiSignConfig.emoji` win over the CSV.
        emoji: {
            'amenity=restaurant': '🍽️',
            'amenity=fast_food': '🍔',
            'amenity=cafe': '☕',
            'amenity=pub': '🍻',
            'amenity=bar': '🍸',
            'amenity=ice_cream': '🍦',
            'amenity=bank': '🏦',
            'amenity=atm': '🏧',
            'amenity=pharmacy': '💊',
            'amenity=hospital': '🏥',
            'amenity=clinic': '🏥',
            'amenity=doctors': '🩺',
            'amenity=dentist': '🦷',
            'amenity=veterinary': '🐾',
            'amenity=school': '🎓',
            'amenity=university': '🎓',
            'amenity=kindergarten': '🧒',
            'amenity=library': '📖',
            'amenity=cinema': '🎬',
            'amenity=theatre': '🎭',
            'amenity=nightclub': '🕺',
            'amenity=parking': '🅿️',
            'amenity=fuel': '⛽',
            'amenity=police': '👮',
            'amenity=fire_station': '🚒',
            'amenity=post_box': '📮',
            'amenity=post_office': '📬',
            'amenity=townhall': '🏛️',
            'amenity=place_of_worship': '⛪',
            'amenity=toilets': '🚻',
            'amenity=drinking_water': '🚰',
            'amenity=bench': '🪑',
            'amenity=waste_basket': '🗑️',
            'amenity=bicycle_parking': '🚲',
            'amenity=marketplace': '🧺',
            'amenity=community_centre': '🏘️',
            'tourism=hotel': '🏨',
            'tourism=guest_house': '🛏️',
            'tourism=hostel': '🛏️',
            'tourism=motel': '🏩',
            'tourism=museum': '🖼️',
            'tourism=attraction': '🎡',
            'tourism=zoo': '🦁',
            'tourism=aquarium': '🐠',
            'tourism=camp_site': '⛺',
            'tourism=information': 'ℹ️',
            'tourism=viewpoint': '👁️',
            'leisure=park': '🌳',
            'leisure=garden': '🌷',
            'leisure=playground': '🛝',
            'leisure=sports_centre': '⚽',
            'leisure=swimming_pool': '🏊',
            'leisure=fitness_centre': '🏋️',
            'leisure=stadium': '🏟️',
            'leisure=pitch': '🥅',
            'leisure=track': '🏃',
            'shop=supermarket': '🛒',
            'shop=convenience': '🛒',
            'shop=department_store': '🏬',
            'shop=mall': '🏬',
            'shop=bakery': '🥐',
            'shop=butcher': '🥩',
            'shop=greengrocer': '🥦',
            'shop=florist': '💐',
            'shop=clothes': '👕',
            'shop=shoes': '👠',
            'shop=electronics': '💻',
            'shop=books': '📚',
            'shop=chemist': '🧴',
            'shop=cosmetics': '💄',
            'shop=hairdresser': '💇',
            'shop=beauty': '💅',
            'shop=gift': '🎁',
            'shop=souvenir': '🎁',
            'shop=toys': '🧸',
            'shop=furniture': '🛋️',
            'shop=hardware': '🔧',
            'shop=jewelry': '💍',
            'shop=bicycle': '🚲',
            'shop=car': '🚗',
            'shop=car_repair': '🔧',
            'shop=laundry': '🧺',
            'shop=optician': '👓',
            'office=company': '💼',
            'office=government': '🏛️',
            'office=lawyer': '⚖️',
            'office=insurance': '📋',
            'office=estate_agent': '🏠',
            'highway=motorway': '🛣️',
            'highway=trunk': '🛣️',
            'highway=primary': '🛣️',
            'highway=secondary': '🛣️',
            'highway=tertiary': '🛣️',
            'highway=unclassified': '🛣️',
            'highway=residential': '🏘️',
            'highway=living_street': '🏘️',
            'highway=pedestrian': '🚶',
            'highway=service': '🛠️',
            'highway=track': '🚜',
            'highway=path': '🥾',
            'highway=steps': '🪜',
            'highway=escalator': '⬆️',
            'highway=elevator': '🛗',

            // Fallbacks per key
            amenity: '🏷️',
            tourism: '🧭',
            leisure: '🌳',
            shop: '🛍️',
            office: '💼',
            highway: '🛣️',
            default: '📍'
        },

        showTag: true,
        showDescription: true,
        // Sign content: 'full' shows all lines; 'minimal' shows only the
        // emoji and the name (label).
        signMode: 'minimal',        // 'full' | 'minimal'
        showEmoji: true,         // false = no emoji box
        showName: true,          // false = no name line
        showRef: true,           // false = no ref line
        showOperator: true,      // false = no operator line
        heightMeters: 4.4,          // plaque bottom above the ground
        // --- Sign layout (every value is in on-screen pixels) ---------------
        // Resize every sign at once: 1 = default, 1.5 = 50% bigger, 0.75 = smaller.
        signScale: 1,
        // Width of the plaque, and of its billboard. Narrower signs wrap the
        // text over more lines instead of shrinking the letters.
        displayWidthPx: 300,
        signHeightPx: 0,         // 0 = as tall as the content needs, >0 = fixed
        paddingPx: 11,           // inner margin of the plaque
        gapPx: 8,                // between the emoji box and the text column
        emojiWidthPx: 42,        // emoji glyph / image box
        emojiHeightPx: 42,
        textWidthPx: 0,          // 0 = all the room left inside the sign
        textHeightPx: 0,         // 0 = as tall as the text lines
        // Real text sizes in pixels (before signScale).
        textSizePx: 17,          // name line
        refSizePx: 13,           // ref line
        tagSizePx: 12,           // tag line (key=value)
        descriptionSizePx: 10,   // description line
        operatorSizePx: 10,      // operator line
        lineSpacingPx: 3,        // extra leading between wrapped lines
        radiusPx: 9,             // plaque corner radius
        borderWidthPx: 2,        // dark outline, 0 to drop it
        textAlign: 'left',       // 'left' | 'center' | 'right' in the text column
        textVerticalAlign: 'top',// 'top' | 'center' | 'bottom' inside textHeightPx
        // Letters: one font family, weight, style, colour, transform and
        // letter spacing per kind of line. Change them here or at runtime
        // with window.poiSigns.config (then call window.poiSigns.refresh())
        // or before this script loads with window.poiSignConfig.
        fonts: {
            name: 'Arial, sans-serif',
            ref: 'Arial, sans-serif',
            tag: 'cursive, Arial, sans-serif',
            description: 'Arial, sans-serif',
            operator: 'Arial, sans-serif'
        },
        fontWeights: {
            name: 'bold', ref: 'bold', tag: 'normal', description: 'normal',
            operator: 'normal'
        },
        // CSS font-style: 'normal' | 'italic' | 'oblique'.
        fontStyles: {
            name: 'normal', ref: 'normal', tag: 'normal', description: 'normal',
            operator: 'normal'
        },
        // Colour of each kind of text (CSS colours, alpha allowed).
        textColors: {
            name: '#ffffff',
            ref: '#ffffff',
            refPrefix: 'rgba(255,255,255,0.95)',
            tag: 'rgba(255,255,255,0.92)',
            description: 'rgba(255,255,255,0.9)',
            operator: 'rgba(255,255,255,0.9)',
            emoji: '#ffffff'
        },
        // Change the case of the letters: 'none' | 'uppercase' |
        // 'lowercase' | 'capitalize'.
        textTransform: {
            name: 'none', ref: 'none', tag: 'none', description: 'none',
            operator: 'none'
        },
        // Extra space between letters in on-screen pixels.
        letterSpacingPx: {
            name: 0, ref: 0, tag: 0, description: 0, operator: 0
        },
        // Shadow behind the letters (0 blur and 0 offsets = no shadow).
        textShadow: {
            color: 'rgba(0,0,0,0)',
            blurPx: 0,
            offsetXPx: 0,
            offsetYPx: 0
        },
        emojiFont: '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", Arial, sans-serif',
        // Nudge the sign towards the viewer in eye space so a sign mounted on
        // the wall of its own building is not swallowed by that wall's depth.
        // It stays depth-tested, so other buildings in front still hide it.
        // Signs are wide screen-facing quads, so a small offset is not enough:
        // seen at an angle the quad cuts back into the wall. Keep this around
        // half the sign's on-screen width (a few metres) and it clears it.
        depthOffsetMeters: 4.0,
        maxDescriptionChars: 220,
        // 0 = show all lines (the sign grows to fit the text).
        maxNameLines: 0,
        maxDescriptionLines: 0
    };

    // Emoji overrides copied from `window.poiSignConfig.emoji`: these win over
    // taginfo_simple_emoji.csv, while edits to config.emoji only fill its gaps.
    const userEmoji = {};

    // Merge a user config declared before this script.
    (function mergeUserConfig() {
        const user = window.poiSignConfig;
        if (!user || typeof user !== 'object') return;
        if (Array.isArray(user.categories)) config.categories = user.categories.slice();
        if (user.colors) Object.assign(config.colors, user.colors);
        if (user.values) Object.assign(config.values, user.values);
        if (user.emoji) {
            Object.assign(config.emoji, user.emoji);
            Object.assign(userEmoji, user.emoji);
        }
        ['showTag', 'showDescription', 'showEmoji', 'showName', 'showRef', 'showOperator',
            'signMode', 'signScale', 'heightMeters', 'displayWidthPx', 'depthOffsetMeters',
            'maxDescriptionChars', 'maxDescriptionLines', 'maxNameLines',
            'signHeightPx', 'paddingPx', 'gapPx', 'emojiWidthPx', 'emojiHeightPx',
            'textWidthPx', 'textHeightPx', 'textSizePx', 'refSizePx', 'tagSizePx',
            'descriptionSizePx', 'operatorSizePx', 'lineSpacingPx', 'radiusPx', 'borderWidthPx',
            'textAlign', 'textVerticalAlign', 'emojiFont'].forEach(function (key) {
                if (user[key] !== undefined) config[key] = user[key];
            });
        if (user.fonts) Object.assign(config.fonts, user.fonts);
        if (user.fontWeights) Object.assign(config.fontWeights, user.fontWeights);
        if (user.fontStyles) Object.assign(config.fontStyles, user.fontStyles);
        if (user.textColors) Object.assign(config.textColors, user.textColors);
        if (user.textTransform) Object.assign(config.textTransform, user.textTransform);
        if (user.letterSpacingPx) Object.assign(config.letterSpacingPx, user.letterSpacingPx);
        if (user.textShadow) Object.assign(config.textShadow, user.textShadow);
    })();

    // ---------------------------------------------------------------------
    // Per-language definitions from taginfo_simple_<lang>.csv
    // ---------------------------------------------------------------------
    const definitionsByLanguage = new Map();   // lang -> Map('key=value' -> definition)
    const loadingByLanguage = new Map();       // lang -> Promise
    let requestedLanguage = null;

    function getLanguage() {
        try {
            if (window.i18n && typeof window.i18n.getCurrentLanguage === 'function') {
                return window.i18n.getCurrentLanguage() || 'en';
            }
            const fromUrl = new URLSearchParams(window.location.search).get('lang');
            if (fromUrl) return fromUrl;
        } catch (e) { /* ignore */ }
        return 'en';
    }

    function parseCsvLine(line) {
        const values = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
                else inQuotes = !inQuotes;
            } else if (ch === ',' && !inQuotes) {
                values.push(current);
                current = '';
            } else {
                current += ch;
            }
        }
        values.push(current);
        return values;
    }

    function loadDefinitions(lang) {
        if (definitionsByLanguage.has(lang)) return Promise.resolve(definitionsByLanguage.get(lang));
        if (loadingByLanguage.has(lang)) return loadingByLanguage.get(lang);

        const promise = fetch(`taginfo_simple_${lang}.csv`)
            .then(function (response) {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.text();
            })
            .then(function (text) {
                const definitions = new Map();
                const lines = text.split(/\r?\n/);
                for (let i = 1; i < lines.length; i++) {
                    const line = lines[i];
                    if (!line) continue;
                    const values = parseCsvLine(line);
                    if (values.length < 3) continue;
                    const key = values[0].trim();
                    const value = values[1].trim();
                    const definition = values[2].trim();
                    if (!key || !value) continue;
                    definitions.set(`${key}=${value}`, definition);
                }
                definitionsByLanguage.set(lang, definitions);
                return definitions;
            })
            .catch(function (error) {
                console.warn(`🏷️ POI signs: could not load taginfo_simple_${lang}.csv`, error);
                const empty = new Map();
                definitionsByLanguage.set(lang, empty);
                return empty;
            })
            .then(function (definitions) {
                loadingByLanguage.delete(lang);
                return definitions;
            });

        loadingByLanguage.set(lang, promise);
        return promise;
    }

    function lookupDescription(tag, lang) {
        const current = definitionsByLanguage.get(lang);
        if (current && current.has(tag)) return current.get(tag);
        if (lang !== 'en') {
            const english = definitionsByLanguage.get('en');
            if (english && english.has(tag)) return english.get(tag);
        }
        return '';
    }

    function refreshAll() {
        window.dispatchEvent(new CustomEvent('poiSignsReady', { detail: { language: getLanguage() } }));
    }

    // ---------------------------------------------------------------------
    // Emojis from taginfo_simple_emoji.csv (key,value,emoji,geojson)
    //
    // This file connects every tag to the emoji its sign shows. Rows whose
    // third column is empty simply have no emoji, which is not an error: the
    // config table is used instead. A third column that is an image URL is
    // loaded and drawn in the emoji's box, so signs can carry small pictures.
    // A fourth column names a geojson polygon, which scopes the row to signs
    // inside it; rows with an empty fourth column are the global defaults.
    // ---------------------------------------------------------------------
    let emojiByTag = null;         // Map('key=value' -> emoji | image URL)
    let emojiByName = null;        // Map(lowercased name -> emoji | image URL)
    let emojiByZone = null;        // Map(geojson -> Map('key=value' -> emoji | image URL))
    let emojiByNameByZone = null;  // Map(geojson -> Map(lowercased name -> emoji | image URL))
    let emojiTablePromise = null;

    /**
     * Comparison key for names in the CSV: case, decorative apostrophes
     * (`Trebol’s` vs `Trebol's`), accents and extra spaces all ignored.
     */
    function normalizeEmojiName(text) {
        return String(text === undefined || text === null ? '' : text)
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[\u2018\u2019\u201B\u02BC\u2032`\u00B4]/g, "'")
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    function parseEmojiTable(text) {
        const table = new Map();
        const byName = new Map();
        const byZone = new Map();
        const byZoneName = new Map();
        const lines = text.split(/\r?\n/);
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            if (!line) continue;
            const values = parseCsvLine(line);
            if (values.length < 3) continue;
            const key = values[0].trim();
            const value = values[1].trim();
            const emoji = values[2].trim();
            if (!key || !value || !emoji) continue;

            // Fourth column: geojson polygons the row is limited to. Empty
            // means the row is a default and applies everywhere.
            const zones = String(values[3] || '').split(';')
                .map(function (zone) { return zone.trim(); })
                .filter(Boolean);
            if (zones.length) {
                zones.forEach(function (zone) {
                    if (!byZone.has(zone)) byZone.set(zone, new Map());
                    byZone.get(zone).set(`${key}=${value}`, emoji);
                    if (key === 'name') {
                        if (!byZoneName.has(zone)) byZoneName.set(zone, new Map());
                        byZoneName.get(zone).set(normalizeEmojiName(value), emoji);
                    }
                });
                continue;
            }

            table.set(`${key}=${value}`, emoji);
            // `name=<value>` rows give one place its own emoji (Vila net -> ☀️).
            if (key === 'name') byName.set(normalizeEmojiName(value), emoji);
        }
        emojiByName = byName;
        emojiByZone = byZone;
        emojiByNameByZone = byZoneName;
        return table;
    }

    function loadEmojiTable() {
        if (emojiTablePromise) return emojiTablePromise;
        emojiTablePromise = fetch('taginfo_simple_emoji.csv')
            .then(function (response) {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.text();
            })
            .then(function (text) {
                emojiByTag = parseEmojiTable(text);
                // Rows in the geojson column name polygon files: read them so
                // the signs can be checked against them once they are in.
                const zones = loadEmojiZones();
                // Images are painted synchronously into the sign canvas, so
                // fetch them now; signs built before one arrives fall back to
                // an emoji and are rebuilt when it lands. Config entries can
                // be image URLs too, so preload those as well.
                const values = Array.from(emojiByTag.values());
                if (emojiByZone) {
                    emojiByZone.forEach(function (rows) {
                        rows.forEach(function (emoji) { values.push(emoji); });
                    });
                }
                Object.keys(config.emoji || {}).forEach(function (key) {
                    values.push(config.emoji[key]);
                });
                return preloadEmojiImages(values).then(function () { return zones; });
            })
            .catch(function (error) {
                console.warn('🏷️ POI signs: could not load taginfo_simple_emoji.csv', error);
                if (!emojiByTag) emojiByTag = new Map();
            });
        return emojiTablePromise;
    }

    /** True when an emoji cell holds an image URL instead of an emoji. */
    function isImageUrl(text) {
        const value = String(text === undefined || text === null ? '' : text).trim();
        return /^https?:\/\//i.test(value) ||
            /^\/\//.test(value) ||
            /^data:image\//i.test(value) ||
            /\.(png|jpe?g|gif|svg|webp|avif)(\?|#|$)/i.test(value);
    }

    const EMOJI_IMAGES = new Map();    // url -> { status, image }
    const EMOJI_IMAGE_TIMEOUT_MS = 10000;

    /** Start loading an emoji image once; never returns a rejected promise. */
    function loadEmojiImage(url) {
        const entry = EMOJI_IMAGES.get(url);
        if (entry) return entry.done;
        const record = { status: 'loading', image: null, done: null };
        EMOJI_IMAGES.set(url, record);
        record.done = new Promise(function (resolve) {
            let settled = false;
            const finish = function (status) {
                if (settled) return;
                settled = true;
                record.status = status;
                resolve(record);
                // The sign was drawn with a text emoji: repaint it with the image.
                if (status === 'ready') scheduleEmojiRefresh();
            };
            const image = new Image();
            image.crossOrigin = 'anonymous';
            image.onload = function () { record.image = image; finish('ready'); };
            image.onerror = function () { finish('error'); };
            image.src = url;
            setTimeout(function () { finish('error'); }, EMOJI_IMAGE_TIMEOUT_MS);
        });
        return record.done;
    }

    /** Loaded image for a URL, or null while it is still pending or broken. */
    function getEmojiImage(url) {
        const entry = EMOJI_IMAGES.get(url);
        if (!entry) {
            loadEmojiImage(url);
            return null;
        }
        return entry.status === 'ready' ? entry.image : null;
    }

    function preloadEmojiImages(values) {
        const jobs = [];
        const seen = new Set();
        values.forEach(function (value) {
            if (!isImageUrl(value) || seen.has(value)) return;
            seen.add(value);
            if (!EMOJI_IMAGES.has(value)) loadEmojiImage(value);
            jobs.push(loadEmojiImage(value));
        });
        return Promise.all(jobs);
    }

    /** A cross-origin image without CORS headers taints the sign canvas. */
    function markEmojiImageUnusable(url) {
        const entry = EMOJI_IMAGES.get(url);
        if (entry) {
            entry.status = 'error';
            entry.image = null;
        }
        clearImageCache();
    }

    let emojiRefreshTimer = null;
    function scheduleEmojiRefresh() {
        if (emojiRefreshTimer) return;
        emojiRefreshTimer = setTimeout(function () {
            emojiRefreshTimer = null;
            clearImageCache();
            refreshAll();
        }, 250);
    }

    // ---------------------------------------------------------------------
    // Emoji zones: the fourth CSV column
    //
    // A row like `amenity,bench,🛋️,limit_molivent` only applies inside
    // src/limit_molivent.geojson; everywhere else the bench keeps its global
    // emoji. Files are read with OpenLayers and tested with
    // geometry.intersectsCoordinate(lonLat), the same test the 3D model zones
    // use, so a district looks the same for models and signs.
    // ---------------------------------------------------------------------
    const zoneGeometries = new Map();  // geojson name -> [geometry] | null
    const zonePending = new Map();     // geojson name -> Promise

    /** URL of a geojson named in the CSV: bare names live next to this file. */
    function zoneUrl(name) {
        const clean = String(name || '').trim();
        if (!clean) return '';
        if (/^(https?:)?\/\//i.test(clean) || clean.indexOf('/') !== -1) return clean;
        return 'src/' + (/\.geojson$/i.test(clean) ? clean : clean + '.geojson');
    }

    /** Load one zone geometry once; failures are cached and never retried. */
    function loadEmojiZone(name) {
        if (zoneGeometries.has(name)) return Promise.resolve(zoneGeometries.get(name));
        if (zonePending.has(name)) return zonePending.get(name);

        const url = zoneUrl(name);
        const promise = fetch(url)
            .then(function (response) {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.json();
            })
            .then(function (data) {
                if (typeof ol === 'undefined' || !ol.format || !ol.format.GeoJSON) {
                    throw new Error('OpenLayers GeoJSON reader not available');
                }
                // No featureProjection: the coordinates stay lon/lat, so they
                // can be compared with the sign's own ol.proj.toLonLat() point.
                const features = new ol.format.GeoJSON().readFeatures(data);
                const geometries = [];
                features.forEach(function (feature) {
                    const geometry = feature && typeof feature.getGeometry === 'function'
                        ? feature.getGeometry() : null;
                    if (geometry && typeof geometry.intersectsCoordinate === 'function') {
                        geometries.push(geometry);
                    }
                });
                if (!geometries.length) throw new Error('no polygon in the file');
                zoneGeometries.set(name, geometries);
                return geometries;
            })
            .catch(function (error) {
                // A missing or broken zone file must not break the signs: its
                // rows are ignored and the global rows keep applying.
                zoneGeometries.set(name, null);
                console.warn('🏷️ POI signs: zone geojson "' + url +
                    '" not loaded, its emoji rows are ignored', error);
                return null;
            })
            .then(function (geometries) {
                zonePending.delete(name);
                return geometries;
            });

        zonePending.set(name, promise);
        return promise;
    }

    /** Load every geojson named in the emoji table; signs refresh when done. */
    function loadEmojiZones() {
        if (!emojiByZone || !emojiByZone.size) return Promise.resolve([]);
        const jobs = Array.from(emojiByZone.keys()).map(loadEmojiZone);
        return Promise.all(jobs).then(function (results) {
            // Signs placed before the polygons arrived were drawn with the
            // global rows; rebuild them now that the zones can be tested.
            if (results.some(Boolean)) scheduleEmojiRefresh();
            return results;
        });
    }

    // ---------------------------------------------------------------------
    // Ref colours from taginfo_simple_ref.csv
    //
    // Columns: key,value,ref,colour,colour_tx,colour_bg,geojson. A row paints
    // the `ref` line of a sign as a small plate in the road's own colours, so
    // `highway,tertiary,C-246a,#F5D327,#000000,#F5D327,` draws `ref C-246a`
    // black on yellow, but only on tertiary roads. A sign whose tag and ref
    // have no row keeps the plain white line.
    //
    // `value` and `ref` accept semicolon lists (`C-246a;C-246b`), an empty
    // `value` matches every value of the key, and an empty `key` matches any
    // tag. The geojson column scopes a row like the emoji table does, and a
    // row further down the file wins when two rows match.
    // ---------------------------------------------------------------------
    let refColours = null;         // Map('tag|REF' -> {colour, tx, bg}), tag '*' = any
    let refColoursByZone = null;   // Map(geojson -> Map('tag|REF' -> colours))
    let refTablePromise = null;

    /** Comparison key for refs: case, extra spaces and the like ignored. */
    function normalizeRef(text) {
        return String(text === undefined || text === null ? '' : text)
            .replace(/\s+/g, ' ').trim().toUpperCase();
    }

    /** A CSS colour from the CSV, or '' when the cell is not one. */
    function csvColour(text) {
        const value = String(text === undefined || text === null ? '' : text).trim();
        if (!value) return '';
        if (/^#[0-9a-f]{3,8}$/i.test(value)) return value;
        if (/^(rgb|hsl)a?\(/i.test(value)) return value;
        if (/^[a-z]+$/i.test(value)) return value;
        return '';
    }

    function parseRefTable(text) {
        const table = new Map();
        const byZone = new Map();
        const zones = new Set();
        const lines = text.split(/\r?\n/);
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            if (!line) continue;
            const values = parseCsvLine(line);
            if (values.length < 3) continue;
            const key = values[0].trim();
            const value = values[1].trim();
            const row = {
                colour: csvColour(values[3]),
                tx: csvColour(values[4]),
                bg: csvColour(values[5])
            };
            if (!row.colour && !row.tx && !row.bg) continue;
            const zone = String(values[6] || '').trim();
            // Tags this row applies to: 'key=value' (value can be a list),
            // 'key=*' for every value of the key, or '*' for any tag.
            const tagIds = key
                ? (value
                    ? value.split(';').map(function (item) {
                        const clean = item.trim();
                        return clean ? `${key}=${clean}` : '';
                    }).filter(Boolean)
                    : [`${key}=*`])
                : ['*'];
            values[2].split(';').forEach(function (refValue) {
                const ref = normalizeRef(refValue);
                if (!ref) return;
                tagIds.forEach(function (tagId) {
                    const id = `${tagId}|${ref}`;
                    if (!zone) { table.set(id, row); return; }
                    if (!byZone.has(zone)) byZone.set(zone, new Map());
                    byZone.get(zone).set(id, row);
                    zones.add(zone);
                });
            });
        }
        refColoursByZone = byZone;
        return { table: table, zones: Array.from(zones) };
    }

    function loadRefTable() {
        if (refTablePromise) return refTablePromise;
        refTablePromise = fetch('taginfo_simple_ref.csv')
            .then(function (response) {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.text();
            })
            .then(function (text) {
                const parsed = parseRefTable(text);
                refColours = parsed.table;
                // The zone files decide whether a row applies: read them now.
                return Promise.all(parsed.zones.map(loadEmojiZone)).then(function (loaded) {
                    if (loaded.some(Boolean)) scheduleEmojiRefresh();
                });
            })
            .catch(function (error) {
                // No table (or a broken one): every sign keeps the default
                // white ref line.
                console.warn('🏷️ POI signs: could not load taginfo_simple_ref.csv', error);
                if (!refColours) refColours = new Map();
                if (!refColoursByZone) refColoursByZone = new Map();
            });
        return refTablePromise;
    }

    /**
     * Colours of a ref from taginfo_simple_ref.csv, zone rows first.
     * @param {string} ref the feature's ref tag
     * @param {string} tag its category tag, as 'key=value'
     * @param {object} feature feature the sign belongs to (for the zones)
     * @returns {{colour:string, tx:string, bg:string}|null} null when no row
     */
    function refColoursFor(ref, tag, feature) {
        const wanted = normalizeRef(ref);
        if (!wanted || !refColours) return null;
        // Most specific row first: this tag and ref, then the key alone, then
        // a row that is not limited to a tag at all.
        const tagKey = String(tag || '').split('=')[0];
        const ids = [];
        if (tag) ids.push(`${tag}|${wanted}`);
        if (tagKey) ids.push(`${tagKey}=*|${wanted}`);
        ids.push(`*|${wanted}`);

        const pick = function (rows) {
            for (let i = 0; i < ids.length; i++) {
                if (rows.has(ids[i])) return rows.get(ids[i]);
            }
            return null;
        };

        if (refColoursByZone && refColoursByZone.size) {
            const point = featureLonLat(feature);
            if (point) {
                let found = null;
                refColoursByZone.forEach(function (rows, zone) {
                    const geometries = zoneGeometries.get(zone);
                    if (!geometries) return;
                    const inside = geometries.some(function (geometry) {
                        return geometry.intersectsCoordinate(point);
                    });
                    if (!inside) return;
                    const row = pick(rows);
                    if (row) found = row;
                });
                if (found) return found;
            }
        }
        return pick(refColours);
    }

    /** Point of a feature in lon/lat, the projection zone files are read in. */
    function featureLonLat(feature) {
        try {
            const geometry = feature && typeof feature.getGeometry === 'function'
                ? feature.getGeometry() : null;
            if (!geometry) return null;
            let coords = null;
            const type = typeof geometry.getType === 'function' ? geometry.getType() : '';
            if (type === 'Point') {
                coords = geometry.getCoordinates();
            } else if ((type === 'LineString' || type === 'MultiLineString') &&
                typeof geometry.getCoordinates === 'function') {
                // Same anchor as the sign: middle of the longest part (see
                // addPoiSign, which signs the road at that coordinate).
                const parts = type === 'LineString'
                    ? [geometry.getCoordinates()]
                    : geometry.getCoordinates();
                let longest = null;
                for (let i = 0; i < (parts || []).length; i++) {
                    if (parts[i] && (!longest || parts[i].length > longest.length)) longest = parts[i];
                }
                if (longest && longest.length) coords = longest[Math.floor(longest.length / 2)];
            } else if (typeof geometry.getExtent === 'function') {
                // Areas use their bbox centre, like their signs do.
                const extent = geometry.getExtent();
                coords = [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2];
            }
            if (!coords) return null;
            if (typeof ol !== 'undefined' && ol.proj && typeof ol.proj.toLonLat === 'function') {
                coords = ol.proj.toLonLat(coords);
            }
            return coords;
        } catch (error) { /* not an OL feature */ }
        return null;
    }

    /**
     * Emoji rows of every zone containing the feature, merged: a later row in
     * the CSV overrides an earlier one, and every zone row overrides the
     * global rows.
     * @returns {{tags: Map<string,string>, names: Map<string,string>}|null}
     */
    function emojiZoneRows(feature) {
        if (!emojiByZone || !emojiByZone.size) return null;
        const point = featureLonLat(feature);
        if (!point) return null;

        let tags = null;
        let names = null;
        emojiByZone.forEach(function (rows, name) {
            const geometries = zoneGeometries.get(name);
            if (!geometries) return;
            const inside = geometries.some(function (geometry) {
                return geometry.intersectsCoordinate(point);
            });
            if (!inside) return;
            rows.forEach(function (emoji, tag) {
                tags = tags || new Map();
                tags.set(tag, emoji);
            });
            const nameRows = emojiByNameByZone.get(name);
            if (nameRows) {
                nameRows.forEach(function (emoji, key) {
                    names = names || new Map();
                    names.set(key, emoji);
                });
            }
        });
        return tags || names ? { tags: tags || new Map(), names: names || new Map() } : null;
    }

    /** Zone emoji for a tag, or '' when the zone does not override it. */
    function zoneEmoji(zone, key, value) {
        if (!zone || !zone.tags) return '';
        return zone.tags.get(`${key}=${value}`) || '';
    }

    /** Load the current language (plus English fallback) and tell the renderer. */
    function load(language) {
        const lang = language || getLanguage();
        if (requestedLanguage === lang && definitionsByLanguage.has(lang)) return Promise.resolve();
        requestedLanguage = lang;
        const jobs = [loadDefinitions(lang), loadEmojiTable(), loadRefTable()];
        if (lang !== 'en') jobs.push(loadDefinitions('en'));
        return Promise.all(jobs).then(function () { refreshAll(); });
    }

    // ---------------------------------------------------------------------
    // Sign data
    // ---------------------------------------------------------------------
    function getTags(feature) {
        try {
            if (feature && typeof feature.getProperties === 'function') {
                return feature.getProperties() || {};
            }
        } catch (e) { /* not an OL feature */ }
        return {};
    }

    function pickCategory(tags) {
        const keys = Array.isArray(config.categories) ? config.categories : CATEGORY_KEYS;
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const value = tags[key];
            if (value === undefined || value === null || String(value).trim() === '') continue;
            const clean = String(value).trim();
            // A key can be limited to some of its values (highway=residential,
            // motorway, ...): other values of that key get no sign.
            const allowed = config.values && config.values[key];
            if (Array.isArray(allowed) && allowed.indexOf(clean) === -1) continue;
            return { key: key, value: clean };
        }
        return null;
    }

    /** Emoji for a tag from taginfo_simple_emoji.csv, or '' when it has none. */
    function emojiFromTable(key, value) {
        if (!emojiByTag) return '';
        const direct = emojiByTag.get(`${key}=${value}`);
        if (direct) return direct;
        // Values can be semicolon lists ('cafe;bar', 'bakery;pastry')
        const first = String(value).split(';')[0].trim();
        if (first && first !== value) {
            const fromFirst = emojiByTag.get(`${key}=${first}`);
            if (fromFirst) return fromFirst;
        }
        return '';
    }

    /**
     * Emoji (or image URL) for a feature's own name, from a `name=<value>` row
     * in the CSV. Every spelling of the name is tried (the one shown on the
     * sign, plain `name`, then `name:*`), compared case-insensitively.
     * @param {string|string[]} names one name or a list of candidates
     * @param {{names: Map<string,string>}|null} zone rows of the zones the
     *        feature is inside, checked before the global rows
     * @returns {string} '' when no name has a row
     */
    function emojiFromName(names, zone) {
        const list = Array.isArray(names) ? names : [names];
        for (let i = 0; i < list.length; i++) {
            const name = cleanText(list[i]);
            if (!name) continue;
            const normalized = normalizeEmojiName(name);
            const zonal = zone && zone.names ? zone.names.get(normalized) : '';
            if (zonal) return zonal;
            const override = userEmoji[`name=${name}`];
            if (override) return override;
            if (emojiByName) {
                const fromTable = emojiByName.get(normalized);
                if (fromTable) return fromTable;
            }
        }
        return '';
    }

    /** Fallback emoji for a tag: no CSV entry, so use the config table. */
    function fallbackEmoji(key, value) {
        const emoji = config.emoji || {};
        // An entry may itself be an image URL, which cannot be drawn as text:
        // skip those and keep looking, so a broken image still shows something.
        const candidates = [
            userEmoji[`${key}=${value}`], userEmoji[key],
            emoji[`${key}=${value}`], emoji[key],
            emoji.default, '📍'
        ];
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (candidate && !isImageUrl(candidate)) return candidate;
        }
        return '📍';
    }

    /**
     * Emoji (or image URL) for a tag: zone row, user override, CSV, config.
     */
    function pickEmoji(key, value, zone) {
        return zoneEmoji(zone, key, value) ||
            userEmoji[`${key}=${value}`] || userEmoji[key] ||
            emojiFromTable(key, value) || fallbackEmoji(key, value);
    }

    function cleanText(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/\\t/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    /**
     * Describe a feature as a sign, or return null when it is not a POI.
     * @returns {{key:string,value:string,tag:string,name:string,ref:string,
     *            refColour:{colour:string,tx:string,bg:string}|null,
     *            emoji:string, emojiImage:Image|null, color:string,
     *            description:string, language:string}|null}
     */
    function describe(feature) {
        const tags = getTags(feature);
        const category = pickCategory(tags);
        if (!category) return null;

        const language = getLanguage();
        let name = cleanText(
            tags[`name:${language}`] ||
            tags.name ||
            tags['name:en'] ||
            '');

        // Roads and paths are often known by their ref only (N-II, C-31).
        const ref = cleanText(tags.ref);
        const operator = cleanText(tags.operator);
        if (!name) name = ref;

        // A sign needs a name or a ref: a plaque with only a tag and a
        // definition is noise, and the request is signs for named POIs.
        if (!name) return null;

        const tag = `${category.key}=${category.value}`;
        // Road colours of this tag and ref (taginfo_simple_ref.csv), or null
        // to keep the default white ref line.
        const refColour = refColoursFor(ref, tag, feature);

        let description = cleanText(lookupDescription(tag, language));
        if (description === tag) description = '';
        if (description.length > config.maxDescriptionChars) {
            description = description.slice(0, config.maxDescriptionChars).replace(/\s+\S*$/, '') + '…';
        }

        // The emoji may be an image URL: use the loaded image, and a text
        // emoji in the meantime (or if the image never arrives).
        //
        // Order: a row of the zones the feature is inside (fourth CSV column
        // naming a geojson), an explicit override for this very tag, the emoji
        // of the feature's name (`name,Vila net,☀️`), then the category tag
        // (shop, amenity, ...). A sign for a named place shows the name's
        // emoji even when it also has shop/amenity tags. Any spelling of the
        // name can carry the row, so `name:ca` matches a CSV `name` row too.
        const nameCandidates = [name, tags.name];
        Object.keys(tags).forEach(function (key) {
            if (key.indexOf('name:') === 0) nameCandidates.push(tags[key]);
        });
        const zone = emojiZoneRows(feature);
        // highway=steps with conveying=* is an escalator: give it its own
        // emoji, while the tag line still shows highway=steps.
        const escalator = category.key === 'highway' &&
            category.value === 'steps' &&
            /^(yes|forward|backward)$/.test(cleanText(tags.conveying));
        const emojiValue = escalator ? 'escalator' : category.value;
        const picked = zoneEmoji(zone, category.key, category.value) ||
            zoneEmoji(zone, category.key, emojiValue) ||
            userEmoji[tag] ||
            (escalator ? userEmoji[`${category.key}=${emojiValue}`] : '') ||
            emojiFromName(nameCandidates, zone) ||
            pickEmoji(category.key, emojiValue, zone);
        const emojiImage = isImageUrl(picked) ? getEmojiImage(picked) : null;
        const emoji = isImageUrl(picked) ? fallbackEmoji(category.key, emojiValue) : picked;

        return {
            key: category.key,
            value: category.value,
            tag: tag,
            name: name,
            ref: ref,
            operator: operator,
            refColour: refColour,
            emoji: emoji,
            emojiImage: emojiImage,
            color: config.colors[category.key] || config.colors.default,
            description: description,
            language: language
        };
    }

    // ---------------------------------------------------------------------
    // Canvas
    // ---------------------------------------------------------------------
    const imageCache = new Map();
    const IMAGE_CACHE_LIMIT = 1200;

    // Every cached sign is a base64 PNG data URL, i.e. real bytes in the JS
    // heap, and a big city can reference thousands of distinct signs. The
    // central budget manager keeps the count and byte cost, and evicts the
    // least recently drawn signs when either limit is passed.
    const imageBudget = window.resourceBudget && window.resourceBudget.account
        ? window.resourceBudget.account('signImages', {
            label: 'POI sign images',
            unit: 'images',
            budgetCount: IMAGE_CACHE_LIMIT,
            budgetBytes: 48 * 1024 * 1024,
            priority: 60,          // cheap to rebuild: trimmed early under pressure
            evict: evictSignImages
        })
        : null;

    /** Drop the oldest sign images until the requested amount is freed. */
    function evictSignImages(needBytes, needCount) {
        const wantBytes = Math.max(0, Number(needBytes) || 0);
        const wantCount = Math.max(0, Number(needCount) || 0);
        let freed = 0;
        let removed = 0;
        for (const key of imageCache.keys()) {
            if (removed >= wantCount && freed >= wantBytes) break;
            const entry = imageCache.get(key);
            imageCache.delete(key);
            if (imageBudget) imageBudget.remove(key);
            freed += (entry && entry.bytes) || 0;
            removed++;
        }
        return freed;
    }

    function clearImageCache() {
        imageCache.clear();
        if (imageBudget) imageBudget.clear();
    }

    // Layout is written in on-screen pixels; the canvas is painted this many
    // times larger so the text stays sharp when Cesium scales the billboard
    // down to displayWidthPx.
    const RENDER_SCALE = 3;

    /** A config number, or `fallback` when it is missing/not a finite number. */
    function num(value, fallback) {
        return typeof value === 'number' && isFinite(value) ? value : fallback;
    }

    function wrapLines(ctx, text, maxWidth, maxLines) {
        const words = String(text).split(/\s+/).filter(Boolean);
        const lines = [];
        let line = '';
        let truncated = false;
        const limit = maxLines > 0 ? maxLines : Infinity;
        for (let i = 0; i < words.length; i++) {
            const candidate = line ? line + ' ' + words[i] : words[i];
            if (ctx.measureText(candidate).width <= maxWidth || !line) {
                line = candidate;
            } else {
                lines.push(line);
                line = words[i];
                if (lines.length >= limit) { truncated = true; break; }
            }
        }
        if (line && lines.length < limit) lines.push(line);
        else if (line) truncated = true;
        if (truncated && lines.length) {
            // mark truncation without losing the last visible word
            const last = lines[lines.length - 1];
            if (ctx.measureText(last + ' …').width <= maxWidth) lines[lines.length - 1] = last + ' …';
        }
        return lines;
    }

    /** Split a name into exactly `lineCount` lines when it has enough words. */
    function splitNameLines(ctx, text, maxWidth, lineCount) {
        if (!(lineCount > 0)) return wrapLines(ctx, text, maxWidth, 0);
        const words = String(text).split(/\s+/).filter(Boolean);
        if (!words.length) return [];
        const target = Math.min(lineCount, words.length);
        const lines = [];
        for (let i = 0; i < target; i++) {
            const start = Math.floor(i * words.length / target);
            const end = Math.floor((i + 1) * words.length / target);
            lines.push(words.slice(start, end).join(' '));
        }
        if (lines.every(function (line) { return ctx.measureText(line).width <= maxWidth; })) {
            return lines;
        }
        return wrapLines(ctx, text, maxWidth, lineCount);
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    /**
     * Paint an emoji image inside a box, keeping its aspect ratio.
     * All arguments are in canvas pixels.
     * @param {CanvasRenderingContext2D} ctx
     * @param {HTMLImageElement} image
     * @param {number} x left edge of the box
     * @param {number} y top edge of the box
     * @param {number} boxWidth
     * @param {number} boxHeight
     */
    function drawEmojiImage(ctx, image, x, y, boxWidth, boxHeight) {
        const imageWidth = image.naturalWidth || image.width;
        const imageHeight = image.naturalHeight || image.height;
        if (!imageWidth || !imageHeight) return;
        const scale = Math.min(boxWidth / imageWidth, boxHeight / imageHeight);
        const drawWidth = imageWidth * scale;
        const drawHeight = imageHeight * scale;
        ctx.drawImage(
            image,
            x + (boxWidth - drawWidth) / 2,
            y + (boxHeight - drawHeight) / 2,
            drawWidth,
            drawHeight);
    }

    /**
     * Build (or reuse) the sign image.
     * @returns {{dataUrl:string,width:number,height:number}|null}
     */
    function buildImage(info) {
        if (!info) return null;
        const layout = {
            displayWidthPx: config.displayWidthPx,
            signHeightPx: config.signHeightPx,
            paddingPx: config.paddingPx,
            gapPx: config.gapPx,
            emojiWidthPx: config.emojiWidthPx,
            emojiHeightPx: config.emojiHeightPx,
            textWidthPx: config.textWidthPx,
            textHeightPx: config.textHeightPx,
            textSizePx: config.textSizePx,
            refSizePx: config.refSizePx,
            tagSizePx: config.tagSizePx,
            descriptionSizePx: config.descriptionSizePx,
            operatorSizePx: config.operatorSizePx,
            lineSpacingPx: config.lineSpacingPx,
            radiusPx: config.radiusPx,
            borderWidthPx: config.borderWidthPx,
            textAlign: config.textAlign,
            textVerticalAlign: config.textVerticalAlign,
            maxNameLines: config.maxNameLines,
            maxDescriptionLines: config.maxDescriptionLines,
            signMode: config.signMode,
            showEmoji: config.showEmoji,
            showName: config.showName,
            showRef: config.showRef,
            showOperator: config.showOperator,
            signScale: config.signScale,
            fonts: config.fonts,
            fontWeights: config.fontWeights,
            fontStyles: config.fontStyles,
            textColors: config.textColors,
            textTransform: config.textTransform,
            letterSpacingPx: config.letterSpacingPx,
            textShadow: config.textShadow,
            emojiFont: config.emojiFont
        };
        const cacheKey = [
            info.color, info.emoji, info.emojiImage ? `img:${info.emojiImage.src}` : '',
            info.name, info.ref, info.tag, info.description,
            info.refColour ? `${info.refColour.bg}|${info.refColour.tx}|${info.refColour.colour}` : '',
            info.operator || '',
            info.language, config.showTag, config.showDescription, config.showOperator,
            JSON.stringify(layout)
        ].join('|');
        if (imageCache.has(cacheKey)) {
            // Re-insert so the Map's insertion order stays recency order: the
            // budget manager evicts from the front, which is only LRU if a hit
            // moves the key to the back.
            const hit = imageCache.get(cacheKey);
            imageCache.delete(cacheKey);
            imageCache.set(cacheKey, hit);
            if (imageBudget) imageBudget.touch(cacheKey);
            return hit;
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        // Every size below is an on-screen pixel; S turns it into canvas pixels.
        const S = RENDER_SCALE;
        const scale = Math.max(0.1, num(config.signScale, 1));
        const minimal = config.signMode === 'minimal';
        const showEmoji = config.showEmoji !== false;
        const showName = config.showName !== false;
        const showRef = config.showRef !== false && !minimal;
        const showOperator = config.showOperator !== false && !minimal;
        const showTag = config.showTag !== false && !minimal;
        const showDescription = config.showDescription !== false && !minimal;
        let signWidth = Math.max(80, num(config.displayWidthPx, 300)) * scale;
        const fixedHeight = num(config.signHeightPx, 0) * scale;
        const pad = Math.max(0, num(config.paddingPx, 11)) * scale;
        const gap = Math.max(0, num(config.gapPx, 8)) * scale;
        const radius = Math.max(0, num(config.radiusPx, 9)) * scale;
        const borderWidth = Math.max(0, num(config.borderWidthPx, 2)) * scale;
        function sizeOr(value, fallback) {
            const v = num(value, fallback);
            return (v > 0 ? v : fallback) * scale;
        }
        const nameSize = Math.max(4, sizeOr(config.textSizePx, 17));
        const refSize = sizeOr(config.refSizePx, 13);
        const tagSize = sizeOr(config.tagSizePx, 10);
        const descSize = sizeOr(config.descriptionSizePx, 10);
        const operatorSize = sizeOr(config.operatorSizePx, 10);
        const lineSpacing = num(config.lineSpacingPx, 3) * scale;
        const descLineHeight = Math.round(descSize * 1.3);

        const fonts = config.fonts || {};
        const weights = config.fontWeights || {};
        const styles = config.fontStyles || {};
        const textColors = config.textColors || {};
        const transforms = config.textTransform || {};
        const spacings = config.letterSpacingPx || {};
        const shadow = config.textShadow || {};
        const shadowBlur = Math.max(0, num(Number(shadow.blurPx), 0));
        const shadowX = num(Number(shadow.offsetXPx), 0);
        const shadowY = num(Number(shadow.offsetYPx), 0);
        const shadowOn = !!shadow.color && shadow.color !== 'rgba(0,0,0,0)' &&
            (shadowBlur > 0 || shadowX !== 0 || shadowY !== 0 || shadow.color.indexOf('0)') === -1);
        function fontOf(kind, size) {
            const style = styles[kind] || 'normal';
            return `${style} ${weights[kind] || 'normal'} ${size * S}px ${fonts[kind] || 'Arial, sans-serif'}`;
        }
        function colorOf(kind, fallback) {
            return textColors[kind] || fallback;
        }
        function transformText(kind, text) {
            const value = String(text === undefined || text === null ? '' : text);
            const mode = transforms[kind];
            if (mode === 'uppercase') return value.toUpperCase();
            if (mode === 'lowercase') return value.toLowerCase();
            if (mode === 'capitalize') {
                return value.replace(/\b\w/g, function (ch) { return ch.toUpperCase(); });
            }
            return value;
        }
        function setSpacing(ctx, kind) {
            const value = num(Number(spacings[kind]), 0);
            // letterSpacing is supported by modern browsers; old ones ignore it.
            ctx.letterSpacing = (value * scale * S) + 'px';
        }
        function setShadow(ctx, on) {
            if (on && shadowOn) {
                ctx.shadowColor = shadow.color;
                ctx.shadowBlur = shadowBlur * scale * S;
                ctx.shadowOffsetX = shadowX * scale * S;
                ctx.shadowOffsetY = shadowY * scale * S;
            } else {
                ctx.shadowColor = 'rgba(0,0,0,0)';
                ctx.shadowBlur = 0;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = 0;
            }
        }

        const emojiWidth = showEmoji ? Math.max(0, num(config.emojiWidthPx, 42)) * scale : 0;
        const emojiHeight = showEmoji
            ? Math.max(0, num(config.emojiHeightPx, num(config.emojiWidthPx, 42))) * scale : 0;
        const configuredTextWidth = num(config.textWidthPx, 0) * scale;
        const baseEmojiBoxWidth = Math.min(emojiWidth, Math.max(0, signWidth - pad * 2));
        const baseTextX = pad + baseEmojiBoxWidth + (showEmoji ? gap : 0);
        const wrapWidth = configuredTextWidth > 0
            ? configuredTextWidth
            : Math.max(24, signWidth - baseTextX - pad);

        // Name and description lines decide the height.
        let nameLines = [];
        if (showName && info.name) {
            ctx.font = fontOf('name', nameSize);
            setSpacing(ctx, 'name');
            nameLines = splitNameLines(ctx, transformText('name', info.name), wrapWidth * S,
                Math.max(0, Math.floor(num(Number(config.maxNameLines), 0))));
        }
        let descLines = [];
        if (showDescription && info.description) {
            ctx.font = fontOf('description', descSize);
            setSpacing(ctx, 'description');
            descLines = wrapLines(ctx, transformText('description', info.description),
                wrapWidth * S,
                Math.max(0, Math.floor(num(Number(config.maxDescriptionLines), 0))));
        }

        const tagLine = showTag ? transformText('tag', info.tag) : '';
        // Ref of a road/path, only when the name already showed it differently.
        const refText = transformText('ref', info.ref);
        const refLine = showRef && info.ref && info.ref !== info.name ? `ref ${refText}` : '';
        let operatorLines = [];
        if (showOperator && info.operator) {
            ctx.font = fontOf('operator', operatorSize);
            setSpacing(ctx, 'operator');
            operatorLines = wrapLines(ctx,
                transformText('operator', 'operator ' + info.operator),
                wrapWidth * S, 2);
        }

        // Minimal mode: shrink the sign to the emoji and the name text, so no
        // empty strip stays to the right or below the content. The width and
        // height follow the name lines chosen in the panel.
        if (minimal) {
            let textContentWidth = 0;
            if (nameLines.length) {
                ctx.font = fontOf('name', nameSize);
                setSpacing(ctx, 'name');
                nameLines.forEach(function (line) {
                    textContentWidth = Math.max(textContentWidth,
                        ctx.measureText(line).width / S);
                });
            }
            const emojiPart = showEmoji
                ? emojiWidth + (textContentWidth > 0 ? gap : 0) : 0;
            signWidth = Math.max(1, Math.ceil(pad * 2 + emojiPart + textContentWidth));
        }
        const emojiBoxWidth = Math.min(emojiWidth, Math.max(0, signWidth - pad * 2));
        const textX = pad + emojiBoxWidth + (showEmoji ? gap : 0);
        const textWidth = configuredTextWidth > 0
            ? configuredTextWidth
            : Math.max(0, signWidth - textX - pad);

        const nameLineHeight = nameSize + lineSpacing;
        const refLineHeight = refSize + (info.refColour ? 8 : 4);
        const operatorLineHeight = operatorSize + 4;
        const tagLineHeight = tagSize + 6;
        const textBlockHeight =
            nameLines.length * nameLineHeight +
            (refLine ? refLineHeight : 0) +
            operatorLines.length * operatorLineHeight +
            (tagLine ? tagLineHeight : 0) +
            descLines.length * descLineHeight;

        const textBoxHeight = Math.max(textBlockHeight, num(config.textHeightPx, 0) * scale);
        const contentHeight = Math.max(showEmoji ? emojiHeight : 0, textBoxHeight);
        const signHeight = fixedHeight > 0
            ? Math.max(1, Math.round(fixedHeight))
            : Math.max(minimal ? 1 : 48, Math.round(pad * 2 + contentHeight));
        const contentTop = fixedHeight > 0 ? (signHeight - contentHeight) / 2 : pad;
        const vAlign = config.textVerticalAlign === 'center' ? 0.5
            : config.textVerticalAlign === 'bottom' ? 1 : 0;
        const textTop = contentTop + (textBoxHeight - textBlockHeight) * vAlign;

        const canvasWidth = Math.round(signWidth * S);
        const canvasHeight = Math.round(signHeight * S);
        const width = canvasWidth;
        const height = canvasHeight;
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;

        // Background
        ctx.fillStyle = info.color;
        roundRect(ctx, 0, 0, width, height, radius * S);
        ctx.fill();
        // Subtle darker edge so a sign stays readable against light terrain.
        if (borderWidth > 0) {
            const inset = borderWidth * S / 2;
            ctx.strokeStyle = 'rgba(0,0,0,0.35)';
            ctx.lineWidth = borderWidth * S;
            roundRect(ctx, inset, inset, width - inset * 2, height - inset * 2,
                Math.max(0, (radius - borderWidth / 2) * S));
            ctx.stroke();
        }

        // Emoji (or an image in the same box), vertically centred with the
        // content
        const emojiY = contentTop + (contentHeight - emojiHeight) / 2;
        if (!showEmoji) {
            // No emoji box.
        } else if (info.emojiImage) {
            drawEmojiImage(ctx, info.emojiImage, pad * S, emojiY * S,
                emojiBoxWidth * S, emojiHeight * S);
        } else if (info.emoji) {
            const emojiFont = config.emojiFont ||
                '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", Arial, sans-serif';
            ctx.font = `${emojiHeight * S}px ${emojiFont}`;
            ctx.fillStyle = colorOf('emoji', '#ffffff');
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            setShadow(ctx, true);
            ctx.fillText(info.emoji, (pad + emojiBoxWidth / 2) * S,
                (emojiY + emojiHeight / 2) * S);
            setShadow(ctx, false);
        }

        // Text column, positioned by textAlign / textVerticalAlign
        const textAlign = config.textAlign === 'center' || config.textAlign === 'right'
            ? config.textAlign : 'left';
        const textAnchorX = (textAlign === 'center' ? textX + textWidth / 2
            : textAlign === 'right' ? textX + textWidth : textX) * S;
        let y = textTop;
        ctx.textAlign = textAlign;
        ctx.textBaseline = 'top';
        ctx.fillStyle = colorOf('name', '#ffffff');
        setShadow(ctx, true);

        // Name
        if (nameLines.length) {
            ctx.font = fontOf('name', nameSize);
            setSpacing(ctx, 'name');
            ctx.fillStyle = colorOf('name', '#ffffff');
            nameLines.forEach(function (line) {
                ctx.fillText(line, textAnchorX, y * S);
                y += nameLineHeight;
            });
        }

        // Ref (N-II, C-31, ...), above the tag line. A taginfo_simple_ref.csv
        // row paints the ref value as a plate in the road's own colours; the
        // word "ref" before it keeps the sign's normal white text.
        if (refLine) {
            ctx.font = fontOf('ref', refSize);
            setSpacing(ctx, 'ref');
            const refColour = info.refColour;
            if (refColour) {
                const prefix = 'ref ';
                const prefixWidth = ctx.measureText(prefix).width / S;
                const badgeWidth = ctx.measureText(refText).width / S + 6;
                const unitWidth = prefixWidth + badgeWidth;
                const unitX = textAlign === 'center'
                    ? textX + (textWidth - unitWidth) / 2
                    : textAlign === 'right' ? textX + textWidth - unitWidth : textX;
                const badgeX = unitX + prefixWidth;
                const badgeHeight = refSize + 4;
                ctx.textAlign = 'left';
                ctx.fillStyle = colorOf('refPrefix', 'rgba(255,255,255,0.95)');
                ctx.fillText(prefix, unitX * S, (y + 2) * S);
                // The badge plate is a shape, not text: draw it without shadow.
                setShadow(ctx, false);
                ctx.fillStyle = refColour.bg || refColour.colour || '#ffffff';
                roundRect(ctx, badgeX * S, y * S, badgeWidth * S, badgeHeight * S, 2.5 * S);
                ctx.fill();
                if (refColour.colour) {
                    ctx.strokeStyle = refColour.colour;
                    ctx.lineWidth = S;
                    roundRect(ctx, badgeX * S, y * S, badgeWidth * S, badgeHeight * S, 2.5 * S);
                    ctx.stroke();
                }
                setShadow(ctx, true);
                ctx.fillStyle = refColour.tx || '#000000';
                ctx.fillText(refText, (badgeX + 3) * S, (y + 2) * S);
                ctx.textAlign = textAlign;
            } else {
                ctx.fillStyle = colorOf('ref', 'rgba(255,255,255,0.95)');
                ctx.fillText(refLine, textAnchorX, (y + 1) * S);
            }
            y += refLineHeight;
            ctx.fillStyle = colorOf('name', '#ffffff');
        }

        // Operator (operator tag), when the feature has one.
        if (operatorLines.length) {
            ctx.font = fontOf('operator', operatorSize);
            setSpacing(ctx, 'operator');
            ctx.fillStyle = colorOf('operator', 'rgba(255,255,255,0.9)');
            operatorLines.forEach(function (line) {
                ctx.fillText(line, textAnchorX, y * S);
                y += operatorLineHeight;
            });
            ctx.fillStyle = colorOf('name', '#ffffff');
        }

        // Tag (key=value)
        if (tagLine) {
            ctx.font = fontOf('tag', tagSize);
            setSpacing(ctx, 'tag');
            ctx.fillStyle = colorOf('tag', 'rgba(255,255,255,0.92)');
            ctx.fillText(tagLine, textAnchorX, (y + 1) * S);
            y += tagLineHeight;
            ctx.fillStyle = colorOf('name', '#ffffff');
        }

        // Description from the current language CSV
        if (descLines.length) {
            ctx.font = fontOf('description', descSize);
            setSpacing(ctx, 'description');
            ctx.fillStyle = colorOf('description', 'rgba(255,255,255,0.9)');
            descLines.forEach(function (line) {
                ctx.fillText(line, textAnchorX, y * S);
                y += descLineHeight;
            });
        }
        setShadow(ctx, false);

        let dataUrl;
        try {
            dataUrl = canvas.toDataURL('image/png');
        } catch (error) {
            if (info.emojiImage) {
                // The image came from another origin without CORS headers and
                // tainted the canvas. Drop it and draw the text emoji instead.
                markEmojiImageUnusable(info.emojiImage.src);
                return buildImage(Object.assign({}, info, { emojiImage: null }));
            }
            console.warn('🏷️ POI signs: could not export the sign image', error);
            return null;
        }

        const result = {
            dataUrl: dataUrl,
            width: width,
            height: height,
            // Base64 is 4 bytes per 3 decoded bytes; this is what the string
            // actually costs the heap, which is what the budget is about.
            bytes: Math.round(Math.max(0, dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75)
        };
        imageCache.set(cacheKey, result);
        if (imageBudget) {
            imageBudget.set(cacheKey, result.bytes);
        } else if (imageCache.size > IMAGE_CACHE_LIMIT) {
            const oldest = imageCache.keys().next();
            if (!oldest.done) imageCache.delete(oldest.value);
        }
        return result;
    }

    /** On-screen sign width in pixels, after signScale. */
    function getDisplayWidthPx() {
        const scale = Math.max(0.1, num(config.signScale, 1));
        return Math.max(80, num(config.displayWidthPx, 300)) * scale;
    }

    /** Billboard scale that keeps the drawn letter size on screen. */
    function getBillboardScale() {
        return Math.max(0.1, num(config.signScale, 1)) / RENDER_SCALE;
    }

    window.poiSigns = {
        config: config,
        get categories() { return config.categories; },
        getDisplayWidthPx: getDisplayWidthPx,
        getBillboardScale: getBillboardScale,
        describe: describe,
        /** Rows of the zones a feature is inside (null outside every zone). */
        emojiZoneRows: emojiZoneRows,
        /** Reload the zone geojson files named in the CSV. */
        loadEmojiZones: loadEmojiZones,
        buildImage: buildImage,
        getLanguage: getLanguage,
        load: load,
        /** Rebuild every sign already in the scene (used by model_renderer). */
        refresh: function () { refreshAll(); },
        /** Trigger the renderer-side refresh after changing config by hand. */
        invalidateCache: function () { clearImageCache(); refreshAll(); }
    };

    window.addEventListener('languageChanged', function (event) {
        const lang = event && event.detail && event.detail.language;
        requestedLanguage = null;
        load(lang || getLanguage());
    });

    // Start loading right away: signs are built synchronously from this data,
    // so by the time 3D is switched on the descriptions are usually in place.
    load();
})();
