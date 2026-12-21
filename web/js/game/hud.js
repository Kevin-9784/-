// DOM heads-up display: timing tower, speed/gear/revs, minimap, start lights
// and messages.
import { formatTime } from '../settings.js';

const el = (tag, cls, parent, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
};

export class Hud {
  constructor(root, track, opts = {}) {
    this.root = root;
    this.track = track;
    root.classList.add('hud');

    // timing panel
    const tp = el('div', 'hud-timing', root);
    this.trackName = el('div', 'hud-track', tp, track.name);
    const row = el('div', 'hud-row', tp);
    this.lapEl = el('div', 'hud-lap', row, 'LAP 1');
    this.invalidEl = el('div', 'hud-invalid', row, 'INVALID');
    this.timeEl = el('div', 'hud-time', tp, '0:00.000');
    this.deltaEl = el('div', 'hud-delta', tp, '');
    const sec = el('div', 'hud-sectors', tp);
    this.secEls = [0, 1, 2].map((i) => el('div', 'hud-sector', sec, `<span>S${i + 1}</span><b>--.---</b>`));
    const tbl = el('div', 'hud-laps', tp);
    this.lastEl = el('div', '', tbl, '<span>LAST</span><b>--:--.---</b>');
    this.bestEl = el('div', '', tbl, '<span>BEST</span><b>--:--.---</b>');

    // speed cluster
    const sc = el('div', 'hud-cluster', root);
    this.leds = el('div', 'hud-leds', sc);
    this.ledEls = [];
    for (let i = 0; i < 15; i++) this.ledEls.push(el('i', i < 5 ? 'g' : i < 10 ? 'r' : 'b', this.leds));
    const mid = el('div', 'hud-mid', sc);
    this.gearEl = el('div', 'hud-gear', mid, 'N');
    const spd = el('div', 'hud-speed', mid);
    this.speedEl = el('b', '', spd, '0');
    el('span', '', spd, 'KM/H');
    this.pedals = el('div', 'hud-pedals', sc);
    this.thrBar = el('i', 'thr', this.pedals);
    this.brkBar = el('i', 'brk', this.pedals);
    this.assistEl = el('div', 'hud-assists', sc, '');

    // minimap
    this.map = el('canvas', 'hud-map', root);
    this.map.width = 220;
    this.map.height = 220;
    this._prepMap();

    // start lights
    this.lightsEl = el('div', 'hud-lights', root);
    this.lightCols = [];
    for (let i = 0; i < 5; i++) {
      const c = el('div', 'col', this.lightsEl);
      el('i', '', c);
      el('i', '', c);
      this.lightCols.push(c);
    }
    this.msgEl = el('div', 'hud-msg', root);
    this.camEl = el('div', 'hud-cam', root);
    this.msgTimer = 0;
    this.camTimer = 0;
    this.lapToast = el('div', 'hud-toast', root);
    this.toastTimer = 0;
  }

  _prepMap() {
    const pts = this.track.minimap;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const W = this.map.width, pad = 14;
    const sc = (W - 2 * pad) / Math.max(x1 - x0, z1 - z0);
    const ox = pad + ((W - 2 * pad) - (x1 - x0) * sc) / 2;
    const oz = pad + ((W - 2 * pad) - (z1 - z0) * sc) / 2;
    this.mapT = (x, z) => [ox + (x - x0) * sc, oz + (z - z0) * sc];
    const off = document.createElement('canvas');
    off.width = off.height = W;
    const g = off.getContext('2d');
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, z], i) => {
      const [a, b] = this.mapT(x, z);
      if (i) g.lineTo(a, b); else g.moveTo(a, b);
    });
    g.closePath();
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 7;
    g.stroke();
    g.strokeStyle = '#f2f2f2';
    g.lineWidth = 3;
    g.stroke();
    const [sx, sz] = this.mapT(pts[0][0], pts[0][1]);
    g.fillStyle = '#e10600';
    g.fillRect(sx - 4, sz - 4, 8, 8);
    this.mapBg = off;
  }

  setLights(on, out = false) {
    this.lightsEl.classList.toggle('show', on > 0 || out);
    this.lightCols.forEach((c, i) => c.classList.toggle('on', i < on));
    if (out) {
      this.flash('GO!', 'go', 1.2);
      setTimeout(() => this.lightsEl.classList.remove('show'), 900);
    }
  }

  flash(text, kind = 'info', dur = 2.5) {
    this.msgEl.textContent = text;
    this.msgEl.className = 'hud-msg show ' + kind;
    this.msgTimer = dur;
  }

  showCamera(label) {
    this.camEl.textContent = label;
    this.camEl.classList.add('show');
    this.camTimer = 1.5;
  }

  lapComplete(info, best) {
    const cls = !info.valid ? 'invalid' : info.isBest ? 'purple' : 'normal';
    this.lapToast.innerHTML = `<span>LAP ${info.lap}</span><b>${formatTime(info.time)}</b>${info.isBest ? '<em>PERSONAL BEST</em>' : !info.valid ? '<em>INVALID</em>' : ''}`;
    this.lapToast.className = 'hud-toast show ' + cls;
    this.toastTimer = 4;
    this.lastEl.querySelector('b').textContent = formatTime(info.time);
    this.lastEl.className = info.valid ? '' : 'inv';
    if (best != null) this.bestEl.querySelector('b').textContent = formatTime(best);
  }

  setSector(i, t, colour) {
    const b = this.secEls[i].querySelector('b');
    b.textContent = t == null ? '--.---' : t.toFixed(3);
    this.secEls[i].className = 'hud-sector ' + (colour || '');
  }

  clearSectors() {
    for (let i = 0; i < 3; i++) this.setSector(i, null, '');
  }

  update(dt, car, session, extra = {}) {
    const kmh = Math.round(car.speedKmh);
    this.speedEl.textContent = kmh;
    this.gearEl.textContent = car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear);
    const r = (car.rpm - 9000) / (12300 - 9000);
    const lit = Math.max(0, Math.min(15, Math.round(r * 15)));
    const limiter = car.rpm > 12150 && Math.floor(performance.now() / 70) % 2 === 0;
    this.ledEls.forEach((l, i) => l.classList.toggle('on', limiter ? true : i < lit));
    this.leds.classList.toggle('limit', limiter);
    this.thrBar.style.transform = `scaleY(${car.throttleIn ?? 0})`;
    this.brkBar.style.transform = `scaleY(${car.brakeIn ?? 0})`;
    const a = car.assists;
    this.assistEl.innerHTML = `<i class="${a.tc ? 'on' : ''}">TC</i><i class="${a.abs ? 'on' : ''}">ABS</i><i class="${a.autoGear ? 'on' : ''}">AUTO</i>`;

    if (session) {
      this.lapEl.textContent = session.standing ? 'OUT LAP' : `LAP ${session.lap}`;
      this.timeEl.textContent = formatTime(session.lapTime);
      this.invalidEl.classList.toggle('show', session.invalid && !session.standing);
      const d = session.delta(car.q.s);
      if (d == null) this.deltaEl.textContent = '';
      else {
        this.deltaEl.textContent = (d < 0 ? '−' : '+') + Math.abs(d).toFixed(3);
        this.deltaEl.className = 'hud-delta ' + (d < 0 ? 'faster' : 'slower');
      }
      if (session.record.best != null && !this._bestSet) {
        this.bestEl.querySelector('b').textContent = formatTime(session.record.best);
        this._bestSet = true;
      }
    }

    // minimap
    const g = this.map.getContext('2d');
    g.clearRect(0, 0, this.map.width, this.map.height);
    g.drawImage(this.mapBg, 0, 0);
    if (extra.ghost) {
      const [gx, gz] = this.mapT(extra.ghost.x, extra.ghost.z);
      g.fillStyle = 'rgba(160,215,255,0.9)';
      g.beginPath();
      g.arc(gx, gz, 4.5, 0, Math.PI * 2);
      g.fill();
    }
    const [cx, cz] = this.mapT(car.x, car.z);
    g.fillStyle = '#ff8a00';
    g.strokeStyle = '#000';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cz, 6, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    if (this.msgTimer > 0 && (this.msgTimer -= dt) <= 0) this.msgEl.classList.remove('show');
    if (this.camTimer > 0 && (this.camTimer -= dt) <= 0) this.camEl.classList.remove('show');
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.lapToast.classList.remove('show');
  }
}
