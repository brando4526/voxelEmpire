// Player/AI command API.
import { Game } from './game.js';
import { UNITS, BUILDINGS, TECHS, LINES } from './data.js';

const G = Game.prototype;

G.cmdTrain = function (b, line) {
  const p = b.owner;
  if (!b.built || !b.alive) return 'Building not complete.';
  if (!b.def.trains.includes(line) || !p.lineAvailable(line)) return 'Not available.';
  if (b.queue.length >= 10) return 'Queue is full.';
  const unitId = p.lineUnit(line), def = UNITS[unitId];
  if (!p.canAfford(def.cost)) return `Not enough ${p.missing(def.cost)}.`;
  p.pay(def.cost);
  b.queue.push({ kind: 'unit', line, unitId, cost: def.cost, t: 0, total: def.time });
  return null;
};
G.cmdResearch = function (b, id) {
  const p = b.owner, t = TECHS[id];
  if (!b.built || !b.alive) return 'Building not complete.';
  if (p.techState(id) !== 'available') return 'Not available.';
  const ageTech = t.effects.find(e => e.age);
  if (ageTech && !p.ageReqMet(ageTech.age)) return 'Requires more buildings from the current age.';
  if (ageTech && this.buildings.some(o => o.owner === p && o.queue.some(q => q.kind === 'tech' && TECHS[q.id].effects.some(e => e.age)))) return 'Already advancing.';
  if (!p.canAfford(t.cost)) return `Not enough ${p.missing(t.cost)}.`;
  if (b.queue.length >= 10) return 'Queue is full.';
  p.pay(t.cost);
  p.researching.add(id);
  b.queue.push({ kind: 'tech', id, cost: t.cost, t: 0, total: t.time });
  return null;
};
G.cmdCancel = function (b, idx) {
  const q = b.queue[idx];
  if (!q) return;
  b.owner.refund(q.cost);
  if (q.kind === 'tech') b.owner.researching.delete(q.id);
  b.queue.splice(idx, 1);
  this.updatePop();
};
G.cmdPlace = function (p, type, tx, tz, builders = []) {
  const real = p.buildingType(type);
  if (!p.buildingAvailable(type)) return { err: 'Not available.' };
  const def = BUILDINGS[real];
  if (!this.canPlace(p, real, tx, tz)) return { err: 'Cannot build there.' };
  if (!p.canAfford(def.cost)) return { err: `Not enough ${p.missing(def.cost)}.` };
  p.pay(def.cost);
  const b = this.addBuilding(p, real, tx, tz, false);
  for (const u of builders) if (u.alive && u.def.cls.includes('villager')) { u.order = { type: 'build', target: b }; u.path = null; u.pathKey = null; }
  return { b };
};
G.cmdStop = function (units) { for (const u of units) { u.order = null; u.path = null; u.pathKey = null; } };
G.cmdDelete = function (e) {
  if (!e || !e.alive) return;
  if (e.kind === 'unit') this.killUnit(e, null);
  else if (e.kind === 'building') this.destroyBuilding(e, null);
};
G.cmdRally = function (b, x, z, target) { b.rally = { x, z, target: target || null }; };
G.cmdUnload = function (t, x, z) {
  if (!t.cargo || !t.cargo.length) return;
  t.order = { type: 'unload', x, z }; t.path = null; t.pathKey = null;
};

// Formation offsets for a group move
function formation(n, spacing) {
  const out = [];
  const cols = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    out.push([(c - (cols - 1) / 2) * spacing, (r - (Math.ceil(n / cols) - 1) / 2) * spacing]);
  }
  return out;
}
G.cmdMove = function (units, x, z, attackMove = false) {
  units = units.filter(u => u.alive && !u.inside);
  if (!units.length) return;
  let cx = 0, cz = 0; for (const u of units) { cx += u.x; cz += u.z; } cx /= units.length; cz /= units.length;
  const ang = Math.atan2(x - cx, z - cz);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  // sort units by distance to keep formation sane
  const land = units.filter(u => !u.def.naval), sea = units.filter(u => u.def.naval);
  for (const group of [land, sea]) {
    if (!group.length) continue;
    const sp = group[0].def.naval ? 1.3 : group.some(u => u.r > 0.3) ? 0.9 : 0.6;
    const offs = formation(group.length, sp);
    group.forEach((u, i) => {
      const [ox, oz] = group.length === 1 ? [0, 0] : offs[i];
      // rotate offsets: x across, z along heading
      const wx = x + ox * ca + oz * sa, wz = z - ox * sa + oz * ca;
      u.order = { type: 'move', x: Math.max(0.5, Math.min(this.n - 0.5, wx)), z: Math.max(0.5, Math.min(this.n - 0.5, wz)), attackMove };
      u.path = null; u.pathKey = null;
    });
  }
};
// Context action for right-click on an entity
G.cmdTarget = function (units, t) {
  units = units.filter(u => u.alive && !u.inside);
  if (!t || !t.alive) return;
  const movers = [];
  for (const u of units) {
    const o = this.contextOrder(u, t);
    if (o) { u.order = o; u.path = null; u.pathKey = null; } else movers.push(u);
  }
  if (movers.length) {
    // board transports
    if (t.kind === 'unit' && t.cargo && t.owner === movers[0].owner) {
      const landers = movers.filter(u => !u.def.naval);
      for (const u of landers) { u.order = { type: 'board', target: t }; u.path = null; u.pathKey = null; }
      if (landers.length && !t.order) {
        let cx = 0, cz = 0; for (const u of landers) { cx += u.x; cz += u.z; } cx /= landers.length; cz /= landers.length;
        const sh = this.findShore(cx, cz, this.regNav[this.tileIdx(t.x, t.z)]);
        if (sh) { t.order = { type: 'move', x: sh[0], z: sh[1] }; t.path = null; t.pathKey = null; }
      }
      const rest = movers.filter(u => u.def.naval && u !== t);
      if (rest.length) this.cmdMove(rest, t.x, t.z);
      return;
    }
    this.cmdMove(movers, t.x, t.z);
  }
};
G.contextOrder = function (u, t) {
  const p = u.owner, cls = u.def.cls;
  const vill = cls.includes('villager'), priest = cls.includes('priest');
  if (t.kind === 'resource') {
    if (vill && t.rtype !== 'fish') return { type: 'gather', target: t, state: 'go' };
    if (vill && t.rtype === 'fish') return { type: 'gather', target: t, state: 'go' };
    if (cls.includes('fishing') && t.rtype === 'fish') return { type: 'gather', target: t, state: 'go' };
    return null;
  }
  if (t.kind === 'unit') {
    if (t === u) return null;
    if (t.owner.gaia) {
      if (vill && t.def.food) return { type: 'gather', target: t, state: 'go' };
      if (this.isMilitary(u)) return { type: 'attack', target: t };
      return null;
    }
    if (t.owner === p || t.owner.isAlly(p)) {
      if (priest && t.hp < t.owner.stats(t.defId).hp && !t.def.naval) return { type: 'heal', target: t };
      if (vill && (t.def.cls.includes('siege') || t.def.naval) && t.owner === p && t.hp < t.owner.stats(t.defId).hp) return { type: 'repair', target: t };
      return null;
    }
    if (priest) return this.convertible(u, t) ? { type: 'convert', target: t } : null;
    if (p.stats(u.defId).atk > 0) return { type: 'attack', target: t };
    return null;
  }
  if (t.kind === 'building') {
    if (t.owner === p) {
      if (vill) {
        if (!t.built) return { type: 'build', target: t };
        if (t.def.farm) return { type: 'gather', target: t, state: 'go' };
        if (t.hp < p.stats(t.type).hp) return { type: 'repair', target: t };
        if (u.carry.amt > 0 && t.def.drop.includes(u.carry.res) && !t.def.dock) {
          const back = u.lastRes && u.lastRes.alive ? u.lastRes : null;
          if (back) return { type: 'gather', target: back, state: 'return', drop: t };
          p.res[u.carry.res] += u.carry.amt; u.carry = { res: null, amt: 0 };
          return null;
        }
      }
      return null;
    }
    if (t.owner.isAlly(p)) {
      if (cls.includes('trade') && t.def.dock) return { type: 'trade', target: t, state: 'go' };
      return null;
    }
    if (cls.includes('trade') && t.def.dock) return { type: 'trade', target: t, state: 'go' };
    if (priest) return this.convertible(u, t) ? { type: 'convert', target: t } : null;
    if (p.stats(u.defId).atk > 0) return { type: 'attack', target: t };
  }
  return null;
};

// Find a valid building placement near a point (used by AI)
G.findPlacement = function (p, type, x, z, minD = 2, maxD = 14, avoid = null) {
  const def = BUILDINGS[type];
  const s = def.size;
  const cands = [];
  for (let d = minD; d <= maxD; d++) {
    for (let k = 0; k < 8 + d * 4; k++) {
      const a = Math.random() * Math.PI * 2;
      const tx = Math.round(x + Math.cos(a) * d - s / 2), tz = Math.round(z + Math.sin(a) * d - s / 2);
      if (!this.canPlace(p, type, tx, tz, false)) continue;
      // keep a 1-tile gap around buildings so units can path
      if (!def.dock && !def.wall && !this.clearance(tx, tz, s)) continue;
      cands.push([tx, tz]);
      if (cands.length > 3) break;
    }
    if (cands.length) return cands[0];
  }
  return null;
};
// A building must keep a walkable ring around it (no buildings, trees or mines) so it can't seal off pockets
G.clearance = function (tx, tz, s) {
  for (let z = tz - 1; z <= tz + s; z++) for (let x = tx - 1; x <= tx + s; x++) {
    if (!this.inb(x, z)) return false;
    if (x >= tx && x < tx + s && z >= tz && z < tz + s) continue;
    if (this.blockLand[x + z * this.n]) return false;
  }
  return true;
};
