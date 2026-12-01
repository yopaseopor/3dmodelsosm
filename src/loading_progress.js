// ---------------------------------------------------------------------------
// loading_progress.js — progress of the 3D scene build, reported in ONE panel
// ---------------------------------------------------------------------------
// Why this exists: entering 3D used to look like the browser had hung. The
// model renderer used to build the entire scene inside one tick, so the tab
// stopped painting while every glTF was fetched, decoded and uploaded, and
// there was nothing on screen to say what was happening. The renderer now
// streams the work across frames (see model_renderer pumpQueue).
//
// This module no longer draws a panel of its own.
// ------------------------------------------------
// It used to be a second floating box showing a percentage, an ETA, loaded
// bytes and the JS heap — the same facts, from a different accounting, as the
// "Memory & data" panel. Two boxes with two byte totals is worse than one, so
// the numbers are now published into that panel (src/resource_budget.js) as a
// "3D scene build" section: percentage, stage, elapsed/remaining and feature
// counts, right above the cache accounts and the download breakdown.
//
// Progress is still a blend of three independent things, because none of them
// alone describes "is the 3D scene ready":
//   * placement  — features actually turned into primitives (the model queue)
//   * terrain    — Cesium's own tile load progress for the DEM/imagery
//   * bytes      — the Resource Timing API, counted by the panel itself
//
// window.loadingProgress is the public surface:
//   begin(opts)  start tracking and show the progress section
//   step(n, done, total)   called by the renderer's per-frame pump
//   drained()    the placement queue is empty
//   terrain(queued, processing, ready)  Cesium tileLoadProgressEvent
//   finish()     mark the build complete, leave the summary visible
//   fail(msg)    something went wrong; show it in the progress section

(function () {
    'use strict';

    var state = {
        active: false,
        title: 'Building 3D scene',
        startedAt: 0,
        // Smoothed throughput (items/second). A single item can take a long
        // time (a big glTF decode), so a raw last-item delta makes the ETA
        // jump around uselessly; an EWMA over ~1s reads much better.
        rate: 0,
        lastTickAt: 0,
        placed: 0,
        placementTotal: 0,
        drained: false,
        terrain: { queued: 0, processing: 0, ready: 0, valid: false },
        // A second, independent queue (buildings) reports through the same
        // panel: it is separate work with its own total, so it gets its own
        // counters rather than being folded into the model numbers.
        sub: { done: 0, total: 0, label: 'building extrusions' },
        modelsPlaced: null,      // models produced by the finished pass
        assetsPending: 0,
        operable: false,
        phase: '',
        failure: ''
    };

    // -------------------------------------------------------------------------
    // Formatting
    // -------------------------------------------------------------------------
    function formatClock(ms) {
        if (!isFinite(ms) || ms < 0) return '—';
        var total = Math.round(ms / 1000);
        var minutes = Math.floor(total / 60);
        var seconds = total % 60;
        if (minutes >= 60) {
            var hours = Math.floor(minutes / 60);
            return hours + 'h ' + (minutes % 60) + 'm';
        }
        return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;   // e.g. 2:05
    }

    // -------------------------------------------------------------------------
    // Progress maths
    // -------------------------------------------------------------------------
    /**
     * Blended completion 0..1.
     *
     * Placement dominates (0.55) because that is the work we control, terrain
     * refinement takes 0.25 (it has its own, much longer tail), and a second
     * queue (buildings) adds its own 20% when it has work. Loaded bytes are
     * not blended in here: the panel shows them separately, from the same
     * Resource Timing source it uses for every other download.
     */
    function progressRatio() {
        if (state.operable) return 1;
        // Weights are renormalised over the channels that actually have work.
        // A hard-coded "already done" bonus once made the panel open at 30%
        // before a single model was placed.
        var placed = state.drained ? 1
            : (state.placementTotal > 0 ? Math.min(1, state.placed / state.placementTotal) : 0);

        var t = state.terrain;
        var terrain;
        if (t.valid && (t.queued + t.processing) > 0) {
            var pending = t.queued + t.processing;
            var throughput = Math.max(1, t.ready);           // guards divide-by-zero
            terrain = Math.max(0, Math.min(1, 1 - pending / (pending + throughput)));
        } else if (t.valid) {
            terrain = 1;             // nothing queued, nothing processing
        } else {
            terrain = state.drained ? 1 : 0;   // never reported: only trust it once idle
        }

        var ratio = placed * 0.55 + terrain * 0.25;
        var weight = 0.80;
        if (state.sub.total > 0) {
            ratio += Math.min(1, state.sub.done / state.sub.total) * 0.20;
            weight += 0.20;
        }
        return Math.max(0, Math.min(state.drained ? 0.99 : 1, ratio / weight));
    }

    function stageLabel() {
        if (state.failure) return state.failure;
        if (state.phase) return state.phase;
        var sub = state.sub;
        if (sub.total > 0 && sub.done < sub.total) return 'building footprints';
        if (!state.drained) return 'placing models';
        var t = state.terrain;
        if (t.valid && (t.queued + t.processing) > 0) return 'loading terrain';
        if (state.assetsPending > 0) return 'loading ' + state.assetsPending + ' model asset(s)';
        if (!state.operable) return 'waiting for scene to settle';
        // Done and settled: say what was built rather than a vague "finishing".
        if (state.modelsPlaced !== null) return state.modelsPlaced + ' models loaded';
        return 'ready';
    }

    /** Seconds left, from the smoothed placement rate (null until we have one). */
    function etaMs() {
        if (state.operable) return 0;
        if (state.drained) {
            if (state.assetsPending > 0) return null;
            var terrainPending = state.terrain.queued + state.terrain.processing;
            return terrainPending > 0 ? terrainPending * 400 : null;
        }
        if (!state.rate || state.rate <= 0) {
            // No throughput yet. If nothing is left to place, we can still be
            // honest about the terrain tail instead of showing "estimating…".
            var remaining0 = Math.max(0, state.placementTotal - state.placed);
            if (remaining0 > 0) return null;
            var t0 = state.terrain;
            if (t0.valid && (t0.queued + t0.processing) > 0) return (t0.queued + t0.processing) * 400;
            return 0;
        }
        var remaining = Math.max(0, state.placementTotal - state.placed);
        if (remaining === 0) {
            var t2 = state.terrain;
            if (t2.valid && (t2.queued + t2.processing) > 0) return (t2.queued + t2.processing) * 400;
            return 0;
        }
        return (remaining / state.rate) * 1000;
    }

    // -------------------------------------------------------------------------
    // Publish into the single memory & data panel
    // -------------------------------------------------------------------------
    function publish() {
        var panel = window.resourceBudget;
        if (!panel || !panel.progress) return;

        var pct = state.failure ? 1 : progressRatio();
        var eta = etaMs();
        // Time PASSED, next to the estimate, on the same line: the two only mean
        // something together, and a clock that visibly counts up is the only way
        // to tell a slow build from a frozen one.
        var hasClock = state.startedAt > 0;
        var elapsed = hasClock ? Date.now() - state.startedAt : 0;
        var elapsedText = !hasClock ? ''
            : state.operable ? 'built in ' + formatClock(elapsed)
            : 'elapsed ' + formatClock(elapsed);
        var etaText = state.failure ? ''
            : state.operable ? 'ready'
            : state.drained
                ? (eta === null ? 'waiting for full readiness' : 'roughly ' + formatClock(eta) + ' left')
                : (eta === null ? 'working…' : 'about ' + formatClock(eta) + ' left');

        var detail = [];
        if (state.placementTotal) detail.push(state.placed + ' / ' + state.placementTotal + ' features');
        // The finished stage line already says "N models loaded"; do not repeat
        // it in the detail row.
        if (state.modelsPlaced !== null && !state.operable) detail.push(state.modelsPlaced + ' models');
        if (state.sub.total) detail.push(state.sub.done + ' / ' + state.sub.total + ' buildings');
        if (state.assetsPending > 0) detail.push(state.assetsPending + ' asset(s) pending');

        panel.progress({
            title: state.title,
            ratio: pct,
            stage: stageLabel(),
            detail: detail.join(' · '),
            eta: etaText,
            elapsed: elapsedText,
            timing: [elapsedText, etaText].filter(Boolean).join(' · '),
            error: !!state.failure
        });
    }

    // -------------------------------------------------------------------------
    // Public surface
    // -------------------------------------------------------------------------
    window.loadingProgress = {
        /** Start tracking; the section appears in the memory panel. */
        begin: function (opts) {
            opts = opts || {};
            state.active = true;
            state.title = opts.title || 'Building 3D scene';
            state.startedAt = Date.now();
            state.lastTickAt = state.startedAt;
            state.rate = 0;
            state.placed = 0;
            state.placementTotal = 0;
            state.drained = false;
            state.terrain = { queued: 0, processing: 0, ready: 0, valid: false };
            state.sub = { done: 0, total: 0, label: 'building extrusions' };
            state.modelsPlaced = null;
            state.assetsPending = 0;
            state.operable = false;
            state.phase = '';
            state.failure = '';
            publish();

            if (this._timer) clearInterval(this._timer);
            this._timer = setInterval(function () { publish(); }, 250);
        },

        phase: function (label) {
            state.phase = label || '';
            if (state.active) publish();
        },

        assetsPending: function (count) {
            state.assetsPending = Math.max(0, Number(count) || 0);
            if (state.active) publish();
        },

        /**
         * The renderer tells us how many features the sweep is about to walk,
         * BEFORE it walks them, so the percentage is real from the first tick.
         */
        total: function (n) {
            if (isFinite(n) && n >= 0) state.placementTotal = n;
            if (state.active) publish();
        },

        /**
         * Final line: the pass is over, this is what it produced. The section
         * stays up so the result is visible.
         */
        summary: function (placed) {
            // `placed` is the number of MODELS, not of features: the bar tracks
            // features (state.placed / state.placementTotal), so mixing the two
            // made the counter read "233/1295 placed".
            state.drained = true;
            state.modelsPlaced = isFinite(placed) ? placed : 0;
            state.phase = '';
            state.title = 'Finishing 3D scene';
            publish();
        },

        /** Called by the renderer's per-frame pump after each feature. */
        step: function (n, done, total) {
            if (!state.active) return;
            var now = Date.now();
            var deltaMs = now - state.lastTickAt;
            state.lastTickAt = now;
            if (deltaMs > 0) {
                var instant = (n || 1) / (deltaMs / 1000);
                state.rate = state.rate > 0 ? (state.rate * 0.7 + instant * 0.3) : instant;
            }
            if (isFinite(done)) state.placed = done;
            if (isFinite(total)) state.placementTotal = total;
        },

        /** The placement queue is empty. */
        drained: function () {
            if (!state.active) return;
            state.drained = true;
            publish();
        },

        /**
         * The buildings queue reports its own total (it is filled after the
         * panel is already on screen, so there is nothing to count at begin()).
         */
        sub: function (total, done) {
            if (isFinite(total)) state.sub.total = total;
            if (isFinite(done)) state.sub.done = done;
            if (state.active) publish();
        },

        /** Cesium tileLoadProgressEvent. */
        terrain: function (queued, processing, ready) {
            state.terrain = { queued: queued, processing: processing, ready: ready, valid: true };
        },

        render: publish,

        /** Mark the tracked work complete and leave its result visible. */
        finish: function (title) {
            if (this._timer) { clearInterval(this._timer); this._timer = null; }
            state.active = false;
            state.operable = true;
            // A finished build is, by definition, past placement. Without this
            // the final frame still said "placing models" next to 100%.
            state.drained = true;
            state.phase = '';
            state.failure = '';
            state.title = title || (state.modelsPlaced !== null ? '3D scene ready' : 'Loading complete');
            publish();
        },

        /** Remove the progress section (the memory panel itself stays). */
        close: function () {
            if (this._timer) { clearInterval(this._timer); this._timer = null; }
            if (window.resourceBudget && window.resourceBudget.clearProgress) {
                window.resourceBudget.clearProgress();
            }
        },

        /** Re-publish the last progress snapshot. */
        open: function () {
            publish();
        },

        /** Never leave the user staring at a bar that will not move. */
        fail: function (message) {
            if (this._timer) { clearInterval(this._timer); this._timer = null; }
            state.active = false;
            state.operable = false;
            state.failure = message || '3D scene could not be completed';
            state.title = '3D scene could not be completed';
            publish();
        }
    };

    // A 3D session can be torn down at any time; make sure the progress section
    // goes with it, otherwise leaving 3D leaves a dead bar on screen.
    window.addEventListener('ol3dDestroyed', function () {
        if (window.loadingProgress) {
            window.loadingProgress.finish();
            window.loadingProgress.close();
        }
    });
})();
