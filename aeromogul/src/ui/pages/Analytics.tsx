import { useState } from 'react';
import { useGame } from '../store';
import { Panel, PageHead, Seg, Table, pct, int, Money } from '../components/ui';
import { LineChart, BarChart, SERIES } from '../components/charts';
import { allMetrics, regionalShare } from '../../sim/analytics';
import { routeStats } from '../../sim/routes';
import { acType } from '../../sim/perf';
import { fmtM } from '../../sim/finance';
import { REGIONS, type RegionId } from '../../data/countries';
import type { DaySnapshot } from '../../sim/types';

type Metric = 'revenue' | 'profit' | 'pax' | 'lf' | 'cash' | 'reputation' | 'fuelPrice' | 'flights' | 'cancelled' | 'cargoT';
const METRICS: { id: Metric; label: string; f: (d: DaySnapshot) => number; fmt?: (v: number) => string }[] = [
  { id: 'revenue', label: 'Revenue', f: (d) => d.revenue }, { id: 'profit', label: 'Operating result', f: (d) => d.profit }, { id: 'pax', label: 'Passengers', f: (d) => d.pax },
  { id: 'lf', label: 'Load factor', f: (d) => (d.seats ? d.pax / d.seats : 0), fmt: (v) => `${Math.round(v * 100)}%` }, { id: 'cash', label: 'Cash', f: (d) => d.cash }, { id: 'reputation', label: 'Reputation', f: (d) => d.reputation },
  { id: 'flights', label: 'Flights', f: (d) => d.flights }, { id: 'cancelled', label: 'Cancellations', f: (d) => d.cancelled }, { id: 'cargoT', label: 'Cargo (t)', f: (d) => d.cargoT }, { id: 'fuelPrice', label: 'Fuel price', f: (d) => d.fuelPrice },
];
function smooth(points: { x: number; y: number }[], w: number) {
  if (w <= 1) return points;
  return points.map((p, i) => { const sl = points.slice(Math.max(0, i - w + 1), i + 1); return { x: p.x, y: sl.reduce((a, q) => a + q.y, 0) / sl.length }; });
}

export default function Analytics() {
  const { s } = useGame();
  const [metric, setMetric] = useState<Metric>('revenue');
  const [range, setRange] = useState(90);
  const [compare, setCompare] = useState(false);
  const [avg, setAvg] = useState(7);
  const [region, setRegion] = useState<RegionId>(Object.keys(REGIONS)[3] as RegionId);
  const m = METRICS.find((x) => x.id === metric)!;
  const airlines = compare ? Object.values(s.airlines).filter((a) => !a.bankrupt).slice(0, 8) : [s.airlines[s.playerId]];
  const series = airlines.map((al, i) => ({ name: al.name, color: SERIES[i % 8], points: smooth(al.finance.daily.slice(-range).map((d) => ({ x: d.d, y: m.f(d) })), avg) }));
  const routes = Object.values(s.routes).filter((r) => r.airlineId === s.playerId);
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId);
  const share = regionalShare(s, region);
  const al = s.airlines[s.playerId];
  const hubPerf = al.hubs.map((h) => { const rs = routes.filter((r) => r.a === h || r.b === h); return { h, n: rs.length, pax: rs.reduce((a, r) => a + routeStats(r).pax, 0), profit: rs.reduce((a, r) => a + routeStats(r).profit, 0) }; });
  return (
    <div className="page fade-in">
      <PageHead title="Analytics" sub="Historical data from daily snapshots; charts support date ranges, moving averages and competitor comparison." />
      <Panel title={m.label} right={<>
        <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>{METRICS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        <Seg value={range} onChange={setRange} options={[{ id: 30, label: '30d' }, { id: 90, label: '90d' }, { id: 365, label: '1y' }, { id: 1900, label: 'All' }]} />
        <Seg value={avg} onChange={setAvg} options={[{ id: 1, label: 'Daily' }, { id: 7, label: '7d avg' }, { id: 30, label: '30d avg' }]} />
        <label className="check small"><input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />Compare competitors</label></>}>
        <LineChart series={series} height={260} yFmt={m.fmt} zero={metric === 'profit'} />
      </Panel>
      <div className="grid g2">
        <Panel title="Route performance (30 days)" tight>
          <Table rows={routes} rowKey={(r) => r.id} initialSort={{ key: 'p', dir: -1 }} maxHeight={360}
            cols={[{ key: 'r', label: 'Route', render: (r) => <span className="mono">{r.a}⇄{r.b}</span> }, { key: 'lf', label: 'LF', n: true, render: (r) => pct(routeStats(r).lf), sort: (r) => routeStats(r).lf }, { key: 'pax', label: 'Pax', n: true, render: (r) => int(routeStats(r).pax), sort: (r) => routeStats(r).pax }, { key: 'm', label: 'Margin', n: true, render: (r) => pct(routeStats(r).margin), sort: (r) => routeStats(r).margin }, { key: 'p', label: 'Result', n: true, render: (r) => <Money v={routeStats(r).profit} signed />, sort: (r) => routeStats(r).profit }]} />
        </Panel>
        <Panel title="Aircraft performance (30 days)" tight>
          <Table rows={fleet} rowKey={(a) => a.id} initialSort={{ key: 'p', dir: -1 }} maxHeight={360}
            cols={[{ key: 'r', label: 'Aircraft', render: (a) => <span><b className="mono">{a.registration}</b> <span className="dim tiny">{acType(a).model}</span></span> }, { key: 'h', label: 'Block h', n: true, render: (a) => a.stats30.hours.toFixed(0), sort: (a) => a.stats30.hours }, { key: 'd', label: 'Delays', n: true, render: (a) => Math.round(a.stats30.delays) }, { key: 'rv', label: 'Revenue', n: true, render: (a) => fmtM(a.stats30.revenue), sort: (a) => a.stats30.revenue }, { key: 'p', label: 'Result', n: true, render: (a) => <Money v={a.stats30.revenue - a.stats30.cost} signed />, sort: (a) => a.stats30.revenue - a.stats30.cost }]} />
        </Panel>
        <Panel title="Market share by region (passengers, 30d)" right={<select value={region} onChange={(e) => setRegion(e.target.value as RegionId)}>{Object.entries(REGIONS).map(([id, r]) => <option key={id} value={id}>{r.name}</option>)}</select>}>
          <BarChart data={share.slice(0, 10).map((x, i) => ({ label: x.name.split(' ')[0], value: x.share * 100, color: x.id === s.playerId ? '#38bdf8' : SERIES[(i + 1) % 8] }))} yFmt={(v) => `${v.toFixed(0)}%`} />
        </Panel>
        <Panel title="Hub performance (30d)" tight>
          <Table rows={hubPerf} rowKey={(h) => h.h} cols={[{ key: 'h', label: 'Hub', render: (h) => <b className="mono">{h.h}</b> }, { key: 'n', label: 'Routes', n: true, render: (h) => h.n }, { key: 'p', label: 'Passengers', n: true, render: (h) => int(h.pax) }, { key: 'r', label: 'Route results', n: true, render: (h) => <Money v={h.profit} signed /> }]} />
          <div className="panel-b small muted">Competitor ranking metrics are on the Rankings page. All-airline metrics: {allMetrics(s).length} airlines tracked.</div>
        </Panel>
      </div>
    </div>
  );
}
