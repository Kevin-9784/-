// Entry point for a circuit "place": loads the circuit and car built in
// Blender, runs the practice session and links back to the hub.
import * as THREE from 'three';
import { createRenderer, createEnvironment, fitToWindow } from '../engine/renderer.js';
import { loadGLB, loadJSON, prepareModel, buildTrees } from '../engine/assets.js';
import { TrackWorld } from '../physics/trackWorld.js';
import { CarPhysics } from '../physics/carPhysics.js';
import { CarView } from '../game/carView.js';
import { CameraRig } from '../game/camera.js';
import { Input } from '../game/input.js';
import { CarAudio } from '../game/audio.js';
import { Hud } from '../game/hud.js';
import { Session } from '../game/session.js';
import { Autopilot } from '../game/autopilot.js';
import { setupTouch } from '../game/touch.js';
import { loadSettings, saveSettings, formatTime, clearRecords } from '../settings.js';
import { trackById } from '../data/tracks.js';

const HUB_URL = '../index.html';
const trackId = document.body.dataset.track;
const meta = trackById(trackId);
const params = new URLSearchParams(location.search);
const settings = loadSettings();

const $ = (s) => document.querySelector(s);
const loadingBar = $('#loading .bar i');
const loadingText = $('#loading .status');

function setProgress(p, text) {
  if (loadingBar) loadingBar.style.width = `${Math.round(p * 100)}%`;
  if (text && loadingText) loadingText.textContent = text;
}

async function main() {
  const progress = { track: 0, car: 0, data: 0, props: 0 };
  const upd = () => setProgress((progress.track * 3 + progress.car + progress.data + progress.props) / 6);
  setProgress(0.02, 'Loading circuit…');
  const [data, trackGltf, carGltf, propsGltf] = await Promise.all([
    loadJSON(`tracks/${trackId}.json`).then((d) => { progress.data = 1; upd(); return d; }),
    loadGLB(`models/tracks/${trackId}.glb`, (p) => { progress.track = p; upd(); }),
    loadGLB('models/car.glb', (p) => { progress.car = p; upd(); }),
    loadGLB('models/props.glb', (p) => { progress.props = p; upd(); }),
  ]);
  setProgress(1, 'Building scene…');

  const canvas = $('#view');
  const renderer = createRenderer(canvas, settings);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 30000);
  fitToWindow(renderer, camera);
  const env = createEnvironment(renderer, scene, {
    ...data.sky,
    groundColor: trackId === 'cota' ? 0x6b6a45 : 0x3d4a32,
    fogColor: trackId === 'spa' ? 0xb9c6cf : 0xc4d3e0,
  });

  const trackRoot = trackGltf.scene;
  const { lights } = prepareModel(trackRoot, renderer);
  scene.add(trackRoot);
  scene.add(buildTrees(propsGltf.scene, data));

  const world = new TrackWorld(data);
  const car = new CarPhysics(world);
  applyAssists(car);
  const carView = new CarView(carGltf.scene);
  scene.add(carView.root);
  const ghostView = new CarView(carGltf.scene, { ghost: true });
  ghostView.root.visible = false;
  scene.add(ghostView.root);

  const rig = new CameraRig(camera, world);
  rig.setMode(settings.camera);
  const input = new Input();
  const audio = new CarAudio(settings.volume);
  const hud = new Hud($('#hud'), data);
  hud.trackName.textContent = meta ? meta.name : data.name;

  const startPose = () => {
    const [x, y, z, yaw] = data.grid[0];
    return { x, y, z, yaw };
  };
  car.reset(startPose());
  car.hold = true;

  const session = new Session(trackId, world, {
    onLights: (on, out) => {
      hud.setLights(on, out);
      lights.forEach((m, i) => {
        const lit = i < on;
        m.material.emissive.setRGB(lit ? 1 : 0, 0, 0);
        m.material.emissiveIntensity = lit ? 6 : 0;
        m.material.color.setRGB(lit ? 0.6 : 0.12, 0.02, 0.02);
      });
      if (out) car.hold = false;
    },
    onSector: (i, t, colour) => hud.setSector(i, t, colour),
    onLap: (info) => {
      hud.lapComplete(info, session.record.best);
      setTimeout(() => hud.clearSectors(), 3000);
    },
    onMessage: (text, kind) => hud.flash(text, kind),
  });
  if (session.record.best != null) hud.bestEl.querySelector('b').textContent = formatTime(session.record.best);

  const auto = params.has('autopilot') ? new Autopilot(world, car) : null;
  const touch = setupTouch(input);

  // ------------------------------------------------------------------ overlays
  const intro = $('#intro');
  const pause = $('#pause');
  intro.querySelector('.title').textContent = meta ? meta.fullName : data.fullName;
  intro.querySelector('.sub').textContent =
    `${meta?.city ?? data.city}, ${meta?.country ?? data.country} · ${(data.length / 1000).toFixed(3)} km · ${meta?.turns ?? ''} turns · ${meta?.direction ?? ''}`;
  intro.querySelector('.best').textContent = session.record.best != null ? `Your best: ${formatTime(session.record.best)}` : 'No lap set yet';
  $('#loading').classList.add('hidden');
  intro.classList.remove('hidden');

  let state = 'intro'; // intro -> driving <-> paused
  let introAngle = 0;
  const begin = () => {
    if (state !== 'intro') return;
    state = 'driving';
    intro.classList.add('hidden');
    audio.start();
    session.startLights();
    hud.root.classList.add('show');
    touch.show(true);
  };
  intro.querySelector('.start').addEventListener('click', begin);
  intro.querySelector('.hub').addEventListener('click', () => (location.href = HUB_URL));

  const setPaused = (p) => {
    if (state === 'intro') return;
    state = p ? 'paused' : 'driving';
    pause.classList.toggle('hidden', !p);
    if (p) audio.stop(); else audio.start();
    syncPauseUi();
  };
  pause.querySelector('.resume').addEventListener('click', () => setPaused(false));
  pause.querySelector('.restart').addEventListener('click', () => { restart(); setPaused(false); });
  pause.querySelector('.hub').addEventListener('click', () => (location.href = HUB_URL));
  pause.querySelector('.clear').addEventListener('click', () => {
    if (!confirm('Delete your best lap and ghost for this circuit?')) return;
    clearRecords(trackId);
    session.record = { best: null, sectors: null, bestSectors: [null, null, null], profile: null, laps: 0 };
    session.ghost = null;
    hud.bestEl.querySelector('b').textContent = '--:--.---';
  });
  pause.querySelectorAll('input[type=checkbox]').forEach((cb) => {
    cb.addEventListener('change', () => {
      settings[cb.name] = cb.checked;
      saveSettings(settings);
      applyAssists(car);
    });
  });
  pause.querySelector('input[name=volume]').addEventListener('input', (e) => {
    settings.volume = +e.target.value;
    audio.setVolume(settings.volume);
    saveSettings(settings);
  });
  function syncPauseUi() {
    pause.querySelectorAll('input[type=checkbox]').forEach((cb) => (cb.checked = !!settings[cb.name]));
    pause.querySelector('input[name=volume]').value = settings.volume;
    const laps = session.lapTimes.slice(-8).reverse()
      .map((l) => `<li class="${l.valid ? '' : 'inv'}"><span>Lap ${l.lap}</span><b>${formatTime(l.time)}</b></li>`).join('');
    pause.querySelector('.laps').innerHTML = laps || '<li><span>No laps completed yet</span></li>';
  }
  function applyAssists(c) {
    c.assists.tc = settings.tc;
    c.assists.abs = settings.abs;
    c.assists.autoGear = settings.autoGear;
    c.assists.steer = settings.steerAssist;
  }
  function restart() {
    car.reset(startPose());
    car.hold = true;
    session.reset();
    hud.clearSectors();
    session.startLights();
  }
  function resetToTrack() {
    const q = world.locate(car.x, car.z, car.hint);
    const pose = world.poseAt(q.s, 0);
    car.reset(pose);
    session.invalidate();
  }
  addEventListener('keydown', (e) => {
    if (state === 'intro' && (e.code === 'Enter' || e.code === 'Space')) begin();
  });

  // ------------------------------------------------------------------ loop
  const STEP = 1 / 240;
  let acc = 0;
  let last = performance.now();
  let t = 0;
  let stuckTimer = 0;

  function physicsStep(dt) {
    const ctl = auto ? auto.control(dt) : input.update(dt);
    car.step(dt, ctl);
    session.update(dt, car);
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    for (const ev of input.takeEvents()) {
      if (ev === 'pause') setPaused(state !== 'paused');
      if (state !== 'driving') continue;
      if (ev === 'camera') {
        rig.next();
        hud.showCamera(rig.label());
        settings.camera = rig.mode;
        saveSettings(settings);
      }
      if (ev === 'reset') resetToTrack();
      if (ev === 'shiftUp') car.shiftUp();
      if (ev === 'shiftDown') car.shiftDown();
      if (ev === 'mute') hud.flash(audio.toggleMute() ? 'Sound off' : 'Sound on', 'info', 1.2);
      if (ev === 'ghost') {
        settings.ghost = !settings.ghost;
        saveSettings(settings);
        hud.flash(settings.ghost ? 'Ghost on' : 'Ghost off', 'info', 1.2);
      }
    }
    if (state === 'driving') {
      acc += dt;
      while (acc >= STEP) {
        physicsStep(STEP);
        acc -= STEP;
      }
      if (car.impact > 6) rig.shake = Math.min(3, car.impact / 6);
      // auto-recover if stuck against a wall for a while
      if (car.speed < 1 && Math.abs(car.q.lat) > Math.min(car.q.bl, car.q.br) - 3 && !car.hold) stuckTimer += dt;
      else stuckTimer = 0;
      if (stuckTimer > 4) {
        hud.flash('Press R to return to the track', 'info', 2);
        stuckTimer = -6;
      }
    } else {
      input.update(dt);
    }
    carView.update(car, dt, t);
    const gp = settings.ghost ? session.ghostPose() : null;
    ghostView.root.visible = !!gp;
    if (gp) ghostView.setPose(gp.x, gp.y, gp.z, gp.yaw);

    if (state === 'intro') {
      introAngle += dt * 0.25;
      rig.orbit(carView.root.position, introAngle + car.yaw + 0.8, 7.5, 2.2);
    } else {
      rig.update(car, carView, dt);
    }
    env.follow(carView.root.position);
    if (state !== 'intro') hud.update(dt, car, session, { ghost: gp });
    audio.update(car, state === 'driving');
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // test hooks (used by automated checks; harmless for players)
  window.game = {
    car, world, session, begin, data, scene, renderer, camera, rig,
    simulate(seconds, controller) {
      const steps = Math.round(seconds / STEP);
      for (let i = 0; i < steps; i++) {
        const ctl = controller ? controller(STEP) : auto ? auto.control(STEP) : { throttle: 0, brake: 0, steer: 0 };
        car.step(STEP, ctl);
        session.update(STEP, car);
      }
    },
    Autopilot,
  };
  window.ready = true;
}

main().catch((err) => {
  console.error(err);
  setProgress(0, 'Failed to load: ' + err.message + ' (serve the folder over http — see README)');
});
