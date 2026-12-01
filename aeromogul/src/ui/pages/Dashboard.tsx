import { useState } from 'react';
import { useGame, navigate, act } from '../store';
import { Panel, Stat, Btn, Badge, Money, pct, int, PageHead, Note, Bar, Table } from '../components/ui';
import { LineChart, SERIES } from '../components/charts';
import { StatusBadge } from '../components/details';
import { incomeStatement, sumCategories, fmtM, totalDebt, borrowingCapacity } from '../../sim/finance';
import { maintenanceSummary } from '../../sim/maintenance';
import { resolveDecision } from '../../sim/events';
import { TIERS } from '../../sim/progression';
import { fmtDateTime, fmtDate } from '../../sim/time';
import { DEPT_LABEL } from '../../sim/advisor';
import { openLink } from '../App';

const PANELS = ['kpis', 'decisions', 'alerts', 'finance', 'advisor', 'flights', 'news', 'events', 'progress'] as const;
type PanelId = typeof PANELS[number];
function loadPrefs(): Record<PanelId, boolean> {
  try { const v = JSON.parse(localStorage.getItem('am:dash') ?? 'null'); if (v) return v; } catch { /* ignore */ }
  return Object.fromEntries(PANELS.map((p) => [p, true])) as Record<PanelId, boolean>;
}

export default function Dashboard() {
  const { s } = useGame();
  const [prefs, setPrefs] = useState(loadPrefs);
  const [custom, setCustom] = useState(false);
  const al = s.airlines[s.playerId];
  const inc = incomeStatement(sumCategories(al, 30));
  const last30 = al.finance.daily.slice(-30);
  const pax30 = last30.reduce((a, d) => a + d.pax, 0), seats30 = last30.reduce((a, d) => a + d.seats, 0);
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId);
  const active = fleet.filter((a) => a.schedule.length && a.status !== 'delivery').length;
  const flying = Object.values(s.flights).filter((f) => f.airlineId === s.playerId && f.actDep && !f.actArr);
  const mx = maintenanceSummary(s, s.playerId);
  const routes = Object.values(s.routes).filter((r) => r.airlineId === s.playerId);
  const decisions = s.decisions.filter((d) => !d.resolved);
  const tier = TIERS[s.progression.tier - 1]; const next = TIERS[s.progression.tier];
  const alerts: { tone: 'bad' | 'warn'; text: string; go: () => void }[] = [];
  if (al.cash < 0) alerts.push({ tone: 'bad', text: `Overdraft: ${fmtM(al.cash)} for ${al.finance.negativeDays} day(s). Bankruptcy after 45 days.`, go: () => navigate('finance') });
  else if (inc.opex > 0 && al.cash < inc.opex / 30 * 21) alerts.push({ tone: 'warn', text: `Cash covers only ~${Math.round(al.cash / (inc.opex / 30))} days of costs.`, go: () => navigate('finance') });
  if (mx.overdue) alerts.push({ tone: 'bad', text: `${mx.overdue} aircraft overdue for maintenance checks.`, go: () => navigate('maintenance') });
  if (mx.aog) alerts.push({ tone: 'bad', text: `${mx.aog} aircraft on ground (AOG).`, go: () => navigate('maintenance') });
  for (const [k, v] of Object.entries(al.coverage)) if (v < 0.97) alerts.push({ tone: v < 0.85 ? 'bad' : 'warn', text: `Staff shortage: ${k.replace('pilots:', 'pilots ')} at ${pct(v)} of requirement.`, go: () => navigate('crew') });
  const idle = fleet.filter((a) => !a.schedule.length && a.status === 'active');
  if (idle.length) alerts.push({ tone: 'warn', text: `${idle.length} aircraft idle with no schedule (${idle.map((a) => a.registration).join(', ')}).`, go: () => navigate('timetable', { ac: idle[0].id }) });
  if (!routes.length) alerts.push({ tone: 'warn', text: 'You have no routes yet. Open the route planner to create your first route.', go: () => navigate('routes', { plan: '1' }) });
  const series = [
    { name: 'Revenue', points: al.finance.daily.slice(-90).map((d) => ({ x: d.d, y: d.revenue })) },
    { name: 'Expenses', points: al.finance.daily.slice(-90).map((d) => ({ x: d.d, y: d.expenses })) },
  ];
  const show = (p: PanelId) => prefs[p] !== false;
  return (
    <div className="page fade-in">
      <PageHead title="Dashboard" sub={`${al.name} · ${fmtDateTime(s.time)} · ${tier.name}`} right={<>
        <Btn size="sm" onClick={() => navigate('map')}>World map</Btn><Btn size="sm" kind="primary" onClick={() => navigate('routes', { plan: '1' })}>Plan route</Btn>
        <Btn size="sm" kind="ghost" onClick={() => setCustom(!custom)}>Customize</Btn></>} />
      {custom && <Panel title="Dashboard panels"><div className="row wrap">{PANELS.map((p) => <label key={p} className="check"><input type="checkbox" checked={prefs[p] !== false} onChange={(e) => { const n = { ...prefs, [p]: e.target.checked }; setPrefs(n); try { localStorage.setItem('am:dash', JSON.stringify(n)); } catch { /* ignore */ } }} />{p}</label>)}</div></Panel>}
      {show('kpis') && <div className="grid g6">
        <Stat label="Cash" value={fmtM(al.cash)} tone={al.cash < 0 ? 'bad' : undefined} sub={`Credit ${al.finance.creditRating} · can borrow ${fmtM(borrowingCapacity(s, al))}`} />
        <Stat label="Revenue (30d)" value={fmtM(inc.revenue)} sub={`EBITDA ${fmtM(inc.ebitda)}`} />
        <Stat label="Net profit (30d)" value={fmtM(inc.net)} tone={inc.net >= 0 ? 'good' : 'bad'} sub={`Margin ${inc.revenue ? pct(inc.net / inc.revenue) : '-'}`} />
        <Stat label="Debt" value={fmtM(totalDebt(al))} sub={`${al.loans.length} loan(s)`} />
        <Stat label="Passengers (30d)" value={int(pax30)} sub={`Load factor ${seats30 ? pct(pax30 / seats30) : '-'}`} />
        <Stat label="Reputation" value={al.reputation.overall.toFixed(1)} sub={`Punctuality ${pct(al.reputation.punctuality / 100)}`} tone={al.reputation.overall > 65 ? 'good' : al.reputation.overall < 45 ? 'bad' : undefined} />
        <Stat label="Fleet" value={fleet.length} sub={`${active} scheduled · ${mx.inMx} in maintenance`} />
        <Stat label="Airborne now" value={flying.length} sub={`${Object.values(s.flights).filter((f) => f.airlineId === s.playerId).length} flights in next 36h`} />
        <Stat label="Routes" value={routes.length} sub={`${al.hubs.length} hub(s)`} />
        <Stat label="Avg. condition" value={pct(mx.avgCond / 100)} sub={`${mx.due} due · ${mx.overdue} overdue`} tone={mx.overdue ? 'bad' : undefined} />
        <Stat label="Fuel" value={`$${Math.round(s.world.fuel.price)}/t`} sub={`Trend ${s.world.fuel.trend > 0 ? '▲' : '▼'} · economy ${s.world.economy.global.toFixed(2)}`} />
        <Stat label="Total flights" value={int(al.stats.flightsTotal)} sub={`${int(al.stats.paxTotal)} passengers all-time`} />
      </div>}
      {show('decisions') && decisions.length > 0 && <Panel title={<span className="warn">Decisions required</span>}>
        <div className="col">{decisions.map((d) => (
          <div key={d.id} className="col" style={{ gap: 6 }}>
            <b>{d.title}</b><span className="small muted">{d.body} Default option applies after {fmtDate(d.deadline)}.</span>
            <div className="row wrap">{d.options.map((o) => <Btn key={o.id} size="sm" title={o.detail} onClick={() => act((st) => resolveDecision(st, d.id, o.id), `Decision: ${o.label}`)}>{o.label}</Btn>)}</div>
            <div className="tiny dim">{d.options.map((o) => `${o.label}: ${o.detail}`).join(' · ')}</div>
          </div>
        ))}</div>
      </Panel>}
      <div className="grid g3">
        {show('finance') && <Panel title="Revenue vs expenses (daily)" className="span2" right={<Btn size="sm" kind="ghost" onClick={() => navigate('finance')}>Finance →</Btn>}>
          <LineChart series={series} height={190} />
        </Panel>}
        {show('alerts') && <Panel title="Alerts" tight>
          {!alerts.length ? <div className="empty good">All systems normal.</div> : <div className="list">{alerts.slice(0, 8).map((a, i) => <div key={i} className="list-item click" onClick={a.go}><span className={`dot`} style={{ background: a.tone === 'bad' ? '#f87171' : '#fbbf24', marginTop: 5 }} /><span className="small">{a.text}</span></div>)}</div>}
        </Panel>}
        {show('advisor') && <Panel title={`AI Advisor · ${s.settings.advisor.name}`} right={<Btn size="sm" kind="ghost" onClick={() => navigate('advisor')}>All →</Btn>} tight>
          {!s.advisor.recs.length ? <div className="empty">No recommendations right now.</div> : <div className="list">{s.advisor.recs.slice(0, 4).map((r) => (
            <div key={r.id} className="list-item click" onClick={() => navigate('advisor', { rec: r.id })}><Badge tone="acc">{DEPT_LABEL[r.dept]}</Badge><div className="grow"><div className="small">{r.title}</div><div className="tiny dim">{r.benefit}</div></div></div>
          ))}</div>}
        </Panel>}
        {show('flights') && <Panel title="Live operations" right={<Btn size="sm" kind="ghost" onClick={() => navigate('flights')}>Board →</Btn>} tight>
          <Table rows={Object.values(s.flights).filter((f) => f.airlineId === s.playerId).sort((a, b) => a.estDep - b.estDep).slice(0, 8)} rowKey={(f) => f.id} onRow={(f) => navigate('flights', { flight: f.id })} empty="No flights scheduled."
            cols={[{ key: 'n', label: 'Flight', render: (f) => <b className="mono">{f.flightNo}</b> }, { key: 'r', label: 'Route', render: (f) => <span className="mono">{f.from}→{f.to}</span> }, { key: 't', label: 'Dep (UTC)', render: (f) => <span className="mono">{new Date(f.estDep).toISOString().slice(11, 16)}</span> }, { key: 's', label: 'Status', render: (f) => <StatusBadge f={f} /> }]} />
        </Panel>}
        {show('news') && <Panel title="Recent news" right={<Btn size="sm" kind="ghost" onClick={() => navigate('news')}>All →</Btn>} tight>
          <div className="list">{[...s.news].reverse().slice(0, 7).map((n) => <div key={n.id} className="list-item click" onClick={() => n.link ? openLink(n.link) : navigate('news')}><div className="grow"><div className="small" style={{ fontWeight: n.read ? 400 : 600 }}>{n.title}</div><div className="tiny dim">{fmtDate(n.t)} · {n.cat}</div></div></div>)}</div>
        </Panel>}
        {show('events') && <Panel title="World events" tight>
          {!s.world.events.length ? <div className="empty">Calm skies - no active world events.</div> : <div className="list">{s.world.events.slice(-6).map((e) => <div key={e.id} className="list-item"><Badge tone={e.severity >= 3 ? 'bad' : e.severity >= 2 ? 'warn' : 'acc'}>{e.type.replace('_', ' ')}</Badge><div className="grow"><div className="small">{e.title}</div><div className="tiny dim">until {fmtDate(e.endAt)}</div></div></div>)}</div>}
        </Panel>}
        {show('progress') && <Panel title="Progression" right={<Btn size="sm" kind="ghost" onClick={() => navigate('achievements')}>Details →</Btn>}>
          <div className="col"><div className="row between"><b>Tier {tier.tier}: {tier.name}</b><span className="mono">{s.progression.score} pts</span></div>
            {next ? <><Bar value={s.progression.score - tier.min} max={next.min - tier.min} /><span className="tiny dim">Next: {next.name} at {next.min} pts - unlocks {next.unlocks.join(', ')}</span></> : <span className="good small">Maximum tier reached.</span>}
            <span className="tiny muted">{s.achievements.length} achievements unlocked</span></div>
        </Panel>}
      </div>
      {inc.revenue === 0 && routes.length === 0 && <Note>Getting started: 1) open <a onClick={() => navigate('routes', { plan: '1' })}>Routes → Plan route</a> and evaluate destinations from your hub, 2) create the route with one of your aircraft (the planner builds the timetable), 3) unpause the simulation (Space) and watch your flights on the <a onClick={() => navigate('map')}>World Map</a>.</Note>}
    </div>
  );
}
export { Money };
