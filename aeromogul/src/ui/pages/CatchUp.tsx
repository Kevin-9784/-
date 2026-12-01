import { useUI } from '../store';
import { Btn, Panel, Stat, Bar, Note } from '../components/ui';
import { fmtM } from '../../sim/finance';
import { fmtDuration, fmtDateTime } from '../../sim/time';

export function CatchUpScreen({ onDone }: { onDone: () => void }) {
  const ui = useUI();
  const c = ui.catchUp;
  if (!c) return null;
  const r = c.report;
  return (
    <div className="menu-screen"><div className="menu-inner" style={{ maxWidth: 900 }}>
      <h1>{r ? 'While you were away…' : 'Catching up with your airline…'}</h1>
      {c.warning && <Note tone="warn">{c.warning}</Note>}
      {!r && <Panel><Bar value={c.progress} /><p className="muted small">Simulating flights, finances and world events for the time you were away.</p></Panel>}
      {!r && !c.progress && c.warning && <Btn kind="primary" onClick={onDone}>Continue</Btn>}
      {r && (
        <>
          <div className="small muted">Real time away: {fmtDuration(r.realElapsedSec / 60)} · simulated: {fmtDuration(r.gameElapsedMin)} ({fmtDateTime(r.startTime)} → {fmtDateTime(r.endTime)}){r.capped ? ' · capped by your offline limit' : ''}</div>
          <div className="grid g4">
            <Stat label="Flights operated" value={r.flightsOperated} />
            <Stat label="Delayed" value={r.flightsDelayed} tone={r.flightsDelayed ? 'warn' : undefined} />
            <Stat label="Cancelled" value={r.flightsCancelled} tone={r.flightsCancelled ? 'bad' : undefined} />
            <Stat label="Net result" value={fmtM(r.net)} tone={r.net >= 0 ? 'good' : 'bad'} sub={`Revenue ${fmtM(r.revenue)} · Expenses ${fmtM(r.expenses)}`} />
          </div>
          <div className="grid g2">
            <Panel title="Important events">{r.events.length ? <ul className="small">{r.events.map((e, i) => <li key={i}>{e}</li>)}</ul> : <span className="muted">No major world events.</span>}</Panel>
            <Panel title="Warnings">{r.warnings.length ? <ul className="small bad">{r.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul> : <span className="good">No financial or operational warnings.</span>}</Panel>
            <Panel title="Maintenance attention">{r.maintenanceDue.length ? <span className="small">{r.maintenanceDue.join(', ')}</span> : <span className="muted">All aircraft within check intervals.</span>}</Panel>
            <Panel title="Opportunities (advisor)">{r.opportunities.length ? <ul className="small">{r.opportunities.map((e, i) => <li key={i}>{e}</li>)}</ul> : <span className="muted">No new recommendations.</span>}</Panel>
          </div>
          <div><Btn kind="primary" onClick={onDone}>Continue to dashboard</Btn></div>
        </>
      )}
    </div></div>
  );
}
