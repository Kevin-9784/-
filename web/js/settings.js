// Persistent settings and lap records (localStorage).

const KEY = 'apexgp.settings.v1';
const DEFAULTS = {
  tc: true,
  abs: true,
  autoGear: true,
  steerAssist: true,
  ghost: true,
  camera: 'chase',
  quality: 'medium',
  volume: 0.6,
  units: 'kmh',
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  return { ...DEFAULTS, ...read(KEY, {}) };
}

export function saveSettings(s) {
  write(KEY, s);
}

const recKey = (track) => `apexgp.record.${track}.v1`;
const ghostKey = (track) => `apexgp.ghost.${track}.v1`;

/** { best, sectors:[s1,s2,s3], bestSectors:[...], profile:[t at every 10 m], laps } */
export function loadRecord(track) {
  return read(recKey(track), null);
}

export function saveRecord(track, rec) {
  write(recKey(track), rec);
}

export function loadGhost(track) {
  return read(ghostKey(track), null);
}

export function saveGhost(track, ghost) {
  return write(ghostKey(track), ghost);
}

export function clearRecords(track) {
  try {
    localStorage.removeItem(recKey(track));
    localStorage.removeItem(ghostKey(track));
  } catch {
    /* ignore */
  }
}

export function formatTime(t, sign = false) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const neg = t < 0;
  t = Math.abs(t);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  const str = m > 0 ? `${m}:${s.toFixed(3).padStart(6, '0')}` : s.toFixed(3);
  if (sign) return (neg ? '-' : '+') + str;
  return (neg ? '-' : '') + (m > 0 ? str : `0:${s.toFixed(3).padStart(6, '0')}`);
}
