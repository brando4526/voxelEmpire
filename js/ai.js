// Computer opponent: economy, building, teching, military production and attacks (incl. naval transport).
import { UNITS, BUILDINGS, TECHS } from './data.js';

const DIFF = {
  easy: { gather: 0.75, train: 0.85, build: 0.9, attackAt: 14, think: 1.6, maxVill: 22 },
  moderate: { gather: 1.0, train: 1.0, build: 1.0, attackAt: 10, think: 1.0, maxVill: 32 },
  hard: { gather: 1.25, train: 1.2, build: 1.25, attackAt: 8, think: 0.7, maxVill: 42 },
};
const WOOD = ['tree', 'pine', 'palm'];
const ECON_TECHS = ['woodworking', 'goldMining', 'domestication', 'stoneMining', 'artisanship', 'plow', 'wheel', 'craftsmanship', 'irrigation', 'coinage'];
const MIL_TECHS = ['toolworking', 'leatherSoldiers', 'leatherArchers', 'leatherCavalry', 'axeman', 'improvedBowman', 'watchTowerTech', 'metalworking', 'scaleSoldiers', 'scaleArchers', 'scaleCavalry', 'bronzeShield', 'broadSwordsman', 'compositeBowman', 'nobility', 'sentryTower', 'mysticism', 'astrology',
  'metallurgy', 'chainSoldiers', 'chainArchers', 'chainCavalry', 'ironShield', 'longSwordsman', 'heavyCavalry', 'phalanx', 'catapult', 'alchemy', 'engineering', 'architecture', 'ballistics', 'aristocracy', 'warGalley', 'trireme', 'heavyTransport', 'fishingShip', 'armoredElephant', 'scytheChariot', 'heavyHorseArcher', 'cataphract', 'centurion', 'legion', 'helepolis', 'heavyCatapult', 'juggernaught', 'guardTower', 'logistics', 'medicine'];

export class AI {
  constructor(game, player) {
    this.g = game; this.p = player;
    player.ai = this;
    const d = DIFF[player.difficulty] || DIFF.moderate;
    this.d = d;
    this.gatherBonus = d.gather; this.trainBonus = d.train; this.buildBonus = d.build;
    this.t = Math.random() * d.think;
    this.army = new Set();
    this.attackWave = 0;
    this.nextAttack = { easy: 600, moderate: 420, hard: 330 }[player.difficulty] || 420;
    this.nextAttack += Math.random() * 60;
    this.threat = null;
    this.naval = { phase: 'idle', transport: null, units: [], t: 0 };
    this.island = game.opts.mapType === 'islands';
    this.waterMap = game.opts.mapType !== 'land';
    this.home = player.start;
  }
  update(dt) {
    if (!this.p.alive) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = this.d.think;
    try { this.think(); } catch (e) { console.warn('AI error', e); }
  }
  onAttacked(t, src) {
    if (!src || !src.owner || src.owner.gaia) return;
    this.threat = { x: src.x, z: src.z, time: this.g.time, src };
  }
  onUnitTrained(u, b) {
    if (this.g.isMilitary(u) && !u.def.naval) {
      const tc = this.tc();
      if (tc) u.order = { type: 'move', x: tc.x + (Math.random() - 0.5) * 6 + 4, z: tc.z + (Math.random() - 0.5) * 6 + 4 };
    }
  }
  tc() { return this.g.buildings.find(b => b.owner === this.p && b.type === 'townCenter') || null; }

  think() {
    const g = this.g, p = this.p;
    const mine = g.units.filter(u => u.owner === p);
    const myB = g.buildings.filter(b => b.owner === p);
    this.mine = mine; this.myB = myB;
    const vills = mine.filter(u => u.def.cls.includes('villager'));
    const tc = this.tc();
    const center = tc || myB[0] || mine[0];
    if (!center) return;
    this.cx = center.x; this.cz = center.z;
    const count = (t) => myB.filter(b => b.type === t).length;
    const built = (t) => myB.some(b => b.type === t && b.built);

    // ---------------- emergency: rebuild TC
    if (!tc && vills.length && p.canAfford(BUILDINGS.townCenter.cost)) this.build('townCenter', vills, this.cx, this.cz, 0, 12);

    // ---------------- villagers
    const villTarget = Math.min(this.d.maxVill, Math.floor(g.popLimit * 0.5));
    const queued = (line) => myB.reduce((s, b) => s + b.queue.filter(q => q.line === line).length, 0);
    const ageTech0 = ['', 'toolAge', 'bronzeAge', 'ironAge'][p.age];
    const ageVills0 = [0, 10, 18, 26][p.age] || 999;
    const wantAge = ageTech0 && vills.length >= ageVills0 && p.techState(ageTech0) === 'available' && p.ageReqMet(p.age + 1);
    const ageCost = wantAge ? TECHS[ageTech0].cost : null;
    const foodFree = ageCost ? p.res.food - ageCost.food : p.res.food;
    if (tc && vills.length + queued('villager') < villTarget && tc.queue.length < 2 && (foodFree >= 50 || (p.res.food >= 50 && vills.length < villTarget * 0.6)) && (!wantAge || vills.length < ageVills0 + 6)) g.cmdTrain(tc, 'villager');

    // ---------------- houses
    const housesBuilding = myB.filter(b => b.type === 'house' && !b.built).length;
    if (p.popCap < g.popLimit && p.popCap - p.pop <= 3 + Math.floor(p.pop / 15) && housesBuilding < 1 + Math.floor(p.pop / 30) && p.res.wood >= 30) {
      this.build('house', vills, this.cx, this.cz, 4, 14);
    }

    // ---------------- assign builders to unfinished buildings
    const unfinished = myB.filter(b => !b.built);
    for (const b of unfinished) {
      const builders = vills.filter(v => v.order && v.order.type === 'build' && v.order.target === b).length;
      const want = b.def.wonder ? 6 : b.size >= 3 ? 2 : 1;
      if (builders < want) {
        const v = this.pickVillager(vills, b.x, b.z, ['wood', 'food', 'stone', 'gold']);
        if (v) { v.order = { type: 'build', target: b }; v.path = null; v.pathKey = null; }
      }
    }

    // ---------------- economy buildings
    const age = p.age;
    // farms first when forage runs low (food is the bottleneck for everything)
    if (age >= 2 && built('market')) {
      const bushesNear = g.resources.filter(r => r.rtype === 'bush' && r.alive && Math.hypot(r.x - this.cx, r.z - this.cz) < 16).length;
      const farms = count('farm');
      const farmWant = bushesNear > 3 ? 2 : Math.min(16, Math.ceil(vills.length * 0.4));
      if (farms < farmWant && p.res.wood >= 75 && unfinished.filter(b => b.def.farm).length < 3) this.build('farm', vills, this.cx, this.cz, 3, 10, true);
    }
    if (count('granary') === 0) this.buildNear('granary', vills, 'bush');
    if (count('storagePit') === 0) this.buildNear('storagePit', vills, 'wood');
    if (vills.length >= 8 && count('barracks') === 0) this.build('barracks', vills, this.cx, this.cz, 5, 13);
    if (this.waterMap && count('dock') === 0 && vills.length >= 6) this.buildDock(vills);
    if (age >= 2) {
      if (count('market') === 0) this.build('market', vills, this.cx, this.cz, 5, 14);
      if (count('archeryRange') === 0 && built('barracks')) this.build('archeryRange', vills, this.cx, this.cz, 6, 15);
      if (count('stable') === 0 && built('barracks')) this.build('stable', vills, this.cx, this.cz, 6, 15);
      if (p.techs.has('watchTowerTech') && count(p.lineUnit('tower')) < 2 && p.res.stone > 200) this.build('tower', vills, this.cx, this.cz, 5, 9);
      // second storage pit near gold
      if (count('storagePit') < 2 && vills.length > 16) this.buildNear('storagePit', vills, 'gold');
    }
    if (age >= 3) {
      for (const t of ['temple', 'governmentCenter', 'siegeWorkshop', 'academy']) if (count(t) === 0 && p.buildingAvailable(t)) { this.build(t, vills, this.cx, this.cz, 6, 17); break; }
      if (count('barracks') < 2 && p.res.wood > 600) this.build('barracks', vills, this.cx, this.cz, 6, 16);
    }
    if (age >= 4 && count('wonder') === 0 && p.res.wood > 1500 && p.res.gold > 1300 && p.res.stone > 1200) this.build('wonder', vills, this.cx, this.cz, 8, 20);

    // ---------------- fishing boats
    const dock = myB.find(b => b.type === 'dock' && b.built);
    if (dock) {
      const boats = mine.filter(u => u.def.cls.includes('fishing')).length + queued('fishing');
      const fishLeft = g.resources.some(r => r.rtype === 'fish' && r.alive && g.reachable({ def: { naval: true }, x: dock.x + 2, z: dock.z + 2 }, r));
      if (fishLeft && boats < (this.island ? 6 : 3) && dock.queue.length < 2 && p.res.wood >= 80) g.cmdTrain(dock, 'fishing');
      for (const u of mine) if (u.def.cls.includes('fishing') && !u.order) {
        const f = g.findResource(u, 'fish', u.x, u.z, 60);
        if (f) u.order = { type: 'gather', target: f, state: 'go' };
      }
    }

    // ---------------- assign idle villagers
    this.assignVillagers(vills);

    // ---------------- age up
    const ageTech = ['', 'toolAge', 'bronzeAge', 'ironAge'][age];
    const ageVills = [0, 10, 18, 26][age] || 999;
    if (ageTech && tc && vills.length >= ageVills && p.techState(ageTech) === 'available' && p.ageReqMet(age + 1) && p.canAfford(TECHS[ageTech].cost) && !tc.queue.some(q => q.kind === 'tech')) {
      g.cmdResearch(tc, ageTech);
    }
    const saving = wantAge;

    // ---------------- research
    if (!saving || p.res.food > 1500) {
      for (const id of [...ECON_TECHS, ...MIL_TECHS]) {
        if (p.techState(id) !== 'available') continue;
        const t = TECHS[id];
        const b = myB.find(x => x.built && x.def.research.includes(id) && x.queue.length === 0);
        if (!b) continue;
        const c = t.cost;
        const reserve = ECON_TECHS.includes(id) ? 1.2 : 2.2;
        if (p.res.food >= c.food * reserve + 50 && p.res.wood >= c.wood * reserve && p.res.gold >= c.gold * reserve && p.res.stone >= c.stone * reserve) { g.cmdResearch(b, id); break; }
      }
    }

    // ---------------- military production
    if (!saving || (p.res.food > ageCost.food + 300 && p.res.gold >= ageCost.gold)) this.trainMilitary(myB);

    // ---------------- defense & attack
    this.military(mine);
  }

  pickVillager(vills, x, z, prefer) {
    let best = null, bd = 1e9;
    for (const v of vills) {
      if (v.order && v.order.type === 'build') continue;
      const res = v.order && v.order.type === 'gather' ? (v.order.target.res || 'food') : null;
      const pen = !v.order ? 0 : prefer.indexOf(res) >= 0 ? 6 + prefer.indexOf(res) * 4 : 20;
      const d = Math.hypot(v.x - x, v.z - z) + pen;
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  build(type, vills, x, z, minD, maxD, quick = false) {
    const g = this.g, p = this.p;
    if (!p.buildingAvailable(type)) return null;
    const real = p.buildingType(type);
    if (!p.canAfford(BUILDINGS[real].cost)) return null;
    if (!vills.length) return null;
    const spot = g.findPlacement(p, real, x, z, minD, maxD);
    if (!spot) return null;
    const v = this.pickVillager(vills, spot[0], spot[1], ['wood', 'food', 'stone', 'gold']);
    if (!v) return null;
    const r = g.cmdPlace(p, type, spot[0], spot[1], [v]);
    return r.b || null;
  }
  buildNear(type, vills, resKind) {
    const g = this.g;
    let best = null, bd = 1e9;
    for (const r of g.resources) {
      if (!r.alive) continue;
      if (resKind === 'wood' ? !WOOD.includes(r.rtype) : r.rtype !== resKind) continue;
      const d = Math.hypot(r.x - this.cx, r.z - this.cz);
      if (d > 4 && d < bd && d < 30) { bd = d; best = r; }
    }
    if (!best) return this.build(type, vills, this.cx, this.cz, 4, 12);
    return this.build(type, vills, best.x, best.z, 2, 7);
  }
  buildDock(vills) {
    const g = this.g, p = this.p;
    if (!p.canAfford(BUILDINGS.dock.cost) || !vills.length) return;
    let best = null, bd = 1e9;
    const cx = Math.floor(this.cx), cz = Math.floor(this.cz);
    for (let z = cz - 28; z <= cz + 28; z += 1) for (let x = cx - 28; x <= cx + 28; x += 1) {
      const d = Math.hypot(x - cx, z - cz);
      if (d >= bd) continue;
      if (!g.canPlace(p, 'dock', x, z, false)) continue;
      // must connect to land region of villagers
      const v = vills[0];
      if (!g.reachable(v, { kind: 'building', tx: x, tz: z, size: 3 })) continue;
      bd = d; best = [x, z];
    }
    if (!best) { this.waterMap = this.island; return; }
    const v = this.pickVillager(vills, best[0], best[1], ['wood', 'food']);
    if (v) g.cmdPlace(p, 'dock', best[0], best[1], [v]);
  }

  assignVillagers(vills) {
    const g = this.g, p = this.p;
    const counts = { food: 0, wood: 0, gold: 0, stone: 0 };
    const byRes = { food: [], wood: [], gold: [], stone: [] };
    for (const v of vills) if (v.order && v.order.type === 'gather') { const t = v.order.target; const r = t.kind === 'building' || t.kind === 'unit' ? 'food' : t.res; counts[r]++; byRes[r].push(v); }
    const age = p.age, n = vills.length;
    let w = age === 1 ? (n < 10 ? { food: 0.6, wood: 0.4, gold: 0, stone: 0 } : { food: 0.5, wood: 0.38, gold: 0.08, stone: 0.04 })
      : age === 2 ? { food: 0.42, wood: 0.38, gold: 0.12, stone: 0.08 } : { food: 0.38, wood: 0.32, gold: 0.22, stone: 0.08 };
    // rebalance when stockpiles are lopsided
    for (const k in w) if (p.res[k] > 1500) w[k] *= 0.35;
    if (p.res.food < 100) w.food *= 1.3;
    if (p.res.wood < 80) w.wood *= 1.3;
    const tot = Object.values(w).reduce((a, b) => a + b, 0);
    for (const k in w) w[k] /= tot;
    const deficit = (k) => w[k] * n - counts[k];
    for (const v of vills) {
      if (v.order) continue;
      let bestK = 'food', bestDef = -1e9;
      for (const k in w) { const def = deficit(k); if (def > bestDef) { bestDef = def; bestK = k; } }
      const target = this.findWork(v, bestK) || this.findWork(v, 'wood') || this.findWork(v, 'food');
      if (target) { v.order = { type: 'gather', target, state: 'go' }; const r = target.kind === 'building' || target.kind === 'unit' ? 'food' : target.res; counts[r]++; }
    }
    // move one or two villagers from the most over-staffed resource to the most needed one
    let hi = null, lo = null;
    for (const k in w) { if (!hi || deficit(k) < deficit(hi)) hi = k; if (!lo || deficit(k) > deficit(lo)) lo = k; }
    if (hi && lo && hi !== lo && deficit(lo) >= 2 && deficit(hi) <= -1.5) {
      const movers = byRes[hi].filter(v => v.carry.amt < 3).slice(0, 2);
      for (const v of movers) {
        const target = this.findWork(v, lo);
        if (target) { v.order = { type: 'gather', target, state: 'go' }; v.path = null; v.pathKey = null; counts[hi]--; counts[lo]++; }
      }
    }
  }
  findWork(v, res) {
    const g = this.g, p = this.p;
    if (res === 'food') {
      const farm = g.buildings.find(b => b.owner === p && b.def.farm && b.built && (!b.farmer || !b.farmer.alive || !b.farmer.order || b.farmer.order.target !== b));
      if (farm) return farm;
      const users = new Map();
      for (const u of this.mine) if (u.order && u.order.type === 'gather') users.set(u.order.target, (users.get(u.order.target) || 0) + 1);
      let bestR = null, bdR = 18;
      for (const r of g.resources) {
        if (!r.alive || (r.rtype !== 'bush' && r.rtype !== 'carcass')) continue;
        if ((users.get(r) || 0) >= (r.rtype === 'bush' ? 2 : 5)) continue;
        const d = Math.hypot(r.x - this.cx, r.z - this.cz) - (r.rtype === 'carcass' ? 3 : 0);
        if (d < bdR && g.reachable(v, r)) { bdR = d; bestR = r; }
      }
      if (bestR) return bestR;
      let best = null, bd = 16;
      for (const u of g.units) if (u.owner.gaia && u.def.animal === 'flee' && u.alive && (users.get(u) || 0) < 4) { const d = Math.hypot(u.x - this.cx, u.z - this.cz); if (d < bd && g.reachable(v, u)) { bd = d; best = u; } }
      if (best) return best;
      return g.findResource(v, 'bush', this.cx, this.cz, 30) || g.findResource(v, 'carcass', this.cx, this.cz, 30);
    }
    if (res === 'wood') return g.findResource(v, 'tree', this.cx, this.cz, 40);
    return g.findResource(v, res, this.cx, this.cz, 45);
  }

  trainMilitary(myB) {
    const g = this.g, p = this.p;
    const milCount = this.mine.filter(u => g.isMilitary(u)).length;
    const popRoom = p.popCap - p.pop;
    if (popRoom <= 0) return;
    const cap = Math.floor(g.popLimit * 0.5);
    if (milCount >= cap) return;
    const options = [];
    const add = (bt, line, w) => { const b = myB.find(x => x.type === bt && x.built && x.queue.length < 2); if (b && p.lineAvailable(line)) options.push({ b, line, w }); };
    const egypt = p.civId === 'egyptian';
    if (this.island) {
      add('dock', 'war', 3); add('dock', 'catTrireme', 2); add('dock', 'fireGalley', 2);
      const transports = this.mine.filter(u => u.def.cls.includes('transport')).length + myB.reduce((s, b) => s + b.queue.filter(q => q.line === 'transport').length, 0);
      if (transports < 1 && p.age >= 2) { const d = myB.find(x => x.type === 'dock' && x.built); if (d && p.canAfford(UNITS.lightTransport.cost)) g.cmdTrain(d, 'transport'); }
    } else if (this.waterMap && p.age >= 2) add('dock', 'war', 1);
    add('barracks', 'club', p.age === 1 ? 3 : 1); add('barracks', 'sword', 3); add('barracks', 'slinger', 1);
    add('archeryRange', 'bow', 2); add('archeryRange', 'impbow', 3); add('archeryRange', 'chariotArcher', egypt ? 3 : 0); add('archeryRange', 'horseArcher', 3); add('archeryRange', 'elephantArcher', 1);
    add('stable', 'scout', p.age === 2 ? 1 : 0); add('stable', 'cavalry', 3); add('stable', 'chariot', egypt ? 3 : 0); add('stable', 'elephant', 2); add('stable', 'camel', 1);
    add('academy', 'hoplite', egypt ? 1 : 4); add('siegeWorkshop', 'stoneThrower', 2); add('siegeWorkshop', 'ballista', 1); add('temple', 'priest', 1);
    const opts = options.filter(o => o.w > 0 && p.canAfford(UNITS[p.lineUnit(o.line)].cost, 1.3));
    if (!opts.length) return;
    let tot = opts.reduce((s, o) => s + o.w, 0), r = Math.random() * tot;
    for (const o of opts) { r -= o.w; if (r <= 0) { g.cmdTrain(o.b, o.line); break; } }
  }

  military(mine) {
    const g = this.g, p = this.p;
    const mil = mine.filter(u => g.isMilitary(u) && !u.inside);
    const land = mil.filter(u => !u.def.naval), ships = mil.filter(u => u.def.naval && !u.def.cls.includes('transport'));
    // defense
    if (this.threat && g.time - this.threat.time < 12) {
      const th = this.threat;
      if (Math.hypot(th.x - this.cx, th.z - this.cz) < 24) {
        for (const u of land) if (!u.order || u.order.auto || u.order.type === 'move') {
          if (!u.order || u.order.type !== 'attack') { u.order = { type: 'move', x: th.x, z: th.z, attackMove: true }; u.path = null; u.pathKey = null; }
        }
        // villagers in danger fight back if enemy is weak
      }
    }
    // pick enemy target
    const enemies = g.players.filter(o => !o.gaia && o.alive && p.isEnemy(o));
    if (!enemies.length) return;
    const tgtB = this.pickTargetBuilding(enemies);
    if (!tgtB) return;
    const idle = land.filter(u => !u.order);
    const needed = Math.max(5, Math.round(this.d.attackAt * 0.6)) + this.attackWave * 3;
    const reachableByLand = land.length ? g.reachable(land[0], tgtB) : true;
    if (g.time > this.nextAttack && land.length >= Math.min(needed, Math.floor(g.popLimit * 0.35))) {
      this.attackWave++;
      this.nextAttack = g.time + 90 + Math.random() * 80;
      if (reachableByLand) { g.cmdMove(land, tgtB.x, tgtB.z, true); land.forEach(u => this.army.add(u)); }
      else this.startNaval(land, tgtB);
    }
    // army units that are idle near enemy base: continue attacking nearest enemy building
    for (const u of this.army) {
      if (!u.alive) { this.army.delete(u); continue; }
      if (u.order || u.inside) continue;
      const b = this.nearestEnemyBuilding(u, enemies, 40);
      if (b && g.reachable(u, b)) u.order = { type: 'attack', target: b, auto: false };
      else this.army.delete(u);
    }
    // warships roam to enemy coast
    for (const s of ships) {
      if (s.order) continue;
      const b = this.nearestEnemyBuilding(s, enemies, 999, true);
      if (b) {
        const sh = g.findShore(b.x, b.z, g.regNav[g.tileIdx(s.x, s.z)]);
        if (sh) s.order = { type: 'move', x: sh[0], z: sh[1], attackMove: true };
      }
    }
    this.navalStep();
  }
  pickTargetBuilding(enemies) {
    const g = this.g;
    let best = null, bd = 1e9;
    for (const b of g.buildings) {
      if (!enemies.includes(b.owner) || b.def.wall) continue;
      const d = Math.hypot(b.x - this.cx, b.z - this.cz) + (b.type === 'townCenter' ? -10 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  nearestEnemyBuilding(u, enemies, maxD, shoreOnly = false) {
    const g = this.g;
    let best = null, bd = maxD;
    for (const b of g.buildings) {
      if (!enemies.includes(b.owner) || b.def.wall) continue;
      const d = Math.hypot(b.x - u.x, b.z - u.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  startNaval(land, tgtB) {
    const N = this.naval;
    if (N.phase !== 'idle') return;
    const tr = this.mine.find(u => u.def.cls.includes('transport') && u.alive && !u.order);
    if (!tr) return;
    const cap = this.p.stats(tr.defId).capacity;
    N.units = land.slice(0, cap); N.transport = tr; N.target = tgtB; N.phase = 'loading'; N.t = this.g.time;
    this.g.cmdTarget(N.units, tr);
  }
  navalStep() {
    const g = this.g, N = this.naval;
    if (N.phase === 'idle') return;
    const tr = N.transport;
    if (!tr || !tr.alive) { N.phase = 'idle'; return; }
    if (N.phase === 'loading') {
      N.units = N.units.filter(u => u.alive);
      const boarded = N.units.filter(u => u.inside === tr).length;
      const pending = N.units.filter(u => !u.inside && u.order && u.order.type === 'board').length;
      if ((boarded > 0 && pending === 0) || g.time - N.t > 50) {
        if (!boarded) { N.phase = 'idle'; return; }
        const t = N.target.alive ? N.target : this.pickTargetBuilding(g.players.filter(o => !o.gaia && o.alive && this.p.isEnemy(o)));
        if (!t) { N.phase = 'idle'; return; }
        tr.unloadAttack = true;
        g.cmdUnload(tr, t.x, t.z);
        N.phase = 'sailing'; N.t = g.time;
        for (const u of N.units) this.army.add(u);
      } else if (!tr.order && pending) {
        let cx = 0, cz = 0; const ps = N.units.filter(u => !u.inside); for (const u of ps) { cx += u.x; cz += u.z; } if (ps.length) { cx /= ps.length; cz /= ps.length; }
        const sh = g.findShore(cx, cz, g.regNav[g.tileIdx(tr.x, tr.z)]);
        if (sh && Math.hypot(sh[0] - tr.x, sh[1] - tr.z) > 1.5) tr.order = { type: 'move', x: sh[0], z: sh[1] };
      }
    } else if (N.phase === 'sailing') {
      if (!tr.cargo.length || g.time - N.t > 120) {
        N.phase = 'idle';
        const d = this.myB.find(b => b.type === 'dock');
        if (d) tr.order = { type: 'move', x: d.x + 3, z: d.z + 3 };
      } else if (!tr.order) { g.cmdUnload(tr, N.target.x, N.target.z); }
    }
  }
}
