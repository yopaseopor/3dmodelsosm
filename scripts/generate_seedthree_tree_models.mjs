// Build tree models for src/models/ with the SeedThree procedural generator
// (https://github.com/SkyeShark/SeedThree, MIT).
//
// Usage:
//   SEEDTHREE_DIR=/path/to/SeedThree node scripts/generate_seedthree_tree_models.mjs
//
// Each model is the SeedThree LOD2 geometry (about 8k triangles), merged into
// one bark primitive and one textured leaf primitive, scaled to 1 m tall. The
// app scales it to the OSM height tag or the species default height.
// Textures are the SeedThree albedo maps, resized to 256 px to keep files small.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEED_DIR = path.resolve(process.env.SEEDTHREE_DIR || path.join(ROOT, '..', 'SeedThree'));
const OUT_DIR = path.join(ROOT, 'src', 'models');
const TEX_DIR = path.join(os.tmpdir(), 'seedthree_tree_textures');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TEX_DIR, { recursive: true });

const SPECIES = [
    ['norwayMaple', 7], ['sycamoreMaple', 5], ['redMaple', 9],
    ['englishOak', 11], ['whiteOak', 4],
    ['smallLeavedLime', 8], ['commonLime', 6], ['horseChestnut', 13],
    ['londonPlane', 10], ['europeanAsh', 12], ['olive', 6], ['walnut', 7],
    ['apple', 4], ['cherry', 8], ['paperBirch', 9],
    ['quakingAspen', 6], ['americanBeech', 10], ['sweetgum', 8],
    ['tulipPoplar', 11], ['datePalm', 7], ['pine', 12], ['douglasFir', 9],
    ['commonJuniper', 4], ['floweringDogwood', 6], ['weepingWillow', 8],
    ['fig', 5]
];

const toUrl = p => pathToFileURL(p).href;
const st = await import(toUrl(path.join(SEED_DIR, 'src/api/seedthree.js')));
const presetMod = await import(toUrl(path.join(SEED_DIR, 'src/species/index.js')));
const THREE = await import(toUrl(path.join(SEED_DIR, 'node_modules/three/build/three.module.js')));
const { mergeGeometries } = await import(toUrl(path.join(
    SEED_DIR, 'node_modules/three/examples/jsm/utils/BufferGeometryUtils.js')));

const fileNameCache = new Map();
function resizedTexture(src, name) {
    if (fileNameCache.has(src)) return fileNameCache.get(src);
    const dst = path.join(TEX_DIR, name);
    const py = [
        'from PIL import Image',
        'import sys',
        'im = Image.open(sys.argv[1])',
        "if im.mode not in ('RGBA', 'RGB'): im = im.convert('RGBA')",
        'im.thumbnail((256, 256), Image.LANCZOS)',
        'im = im.transpose(Image.FLIP_TOP_BOTTOM)',
        'im.save(sys.argv[2], optimize=True)'
    ].join('\n');
    execFileSync('python', ['-c', py, src, dst], { stdio: 'inherit' });
    fileNameCache.set(src, dst);
    return dst;
}

function pad4(buf) {
    const extra = (4 - (buf.length % 4)) % 4;
    return extra ? Buffer.concat([buf, Buffer.alloc(extra)]) : buf;
}

function buildModel(speciesKey, seed, preset) {
    const { group } = st.generate({ species: speciesKey, seed });
    const level = group.levels.find(l => l.object.userData?.lodName === 'LOD2') ||
        group.levels[group.levels.length - 1];
    const root = level.object;
    root.updateWorldMatrix(true, true);

    const roles = { bark: [], leaves: [] };
    let alphaCutoff = 0.4;
    const tmp = new THREE.Matrix4();
    const world = new THREE.Matrix4();

    root.traverse(mesh => {
        if (!mesh.isMesh || !mesh.geometry) return;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const isLeaf = mesh.isInstancedMesh || (mat && mat.alphaTest > 0) ||
            /leaf|leaves|foliage|frond|curtain/i.test(mesh.name || '');
        if (isLeaf && mat && mat.alphaTest > 0) alphaCutoff = mat.alphaTest;
        const bucket = roles[isLeaf ? 'leaves' : 'bark'];
        world.copy(mesh.matrixWorld);
        const count = mesh.isInstancedMesh ? mesh.count : 1;
        for (let i = 0; i < count; i++) {
            const geo = mesh.geometry.clone();
            for (const attr of Object.keys(geo.attributes)) {
                if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') geo.deleteAttribute(attr);
            }
            if (!geo.attributes.uv) {
                const n = geo.attributes.position.count;
                geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
            }
            if (mesh.isInstancedMesh) {
                mesh.getMatrixAt(i, tmp);
                tmp.premultiply(world);
                geo.applyMatrix4(tmp);
            } else {
                geo.applyMatrix4(world);
            }
            bucket.push(geo);
        }
    });

    function merged(bucket) {
        if (!bucket.length) return null;
        const allIndexed = bucket.every(g => g.index);
        if (!allIndexed) {
            for (let i = 0; i < bucket.length; i++) {
                if (!bucket[i].index) continue;
                bucket[i] = bucket[i].toNonIndexed();
            }
        }
        return mergeGeometries(bucket, false);
    }
    const bark = merged(roles.bark);
    const leaves = merged(roles.leaves);
    if (!bark && !leaves) throw new Error(`No geometry for ${speciesKey}`);

    const box = new THREE.Box3();
    for (const g of [bark, leaves]) {
        if (g) { g.computeBoundingBox(); box.union(g.boundingBox); }
    }
    const height = box.max.y - box.min.y;
    const scale = height > 0 ? 1 / height : 1;
    for (const g of [bark, leaves]) {
        if (!g) continue;
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            pos.setXYZ(i,
                pos.getX(i) * scale,
                (pos.getY(i) - box.min.y) * scale,
                pos.getZ(i) * scale);
        }
        g.computeBoundingBox();
        g.computeBoundingSphere();
    }

    const barkPng = fs.readFileSync(resizedTexture(
        path.join(SEED_DIR, 'assets', 'bark', preset.bark), 'bark_' + preset.bark));
    const leafPng = fs.readFileSync(resizedTexture(
        path.join(SEED_DIR, 'assets', 'leaves', preset.leaf), 'leaf_' + preset.leaf));

    const chunks = [];
    let byteLength = 0;
    const bufferViews = [];
    const accessors = [];
    const addView = (data, target) => {
        const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
        const padded = pad4(buf);
        const view = { buffer: 0, byteOffset: byteLength, byteLength: buf.length };
        if (target) view.target = target;
        bufferViews.push(view);
        chunks.push(padded);
        byteLength += padded.length;
        return bufferViews.length - 1;
    };
    const addAccessor = (data, type, componentType, target, minmax) => {
        const view = addView(data, target);
        const acc = { bufferView: view, componentType, count: data.length / ({
            SCALAR: 1, VEC2: 2, VEC3: 3
        }[type]), type };
        if (minmax) { acc.min = minmax[0]; acc.max = minmax[1]; }
        accessors.push(acc);
        return accessors.length - 1;
    };
    const addGeometry = (geo, material) => {
        if (!geo) return null;
        const pos = geo.attributes.position.array;
        const nor = geo.attributes.normal.array;
        const uv = geo.attributes.uv.array;
        let idx = geo.index ? geo.index.array : null;
        const verts = geo.attributes.position.count;
        if (!idx) {
            idx = verts > 65535 ? new Uint32Array(verts) : new Uint16Array(verts);
            for (let i = 0; i < verts; i++) idx[i] = i;
        }
        const compactIdx = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < pos.length; i += 3) {
            for (let k = 0; k < 3; k++) {
                const v = pos[i + k];
                if (v < min[k]) min[k] = v;
                if (v > max[k]) max[k] = v;
            }
        }
        const aPos = addAccessor(new Float32Array(pos), 'VEC3', 5126, 34962, [min, max]);
        const aNor = addAccessor(new Float32Array(nor), 'VEC3', 5126, 34962);
        const aUv = addAccessor(new Float32Array(uv), 'VEC2', 5126, 34962);
        const aIdx = addAccessor(compactIdx, 'SCALAR',
            compactIdx instanceof Uint32Array ? 5125 : 5123, 34963);
        return { attributes: { POSITION: aPos, NORMAL: aNor, TEXCOORD_0: aUv }, indices: aIdx, material };
    };
    const primBark = addGeometry(bark, 0);
    const primLeaves = addGeometry(leaves, 1);

    const barkImgView = addView(barkPng);
    const leafImgView = addView(leafPng);

    const gltf = {
        asset: { version: '2.0', generator: 'SeedThree tree models (MIT, SkyeShark)' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: `seedthree_${speciesKey}`, mesh: 0 }],
        meshes: [{
            name: `seedthree_${speciesKey}`,
            primitives: [primBark, primLeaves].filter(Boolean)
        }],
        materials: [
            {
                name: 'bark',
                pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 }
            },
            {
                name: 'leaves',
                pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0, roughnessFactor: 1 },
                alphaMode: 'MASK',
                alphaCutoff: Math.max(0.05, alphaCutoff),
                doubleSided: true
            }
        ],
        textures: [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }],
        samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
        images: [
            { bufferView: barkImgView, mimeType: 'image/png', name: preset.bark },
            { bufferView: leafImgView, mimeType: 'image/png', name: preset.leaf }
        ],
        accessors,
        bufferViews,
        buffers: [{ byteLength }]
    };

    const bin = pad4(Buffer.concat(chunks));
    gltf.buffers[0].byteLength = bin.length;
    const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
    const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
    const json = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
    const total = 12 + 8 + json.length + 8 + bin.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546C67, 0); // glTF
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(total, 8);
    const jsonHeader = Buffer.alloc(8);
    jsonHeader.writeUInt32LE(json.length, 0);
    jsonHeader.writeUInt32LE(0x4E4F534A, 4); // JSON
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(bin.length, 0);
    binHeader.writeUInt32LE(0x004E4942, 4); // BIN
    const glb = Buffer.concat([header, jsonHeader, json, binHeader, bin]);
    const outFile = path.join(OUT_DIR, `seedthree_${speciesKey.replace(/[A-Z]/g, c => '_' + c.toLowerCase())}.glb`);
    fs.writeFileSync(outFile, glb);
    console.log(`${speciesKey}: ${path.basename(outFile)} ${(glb.length / 1024).toFixed(0)} KB ` +
        `height=${height.toFixed(1)}m tris=` +
        `${((bark?.index?.count || bark?.attributes.position.count / 3 || 0) +
           (leaves?.index?.count || leaves?.attributes.position.count / 3 || 0)) / 3}`);
}

const presetByKey = Object.fromEntries(presetMod.SPECIES
    ? Object.entries(presetMod.SPECIES)
    : Object.values(presetMod).filter(v => v && v.latin).map(v => [v.name, v]));
for (const [key, seed] of SPECIES) {
    const preset = presetMod.SPECIES && presetMod.SPECIES[key];
    if (!preset) throw new Error(`Unknown SeedThree species key: ${key}`);
    buildModel(key, seed, preset);
}
