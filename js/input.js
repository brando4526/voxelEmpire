// Mouse/keyboard input, camera control, picking, selection, building placement and the 2D overlay.
import * as THREE from 'three';
import { BUILDINGS, UNITS } from './data.js';
import { buildingGeometry } from './models.js';
import { materials } from './voxel.js';
import { unitHeight } from './rigs.js';
import { play } from './audio.js';

const _v = new THREE.Vector3();
const RIGHT = new THREE.Vector3(1, 0, -1).normalize();
const DOWN = new THREE.Vector3(1, 0, 1).normalize(); // toward camera on ground
const HK = 'QWERTASDFGZXCVB';

export class Input {
  constructor(app) {
    this.app = app;
    this.mouse = { x: -1, y: -1, inside: false, ldown: false, mdown: false, sx: 0, sy: 0, drag: false };
    this.keys = new Set();
    this.groups = {};
    this.lastGroupKey = { k: null, t: 0 };
    this.lastClick = { t: 0, id: null };
    this.markers = [];
    this.flashes = [];
    this.ray = new THREE.Raycaster();
    this.idleIdx = 0;
    this.ghosts = [];
  }
  get game() { return this.app.game; }

  attach() {
    const c = this.app.renderer.domElement;
    c.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    window.addEventListener('mousemove', (e) => { this.mouse.inside = true; this.onMove(e); });
    document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) this.mouse.inside = false; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.app.zoomBy(e.deltaY > 0 ? 1 / 1.12 : 1.12); }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // ---------------------------------------------------------------- projection helpers
  ppu() { const cam = this.app.camera; return this.app.H / ((cam.top - cam.bottom) / cam.zoom); }
  toScreen(x, y, z) {
    _v.set(x, y, z).project(this.app.camera);
    return [(_v.x + 1) / 2 * this.app.W, (1 - _v.y) / 2 * this.app.H, _v.z];
  }
  screenToGround(mx, my) {
    const g = this.game;
    const ndc = new THREE.Vector2(mx / this.app.W * 2 - 1, -(my / this.app.H) * 2 + 1);
    this.ray.setFromCamera(ndc, this.app.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    let t = (1.2 - o.y) / d.y;
    const tEnd = (-0.7 - o.y) / d.y;
    const stepT = 0.04 / Math.hypot(d.x, d.z);
    let lastX = o.x + d.x * t, lastZ = o.z + d.z * t;
    for (; t <= tEnd; t += stepT) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const gy = g.groundY(x, z, true);
      if (y <= gy) return { x, y: gy, z };
      lastX = x; lastZ = z;
    }
    return { x: lastX, y: 0, z: lastZ };
  }
  pick(mx, my) {
    const g = this.game, ppu = this.ppu();
    let best = null, bd = 1e9;
    for (const u of g.units) {
      if (u.inside || !g.entityVisible(u)) continue;
      const h = unitHeight(u.def);
      const [sx, sy] = this.toScreen(u.x, u.y + h * 0.45, u.z);
      const rad = Math.max(10, Math.max(u.r * 1.4, h * 0.55) * ppu);
      const d = Math.hypot(sx - mx, sy - my);
      if (d < rad && d < bd) { bd = d; best = u; }
    }
    if (best) return best;
    const gp = this.screenToGround(mx, my);
    if (gp && g.inb(Math.floor(gp.x), Math.floor(gp.z))) {
      const id = g.occ[g.tileIdx(gp.x, gp.z)];
      const e = id ? g.entities.get(id) : null;
      if (e && g.entityVisible(e)) return e;
      for (const r of g.resources) if (r.rtype === 'carcass' && Math.hypot(r.x - gp.x, r.z - gp.z) < 0.8 && g.entityVisible(r)) return r;
    }
    // building silhouettes (screen-space boxes)
    let bb = null, bz = -1e9;
    for (const b of g.buildings) {
      if (!g.entityVisible(b)) continue;
      const h = b.size * 0.55 + 0.6;
      const pts = [[b.tx, b.tz], [b.tx + b.size, b.tz], [b.tx, b.tz + b.size], [b.tx + b.size, b.tz + b.size]];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [px, pz] of pts) for (const py of [b.y, b.y + h * b.mesh.scale.y]) { const [sx, sy] = this.toScreen(px, py, pz); x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
      const shrink = (x1 - x0) * 0.18;
      if (mx > x0 + shrink && mx < x1 - shrink && my > y0 && my < y1 - (y1 - y0) * 0.15 && b.x + b.z > bz) { bz = b.x + b.z; bb = b; }
    }
    return bb;
  }

  // ---------------------------------------------------------------- selection
  select(list, add = false) {
    const app = this.app;
    if (!add) app.sel = [];
    for (const e of list) if (e && e.alive && !app.sel.includes(e)) app.sel.push(e);
    // only one non-owned / building at a time
    const own = app.sel.filter(e => e.owner === this.game.human);
    if (own.some(e => e.kind === 'unit')) app.sel = own.filter(e => e.kind === 'unit');
    else if (app.sel.length > 1) app.sel = [app.sel[app.sel.length - 1]];
    app.cmdMode = 'main';
    app.targetMode = null;
    if (app.sel.length) play('select');
    app.selChanged = true;
  }
  ownSelUnits() { return this.app.sel.filter(e => e.kind === 'unit' && e.alive && e.owner === this.game.human && !e.inside); }

  // ---------------------------------------------------------------- mouse
  onDown(e) {
    const app = this.app;
    if (!app.game || app.game.over && !app.watching) return;
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    if (e.button === 1) { this.mouse.mdown = true; this.mouse.sx = e.clientX; this.mouse.sy = e.clientY; e.preventDefault(); return; }
    if (e.button === 2) { this.rightClick(e); return; }
    if (e.button !== 0) return;
    if (app.placing) {
      if (app.placing.wall) { app.placing.dragStart = this.ghostTile(); return; }
      this.placeAt(e.shiftKey); return;
    }
    if (app.targetMode) { this.targetClick(e); return; }
    this.mouse.ldown = true; this.mouse.sx = e.clientX; this.mouse.sy = e.clientY; this.mouse.drag = false;
  }
  onUp(e) {
    const app = this.app;
    if (e.button === 1) { this.mouse.mdown = false; return; }
    if (e.button !== 0) return;
    if (app.placing && app.placing.wall && app.placing.dragStart) { this.placeWall(e.shiftKey); return; }
    if (!this.mouse.ldown) return;
    this.mouse.ldown = false;
    if (this.mouse.drag) {
      const x0 = Math.min(this.mouse.sx, e.clientX), x1 = Math.max(this.mouse.sx, e.clientX);
      const y0 = Math.min(this.mouse.sy, e.clientY), y1 = Math.max(this.mouse.sy, e.clientY);
      const list = [];
      for (const u of this.game.units) {
        if (u.owner !== this.game.human || u.inside) continue;
        const [sx, sy] = this.toScreen(u.x, u.y + 0.3, u.z);
        if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) list.push(u);
      }
      if (list.length || !e.shiftKey) this.select(list, e.shiftKey);
      this.mouse.drag = false;
      return;
    }
    const t = this.pick(e.clientX, e.clientY);
    const now = performance.now();
    if (t && t.kind === 'unit' && t.owner === this.game.human && this.lastClick.id === t.id && now - this.lastClick.t < 350) {
      const list = this.game.units.filter(u => u.owner === t.owner && u.defId === t.defId && !u.inside && this.onScreen(u));
      this.select(list, false);
    } else if (e.shiftKey && t && this.app.sel.includes(t)) {
      this.app.sel = this.app.sel.filter(s => s !== t); this.app.selChanged = true;
    } else this.select(t ? [t] : [], e.shiftKey);
    this.lastClick = { t: now, id: t ? t.id : null };
  }
  onScreen(u) { const [sx, sy] = this.toScreen(u.x, u.y, u.z); return sx >= 0 && sy >= 0 && sx <= this.app.W && sy <= this.app.H - 190; }
  onMove(e) {
    const m = this.mouse;
    const dx = e.clientX - m.x, dy = e.clientY - m.y;
    m.x = e.clientX; m.y = e.clientY;
    if (m.mdown) {
      const ppu = this.ppu();
      this.app.pan(RIGHT.x * -dx / ppu + DOWN.x * -dy / (ppu * 0.5), RIGHT.z * -dx / ppu + DOWN.z * -dy / (ppu * 0.5));
    }
    if (m.ldown && !m.drag && Math.hypot(e.clientX - m.sx, e.clientY - m.sy) > 6) m.drag = true;
  }
  rightClick(e) {
    const app = this.app, g = this.game;
    if (app.placing) { this.cancelPlacing(); return; }
    if (app.targetMode) { app.targetMode = null; return; }
    const units = this.ownSelUnits();
    const t = this.pick(e.clientX, e.clientY);
    const gp = this.screenToGround(e.clientX, e.clientY);
    if (units.length) {
      if (t && !(t.kind === 'unit' && units.includes(t) && units.length === 1)) {
        g.cmdTarget(units, t);
        this.flashes.push({ e: t, t: 0.6 });
      } else if (gp) {
        const trs = units.filter(u => u.cargo && u.cargo.length);
        if (trs.length === units.length && g.landT[g.tileIdx(gp.x, gp.z)]) trs.forEach(u => g.cmdUnload(u, gp.x, gp.z));
        else g.cmdMove(units, gp.x, gp.z, false);
        this.markers.push({ x: gp.x, y: gp.y, z: gp.z, t: 0.6 });
      }
      play('move');
      return;
    }
    const bs = app.sel.filter(b => b.kind === 'building' && b.owner === g.human && b.def.trains.length);
    if (bs.length && gp) {
      for (const b of bs) g.cmdRally(b, t ? t.x : gp.x, t ? t.z : gp.z, t && t.kind === 'resource' ? t : (t && t.kind === 'building' && t.def.farm ? t : null));
      this.markers.push({ x: gp.x, y: gp.y, z: gp.z, t: 0.6 });
      play('click');
    }
  }
  targetClick(e) {
    const app = this.app, g = this.game;
    const gp = this.screenToGround(e.clientX, e.clientY);
    const units = this.ownSelUnits();
    if (app.targetMode === 'attackMove' && gp) { g.cmdMove(units, gp.x, gp.z, true); this.markers.push({ x: gp.x, y: gp.y, z: gp.z, t: 0.6, red: true }); }
    if (app.targetMode === 'unload' && gp) units.forEach(u => u.cargo && g.cmdUnload(u, gp.x, gp.z));
    if (app.targetMode === 'repair') { const t = this.pick(e.clientX, e.clientY); if (t) g.cmdTarget(units, t); }
    if (!e.shiftKey) app.targetMode = null;
    play('move');
  }

  // ---------------------------------------------------------------- placement
  startPlacing(type) {
    const app = this.app, p = this.game.human;
    this.cancelPlacing();
    const real = p.buildingType(type);
    const def = BUILDINGS[real];
    app.placing = { type, real, size: def.size, wall: !!def.wall, valid: false, tx: 0, tz: 0, dragStart: null, tiles: [] };
    this.ensureGhosts(1);
  }
  ensureGhosts(n) {
    const p = this.game.human, pl = this.app.placing;
    const geo = buildingGeometry(pl.real, p.style, p.tier, p.color);
    while (this.ghosts.length < n) {
      const mat = materials.ghost.clone();
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 3;
      this.app.scene.add(m); this.ghosts.push(m);
    }
    for (const g of this.ghosts) g.geometry = geo;
  }
  cancelPlacing() {
    for (const g of this.ghosts) this.app.scene.remove(g);
    this.ghosts = [];
    this.app.placing = null;
  }
  ghostTile() {
    const pl = this.app.placing;
    const gp = this.screenToGround(this.mouse.x, this.mouse.y);
    if (!gp) return null;
    return [Math.round(gp.x - pl.size / 2), Math.round(gp.z - pl.size / 2)];
  }
  updatePlacing() {
    const app = this.app, pl = app.placing, g = this.game;
    if (!pl) return;
    const t = this.ghostTile();
    if (!t) return;
    let tiles = [t];
    if (pl.wall && pl.dragStart) tiles = lineTiles(pl.dragStart, t).slice(0, 60);
    pl.tiles = tiles;
    this.ensureGhosts(tiles.length);
    const def = BUILDINGS[pl.real];
    tiles.forEach((tt, i) => {
      const m = this.ghosts[i];
      const ok = g.canPlace(g.human, pl.real, tt[0], tt[1]);
      const y = def.dock ? -0.1 : g.map.hgt[g.tileIdx(tt[0] + 0.5, tt[1] + 0.5)] * 0.25;
      m.position.set(tt[0] + pl.size / 2, (g.inb(tt[0], tt[1]) ? y : 0) + 0.01, tt[1] + pl.size / 2);
      m.material.color.setRGB(ok ? 0.7 : 1, ok ? 1 : 0.35, ok ? 0.7 : 0.35);
      m.visible = true;
    });
    for (let i = tiles.length; i < this.ghosts.length; i++) this.ghosts[i].visible = false;
    pl.valid = g.canPlace(g.human, pl.real, t[0], t[1]);
    pl.tx = t[0]; pl.tz = t[1];
  }
  placeAt(keep) {
    const app = this.app, g = this.game, pl = app.placing;
    if (!pl) return;
    const builders = this.ownSelUnits().filter(u => u.def.cls.includes('villager'));
    const r = g.cmdPlace(g.human, pl.type, pl.tx, pl.tz, builders);
    if (r.err) { app.hud.message(r.err, '#ff9a70'); play('error'); return; }
    play('click');
    if (!keep) this.cancelPlacing();
  }
  placeWall(keep) {
    const app = this.app, g = this.game, pl = app.placing;
    const builders = this.ownSelUnits().filter(u => u.def.cls.includes('villager'));
    let first = null, err = null;
    for (const t of pl.tiles) {
      const r = g.cmdPlace(g.human, pl.type, t[0], t[1], []);
      if (r.b) { if (!first) first = r.b; } else err = r.err;
    }
    if (first) for (const u of builders) { u.order = { type: 'build', target: first }; u.path = null; u.pathKey = null; }
    if (!first && err) { app.hud.message(err, '#ff9a70'); play('error'); }
    pl.dragStart = null;
    if (!keep) this.cancelPlacing();
  }

  // ---------------------------------------------------------------- keyboard
  onKey(e, down) {
    const app = this.app;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const k = e.key;
    if (down) this.keys.add(k); else { this.keys.delete(k); return; }
    if (!app.game || !app.inGame) return;
    const g = this.game;
    if (k === 'F10' || (k === 'Escape' && !app.placing && !app.targetMode && app.cmdMode === 'main')) { e.preventDefault(); app.hud.toggleMenu(); return; }
    if (k === 'Escape') { if (app.placing) this.cancelPlacing(); app.targetMode = null; app.cmdMode = 'main'; app.selChanged = true; return; }
    if (app.menuOpen) return;
    if (k === 'F3' || k === 'Pause') { e.preventDefault(); g.paused = !g.paused; return; }
    if (k === 'F2') { e.preventDefault(); app.hud.toggleProduction(); return; }
    if (k === 'F4') { e.preventDefault(); app.hud.toggleScores(); return; }
    if (k === 'Delete') { for (const s of app.sel.filter(s => s.owner === g.human)) g.cmdDelete(s); return; }
    if (/^[0-9]$/.test(k)) {
      if (e.ctrlKey) { e.preventDefault(); this.groups[k] = app.sel.slice(); app.hud.message(`Group ${k} assigned.`, '#e8e0c0'); return; }
      const list = (this.groups[k] || []).filter(x => x.alive && x.owner === g.human);
      this.select(list, e.shiftKey);
      const now = performance.now();
      if (this.lastGroupKey.k === k && now - this.lastGroupKey.t < 400) this.centerSel();
      this.lastGroupKey = { k, t: now };
      return;
    }
    if (k === 'h' || k === 'H') { const tc = g.buildings.find(b => b.owner === g.human && b.type === 'townCenter'); if (tc) { this.select([tc]); app.lookAt(tc.x, tc.z); } return; }
    if (k === '.' || k === ',') {
      const idle = g.units.filter(u => u.owner === g.human && u.def.cls.includes('villager') && !u.order && !u.inside);
      if (idle.length) { const u = idle[this.idleIdx++ % idle.length]; this.select([u]); app.lookAt(u.x, u.z); }
      return;
    }
    if (k === ' ') { e.preventDefault(); this.centerSel(); return; }
    const idx = HK.indexOf(k.toUpperCase());
    if (idx >= 0 && !e.ctrlKey && !e.altKey) app.hud.pressSlot(idx, e.shiftKey, true);
  }
  centerSel() {
    const s = this.app.sel.filter(e => e.alive);
    if (!s.length) return;
    let x = 0, z = 0; for (const e of s) { x += e.x; z += e.z; }
    this.app.lookAt(x / s.length, z / s.length);
  }

  update(dt) {
    const app = this.app;
    let mx = 0, mz = 0;
    const sp = 22 / app.camera.zoom * dt;
    const k = this.keys, m = this.mouse;
    let sx = 0, sy = 0;
    if (k.has('ArrowLeft')) sx -= 1; if (k.has('ArrowRight')) sx += 1; if (k.has('ArrowUp')) sy -= 1; if (k.has('ArrowDown')) sy += 1;
    if (m.inside && !m.mdown && document.hasFocus() && app.edgeScroll && !app.menuOpen) {
      if (m.x <= 4) sx -= 1; if (m.x >= app.W - 5) sx += 1; if (m.y <= 4) sy -= 1; if (m.y >= app.H - 5) sy += 1;
    }
    if (sx || sy) { mx = (RIGHT.x * sx + DOWN.x * sy * 1.4) * sp; mz = (RIGHT.z * sx + DOWN.z * sy * 1.4) * sp; app.pan(mx, mz); }
    this.updatePlacing();
    for (const mk of this.markers) mk.t -= dt;
    this.markers = this.markers.filter(mk => mk.t > 0);
    for (const f of this.flashes) f.t -= dt;
    this.flashes = this.flashes.filter(f => f.t > 0);
  }

  // ---------------------------------------------------------------- overlay
  drawOverlay(ctx) {
    const app = this.app, g = this.game, ppu = this.ppu();
    ctx.clearRect(0, 0, app.W, app.H);
    const ell = (x, y, z, r, col, lw = 1.6) => {
      const [sx, sy] = this.toScreen(x, y, z);
      ctx.beginPath(); ctx.ellipse(sx, sy, r * ppu * 1.25, r * ppu * 0.62, 0, 0, Math.PI * 2);
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
    };
    const bar = (sx, sy, w, f, col = null) => {
      ctx.fillStyle = '#000'; ctx.fillRect(sx - w / 2 - 1, sy - 1, w + 2, 6);
      ctx.fillStyle = '#7a1008'; ctx.fillRect(sx - w / 2, sy, w, 4);
      ctx.fillStyle = col || (f > 0.5 ? '#4fe03a' : f > 0.25 ? '#e8d030' : '#e83a20'); ctx.fillRect(sx - w / 2, sy, w * Math.max(0, f), 4);
    };
    const diamond = (b, col, lw = 2) => {
      const pts = [[b.tx, b.tz], [b.tx + b.size, b.tz], [b.tx + b.size, b.tz + b.size], [b.tx, b.tz + b.size]].map(([x, z]) => this.toScreen(x, b.y + 0.02, z));
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath();
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
    };
    for (const e of app.sel) {
      if (!e.alive) continue;
      const own = e.owner === g.human, col = e.owner && e.owner.gaia ? '#f0e070' : own ? '#ffffff' : (e.owner && g.human.isAlly(e.owner) ? '#80c0ff' : '#ff5040');
      if (e.kind === 'unit') {
        if (e.inside) continue;
        ell(e.x, e.y + 0.02, e.z, e.r + 0.08, col);
        const max = e.owner.stats(e.defId).hp;
        const [sx, sy] = this.toScreen(e.x, e.y + unitHeight(e.def) + 0.15, e.z);
        bar(sx, sy, Math.max(24, e.r * ppu * 2), e.hp / max);
        if (e.def.cls.includes('priest') && e.faith < 1) bar(sx, sy + 6, Math.max(24, e.r * ppu * 2), e.faith, '#60a0ff');
      } else if (e.kind === 'building') {
        diamond(e, col);
        const max = e.owner.stats(e.type).hp;
        const [sx, sy] = this.toScreen(e.x, e.y + e.size * 0.45 + 0.5, e.z);
        bar(sx, sy, Math.max(36, e.size * ppu * 0.9), e.hp / max);
        if (!e.built) bar(sx, sy + 7, Math.max(36, e.size * ppu * 0.9), e.progress / e.def.time, '#60a0ff');
        if (own && e.rally) {
          const [ax, ay] = this.toScreen(e.x, e.y + 0.1, e.z), [bx, by] = this.toScreen(e.rally.x, g.groundY(e.rally.x, e.rally.z), e.rally.z);
          ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = '#5a4030'; ctx.fillRect(bx - 1, by - 22, 3, 22);
          ctx.fillStyle = '#' + g.human.color.toString(16).padStart(6, '0'); ctx.fillRect(bx + 2, by - 22, 12, 8);
        }
      } else if (e.kind === 'resource') {
        ell(e.x, e.y + 0.02, e.z, 0.6, '#f0e070');
      }
    }
    // production progress over own buildings (selected or not)
    for (const b of g.buildings) {
      if (b.owner !== g.human || !b.alive || !b.built || !b.queue.length) continue;
      const q = b.queue[0];
      const [sx, sy] = this.toScreen(b.x, b.y + b.size * 0.45 + 0.5, b.z);
      if (sx < -60 || sy < -60 || sx > app.W + 60 || sy > app.H + 60) continue;
      bar(sx, sy + 7, Math.max(36, b.size * ppu * 0.9), q.blocked ? 1 : q.t / q.total, q.blocked ? '#e8803a' : q.kind === 'tech' ? '#d08cff' : '#f0c840');
    }
    // hover damaged own units: light bars
    for (const f of this.flashes) {
      const e = f.e; if (!e.alive) continue;
      const on = Math.floor(f.t * 10) % 2 === 0;
      if (!on) continue;
      if (e.kind === 'building') diamond(e, '#7cff6a', 3); else ell(e.x, (e.y || 0) + 0.02, e.z, (e.r || 0.5) + 0.12, '#7cff6a', 3);
    }
    for (const mk of this.markers) {
      const f = mk.t / 0.6;
      ell(mk.x, mk.y + 0.02, mk.z, 0.15 + f * 0.5, mk.red ? `rgba(255,90,60,${f})` : `rgba(120,255,100,${f})`, 2.5);
    }
    // placement footprints
    const pl = app.placing;
    if (pl) {
      for (const t of pl.tiles) {
        const ok = g.canPlace(g.human, pl.real, t[0], t[1]);
        const y = BUILDINGS[pl.real].dock ? -0.12 : (g.inb(t[0], t[1]) ? g.map.hgt[t[0] + t[1] * g.n] * 0.25 : 0);
        diamond({ tx: t[0], tz: t[1], size: pl.size, y }, ok ? '#7cff6a' : '#ff4a3a', 2);
      }
    }
    if (this.mouse.ldown && this.mouse.drag) {
      const x0 = Math.min(this.mouse.sx, this.mouse.x), y0 = Math.min(this.mouse.sy, this.mouse.y);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, Math.abs(this.mouse.x - this.mouse.sx), Math.abs(this.mouse.y - this.mouse.sy));
    }
    if (app.targetMode) {
      ctx.fillStyle = '#ffe080'; ctx.font = 'bold 15px Georgia, serif';
      ctx.fillText(app.targetMode === 'attackMove' ? 'Choose destination (attack-move)' : app.targetMode === 'unload' ? 'Choose unload point' : 'Choose target', this.mouse.x + 16, this.mouse.y + 4);
    }
  }
}

function lineTiles(a, b) {
  const out = [];
  let [x0, z0] = a; const [x1, z1] = b;
  const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0), sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1;
  let err = dx - dz;
  for (let i = 0; i < 200; i++) {
    out.push([x0, z0]);
    if (x0 === x1 && z0 === z1) break;
    const e2 = 2 * err;
    if (e2 > -dz) { err -= dz; x0 += sx; }
    else if (e2 < dx) { err += dx; z0 += sz; }
  }
  return out;
}
