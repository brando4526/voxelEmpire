// Voxel models for buildings, resources and props. All built in voxel units (8 per tile)
// with origin at the footprint corner, then centred when converted to geometry.
import { VoxelBuilder, VOX, shade } from './voxel.js';

export const PAL = {
  greek: { wall: 0xeee8da, wall2: 0xd6cebc, roof: 0xb4552f, roof2: 0x8e3f24, trim: 0x2f55a8, base: 0xb5ad9d, wood: 0x7a5230, dwood: 0x553520, thatch: 0xcaa75a, mud: 0xb48a5e, gold: 0xe2b23a, door: 0x4a3020, stone: 0x9d978c, accent: 0xb0392a },
  egyptian: { wall: 0xe4c891, wall2: 0xc9a86f, roof: 0xd6b57c, roof2: 0xb89458, trim: 0x2f63a8, base: 0xb89a66, wood: 0x7a5230, dwood: 0x553520, thatch: 0xc8a65c, mud: 0xa57a4c, gold: 0xe2b23a, door: 0x3a2818, stone: 0xb39f7b, accent: 0xb23b2b },
};
const GREEN = 0x3f8a32, DGREEN = 0x2d6a26, HAY = 0xd8b850, SOIL = 0x6b4a2e, WATERC = 0x2a6fb0;

// ---------- helpers
function gableX(v, x, y, z, w, d, col, col2) { // ridge along X
  let i = 0;
  for (let zz = z, dd = d; dd > 0; zz++, dd -= 2, i++) v.box(x, y + i, zz, w, 1, dd, i % 2 ? col2 : col);
  return i;
}
function gableZ(v, x, y, z, w, d, col, col2) { // ridge along Z
  let i = 0;
  for (let xx = x, ww = w; ww > 0; xx++, ww -= 2, i++) v.box(xx, y + i, z, ww, 1, d, i % 2 ? col2 : col);
  return i;
}
function hipRoof(v, x, y, z, w, d, col, col2, step = 1) {
  let i = 0;
  while (w > 0 && d > 0) { v.box(x, y + i, z, w, 1, d, i % 2 ? col2 : col); x += step; z += step; w -= 2 * step; d -= 2 * step; i++; }
  return i;
}
function cone(v, cx, y, cz, r, h, col, col2) {
  for (let i = 0; i < h; i++) {
    const rr = Math.max(0.5, r * (1 - i / h));
    v.cbox(cx, y + i, cz, rr * 2, 1, rr * 2 * 0.6, i % 2 ? col2 : col);
    v.cbox(cx, y + i, cz, rr * 2 * 0.6, 1, rr * 2, i % 2 ? col2 : col);
  }
}
function roundHut(v, cx, cz, r, h, wall, roof, roof2) {
  v.cbox(cx, 0, cz, r * 2, h, r * 1.4, wall);
  v.cbox(cx, 0, cz, r * 1.4, h, r * 2, wall);
  cone(v, cx, h, cz, r + 1.5, Math.round(r * 1.2) + 2, roof, roof2);
}
function column(v, x, z, y, h, col, cap, w = 2) {
  v.box(x - 0.5, y, z - 0.5, w + 1, 1, w + 1, cap);
  v.box(x, y + 1, z, w, h - 2, w, col);
  v.box(x - 0.5, y + h - 1, z - 0.5, w + 1, 1, w + 1, cap);
}
function flag(v, x, y, z, pc, h = 9) {
  v.box(x, y, z, 0.6, h, 0.6, 0x5a4030);
  v.box(x + 0.6, y + h - 3.2, z, 3.5, 2.5, 0.4, pc);
}
function pylon(v, x, z, w, d, h, col, band, pc) { // tapered Egyptian tower
  for (let i = 0; i < h; i += 2) {
    const t = Math.floor(i / 5);
    v.box(x + t * 0.5, i, z + t * 0.5, w - t, 2, d - t, col);
  }
  const t = Math.floor(h / 5);
  v.box(x + t * 0.5 - 0.5, h, z + t * 0.5 - 0.5, w - t + 1, 1, d - t + 1, band);
  if (pc !== undefined) v.box(x + w / 2 - 1, h * 0.45, z - 0.3, 2, h * 0.4, 0.4, pc);
}
function obelisk(v, x, z, y, h, col, tip) {
  v.box(x - 0.5, y, z - 0.5, 3, 1, 3, col);
  v.box(x, y + 1, z, 2, h, 2, col);
  v.box(x + 0.5, y + 1 + h, z + 0.5, 1, 1.5, 1, tip);
}
function palm(v, x, z, y = 0, h = 9) {
  for (let i = 0; i < h; i++) v.box(x + (i > h / 2 ? 0.5 : 0), y + i, z, 1, 1, 1, i % 2 ? 0x8a6a40 : 0x7a5a36);
  const tx = x + 0.5, ty = y + h;
  v.box(tx - 3, ty, z, 7, 0.6, 1, GREEN); v.box(tx, ty, z - 3, 1, 0.6, 7, GREEN);
  v.box(tx - 4, ty - 1, z, 1.5, 1, 1, DGREEN); v.box(tx + 2.5, ty - 1, z, 1.5, 1, 1, DGREEN);
  v.box(tx, ty - 1, z - 4, 1, 1, 1.5, DGREEN); v.box(tx, ty - 1, z + 2.5, 1, 1, 1.5, DGREEN);
}
function statue(v, x, z, y, col, gold) {
  v.box(x - 1, y, z - 1, 4, 2, 4, col);
  v.box(x, y + 2, z + 0.5, 0.8, 3, 1, gold); v.box(x + 1.2, y + 2, z + 0.5, 0.8, 3, 1, gold);
  v.box(x - 0.2, y + 5, z + 0.3, 2.4, 3, 1.4, gold);
  v.box(x + 0.4, y + 8, z + 0.5, 1.2, 1.2, 1.2, gold);
}
function jar(v, x, z, y = 0, c = 0xb5683a) { v.box(x, y, z, 2, 2.5, 2, c); v.box(x + 0.5, y + 2.5, z + 0.5, 1, 0.8, 1, shade(c, 0.8)); }
function door(v, x, y, z, w, h, col, axis = 'z') { if (axis === 'z') v.box(x, y, z - 0.2, w, h, 0.4, col); else v.box(x - 0.2, y, z, 0.4, h, w, col); }

// ---------------------------------------------------------------- Buildings
const B = {};

B.townCenter = (v, s, P, tier, pc) => {
  if (s === 'greek') {
    if (tier === 0) {
      v.box(0, 0, 0, 24, 0.5, 24, 0x9b8460);
      roundHut(v, 12, 13, 6, 6, P.mud, P.thatch, shade(P.thatch, 0.85));
      roundHut(v, 5, 5, 3, 4, P.mud, P.thatch, shade(P.thatch, 0.85));
      roundHut(v, 19, 5, 3, 4, P.mud, P.thatch, shade(P.thatch, 0.85));
      door(v, 11, 0, 8.6, 2, 4, P.door);
      v.box(3, 0, 18, 3, 1, 3, 0x777066); v.box(3.5, 1, 18.5, 2, 1, 2, 0xe07020);
      flag(v, 21, 0, 20, pc, 11);
      v.box(8, 0, 2, 8, 1, 1, P.wood); v.box(8, 1, 2, 1, 2, 1, P.wood); v.box(15, 1, 2, 1, 2, 1, P.wood);
    } else {
      v.box(0, 0, 0, 24, 1, 24, P.base); v.box(1, 1, 1, 22, 1, 22, P.wall2);
      v.box(3, 2, 6, 18, 9, 14, P.wall);
      for (let x = 3; x <= 19; x += 4) column(v, x, 2.5, 2, 9, P.wall, P.wall2);
      v.box(2, 11, 1.5, 20, 1, 19, P.wall2);
      v.box(2, 12, 1.5, 20, 0.8, 19, pc);
      gableX(v, 1.5, 12.8, 1, 21, 20, P.roof, P.roof2);
      door(v, 10, 2, 6, 4, 6, P.door);
      v.box(5, 6, 5.8, 2, 2, 0.4, 0x222222); v.box(17, 6, 5.8, 2, 2, 0.4, 0x222222);
      // pediment triangle
      for (let i = 0; i < 6; i++) v.box(3 + i * 1.5, 13 + i, 1.2, 18 - i * 3, 1, 0.6, i === 2 ? pc : P.wall);
      if (tier === 2) { v.box(11, 22, 9, 2, 3, 2, P.gold); v.box(1.5, 13, 1, 1, 3, 1, P.gold); v.box(21.5, 13, 1, 1, 3, 1, P.gold); }
      flag(v, 22, 2, 22, pc, 13);
    }
  } else {
    if (tier === 0) {
      v.box(0, 0, 0, 24, 0.5, 24, 0xb09466);
      v.box(5, 0, 7, 14, 6, 12, P.mud); v.box(4.5, 6, 6.5, 15, 1, 13, shade(P.mud, 0.9));
      v.box(7, 7, 9, 6, 3, 6, P.mud); v.box(6.5, 10, 8.5, 7, 0.8, 7, P.thatch);
      door(v, 10, 0, 7, 3, 4, P.door);
      v.box(1, 0, 1, 22, 2, 1, P.mud); v.box(1, 0, 1, 1, 2, 10, P.mud); v.box(22, 0, 1, 1, 2, 10, P.mud);
      palm(v, 2, 20); palm(v, 20, 21, 0, 8);
      flag(v, 21, 6, 17, pc, 9);
    } else {
      v.box(0, 0, 0, 24, 1, 24, P.base);
      v.box(4, 1, 9, 16, 9, 13, P.wall); v.box(3.5, 10, 8.5, 17, 1.2, 14, P.wall2); v.box(3.5, 11.2, 8.5, 17, 0.6, 14, P.trim);
      pylon(v, 2, 3, 8, 6, 15, P.wall, P.wall2, pc); pylon(v, 14, 3, 8, 6, 15, P.wall, P.wall2, pc);
      v.box(10, 1, 4, 4, 9, 4, P.wall2); v.box(9.5, 10, 3.5, 5, 1.5, 5, P.trim2 || P.accent);
      door(v, 10.5, 1, 3.8, 3, 7, P.door);
      v.box(2, 7, 2.8, 8, 0.8, 0.4, P.trim); v.box(14, 7, 2.8, 8, 0.8, 0.4, P.trim);
      v.box(2, 9, 2.8, 8, 0.6, 0.4, P.accent); v.box(14, 9, 2.8, 8, 0.6, 0.4, P.accent);
      if (tier === 2) { obelisk(v, 0.5, 0.5, 1, 12, P.wall, P.gold); obelisk(v, 21.5, 0.5, 1, 12, P.wall, P.gold); }
      palm(v, 1, 20, 1); flag(v, 22, 1, 22, pc, 13);
    }
  }
};

B.house = (v, s, P, tier, pc) => {
  if (s === 'greek') {
    if (tier === 0) { roundHut(v, 8, 8, 5, 5, P.mud, P.thatch, shade(P.thatch, 0.85)); door(v, 7, 0, 4.4, 2, 3.5, P.door); v.box(12, 0, 1, 1, 6, 1, 0x5a4030); v.box(13, 4, 1, 2, 1.5, 0.3, pc); }
    else {
      v.box(1, 0, 1, 14, 1, 14, P.base);
      v.box(2, 1, 3, 12, 7, 10, P.wall);
      v.box(2, 7, 3, 12, 0.6, 10, pc);
      gableX(v, 1, 8, 2, 14, 12, P.roof, P.roof2);
      door(v, 7, 1, 3, 2, 4, P.door); v.box(3.5, 4, 2.8, 2, 2, 0.4, 0x2a2a2a); v.box(10.5, 4, 2.8, 2, 2, 0.4, 0x2a2a2a);
      if (tier === 2) { jar(v, 12, 0.5, 1); jar(v, 13.5, 13.5, 1); }
    }
  } else {
    if (tier === 0) { v.box(3, 0, 3, 10, 5, 9, P.mud); v.box(2.5, 5, 2.5, 11, 0.8, 10, P.thatch); door(v, 7, 0, 3, 2, 3.5, P.door); palm(v, 13, 13, 0, 7); v.box(4, 5.8, 4, 3, 1, 3, pc); }
    else {
      v.box(1, 0, 1, 14, 1, 14, P.base);
      v.box(2, 1, 3, 12, 6, 10, P.wall); v.box(1.5, 7, 2.5, 13, 1, 11, P.wall2); v.box(1.5, 8, 2.5, 13, 0.5, 11, P.trim);
      v.box(3, 8, 4, 6, 3, 6, P.wall); v.box(2.5, 11, 3.5, 7, 0.8, 7, P.wall2);
      v.box(9, 8.5, 4, 4, 0.4, 5, pc); v.box(9, 8, 4, 0.4, 3, 0.4, P.wood); v.box(12.6, 8, 4, 0.4, 3, 0.4, P.wood);
      door(v, 7, 1, 3, 2, 4, P.door);
      if (tier === 2) palm(v, 14, 14, 0, 8);
    }
  }
};

B.barracks = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, tier ? P.base : 0x9b8460);
  const w = tier ? P.wall : P.mud;
  // courtyard walls
  v.box(1, 0, 1, 22, 3, 1, w); v.box(1, 0, 1, 1, 3, 22, w); v.box(22, 0, 1, 1, 3, 22, w);
  v.box(1, 0, 22, 8, 3, 1, w); v.box(15, 0, 22, 8, 3, 1, w);
  // hall at back
  v.box(3, 0, 2, 18, tier ? 8 : 6, 8, w);
  if (s === 'greek') {
    if (tier) { gableX(v, 2, 8, 1, 20, 10, P.roof, P.roof2); for (let x = 4; x <= 18; x += 4.6) column(v, x, 10.5, 0, 8, P.wall, P.wall2); v.box(2, 8, 1, 20, 0.5, 11, P.wall2); }
    else { gableX(v, 2, 6, 1, 20, 10, P.thatch, shade(P.thatch, 0.85)); }
  } else {
    v.box(2.5, tier ? 8 : 6, 1.5, 19, 1, 9, P.wall2); if (tier) v.box(2.5, 9, 1.5, 19, 0.5, 9, P.trim);
    if (tier) { pylon(v, 9, 19.5, 2.5, 3, 8, P.wall, P.wall2); pylon(v, 12.5, 19.5, 2.5, 3, 8, P.wall, P.wall2); }
  }
  door(v, 10, 0, 10, 4, 5, P.door);
  // training dummies & weapon rack
  for (const [x, z] of [[6, 15], [17, 15]]) { v.box(x, 0, z, 1, 5, 1, P.wood); v.box(x - 1.5, 3, z, 4, 0.8, 1, P.wood); v.box(x - 0.5, 4.5, z - 0.5, 2, 2, 2, HAY); }
  v.box(10, 0, 16, 4, 3, 0.6, P.dwood); for (let i = 0; i < 4; i++) v.box(10.3 + i, 0.5, 15.8, 0.4, 4, 0.4, 0xaaaaaa);
  flag(v, 2, 3, 21, pc, 10); flag(v, 21, 3, 21, pc, 10);
};

B.granary = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, tier ? P.base : 0x9b8460);
  if (s === 'greek') {
    const w = tier ? P.wall : P.mud;
    v.box(3, 0, 3, 18, 7, 12, w);
    if (tier) gableX(v, 2, 7, 2, 20, 14, P.roof, P.roof2); else gableX(v, 2, 7, 2, 20, 14, P.thatch, shade(P.thatch, 0.85));
    door(v, 10, 0, 15, 4, 5, P.door, 'z');
    for (let i = 0; i < 5; i++) jar(v, 2 + i * 4, 18 + (i % 2) * 2.5, 0.5);
    v.box(16, 0.5, 16, 3, 2, 2, 0xd8c890); v.box(19.5, 0.5, 17, 2, 2, 2, 0xd8c890);
    v.box(3, 7, 2.8, 18, 0.6, 0.4, pc);
  } else {
    // conical beehive silos
    const w = tier ? P.wall : P.mud;
    for (const [x, z, r] of [[6, 7, 4], [17, 7, 4], [11.5, 16, 5]]) {
      for (let i = 0; i < 10; i++) { const rr = r * Math.cos((i / 11) * Math.PI / 2); v.cbox(x, 0.5 + i, z, rr * 2, 1, rr * 2, i % 3 === 2 ? shade(w, 0.92) : w); }
      v.cbox(x, 10.5, z, 1.5, 1, 1.5, pc);
      v.cbox(x, 0.5, z + r - 0.2, 2, 3, 0.6, P.door);
    }
    v.box(1, 0.5, 1, 22, 2, 1, w); v.box(1, 0.5, 22, 22, 2, 1, w);
    if (tier) { v.box(0.8, 2.5, 0.8, 22.4, 0.5, 1.4, P.trim); jar(v, 2, 19, 0.5); jar(v, 20, 19, 0.5); }
  }
};

B.storagePit = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, 0x7a6448);
  v.box(5, 0, 5, 14, 0.6, 14, 0x4a3a2a); // pit
  const post = tier ? P.wall2 : P.wood;
  for (const [x, z] of [[4, 4], [19, 4], [4, 19], [19, 19]]) v.box(x, 0, z, 1.2, 7, 1.2, post);
  const roofC = s === 'greek' ? (tier ? P.roof : P.thatch) : (tier ? P.wall2 : P.thatch);
  if (s === 'greek' && tier) gableX(v, 3, 7, 3, 18, 18, P.roof, P.roof2); else hipRoof(v, 3, 7, 3, 18, 18, roofC, shade(roofC, 0.88), 2);
  // goods
  for (let i = 0; i < 4; i++) v.box(1, 0.5 + i * 0.9, 21 - i * 0.2, 7, 0.9, 0.9, i % 2 ? 0x7a5230 : 0x8a6038);
  v.box(17, 0.5, 20, 2, 2, 2, 0x8f8a80); v.box(19.5, 0.5, 20.5, 2, 1.5, 2, 0x9a958a); v.box(18, 2.5, 20.5, 2, 1.2, 2, 0x8f8a80);
  v.box(9, 0.6, 9, 3, 1.5, 3, P.gold); v.box(12.5, 0.6, 11, 2, 1, 2, 0xe8c040);
  v.box(1, 0.5, 1, 3, 3, 3, 0x6a4a2a); v.box(1, 3.5, 1.5, 3, 0.4, 2, pc);
  flag(v, 21, 0.5, 1.5, pc, 9);
};

B.dock = (v, s, P, tier, pc) => {
  // deck at water level (y offset applied by caller)
  for (const [x, z] of [[1, 1], [11.5, 1], [22, 1], [1, 22], [11.5, 22], [22, 22], [1, 11.5], [22, 11.5]]) v.box(x, -3, z, 1.2, 4.5, 1.2, P.dwood);
  for (let z = 0; z < 24; z += 2) v.box(0, 1, z, 24, 0.6, 1.8, z % 4 ? P.wood : shade(P.wood, 1.12));
  v.box(0, 1.6, 0, 24, 1, 0.6, P.dwood); v.box(0, 1.6, 23.4, 24, 1, 0.6, P.dwood);
  const w = tier ? P.wall : P.mud;
  v.box(14, 1.6, 2, 8, 6, 8, w);
  if (s === 'greek') gableZ(v, 13, 7.6, 1, 10, 10, tier ? P.roof : P.thatch, tier ? P.roof2 : shade(P.thatch, 0.85));
  else { v.box(13.5, 7.6, 1.5, 9, 1, 9, P.wall2); if (tier) v.box(13.5, 8.6, 1.5, 9, 0.5, 9, P.trim); }
  // crane
  v.box(4, 1.6, 4, 1, 10, 1, P.dwood); v.box(4, 11, 4, 7, 0.8, 0.8, P.dwood); v.box(10, 7, 4.2, 0.2, 4, 0.2, 0xccccaa); v.box(9.5, 6, 3.8, 1.2, 1.2, 1.2, 0x8a6a40);
  v.box(3, 1.6, 15, 3, 2, 3, 0x8a6a40); v.box(6.5, 1.6, 16, 2, 2, 2, 0x8a6a40);
  v.box(16, 1.6, 15, 6, 0.4, 6, 0xc8b890); // nets
  flag(v, 22, 1.6, 21, pc, 11);
};

B.archeryRange = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, 0x9b8a60);
  const w = tier ? P.wall : P.mud;
  v.box(2, 0, 2, 9, 6, 8, w);
  if (s === 'greek') gableZ(v, 1, 6, 1, 11, 10, tier ? P.roof : P.thatch, tier ? P.roof2 : shade(P.thatch, 0.85));
  else { v.box(1.5, 6, 1.5, 10, 1, 9, P.wall2); if (tier) v.box(1.5, 7, 1.5, 10, 0.5, 9, P.trim); }
  door(v, 5.5, 0, 10, 2, 4, P.door);
  // fence
  for (let x = 1; x < 24; x += 3) v.box(x, 0, 23, 0.6, 2.5, 0.6, P.wood); v.box(1, 1.8, 23, 22, 0.5, 0.4, P.wood);
  for (let z = 12; z < 24; z += 3) v.box(23, 0, z, 0.6, 2.5, 0.6, P.wood);
  // targets
  for (const [x, z] of [[14, 4], [19, 4], [16.5, 9]]) {
    v.box(x + 1.5, 0, z + 0.5, 0.6, 3, 0.6, P.wood);
    v.box(x, 2, z, 4, 4, 0.6, 0xe8e0c8); v.box(x + 0.7, 2.7, z - 0.1, 2.6, 2.6, 0.6, 0xc03030); v.box(x + 1.4, 3.4, z - 0.2, 1.2, 1.2, 0.6, 0xe8e0c8);
  }
  v.box(12, 0.5, 17, 3, 2, 1, HAY); v.box(5, 0.5, 15, 1, 3, 1, P.wood); v.box(4, 3, 15, 3, 0.5, 0.5, pc);
  flag(v, 2, 0.5, 21, pc, 10);
};

B.stable = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, 0x8f7c55);
  const w = tier ? P.wall : P.mud;
  v.box(2, 0, 2, 20, 6, 9, w);
  if (s === 'greek') gableX(v, 1, 6, 1, 22, 11, tier ? P.roof : P.thatch, tier ? P.roof2 : shade(P.thatch, 0.85));
  else { v.box(1.5, 6, 1.5, 21, 1, 10, P.wall2); if (tier) v.box(1.5, 7, 1.5, 21, 0.5, 10, P.trim); v.box(8, 7, 3, 8, 3, 6, w); v.box(7.5, 10, 2.5, 9, 0.8, 7, P.wall2); }
  for (let x = 4; x < 20; x += 5) { v.box(x, 0, 10.8, 3, 4, 0.4, P.door); v.box(x + 0.5, 2.5, 10.6, 2, 1.5, 0.4, 0x4a3018); }
  // paddock
  for (let x = 1; x < 24; x += 3) v.box(x, 0, 22.5, 0.6, 2.5, 0.6, P.wood); v.box(1, 1.8, 22.5, 22, 0.5, 0.4, P.wood);
  v.box(1, 1.8, 12, 0.4, 0.5, 11, P.wood); v.box(22.6, 1.8, 12, 0.4, 0.5, 11, P.wood);
  v.box(4, 0.5, 14, 3, 2, 2, HAY); v.box(4.5, 2.5, 14.3, 2, 1, 1.5, HAY);
  v.box(12, 0.5, 17, 6, 1.5, 1.5, P.dwood); v.box(12.3, 1.5, 17.3, 5.4, 0.3, 0.9, WATERC);
  // horse statue-ish head over door
  v.box(11, 6.5, 0.5, 2, 2, 2, pc);
  flag(v, 21, 0.5, 21, pc, 10);
};

B.market = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, tier ? P.base : 0x9b8a60);
  const stalls = [[2, 2], [13, 2], [2, 13], [13, 13]];
  stalls.forEach(([x, z], i) => {
    for (const [px, pz] of [[0, 0], [8, 0], [0, 7], [8, 7]]) v.box(x + px, 0.5, z + pz, 0.6, 6, 0.6, P.wood);
    const awn = i % 2 ? pc : (s === 'greek' ? 0xe8e0d0 : 0xd8c080);
    for (let k = 0; k < 9; k += 2) v.box(x + k, 6.5, z - 0.5, 1, 0.6, 9, k % 4 ? awn : 0xf0f0e0);
    v.box(x + 1, 0.5, z + 2, 7, 2, 3, P.dwood);
    const goods = [0xc03030, 0xe0a020, 0x60a030, 0x8040a0][i];
    for (let k = 0; k < 3; k++) v.box(x + 1.5 + k * 2.2, 2.5, z + 2.5, 1.6, 1, 2, goods);
  });
  jar(v, 11, 11, 0.5, 0xb5683a); jar(v, 11, 8, 0.5, 0x9a5a30);
  if (tier && s === 'greek') { column(v, 11, 21, 0.5, 8, P.wall, P.wall2); }
  if (tier && s === 'egyptian') { obelisk(v, 11, 21, 0.5, 8, P.wall, P.gold); }
};

B.farm = (v, s, P) => {
  v.box(0.5, 0, 0.5, 23, 0.5, 23, SOIL);
  for (let z = 1.5; z < 23; z += 3) v.box(1, 0.5, z, 22, 0.3, 1.2, 0x5a3a22);
  v.box(0, 0, 0, 24, 1, 0.5, P.wood); v.box(0, 0, 23.5, 24, 1, 0.5, P.wood); v.box(0, 0, 0, 0.5, 1, 24, P.wood); v.box(23.5, 0, 0, 0.5, 1, 24, P.wood);
};
export function farmCrops(level) {
  const v = new VoxelBuilder();
  const h = 0.5 + 2.5 * level, col = level > 0.5 ? 0xd8c040 : 0x8ab040;
  for (let z = 1.5; z < 23; z += 3) for (let x = 1.5; x < 22.5; x += 2) v.box(x, 0.6, z + 0.1, 1, h * (0.8 + ((x * 7 + z) % 3) * 0.1), 1, (x + z) % 4 < 1 ? 0x6a9a30 : col);
  return v.build(VOX, -1.5, 0, -1.5);
}

function tower(v, s, P, level, pc) {
  const w = level >= 1 ? (s === 'greek' ? P.wall2 : P.wall2) : P.stone;
  const h = [12, 15, 18, 18][level];
  v.box(0.5, 0, 0.5, 7, 2, 7, P.stone);
  v.box(1, 2, 1, 6, h - 2, 6, w);
  if (level === 0) { v.box(0.5, h, 0.5, 7, 1, 7, P.wood); for (const [x, z] of [[0.5, 0.5], [6.5, 0.5], [0.5, 6.5], [6.5, 6.5]]) v.box(x, h + 1, z, 1, 3, 1, P.wood); hipRoof(v, 0, h + 4, 0, 8, 8, s === 'greek' ? P.thatch : P.thatch, shade(P.thatch, 0.85), 1); }
  else {
    v.box(0.3, h, 0.3, 7.4, 1, 7.4, P.wall);
    for (const [x, z] of [[0.3, 0.3], [3.3, 0.3], [6.3, 0.3], [0.3, 6.3], [3.3, 6.3], [6.3, 6.3], [0.3, 3.3], [6.3, 3.3]]) v.box(x, h + 1, z, 1.4, 1.6, 1.4, P.wall);
    v.box(3, h - 6, 0.8, 2, 2.5, 0.4, 0x222222);
    if (level === 3) { v.box(2, h + 1, 3, 4, 1, 2, P.dwood); v.box(1, h + 2, 3.5, 6, 0.6, 1, P.wood); v.box(3.5, h + 2, 1, 1, 0.6, 6, 0x9a8a70); }
    else flag(v, 3.7, h + 1, 3.7, pc, 6);
    if (s === 'egyptian') v.box(0.8, h - 1, 0.8, 6.4, 0.6, 6.4, P.trim);
  }
  v.box(1, 3, 0.9, 6, 0.6, 0.2, pc);
}
B.watchTower = (v, s, P, t, pc) => tower(v, s, P, 0, pc);
B.sentryTower = (v, s, P, t, pc) => tower(v, s, P, 1, pc);
B.guardTower = (v, s, P, t, pc) => tower(v, s, P, 2, pc);
B.ballistaTower = (v, s, P, t, pc) => tower(v, s, P, 3, pc);

function wall(v, s, P, level) {
  const h = [5, 7, 9][level];
  const col = [s === 'greek' ? 0x9a8a70 : P.mud, P.stone, s === 'greek' ? P.wall2 : P.wall2][level];
  v.box(0, 0, 0, 8, h, 8, col);
  v.box(0, h, 0, 3, 1.5, 3, col); v.box(5, h, 5, 3, 1.5, 3, col); v.box(5, h, 0, 3, 1.5, 3, col); v.box(0, h, 5, 3, 1.5, 3, col);
  if (level === 2) v.box(-0.2, h - 1, -0.2, 8.4, 0.6, 8.4, P.stone);
}
B.smallWall = (v, s, P) => wall(v, s, P, 0);
B.mediumWall = (v, s, P) => wall(v, s, P, 1);
B.fortification = (v, s, P) => wall(v, s, P, 2);

B.governmentCenter = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 1, 24, P.base); v.box(1, 1, 1, 22, 1, 22, P.wall2);
  if (s === 'greek') {
    // round council hall (tholos) with colonnade and dome
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; column(v, 11 + Math.cos(a) * 9, 11 + Math.sin(a) * 9, 2, 10, P.wall, P.wall2); }
    v.cbox(12, 2, 12, 14, 10, 10, P.wall); v.cbox(12, 2, 12, 10, 10, 14, P.wall);
    v.cbox(12, 12, 12, 21, 1, 15, P.wall2); v.cbox(12, 12, 12, 15, 1, 21, P.wall2);
    v.cbox(12, 13, 12, 20, 0.6, 14, pc); v.cbox(12, 13, 12, 14, 0.6, 20, pc);
    for (let i = 0; i < 6; i++) { const r = 8 * Math.cos(i / 6 * Math.PI / 2); v.cbox(12, 13.6 + i, 12, r * 2, 1, r * 1.4, tier === 2 ? P.gold : P.roof); v.cbox(12, 13.6 + i, 12, r * 1.4, 1, r * 2, tier === 2 ? P.gold : P.roof); }
    door(v, 10.5, 2, 5, 3, 6, P.door);
  } else {
    v.box(3, 2, 8, 18, 10, 13, P.wall); v.box(2.5, 12, 7.5, 19, 1.2, 14, P.wall2); v.box(2.5, 13.2, 7.5, 19, 0.6, 14, P.trim);
    v.box(7, 13.8, 11, 10, 4, 7, P.wall); v.box(6.5, 17.8, 10.5, 11, 1, 8, P.wall2);
    for (let x = 4; x <= 18; x += 3.5) { v.box(x, 2, 4, 2, 9, 2, P.wall); v.box(x - 0.8, 11, 3.2, 3.6, 1.2, 3.6, GREEN); }
    v.box(2.5, 11.5, 2.5, 19, 1, 6, P.wall2);
    // seated colossi
    for (const x of [1.5, 19.5]) { v.box(x, 2, 1, 3, 3, 4, P.wall2); v.box(x, 5, 3, 3, 5, 2, P.wall2); v.box(x + 0.5, 10, 3, 2, 2, 2, P.wall2); v.box(x + 0.3, 11.5, 2.8, 2.4, 1.2, 2.4, P.trim); }
    door(v, 10.5, 2, 8, 3, 6, P.door);
    v.box(4, 8, 7.8, 16, 0.8, 0.4, pc);
    if (tier === 2) { obelisk(v, 22, 22, 2, 10, P.wall, P.gold); obelisk(v, 0.5, 22, 2, 10, P.wall, P.gold); }
  }
};

B.temple = (v, s, P, tier, pc) => {
  if (s === 'greek') {
    // Parthenon-style: stylobate, peripteral colonnade, gable roof with pediments
    v.box(0, 0, 0, 24, 1, 24, P.base); v.box(1, 1, 1, 22, 1, 22, P.wall2); v.box(2, 2, 2, 20, 1, 20, P.wall);
    v.box(6, 3, 5, 12, 9, 14, P.wall2);
    for (let x = 2.5; x <= 19.5; x += 3.4) { column(v, x, 2.5, 3, 10, P.wall, P.wall2); column(v, x, 19.5, 3, 10, P.wall, P.wall2); }
    for (let z = 6; z <= 16; z += 3.4) { column(v, 2.5, z, 3, 10, P.wall, P.wall2); column(v, 19.5, z, 3, 10, P.wall, P.wall2); }
    v.box(2, 13, 2, 20, 1.2, 20, P.wall); v.box(2, 14.2, 2, 20, 0.6, 20, pc);
    gableZ(v, 1.5, 14.8, 1.5, 21, 21, P.roof, P.roof2);
    for (let i = 0; i < 9; i++) { v.box(2 + i, 14.8 + i, 1.4, 20 - i * 2, 1, 0.5, i === 3 ? pc : P.wall); v.box(2 + i, 14.8 + i, 22.1, 20 - i * 2, 1, 0.5, P.wall); }
    if (tier >= 1) { v.box(11, 25, 1.2, 2, 2, 1, P.gold); }
    if (tier === 2) { statue(v, 11, 11, 3, P.wall2, P.gold); }
  } else {
    v.box(0, 0, 0, 24, 1, 24, P.base);
    pylon(v, 1, 1, 9, 5, 16, P.wall, P.wall2, pc); pylon(v, 14, 1, 9, 5, 16, P.wall, P.wall2, pc);
    v.box(10, 1, 1.5, 4, 12, 4, P.wall2); v.box(9.5, 13, 1, 5, 1.5, 5, P.trim); door(v, 10.5, 1, 1.3, 3, 8, P.door);
    v.box(2, 1, 8, 20, 9, 14, P.wall); v.box(1.5, 10, 7.5, 21, 1, 15, P.wall2); v.box(1.5, 11, 7.5, 21, 0.6, 15, P.accent);
    v.box(7, 11.6, 12, 10, 3, 8, P.wall); v.box(6.5, 14.6, 11.5, 11, 0.8, 9, P.trim);
    for (const [x, z] of [[1.5, 7]]) { /* spacer */ }
    v.box(1.5, 6, 0.6, 8, 1, 0.4, P.trim); v.box(14.5, 6, 0.6, 8, 1, 0.4, P.trim);
    if (tier >= 1) { obelisk(v, 0, 22, 1, 13, P.wall, P.gold); obelisk(v, 22, 22, 1, 13, P.wall, P.gold); }
    if (tier === 2) { v.box(11, 15.4, 15, 2, 4, 2, P.gold); v.box(10.5, 19.4, 14.5, 3, 1, 3, P.gold); }
  }
};

B.siegeWorkshop = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 0.5, 24, 0x8f7c55);
  const w = tier ? P.wall : P.mud;
  v.box(2, 0, 2, 12, 8, 9, w);
  if (s === 'greek') gableX(v, 1, 8, 1, 14, 11, P.roof, P.roof2); else { v.box(1.5, 8, 1.5, 13, 1, 10, P.wall2); v.box(1.5, 9, 1.5, 13, 0.5, 10, P.trim); }
  door(v, 5, 0, 11, 5, 6, P.door);
  // open shed with posts and frame of a catapult
  for (const [x, z] of [[15, 2], [22, 2], [15, 10], [22, 10]]) v.box(x, 0, z, 0.8, 7, 0.8, P.wood);
  v.box(14.5, 7, 1.5, 9, 0.6, 10, P.thatch);
  v.box(13, 0.5, 14, 8, 1.2, 4, P.wood); v.box(14, 1.7, 15.5, 6, 1, 1, P.dwood); v.box(16, 2.5, 15.8, 1, 6, 0.6, P.wood); v.box(15.2, 8, 15.2, 2.5, 1.2, 2, P.dwood);
  for (const x of [12.6, 20.6]) for (const z of [13.6, 17.6]) v.box(x, 0, z, 0.8, 2, 0.8, 0x4a3018);
  for (let i = 0; i < 3; i++) v.box(2, 0.5 + i, 15 + i * 0.3, 8, 1, 1, i % 2 ? P.wood : P.dwood);
  v.box(3, 0.5, 20, 2, 2, 2, 0x8f8a80); v.box(6, 0.5, 20, 2, 2, 2, 0x8f8a80);
  flag(v, 22, 0.5, 21, pc, 10);
};

B.academy = (v, s, P, tier, pc) => {
  v.box(0, 0, 0, 24, 1, 24, P.base);
  if (s === 'greek') {
    // stoa colonnade around a courtyard
    v.box(2, 1, 2, 20, 7, 3, P.wall);
    for (let x = 2.5; x <= 20; x += 3.5) column(v, x, 6.5, 1, 8, P.wall, P.wall2);
    v.box(1.5, 9, 1.5, 21, 1, 6.5, P.wall2); v.box(1.5, 10, 1.5, 21, 0.5, 6.5, pc);
    gableX(v, 1, 10.5, 1, 22, 7.5, P.roof, P.roof2);
    v.box(2, 1, 9, 3, 6, 13, P.wall); v.box(19, 1, 9, 3, 6, 13, P.wall);
    hipRoof(v, 1.5, 7, 8.5, 4, 14, P.roof, P.roof2, 1); hipRoof(v, 18.5, 7, 8.5, 4, 14, P.roof, P.roof2, 1);
    statue(v, 11, 15, 1, P.wall2, tier === 2 ? P.gold : P.wall);
  } else {
    v.box(2, 1, 2, 20, 7, 7, P.wall); v.box(1.5, 8, 1.5, 21, 1, 8, P.wall2); v.box(1.5, 9, 1.5, 21, 0.5, 8, P.trim);
    for (let x = 3; x <= 19; x += 4) { v.box(x, 1, 10, 2, 7, 2, P.wall); v.box(x - 0.7, 8, 9.3, 3.4, 1, 3.4, GREEN); }
    v.box(2, 9.5, 9.3, 20, 0.6, 3.4, P.wall2);
    v.box(2, 1, 13, 1, 3, 9, P.wall); v.box(21, 1, 13, 1, 3, 9, P.wall); v.box(2, 1, 21, 8, 3, 1, P.wall); v.box(14, 1, 21, 8, 3, 1, P.wall);
    v.box(9, 1, 16, 6, 0.6, 3, 0xa08a60);
    for (const x of [6, 16]) { v.box(x, 1, 15, 2, 4, 3, P.wall2); v.box(x, 5, 15, 2, 1.5, 1.5, P.trim); }
    if (tier === 2) obelisk(v, 11, 17.5, 1.6, 10, P.wall, P.gold);
    v.box(4, 5, 1.8, 16, 0.8, 0.4, pc);
  }
};

B.wonder = (v, s, P, tier, pc) => {
  // 5x5 = 40 voxels
  if (s === 'greek') {
    for (let i = 0; i < 5; i++) v.box(i * 1.5, i * 1.5, i * 1.5, 40 - i * 3, 1.5, 40 - i * 3, i % 2 ? P.wall2 : P.wall);
    const y = 7.5;
    v.box(11, y, 9, 18, 14, 22, P.wall2);
    for (let x = 8; x <= 30; x += 3.6) { column(v, x, 8.5, y, 15, P.wall, P.wall2); column(v, x, 30, y, 15, P.wall, P.wall2); }
    for (let z = 12; z <= 27; z += 3.6) { column(v, 8, z, y, 15, P.wall, P.wall2); column(v, 30, z, y, 15, P.wall, P.wall2); }
    v.box(7.5, y + 15, 8, 25, 1.5, 25, P.wall); v.box(7.5, y + 16.5, 8, 25, 0.8, 25, pc);
    gableZ(v, 7, y + 17.3, 7.5, 26, 26, P.roof, P.roof2);
    for (let i = 0; i < 12; i++) v.box(8 + i, y + 17.3 + i, 7, 24 - i * 2, 1, 0.6, i === 4 ? pc : P.wall);
    v.box(19, y + 30, 7, 2, 3, 1.5, P.gold);
    statue(v, 2, 2, 0, P.wall2, P.gold); statue(v, 35, 2, 0, P.wall2, P.gold);
    statue(v, 2, 35, 0, P.wall2, P.gold); statue(v, 35, 35, 0, P.wall2, P.gold);
  } else {
    // stepped pyramid with gold capstone, obelisks and sphinx
    for (let i = 0; i < 16; i++) v.box(3 + i, i * 1.6, 3 + i, 34 - i * 2, 1.6, 34 - i * 2, i % 2 ? P.wall2 : P.wall);
    v.box(18.5, 25.6, 18.5, 3, 2.5, 3, P.gold); v.box(19.5, 28, 19.5, 1, 1, 1, P.gold);
    v.box(18, 0, 1.5, 4, 6, 2, P.door);
    v.box(4, 3, 2.8, 32, 0.6, 0.5, pc);
    obelisk(v, 0.5, 0.5, 0, 18, P.wall, P.gold); obelisk(v, 37.5, 0.5, 0, 18, P.wall, P.gold);
    obelisk(v, 0.5, 37.5, 0, 18, P.wall, P.gold); obelisk(v, 37.5, 37.5, 0, 18, P.wall, P.gold);
    // sphinx
    v.box(5, 0, 33, 4, 3, 6, P.wall2); v.box(5.5, 3, 37, 3, 3, 2.5, P.wall2); v.box(5.3, 5, 36.8, 3.4, 1.2, 2.9, P.trim);
    palm(v, 34, 32, 0, 10); palm(v, 3, 30, 0, 9);
  }
};

const geoCache = new Map();
export function buildingGeometry(type, style, tier, pcHex) {
  const key = `${type}|${style}|${tier}|${pcHex}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const v = new VoxelBuilder();
  const P = PAL[style];
  (B[type] || B.house)(v, style, P, tier, pcHex);
  const size = { townCenter: 3, house: 2, wonder: 5, watchTower: 1, sentryTower: 1, guardTower: 1, ballistaTower: 1, smallWall: 1, mediumWall: 1, fortification: 1 }[type] || 3;
  const g = v.build(VOX, -size / 2, 0, -size / 2);
  geoCache.set(key, g);
  return g;
}

// ---------------------------------------------------------------- Nature & resources
export function treeGeometry(kind, variant = 0) {
  const v = new VoxelBuilder();
  if (kind === 'tree') {
    const th = 5 + variant;
    v.box(3.5, 0, 3.5, 1.2, th, 1.2, 0x6a4a2a);
    const cols = [0x3c8a2e, 0x46962f, 0x347a28];
    v.box(1, th, 1, 6, 3, 6, cols[variant % 3]); v.box(1.8, th + 3, 1.8, 4.4, 2, 4.4, shade(cols[variant % 3], 1.1));
    v.box(0.5, th + 0.8, 2.5, 7, 1.5, 3, shade(cols[variant % 3], 0.9)); v.box(2.5, th + 0.8, 0.5, 3, 1.5, 7, shade(cols[variant % 3], 0.95));
  } else if (kind === 'pine') {
    v.box(3.5, 0, 3.5, 1, 3, 1, 0x5a3a22);
    const c = [0x2a6a34, 0x2f7438][variant % 2];
    for (let i = 0; i < 5; i++) { const w = 7 - i * 1.3; v.cbox(4, 2 + i * 2, 4, w, 2, w, i % 2 ? shade(c, 1.1) : c); }
    v.cbox(4, 12, 4, 0.8, 1.5, 0.8, c);
  } else if (kind === 'palm') {
    palm(v, 3.5, 3.5, 0, 9 + variant);
  } else if (kind === 'log') {
    v.box(1, 0, 3.5, 6, 1, 1, 0x7a5432); v.box(3.4, 0, 3.4, 1.2, 1.5, 1.2, 0x8a6a40); v.box(6, 0.2, 2.8, 1.5, 1.2, 2.5, 0x3c8a2e);
  }
  return v.build(VOX, -0.5, 0, -0.5);
}

export function resourceGeometry(kind) {
  const v = new VoxelBuilder();
  if (kind === 'bush') {
    v.box(1, 0, 1, 6, 3, 6, 0x3e7d2c); v.box(2, 3, 2, 4, 1.5, 4, 0x4a8a34);
    for (const [x, y, z] of [[1.2, 2, 0.8], [5, 1.5, 0.8], [3, 3.5, 2], [6.3, 2.2, 4], [0.8, 1, 5], [4, 4.3, 4.3], [2.2, 1.2, 6.3]]) v.box(x, y, z, 0.8, 0.8, 0.8, 0xc02040);
  } else if (kind === 'gold') {
    v.box(0.5, 0, 0.5, 7, 2, 7, 0x8a8478); v.box(1.5, 2, 1, 5, 2, 5, 0x9a9488); v.box(2.5, 4, 2.5, 3, 1.5, 3, 0x8a8478);
    for (const [x, y, z] of [[1, 1, 0.3], [5, 1.5, 0.3], [2, 3, 0.8], [6.5, 1, 4], [4, 4.5, 2.3], [0.3, 1.2, 5], [3, 2.5, 5.8]]) v.box(x, y, z, 1.2, 1, 1.2, 0xf0c838);
  } else if (kind === 'stone') {
    v.box(0.5, 0, 0.5, 4, 3, 4, 0xa8a49a); v.box(4, 0, 1, 3.5, 2.2, 3.5, 0x98948a); v.box(1, 0, 4.5, 3.5, 2.5, 3, 0x9c988e);
    v.box(4.5, 0, 4.5, 3, 1.8, 3, 0xb0aca2); v.box(2, 3, 1.5, 3, 1.5, 3, 0xb4b0a6);
  } else if (kind === 'fish') {
    v.box(2, -1, 3.5, 4, 1, 1.4, 0x7090a8); v.box(6, -1, 3.2, 1, 1, 2, 0x6080a0); v.box(3.5, -0.2, 3.9, 1.5, 0.9, 0.5, 0x5a7890);
    v.box(0.5, 0, 0.5, 2.5, 0.2, 2.5, 0xd8e8f8);
  } else if (kind === 'carcass') {
    v.box(1, 0, 2.5, 6, 1.6, 3, 0xb08a58); v.box(0.2, 0, 3, 1.5, 1.2, 2, 0xa07a4a); v.box(2, 0, 0.8, 0.8, 0.6, 2, 0xa07a4a); v.box(5, 0, 5.5, 0.8, 0.6, 2, 0xa07a4a);
    v.box(3, 1.6, 3, 3, 0.4, 2, 0xa02020);
  }
  return v.build(VOX, -0.5, 0, -0.5);
}

// Rally flag / misc props
export function flagGeometry(pc) {
  const v = new VoxelBuilder();
  v.box(3.7, 0, 3.7, 0.6, 9, 0.6, 0x5a4030); v.box(4.3, 6, 3.8, 3.5, 2.5, 0.4, pc);
  return v.build(VOX, -0.5, 0, -0.5);
}
