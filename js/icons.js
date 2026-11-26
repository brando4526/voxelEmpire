// Procedural icon generation: unit/building portraits rendered from the voxel models, plus canvas glyphs.
import * as THREE from 'three';
import { BoxBatch } from './voxel.js';
import { drawUnit } from './rigs.js';
import { buildingGeometry } from './models.js';
import { UNITS, TECHS, LINES } from './data.js';

let R = null, scene, cam, batch, plainMat;
const cache = new Map();
const SIZE = 96;

function init() {
  if (R) return;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  R = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  R.setSize(SIZE, SIZE, false);
  R.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x806040, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(3, 6, 2); scene.add(d);
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  plainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  batch = new BoxBatch(3000, new THREE.MeshLambertMaterial({ color: 0xffffff }), { shadows: false });
}
const DIR = new THREE.Vector3(1, 0.8165, 1).normalize();
function frame(box) {
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y, s.z) * 0.62 + 0.02;
  cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
  cam.position.copy(c).addScaledVector(DIR, 20);
  cam.lookAt(c);
  cam.updateProjectionMatrix();
}
function bg(ctx, a, b) {
  const g = ctx.createLinearGradient(0, 0, 0, SIZE);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
}
function snapshot(bgA = '#8a7450', bgB = '#4a3820') {
  R.render(scene, cam);
  const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
  const ctx = c.getContext('2d');
  bg(ctx, bgA, bgB);
  ctx.drawImage(R.domElement, 0, 0);
  return c.toDataURL();
}

export function unitIcon(defId, style = 'greek', color = 0x2f5fd8) {
  const key = `u|${defId}|${style}|${color}`;
  if (cache.has(key)) return cache.get(key);
  init();
  const def = UNITS[defId];
  const u = { def, defId, id: 1, x: 0, y: 0, z: 0, angle: Math.PI / 4 - 0.5, anim: { phase: 0.6, move: 0, action: 'idle', actT: 0, tool: null, carry: null, dist: 0, cargo: 0 } };
  if (def.naval) u.angle = Math.PI / 4 - 1.1;
  batch.begin();
  const cap = []; batch.capture = cap;
  drawUnit(batch, u, color, 0, style);
  batch.capture = null; batch.end();
  const box = new THREE.Box3();
  for (const b of cap) { box.expandByPoint(new THREE.Vector3(b[0] - b[7] / 2, b[1] - b[8] / 2, b[2] - b[9] / 2)); box.expandByPoint(new THREE.Vector3(b[0] + b[7] / 2, b[1] + b[8] / 2, b[2] + b[9] / 2)); }
  frame(box);
  scene.add(batch.mesh);
  const url = snapshot();
  scene.remove(batch.mesh);
  cache.set(key, url);
  return url;
}

export function buildingIcon(type, style = 'greek', tier = 1, color = 0x2f5fd8) {
  const key = `b|${type}|${style}|${tier}|${color}`;
  if (cache.has(key)) return cache.get(key);
  init();
  const geo = buildingGeometry(type, style, tier, color);
  const m = new THREE.Mesh(geo, plainMat);
  scene.add(m);
  geo.computeBoundingBox();
  frame(geo.boundingBox.clone());
  const url = snapshot('#7d8a5a', '#4a5530');
  scene.remove(m);
  cache.set(key, url);
  return url;
}

// ---------------------------------------------------------------- canvas glyphs
function glyphCanvas(bgA, bgB) {
  const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
  const ctx = c.getContext('2d'); bg(ctx, bgA, bgB);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  return [c, ctx];
}
function path(ctx, pts, fill, stroke = '#1a0e04', lw = 3) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke();
}
function rect(ctx, x, y, w, h, fill, stroke = '#1a0e04', lw = 3) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.strokeRect(x, y, w, h); }
function circle(ctx, x, y, r, fill, stroke = '#1a0e04', lw = 3) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); }
const STEEL = '#d8dde0', BRONZE = '#d89a48', GOLD = '#f2c840', WOODC = '#9a6a38';
const GLYPHS = {
  sword(ctx) { path(ctx, [[48, 12], [56, 20], [32, 62], [26, 56]], STEEL); rect(ctx, 18, 54, 22, 7, BRONZE); ctx.save(); ctx.translate(0, 0); path(ctx, [[22, 62], [28, 68], [18, 80], [12, 74]], WOODC); ctx.restore(); },
  sword2(ctx) { GLYPHS.sword(ctx); ctx.save(); ctx.translate(96, 0); ctx.scale(-1, 1); GLYPHS.sword(ctx); ctx.restore(); },
  shield(ctx) { path(ctx, [[48, 14], [78, 24], [74, 56], [48, 82], [22, 56], [18, 24]], BRONZE); path(ctx, [[48, 26], [66, 32], [63, 54], [48, 70], [33, 54], [30, 32]], '#b8742c', '#1a0e04', 2); },
  armor(ctx) { path(ctx, [[30, 16], [40, 22], [56, 22], [66, 16], [80, 30], [70, 40], [68, 80], [28, 80], [26, 40], [16, 30]], BRONZE); ctx.strokeStyle = '#7a4a1a'; ctx.lineWidth = 2; for (let y = 46; y < 78; y += 8) { ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(66, y); ctx.stroke(); } },
  bow(ctx) { ctx.lineWidth = 6; ctx.strokeStyle = '#1a0e04'; ctx.beginPath(); ctx.arc(28, 48, 34, -1.1, 1.1); ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = WOODC; ctx.beginPath(); ctx.arc(28, 48, 34, -1.1, 1.1); ctx.stroke(); ctx.strokeStyle = '#eee'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(44, 18); ctx.lineTo(44, 78); ctx.stroke(); path(ctx, [[20, 47], [80, 47], [80, 49], [20, 49]], '#5a3a1a', '#5a3a1a', 2); path(ctx, [[80, 42], [90, 48], [80, 54]], STEEL, '#1a0e04', 2); },
  axe(ctx) { path(ctx, [[30, 80], [24, 74], [62, 22], [68, 28]], WOODC); path(ctx, [[54, 18], [80, 14], [84, 40], [64, 36]], STEEL); },
  pick(ctx) { path(ctx, [[30, 82], [24, 76], [60, 28], [66, 34]], WOODC); ctx.lineWidth = 9; ctx.strokeStyle = '#1a0e04'; ctx.beginPath(); ctx.arc(62, 48, 30, -2.6, -0.5); ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = STEEL; ctx.beginPath(); ctx.arc(62, 48, 30, -2.6, -0.5); ctx.stroke(); },
  wheat(ctx) { for (const x of [34, 48, 62]) { ctx.strokeStyle = '#6a8a20'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, 84); ctx.lineTo(x, 40); ctx.stroke(); for (let k = 0; k < 4; k++) { circle(ctx, x - 4, 22 + k * 7, 4, GOLD, '#5a3a0a', 1.5); circle(ctx, x + 4, 25 + k * 7, 4, GOLD, '#5a3a0a', 1.5); } } },
  wheel(ctx) { circle(ctx, 48, 48, 32, null, '#1a0e04', 10); circle(ctx, 48, 48, 32, null, WOODC, 5); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; ctx.strokeStyle = WOODC; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(48 + Math.cos(a) * 30, 48 + Math.sin(a) * 30); ctx.lineTo(48 - Math.cos(a) * 30, 48 - Math.sin(a) * 30); ctx.stroke(); } circle(ctx, 48, 48, 7, '#5a3a1a'); },
  tower(ctx) { rect(ctx, 32, 30, 32, 54, '#b8b0a0'); for (let k = 0; k < 4; k++) rect(ctx, 28 + k * 11, 18, 7, 12, '#c8c0b0', '#1a0e04', 2); rect(ctx, 28, 28, 40, 6, '#a8a090', '#1a0e04', 2); rect(ctx, 44, 44, 8, 12, '#2a1a0a', '#1a0e04', 1); },
  wall(ctx) { for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) rect(ctx, 10 + k * 20 + (r % 2) * 10 - 5, 34 + r * 12, 20, 12, r % 2 ? '#b0a890' : '#c0b8a0', '#1a0e04', 2); for (let k = 0; k < 4; k++) rect(ctx, 10 + k * 22, 24, 12, 10, '#c0b8a0', '#1a0e04', 2); },
  ankh(ctx) { circle(ctx, 48, 30, 14, null, '#1a0e04', 11); circle(ctx, 48, 30, 14, null, GOLD, 6); rect(ctx, 44, 42, 8, 42, GOLD); rect(ctx, 26, 46, 44, 8, GOLD); },
  scroll(ctx) { rect(ctx, 24, 22, 48, 54, '#efe2b8'); circle(ctx, 24, 22, 6, '#d8c890'); circle(ctx, 72, 76, 6, '#d8c890'); ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2; for (let y = 34; y < 70; y += 8) { ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(64, y); ctx.stroke(); } },
  column(ctx) { rect(ctx, 22, 16, 52, 8, '#eee8d8'); rect(ctx, 26, 76, 44, 8, '#eee8d8'); rect(ctx, 34, 24, 28, 52, '#e8e0cc'); ctx.strokeStyle = '#a8a090'; ctx.lineWidth = 2; for (const x of [40, 48, 56]) { ctx.beginPath(); ctx.moveTo(x, 26); ctx.lineTo(x, 74); ctx.stroke(); } },
  horse(ctx) { path(ctx, [[30, 84], [34, 50], [24, 40], [40, 16], [56, 18], [76, 44], [70, 52], [54, 40], [56, 84]], '#8a5a2a'); circle(ctx, 46, 28, 3, '#000', '#000', 1); path(ctx, [[40, 16], [30, 30], [34, 50], [44, 22]], '#3a2010', '#1a0e04', 2); },
  flask(ctx) { path(ctx, [[40, 14], [56, 14], [56, 36], [78, 78], [18, 78], [40, 36]], '#cfe8f0'); path(ctx, [[30, 58], [66, 58], [78, 78], [18, 78]], '#5ad86a', '#1a0e04', 2); },
  gear(ctx) { ctx.save(); ctx.translate(48, 48); for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); rect(ctx, -6, -38, 12, 14, '#b8b0a0', '#1a0e04', 2); } ctx.restore(); circle(ctx, 48, 48, 26, '#b8b0a0'); circle(ctx, 48, 48, 9, '#5a5040'); },
  eye(ctx) { path(ctx, [[12, 48], [30, 30], [66, 30], [84, 48], [66, 66], [30, 66]], '#f0f0f0'); circle(ctx, 48, 48, 13, '#3a6ab0'); circle(ctx, 48, 48, 5, '#000', '#000', 1); },
  coin(ctx) { circle(ctx, 40, 54, 22, GOLD); circle(ctx, 58, 40, 22, GOLD); ctx.fillStyle = '#8a5a0a'; ctx.font = 'bold 22px serif'; ctx.textAlign = 'center'; ctx.fillText('Θ', 58, 48); },
  helm(ctx) { path(ctx, [[22, 70], [22, 40], [34, 22], [62, 22], [74, 40], [74, 70], [58, 70], [58, 50], [38, 50], [38, 70]], BRONZE); path(ctx, [[44, 8], [52, 8], [70, 24], [26, 24]], '#c02020', '#1a0e04', 2); },
  heart(ctx) { path(ctx, [[48, 80], [16, 46], [18, 26], [34, 18], [48, 30], [62, 18], [78, 26], [80, 46]], '#d84040'); rect(ctx, 42, 34, 12, 30, '#fff', '#fff', 1); rect(ctx, 33, 43, 30, 12, '#fff', '#fff', 1); },
  star(ctx) { const p = []; for (let k = 0; k < 10; k++) { const r = k % 2 ? 14 : 34, a = -Math.PI / 2 + k * Math.PI / 5; p.push([48 + Math.cos(a) * r, 50 + Math.sin(a) * r]); } path(ctx, p, '#f8e070'); },
  sun(ctx) { for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(48 + Math.cos(a) * 22, 48 + Math.sin(a) * 22); ctx.lineTo(48 + Math.cos(a) * 38, 48 + Math.sin(a) * 38); ctx.stroke(); } circle(ctx, 48, 48, 18, GOLD); },
  flame(ctx) { path(ctx, [[48, 10], [70, 44], [72, 66], [60, 82], [36, 82], [24, 66], [28, 46], [40, 54]], '#f08020'); path(ctx, [[48, 40], [60, 62], [54, 78], [42, 78], [36, 64]], '#ffe060', '#a04010', 2); },
  hammer(ctx) { path(ctx, [[30, 84], [24, 78], [56, 40], [62, 46]], WOODC); path(ctx, [[46, 18], [76, 48], [66, 58], [36, 28]], '#8a8a8a'); },
  stop(ctx) { const p = []; for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; p.push([48 + Math.cos(a) * 32, 48 + Math.sin(a) * 32]); } path(ctx, p, '#c02a20'); rect(ctx, 26, 42, 44, 12, '#fff', '#fff', 1); },
  del(ctx) { ctx.lineWidth = 16; ctx.strokeStyle = '#1a0e04'; ctx.beginPath(); ctx.moveTo(24, 24); ctx.lineTo(72, 72); ctx.moveTo(72, 24); ctx.lineTo(24, 72); ctx.stroke(); ctx.lineWidth = 10; ctx.strokeStyle = '#d83020'; ctx.stroke(); },
  back(ctx) { path(ctx, [[18, 48], [46, 20], [46, 36], [78, 36], [78, 60], [46, 60], [46, 76]], '#e8d8a0'); },
  down(ctx) { path(ctx, [[48, 82], [20, 52], [36, 52], [36, 16], [60, 16], [60, 52], [76, 52]], '#e8d8a0'); },
  attackMove(ctx) { GLYPHS.sword(ctx); path(ctx, [[54, 70], [78, 70], [78, 62], [90, 74], [78, 86], [78, 78], [54, 78]], '#f0e070', '#1a0e04', 2); },
  house(ctx) { path(ctx, [[14, 46], [48, 16], [82, 46]], '#b4552f'); rect(ctx, 22, 46, 52, 36, '#eee8da'); rect(ctx, 42, 58, 12, 24, '#4a3020', '#1a0e04', 2); },
  numeral(ctx, txt) { ctx.fillStyle = '#f8e6a8'; ctx.strokeStyle = '#1a0e04'; ctx.lineWidth = 5; ctx.font = 'bold 48px "Palatino Linotype", Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.strokeText(txt, 48, 52); ctx.fillText(txt, 48, 52); },
};

const TECH_GLYPH = {
  toolworking: 'sword', metalworking: 'sword', metallurgy: 'sword', jihad: 'sword2',
  leatherSoldiers: 'armor', leatherArchers: 'armor', leatherCavalry: 'armor', scaleSoldiers: 'armor', scaleArchers: 'armor', scaleCavalry: 'armor', chainSoldiers: 'armor', chainArchers: 'armor', chainCavalry: 'armor',
  bronzeShield: 'shield', ironShield: 'shield', woodworking: 'axe', artisanship: 'axe', craftsmanship: 'axe', goldMining: 'coin', coinage: 'coin',
  stoneMining: 'pick', siegecraft: 'pick', domestication: 'wheat', plow: 'wheat', irrigation: 'wheat', wheel: 'wheel',
  watchTowerTech: 'tower', sentryTower: 'tower', guardTower: 'tower', ballistaTower: 'tower', smallWallTech: 'wall', mediumWall: 'wall', fortification: 'wall',
  nobility: 'horse', writing: 'scroll', architecture: 'column', logistics: 'scroll', aristocracy: 'helm', ballistics: 'eye', alchemy: 'flask', engineering: 'gear',
  astrology: 'star', mysticism: 'ankh', polytheism: 'star', afterlife: 'ankh', monotheism: 'sun', fanaticism: 'flame', medicine: 'heart',
};
const CAT_BG = {
  sword: ['#9a3a28', '#4a1810'], sword2: ['#9a3a28', '#4a1810'], armor: ['#7a5a3a', '#3a2410'], shield: ['#7a5a3a', '#3a2410'], axe: ['#5a7a3a', '#2a3a14'], coin: ['#7a6a2a', '#3a3010'],
  pick: ['#6a6a6a', '#2a2a2a'], wheat: ['#6a8a3a', '#30401a'], wheel: ['#7a6a4a', '#3a3020'], tower: ['#5a6a7a', '#252d38'], wall: ['#5a6a7a', '#252d38'], horse: ['#6a4a8a', '#2a1a3a'],
  scroll: ['#6a4a8a', '#2a1a3a'], column: ['#6a4a8a', '#2a1a3a'], helm: ['#6a4a8a', '#2a1a3a'], eye: ['#6a4a8a', '#2a1a3a'], flask: ['#6a4a8a', '#2a1a3a'], gear: ['#6a4a8a', '#2a1a3a'],
  star: ['#2a4a8a', '#101a3a'], ankh: ['#2a4a8a', '#101a3a'], sun: ['#2a4a8a', '#101a3a'], flame: ['#2a4a8a', '#101a3a'], heart: ['#2a4a8a', '#101a3a'],
};
export function glyphIcon(name, bgA = '#7c6440', bgB = '#3d2c16', text) {
  const key = `g|${name}|${bgA}|${text || ''}`;
  if (cache.has(key)) return cache.get(key);
  const [c, ctx] = glyphCanvas(bgA, bgB);
  (GLYPHS[name] || GLYPHS.star)(ctx, text);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
export function techIcon(id, player) {
  const t = TECHS[id];
  const ageE = t.effects.find(e => e.age);
  if (ageE) return glyphIcon('numeral', '#a08a5a', '#4a3a1a', ['', 'I', 'II', 'III', 'IV'][ageE.age]);
  const le = t.effects.find(e => e.line);
  if (le && LINES[le.line][le.level] && !LINES[le.line][le.level].endsWith('Tower') && !['mediumWall', 'fortification'].includes(LINES[le.line][le.level])) {
    return unitIcon(LINES[le.line][le.level], player.style, player.color);
  }
  if (t.effects.some(e => e.enableLine === 'impbow')) return unitIcon('improvedBowman', player.style, player.color);
  const g = TECH_GLYPH[id] || 'star';
  const [a, b] = CAT_BG[g] || ['#7c6440', '#3d2c16'];
  return glyphIcon(g, a, b);
}

// resource icons (isometric cubes)
export function resourceIcon(canvas, res) {
  const s = 24; canvas.width = s * 2; canvas.height = s * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const cube = (x, y, w, top, left, right) => {
    const h = w * 0.5;
    ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x + w, y); ctx.lineTo(x, y + h); ctx.lineTo(x - w, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = left; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h + w); ctx.lineTo(x - w, y + w); ctx.closePath(); ctx.fill();
    ctx.fillStyle = right; ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h + w); ctx.lineTo(x + w, y + w); ctx.closePath(); ctx.fill();
  };
  if (res === 'wood') { cube(8, 12, 5, '#c89a60', '#7a5230', '#5a3a20'); cube(16, 12, 5, '#c89a60', '#7a5230', '#5a3a20'); cube(12, 7, 5, '#d8aa70', '#8a6038', '#6a4428'); }
  if (res === 'food') { cube(12, 10, 7, '#e04848', '#a02828', '#801818'); ctx.fillStyle = '#3a8a2a'; ctx.fillRect(11, 1, 3, 4); }
  if (res === 'gold') { cube(9, 12, 5, '#ffe070', '#d0a020', '#a07810'); cube(16, 13, 4, '#ffe070', '#d0a020', '#a07810'); cube(13, 7, 4, '#fff0a0', '#e0b030', '#b08818'); }
  if (res === 'stone') { cube(9, 12, 5, '#d0ccc4', '#9a968e', '#7a766e'); cube(16, 12, 5, '#c4c0b8', '#8e8a82', '#6e6a62'); cube(12, 7, 5, '#dcd8d0', '#a8a49c', '#88847c'); }
  if (res === 'pop') { ctx.fillStyle = '#e2b48c'; ctx.fillRect(9, 2, 6, 6); ctx.fillStyle = '#2f5fd8'; ctx.fillRect(7, 8, 10, 8); ctx.fillStyle = '#e2b48c'; ctx.fillRect(8, 16, 3, 6); ctx.fillRect(13, 16, 3, 6); }
}
