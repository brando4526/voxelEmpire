// Player state: resources, age, technologies, stat modifiers.
import { UNITS, BUILDINGS, TECHS, LINES, LINE_REQ, CIVS, AGE_BUILDINGS, PLAYER_COLORS } from './data.js';

export class Player {
  constructor(game, id, cfg) {
    this.game = game;
    this.id = id;
    this.name = cfg.name;
    this.civId = cfg.civ;
    this.civ = CIVS[cfg.civ] || CIVS.greek;
    this.colorIdx = cfg.color;
    this.color = PLAYER_COLORS[cfg.color] ? PLAYER_COLORS[cfg.color].hex : 0x888888;
    this.team = cfg.team || 0;
    this.human = !!cfg.human;
    this.gaia = !!cfg.gaia;
    this.difficulty = cfg.difficulty || 'moderate';
    this.res = { food: 0, wood: 0, gold: 0, stone: 0 };
    this.age = 1;
    this.techs = new Set();
    this.researching = new Set();
    this.lines = {};
    for (const l of Object.keys(LINES)) this.lines[l] = 0;
    this.enabledLines = new Set();
    this.flags = new Set();
    this.statCache = {};
    this.gatherMul = { food: 1, wood: 1, gold: 1, stone: 1 };
    this.farmBonus = 0;
    this.alive = true;
    this.pop = 0;
    this.popCap = 0;
    this.score = { kills: 0, losses: 0, razed: 0, lostB: 0, gathered: 0, techs: 0, explored: 0 };
    this.wonderTimer = null;
    this.recomputeGather();
  }
  get tier() { return this.age <= 2 ? 0 : this.age === 3 ? 1 : 2; }
  get style() { return this.civ.style; }
  isEnemy(o) {
    if (!o || o === this) return false;
    if (this.gaia || o.gaia) return false;
    return this.team === 0 || this.team !== o.team;
  }
  isAlly(o) { return o === this || (!this.gaia && !o.gaia && this.team !== 0 && this.team === o.team); }

  allEffects() {
    const list = [...this.civ.effects];
    for (const t of this.techs) list.push(...TECHS[t].effects);
    return list;
  }
  recomputeGather() {
    this.gatherMul = { food: 1, wood: 1, gold: 1, stone: 1 };
    this.farmBonus = 0;
    for (const e of this.allEffects()) {
      if (e.gather) {
        if (e.gather === 'all') for (const k in this.gatherMul) this.gatherMul[k] *= e.mul;
        else this.gatherMul[e.gather] *= e.mul;
      }
      if (e.farm) this.farmBonus += e.farm;
    }
  }
  stats(id) {
    let s = this.statCache[id];
    if (s) return s;
    const d = UNITS[id] || BUILDINGS[id];
    s = {
      hp: d.hp, atk: d.atk || 0, armor: d.armor || 0, parmor: d.parmor || 0, range: d.range || 0, minRange: d.minRange || 0,
      rof: d.rof || 1.5, speed: d.speed || 0, los: d.los || 4, pop: d.pop !== undefined ? d.pop : 0, splash: d.splash || 0,
      convert: 1, rejuv: 1, heal: 1, atkBuildings: 1, capacity: d.capacity || 0,
    };
    const cls = d.cls || (d.tower ? ['building', 'tower'] : ['building']);
    for (const e of this.allEffects()) {
      if (!e.cls || !e.stat) continue;
      if (!cls.some(c => e.cls.includes(c))) continue;
      if (e.add) s[e.stat] += e.add;
      if (e.mul) s[e.stat] *= e.mul;
    }
    s.hp = Math.round(s.hp);
    this.statCache[id] = s;
    return s;
  }
  canAfford(cost, mul = 1) {
    return this.res.food >= cost.food * mul && this.res.wood >= cost.wood * mul && this.res.gold >= cost.gold * mul && this.res.stone >= cost.stone * mul;
  }
  missing(cost) {
    for (const k of ['food', 'wood', 'gold', 'stone']) if (this.res[k] < cost[k]) return k;
    return null;
  }
  pay(cost, mul = 1) { for (const k of ['food', 'wood', 'gold', 'stone']) this.res[k] -= cost[k] * mul; }
  refund(cost, mul = 1) { for (const k of ['food', 'wood', 'gold', 'stone']) this.res[k] += cost[k] * mul; }

  lineUnit(line) { return LINES[line][Math.min(this.lines[line], LINES[line].length - 1)]; }
  lineAvailable(line) {
    if (this.civ.disabled.has(line)) return false;
    const r = LINE_REQ[line];
    if (!r) return true;
    if (this.age < r.age) return false;
    if (r.tech && !this.techs.has(r.tech) && !this.enabledLines.has(line)) return false;
    return true;
  }
  // tech state: 'done' | 'researching' | 'locked' | 'available' | 'disabled'
  techState(id) {
    const t = TECHS[id];
    if (!t) return 'disabled';
    if (this.civ.disabled.has(id)) return 'disabled';
    if (this.techs.has(id)) return 'done';
    if (this.researching.has(id)) return 'researching';
    if (t.effects.some(e => e.age) && this.age !== t.age) return this.age > t.age ? 'done' : 'locked';
    if (this.age < t.age) return 'locked';
    for (const r of t.req) if (!this.techs.has(r)) return 'locked';
    // line upgrades require the line exist & be unlocked
    const le = t.effects.find(e => e.line);
    if (le && (this.civ.disabled.has(le.line) || this.lines[le.line] >= le.level)) return this.lines[le.line] >= le.level ? 'done' : 'disabled';
    return 'available';
  }
  ageReqMet(targetAge) {
    const r = AGE_BUILDINGS[targetAge];
    if (!r) return true;
    const have = new Set();
    for (const b of this.game.buildings) if (b.owner === this && b.built && r.from.includes(b.type)) have.add(b.type);
    return have.size >= r.need;
  }
  hasBuilt(type) { return this.game.buildings.some(b => b.owner === this && b.built && b.type === type); }
  buildingAvailable(type) {
    // type is building id or a line ('tower','wall')
    if (type === 'tower' || type === 'wall') return this.lineAvailable(type);
    const d = BUILDINGS[type];
    if (!d || this.civ.disabled.has(type)) return false;
    if (this.age < d.age) return false;
    for (const r of d.req) if (!this.hasBuilt(r)) return false;
    return true;
  }
  buildingType(type) { return type === 'tower' || type === 'wall' ? this.lineUnit(type) : type; }
}
