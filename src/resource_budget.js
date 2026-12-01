// ---------------------------------------------------------------------------
// resource_budget.js — who is holding memory, how much, and what it costs
// ---------------------------------------------------------------------------
// Why this exists
// ---------------
// Every subsystem in this app kept its own cache and its own private idea of
// "a reasonable limit": precharge had byte caps, poi_signs had a fixed count of
// 1200 sign images, the GeoJSON loader kept every layer forever, the 3D
// renderer had a primitive ceiling, and Cesium kept decoded glTFs. None of
// them could see the others. On a big file the tab could sit at several
// hundred megabytes with no single owner over its limit, and there was nowhere
// to look to find out which one was heavy.
//
// This module is that missing central view. A subsystem registers an ACCOUNT,
// tells it what it holds (an id and a byte cost per item, or a sampled count
// for things it manages itself), and the account enforces a byte/count budget
// by asking the owner to evict least-recently-used entries. A single panel,
// updated once a second, then shows every account with exact percentages and
// quantities, plus the browser's own JS heap figure and a breakdown of what
// has actually been downloaded.
//
// Pressure, not just budgets
// --------------------------
// Per-account budgets bound the caches. The HEAP is the other half: when
// performance.memory says we are near the browser's limit, the manager trims
// every evictable account (down to TRIM_TARGET of its budget) instead of
// waiting for the tab to be killed. That is the "spending" part — memory is
// given back before the GC has to fight for it.
//
// window.resourceBudget is the public surface:
//   account(name, opts)  register/get an account; opts:
//                          label, unit, budgetBytes, budgetCount, evict
//                        evict(needBytes, needCount) must free at least that
//                        much by calling account.remove()/account.clear()
//   trim(targetRatio)    ask every evictable account to cut to a fraction
//   report()             plain data: heap, accounts, loaded bytes by kind
//   show() / hide() / toggle()
// ---------------------------------------------------------------------------
(function () {
    'use strict';

    /** Heap usage above this fraction of the JS heap limit starts trimming. */
    var HIGH_HEAP_RATIO = 0.78;
    /** Trimming stops below this. The gap stops trim/refill oscillation. */
    var LOW_HEAP_RATIO = 0.60;
    /** When pressure trimming runs, accounts are cut to this of their budget. */
    var TRIM_TARGET = 0.6;
    /** At most one pressure pass this often (ms). */
    var PRESSURE_INTERVAL_MS = 4000;
    /** Panel refresh. One second is enough for every number here to be useful. */
    var RENDER_INTERVAL_MS = 1000;
    var STORAGE_KEY = 'osm3dResourceStatsCollapsed';

    var state = {
        accounts: Object.create(null),
        order: [],
        lastPressureAt: 0,
        lastTrimFreed: 0,
        pressureBackoffUntil: 0,
        lastTrimReason: '',
        interacting: false,
        interactTimer: null,
        progress: null,
        panel: null,
        timer: null,
        collapsed: false,
        dismissed: false,
        renderAt: 0,
        loadingCache: null,
        loadingCacheAt: 0
    };

    function positive(value) {
        var n = Number(value);
        return isFinite(n) && n > 0 ? n : 0;
    }

    function now() {
        return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    // -------------------------------------------------------------------------
    // Formatting
    // -------------------------------------------------------------------------
    function formatBytes(bytes) {
        if (!isFinite(bytes) || bytes <= 0) return '0 B';
        var units = ['B', 'KB', 'MB', 'GB'];
        var i = Math.floor(Math.log(bytes) / Math.log(1024));
        if (i < 0) i = 0;
        if (i >= units.length) i = units.length - 1;
        var value = bytes / Math.pow(1024, i);
        return (i === 0 ? value.toFixed(0) : value.toFixed(1)) + ' ' + units[i];
    }

    function formatNumber(value) {
        var n = Math.round(Number(value) || 0);
        try { return n.toLocaleString(); } catch (e) { return String(n); }
    }

    function formatPercent(value) {
        if (!isFinite(value)) return '—';
        var pct = value * 100;
        if (pct > 0 && pct < 1) return '<1%';
        return Math.round(pct) + '%';
    }

    // -------------------------------------------------------------------------
    // Accounts
    // -------------------------------------------------------------------------
    /**
     * Create (or return) an account.
     *
     * The entries map is the source of truth for byte totals; owners keep
     * their own store alongside it and must call remove() when they drop an
     * entry (that is what makes the numbers trustworthy).
     */
    function makeAccount(name, opts) {
        if (state.accounts[name]) {
            state.accounts[name].configure(opts || {});
            return state.accounts[name];
        }
        opts = opts || {};
        var acc = {
            name: name,
            label: opts.label || name,
            unit: opts.unit || 'items',
            priority: typeof opts.priority === 'number' ? opts.priority : 100,
            budgetBytes: positive(opts.budgetBytes),
            budgetCount: positive(opts.budgetCount),
            evict: typeof opts.evict === 'function' ? opts.evict : null,
            entries: new Map(),
            bytesUsed: 0,
            peakBytes: 0,
            sampledCount: 0,
            sampledBytes: 0,
            note: opts.note || '',
            enforcing: false
        };

        acc.configure = function (next) {
            next = next || {};
            if (next.label) acc.label = next.label;
            if (next.unit) acc.unit = next.unit;
            if (next.note !== undefined) acc.note = next.note;
            if (next.budgetBytes !== undefined) acc.budgetBytes = positive(next.budgetBytes);
            if (next.budgetCount !== undefined) acc.budgetCount = positive(next.budgetCount);
            if (typeof next.evict === 'function') acc.evict = next.evict;
            return acc;
        };

        /** Record (or update) one item and its byte cost. */
        acc.set = function (id, bytes, meta) {
            var cost = Math.max(0, Number(bytes) || 0);
            var previous = acc.entries.get(id);
            if (previous) acc.bytesUsed -= previous.bytes;
            acc.entries.set(id, { bytes: cost, meta: meta || null, at: now() });
            acc.bytesUsed += cost;
            if (acc.bytesUsed > acc.peakBytes) acc.peakBytes = acc.bytesUsed;
            maybeEnforce(acc);
            return acc;
        };

        /** Mark an item as recently used so eviction keeps it longer. */
        acc.touch = function (id) {
            var entry = acc.entries.get(id);
            if (entry) entry.at = now();
            return acc;
        };

        acc.remove = function (id) {
            var entry = acc.entries.get(id);
            if (!entry) return false;
            acc.entries.delete(id);
            acc.bytesUsed = Math.max(0, acc.bytesUsed - entry.bytes);
            return true;
        };

        acc.clear = function () {
            acc.entries.clear();
            acc.bytesUsed = 0;
            return acc;
        };

        /**
         * Report things the account does not track one by one (a live
         * primitive census, for instance): a quantity, and optionally bytes.
         */
        acc.sample = function (count, bytes) {
            acc.sampledCount = Math.max(0, Number(count) || 0);
            if (bytes !== undefined) acc.sampledBytes = Math.max(0, Number(bytes) || 0);
            return acc;
        };

        acc.count = function () {
            return Math.max(acc.entries.size, acc.sampledCount);
        };
        acc.bytes = function () {
            return acc.bytesUsed + acc.sampledBytes;
        };
        acc.countRatio = function () {
            return acc.budgetCount > 0 ? acc.count() / acc.budgetCount : 0;
        };
        acc.byteRatio = function () {
            return acc.budgetBytes > 0 ? acc.bytes() / acc.budgetBytes : 0;
        };
        /** Worst of the two configured ratios: what the panel bar shows. */
        acc.ratio = function () {
            return Math.max(acc.countRatio(), acc.byteRatio());
        };
        acc.summary = function () {
            var features = 0;
            acc.entries.forEach(function (entry) {
                if (entry.meta && isFinite(entry.meta.features)) features += entry.meta.features;
            });
            return {
                name: acc.name,
                label: acc.label,
                unit: acc.unit,
                note: acc.note,
                count: acc.count(),
                bytes: acc.bytes(),
                features: features,
                budgetCount: acc.budgetCount,
                budgetBytes: acc.budgetBytes,
                countRatio: acc.countRatio(),
                byteRatio: acc.byteRatio(),
                ratio: acc.ratio(),
                evictable: !!acc.evict,
                peakBytes: acc.peakBytes
            };
        };

        state.accounts[name] = acc;
        state.order.push(acc);
        // Lowest priority first: these are the caches trimmed first under
        // heap pressure. Registered order breaks ties of equal priority.
        state.order.sort(function (a, b) { return a.priority - b.priority; });
        return acc;
    }

    /**
     * Enforce an account's own budgets.
     *
     * The owner's evict() runs synchronously and calls back into remove(), so
     * re-entrancy is blocked: one pass per overspend, never a cascade.
     */
    function maybeEnforce(acc) {
        if (!acc.evict) return;
        var overBytes = acc.budgetBytes > 0 ? acc.bytes() - acc.budgetBytes : 0;
        var overCount = acc.budgetCount > 0 ? acc.count() - acc.budgetCount : 0;
        if (overBytes <= 0 && overCount <= 0) return;
        if (acc.enforcing) return;
        acc.enforcing = true;
        try {
            acc.evict(Math.max(0, overBytes), Math.max(0, overCount));
        } catch (error) {
            console.warn('resourceBudget: eviction failed for ' + acc.name + ':', error);
        } finally {
            acc.enforcing = false;
        }
    }

    // -------------------------------------------------------------------------
    // Heap pressure
    // -------------------------------------------------------------------------
    function heapSample() {
        try {
            var memory = performance.memory;
            if (memory && memory.usedJSHeapSize) {
                return {
                    used: memory.usedJSHeapSize,
                    limit: memory.jsHeapSizeLimit || 0,
                    total: memory.totalJSHeapSize || 0
                };
            }
        } catch (error) { /* not exposed */ }
        return null;
    }

    /**
     * Trim caches because the heap is getting close to its ceiling.
     *
     * This is deliberately harsher than the per-account budgets: the point is
     * to hand memory back to the browser while the page is still alive, not to
     * shave a cache entry. Only accounts that can evict are touched, and only
     * their own LRU entries — nothing live in the scene.
     */
    // A trim that frees almost nothing is not worth repeating every few
    // seconds: on a big scene the heap can sit above the threshold because of
    // live Cesium geometry, and re-clearing the same caches on a loop just
    // makes the app stutter. Back off when the previous trim was ineffective.
    var WEAK_TRIM_BYTES = 2 * 1024 * 1024;
    var WEAK_TRIM_BACKOFF_MS = 60000;

    function applyHeapPressure(heap) {
        if (!heap || !heap.limit) return;
        var ratio = heap.used / heap.limit;
        if (ratio < HIGH_HEAP_RATIO) return;
        var stamp = Date.now();
        if (stamp - state.lastPressureAt < PRESSURE_INTERVAL_MS) return;
        if (stamp < state.pressureBackoffUntil) return;
        state.lastPressureAt = stamp;
        state.lastTrimReason = 'heap at ' + formatPercent(ratio);
        var freed = trim(TRIM_TARGET);
        state.lastTrimFreed = freed;
        if (freed < WEAK_TRIM_BYTES) {
            state.pressureBackoffUntil = stamp + WEAK_TRIM_BACKOFF_MS;
            state.lastTrimReason = 'heap at ' + formatPercent(ratio) + ', little left to free';
        } else {
            state.pressureBackoffUntil = 0;
        }
    }

    /** Ask every evictable account to cut down to `targetRatio` of its budget. */
    function trim(targetRatio) {
        var target = typeof targetRatio === 'number' && targetRatio >= 0 && targetRatio < 1 ? targetRatio : TRIM_TARGET;
        var freed = 0;
        for (var i = 0; i < state.order.length; i++) {
            var acc = state.order[i];
            if (!acc.evict) continue;
            var wantBytes = acc.budgetBytes > 0
                ? Math.max(0, acc.bytes() - acc.budgetBytes * target)
                : Math.max(0, acc.bytes() * (1 - target));
            var wantCount = acc.budgetCount > 0
                ? Math.max(0, acc.count() - acc.budgetCount * target)
                : 0;
            if (wantBytes <= 0 && wantCount <= 0) continue;
            if (acc.enforcing) continue;
            var before = acc.bytes();
            acc.enforcing = true;
            try {
                acc.evict(Math.ceil(wantBytes), Math.ceil(wantCount));
            } catch (error) {
                console.warn('resourceBudget: trim failed for ' + acc.name + ':', error);
            } finally {
                acc.enforcing = false;
            }
            freed += Math.max(0, before - acc.bytes());
        }
        renderSoon(true);
        return freed;
    }

    // -------------------------------------------------------------------------
    // Loaded-data breakdown (Resource Timing)
    // -------------------------------------------------------------------------
    var LOAD_KINDS = [
        { key: 'terrain', label: 'Terrain tiles', re: /terrain|mapterhorn|copernicus|swisstopo|\.tiff?(\?|$)/i },
        { key: 'models', label: '3D models', re: /\.(glb|gltf|bin|ktx2|basis|dds)(\?|$)/i },
        { key: 'geojson', label: 'GeoJSON', re: /\.(geojson|json|osm)(\?|$)/i },
        { key: 'images', label: 'Images', re: /\.(png|jpe?g|webp|gif|svg)(\?|$)/i },
        { key: 'code', label: 'Scripts & styles', re: /\.(js|css|mjs)(\?|$)/i }
    ];

    function classify(url) {
        for (var i = 0; i < LOAD_KINDS.length; i++) {
            if (LOAD_KINDS[i].re.test(url)) return LOAD_KINDS[i];
        }
        return null;
    }

    /**
     * Group every resource the page has requested by kind, with counts and
     * bytes. transferSize is the wire bytes; encodedBodySize is the floor so a
     * cache hit does not read as zero.
     */
    function loadingStats() {
        var stamp = Date.now();
        if (state.loadingCache && stamp - state.loadingCacheAt < 1500) return state.loadingCache;
        var groups = { };
        var totalBytes = 0, totalRequests = 0;
        LOAD_KINDS.forEach(function (kind) {
            groups[kind.key] = { key: kind.key, label: kind.label, count: 0, bytes: 0, ratio: 0 };
        });
        groups.other = { key: 'other', label: 'Other', count: 0, bytes: 0, ratio: 0 };
        try {
            var entries = performance.getEntriesByType('resource');
            totalRequests = entries.length;
            for (var i = 0; i < entries.length; i++) {
                var entry = entries[i];
                var bytes = Math.max(entry.transferSize || 0, entry.encodedBodySize || 0, 0);
                totalBytes += bytes;
                var kind = classify(entry.name || '');
                var bucket = kind ? groups[kind.key] : groups.other;
                bucket.count++;
                bucket.bytes += bytes;
            }
        } catch (error) { /* Resource Timing unavailable */ }
        var list = [];
        LOAD_KINDS.forEach(function (kind) { list.push(groups[kind.key]); });
        list.push(groups.other);
        for (var j = 0; j < list.length; j++) {
            list[j].ratio = totalBytes > 0 ? list[j].bytes / totalBytes : 0;
        }
        state.loadingCache = {
            totalBytes: totalBytes,
            totalRequests: totalRequests,
            groups: list
        };
        state.loadingCacheAt = stamp;
        return state.loadingCache;
    }

    // -------------------------------------------------------------------------
    // Panel
    // -------------------------------------------------------------------------

    /**
     * Note that the user is touching the panel, so rendering pauses.
     *
     * The release is caught on window and also on a short timeout: a pointerup
     * that lands outside the page (or is swallowed by pointer capture) must not
     * leave the panel permanently frozen at its last frame.
     */
    function markInteracting(value) {
        state.interacting = !!value;
        if (state.interactTimer) {
            clearTimeout(state.interactTimer);
            state.interactTimer = null;
        }
        if (value) {
            state.interactTimer = setTimeout(function () {
                state.interactTimer = null;
                state.interacting = false;
            }, 1500);
        }
    }

    function readCollapsed() {
        try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch (e) { return false; }
    }

    function writeCollapsed(value) {
        state.collapsed = !!value;
        try { window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0'); } catch (e) { /* private mode */ }
    }

    function buildPanel() {
        if (state.panel) return state.panel;
        if (!document.body) return null;

        var host = document.createElement('div');
        host.id = 'osm3d-resources';
        host.setAttribute('role', 'status');
        host.setAttribute('aria-live', 'polite');
        host.style.cssText = [
            'position:fixed',
            'bottom:16px',
            'right:16px',
            'z-index:10000',
            'width:300px',
            'max-width:calc(100vw - 24px)',
            'max-height:52vh',
            'overflow-y:auto',
            // Stop the scroll from reaching the map, so a wheel over the panel
            // scrolls the panel instead of zooming what is underneath it.
            'overscroll-behavior:contain',
            'touch-action:pan-y',
            'padding:12px 14px 11px',
            'border-radius:10px',
            'background:rgba(18,22,28,0.90)',
            'color:#eef2f6',
            'font:12.5px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
            'box-shadow:0 6px 24px rgba(0,0,0,0.45)',
            // The panel must be interactive: with "none" here the body was
            // click-through, so the scrollbar could not be grabbed and the
            // wheel went to the map, making the panel look frozen.
            'pointer-events:auto',
            'transition:opacity .3s ease'
        ].join(';');

        // Keep wheel and touch gestures inside the panel. Without this the map
        // (which listens on document for wheel in some OpenLayers versions)
        // also zooms while the user is trying to scroll the stats.
        host.addEventListener('wheel', function (ev) { ev.stopPropagation(); }, { passive: true });
        host.addEventListener('pointerdown', function (ev) {
            ev.stopPropagation();
            // Do not rewrite the DOM under the user's finger or while dragging.
            markInteracting(true);
        });
        host.addEventListener('touchstart', function (ev) { ev.stopPropagation(); }, { passive: true });
        window.addEventListener('pointerup', function () { markInteracting(false); });
        window.addEventListener('pointercancel', function () { markInteracting(false); });
        window.addEventListener('blur', function () { markInteracting(false); });

        host.innerHTML =
            '<div class="rb-head" title="Drag to move" ' +
                'style="display:flex;align-items:center;gap:8px;cursor:move;touch-action:none;' +
                'user-select:none;-webkit-user-select:none;margin:-2px 0 0">' +
                '<span class="rb-grip" aria-hidden="true" ' +
                    'style="pointer-events:none;opacity:.55;font:14px/1 system-ui,sans-serif">⠿</span>' +
                '<div class="rb-title" style="flex:1;font-weight:600;letter-spacing:.2px">Memory &amp; data</div>' +
                '<button class="rb-toggle" type="button" aria-label="Collapse statistics" title="Collapse statistics" ' +
                    'style="pointer-events:auto;cursor:pointer;width:22px;height:22px;line-height:1;' +
                    'border:1px solid rgba(255,255,255,.28);border-radius:5px;background:transparent;' +
                    'color:#eef2f6;font:13px/1 system-ui,sans-serif;padding:0">−</button>' +
                '<button class="rb-close" type="button" aria-label="Hide statistics" title="Hide statistics" ' +
                    'style="pointer-events:auto;cursor:pointer;width:22px;height:22px;line-height:1;' +
                    'border:1px solid rgba(255,255,255,.28);border-radius:5px;background:transparent;' +
                    'color:#eef2f6;font:16px/1 system-ui,sans-serif;padding:0">×</button>' +
            '</div>' +
            '<div class="rb-body" style="margin-top:8px">' +
                // 3D scene build progress, published by src/loading_progress.js.
                // This used to be a second floating panel with its own byte and
                // heap figures; one panel with one accounting is the point.
                '<div class="rb-progress" style="display:none;margin-bottom:10px;padding-bottom:8px;' +
                    'border-bottom:1px solid rgba(255,255,255,.12)"></div>' +
                '<div class="rb-heap"></div>' +
                '<div class="rb-heap-bar" style="position:relative;height:5px;margin-top:6px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden">' +
                    '<div class="rb-heap-fill" style="position:absolute;inset:0 auto 0 0;width:0%;border-radius:3px;background:linear-gradient(90deg,#3fa9f5,#5fd0a5);transition:width .3s ease"></div>' +
                '</div>' +
                '<div class="rb-accounts" style="margin-top:10px"></div>' +
                '<div class="rb-loaded" style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,.12)"></div>' +
                '<button class="rb-trim" type="button" ' +
                    'style="pointer-events:auto;cursor:pointer;margin-top:9px;padding:4px 9px;' +
                    'border:1px solid rgba(255,255,255,.28);border-radius:6px;background:rgba(255,255,255,.06);' +
                    'color:#eef2f6;font:11.5px system-ui,sans-serif">Free cached memory</button>' +
                '<div class="rb-trim-note" style="margin-top:4px;font-size:11px;opacity:.6"></div>' +
            '</div>';

        document.body.appendChild(host);
        var reopen = document.createElement('button');
        reopen.type = 'button';
        reopen.textContent = 'Memory & data';
        reopen.setAttribute('aria-label', 'Show memory and data statistics');
        reopen.style.cssText = [
            'position:fixed',
            'bottom:16px',
            'right:16px',
            'z-index:10000',
            'display:none',
            'padding:7px 10px',
            'border:1px solid rgba(255,255,255,.28)',
            'border-radius:8px',
            'background:rgba(18,22,28,0.92)',
            'color:#eef2f6',
            'font:12px system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
            'box-shadow:0 6px 24px rgba(0,0,0,0.45)',
            'cursor:pointer'
        ].join(';');
        document.body.appendChild(reopen);

        var panel = {
            host: host,
            reopen: reopen,
            body: host.querySelector('.rb-body'),
            toggle: host.querySelector('.rb-toggle'),
            progress: host.querySelector('.rb-progress'),
            heap: host.querySelector('.rb-heap'),
            heapFill: host.querySelector('.rb-heap-fill'),
            accounts: host.querySelector('.rb-accounts'),
            loaded: host.querySelector('.rb-loaded'),
            trim: host.querySelector('.rb-trim'),
            trimNote: host.querySelector('.rb-trim-note')
        };
        state.panel = panel;

        panel.toggle.addEventListener('click', function () {
            writeCollapsed(!state.collapsed);
            render();
        });
        host.querySelector('.rb-close').addEventListener('click', function () {
            state.dismissed = true;
            render();
        });
        reopen.addEventListener('click', function () {
            state.dismissed = false;
            render();
        });
        panel.trim.addEventListener('click', function () {
            var freed = trim(0.5);
            panel.trimNote.textContent = freed > 0
                ? 'Freed ' + formatBytes(freed) + ' from caches'
                : 'Nothing cached to free right now';
        });

        // The whole header drags the panel. The buttons inside keep working
        // because makeDraggable skips them by default.
        if (window.panelDrag && window.panelDrag.makeDraggable) {
            window.panelDrag.makeDraggable(host, host.querySelector('.rb-head'));
        }
        state.collapsed = readCollapsed();
        return panel;
    }

    /** One account row: quantity, budget, percentage, bytes. */
    function accountRow(summary) {
        var parts = [];
        var quantity = formatNumber(summary.count) + ' ' + summary.unit;
        if (summary.budgetCount > 0) {
            quantity += ' / ' + formatNumber(summary.budgetCount) +
                ' (' + formatPercent(summary.countRatio) + ')';
        }
        parts.push(quantity);
        if (summary.features > 0) parts.push(formatNumber(summary.features) + ' features');
        if (summary.bytes > 0) {
            var bytes = formatBytes(summary.bytes);
            if (summary.budgetBytes > 0) {
                bytes += ' / ' + formatBytes(summary.budgetBytes) +
                    ' (' + formatPercent(summary.byteRatio) + ')';
            }
            parts.push(bytes);
        }
        var ratio = summary.ratio;
        var colour = ratio >= 0.95 ? '#e0674a' : (ratio >= 0.8 ? '#e0b74a' : '#9fb4c7');
        var barWidth = Math.min(100, Math.max(0, ratio * 100));
        return '<div style="margin-top:7px">' +
            '<div style="display:flex;justify-content:space-between;gap:8px">' +
                '<span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
                    summary.label + '</span>' +
                '<span style="color:' + colour + ';font-variant-numeric:tabular-nums;white-space:nowrap">' +
                    (summary.budgetCount > 0 || summary.budgetBytes > 0 ? formatPercent(ratio) : '') + '</span>' +
            '</div>' +
            '<div style="font-size:11.5px;opacity:.72;font-variant-numeric:tabular-nums">' + parts.join(' · ') + '</div>' +
            '<div style="position:relative;height:3px;margin-top:3px;border-radius:2px;background:rgba(255,255,255,.10);overflow:hidden">' +
                '<div style="position:absolute;inset:0 auto 0 0;width:' + barWidth.toFixed(1) + '%;border-radius:2px;background:' + colour + '"></div>' +
            '</div>' +
        '</div>';
    }

    /**
     * The 3D build section: title, percentage, stage, bar and one detail line.
     *
     * The snapshot comes from loading_progress.js, which owns all the progress
     * maths. Keeping the drawing here means there is exactly one place in the
     * app that shows loading numbers, and their bytes/heap are the same
     * numbers as the accounts and the download breakdown below them.
     */
    function renderProgress(panel) {
        var p = state.progress;
        if (!p) {
            if (panel.progress._rbHtml) setHtml(panel.progress, '');
            panel.progress.style.display = 'none';
            return;
        }
        panel.progress.style.display = 'block';
        var pct = Math.max(0, Math.min(1, Number(p.ratio) || 0));
        var colour = p.error ? '#e0674a' : '#5fd0a5';
        var html =
            '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">' +
                '<span style="font-weight:600">' + (p.title || '3D scene') + '</span>' +
                '<span style="font-weight:700;font-variant-numeric:tabular-nums;color:' + colour + '">' +
                    (p.error ? '!' : formatPercent(pct)) +
                '</span>' +
            '</div>' +
            '<div style="font-size:11.5px;opacity:.75;margin-top:1px">' + (p.stage || '') + '</div>' +
            '<div style="position:relative;height:5px;margin-top:6px;border-radius:3px;' +
                'background:rgba(255,255,255,.14);overflow:hidden">' +
                '<div style="position:absolute;inset:0 auto 0 0;width:' + (pct * 100).toFixed(1) + '%;' +
                    'border-radius:3px;background:' + colour + ';transition:width .25s ease"></div>' +
            '</div>' +
            '<div style="font-size:11px;opacity:.62;margin-top:5px;font-variant-numeric:tabular-nums">' +
                (p.timing || p.eta || '') +
            '</div>' +
            (p.detail
                ? '<div style="font-size:11px;opacity:.62;margin-top:1px;font-variant-numeric:tabular-nums">' +
                    p.detail + '</div>'
                : '');
        setHtml(panel.progress, html);
    }

    /**
     * Write innerHTML only when it actually changed.
     *
     * Rebuilding three subtrees every second forced a full layout of the panel
     * even when every figure was identical, and could pull the scroll position
     * around while the user was reading or dragging. Comparing the string is
     * far cheaper than the DOM work it avoids.
     */
    function setHtml(node, html) {
        if (node._rbHtml === html) return false;
        node._rbHtml = html;
        node.innerHTML = html;
        return true;
    }

    function render() {
        var panel = state.panel;
        if (!panel) return;
        // A pointer is held down on the panel: it is being dragged, scrolled or
        // read. Skip this pass rather than relayout under the pointer.
        if (state.interacting) return;
        state.renderAt = now();

        var heap = heapSample();
        var accounts = state.order.map(function (acc) { return acc.summary(); });
        var loading = loadingStats();

        if (state.dismissed) {
            panel.host.style.display = 'none';
            panel.reopen.style.display = 'block';
            return;
        }
        panel.host.style.display = 'block';
        panel.reopen.style.display = 'none';
        panel.body.style.display = state.collapsed ? 'none' : 'block';
        panel.toggle.textContent = state.collapsed ? '+' : '−';
        panel.toggle.setAttribute('aria-expanded', state.collapsed ? 'false' : 'true');
        panel.toggle.title = state.collapsed ? 'Expand statistics' : 'Collapse statistics';
        if (state.collapsed) return;

        renderProgress(panel);

        // Heap: the only figure that covers the whole tab, Cesium heap included.
        if (heap && heap.limit) {
            var heapRatio = heap.used / heap.limit;
            setHtml(panel.heap, 'JS heap <strong>' + formatBytes(heap.used) + '</strong> / ' +
                formatBytes(heap.limit) + ' <span style="opacity:.72">(' +
                formatPercent(heapRatio) + ')</span>');
            panel.heapFill.style.width = Math.min(100, heapRatio * 100).toFixed(1) + '%';
            panel.heapFill.style.background = heapRatio >= HIGH_HEAP_RATIO
                ? 'linear-gradient(90deg,#e0b74a,#e0674a)'
                : 'linear-gradient(90deg,#3fa9f5,#5fd0a5)';
        } else if (heap) {
            setHtml(panel.heap, 'JS heap <strong>' + formatBytes(heap.used) + '</strong>' +
                ' <span style="opacity:.72">(limit not exposed)</span>');
            panel.heapFill.style.width = '0%';
        } else {
            setHtml(panel.heap, 'JS heap <span style="opacity:.72">not exposed by this browser</span>');
            panel.heapFill.style.width = '0%';
        }

        // Accounts: exactly what each subsystem holds, against its own budget.
        if (!accounts.length) {
            setHtml(panel.accounts, '<div style="opacity:.6;margin-top:6px">No tracked caches yet</div>');
        } else {
            var usedBytes = 0, budgetBytes = 0, quantity = 0;
            for (var a = 0; a < accounts.length; a++) {
                usedBytes += accounts[a].bytes;
                budgetBytes += accounts[a].budgetBytes;
                quantity += accounts[a].count;
            }
            var totalRatio = budgetBytes > 0 ? usedBytes / budgetBytes : 0;
            setHtml(panel.accounts,
                accounts.map(accountRow).join('') +
                '<div style="display:flex;justify-content:space-between;gap:8px;margin-top:8px;padding-top:6px;' +
                    'border-top:1px solid rgba(255,255,255,.12);font-size:11.5px;opacity:.8;font-variant-numeric:tabular-nums">' +
                    '<span>Total tracked · ' + formatNumber(quantity) + ' ' +
                        (quantity === 1 ? 'entry' : 'entries') + '</span>' +
                    '<span>' + formatBytes(usedBytes) +
                        (budgetBytes > 0 ? ' / ' + formatBytes(budgetBytes) + ' (' + formatPercent(totalRatio) + ')' : '') +
                    '</span>' +
                '</div>');
        }

        // Loaded data: what has actually been downloaded, and its share.
        var loadingHtml = 'Loaded <strong>' + formatBytes(loading.totalBytes) + '</strong> in ' +
            formatNumber(loading.totalRequests) + ' request' + (loading.totalRequests === 1 ? '' : 's');
        for (var i = 0; i < loading.groups.length; i++) {
            var group = loading.groups[i];
            if (!group.count) continue;
            loadingHtml += '<div style="display:flex;justify-content:space-between;gap:8px;font-size:11.5px;opacity:.78;font-variant-numeric:tabular-nums">' +
                '<span>' + group.label + ' · ' + formatNumber(group.count) + '</span>' +
                '<span>' + formatBytes(group.bytes) + ' (' + formatPercent(group.ratio) + ')</span>' +
            '</div>';
        }
        if (state.lastTrimReason) {
            loadingHtml += '<div style="font-size:11px;opacity:.6;margin-top:3px">Last auto-trim: ' +
                state.lastTrimReason + '</div>';
        }
        setHtml(panel.loaded, loadingHtml);
    }

    /**
     * Ask for a render on the next tick, at most once per frame-batch, so a
     * burst of account updates does not rebuild the DOM dozens of times.
     */
    var renderTimer = null;
    function renderSoon(force) {
        if (!state.panel) return;
        if (!force && now() - state.renderAt < 250) return;
        if (renderTimer) return;
        renderTimer = setTimeout(function () {
            renderTimer = null;
            render();
        }, 60);
    }

    function startTimer() {
        if (state.timer) return;
        state.timer = setInterval(function () {
            var panel = state.panel;
            if (!panel || state.dismissed) return;
            if (document.hidden) return;      // nobody is watching
            if (state.collapsed) {
                // Keep watching the heap even while collapsed: this is when
                // pressure trimming must still happen.
                applyHeapPressure(heapSample());
                return;
            }
            applyHeapPressure(heapSample());
            render();
        }, RENDER_INTERVAL_MS);
    }

    function show() {
        var panel = buildPanel();
        if (!panel) return;
        state.dismissed = false;
        render();
        startTimer();
    }

    // -------------------------------------------------------------------------
    // Public surface
    // -------------------------------------------------------------------------
    window.resourceBudget = {
        account: function (name, opts) { return makeAccount(name, opts); },
        /**
         * Show (or update) the 3D build section. Called by loading_progress.js;
         * passing null is the same as clearProgress().
         */
        progress: function (snapshot) {
            state.progress = snapshot || null;
            if (state.panel) renderSoon(true);
            return state.progress;
        },
        clearProgress: function () {
            state.progress = null;
            if (state.panel) renderSoon(true);
        },
        trim: trim,
        report: function () {
            return {
                heap: heapSample(),
                accounts: state.order.map(function (acc) { return acc.summary(); }),
                loading: loadingStats(),
                lastTrimReason: state.lastTrimReason
            };
        },
        show: show,
        hide: function () { state.dismissed = true; render(); },
        toggle: function () {
            if (state.dismissed) show();
            else state.dismissed = true;
            render();
        }
    };

    // The panel is the point of the module, so it appears on its own once the
    // page has a body. ?stats=0 keeps it out of the way (and stops the work).
    var query = '';
    try { query = window.location.search || ''; } catch (e) { query = ''; }
    var wanted = !/[?&]stats=0\b/.test(query);
    function boot() {
        if (!wanted) return;
        show();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        setTimeout(boot, 0);
    }
})();
