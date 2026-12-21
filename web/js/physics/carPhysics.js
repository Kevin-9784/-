// Single-seater vehicle dynamics: planar bicycle model with combined-slip
// tyres, load transfer, aerodynamic drag/downforce, an engine torque curve
// and an 8-speed gearbox. No ERS, no DRS: a plain starter car.
//
// Frame: three.js world (y up). Heading `yaw` gives forward (sin yaw, 0, cos yaw)
// and left (cos yaw, 0, -sin yaw). Positive yaw rate turns the car left.

import { SURFACE_PARAMS, SURF, makeHit } from './trackWorld.js';

export const CAR = {
  mass: 810, // kg incl. driver
  iz: 1250, // yaw inertia kg m^2
  a: 1.95, // CG -> front axle (m)
  b: 1.65, // CG -> rear axle (m)
  cgH: 0.29,
  trackF: 1.6,
  trackR: 1.56,
  wheelR: 0.36,
  halfWidth: 0.98,
  noseLen: 2.75 + 0.35,
  tailLen: 2.95 - 0.35,
  mu: 1.65,
  muRear: 1.1, // wider rear tyres (also keeps the starter car stable)
  tyreB: 16,
  tyreBRear: 19,
  tyreC: 1.5,
  cdA: 1.05,
  clA: 4.2,
  aeroFront: 0.42,
  brakeMax: 46000,
  brakeBias: 0.6,
  rpmIdle: 4000,
  rpmMax: 12500,
  rpmLimit: 12600,
  // redline speed (km/h) in each gear
  gearTop: [104, 140, 172, 204, 236, 267, 299, 336],
  driveEff: 0.92,
  steerMax: 0.34,
};

const RHO = 1.225;
const G = 9.81;

function torqueAt(rpm) {
  // V6 turbo-like curve, Nm
  const pts = [[3000, 260], [5000, 340], [7000, 420], [9000, 460], [10500, 472], [11500, 462], [12200, 448], [12600, 420]];
  if (rpm <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) {
    if (rpm <= pts[k][0]) {
      const [r0, t0] = pts[k - 1];
      const [r1, t1] = pts[k];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return 0;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class CarPhysics {
  constructor(world, opts = {}) {
    this.world = world;
    this.p = { ...CAR, ...opts };
    const p = this.p;
    p.L = p.a + p.b;
    // overall ratio (engine rev / wheel rev) per gear from redline speed
    this.ratios = p.gearTop.map((kmh) => (p.rpmMax * 2 * Math.PI / 60) / (kmh / 3.6 / p.wheelR));
    this.assists = { tc: true, abs: true, autoGear: true, steer: true };
    this.hint = -1;
    this.q = makeHit();
    this.wq = [makeHit(), makeHit(), makeHit(), makeHit()];
    this._corners = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, rx: 0, rz: 0 }));
    this.reset({ x: 0, y: 0, z: 0, yaw: 0 });
  }

  reset(pose) {
    this.x = pose.x;
    this.z = pose.z;
    this.y = pose.y ?? 0;
    this.yaw = pose.yaw;
    this.vx = 0;
    this.vz = 0;
    this.r = 0;
    this.steer = 0;
    this.gear = 1;
    this.rpm = this.p.rpmIdle;
    this.shiftTimer = 0;
    this.ax = 0;
    this.ay = 0;
    this.u = 0;
    this.v = 0;
    this.slipF = 0;
    this.slipR = 0;
    this.wheelspin = 0;
    this.lockF = 0;
    this.lockR = 0;
    this.wheelAngle = [0, 0, 0, 0];
    this.wheelSurf = [0, 0, 0, 0];
    this.wheelLat = [0, 0, 0, 0];
    this.hold = false;
    this.reverseTimer = 0;
    this.impact = 0;
    this.pitch = 0;
    this.roll = 0;
    this.heave = 0;
    this.hint = -1;
    const q = this.world.locate(this.x, this.z, -1, this.q);
    this.hint = q.i;
    this.y = q.y;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  get speedKmh() {
    return this.speed * 3.6;
  }

  shiftUp() {
    if (this.gear < this.ratios.length && this.gear >= 0) {
      this.gear = this.gear === 0 ? 1 : this.gear + 1;
      this.shiftTimer = 0.05;
    } else if (this.gear === -1) this.gear = 1;
  }

  shiftDown() {
    if (this.gear > 1) {
      this.gear--;
      this.shiftTimer = 0.05;
    } else if (this.gear === 1 && this.speed < 2) this.gear = -1;
  }

  corners() {
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const p = this.p;
    const pts = [
      [p.noseLen, p.halfWidth * 0.98],
      [p.noseLen, -p.halfWidth * 0.98],
      [-p.tailLen, p.halfWidth * 0.55],
      [-p.tailLen, -p.halfWidth * 0.55],
    ];
    const side = [[0.5, p.halfWidth], [0.5, -p.halfWidth], [-1.6, p.halfWidth], [-1.6, -p.halfWidth]];
    const all = this._allCorners || (this._allCorners = [...pts, ...side].map(() => ({ x: 0, z: 0, rx: 0, rz: 0 })));
    [...pts, ...side].forEach(([f, l], k) => {
      const c = all[k];
      // forward (sy, cy), left (cy, -sy)
      c.rx = sy * f + cy * l;
      c.rz = cy * f - sy * l;
      c.x = this.x + c.rx;
      c.z = this.z + c.rz;
    });
    return all;
  }

  /** Impulse response for a contact point penetrating a wall with normal n. */
  applyWallContact(c, nx, nz, pen) {
    const m = this.p.mass;
    const I = this.p.iz;
    // push out
    this.x += nx * pen;
    this.z += nz * pen;
    // velocity of contact point: v + w x r, with w about +y: (r.z*w, -r.x*w)
    const vpx = this.vx + c.rz * this.r;
    const vpz = this.vz - c.rx * this.r;
    const vn = vpx * nx + vpz * nz;
    if (vn >= 0) return 0;
    const rn = c.rz * nx - c.rx * nz; // torque arm (r x n)
    const e = 0.18;
    const jn = (-(1 + e) * vn) / (1 / m + (rn * rn) / I);
    // tangential friction impulse
    const tx = -nz;
    const tz = nx;
    const vt = vpx * tx + vpz * tz;
    const rt = c.rz * tx - c.rx * tz;
    let jt = -vt / (1 / m + (rt * rt) / I);
    const jtMax = 0.35 * jn;
    jt = clamp(jt, -jtMax, jtMax);
    this.vx += (jn * nx + jt * tx) / m;
    this.vz += (jn * nz + jt * tz) / m;
    this.r += (rn * jn + rt * jt) / I;
    const hit = -vn;
    this.impact = Math.max(this.impact, hit);
    return hit;
  }

  /** Advance the simulation. input: {throttle, brake, steer(+left), } */
  step(dt, input) {
    const p = this.p;
    const m = p.mass;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // body-frame velocity
    let u = this.vx * sy + this.vz * cy;
    let v = this.vx * cy - this.vz * sy;
    const speed = Math.hypot(u, v);

    // ---------------------------------------------------------------- ground
    const q = this.world.locate(this.x, this.z, this.hint, this.q);
    this.hint = q.i;
    this.y = q.y;
    const along = sy * q.tx + cy * q.tz; // heading vs track direction
    const grade = q.slope * along;
    const gEff = clamp(G + q.vcurv * u * u, 0.25 * G, 3 * G);

    // wheel surfaces (FL, FR, RL, RR)
    const wpos = [[p.a, p.trackF / 2], [p.a, -p.trackF / 2], [-p.b, p.trackR / 2], [-p.b, -p.trackR / 2]];
    let gripF = 0;
    let gripR = 0;
    let rollDrag = 0;
    let vdrag = 0;
    for (let k = 0; k < 4; k++) {
      const [f, l] = wpos[k];
      const wx = this.x + sy * f + cy * l;
      const wz = this.z + cy * f - sy * l;
      const wq = this.world.locate(wx, wz, this.hint, this.wq[k], 6);
      this.wheelSurf[k] = wq.surf;
      this.wheelLat[k] = wq.lat > 0 ? wq.lat - wq.wl : -wq.lat - wq.wr; // >0 beyond the white line
      const sp = SURFACE_PARAMS[wq.surf];
      if (k < 2) gripF += sp.grip / 2;
      else gripR += sp.grip / 2;
      rollDrag += sp.drag / 4;
      vdrag += sp.vdrag / 4;
    }

    // ---------------------------------------------------------------- steering
    // speed-sensitive lock; extra lock is allowed in the direction that
    // points the front wheels along the direction of travel (catching slides)
    let maxSteer = this.assists.steer
      ? Math.min(p.steerMax, 0.045 + 4.6 / Math.max(speed, 1))
      : Math.min(p.steerMax, 0.06 + 6.5 / Math.max(speed, 1));
    const beta = speed > 3 ? Math.atan2(v, Math.max(Math.abs(u), 3)) : 0; // body slip, + = sliding left
    if (Math.sign(input.steer) === Math.sign(beta)) maxSteer = Math.min(p.steerMax, maxSteer + Math.abs(beta));
    const target = clamp(input.steer, -1, 1) * maxSteer;
    const rate = (Math.abs(target) > Math.abs(this.steer) ? 1.6 : 2.6) * (0.4 + maxSteer);
    const dS = target - this.steer;
    this.steer += clamp(dS, -rate * dt, rate * dt);
    const delta = this.steer;

    // ---------------------------------------------------------------- aero & loads
    const qd = 0.5 * RHO * u * u;
    const drag = qd * p.cdA;
    const df = qd * p.clA;
    const wF = (m * gEff * p.b) / p.L + df * p.aeroFront - (m * this.ax * p.cgH) / p.L;
    const wR = (m * gEff * p.a) / p.L + df * (1 - p.aeroFront) + (m * this.ax * p.cgH) / p.L;
    const Fzf = Math.max(wF, 300);
    const Fzr = Math.max(wR, 300);
    const loadSens = (Fz, Fz0) => clamp(1 - 0.07 * (Fz / Fz0 - 1), 0.82, 1.05);
    const muF = p.mu * gripF * loadSens(Fzf, (m * G * p.b) / p.L);
    const muR = p.mu * p.muRear * gripR * loadSens(Fzr, (m * G * p.a) / p.L);

    // ---------------------------------------------------------------- engine / gearbox
    const throttleIn = this.hold ? 0 : clamp(input.throttle, 0, 1);
    const brakeIn = clamp(input.brake, 0, 1);
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    // reverse handling: hold brake while stopped
    if (this.gear > 0 && speed < 0.8 && brakeIn > 0.5 && throttleIn < 0.05) {
      this.reverseTimer += dt;
      if (this.reverseTimer > 0.6 && this.assists.autoGear) this.gear = -1;
    } else if (this.gear === -1 && throttleIn > 0.1 && u > -0.8) {
      this.gear = 1;
      this.reverseTimer = 0;
    } else this.reverseTimer = 0;

    let throttle = throttleIn;
    let brake = brakeIn;
    if (this.gear === -1) {
      // in reverse the brake pedal drives backwards, throttle brakes
      throttle = brakeIn;
      brake = throttleIn;
    }
    const gearIdx = Math.max(this.gear, 1) - 1;
    const ratio = this.gear === -1 ? this.ratios[0] : this.ratios[gearIdx];
    const wheelRpm = (Math.abs(u) / p.wheelR) * 60 / (2 * Math.PI);
    let rpm = wheelRpm * ratio;
    const roadRpm = rpm; // engine speed if the clutch were fully closed
    const launchRpm = p.rpmIdle + throttle * 5500;
    let clutchSlip = false;
    if (rpm < launchRpm && this.gear !== 0) {
      rpm = Math.max(rpm, Math.min(launchRpm, p.rpmIdle + 7000));
      clutchSlip = true;
    }
    if (this.hold) rpm = p.rpmIdle + clamp(input.throttle, 0, 1) * 8000;
    let Fdrive = 0;
    if (this.gear !== 0 && this.shiftTimer <= 0 && !this.hold) {
      const T = rpm >= p.rpmLimit ? 0 : torqueAt(rpm);
      Fdrive = (T * ratio * p.driveEff / p.wheelR) * throttle;
      if (this.gear === -1) Fdrive = -Math.min(Fdrive, 3500) * (u < -5 ? 0 : 1);
    }
    // engine braking
    if (this.gear > 0 && throttle < 0.05 && u > 1) Fdrive -= 900 + 900 * (rpm / p.rpmMax);
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 25);

    // automatic gearbox
    if (this.assists.autoGear && this.gear > 0 && this.shiftTimer <= 0) {
      if (this.rpm > 12150 && this.gear < this.ratios.length && !clutchSlip) this.shiftUp();
      else if (this.gear > 1) {
        const lower = wheelRpm * this.ratios[this.gear - 2];
        if (lower < 11400 && (roadRpm < 7600 || (brake > 0.3 && lower < 10800))) this.shiftDown();
      }
    }

    // ---------------------------------------------------------------- tyres
    const sgnU = u >= 0 ? 1 : -1;
    const uEff = Math.max(Math.abs(u), 5);
    const alphaF = Math.atan2(v + p.a * this.r, uEff) - delta * sgnU;
    const alphaR = Math.atan2(v - p.b * this.r, uEff);
    const mfF = (a) => Math.sin(p.tyreC * Math.atan(p.tyreB * a));
    const mfR = (a) => Math.sin(p.tyreC * Math.atan(p.tyreBRear * a));

    // pure lateral demand of each axle
    const capF = muF * Fzf;
    const capR = muR * Fzr;
    const FyF0 = -capF * mfF(alphaF);
    const FyR0 = -capR * mfR(alphaR);
    // grip left for longitudinal force on the friction ellipse
    const roomF = Math.sqrt(Math.max(0, capF * capF - FyF0 * FyF0));
    const roomR = Math.sqrt(Math.max(0, capR * capR - FyR0 * FyR0));

    // longitudinal
    const brakeF = brake * p.brakeMax * p.brakeBias;
    const brakeR = brake * p.brakeMax * (1 - p.brakeBias);
    let Fxf = -brakeF * sgnU;
    let Fxr = Fdrive - brakeR * sgnU;
    this.lockF = 0;
    this.lockR = 0;
    this.wheelspin = 0;
    // front axle: brakes only
    if (Math.abs(Fxf) > 0) {
      if (this.assists.abs) {
        const lim = Math.max(0.4 * capF, roomF * 0.98);
        if (Math.abs(Fxf) > lim) Fxf = Math.sign(Fxf) * lim;
      } else if (Math.abs(Fxf) > capF) {
        Fxf = Math.sign(Fxf) * capF * 0.8;
        this.lockF = 1;
      }
    }
    // rear axle: drive and brakes
    const driving = Fdrive > 0 && brake < 0.05;
    // slip angle at which the rear tyre peaks; past it the assists back off
    const peakR = Math.tan(Math.PI / (2 * p.tyreC)) / p.tyreBRear;
    const overR = Math.abs(alphaR) - 0.8 * peakR;
    if (driving && this.assists.tc) {
      let lim = Math.max(0.1 * capR, roomR * 0.8);
      if (overR > 0) lim *= Math.max(0.1, 1 - overR * 14);
      if (Fxr > lim) Fxr = lim;
    } else if (!driving && this.assists.abs && Math.abs(Fxr) > 0) {
      const lim = Math.max(0.3 * capR, roomR * 0.85);
      if (Math.abs(Fxr) > lim) Fxr = Math.sign(Fxr) * lim;
    }
    if (Math.abs(Fxr) > capR) {
      Fxr = Math.sign(Fxr) * capR * 0.82;
      if (Fdrive > 0 && Math.sign(Fxr) === sgnU) this.wheelspin = 1;
      else this.lockR = 1;
    }
    const ellipse = (Fx, cap) => Math.sqrt(Math.max(0.04, 1 - (Fx / cap) * (Fx / cap)));
    const Fyf = FyF0 * (this.lockF ? 0.15 : ellipse(Fxf, capF));
    const Fyr = FyR0 * (this.lockR || this.wheelspin ? 0.35 : ellipse(Fxr, capR));
    this.slipF = Math.abs(alphaF);
    this.slipR = Math.abs(alphaR);

    // stationary: no rolling backwards on slopes when braking/holding
    const standing = speed < 0.6 && (brake > 0.1 || this.hold) && throttle < 0.05;

    // ---------------------------------------------------------------- forces
    const cd = Math.cos(delta);
    const sd = Math.sin(delta);
    const roll = (0.012 * m * G + rollDrag * m * G + vdrag * m * G * Math.abs(u)) * sgnU * Math.min(1, Math.abs(u) / 1.5);
    let Fx = Fxr + Fxf * cd - Fyf * sd - drag * sgnU - roll - m * G * grade;
    const Fy = Fyr + Fyf * cd + Fxf * sd;
    let Mz = p.a * (Fyf * cd + Fxf * sd) - p.b * Fyr - this.r * 900;
    // stability assist (part of TC): a yaw moment against oversteer, the way
    // per-wheel braking would do it on a road car
    this.stability = 0;
    if (this.assists.tc && u > 8) {
      const excess = Math.abs(alphaR) - Math.abs(alphaF) - 0.015;
      if (excess > 0 && Math.abs(alphaR) > 0.6 * peakR) {
        const k = Math.min(1, excess / 0.06);
        Mz -= Math.sign(this.r) * k * 0.3 * capR * p.b;
        this.stability = k;
      }
    }

    // brakes cannot push a nearly stopped car backwards
    if (Math.abs(u) < 1.0 && brake > 0 && Math.sign(Fx) !== sgnU && Math.abs(Fdrive) < 1) {
      Fx = -u * m / Math.max(dt, 1e-3) * 0.5;
    }

    const axB = Fx / m;
    const ayB = Fy / m;
    this.ax += (axB - this.ax) * Math.min(1, dt * 20);
    this.ay += (ayB - this.ay) * Math.min(1, dt * 20);

    // integrate in world frame
    this.vx += (axB * sy + ayB * cy) * dt;
    this.vz += (axB * cy - ayB * sy) * dt;
    this.r += (Mz / p.iz) * dt;

    // low-speed kinematic blend keeps parking-speed handling sane
    u = this.vx * sy + this.vz * cy;
    v = this.vx * cy - this.vz * sy;
    const sp2 = Math.hypot(u, v);
    if (sp2 < 4.5) {
      const k = clamp((sp2 - 1.0) / 3.5, 0, 1);
      const rKin = (u * Math.tan(delta)) / p.L;
      this.r = this.r * k + rKin * (1 - k);
      v = v * k + rKin * p.b * (1 - k);
      this.vx = u * sy + v * cy;
      this.vz = u * cy - v * sy;
    }
    if (standing) {
      this.vx *= 0.8;
      this.vz *= 0.8;
      this.r *= 0.8;
    }
    if (this.hold) {
      this.vx = 0;
      this.vz = 0;
      this.r = 0;
    }

    this.yaw += this.r * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // ---------------------------------------------------------------- walls
    this.impact = 0;
    this.world.collide(this);

    // ---------------------------------------------------------------- visual attitude
    this.u = this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
    this.v = this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw);
    const pitchT = Math.atan(grade) - clamp(this.ax, -60, 30) * 0.0011;
    const rollT = clamp(this.ay, -60, 60) * 0.0013;
    const k = Math.min(1, dt * 8);
    this.pitch += (pitchT - this.pitch) * k;
    this.roll += (rollT - this.roll) * k;
    const spin = (this.u / p.wheelR) * dt;
    for (let w = 0; w < 4; w++) {
      const front = w < 2;
      let s = spin;
      if ((front && this.lockF) || (!front && this.lockR)) s = 0;
      if (!front && this.wheelspin) s = spin * 1.8 + 0.3 * dt * 60;
      this.wheelAngle[w] += s;
    }
    this.drive = Fdrive;
    this.brakeIn = brake;
    this.throttleIn = throttle;
  }
}
