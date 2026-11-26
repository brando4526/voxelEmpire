// Voxel geometry helpers, shared materials (with fog-of-war shader), dynamic box batches.
import * as THREE from 'three';

export const VOX = 1 / 8; // building voxel size in world units (1 tile = 8 voxels)

// Shared fog-of-war uniforms. uFog: R channel 0 = unexplored, ~0.5 explored, 1 visible.
export const fogUniforms = {
  uFogTex: { value: null },
  uMapSize: { value: 1 },
  uFogOn: { value: 1 },
  uTime: { value: 0 },
};

function hashColorJitter(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

// Patch a material to apply fog-of-war darkening (and optional voxel speckle).
export function patchFog(mat, { voxel = 0, grid = 0, wave = 0 } = {}) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFogTex = fogUniforms.uFogTex;
    shader.uniforms.uMapSize = fogUniforms.uMapSize;
    shader.uniforms.uFogOn = fogUniforms.uFogOn;
    shader.uniforms.uTime = fogUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFogWP;\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${wave ? `transformed.y += sin(transformed.x * 0.9 + uTime * 1.3) * 0.025 + cos(transformed.z * 0.7 + uTime * 1.1) * 0.025;` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fogWP4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogWP4 = instanceMatrix * fogWP4;
        #endif
        fogWP4 = modelMatrix * fogWP4;
        vFogWP = fogWP4.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFogWP;
        uniform sampler2D uFogTex;
        uniform float uMapSize;
        uniform float uFogOn;
        float vxHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${voxel ? `{ vec3 vc = floor(vFogWP * ${(1 / VOX).toFixed(1)} + 0.001);
          diffuseColor.rgb *= 0.93 + 0.1 * vxHash(vc); }` : ''}
        ${grid ? `{ vec2 g = abs(fract(vFogWP.xz) - 0.5);
          float e = smoothstep(0.47, 0.5, max(g.x, g.y));
          diffuseColor.rgb *= 1.0 - 0.07 * e; }` : ''}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uFogOn > 0.5) {
          float fogv = texture2D(uFogTex, vFogWP.xz / uMapSize).r;
          gl_FragColor.rgb *= fogv;
        }`);
  };
  mat.customProgramCacheKey = () => `fog-${voxel}-${grid}-${wave}`;
  return mat;
}

export const materials = {};
export const waterUniforms = { uShoreTex: { value: null } };

// Water: layered moving waves (faceted), blocky whitecaps on the crests and surf rolling onto shores.
function makeWaterMaterial() {
  const mat = new THREE.MeshPhongMaterial({ color: 0x2a6fb0, transparent: true, opacity: 0.82, shininess: 90, specular: 0x9ab8d8, flatShading: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uFogTex: fogUniforms.uFogTex, uMapSize: fogUniforms.uMapSize, uFogOn: fogUniforms.uFogOn, uTime: fogUniforms.uTime, uShoreTex: waterUniforms.uShoreTex });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFogWP; varying float vWave;
        uniform float uTime; uniform sampler2D uShoreTex; uniform float uMapSize;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 p = transformed.xz;
          float inMapV = step(0.0, p.x) * step(p.x, uMapSize) * step(0.0, p.y) * step(p.y, uMapSize);
          float calm = 1.0 - 0.6 * texture2D(uShoreTex, p / uMapSize).r * inMapV;
          float w = sin(p.x * 0.55 + p.y * 0.25 + uTime * 1.25) * 0.035
                  + sin(p.y * 0.8 - p.x * 0.3 - uTime * 1.05) * 0.028
                  + sin((p.x + p.y) * 1.9 + uTime * 2.4) * 0.012
                  + sin((p.x - p.y) * 2.7 - uTime * 3.1) * 0.007;
          w *= calm;
          transformed.y += w;
          vWave = w / max(calm, 0.25);
        }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vFogWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFogWP; varying float vWave;
        uniform sampler2D uFogTex; uniform sampler2D uShoreTex; uniform float uMapSize; uniform float uFogOn; uniform float uTime;
        float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 wp = vFogWP.xz;
          float inMap = step(0.0, wp.x) * step(wp.x, uMapSize) * step(0.0, wp.y) * step(wp.y, uMapSize);
          // depth tint: lighter turquoise near the coast
          float shoreS = texture2D(uShoreTex, wp / uMapSize).r * inMap;
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.88, vec3(0.22, 0.58, 0.68), shoreS * 0.55);
          // whitecaps: blocky cells drifting with the wind, flickering in and out on wave crests
          vec2 drift = wp + vec2(uTime * 0.35, uTime * 0.18);
          vec2 cell = floor(drift * 5.0);
          float seed = wHash(cell);
          float phase = fract(uTime * 0.3 + seed * 7.0);
          float life = smoothstep(0.0, 0.12, phase) * (1.0 - smoothstep(0.3, 0.42, phase));
          float crest = smoothstep(0.03, 0.06, vWave);
          float cap = step(0.985 - crest * 0.07, wHash(cell + floor(uTime * 0.3 + seed * 7.0))) * life * crest * (1.0 - shoreS * 0.7);
          // surf: thin bands rolling toward the shore, quantised to voxel cells
          vec2 sc = (floor(wp * 4.0) + 0.5) / 4.0;
          float sh = texture2D(uShoreTex, sc / uMapSize).r * inMap;
          float band = sin(sh * 16.0 - uTime * 2.0 + wHash(floor(wp * 2.0)) * 0.6);
          float surf = step(0.93, band) * smoothstep(0.55, 0.8, sh) * 0.8 + step(0.968, sh) * 0.7;
          float foam = clamp(max(cap * 0.9, surf), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0), foam);
          diffuseColor.a = mix(diffuseColor.a, 0.97, foam);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uFogOn > 0.5) gl_FragColor.rgb *= texture2D(uFogTex, vFogWP.xz / uMapSize).r;`);
  };
  mat.customProgramCacheKey = () => 'water-v2';
  return mat;
}

export function initMaterials() {
  materials.static = patchFog(new THREE.MeshLambertMaterial({ vertexColors: true }), { voxel: 1 });
  materials.terrain = patchFog(new THREE.MeshLambertMaterial({ vertexColors: true }), { grid: 1 });
  materials.ghost = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
  materials.water = makeWaterMaterial();
  materials.dynamic = new THREE.MeshLambertMaterial({ color: 0xffffff });
  materials.glow = new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  return materials;
}

// ------------------------------------------------------------------ Voxel builder
// Builds a merged BufferGeometry from axis-aligned boxes (vertex colours). Coordinates in voxels.
export class VoxelBuilder {
  constructor() { this.boxes = []; }
  box(x, y, z, w, h, d, color) {
    if (w <= 0 || h <= 0 || d <= 0) return this;
    this.boxes.push([x, y, z, w, h, d, color]);
    return this;
  }
  // centered on x,z
  cbox(cx, y, cz, w, h, d, color) { return this.box(cx - w / 2, y, cz - d / 2, w, h, d, color); }
  build(scale = VOX, offX = 0, offY = 0, offZ = 0) {
    const n = this.boxes.length;
    const pos = new Float32Array(n * 24 * 3), nor = new Float32Array(n * 24 * 3), col = new Float32Array(n * 24 * 3);
    const idx = new Uint32Array(n * 36);
    const tmp = new THREE.Color();
    let v = 0, ii = 0;
    const faces = [
      // normal, 4 corners (as unit cube offsets)
      [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], 0.86],
      [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], 0.86],
      [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 1.0],
      [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.6],
      [[0, 0, 1], [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], 0.93],
      [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], 0.93],
    ];
    for (let b = 0; b < n; b++) {
      const [x, y, z, w, h, d, color] = this.boxes[b];
      tmp.setHex(color);
      const j = 0.94 + hashColorJitter(b * 7.13 + x * 3.1 + y * 1.7 + z) * 0.1;
      for (const [nrm, corners] of faces) {
        const base = v;
        for (const cn of corners) {
          pos[v * 3] = (x + cn[0] * w) * scale + offX;
          pos[v * 3 + 1] = (y + cn[1] * h) * scale + offY;
          pos[v * 3 + 2] = (z + cn[2] * d) * scale + offZ;
          nor[v * 3] = nrm[0]; nor[v * 3 + 1] = nrm[1]; nor[v * 3 + 2] = nrm[2];
          col[v * 3] = tmp.r * j; col[v * 3 + 1] = tmp.g * j; col[v * 3 + 2] = tmp.b * j;
          v++;
        }
        idx[ii++] = base; idx[ii++] = base + 1; idx[ii++] = base + 2;
        idx[ii++] = base; idx[ii++] = base + 2; idx[ii++] = base + 3;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    g.userData.boxes = this.boxes.map(([x, y, z, w, h, d, color]) => [x * scale + offX, y * scale + offY, z * scale + offZ, w * scale, h * scale, d * scale, color]);
    return g;
  }
}

// ------------------------------------------------------------------ Dynamic box batch
// One InstancedMesh of unit cubes; every frame we push boxes (pos, quat, scale, colour).
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
export class BoxBatch {
  constructor(capacity, material, { shadows = true } = {}) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.mesh = new THREE.InstancedMesh(geo, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = false;
    this.capacity = capacity;
    this.count = 0;
    this.capture = null; // optional array to record boxes
  }
  begin() { this.count = 0; }
  push(px, py, pz, q, sx, sy, sz, color) {
    if (this.capture) this.capture.push([px, py, pz, q.x, q.y, q.z, q.w, sx, sy, sz, color]);
    if (this.count >= this.capacity) return;
    _p.set(px, py, pz); _s.set(sx, sy, sz);
    _m.compose(_p, q, _s);
    this.mesh.setMatrixAt(this.count, _m);
    if (typeof color === 'number') _c.setHex(color); else _c.copy(color);
    this.mesh.setColorAt(this.count, _c);
    this.count++;
  }
  pushRGB(px, py, pz, q, sx, sy, sz, r, g, b) {
    if (this.count >= this.capacity) return;
    _p.set(px, py, pz); _s.set(sx, sy, sz);
    _m.compose(_p, q, _s);
    this.mesh.setMatrixAt(this.count, _m);
    _c.setRGB(r, g, b);
    this.mesh.setColorAt(this.count, _c);
    this.count++;
  }
  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    // Matrix / colour ranges: only upload used part
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, Math.max(1, this.count) * 16);
    this.mesh.instanceColor.clearUpdateRanges();
    this.mesh.instanceColor.addUpdateRange(0, Math.max(1, this.count) * 3);
  }
}

export function shade(hex, f) {
  _c.setHex(hex);
  _c.r = Math.min(1, _c.r * f); _c.g = Math.min(1, _c.g * f); _c.b = Math.min(1, _c.b * f);
  return _c.getHex();
}
export function mix(a, b, t) {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return ca.lerp(cb, t).getHex();
}
