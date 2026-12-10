/**
 * Street-side view: Panoramax and Mapillary
 *
 * Two separate floating windows show street pictures. Each window can be
 * moved, resized, minimized and enlarged to full screen. They work in 2D and
 * in 3D.
 *
 * Sync rules:
 * - The 3D camera or the 2D map drive the pictures (position and heading).
 * - A picture drives the 3D camera only while the user is working inside that
 *   window. Automatic picture loading never moves the 3D view, so normal 3D
 *   navigation stays free.
 *
 * Coverage points of both providers show on the map while a window is open,
 * and disappear when the window is closed.
 */
(function () {
    'use strict';

    var CFG = {
        // Picture lookup
        refreshMs: 1000,
        moveThresholdMeters: 8,
        // Our own camera/view write must not echo back to the other side.
        applyGuardMs: 900,
        // A viewer may move the 3D camera only this long after a user gesture
        // inside its window.
        userGestureMs: 1400,
        cameraPushDelayMs: 350,
        // Coverage points
        coverageRefreshMs: 1500,
        coverageLimit: 120,
        // Direction line length drawn from each point, in screen pixels.
        dirLengthPx: 14,
        // Give the other window the new place after a user picture move.
        mirrorDelayMs: 700,
        // Mapillary search
        searchRadiusDeg: 0.0008,
        searchTimeoutMs: 9000,
        panoramaxEndpoint: 'https://api.panoramax.xyz/api',
        // Full bundle: registers pnx-viewer and pnx-photo-viewer.
        panoramaxScript: 'https://cdn.jsdelivr.net/npm/@panoramax/web-viewer@5.3.1/build/cjs/index.js',
        mapillaryScript: 'https://unpkg.com/mapillary-js@4.1.2/dist/mapillary.js',
        mapillaryCss: 'https://unpkg.com/mapillary-js@4.1.2/dist/mapillary.css'
    };

    var state = {
        w: {
            panoramax: {
                id: 'panoramax', el: null, body: null, status: null, open: false,
                minimized: false, full: false, rect: null, savedRect: null,
                userAt: 0, title: 'Panoramax'
            },
            mapillary: {
                id: 'mapillary', el: null, body: null, status: null, open: false,
                minimized: false, full: false, rect: null, savedRect: null,
                userAt: 0, title: 'Mapillary'
            }
        },
        layers: { panoramax: null, mapillary: null },
        coverageAt: { panoramax: 0, mapillary: 0 },
        hookedMap: null,
        gesture: null,
        resizeTimer: 0,
        pushTimer: 0,
        mirrorTimer: 0,
        applyingCesiumAt: 0,
        watchedCamera: null,
        pnx: {
            viewer: null, ready: false, loading: false, fallback: null,
            lastPushAt: 0, lastLat: null, lastLon: null,
            suppressUntil: 0, lastRotateAt: 0, pendingPicture: null
        },
        mly: {
            viewer: null, ready: false, loading: false,
            lastPushAt: 0, imageId: null, suppressUntil: 0,
            lastEventAt: 0, pendingImageId: null
        }
    };

    // ------------------------------------------------------------------
    // Small helpers
    // ------------------------------------------------------------------

    function now() { return Date.now(); }
    function toRad(d) { return d * Math.PI / 180; }
    function toDeg(r) { return r * 180 / Math.PI; }
    function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
    function normalizeDeg(d) { d = d % 360; return d < 0 ? d + 360 : d; }

    function distanceMeters(lat1, lon1, lat2, lon2) {
        var dLat = toRad(lat2 - lat1);
        var dLon = toRad(lon2 - lon1);
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function getMapillaryToken() {
        try {
            if (window.config && window.config.apiKeys && window.config.apiKeys.mapillary) {
                return window.config.apiKeys.mapillary;
            }
        } catch (e) { /* noop */ }
        return '';
    }

    function is3d() {
        try {
            return !!(window.ol3d && typeof window.ol3d.getEnabled === 'function' &&
                window.ol3d.getEnabled());
        } catch (e) {
            return false;
        }
    }

    function getScene() {
        try {
            return window.ol3d && window.ol3d.getCesiumScene
                ? window.ol3d.getCesiumScene()
                : null;
        } catch (e) {
            return null;
        }
    }

    function anyOpen() {
        return state.w.panoramax.open || state.w.mapillary.open;
    }

    function setStatus(id, text) {
        var w = state.w[id];
        if (w.status) w.status.textContent = text;
    }

    function notify() {
        try {
            window.dispatchEvent(new CustomEvent('streetViewChanged', {
                detail: {
                    open: anyOpen(),
                    panoramax: state.w.panoramax.open,
                    mapillary: state.w.mapillary.open
                }
            }));
        } catch (e) { /* noop */ }
    }

    // ------------------------------------------------------------------
    // Windows
    // ------------------------------------------------------------------

    function injectStyles() {
        if (document.getElementById('svwin-style')) return;
        var style = document.createElement('style');
        style.id = 'svwin-style';
        style.textContent =
            '.svwin{position:fixed;z-index:1195;display:none;flex-direction:column;' +
            'background:#1b1b1b;border:1px solid rgba(0,0,0,.55);border-radius:8px;' +
            'box-shadow:0 8px 26px rgba(0,0,0,.45);overflow:hidden;font-family:sans-serif;' +
            'color:#eee;min-width:280px;min-height:120px}' +
            '.svwin.svwin-open{display:flex}' +
            '.svwin.svwin-front{z-index:1197}' +
            '.svwin-head{display:flex;align-items:center;gap:5px;padding:4px 6px;' +
            'background:#2b2b2b;cursor:move;user-select:none;touch-action:none;' +
            'min-height:22px;flex:0 0 auto}' +
            '.svwin-title{font-size:11px;white-space:nowrap;overflow:hidden;' +
            'text-overflow:ellipsis;flex:0 1 auto}' +
            '.svwin-status{flex:1 1 auto;text-align:right;font-size:9px;color:#8fb8ff;' +
            'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '.svwin-btn{width:20px;height:18px;padding:0;border:1px solid #666;' +
            'border-radius:4px;background:#3a3a3a;color:#eee;cursor:pointer;' +
            'line-height:1;font-size:12px;flex:0 0 auto}' +
            '.svwin-btn:hover{background:#555}' +
            '.svwin-body{flex:1 1 auto;min-height:0;position:relative;background:#000}' +
            '.svwin-body>iframe{width:100%;height:100%;border:0;display:block}' +
            '.svwin-body>.svwin-mly{width:100%;height:100%}' +
            '.svwin-body>pnx-photo-viewer{width:100%;height:100%;display:block}' +
            '.svwin-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;' +
            'cursor:nwse-resize;z-index:5;background:linear-gradient(135deg,' +
            'transparent 0 45%,#999 45% 52%,transparent 52% 62%,#999 62% 69%,' +
            'transparent 69%)}' +
            '.svwin.svwin-min{min-height:0}' +
            '.svwin.svwin-min .svwin-body,.svwin.svwin-min .svwin-resize{display:none}' +
            '.svwin.svwin-full .svwin-resize{display:none}' +
            '#nav3d-controls #nav3d-panoramax-btn.nav3d-streetview-active{' +
            'background:#e5d9fa;border-color:#7b4bd8}' +
            '#nav3d-controls #nav3d-mapillary-btn.nav3d-streetview-active{' +
            'background:#ccf0db;border-color:#0b9c50}';
        document.head.appendChild(style);
    }

    function buildWindow(id) {
        var w = state.w[id];
        if (w.el) return w.el;
        injectStyles();

        var el = document.createElement('div');
        el.className = 'svwin';
        el.id = 'svwin-' + id;
        el.innerHTML =
            '<div class="svwin-head">' +
            '<span class="svwin-title">&#128247; ' + w.title + '</span>' +
            '<span class="svwin-status">Off</span>' +
            '<button type="button" class="svwin-btn svwin-min" title="Minimize">&#8211;</button>' +
            '<button type="button" class="svwin-btn svwin-max" title="Full screen">&#9974;</button>' +
            '<button type="button" class="svwin-btn svwin-close" title="Close">&times;</button>' +
            '</div>' +
            '<div class="svwin-body"></div>' +
            '<div class="svwin-resize" title="Drag to resize"></div>';

        var head = el.querySelector('.svwin-head');
        var resize = el.querySelector('.svwin-resize');
        w.el = el;
        w.body = el.querySelector('.svwin-body');
        w.status = el.querySelector('.svwin-status');

        el.querySelector('.svwin-close').addEventListener('click', function (ev) {
            ev.stopPropagation();
            closeWindow(id);
        });
        el.querySelector('.svwin-min').addEventListener('click', function (ev) {
            ev.stopPropagation();
            toggleMinimize(id);
        });
        el.querySelector('.svwin-max').addEventListener('click', function (ev) {
            ev.stopPropagation();
            toggleFull(id);
        });
        head.addEventListener('pointerdown', function (ev) {
            bringToFront(id);
            startDrag(ev, id);
        });
        resize.addEventListener('pointerdown', function (ev) {
            bringToFront(id);
            startResize(ev, id);
        });
        el.addEventListener('pointerdown', function () {
            state.w[id].userAt = now();
            // The user's move wins over our own last camera write.
            if (id === 'panoramax') state.pnx.suppressUntil = 0;
            else state.mly.suppressUntil = 0;
            bringToFront(id);
        }, true);
        el.addEventListener('wheel', function () {
            state.w[id].userAt = now();
            if (id === 'panoramax') state.pnx.suppressUntil = 0;
            else state.mly.suppressUntil = 0;
        }, { passive: true });
        // A slow drag keeps the window "in use" until the pointer is up.
        ['pointermove', 'pointerup', 'pointercancel'].forEach(function (type) {
            el.addEventListener(type, function () {
                state.w[id].userAt = now();
            }, true);
        });

        document.body.appendChild(el);
        return el;
    }

    function viewportW() { return document.documentElement.clientWidth || window.innerWidth; }
    function viewportH() { return document.documentElement.clientHeight || window.innerHeight; }

    function defaultRect(id) {
        var vw = viewportW();
        var vh = viewportH();
        var width = Math.round(clamp(vw * 0.38, 300, 620));
        var height = Math.round(clamp(vh * 0.42, 220, 540));
        var left = 12;
        var top = Math.round(vh - height - 12);
        if (id === 'mapillary') {
            var rightLeft = 12 + width + 10;
            if (rightLeft + width <= vw - 12) {
                left = rightLeft;
            } else {
                // Not enough width: put this window above the other one.
                top = Math.round(top - height - 10);
                if (top < 8) top = 8;
            }
        }
        return { left: left, top: top, width: width, height: height };
    }

    function applyRect(w) {
        var r = w.rect;
        if (!r) return;
        w.el.style.position = 'fixed';
        w.el.style.left = Math.round(r.left) + 'px';
        w.el.style.top = Math.round(r.top) + 'px';
        w.el.style.width = Math.round(r.width) + 'px';
        w.el.style.height = (w.minimized ? 30 : Math.round(r.height)) + 'px';
        scheduleViewerResize(w.id);
    }

    function bringToFront(id) {
        ['panoramax', 'mapillary'].forEach(function (other) {
            if (state.w[other].el) {
                state.w[other].el.classList.toggle('svwin-front', other === id);
            }
        });
    }

    function openWindow(id) {
        var w = state.w[id];
        buildWindow(id);
        if (!w.open) {
            w.open = true;
            if (!w.rect) w.rect = defaultRect(id);
            elShow(w);
            showLayer(id, true);
            refreshCoverage(id, true);
        }
        elShow(w);
        applyRect(w);
        bringToFront(id);
        if (id === 'panoramax') initPanoramax();
        else initMapillary();
        if (w.id === 'mapillary') revealMapillary();
        pushPose(true);
        notify();
    }

    function elShow(w) {
        w.el.classList.add('svwin-open');
        w.el.classList.remove('svwin-min');
        w.minimized = false;
    }

    function closeWindow(id) {
        var w = state.w[id];
        if (!w.el) return;
        w.el.classList.remove('svwin-open', 'svwin-front');
        w.open = false;
        w.minimized = false;
        w.full = false;
        w.el.classList.remove('svwin-min', 'svwin-full');
        showLayer(id, false);
        notify();
    }

    function toggleWindow(id) {
        if (state.w[id].open) closeWindow(id);
        else openWindow(id);
    }

    function openBoth() {
        openWindow('panoramax');
        openWindow('mapillary');
    }

    function closeBoth() {
        closeWindow('panoramax');
        closeWindow('mapillary');
    }

    function toggleBoth() {
        if (anyOpen()) closeBoth();
        else openBoth();
        return anyOpen();
    }

    function toggleMinimize(id) {
        var w = state.w[id];
        if (w.full) toggleFull(id);
        w.minimized = !w.minimized;
        w.el.classList.toggle('svwin-min', w.minimized);
        applyRect(w);
        scheduleViewerResize(id);
    }

    function toggleFull(id) {
        var w = state.w[id];
        if (!w.el) return;
        if (!w.full) {
            w.savedRect = w.rect;
            w.full = true;
            w.minimized = false;
            w.el.classList.remove('svwin-min');
            w.el.classList.add('svwin-full');
            w.el.style.left = '8px';
            w.el.style.top = '8px';
            w.el.style.width = Math.max(280, viewportW() - 16) + 'px';
            w.el.style.height = Math.max(200, viewportH() - 16) + 'px';
        } else {
            w.full = false;
            w.el.classList.remove('svwin-full');
            if (w.savedRect) w.rect = w.savedRect;
            applyRect(w);
        }
        scheduleViewerResize(id);
    }

    function startDrag(ev, id) {
        if (ev.button !== undefined && ev.button !== 0) return;
        if (ev.target && ev.target.closest && ev.target.closest('button')) return;
        var w = state.w[id];
        if (!w.el || w.full || !w.el.classList.contains('svwin-open')) return;
        var box = w.el.getBoundingClientRect();
        state.gesture = {
            kind: 'drag', id: id, pointerId: ev.pointerId,
            px: ev.clientX, py: ev.clientY,
            left: box.left, top: box.top,
            width: box.width, height: box.height
        };
        beginGesture(ev);
    }

    function startResize(ev, id) {
        if (ev.button !== undefined && ev.button !== 0) return;
        var w = state.w[id];
        if (!w.el || w.full) return;
        var box = w.el.getBoundingClientRect();
        state.gesture = {
            kind: 'resize', id: id, pointerId: ev.pointerId,
            px: ev.clientX, py: ev.clientY,
            left: box.left, top: box.top,
            width: box.width, height: box.height
        };
        beginGesture(ev);
    }

    function beginGesture(ev) {
        ev.preventDefault();
        ev.stopPropagation();
        window.addEventListener('pointermove', onGestureMove, true);
        window.addEventListener('pointerup', onGestureEnd, true);
        window.addEventListener('pointercancel', onGestureEnd, true);
    }

    function onGestureMove(ev) {
        var g = state.gesture;
        if (!g || ev.pointerId !== g.pointerId) return;
        var w = state.w[g.id];
        var dx = ev.clientX - g.px;
        var dy = ev.clientY - g.py;
        if (g.kind === 'drag') {
            w.rect = {
                left: clamp(g.left + dx, 60 - g.width, viewportW() - 60),
                top: clamp(g.top + dy, 0, viewportH() - 30),
                width: g.width,
                height: g.height
            };
        } else {
            w.rect = {
                left: g.left,
                top: g.top,
                width: clamp(g.width + dx, 280, viewportW() - g.left - 4),
                height: clamp(g.height + dy, 200, viewportH() - g.top - 4)
            };
        }
        applyRect(w);
        ev.preventDefault();
    }

    function onGestureEnd(ev) {
        var g = state.gesture;
        if (!g || ev.pointerId !== g.pointerId) return;
        state.gesture = null;
        window.removeEventListener('pointermove', onGestureMove, true);
        window.removeEventListener('pointerup', onGestureEnd, true);
        window.removeEventListener('pointercancel', onGestureEnd, true);
        scheduleViewerResize(g.id);
    }

    function scheduleViewerResize(id) {
        if (state.resizeTimer) clearTimeout(state.resizeTimer);
        state.resizeTimer = setTimeout(function () {
            state.resizeTimer = 0;
            if (id === 'mapillary' && state.mly.viewer &&
                typeof state.mly.viewer.resize === 'function') {
                try { state.mly.viewer.resize(); } catch (e) { /* noop */ }
            }
        }, 120);
    }

    // ------------------------------------------------------------------
    // Coverage points
    // ------------------------------------------------------------------

    function dotStyle(color) {
        return new ol.style.Style({
            image: new ol.style.Circle({
                radius: 4.5,
                fill: new ol.style.Fill({ color: color }),
                stroke: new ol.style.Stroke({ color: '#ffffff', width: 1.5 })
            })
        });
    }

    /** Dot at the exact picture position, plus a line along the view bearing. */
    function coverageStyle(color) {
        var dot = dotStyle(color);
        var line = new ol.style.Style({
            stroke: new ol.style.Stroke({ color: color, width: 2.5, lineCap: 'round' })
        });
        return function (feature) {
            return feature.get('kind') === 'dir' ? line : dot;
        };
    }

    function ensureLayers() {
        if (!window.map || state.layers.panoramax) return;
        state.layers.panoramax = new ol.layer.Vector({
            source: new ol.source.Vector(),
            style: coverageStyle('#7b4bd8'),
            zIndex: 1600
        });
        state.layers.mapillary = new ol.layer.Vector({
            source: new ol.source.Vector(),
            style: coverageStyle('#05CB63'),
            zIndex: 1601
        });
        window.map.addLayer(state.layers.panoramax);
        window.map.addLayer(state.layers.mapillary);
        state.layers.panoramax.setVisible(false);
        state.layers.mapillary.setVisible(false);
        hookMap(window.map);
    }

    function showLayer(id, visible) {
        ensureLayers();
        var layer = state.layers[id];
        if (layer) layer.setVisible(!!visible);
    }

    function hookMap(map) {
        if (!map || state.hookedMap === map) return;
        state.hookedMap = map;
        map.on('moveend', function () {
            if (!anyOpen()) return;
            if (is3d()) return;
            pushPose(false);
            refreshCoverage('panoramax', false);
            refreshCoverage('mapillary', false);
        });
        map.on('singleclick', onMapClick);
    }

    function onMapClick(evt) {
        ensureLayers();
        var hit = null;
        if (state.layers.panoramax) {
            window.map.forEachFeatureAtPixel(evt.pixel, function (feature, layer) {
                if (layer === state.layers.panoramax) {
                    hit = { provider: 'panoramax', id: feature.get('pictureId') };
                    return true;
                }
                if (layer === state.layers.mapillary) {
                    hit = { provider: 'mapillary', id: feature.get('imageId') };
                    return true;
                }
                return false;
            }, { hitTolerance: 6 });
        }
        if (hit && hit.id) {
            if (hit.provider === 'panoramax') showPanoramaxPicture(hit.id);
            else showMapillaryImage(hit.id);
            return;
        }
        if (is3d() || !anyOpen()) return;
        var ll = ol.proj.transform(evt.coordinate, 'EPSG:3857', 'EPSG:4326');
        goToLonLat(ll[0], ll[1]);
    }

    function goToLonLat(lon, lat) {
        var heading = 0;
        try { heading = normalizeDeg(toDeg(window.map.getView().getRotation())); } catch (e) { /* noop */ }
        var pose = { lon: lon, lat: lat, heading: heading, pitch: -20 };
        if (state.w.panoramax.open) pushToPanoramax(pose, true);
        if (state.w.mapillary.open) pushToMapillary(pose, true);
    }

    function refreshCoverage(id, force) {
        if (!window.map || !state.w[id].open) return;
        var t = now();
        if (!force && t - state.coverageAt[id] < CFG.coverageRefreshMs) return;
        state.coverageAt[id] = t;
        var view = window.map.getView();
        var extent = view.calculateExtent(window.map.getSize());
        var bbox = ol.proj.transformExtent(extent, 'EPSG:3857', 'EPSG:4326');
        if (id === 'panoramax') fetchPanoramaxCoverage(bbox);
        else fetchMapillaryCoverage(bbox);
    }

    /** Length of the bearing line in ground meters for the current zoom. */
    function dirLengthMeters(lat) {
        var res = 1;
        try { res = window.map.getView().getResolution() || 1; } catch (e) { res = 1; }
        return clamp(res * CFG.dirLengthPx * Math.cos(toRad(lat)), 0.5, 4000);
    }

    /** Point at distance and bearing from another point (spherical earth). */
    function destinationPoint(lon, lat, bearingDeg, distanceM) {
        var br = toRad(bearingDeg);
        var d = distanceM / 6371000;
        var lat1 = toRad(lat);
        var lon1 = toRad(lon);
        var lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) +
            Math.cos(lat1) * Math.sin(d) * Math.cos(br));
        var lon2 = lon1 + Math.atan2(
            Math.sin(br) * Math.sin(d) * Math.cos(lat1),
            Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
        return [toDeg(lon2), toDeg(lat2)];
    }

    /** Exact position dot, plus a direction line when a bearing is known. */
    function addCoverageFeature(features, lon, lat, bearing, idKey, id) {
        var point = new ol.Feature({
            geometry: new ol.geom.Point(ol.proj.fromLonLat([lon, lat]))
        });
        point.set('kind', 'dot');
        point.set(idKey, id);
        features.push(point);
        if (bearing === null || bearing === undefined || !isFinite(bearing)) return;
        var end = destinationPoint(lon, lat, bearing, dirLengthMeters(lat));
        var line = new ol.Feature({
            geometry: new ol.geom.LineString([
                ol.proj.fromLonLat([lon, lat]),
                ol.proj.fromLonLat([end[0], end[1]])
            ])
        });
        line.set('kind', 'dir');
        line.set(idKey, id);
        features.push(line);
    }

    function fetchPanoramaxCoverage(bbox) {
        var layer = state.layers.panoramax;
        if (!layer) return;
        var url = CFG.panoramaxEndpoint + '/search?bbox=' + bbox.join(',') +
            '&limit=' + CFG.coverageLimit;
        fetch(url).then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
        }).then(function (json) {
            var source = layer.getSource();
            source.clear();
            var features = [];
            ((json && json.features) || []).forEach(function (item) {
                var coords = item.geometry && item.geometry.coordinates;
                if (!coords) return;
                var props = item.properties || {};
                var bearing = props['view:azimuth'];
                addCoverageFeature(features, coords[0], coords[1],
                    typeof bearing === 'number' && isFinite(bearing) ? bearing : null,
                    'pictureId', item.id || props.id);
            });
            source.addFeatures(features);
        }).catch(function () { /* keep old points */ });
    }

    function fetchMapillaryCoverage(bbox) {
        var layer = state.layers.mapillary;
        var token = getMapillaryToken();
        if (!layer || !token) return;
        var url = 'https://graph.mapillary.com/images?access_token=' +
            encodeURIComponent(token) +
            '&fields=id,geometry,computed_geometry,computed_compass_angle,compass_angle' +
            '&bbox=' + bbox.join(',') + '&limit=' + CFG.coverageLimit;
        fetch(url).then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
        }).then(function (json) {
            var source = layer.getSource();
            source.clear();
            var features = [];
            ((json && json.data) || []).forEach(function (image) {
                // computed_geometry is the corrected position: use it first.
                var geom = image.computed_geometry || image.geometry;
                var coords = geom && geom.coordinates;
                if (!coords) return;
                var bearing = image.computed_compass_angle;
                if (typeof bearing !== 'number' || !isFinite(bearing) || bearing < 0) {
                    bearing = image.compass_angle;
                }
                addCoverageFeature(features, coords[0], coords[1],
                    typeof bearing === 'number' && isFinite(bearing) && bearing >= 0
                        ? bearing : null,
                    'imageId', image.id);
            });
            source.addFeatures(features);
        }).catch(function () { /* keep old points */ });
    }

    // ------------------------------------------------------------------
    // 3D camera
    // ------------------------------------------------------------------

    function currentPose() {
        var scene = getScene();
        if (!scene || !scene.camera) return null;
        var cam = scene.camera;
        var pos = cam.positionCartographic;
        if (!pos) return null;
        return {
            lon: toDeg(pos.longitude),
            lat: toDeg(pos.latitude),
            heading: normalizeDeg(toDeg(cam.heading)),
            pitch: toDeg(cam.pitch)
        };
    }

    /** What the pictures should follow: the 3D camera, or the 2D map centre. */
    function currentTarget() {
        if (is3d()) {
            var pose = currentPose();
            if (pose) return pose;
        }
        if (window.map && window.map.getView) {
            var center = ol.proj.transform(
                window.map.getView().getCenter(), 'EPSG:3857', 'EPSG:4326');
            var heading = normalizeDeg(toDeg(window.map.getView().getRotation()));
            return { lon: center[0], lat: center[1], heading: heading, pitch: -20 };
        }
        return null;
    }

    function apply3dOrientation(headingDeg, pitchDeg) {
        if (!is3d()) return;
        var scene = getScene();
        if (!scene || !scene.camera) return;
        state.applyingCesiumAt = now();
        try {
            scene.camera.setView({
                orientation: {
                    heading: toRad(normalizeDeg(headingDeg)),
                    pitch: toRad(clamp(pitchDeg, -89, 89)),
                    roll: 0
                }
            });
            if (scene.requestRender) scene.requestRender();
        } catch (e) { /* noop */ }
    }

    function apply3dPosition(lon, lat, headingDeg, pitchDeg) {
        if (!is3d()) return;
        var scene = getScene();
        if (!scene || !scene.camera) return;
        if (!isFinite(lon) || !isFinite(lat)) return;
        state.applyingCesiumAt = now();
        var ground = 0;
        try {
            var g = scene.globe.getHeight(new Cesium.Cartographic(toRad(lon), toRad(lat), 0));
            if (typeof g === 'number' && isFinite(g)) ground = g;
        } catch (e) { /* noop */ }
        var camera = scene.camera;
        var heading = headingDeg === undefined || !isFinite(headingDeg)
            ? camera.heading
            : toRad(normalizeDeg(headingDeg));
        var pitch = pitchDeg === undefined || !isFinite(pitchDeg)
            ? camera.pitch
            : toRad(clamp(pitchDeg, -89, 89));
        try {
            camera.setView({
                destination: Cesium.Cartesian3.fromDegrees(lon, lat, ground + 1.7),
                orientation: { heading: heading, pitch: pitch, roll: 0 }
            });
            if (scene.requestRender) scene.requestRender();
        } catch (e) { /* noop */ }
    }

    function pushPose(force) {
        if (!anyOpen()) return;
        var pose = currentTarget();
        if (!pose) return;
        if (state.w.panoramax.open) pushToPanoramax(pose, force);
        if (state.w.mapillary.open) pushToMapillary(pose, force);
    }

    function userBusyInViewer() {
        var t = now();
        return (state.w.panoramax.open && t - state.w.panoramax.userAt < CFG.userGestureMs) ||
            (state.w.mapillary.open && t - state.w.mapillary.userAt < CFG.userGestureMs);
    }

    function onCameraChanged() {
        if (!is3d() || !anyOpen()) return;
        if (now() - state.applyingCesiumAt < 500) return;
        if (userBusyInViewer()) return;
        if (state.pushTimer) return;
        state.pushTimer = setTimeout(function () {
            state.pushTimer = 0;
            pushPose(false);
        }, CFG.cameraPushDelayMs);
    }

    function hookCamera() {
        var scene = getScene();
        if (!scene || !scene.camera || !scene.camera.changed) return;
        if (state.watchedCamera === scene.camera) return;
        if (state.watchedCamera && state.watchedCamera.changed) {
            state.watchedCamera.changed.removeEventListener(onCameraChanged);
        }
        state.watchedCamera = scene.camera;
        state.watchedCamera.changed.addEventListener(onCameraChanged);
    }

    function unhookCamera() {
        if (state.watchedCamera && state.watchedCamera.changed) {
            state.watchedCamera.changed.removeEventListener(onCameraChanged);
        }
        state.watchedCamera = null;
    }

    // ------------------------------------------------------------------
    // Script loading
    // ------------------------------------------------------------------

    var scriptPromises = {};
    var cssPromises = {};

    function loadScript(url) {
        if (scriptPromises[url]) return scriptPromises[url];
        scriptPromises[url] = new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = url;
            s.async = true;
            s.onload = function () { resolve(); };
            s.onerror = function () { reject(new Error('cannot load ' + url)); };
            document.head.appendChild(s);
        });
        return scriptPromises[url];
    }

    function loadCss(url) {
        if (cssPromises[url]) return cssPromises[url];
        cssPromises[url] = new Promise(function (resolve) {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = url;
            link.onload = function () { resolve(); };
            link.onerror = function () { resolve(); };
            document.head.appendChild(link);
        });
        return cssPromises[url];
    }

    function withTimeout(promise, ms, label) {
        return new Promise(function (resolve, reject) {
            var done = false;
            var timer = setTimeout(function () {
                if (done) return;
                done = true;
                reject(new Error(label + ' timed out'));
            }, ms);
            promise.then(function (value) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(value);
            }, function (error) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                reject(error);
            });
        });
    }

    /**
     * The viewer shows a red console error when one picture texture request
     * fails (slow or aborted). Retry that texture once instead.
     */
    function patchPanoramaxCode(code) {
        var from = '.catch(e=>{console.error("Can\'t load texture",e)}';
        var to = '.catch(r=>{if(t&&!t.__svRetry){t.__svRetry=1;' +
            'setTimeout(()=>{this.loadTexture(e,t).catch(()=>{})},600)}' +
            'else{console.warn("Panoramax: a picture texture did not load")}}';
        if (code.indexOf(from) === -1) return code;
        return code.replace(from, to);
    }

    /**
     * The hosted Panoramax bundle is a CommonJS build. As a classic script it
     * leaves a top-level `class $` in the global scope, which shadows jQuery's
     * `$` for the whole page. It also ends with `exports.Viewer = ...`.
     * Running the text as a module keeps both problems inside its own scope.
     */
    var panoramaxBundlePromise = null;
    function loadPanoramaxBundle() {
        if (panoramaxBundlePromise) return panoramaxBundlePromise;
        panoramaxBundlePromise = fetch(CFG.panoramaxScript)
            .then(function (response) {
                if (!response.ok) {
                    throw new Error('Panoramax bundle HTTP ' + response.status);
                }
                return response.text();
            })
            .then(function (code) {
                code = patchPanoramaxCode(code);
                var blob = new Blob(['var exports = {};\n' + code], {
                    type: 'text/javascript'
                });
                var blobUrl = URL.createObjectURL(blob);
                return import(blobUrl).then(function (module) {
                    URL.revokeObjectURL(blobUrl);
                    return module;
                }, function (error) {
                    URL.revokeObjectURL(blobUrl);
                    throw error;
                });
            });
        return panoramaxBundlePromise;
    }

    // ------------------------------------------------------------------
    // Panoramax
    // ------------------------------------------------------------------

    function panoramaxEmbedUrl(lat, lon) {
        return 'https://panoramax.xyz/#focus=pic&map=18/' + lat + '/' + lon +
            '&nav=any&theme=default&background=streets&meta=none';
    }

    function usePanoramaxFallback(lat, lon, reason) {
        var body = state.w.panoramax.body;
        if (!body) return;
        var iframe = body.querySelector('iframe');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.setAttribute('title', 'Panoramax');
            iframe.setAttribute('allowfullscreen', 'true');
            body.appendChild(iframe);
        }
        iframe.src = panoramaxEmbedUrl(lat, lon);
        state.pnx.fallback = iframe;
        state.pnx.ready = false;
        setStatus('panoramax', reason || 'One-way sync only');
    }

    function initPanoramax() {
        var body = state.w.panoramax.body;
        if (!body || state.pnx.loading || state.pnx.viewer) return;
        state.pnx.loading = true;
        setStatus('panoramax', 'Loading...');

        loadPanoramaxBundle()
            .then(function () {
                return withTimeout(customElements.whenDefined('pnx-photo-viewer'),
                    CFG.searchTimeoutMs, 'Panoramax viewer');
            })
            .then(function () {
                if (state.pnx.viewer) return;
                // Photo-only component: no map in a small window, so no
                // MapLibre map that can fail on a slow tile server.
                var el = document.createElement('pnx-photo-viewer');
                el.setAttribute('endpoint', CFG.panoramaxEndpoint);
                el.setAttribute('widgets', 'false');
                el.setAttribute('url-parameters', 'false');
                el.setAttribute('keyboard-shortcuts', 'false');
                body.appendChild(el);
                state.pnx.viewer = el;

                el.addEventListener('psv:picture-loaded', onPanoramaxPicture);
                el.addEventListener('picture-loaded', onPanoramaxPicture);
                el.addEventListener('psv:view-rotated', onPanoramaxRotate);
                el.addEventListener('view-rotated', onPanoramaxRotate);
                el.addEventListener('ready', function () {
                    state.pnx.ready = true;
                    setStatus('panoramax', 'Ready');
                    if (state.pnx.pendingPicture) {
                        var pic = state.pnx.pendingPicture;
                        state.pnx.pendingPicture = null;
                        try { el.select(null, pic, true); } catch (e) { /* noop */ }
                    }
                    pushPose(true);
                });
                setStatus('panoramax', 'Connecting...');
            })
            .catch(function (error) {
                console.warn('Street view: Panoramax viewer unavailable, using embed', error);
                var pose = currentTarget();
                usePanoramaxFallback(pose ? pose.lat : 0, pose ? pose.lon : 0);
            });
    }

    function onPanoramaxPicture(ev) {
        var d = (ev && ev.detail) || {};
        if (!state.w.panoramax.open) return;
        if (d.picId) setStatus('panoramax', 'Picture ' + String(d.picId).slice(0, 8));
        if (state.pnx.suppressUntil > now()) return;
        if (now() - state.w.panoramax.userAt > CFG.userGestureMs) return;
        apply3dPosition(d.lon, d.lat, d.x, d.y);
        scheduleMirror('panoramax');
    }

    /**
     * The user moved inside one window: after the 3D camera has moved, put the
     * other window at the same place, so the two pictures stay in step.
     */
    function scheduleMirror(fromId) {
        if (state.mirrorTimer) clearTimeout(state.mirrorTimer);
        state.mirrorTimer = setTimeout(function () {
            state.mirrorTimer = 0;
            if (fromId === 'panoramax' && state.w.mapillary.open) {
                var pose = currentPose();
                if (pose) pushToMapillary(pose, true);
            } else if (fromId === 'mapillary' && state.w.panoramax.open) {
                var pose2 = currentPose();
                if (pose2) pushToPanoramax(pose2, true);
            }
        }, CFG.mirrorDelayMs);
    }

    function onPanoramaxRotate(ev) {
        var d = (ev && ev.detail) || {};
        if (!state.w.panoramax.open) return;
        if (state.pnx.suppressUntil > now()) return;
        if (now() - state.w.panoramax.userAt > CFG.userGestureMs) return;
        var t = now();
        if (t - state.pnx.lastRotateAt < 60) return;
        state.pnx.lastRotateAt = t;
        apply3dOrientation(d.x, d.y);
    }

    function setPanoramaxOrientation(pose) {
        var psv = state.pnx.viewer && state.pnx.viewer.psv;
        if (!psv || typeof psv.setXYZ !== 'function') return;
        var xyz = null;
        try { xyz = psv.getXYZ(); } catch (e) { xyz = null; }
        var zoom = xyz && typeof xyz.z === 'number' ? xyz.z : 50;
        state.pnx.suppressUntil = now() + CFG.applyGuardMs;
        try {
            psv.setXYZ(normalizeDeg(pose.heading), clamp(pose.pitch, -90, 90), zoom);
        } catch (e) { /* noop */ }
    }

    function pushToPanoramax(pose, force) {
        var p = state.pnx;
        if (p.fallback) {
            var lat = Math.round(pose.lat * 1e5) / 1e5;
            var lon = Math.round(pose.lon * 1e5) / 1e5;
            if (force || p.lastLat !== lat || p.lastLon !== lon) {
                p.lastLat = lat;
                p.lastLon = lon;
                p.fallback.src = panoramaxEmbedUrl(lat, lon);
            }
            return;
        }
        if (!p.ready || !p.viewer) return;
        var psv = p.viewer.psv;
        if (!psv) return;
        var t = now();
        if (!force && t < p.suppressUntil) return;
        if (!force && t - p.lastPushAt < CFG.refreshMs) return;
        p.lastPushAt = t;

        var moved = p.lastLon === null
            ? Infinity
            : distanceMeters(p.lastLat, p.lastLon, pose.lat, pose.lon);
        if (moved > CFG.moveThresholdMeters || p.lastLon === null) {
            p.lastLat = pose.lat;
            p.lastLon = pose.lon;
            p.suppressUntil = t + CFG.applyGuardMs;
            setStatus('panoramax', 'Looking...');
            if (typeof psv.goToPosition !== 'function') return;
            var request = psv.goToPosition(pose.lat, pose.lon);
            if (!request || typeof request.then !== 'function') {
                setPanoramaxOrientation(pose);
                return;
            }
            request.then(function () {
                setPanoramaxOrientation(pose);
                setStatus('panoramax', 'Synced');
            }, function () {
                setStatus('panoramax', 'No picture here');
            });
        } else {
            setPanoramaxOrientation(pose);
            setStatus('panoramax', 'Synced');
        }
    }

    function showPanoramaxPicture(picId) {
        openWindow('panoramax');
        state.pnx.pendingPicture = picId;
        if (state.pnx.viewer && state.pnx.ready) {
            state.pnx.pendingPicture = null;
            try { state.pnx.viewer.select(null, picId, true); } catch (e) { /* noop */ }
        }
    }

    // ------------------------------------------------------------------
    // Mapillary
    // ------------------------------------------------------------------

    function queryMapillary(lat, lon, radiusDeg) {
        var token = getMapillaryToken();
        if (!token) return Promise.resolve(null);
        var bbox = [lon - radiusDeg, lat - radiusDeg,
            lon + radiusDeg, lat + radiusDeg].join(',');
        var url = 'https://graph.mapillary.com/images?access_token=' +
            encodeURIComponent(token) +
            '&fields=id,geometry,computed_geometry&bbox=' + bbox + '&limit=50';
        return fetch(url).then(function (response) {
            if (!response.ok) throw new Error('Mapillary HTTP ' + response.status);
            return response.json();
        }).then(function (json) {
            var list = (json && json.data) || [];
            var maxDistance = radiusDeg * 111320 * 1.5;
            return list.map(function (image) {
                var geom = image.geometry || image.computed_geometry;
                var coords = geom && geom.coordinates;
                if (!coords) return null;
                return {
                    id: image.id,
                    distance: distanceMeters(lat, lon, coords[1], coords[0])
                };
            }).filter(function (item) {
                return !!item && item.distance <= maxDistance;
            }).sort(function (a, b) {
                return a.distance - b.distance;
            });
        });
    }

    /** Nearest Mapillary images, closest first (small area, then wider). */
    function findMapillaryImages(lat, lon) {
        return queryMapillary(lat, lon, CFG.searchRadiusDeg).then(function (list) {
            if (list.length) return list;
            return queryMapillary(lat, lon, CFG.searchRadiusDeg * 4);
        });
    }

    /**
     * MapillaryJS keeps its blurred cover on top until it is told to go away.
     * While the cover is up no WebGL canvas is created.
     */
    function revealMapillary() {
        var viewer = state.mly.viewer;
        if (!viewer) return;
        try {
            if (typeof viewer.deactivateCover === 'function') viewer.deactivateCover();
        } catch (e) { /* noop */ }
    }

    function createMapillaryViewer(imageId) {
        var body = state.w.mapillary.body;
        if (!body || state.mly.viewer) return !!state.mly.viewer;
        if (!window.mapillary || !window.mapillary.Viewer) return false;
        var initialId = state.mly.pendingImageId || imageId;
        state.mly.pendingImageId = null;
        var container = document.createElement('div');
        container.className = 'svwin-mly';
        body.appendChild(container);
        try {
            state.mly.viewer = new window.mapillary.Viewer({
                accessToken: getMapillaryToken(),
                container: container,
                imageId: initialId
            });
        } catch (error) {
            console.warn('Street view: cannot start MapillaryJS', error);
            setStatus('mapillary', 'Viewer error');
            return false;
        }
        state.mly.ready = true;
        state.mly.imageId = initialId;
        state.mly.viewer.on('position', onMapillaryPosition);
        state.mly.viewer.on('pov', onMapillaryPov);
        revealMapillary();
        setStatus('mapillary', 'Synced');
        return true;
    }

    function initMapillary() {
        if (state.mly.loading || state.mly.viewer) return;
        state.mly.loading = true;
        setStatus('mapillary', 'Loading...');
        if (!getMapillaryToken()) {
            setStatus('mapillary', 'No access token');
        }
        loadCss(CFG.mapillaryCss);
        loadScript(CFG.mapillaryScript)
            .then(function () {
                if (!window.mapillary || !window.mapillary.Viewer) {
                    throw new Error('MapillaryJS not available');
                }
                pushPose(true);
            })
            .catch(function (error) {
                console.warn('Street view: Mapillary viewer unavailable', error);
                setStatus('mapillary', 'Viewer unavailable');
            });
    }

    function onMapillaryPosition() {
        var m = state.mly;
        if (!state.w.mapillary.open || !m.viewer) return;
        if (m.suppressUntil > now()) return;
        if (now() - state.w.mapillary.userAt > CFG.userGestureMs) return;
        m.viewer.getPosition().then(function (position) {
            if (!position || !position.lngLat) return;
            if (m.suppressUntil > now()) return;
            apply3dPosition(position.lngLat.lng, position.lngLat.lat);
            scheduleMirror('mapillary');
        }, function () { /* noop */ });
    }

    function onMapillaryPov() {
        var m = state.mly;
        if (!state.w.mapillary.open || !m.viewer) return;
        if (m.suppressUntil > now()) return;
        if (now() - state.w.mapillary.userAt > CFG.userGestureMs) return;
        var t = now();
        if (t - m.lastEventAt < 60) return;
        m.lastEventAt = t;
        m.viewer.getPointOfView().then(function (pov) {
            if (!pov || m.suppressUntil > now()) return;
            apply3dOrientation(pov.bearing, pov.tilt);
        }, function () { /* noop */ });
    }

    function applyMapillaryOrientation(pose) {
        var m = state.mly;
        if (!m.viewer) return;
        m.suppressUntil = now() + CFG.applyGuardMs;
        try {
            m.viewer.setPointOfView({
                bearing: normalizeDeg(pose.heading),
                tilt: clamp(pose.pitch, -90, 90)
            });
        } catch (e) { /* noop */ }
    }

    function pushToMapillary(pose, force) {
        var m = state.mly;
        if (!m.loading && !window.mapillary) return;
        var t = now();
        if (!force && t < m.suppressUntil) return;
        if (!force && t - m.lastPushAt < CFG.refreshMs) return;
        m.lastPushAt = t;

        if (m.viewer && !force) {
            var moved = m.lastLon === null || m.lastLon === undefined
                ? Infinity
                : distanceMeters(m.lastLat, m.lastLon, pose.lat, pose.lon);
            if (moved <= CFG.moveThresholdMeters) {
                applyMapillaryOrientation(pose);
                setStatus('mapillary', 'Synced');
                return;
            }
        }

        findMapillaryImages(pose.lat, pose.lon).then(function (list) {
            if (!list.length) {
                setStatus('mapillary', 'No imagery here');
                return;
            }
            m.lastLat = pose.lat;
            m.lastLon = pose.lon;
            if (!m.viewer) {
                createMapillaryViewer(list[0].id);
                m.suppressUntil = now() + CFG.applyGuardMs;
                applyMapillaryOrientation(pose);
                return;
            }
            // Keep the picture already shown when it is still one of the
            // nearest ones, so a small move does not reload the image.
            var current = null;
            var rest = [];
            list.forEach(function (item) {
                if (item.id === m.imageId) current = item;
                else rest.push(item);
            });
            moveToCandidate(current ? [current].concat(rest) : rest, 0, pose);
        }).catch(function (error) {
            setStatus('mapillary', error && error.message ? error.message : 'Lookup failed');
        });
    }

    /** Try the nearest pictures in turn: some images cannot be opened. */
    function moveToCandidate(candidates, index, pose) {
        var m = state.mly;
        if (!m.viewer || index >= Math.min(candidates.length, 3)) {
            if (!candidates.length) setStatus('mapillary', 'No imagery here');
            else setStatus('mapillary', 'Picture unavailable');
            return;
        }
        var image = candidates[index];
        if (image.id === m.imageId) {
            applyMapillaryOrientation(pose);
            setStatus('mapillary', 'Synced');
            return;
        }
        m.imageId = image.id;
        m.suppressUntil = now() + CFG.applyGuardMs;
        m.viewer.moveTo(image.id).then(function () {
            revealMapillary();
            applyMapillaryOrientation(pose);
            setStatus('mapillary', 'Synced');
        }, function () {
            m.imageId = null;
            moveToCandidate(candidates, index + 1, pose);
        });
    }

    function showMapillaryImage(imageId) {
        state.mly.pendingImageId = imageId;
        openWindow('mapillary');
        if (state.mly.viewer) {
            state.mly.pendingImageId = null;
            state.mly.imageId = imageId;
            state.mly.suppressUntil = now() + CFG.applyGuardMs;
            state.mly.viewer.moveTo(imageId).then(revealMapillary, function () {
                setStatus('mapillary', 'Cannot open picture');
            });
        }
    }

    // ------------------------------------------------------------------
    // Public API
    // ------------------------------------------------------------------

    window.streetView = {
        open: function (id) {
            if (id) openWindow(id);
            else openBoth();
        },
        close: function (id) {
            if (id) closeWindow(id);
            else closeBoth();
        },
        /** 3D nav button: both windows on or both off. */
        toggle: toggleBoth,
        toggleWindow: toggleWindow,
        isOpen: function (id) {
            return id ? !!state.w[id].open : anyOpen();
        },
        syncNow: function () { pushPose(true); },
        showPanoramaxPicture: showPanoramaxPicture,
        showMapillaryImage: showMapillaryImage,
        goTo: goToLonLat
    };

    window.addEventListener('ol3dInitialized', function () {
        hookCamera();
        ensureLayers();
        if (anyOpen()) setTimeout(function () { pushPose(true); }, 300);
    });
    window.addEventListener('ol3dDestroyed', function () {
        unhookCamera();
    });

    // The coverage layers need the OL map. It usually exists before this
    // module, but a short poll covers slower start orders.
    var tries = 0;
    var timer = setInterval(function () {
        if (window.map && window.map.addLayer) {
            ensureLayers();
            clearInterval(timer);
            return;
        }
        if (++tries > 40) clearInterval(timer);
    }, 500);

    console.log('Street view module loaded (Panoramax + Mapillary windows)');
})();
