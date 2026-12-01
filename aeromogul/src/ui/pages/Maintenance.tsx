import { useGame, act, navigate } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Stat, Bar, pct, Note } from '../components/ui';
import { BarChart } from '../components/charts';
import { acType } from '../../sim/perf';
import { checkStatus, maintenanceSummary, startCheck, checkCapable, failureProbability, CHECK_LABEL } from '../../sim/maintenance';
import { ageYears } from '../../sim/market';
import { fmtM } from '../../sim/finance';
import { fmtDateTime } from '../../sim/time';
import { leaseMaintenanceBase, baseCost } from '../../sim/infrastructure';
import { AirportPicker } from '../components/AirportPicker';
import { useState } from 'react';
import type { CheckType } from '../../sim/types';

export default function Maintenance() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId && a.status !== 'delivery');
  const sum = maintenanceSummary(s, s.playerId);
  const [base, setBase] = useState(al.hubs[0]);
  const daily = al.finance.daily.slice(-30).map((d) => ({ label: new Date(d.d).toISOString().slice(5, 10), value: -(d.byCat.maintenance ?? 0) }));
  const bases = Object.values(s.airports).filter((a) => a.bases[al.id]);
  return (
    <div className="page fade-in">
      <PageHead title="Maintenance" sub="A/B checks are performed automatically during long ground times at capable airports. Heavy C/D checks require major MRO facilities or your own hangar."
        right={<label className="check"><input type="checkbox" checked={s.settings.autoMaintenance} onChange={(e) => act((st) => { st.settings.autoMaintenance = e.target.checked; })} />Automatic heavy-check planning</label>} />
      <div className="grid g6">
        <Stat label="Average condition" value={pct(sum.avgCond / 100)} />
        <Stat label="Checks due" value={sum.due} tone={sum.due ? 'warn' : undefined} />
        <Stat label="Overdue" value={sum.overdue} tone={sum.overdue ? 'bad' : 'good'} />
        <Stat label="In maintenance" value={sum.inMx} />
        <Stat label="AOG" value={sum.aog} tone={sum.aog ? 'bad' : undefined} />
        <Stat label="Mechanics coverage" value={pct(al.coverage.mechanics ?? 1)} tone={(al.coverage.mechanics ?? 1) < 1 ? 'bad' : 'good'} sub={`${al.staff.mechanics.count} mechanics`} />
      </div>
      {sum.overdue > 0 && <Note tone="bad">Overdue checks multiply failure risk; aircraft more than 8% past a heavy-check limit are grounded by the regulator.</Note>}
      <Panel title="Fleet maintenance status" tight>
        <Table rows={fleet} rowKey={(a) => a.id} onRow={(a) => navigate('fleet', { ac: a.id })}
          cols={[
            { key: 'r', label: 'Aircraft', render: (a) => <span><b className="mono">{a.registration}</b> <span className="dim tiny">{acType(a).model}</span></span> },
            { key: 's', label: 'Status', render: (a) => <Badge tone={a.status === 'aog' ? 'bad' : a.status === 'maintenance' ? 'warn' : 'good'}>{a.status}</Badge> },
            { key: 'u', label: 'Until', render: (a) => (a.maintenance ? fmtDateTime(a.maintenance.until) : '-') },
            { key: 'age', label: 'Age', n: true, render: (a) => `${ageYears(s, a).toFixed(1)}y`, sort: (a) => ageYears(s, a) },
            { key: 'c', label: 'Condition', render: (a) => <div style={{ width: 80 }}><Bar value={a.condition} max={100} tone={a.condition < 60 ? 'bad' : a.condition < 75 ? 'warn' : 'good'} /></div>, sort: (a) => a.condition },
            ...(['A', 'B', 'C', 'D'] as CheckType[]).map((t, i) => ({ key: t, label: `${t}-check`, render: (a: typeof fleet[number]) => { const c = checkStatus(s, a)[i]; return <span className={`mono small ${c.overdue ? 'bad' : c.due ? 'warn' : ''}`}>{Math.round(c.pct * 100)}%</span>; }, sort: (a: typeof fleet[number]) => checkStatus(s, a)[i].pct })),
            { key: 'f', label: 'Fault risk/flight', n: true, render: (a) => pct(failureProbability(s, a), 2), sort: (a) => failureProbability(s, a) },
            { key: 'x', label: '', render: (a) => { const next = checkStatus(s, a).filter((c) => c.due).pop(); if (!next || !a.location || a.status !== 'active' || a.currentFlightId) return null;
              const ok = checkCapable(s, a.location, next.type, al.id).ok;
              return <Btn size="xs" disabled={!ok} title={ok ? '' : 'No facility at current airport'} onClick={() => act((st) => startCheck(st, st.aircraft[a.id], next.type), `${CHECK_LABEL[next.type]} started.`)}>Start {next.type}</Btn>; } },
          ]} />
      </Panel>
      <div className="grid g2">
        <Panel title="Maintenance spend (30 days)"><BarChart data={daily} /></Panel>
        <Panel title="Maintenance bases & hangars">
          <div className="col">
            <p className="small muted">Leasing hangar space lets you perform heavy checks at an airport that lacks MRO facilities, 15% faster and 20% cheaper.</p>
            {bases.length ? bases.map((b) => <div key={b.id} className="row between small"><span className="mono">{b.id}</span><span>Level {b.bases[al.id]} · {fmtM(baseCost(s, b.id, b.bases[al.id]).monthly)}/month</span></div>) : <span className="dim small">No leased bases.</span>}
            <div className="row"><AirportPicker value={base} onChange={setBase} width={200} /><Btn onClick={() => act((st) => leaseMaintenanceBase(st, st.airlines[st.playerId], base), 'Maintenance base leased.')}>Lease base ({fmtM(baseCost(s, base, 1).setup)})</Btn></div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
