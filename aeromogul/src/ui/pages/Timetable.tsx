import { useEffect, useMemo, useState } from 'react';
import { useGame, act, navigate, uiState, toast } from '../store';
import { Panel, Btn, Badge, PageHead, Field, Seg, Note, Table } from '../components/ui';
import { acType, legPerformance, minTurnaround } from '../../sim/perf';
import { applySchedule, autoSchedule, makeLeg, validateSchedule, scheduleHasErrors, sortLegs, utcFromLocal, weeklyBlockHours, flightNumber } from '../../sim/schedule';
import { DAY_NAMES, fmtHM, WEEK_MIN } from '../../sim/time';
import { ap, derived } from '../../sim/world';
import { createRoute } from '../../sim/routes';
import type { Aircraft, ScheduleLeg } from '../../sim/types';
import { SERIES } from '../components/charts';

export default function Timetable() {
  const { s } = useGame();
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId);
  const p = uiState().params;
  const [acId, setAcId] = useState(p.ac && s.aircraft[p.ac] ? p.ac : fleet[0]?.id ?? '');
  useEffect(() => { if (p.ac && s.aircraft[p.ac]) setAcId(p.ac); }, [p.ac]); // eslint-disable-line react-hooks/exhaustive-deps
  const ac = s.aircraft[acId];
  return (
    <div className="page fade-in">
      <PageHead title="Timetable" sub="Weekly aircraft rotations. Times are stored in UTC and shown in local airport time." />
      <Panel title="Fleet utilisation (week, UTC)" tight><FleetGantt fleet={fleet} sel={acId} onSel={setAcId} /></Panel>
      {!ac ? <Note>No aircraft in your fleet. Acquire aircraft in the Aircraft Market.</Note> : <AircraftSchedule key={ac.id} ac={ac} />}
    </div>
  );
}

function legColor(i: number) { return SERIES[i % SERIES.length]; }

function FleetGantt({ fleet, sel, onSel }: { fleet: Aircraft[]; sel: string; onSel: (id: string) => void }) {
  const { s } = useGame();
  const routeIdx = new Map<string, number>(); let n = 0;
  for (const r of Object.values(s.routes)) if (r.airlineId === s.playerId) routeIdx.set(r.id, n++);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr' }}>
      {fleet.map((ac) => (
        <div key={ac.id} style={{ display: 'contents' }}>
          <div className={`small ${ac.id === sel ? 'acc' : ''}`} style={{ padding: '4px 10px', cursor: 'pointer', borderBottom: '1px solid #13203a' }} onClick={() => onSel(ac.id)}>
            <b className="mono">{ac.registration}</b> <span className="dim tiny">{acType(ac).model}</span>
          </div>
          <div className="gantt-row" style={{ cursor: 'pointer', background: ac.id === sel ? 'rgba(56,189,248,.05)' : undefined }} onClick={() => onSel(ac.id)}>
            {[1, 2, 3, 4, 5, 6].map((d) => <div key={d} className="gantt-day" style={{ left: `${(d / 7) * 100}%` }} />)}
            {ac.schedule.map((l) => {
              const blk = legPerformance(s, ac, l.from, l.to).blockMin;
              return <div key={l.id} className="gantt-leg" title={`${l.flightNo} ${l.from}-${l.to}`} style={{ left: `${(l.depWeekMin / WEEK_MIN) * 100}%`, width: `${Math.max(0.15, (blk / WEEK_MIN) * 100)}%`, background: legColor(routeIdx.get(l.routeId ?? '') ?? 0) }} />;
            })}
            {!ac.schedule.length && <span className="tiny dim" style={{ position: 'absolute', left: 8, top: 5 }}>{ac.status === 'delivery' ? 'awaiting delivery' : 'idle - no schedule'}</span>}
          </div>
        </div>
      ))}
      {!fleet.length && <div className="empty" style={{ gridColumn: '1/-1' }}>No aircraft.</div>}
    </div>
  );
}

function AircraftSchedule({ ac }: { ac: Aircraft }) {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [legs, setLegs] = useState<ScheduleLeg[]>(ac.schedule);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setLegs(ac.schedule); setDirty(false); }, [ac.id, ac.schedule]);
  const issues = useMemo(() => validateSchedule(s, ac, legs), [s, ac, legs]);
  const t = acType(ac);
  const routes = Object.values(s.routes).filter((r) => r.airlineId === s.playerId);
  // auto-scheduler state
  const [routeId, setRouteId] = useState(routes.find((r) => ac.schedule.some((l) => l.routeId === r.id))?.id ?? routes[0]?.id ?? '');
  const [rt, setRt] = useState(2); const [first, setFirst] = useState(7 * 60); const [mode, setMode] = useState<'daily' | 'max'>('daily');
  const [days, setDays] = useState([true, true, true, true, true, true, true]);
  const [replace, setReplace] = useState(true);
  const [buffer, setBuffer] = useState(5);
  // manual leg
  const last = sortLegs(legs)[legs.length - 1];
  const [mFrom, setMFrom] = useState(last?.to ?? ac.location ?? al.hubs[0]);
  const [mTo, setMTo] = useState('');
  const [mDay, setMDay] = useState(0); const [mTime, setMTime] = useState(8 * 60);
  const destOptions = [...new Set(routes.flatMap((r) => (r.a === mFrom ? [r.b] : r.b === mFrom ? [r.a] : [])))];
  const update = (l: ScheduleLeg[]) => { setLegs(sortLegs(l)); setDirty(true); };
  const runAuto = () => {
    const r = s.routes[routeId]; if (!r) { toast('Choose a route.', 'error'); return; }
    const gen = autoSchedule(s, ac, r, { roundTripsPerDay: rt, firstDepLocalMin: first, days, mode, extraTurnMin: buffer });
    if (!gen.length) { toast('No feasible flights with these settings (curfews / block times).', 'error'); return; }
    update(replace ? gen : [...legs, ...gen]);
  };
  const addManual = () => {
    if (!mTo) { toast('Choose a destination (only airports on your routes from this origin are listed).', 'error'); return; }
    let r = routes.find((x) => (x.a === mFrom && x.b === mTo) || (x.b === mFrom && x.a === mTo));
    if (!r) { const c = createRoute(s, al, mFrom, mTo); if (typeof c === 'string') { toast(c, 'error'); return; } r = c; }
    const utc = utcFromLocal(mFrom, mDay * 1440 + mTime);
    update([...legs, makeLeg(s, r, mFrom, mTo, utc, flightNumber(s, r, r.a === mFrom), t.category === 'freighter' ? 'cargo' : 'pax')]);
    setMFrom(mTo); setMTo('');
  };
  const save = () => {
    if (scheduleHasErrors(issues)) { toast('Fix the errors before applying the timetable.', 'error'); return; }
    act((st) => applySchedule(st, st.aircraft[ac.id], legs), `Timetable for ${ac.registration} applied (${legs.length} weekly flights).`);
    setDirty(false);
  };
  const turn = minTurnaround(s, t, al.id);
  const errorLegs = new Set(issues.filter((i) => i.severity === 'error' && i.legId).map((i) => i.legId));
  return (
    <>
      <Panel title={<span>{ac.registration} · {t.manufacturer} {t.model} <span className="muted small">at {ac.location ?? 'in flight / delivery'} · min. turnaround {turn} min · {weeklyBlockHours(s, { ...ac, schedule: legs }).toFixed(0)} block h/week</span></span>}
        right={<><Btn size="sm" onClick={() => navigate('fleet', { ac: ac.id })}>Aircraft</Btn><Btn size="sm" disabled={!dirty} onClick={() => { setLegs(ac.schedule); setDirty(false); }}>Revert</Btn><Btn size="sm" kind="danger" onClick={() => update([])}>Clear</Btn><Btn size="sm" kind="primary" disabled={!dirty} onClick={save}>Apply timetable</Btn></>}>
        <DayGantt ac={ac} legs={legs} errorLegs={errorLegs} onRemove={(id) => update(legs.filter((l) => l.id !== id))} />
        <div className="col" style={{ marginTop: 10, gap: 3 }}>
          {issues.map((i, k) => <div key={k} className={`small ${i.severity === 'error' ? 'bad' : i.severity === 'warning' ? 'warn' : 'muted'}`}>{i.severity === 'error' ? '✕' : i.severity === 'warning' ? '⚠' : 'ℹ'} {i.message}</div>)}
          {dirty && <Note tone="warn">Unsaved changes. Applying replaces future (not yet departed) flights of this aircraft.</Note>}
        </div>
      </Panel>
      <div className="grid g2">
        <Panel title="Automatic scheduling assistant">
          {!routes.length ? <Note>Create a route first (Routes → Plan new route).</Note> : <div className="col">
            <Field label="Route"><select value={routeId} onChange={(e) => setRouteId(e.target.value)}>{routes.map((r) => <option key={r.id} value={r.id}>{r.a} ⇄ {r.b} ({r.distanceKm} km)</option>)}</select></Field>
            <div className="row wrap">
              <Field label="Mode"><Seg value={mode} onChange={setMode} options={[{ id: 'daily', label: 'Daily' }, { id: 'max', label: 'Continuous' }]} /></Field>
              <Field label={`Round trips/day: ${rt}`}><input type="range" min={1} max={8} value={rt} onChange={(e) => setRt(+e.target.value)} /></Field>
              <Field label={`First dep. ${fmtHM(first)} local`}><input type="range" min={0} max={1435} step={5} value={first} onChange={(e) => setFirst(+e.target.value)} /></Field>
              <Field label={`Extra turn buffer ${buffer} min`}><input type="range" min={0} max={60} step={5} value={buffer} onChange={(e) => setBuffer(+e.target.value)} /></Field>
            </div>
            {mode === 'daily' && <div className="row wrap">{DAY_NAMES.map((d, i) => <label key={d} className="check small"><input type="checkbox" checked={days[i]} onChange={(e) => setDays(days.map((x, j) => (j === i ? e.target.checked : x)))} />{d}</label>)}</div>}
            <label className="check small"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />Replace existing legs (uncheck to append, e.g. for multi-route rotations)</label>
            <div><Btn onClick={runAuto}>Generate rotation</Btn></div>
          </div>}
        </Panel>
        <Panel title="Add a leg manually (multi-leg rotations)">
          <div className="col">
            <div className="row wrap">
              <Field label="From"><select value={mFrom} onChange={(e) => setMFrom(e.target.value)}>{[...new Set([mFrom, ...routes.flatMap((r) => [r.a, r.b])])].map((id) => <option key={id} value={id}>{id}</option>)}</select></Field>
              <Field label="To"><select value={mTo} onChange={(e) => setMTo(e.target.value)}><option value="">-</option>{destOptions.map((id) => <option key={id} value={id}>{id} {ap(id).city}</option>)}</select></Field>
              <Field label="Day (local)"><select value={mDay} onChange={(e) => setMDay(+e.target.value)}>{DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>
              <Field label={`Departure ${fmtHM(mTime)} local`}><input type="range" min={0} max={1435} step={5} value={mTime} onChange={(e) => setMTime(+e.target.value)} /></Field>
            </div>
            <div className="row"><Btn onClick={addManual}>Add leg</Btn><span className="tiny dim">Destinations listed are airports on your existing routes from {mFrom}. {derived(s, mFrom).curfew ? `${mFrom} has a night curfew.` : ''}</span></div>
          </div>
        </Panel>
      </div>
      <Panel title="Legs" tight>
        <Table rows={sortLegs(legs)} rowKey={(l) => l.id} cols={[
          { key: 'n', label: 'Flight', render: (l) => <b className={`mono ${errorLegs.has(l.id) ? 'bad' : ''}`}>{l.flightNo}</b> },
          { key: 'r', label: 'Route', render: (l) => <span className="mono">{l.from} → {l.to}</span> },
          { key: 'd', label: 'Departs (local)', render: (l) => { const lm = (l.depWeekMin + Math.round(ap(l.from).utc * 60) + WEEK_MIN) % WEEK_MIN; return `${DAY_NAMES[Math.floor(lm / 1440)]} ${fmtHM(lm % 1440)}`; } },
          { key: 'u', label: 'UTC', render: (l) => <span className="mono dim">{DAY_NAMES[Math.floor(l.depWeekMin / 1440)]} {fmtHM(l.depWeekMin % 1440)}</span> },
          { key: 'b', label: 'Block', n: true, render: (l) => `${legPerformance(s, ac, l.from, l.to).blockMin} min` },
          { key: 'k', label: 'Kind', render: (l) => <Badge>{l.kind}</Badge> },
          { key: 'x', label: '', render: (l) => <Btn size="xs" kind="danger" onClick={() => update(legs.filter((x) => x.id !== l.id))}>Remove</Btn> },
        ]} empty="No legs. Use the assistant or add legs manually." />
      </Panel>
    </>
  );
}

function DayGantt({ ac, legs, errorLegs, onRemove }: { ac: Aircraft; legs: ScheduleLeg[]; errorLegs: Set<string | undefined>; onRemove: (id: string) => void }) {
  const { s } = useGame();
  const routeColor = new Map<string, string>(); let i = 0;
  for (const l of legs) if (l.routeId && !routeColor.has(l.routeId)) routeColor.set(l.routeId, legColor(i++));
  const base = ac.location ?? legs[0]?.from ?? s.airlines[s.playerId].hubs[0];
  const curfew = derived(s, base).curfew;
  const off = Math.round(ap(base).utc * 60);
  return (
    <div>
      <div className="row between tiny dim" style={{ paddingLeft: 40 }}>{[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => <span key={h}>{String(h).padStart(2, '0')}Z</span>)}</div>
      {DAY_NAMES.map((d, di) => (
        <div key={d} className="row" style={{ gap: 6 }}>
          <span className="tiny muted" style={{ width: 34 }}>{d}</span>
          <div className="gantt grow" style={{ height: 26 }}>
            <div className="gantt-row" style={{ borderBottom: 0 }}>
              {curfew && [0, 1].map((k) => {
                const startUtc = ((curfew[0] - off) % 1440 + 1440) % 1440; const len = ((curfew[1] - curfew[0]) % 1440 + 1440) % 1440;
                const st = startUtc - k * 1440;
                return <div key={k} className="gantt-curfew" title={`${base} curfew`} style={{ left: `${(Math.max(0, st) / 1440) * 100}%`, width: `${((Math.min(1440, st + len) - Math.max(0, st)) / 1440) * 100}%` }} />;
              })}
              {legs.map((l) => {
                const blk = legPerformance(s, ac, l.from, l.to).blockMin;
                const segs: [number, number][] = [];
                for (const w of [0, WEEK_MIN]) { const a = l.depWeekMin - di * 1440 - w, b = a + blk; if (b > 0 && a < 1440) segs.push([Math.max(0, a), Math.min(1440, b)]); }
                return segs.map(([a, b], k) => <div key={l.id + k} className={`gantt-leg ${errorLegs.has(l.id) ? 'err' : ''}`} onDoubleClick={() => onRemove(l.id)}
                  title={`${l.flightNo} ${l.from}-${l.to} · ${blk} min (double-click to remove)`} style={{ left: `${(a / 1440) * 100}%`, width: `${((b - a) / 1440) * 100}%`, background: routeColor.get(l.routeId ?? '') ?? '#94a3b8' }}>{l.from}-{l.to}</div>);
              })}
            </div>
          </div>
        </div>
      ))}
      <div className="tiny dim" style={{ marginTop: 4 }}>Hatched = night curfew at {base}. Bars are coloured by route.</div>
    </div>
  );
}
