// Track-relative world: centreline queries, surfaces, elevation and walls.
// Coordinates are three.js world space (x, y up, z). Data comes from the
// Blender build (assets/tracks/<id>.json).

export const SURF = { TRACK: 0, KERB: 1, GRASS: 2, GRAVEL: 3, RUNOFF: 4, PIT: 5 };
const RUNOFF_TO_SURF = [SURF.GRASS, SURF.GRAVEL, SURF.RUNOFF];

// grip multiplier, rolling drag (in g), extra drag per (m/s)^1, bumpiness
export const SURFACE_PARAMS = [
  { name: 'track', grip: 1.0, drag: 0.0, vdrag: 0.0, bump: 0.0 },
  { name: 'kerb', grip: 0.93, drag: 0.0, vdrag: 0.0, bump: 1.0 },
  { name: 'grass', grip: 0.55, drag: 0.06, vdrag: 0.0025, bump: 0.35 },
  { name: 'gravel', grip: 0.45, drag: 0.35, vdrag: 0.012, bump: 0.6 },
  { name: 'runoff', grip: 0.96, drag: 0.0, vdrag: 0.0, bump: 0.05 },
  { name: 'pit', grip: 1.0, drag: 0.0, vdrag: 0.0, bump: 0.0 },
];

export class TrackWorld {
  constructor(data) {
    this.data = data;
    const n = (this.n = data.n);
    this.ds = data.ds;
    this.L = data.length;
    const f = (a) => Float32Array.from(a);
    this.x = f(data.x);
    this.y = f(data.y);
    this.z = f(data.z);
    this.wl = f(data.wl);
    this.wr = f(data.wr);
    this.kl = f(data.kl);
    this.kr = f(data.kr);
    this.bl = f(data.bl);
    this.br = f(data.br);
    this.rl = Uint8Array.from(data.rl);
    this.rr = Uint8Array.from(data.rr);
    // segment direction (i -> i+1) and left normal
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.segLen = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const dx = this.x[j] - this.x[i];
      const dz = this.z[j] - this.z[i];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
      this.segLen[i] = l;
    }
    // slope dy/ds and vertical curvature d2y/ds2 (smoothed)
    this.slope = new Float32Array(n);
    this.vcurv = new Float32Array(n);
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.y[(i - 2 + n) % n];
      const b = this.y[i];
      const c = this.y[(i + 2) % n];
      this.slope[i] = (c - a) / (4 * this.ds);
      raw[i] = (a - 2 * b + c) / (4 * this.ds * this.ds);
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) s += raw[(i + k + n) % n];
      this.vcurv[i] = s / 9;
    }
    // coarse spatial hash for global lookups
    this.cell = 40;
    this.grid = new Map();
    for (let i = 0; i < n; i++) {
      const key = this._key(Math.floor(this.x[i] / this.cell), Math.floor(this.z[i] / this.cell));
      let arr = this.grid.get(key);
      if (!arr) this.grid.set(key, (arr = []));
      arr.push(i);
    }
    this._q = makeHit();
  }

  _key(cx, cz) {
    return cx * 73856093 + cz * 19349663;
  }

  /** Nearest centreline segment to (px,pz). With hint >= 0 only nearby
   * segments are searched (continuous tracking); otherwise a global search. */
  locate(px, pz, hint = -1, out = makeHit(), window = 14) {
    const n = this.n;
    let best = Infinity;
    let bi = 0;
    let bt = 0;
    const test = (i) => {
      const dx = px - this.x[i];
      const dz = pz - this.z[i];
      let t = (dx * this.tx[i] + dz * this.tz[i]) / this.segLen[i];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = dx - this.tx[i] * t * this.segLen[i];
      const ez = dz - this.tz[i] * t * this.segLen[i];
      const d2 = ex * ex + ez * ez;
      if (d2 < best) {
        best = d2;
        bi = i;
        bt = t;
      }
    };
    if (hint >= 0) {
      for (let k = -window; k <= window; k++) test((hint + k + n) % n);
      // if we are far from the centreline the hint may be stale: fall back
      const lim = Math.max(this.bl[bi], this.br[bi]) + 25;
      if (best > lim * lim) return this.locate(px, pz, -1, out);
    } else {
      const cx = Math.floor(px / this.cell);
      const cz = Math.floor(pz / this.cell);
      for (let r = 1; r <= 6 && best === Infinity; r++) {
        for (let a = -r; a <= r; a++) {
          for (let b = -r; b <= r; b++) {
            const arr = this.grid.get(this._key(cx + a, cz + b));
            if (arr) for (const i of arr) { test(i); test((i - 1 + n) % n); }
          }
        }
      }
      if (best === Infinity) for (let i = 0; i < n; i++) test(i);
    }
    const i = bi;
    const j = (i + 1) % n;
    const t = bt;
    out.i = i;
    out.t = t;
    out.s = (i + t) * this.ds;
    // lateral offset, +ve to the left of the direction of travel
    const dx = px - this.x[i];
    const dz = pz - this.z[i];
    out.lat = dx * this.tz[i] - dz * this.tx[i];
    out.y = this.y[i] + (this.y[j] - this.y[i]) * t;
    out.tx = this.tx[i];
    out.tz = this.tz[i];
    out.slope = this.slope[i] + (this.slope[j] - this.slope[i]) * t;
    out.vcurv = this.vcurv[i];
    out.wl = this.wl[i] + (this.wl[j] - this.wl[i]) * t;
    out.wr = this.wr[i] + (this.wr[j] - this.wr[i]) * t;
    out.bl = this.bl[i] + (this.bl[j] - this.bl[i]) * t;
    out.br = this.br[i] + (this.br[j] - this.br[i]) * t;
    const lat = out.lat;
    if (lat <= out.wl && lat >= -out.wr) out.surf = SURF.TRACK;
    else if (lat > 0) out.surf = lat <= out.wl + this.kl[i] ? SURF.KERB : RUNOFF_TO_SURF[this.rl[i]];
    else out.surf = -lat <= out.wr + this.kr[i] ? SURF.KERB : RUNOFF_TO_SURF[this.rr[i]];
    return out;
  }

  /** Height of the drivable surface (track cross-sections are flat). */
  heightAt(px, pz, hint) {
    return this.locate(px, pz, hint, this._q).y;
  }

  /** Resolve penetration of the car's corner points into the barriers. */
  collide(car) {
    const q = this._q;
    let hit = 0;
    for (const c of car.corners()) {
      this.locate(c.x, c.z, car.hint, q, 10);
      let pen = 0;
      let nx = 0;
      let nz = 0;
      // left normal of the segment is (tz, -tx)
      if (q.lat > q.bl) {
        pen = q.lat - q.bl;
        nx = -q.tz;
        nz = q.tx;
      } else if (q.lat < -q.br) {
        pen = -q.br - q.lat;
        nx = q.tz;
        nz = -q.tx;
      }
      if (pen > 0) {
        hit = Math.max(hit, car.applyWallContact(c, nx, nz, pen));
      }
    }
    return hit;
  }

  /** Pose on the centreline at distance s (for grid/reset). */
  poseAt(s, lat = 0) {
    const n = this.n;
    const f = ((s % this.L) + this.L) % this.L / this.ds;
    const i = Math.floor(f) % n;
    const t = f - Math.floor(f);
    const j = (i + 1) % n;
    const x = this.x[i] + (this.x[j] - this.x[i]) * t + this.tz[i] * lat;
    const z = this.z[i] + (this.z[j] - this.z[i]) * t - this.tx[i] * lat;
    const y = this.y[i] + (this.y[j] - this.y[i]) * t;
    const yaw = Math.atan2(this.tx[i], this.tz[i]);
    return { x, y, z, yaw, i };
  }
}

export function makeHit() {
  return { i: 0, t: 0, s: 0, lat: 0, y: 0, tx: 0, tz: 1, slope: 0, vcurv: 0, wl: 6, wr: 6, bl: 10, br: 10, surf: 0 };
}
