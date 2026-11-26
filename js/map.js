// Procedural map generation and terrain meshing.
import * as THREE from 'three';
import { materials, waterUniforms } from './voxel.js';

export const TER = { GRASS: 0, SAND: 1, WATER: 2, SHALLOW: 3, DIRT: 4, DESERT: 5 };
export const STEP = 0.25;
export const WATER_Y = -0.12;
export const DEEP_Y = -0.55;
export const SHALLOW_Y = -0.24;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise(r) {
  const P = 256, g = new Float32Array(P * P);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (x, y) => g[((y & 255) * P) + (x & 255)];
  const n1 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y, oct = 3) => { let s = 0, amp = 1, f = 1, tot = 0; for (let o = 0; o < oct; o++) { s += n1(x * f, y * f) * amp; tot += amp; amp *= 0.5; f *= 2; } return s / tot; };
}

// ------------------------------------------------------------------ generation
// returns { n, ter, hgt, starts:[{x,z}], resources:[{type,x,z}], animals:[{type,x,z}] }
export function generateMap(opts) {
  const n = opts.n, r = rng(opts.seed), noise = makeNoise(r);
  const N2 = n * n;
  const ter = new Uint8Array(N2), hgt = new Int8Array(N2);
  const idx = (x, z) => x + z * n;
  const inb = (x, z) => x >= 0 && z >= 0 && x < n && z < n;
  const players = opts.players; // [{team}]
  const np = players.length;
  const starts = [];
  const cx = n / 2, cz = n / 2;
  let land = new Uint8Array(N2).fill(1);

  // ---- team grouping
  const groups = [];
  const teamMap = new Map();
  players.forEach((p, i) => {
    const key = p.team > 0 ? 't' + p.team : 'p' + i;
    if (!teamMap.has(key)) { teamMap.set(key, groups.length); groups.push([]); }
    groups[teamMap.get(key)].push(i);
  });

  const rot = r() * Math.PI * 2;
  if (opts.type === 'islands') {
    land.fill(0);
    const ng = groups.length;
    const islandCenters = [];
    for (let g = 0; g < ng; g++) {
      const a = rot + (g / ng) * Math.PI * 2;
      const rad = ng === 1 ? 0 : n * (ng === 2 ? 0.27 : 0.28);
      islandCenters.push({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad, a });
    }
    for (let g = 0; g < ng; g++) {
      const c = islandCenters[g];
      const R = n * (ng === 2 ? 0.2 : 0.17) * (0.85 + 0.15 * groups[g].length);
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
        const wob = (noise(x * 0.08 + g * 10, z * 0.08) - 0.5) * R * 0.55;
        if (d < R + wob) land[idx(x, z)] = 1;
      }
      // players on island
      const m = groups[g].length;
      groups[g].forEach((pi, k) => {
        const off = m === 1 ? 0 : R * 0.48;
        const a2 = c.a + Math.PI + (k - (m - 1) / 2) * (Math.PI / 1.6);
        starts[pi] = { x: Math.round(c.x + Math.cos(a2) * off), z: Math.round(c.z + Math.sin(a2) * off) };
      });
    }
    // a few small neutral islets
    for (let k = 0; k < 2 + Math.floor(n / 50); k++) {
      const ix = n * (0.15 + r() * 0.7), iz = n * (0.15 + r() * 0.7), R = 3 + r() * 3;
      let ok = true; for (const c of islandCenters) if (Math.hypot(ix - c.x, iz - c.z) < n * 0.25) ok = false;
      if (!ok) continue;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if (Math.hypot(x - ix, z - iz) < R + (noise(x * 0.2, z * 0.2) - 0.5) * 3) land[idx(x, z)] = 1;
    }
  } else if (opts.type === 'river') {
    // river along a line through centre; direction random among 4 options
    const dirs = [[1, 0], [0, 1], [0.7071, 0.7071], [0.7071, -0.7071]];
    const [dx, dz] = dirs[Math.floor(r() * 4)];
    const nx = -dz, nz = dx; // normal
    const halfW = Math.max(3, n * 0.035);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const px = x + 0.5 - cx, pz = z + 0.5 - cz;
      const along = px * dx + pz * dz, across = px * nx + pz * nz;
      const meander = Math.sin(along * 0.09 + rot) * n * 0.04 + (noise(along * 0.05 + 50, 3) - 0.5) * n * 0.06;
      if (Math.abs(across - meander) < halfW + (noise(x * 0.15, z * 0.15) - 0.5) * 2) land[idx(x, z)] = 0;
    }
    // split groups between both sides (balance players)
    const sides = [[], []];
    groups.slice().sort((a, b) => b.length - a.length).forEach(g => { const s = sides[0].length <= sides[1].length ? 0 : 1; sides[s].push(...g); });
    sides.forEach((list, s) => {
      const sign = s === 0 ? -1 : 1;
      list.forEach((pi, k) => {
        const m = list.length;
        const along = (k - (m - 1) / 2) * n * (m > 1 ? 0.42 : 0);
        const across = sign * n * 0.29;
        starts[pi] = { x: Math.round(cx + dx * along + nx * across), z: Math.round(cz + dz * along + nz * across) };
      });
    });
    // fords (shallows) at intervals along the river
    const fords = 3 + Math.floor(n / 70);
    for (let f = 0; f < fords; f++) {
      const along = ((f + 0.5) / fords - 0.5) * n * 0.95;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const px = x + 0.5 - cx, pz = z + 0.5 - cz;
        const a = px * dx + pz * dz;
        if (Math.abs(a - along) < 2.2 && !land[idx(x, z)]) land[idx(x, z)] = 2; // shallow marker
      }
    }
    opts._river = { dx, dz, nx, nz };
  } else {
    // inland: all land with a couple of ponds
    for (let i = 0; i < np; i++) {
      const g = groups.findIndex(gr => gr.includes(i));
      const order = groups.flat().indexOf(i);
      const a = rot + (order / np) * Math.PI * 2;
      starts[i] = { x: Math.round(cx + Math.cos(a) * n * 0.34), z: Math.round(cz + Math.sin(a) * n * 0.34) };
    }
    const ponds = 1 + Math.floor(n / 60);
    for (let k = 0; k < ponds; k++) {
      const a = r() * Math.PI * 2, d = k === 0 ? 0 : n * 0.2;
      const px = cx + Math.cos(a) * d, pz = cz + Math.sin(a) * d, R = n * 0.06 + r() * 3;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if (Math.hypot(x - px, z - pz) < R + (noise(x * 0.2 + 9, z * 0.2) - 0.5) * 4) land[idx(x, z)] = 0;
    }
  }

  // ---- base terrain
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = idx(x, z);
    if (land[i] === 0) { ter[i] = TER.WATER; hgt[i] = 0; }
    else if (land[i] === 2) { ter[i] = TER.SHALLOW; hgt[i] = 0; }
    else {
      ter[i] = TER.GRASS;
      const e = noise(x * 0.045 + 100, z * 0.045 + 100, 3);
      hgt[i] = e > 0.66 ? 3 : e > 0.58 ? 2 : e > 0.5 ? 1 : 0;
      if (noise(x * 0.03 + 300, z * 0.03, 2) > 0.66) ter[i] = TER.DESERT;
    }
  }
  // distance to water (BFS) for beaches & height falloff
  const dW = new Int16Array(N2).fill(999);
  const q = [];
  for (let i = 0; i < N2; i++) if (ter[i] === TER.WATER || ter[i] === TER.SHALLOW) { dW[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % n, z = (i / n) | 0;
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + ax, zz = z + az; if (!inb(xx, zz)) continue;
      const j = idx(xx, zz); if (dW[j] > dW[i] + 1) { dW[j] = dW[i] + 1; q.push(j); }
    }
  }
  for (let i = 0; i < N2; i++) {
    if (ter[i] === TER.WATER || ter[i] === TER.SHALLOW) continue;
    if (dW[i] <= 2) { ter[i] = TER.SAND; hgt[i] = 0; }
    else hgt[i] = Math.min(hgt[i], Math.floor((dW[i] - 2) / 3));
  }
  // flatten player areas
  starts.forEach((s) => {
    s.x = Math.max(8, Math.min(n - 9, s.x)); s.z = Math.max(8, Math.min(n - 9, s.z));
    // nudge start to land if needed
    let best = null, bd = 1e9;
    for (let z = s.z - 10; z <= s.z + 10; z++) for (let x = s.x - 10; x <= s.x + 10; x++) {
      if (!inb(x, z)) continue; const i = idx(x, z);
      if (ter[i] === TER.WATER || ter[i] === TER.SHALLOW || dW[i] < 6) continue;
      const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; best = { x, z }; }
    }
    if (best) { s.x = best.x; s.z = best.z; }
    const lvl = Math.min(1, hgt[idx(s.x, s.z)]);
    for (let z = s.z - 9; z <= s.z + 9; z++) for (let x = s.x - 9; x <= s.x + 9; x++) {
      if (!inb(x, z)) continue; const i = idx(x, z);
      if (ter[i] === TER.WATER || ter[i] === TER.SHALLOW) continue;
      const d = Math.hypot(x - s.x, z - s.z);
      if (d <= 8.5) { hgt[i] = ter[i] === TER.SAND ? 0 : lvl; if (ter[i] === TER.DESERT) ter[i] = TER.GRASS; }
      if (d <= 3.2 && ter[i] !== TER.SAND) ter[i] = TER.DIRT;
    }
  });

  // ---- objects
  const used = new Uint8Array(N2);
  const resources = [], animals = [];
  const isLandT = (i) => ter[i] !== TER.WATER && ter[i] !== TER.SHALLOW;
  const nearStart = (x, z, rr) => starts.some(s => Math.hypot(x - s.x, z - s.z) < rr);
  const free = (x, z) => inb(x, z) && !used[idx(x, z)] && isLandT(idx(x, z));
  const put = (type, x, z) => { used[idx(x, z)] = 1; resources.push({ type, x, z }); };
  // reserve TC footprint
  starts.forEach(s => { for (let z = s.z - 3; z <= s.z + 3; z++) for (let x = s.x - 3; x <= s.x + 3; x++) if (inb(x, z)) used[idx(x, z)] = 2; });

  const cluster = (type, sx, sz, count) => {
    const list = [[sx, sz]]; let placed = 0, guard = 0;
    while (placed < count && guard++ < 200 && list.length) {
      const [x, z] = list[Math.floor(r() * list.length)];
      for (const [ax, az] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + ax, zz = z + az;
        if (placed < count && free(xx, zz) && hgt[idx(xx, zz)] === hgt[idx(sx, sz)]) { put(type, xx, zz); list.push([xx, zz]); placed++; }
      }
    }
    return placed;
  };
  const ringSpot = (s, dmin, dmax, tries = 60) => {
    for (let t = 0; t < tries; t++) {
      const a = r() * Math.PI * 2, d = dmin + r() * (dmax - dmin);
      const x = Math.round(s.x + Math.cos(a) * d), z = Math.round(s.z + Math.sin(a) * d);
      if (free(x, z)) return [x, z];
    }
    return null;
  };

  // forests
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
    const i = idx(x, z);
    if (!isLandT(i) || used[i] || nearStart(x, z, 11)) continue;
    const f = noise(x * 0.09 + 500, z * 0.09 + 500, 3);
    const desert = ter[i] === TER.DESERT || ter[i] === TER.SAND;
    if (f > (desert ? 0.68 : 0.6) || r() < 0.012) {
      const kind = desert ? 'palm' : hgt[i] >= 2 ? 'pine' : (noise(x * 0.2, z * 0.2) > 0.55 ? 'pine' : 'tree');
      put(kind, x, z);
    }
  }
  // per-player resources
  starts.forEach((s) => {
    let p;
    if ((p = ringSpot(s, 5, 7))) cluster('bush', p[0], p[1], 6);
    if ((p = ringSpot(s, 8, 11))) cluster('gold', p[0], p[1], 4);
    if ((p = ringSpot(s, 8, 12))) cluster('stone', p[0], p[1], 3);
    for (let k = 0; k < 4; k++) if ((p = ringSpot(s, 7, 12))) animals.push({ type: 'gazelle', x: p[0] + 0.5, z: p[1] + 0.5 });
    // guaranteed woodline
    if ((p = ringSpot(s, 10, 13))) cluster(ter[idx(p[0], p[1])] === TER.SAND ? 'palm' : 'tree', p[0], p[1], 18);
    if ((p = ringSpot(s, 14, 20))) animals.push({ type: 'lion', x: p[0] + 0.5, z: p[1] + 0.5 });
    if ((p = ringSpot(s, 13, 18))) animals.push({ type: 'elephantWild', x: p[0] + 0.5, z: p[1] + 0.5 });
  });
  // neutral resources
  const extra = Math.floor(n * n / 1400);
  for (let k = 0; k < extra; k++) {
    const x = Math.floor(r() * n), z = Math.floor(r() * n);
    if (!free(x, z) || nearStart(x, z, 16)) continue;
    const t = r();
    if (t < 0.35) cluster('gold', x, z, 4); else if (t < 0.6) cluster('stone', x, z, 4); else if (t < 0.8) cluster('bush', x, z, 5);
    else animals.push({ type: r() < 0.5 ? 'gazelle' : 'elephantWild', x: x + 0.5, z: z + 0.5 });
  }
  // fish and alligators
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
    const i = idx(x, z);
    if (ter[i] !== TER.WATER || used[i]) continue;
    // fish need water around (not blocking narrow channels)
    let water = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (ter[idx(x + a, z + b)] === TER.WATER) water++;
    if (water === 9 && r() < (opts.type === 'islands' ? 0.012 : 0.02)) { used[i] = 1; resources.push({ type: 'fish', x, z }); }
  }
  if (opts.type !== 'islands') {
    for (let k = 0; k < Math.floor(n / 30); k++) {
      for (let t = 0; t < 50; t++) {
        const x = Math.floor(r() * n), z = Math.floor(r() * n), i = idx(x, z);
        if (ter[i] === TER.SAND && !used[i] && !nearStart(x, z, 18)) { animals.push({ type: 'alligator', x: x + 0.5, z: z + 0.5 }); break; }
      }
    }
  }
  return { n, ter, hgt, starts, resources, animals };
}

// ------------------------------------------------------------------ terrain colours
const COL = {
  [TER.GRASS]: [0x5c9a3a, 0x67a540, 0x56913a],
  [TER.SAND]: [0xd8c58c, 0xe0cc94, 0xd0bd84],
  [TER.DIRT]: [0x9a7c52, 0xa3845a, 0x92764e],
  [TER.DESERT]: [0xd0b678, 0xc8ae70, 0xd8bc80],
  [TER.SHALLOW]: [0xc4b07a, 0xbcaa74, 0xc8b47e],
  [TER.WATER]: [0x5a6a5a, 0x546456, 0x5e6c5a],
};
export function tileTop(map, i) {
  const t = map.ter[i];
  if (t === TER.WATER) return DEEP_Y;
  if (t === TER.SHALLOW) return SHALLOW_Y;
  return map.hgt[i] * STEP;
}

export function buildTerrainMesh(map) {
  const n = map.n;
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  const pushQuad = (a, b, cc, d, nx, ny, nz, color) => {
    c.setHex(color);
    for (const v of [a, b, cc, a, cc, d]) { pos.push(v[0], v[1], v[2]); nor.push(nx, ny, nz); col.push(c.r, c.g, c.b); }
  };
  const hsh = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = x + z * n, t = map.ter[i], top = tileTop(map, i);
    const pal = COL[t];
    let color = pal[Math.floor(hsh(x, z) * 3)];
    if (t === TER.GRASS && map.hgt[i] >= 2) color = map.hgt[i] === 3 ? 0x6f9f48 : 0x64a044;
    pushQuad([x, top, z + 1], [x + 1, top, z + 1], [x + 1, top, z], [x, top, z], 0, 1, 0, color);
    // sides toward lower neighbours
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dz] of sides) {
      const xx = x + dx, zz = z + dz;
      const nt = (xx < 0 || zz < 0 || xx >= n || zz >= n) ? -1.2 : tileTop(map, xx + zz * n);
      if (nt >= top - 1e-4) continue;
      const sideCol = t === TER.SAND || t === TER.DESERT ? 0xb8a070 : t === TER.WATER || t === TER.SHALLOW ? 0x6a6a50 : 0x7a5a38;
      // step band colouring: top band grass coloured
      const bands = Math.ceil((top - nt) / STEP - 1e-3);
      for (let b = 0; b < bands; b++) {
        const y1 = top - b * STEP, y0 = Math.max(nt, y1 - STEP);
        const bc = b === 0 && (t === TER.GRASS) ? 0x4f8a32 : (b % 2 ? sideCol : (sideCol & 0xfefefe) >> 0);
        const shadeF = 1 - b * 0.06;
        c.setHex(bc); const sc = new THREE.Color(c.r * shadeF, c.g * shadeF, c.b * shadeF).getHex();
        if (dx === 1) pushQuad([x + 1, y0, z + 1], [x + 1, y0, z], [x + 1, y1, z], [x + 1, y1, z + 1], 1, 0, 0, sc);
        if (dx === -1) pushQuad([x, y0, z], [x, y0, z + 1], [x, y1, z + 1], [x, y1, z], -1, 0, 0, sc);
        if (dz === 1) pushQuad([x, y0, z + 1], [x + 1, y0, z + 1], [x + 1, y1, z + 1], [x, y1, z + 1], 0, 0, 1, sc);
        if (dz === -1) pushQuad([x + 1, y0, z], [x, y0, z], [x, y1, z], [x + 1, y1, z], 0, 0, -1, sc);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, materials.terrain);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export function buildWaterMesh(map) {
  const n = map.n;
  const seg = Math.min(360, (n + 40) * 2);
  const g = new THREE.PlaneGeometry(n + 40, n + 40, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(n / 2, WATER_Y, n / 2);
  const mesh = new THREE.Mesh(g, materials.water);
  mesh.receiveShadow = true;
  waterUniforms.uShoreTex.value = buildShoreTexture(map);
  return mesh;
}

// R channel: 1 on/next to land, fading to 0 about four tiles out to sea (drives surf & calmer near-shore waves)
function buildShoreTexture(map) {
  const n = map.n, N = n * n;
  const d = new Float32Array(N).fill(99);
  const q = [];
  for (let i = 0; i < N; i++) if (map.ter[i] !== TER.WATER && map.ter[i] !== TER.SHALLOW) { d[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % n, z = (i - x) / n;
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + ax, zz = z + az;
      if (xx < 0 || zz < 0 || xx >= n || zz >= n) continue;
      const j = xx + zz * n;
      if (d[j] > d[i] + 1) { d[j] = d[i] + 1; q.push(j); }
    }
  }
  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const v = Math.max(0, Math.min(1, 1 - (d[i] - 0.6) / 4.2));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = Math.round(v * 255); data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Colour per tile for minimap
export function minimapColor(map, i) {
  const t = map.ter[i];
  if (t === TER.WATER) return [42, 100, 170];
  if (t === TER.SHALLOW) return [120, 150, 170];
  if (t === TER.SAND) return [210, 195, 140];
  if (t === TER.DESERT) return [200, 180, 120];
  if (t === TER.DIRT) return [150, 120, 80];
  const h = map.hgt[i];
  return [80 + h * 8, 145 + h * 6, 60];
}
