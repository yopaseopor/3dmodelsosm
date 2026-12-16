/**
 * Model visibility.
 *
 * Lets the 3D nav panel enable or disable loaded 3D objects:
 * - by category (single models, line repetitions, area repetitions, area textures)
 * - by model itself (all placed copies of one model file)
 * Disabling only hides primitives (show = false). Nothing is deleted, so
 * enabling again shows the objects at once.
 */
(function () {
    'use strict';

    const hiddenCategories = new Set();
    const hiddenGroups = new Set();
    const CATEGORIES = [
        { id: 'model', label: 'Models' },
        { id: 'line_repetition', label: 'Line repetitions' },
        { id: 'area_repetition', label: 'Area repetitions' },
        { id: 'area_texture', label: 'Area textures' }
    ];

    function entryKey(key) {
        return key === undefined || key === null ? '' : String(key);
    }

    function fileBaseName(url) {
        if (!url) return '';
        const clean = String(url).split('?')[0].split('#')[0];
        const parts = clean.split('/');
        return parts[parts.length - 1] || '';
    }

    function getFeatureName(entry) {
        const feature = entry && entry.feature;
        if (!feature || typeof feature.get !== 'function') return '';
        const direct = feature.get('name') || feature.get('ref') || feature.get('title');
        if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
            return String(direct).trim();
        }
        const tagKeys = ['highway', 'amenity', 'shop', 'tourism', 'historic', 'leisure',
            'landuse', 'natural', 'barrier', 'building', 'man_made', 'railway',
            'public_transport', 'emergency', 'office', 'craft', 'sport', 'place',
            'waterway', 'aeroway', 'power', 'healthcare'];
        for (let i = 0; i < tagKeys.length; i++) {
            const value = feature.get(tagKeys[i]);
            if (value !== undefined && value !== null &&
                String(value).trim() !== '' && String(value) !== 'no') {
                return tagKeys[i] + ' = ' + value;
            }
        }
        try {
            const id = feature.getId ? feature.getId() : null;
            if (id !== undefined && id !== null && String(id) !== '') {
                return 'OSM ' + id;
            }
        } catch (e) { /* no feature id */ }
        return '';
    }

    function getEntryName(key, entry) {
        const featureName = getFeatureName(entry);
        if (featureName) return featureName;
        const file = fileBaseName(entry && entry.modelUrl);
        if (file) return file;
        return 'Model ' + entryKey(key);
    }

    /** Identity of the model itself: its file, or its feature as fallback. */
    function getEntryModelId(key, entry) {
        const url = entry && entry.modelUrl ? String(entry.modelUrl).trim() : '';
        if (url) return url;
        const featureName = getFeatureName(entry);
        if (featureName) return 'feature:' + featureName;
        return 'entry:' + entryKey(key);
    }

    /** Group id: category plus model identity, so groups stay inside a category. */
    function getEntryGroup(key, entry) {
        if (!entry || !entry.visibilityCategory) return '';
        return entry.visibilityCategory + '|' + getEntryModelId(key, entry);
    }

    function getGroupLabel(groupId, entry) {
        const cut = groupId.indexOf('|');
        const modelId = cut >= 0 ? groupId.slice(cut + 1) : groupId;
        if (modelId.indexOf('feature:') === 0) return modelId.slice(8);
        if (modelId.indexOf('entry:') === 0) return getEntryName(null, entry);
        return fileBaseName(modelId) || modelId;
    }

    function getCounts() {
        const counts = { model: 0, line_repetition: 0, area_repetition: 0, area_texture: 0 };
        const renderer = window.modelRenderer;
        if (renderer && renderer.loadedModels) {
            renderer.loadedModels.forEach(function (entry) {
                const category = entry && entry.visibilityCategory;
                if (category && counts[category] !== undefined) counts[category]++;
            });
        }
        return counts;
    }

    function getCategories() {
        const counts = getCounts();
        return CATEGORIES.map(function (item) {
            return {
                id: item.id,
                name: item.label,
                count: counts[item.id] || 0,
                visible: !hiddenCategories.has(item.id)
            };
        });
    }

    /** One row per model itself (model file), with the number of placed copies. */
    function getModelGroups() {
        const renderer = window.modelRenderer;
        const groups = new Map();
        const order = {};
        CATEGORIES.forEach(function (item, index) { order[item.id] = index; });
        if (renderer && renderer.loadedModels) {
            renderer.loadedModels.forEach(function (entry, key) {
                if (!entry) return;
                const category = entry.visibilityCategory;
                if (!category) return;
                const id = getEntryGroup(key, entry);
                if (!id) return;
                let group = groups.get(id);
                if (!group) {
                    const hidden = hiddenGroups.has(id);
                    group = {
                        id: id,
                        category: category,
                        name: getGroupLabel(id, entry),
                        count: 0,
                        hidden: hidden,
                        visible: !hiddenCategories.has(category) && !hidden
                    };
                    groups.set(id, group);
                }
                group.count++;
            });
        }
        return Array.from(groups.values()).sort(function (a, b) {
            if (order[a.category] !== order[b.category]) {
                return order[a.category] - order[b.category];
            }
            const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
            if (byName !== 0) return byName;
            return a.id.localeCompare(b.id);
        });
    }

    function isCategoryHidden(id) {
        return hiddenCategories.has(id);
    }

    function isGroupHidden(id) {
        return !!id && hiddenGroups.has(String(id));
    }

    function applyChange() {
        const renderer = window.modelRenderer;
        if (renderer && typeof renderer.applySourceVisibility === 'function') {
            renderer.applySourceVisibility();
        }
    }

    function setCategoryVisible(id, visible) {
        if (!id) return false;
        const show = visible !== false;
        if (show) hiddenCategories.delete(id); else hiddenCategories.add(id);
        applyChange();
        window.dispatchEvent(new CustomEvent('modelVisibilityChanged', {
            detail: { id: id, visible: show }
        }));
        return show;
    }

    function setGroupVisible(id, visible) {
        const groupId = entryKey(id);
        if (groupId === '') return false;
        const show = visible !== false;
        if (show) hiddenGroups.delete(groupId); else hiddenGroups.add(groupId);
        applyChange();
        window.dispatchEvent(new CustomEvent('modelVisibilityChanged', {
            detail: { id: groupId, group: true, visible: show }
        }));
        return show;
    }

    /** Forget the per-model switches (called when the 3D scene is reset). */
    function resetGroups() {
        hiddenGroups.clear();
    }

    window.modelVisibility = {
        getCategories: getCategories,
        setCategoryVisible: setCategoryVisible,
        isCategoryHidden: isCategoryHidden,
        getCounts: getCounts,
        getModelGroups: getModelGroups,
        setGroupVisible: setGroupVisible,
        isGroupHidden: isGroupHidden,
        getEntryGroup: getEntryGroup,
        resetGroups: resetGroups
    };

    ['osm3d:modelsPlaced', 'ol3dDestroyed'].forEach(function (name) {
        window.addEventListener(name, function () {
            window.dispatchEvent(new CustomEvent('modelSourcesChanged'));
        });
    });

    console.log('🗂️ Model visibility module loaded');
})();
