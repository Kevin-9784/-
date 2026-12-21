// Practice session: start lights, lap & sector timing, track limits, live
// delta and the best-lap ghost.
import { loadRecord, saveRecord, loadGhost, saveGhost } from '../settings.js';

const PROFILE_STEP = 10; // metres between delta samples
const GHOST_DT = 0.05;

export class Session {
  constructor(trackId, world, events = {}) {
    this.trackId = trackId;
    this.world = world;
    this.L = world.L;
    this.sectorBounds = world.data.sectors;
    this.events = events; // callbacks: onLap, onSector, onMessage, onLights
    this.record = loadRecord(trackId) || { best: null, sectors: null, bestSectors: [null, null, null], profile: null, laps: 0 };
    this.ghost = loadGhost(trackId);
    this.reset();
  }

  reset() {
    this.phase = 'grid'; // grid -> lights -> running
    this.lightsOn = 0;
    this.lightTimer = 0;
    this.lightsOutAt = 0;
    this.time = 0;
    this.lapStart = 0;
    this.lap = 1;
    this.sector = 0;
    this.sectorStart = 0;
    this.sectorTimes = [null, null, null];
    this.lastLap = null;
    this.lastS = null;
    this.invalid = false;
    this.standing = true;
    this.offTimer = 0;
    this.profile = [];
    this.ghostRec = [];
    this.ghostTimer = 0;
    this.sessionBest = null;
    this.lapTimes = [];
  }

  startLights() {
    this.phase = 'lights';
    this.lightTimer = 0;
    this.lightsOn = 0;
    this.lightsOutAt = 5 + 0.6 + Math.random() * 2.2;
  }

  get lapTime() {
    return this.phase === 'running' ? this.time - this.lapStart : 0;
  }

  /** Live delta to the best lap at the current distance. */
  delta(s) {
    const prof = this.record.profile;
    if (!prof || this.standing || this.phase !== 'running') return null;
    const f = s / PROFILE_STEP;
    const k = Math.floor(f);
    if (k + 1 >= prof.length) return null;
    const ref = prof[k] + (prof[k + 1] - prof[k]) * (f - k);
    return this.lapTime - ref;
  }

  ghostPose() {
    const g = this.ghost;
    if (!g || this.standing || this.phase !== 'running') return null;
    const t = this.lapTime / GHOST_DT;
    const k = Math.floor(t);
    const n = g.length / 4;
    if (k + 1 >= n) return null;
    const a = k * 4;
    const b = a + 4;
    const f = t - k;
    let dy = g[b + 3] - g[a + 3];
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const x = g[a] + (g[b] - g[a]) * f;
    const z = g[a + 2] + (g[b + 2] - g[a + 2]) * f;
    return { x, y: g[a + 1] + (g[b + 1] - g[a + 1]) * f, z, yaw: g[a + 3] + dy * f };
  }

  update(dt, car) {
    this.time += dt;
    const ev = this.events;
    if (this.phase === 'lights') {
      this.lightTimer += dt;
      const on = Math.min(5, Math.floor(this.lightTimer));
      if (on !== this.lightsOn && this.lightTimer < this.lightsOutAt) {
        this.lightsOn = on;
        ev.onLights?.(on);
      }
      if (this.lightTimer >= this.lightsOutAt) {
        this.lightsOn = 0;
        ev.onLights?.(0, true);
        this.phase = 'running';
        this.lapStart = this.time;
        this.sectorStart = this.time;
        car.hold = false;
      }
      return;
    }
    if (this.phase !== 'running') return;

    const s = car.q.s;
    const L = this.L;
    if (this.lastS == null) this.lastS = s;
    const ds = s - this.lastS;
    const forward = ds > -L / 2 ? (ds < L / 2 ? ds : ds - L) : ds + L;

    // track limits: all four wheels beyond the white line
    const off = car.wheelLat.every((d) => d > 0.18);
    if (off) this.offTimer += dt;
    else this.offTimer = 0;
    if (this.offTimer > 0.15 && !this.invalid) {
      this.invalid = true;
      ev.onMessage?.('TRACK LIMITS · LAP INVALIDATED', 'warn');
    }

    // delta profile (only meaningful on flying laps)
    const k = Math.floor(s / PROFILE_STEP);
    if (!this.standing && this.lastS <= s && k >= this.profile.length && k - this.profile.length < 3) {
      while (this.profile.length <= k) this.profile.push(this.lapTime);
    }
    // ghost recording
    this.ghostTimer += dt;
    while (this.ghostTimer >= GHOST_DT) {
      this.ghostTimer -= GHOST_DT;
      this.ghostRec.push(+car.x.toFixed(2), +car.y.toFixed(2), +car.z.toFixed(2), +car.yaw.toFixed(3));
    }

    // sector boundaries
    const crossed = (b) => this.lastS < b && s >= b && forward > 0 && forward < 50;
    if (this.sector < 2 && crossed(this.sectorBounds[this.sector])) {
      const st = this.time - this.sectorStart;
      this.sectorTimes[this.sector] = st;
      ev.onSector?.(this.sector, st, this._sectorColour(this.sector, st));
      this.sector++;
      this.sectorStart = this.time;
    }

    // start/finish line
    const crossedLine = this.lastS > L - 60 && s < 60 && forward > 0;
    const crossedBack = this.lastS < 60 && s > L - 60 && forward < 0;
    if (crossedBack) {
      this.invalid = true;
      ev.onMessage?.('WRONG WAY', 'warn');
    }
    if (crossedLine) {
      // laps are timed line to line; the first crossing after the start begins lap 1
      if (this.sector === 2 && !this.standing) {
        const lapTime = this.time - this.lapStart;
        const st = this.time - this.sectorStart;
        this.sectorTimes[2] = st;
        ev.onSector?.(2, st, this._sectorColour(2, st));
        this._finishLap(lapTime);
      }
      this.standing = false;
      this._beginLap();
    }
    this.lastS = s;
  }

  /** Called when the car is reset to the track mid-lap. */
  invalidate(msg = 'CAR RESET · LAP INVALIDATED') {
    if (this.phase === 'running' && !this.invalid) {
      this.invalid = true;
      this.events.onMessage?.(msg, 'warn');
    }
  }

  _sectorColour(i, t) {
    const b = this.record.bestSectors[i];
    if (this.invalid) return 'invalid';
    if (b == null || t < b) return 'purple';
    return 'yellow';
  }

  _beginLap() {
    this.lapStart = this.time;
    this.sectorStart = this.time;
    this.sector = 0;
    this.invalid = false;
    this.offTimer = 0;
    this.profile = [0];
    this.ghostRec = [];
    this.ghostTimer = 0;
    this.sectorTimes = [null, null, null];
  }

  _finishLap(lapTime) {
    const rec = this.record;
    const valid = !this.invalid;
    const flying = this.lap > 1;
    this.lastLap = { time: lapTime, valid, sectors: [...this.sectorTimes], lap: this.lap };
    this.lapTimes.push(this.lastLap);
    let isBest = false;
    if (valid) {
      rec.laps = (rec.laps || 0) + 1;
      this.sectorTimes.forEach((st, i) => {
        if (st != null && (rec.bestSectors[i] == null || st < rec.bestSectors[i])) rec.bestSectors[i] = st;
      });
      if (this.sessionBest == null || lapTime < this.sessionBest) this.sessionBest = lapTime;
      if (rec.best == null || lapTime < rec.best) {
        isBest = true;
        rec.best = lapTime;
        rec.sectors = [...this.sectorTimes];
        rec.profile = this.profile.map((v) => +v.toFixed(3));
        rec.date = new Date().toISOString();
        this.ghost = this.ghostRec.slice();
        saveGhost(this.trackId, this.ghost);
      }
      saveRecord(this.trackId, rec);
    }
    this.events.onLap?.({ ...this.lastLap, isBest, flying });
    this.lap++;
  }
}
