import { useState } from 'react';
import { useGame } from '../store';
import { Panel, PageHead, Seg, Table, pct, int, Badge } from '../components/ui';
import { AirlineLogo } from '../components/brand';
import { allMetrics, type AirlineMetrics } from '../../sim/analytics';
import { fmtM } from '../../sim/finance';

const KEYS: { id: keyof AirlineMetrics; label: string; fmt: (v: number) => string }[] = [
  { id: 'revenue365', label: 'Revenue (12m)', fmt: fmtM }, { id: 'profit365', label: 'Profit (12m)', fmt: fmtM }, { id: 'fleet', label: 'Fleet', fmt: (v) => String(v) },
  { id: 'paxYear', label: 'Passengers / yr', fmt: (v) => int(v) }, { id: 'cargoT30', label: 'Cargo (30d, t)', fmt: (v) => int(v) }, { id: 'routes', label: 'Routes', fmt: (v) => String(v) },
  { id: 'marketShare', label: 'Market share', fmt: (v) => pct(v, 1) }, { id: 'reputation', label: 'Reputation', fmt: (v) => v.toFixed(1) }, { id: 'safety', label: 'Safety', fmt: (v) => v.toFixed(1) },
  { id: 'punctuality', label: 'Punctuality', fmt: (v) => v.toFixed(1) }, { id: 'satisfaction', label: 'Satisfaction', fmt: (v) => v.toFixed(1) }, { id: 'airportsOwned', label: 'Airports owned', fmt: (v) => String(v) },
  { id: 'influence', label: 'Global influence', fmt: (v) => String(v) },
];
export default function Rankings() {
  const { s } = useGame();
  const [key, setKey] = useState<keyof AirlineMetrics>('revenue365');
  const k = KEYS.find((x) => x.id === key)!;
  const rows = allMetrics(s).sort((a, b) => (b[key] as number) - (a[key] as number));
  const myRank = rows.findIndex((r) => r.isPlayer) + 1;
  return (
    <div className="page fade-in">
      <PageHead title="Global Airline Rankings" sub={`You rank #${myRank} of ${rows.length} by ${k.label.toLowerCase()}.`} />
      <div className="row wrap"><Seg value={key} onChange={setKey} options={KEYS.map((x) => ({ id: x.id, label: x.label }))} /></div>
      <Panel tight>
        <Table rows={rows} rowKey={(r) => r.id} cols={[
          { key: '#', label: '#', render: (r) => <b>{rows.indexOf(r) + 1}</b> },
          { key: 'n', label: 'Airline', render: (r) => <span className="row"><AirlineLogo al={s.airlines[r.id]} size={20} />{r.name}{r.isPlayer && <Badge tone="acc">you</Badge>}</span> },
          { key: 'v', label: k.label, n: true, render: (r) => <b className="mono">{k.fmt(r[key] as number)}</b> },
          { key: 'f', label: 'Fleet', n: true, render: (r) => r.fleet }, { key: 'rev', label: 'Revenue (12m)', n: true, render: (r) => fmtM(r.revenue365) }, { key: 'rep', label: 'Reputation', n: true, render: (r) => r.reputation.toFixed(0) },
          { key: 'c', label: 'Countries', n: true, render: (r) => r.countries },
        ]} />
      </Panel>
    </div>
  );
}
