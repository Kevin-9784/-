import { useGame, act } from '../store';
import { Panel, PageHead, Table, Stat, Bar, pct, int, Field, Note, KV } from '../components/ui';
import { LineChart, ShareBar } from '../components/charts';
import { baseDemand } from '../../sim/demand';
import { routeStats } from '../../sim/routes';

export default function Passengers() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const r = al.reputation;
  const markets = Object.entries(s.marketCache).filter(([k]) => k.startsWith(s.playerId + '|')).map(([k, e]) => {
    const [, from, to] = k.split('|');
    const st = s.demandStats[`${from}|${to}`];
    return { k, from, to, e, demand: st?.demand ?? baseDemand(s, from, to).total };
  });
  const seg = markets.reduce((a, m) => { const b = baseDemand(s, m.from, m.to); a.leisure += b.leisure; a.budget += b.budget; a.business += b.business; a.premium += b.premium; return a; }, { leisure: 0, budget: 0, business: 0, premium: 0 });
  const totalLocal = markets.reduce((a, m) => a + m.e.y + m.e.j + m.e.f, 0), totalConn = markets.reduce((a, m) => a + m.e.conn, 0);
  const hist = al.finance.daily.slice(-90);
  return (
    <div className="page fade-in">
      <PageHead title="Passengers" sub="Passengers are simulated as demand cohorts (leisure, budget, business, premium) choosing between airlines with a logit choice model." />
      <div className="grid g6">
        <Stat label="Satisfaction" value={r.satisfaction.toFixed(1)} tone={r.satisfaction > 65 ? 'good' : r.satisfaction < 45 ? 'bad' : 'warn'} />
        <Stat label="Complaints (rolling)" value={int(al.rolling.complaints)} tone={al.rolling.complaints > 200 ? 'bad' : undefined} />
        <Stat label="Punctuality" value={pct(r.punctuality / 100)} />
        <Stat label="Loyalty" value={r.loyalty.toFixed(1)} sub={al.loyalty.enabled ? `${int(al.loyalty.members)} members` : 'No programme'} />
        <Stat label="Daily demand captured" value={int(totalLocal)} sub="local O&D pax/day (uncapped)" />
        <Stat label="Connecting demand" value={int(totalConn)} sub="pax/day via your hubs" />
      </div>
      <div className="grid g3">
        <Panel title="Reputation breakdown">
          {(['safety', 'service', 'reliability', 'punctuality', 'satisfaction', 'awareness', 'loyalty'] as const).map((k) => (
            <div key={k} className="col" style={{ gap: 2, marginBottom: 6 }}><div className="row between small"><span style={{ textTransform: 'capitalize' }}>{k}</span><span className="mono">{r[k].toFixed(1)}</span></div><Bar value={r[k]} max={100} tone={r[k] > 65 ? 'good' : r[k] < 45 ? 'bad' : 'warn'} /></div>
          ))}
          <div className="small">Overall: <b className="mono">{r.overall.toFixed(1)}</b> - influences every booking decision.</div>
        </Panel>
        <Panel title="Passenger mix on your markets">
          <ShareBar parts={[{ label: 'Leisure', value: seg.leisure }, { label: 'Budget', value: seg.budget }, { label: 'Business', value: seg.business }, { label: 'Premium', value: seg.premium }]} />
          <p className="small muted">Budget travellers are very price-sensitive; business and premium travellers value frequency, punctuality, comfort and premium cabins and pay much higher fares.</p>
          <div className="hr" />
          <h3>Service & ancillaries</h3>
          <label className="check"><input type="checkbox" checked={al.serviceLevel.baggageFee} onChange={(e) => act((st) => { st.airlines[st.playerId].serviceLevel.baggageFee = e.target.checked; })} />Charge for checked bags (+$9/pax, lowers satisfaction)</label>
          <label className="check"><input type="checkbox" checked={al.serviceLevel.seatFee} onChange={(e) => act((st) => { st.airlines[st.playerId].serviceLevel.seatFee = e.target.checked; })} />Charge for seat selection (+$4/pax)</label>
          <Field label={`Ancillary pricing level ${pct(al.serviceLevel.ancillaryFees)}`}><input type="range" min={0.5} max={1.8} step={0.05} value={al.serviceLevel.ancillaryFees} onChange={(e) => act((st) => { st.airlines[st.playerId].serviceLevel.ancillaryFees = +e.target.value; })} /></Field>
        </Panel>
        <Panel title="Loyalty programme">
          <KV items={[['Programme', al.loyalty.enabled ? al.loyalty.name : 'Not launched'], ['Members', int(al.loyalty.members)], ['Cost per member / month', `$${al.loyalty.costPerPax.toFixed(2)}`], ['Partner revenue', '$1.20 per passenger']]} />
          <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={al.loyalty.enabled} onChange={(e) => act((st) => { st.airlines[st.playerId].loyalty.enabled = e.target.checked; })} />Operate a frequent-flyer programme</label>
          <Field label="Programme name"><input value={al.loyalty.name} onChange={(e) => act((st) => { st.airlines[st.playerId].loyalty.name = e.target.value; })} /></Field>
          <Note>Members build loyalty, which raises your share in every market. Alliance membership adds shared loyalty benefits.</Note>
        </Panel>
      </div>
      <Panel title="Passenger volume & load factor (daily)"><LineChart series={[{ name: 'Passengers', points: hist.map((d) => ({ x: d.d, y: d.pax })) }]} /></Panel>
      <Panel title="Your markets (directional)" tight>
        <Table rows={markets} rowKey={(m) => m.k} initialSort={{ key: 'd', dir: -1 }}
          cols={[
            { key: 'm', label: 'Market', render: (m) => <span className="mono">{m.from} → {m.to}</span> },
            { key: 'd', label: 'Total O&D demand/day', n: true, render: (m) => int(m.demand), sort: (m) => m.demand },
            { key: 'y', label: 'Your Y demand', n: true, render: (m) => int(m.e.y), sort: (m) => m.e.y },
            { key: 'j', label: 'J', n: true, render: (m) => int(m.e.j) }, { key: 'f', label: 'F', n: true, render: (m) => int(m.e.f) },
            { key: 'c', label: 'Connecting', n: true, render: (m) => int(m.e.conn), sort: (m) => m.e.conn },
            { key: 'fr', label: 'Flights/day', n: true, render: (m) => m.e.flightsPerDay.toFixed(1) },
            { key: 'sh', label: 'Share', n: true, render: (m) => pct(m.e.share), sort: (m) => m.e.share },
            { key: 'sp', label: 'Spill (unserved)', n: true, render: (m) => int(m.e.spill), sort: (m) => m.e.spill },
          ]} empty="No markets yet." />
      </Panel>
      <div className="small dim">Route-level load factors: {Object.values(s.routes).filter((x) => x.airlineId === s.playerId).map((x) => `${x.a}-${x.b} ${pct(routeStats(x).lf)}`).join(' · ') || 'none'}</div>
    </div>
  );
}
