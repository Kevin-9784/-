import { useMemo, useState } from 'react';
import { useGame, navigate, act, actResult, uiState, toast } from '../store';
import { Panel, Btn, Badge, Money, pct, int, PageHead, Table, Field, NumInput, Seg, KV, Note, Modal, Confirm, Stat } from '../components/ui';
import { AirportPicker } from '../components/AirportPicker';
import { LineChart } from '../components/charts';
import { AirportLink } from '../components/details';
import { createRoute, closeRoute, evaluateRoute, recommendForRoute, routeAircraft, routeStats, routeWeeklyFreq, maxRoundTripsPerDay, type RouteEvaluation } from '../../sim/routes';
import { autoSchedule, applySchedule, validateSchedule, scheduleHasErrors } from '../../sim/schedule';
import { applyForPermit } from '../../sim/regulation';
import { optimizePrice, competitorPrice } from '../../sim/pricing';
import { launchCampaign, campaignEffect } from '../../sim/reputation';
import { refFare, pairWealth } from '../../sim/demand';
import { acType, legFeasibility } from '../../sim/perf';
import { AIRCRAFT_TYPES, AIRCRAFT_LIST } from '../../data/aircraft';
import { ap, airportDist } from '../../sim/world';
import { fmtM } from '../../sim/finance';
import { fmtDuration, fmtHM } from '../../sim/time';
import { bumpNetwork } from '../../sim/demand';
import type { Route } from '../../sim/types';

export default function Routes() {
  const { s } = useGame();
  const p = uiState().params;
  const [showPlanner, setShowPlanner] = useState(p.plan === '1');
  const routes = Object.values(s.routes).filter((r) => r.airlineId === s.playerId);
  const sel = p.route && s.routes[p.route] ? s.routes[p.route] : null;
  if (sel) return <RouteDetail r={sel} />;
  return (
    <div className="page fade-in">
      <PageHead title="Routes" sub={`${routes.length} routes · ${routes.reduce((a, r) => a + routeWeeklyFreq(s, r.id), 0)} weekly flights`} right={<Btn kind="primary" onClick={() => setShowPlanner(!showPlanner)}>{showPlanner ? 'Hide planner' : 'Plan new route'}</Btn>} />
      {showPlanner && <RoutePlanner initialFrom={p.from} initialTo={p.to} />}
      <Panel title="Route network" tight>
        <Table rows={routes} rowKey={(r) => r.id} onRow={(r) => navigate('routes', { route: r.id })} empty="No routes yet - use the planner above."
          initialSort={{ key: 'profit', dir: -1 }}
          cols={[
            { key: 'r', label: 'Route', render: (r) => <span className="mono"><b>{r.a}</b> ⇄ <b>{r.b}</b></span>, sort: (r) => r.a + r.b },
            { key: 'k', label: 'Type', render: (r) => <Badge tone={r.kind === 'cargo' ? 'violet' : undefined}>{r.kind}</Badge> },
            { key: 'd', label: 'Distance', n: true, render: (r) => `${int(r.distanceKm)} km`, sort: (r) => r.distanceKm },
            { key: 'f', label: 'Flights/wk', n: true, render: (r) => routeWeeklyFreq(s, r.id), sort: (r) => routeWeeklyFreq(s, r.id) },
            { key: 'ac', label: 'Aircraft', render: (r) => routeAircraft(s, r.id).map((a) => a.registration).join(', ') || <span className="warn">none</span> },
            { key: 'pax', label: 'Pax 30d', n: true, render: (r) => int(routeStats(r).pax), sort: (r) => routeStats(r).pax },
            { key: 'lf', label: 'LF', n: true, render: (r) => { const lf = routeStats(r).lf; return <span className={lf > 0.8 ? 'good' : lf < 0.55 ? 'bad' : ''}>{pct(lf)}</span>; }, sort: (r) => routeStats(r).lf },
            { key: 'rev', label: 'Revenue 30d', n: true, render: (r) => fmtM(routeStats(r).rev), sort: (r) => routeStats(r).rev },
            { key: 'profit', label: 'Result 30d', n: true, render: (r) => <Money v={routeStats(r).profit} signed />, sort: (r) => routeStats(r).profit },
            { key: 'price', label: 'Fare (Y)', n: true, render: (r) => <span>{pct(r.priceY)} <span className="dim tiny">{r.pricingMode}</span></span>, sort: (r) => r.priceY },
          ]} />
      </Panel>
    </div>
  );
}

export function RoutePlanner({ initialFrom, initialTo }: { initialFrom?: string; initialTo?: string }) {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [from, setFrom] = useState(initialFrom || al.hubs[0]);
  const [to, setTo] = useState(initialTo || '');
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId && a.status !== 'stored');
  const ownTypes = [...new Set(fleet.map((a) => a.typeId))];
  const [typeId, setTypeId] = useState(ownTypes[0] ?? 'A20N');
  const [freq, setFreq] = useState(1);
  const [prices, setPrices] = useState({ y: 1, j: 1, f: 1, cargo: 1 });
  const [compare, setCompare] = useState<RouteEvaluation[] | null>(null);
  const [create, setCreate] = useState(false);
  const ev = useMemo(() => (to && from && to !== from ? evaluateRoute(s, s.playerId, from, to, typeId, freq, undefined, prices) : null), [s, from, to, typeId, freq, prices, s.time - (s.time % 3600000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxF = to && from ? Math.max(1, maxRoundTripsPerDay(s, AIRCRAFT_TYPES[typeId], s.playerId, from, to)) : 4;
  return (
    <Panel title="Route planner & AI route evaluation">
      <div className="row wrap" style={{ alignItems: 'flex-end', gap: 12 }}>
        <Field label="From"><AirportPicker value={from} onChange={setFrom} width={220} /></Field>
        <Btn size="sm" kind="ghost" onClick={() => { setFrom(to); setTo(from); }}>⇄</Btn>
        <Field label="To"><AirportPicker value={to} onChange={setTo} width={220} /></Field>
        <Field label="Aircraft type"><select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
          {ownTypes.length > 0 && <optgroup label="In your fleet">{ownTypes.map((id) => <option key={id} value={id}>{AIRCRAFT_TYPES[id].model}</option>)}</optgroup>}
          <optgroup label="All types">{AIRCRAFT_LIST.filter((t) => t.status !== 'concept').map((t) => <option key={t.id} value={t.id}>{t.manufacturer} {t.model}</option>)}</optgroup>
        </select></Field>
        <Field label={`Round trips/day: ${freq}`}><input type="range" min={1} max={Math.max(1, Math.min(6, maxF))} value={Math.min(freq, Math.max(1, maxF))} onChange={(e) => setFreq(+e.target.value)} /></Field>
        <Field label={`Economy fare ${pct(prices.y)}`}><input type="range" min={0.5} max={2} step={0.05} value={prices.y} onChange={(e) => setPrices({ ...prices, y: +e.target.value })} /></Field>
        <Btn size="sm" disabled={!to} onClick={() => setCompare(recommendForRoute(s, s.playerId, from, to, [...new Set([...ownTypes, 'AT76', 'E295', 'BCS3', 'A20N', 'A21N', 'B38M', 'B789', 'A359', 'B77F'])]))}>Compare aircraft</Btn>
      </div>
      {!ev && <p className="muted small" style={{ marginTop: 10 }}>Pick a destination to see the advisor's evaluation: demand, revenue, costs, competition, slots, risk and break-even.</p>}
      {ev && <EvalView ev={ev} onCreate={() => setCreate(true)} />}
      {compare && <Modal title={`Aircraft comparison ${from}-${to}`} wide onClose={() => setCompare(null)}>
        <Table rows={compare} rowKey={(e) => e.typeId} onRow={(e) => { setTypeId(e.typeId); setFreq(e.roundTripsPerDay); setCompare(null); }}
          cols={[
            { key: 't', label: 'Aircraft', render: (e) => <b>{AIRCRAFT_TYPES[e.typeId].model}</b> },
            { key: 'ok', label: 'Feasible', render: (e) => e.feasible ? <Badge tone="good">yes</Badge> : <Badge tone="bad" title={e.issues[0]}>no</Badge> },
            { key: 'f', label: 'Best freq', n: true, render: (e) => `${e.roundTripsPerDay}×/day` },
            { key: 'lf', label: 'LF', n: true, render: (e) => pct(e.lf) }, { key: 'be', label: 'Break-even', n: true, render: (e) => pct(e.breakEvenLF) },
            { key: 'p', label: 'Profit/wk', n: true, render: (e) => <Money v={e.profitWeek} signed />, sort: (e) => e.profitWeek },
            { key: 'a', label: 'Aircraft needed', n: true, render: (e) => e.aircraftNeeded },
          ]} />
        <p className="small muted">Click a row to use that configuration. Estimates use your current reputation and the passenger choice model.</p>
      </Modal>}
      {create && ev && <CreateRouteModal ev={ev} prices={prices} onClose={() => setCreate(false)} />}
    </Panel>
  );
}

function EvalView({ ev, onCreate }: { ev: RouteEvaluation; onCreate: () => void }) {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const t = AIRCRAFT_TYPES[ev.typeId];
  return (
    <div className="col" style={{ marginTop: 12 }}>
      <div className="grid g6">
        <Stat label="Distance / block" value={`${int(ev.distanceKm)} km`} sub={fmtDuration(ev.blockMin)} />
        <Stat label="Market demand" value={`${int(ev.demandDaily)}/day`} sub={`both directions · cargo ${int(ev.cargoDemandKgDaily / 1000)} t/day`} />
        <Stat label="Expected load" value={pct(ev.lf)} sub={`${Math.round(ev.paxPerFlight)} pax / ${ev.seatsPerFlight} seats`} tone={ev.lf > ev.breakEvenLF ? 'good' : 'bad'} />
        <Stat label="Break-even LF" value={pct(ev.breakEvenLF)} />
        <Stat label="Revenue / cost (wk)" value={fmtM(ev.revenueWeek)} sub={`cost ${fmtM(ev.costWeek)}`} />
        <Stat label="Profit / week" value={fmtM(ev.profitWeek)} tone={ev.profitWeek >= 0 ? 'good' : 'bad'} sub={`${ev.weeklyFlights} flights · ${ev.aircraftNeeded} aircraft`} />
      </div>
      <div className="grid g3">
        <Panel title="Feasibility & rights">
          {ev.issues.length ? ev.issues.map((i) => <div key={i} className="small bad">✕ {i}</div>) : <div className="small good">✓ {t.model} can operate this route (range, runway, airport code).</div>}
          {ev.warnings.map((w) => <div key={w} className="small warn">⚠ {w}</div>)}
          <div className="small" style={{ marginTop: 6 }}>Traffic rights: <Badge tone={ev.rights.status === 'ok' ? 'good' : ev.rights.status === 'prohibited' || ev.rights.status === 'denied' ? 'bad' : 'warn'}>{ev.rights.status.replace('_', ' ')}</Badge> <span className="muted">{ev.rights.reason}</span></div>
          {ev.rights.status === 'needs_permit' && <div className="row" style={{ marginTop: 6 }}><Btn size="sm" onClick={() => act((st) => applyForPermit(st, al, ev.from, ev.to), 'Permit application submitted.')}>Apply for permit ({fmtM(ev.rights.permitCost ?? 0)}, ~{ev.rights.permitDays} days, {pct(ev.rights.approvalChance ?? 0)} approval)</Btn></div>}
        </Panel>
        <Panel title="Competition & slots">
          <KV items={[['Competitors (nonstop)', ev.competitors], ['Competitor flights/wk', Math.round(ev.competitorFreq)], ['Competitor avg. fare', pct(ev.competitorPrice)], ['Expected market share', pct(ev.share)],
            [`Free slots ${ev.from}`, `${ev.slotsFrom}/h`], [`Free slots ${ev.to}`, `${ev.slotsTo}/h`], ['Unserved demand (spill)', `${int(ev.spillDaily)} pax/day`],
            ['Reference Y fare', `$${Math.round(refFare(ev.distanceKm, 'y', pairWealth(ev.from, ev.to)))}`]]} />
        </Panel>
        <Panel title="Risk & confidence">
          <div className="row"><Badge tone={ev.risk === 'low' ? 'good' : ev.risk === 'medium' ? 'warn' : 'bad'}>{ev.risk} risk</Badge><span className="small">Confidence {pct(ev.confidence)}</span></div>
          <ul className="small" style={{ paddingLeft: 16, margin: '6px 0' }}>{ev.riskFactors.map((r) => <li key={r}>{r}</li>)}</ul>
          <details className="small"><summary className="muted">Assumptions</summary><ul style={{ paddingLeft: 16 }}>{ev.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></details>
        </Panel>
      </div>
      <div className="row"><Btn kind="primary" disabled={!ev.feasible || ev.rights.status !== 'ok'} onClick={onCreate}>Create route & schedule…</Btn>
        {ev.rights.status !== 'ok' && <span className="small warn">{ev.rights.reason}</span>}</div>
    </div>
  );
}

function CreateRouteModal({ ev, prices, onClose }: { ev: RouteEvaluation; prices: { y: number; j: number; f: number; cargo: number }; onClose: () => void }) {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const candidates = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId && a.status !== 'stored' && legFeasibility(s, acType(a), ev.from, ev.to, a.cabin, al).ok);
  const idle = candidates.filter((a) => !a.schedule.length);
  const [acId, setAcId] = useState(idle.find((a) => a.typeId === ev.typeId)?.id ?? idle[0]?.id ?? '');
  const [rt, setRt] = useState(ev.roundTripsPerDay);
  const [first, setFirst] = useState(7 * 60);
  const [days, setDays] = useState([true, true, true, true, true, true, true]);
  const [mode, setMode] = useState<'daily' | 'max'>(ev.blockMin * 2 > 20 * 60 ? 'max' : 'daily');
  const ac = s.aircraft[acId];
  const preview = useMemo(() => {
    if (!ac) return null;
    const tmpRoute: Route = { id: '__tmp', airlineId: s.playerId, a: ev.from, b: ev.to, distanceKm: ev.distanceKm, kind: acType(ac).category === 'freighter' ? 'cargo' : 'pax', priceY: 1, priceJ: 1, priceF: 1, priceCargo: 1, pricingMode: 'manual', openedAt: s.time, history: [], totals: { pax: 0, rev: 0, cost: 0, flights: 0 }, marketingBoost: 0, aoc: al.homeCountry, flightBase: 100 + Object.keys(s.routes).length * 2 };
    const legs = autoSchedule(s, ac, tmpRoute, { roundTripsPerDay: rt, firstDepLocalMin: first, days, mode, base: ev.from });
    const issues = validateSchedule(s, ac, [...ac.schedule.filter(() => false), ...legs]);
    return { legs, issues };
  }, [ac, rt, first, days, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const doCreate = (withSchedule: boolean) => {
    const r = actResult((st) => createRoute(st, al, ev.from, ev.to, ac && acType(ac).category === 'freighter' ? 'cargo' : 'pax'));
    if (!r) return;
    r.priceY = prices.y; r.priceJ = prices.j; r.priceF = prices.f; r.priceCargo = prices.cargo;
    if (withSchedule && ac) {
      if (ac.schedule.length) { toast(`${ac.registration} already has a schedule - edit it in the Timetable.`, 'error'); navigate('timetable', { ac: ac.id }); onClose(); return; }
      const legs = autoSchedule(s, ac, r, { roundTripsPerDay: rt, firstDepLocalMin: first, days, mode, base: ev.from });
      const issues = validateSchedule(s, ac, legs);
      if (scheduleHasErrors(issues)) { toast(issues.find((i) => i.severity === 'error')!.message, 'error'); return; }
      act((st) => applySchedule(st, ac, legs), `Route ${ev.from}-${ev.to} created with ${legs.length} weekly flights.`);
    } else toast(`Route ${ev.from}-${ev.to} created. Assign aircraft in the Timetable.`, 'success');
    onClose();
    navigate('routes', { route: r.id });
  };
  return (
    <Modal title={`Create route ${ev.from} ⇄ ${ev.to}`} wide onClose={onClose} footer={<><Btn onClick={() => doCreate(false)}>Create route only</Btn><Btn kind="primary" disabled={!ac || !preview?.legs.length || scheduleHasErrors(preview.issues)} onClick={() => doCreate(true)}>Create & apply timetable</Btn></>}>
      <div className="grid g2">
        <div className="col">
          <Field label="Aircraft">
            <select value={acId} onChange={(e) => setAcId(e.target.value)}>
              <option value="">- none -</option>
              {candidates.map((a) => <option key={a.id} value={a.id}>{a.registration} · {acType(a).model} · at {a.location ?? 'delivery'} {a.schedule.length ? '(has schedule)' : '(idle)'}</option>)}
            </select>
          </Field>
          {!candidates.length && <Note tone="warn">None of your aircraft can fly this route. Lease or buy a suitable aircraft in the Aircraft Market.</Note>}
          {ac && ac.location && ac.location !== ev.from && ac.location !== ev.to && <Note tone="warn">{ac.registration} is at {ac.location}; a positioning flight will be operated automatically before the first departure.</Note>}
          <Field label="Rotation mode"><Seg value={mode} onChange={setMode} options={[{ id: 'daily', label: 'Daily pattern' }, { id: 'max', label: 'Continuous (long-haul)' }]} /></Field>
          <Field label={`Round trips per ${mode === 'daily' ? 'day' : 'day (avg)'}: ${rt}`}><input type="range" min={1} max={6} value={rt} onChange={(e) => setRt(+e.target.value)} /></Field>
          <Field label={`First departure (local ${ev.from}): ${fmtHM(first)}`}><input type="range" min={0} max={1435} step={5} value={first} onChange={(e) => setFirst(+e.target.value)} /></Field>
          {mode === 'daily' && <div className="row">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => <label key={d} className="check small"><input type="checkbox" checked={days[i]} onChange={(e) => setDays(days.map((x, j) => (j === i ? e.target.checked : x)))} />{d}</label>)}</div>}
        </div>
        <div className="col">
          <h3>Timetable preview</h3>
          {preview ? <>
            <div className="small">{preview.legs.length} flights per week</div>
            <div className="tbl-wrap" style={{ maxHeight: 220 }}><table className="tbl"><tbody>{preview.legs.slice(0, 40).map((l) => {
              const lm = ((l.depWeekMin + Math.round(ap(l.from).utc * 60)) % 10080 + 10080) % 10080;
              return <tr key={l.id}><td className="mono">{l.flightNo}</td><td className="mono">{l.from}→{l.to}</td><td>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][Math.floor(lm / 1440)]}</td><td className="mono">{fmtHM(lm % 1440)} local</td></tr>;
            })}</tbody></table></div>
            {preview.issues.map((i, k) => <div key={k} className={`small ${i.severity === 'error' ? 'bad' : i.severity === 'warning' ? 'warn' : 'muted'}`}>{i.severity === 'error' ? '✕' : i.severity === 'warning' ? '⚠' : 'ℹ'} {i.message}</div>)}
          </> : <span className="muted small">Select an aircraft to preview the rotation.</span>}
        </div>
      </div>
    </Modal>
  );
}

function RouteDetail({ r }: { r: Route }) {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [confirmClose, setConfirmClose] = useState(false);
  const [opt, setOpt] = useState<ReturnType<typeof optimizePrice>>(null);
  const [budget, setBudget] = useState(3000);
  const st = routeStats(r, 30); const st7 = routeStats(r, 7);
  const acs = routeAircraft(s, r.id);
  const cp = competitorPrice(s, r);
  const w = pairWealth(r.a, r.b);
  const hist = r.history.slice(-60);
  const setPrice = (k: 'priceY' | 'priceJ' | 'priceF' | 'priceCargo', v: number) => act((st2) => { const rr = st2.routes[r.id]; rr[k] = v; rr.pricingMode = 'manual'; bumpNetwork(st2); });
  return (
    <div className="page fade-in">
      <PageHead title={<span className="mono">{r.a} ⇄ {r.b}</span>} sub={`${ap(r.a).city} - ${ap(r.b).city} · ${int(r.distanceKm)} km · ${r.kind} · operated under ${r.aoc} certificate · opened ${new Date(r.openedAt).toISOString().slice(0, 10)}`}
        right={<><Btn onClick={() => navigate('routes')}>← All routes</Btn><Btn onClick={() => navigate('timetable', { ac: acs[0]?.id ?? '' })}>Timetable</Btn><Btn kind="danger" onClick={() => setConfirmClose(true)}>Close route</Btn></>} />
      <div className="grid g6">
        <Stat label="Flights/week" value={routeWeeklyFreq(s, r.id)} sub={`${acs.length} aircraft`} />
        <Stat label="Pax (30d)" value={int(st.pax)} sub={`7d LF ${pct(st7.lf)}`} />
        <Stat label="Load factor (30d)" value={pct(st.lf)} tone={st.lf > 0.8 ? 'good' : st.lf < 0.55 ? 'bad' : 'warn'} />
        <Stat label="Revenue (30d)" value={fmtM(st.rev)} />
        <Stat label="Result (30d)" value={fmtM(st.profit)} tone={st.profit >= 0 ? 'good' : 'bad'} sub={`margin ${pct(st.margin)}`} />
        <Stat label="All-time result" value={fmtM(r.totals.rev - r.totals.cost)} sub={`${int(r.totals.flights)} flights`} />
      </div>
      <div className="grid g3">
        <Panel title="Pricing" className="span2">
          <div className="grid g2">
            <div className="col">
              <Field label="Pricing mode"><Seg value={r.pricingMode} onChange={(v) => act((st2) => { st2.routes[r.id].pricingMode = v; })} options={[{ id: 'manual', label: 'Manual' }, { id: 'auto', label: 'Auto (load-factor)' }, { id: 'competitor', label: 'Match competitors' }]} /></Field>
              {([['priceY', 'Economy', 'y'], ['priceJ', 'Business', 'j'], ['priceF', 'First', 'f']] as const).map(([k, l, c]) => (
                <Field key={k} label={`${l}: ${pct(r[k])} of reference ($${Math.round(refFare(r.distanceKm, c, w) * r[k])} one-way)`}><input type="range" min={0.4} max={3} step={0.01} value={r[k]} onChange={(e) => setPrice(k, +e.target.value)} /></Field>
              ))}
              <Field label={`Cargo rate: ${pct(r.priceCargo)}`}><input type="range" min={0.4} max={2.5} step={0.01} value={r.priceCargo} onChange={(e) => setPrice('priceCargo', +e.target.value)} /></Field>
            </div>
            <div className="col">
              <KV items={[['Competitor avg. economy fare', cp.n ? pct(cp.price) : 'no competitors'], ['Competitors', cp.n], ['Reference fares Y/J/F', `$${Math.round(refFare(r.distanceKm, 'y', w))} / $${Math.round(refFare(r.distanceKm, 'j', w))} / $${Math.round(refFare(r.distanceKm, 'f', w))}`]]} />
              <Btn onClick={() => setOpt(optimizePrice(s, r.id))} disabled={!acs.length}>AI-assisted price optimisation</Btn>
              {opt && <div className="note">Suggested: Y {pct(opt.y)}, J {pct(opt.j)}, F {pct(opt.f)} → est. profit {fmtM(opt.profitWeek)}/wk (now {fmtM(opt.currentProfitWeek)}), LF {pct(opt.lf)}.
                <div className="row" style={{ marginTop: 6 }}><Btn size="sm" kind="primary" onClick={() => { act((st2) => { const rr = st2.routes[r.id]; rr.priceY = opt.y; rr.priceJ = opt.j; rr.priceF = opt.f; rr.pricingMode = 'manual'; bumpNetwork(st2); }, 'Fares updated.'); setOpt(null); }}>Apply</Btn></div></div>}
              <div className="hr" />
              <h3>Route marketing</h3>
              <Field label={`Budget: ${fmtM(budget)}/day for 30 days (effect +${campaignEffect(s, al, 'route', budget).toFixed(2)} utility)`}><input type="range" min={500} max={50000} step={500} value={budget} onChange={(e) => setBudget(+e.target.value)} /></Field>
              <Btn size="sm" onClick={() => actResult((st2) => launchCampaign(st2, al, 'route', r.id, budget, 30, `Route promotion ${r.a}-${r.b}`), 'Route campaign launched.')}>Launch route campaign</Btn>
            </div>
          </div>
        </Panel>
        <Panel title="Aircraft on this route" tight>
          <Table rows={acs} rowKey={(a) => a.id} onRow={(a) => navigate('fleet', { ac: a.id })} empty="No aircraft assigned. Use the Timetable."
            cols={[{ key: 'r', label: 'Reg', render: (a) => <b className="mono">{a.registration}</b> }, { key: 't', label: 'Type', render: (a) => acType(a).model }, { key: 'l', label: 'Legs/wk', n: true, render: (a) => a.schedule.filter((l) => l.routeId === r.id).length }]} />
        </Panel>
      </div>
      <div className="grid g2">
        <Panel title="Daily load factor"><LineChart series={[{ name: 'Load factor', points: hist.map((h) => ({ x: h.d, y: h.cap ? h.pax / h.cap : 0 })) }]} yFmt={(v) => `${Math.round(v * 100)}%`} /></Panel>
        <Panel title="Daily result"><LineChart zero series={[{ name: 'Revenue', points: hist.map((h) => ({ x: h.d, y: h.rev })) }, { name: 'Cost', points: hist.map((h) => ({ x: h.d, y: h.cost })) }]} /></Panel>
      </div>
      <div className="small muted">Endpoints: <AirportLink id={r.a} /> · <AirportLink id={r.b} />. Distance between airports {int(airportDist(r.a, r.b))} km.</div>
      {confirmClose && <Confirm danger title="Close route?" body={`All ${routeWeeklyFreq(s, r.id)} weekly flights will be removed from aircraft rotations. Aircraft become idle.`} onNo={() => setConfirmClose(false)} onYes={() => { act((st2) => closeRoute(st2, r.id), 'Route closed.'); navigate('routes'); }} yesLabel="Close route" />}
    </div>
  );
}
