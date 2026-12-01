/** Contracts: charter / VIP / government / sports / humanitarian flights and recurring cargo contracts. */
import type { Aircraft, Contract, Flight, GameState } from './types';
import { allAirports, airportDist, category, ap } from './world';
import { chance, newId, pick, rand, randInt, weightedPick } from './rng';
import { DAY, HOUR, MIN, WEEK, WEEK_MIN, weekStart } from './time';
import { refFare, cargoYieldPerKg, pairWealth } from './demand';
import { acType, legFeasibility, legPerformance, minTurnaround, effectiveRange } from './perf';
import { post, fmtM } from './finance';
import { addNews } from './news';
import { checkRights } from './regulation';

const CLIENTS = {
  charter: ['Sunway Tours', 'Holiday Horizons', 'Global Pilgrimage Travel', 'Adventure Collective', 'Cruise Connect'],
  sports: ['National Football Team', 'Premier Basketball Club', 'Olympic Delegation', 'Rugby Championship Squad', 'Grand Prix Team'],
  vip: ['Private Family Office', 'Tech Founder Retreat', 'Film Production Crew', 'Royal Household Office'],
  government: ['Ministry of Foreign Affairs', 'Defence Logistics Agency', 'Election Observers Mission', 'Trade Delegation'],
  humanitarian: ['Red Relief Society', 'World Food Logistics', 'Disaster Response Agency'],
  cargo: ['Express Parcel Co.', 'Pharma Logistics', 'Fresh Produce Exporters', 'Auto Parts Supply', 'E-commerce Fulfilment'],
};

export function generateContracts(s: GameState, n = 3): void {
  s.contracts = s.contracts.filter((c) => !(c.status === 'offered' && c.expiresAt < s.time));
  const pl = s.airlines[s.playerId];
  const hubs = [...new Set([...(pl?.hubs ?? []), ...Object.values(s.routes).filter((r) => r.airlineId === s.playerId).flatMap((r) => [r.a, r.b])])];
  if (!hubs.length) return;
  const all = allAirports().filter((a) => category(a) >= 3);
  const playerFleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId);
  const maxRange = Math.max(2000, ...playerFleet.map((a) => effectiveRange(acType(a), a.cabin)));
  const maxSeats = Math.max(40, ...playerFleet.map((a) => a.cabin.y + a.cabin.j + a.cabin.f));
  for (let i = 0; i < n; i++) {
    if (s.contracts.filter((c) => c.status === 'offered').length >= 12) break;
    const from = pick(s, hubs);
    const cands = all.filter((a) => a.id !== from && airportDist(from, a.id) < maxRange * 0.9 && airportDist(from, a.id) > 300);
    const dest = weightedPick(s, cands, (a) => Math.sqrt(a.paxM));
    if (!dest) continue;
    const d = airportDist(from, dest.id);
    const w = pairWealth(from, dest.id);
    const kind = weightedPick(s, ['charter', 'sports', 'vip', 'government', 'humanitarian', 'cargo'] as const, (k) => ({ charter: 3, sports: 1.5, vip: 1, government: 1, humanitarian: 0.6, cargo: 2.5 }[k]))!;
    const date = s.time + randInt(s, 3, 14) * DAY + randInt(s, 7, 18) * HOUR;
    if (kind === 'cargo') {
      const tonnes = Math.round(randRangeLocal(s, 5, 40));
      const weeks = randInt(s, 4, 12);
      const rate = cargoYieldPerKg(d) * 1000 * (1.25 + rand(s) * 0.3);
      s.contracts.push({
        id: newId(s, 'ct'), kind, title: `${tonnes} t/week ${from}-${dest.id} for ${weeks} weeks`, from, to: dest.id, seats: 0, cargoT: tonnes, weeks, date: s.time,
        deadline: s.time + weeks * 7 * DAY, payment: Math.round(rate * tonnes), penalty: Math.round(rate * tonnes * 0.4), status: 'offered',
        progressT: 0, client: pick(s, CLIENTS.cargo), expiresAt: s.time + 10 * DAY, minRangeKm: d,
      });
    } else {
      const seats = Math.min(maxSeats, kind === 'vip' ? randInt(s, 8, 40) : kind === 'sports' ? randInt(s, 40, 90) : randInt(s, 60, Math.max(70, maxSeats)));
      const mult = { charter: 1.7, sports: 2.4, vip: 4.5, government: 2.8, humanitarian: 1.5 }[kind];
      const payment = Math.round(refFare(d, 'y', w) * seats * mult * 1.6 / 100) * 100;
      const cargoT = kind === 'humanitarian' ? randInt(s, 3, 15) : 0;
      s.contracts.push({
        id: newId(s, 'ct'), kind, title: `${pick(s, CLIENTS[kind])}: ${from} to ${dest.id}`, from, to: dest.id, seats: kind === 'humanitarian' ? Math.min(seats, 30) : seats, cargoT,
        weeks: 0, date, deadline: date, payment, penalty: Math.round(payment * 0.3), status: 'offered', progressT: 0,
        client: pick(s, CLIENTS[kind]), expiresAt: Math.min(date - DAY, s.time + 6 * DAY), minRangeKm: d,
      });
    }
  }
}
function randRangeLocal(s: GameState, a: number, b: number) { return a + (b - a) * rand(s); }

/** Where will an aircraft be at time t according to its schedule (or now)? */
export function aircraftLocationAt(s: GameState, ac: Aircraft, t: number): string | null {
  if (!ac.schedule.length) return ac.location;
  const wm = Math.floor((t - weekStart(t)) / MIN);
  let best: { arr: number; to: string } | null = null;
  for (const l of ac.schedule) {
    const arr = l.depWeekMin + legPerformance(s, ac, l.from, l.to).blockMin;
    let a = arr; if (a > wm) a -= WEEK_MIN;
    if (!best || a > best.arr) best = { arr: a, to: l.to };
  }
  return best?.to ?? ac.location;
}
export function charterConflicts(s: GameState, ac: Aircraft, c: Contract): string | null {
  const t = acType(ac);
  const al = s.airlines[ac.ownerId];
  const seats = ac.cabin.y + ac.cabin.j + ac.cabin.f;
  if (c.seats > 0 && seats < c.seats) return `Needs ${c.seats} seats; ${ac.registration} has ${seats}.`;
  if (c.cargoT > 0 && (t.category === 'freighter' ? t.freighterPayloadT : t.bellyCargoT * 0.6) < c.cargoT) return 'Insufficient cargo capacity.';
  const fz = legFeasibility(s, t, c.from, c.to, ac.cabin, al);
  if (!fz.ok) return fz.issues[0];
  const r = checkRights(s, al, c.from, c.to);
  if (r.status !== 'ok' && r.status !== 'needs_permit') return r.reason;
  const perf = legPerformance(s, ac, c.from, c.to, 0.7, al.id);
  const turn = minTurnaround(s, t, al.id);
  const winStart = c.date - turn * MIN - HOUR;
  const winEnd = c.date + (perf.blockMin * 2 + turn) * MIN + HOUR;
  const ws = weekStart(winStart);
  for (const l of ac.schedule) {
    for (const base of [ws - WEEK, ws, ws + WEEK]) {
      const dep = base + l.depWeekMin * MIN;
      const arr = dep + legPerformance(s, ac, l.from, l.to).blockMin * MIN;
      if (dep < winEnd && arr > winStart) return `Conflicts with scheduled flight ${l.flightNo} (${l.from}-${l.to}).`;
    }
  }
  for (const f of Object.values(s.flights)) if (f.aircraftId === ac.id && f.estDep < winEnd && f.estArr > winStart) return `Conflicts with flight ${f.flightNo}.`;
  const loc = aircraftLocationAt(s, ac, c.date - turn * MIN);
  if (loc !== c.from) return `${ac.registration} will be at ${loc ?? 'unknown'} rather than ${c.from} before the charter.`;
  return null;
}

export function acceptContract(s: GameState, id: string): string | null {
  const c = s.contracts.find((x) => x.id === id);
  if (!c || c.status !== 'offered') return 'Contract no longer available.';
  const al = s.airlines[s.playerId];
  c.status = 'accepted'; c.airlineId = al.id;
  if (c.kind === 'cargo') {
    c.date = s.time; c.deadline = s.time + c.weeks * 7 * DAY;
    addNews(s, 'player', `Cargo contract accepted`, `${c.title}. Carry the weekly tonnage on your ${c.from}-${c.to} flights. Paid weekly.`, 1, al.id);
  }
  return null;
}
export function assignCharter(s: GameState, contractId: string, acId: string): string | null {
  const c = s.contracts.find((x) => x.id === contractId);
  const ac = s.aircraft[acId];
  if (!c || !ac) return 'Not found.';
  if (c.status !== 'accepted') return 'Accept the contract first.';
  if (c.assignedAircraft) return 'Already assigned.';
  const why = charterConflicts(s, ac, c); if (why) return why;
  const al = s.airlines[ac.ownerId];
  const r = checkRights(s, al, c.from, c.to);
  if (r.status === 'needs_permit') { post(s, al, 'permits', -(r.permitCost ?? 0) * 0.3, `Single-flight charter permit ${c.from}-${c.to}`); }
  const perf = legPerformance(s, ac, c.from, c.to, 0.7, al.id);
  const f: Flight = {
    id: newId(s, 'f'), airlineId: al.id, aircraftId: ac.id, routeId: null, legKey: `charter|${c.id}`, flightNo: `${al.iata}${randInt(s, 7000, 7999)}`, kind: 'charter',
    from: c.from, to: c.to, plannedTo: c.to, schedDep: c.date, schedArr: c.date + perf.blockMin * MIN, estDep: c.date, estArr: c.date + perf.blockMin * MIN,
    actDep: 0, actArr: 0, offBlock: 0, takeoff: 0, landing: 0, status: 'scheduled', delayMin: 0, delayReason: '', pax: { y: 0, j: 0, f: 0 }, connPax: 0, cargoKg: 0, fuelKg: 0,
    revenue: 0, cost: 0, distanceKm: perf.distanceKm, blockMin: perf.blockMin, crew: { pilots: 2, cabin: Math.max(1, Math.ceil(c.seats / 50)) }, contractId: c.id,
  };
  s.flights[f.id] = f;
  // return positioning flight right after
  const back = legPerformance(s, ac, c.to, c.from, 0.1, al.id);
  const dep2 = f.schedArr + (minTurnaround(s, acType(ac), al.id) + 15) * MIN;
  const f2: Flight = { ...f, id: newId(s, 'f'), legKey: `charterback|${c.id}`, kind: 'ferry', contractId: undefined, from: c.to, to: c.from, plannedTo: c.from, schedDep: dep2, estDep: dep2, schedArr: dep2 + back.blockMin * MIN, estArr: dep2 + back.blockMin * MIN, blockMin: back.blockMin, flightNo: `${al.iata}${randInt(s, 9000, 9999)}`, delayReason: 'Positioning after charter', crew: { pilots: 2, cabin: 0 } };
  s.flights[f2.id] = f2;
  c.assignedAircraft = ac.id;
  addNews(s, 'player', `Charter scheduled`, `${ac.registration} will operate ${c.title} on ${new Date(c.date).toISOString().slice(0, 16).replace('T', ' ')}Z.`, 1, al.id);
  return null;
}
export function declineContract(s: GameState, id: string): void {
  const c = s.contracts.find((x) => x.id === id);
  if (c && c.status === 'offered') c.status = 'expired';
}

/** Daily: expire offers; check accepted charters past date without assignment; weekly cargo settlement. */
export function contractsDaily(s: GameState): void {
  const al = s.airlines[s.playerId];
  for (const c of s.contracts) {
    if (c.status === 'offered' && s.time > c.expiresAt) c.status = 'expired';
    if (c.status === 'accepted' && c.kind !== 'cargo' && !c.assignedAircraft && s.time > c.date) {
      c.status = 'failed';
      post(s, al, 'penalty', -c.penalty, `Contract not fulfilled: ${c.title}`, c.id);
      addNews(s, 'player', `Contract failed: ${c.title}`, `No aircraft was assigned. Penalty ${fmtM(c.penalty)}.`, 2, al.id);
    }
    if (c.status === 'accepted' && c.kind === 'cargo') {
      const weekIdx = Math.floor((s.time - c.date) / WEEK);
      const settled = (c as Contract & { settledWeeks?: number }).settledWeeks ?? 0;
      if (weekIdx > settled) {
        const delivered = Math.min(c.cargoT, c.progressT);
        const pay = (c.payment * delivered) / c.cargoT;
        if (pay > 0) post(s, al, 'contract', pay, `Cargo contract week ${settled + 1}: ${delivered.toFixed(1)} t delivered`, c.id);
        if (delivered < c.cargoT * 0.8) post(s, al, 'penalty', -c.penalty * (1 - delivered / c.cargoT), `Cargo contract shortfall week ${settled + 1}`, c.id);
        (c as Contract & { settledWeeks?: number }).settledWeeks = settled + 1;
        c.progressT = 0;
        if (settled + 1 >= c.weeks) { c.status = 'completed'; addNews(s, 'player', 'Cargo contract completed', c.title, 1, al.id); }
      }
    }
  }
  s.contracts = s.contracts.filter((c) => !(['expired', 'failed', 'completed'].includes(c.status) && s.time - c.deadline > 30 * DAY));
  void chance; void ap; void HOUR;
}
