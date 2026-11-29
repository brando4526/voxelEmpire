// HUD: top bar, info panel, command grid, tooltips, minimap, messages, menus, end screen.
import { UNITS, BUILDINGS, TECHS, LINES, BUILD_MENU, AGES, AGE_BUILDINGS } from './data.js';
import { unitIcon, buildingIcon, techIcon, glyphIcon, resourceIcon } from './icons.js';
import { minimapColor, TER } from './map.js';
import { play } from './audio.js';

const HK = 'QWERTASDFGZXCVB';
const RES = ['food', 'wood', 'gold', 'stone'];
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const rateOf = (p) => p.ai ? p.ai.trainBonus : 1;
const qName = (q) => q.kind === 'unit' ? UNITS[q.unitId].name : TECHS[q.id].name;
const qLeft = (q, p) => Math.max(0, q.total - q.t) / rateOf(p);
const queueLeft = (b) => b.queue.reduce((s, q) => s + qLeft(q, b.owner), 0);
const fmtT = (s) => { s = Math.max(0, Math.ceil(s)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`; };
const ageOf = (q) => q.kind === 'tech' && (TECHS[q.id].effects.find(x => x.age) || {}).age;

export class HUD {
  constructor(app) {
    this.app = app;
    this.el = (id) => document.getElementById(id);
    this.slots = [];
    this.cmdKey = '';
    this.infoT = 0; this.mmT = 0; this.scoreT = 0; this.prodT = 0;
    this.slotProg = [];
    this.prodOn = true;
    this.msgs = this.el('msgs');
    document.querySelectorAll('.ricon').forEach(c => resourceIcon(c, c.dataset.res));
    this.tooltip = this.el('tooltip');
    this.mm = this.el('minimap');
    this.mmCtx = this.mm.getContext('2d');
    this.mmBase = null;
    this.el('btnMenu').onclick = () => this.toggleMenu();
    this.el('btnScores').onclick = () => this.toggleScores();
    this.el('btnProd').onclick = () => this.toggleProduction();
    this.el('gmResume').onclick = () => this.toggleMenu(false);
    this.el('gmSpeed').onchange = (e) => { if (app.game) app.game.speed = parseFloat(e.target.value); };
    this.el('gmQuit').onclick = () => { this.toggleMenu(false); app.quitToMenu(); };
    this.el('gmRestart').onclick = () => { this.toggleMenu(false); app.restart(); };
    this.el('endMenu').onclick = () => { this.el('endScreen').classList.add('hidden'); app.quitToMenu(); };
    this.el('endContinue').onclick = () => { this.el('endScreen').classList.add('hidden'); app.watching = true; if (app.game) { app.game.over = false; app.game.ended = true; } };
    this.setupMinimap();
  }
  get game() { return this.app.game; }

  reset() {
    this.mmBase = null; this.cmdKey = ''; this.msgs.innerHTML = '';
    this.el('scorePanel').classList.add('hidden');
    this.el('endScreen').classList.add('hidden');
    this.el('gameMenu').classList.add('hidden');
    this.el('gmSpeed').value = String(this.game.speed);
  }

  message(text, color = '#ffe9a8') {
    const d = document.createElement('div');
    d.className = 'msg'; d.textContent = text; d.style.color = color;
    this.msgs.appendChild(d);
    while (this.msgs.children.length > 6) this.msgs.removeChild(this.msgs.firstChild);
    setTimeout(() => { d.style.opacity = '0'; }, 6000);
    setTimeout(() => d.remove(), 7200);
  }
  toggleMenu(force) {
    const m = this.el('gameMenu');
    const open = force !== undefined ? force : m.classList.contains('hidden');
    m.classList.toggle('hidden', !open);
    this.app.menuOpen = open;
    if (this.game && !this.game.ended) this.game.paused = open;
  }
  toggleScores() { this.el('scorePanel').classList.toggle('hidden'); this.scoreT = 0; }
  toggleProduction() { this.prodOn = !this.prodOn; this.el('btnProd').classList.toggle('off', !this.prodOn); this.prodT = 0; }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.game; if (!g) return;
    const p = g.human;
    for (const r of RES) this.el('r-' + r).lastChild.textContent = Math.floor(p.res[r]);
    this.el('r-pop').lastChild.textContent = `${p.pop}/${p.popCap}`;
    this.el('r-pop').style.color = p.pop >= p.popCap ? '#ff8060' : '';
    this.el('ageLabel').textContent = this.ageText(p);
    const t = Math.floor(g.time); this.el('clock').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    this.el('pauseLabel').classList.toggle('hidden', !g.paused || this.app.menuOpen);
    // wonder timers
    const wt = g.players.filter(q => !q.gaia && q.wonderTimer !== null && q.alive);
    this.el('wonderTimers').innerHTML = wt.map(q => `<div style="color:${hex(q.color)}">${q.name} Wonder: ${Math.ceil(q.wonderTimer)}s</div>`).join('');
    // selection cleanup
    const app = this.app;
    const before = app.sel.length;
    app.sel = app.sel.filter(e => e.alive && !(e.kind === 'unit' && e.inside) && (e.kind !== 'unit' || e.owner === g.human || g.isVisible(e.x, e.z)));
    if (app.sel.length !== before) app.selChanged = true;
    this.infoT -= dt; this.mmT -= dt; this.scoreT -= dt; this.prodT -= dt;
    if (app.selChanged || this.infoT <= 0) { this.renderInfo(); this.infoT = 0.2; }
    this.renderCommands(app.selChanged);
    app.selChanged = false;
    this.slots.forEach((c, i) => {
      const bar = this.slotProg[i];
      if (bar) { const f = c.prog(); bar.style.width = f == null ? '0' : `${Math.min(1, f) * 100}%`; }
    });
    if (this.prodT <= 0) { this.renderProduction(); this.prodT = 0.25; }
    if (this.mmT <= 0) { this.renderMinimap(); this.mmT = 0.25; }
    if (this.scoreT <= 0 && !this.el('scorePanel').classList.contains('hidden')) { this.renderScores(); this.scoreT = 1; }
  }

  ageText(p) {
    const g = this.game;
    for (const b of g.buildings) {
      if (b.owner !== p || !b.queue.length) continue;
      const q = b.queue.find(ageOf);
      if (!q) continue;
      const name = AGES[ageOf(q)].name;
      return q === b.queue[0] ? `${AGES[p.age].name} — Advancing to ${name}: ${Math.floor(q.t / q.total * 100)}% (${fmtT(qLeft(q, p))})` : `${AGES[p.age].name} — ${name} queued`;
    }
    return AGES[p.age].name;
  }

  // ---------------------------------------------------------------- production overview
  renderProduction() {
    const g = this.game, p = g.human, panel = this.el('prodPanel');
    const list = this.prodOn ? g.buildings.filter(b => b.owner === p && b.alive && b.built && b.queue.length) : [];
    if (!list.length) { panel.classList.add('hidden'); this.prodRows = []; return; }
    list.sort((a, b) => (a.queue[0].kind === 'tech' ? 0 : 1) - (b.queue[0].kind === 'tech' ? 0 : 1) || qLeft(a.queue[0], p) - qLeft(b.queue[0], p));
    const rows = list.slice(0, 10);
    this.prodRows = rows;
    let html = `<div class="prod-title">Production</div>`;
    html += rows.map((b, i) => {
      const q = b.queue[0], f = q.t / q.total;
      const icon = q.kind === 'unit' ? unitIcon(q.unitId, p.style, p.color) : techIcon(q.id, p);
      const cls = q.blocked ? 'blocked' : q.kind;
      const more = b.queue.length > 1 ? ` <span class="pmore">+${b.queue.length - 1}</span>` : '';
      return `<div class="prow" data-i="${i}" title="${b.def.name} — click to select (queue ${fmtT(queueLeft(b))})"><img src="${icon}"><div class="pbody"><div class="pname">${qName(q)}${more}</div><div class="pbar"><div class="${cls}" style="width:${Math.min(1, f) * 100}%"></div></div></div><div class="ptime">${q.blocked ? 'Housing' : fmtT(qLeft(q, p))}</div></div>`;
    }).join('');
    if (list.length > rows.length) html += `<div class="pmore">+${list.length - rows.length} more buildings</div>`;
    panel.innerHTML = html;
    panel.classList.remove('hidden');
    panel.querySelectorAll('.prow').forEach(d => d.onmousedown = (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const b = this.prodRows[+d.dataset.i];
      if (!b || !b.alive) return;
      if (ev.target.tagName === 'IMG' && b.queue.length) { g.cmdCancel(b, 0); play('click'); this.renderProduction(); this.renderInfo(); return; }
      this.app.input.select([b]); this.app.lookAt(b.x, b.z); play('click');
    });
  }

  // ---------------------------------------------------------------- info panel
  iconFor(e) {
    const g = this.game;
    if (e.kind === 'unit') return unitIcon(e.defId, e.owner.gaia ? 'greek' : e.owner.style, e.owner.color);
    if (e.kind === 'building') return buildingIcon(e.type, e.owner.style, e.owner.tier, e.owner.color);
    const map = { tree: 'axe', pine: 'axe', palm: 'axe', bush: 'wheat', gold: 'coin', stone: 'pick', fish: 'wheat', carcass: 'wheat' };
    return glyphIcon(map[e.rtype] || 'star', '#5a7a3a', '#2a3a14');
  }
  renderInfo() {
    const g = this.game, app = this.app, el = this.el('info');
    const sel = app.sel;
    if (!sel.length) { el.innerHTML = ''; return; }
    if (sel.length > 1) {
      el.innerHTML = `<div class="multi">${sel.slice(0, 60).map((u, i) => {
        const max = u.owner.stats(u.defId).hp;
        return `<div class="mitem" data-i="${i}" title="${u.def.name}"><img src="${this.iconFor(u)}"><div class="hp"><div style="width:${Math.max(0, u.hp / max * 100)}%"></div></div></div>`;
      }).join('')}</div>`;
      el.querySelectorAll('.mitem').forEach(d => d.onclick = (ev) => {
        const u = sel[+d.dataset.i];
        if (ev.shiftKey) { app.sel = app.sel.filter(s => s !== u); } else app.sel = [u];
        app.selChanged = true;
      });
      return;
    }
    const e = sel[0];
    let html = `<div class="info-wrap"><div class="portrait"><img src="${this.iconFor(e)}"></div><div class="info-main">`;
    if (e.kind === 'unit') {
      const st = e.owner.stats(e.defId);
      html += `<div class="info-name">${e.def.name}</div><div class="info-owner" style="color:${e.owner.gaia ? '#e8e0c0' : hex(e.owner.color)}">${e.owner.gaia ? 'Wildlife' : e.owner.name + ' — ' + e.owner.civ.name}</div>`;
      html += `<div class="hpbar"><div style="width:${Math.max(0, e.hp / st.hp * 100)}%"></div></div><div class="hptext">${Math.ceil(e.hp)} / ${st.hp}</div>`;
      html += `<div class="stats">`;
      if (st.atk > 0) html += `<span>Attack: <b>${Math.round(st.atk)}</b></span>`;
      html += `<span>Armor: <b>${st.armor}</b></span><span>Pierce: <b>${st.parmor}</b></span>`;
      if (st.range >= 1) html += `<span>Range: <b>${Math.round(st.range)}</b></span>`;
      if (e.def.cls.includes('priest')) html += `<span>Range: <b>${Math.round(st.range)}</b></span><span>Faith: <b>${Math.floor(e.faith * 100)}%</b></span>`;
      if (e.carry && e.carry.amt > 0) html += `<span>Carrying: <b>${Math.floor(e.carry.amt)} ${e.carry.res}</b></span>`;
      if (e.cargo) html += `<span>Cargo: <b>${e.cargo.length}/${st.capacity}</b></span>`;
      html += `</div>`;
      if (e.def.cls.includes('villager') && e.order) html += `<div class="info-desc">${this.orderText(e)}</div>`;
    } else if (e.kind === 'building') {
      const st = e.owner.stats(e.type);
      html += `<div class="info-name">${e.def.name}</div><div class="info-owner" style="color:${hex(e.owner.color)}">${e.owner.name} — ${e.owner.civ.name}</div>`;
      html += `<div class="hpbar"><div style="width:${Math.max(0, e.hp / st.hp * 100)}%"></div></div><div class="hptext">${Math.ceil(e.hp)} / ${st.hp}</div>`;
      html += `<div class="stats">`;
      if (!e.built) html += `<span>Under construction: <b>${Math.floor(e.progress / e.def.time * 100)}%</b></span>`;
      if (e.def.farm) html += `<span>Food: <b>${Math.floor(e.food)}</b></span>`;
      if (st.atk) html += `<span>Attack: <b>${st.atk}</b></span><span>Range: <b>${Math.round(st.range)}</b></span>`;
      html += `<span>Armor: <b>${st.armor}</b></span>`;
      if (e.def.pop) html += `<span>Housing: <b>+${e.def.pop}</b></span>`;
      if (e.type === 'townCenter' && e.owner === g.human) {
        const next = e.owner.age + 1;
        const r = AGE_BUILDINGS[next];
        if (r) {
          const have = new Set(g.buildings.filter(b => b.owner === e.owner && b.built && r.from.includes(b.type)).map(b => b.type));
          html += `<span>Next age needs ${r.need} of: <b>${r.from.map(t => BUILDINGS[t].name).join(', ')}</b> (${have.size}/${r.need})</span>`;
        }
      }
      html += `</div>`;
      if (e.queue.length && e.owner === g.human) {
        html += `</div><div class="queue-col"><div class="queue">`;
        const groups = [];
        e.queue.forEach((q, i) => { const k = q.kind + (q.unitId || q.id); if (groups.length && groups[groups.length - 1].k === k && i > 0) groups[groups.length - 1].n++; else groups.push({ k, q, i, n: 1 }); });
        groups.forEach((gr, gi) => {
          const q = gr.q;
          const icon = q.kind === 'unit' ? unitIcon(q.unitId, e.owner.style, e.owner.color) : techIcon(q.id, e.owner);
          const prog = gi === 0 ? `<div class="prog" style="width:${q.t / q.total * 100}%"></div>` : '';
          html += `<div class="qitem ${gi === 0 ? 'first' : ''}" data-i="${gr.i + gr.n - 1}" title="Click to cancel"><img src="${icon}">${prog}${gr.n > 1 ? `<div class="cnt">${gr.n}</div>` : ''}</div>`;
        });
        const q0 = e.queue[0];
        html += `<div class="qinfo"><div>${q0.kind === 'unit' ? 'Training' : 'Researching'} <b>${qName(q0)}</b></div>`;
        html += `<div>${Math.floor(q0.t / q0.total * 100)}% · ${q0.blocked ? 'waiting' : `${fmtT(qLeft(q0, e.owner))} left`}</div>`;
        if (e.queue.length > 1) html += `<div>Queue: ${e.queue.length} items, ${fmtT(queueLeft(e))}</div>`;
        html += `</div></div>`;
        if (e.queue[0].blocked) html += `<div class="info-desc">Waiting for housing…</div>`;
      }
    } else {
      const names = { tree: 'Tree', pine: 'Pine Tree', palm: 'Palm Tree', bush: 'Berry Bush', gold: 'Gold Mine', stone: 'Stone Mine', fish: 'Fish', carcass: 'Carcass' };
      html += `<div class="info-name">${names[e.rtype]}</div><div class="stats"><span>${e.res[0].toUpperCase() + e.res.slice(1)}: <b>${Math.floor(e.amount)}</b></span></div>`;
    }
    html += `</div></div>`;
    el.innerHTML = html;
    // mousedown, not click: the panel re-renders every 0.2s, which would drop the click between press and release
    el.querySelectorAll('.qitem').forEach(d => d.onmousedown = (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      if (ev.button !== 0) return;
      g.cmdCancel(e, +d.dataset.i); play('click'); this.app.selChanged = true; this.renderInfo();
    });
  }
  orderText(u) {
    const o = u.order;
    if (!o) return '';
    if (o.type === 'gather') {
      const t = o.target; const kind = t.kind === 'building' ? 'Farmer' : t.kind === 'unit' || t.rtype === 'carcass' ? 'Hunter' : { tree: 'Lumberjack', pine: 'Lumberjack', palm: 'Lumberjack', bush: 'Forager', gold: 'Gold Miner', stone: 'Stone Miner', fish: 'Fisherman' }[t.rtype];
      return kind || 'Gatherer';
    }
    return { build: 'Builder', repair: 'Repairer', move: 'Moving', attack: 'Attacking' }[o.type] || '';
  }

  // ---------------------------------------------------------------- commands
  buildCommandList() {
    const g = this.game, app = this.app, p = g.human;
    const sel = app.sel.filter(e => e.alive);
    const cmds = new Array(15).fill(null);
    if (!sel.length || sel[0].owner !== p) return cmds;
    const e = sel[0];
    if (e.kind === 'unit') {
      const units = sel.filter(s => s.kind === 'unit');
      const vill = units.some(u => u.def.cls.includes('villager'));
      if (vill && app.cmdMode !== 'main') {
        const page = app.cmdMode === 'build1' ? 0 : 1;
        BUILD_MENU[page].forEach((type, i) => {
          const real = p.buildingType(type), def = BUILDINGS[real];
          const avail = p.buildingAvailable(type);
          let req = '';
          if (!avail) {
            if (type === 'tower') req = 'Research Watch Tower at the Granary (Tool Age).';
            else if (type === 'wall') req = 'Research Small Wall at the Granary (Tool Age).';
            else if (p.civ.disabled.has(type)) req = 'Not available to your civilization.';
            else if (p.age < def.age) req = `Requires the ${AGES[def.age].name}.`;
            else req = `Requires: ${def.req.map(r => BUILDINGS[r].name).join(', ')}.`;
          }
          cmds[i] = { icon: buildingIcon(real, p.style, p.tier, p.color), name: def.name, cost: def.cost, desc: avail ? `HP ${def.hp}.` + (def.pop ? ` Supports ${def.pop} population.` : '') + (def.drop.length ? ` Accepts ${def.drop.join(', ')}.` : '') : req, disabled: !avail, act: () => app.input.startPlacing(type) };
        });
        cmds[14] = { icon: glyphIcon('back'), name: 'Back', act: () => { app.cmdMode = 'main'; } };
        return cmds;
      }
      if (vill) {
        cmds[0] = { icon: glyphIcon('house', '#6a8a4a', '#2a3a14'), name: 'Build (Economic)', desc: 'Houses, Granary, Storage Pit, Dock, Farm, Tower, Wall.', act: () => { app.cmdMode = 'build1'; } };
        cmds[1] = { icon: glyphIcon('sword2', '#9a3a28', '#4a1810'), name: 'Build (Military & Advanced)', desc: 'Archery Range, Stable, Market, Temple, Academy, Wonder…', act: () => { app.cmdMode = 'build2'; } };
        cmds[2] = { icon: glyphIcon('hammer'), name: 'Repair', desc: 'Right-click a damaged building, ship or siege weapon.', act: () => { app.targetMode = 'repair'; } };
      }
      if (units.some(u => this.game.isMilitary(u))) cmds[5] = { icon: glyphIcon('attackMove', '#9a3a28', '#4a1810'), name: 'Attack Move', desc: 'Move and engage any enemy on the way.', act: () => { app.targetMode = 'attackMove'; } };
      if (units.some(u => u.cargo && u.cargo.length)) {
        cmds[6] = { icon: glyphIcon('down', '#2a4a8a', '#101a3a'), name: 'Unload', desc: 'Choose a shore location to unload units.', act: () => { app.targetMode = 'unload'; } };
      }
      cmds[13] = { icon: glyphIcon('stop'), name: 'Stop', act: () => g.cmdStop(units) };
      cmds[14] = { icon: glyphIcon('del'), name: 'Delete', del: true, desc: 'Kill the selected unit(s). (Delete key)', act: () => units.forEach(u => g.cmdDelete(u)) };
      return cmds;
    }
    if (e.kind === 'building') {
      let i = 0;
      if (e.built) {
        for (const line of e.def.trains) {
          if (!p.lineAvailable(line) || i >= 14) continue;
          const uid = p.lineUnit(line), def = UNITS[uid];
          const st = p.stats(uid);
          const queued = e.queue.filter(q => q.kind === 'unit' && q.line === line).length;
          cmds[i++] = { icon: unitIcon(uid, p.style, p.color), name: `Train ${def.name}`, cost: def.cost, count: queued,
            prog: () => { const q = e.queue[0]; return q && q.kind === 'unit' && q.line === line ? q.t / q.total : null; },
            desc: `HP ${st.hp}${st.atk ? `, Attack ${Math.round(st.atk)}` : ''}, Armor ${st.armor}${st.range >= 1 ? `, Range ${Math.round(st.range)}` : ''}.`,
            act: (shift) => { for (let k = 0; k < (shift ? 5 : 1); k++) { const err = g.cmdTrain(e, line); if (err) { this.message(err, '#ff9a70'); play('error'); break; } else play('click'); } } };
        }
        for (const id of e.def.research) {
          const st = p.techState(id);
          const isQ = (q) => q.kind === 'tech' && q.id === id;
          const queuedHere = e.queue.some(isQ);
          if ((st !== 'available' && !queuedHere) || i >= 14) continue;
          const t = TECHS[id];
          if (queuedHere) {
            cmds[i++] = { icon: techIcon(id, p), name: `${t.name} (in progress)`, active: true, noKey: true, desc: 'Researching — click to cancel.',
              prog: () => { const q = e.queue[0]; return q && isQ(q) ? q.t / q.total : 0; },
              act: () => { const j = e.queue.findIndex(isQ); if (j >= 0) { g.cmdCancel(e, j); play('click'); } } };
            continue;
          }
          const ageE = t.effects.find(x => x.age);
          let desc = t.desc;
          if (ageE && !p.ageReqMet(ageE.age)) desc += ` Requires 2 buildings: ${AGE_BUILDINGS[ageE.age].from.map(x => BUILDINGS[x].name).join(', ')}.`;
          cmds[i++] = { icon: techIcon(id, p), name: t.name, cost: t.cost, desc, act: () => { const err = g.cmdResearch(e, id); if (err) { this.message(err, '#ff9a70'); play('error'); } else play('click'); } };
        }
      }
      cmds[14] = { icon: glyphIcon('del'), name: 'Delete Building', del: true, desc: 'Destroy this building. (Delete key)', act: () => g.cmdDelete(e) };
    }
    return cmds;
  }
  renderCommands(force) {
    const g = this.game, app = this.app, p = g.human;
    const sel = app.sel;
    const key = [app.cmdMode, sel.map(s => s.id).join(','), p.age, p.techs.size, p.researching.size, sel[0] && sel[0].built, sel[0] && sel[0].queue ? sel[0].queue.length : 0, sel.some(s => s.cargo && s.cargo.length), g.buildings.filter(b => b.owner === p && b.built).length].join('|');
    if (key === this.cmdKey && !force) return;
    this.cmdKey = key;
    const cmds = this.buildCommandList();
    this.slots = cmds;
    const grid = this.el('cmdGrid');
    grid.innerHTML = '';
    this.slotProg = [];
    cmds.forEach((c, i) => {
      const d = document.createElement('div');
      if (!c) { d.style.visibility = 'hidden'; grid.appendChild(d); return; }
      d.className = 'cmd' + (c.disabled ? ' disabled' : '') + (c.active ? ' active' : '');
      d.innerHTML = `<img src="${c.icon}"><span class="hk">${c.del ? 'Del' : c.noKey ? '' : HK[i]}</span>${c.count ? `<span class="cnt">${c.count}</span>` : ''}${c.prog ? '<div class="prog"></div>' : ''}`;
      if (c.prog) this.slotProg[i] = d.querySelector('.prog');
      d.onmouseenter = () => this.showTip(c, i);
      d.onmouseleave = () => this.tooltip.classList.add('hidden');
      d.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); this.pressSlot(i, ev.shiftKey); };
      grid.appendChild(d);
    });
  }
  pressSlot(i, shift = false, fromKey = false) {
    const c = this.slots[i];
    if (c && (c.del || c.noKey) && fromKey) return;
    if (!c || c.disabled) { if (c) play('error'); return; }
    c.act(shift);
    this.app.selChanged = true;
    this.cmdKey = '';
    this.tooltip.classList.add('hidden');
  }
  showTip(c, i) {
    const p = this.game.human;
    let html = `<div class="tt-title">${c.name}${c.noKey ? '' : ` <span style="font-weight:normal">(${c.del ? 'Del' : HK[i]})</span>`}</div>`;
    if (c.cost) {
      html += `<div class="tt-cost">${RES.filter(r => c.cost[r]).map(r => `<span class="${p.res[r] < c.cost[r] ? 'bad' : ''}">${c.cost[r]} ${r[0].toUpperCase() + r.slice(1)}</span>`).join('')}</div>`;
    }
    if (c.desc) html += `<div class="tt-desc">${c.desc}</div>`;
    this.tooltip.innerHTML = html;
    this.tooltip.classList.remove('hidden');
  }

  // ---------------------------------------------------------------- minimap
  setupMinimap() {
    const mm = this.mm;
    const toTile = (ev) => {
      const r = mm.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = ev.clientX - cx, dy = (ev.clientY - cy) * 2;
      const a = -Math.PI / 4;
      const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / 1.06, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / 1.06;
      const n = this.game.n;
      return [(lx + 100) / 200 * n, (ly + 100) / 200 * n];
    };
    let dragging = false;
    mm.addEventListener('mousedown', (ev) => {
      if (!this.game) return;
      ev.preventDefault();
      const [x, z] = toTile(ev);
      if (ev.button === 2) {
        const units = this.app.input.ownSelUnits();
        if (units.length) { this.game.cmdMove(units, x, z); play('move'); }
        return;
      }
      dragging = true; this.app.lookAt(x, z);
    });
    window.addEventListener('mousemove', (ev) => { if (dragging) { const [x, z] = toTile(ev); this.app.lookAt(x, z); } });
    window.addEventListener('mouseup', () => { dragging = false; });
    mm.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  renderMinimap() {
    const g = this.game, n = g.n;
    if (!this.mmBase) {
      this.mmBase = document.createElement('canvas'); this.mmBase.width = n; this.mmBase.height = n;
      this.mmImg = this.mmBase.getContext('2d').createImageData(n, n);
      this.mmCols = new Uint8Array(n * n * 3);
      for (let i = 0; i < n * n; i++) { const c = minimapColor(g.map, i); this.mmCols[i * 3] = c[0]; this.mmCols[i * 3 + 1] = c[1]; this.mmCols[i * 3 + 2] = c[2]; }
    }
    const d = this.mmImg.data, ex = g.explored, vis = g.vis, cols = this.mmCols;
    for (let i = 0; i < n * n; i++) {
      const f = vis[i] ? 1 : ex[i] ? 0.55 : 0;
      d[i * 4] = cols[i * 3] * f; d[i * 4 + 1] = cols[i * 3 + 1] * f; d[i * 4 + 2] = cols[i * 3 + 2] * f; d[i * 4 + 3] = 255;
    }
    // resources
    for (const r of g.resources) {
      if (!ex[r.tx + r.tz * n]) continue;
      const c = r.res === 'wood' ? [30, 90, 30] : r.res === 'gold' ? [240, 200, 40] : r.res === 'stone' ? [180, 180, 175] : r.rtype === 'fish' ? [150, 200, 240] : [200, 60, 80];
      const i = (r.tx + r.tz * n) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
    this.mmBase.getContext('2d').putImageData(this.mmImg, 0, 0);
    const ctx = this.mmCtx, s = 200 / n;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 200, 200);
    ctx.drawImage(this.mmBase, 0, 0, 200, 200);
    for (const b of g.buildings) {
      if (!g.entityVisible(b)) continue;
      ctx.fillStyle = hex(b.owner.color);
      ctx.fillRect(b.tx * s, b.tz * s, Math.max(2, b.size * s), Math.max(2, b.size * s));
    }
    for (const u of g.units) {
      if (u.inside || u.owner.gaia || !g.entityVisible(u)) continue;
      ctx.fillStyle = hex(u.owner.color);
      ctx.fillRect(u.x * s - 1, u.z * s - 1, 2.5, 2.5);
    }
    // attack pings
    g.attackPings = g.attackPings.filter(pg => g.time - pg.t < 3);
    for (const pg of g.attackPings) {
      const k = (g.time - pg.t) / 3;
      ctx.strokeStyle = `rgba(255,60,40,${1 - k})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pg.x * s, pg.z * s, 4 + k * 14, 0, Math.PI * 2); ctx.stroke();
    }
    // camera view
    const inp = this.app.input, W = this.app.W, H = this.app.H - 190;
    const pts = [[0, 34], [W, 34], [W, H], [0, H]].map(([x, y]) => inp.screenToGround(x, y));
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.beginPath();
    pts.forEach((p, i) => { if (!p) return; const px = p.x * s, py = p.z * s; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.closePath(); ctx.stroke();
  }

  // ---------------------------------------------------------------- scores & end
  score(p) {
    const s = p.score;
    return Math.floor(s.gathered / 10 + s.kills * 5 + s.razed * 10 + s.techs * 10 + p.age * 100 + (p.wonderTimer !== null ? 300 : 0));
  }
  renderScores() {
    const g = this.game;
    this.el('scorePanel').innerHTML = g.players.filter(p => !p.gaia).map(p => `<div style="color:${hex(p.color)}"><span>${p.name}${p.alive ? '' : ' (defeated)'}${p.team ? ` [${p.team}]` : ''}</span><span>${this.score(p)}</span></div>`).join('');
  }
  showEnd(won) {
    const g = this.game;
    this.el('endTitle').textContent = won ? 'Victory!' : 'Defeat';
    this.el('endTitle').style.color = won ? '#ffe070' : '#ff7a5a';
    const rows = g.players.filter(p => !p.gaia).map(p => `<tr style="color:${hex(p.color)}"><td>${p.name}</td><td>${p.civ.name}</td><td>${AGES[p.age].name}</td><td>${p.score.kills}</td><td>${p.score.losses}</td><td>${p.score.razed}</td><td>${Math.floor(p.score.gathered)}</td><td>${p.score.techs}</td><td>${this.score(p)}</td></tr>`).join('');
    this.el('endStats').innerHTML = `<table><tr><th>Player</th><th>Civ</th><th>Age</th><th>Kills</th><th>Losses</th><th>Razed</th><th>Gathered</th><th>Techs</th><th>Score</th></tr>${rows}</table>`;
    this.el('endScreen').classList.remove('hidden');
    play(won ? 'victory' : 'defeat');
  }
}
