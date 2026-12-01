import { useMemo, useState } from 'react';
import { useGame, actResult, act, navigate, toast } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Tabs, Field, NumInput, Seg, KV, Note, Stat, pct, int } from '../components/ui';
import { AirportPicker } from '../components/AirportPicker';
import { LiveryView } from '../components/brand';
import { AIRCRAFT_LIST, STATUS_LABEL, type AircraftType, type AircraftCategory } from '../../data/aircraft';
import { canLease, canOrderNew, leaseAircraft, leaseQuote, orderQuote, placeOrder, buyUsed, inspectListing, negotiateUsed, newPrice } from '../../sim/market';
import { defaultCabin } from '../../sim/perf';
import { fmtM, borrowingCapacity } from '../../sim/finance';
import { fmtDate } from '../../sim/time';
import type { UsedListing } from '../../sim/types';

const CATS: (AircraftCategory | 'all')[] = ['all', 'turboprop', 'regional', 'narrowbody', 'widebody', 'jumbo', 'freighter', 'bizjet', 'supersonic'];

export default function Market() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [tab, setTab] = useState<'new' | 'used'>('new');
  const [cat, setCat] = useState<AircraftCategory | 'all'>('all');
  const [sel, setSel] = useState<string>('A20N');
  const types = AIRCRAFT_LIST.filter((t) => cat === 'all' || t.category === cat);
  const t = AIRCRAFT_LIST.find((x) => x.id === sel)!;
  return (
    <div className="page fade-in">
      <PageHead title="Aircraft Market" sub={`Lease rate index ${s.market.leaseRateIndex.toFixed(2)} · borrowing capacity ${fmtM(borrowingCapacity(s, al))} · cash ${fmtM(al.cash)}`} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'new', label: 'Manufacturers & lessors' }, { id: 'used', label: `Used marketplace (${s.market.used.length})` }]} />
      {tab === 'new' && <div className="grid g3">
        <Panel title="Aircraft types" className="span2" right={<select value={cat} onChange={(e) => setCat(e.target.value as AircraftCategory | 'all')}>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select>} tight>
          <Table rows={types} rowKey={(x) => x.id} selected={sel} onRow={(x) => setSel(x.id)} maxHeight={620}
            cols={[
              { key: 'm', label: 'Aircraft', render: (x) => <span><b>{x.model}</b> <span className="dim tiny">{x.manufacturer}</span></span>, sort: (x) => x.model },
              { key: 'st', label: 'Status', render: (x) => <Badge tone={x.status === 'in_service' ? 'good' : x.status === 'discontinued' ? undefined : x.status === 'fictional' ? 'violet' : 'warn'}>{STATUS_LABEL[x.status]}</Badge> },
              { key: 'c', label: 'Category', render: (x) => x.category },
              { key: 'seats', label: 'Seats', n: true, render: (x) => (x.seatsMax ? `${x.seatsTypical} (${x.seatsMax})` : `${x.freighterPayloadT} t`), sort: (x) => x.seatsTypical || x.freighterPayloadT },
              { key: 'r', label: 'Range', n: true, render: (x) => `${int(x.rangeKm)} km`, sort: (x) => x.rangeKm },
              { key: 'p', label: 'Price', n: true, render: (x) => fmtM(newPrice(s, x)), sort: (x) => x.priceM },
              { key: 'l', label: 'Lease/mo', n: true, render: (x) => fmtM(x.leaseK * 1000 * s.market.leaseRateIndex), sort: (x) => x.leaseK },
              { key: 'e', label: 'Entry', n: true, render: (x) => x.entryYear },
            ]} />
        </Panel>
        <TypePanel t={t} />
      </div>}
      {tab === 'used' && <UsedMarket />}
    </div>
  );
}

function TypePanel({ t }: { t: AircraftType }) {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [count, setCount] = useState(1);
  const [financing, setFinancing] = useState<'cash' | 'loan'>('cash');
  const [style, setStyle] = useState<'lowcost' | 'standard' | 'premium'>('standard');
  const [airport, setAirport] = useState(al.hubs[0]);
  const [months, setMonths] = useState(72);
  const orderWhy = canOrderNew(s, t, al);
  const leaseWhy = canLease(s, t, al);
  const oq = orderQuote(s, al, t, count);
  const lq = leaseQuote(s, t, months);
  const cabin = defaultCabin(t, style);
  return (
    <Panel title={`${t.manufacturer} ${t.model}`}>
      <div className="col">
        <LiveryView livery={{ primary: al.colors.primary, secondary: al.colors.secondary, accent: al.colors.accent, tail: 'swoosh', titles: true }} category={t.category} logoText={al.iata} width={300} />
        <KV items={[['Status', STATUS_LABEL[t.status]], ['Typical / max seats', t.seatsMax ? `${t.seatsTypical} / ${t.seatsMax}` : 'Freighter'], ['Cargo', t.category === 'freighter' ? `${t.freighterPayloadT} t` : `${t.bellyCargoT} t belly`],
          ['Range', `${int(t.rangeKm)} km`], ['Cruise', `${t.cruiseKmh} km/h`], ['Fuel burn', `${int(t.fuelBurnKgH)} kg/h`], ['Takeoff field', `${int(t.takeoffM)} m`], ['Maint. cost', `$${t.maintPerHour}/BH`], ['Reliability', pct(t.reliability, 1)],
          ['Engines', `${t.engines}× ${t.engineModel}`], ['Certified', t.certifiedIn ? t.certifiedIn.join(', ') : 'Worldwide']]} />
        {t.notes && <Note tone={t.status === 'fictional' ? 'warn' : undefined}>{t.notes}</Note>}
        {t.seatsMax > 0 && <Field label="Cabin layout"><Seg value={style} onChange={setStyle} options={[{ id: 'lowcost', label: 'Low-cost' }, { id: 'standard', label: 'Standard' }, { id: 'premium', label: 'Premium' }]} /></Field>}
        {t.seatsMax > 0 && <span className="tiny dim">F{cabin.f} / J{cabin.j} / Y{cabin.y} - reconfigurable later</span>}
        <Field label="Delivery / base airport"><AirportPicker value={airport} onChange={setAirport} width={240} /></Field>
        <div className="hr" />
        <h3>Order new from manufacturer</h3>
        {orderWhy ? <span className="small warn">{orderWhy}</span> : <>
          <div className="row"><Field label="Quantity"><NumInput value={count} min={1} max={50} onChange={setCount} width={70} /></Field>
            <Field label="Financing"><Seg value={financing} onChange={setFinancing} options={[{ id: 'cash', label: 'Cash' }, { id: 'loan', label: 'Loan (85%)' }]} /></Field></div>
          <KV items={[['Unit price', fmtM(oq.unit)], ['Total', fmtM(oq.total)], ['Deposit now (10%)', fmtM(oq.deposit)], ['First delivery', fmtDate(oq.firstDelivery)], ['Delivery interval', `${oq.intervalDays} days`]]} />
          <Btn kind="primary" onClick={() => actResult((st) => placeOrder(st, st.airlines[st.playerId], t.id, count, cabin, financing, airport), 'Order placed.')}>Place order</Btn>
        </>}
        <div className="hr" />
        <h3>Lease from lessor</h3>
        {leaseWhy ? <span className="small warn">{leaseWhy}</span> : <>
          <Field label={`Term: ${months} months`}><input type="range" min={12} max={144} step={6} value={months} onChange={(e) => setMonths(+e.target.value)} /></Field>
          <KV items={[['Monthly rent', fmtM(lq.monthly)], ['Security deposit', fmtM(lq.deposit)], ['Delivery', `~${lq.deliveryDays} days`], ['Return condition', '≥ 60% or penalty']]} />
          <Btn kind="primary" onClick={() => { const r = actResult((st) => leaseAircraft(st, st.airlines[st.playerId], t.id, months, airport, cabin), 'Lease signed.'); if (r) navigate('fleet', { ac: r.id }); }}>Sign lease</Btn>
        </>}
      </div>
    </Panel>
  );
}

function UsedMarket() {
  const { s } = useGame();
  const [sel, setSel] = useState<string | null>(null);
  const [offer, setOffer] = useState(0);
  const [months, setMonths] = useState(36);
  const [financing, setFinancing] = useState<'cash' | 'loan'>('cash');
  const u = s.market.used.find((x) => x.id === sel);
  const rows = useMemo(() => [...s.market.used].sort((a, b) => a.price - b.price), [s.market.used, s.market.used.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid g3">
      <Panel title="Listings" className="span2" tight>
        <Table<UsedListing> rows={rows} rowKey={(x) => x.id} selected={sel ?? undefined} onRow={(x) => { setSel(x.id); setOffer(Math.round(x.price * 0.92 / 1e5) * 1e5); }} empty="No listings right now; new aircraft appear weekly."
          cols={[
            { key: 't', label: 'Type', render: (x) => <b>{AIRCRAFT_LIST.find((t) => t.id === x.typeId)?.model}</b>, sort: (x) => x.typeId },
            { key: 'a', label: 'Age', n: true, render: (x) => `${((s.time - x.builtAt) / (365.25 * 86400000)).toFixed(1)}y`, sort: (x) => -x.builtAt },
            { key: 'c', label: 'Condition', n: true, render: (x) => <span>{x.condition}%{x.inspected ? ' ✓' : ' ?'}</span>, sort: (x) => x.condition },
            { key: 'h', label: 'FH', n: true, render: (x) => int(x.flightHours) },
            { key: 'p', label: 'Asking', n: true, render: (x) => fmtM(x.price), sort: (x) => x.price },
            { key: 'l', label: 'Location', render: (x) => <span className="mono">{x.location}</span> },
            { key: 's', label: 'Seller', render: (x) => <span className="small muted">{x.seller}</span> },
            { key: 'e', label: 'Until', render: (x) => fmtDate(x.expiresAt) },
          ]} />
      </Panel>
      <Panel title="Deal">
        {!u ? <span className="muted">Select a listing.</span> : <div className="col">
          <b>{AIRCRAFT_LIST.find((t) => t.id === u.typeId)?.manufacturer} {AIRCRAFT_LIST.find((t) => t.id === u.typeId)?.model}</b>
          <KV items={[['Built', new Date(u.builtAt).getUTCFullYear()], ['Flight hours / cycles', `${int(u.flightHours)} / ${int(u.cycles)}`], ['Listed condition', `${u.condition}%`], ['Inspection', u.inspected ? 'Done - condition verified' : 'Not inspected (hidden issues possible)'], ['Asking price', fmtM(u.price)], ['Lease available', u.leaseAvailable ? 'Yes' : 'No']]} />
          {!u.inspected && <Btn onClick={() => act((st) => inspectListing(st, st.airlines[st.playerId], u.id), 'Inspection complete.')}>Pre-purchase inspection</Btn>}
          <Field label={`Your offer: ${fmtM(offer)}`}><input type="range" min={Math.round(u.price * 0.6)} max={u.price} step={50000} value={offer} onChange={(e) => setOffer(+e.target.value)} /></Field>
          <Btn onClick={() => { const r = negotiateUsed(s, u.id, offer); act(() => undefined); toast(r.result === 'accepted' ? `Seller accepts ${fmtM(r.price)}.` : r.result === 'countered' ? `Seller counters at ${fmtM(r.price)}.` : 'Offer rejected.', r.result === 'rejected' ? 'error' : 'info'); }}>Negotiate</Btn>
          <Field label="Financing"><Seg value={financing} onChange={setFinancing} options={[{ id: 'cash', label: 'Cash' }, { id: 'loan', label: 'Loan (75%)' }]} /></Field>
          <Btn kind="primary" onClick={() => { const r = actResult((st) => buyUsed(st, st.airlines[st.playerId], u.id, 'buy', 0, financing), 'Aircraft purchased.'); if (r) navigate('fleet', { ac: r.id }); }}>Buy at {fmtM(u.price)}</Btn>
          {u.leaseAvailable && <><Field label={`Lease term ${months} months`}><input type="range" min={12} max={96} step={6} value={months} onChange={(e) => setMonths(+e.target.value)} /></Field>
            <Btn onClick={() => { const r = actResult((st) => buyUsed(st, st.airlines[st.playerId], u.id, 'lease', months), 'Lease signed.'); if (r) navigate('fleet', { ac: r.id }); }}>Lease instead</Btn></>}
        </div>}
      </Panel>
      <Stat label="Listings" value={s.market.used.length} sub="Refreshed weekly; bankrupt airlines' fleets appear here" />
    </div>
  );
}
