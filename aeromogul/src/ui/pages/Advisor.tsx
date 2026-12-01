import { useEffect, useState } from 'react';
import { useGame, act, uiState, toast } from '../store';
import { Panel, PageHead, Badge, Btn, KV, Seg, Field, Note, pct, Tabs } from '../components/ui';
import { approveRec, dismissRec, runAdvisor, DEPT_LABEL } from '../../sim/advisor';
import { fmtDate } from '../../sim/time';
import type { AdvisorDept, AdvisorRec } from '../../sim/types';

export default function Advisor() {
  const { s } = useGame();
  const p = uiState().params;
  const [dept, setDept] = useState<AdvisorDept | 'all'>('all');
  const [tab, setTab] = useState<'recs' | 'log' | 'persona'>('recs');
  const [open, setOpen] = useState<string | null>(p.rec ?? s.advisor.recs[0]?.id ?? null);
  useEffect(() => { if (s.time - s.advisor.lastRun > 6 * 3600000) act((st) => runAdvisor(st, false)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const recs = s.advisor.recs.filter((r) => dept === 'all' || r.dept === dept);
  const name = s.settings.advisor.name;
  return (
    <div className="page fade-in">
      <PageHead title={`AI Management Advisor - ${name}`} sub="A built-in, data-driven recommendation engine. It analyses your live simulation data, never invents numbers, and only acts after your approval. No external AI service is used."
        right={<Btn onClick={() => { act((st) => runAdvisor(st, true)); toast('Advisor analysis refreshed.', 'success'); }}>Run full analysis</Btn>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'recs', label: `Recommendations (${s.advisor.recs.length})` }, { id: 'log', label: `Decision log (${s.advisor.log.length})` }, { id: 'persona', label: 'Advisor personality' }]} />
      {tab === 'recs' && <>
        <div className="row wrap"><Seg value={dept} onChange={setDept} options={[{ id: 'all', label: 'All' }, ...(Object.keys(DEPT_LABEL) as AdvisorDept[]).map((d) => ({ id: d, label: `${DEPT_LABEL[d]} (${s.advisor.recs.filter((r) => r.dept === d).length})` }))]} /></div>
        {!recs.length && <Note>No recommendations in this area right now. The advisor re-analyses every few days and when you run a full analysis.</Note>}
        <div className="col">{recs.map((r) => <RecCard key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />)}</div>
      </>}
      {tab === 'log' && <Panel title="Past recommendations & outcomes" tight>
        <div className="list">{s.advisor.log.length ? s.advisor.log.map((l) => (
          <div key={l.id + l.status} className="list-item"><Badge tone={l.status === 'approved' ? 'good' : l.status === 'failed' ? 'bad' : undefined}>{l.status}</Badge>
            <div className="grow"><div className="small">{l.title}</div><div className="tiny muted">{fmtDate(l.createdAt)} · {DEPT_LABEL[l.dept]}{l.result ? ` · ${l.result}` : ''}</div></div></div>
        )) : <div className="empty">No decisions yet.</div>}</div>
      </Panel>}
      {tab === 'persona' && <Persona />}
    </div>
  );
}

function RecCard({ r, open, onToggle }: { r: AdvisorRec; open: boolean; onToggle: () => void }) {
  return (
    <div className="panel">
      <div className="panel-h" style={{ cursor: 'pointer' }} onClick={onToggle}>
        <div className="row"><Badge tone="acc">{DEPT_LABEL[r.dept]}</Badge><b>{r.title}</b></div>
        <div className="row"><span className="small good">{r.benefit}</span><Badge>confidence {pct(r.confidence)}</Badge><span className="dim">{open ? '▾' : '▸'}</span></div>
      </div>
      {open && <div className="panel-b">
        <div className="grid g3">
          <div className="col">
            <div>{r.recommendation}</div>
            <h3>Reasoning</h3><ul className="small" style={{ paddingLeft: 16, margin: 0 }}>{r.reasoning.map((x) => <li key={x}>{x}</li>)}</ul>
            <h3>Preview</h3><div className="small">{r.preview}</div>
          </div>
          <div className="col"><h3>Data</h3>{r.data.length ? <KV items={r.data.map((d) => [d.label, d.value])} /> : <span className="dim small">-</span>}
            <KV items={[['Expected benefit', r.benefit], ['Expected cost', r.cost], ['Time horizon', r.horizon]]} /></div>
          <div className="col"><h3>Risks</h3><ul className="small" style={{ paddingLeft: 16, margin: 0 }}>{r.risks.map((x) => <li key={x}>{x}</li>)}</ul>
            {r.assumptions.length > 0 && <><h3>Assumptions</h3><ul className="tiny muted" style={{ paddingLeft: 16, margin: 0 }}>{r.assumptions.map((x) => <li key={x}>{x}</li>)}</ul></>}</div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {r.action ? <Btn kind="primary" onClick={() => { const err = act((st) => approveRec(st, r.id)); if (!err) toast('Approved and executed.', 'success'); }}>Approve & execute</Btn> : <span className="small muted">Manual action required - follow the guidance above.</span>}
          <Btn onClick={() => act((st) => dismissRec(st, r.id, 'rejected'))}>Reject</Btn>
          <Btn kind="ghost" onClick={() => act((st) => dismissRec(st, r.id, 'ignored'))}>Ignore</Btn>
        </div>
      </div>}
    </div>
  );
}

function Persona() {
  const { s } = useGame();
  const a = s.settings.advisor;
  const set = (k: string, v: unknown) => act((st) => { (st.settings.advisor as unknown as Record<string, unknown>)[k] = v; });
  return (
    <Panel title="Personality">
      <div className="grid g2">
        <div className="col">
          <Field label="Name"><input value={a.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label={`Formality ${pct(a.formality)}`}><input type="range" min={0} max={1} step={0.05} value={a.formality} onChange={(e) => set('formality', +e.target.value)} /></Field>
          <Field label={`Conciseness ${pct(a.conciseness)}`}><input type="range" min={0} max={1} step={0.05} value={a.conciseness} onChange={(e) => set('conciseness', +e.target.value)} /></Field>
          <Field label="Tone"><Seg value={a.tone} onChange={(v) => set('tone', v)} options={(['neutral', 'optimistic', 'cautious', 'blunt'] as const).map((x) => ({ id: x, label: x }))} /></Field>
          <Field label="Detail level"><Seg value={a.detail} onChange={(v) => set('detail', v)} options={(['summary', 'standard', 'full'] as const).map((x) => ({ id: x, label: x }))} /></Field>
        </div>
        <Note>Personality changes wording and the amount of reasoning shown. The underlying analysis and numbers are identical. Changes apply at the next analysis run.</Note>
      </div>
    </Panel>
  );
}
