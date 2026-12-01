import { useEffect, useState } from 'react';
import { useGame, uiState, navigate, act, toast } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Money, pct, int, KV, Field, NumInput, Seg, Note, Confirm, Stat, Tabs, Bar } from '../components/ui';
import { LiveryView } from '../components/brand';
import { acType, comfortScore, effectiveRange, seatUnits, validateCabin, defaultCabin, totalSeats } from '../../sim/perf';
import { aircraftMarketValue, ageYears, disposalQuote, disposeAircraft } from '../../sim/market';
import { checkStatus, CHECK_LABEL, startCheck, checkCost, checkDurationH, checkCapable } from '../../sim/maintenance';
import { weeklyBlockHours } from '../../sim/schedule';
import { fmtM, post } from '../../sim/finance';
import { fmtDate, fmtDateTime } from '../../sim/time';
import { STATUS_LABEL } from '../../data/aircraft';
import { bumpNetwork } from '../../sim/demand';
import { scheduleFerry } from '../../sim/flights';
import { AirportPicker } from '../components/AirportPicker';
import type { Aircraft, CabinConfig, CheckType, Livery } from '../../sim/types';

export default function Fleet() {
  const { s } = useGame();
  const p = uiState().params;
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId);
  const sel = p.ac && s.aircraft[p.ac]?.ownerId === s.playerId ? s.aircraft[p.ac] : null;
  if (sel) return <AircraftDetail ac={sel} />;
  const orders = s.market.orders.filter((o) => o.airlineId === s.playerId);
  return (
    <div className="page fade-in">
      <PageHead title="Fleet" sub={`${fleet.length} aircraft · ${orders.reduce((a, o) => a + o.count - o.deliveredCount, 0)} on order`} right={<Btn kind="primary" onClick={() => navigate('market')}>Acquire aircraft</Btn>} />
      <div className="grid g4">
        <Stat label="Owned / financed" value={fleet.filter((a) => a.ownership !== 'leased').length} />
        <Stat label="Leased" value={fleet.filter((a) => a.ownership === 'leased').length} />
        <Stat label="Average age" value={`${(fleet.reduce((a, x) => a + ageYears(s, x), 0) / Math.max(1, fleet.length)).toFixed(1)} yrs`} />
        <Stat label="Fleet market value" value={fmtM(fleet.filter((a) => a.ownership !== 'leased').reduce((a, x) => a + aircraftMarketValue(s, x), 0))} />
      </div>
      <Panel title="Aircraft" tight>
        <Table rows={fleet} rowKey={(a) => a.id} onRow={(a) => navigate('fleet', { ac: a.id })} empty="No aircraft yet."
          cols={[
            { key: 'reg', label: 'Registration', render: (a) => <b className="mono">{a.registration}</b>, sort: (a) => a.registration },
            { key: 'n', label: 'Name', render: (a) => a.name || <span className="dim">-</span> },
            { key: 't', label: 'Type', render: (a) => acType(a).model, sort: (a) => a.typeId },
            { key: 'st', label: 'Status', render: (a) => <Badge tone={a.status === 'active' ? (a.currentFlightId ? 'good' : undefined) : a.status === 'aog' ? 'bad' : 'warn'}>{a.currentFlightId ? 'flying' : a.status}</Badge> },
            { key: 'loc', label: 'Location', render: (a) => <span className="mono">{a.location ?? (a.currentFlightId ? `→ ${s.flights[a.currentFlightId]?.to ?? ''}` : '-')}</span> },
            { key: 'own', label: 'Ownership', render: (a) => a.ownership },
            { key: 'age', label: 'Age', n: true, render: (a) => `${ageYears(s, a).toFixed(1)}y`, sort: (a) => ageYears(s, a) },
            { key: 'cond', label: 'Condition', n: true, render: (a) => <span className={a.condition < 60 ? 'bad' : a.condition < 75 ? 'warn' : ''}>{Math.round(a.condition)}%</span>, sort: (a) => a.condition },
            { key: 'seats', label: 'Seats F/J/Y', n: true, render: (a) => `${a.cabin.f}/${a.cabin.j}/${a.cabin.y}` },
            { key: 'util', label: 'Util h/day', n: true, render: (a) => (weeklyBlockHours(s, a) / 7).toFixed(1), sort: (a) => weeklyBlockHours(s, a) },
            { key: 'res', label: 'Result 30d', n: true, render: (a) => <Money v={a.stats30.revenue - a.stats30.cost} signed />, sort: (a) => a.stats30.revenue - a.stats30.cost },
          ]} />
      </Panel>
      {orders.length > 0 && <Panel title="Orders" tight>
        <Table rows={orders} rowKey={(o) => o.id} cols={[
          { key: 't', label: 'Type', render: (o) => acType(o.typeId).model }, { key: 'c', label: 'Delivered', render: (o) => `${o.deliveredCount}/${o.count}` },
          { key: 'n', label: 'Next delivery', render: (o) => fmtDate(o.nextDeliveryAt) }, { key: 'p', label: 'Unit price', n: true, render: (o) => fmtM(o.unitPrice) },
          { key: 'f', label: 'Financing', render: (o) => o.financing }, { key: 'd', label: 'Delivery at', render: (o) => o.deliveryAirport },
        ]} />
      </Panel>}
    </div>
  );
}

function AircraftDetail({ ac }: { ac: Aircraft }) {
  const { s } = useGame();
  const t = acType(ac);
  const al = s.airlines[s.playerId];
  const [tab, setTab] = useState<'overview' | 'cabin' | 'livery' | 'maintenance'>('overview');
  const [dispose, setDispose] = useState<'sell' | 'scrap' | 'return' | null>(null);
  const [name, setName] = useState(ac.name);
  const [reg, setReg] = useState(ac.registration);
  const [ferryTo, setFerryTo] = useState('');
  useEffect(() => { setName(ac.name); setReg(ac.registration); }, [ac.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = disposalQuote(s, ac);
  return (
    <div className="page fade-in">
      <PageHead title={<span><span className="mono">{ac.registration}</span> {ac.name && <span className="muted">"{ac.name}"</span>}</span>} sub={`${t.manufacturer} ${t.model} · ${STATUS_LABEL[t.status]} · ${ac.ownership} · built ${new Date(ac.builtAt).getUTCFullYear()}`}
        right={<><Btn onClick={() => navigate('fleet')}>← Fleet</Btn><Btn onClick={() => navigate('timetable', { ac: ac.id })}>Timetable</Btn>
          {ac.ownership === 'leased' ? <Btn kind="danger" onClick={() => setDispose('return')}>Return to lessor</Btn> : <><Btn kind="danger" onClick={() => setDispose('sell')}>Sell</Btn><Btn kind="danger" onClick={() => setDispose('scrap')}>Scrap</Btn></>}</>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'cabin', label: 'Cabin configuration' }, { id: 'livery', label: 'Livery & name' }, { id: 'maintenance', label: 'Maintenance' }]} />
      {tab === 'overview' && <div className="grid g3">
        <Panel title="Aircraft"><LiveryView livery={ac.livery} category={t.category} logoText={al.iata} registration={ac.registration} width={340} />
          <KV items={[['Status', ac.currentFlightId ? `Flying ${s.flights[ac.currentFlightId]?.flightNo ?? ''}` : ac.status], ['Location', ac.location ?? 'airborne'], ['Age', `${ageYears(s, ac).toFixed(1)} years`], ['Condition', `${Math.round(ac.condition)}%`],
            ['Flight hours / cycles', `${int(ac.flightHours)} / ${int(ac.cycles)}`], ['Book value', fmtM(ac.bookValue)], ['Market value', fmtM(aircraftMarketValue(s, ac))], ...(ac.lease ? [['Lease', `${fmtM(ac.lease.monthly)}/month until ${fmtDate(ac.lease.endAt)}`] as [string, string]] : [])]} />
        </Panel>
        <Panel title="Specifications (approx.)">
          <KV items={[['Category', t.category], ['Engines', `${t.engines}× ${t.engineModel}`], ['Range (this cabin)', `${int(effectiveRange(t, ac.cabin, s, al.id))} km`], ['Cruise speed', `${t.cruiseKmh} km/h`], ['Fuel burn', `${int(t.fuelBurnKgH)} kg/h`],
            ['MTOW / MLW / OEW', `${t.mtowT} / ${t.mlwT} / ${t.oewT} t`], ['Takeoff / landing distance', `${int(t.takeoffM)} / ${int(t.landingM)} m`], ['Cargo', t.category === 'freighter' ? `${t.freighterPayloadT} t main deck` : `${t.bellyCargoT} t belly`],
            ['Max seats', t.seatsMax], ['Code / noise', `${t.code} / Chapter ${t.noise}`], ['Reliability', pct(t.reliability, 1)], ['Type rating', t.family]]} />
          {t.notes && <p className="small muted">{t.notes}</p>}
        </Panel>
        <Panel title="Performance">
          <KV items={[['Weekly block hours', weeklyBlockHours(s, ac).toFixed(1)], ['Flights (30d)', Math.round(ac.stats30.flights)], ['Revenue (30d)', fmtM(ac.stats30.revenue)], ['Costs (30d)', fmtM(ac.stats30.cost)], ['Result (30d)', <Money key="r" v={ac.stats30.revenue - ac.stats30.cost} signed />], ['Delayed departures (30d)', Math.round(ac.stats30.delays)], ['All-time flights', int(ac.totals.flights)], ['All-time result', fmtM(ac.totals.revenue - ac.totals.cost)]]} />
          <div className="hr" />
          <Field label="Reposition (ferry flight)"><div className="row"><AirportPicker value={ferryTo} onChange={setFerryTo} width={180} /><Btn size="sm" disabled={!ferryTo} onClick={() => { const f = scheduleFerry(s, ac, ferryTo); if (!f) toast('Ferry not possible (aircraft busy, already there, or out of range).', 'error'); else act(() => undefined, `Ferry ${f.flightNo} to ${ferryTo} scheduled.`); }}>Ferry</Btn></div></Field>
        </Panel>
      </div>}
      {tab === 'cabin' && <CabinEditor ac={ac} />}
      {tab === 'livery' && <Panel title="Identity & livery">
        <div className="grid g2">
          <div className="col">
            <Field label="Aircraft name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spirit of Manchester" /></Field>
            <Field label="Registration"><input value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} /></Field>
            <div className="row"><Btn kind="primary" onClick={() => {
              if (!/^[A-Z0-9-]{3,10}$/.test(reg)) { toast('Registration must be 3-10 characters (A-Z, 0-9, -).', 'error'); return; }
              if (Object.values(s.aircraft).some((a) => a.id !== ac.id && a.registration === reg)) { toast('Registration already in use.', 'error'); return; }
              act((st) => { const a = st.aircraft[ac.id]; a.name = name.slice(0, 40); a.registration = reg; }, 'Saved.');
            }}>Save identity</Btn></div>
            <LiveryEditor livery={ac.livery} onChange={(l) => act((st) => { st.aircraft[ac.id].livery = l; })} />
            <Btn size="sm" onClick={() => act((st) => { for (const a of Object.values(st.aircraft)) if (a.ownerId === st.playerId) a.livery = { ...ac.livery }; }, 'Livery applied to entire fleet.')}>Apply this livery to all aircraft</Btn>
          </div>
          <div><LiveryView livery={ac.livery} category={t.category} logoText={al.iata} registration={reg} width={460} /><p className="small muted">Liveries are cosmetic; brand consistency is part of your airline identity.</p></div>
        </div>
      </Panel>}
      {tab === 'maintenance' && <MaintenancePanel ac={ac} />}
      {dispose && <Confirm danger title={dispose === 'return' ? 'Return aircraft to lessor?' : dispose === 'scrap' ? 'Scrap aircraft?' : 'Sell aircraft?'} onNo={() => setDispose(null)}
        body={<div className="col">{q.kind === 'return' ? <span>Deposit refund minus penalties: <b>{fmtM(q.proceeds)}</b> (early termination {fmtM(q.earlyPenalty)}, condition penalty {fmtM(q.condPenalty)}).</span> : <span>{dispose === 'scrap' ? `Scrap value ${fmtM(q.scrap)}` : `Broker sale at ${fmtM(q.proceeds)}`}{q.loanPayoff ? `; outstanding loan ${fmtM(q.loanPayoff)} will be repaid` : ''}. Book value {fmtM(ac.bookValue)}.</span>}
          {ac.schedule.length > 0 && <Note tone="warn">This aircraft has {ac.schedule.length} scheduled weekly flights that will be removed.</Note>}</div>}
        yesLabel="Confirm" onYes={() => { const err = disposeAircraft(s, ac.id, dispose); if (err) toast(err, 'error'); else { bumpNetwork(s); act(() => undefined, 'Done.'); navigate('fleet'); } setDispose(null); }} />}
    </div>
  );
}

export function LiveryEditor({ livery, onChange }: { livery: Livery; onChange: (l: Livery) => void }) {
  return (
    <div className="col">
      <div className="row">{(['primary', 'secondary', 'accent'] as const).map((k) => <Field key={k} label={k}><input type="color" value={livery[k]} onChange={(e) => onChange({ ...livery, [k]: e.target.value })} /></Field>)}</div>
      <Field label="Fuselage style"><Seg value={livery.tail} onChange={(v) => onChange({ ...livery, tail: v })} options={[{ id: 'solid', label: 'Clean' }, { id: 'stripe', label: 'Cheatline' }, { id: 'swoosh', label: 'Swoosh' }, { id: 'split', label: 'Split belly' }]} /></Field>
      <label className="check"><input type="checkbox" checked={livery.titles} onChange={(e) => onChange({ ...livery, titles: e.target.checked })} />Show airline titles</label>
    </div>
  );
}

function CabinEditor({ ac }: { ac: Aircraft }) {
  const { s } = useGame();
  const t = acType(ac);
  const [c, setC] = useState<CabinConfig>(ac.cabin);
  useEffect(() => setC(ac.cabin), [ac.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const issues = validateCabin(t, c);
  const units = seatUnits(c);
  const busy = !!ac.currentFlightId;
  const refitCost = Math.round(Math.abs(totalSeats(c) - totalSeats(ac.cabin)) * 4000 + (c.j + c.f) * 9000 * (c.pitchJ !== ac.cabin.pitchJ || c.j !== ac.cabin.j ? 1 : 0) + (c.quality !== ac.cabin.quality ? totalSeats(c) * 600 : 0));
  if (t.seatsMax === 0) return <Panel title="Cabin"><Note>Freighters have no passenger cabin.</Note></Panel>;
  const U = (k: keyof CabinConfig, v: number | boolean) => setC({ ...c, [k]: v });
  return (
    <div className="grid g2">
      <Panel title="Seats & product">
        <div className="col">
          <div className="row wrap">
            <Field label="First seats"><NumInput value={c.f} min={0} max={30} onChange={(v) => U('f', Math.round(v))} width={70} /></Field>
            <Field label="Business seats"><NumInput value={c.j} min={0} max={120} onChange={(v) => U('j', Math.round(v))} width={70} /></Field>
            <Field label="Economy seats"><NumInput value={c.y} min={0} max={t.seatsMax} onChange={(v) => U('y', Math.round(v))} width={80} /></Field>
            <Btn size="sm" onClick={() => setC(defaultCabin(t, 'lowcost'))}>Low-cost</Btn><Btn size="sm" onClick={() => setC(defaultCabin(t, 'standard'))}>Standard</Btn><Btn size="sm" onClick={() => setC(defaultCabin(t, 'premium'))}>Premium</Btn>
          </div>
          <Field label={`Economy pitch ${c.pitchY}"`}><input type="range" min={28} max={34} value={c.pitchY} onChange={(e) => U('pitchY', +e.target.value)} /></Field>
          <Field label={`Business pitch ${c.pitchJ}" ${c.pitchJ >= 70 ? '(lie-flat)' : ''}`}><input type="range" min={36} max={80} value={c.pitchJ} onChange={(e) => U('pitchJ', +e.target.value)} /></Field>
          <Field label={`First pitch ${c.pitchF}"`}><input type="range" min={50} max={90} value={c.pitchF} onChange={(e) => U('pitchF', +e.target.value)} /></Field>
          <div className="row wrap">
            <Field label={`Catering ${c.catering}/5`}><input type="range" min={1} max={5} value={c.catering} onChange={(e) => U('catering', +e.target.value)} /></Field>
            <Field label={`Entertainment ${c.ife}/5`}><input type="range" min={1} max={5} value={c.ife} onChange={(e) => U('ife', +e.target.value)} /></Field>
            <Field label={`Interior quality ${c.quality}/5`}><input type="range" min={1} max={5} value={c.quality} onChange={(e) => U('quality', +e.target.value)} /></Field>
          </div>
          <label className="check"><input type="checkbox" checked={c.wifi} onChange={(e) => U('wifi', e.target.checked)} />Wi-Fi connectivity</label>
        </div>
      </Panel>
      <Panel title="Impact">
        <div className="col">
          <div className="small">Floor space used: {units.toFixed(0)} / {t.seatsMax} units</div><Bar value={units} max={t.seatsMax} tone={units > t.seatsMax ? 'bad' : undefined} />
          <KV items={[['Total seats', totalSeats(c)], ['Range with this cabin', `${int(effectiveRange(t, c, s, s.playerId))} km (was ${int(effectiveRange(t, ac.cabin, s, s.playerId))})`], ['Comfort Y / J / F', `${Math.round(comfortScore(c, 'y'))} / ${Math.round(comfortScore(c, 'j'))} / ${Math.round(comfortScore(c, 'f'))}`], ['Cabin crew required', Math.ceil(totalSeats(c) / t.cabinCrewPer)], ['Refit cost (est.)', fmtM(refitCost)], ['Refit downtime', '2 days']]} />
          <p className="small muted">More seats raise capacity and revenue potential but reduce comfort, range and satisfaction. Premium cabins attract business and premium travellers. Catering, IFE and Wi-Fi add per-flight costs.</p>
          {issues.map((i) => <div key={i} className="small bad">✕ {i}</div>)}
          {busy && <Note tone="warn">Aircraft is flying; refit when it is on the ground.</Note>}
          <div className="row"><Btn kind="primary" disabled={issues.length > 0 || busy} onClick={() => act((st) => {
            const a = st.aircraft[ac.id]; const al = st.airlines[st.playerId];
            if (al.cash < refitCost) return 'Insufficient cash for refit.';
            if (refitCost) post(st, al, 'maintenance', -refitCost, `Cabin refit ${a.registration}`, a.id);
            a.cabin = { ...c }; a.status = 'maintenance'; a.maintenance = { type: 'repair', until: st.time + 48 * 3600000, airport: a.location ?? '', cost: refitCost }; a.readyAt = a.maintenance.until;
            bumpNetwork(st); return null;
          }, 'Cabin refit started (48 h).')}>Apply configuration</Btn><Btn onClick={() => setC(ac.cabin)}>Reset</Btn></div>
        </div>
      </Panel>
    </div>
  );
}

function MaintenancePanel({ ac }: { ac: Aircraft }) {
  const { s } = useGame();
  const sts = checkStatus(s, ac);
  return (
    <div className="grid g2">
      <Panel title="Check intervals">
        <div className="col">{sts.map((c) => {
          const cap = ac.location ? checkCapable(s, ac.location, c.type, s.playerId) : { ok: false, own: false };
          return (
            <div key={c.type} className="col" style={{ gap: 3 }}>
              <div className="row between"><b>{CHECK_LABEL[c.type as CheckType]}</b><span className="small mono">{c.label}</span></div>
              <Bar value={c.pct} max={1.1} tone={c.overdue ? 'bad' : c.due ? 'warn' : 'good'} />
              <div className="row between tiny dim"><span>~{checkDurationH(ac, c.type)} h · {fmtM(checkCost(s, ac, c.type, cap.own))}</span>
                <Btn size="xs" disabled={!cap.ok || ac.status !== 'active' || !!ac.currentFlightId} title={!cap.ok ? 'No suitable facility at the current airport' : ''} onClick={() => act((st) => startCheck(st, st.aircraft[ac.id], c.type), `${c.type}-check started.`)}>Start now</Btn></div>
            </div>
          );
        })}</div>
        {ac.maintenance && <Note tone="warn">In {ac.maintenance.type === 'repair' ? 'repair' : `${ac.maintenance.type}-check`} until {fmtDateTime(ac.maintenance.until)}.</Note>}
      </Panel>
      <Panel title="Maintenance history" tight>
        <Table rows={ac.history} rowKey={(h) => `${h.date}${h.type}`} empty="No maintenance recorded yet." cols={[
          { key: 'd', label: 'Date', render: (h) => fmtDate(h.date) }, { key: 't', label: 'Type', render: (h) => <Badge tone={h.type === 'repair' ? 'bad' : undefined}>{h.type}</Badge> },
          { key: 'a', label: 'Airport', render: (h) => h.airport }, { key: 'c', label: 'Cost', n: true, render: (h) => fmtM(h.cost) }, { key: 'n', label: 'Note', render: (h) => <span className="small muted">{h.note}</span> },
        ]} />
      </Panel>
    </div>
  );
}
