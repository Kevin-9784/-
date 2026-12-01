import type { ReactNode } from 'react';
import { useGame, navigate } from '../store';
import { ap, derived } from '../../sim/world';
import { countryName } from '../../data/countries';
import { fmtDateTime, fmtLocal, fmtDuration, MIN } from '../../sim/time';
import { Badge, Btn, KV, Money, pct, int, Bar } from './ui';
import { acType } from '../../sim/perf';
import { routeStats, routeWeeklyFreq, slotHeadroom } from '../../sim/routes';
import { flightProgress } from '../../sim/flights';
import { WEATHER_ICON } from '../../sim/weather';
import { fmtM } from '../../sim/finance';
import { checkRights } from '../../sim/regulation';
import type { Flight, FlightStatus } from '../../sim/types';

export const STATUS_TONE: Partial<Record<FlightStatus, 'good' | 'bad' | 'warn' | 'acc' | 'violet'>> = {
  scheduled: undefined, boarding: 'acc', ready: 'acc', taxiing: 'acc', airborne: 'good', cruising: 'good', descending: 'good', approaching: 'good',
  arriving: 'acc', landed: 'acc', completed: 'good', delayed: 'warn', cancelled: 'bad', diverted: 'warn', emergency: 'bad',
};
export function StatusBadge({ f }: { f: Pick<Flight, 'status' | 'delayMin'> }) {
  return <Badge tone={f.status === 'scheduled' && f.delayMin >= 15 ? 'warn' : STATUS_TONE[f.status]}>{f.status}{f.delayMin >= 15 && f.status !== 'delayed' ? ` +${f.delayMin}m` : ''}</Badge>;
}
export function AirportLink({ id }: { id: string }) {
  return <a className="mono" onClick={(e) => { e.stopPropagation(); navigate('airports', { id }); }} title={ap(id)?.name}>{id}</a>;
}

export function AirportInfo({ id, actions }: { id: string; actions?: ReactNode }) {
  const { s } = useGame();
  const a = ap(id);
  if (!a) return null;
  const d = derived(s, id); const dyn = s.airports[id];
  const al = s.airlines[s.playerId];
  const own = Object.values(s.routes).filter((r) => r.airlineId === s.playerId && (r.a === id || r.b === id));
  const rights = al.hubs[0] !== id ? checkRights(s, al, al.hubs[0], id) : null;
  const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return (
    <div className="col" style={{ gap: 10 }}>
      <div><div className="row wrap"><b className="mono acc" style={{ fontSize: 18 }}>{a.id}</b><span className="dim mono">{a.icao}</span><Badge>{d.catLabel}</Badge>{al.hubs.includes(id) && <Badge tone="acc">Your hub</Badge>}{dyn.ownerId && <Badge tone="violet">Owned by {s.airlines[dyn.ownerId]?.name}</Badge>}</div>
        <div>{a.name}</div><div className="muted small">{a.city}, {countryName(a.country)} · UTC{a.utc >= 0 ? '+' : ''}{a.utc} · local {fmtLocal(s.time, a.utc)}</div></div>
      {dyn.closedUntil > s.time && <div className="note bad">Closed until {fmtDateTime(dyn.closedUntil)}: {dyn.closedReason}</div>}
      <KV items={[
        ['Passengers (approx.)', `${a.paxM}M / yr`], ['Cargo (approx.)', `${int(a.cargoKt)} kt / yr`],
        ['Runways (est.)', d.runways.map((r) => `${r.id} ${r.lengthM}m`).join(', ')], ['Max aircraft code', d.maxCode],
        ['Slots / hour (est.)', `${d.slotsPerHour} (${slotHeadroom(s, id)} free at peak)`], ['Curfew (est.)', d.curfew ? `${hh(d.curfew[0])}-${hh(d.curfew[1])} local` : 'None (24h)'],
        ['Landing fee (est.)', `$${d.landingFeePerT.toFixed(1)} / t MTOW`], ['Passenger fee (est.)', `$${d.paxFee.toFixed(1)} / pax`],
        ['Maintenance (MRO)', ['None', 'Line (A/B checks)', 'Heavy (C checks)', 'Full (D checks)', 'Full+', 'Full+'][Math.min(5, d.mroLevel)]],
        ['Weather', `${WEATHER_ICON[dyn.weather.cond]} ${dyn.weather.cond} · ${dyn.weather.tempC}°C · wind ${dyn.weather.windKts} kt`],
        ['Data quality', a.dataQuality === 'approximate' ? 'Approx. public figures; fees/slots estimated' : a.dataQuality],
      ]} />
      {d.restrictions.length > 0 && <div className="small warn">{d.restrictions.map((r) => <div key={r}>⚠ {r}</div>)}</div>}
      {rights && <div className="small"><span className="muted">Traffic rights from {al.hubs[0]}: </span><Badge tone={rights.status === 'ok' ? 'good' : rights.status === 'needs_permit' || rights.status === 'pending' ? 'warn' : 'bad'}>{rights.status.replace('_', ' ')}</Badge> <span className="muted">{rights.reason}</span></div>}
      {own.length > 0 && <div className="small">Your routes here: {own.map((r) => <a key={r.id} style={{ marginRight: 6 }} onClick={() => navigate('routes', { route: r.id })}>{r.a}-{r.b}</a>)}</div>}
      <div className="row wrap">
        <Btn size="sm" kind="primary" onClick={() => navigate('routes', { plan: '1', from: al.hubs.includes(id) ? id : al.hubs[0], to: al.hubs.includes(id) ? '' : id })}>Plan route</Btn>
        <Btn size="sm" onClick={() => navigate('airports', { id })}>Airport page</Btn>
        {actions}
      </div>
    </div>
  );
}

export function FlightInfo({ id }: { id: string }) {
  const { s } = useGame();
  const f = s.flights[id];
  if (!f) return <div className="muted">This flight has completed or been cancelled. See the flight log.</div>;
  const ac = s.aircraft[f.aircraftId]; const al = s.airlines[f.airlineId];
  const t = ac ? acType(ac) : null;
  const p = flightProgress(f, s.time);
  const seats = ac ? ac.cabin.y + ac.cabin.j + ac.cabin.f : 0;
  const pax = f.pax.y + f.pax.j + f.pax.f + f.connPax;
  const w = s.airports[f.to].weather;
  const booked = f.actDep || f.status === 'boarding' || f.status === 'ready' || f.status === 'delayed';
  const items: [ReactNode, ReactNode][] = [
    ['Aircraft', ac ? `${ac.registration} · ${t?.model}` : '-'], ['Scheduled dep.', `${fmtDateTime(f.schedDep)} (${fmtLocal(f.schedDep, ap(f.from).utc)} local)`],
    ['Actual / est. dep.', f.actDep ? fmtDateTime(f.actDep) : fmtDateTime(f.estDep)], ['Est. arrival', `${fmtDateTime(f.estArr)} (${fmtLocal(f.estArr, ap(f.to).utc)} local)`],
    ['Block time', fmtDuration(f.blockMin)], ['Distance', `${int(f.distanceKm)} km`],
    ['Delay', f.delayMin ? `${f.delayMin} min - ${f.delayReason}` : 'On time'],
    ['Passengers', booked ? `${pax} / ${seats} (${pct(seats ? pax / seats : 0)}) · Y${f.pax.y} J${f.pax.j} F${f.pax.f} +${f.connPax} conn` : 'Booking open'],
    ['Cargo', `${(f.cargoKg / 1000).toFixed(1)} t`], ['Fuel', f.fuelKg ? `${(f.fuelKg / 1000).toFixed(1)} t` : '-'],
    ['Crew', `${f.crew.pilots} pilots, ${f.crew.cabin} cabin`], ['Destination weather', `${WEATHER_ICON[w.cond]} ${w.cond} (${Math.round(w.severity * 100)}%)`],
  ];
  if (f.takeoff && s.time > f.takeoff) items.push(['Airborne for', fmtDuration((Math.min(s.time, f.landing) - f.takeoff) / MIN)]);
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row"><b className="mono" style={{ fontSize: 17 }}>{f.flightNo}</b><StatusBadge f={f} />{f.kind !== 'pax' && <Badge tone="violet">{f.kind}</Badge>}</div>
      <div className="muted small">{al?.name}</div>
      <div className="row between"><div><b className="mono acc">{f.from}</b><div className="tiny dim">{ap(f.from).city}</div></div><div className="grow" style={{ padding: '0 10px' }}><Bar value={p} /></div><div style={{ textAlign: 'right' }}><b className="mono acc">{f.to}</b><div className="tiny dim">{ap(f.to).city}</div></div></div>
      {f.diverted && <div className="note warn">Diverted to {f.diverted} (planned {f.plannedTo}){f.emergency ? ` - ${f.emergency}` : ''}</div>}
      <KV items={items} />
      {ac && al?.isPlayer && <Btn size="sm" onClick={() => navigate('fleet', { ac: ac.id })}>Open aircraft</Btn>}
    </div>
  );
}

export function RouteInfo({ id }: { id: string }) {
  const { s } = useGame();
  const r = s.routes[id];
  if (!r) return <div className="muted">Route no longer exists.</div>;
  const st = routeStats(r, 30);
  const al = s.airlines[r.airlineId];
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row"><b className="mono" style={{ fontSize: 17 }}>{r.a} ⇄ {r.b}</b><Badge>{r.kind}</Badge></div>
      <div className="muted small">{al?.name} · {int(r.distanceKm)} km · {routeWeeklyFreq(s, r.id)} flights/week</div>
      <KV items={[['30-day passengers', int(st.pax)], ['Load factor', pct(st.lf)], ['Revenue (30d)', fmtM(st.rev)], ['Cost (30d)', fmtM(st.cost)], ['Result (30d)', <Money key="m" v={st.profit} signed />], ['Fares (Y/J/F)', `${pct(r.priceY)} / ${pct(r.priceJ)} / ${pct(r.priceF)}`]]} />
      {al?.isPlayer && <Btn size="sm" kind="primary" onClick={() => navigate('routes', { route: r.id })}>Manage route</Btn>}
    </div>
  );
}
