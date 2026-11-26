// Particle effects: cube debris (collapse piles), smoke, sparks/fire (additive), projectile trails.
import * as THREE from 'three';
import { BoxBatch, materials } from './voxel.js';

const AXES = [];
for (let i = 0; i < 12; i++) { const v = new THREE.Vector3(Math.sin(i * 2.4) , Math.cos(i * 1.7), Math.sin(i * 0.9 + 1)).normalize(); AXES.push(v); }
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _c = new THREE.Color();

class Pool {
  constructor(cap) {
    this.cap = cap; this.n = 0; this.head = 0;
    this.x = new Float32Array(cap); this.y = new Float32Array(cap); this.z = new Float32Array(cap);
    this.vx = new Float32Array(cap); this.vy = new Float32Array(cap); this.vz = new Float32Array(cap);
    this.s = new Float32Array(cap); this.s0 = new Float32Array(cap); this.grow = new Float32Array(cap);
    this.r = new Float32Array(cap); this.g = new Float32Array(cap); this.b = new Float32Array(cap);
    this.life = new Float32Array(cap); this.max = new Float32Array(cap);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap);
    this.rest = new Uint8Array(cap); this.alive = new Uint8Array(cap);
    this.ang = new Float32Array(cap); this.av = new Float32Array(cap); this.axis = new Uint8Array(cap);
    this.fade = new Uint8Array(cap); this.delay = new Float32Array(cap);
  }
  spawn() {
    const i = this.head; this.head = (this.head + 1) % this.cap;
    if (!this.alive[i]) this.n++;
    this.alive[i] = 1; this.rest[i] = 0; this.delay[i] = 0;
    return i;
  }
}

export class FX {
  constructor(scene, groundY) {
    this.groundY = groundY;
    this.lit = new Pool(30000);
    this.glow = new Pool(8000);
    this.litBatch = new BoxBatch(30000, materials.dynamic, { shadows: true });
    this.glowBatch = new BoxBatch(8000, materials.glow, { shadows: false });
    this.glowBatch.mesh.renderOrder = 5;
    scene.add(this.litBatch.mesh); scene.add(this.glowBatch.mesh);
    // trails
    this.trailMax = 4000;
    const tg = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(this.trailMax * 6);
    this.trailCol = new Float32Array(this.trailMax * 6);
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.trails = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    this.trails.frustumCulled = false;
    this.trails.renderOrder = 6;
    scene.add(this.trails);
    this.trailCount = 0;
  }

  // ---- emitters
  debris(x, y, z, size, color, vx, vy, vz, life, opts = {}) {
    const P = this.lit, i = P.spawn();
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
    P.s[i] = P.s0[i] = size; P.grow[i] = opts.grow || 0;
    _c.setHex(color); P.r[i] = _c.r; P.g[i] = _c.g; P.b[i] = _c.b;
    P.life[i] = P.max[i] = life; P.grav[i] = opts.grav !== undefined ? opts.grav : 9.8; P.drag[i] = opts.drag || 0;
    P.ang[i] = Math.random() * 6; P.av[i] = opts.spin !== undefined ? opts.spin : (Math.random() - 0.5) * 10; P.axis[i] = (Math.random() * 12) | 0;
    P.fade[i] = opts.fade || 0; P.delay[i] = opts.delay || 0;
    return i;
  }
  glowP(x, y, z, size, color, vx, vy, vz, life, grav = 0, grow = 0) {
    const P = this.glow, i = P.spawn();
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
    P.s[i] = P.s0[i] = size; P.grow[i] = grow;
    _c.setHex(color); P.r[i] = _c.r; P.g[i] = _c.g; P.b[i] = _c.b;
    P.life[i] = P.max[i] = life; P.grav[i] = grav; P.drag[i] = 1.5;
    P.ang[i] = Math.random() * 6; P.av[i] = (Math.random() - 0.5) * 6; P.axis[i] = (Math.random() * 12) | 0;
    return i;
  }

  // Collapse a set of world-space boxes into a pile of small cubes.
  // boxes: [px,py,pz,qx,qy,qz,qw,sx,sy,sz,color] (unit capture) or axis-aligned [x,y,z,w,h,d,color] (aa=true, min corner)
  collapse(boxes, { cube = 0.07, budget = 120, aa = false, cx = 0, cz = 0, burst = 0.6, life = 3.5, dust = 0 } = {}) {
    let vol = 0;
    for (const b of boxes) vol += aa ? b[3] * b[4] * b[5] : b[7] * b[8] * b[9];
    let cs = cube;
    const est = vol / (cs * cs * cs);
    if (est > budget) cs = Math.cbrt(vol / budget);
    for (const b of boxes) {
      let sx, sy, sz, color;
      if (aa) { sx = b[3]; sy = b[4]; sz = b[5]; color = b[6]; _q.identity(); }
      else { sx = b[7]; sy = b[8]; sz = b[9]; color = b[10]; _q.set(b[3], b[4], b[5], b[6]); }
      const nx = Math.max(1, Math.round(sx / cs)), ny = Math.max(1, Math.round(sy / cs)), nz = Math.max(1, Math.round(sz / cs));
      const total = nx * ny * nz;
      let keep = 1;
      if (total > 200) keep = 200 / total;
      const csx = sx / nx, csy = sy / ny, csz = sz / nz, cAvg = Math.max(0.03, Math.min(csx, csy, csz, cs) * 0.95);
      for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) {
        if (keep < 1 && Math.random() > keep) continue;
        let px, py, pz;
        if (aa) { px = b[0] + (ix + 0.5) * csx; py = b[1] + (iy + 0.5) * csy; pz = b[2] + (iz + 0.5) * csz; }
        else {
          _v.set((ix + 0.5) * csx - sx / 2, (iy + 0.5) * csy - sy / 2, (iz + 0.5) * csz - sz / 2).applyQuaternion(_q);
          px = b[0] + _v.x; py = b[1] + _v.y; pz = b[2] + _v.z;
        }
        const ox = px - cx, oz = pz - cz, ol = Math.hypot(ox, oz) || 1;
        const out = burst * (0.3 + Math.random());
        this.debris(px, py, pz, cAvg, color,
          ox / ol * out + (Math.random() - 0.5) * burst, Math.random() * burst * 1.5, oz / ol * out + (Math.random() - 0.5) * burst,
          life + Math.random() * 1.2, { fade: 1, delay: aa ? Math.max(0, (py - 0.2)) * 0.06 * Math.random() : 0 });
      }
    }
    for (let k = 0; k < dust; k++) {
      this.debris(cx + (Math.random() - 0.5) * 2, 0.2 + Math.random() * 0.6, cz + (Math.random() - 0.5) * 2, 0.08 + Math.random() * 0.1, Math.random() < 0.5 ? 0xb0a690 : 0xc4bba6,
        (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2, 1.4 + Math.random() * 1.2, { grav: -0.15, drag: 1.2, grow: 0.12, fade: 1, spin: 1 });
    }
  }

  explosion(x, y, z, scale = 1) {
    const n = Math.round(26 * scale);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = (1 + Math.random() * 3) * scale;
      this.glowP(x, y + 0.1, z, 0.08 + Math.random() * 0.12 * scale, Math.random() < 0.5 ? 0xffa020 : 0xffe060, Math.cos(a) * sp, 1 + Math.random() * 3 * scale, Math.sin(a) * sp, 0.4 + Math.random() * 0.5, 6);
    }
    this.glowP(x, y + 0.2, z, 0.5 * scale, 0xff8020, 0, 0.5, 0, 0.25, 0, 5 * scale);
    for (let k = 0; k < Math.round(8 * scale); k++)
      this.debris(x + (Math.random() - 0.5) * 0.4, y + 0.2, z + (Math.random() - 0.5) * 0.4, 0.08 + Math.random() * 0.08 * scale, Math.random() < 0.5 ? 0x5a554c : 0x6e695e,
        (Math.random() - 0.5) * 1.2, 0.8 + Math.random(), (Math.random() - 0.5) * 1.2, 1.1 + Math.random() * 0.8, { grav: -0.3, drag: 1.5, grow: 0.18, fade: 1, spin: 1 });
    for (let k = 0; k < Math.round(10 * scale); k++) {
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 2.5;
      this.debris(x, y + 0.1, z, 0.05 + Math.random() * 0.06, Math.random() < 0.5 ? 0x6b4a2e : 0x7a7060, Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp, 1.5 + Math.random(), { fade: 1 });
    }
  }
  spark(x, y, z, color = 0xffe0a0, n = 4) {
    for (let k = 0; k < n; k++) this.glowP(x, y, z, 0.04, color, (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2, 0.3, 5);
  }
  blood(x, y, z) {
    for (let k = 0; k < 3; k++) this.debris(x, y, z, 0.04, 0x9a1a1a, (Math.random() - 0.5) * 1.5, 1 + Math.random(), (Math.random() - 0.5) * 1.5, 0.8, { fade: 1 });
  }
  splash(x, y, z, n = 8) {
    for (let k = 0; k < n; k++) this.debris(x, y, z, 0.05 + Math.random() * 0.04, 0xd8ecff, (Math.random() - 0.5) * 1.6, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 1.6, 0.6, { fade: 1 });
  }
  fire(x, y, z, intensity = 1) {
    if (Math.random() < 0.6 * intensity) this.glowP(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, 0.08 + Math.random() * 0.08, Math.random() < 0.5 ? 0xff7010 : 0xffc030, (Math.random() - 0.5) * 0.3, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.4, -0.5);
    if (Math.random() < 0.25 * intensity) this.debris(x + (Math.random() - 0.5) * 0.3, y + 0.3, z + (Math.random() - 0.5) * 0.3, 0.07 + Math.random() * 0.06, Math.random() < 0.5 ? 0x3a3632 : 0x4a4640, (Math.random() - 0.5) * 0.2, 0.6 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2, 1.4 + Math.random(), { grav: -0.1, drag: 0.6, grow: 0.15, fade: 1, spin: 1 });
  }
  sparkle(x, y, z, color) {
    for (let k = 0; k < 2; k++) this.glowP(x + (Math.random() - 0.5) * 0.4, y + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.4, 0.05, color, 0, 0.8, 0, 0.7, 0);
  }

  // ---- per-frame
  update(dt, projectiles, visibleFn) {
    this.litBatch.begin(); this.glowBatch.begin();
    this.updatePool(this.lit, this.litBatch, dt, true);
    this.updatePool(this.glow, this.glowBatch, dt, false);
    // projectiles + trails
    let tc = 0;
    const tp = this.trailPos, tcol = this.trailCol;
    for (const p of projectiles) {
      if (visibleFn && !visibleFn(p.x, p.z)) continue;
      const tr = p.trail;
      if (tr && tr.length > 3) {
        const m = tr.length / 3;
        for (let k = 0; k < m - 1 && tc < this.trailMax; k++) {
          const a = k * 3, b = a + 3;
          const f0 = (k / m) * p.trailI, f1 = ((k + 1) / m) * p.trailI;
          tp[tc * 6] = tr[a]; tp[tc * 6 + 1] = tr[a + 1]; tp[tc * 6 + 2] = tr[a + 2];
          tp[tc * 6 + 3] = tr[b]; tp[tc * 6 + 4] = tr[b + 1]; tp[tc * 6 + 5] = tr[b + 2];
          tcol[tc * 6] = p.tr * f0; tcol[tc * 6 + 1] = p.tg * f0; tcol[tc * 6 + 2] = p.tb * f0;
          tcol[tc * 6 + 3] = p.tr * f1; tcol[tc * 6 + 4] = p.tg * f1; tcol[tc * 6 + 5] = p.tb * f1;
          tc++;
        }
      }
      // body
      _v.set(p.vx, p.vy, p.vz); const l = _v.length() || 1; _v.divideScalar(l);
      _q.setFromUnitVectors(Z, _v);
      if (p.kind === 'arrow') {
        this.litBatch.push(p.x, p.y, p.z, _q, 0.025, 0.025, 0.34, 0x6a4a2a);
        this.litBatch.push(p.x - _v.x * 0.15, p.y - _v.y * 0.15, p.z - _v.z * 0.15, _q, 0.05, 0.01, 0.06, 0xeeeeee);
      } else if (p.kind === 'bolt') {
        this.litBatch.push(p.x, p.y, p.z, _q, 0.04, 0.04, 0.6, 0x5a4030);
        this.litBatch.push(p.x + _v.x * 0.3, p.y + _v.y * 0.3, p.z + _v.z * 0.3, _q, 0.06, 0.06, 0.08, 0x999999);
      } else if (p.kind === 'pebble') {
        this.litBatch.push(p.x, p.y, p.z, _q, 0.05, 0.05, 0.05, 0x888070);
      } else if (p.kind === 'stone') {
        _q2.setFromAxisAngle(AXES[p.id % 12], p.t * 8);
        this.litBatch.push(p.x, p.y, p.z, _q2, 0.22, 0.22, 0.22, 0x8a857a);
        if (Math.random() < 0.6) this.debris(p.x, p.y, p.z, 0.05 + Math.random() * 0.04, 0x9a958e, 0, 0.1, 0, 0.6, { grav: -0.2, drag: 2, grow: 0.12, fade: 1, spin: 1 });
        if (Math.random() < 0.4) this.glowP(p.x, p.y, p.z, 0.08, 0xff9030, 0, 0, 0, 0.25);
      } else if (p.kind === 'fire') {
        this.glowBatch.push(p.x, p.y, p.z, _q, 0.12, 0.12, 0.12, 0xff8020);
      }
    }
    this.trailCount = tc;
    this.trails.geometry.setDrawRange(0, tc * 2);
    this.trails.geometry.attributes.position.needsUpdate = true;
    this.trails.geometry.attributes.color.needsUpdate = true;
    this.litBatch.end(); this.glowBatch.end();
  }

  beginFrame() { this.litBatch.begin(); this.glowBatch.begin(); }

  updatePool(P, batch, dt, isLit) {
    const gy = this.groundY;
    for (let i = 0; i < P.cap; i++) {
      if (!P.alive[i]) continue;
      if (P.delay[i] > 0) { P.delay[i] -= dt; }
      else {
        P.life[i] -= dt;
        if (P.life[i] <= 0) { P.alive[i] = 0; P.n--; continue; }
        if (!P.rest[i]) {
          P.vy[i] -= P.grav[i] * dt;
          if (P.drag[i]) { const f = Math.max(0, 1 - P.drag[i] * dt); P.vx[i] *= f; P.vz[i] *= f; if (P.grav[i] <= 0) P.vy[i] *= f; }
          P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
          P.ang[i] += P.av[i] * dt;
          if (P.grav[i] > 0) {
            const g = gy(P.x[i], P.z[i]) + P.s[i] * 0.5;
            if (P.y[i] < g) {
              P.y[i] = g;
              if (Math.abs(P.vy[i]) < 1.2) { P.rest[i] = 1; P.ang[i] = Math.round(P.ang[i] / (Math.PI / 2)) * (Math.PI / 2); }
              else { P.vy[i] *= -0.25; P.vx[i] *= 0.5; P.vz[i] *= 0.5; P.av[i] *= 0.5; }
            }
          }
        }
        P.s[i] += P.grow[i] * dt;
      }
      let s = P.s[i];
      const lf = P.life[i] / P.max[i];
      if (P.fade[i] && P.life[i] < 0.7) s *= P.life[i] / 0.7;
      if (!isLit) s *= Math.min(1, lf * 2);
      if (s <= 0.002) continue;
      _q.setFromAxisAngle(AXES[P.axis[i]], P.ang[i]);
      if (isLit) batch.pushRGB(P.x[i], P.y[i], P.z[i], _q, s, s, s, P.r[i], P.g[i], P.b[i]);
      else { const f = Math.min(1, lf * 1.5); batch.pushRGB(P.x[i], P.y[i], P.z[i], _q, s, s, s, P.r[i] * f, P.g[i] * f, P.b[i] * f); }
    }
  }
}
const Z = new THREE.Vector3(0, 0, 1);
