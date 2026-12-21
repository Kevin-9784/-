// Visual car: positions the Blender model from the physics state, spins and
// steers the wheels, and adds a little suspension movement.
import * as THREE from 'three';
import { CAR } from '../physics/carPhysics.js';

// model origin sits under the front/rear axle midpoint used in Blender
// (front axle z=+1.6, rear z=-2.0); physics CG is CAR.a behind the front axle
const MODEL_OFFSET_Z = CAR.a - 1.6;

export class CarView {
  constructor(gltfScene, { ghost = false } = {}) {
    this.root = new THREE.Group();
    this.root.name = ghost ? 'ghost-car' : 'player-car';
    this.body = new THREE.Group(); // receives pitch/roll/heave
    this.root.add(this.body);
    const model = gltfScene.clone(true);
    model.position.z = MODEL_OFFSET_Z;
    this.body.add(model);
    this.model = model;
    this.wheels = {};
    this.pivots = {};
    for (const key of ['FL', 'FR', 'RL', 'RR']) {
      const w = model.getObjectByName('wheel_' + key);
      if (!w) continue;
      const pivot = new THREE.Group();
      pivot.position.copy(w.position);
      w.parent.add(pivot);
      w.position.set(0, 0, 0);
      pivot.add(w);
      this.wheels[key] = w;
      this.pivots[key] = pivot;
    }
    this.helmet = model.getObjectByName('body_helmet');
    this.visor = model.getObjectByName('body_visor');
    if (ghost) {
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.material = new THREE.MeshBasicMaterial({ color: 0x9fd7ff, transparent: true, opacity: 0.28, depthWrite: false });
        o.castShadow = false;
        o.receiveShadow = false;
      });
    } else {
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const m = o.material;
        if (m && /car_paint|car_accent|car_white|helmet/.test(m.name)) m.envMapIntensity = 3.0;
        if (m && /visor|rim/.test(m.name)) m.envMapIntensity = 2.5;
      });
    }
    this.bump = 0;
  }

  setDriverVisible(v) {
    if (this.helmet) this.helmet.visible = v;
    if (this.visor) this.visor.visible = v;
  }

  /** Sync with physics. */
  update(car, dt, t = 0) {
    this.root.position.set(car.x, car.y, car.z);
    this.root.rotation.set(0, car.yaw, 0);
    // kerb/grass vibration
    let rough = 0;
    for (const s of car.wheelSurf) rough += s === 1 ? 1 : s === 2 || s === 3 ? 0.6 : 0;
    const sp = Math.min(car.speed / 40, 1.5);
    const target = rough * sp * 0.006 * Math.sin(t * 70) ;
    this.bump += (target - this.bump) * Math.min(1, dt * 30);
    this.body.position.y = 0.0 - Math.max(0, (car.speed / 90) ** 2) * 0.012 + this.bump;
    this.body.rotation.set(-car.pitch, 0, car.roll + this.bump * 2, 'YXZ');
    const steer = car.steer;
    if (this.pivots.FL) this.pivots.FL.rotation.y = steer;
    if (this.pivots.FR) this.pivots.FR.rotation.y = steer;
    const a = car.wheelAngle;
    if (this.wheels.FL) this.wheels.FL.rotation.x = a[0];
    if (this.wheels.FR) this.wheels.FR.rotation.x = a[1];
    if (this.wheels.RL) this.wheels.RL.rotation.x = a[2];
    if (this.wheels.RR) this.wheels.RR.rotation.x = a[3];
  }

  /** Place from a recorded ghost sample. */
  setPose(x, y, z, yaw) {
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, yaw, 0);
  }
}
