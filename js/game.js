// Game core: world setup, entity bookkeeping, occupancy, visibility, rendering of entities.
import * as THREE from 'three';
import { UNITS, BUILDINGS, TECHS, LINE_OF, RESOURCE_TYPES, START_RES, MAP_SIZES, AGES } from './data.js';
import { generateMap, buildTerrainMesh, buildWaterMesh, TER, STEP, WATER_Y, SHALLOW_Y } from './map.js';
import { PathFinder } from './path.js';
import { buildingGeometry, farmCrops, treeGeometry, resourceGeometry } from './models.js';
import { materials, fogUniforms, BoxBatch } from './voxel.js';
import { drawUnit, unitRadius } from './rigs.js';
import { FX } from './fx.js';
import { Player } from './player.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _v4 = new THREE.Vector4();
const YAXIS = new THREE.Vector3(0, 1, 0);

class InstPool {
  constructor(scene, geo, cap) {
    this.mesh = new THREE.InstancedMesh(geo, materials.static, Math.max(1, cap));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.free = []; this.used = 0; this.cap = Math.max(1, cap);
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < this.cap; i++) this.mesh.setMatrixAt(i, _m);
    this.mesh.count = this.cap;
    scene.add(this.mesh);
  }
  add(x, y, z, rot = 0, scale = 1) {
    let i = this.free.length ? this.free.pop() : (this.used < this.cap ? this.used++ : -1);
    if (i < 0) return -1;
    _q.setFromAxisAngle(YAXIS, rot); _p.set(x, y, z); _s.set(scale, scale, scale);
    _m.compose(_p, _q, _s);
    this.mesh.setMatrixAt(i, _m); this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
    return i;
  }
  remove(i) {
    if (i < 0) return;
    _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); this.mesh.instanceMatrix.needsUpdate = true;
    this.free.push(i);
  }
}

export class Game {
  constructor(opts, ctx) {
    this.opts = opts;
    this.scene = ctx.scene;
    this.onEvent = ctx.onEvent || (() => {});
    this.time = 0;
    this.nextId = 1;
    this.entities = new Map();
    this.units = []; this.buildings = []; this.resources = [];
    this.projectiles = [];
    this.paused = false;
    this.speed = opts.speed || 1;
    this.popLimit = opts.popLimit || 200;
    this.over = false;

    const n = MAP_SIZES[opts.mapSize].n;
    this.seed = opts.seed || Math.floor(Math.random() * 1e9);
    const gen = generateMap({ n, seed: this.seed, type: opts.mapType, players: opts.players });
    this.map = { n, ter: gen.ter, hgt: gen.hgt };
    this.n = n;
    const N2 = n * n;
    this.occ = new Int32Array(N2);
    this.landT = new Uint8Array(N2); this.waterT = new Uint8Array(N2);
    for (let i = 0; i < N2; i++) {
      const t = gen.ter[i];
      this.landT[i] = t !== TER.WATER ? 1 : 0;
      this.waterT[i] = t === TER.WATER ? 1 : 0;
    }
    this.blockLand = new Uint8Array(N2); this.blockNav = new Uint8Array(N2);
    for (let i = 0; i < N2; i++) { this.blockLand[i] = this.landT[i] ? 0 : 1; this.blockNav[i] = this.waterT[i] ? 0 : 1; }
    this.isBlockedLand = (i) => this.blockLand[i] === 1;
    this.isBlockedNav = (i) => this.blockNav[i] === 1;
    this.pf = new PathFinder(n);
    this.pathBudget = 0;
    this.computeRegions();

    // players
    this.players = [new Player(this, 0, { name: 'Gaia', civ: 'greek', color: 6, gaia: true })];
    opts.players.forEach((pc, i) => this.players.push(new Player(this, i + 1, pc)));
    this.human = this.players.find(p => p.human) || this.players[1];

    // visibility
    this.vis = new Uint8Array(N2); this.explored = new Uint8Array(N2);
    this.fogData = new Uint8Array(N2 * 4);
    this.fogTex = new THREE.DataTexture(this.fogData, n, n, THREE.RGBAFormat);
    this.fogTex.magFilter = THREE.LinearFilter; this.fogTex.minFilter = THREE.LinearFilter;
    this.fogTex.needsUpdate = true;
    fogUniforms.uFogTex.value = this.fogTex;
    fogUniforms.uMapSize.value = n;
    fogUniforms.uFogOn.value = opts.reveal ? 0 : 1;
    this.visT = 0;

    // scene objects
    this.terrain = buildTerrainMesh(this.map); this.scene.add(this.terrain);
    this.water = buildWaterMesh(this.map); this.scene.add(this.water);
    this.unitBatch = new BoxBatch(60000, materials.dynamic, { shadows: true });
    this.scene.add(this.unitBatch.mesh);
    this.captureBatch = new BoxBatch(1, materials.dynamic); this.captureBatch.capacity = 0;
    this.fx = new FX(this.scene, (x, z) => this.groundY(x, z, true));
    this.falling = [];

    // resource instance pools
    const counts = {};
    for (const r of gen.resources) counts[r.type] = (counts[r.type] || 0) + 1;
    this.pools = {};
    const treeTotal = (counts.tree || 0) + (counts.pine || 0) + (counts.palm || 0);
    const mk = (k, geo, cap) => { this.pools[k] = new InstPool(this.scene, geo, cap); };
    mk('tree0', treeGeometry('tree', 0), counts.tree || 1); mk('tree1', treeGeometry('tree', 2), counts.tree || 1);
    mk('pine', treeGeometry('pine', 0), counts.pine || 1); mk('palm', treeGeometry('palm', 0), counts.palm || 1);
    mk('log', treeGeometry('log'), treeTotal + 10);
    for (const k of ['bush', 'gold', 'stone', 'fish']) mk(k, resourceGeometry(k), (counts[k] || 0) + 4);
    mk('carcass', resourceGeometry('carcass'), 300);

    for (const r of gen.resources) this.addResource(r.type, r.x, r.z);
    for (const a of gen.animals) this.spawnUnit(this.players[0], a.type, a.x, a.z);

    // starting setup
    const sr = START_RES[opts.startRes] || START_RES.low;
    this.players.slice(1).forEach((p, k) => {
      const s = gen.starts[k];
      p.res = { food: sr.food, wood: sr.wood, gold: sr.gold, stone: sr.stone };
      p.age = opts.startAge || 1;
      p.start = { x: s.x + 0.5, z: s.z + 0.5 };
      const tc = this.addBuilding(p, 'townCenter', s.x - 1, s.z - 1, true);
      const vill = opts.startRes === 'deathmatch' ? 5 : 3;
      for (let v = 0; v < vill; v++) {
        const a = (v / vill) * Math.PI * 2 + 0.4;
        this.spawnUnit(p, 'villager', s.x + 0.5 + Math.cos(a) * 2.6, s.z + 0.5 + Math.sin(a) * 2.6);
      }
      if (p.age >= 2) this.spawnUnit(p, 'scout', s.x + 0.5 + 3, s.z + 0.5 + 3);
      if (opts.startRes === 'deathmatch') {
        // deathmatch: a house to start with some room
        this.addBuilding(p, 'house', s.x + 3, s.z - 1, true);
      }
    });
    this.updatePop();
    this.ais = [];
    this.lastAttackMsg = -100;
    this.attackPings = [];
    this.updateVisibility(true);
    this.cells = null;
  }

  // ------------------------------------------------------------------ regions (static connectivity)
  computeRegions() {
    const n = this.n, N2 = n * n;
    this.regLand = new Int32Array(N2).fill(-1); this.regNav = new Int32Array(N2).fill(-1);
    const flood = (arr, ok) => {
      let id = 0; const q = new Int32Array(N2);
      for (let s = 0; s < N2; s++) {
        if (arr[s] !== -1 || !ok(s)) continue;
        let h = 0, t = 0; q[t++] = s; arr[s] = id;
        while (h < t) {
          const i = q[h++], x = i % n, z = (i - x) / n;
          if (x > 0 && arr[i - 1] === -1 && ok(i - 1)) { arr[i - 1] = id; q[t++] = i - 1; }
          if (x < n - 1 && arr[i + 1] === -1 && ok(i + 1)) { arr[i + 1] = id; q[t++] = i + 1; }
          if (z > 0 && arr[i - n] === -1 && ok(i - n)) { arr[i - n] = id; q[t++] = i - n; }
          if (z < n - 1 && arr[i + n] === -1 && ok(i + n)) { arr[i + n] = id; q[t++] = i + n; }
        }
        id++;
      }
    };
    flood(this.regLand, (i) => this.landT[i] === 1);
    flood(this.regNav, (i) => this.waterT[i] === 1);
  }

  // ------------------------------------------------------------------ helpers
  tileIdx(x, z) { return Math.floor(x) + Math.floor(z) * this.n; }
  inb(tx, tz) { return tx >= 0 && tz >= 0 && tx < this.n && tz < this.n; }
  groundY(x, z, forParticles = false) {
    const tx = Math.floor(x), tz = Math.floor(z);
    if (!this.inb(tx, tz)) return -1;
    const i = tx + tz * this.n, t = this.map.ter[i];
    if (t === TER.WATER) return WATER_Y;
    if (t === TER.SHALLOW) return forParticles ? WATER_Y : SHALLOW_Y + 0.06;
    return this.map.hgt[i] * STEP;
  }
  refreshTile(i) {
    const e = this.occ[i] ? this.entities.get(this.occ[i]) : null;
    let blocks = false, blocksNav = false;
    if (e) {
      if (e.kind === 'building') { blocks = !e.def.walkable; blocksNav = true; }
      else if (e.kind === 'resource') { blocks = !RESOURCE_TYPES[e.rtype].water && e.rtype !== 'carcass'; blocksNav = false; }
    }
    this.blockLand[i] = (!this.landT[i] || blocks) ? 1 : 0;
    this.blockNav[i] = (!this.waterT[i] || blocksNav) ? 1 : 0;
  }
  rect(e) {
    if (e.kind === 'building') return [e.tx, e.tz, e.tx + e.size, e.tz + e.size];
    if (e.kind === 'resource') return [e.tx, e.tz, e.tx + 1, e.tz + 1];
    return null;
  }
  emit(type, data) { this.onEvent(type, data); }
  msg(text, color = '#ffe9a8', player = this.human) { if (player === this.human) this.emit('msg', { text, color }); }

  // ------------------------------------------------------------------ resources
  addResource(type, tx, tz, amount) {
    const rt = RESOURCE_TYPES[type];
    const r = { id: this.nextId++, kind: 'resource', rtype: type, res: rt.res, tx, tz, x: tx + 0.5, z: tz + 0.5, amount: amount !== undefined ? amount : rt.amount, max: rt.amount, alive: true };
    r.y = type === 'fish' ? WATER_Y : this.groundY(r.x, r.z);
    r.rot = Math.floor(Math.random() * 4) * Math.PI / 2;
    r.pool = type === 'tree' ? (Math.random() < 0.5 ? 'tree0' : 'tree1') : type;
    r.scale = (type === 'tree' || type === 'pine' || type === 'palm') ? 0.85 + Math.random() * 0.3 : 1;
    r.inst = this.pools[r.pool].add(r.x, r.y, r.z, r.rot, r.scale);
    this.entities.set(r.id, r); this.resources.push(r);
    const i = tx + tz * this.n;
    if (type !== 'carcass') { this.occ[i] = r.id; this.refreshTile(i); }
    return r;
  }
  // Start a tree falling away from the woodcutter; it becomes a log when it lands.
  fellTree(r, by) {
    if (r.felled || !['tree', 'pine', 'palm'].includes(r.rtype)) return;
    r.felled = true;
    const geo = this.pools[r.pool].mesh.geometry;
    this.pools[r.pool].remove(r.inst); r.inst = -1;
    let dx = by ? r.x - by.x : 1, dz = by ? r.z - by.z : 0;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const logRot = Math.atan2(-dz, dx);
    if (!this.isVisible(r.x, r.z)) { r.pool = 'log'; r.inst = this.pools.log.add(r.x, r.y, r.z, logRot, 1); return; }
    const mesh = new THREE.Mesh(geo, materials.static);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.set(r.x, r.y, r.z); mesh.scale.setScalar(r.scale);
    mesh.quaternion.setFromAxisAngle(YAXIS, r.rot);
    this.scene.add(mesh);
    r.pool = null;
    this.falling.push({ r, mesh, t: 0, dx, dz, logRot, landed: false, axis: new THREE.Vector3(dz, 0, -dx) });
    this.emit('sound', 'treefall');
  }
  updateFalling(dt) {
    const T = 1.15, LEAN = Math.PI / 2 * 0.93;
    const qy = new THREE.Quaternion(), qf = new THREE.Quaternion();
    this.falling = this.falling.filter(f => {
      f.t += dt;
      let ang;
      if (f.t < T) ang = LEAN * Math.pow(f.t / T, 2.4);
      else {
        if (!f.landed) {
          f.landed = true;
          const h = 1.1 * f.r.scale, tx = f.r.x + f.dx * h, tz = f.r.z + f.dz * h, gy = this.groundY(tx, tz);
          const leaf = f.r.rtype === 'palm' ? [0x3f8a32, 0x2d6a26] : f.r.rtype === 'pine' ? [0x2a6a34, 0x2f7438] : [0x3c8a2e, 0x46962f];
          for (let k = 0; k < 18; k++) this.fx.debris(tx + (Math.random() - 0.5) * 0.5, gy + 0.25, tz + (Math.random() - 0.5) * 0.5, 0.05 + Math.random() * 0.05, leaf[k % 2],
            (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2, 1.5 + Math.random(), { fade: 1 });
          for (let k = 0; k < 6; k++) this.fx.debris(tx + (Math.random() - 0.5) * 0.6, gy + 0.1, tz + (Math.random() - 0.5) * 0.6, 0.07 + Math.random() * 0.06, 0xb8a888,
            (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.8, 1 + Math.random(), { grav: -0.1, drag: 1.5, grow: 0.12, fade: 1, spin: 1 });
        }
        const b = f.t - T;
        ang = LEAN - Math.abs(Math.sin(b * 11)) * 0.14 * Math.exp(-b * 5);
      }
      qf.setFromAxisAngle(f.axis, ang); qy.setFromAxisAngle(YAXIS, f.r.rot);
      f.mesh.quaternion.multiplyQuaternions(qf, qy);
      if (f.t < T + 0.8) return true;
      this.scene.remove(f.mesh);
      if (f.r.alive) { f.r.pool = 'log'; f.r.inst = this.pools.log.add(f.r.x, f.r.y, f.r.z, f.logRot, 1); }
      return false;
    });
  }
  removeResource(r) {
    if (!r.alive) return;
    r.alive = false;
    if (r.pool && this.pools[r.pool]) this.pools[r.pool].remove(r.inst);
    this.entities.delete(r.id);
    const k = this.resources.indexOf(r); if (k >= 0) this.resources.splice(k, 1);
    const i = r.tx + r.tz * this.n;
    if (this.occ[i] === r.id) { this.occ[i] = 0; this.refreshTile(i); }
  }

  // ------------------------------------------------------------------ units
  spawnUnit(owner, defId, x, z) {
    const def = UNITS[defId];
    const st = owner.stats(defId);
    const u = {
      id: this.nextId++, kind: 'unit', owner, defId, def, x, z, y: 0, angle: Math.random() * Math.PI * 2,
      hp: st.hp, order: null, path: null, pathKey: null, carry: { res: null, amt: 0 }, cd: 0, atkT: 9, atkHit: true,
      anim: { phase: Math.random() * 6, move: 0, action: 'idle', actT: 0, tool: null, carry: null, dist: 0, cargo: 0 },
      r: unitRadius(def), inside: null, cargo: def.cls.includes('transport') ? [] : null, faith: 1, scanT: Math.random(), alive: true,
      idleT: 0, stuck: 0,
    };
    u.y = def.naval ? WATER_Y : this.groundY(x, z);
    this.entities.set(u.id, u); this.units.push(u);
    return u;
  }
  unitStats(u) { return u.owner.stats(u.defId); }
  setUnitDef(u, defId) {
    const old = u.owner.stats(u.defId);
    u.defId = defId; u.def = UNITS[defId];
    const st = u.owner.stats(defId);
    u.hp = Math.max(1, Math.round(u.hp / old.hp * st.hp));
  }

  // ------------------------------------------------------------------ buildings
  canPlace(owner, type, tx, tz, checkExplored = true) {
    const def = BUILDINGS[type]; const s = def.size, n = this.n;
    if (tx < 0 || tz < 0 || tx + s > n || tz + s > n) return false;
    let lvl = null, land = 0, coast = false;
    for (let z = tz; z < tz + s; z++) for (let x = tx; x < tx + s; x++) {
      const i = x + z * n;
      if (this.occ[i]) return false;
      if (checkExplored && owner === this.human && !this.explored[i] && !this.opts.reveal) return false;
      const t = this.map.ter[i];
      if (def.dock) { if (t !== TER.WATER) return false; }
      else {
        if (t === TER.WATER || t === TER.SHALLOW) return false;
        if (lvl === null) lvl = this.map.hgt[i]; else if (this.map.hgt[i] !== lvl) return false;
      }
    }
    if (def.dock) {
      for (let z = tz - 1; z <= tz + s; z++) for (let x = tx - 1; x <= tx + s; x++) {
        if (!this.inb(x, z)) continue;
        if (x >= tx && x < tx + s && z >= tz && z < tz + s) continue;
        const i = x + z * n;
        if (this.landT[i] && this.map.ter[i] !== TER.SHALLOW) land++;
      }
      // must touch land and have open water too
      let water = 0;
      for (let z = tz - 1; z <= tz + s; z++) for (let x = tx - 1; x <= tx + s; x++) if (this.inb(x, z) && this.waterT[x + z * n] && !(x >= tx && x < tx + s && z >= tz && z < tz + s)) water++;
      return land >= 2 && water >= 3;
    }
    return true;
  }
  addBuilding(owner, type, tx, tz, built = false) {
    const def = BUILDINGS[type];
    const st = owner.stats(type);
    const b = {
      id: this.nextId++, kind: 'building', owner, type, def, tx, tz, size: def.size, x: tx + def.size / 2, z: tz + def.size / 2,
      hp: built ? st.hp : 1, built, progress: built ? def.time : 0, queue: [], rally: null, cd: 0, alive: true, food: 0, farmer: null,
      scanT: Math.random(), tier: -1,
    };
    b.y = def.dock ? WATER_Y + 0.02 : this.map.hgt[tx + tz * this.n] * STEP;
    if (def.farm) b.food = 250 + owner.farmBonus;
    // register first: refreshTile looks the occupant up to decide whether the tile blocks movement
    this.entities.set(b.id, b); this.buildings.push(b);
    for (let z = tz; z < tz + def.size; z++) for (let x = tx; x < tx + def.size; x++) { const i = x + z * this.n; this.occ[i] = b.id; this.refreshTile(i); }
    this.makeBuildingMesh(b);
    // push units out of footprint
    for (const u of this.units) {
      if (u.inside || u.def.naval) continue;
      if (u.x >= tx && u.x < tx + def.size && u.z >= tz && u.z < tz + def.size) this.nudgeOut(u);
    }
    if (built) this.onBuildingComplete(b, true);
    return b;
  }
  makeBuildingMesh(b) {
    const tier = b.owner.tier;
    if (b.tier === tier && b.mesh) return;
    b.tier = tier;
    const geo = buildingGeometry(b.type, b.owner.style, tier, b.owner.color);
    if (!b.mesh) {
      b.mesh = new THREE.Mesh(geo, materials.static);
      b.mesh.castShadow = true; b.mesh.receiveShadow = true;
      b.mesh.position.set(b.x, b.y, b.z);
      this.scene.add(b.mesh);
      if (b.def.farm) { b.crops = new THREE.Mesh(farmCrops(1), materials.static); b.crops.position.copy(b.mesh.position); b.cropLevel = 4; this.scene.add(b.crops); }
    } else b.mesh.geometry = geo;
    this.updateBuildingScale(b);
  }
  updateBuildingScale(b) {
    const f = b.built ? 1 : Math.max(0.06, b.progress / b.def.time);
    b.mesh.scale.set(1, f, 1);
    if (b.crops) b.crops.visible = b.built;
  }
  onBuildingComplete(b, initial = false) {
    b.built = true;
    b.hp = Math.max(b.hp, 1);
    this.updateBuildingScale(b);
    this.updatePop();
    if (!initial && b.owner === this.human) this.emit('sound', 'built');
    if (b.def.wonder) { b.owner.wonderTimer = 400; this.emit('msg', { text: `${b.owner.name} has built a Wonder!`, color: '#ffd24a' }); }
  }
  setBuildingType(b, type) {
    const old = b.owner.stats(b.type);
    b.type = type; b.def = BUILDINGS[type];
    const st = b.owner.stats(type);
    b.hp = Math.max(1, Math.round(b.hp / old.hp * st.hp));
    b.tier = -1; this.makeBuildingMesh(b);
  }
  nudgeOut(u) {
    const blocked = u.def.naval ? this.blockNav : this.blockLand;
    const t = this.nearestFree(Math.floor(u.x), Math.floor(u.z), blocked, 12);
    if (t) { u.x = t[0] + 0.5; u.z = t[1] + 0.5; u.path = null; u.pathKey = null; }
  }
  nearestFree(tx, tz, blocked, maxR = 10) {
    for (let r = 0; r <= maxR; r++) {
      let best = null, bd = 1e9;
      for (let z = tz - r; z <= tz + r; z++) for (let x = tx - r; x <= tx + r; x++) {
        if (Math.max(Math.abs(x - tx), Math.abs(z - tz)) !== r || !this.inb(x, z)) continue;
        if (!blocked[x + z * this.n]) { const d = Math.hypot(x - tx, z - tz); if (d < bd) { bd = d; best = [x, z]; } }
      }
      if (best) return best;
    }
    return null;
  }

  // ------------------------------------------------------------------ removal / death
  killUnit(u, killer) {
    if (!u.alive) return;
    u.alive = false; u.hp = 0;
    this.entities.delete(u.id);
    const k = this.units.indexOf(u); if (k >= 0) this.units.splice(k, 1);
    if (u.cargo) for (const c of u.cargo) { c.inside = null; this.killUnit(c, killer); }
    if (u.inside && u.inside.cargo) { const j = u.inside.cargo.indexOf(u); if (j >= 0) u.inside.cargo.splice(j, 1); }
    if (u.farm && u.farm.farmer === u) u.farm.farmer = null;
    const visible = this.isVisible(u.x, u.z) && !u.inside;
    if (u.owner.gaia && u.def.food) {
      // animal → carcass
      const tx = Math.floor(u.x), tz = Math.floor(u.z);
      const c = this.addResource('carcass', tx, tz, u.def.food);
      c.x = u.x; c.z = u.z;
      this.pools.carcass.remove(c.inst); c.inst = this.pools.carcass.add(c.x, this.groundY(c.x, c.z), c.z, u.angle, u.def.rig === 'elephantWild' ? 1.6 : 1);
      if (visible) this.fx.blood(u.x, u.y + 0.3, u.z);
      return c;
    }
    if (!u.owner.gaia) { u.owner.score.losses++; if (killer && killer.owner) killer.owner.score.kills++; }
    if (visible) {
      // capture rig boxes → collapse into cube pile
      const cap = []; this.captureBatch.capture = cap;
      drawUnit(this.captureBatch, u, u.owner.color, this.time, u.owner.style);
      this.captureBatch.capture = null;
      const big = u.def.naval || u.def.rig === 'elephant' || u.def.rig === 'helepolis';
      this.fx.collapse(cap, { cube: big ? 0.09 : 0.06, budget: big ? 360 : 140, cx: u.x, cz: u.z, burst: 0.3, life: 3.2 });
      if (u.def.naval) this.fx.splash(u.x, WATER_Y, u.z, 14);
      if (u.def.cls.includes('siege') || u.def.naval) this.fx.explosion(u.x, u.y + 0.3, u.z, 0.6);
      this.emit('sound', 'death');
    }
    this.emit('removed', u);
  }
  destroyBuilding(b, killer, silent = false) {
    if (!b.alive) return;
    b.alive = false;
    this.entities.delete(b.id);
    const k = this.buildings.indexOf(b); if (k >= 0) this.buildings.splice(k, 1);
    for (let z = b.tz; z < b.tz + b.size; z++) for (let x = b.tx; x < b.tx + b.size; x++) { const i = x + z * this.n; if (this.occ[i] === b.id) { this.occ[i] = 0; this.refreshTile(i); } }
    // refund queue
    for (const q of b.queue) { b.owner.refund(q.cost); if (q.kind === 'tech') b.owner.researching.delete(q.id); }
    b.queue = [];
    if (!silent && this.explored[this.tileIdx(b.x, b.z)]) {
      const geo = b.mesh.geometry;
      const sy = b.mesh.scale.y;
      const boxes = geo.userData.boxes.map(bx => [bx[0] + b.x, bx[1] * sy + b.y, bx[2] + b.z, bx[3], bx[4] * sy, bx[5], bx[6]]);
      const budget = b.def.wonder ? 2200 : b.size >= 3 ? 900 : b.size === 2 ? 450 : 260;
      this.fx.collapse(boxes, { aa: true, cube: 0.16, budget, cx: b.x, cz: b.z, burst: 0.45, life: 3.8, dust: b.size * 6 });
      this.fx.explosion(b.x, b.y + 0.3, b.z, 0.5 + b.size * 0.3);
      this.emit('sound', 'collapse');
    }
    this.scene.remove(b.mesh); if (b.crops) this.scene.remove(b.crops);
    if (!b.def.farm) { b.owner.score.lostB++; if (killer && killer.owner) killer.owner.score.razed++; }
    if (b.def.wonder) b.owner.wonderTimer = null;
    this.updatePop();
    this.emit('removed', b);
  }

  // ------------------------------------------------------------------ population
  updatePop() {
    for (const p of this.players) { p.pop = 0; p.popCap = 0; }
    for (const u of this.units) if (!u.owner.gaia) u.owner.pop += u.owner.stats(u.defId).pop;
    for (const b of this.buildings) {
      if (b.built) b.owner.popCap += b.def.pop;
      const q = b.queue[0];
      if (q && q.kind === 'unit' && q.started) b.owner.pop += b.owner.stats(q.unitId).pop;
    }
    for (const p of this.players) p.popCap = Math.min(this.popLimit, p.popCap);
  }

  // ------------------------------------------------------------------ visibility
  viewers() {
    const h = this.human;
    return this.players.filter(p => p === h || (p.isAlly(h) && (p.flags.has('sharedVision') || h.flags.has('sharedVision'))));
  }
  updateVisibility(force = false) {
    const n = this.n, vis = this.vis, ex = this.explored;
    vis.fill(0);
    const views = this.viewers();
    const stamp = (x, z, r) => {
      const cx = Math.floor(x), cz = Math.floor(z), rr = r * r;
      const r0 = Math.ceil(r);
      for (let dz = -r0; dz <= r0; dz++) {
        const zz = cz + dz; if (zz < 0 || zz >= n) continue;
        const w = Math.floor(Math.sqrt(Math.max(0, rr - dz * dz)));
        const x0 = Math.max(0, cx - w), x1 = Math.min(n - 1, cx + w);
        const row = zz * n;
        for (let xx = x0; xx <= x1; xx++) { vis[row + xx] = 1; ex[row + xx] = 1; }
      }
    };
    for (const u of this.units) if (!u.inside && views.includes(u.owner)) stamp(u.x, u.z, u.owner.stats(u.defId).los + 0.5);
    for (const b of this.buildings) if (views.includes(b.owner)) stamp(b.x, b.z, b.def.los + b.size / 2);
    if (this.opts.reveal) { vis.fill(1); ex.fill(1); }
    const fd = this.fogData;
    for (let i = 0; i < n * n; i++) {
      const v = vis[i] ? 255 : ex[i] ? 125 : 0;
      fd[i * 4] = v; fd[i * 4 + 1] = v; fd[i * 4 + 2] = v; fd[i * 4 + 3] = 255;
    }
    this.fogTex.needsUpdate = true;
  }
  isVisible(x, z) { const tx = Math.floor(x), tz = Math.floor(z); return this.inb(tx, tz) && this.vis[tx + tz * this.n] === 1; }
  isExplored(x, z) { const tx = Math.floor(x), tz = Math.floor(z); return this.inb(tx, tz) && this.explored[tx + tz * this.n] === 1; }
  entityVisible(e) {
    if (!e || !e.alive) return false;
    if (e.kind === 'unit') return !e.inside && (e.owner === this.human || this.isVisible(e.x, e.z));
    if (e.kind === 'building') return e.owner === this.human || this.isExplored(e.x, e.z);
    return this.isExplored(e.x, e.z);
  }

  // ------------------------------------------------------------------ spatial hash
  buildCells() {
    const cs = 4, w = Math.ceil(this.n / cs);
    if (!this.cells) { this.cells = []; for (let i = 0; i < w * w; i++) this.cells.push([]); this.cellW = w; }
    for (const c of this.cells) c.length = 0;
    for (const u of this.units) {
      if (u.inside) continue;
      const cx = Math.min(w - 1, Math.max(0, Math.floor(u.x / cs))), cz = Math.min(w - 1, Math.max(0, Math.floor(u.z / cs)));
      this.cells[cx + cz * w].push(u);
    }
  }
  unitsNear(x, z, r, out = []) {
    out.length = 0;
    const cs = 4, w = this.cellW;
    const x0 = Math.max(0, Math.floor((x - r) / cs)), x1 = Math.min(w - 1, Math.floor((x + r) / cs));
    const z0 = Math.max(0, Math.floor((z - r) / cs)), z1 = Math.min(w - 1, Math.floor((z + r) / cs));
    const rr = r * r;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      for (const u of this.cells[cx + cz * w]) { const dx = u.x - x, dz = u.z - z; if (dx * dx + dz * dz <= rr) out.push(u); }
    }
    return out;
  }

  // ------------------------------------------------------------------ render
  renderUpdate(dt, camera, viewRect) {
    fogUniforms.uTime.value += dt;
    this.updateFalling(dt);
    const B = this.unitBatch; B.begin();
    const vp = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const e = vp.elements;
    for (const u of this.units) {
      if (u.inside) continue;
      if (u.owner !== this.human && !this.isVisible(u.x, u.z)) continue;
      // frustum test (orthographic → linear)
      const cx = e[0] * u.x + e[4] * u.y + e[8] * u.z + e[12];
      const cy = e[1] * u.x + e[5] * u.y + e[9] * u.z + e[13];
      if (cx < -1.15 || cx > 1.15 || cy < -1.25 || cy > 1.15) continue;
      drawUnit(B, u, u.owner.color, this.time, u.owner.style);
      // foam wake behind moving ships
      if (u.def.naval && u.anim.move > 0.3 && dt > 0 && Math.random() < 0.5) {
        const sx = u.x - Math.sin(u.angle) * 0.55, sz = u.z - Math.cos(u.angle) * 0.55, side = (Math.random() - 0.5) * 0.4;
        this.fx.debris(sx + Math.cos(u.angle) * side, WATER_Y + 0.05, sz - Math.sin(u.angle) * side, 0.05 + Math.random() * 0.05, 0xeef6ff,
          (Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.6, { grav: 0, drag: 2, grow: 0.08, fade: 1, spin: 0 });
      }
    }
    B.end();
    // buildings visibility & fire
    for (const b of this.buildings) {
      const vis = this.entityVisible(b);
      b.mesh.visible = vis; if (b.crops) b.crops.visible = vis && b.built;
      if (vis && b.built && !b.def.farm && !b.def.wall) {
        const maxHp = b.owner.stats(b.type).hp;
        const f = b.hp / maxHp;
        if (f < 0.6 && this.isVisible(b.x, b.z)) {
          const intensity = (0.6 - f) * 2.5 * Math.min(2, b.size * 0.6);
          const hgt = b.size * 0.4 + 0.3;
          this.fx.fire(b.x + (Math.random() - 0.5) * b.size * 0.7, b.y + hgt * Math.random() + 0.2, b.z + (Math.random() - 0.5) * b.size * 0.7, intensity);
        }
      }
      if (b.crops && b.built) {
        const lvl = Math.max(0, Math.min(4, Math.ceil(b.food / (250 + b.owner.farmBonus) * 4)));
        if (lvl !== b.cropLevel) { b.cropLevel = lvl; b.crops.geometry = cropGeo(lvl); }
      }
    }
    this.fx.update(dt, this.projectiles, (x, z) => this.isVisible(x, z));
  }
}

const cropCache = [];
function cropGeo(l) { if (!cropCache[l]) cropCache[l] = farmCrops(Math.max(0.05, l / 4)); return cropCache[l]; }
