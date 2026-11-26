// Procedural box-rig unit renderer with 2-bone inverse kinematics for limbs.
// All parts are pushed into a shared BoxBatch (one instanced draw call).
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const Qh = new THREE.Quaternion(), Ql = new THREE.Quaternion(), Qw = new THREE.Quaternion(), Qid = new THREE.Quaternion();
const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vD = new THREE.Vector3(), vP = new THREE.Vector3(), vT = new THREE.Vector3();
let B = null; // batch
let ox = 0, oy = 0, oz = 0, ch = 1, sh = 0;

function begin(batch, x, y, z, heading) {
  B = batch; ox = x; oy = y; oz = z; ch = Math.cos(heading); sh = Math.sin(heading);
  Qh.setFromAxisAngle(UP, heading);
}
// axis-aligned (in unit frame) box centred at local point
function box(lx, ly, lz, sx, sy, sz, color) {
  B.push(ox + lx * ch + lz * sh, oy + ly, oz - lx * sh + lz * ch, Qh, sx, sy, sz, color);
}
// box with additional local rotation
function rbox(lx, ly, lz, sx, sy, sz, color, q) {
  Qw.multiplyQuaternions(Qh, q);
  B.push(ox + lx * ch + lz * sh, oy + ly, oz - lx * sh + lz * ch, Qw, sx, sy, sz, color);
}
// segment between local points a,b (THREE.Vector3 or arrays), thickness w x d
function seg(ax, ay, az, bx, by, bz, w, d, color) {
  vD.set(bx - ax, by - ay, bz - az);
  const len = vD.length();
  if (len < 1e-5) return;
  vD.divideScalar(len);
  Ql.setFromUnitVectors(UP, vD);
  rbox((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, w, len, d, color, Ql);
}
const segV = (a, b, w, d, c) => seg(a.x, a.y, a.z, b.x, b.y, b.z, w, d, c);

// 3D two-bone IK. root, target: Vector3 (local). pole: preferred bend direction.
// Writes joint into outJ and the reachable end effector into outE.
export function ik2(root, target, a, b, pole, outJ, outE) {
  vT.subVectors(target, root);
  let d = vT.length();
  const maxD = a + b - 1e-4;
  if (d < 1e-4) { vT.set(0, -1, 0); d = 1e-4; } else vT.divideScalar(d);
  const dd = Math.min(Math.max(d, Math.abs(a - b) + 1e-4), maxD);
  const cosA = (a * a + dd * dd - b * b) / (2 * a * dd);
  const A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  vP.copy(pole).addScaledVector(vT, -pole.dot(vT));
  if (vP.lengthSq() < 1e-8) vP.set(0, 0, 1); else vP.normalize();
  outJ.copy(root).addScaledVector(vT, a * Math.cos(A)).addScaledVector(vP, a * Math.sin(A));
  outE.copy(root).addScaledVector(vT, dd);
  return outJ;
}

const hip = new THREE.Vector3(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), endE = new THREE.Vector3();
const sho = new THREE.Vector3(), hand = new THREE.Vector3(), elb = new THREE.Vector3();
const POLE_FWD = new THREE.Vector3(0, 0, 1), POLE_BACK = new THREE.Vector3(0, -0.2, -1), POLE_L = new THREE.Vector3(0.6, -0.3, -1), POLE_R = new THREE.Vector3(-0.6, -0.3, -1);
const handR = new THREE.Vector3(), handL = new THREE.Vector3();

const SKIN = { greek: 0xe2b48c, egyptian: 0xb07a4a };
const BRONZE = 0xc08a3a, IRON = 0xa8acb0, LEATHER = 0x7a5232, WOOD = 0x7a5230, DWOOD = 0x553520, WHITE = 0xece6d8, GOLD = 0xe2b23a;
const RES_COLOR = { wood: 0x7a5232, food: 0xc04040, gold: 0xf0c838, stone: 0xa8a49a };

function lerpKeys(keys, t, out) { // keys: [[t, x, y, z], ...] sorted, t in 0..1
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const k0 = keys[i], k1 = keys[i + 1];
  const f = Math.max(0, Math.min(1, (t - k0[0]) / (k1[0] - k0[0] || 1)));
  const s = f * f * (3 - 2 * f);
  out.set(k0[1] + (k1[1] - k0[1]) * s, k0[2] + (k1[2] - k0[2]) * s, k0[3] + (k1[3] - k0[3]) * s);
  return out;
}

const SWING = [[0, 0.02, 0.0, 0.16], [0.45, 0.06, 0.26, -0.06], [0.62, 0.02, -0.04, 0.3], [1, 0.02, 0.0, 0.16]];
const THRUST = [[0, 0.0, 0.05, 0.05], [0.45, 0.0, 0.07, -0.1], [0.6, 0.0, 0.07, 0.34], [1, 0.0, 0.05, 0.08]];
const CHOP = [[0, 0.0, 0.05, 0.2], [0.45, 0.04, 0.3, 0.0], [0.6, 0.0, -0.12, 0.28], [1, 0.0, 0.05, 0.2]];
const HAMMER = [[0, 0.0, 0.0, 0.2], [0.5, 0.0, 0.2, 0.12], [0.62, 0.0, -0.12, 0.26], [1, 0.0, 0.0, 0.2]];
const HOE = [[0, 0.0, 0.0, 0.25], [0.4, 0.0, 0.12, 0.15], [0.6, 0.0, -0.18, 0.32], [1, 0.0, 0.0, 0.25]];
const PICK = [[0, 0.0, -0.05, 0.2], [0.5, 0.0, -0.1, 0.34], [0.7, 0.0, -0.02, 0.15], [1, 0.0, -0.05, 0.2]];

// weapon helper: object held in hand pointing along "perp" of forearm (in sagittal plane)
function held(hx, hy, hz, ex, ey, ez, len, w, color, headColor, headLen = 0, along = false) {
  // forearm direction
  let fx = hx - ex, fy = hy - ey, fz = hz - ez;
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  let dx, dy, dz;
  if (along) { dx = fx; dy = fy; dz = fz; }
  else { dx = 0; dy = -fz; dz = fy; if (dz < 0 && dy < 0) { dy = -dy; dz = -dz; } const l = Math.hypot(dy, dz) || 1; dy /= l; dz /= l; if (Math.abs(fx) > 0.7) { dx = 0; dy = 1; dz = 0; } }
  const bx = hx + dx * len, by = hy + dy * len, bz = hz + dz * len;
  seg(hx - dx * 0.03, hy - dy * 0.03, hz - dz * 0.03, bx, by, bz, w, w, color);
  if (headColor !== undefined && headLen > 0) seg(bx - dx * headLen, by - dy * headLen, bz - dz * headLen, bx + dx * 0.01, by + dy * 0.01, bz + dz * 0.01, w * 2.4, w * 1.2, headColor);
}

// ---------------------------------------------------------------- humanoid
// p: { px,py,pz (pelvis local), k (scale), skin, tunic, pc, gear, action, actT, move, phase, tool, carry, seated, style }
function human(p) {
  const k = p.k || 1;
  const thigh = 0.19 * k, shin = 0.19 * k, ua = 0.15 * k, fa = 0.14 * k, lw = 0.075 * k;
  const bob = p.seated ? 0 : Math.abs(Math.sin(p.phase)) * 0.018 * p.move * k;
  const px = p.px || 0, pz = p.pz || 0;
  const py = (p.py !== undefined ? p.py : 0.36 * k) - bob;
  const tunic = p.tunic, skin = p.skin;
  const gear = p.gear;
  const robe = gear === 'priest';
  const egy = p.style === 'egyptian';
  // ---- legs
  for (let s = -1; s <= 1; s += 2) {
    hip.set(px + s * 0.06 * k, py, pz);
    if (p.seated) {
      foot.set(px + s * 0.17 * k, py - 0.22 * k, pz + 0.06 * k);
      ik2(hip, foot, thigh * 0.9, shin * 0.9, POLE_FWD, knee, endE);
    } else {
      const ph = p.phase + (s > 0 ? Math.PI : 0);
      const fz = Math.sin(ph) * 0.12 * k * p.move;
      const fy = Math.max(0, Math.cos(ph)) * 0.07 * k * p.move;
      foot.set(px + s * 0.065 * k, fy + 0.025 * k, pz + fz);
      ik2(hip, foot, thigh, shin, POLE_FWD, knee, endE);
    }
    const legC = robe ? tunic : (egy ? skin : (p.legs || skin));
    seg(hip.x, hip.y, hip.z, knee.x, knee.y, knee.z, lw, lw, robe ? tunic : (egy ? WHITE : tunic));
    segV(knee, endE, lw * 0.9, lw * 0.9, legC);
    box(endE.x, endE.y - 0.015 * k, endE.z + 0.025 * k, lw, 0.04 * k, 0.11 * k, p.boots || 0x4a3020);
  }
  // ---- torso
  const tb = py, tt = py + 0.26 * k;
  if (robe) { box(px, py - 0.12 * k, pz, 0.21 * k, 0.24 * k, 0.15 * k, tunic); }
  box(px, (tb + tt) / 2, pz, 0.22 * k, tt - tb, 0.13 * k, tunic);
  if (egy && !robe) box(px, tb + 0.01 * k, pz, 0.23 * k, 0.07 * k, 0.14 * k, WHITE); // kilt belt
  else box(px, tb + 0.03 * k, pz, 0.23 * k, 0.03 * k, 0.14 * k, LEATHER);
  // armour by gear
  if (gear === 'sword2' || gear === 'sword3' || gear === 'sword4' || gear === 'hoplite' || gear === 'phalanx' || gear === 'centurion' || gear === 'bow3')
    box(px, tb + 0.15 * k, pz, 0.235 * k, 0.15 * k, 0.145 * k, gear === 'sword4' || gear === 'centurion' ? IRON : BRONZE);
  // ---- head
  const hy = tt + 0.1 * k;
  box(px, tt + 0.015 * k, pz, 0.07 * k, 0.03 * k, 0.07 * k, skin);
  box(px, hy, pz, 0.15 * k, 0.15 * k, 0.15 * k, skin);
  box(px + 0.035 * k, hy + 0.01 * k, pz + 0.076 * k, 0.025 * k, 0.025 * k, 0.01 * k, 0x1a1a1a);
  box(px - 0.035 * k, hy + 0.01 * k, pz + 0.076 * k, 0.025 * k, 0.025 * k, 0.01 * k, 0x1a1a1a);
  headgear(p, px, hy, pz, k);
  // ---- arms
  const act = p.action, t = p.actT || 0;
  const shY = tt - 0.03 * k;
  // default hand targets (walk swing)
  for (let s = -1; s <= 1; s += 2) {
    const ph = p.phase + (s > 0 ? 0 : Math.PI);
    const sw = Math.sin(ph) * 0.09 * k * p.move;
    (s > 0 ? handL : handR).set(px + s * 0.15 * k, shY - 0.25 * k, pz + sw + 0.02 * k);
  }
  if (p.seated) { handL.set(px + 0.1 * k, shY - 0.18 * k, pz + 0.14 * k); handR.set(px - 0.1 * k, shY - 0.18 * k, pz + 0.14 * k); }
  const kind = gearKind(gear, p.tool, act);
  if (act === 'attack' || act === 'work') {
    let keys = SWING;
    if (kind === 'spear') keys = THRUST; else if (kind === 'axe' || kind === 'chop') keys = CHOP; else if (kind === 'hammer') keys = HAMMER; else if (kind === 'hoe') keys = HOE; else if (kind === 'pick') keys = PICK;
    if (kind === 'bow') {
      handL.set(px + 0.05 * k, shY + 0.02 * k, pz + 0.3 * k);
      const draw = t < 0.7 ? t / 0.7 : 0;
      handR.set(px - 0.03 * k, shY + 0.02 * k, pz + (0.27 - 0.22 * draw) * k);
    } else if (kind === 'sling') {
      const a = t * Math.PI * 4;
      handR.set(px - 0.12 * k + Math.cos(a) * 0.08 * k, shY + 0.22 * k, pz + Math.sin(a) * 0.08 * k);
    } else if (kind === 'priest') {
      const w = Math.sin(t * Math.PI * 2) * 0.04 * k;
      handL.set(px + 0.16 * k, shY + 0.2 * k + w, pz + 0.12 * k); handR.set(px - 0.16 * k, shY + 0.2 * k - w, pz + 0.12 * k);
    } else if (kind === 'forage') {
      const w = Math.sin(t * Math.PI * 2);
      handR.set(px - 0.08 * k, shY - 0.12 * k + w * 0.05 * k, pz + 0.22 * k); handL.set(px + 0.08 * k, shY - 0.12 * k - w * 0.05 * k, pz + 0.22 * k);
    } else {
      lerpKeys(keys, t, vA);
      handR.set(px - 0.12 * k + vA.x * k, shY + vA.y * k, pz + vA.z * k);
      if (kind === 'chop' || kind === 'hoe' || kind === 'pick') handL.set(handR.x + 0.12 * k, handR.y - 0.03 * k, handR.z - 0.02 * k);
    }
  } else if (kind === 'bow' && !p.move) {
    handL.set(px + 0.12 * k, shY - 0.15 * k, pz + 0.12 * k);
  }
  if (p.carry && act !== 'attack' && act !== 'work') {
    handL.set(px + 0.1 * k, shY - 0.05 * k, pz + 0.17 * k); handR.set(px - 0.1 * k, shY - 0.05 * k, pz + 0.17 * k);
  }
  if (kind === 'shield' && act !== 'attack') { handL.set(px + 0.13 * k, shY - 0.12 * k, pz + 0.16 * k); }
  // solve arms
  let rEx = 0, rEy = 0, rEz = 0, rHx = 0, rHy = 0, rHz = 0, lHx = 0, lHy = 0, lHz = 0, lEx = 0, lEy = 0, lEz = 0;
  for (let s = -1; s <= 1; s += 2) {
    sho.set(px + s * 0.145 * k, shY, pz);
    ik2(sho, s > 0 ? handL : handR, ua, fa, s > 0 ? POLE_L : POLE_R, elb, endE);
    seg(sho.x, sho.y + 0.02 * k, sho.z, elb.x, elb.y, elb.z, lw * 0.95, lw * 0.95, robe ? tunic : (egy ? skin : tunic));
    segV(elb, endE, lw * 0.85, lw * 0.85, skin);
    if (s > 0) { lHx = endE.x; lHy = endE.y; lHz = endE.z; lEx = elb.x; lEy = elb.y; lEz = elb.z; }
    else { rHx = endE.x; rHy = endE.y; rHz = endE.z; rEx = elb.x; rEy = elb.y; rEz = elb.z; }
  }
  // ---- held items
  drawGear(p, kind, k, rHx, rHy, rHz, rEx, rEy, rEz, lHx, lHy, lHz, lEx, lEy, lEz, px, shY, pz);
  // carried resource
  if (p.carry) {
    const c = RES_COLOR[p.carry] || 0x999999;
    if (p.carry === 'wood') seg(px - 0.14 * k, shY + 0.05 * k, pz + 0.2 * k, px + 0.14 * k, shY + 0.05 * k, pz + 0.2 * k, 0.08 * k, 0.08 * k, c);
    else box(px, shY + 0.0 * k, pz + 0.2 * k, 0.14 * k, 0.12 * k, 0.12 * k, c);
  }
  // quiver
  if (kind === 'bow') seg(px + 0.05 * k, tb + 0.05 * k, pz - 0.09 * k, px - 0.06 * k, tt + 0.05 * k, pz - 0.09 * k, 0.06 * k, 0.05 * k, LEATHER);
}

function gearKind(gear, tool, act) {
  if (gear === 'villager') {
    if (act === 'work' || tool) return { wood: 'chop', gold: 'pick', stone: 'pick', farm: 'hoe', build: 'hammer', forage: 'forage', hunt: 'spear', fish: 'spear' }[tool] || 'none';
    return 'none';
  }
  return { club: 'club', axe: 'axe', sword1: 'sword', sword2: 'shield', sword3: 'shield', sword4: 'shield', sling: 'sling', bow: 'bow', bow2: 'bow', bow3: 'bow', hoplite: 'spear', phalanx: 'spear', centurion: 'shield', priest: 'priest', spear: 'spear', scythe: 'spear' }[gear] || 'none';
}

function headgear(p, px, hy, pz, k) {
  const g = p.gear, egy = p.style === 'egyptian';
  const top = hy + 0.075 * k;
  if (g === 'villager' || g === 'club' || g === 'sling') { box(px, top + 0.01 * k, pz - 0.01 * k, 0.16 * k, 0.04 * k, 0.16 * k, egy ? 0x1a1410 : 0x4a3020); return; }
  if (g === 'priest') {
    if (egy) { box(px, top - 0.02 * k, pz - 0.01 * k, 0.17 * k, 0.07 * k, 0.17 * k, WHITE); box(px, top + 0.04 * k, pz, 0.08 * k, 0.06 * k, 0.08 * k, GOLD); }
    else { box(px, top - 0.03 * k, pz - 0.03 * k, 0.17 * k, 0.1 * k, 0.15 * k, WHITE); }
    return;
  }
  if (g === 'bow' && egy) { box(px, top - 0.03 * k, pz - 0.02 * k, 0.17 * k, 0.08 * k, 0.17 * k, 0x2f63a8); box(px, top - 0.12 * k, pz - 0.07 * k, 0.17 * k, 0.12 * k, 0.04 * k, 0x2f63a8); return; }
  if (g === 'bow') { box(px, top + 0.005 * k, pz, 0.16 * k, 0.03 * k, 0.16 * k, 0x4a3020); return; }
  if (g === 'axe' || g === 'bow2' || g === 'spear') { box(px, top - 0.005 * k, pz, 0.165 * k, 0.05 * k, 0.165 * k, LEATHER); return; }
  const metal = (g === 'sword4' || g === 'centurion' || g === 'bow3' || g === 'sword3') ? IRON : BRONZE;
  box(px, top - 0.02 * k, pz, 0.17 * k, 0.07 * k, 0.17 * k, metal);
  box(px, top - 0.09 * k, pz - 0.065 * k, 0.17 * k, 0.1 * k, 0.04 * k, metal);
  if (g === 'hoplite' || g === 'phalanx') { box(px + 0.05 * k, hy - 0.02 * k, pz + 0.07 * k, 0.04 * k, 0.12 * k, 0.03 * k, metal); box(px - 0.05 * k, hy - 0.02 * k, pz + 0.07 * k, 0.04 * k, 0.12 * k, 0.03 * k, metal); }
  if (g === 'hoplite' || g === 'phalanx' || g === 'sword3') box(px, top + 0.05 * k, pz - 0.01 * k, 0.035 * k, 0.07 * k, 0.2 * k, p.pc);
  if (g === 'centurion' || g === 'sword4') box(px, top + 0.05 * k, pz, 0.22 * k, 0.07 * k, 0.04 * k, 0xc02020);
}

function drawGear(p, kind, k, rHx, rHy, rHz, rEx, rEy, rEz, lHx, lHy, lHz, lEx, lEy, lEz, px, shY, pz) {
  const g = p.gear;
  switch (kind) {
    case 'club': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.22 * k, 0.05 * k, WOOD, DWOOD, 0.08 * k); break;
    case 'axe': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.24 * k, 0.035 * k, WOOD, IRON, 0.07 * k); break;
    case 'chop': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.24 * k, 0.03 * k, WOOD, IRON, 0.06 * k); break;
    case 'pick': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.24 * k, 0.03 * k, WOOD, 0x777777, 0.05 * k); break;
    case 'hoe': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.3 * k, 0.025 * k, WOOD, 0x777777, 0.04 * k); break;
    case 'hammer': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.16 * k, 0.03 * k, WOOD, 0x666666, 0.05 * k); break;
    case 'sword': held(rHx, rHy, rHz, rEx, rEy, rEz, 0.26 * k, 0.035 * k, g === 'sword1' ? BRONZE : IRON); break;
    case 'shield': {
      held(rHx, rHy, rHz, rEx, rEy, rEz, (g === 'sword4' || g === 'centurion' ? 0.3 : 0.28) * k, 0.035 * k, IRON);
      const sw = g === 'centurion' ? 0.18 : 0.2, shh = g === 'centurion' ? 0.3 : 0.2;
      box(lHx + 0.03 * k, lHy + 0.02 * k, lHz + 0.02 * k, 0.04 * k, shh * k, sw * k, p.pc);
      box(lHx + 0.055 * k, lHy + 0.02 * k, lHz + 0.02 * k, 0.015 * k, 0.05 * k, 0.05 * k, BRONZE);
      break;
    }
    case 'spear': {
      // spear held roughly horizontal (forward) for hoplites / mounted
      const len = 0.62 * k;
      const fwd = p.action === 'attack' ? 1 : 0.55;
      const dz = fwd, dy = p.action === 'attack' ? 0.08 : 0.85; const l = Math.hypot(dy, dz);
      seg(rHx, rHy - dy / l * len * 0.35, rHz - dz / l * len * 0.35, rHx, rHy + dy / l * len * 0.65, rHz + dz / l * len * 0.65, 0.03 * k, 0.03 * k, WOOD);
      box(rHx, rHy + dy / l * len * 0.68, rHz + dz / l * len * 0.68, 0.04 * k, 0.07 * k, 0.04 * k, BRONZE);
      if (g === 'hoplite' || g === 'phalanx') {
        const r = g === 'phalanx' ? 0.3 : 0.26;
        box(lHx + 0.04 * k, lHy + 0.04 * k, lHz + 0.02 * k, 0.04 * k, r * k, r * k, BRONZE);
        box(lHx + 0.065 * k, lHy + 0.04 * k, lHz + 0.02 * k, 0.012 * k, r * 0.6 * k, r * 0.6 * k, p.pc);
      }
      break;
    }
    case 'bow': {
      const bh = (g === 'bow3' ? 0.46 : 0.4) * k;
      box(lHx, lHy, lHz + 0.02 * k, 0.03 * k, bh, 0.03 * k, g === 'bow3' ? 0x4a2a1a : WOOD);
      box(lHx, lHy + bh / 2 - 0.02 * k, lHz - 0.02 * k, 0.025 * k, 0.04 * k, 0.04 * k, WOOD);
      box(lHx, lHy - bh / 2 + 0.02 * k, lHz - 0.02 * k, 0.025 * k, 0.04 * k, 0.04 * k, WOOD);
      if (p.action === 'attack') seg(lHx, lHy, lHz, rHx, rHy, rHz, 0.015 * k, 0.015 * k, 0xe0e0d0);
      break;
    }
    case 'sling': seg(rHx, rHy, rHz, rHx, rHy - 0.12 * k, rHz + 0.02 * k, 0.015 * k, 0.015 * k, LEATHER); break;
    case 'priest': box(rHx, rHy + 0.1 * k, rHz, 0.03 * k, 0.55 * k, 0.03 * k, p.style === 'egyptian' ? GOLD : WOOD); box(rHx, rHy + 0.38 * k, rHz, 0.07 * k, 0.07 * k, 0.07 * k, p.style === 'egyptian' ? 0x2f63a8 : GOLD); break;
    case 'forage': box(px, shY - 0.2 * k, pz + 0.18 * k, 0.16 * k, 0.08 * k, 0.12 * k, 0xb08850); break;
  }
}

// ---------------------------------------------------------------- quadruped legs
const qHip = new THREE.Vector3(), qFoot = new THREE.Vector3(), qKnee = new THREE.Vector3();
const POLE_KF = new THREE.Vector3(0, 0, 1), POLE_KB = new THREE.Vector3(0, 0, -1);
function quadLegs(cx, hipY, halfW, halfL, thigh, shin, w, color, hoofC, phase, move, stride, lift) {
  const legs = [[1, 1, 0], [-1, 1, Math.PI], [1, -1, Math.PI], [-1, -1, 0]];
  for (const [sx, sz, off] of legs) {
    const ph = phase + off;
    qHip.set(cx + sx * halfW, hipY, sz * halfL);
    qFoot.set(cx + sx * halfW, Math.max(0, Math.cos(ph)) * lift * move + 0.02, sz * halfL + Math.sin(ph) * stride * move);
    ik2(qHip, qFoot, thigh, shin, sz > 0 ? POLE_KF : POLE_KB, qKnee, endE);
    seg(qHip.x, qHip.y + w * 0.3, qHip.z, qKnee.x, qKnee.y, qKnee.z, w * 1.15, w * 1.15, color);
    segV(qKnee, endE, w, w, color);
    box(endE.x, endE.y + 0.015, endE.z, w * 1.05, 0.04, w * 1.1, hoofC);
  }
}

function horse(u, A, pc, colors) {
  const k = 1;
  const body = colors.body, dark = colors.dark;
  const bob = Math.abs(Math.sin(A.phase)) * 0.02 * A.move;
  const hy = 0.44;
  quadLegs(0, hy, 0.085, 0.22, 0.2, 0.2, 0.06, body, 0x2a2018, A.phase, A.move, 0.13, 0.08);
  box(0, hy + 0.11 + bob, 0, 0.22, 0.22, 0.62, body);
  if (colors.hump) box(0, hy + 0.27 + bob, -0.02, 0.18, 0.14, 0.22, body);
  // blanket
  box(0, hy + 0.2 + bob, -0.02, 0.235, 0.06, 0.26, pc);
  // neck & head
  const headBob = Math.sin(A.phase * 2) * 0.02 * A.move;
  const nl = colors.longNeck ? 0.34 : 0.22;
  seg(0, hy + 0.16 + bob, 0.26, 0, hy + 0.16 + nl + bob + headBob, 0.38, 0.1, 0.12, body);
  box(0, hy + 0.17 + nl + bob + headBob, 0.45, 0.1, 0.1, 0.2, body);
  box(0, hy + 0.22 + nl + bob + headBob, 0.35, 0.03, 0.08, 0.03, dark);
  if (!colors.hump) box(0, hy + 0.2 + nl * 0.6 + bob, 0.3, 0.04, 0.16, 0.12, dark); // mane
  // tail
  seg(0, hy + 0.18 + bob, -0.31, 0, hy - 0.08 + bob, -0.38 - 0.03 * Math.sin(A.phase), 0.04, 0.04, dark);
  return hy + 0.22 + bob + (colors.hump ? 0.06 : 0);
}

function elephant(A, pc, grey, armored, riderGear) {
  const hy = 0.6, bob = Math.abs(Math.sin(A.phase)) * 0.015 * A.move;
  quadLegs(0, hy, 0.16, 0.26, 0.26, 0.26, 0.13, grey, 0x5a5550, A.phase, A.move, 0.12, 0.06);
  box(0, hy + 0.22 + bob, 0, 0.5, 0.48, 0.85, grey);
  box(0, hy + 0.3 + bob, 0.5, 0.36, 0.38, 0.24, grey);
  // ears
  const flap = Math.sin(A.phase * 0.5 + u_time * 2) * 0.05;
  box(0.24, hy + 0.32 + bob, 0.45 - flap, 0.04, 0.3, 0.22, shade2(grey));
  box(-0.24, hy + 0.32 + bob, 0.45 - flap, 0.04, 0.3, 0.22, shade2(grey));
  // trunk (3 segments swinging; raised on attack)
  const raise = A.action === 'attack' ? Math.sin(A.actT * Math.PI) : 0;
  const sw = Math.sin(u_time * 1.5 + A.phase) * 0.06;
  const t0y = hy + 0.2 + bob, t0z = 0.62;
  const t1y = t0y - 0.2 + raise * 0.35, t1z = t0z + 0.08 + raise * 0.15;
  const t2y = t1y - 0.2 + raise * 0.35, t2z = t1z + 0.02 + raise * 0.12;
  seg(0, t0y, t0z, sw, t1y, t1z, 0.12, 0.12, grey);
  seg(sw, t1y, t1z, sw * 1.6, t2y, t2z, 0.09, 0.09, grey);
  seg(0.1, hy + 0.18 + bob, 0.6, 0.12, hy + 0.08 + bob + raise * 0.2, 0.82, 0.05, 0.05, 0xf4f0e0);
  seg(-0.1, hy + 0.18 + bob, 0.6, -0.12, hy + 0.08 + bob + raise * 0.2, 0.82, 0.05, 0.05, 0xf4f0e0);
  seg(0, hy + 0.3 + bob, -0.43, 0, hy + 0.0 + bob, -0.48, 0.04, 0.04, grey);
  if (pc !== undefined) {
    box(0, hy + 0.47 + bob, -0.02, 0.54, 0.06, 0.5, pc);
    box(0.27, hy + 0.33 + bob, -0.02, 0.02, 0.24, 0.48, pc); box(-0.27, hy + 0.33 + bob, -0.02, 0.02, 0.24, 0.48, pc);
    if (armored) { box(0, hy + 0.3 + bob, 0.55, 0.38, 0.3, 0.2, IRON); box(0.25, hy + 0.2 + bob, 0.1, 0.04, 0.3, 0.5, IRON); box(-0.25, hy + 0.2 + bob, 0.1, 0.04, 0.3, 0.5, IRON); }
    if (riderGear === 'bow') { box(0, hy + 0.58 + bob, -0.1, 0.4, 0.16, 0.4, WOOD); box(0, hy + 0.66 + bob, -0.1, 0.42, 0.03, 0.42, GOLD); }
  }
  return hy + 0.5 + bob;
}
function shade2(c) { return ((((c >> 16) & 255) * 0.8) << 16) | ((((c >> 8) & 255) * 0.8) << 8) | ((c & 255) * 0.8); }
let u_time = 0;

// ---------------------------------------------------------------- siege
function wheel(x, y, z, r, angle, color) {
  Ql.setFromAxisAngle(vA.set(1, 0, 0), angle);
  rbox(x, y, z, 0.04, r * 2, r * 0.5, color, Ql);
  Ql.setFromAxisAngle(vA.set(1, 0, 0), angle + Math.PI / 2);
  rbox(x, y, z, 0.04, r * 2, r * 0.5, color, Ql);
  box(x, y, z, 0.05, 0.06, 0.06, 0x3a2a1a);
}

function catapultRig(u, A, gear) {
  const big = gear !== 'none', heavy = gear === 'heavy';
  const s = big ? 1.15 : 1;
  const wa = A.dist * 4;
  for (const [x, z] of [[0.24, 0.25], [-0.24, 0.25], [0.24, -0.25], [-0.24, -0.25]]) wheel(x * s, 0.11, z * s, 0.11, wa, DWOOD);
  box(0, 0.16, 0, 0.42 * s, 0.07, 0.75 * s, WOOD);
  box(0.17 * s, 0.38, 0.05, 0.06, 0.4, 0.08, WOOD); box(-0.17 * s, 0.38, 0.05, 0.06, 0.4, 0.08, WOOD);
  box(0, 0.58, 0.05, 0.42 * s, 0.06, 0.08, DWOOD);
  if (heavy) { box(0.2 * s, 0.2, 0, 0.03, 0.06, 0.7 * s, IRON); box(-0.2 * s, 0.2, 0, 0.03, 0.06, 0.7 * s, IRON); }
  // throwing arm pivot near front
  let ang; // 0 = resting back, PI/2 forward
  if (A.action === 'attack') { const t = A.actT; ang = t < 0.12 ? -1.1 + t / 0.12 * 2.3 : t < 0.3 ? 1.2 : 1.2 - (t - 0.3) / 0.7 * 2.3; }
  else ang = -1.1;
  const px = 0, py = 0.26, pz = 0.12;
  const L = 0.62 * s;
  const ex = px, ey = py + Math.cos(ang) * L, ez = pz + Math.sin(ang) * L;
  seg(px, py, pz, ex, ey, ez, 0.05, 0.05, WOOD);
  box(ex, ey, ez, 0.12, 0.06, 0.12, LEATHER);
  if (A.action !== 'attack' || A.actT > 0.6) box(ex, ey + 0.06, ez, 0.08, 0.08, 0.08, 0x8a8a80);
  box(0, 0.3, -0.25 * s, 0.16, 0.12, 0.14, 0x777066); // counterweight/winch
}
function ballistaRig(u, A, helepolis) {
  const wa = A.dist * 4;
  if (helepolis) {
    for (const [x, z] of [[0.28, 0.28], [-0.28, 0.28], [0.28, -0.28], [-0.28, -0.28]]) wheel(x, 0.12, z, 0.12, wa, DWOOD);
    box(0, 0.65, 0, 0.5, 1.0, 0.55, WOOD);
    for (let i = 0; i < 4; i++) box(0, 0.25 + i * 0.25, 0.28, 0.52, 0.03, 0.02, DWOOD);
    box(0, 1.2, 0, 0.56, 0.08, 0.6, DWOOD);
    box(0, 0.6, 0.29, 0.14, 0.1, 0.03, 0x1a1a1a); box(0, 0.95, 0.29, 0.14, 0.1, 0.03, 0x1a1a1a);
    box(0, 1.3, 0.1, 0.5, 0.04, 0.05, WOOD);
    return;
  }
  for (const [x, z] of [[0.2, 0.18], [-0.2, 0.18], [0.2, -0.18], [-0.2, -0.18]]) wheel(x, 0.1, z, 0.1, wa, DWOOD);
  box(0, 0.16, 0, 0.32, 0.06, 0.5, WOOD);
  box(0, 0.3, 0, 0.08, 0.22, 0.08, WOOD);
  box(0, 0.42, 0.05, 0.1, 0.06, 0.6, DWOOD);
  const flex = A.action === 'attack' && A.actT < 0.15 ? 0.05 : 0;
  seg(0, 0.44, 0.3, 0.32, 0.44, 0.22 - flex, 0.04, 0.04, WOOD);
  seg(0, 0.44, 0.3, -0.32, 0.44, 0.22 - flex, 0.04, 0.04, WOOD);
  if (A.action !== 'attack' || A.actT > 0.5) box(0, 0.47, 0.15, 0.025, 0.025, 0.5, 0x5a4030);
}

// ---------------------------------------------------------------- ships
function ship(u, A, pc, gear, t) {
  const big = /war2|war3|cat2|trade2|transport2|fishing2|fire/.test(gear);
  const L = gear.startsWith('fishing') ? 0.8 : big ? 1.4 : 1.15;
  const W = gear.startsWith('fishing') ? 0.3 : 0.42;
  const hull = gear.startsWith('war') || gear.startsWith('cat') || gear === 'fire' ? 0x5a3a22 : WOOD;
  // hull layers: bottom narrower
  box(0, 0.0, 0, W * 0.6, 0.08, L * 0.8, shade2(hull));
  box(0, 0.08, 0, W, 0.12, L * 0.85, hull);
  box(0, 0.08, L * 0.47, W * 0.6, 0.14, L * 0.12, hull);
  box(0, 0.12, L * 0.55, W * 0.3, 0.14, L * 0.08, hull);
  box(0, 0.1, -L * 0.47, W * 0.7, 0.14, L * 0.1, hull);
  box(0, 0.22, -L * 0.5, W * 0.4, 0.12, L * 0.06, hull);
  box(0, 0.145, 0, W * 0.9, 0.02, L * 0.8, 0x9a7a50);
  box(W * 0.5, 0.17, 0, 0.03, 0.06, L * 0.85, pc); box(-W * 0.5, 0.17, 0, 0.03, 0.06, L * 0.85, pc);
  if (/war|cat|fire/.test(gear)) {
    box(0, 0.06, L * 0.62, 0.06, 0.06, 0.16, BRONZE); // ram
    const n = big ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const z = -L * 0.3 + i * (L * 0.6 / (n - 1));
      const a = Math.sin(t * 4 + i * 0.4) * 0.35 * Math.max(0.3, A.move);
      for (const s of [1, -1]) seg(s * W * 0.45, 0.16, z, s * (W * 0.45 + 0.28), -0.02, z + Math.sin(a) * 0.15, 0.025, 0.025, WOOD);
    }
  }
  // mast & sail
  if (gear !== 'transport' && gear !== 'transport2' || true) {
    const mh = big ? 0.95 : 0.75;
    box(0, 0.15 + mh / 2, L * 0.05, 0.04, mh, 0.04, DWOOD);
    box(0, 0.15 + mh - 0.05, L * 0.05, W * 1.5, 0.03, 0.03, DWOOD);
    const billow = 0.04 + 0.02 * Math.sin(t * 2);
    box(0, 0.15 + mh * 0.6, L * 0.05 + billow, W * 1.4, mh * 0.62, 0.02, WHITE);
    box(0, 0.15 + mh * 0.6, L * 0.05 + billow + 0.012, W * 1.4, mh * 0.18, 0.02, pc);
  }
  if (gear.startsWith('fishing')) { box(0.1, 0.18, -L * 0.25, 0.14, 0.05, 0.18, 0xc8b890); }
  if (gear.startsWith('trade')) { for (let i = 0; i < 3; i++) box((i - 1) * 0.12, 0.21, -L * 0.25, 0.1, 0.1, 0.1, [0x8a6a40, 0xb08040, 0x7a5a30][i]); }
  if (gear.startsWith('transport')) {
    box(W * 0.5, 0.22, 0, 0.03, 0.1, L * 0.7, hull); box(-W * 0.5, 0.22, 0, 0.03, 0.1, L * 0.7, hull);
    const n = A.cargo || 0;
    for (let i = 0; i < Math.min(n, 10); i++) { const zx = (i % 2 ? 1 : -1) * 0.09, zz = -L * 0.3 + Math.floor(i / 2) * 0.12; box(zx, 0.28, zz, 0.08, 0.16, 0.08, pc); box(zx, 0.4, zz, 0.07, 0.07, 0.07, 0xe2b48c); }
  }
  if (gear.startsWith('cat')) { box(0, 0.2, -L * 0.2, 0.2, 0.1, 0.3, WOOD); const ang = A.action === 'attack' && A.actT < 0.3 ? 0.8 : -0.9; seg(0, 0.25, -L * 0.15, 0, 0.25 + Math.cos(ang) * 0.35, -L * 0.15 + Math.sin(ang) * 0.35, 0.04, 0.04, WOOD); }
  if (gear === 'fire') { box(0, 0.25, L * 0.48, 0.12, 0.12, 0.12, 0x555555); box(0, 0.33, L * 0.5, 0.06, 0.06, 0.08, 0xff8020); }
  if (/war|cat|fire/.test(gear)) box(0, 0.24, L * 0.45, 0.06, 0.08, 0.06, pc);
}

// ---------------------------------------------------------------- animals
function gazelle(A) {
  const c = 0xc8955a, hy = 0.3;
  quadLegs(0, hy, 0.05, 0.13, 0.15, 0.15, 0.035, c, 0x2a2018, A.phase, A.move, 0.12, 0.08);
  box(0, hy + 0.06, 0, 0.13, 0.13, 0.36, c); box(0, hy + 0.01, 0, 0.12, 0.04, 0.3, 0xf0e8d8);
  seg(0, hy + 0.08, 0.16, 0, hy + 0.24, 0.22, 0.06, 0.07, c);
  box(0, hy + 0.26, 0.27, 0.07, 0.07, 0.12, c);
  seg(0.02, hy + 0.3, 0.24, 0.03, hy + 0.42, 0.2, 0.015, 0.015, 0x3a2a1a); seg(-0.02, hy + 0.3, 0.24, -0.03, hy + 0.42, 0.2, 0.015, 0.015, 0x3a2a1a);
  box(0, hy + 0.1, -0.19, 0.03, 0.06, 0.03, 0xf0e8d8);
}
function lion(A) {
  const c = 0xc89a50, hy = 0.26;
  quadLegs(0, hy, 0.07, 0.15, 0.13, 0.13, 0.055, c, 0x6a4a2a, A.phase, A.move, 0.12, 0.06);
  box(0, hy + 0.07, 0, 0.18, 0.17, 0.44, c);
  box(0, hy + 0.12, 0.24, 0.22, 0.24, 0.14, 0x7a4a20);
  const jaw = A.action === 'attack' ? Math.sin(A.actT * Math.PI) * 0.03 : 0;
  box(0, hy + 0.12, 0.31, 0.13, 0.12 + jaw, 0.12, c);
  seg(0, hy + 0.12, -0.22, 0, hy + 0.0, -0.38 + 0.03 * Math.sin(u_time * 3), 0.03, 0.03, c);
  box(0, hy + 0.0, -0.39, 0.05, 0.05, 0.05, 0x5a3a18);
}
function alligator(A) {
  const c = 0x4a6a32, hy = 0.08;
  quadLegs(0, hy, 0.12, 0.15, 0.06, 0.06, 0.04, c, 0x3a5a28, A.phase, A.move, 0.08, 0.03);
  box(0, hy + 0.04, 0, 0.2, 0.09, 0.45, c);
  const jaw = A.action === 'attack' ? Math.sin(A.actT * Math.PI) * 0.4 : 0.05;
  box(0, hy + 0.04, 0.32, 0.12, 0.05, 0.2, c);
  Ql.setFromAxisAngle(vA.set(1, 0, 0), -jaw); rbox(0, hy + 0.08, 0.32, 0.11, 0.035, 0.2, 0x5a7a3a, Ql);
  const sw = Math.sin(A.phase) * 0.08 + Math.sin(u_time * 2) * 0.03;
  seg(0, hy + 0.04, -0.22, sw, hy + 0.03, -0.42, 0.1, 0.06, c); seg(sw, hy + 0.03, -0.42, sw * 2, hy + 0.02, -0.6, 0.06, 0.04, c);
}

// ---------------------------------------------------------------- dispatcher
const H = {};
export function drawUnit(batch, u, pc, t, style) {
  u_time = t;
  const A = u.anim, def = u.def;
  begin(batch, u.x, u.y + (def.naval ? Math.sin(t * 1.7 + u.id) * 0.025 : 0), u.z, u.angle);
  const skin = SKIN[style] || SKIN.greek;
  H.px = 0; H.py = undefined; H.pz = 0; H.k = 1; H.skin = skin; H.tunic = pc; H.pc = pc; H.gear = def.gear;
  H.action = A.action; H.actT = A.actT; H.move = A.move; H.phase = A.phase; H.tool = A.tool; H.carry = A.carry; H.seated = false; H.style = style; H.legs = undefined; H.boots = undefined;
  switch (def.rig) {
    case 'human':
      if (def.gear === 'priest') H.tunic = style === 'egyptian' ? 0xf0ead8 : 0xe8e0f0;
      if (def.gear === 'priest') box(0, 0.62, -0.075, 0.2, 0.18, 0.02, pc);
      if (def.id === 'villager') { H.tunic = pc; H.legs = style === 'egyptian' ? skin : 0xb09070; }
      human(H); break;
    case 'horse': case 'camel': {
      const camel = def.rig === 'camel';
      const top = horse(u, A, pc, camel ? { body: 0xc8a060, dark: 0x8a6a3a, hump: true, longNeck: true } : { body: def.id === 'scout' ? 0x9a6a3a : def.id === 'cataphract' ? 0x3a3a3a : 0x6a4428, dark: 0x2a1a10 });
      if (def.id === 'cataphract') { box(0, 0.6, 0.05, 0.25, 0.14, 0.5, IRON); }
      H.seated = true; H.py = top + 0.02; H.pz = -0.04; H.move = 0; H.k = 0.95;
      human(H); break;
    }
    case 'chariot': {
      // horse in front, cart behind — centred on the unit position
      begin(batch, u.x + Math.sin(u.angle) * 0.12, u.y, u.z + Math.cos(u.angle) * 0.12, u.angle);
      horse(u, A, pc, { body: 0x7a5432, dark: 0x2a1a10 });
      begin(batch, u.x - Math.sin(u.angle) * 0.43, u.y, u.z - Math.cos(u.angle) * 0.43, u.angle);
      const wa = A.dist * 5;
      wheel(0.22, 0.16, 0, 0.16, wa, DWOOD); wheel(-0.22, 0.16, 0, 0.16, wa, DWOOD);
      if (def.id === 'scytheChariot') { box(0.3, 0.16, 0, 0.18, 0.03, 0.04, IRON); box(-0.3, 0.16, 0, 0.18, 0.03, 0.04, IRON); }
      box(0, 0.22, 0, 0.4, 0.04, 0.32, WOOD);
      box(0, 0.33, 0.15, 0.4, 0.2, 0.03, pc); box(0.2, 0.3, 0, 0.03, 0.14, 0.3, WOOD); box(-0.2, 0.3, 0, 0.03, 0.14, 0.3, WOOD);
      seg(0, 0.24, 0.16, 0, 0.45, 0.55, 0.035, 0.035, WOOD);
      H.py = 0.24 + 0.33; H.pz = 0; H.move = 0; H.k = 0.9;
      human(H); break;
    }
    case 'elephant': {
      const top = elephant(A, pc, 0x8a8580, def.id === 'armoredElephant', def.gear);
      H.seated = true; H.py = top + 0.04; H.pz = def.gear === 'bow' ? -0.1 : 0.2; H.move = 0; H.k = 0.9;
      if (def.gear !== 'bow') H.gear = 'spear';
      human(H); break;
    }
    case 'elephantWild': elephant(A, undefined, 0x8a8580); break;
    case 'catapult': catapultRig(u, A, def.gear); break;
    case 'ballista': ballistaRig(u, A, false); break;
    case 'helepolis': ballistaRig(u, A, true); break;
    case 'ship': ship(u, A, pc, def.gear, t); break;
    case 'gazelle': gazelle(A); break;
    case 'lion': lion(A); break;
    case 'alligator': alligator(A); break;
  }
}

// Unit selection radius / visual size
export function unitRadius(def) {
  if (def.naval) return 0.55;
  switch (def.rig) {
    case 'elephant': case 'elephantWild': return 0.5;
    case 'horse': case 'camel': case 'chariot': return 0.35;
    case 'catapult': case 'ballista': case 'helepolis': return 0.4;
    case 'alligator': case 'lion': case 'gazelle': return 0.3;
    default: return 0.22;
  }
}
export function unitHeight(def) {
  if (def.naval) return 1.0;
  switch (def.rig) {
    case 'elephant': case 'elephantWild': return 1.6;
    case 'horse': case 'camel': case 'chariot': return 1.3;
    case 'helepolis': return 1.3;
    case 'catapult': case 'ballista': return 0.8;
    case 'gazelle': case 'lion': case 'alligator': return 0.6;
    default: return 0.85;
  }
}
