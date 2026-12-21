// Chase, T-cam and cockpit cameras.
import * as THREE from 'three';

export const CAMERA_MODES = ['chase', 'far', 'tcam', 'cockpit'];
const LABELS = { chase: 'Chase cam', far: 'Far chase', tcam: 'T-cam', cockpit: 'Cockpit' };

export class CameraRig {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world; // optional: for keeping the camera above ground
    this.mode = 'chase';
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.camYaw = 0;
    this.initialised = false;
    this.shake = 0;
    this._v = new THREE.Vector3();
  }

  label() {
    return LABELS[this.mode];
  }

  next() {
    const i = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
    this.initialised = false;
    return this.mode;
  }

  setMode(m) {
    if (CAMERA_MODES.includes(m)) this.mode = m;
    this.initialised = false;
  }

  update(car, carView, dt) {
    const cam = this.camera;
    const speed = car.speed;
    const fwdX = Math.sin(car.yaw);
    const fwdZ = Math.cos(car.yaw);
    const inside = this.mode === 'cockpit' || this.mode === 'tcam';
    carView.setDriverVisible(this.mode !== 'cockpit');
    if (inside) {
      // attach to the car body
      const body = carView.body;
      body.updateMatrixWorld(true);
      const eye = this.mode === 'cockpit' ? new THREE.Vector3(0, 0.86, 0.5) : new THREE.Vector3(0, 1.12, -0.2);
      const tgt = this.mode === 'cockpit' ? new THREE.Vector3(0, 0.62, 12) : new THREE.Vector3(0, 0.7, 14);
      eye.applyMatrix4(body.matrixWorld);
      tgt.applyMatrix4(body.matrixWorld);
      const s = this.shake * Math.min(speed / 30, 1);
      eye.y += (Math.random() - 0.5) * s * 0.01;
      cam.position.copy(eye);
      cam.lookAt(tgt);
      cam.fov = this.mode === 'cockpit' ? 72 : 66;
      cam.near = 0.05;
    } else {
      const dist = this.mode === 'far' ? 9.5 : 6.6;
      const height = this.mode === 'far' ? 3.0 : 1.85;
      // camera heading lags behind the car (shows slides) and leans into velocity
      let velYaw = speed > 3 ? Math.atan2(car.vx, car.vz) : car.yaw;
      let d = velYaw - car.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const want = car.yaw + d * 0.35;
      if (!this.initialised) this.camYaw = want;
      let e = want - this.camYaw;
      e = Math.atan2(Math.sin(e), Math.cos(e));
      this.camYaw += e * Math.min(1, dt * 6);
      const bx = car.x - Math.sin(this.camYaw) * dist;
      const bz = car.z - Math.cos(this.camYaw) * dist;
      let by = car.y + height;
      if (this.world) {
        const gy = this.world.heightAt(bx, bz, car.hint);
        by = Math.max(by, gy + 1.0);
      }
      const target = this._v.set(bx, by, bz);
      if (!this.initialised) this.pos.copy(target);
      this.pos.lerp(target, Math.min(1, dt * 12));
      this.pos.y += (target.y - this.pos.y) * Math.min(1, dt * 4);
      cam.position.copy(this.pos);
      const s = this.shake * 0.04;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      this.look.set(car.x + fwdX * 4.5, car.y + 0.9, car.z + fwdZ * 4.5);
      cam.lookAt(this.look);
      cam.fov = 58 + Math.min(speed / 90, 1) * 10;
      cam.near = 0.1;
    }
    cam.updateProjectionMatrix();
    this.shake *= Math.exp(-dt * 6);
    this.initialised = true;
  }

  /** Orbit around a point (showroom / intro). */
  orbit(center, angle, dist, height) {
    this.camera.position.set(center.x + Math.sin(angle) * dist, center.y + height, center.z + Math.cos(angle) * dist);
    this.camera.lookAt(center.x, center.y + 0.6, center.z);
    this.camera.fov = 45;
    this.camera.updateProjectionMatrix();
  }
}
