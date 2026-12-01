import { useState } from 'react';
import { useGame, uiState, navigate } from '../store';
import { Panel, PageHead, Table, Tabs, Badge, Money, pct, int, Stat, Seg } from '../components/ui';
import { FlightInfo, StatusBadge } from '../components/details';
import { fmtDateTime, fmtLocal, fmtDuration } from '../../sim/time';
import { ap } from '../../sim/world';
import type { Flight, FlightLogEntry } from '../../sim/types';

export default function Flights() {
  const { s } = useGame();
  const p = uiState().params;
  const [tab, setTab] = useState<'live' | 'log' | 'stats'>('live');
  const [filter, setFilter] = useState<'all' | 'airborne' | 'delayed' | 'ground'>('all');
  const [logFilter, setLogFilter] = useState<'all' | 'cancelled' | 'delayed' | 'diverted'>('all');
  const sel = p.flight;
  const flights = Object.values(s.flights).filter((f) => f.airlineId === s.playerId);
  const shown = flights.filter((f) => filter === 'all' || (filter === 'airborne' ? f.actDep && !f.actArr : filter === 'delayed' ? f.delayMin >= 15 : !f.actDep)).sort((a, b) => a.estDep - b.estDep);
  const log = [...s.flightLog].reverse().filter((e) => logFilter === 'all' || (logFilter === 'delayed' ? e.delayMin >= 15 && e.status !== 'cancelled' : e.status === logFilter));
  const al = s.airlines[s.playerId];
  const recent = s.flightLog.slice(-500);
  const comp = recent.filter((e) => e.status !== 'cancelled');
  const reasons: Record<string, number> = {};
  for (const e of recent) if (e.delayReason && (e.delayMin >= 15 || e.status === 'cancelled')) for (const r of e.delayReason.split('; ')) { const k = r.replace(/\b[A-Z]{3}\b/g, 'XXX'); reasons[k] = (reasons[k] ?? 0) + 1; }
  return (
    <div className="page fade-in">
      <PageHead title="Flight Operations" sub={`${flights.length} flights in the next 36 h · ${flights.filter((f) => f.actDep && !f.actArr).length} airborne`} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'live', label: 'Departures & arrivals' }, { id: 'log', label: `Flight log (${s.flightLog.length})` }, { id: 'stats', label: 'Operational performance' }]} />
      <div className="grid g3">
        <div className={sel ? 'span2' : 'span3'}>
          {tab === 'live' && <Panel title="Operations board" right={<Seg value={filter} onChange={setFilter} options={[{ id: 'all', label: 'All' }, { id: 'airborne', label: 'Airborne' }, { id: 'delayed', label: 'Delayed' }, { id: 'ground', label: 'Not departed' }]} />} tight>
            <Table<Flight> rows={shown} rowKey={(f) => f.id} selected={sel} onRow={(f) => navigate('flights', { flight: f.id })} maxHeight={640} empty="No flights. Assign aircraft to routes in the Timetable."
              cols={[
                { key: 'n', label: 'Flight', render: (f) => <b className="mono">{f.flightNo}</b> },
                { key: 'r', label: 'Route', render: (f) => <span className="mono">{f.from} → {f.to}{f.diverted ? ` (div)` : ''}</span> },
                { key: 'a', label: 'Aircraft', render: (f) => s.aircraft[f.aircraftId]?.registration ?? '-' },
                { key: 'sd', label: 'Sched. dep (local)', render: (f) => <span className="mono">{fmtLocal(f.schedDep, ap(f.from).utc)}</span>, sort: (f) => f.schedDep },
                { key: 'ed', label: 'Est. dep (UTC)', render: (f) => <span className="mono">{fmtDateTime(f.actDep || f.estDep).slice(5)}</span>, sort: (f) => f.estDep },
                { key: 'ea', label: 'Est. arr (local)', render: (f) => <span className="mono">{fmtLocal(f.estArr, ap(f.to).utc)}</span> },
                { key: 'b', label: 'Block', n: true, render: (f) => fmtDuration(f.blockMin) },
                { key: 'p', label: 'Pax', n: true, render: (f) => f.actDep || f.status === 'boarding' ? int(f.pax.y + f.pax.j + f.pax.f + f.connPax) : '-' },
                { key: 's', label: 'Status', render: (f) => <StatusBadge f={f} /> },
                { key: 'd', label: 'Delay reason', render: (f) => <span className="small muted">{f.delayReason}</span> },
              ]} />
          </Panel>}
          {tab === 'log' && <Panel title="Completed & cancelled flights" right={<Seg value={logFilter} onChange={setLogFilter} options={[{ id: 'all', label: 'All' }, { id: 'delayed', label: 'Delayed' }, { id: 'cancelled', label: 'Cancelled' }, { id: 'diverted', label: 'Diverted' }]} />} tight>
            <Table<FlightLogEntry> rows={log} rowKey={(e) => e.id} maxHeight={640} limit={200}
              cols={[
                { key: 'n', label: 'Flight', render: (e) => <b className="mono">{e.flightNo}</b> },
                { key: 'r', label: 'Route', render: (e) => <span className="mono">{e.from} → {e.to}</span> },
                { key: 't', label: 'Departed (UTC)', render: (e) => <span className="mono">{fmtDateTime(e.dep)}</span>, sort: (e) => e.dep },
                { key: 's', label: 'Status', render: (e) => <Badge tone={e.status === 'cancelled' ? 'bad' : e.status === 'diverted' ? 'warn' : e.delayMin >= 15 ? 'warn' : 'good'}>{e.status === 'completed' && e.delayMin >= 15 ? `+${e.delayMin}m` : e.status}</Badge> },
                { key: 'p', label: 'Pax / seats', n: true, render: (e) => e.status === 'cancelled' ? '-' : `${e.pax}/${e.seats}` },
                { key: 'lf', label: 'LF', n: true, render: (e) => (e.seats && e.status !== 'cancelled' ? pct(e.pax / e.seats) : '-') },
                { key: 'c', label: 'Cargo', n: true, render: (e) => `${(e.cargoKg / 1000).toFixed(1)} t` },
                { key: 'rv', label: 'Revenue', n: true, render: (e) => <Money v={e.revenue} />, sort: (e) => e.revenue },
                { key: 'pr', label: 'Result', n: true, render: (e) => <Money v={e.revenue - e.cost} signed />, sort: (e) => e.revenue - e.cost },
                { key: 'why', label: 'Reason', render: (e) => <span className="small muted">{e.delayReason}</span> },
              ]} />
          </Panel>}
          {tab === 'stats' && <div className="col">
            <div className="grid g4">
              <Stat label="On-time (rolling)" value={pct(al.rolling.onTimeRate)} />
              <Stat label="Completed (last 500)" value={comp.length} />
              <Stat label="Cancelled (last 500)" value={recent.length - comp.length} tone={recent.length - comp.length > 10 ? 'bad' : undefined} />
              <Stat label="Avg. load factor" value={pct(comp.reduce((a, e) => a + e.pax, 0) / Math.max(1, comp.reduce((a, e) => a + e.seats, 0)))} />
            </div>
            <Panel title="Delay & cancellation causes (last 500 flights)" tight>
              <Table rows={Object.entries(reasons).sort((a, b) => b[1] - a[1])} rowKey={(r) => r[0]} cols={[{ key: 'r', label: 'Cause', render: (r) => r[0] }, { key: 'n', label: 'Flights', n: true, render: (r) => r[1] }]} empty="No disruptions recorded." />
            </Panel>
          </div>}
        </div>
        {sel && <Panel title="Flight details" right={<a onClick={() => navigate('flights')}>✕</a>}><FlightInfo id={sel} /></Panel>}
      </div>
    </div>
  );
}
