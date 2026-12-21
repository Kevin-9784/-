// Simple driver used for the attract/demo mode and for automated lap tests:
// pure-pursuit steering along the centreline and a curvature-based speed plan.
import { CAR } from '../physics/carPhysics.js';

export class Autopilot {
  constructor(world, car, { pace = 0.88, lineOffset = 0 } = {}) {
    this.world = world;
    this.car = car;
    this.pace = pace;
    const n = world.n;
    // curvature from heading change over +-3 samples
    const k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(world.tx[(i - 3 + n) % n], world.tz[(i - 3 + n) % n]);
      const b = Math.atan2(world.tx[(i + 3) % n], world.tz[(i + 3) % n]);
      let d = b - a;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      k[i] = Math.abs(d) / (6 * world.ds);
    }
    // grip envelope measured from the car model (skidpad test):
    // a_max(v) ~= g * (1.55 + 0.000405 v^2)
    const g0 = 9.81 * 1.55 * pace;
    const g2 = 9.81 * 0.000405 * pace;
    const vmax = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const den = k[i] - g2;
      vmax[i] = den <= 0 ? 95 : Math.min(95, Math.sqrt(g0 / den));
    }
    // braking envelope (backwards pass, wraps round the lap)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const j = (i + 1) % n;
        const vj = vmax[j];
        const dec = (g0 + g2 * vj * vj) * 0.92 + 0.0008 * vj * vj;
        vmax[i] = Math.min(vmax[i], Math.sqrt(vj * vj + 2 * dec * world.ds));
      }
    }
    this.vmax = vmax;
    this.lineOffset = lineOffset;
  }

  control() {
    const car = this.car;
    const w = this.world;
    const q = car.q;
    const n = w.n;
    const speed = car.speed;
    const look = 5 + speed * 0.3;
    const j = (q.i + Math.round(look / w.ds)) % n;
    const tx = w.x[j] + w.tz[j] * this.lineOffset;
    const tz = w.z[j] - w.tx[j] * this.lineOffset;
    const dx = tx - car.x;
    const dz = tz - car.z;
    // pure pursuit relative to the direction of travel, plus the body slip
    // angle so the front wheels follow the velocity when the car slides
    const sy = Math.sin(car.yaw);
    const cy = Math.cos(car.yaw);
    const u = car.vx * sy + car.vz * cy;
    const v = car.vx * cy - car.vz * sy;
    const beta = speed > 3 ? Math.atan2(v, Math.max(u, 3)) : 0;
    const fwd = dx * sy + dz * cy;
    const left = dx * cy - dz * sy;
    const alpha = Math.atan2(left, fwd) - beta;
    const L = CAR.a + CAR.b;
    const delta = Math.atan2(2 * L * Math.sin(alpha), Math.max(look, 1)) + beta * 0.8;
    const maxSteer = Math.min(CAR.steerMax, 0.045 + 4.6 / Math.max(speed, 1));
    const steer = Math.max(-1, Math.min(1, delta / maxSteer));
    const target = this.vmax[(q.i + 2) % n];
    let throttle = 0;
    let brake = 0;
    if (speed < target - 1) throttle = 1;
    else if (speed < target + 0.5) throttle = 0.4;
    else brake = Math.min(1, (speed - target) / 6);
    // ease off when the rear is sliding
    if (car.slipR > 0.1) throttle = Math.min(throttle, 0.25);
    return { throttle, brake, steer };
  }
}
