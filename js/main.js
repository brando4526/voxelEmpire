// Voxel Empires — application bootstrap: renderer, camera, menus and main loop.
import * as THREE from 'three';
import { initMaterials } from './voxel.js';
import { Game } from './game.js';
import './sim.js';
import './commands.js';
import { AI } from './ai.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { play, unlockAudio } from './audio.js';
import { CIVS, PLAYER_COLORS, MAP_TYPES, MAP_SIZES, START_RES, AGES } from './data.js';

const $ = (id) => document.getElementById(id);
const CAM_DIR = new THREE.Vector3(1, 0.8165, 1).normalize();
const SUN = new THREE.Vector3(-0.45, 1, 0.75).normalize();
const BASE_HALF = 9;

class App {
  constructor() {
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(this.W, this.H, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000);
    initMaterials();
    this.overlay = $('overlay');
    this.octx = this.overlay.getContext('2d');
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    this.target = new THREE.Vector3(0, 0, 0);
    this.sel = []; this.cmdMode = 'main'; this.targetMode = null; this.placing = null;
    this.edgeScroll = true;
    this.input = new Input(this);
    this.input.attach();
    this.hud = new HUD(this);
    this.inGame = false;
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.setupMenus();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.renderer.setSize(this.W, this.H, false);
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.overlay.width = this.W * dpr; this.overlay.height = this.H * dpr;
    this.octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.updateCamera();
  }
  updateCamera() {
    const a = this.W / this.H;
    const c = this.camera;
    c.top = BASE_HALF; c.bottom = -BASE_HALF; c.left = -BASE_HALF * a; c.right = BASE_HALF * a;
    // shift view down so the HUD bottom bar doesn't hide the centre
    c.position.copy(this.target).addScaledVector(CAM_DIR, 120);
    c.lookAt(this.target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    if (this.sun) {
      const span = (BASE_HALF * a) / c.zoom * 1.6 + 4;
      const sc = this.sun.shadow.camera;
      sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = 160;
      sc.updateProjectionMatrix();
      this.sun.position.copy(this.target).addScaledVector(SUN, 60);
      this.sun.target.position.copy(this.target);
      this.sun.target.updateMatrixWorld();
    }
  }
  pan(dx, dz) { this.lookAt(this.target.x + dx, this.target.z + dz); }
  lookAt(x, z) {
    const n = this.game ? this.game.n : 100;
    this.target.set(Math.max(0, Math.min(n, x)), 0, Math.max(0, Math.min(n, z)));
    this.updateCamera();
  }
  zoomBy(f) { this.camera.zoom = Math.max(0.4, Math.min(2.4, this.camera.zoom * f)); this.updateCamera(); }

  // ---------------------------------------------------------------- menus
  setupMenus() {
    const show = (id) => { for (const s of ['mainMenu', 'setup', 'help', 'credits', 'loading']) $(s).classList.toggle('hidden', s !== id); };
    this.show = show;
    document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { unlockAudio(); play('click'); show({ single: 'setup', help: 'help', credits: 'credits' }[b.dataset.act]); });
    document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { play('click'); show('mainMenu'); });
    const fill = (sel, obj, def) => { sel.innerHTML = Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === def ? 'selected' : ''}>${v.name}</option>`).join(''); };
    fill($('optMapType'), MAP_TYPES, 'land');
    fill($('optMapSize'), MAP_SIZES, 'medium');
    fill($('optStartRes'), START_RES, 'medium');
    $('optStartAge').innerHTML = [1, 2, 3, 4].map(a => `<option value="${a}">${AGES[a].name}</option>`).join('');
    $('optPop').innerHTML = [50, 75, 100, 125, 150, 200, 250].map(v => `<option value="${v}" ${v === 150 ? 'selected' : ''}>${v}</option>`).join('');
    this.playerCfg = [
      { name: 'You', civ: 'greek', color: 0, team: 1, human: true, difficulty: 'moderate' },
      { name: 'Ramesses', civ: 'egyptian', color: 1, team: 2, difficulty: 'moderate' },
      { name: 'Leonidas', civ: 'greek', color: 2, team: 1, difficulty: 'moderate' },
      { name: 'Hatshepsut', civ: 'egyptian', color: 3, team: 2, difficulty: 'moderate' },
    ];
    $('numPlayers').onchange = () => this.renderPlayerRows();
    this.renderPlayerRows();
    $('btnCancel').onclick = () => { play('click'); show('mainMenu'); };
    $('btnStart').onclick = () => { play('click'); this.startFromSetup(); };
  }
  renderPlayerRows() {
    const n = +$('numPlayers').value;
    const rows = $('playerRows');
    rows.innerHTML = '';
    this.playerCfg.slice(0, n).forEach((p, i) => {
      const d = document.createElement('div'); d.className = 'row';
      d.innerHTML = `
        <input type="text" value="${p.name}" maxlength="16" data-k="name">
        <select data-k="civ">${Object.entries(CIVS).map(([k, c]) => `<option value="${k}" ${k === p.civ ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
        <span><span class="swatch" style="background:#${PLAYER_COLORS[p.color].hex.toString(16).padStart(6, '0')}"></span><select data-k="color">${PLAYER_COLORS.map((c, ci) => `<option value="${ci}" ${ci === p.color ? 'selected' : ''}>${c.name}</option>`).join('')}</select></span>
        <select data-k="team"><option value="0" ${p.team === 0 ? 'selected' : ''}>-</option>${[1, 2, 3, 4].map(t => `<option value="${t}" ${t === p.team ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${p.human ? '<span>Human</span>' : `<select data-k="difficulty">${['easy', 'moderate', 'hard'].map(dd => `<option value="${dd}" ${dd === p.difficulty ? 'selected' : ''}>${dd[0].toUpperCase() + dd.slice(1)}</option>`).join('')}</select>`}`;
      d.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => {
        const k = inp.dataset.k;
        let v = inp.value;
        if (k === 'color' || k === 'team') v = +v;
        if (k === 'color') { const other = this.playerCfg.find(q => q !== p && q.color === v); if (other) other.color = p.color; }
        p[k] = v;
        this.renderPlayerRows();
      });
      rows.appendChild(d);
    });
    const civs = new Set(this.playerCfg.slice(0, n).map(p => p.civ));
    $('civInfo').innerHTML = [...civs].map(c => `<b>${CIVS[c].name}:</b> ${CIVS[c].bonus.join('; ')}.`).join('<br>');
  }
  startFromSetup() {
    const n = +$('numPlayers').value;
    const players = this.playerCfg.slice(0, n).map(p => ({ ...p }));
    this.lastOpts = {
      mapType: $('optMapType').value, mapSize: $('optMapSize').value, startRes: $('optStartRes').value,
      startAge: +$('optStartAge').value, popLimit: +$('optPop').value, speed: parseFloat($('optSpeed').value),
      reveal: $('optReveal').checked, players,
    };
    this.startGame(this.lastOpts);
  }
  startGame(opts) {
    this.show('loading');
    setTimeout(() => {
      try { this.createGame({ ...opts, seed: Math.floor(Math.random() * 1e9) }); }
      catch (e) { console.error(e); alert('Failed to start game: ' + e.message); this.show('mainMenu'); return; }
      this.show(null);
      $('hud').classList.remove('hidden');
      this.inGame = true;
    }, 30);
  }
  createGame(opts) {
    this.disposeGame();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    this.scene = scene;
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a4a30, 1.25));
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun); scene.add(sun.target);
    this.sun = sun;
    // apply age tiers for starting age
    const game = new Game(opts, { scene, onEvent: (t, d) => this.onGameEvent(t, d) });
    this.game = game;
    if (opts.startAge > 1) for (const p of game.players) if (!p.gaia) { p.age = opts.startAge; for (const b of game.buildings) if (b.owner === p) game.makeBuildingMesh(b); }
    for (const p of game.players) if (!p.gaia && !p.human) game.ais.push(new AI(game, p));
    this.sel = []; this.cmdMode = 'main'; this.targetMode = null; this.placing = null; this.watching = false; this.menuOpen = false;
    this.camera.zoom = 1;
    const h = game.human.start;
    this.lookAt(h.x + 2, h.z + 2);
    this.hud.reset();
    this.hud.message(`Deathmatch on ${MAP_TYPES[opts.mapType].name}. Destroy all enemies!`, '#ffe070');
    const tc = game.buildings.find(b => b.owner === game.human && b.type === 'townCenter');
    if (tc) this.input.select([tc]);
  }
  disposeGame() {
    if (!this.scene) return;
    this.input.cancelPlacing();
    this.scene.traverse(o => { if (o.isInstancedMesh) o.dispose && o.dispose(); });
    this.scene = null; this.game = null;
  }
  quitToMenu() {
    this.inGame = false;
    $('hud').classList.add('hidden');
    this.disposeGame();
    this.renderer.clear();
    this.octx.clearRect(0, 0, this.W, this.H);
    this.show('mainMenu');
  }
  restart() { if (this.lastOpts) this.startGame(this.lastOpts); }

  onGameEvent(type, d) {
    switch (type) {
      case 'msg': this.hud.message(d.text, d.color); break;
      case 'sound': play(d); break;
      case 'removed': if (this.sel.includes(d)) { this.sel = this.sel.filter(e => e !== d); this.selChanged = true; } break;
      case 'boarded': if (this.sel.includes(d)) { this.sel = this.sel.filter(e => e !== d); this.selChanged = true; } break;
      case 'converted': this.selChanged = true; break;
      case 'gameover': setTimeout(() => this.hud.showEnd(d.won), 1200); break;
    }
  }

  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    if (!this.game || !this.inGame) return;
    const g = this.game;
    this.input.update(dt);
    g.update(dt);
    this.hud.update(dt);
    g.renderUpdate(g.paused ? 0 : dt * g.speed, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.input.drawOverlay(this.octx);
  }
}

window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
