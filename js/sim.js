// Simulation: per-step update, movement, orders, combat, gathering, building, production.
import { Game } from './game.js';
import { UNITS, BUILDINGS, TECHS, LINE_OF, GATHER, CARRY, BOAT_CARRY, RESOURCE_TYPES } from './data.js';
import { smoothPath, lineClear } from './path.js';
import { WATER_Y } from './map.js';

const G = Game.prototype;
const SPEED_SCALE = 1.25;
const WOOD = ['tree', 'pine', 'palm'];
const GK = { tree: 'wood', pine: 'wood', palm: 'wood', bush: 'forage', gold: 'gold', stone: 'stone', fish: 'fish', carcass: 'hunt' };
const TOOL = { wood: 'wood', forage: 'forage', gold: 'gold', stone: 'stone', fish: 'fish', hunt: 'forage', farm: 'farm', boat: null };
const _near = [];

function rectDist(px, pz, r) {
  const dx = Math.max(r[0] - px, 0, px - r[2]), dz = Math.max(r[1] - pz, 0, pz - r[3]);
  return Math.hypot(dx, dz);
}
G.rectDist = rectDist;

// ------------------------------------------------------------------ main loop
G.update = function (dt) {
  if (this.paused || this.over) return;
  dt = Math.min(dt, 0.1) * this.speed;
  const steps = Math.max(1, Math.ceil(dt / 0.05));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) this.step(h);
};

G.step = function (dt) {
  this.time += dt;
  this.pathBudget = 25000;
  this.buildCells();
  const us = this.units.slice();
  for (const u of us) if (u.alive && !u.inside) this.updateUnit(u, dt);
  this.separate(dt);
  const bs = this.buildings.slice();
  for (const b of bs) if (b.alive) this.updateBuilding(b, dt);
  this.updateProjectiles(dt);
  for (const ai of this.ais) ai.update(dt);
  this.visT -= dt;
  if (this.visT <= 0) { this.visT = 0.25; this.updateVisibility(); }
  this.slowT = (this.slowT || 0) - dt;
  if (this.slowT <= 0) { this.slowT = 0.5; this.updatePop(); this.checkVictory(); }
};

// ------------------------------------------------------------------ geometry
G.distTo = function (u, t) {
  if (t.kind === 'unit') return Math.hypot(t.x - u.x, t.z - u.z) - u.r - t.r;
  return rectDist(u.x, u.z, this.rect(t)) - u.r;
};
G.inRange = function (u, t, range) {
  if (t.kind === 'unit') return Math.hypot(t.x - u.x, t.z - u.z) - u.r - t.r <= range + 0.25;
  return rectDist(u.x, u.z, this.rect(t)) - u.r <= range + 0.55;
};
G.speedOf = function (u) { return this.unitStats(u).speed * SPEED_SCALE; };
G.faceTo = function (u, tx, tz, dt) {
  const a = Math.atan2(tx - u.x, tz - u.z);
  let d = a - u.angle;
  while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  const m = 10 * dt;
  u.angle += Math.abs(d) < m ? d : Math.sign(d) * m;
};

// ------------------------------------------------------------------ pathing
G.blockedFor = function (u) { return u.def.naval ? this.blockNav : this.blockLand; };
// collision radius against terrain/buildings (capped so large units still fit 1-tile corridors)
G.bodyR = function (u) { return Math.min(u.r * 0.9, 0.4); };
// how far long bodies (mounts, chariots, siege, ships) extend ahead of / behind their centre
const BODY_LEN = { horse: [0.5, 0.38], camel: [0.52, 0.38], chariot: [0.62, 0.62], elephant: [0.72, 0.48], elephantWild: [0.72, 0.48], catapult: [0.48, 0.48], ballista: [0.36, 0.3], helepolis: [0.36, 0.36], ship: [0.6, 0.6], gazelle: [0.3, 0.22], lion: [0.35, 0.4], alligator: [0.42, 0.5] };
G.pathToPoint = function (u, x, z, key) {
  const bl = this.blockedFor(u), n = this.n, br = this.bodyR(u);
  let gx = Math.floor(x), gz = Math.floor(z);
  if (!this.inb(gx, gz)) { gx = Math.max(0, Math.min(n - 1, gx)); gz = Math.max(0, Math.min(n - 1, gz)); x = gx + 0.5; z = gz + 0.5; }
  if (bl[gx + gz * n]) { const f = this.nearestFree(gx, gz, bl, 6); if (f) { gx = f[0]; gz = f[1]; x = gx + 0.5; z = gz + 0.5; } }
  const fn = u.def.naval ? this.isBlockedNav : this.isBlockedLand;
  if (Math.hypot(x - u.x, z - u.z) < 10 && lineClear(fn, n, u.x, u.z, x, z, br)) { u.path = [[x, z]]; u.pathKey = key; u.pathT = this.time; return true; }
  if (this.pathBudget <= 0) return false;
  const goal = gx + gz * n;
  const res = this.pf.find(fn, Math.floor(u.x), Math.floor(u.z), (i) => i === goal, gx, gz, 6000);
  this.pathBudget -= this.pf.budget; this.pf.budget = 0;
  u.path = smoothPath(fn, n, u.x, u.z, res.path, br);
  if (res.complete && u.path.length) {
    // only snap to the exact goal if the body fits there; otherwise the tile centre is a safe stop
    const prev = u.path.length > 1 ? u.path[u.path.length - 2] : [u.x, u.z];
    if (lineClear(fn, n, prev[0], prev[1], x, z, br)) u.path[u.path.length - 1] = [x, z];
  }
  u.pathKey = key; u.pathT = this.time;
  return true;
};
G.pathToEntity = function (u, t, range, key) {
  const n = this.n, fn = u.def.naval ? this.isBlockedNav : this.isBlockedLand, br = this.bodyR(u);
  if (t.kind === 'unit' && Math.hypot(t.x - u.x, t.z - u.z) < 8 && lineClear(fn, n, u.x, u.z, t.x, t.z, br)) {
    u.path = [[t.x, t.z]]; u.pathKey = key; u.pathT = this.time; return true;
  }
  if (this.pathBudget <= 0) return false;
  let goal;
  if (t.kind === 'unit') {
    const reach = range + u.r + t.r + 0.2;
    goal = (i) => { const cx = (i % n) + 0.5, cz = Math.floor(i / n) + 0.5; return Math.hypot(cx - t.x, cz - t.z) <= reach; };
  } else {
    const r = this.rect(t), reach = range + 0.75;
    goal = (i) => { const cx = (i % n) + 0.5, cz = Math.floor(i / n) + 0.5; return rectDist(cx, cz, r) <= reach; };
  }
  const res = this.pf.find(fn, Math.floor(u.x), Math.floor(u.z), goal, Math.floor(t.x), Math.floor(t.z), 6000);
  this.pathBudget -= this.pf.budget; this.pf.budget = 0;
  u.path = smoothPath(fn, n, u.x, u.z, res.path, br);
  u.pathKey = key; u.pathT = this.time; u.pathComplete = res.complete;
  return true;
};
G.followPath = function (u, dt) {
  if (!u.path || !u.path.length) return false;
  // watchdog: if collision keeps pushing the body back so the current waypoint never gets closer,
  // give up on it instead of running in place forever
  const wp0 = u.path[0], d0 = Math.hypot(wp0[0] - u.x, wp0[1] - u.z);
  if (u.wpRef !== wp0) { u.wpRef = wp0; u.wpBest = d0; u.noProg = 0; }
  else if (d0 < u.wpBest - 0.05) { u.wpBest = d0; u.noProg = 0; }
  else if ((u.noProg += dt) > 1) {
    u.noProg = 0; u.wpRef = null;
    // last waypoint: treat as arrived (keeps pathKey so the order completes); otherwise force a repath
    if (u.path.length === 1 || u.owner.gaia) u.path = [];
    else { u.path = null; u.pathKey = null; }
    return false;
  }
  let step = this.speedOf(u) * dt, moved = 0;
  const bl = this.blockedFor(u);
  let tx = u.x, tz = u.z;
  while (step > 1e-6 && u.path.length) {
    const wp = u.path[0];
    const dx = wp[0] - u.x, dz = wp[1] - u.z, d = Math.hypot(dx, dz);
    tx = wp[0]; tz = wp[1];
    if (d <= step) { u.x = wp[0]; u.z = wp[1]; step -= d; moved += d; u.path.shift(); }
    else {
      let nx = u.x + dx / d * step, nz = u.z + dz / d * step;
      if (bl[this.tileIdx(nx, nz)] && !bl[this.tileIdx(u.x, u.z)]) {
        // snagged on a corner: slide along whichever axis is still open
        if (!bl[this.tileIdx(nx, u.z)]) nz = u.z;
        else if (!bl[this.tileIdx(u.x, nz)]) nx = u.x;
        else { u.path = null; u.pathKey = null; break; }
      }
      moved += Math.hypot(nx - u.x, nz - u.z);
      u.x = nx; u.z = nz; step = 0;
    }
  }
  if (moved > 0) {
    this.faceTo(u, tx, tz, dt);
    const stride = u.def.rig === 'human' ? 0.5 : u.def.rig === 'elephant' || u.def.rig === 'elephantWild' ? 1.1 : 0.95;
    u.anim.dist += moved; u.anim.phase += moved * (Math.PI * 2 / stride);
    u.movedThis = moved;
  }
  return true;
};
// Move toward an entity until within range. Returns 'in' | 'moving' | 'wait' | 'fail'
G.approach = function (u, t, range, dt) {
  if (this.inRange(u, t, range)) { if (u.path) { u.path = null; u.pathKey = null; } u.fails = 0; return 'in'; }
  const ttx = Math.floor(t.x), ttz = Math.floor(t.z);
  const key = 'e' + t.id + ':' + ttx + ',' + ttz + ':' + range;
  const exhausted = !u.path || !u.path.length;
  if (u.pathKey !== key || exhausted) {
    const sameTarget = u.pathKey && u.pathKey.startsWith('e' + t.id + ':');
    if (sameTarget && !exhausted && this.time - u.pathT < 0.8) { this.followPath(u, dt); return 'moving'; }
    if (u.pathKey === key && exhausted) {
      u.fails = (u.fails || 0) + 1;
      if (u.fails > 3) { u.fails = 0; u.pathKey = null; return 'fail'; }
    }
    if (!this.pathToEntity(u, t, range, key)) return 'wait';
  }
  this.followPath(u, dt);
  return 'moving';
};

// ------------------------------------------------------------------ unit update
G.updateUnit = function (u, dt) {
  const A = u.anim, st = this.unitStats(u);
  u.cd -= dt;
  u.movedThis = 0;
  if (u.atkT < 9) u.atkT += dt;
  A.action = 'idle'; A.tool = null;
  if (u.def.cls.includes('priest') && u.faith < 1) u.faith = Math.min(1, u.faith + dt / 45 * st.rejuv);
  if (u.def.animal) this.animalThink(u, dt);
  const o = u.order;
  if (!o) this.idleThink(u, dt, st);
  else {
    switch (o.type) {
      case 'move': this.doMove(u, o, dt, st); break;
      case 'attack': this.doAttackOrder(u, o, dt, st); break;
      case 'gather': this.doGather(u, o, dt, st); break;
      case 'build': this.doBuild(u, o, dt); break;
      case 'repair': this.doRepair(u, o, dt); break;
      case 'convert': this.doConvert(u, o, dt, st); break;
      case 'heal': this.doHeal(u, o, dt, st); break;
      case 'board': this.doBoard(u, o, dt); break;
      case 'unload': this.doUnload(u, o, dt); break;
      case 'trade': this.doTrade(u, o, dt); break;
      case 'flee': this.doFlee(u, o, dt); break;
      default: u.order = null;
    }
  }
  // attack hit timing
  if (!u.atkHit) {
    const dur = this.attackAnimDur(u, st);
    if (u.atkT >= dur * this.hitFrac(u)) { u.atkHit = true; this.performAttack(u, u.atkTarget, st); }
  }
  if (u.atkT < this.attackAnimDur(u, st) && (A.action === 'idle' || A.action === 'attack')) { A.action = 'attack'; A.actT = Math.min(1, u.atkT / this.attackAnimDur(u, st)); }
  else if (A.action === 'work') A.actT = (A.actT + dt * (A.tool === 'forage' ? 1.2 : 1.4)) % 1;
  // movement blend
  this.collide(u);
  const moving = u.movedThis > 0;
  A.move += ((moving ? 1 : 0) - A.move) * Math.min(1, dt * 10);
  u.vx = moving ? (u.x - (u.px || u.x)) / dt : 0; u.vz = moving ? (u.z - (u.pz || u.z)) / dt : 0;
  u.px = u.x; u.pz = u.z;
  const gy = u.def.naval ? WATER_Y : this.groundY(u.x, u.z);
  u.y += (gy - u.y) * Math.min(1, dt * 12);
  A.carry = u.carry.amt > 0 && !u.def.naval ? u.carry.res : null;
  A.cargo = u.cargo ? u.cargo.length : 0;
};
G.attackAnimDur = function (u, st) {
  if (u.def.rig === 'catapult') return Math.min(st.rof * 0.9, 2.2);
  if (u.def.naval && u.def.proj === 'stone') return 2;
  return Math.min(st.rof * 0.9, u.def.proj ? 0.9 : 0.75);
};
G.hitFrac = function (u) {
  if (u.def.rig === 'catapult') return 0.12;
  if (u.def.gear && u.def.gear.startsWith('bow')) return 0.72;
  if (u.def.proj) return 0.5;
  return 0.58;
};
G.orderDone = function (u) {
  const o = u.order;
  u.order = o && o.resume ? o.resume : null;
  u.path = null; u.pathKey = null;
};
G.isMilitary = function (u) {
  const d = u.def;
  return !d.animal && d.atk > 0 && !d.cls.includes('villager');
};
G.canAttack = function (u, t) {
  if (!t || !t.alive) return false;
  if (t.kind === 'resource') return false;
  if (t.kind === 'unit' && t.inside) return false;
  if (t.owner === u.owner) return false;
  if (!t.owner.gaia && !u.owner.isEnemy(t.owner)) return false;
  // ships vs land and vice versa ok if in range; melee land can't hit ships far out
  return true;
};

G.idleThink = function (u, dt, st) {
  u.scanT -= dt;
  if (u.scanT > 0) return;
  u.scanT = 0.5 + Math.random() * 0.3;
  if (u.owner.gaia) return;
  if (u.def.cls.includes('priest')) {
    const t = this.findHealTarget(u, st.range + 3);
    if (t) u.order = { type: 'heal', target: t, auto: true };
    return;
  }
  if (!this.isMilitary(u)) return;
  const t = this.findEnemy(u, Math.max(st.los, st.range + 1));
  if (t) u.order = { type: 'attack', target: t, auto: true };
};
G.findEnemy = function (u, radius) {
  let best = null, bd = 1e9;
  const near = this.unitsNear(u.x, u.z, radius, _near);
  const naval = u.def.naval, st = this.unitStats(u);
  for (const t of near) {
    if (!t.alive || t.inside) continue;
    if (t.owner.gaia) { if (t.def.animal !== 'aggressive') continue; }
    else if (!u.owner.isEnemy(t.owner)) continue;
    if (!naval && t.def.naval && st.range < 2) continue;
    if (naval && !t.def.naval && st.range < 1) continue;
    let d = Math.hypot(t.x - u.x, t.z - u.z);
    if (t.def.cls.includes('villager')) d += 1.5; // prefer military
    if (d < bd) { bd = d; best = t; }
  }
  if (best) return best;
  if (u.def.cls.includes('priest')) return null;
  for (const b of this.buildings) {
    if (!u.owner.isEnemy(b.owner)) continue;
    if (b.def.wall && !this.inRange(u, b, st.range + 1)) continue;
    const d = rectDist(u.x, u.z, this.rect(b));
    if (d > radius) continue;
    if (naval && st.range < 1) continue;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
};
G.findHealTarget = function (u, radius) {
  const near = this.unitsNear(u.x, u.z, radius, _near);
  let best = null, bd = 1e9;
  for (const t of near) {
    if (t === u || !t.alive || t.def.naval || t.def.cls.includes('siege') || !t.owner.isAlly(u.owner)) continue;
    if (t.hp >= t.owner.stats(t.defId).hp) continue;
    const d = Math.hypot(t.x - u.x, t.z - u.z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
};

// ------------------------------------------------------------------ orders
G.doMove = function (u, o, dt, st) {
  if (o.attackMove) {
    u.scanT -= dt;
    if (u.scanT <= 0) {
      u.scanT = 0.5;
      const t = this.findEnemy(u, Math.max(st.los, st.range + 1));
      if (t) { u.order = { type: 'attack', target: t, auto: true, resume: o }; u.path = null; u.pathKey = null; return; }
    }
  }
  const key = 'p' + o.x.toFixed(2) + ',' + o.z.toFixed(2);
  if (u.pathKey !== key) { if (!this.pathToPoint(u, o.x, o.z, key)) return; }
  if (!u.path || !u.path.length) {
    if (u.pathKey === key) { this.orderDone(u); if (u.order === o) u.order = null; return; }
    return;
  }
  this.followPath(u, dt);
  if (!u.path || !u.path.length) { u.order = null; u.path = null; u.pathKey = null; }
};

G.doAttackOrder = function (u, o, dt, st) {
  const t = o.target;
  if (!this.canAttack(u, t) || st.atk <= 0) { this.orderDone(u); return; }
  if (o.auto && t.kind === 'unit' && !u.owner.gaia) {
    const d = Math.hypot(t.x - u.x, t.z - u.z);
    if (d > st.los * 2.5 + 4) { this.orderDone(u); return; }
  }
  const range = st.range;
  const inR = this.inRange(u, t, range);
  const tooClose = st.minRange > 0 && this.distTo(u, t) < st.minRange;
  if (inR && !tooClose) {
    this.faceTo(u, t.x, t.z, dt);
    if (u.cd <= 0 && u.atkT >= this.attackAnimDur(u, st)) { u.cd = st.rof; u.atkT = 0; u.atkHit = false; u.atkTarget = t; }
    u.anim.action = 'attack';
    u.path = null; u.pathKey = null;
  } else if (tooClose) {
    // back away
    const dx = u.x - t.x, dz = u.z - t.z, d = Math.hypot(dx, dz) || 1;
    const nx = u.x + dx / d * 1.5, nz = u.z + dz / d * 1.5;
    if (!this.pathToPoint(u, nx, nz, 'back')) return;
    this.followPath(u, dt);
  } else {
    if (u.atkT < this.attackAnimDur(u, st)) return; // finish swing
    const r = this.approach(u, t, range, dt);
    if (r === 'fail') this.orderDone(u);
  }
};

G.performAttack = function (u, t, st) {
  if (!t || !t.alive) return;
  if (st.range >= 1 || u.def.proj) {
    if (!this.inRange(u, t, st.range + 1.5)) return;
    this.spawnProjectile(u, t, st, u.def.proj || 'arrow');
    if (u.owner === this.human || this.isVisible(u.x, u.z)) this.emit('sound', u.def.proj === 'stone' ? 'catapult' : 'arrow');
  } else {
    if (!this.inRange(u, t, st.range + 0.6)) return;
    const dmg = this.calcDamage(this.snap(u, st, false), t);
    this.applyDamage(t, dmg, u);
    if (this.isVisible(t.x, t.z)) {
      this.fx.spark(t.x, (t.y || 0) + 0.5, t.z, 0xffe0a0, 3);
      if (t.kind === 'unit' && !t.def.cls.includes('siege') && !t.def.naval) this.fx.blood(t.x, (t.y || 0) + 0.45, t.z);
      this.emit('sound', 'hit');
    }
    if (st.splash > 0) this.splashDamage(u.owner, t.x, t.z, st.splash, this.snap(u, st, false), t, u);
    if (u.def.gear === 'fire' && this.isVisible(t.x, t.z)) for (let k = 0; k < 6; k++) this.fx.fire(t.x, (t.y || 0) + 0.3, t.z, 2);
  }
};
G.snap = function (u, st, ranged) {
  return { atk: st.atk, bonus: u.def.bonus, ranged, villager: u.def.cls && u.def.cls.includes('villager'), atkBuildings: st.atkBuildings, owner: u.owner, siege: u.def.cls && u.def.cls.includes('siege') };
};
G.calcDamage = function (s, t) {
  let atk = s.atk;
  if (t.kind === 'building' && s.villager) atk = Math.max(1, atk * s.atkBuildings / 3);
  if (s.bonus) {
    for (const k in s.bonus) {
      if (k === 'building') { if (t.kind === 'building') atk += s.bonus[k]; }
      else if (t.kind === 'unit' && t.def.cls.includes(k)) atk += s.bonus[k];
    }
  }
  if (t.kind === 'unit' && t.owner.gaia) return Math.max(1, Math.round(atk));
  const ts = t.kind === 'unit' ? t.owner.stats(t.defId) : t.owner.stats(t.type);
  const arm = s.ranged ? ts.parmor : ts.armor;
  return Math.max(1, Math.round(atk - arm));
};
G.splashDamage = function (owner, x, z, radius, snap, exclude, src) {
  const near = this.unitsNear(x, z, radius + 0.5, []);
  for (const v of near) {
    if (v === exclude || !v.alive || v.inside) continue;
    if (!owner.isEnemy(v.owner)) continue;
    if (Math.hypot(v.x - x, v.z - z) - v.r > radius) continue;
    this.applyDamage(v, this.calcDamage(snap, v), src);
  }
  if (snap.siege || radius >= 1) for (const b of this.buildings.slice()) {
    if (b === exclude || !owner.isEnemy(b.owner)) continue;
    if (rectDist(x, z, this.rect(b)) > radius) continue;
    this.applyDamage(b, this.calcDamage(snap, b), src);
  }
};
G.applyDamage = function (t, dmg, src) {
  if (!t.alive) return;
  t.hp -= dmg;
  if (t.kind === 'unit') {
    this.onAttacked(t, src);
    if (t.hp <= 0) this.killUnit(t, src);
  } else if (t.kind === 'building') {
    if (t.owner === this.human) this.alertAttack(t);
    if (t.hp <= 0) this.destroyBuilding(t, src);
  }
};
G.alertAttack = function (t) {
  if (this.time - this.lastAttackMsg > 15) {
    this.lastAttackMsg = this.time;
    this.msg('You are under attack!', '#ff7060');
    this.emit('sound', 'alarm');
  }
  this.attackPings.push({ x: t.x, z: t.z, t: this.time });
};
G.onAttacked = function (t, src) {
  if (!src || !src.alive) return;
  if (t.owner.gaia) {
    if (t.def.animal === 'flee') {
      const dx = t.x - src.x, dz = t.z - src.z, d = Math.hypot(dx, dz) || 1;
      t.order = { type: 'flee', x: t.x + dx / d * 6, z: t.z + dz / d * 6, t: 2.5 };
      t.path = null; t.pathKey = null;
    } else if (src.kind === 'unit' && (!t.order || t.order.type !== 'attack')) { t.order = { type: 'attack', target: src, auto: true }; t.home = t.home || { x: t.x, z: t.z }; }
    return;
  }
  if (t.owner === this.human) this.alertAttack(t);
  if (src.kind !== 'unit' && src.kind !== 'building') return;
  const busy = t.order && !(t.order.auto) && t.order.type !== 'move';
  if (src.kind === 'unit' && this.isMilitary(t) && (!t.order || t.order.auto || (t.order.type === 'move' && t.order.attackMove))) {
    if (!t.order || t.order.target !== src) { if (this.canAttack(t, src) && (!t.order || t.order.type !== 'attack')) { t.order = { type: 'attack', target: src, auto: true, resume: t.order && t.order.type === 'move' ? t.order : null }; t.path = null; t.pathKey = null; } }
  } else if (t.def.cls.includes('villager') && !t.order && src.kind === 'unit' && src.owner.gaia) {
    t.order = { type: 'attack', target: src, auto: true };
  }
  if (!busy && t.owner.ai) t.owner.ai.onAttacked(t, src);
  else if (t.owner.ai) t.owner.ai.onAttacked(t, src);
};

// ------------------------------------------------------------------ projectiles
let projId = 1;
G.spawnProjectile = function (src, t, st, kind, fromBuilding = false) {
  const sx = src.x, sz = src.z;
  const sy = (src.y || 0) + (fromBuilding ? (src.def.size > 1 ? 1.3 : 2.1) : src.def.naval ? 0.5 : src.def.rig === 'catapult' ? 0.9 : src.def.rig === 'elephant' ? 1.3 : 0.62);
  let tx = t.x, tz = t.z;
  const ty = (t.y || 0) + (t.kind === 'building' ? 0.6 : 0.35);
  if (t.kind === 'building') { tx += (Math.random() - 0.5) * t.size * 0.5; tz += (Math.random() - 0.5) * t.size * 0.5; }
  const speed = { arrow: 10, bolt: 13, stone: 6.5, pebble: 9, fire: 8 }[kind] || 10;
  let dist = Math.hypot(tx - sx, tz - sz);
  let dur = Math.max(0.12, dist / speed);
  if (t.kind === 'unit' && src.owner.flags.has('ballistics')) { tx += (t.vx || 0) * dur; tz += (t.vz || 0) * dur; }
  else if (t.kind === 'unit' && kind !== 'stone') { tx += (t.vx || 0) * dur * 0.3; tz += (t.vz || 0) * dur * 0.3; }
  dist = Math.hypot(tx - sx, tz - sz); dur = Math.max(0.12, dist / speed);
  const arc = { arrow: 0.13, bolt: 0.05, stone: 0.32, pebble: 0.15, fire: 0.1 }[kind] * dist;
  const tc = { arrow: [0.9, 0.85, 0.7], bolt: [0.8, 0.8, 0.8], stone: [1, 0.55, 0.2], pebble: [0.7, 0.7, 0.6], fire: [1, 0.5, 0.1] }[kind];
  const snap = fromBuilding ? { atk: st.atk, bonus: null, ranged: true, owner: src.owner, atkBuildings: 1 } : this.snap(src, st, true);
  this.projectiles.push({
    id: projId++, kind, owner: src.owner, src, target: t, sx, sy, sz, tx, ty, tz, t: 0, dur, arc,
    x: sx, y: sy, z: sz, vx: 0, vy: 0, vz: 0, snap, splash: st.splash || 0, trail: [], trailI: kind === 'stone' ? 0.5 : 0.65, tr: tc[0], tg: tc[1], tb: tc[2],
  });
};
G.updateProjectiles = function (dt) {
  const keep = [];
  for (const p of this.projectiles) {
    p.t += dt / p.dur;
    const t = Math.min(1, p.t);
    const nx = p.sx + (p.tx - p.sx) * t, nz = p.sz + (p.tz - p.sz) * t;
    const ny = p.sy + (p.ty - p.sy) * t + p.arc * 4 * t * (1 - t);
    p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; p.vz = (nz - p.z) / dt;
    if (p.vx === 0 && p.vz === 0) { p.vx = p.tx - p.sx; p.vz = p.tz - p.sz; }
    p.x = nx; p.y = ny; p.z = nz;
    p.trail.push(nx, ny, nz); if (p.trail.length > 30) p.trail.splice(0, 3);
    if (p.t >= 1) this.impact(p); else keep.push(p);
  }
  this.projectiles = keep;
};
G.impact = function (p) {
  const t = p.target;
  let hit = false;
  if (t && t.alive) {
    if (t.kind === 'unit' && !t.inside) hit = Math.hypot(t.x - p.x, t.z - p.z) <= t.r + 0.4;
    else if (t.kind === 'building') hit = rectDist(p.x, p.z, this.rect(t)) <= 0.4;
  }
  const vis = this.isVisible(p.x, p.z);
  if (hit) this.applyDamage(t, this.calcDamage(p.snap, t), p.src && p.src.alive ? p.src : null);
  if (p.splash > 0) this.splashDamage(p.owner, p.x, p.z, p.splash, p.snap, hit ? t : null, p.src && p.src.alive ? p.src : null);
  if (vis) {
    const onWater = this.waterT[this.tileIdx(p.x, p.z)] && !(t && t.kind === 'building' && hit);
    if (p.kind === 'stone') { this.fx.explosion(p.x, p.y, p.z, 0.8 + p.splash * 0.3); this.emit('sound', 'explode'); if (onWater) this.fx.splash(p.x, WATER_Y, p.z, 16); }
    else if (onWater && !hit) this.fx.splash(p.x, WATER_Y, p.z, 5);
    else if (hit) this.fx.spark(p.x, p.y, p.z, 0xffffff, 2);
    else this.fx.debris(p.x, this.groundY(p.x, p.z) + 0.05, p.z, 0.05, 0x7a6a50, 0, 1, 0, 0.6, { fade: 1 });
  }
};

// ------------------------------------------------------------------ gathering
G.gatherKind = function (u, t) {
  if (t.kind === 'building') return 'farm';
  if (t.kind === 'unit') return 'hunt';
  if (t.rtype === 'fish' && u.def.naval) return 'boat';
  return GK[t.rtype];
};
G.findResource = function (u, group, x, z, radius) {
  let best = null, bd = 1e9;
  const isWood = WOOD.includes(group);
  for (const r of this.resources) {
    if (!r.alive || r.amount <= 0) continue;
    if (isWood ? !WOOD.includes(r.rtype) : r.rtype !== group) continue;
    const d = Math.hypot(r.x - x, r.z - z);
    if (d > radius || d >= bd) continue;
    if (!this.reachable(u, r)) continue;
    bd = d; best = r;
  }
  return best;
};
G.reachable = function (u, e) {
  // check static connectivity of unit region with any neighbour tile of e
  const reg = u.def.naval ? this.regNav : this.regLand;
  const my = reg[this.tileIdx(u.x, u.z)];
  if (my < 0) return true;
  const r = e.kind === 'unit' ? [Math.floor(e.x), Math.floor(e.z), Math.floor(e.x) + 1, Math.floor(e.z) + 1] : this.rect(e);
  for (let z = r[1] - 1; z <= r[3]; z++) for (let x = r[0] - 1; x <= r[2]; x++) {
    if (!this.inb(x, z)) continue;
    if (reg[x + z * this.n] === my) return true;
  }
  return false;
};
G.findDrop = function (u, res, exclude = null) {
  let best = null, bd = 1e9;
  for (const b of this.buildings) {
    if (b.owner !== u.owner || !b.built || !b.def.drop.includes(res)) continue;
    if (exclude && exclude.has(b.id)) continue;
    if (u.def.naval ? !b.def.dock : b.def.dock) continue;
    const d = rectDist(u.x, u.z, this.rect(b));
    if (d < bd && this.reachable(u, b)) { bd = d; best = b; }
  }
  return best;
};
G.doGather = function (u, o, dt, st) {
  let t = o.target;
  const boat = u.def.naval;
  const cap = boat ? (u.defId === 'fishingShip' ? BOAT_CARRY + 5 : BOAT_CARRY) : CARRY;
  // hunting a live animal
  if (t.kind === 'unit') {
    if (!t.alive) {
      const c = this.resources.find(r => r.rtype === 'carcass' && r.alive && Math.hypot(r.x - t.x, r.z - t.z) < 1.5);
      if (c) { o.target = c; return; }
      this.orderDone(u); return;
    }
    const hr = 2.5;
    u.anim.tool = 'hunt';
    if (this.inRange(u, t, hr)) {
      this.faceTo(u, t.x, t.z, dt);
      u.anim.action = 'attack';
      if (u.cd <= 0) { u.cd = 1.5; u.atkT = 0; u.atkHit = true; this.spawnProjectile(u, t, { atk: Math.max(4, st.atk + 1), splash: 0 }, 'arrow'); }
    } else if (this.approach(u, t, hr, dt) === 'fail') this.orderDone(u);
    return;
  }
  const dead = !t.alive || (t.kind === 'building' && (!t.built || t.food <= 0)) || (t.kind === 'resource' && t.amount <= 0);
  if (dead) {
    const rep = t.kind === 'resource' ? this.findResource(u, t.rtype, t.x, t.z, 7) : null;
    if (rep) { o.target = rep; t = rep; }
    else if (u.carry.amt > 0) o.state = 'return';
    else { this.orderDone(u); return; }
  }
  const res = t.kind === 'building' ? 'food' : t.res;
  if (o.state !== 'return' && (u.carry.amt >= cap - 1e-6 || (u.carry.res && u.carry.res !== res && u.carry.amt > 0))) o.state = 'return';
  if (o.state === 'return') {
    if (u.carry.amt <= 0) { o.state = 'go'; return; }
    if (!o.drop || !o.drop.alive) o.drop = this.findDrop(u, u.carry.res, o.badDrops);
    if (!o.drop) {
      // every drop site is unreachable from here: give up so the villager can be reassigned
      if (o.badDrops && o.badDrops.size) { this.orderDone(u); return; }
      o.waitT = (o.waitT || 0) + dt; if (o.waitT > 3) { o.waitT = 0; } return;
    }
    const r = this.approach(u, o.drop, 0, dt);
    if (r === 'in') {
      u.owner.res[u.carry.res] += u.carry.amt; u.owner.score.gathered += u.carry.amt;
      u.carry.amt = 0; u.carry.res = null; o.state = 'go'; o.drop = null; o.badDrops = null;
      if (dead && !t.alive) this.orderDone(u);
    } else if (r === 'fail') { (o.badDrops = o.badDrops || new Set()).add(o.drop.id); o.drop = null; }
    return;
  }
  if (t.kind === 'building') {
    if (t.farmer && t.farmer !== u && t.farmer.alive && t.farmer.order && t.farmer.order.target === t) {
      const other = this.buildings.find(b => b.owner === u.owner && b.def.farm && b.built && (!b.farmer || !b.farmer.alive || !b.farmer.order || b.farmer.order.target !== b) && Math.hypot(b.x - u.x, b.z - u.z) < 15);
      if (other) { o.target = other; return; }
      this.orderDone(u); return;
    }
    t.farmer = u; u.farm = t;
  }
  const r = this.approach(u, t, 0, dt);
  if (r === 'in') {
    const gk = this.gatherKind(u, t);
    this.faceTo(u, t.x, t.z, dt);
    u.anim.action = 'work'; u.anim.tool = TOOL[gk];
    if (boat) u.anim.action = 'idle';
    if (t.kind === 'resource') u.lastRes = t;
    if (WOOD.includes(t.rtype)) this.fellTree(t, u);
    let rate = (GATHER[gk] || 0.4) * u.owner.gatherMul[res];
    if (u.defId === 'fishingShip') rate *= 1.4;
    if (u.owner.ai) rate *= u.owner.ai.gatherBonus;
    const avail = t.kind === 'building' ? t.food : t.amount;
    const amt = Math.min(rate * dt, avail, cap - u.carry.amt);
    u.carry.res = res; u.carry.amt += amt;
    if (t.kind === 'building') { t.food -= amt; if (t.food <= 0.01) { this.destroyBuilding(t, null, true); } }
    else { t.amount -= amt; if (t.amount <= 0.01) this.removeResource(t); }
    if (u.carry.amt >= cap - 1e-6) o.state = 'return';
  } else if (r === 'fail') {
    const rep = t.kind === 'resource' ? this.findResource(u, t.rtype, u.x, u.z, 10) : null;
    if (rep && rep !== t) o.target = rep; else this.orderDone(u);
  }
};

// ------------------------------------------------------------------ building / repair
G.doBuild = function (u, o, dt) {
  const t = o.target;
  if (!t.alive) { this.orderDone(u); return; }
  if (t.built) { this.afterBuild(u, t); return; }
  const r = this.approach(u, t, 0, dt);
  if (r === 'in') {
    this.faceTo(u, t.x, t.z, dt);
    u.anim.action = 'work'; u.anim.tool = 'build';
    const mult = (u.owner.flags.has('fastBuild') ? 1.33 : 1) * (u.owner.ai ? u.owner.ai.buildBonus : 1);
    const dp = dt * mult;
    const maxHp = t.owner.stats(t.type).hp;
    t.progress += dp;
    t.hp = Math.min(maxHp, t.hp + maxHp * dp / t.def.time);
    this.updateBuildingScale(t);
    if (t.progress >= t.def.time) { this.onBuildingComplete(t); this.afterBuild(u, t); }
  } else if (r === 'fail') this.orderDone(u);
};
G.afterBuild = function (u, b) {
  u.path = null; u.pathKey = null;
  if (b.def.farm && b.alive) { u.order = { type: 'gather', target: b, state: 'go' }; return; }
  const next = this.buildings.find(o => o.owner === u.owner && !o.built && o.alive && Math.hypot(o.x - u.x, o.z - u.z) < 12);
  if (next) { u.order = { type: 'build', target: next }; return; }
  if (b.def.drop && b.def.drop.length && !b.def.dock && b.type !== 'townCenter') {
    const groups = b.type === 'granary' ? ['bush'] : ['tree', 'gold', 'stone'];
    let best = null, bd = 1e9;
    for (const g of groups) { const r = this.findResource(u, g, b.x, b.z, 7); if (r) { const d = Math.hypot(r.x - b.x, r.z - b.z); if (d < bd) { bd = d; best = r; } } }
    if (best) { u.order = { type: 'gather', target: best, state: 'go' }; return; }
  }
  u.order = null;
};
G.doRepair = function (u, o, dt) {
  const t = o.target;
  if (!t.alive) { this.orderDone(u); return; }
  const maxHp = t.kind === 'building' ? t.owner.stats(t.type).hp : t.owner.stats(t.defId).hp;
  if (t.hp >= maxHp) { this.orderDone(u); return; }
  const r = this.approach(u, t, 0, dt);
  if (r === 'in') {
    this.faceTo(u, t.x, t.z, dt);
    u.anim.action = 'work'; u.anim.tool = 'build';
    const time = t.kind === 'building' ? t.def.time : t.def.time || 30;
    t.hp = Math.min(maxHp, t.hp + maxHp / time * 0.5 * dt);
  } else if (r === 'fail') this.orderDone(u);
};

// ------------------------------------------------------------------ priests
G.doConvert = function (u, o, dt, st) {
  const t = o.target;
  if (!t.alive || t.owner === u.owner || (t.kind === 'unit' && t.inside) || !this.convertible(u, t)) { this.orderDone(u); return; }
  const r = this.approach(u, t, st.range, dt);
  if (r === 'in') {
    this.faceTo(u, t.x, t.z, dt);
    if (u.faith < 1) return;
    u.anim.action = 'work'; u.anim.tool = null;
    o.t = (o.t || 0) + dt;
    if (Math.random() < 0.08 * st.convert * dt * 4) this.fx.sparkle(t.x, (t.y || 0) + 0.3, t.z, 0xffe070);
    if ((o.t > 2 && Math.random() < 0.28 * st.convert * dt) || o.t > 10) {
      this.convert(t, u.owner); u.faith = 0; this.orderDone(u);
      this.emit('sound', 'convert');
    }
  } else if (r === 'fail') this.orderDone(u);
};
G.convertible = function (u, t) {
  if (t.owner.gaia) return false;
  const mono = u.owner.flags.has('monotheism');
  if (t.kind === 'building') return mono && !['townCenter', 'wonder'].includes(t.type) && !t.def.wall && !t.def.farm;
  if (t.def.cls.includes('priest')) return mono;
  return true;
};
G.convert = function (t, owner) {
  const old = t.owner;
  if (t.kind === 'unit') {
    t.owner = owner; t.order = null; t.path = null; t.pathKey = null;
    if (t.cargo) for (const c of t.cargo) c.owner = owner;
    const st = owner.stats(t.defId); t.hp = Math.min(t.hp, st.hp);
  } else {
    t.owner = owner; t.queue.forEach(q => old.refund(q.cost)); t.queue = []; t.tier = -1;
    t.mesh.geometry = null; this.scene.remove(t.mesh); t.mesh = null; this.makeBuildingMesh(t);
  }
  if (this.isVisible(t.x, t.z)) for (let k = 0; k < 8; k++) this.fx.sparkle(t.x, (t.y || 0) + 0.2, t.z, 0xfff0a0);
  if (old === this.human) this.msg('One of your units has been converted!', '#ff9a70');
  this.emit('converted', t);
  this.updatePop();
};
G.doHeal = function (u, o, dt, st) {
  const t = o.target;
  if (!t.alive || !t.owner.isAlly(u.owner) || t.inside) { this.orderDone(u); return; }
  const maxHp = t.owner.stats(t.defId).hp;
  if (t.hp >= maxHp) { this.orderDone(u); return; }
  const r = this.approach(u, t, st.range, dt);
  if (r === 'in') {
    this.faceTo(u, t.x, t.z, dt);
    u.anim.action = 'work';
    t.hp = Math.min(maxHp, t.hp + 1.2 * st.heal * dt);
    if (Math.random() < dt * 3) this.fx.sparkle(t.x, (t.y || 0) + 0.3, t.z, 0x80ff90);
  } else if (r === 'fail') this.orderDone(u);
};

// ------------------------------------------------------------------ transport
G.doBoard = function (u, o, dt) {
  const t = o.target;
  if (!t.alive || !t.cargo || t.owner !== u.owner) { this.orderDone(u); return; }
  const cap = t.owner.stats(t.defId).capacity;
  if (t.cargo.length >= cap) { this.orderDone(u); return; }
  const r = this.approach(u, t, 1.1, dt);
  if (r === 'in') {
    u.inside = t; t.cargo.push(u); u.order = null; u.path = null; u.pathKey = null;
    this.emit('boarded', u);
  } else if (r === 'fail') this.orderDone(u);
};
G.findShore = function (x, z, region) {
  // water tile adjacent to land, nearest (x,z), in nav region
  const n = this.n; let best = null, bd = 1e9;
  const R = 14, cx = Math.floor(x), cz = Math.floor(z);
  for (let zz = cz - R; zz <= cz + R; zz++) for (let xx = cx - R; xx <= cx + R; xx++) {
    if (!this.inb(xx, zz)) continue;
    const i = xx + zz * n;
    if (this.blockNav[i]) continue;
    if (region !== undefined && this.regNav[i] !== region) continue;
    let land = false;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xa = xx + a, zb = zz + b; if (this.inb(xa, zb) && !this.blockLand[xa + zb * n]) land = true; }
    if (!land) continue;
    const d = Math.hypot(xx + 0.5 - x, zz + 0.5 - z);
    if (d < bd) { bd = d; best = [xx + 0.5, zz + 0.5]; }
  }
  return best;
};
G.doUnload = function (u, o, dt) {
  if (!o.shore) {
    o.shore = this.findShore(o.x, o.z, this.regNav[this.tileIdx(u.x, u.z)]);
    if (!o.shore) { this.orderDone(u); return; }
  }
  const key = 'u' + o.shore[0] + ',' + o.shore[1];
  if (u.pathKey !== key) { if (!this.pathToPoint(u, o.shore[0], o.shore[1], key)) return; }
  if (u.path && u.path.length) { this.followPath(u, dt); return; }
  if (Math.hypot(u.x - o.shore[0], u.z - o.shore[1]) > 2) { u.pathKey = null; o.tries = (o.tries || 0) + 1; if (o.tries > 3) this.orderDone(u); return; }
  this.unloadAll(u, o.x, o.z);
  this.orderDone(u);
};
G.unloadAll = function (t, tx, tz) {
  const n = this.n;
  for (const c of t.cargo) {
    const spot = this.nearestFree(Math.floor(t.x), Math.floor(t.z), this.blockLand, 4);
    if (!spot) continue;
    c.inside = null;
    c.x = spot[0] + 0.3 + Math.random() * 0.4; c.z = spot[1] + 0.3 + Math.random() * 0.4; c.y = this.groundY(c.x, c.z);
    c.order = (tx !== undefined && this.landT[this.tileIdx(tx, tz)]) ? { type: 'move', x: tx + (Math.random() - 0.5) * 2, z: tz + (Math.random() - 0.5) * 2, attackMove: !!t.unloadAttack } : null;
    c.path = null; c.pathKey = null;
  }
  t.cargo = t.cargo.filter(c => c.inside);
};

// ------------------------------------------------------------------ trade / flee
G.doTrade = function (u, o, dt) {
  const t = o.target;
  if (!t.alive) { this.orderDone(u); return; }
  if (o.state !== 'back') {
    const r = this.approach(u, t, 0.5, dt);
    if (r === 'in') {
      const home = this.findDrop(u, 'food');
      const dist = home ? Math.hypot(home.x - t.x, home.z - t.z) : 20;
      u.carry = { res: 'gold', amt: Math.round(Math.min(80, 5 + dist * 0.55) * (u.defId === 'merchantShip' ? 1.3 : 1)) };
      o.state = 'back';
    } else if (r === 'fail') this.orderDone(u);
  } else {
    const home = this.findDrop(u, 'food');
    if (!home) { this.orderDone(u); return; }
    const r = this.approach(u, home, 0.5, dt);
    if (r === 'in') { u.owner.res.gold += u.carry.amt; u.owner.score.gathered += u.carry.amt; u.carry = { res: null, amt: 0 }; o.state = 'go'; }
    else if (r === 'fail') this.orderDone(u);
  }
};
G.doFlee = function (u, o, dt) {
  o.t -= dt;
  const key = 'f' + o.x.toFixed(1) + o.z.toFixed(1);
  if (u.pathKey !== key) this.pathToPoint(u, o.x, o.z, key);
  this.followPath(u, dt);
  if (o.t <= 0 || !u.path || !u.path.length) { u.order = null; u.path = null; u.pathKey = null; }
};

// ------------------------------------------------------------------ animals
G.animalThink = function (u, dt) {
  u.scanT -= dt;
  if (u.scanT > 0) return;
  u.scanT = 0.8 + Math.random() * 0.4;
  if (!u.home) u.home = { x: u.x, z: u.z };
  const kind = u.def.animal;
  if (u.order && u.order.type === 'attack') {
    const t = u.order.target;
    if (!t.alive || Math.hypot(u.x - u.home.x, u.z - u.home.z) > 10) { u.order = { type: 'move', x: u.home.x, z: u.home.z }; u.path = null; u.pathKey = null; }
    return;
  }
  if (kind === 'aggressive' && !u.order) {
    const near = this.unitsNear(u.x, u.z, u.def.los - 1, _near);
    for (const t of near) if (!t.owner.gaia && !t.inside && !t.def.naval) { u.order = { type: 'attack', target: t, auto: true }; return; }
  }
  if (kind === 'flee' && !u.order) {
    const near = this.unitsNear(u.x, u.z, 3, _near);
    for (const t of near) if (!t.owner.gaia && !t.inside) { const dx = u.x - t.x, dz = u.z - t.z, d = Math.hypot(dx, dz) || 1; u.order = { type: 'flee', x: u.x + dx / d * 4, z: u.z + dz / d * 4, t: 2 }; return; }
  }
  if (!u.order && Math.random() < 0.08) {
    const a = Math.random() * Math.PI * 2;
    u.order = { type: 'move', x: u.home.x + Math.cos(a) * 2.5, z: u.home.z + Math.sin(a) * 2.5 };
  }
};

// ------------------------------------------------------------------ separation & collision
// Push a unit's body out of any blocked tile (buildings, trees, mines, shore) it overlaps.
// The body is a circle at the centre plus small nose/tail circles along the heading for long units.
G.collidePoint = function (u, bl, ox, oz, r) {
  const n = this.n, px = u.x + ox, pz = u.z + oz;
  const x0 = Math.floor(px - r), x1 = Math.floor(px + r), z0 = Math.floor(pz - r), z1 = Math.floor(pz + r);
  for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) {
    if (tx < 0 || tz < 0 || tx >= n || tz >= n || !bl[tx + tz * n]) continue;
    const qx = u.x + ox, qz = u.z + oz;
    const cx = Math.max(tx, Math.min(qx, tx + 1)), cz = Math.max(tz, Math.min(qz, tz + 1));
    const dx = qx - cx, dz = qz - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d < 1e-5) {
      if (ox === 0 && oz === 0) continue; // centre inside a blocked tile is handled by the unstick pass
      // nose/tail buried in a tile: push straight back along the body axis
      const l = Math.hypot(ox, oz); u.x -= ox / l * 0.05; u.z -= oz / l * 0.05; continue;
    }
    const k = (r - d) / d;
    u.x += dx * k; u.z += dz * k;
  }
};
G.collide = function (u) {
  const bl = this.blockedFor(u), n = this.n, r = this.bodyR(u);
  this.collidePoint(u, bl, 0, 0, r);
  const len = BODY_LEN[u.def.rig];
  // nose/tail correction only while stationary: on the move the nose rides along the (clear) path line,
  // and pushing it then would fight the path follower and jam long units at corners
  if (len && (!u.path || !u.path.length)) {
    const fx = Math.sin(u.angle), fz = Math.cos(u.angle);
    this.collidePoint(u, bl, fx * len[0], fz * len[0], 0.12);
    this.collidePoint(u, bl, -fx * len[1], -fz * len[1], 0.12);
    this.collidePoint(u, bl, 0, 0, r);
  }
  u.x = Math.max(r, Math.min(n - r, u.x)); u.z = Math.max(r, Math.min(n - r, u.z));
};
G.separate = function (dt) {
  const near = [];
  for (const u of this.units) {
    if (u.inside) continue;
    const busy = u.movedThis > 0;
    this.unitsNear(u.x, u.z, 0.9, near);
    let px = 0, pz = 0;
    for (const v of near) {
      if (v === u || v.def.naval !== u.def.naval) continue;
      const dx = u.x - v.x, dz = u.z - v.z, d = Math.hypot(dx, dz);
      const min = (u.r + v.r) * 0.85;
      if (d >= min) continue;
      if (d < 1e-4) { px += (Math.random() - 0.5) * 0.1; pz += (Math.random() - 0.5) * 0.1; continue; }
      const f = (min - d) / min;
      px += dx / d * f; pz += dz / d * f;
    }
    if (px === 0 && pz === 0) continue;
    const k = (busy ? 0.6 : 1.8) * dt;
    const nx = u.x + px * k, nz = u.z + pz * k;
    const bl = this.blockedFor(u);
    if (!bl[this.tileIdx(nx, nz)]) { u.x = nx; u.z = nz; this.collide(u); }
  }
  // unstick units standing in blocked tiles
  for (const u of this.units) {
    if (u.inside) continue;
    const bl = this.blockedFor(u);
    const i = this.tileIdx(u.x, u.z);
    if (i >= 0 && i < bl.length && bl[i]) { u.stuck += dt; if (u.stuck > 0.3) { this.nudgeOut(u); u.stuck = 0; } } else u.stuck = 0;
  }
};

// ------------------------------------------------------------------ buildings
G.updateBuilding = function (b, dt) {
  if (!b.built) return;
  const p = b.owner;
  if (b.def.tower || b.type === 'townCenter' && false) {
    const st = p.stats(b.type);
    b.cd -= dt; b.scanT -= dt;
    if (b.target && (!b.target.alive || b.target.inside || rectDist(b.target.x, b.target.z, this.rect(b)) > st.range + 0.5)) b.target = null;
    if (!b.target && b.scanT <= 0) {
      b.scanT = 0.5;
      const near = this.unitsNear(b.x, b.z, st.range + 1, _near);
      let bd = 1e9;
      for (const t of near) {
        if (t.inside || !p.isEnemy(t.owner)) continue;
        const d = rectDist(t.x, t.z, this.rect(b));
        if (d <= st.range && d < bd) { bd = d; b.target = t; }
      }
    }
    if (b.target && b.cd <= 0) {
      b.cd = st.rof;
      this.spawnProjectile(b, b.target, st, b.def.bolt ? 'bolt' : 'arrow', true);
    }
  }
  const q = b.queue[0];
  if (!q) return;
  if (q.kind === 'unit') {
    if (!q.started) {
      const pop = p.stats(q.unitId).pop;
      if (p.pop + pop > p.popCap) {
        if (!q.blocked && p === this.human) this.msg(p.popCap >= this.popLimit ? 'Population limit reached.' : 'You need to build more houses.', '#ffb060');
        q.blocked = true; return;
      }
      q.started = true; q.blocked = false; p.pop += pop;
    }
    q.t += dt * (p.ai ? p.ai.trainBonus : 1);
    if (q.t >= q.total) {
      b.queue.shift();
      this.spawnFromBuilding(b, q.unitId);
      this.updatePop();
    }
  } else {
    q.t += dt * (p.ai ? p.ai.trainBonus : 1);
    if (q.t >= q.total) { b.queue.shift(); this.applyTech(p, q.id); }
  }
};
G.spawnFromBuilding = function (b, unitId) {
  const def = UNITS[unitId];
  const bl = def.naval ? this.blockNav : this.blockLand;
  const rx = b.rally ? b.rally.x : b.x + b.size, rz = b.rally ? b.rally.z : b.z + b.size;
  let best = null, bd = 1e9;
  for (let ring = 0; ring < 4 && !best; ring++) {
    for (let z = b.tz - 1 - ring; z <= b.tz + b.size + ring; z++) for (let x = b.tx - 1 - ring; x <= b.tx + b.size + ring; x++) {
      if (!this.inb(x, z) || bl[x + z * this.n]) continue;
      if (x >= b.tx && x < b.tx + b.size && z >= b.tz && z < b.tz + b.size) continue;
      const d = Math.hypot(x + 0.5 - rx, z + 0.5 - rz);
      if (d < bd) { bd = d; best = [x, z]; }
    }
  }
  if (!best) { b.owner.refund(UNITS[unitId].cost); return null; }
  const u = this.spawnUnit(b.owner, unitId, best[0] + 0.5, best[1] + 0.5);
  u.angle = Math.atan2(rx - u.x, rz - u.z);
  if (b.rally) {
    const t = b.rally.target;
    if (t && t.alive && def.cls.includes('villager') && (t.kind === 'resource' || (t.kind === 'building' && t.def.farm))) u.order = { type: 'gather', target: t, state: 'go' };
    else if (t && t.alive && def.cls.includes('fishing') && t.kind === 'resource' && t.rtype === 'fish') u.order = { type: 'gather', target: t, state: 'go' };
    else u.order = { type: 'move', x: b.rally.x, z: b.rally.z };
  }
  if (b.owner === this.human) this.emit('sound', 'trained');
  if (b.owner.ai) b.owner.ai.onUnitTrained(u, b);
  return u;
};
G.applyTech = function (p, id) {
  const t = TECHS[id];
  const oldHp = {};
  for (const u of this.units) if (u.owner === p) oldHp[u.defId] = p.stats(u.defId).hp;
  for (const b of this.buildings) if (b.owner === p) oldHp[b.type] = p.stats(b.type).hp;
  p.techs.add(id); p.researching.delete(id); p.statCache = {}; p.score.techs++;
  for (const e of t.effects) {
    if (e.age) {
      p.age = e.age;
      for (const b of this.buildings) if (b.owner === p) this.makeBuildingMesh(b);
      this.emit('msg', { text: `${p.name} advanced to the ${['', 'Stone', 'Tool', 'Bronze', 'Iron'][e.age]} Age.`, color: '#ffd24a' });
      if (p === this.human) this.emit('sound', 'age');
      this.emit('age', p);
    }
    if (e.line) {
      p.lines[e.line] = Math.max(p.lines[e.line], e.level);
      const nid = p.lineUnit(e.line);
      for (const u of this.units) if (u.owner === p && LINE_OF[u.defId] && LINE_OF[u.defId].line === e.line && u.defId !== nid) this.setUnitDef(u, nid);
      for (const b of this.buildings) if (b.owner === p && LINE_OF[b.type] && LINE_OF[b.type].line === e.line && b.type !== nid) this.setBuildingType(b, nid);
    }
    if (e.enableLine) p.enabledLines.add(e.enableLine);
    if (e.flag) p.flags.add(e.flag);
  }
  p.recomputeGather();
  for (const u of this.units) if (u.owner === p && oldHp[u.defId]) { const nh = p.stats(u.defId).hp; if (nh !== oldHp[u.defId]) u.hp = Math.max(1, u.hp * nh / oldHp[u.defId]); }
  for (const b of this.buildings) if (b.owner === p && oldHp[b.type]) { const nh = p.stats(b.type).hp; if (nh !== oldHp[b.type]) b.hp = Math.max(1, b.hp * nh / oldHp[b.type]); }
  if (p === this.human && !t.effects.some(e => e.age)) { this.msg(`${t.name} researched.`, '#bfe8a0'); this.emit('sound', 'research'); }
  this.emit('tech', { p, id });
};

// ------------------------------------------------------------------ victory
G.checkVictory = function () {
  if (this.over || this.ended) return;
  for (const p of this.players) {
    if (p.gaia || !p.alive) continue;
    const has = this.units.some(u => u.owner === p) || this.buildings.some(b => b.owner === p && !b.def.wall);
    if (!has) {
      p.alive = false;
      this.emit('msg', { text: `${p.name} has been defeated.`, color: '#ff8a6a' });
      for (const b of this.buildings.slice()) if (b.owner === p) this.destroyBuilding(b, null);
    }
    if (p.wonderTimer !== null && p.alive) {
      const w = this.buildings.find(b => b.owner === p && b.def.wonder && b.built);
      if (!w) p.wonderTimer = null;
      else { p.wonderTimer -= 0.5 * 1; if (p.wonderTimer <= 0) { this.endGame(p); return; } }
    }
  }
  const alive = this.players.filter(p => !p.gaia && p.alive);
  if (!this.human.alive) { this.endGame(null); return; }
  const first = alive[0];
  if (alive.every(p => p === first || (first.team !== 0 && p.team === first.team))) this.endGame(first);
};
G.endGame = function (winner) {
  this.over = true;
  const won = winner && (winner === this.human || winner.isAlly(this.human)) && this.human.alive;
  this.emit('gameover', { won, winner });
};
