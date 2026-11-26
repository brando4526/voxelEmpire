// Grid A* pathfinding (8-directional, no corner cutting) with partial-path fallback.
export class PathFinder {
  constructor(n) {
    this.n = n;
    const N = n * n;
    this.g = new Float32Array(N);
    this.came = new Int32Array(N);
    this.stamp = new Uint32Array(N);
    this.closed = new Uint32Array(N);
    this.gen = 1;
    this.heap = new Int32Array(N * 2);
    this.hf = new Float32Array(N * 2);
    this.budget = 0;
  }
  // blocked(i) -> bool ; goal(i) -> bool ; (hx,hz) heuristic target tile
  find(blocked, sx, sz, goal, hx, hz, maxNodes = 5000) {
    const n = this.n, g = this.g, came = this.came, stamp = this.stamp, closed = this.closed;
    const gen = ++this.gen;
    const start = sx + sz * n;
    let hs = 0;
    const heap = this.heap, hf = this.hf;
    const push = (i, f) => {
      let k = hs++;
      heap[k] = i; hf[k] = f;
      while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= hf[k]) break; const ti = heap[p], tf = hf[p]; heap[p] = heap[k]; hf[p] = hf[k]; heap[k] = ti; hf[k] = tf; k = p; }
    };
    const pop = () => {
      const top = heap[0]; hs--;
      if (hs > 0) {
        heap[0] = heap[hs]; hf[0] = hf[hs];
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1; let m = k;
          if (l < hs && hf[l] < hf[m]) m = l; if (r < hs && hf[r] < hf[m]) m = r;
          if (m === k) break;
          const ti = heap[m], tf = hf[m]; heap[m] = heap[k]; hf[m] = hf[k]; heap[k] = ti; hf[k] = tf; k = m;
        }
      }
      return top;
    };
    const H = (x, z) => { const dx = Math.abs(x - hx), dz = Math.abs(z - hz); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    g[start] = 0; stamp[start] = gen; came[start] = -1;
    push(start, H(sx, sz));
    let best = start, bestH = H(sx, sz), expanded = 0, found = -1;
    while (hs > 0) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      if (goal(cur)) { found = cur; break; }
      if (++expanded > maxNodes) break;
      const cx = cur % n, cz = (cur - cx) / n;
      const h = H(cx, cz);
      if (h < bestH) { bestH = h; best = cur; }
      const gc = g[cur];
      for (let d = 0; d < 8; d++) {
        const dx = DX[d], dz = DZ[d];
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = nx + nz * n;
        if (closed[ni] === gen || blocked(ni)) continue;
        if (dx && dz && (blocked(cx + dx + cz * n) || blocked(cx + (cz + dz) * n))) continue;
        const ng = gc + (dx && dz ? 1.4142 : 1);
        if (stamp[ni] !== gen || ng < g[ni]) {
          stamp[ni] = gen; g[ni] = ng; came[ni] = cur;
          push(ni, ng + H(nx, nz) * 1.05);
        }
      }
    }
    this.budget += expanded;
    const end = found >= 0 ? found : best;
    const path = [];
    for (let c = end; c !== -1 && c !== undefined; c = came[c]) { path.push(c); if (c === start) break; }
    path.reverse();
    return { path, complete: found >= 0 };
  }
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

// Check straight line walkability between two world points for a body of radius r
export function lineClear(blocked, n, x0, z0, x1, z1, r = 0.22) {
  const dx = x1 - x0, dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  const steps = Math.ceil(dist / 0.2);
  const offs = r > 0 ? [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r], [r, 0], [-r, 0], [0, r], [0, -r]] : [[0, 0]];
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const x = x0 + dx * t, z = z0 + dz * t;
    for (const [ox, oz] of offs) {
      const tx = Math.floor(x + ox), tz = Math.floor(z + oz);
      if (tx < 0 || tz < 0 || tx >= n || tz >= n) return false;
      if (blocked(tx + tz * n)) return false;
    }
  }
  return true;
}

// Smooth a tile path into world waypoints (keeping a clearance of r around the body)
export function smoothPath(blocked, n, sx, sz, tiles, r = 0.22) {
  const pts = tiles.map(i => [(i % n) + 0.5, Math.floor(i / n) + 0.5]);
  if (!pts.length) return [];
  const out = [];
  let ax = sx, az = sz, k = 0;
  while (k < pts.length) {
    let far = k;
    for (let j = Math.min(pts.length - 1, k + 14); j > k; j--) {
      if (lineClear(blocked, n, ax, az, pts[j][0], pts[j][1], r)) { far = j; break; }
    }
    out.push(pts[far]);
    ax = pts[far][0]; az = pts[far][1];
    k = far + 1;
  }
  return out;
}
