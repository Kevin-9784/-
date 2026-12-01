import { useState } from 'react';
import { useGame, act, navigate } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Stat, Money, int, Tabs, Note } from '../components/ui';
import { BarChart } from '../components/charts';
import { acceptContract, assignCharter, charterConflicts, declineContract } from '../../sim/contracts';
import { acType } from '../../sim/perf';
import { fmtM } from '../../sim/finance';
import { fmtDate, fmtDateTime } from '../../sim/time';
import { routeStats } from '../../sim/routes';
import type { Contract } from '../../sim/types';

export default function Cargo() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [tab, setTab] = useState<'contracts' | 'cargo'>('contracts');
  const offered = s.contracts.filter((c) => c.status === 'offered');
  const mine = s.contracts.filter((c) => c.airlineId === s.playerId);
  const last30 = al.finance.daily.slice(-30);
  const cargoRev = last30.reduce((a, d) => a + (d.byCat.cargo ?? 0), 0);
  const charterRev = last30.reduce((a, d) => a + (d.byCat.charter ?? 0) + (d.byCat.contract ?? 0), 0);
  const freighters = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId && acType(a).category === 'freighter');
  return (
    <div className="page fade-in">
      <PageHead title="Cargo & Charter" sub="Belly cargo is carried on every passenger flight; freighters serve dedicated cargo routes. Charter, VIP, sports, government and humanitarian contracts use your idle aircraft." />
      <div className="grid g6">
        <Stat label="Cargo revenue (30d)" value={fmtM(cargoRev)} />
        <Stat label="Cargo carried (30d)" value={`${int(last30.reduce((a, d) => a + d.cargoT, 0))} t`} />
        <Stat label="Charter & contracts (30d)" value={fmtM(charterRev)} />
        <Stat label="Freighters" value={freighters.length} />
        <Stat label="Open offers" value={offered.length} />
        <Stat label="Active contracts" value={mine.filter((c) => c.status === 'accepted').length} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'contracts', label: 'Contracts' }, { id: 'cargo', label: 'Cargo network' }]} />
      {tab === 'contracts' && <>
        <Panel title="Contract offers" tight>
          <Table<Contract> rows={offered} rowKey={(c) => c.id} empty="No offers right now - new contracts appear weekly near your network."
            cols={[
              { key: 'k', label: 'Type', render: (c) => <Badge tone={c.kind === 'cargo' ? 'violet' : c.kind === 'vip' ? 'warn' : 'acc'}>{c.kind}</Badge> },
              { key: 't', label: 'Contract', render: (c) => <span>{c.title}<div className="tiny dim">{c.client}</div></span> },
              { key: 'r', label: 'Route', render: (c) => <span className="mono">{c.from}→{c.to}</span> },
              { key: 'n', label: 'Requirement', render: (c) => (c.kind === 'cargo' ? `${c.cargoT} t/week × ${c.weeks} wk` : `${c.seats} seats${c.cargoT ? ` + ${c.cargoT} t` : ''}`) },
              { key: 'd', label: 'Date', render: (c) => (c.kind === 'cargo' ? 'ongoing' : fmtDateTime(c.date)) },
              { key: 'p', label: 'Payment', n: true, render: (c) => <span>{fmtM(c.payment)}{c.kind === 'cargo' ? '/wk' : ''}</span>, sort: (c) => c.payment },
              { key: 'pen', label: 'Penalty', n: true, render: (c) => fmtM(c.penalty) },
              { key: 'x', label: '', render: (c) => <span className="row"><Btn size="xs" kind="good" onClick={() => act((st) => acceptContract(st, c.id), 'Contract accepted.')}>Accept</Btn><Btn size="xs" kind="ghost" onClick={() => act((st) => declineContract(st, c.id))}>Decline</Btn></span> },
            ]} />
        </Panel>
        <Panel title="Your contracts" tight>
          <Table<Contract> rows={mine} rowKey={(c) => c.id} empty="No accepted contracts."
            cols={[
              { key: 't', label: 'Contract', render: (c) => c.title },
              { key: 's', label: 'Status', render: (c) => <Badge tone={c.status === 'completed' ? 'good' : c.status === 'failed' ? 'bad' : 'acc'}>{c.status}</Badge> },
              { key: 'd', label: 'Due', render: (c) => fmtDate(c.kind === 'cargo' ? c.deadline : c.date) },
              { key: 'p', label: 'Progress', render: (c) => (c.kind === 'cargo' ? `${c.progressT.toFixed(1)} / ${c.cargoT} t this week` : c.assignedAircraft ? `assigned ${s.aircraft[c.assignedAircraft]?.registration ?? ''}` : 'needs aircraft') },
              { key: 'a', label: 'Assign aircraft', render: (c) => c.kind !== 'cargo' && c.status === 'accepted' && !c.assignedAircraft ? <AssignCharter c={c} /> : c.kind === 'cargo' && c.status === 'accepted' ? <span className="small muted">Fly cargo {c.from}→{c.to}</span> : null },
            ]} />
        </Panel>
      </>}
      {tab === 'cargo' && <>
        <Panel title="Cargo revenue (daily)"><BarChart data={last30.map((d) => ({ label: new Date(d.d).toISOString().slice(5, 10), value: d.byCat.cargo ?? 0 }))} /></Panel>
        <Panel title="Routes by cargo" tight>
          <Table rows={Object.values(s.routes).filter((r) => r.airlineId === s.playerId)} rowKey={(r) => r.id} onRow={(r) => navigate('routes', { route: r.id })} initialSort={{ key: 'c', dir: -1 }}
            cols={[{ key: 'r', label: 'Route', render: (r) => <span className="mono">{r.a}⇄{r.b}</span> }, { key: 'k', label: 'Type', render: (r) => <Badge>{r.kind}</Badge> },
              { key: 'c', label: 'Cargo 30d', n: true, render: (r) => `${(r.history.slice(-30).reduce((a, h) => a + h.cargoKg, 0) / 1000).toFixed(1)} t`, sort: (r) => r.history.slice(-30).reduce((a, h) => a + h.cargoKg, 0) },
              { key: 'rate', label: 'Cargo rate', n: true, render: (r) => `${Math.round(r.priceCargo * 100)}%` }, { key: 'p', label: 'Route result 30d', n: true, render: (r) => <Money v={routeStats(r).profit} signed /> }]} empty="No routes." />
        </Panel>
        <Note>To build a cargo division, acquire a freighter (777F, 767-300F, 737-800BCF, ATR 72-600F...) and open routes between major cargo airports (marked C on the map/airport list, e.g. MEM, SDF, ANC, LEJ, CGN, LGG, HKG, PVG). Cargo yields grow with distance.</Note>
      </>}
    </div>
  );
}

function AssignCharter({ c }: { c: Contract }) {
  const { s } = useGame();
  const [id, setId] = useState('');
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId && a.status !== 'delivery');
  const why = id ? charterConflicts(s, s.aircraft[id], c) : null;
  return (
    <span className="row">
      <select value={id} onChange={(e) => setId(e.target.value)}><option value="">aircraft…</option>{fleet.map((a) => <option key={a.id} value={a.id}>{a.registration} {acType(a).model} ({a.cabin.y + a.cabin.j + a.cabin.f} seats)</option>)}</select>
      <Btn size="xs" disabled={!id || !!why} title={why ?? ''} onClick={() => act((st) => assignCharter(st, c.id, id), 'Charter scheduled.')}>Assign</Btn>
      {why && <span className="tiny bad">{why}</span>}
    </span>
  );
}
