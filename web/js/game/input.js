// Keyboard + gamepad input with smoothing for digital controls.

const KEYMAP = {
  throttle: ['ArrowUp', 'KeyW'],
  brake: ['ArrowDown', 'KeyS', 'Space'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.throttle = 0;
    this.brake = 0;
    this.steer = 0;
    this.events = [];
    this.usingPad = false;
    this.touch = { throttle: 0, brake: 0, steer: 0, active: false };
    this._prevPad = {};
    this._down = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this._edge(e.code);
      this.keys.add(e.code);
      this.usingPad = false;
    };
    this._up = (e) => this.keys.delete(e.code);
    this._blur = () => this.keys.clear();
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', this._blur);
  }

  dispose() {
    window.removeEventListener('keydown', this._down);
    window.removeEventListener('keyup', this._up);
    window.removeEventListener('blur', this._blur);
  }

  _edge(code) {
    const map = {
      KeyE: 'shiftUp', ShiftRight: 'shiftUp', KeyQ: 'shiftDown', ControlRight: 'shiftDown',
      KeyC: 'camera', KeyR: 'reset', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyG: 'ghost',
      Enter: 'confirm', KeyH: 'help',
    };
    if (map[code]) this.events.push(map[code]);
  }

  /** Pop discrete events (shift, camera, reset, pause...). */
  takeEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }

  _any(list) {
    return list.some((k) => this.keys.has(k));
  }

  update(dt) {
    // keyboard: ramp digital inputs so the car is drivable without a wheel
    const kT = this._any(KEYMAP.throttle) ? 1 : 0;
    const kB = this._any(KEYMAP.brake) ? 1 : 0;
    const kS = (this._any(KEYMAP.left) ? 1 : 0) - (this._any(KEYMAP.right) ? 1 : 0);
    const approach = (cur, tgt, up, down) => {
      const r = (tgt > cur ? up : down) * dt;
      return cur + Math.max(-r, Math.min(r, tgt - cur));
    };
    let throttle = approach(this.throttle, kT, 5, 9);
    let brake = approach(this.brake, kB, 7, 10);
    let steer = approach(this.steer, kS, kS === 0 ? 6 : 3.2, kS === 0 ? 6 : 3.2);
    if (kS !== 0 && Math.sign(kS) !== Math.sign(this.steer) && this.steer !== 0) steer = approach(this.steer, kS, 7, 7);

    // gamepad overrides when used
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && Array.from(pads).find((p) => p && p.connected);
    if (pad) {
      const ax = pad.axes[0] || 0;
      const rt = pad.buttons[7] ? pad.buttons[7].value : 0;
      const lt = pad.buttons[6] ? pad.buttons[6].value : 0;
      const dead = (v, d = 0.08) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
      if (Math.abs(ax) > 0.08 || rt > 0.05 || lt > 0.05) this.usingPad = true;
      if (this.usingPad) {
        const sx = dead(ax);
        steer = -Math.sign(sx) * Math.pow(Math.abs(sx), 1.4);
        throttle = Math.max(rt, pad.buttons[0]?.pressed ? 1 : 0);
        brake = lt;
      }
      const btn = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      const edges = { 5: 'shiftUp', 4: 'shiftDown', 3: 'camera', 2: 'reset', 9: 'pause', 8: 'ghost' };
      for (const [i, ev] of Object.entries(edges)) {
        const now = btn(+i);
        if (now && !this._prevPad[i]) this.events.push(ev);
        this._prevPad[i] = now;
      }
    }
    if (this.touch.active) {
      throttle = Math.max(throttle, this.touch.throttle);
      brake = Math.max(brake, this.touch.brake);
      if (this.touch.steer !== 0) steer = this.touch.steer;
    }
    this.throttle = throttle;
    this.brake = brake;
    this.steer = steer;
    return { throttle, brake, steer };
  }
}
