// Procedural engine, tyre, wind and surface sounds with WebAudio.

export class CarAudio {
  constructor(volume = 0.7) {
    this.volume = volume;
    this.ctx = null;
    this.muted = false;
  }

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    // engine: two saws + sub square through a waveshaper and low-pass
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.Q.value = 3;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    this.oscs = [];
    const mk = (type, mult, gain) => {
      const o = ctx.createOscillator();
      o.type = type;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(shaper);
      o.start();
      this.oscs.push({ o, mult });
    };
    mk('sawtooth', 1, 0.5);
    mk('sawtooth', 2.005, 0.25);
    mk('square', 0.5, 0.35);
    mk('triangle', 3.01, 0.12);
    shaper.connect(this.engFilter).connect(this.engGain).connect(this.master);

    // shared noise buffer
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      return { f, g };
    };
    this.squeal = noise('bandpass', 1050, 8);
    this.wind = noise('lowpass', 500, 0.7);
    this.rumble = noise('lowpass', 160, 1.5);
    this.rasp = noise('bandpass', 2600, 1.2);
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : v;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }

  update(car, active = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const ramp = (param, v, tc = 0.04) => param.setTargetAtTime(v, t, tc);
    const rpm = car.rpm;
    const f0 = (rpm / 60) * 3; // V6 firing frequency
    for (const { o, mult } of this.oscs) ramp(o.frequency, f0 * mult, 0.02);
    const thr = car.throttleIn ?? 0;
    ramp(this.engFilter.frequency, 600 + thr * 3200 + rpm * 0.12);
    ramp(this.engGain.gain, active ? 0.10 + thr * 0.16 : 0.0);
    ramp(this.rasp.g.gain, active ? thr * 0.05 * Math.min(rpm / 12000, 1) : 0);
    this.rasp.f.frequency.value = 1800 + rpm * 0.12;
    const slip = Math.max(car.slipF, car.slipR);
    const sq = Math.max(0, slip - 0.07) * 4 + (car.lockF || car.lockR ? 0.6 : 0) + car.wheelspin * 0.5;
    const onTarmac = car.wheelSurf.filter((s) => s === 0 || s === 1 || s === 4).length / 4;
    ramp(this.squeal.g.gain, Math.min(0.25, sq * 0.25 * onTarmac * Math.min(car.speed / 8, 1)));
    const v = car.speed / 90;
    ramp(this.wind.g.gain, Math.min(0.35, v * v * 0.3));
    const rough = car.wheelSurf.filter((s) => s === 1 || s === 2 || s === 3).length / 4;
    ramp(this.rumble.g.gain, rough * Math.min(car.speed / 25, 1) * 0.6);
  }

  stop() {
    if (this.ctx) this.ctx.suspend();
  }
}
