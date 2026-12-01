/** Save versioning, migration and repair. */
import type { GameState } from '../sim/types';
import { SAVE_VERSION, DEFAULT_SETTINGS } from '../sim/newGame';
import { AIRCRAFT_TYPES } from '../data/aircraft';
import { makeAirportDyn, rebuildRegistry, allAirports, hasAirport } from '../sim/world';

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const MIGRATIONS: Record<number, (s: Raw) => void> = {
  // v1 -> v2: aircraft readiness timestamps and airline coverage were added
  1: (s) => {
    for (const ac of Object.values<Raw>(s.aircraft ?? {})) { ac.readyAt ??= s.time; ac.lastArrival ??= s.time; }
    for (const al of Object.values<Raw>(s.airlines ?? {})) { al.coverage ??= {}; al.partnerPax ??= 0; }
  },
  // v2 -> v3: route flight numbers, construction owners, new settings
  2: (s) => {
    let i = 0;
    for (const r of Object.values<Raw>(s.routes ?? {})) r.flightBase ??= 100 + 2 * i++;
    for (const c of s.constructions ?? []) c.ownerId ??= s.playerId;
    s.settings = { ...DEFAULT_SETTINGS, ...(s.settings ?? {}), advisor: { ...DEFAULT_SETTINGS.advisor, ...(s.settings?.advisor ?? {}) } };
  },
};

export function migrate(raw: Raw): { state: GameState; log: string[] } {
  const log: string[] = [];
  if (!raw || typeof raw !== 'object') throw new Error('Save data is not an object.');
  let v = Number(raw.version) || 1;
  if (v > SAVE_VERSION) throw new Error(`Save was created by a newer game version (v${v}).`);
  while (v < SAVE_VERSION) {
    MIGRATIONS[v]?.(raw);
    log.push(`Migrated save from v${v} to v${v + 1}`);
    v++;
  }
  raw.version = SAVE_VERSION;
  const repaired = repair(raw as GameState);
  return { state: raw as GameState, log: [...log, ...repaired] };
}

/** Validate references and repair inconsistencies instead of crashing. */
export function repair(s: GameState): string[] {
  const log: string[] = [];
  if (typeof s.time !== 'number' || !isFinite(s.time)) throw new Error('Corrupt save: invalid game time.');
  if (!s.airlines || !s.airlines[s.playerId]) throw new Error('Corrupt save: player airline missing.');
  s.settings = { ...DEFAULT_SETTINGS, ...(s.settings ?? {}), advisor: { ...DEFAULT_SETTINGS.advisor, ...(s.settings?.advisor ?? {}) } };
  s.customAirports ??= [];
  rebuildRegistry(s.customAirports);
  s.airports ??= {};
  for (const a of allAirports()) if (!s.airports[a.id]) { s.airports[a.id] = makeAirportDyn(a.id); }
  for (const id of Object.keys(s.aircraft ?? {})) {
    const ac = s.aircraft[id];
    if (!AIRCRAFT_TYPES[ac.typeId] || !s.airlines[ac.ownerId]) { delete s.aircraft[id]; log.push(`Removed invalid aircraft ${id}`); continue; }
    ac.schedule = (ac.schedule ?? []).filter((l) => hasAirport(l.from) && hasAirport(l.to) && isFinite(l.depWeekMin));
    if (ac.location && !hasAirport(ac.location)) { ac.location = s.airlines[ac.ownerId].hubs[0]; log.push(`Relocated ${ac.registration}`); }
    if (!isFinite(ac.condition)) ac.condition = 70;
    if (ac.currentFlightId && !s.flights[ac.currentFlightId]) { ac.currentFlightId = null; if (!ac.location) ac.location = s.airlines[ac.ownerId].hubs[0]; }
  }
  for (const id of Object.keys(s.flights ?? {})) {
    const f = s.flights[id];
    if (!s.aircraft[f.aircraftId] || !hasAirport(f.from) || !hasAirport(f.to)) { delete s.flights[id]; log.push(`Removed orphan flight ${id}`); }
  }
  for (const id of Object.keys(s.routes ?? {})) if (!s.airlines[s.routes[id].airlineId] || !hasAirport(s.routes[id].a) || !hasAirport(s.routes[id].b)) { delete s.routes[id]; log.push(`Removed invalid route ${id}`); }
  for (const al of Object.values(s.airlines)) {
    if (!isFinite(al.cash)) { al.cash = 0; log.push(`Reset invalid cash for ${al.name}`); }
    al.coverage ??= {};
    al.hubs = al.hubs.filter(hasAirport);
  }
  s.news ??= []; s.decisions ??= []; s.contracts ??= []; s.challenges ??= []; s.achievements ??= []; s.sandboxLog ??= []; s.constructions ??= [];
  s.advisor ??= { recs: [], log: [], lastRun: 0 };
  s.ui ??= { lastReport: null };
  return log;
}
