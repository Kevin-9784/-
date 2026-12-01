import { useGame, act, navigate } from '../store';
import { Panel, PageHead, Badge, Btn, Stat, Bar, Note } from '../components/ui';
import { TECHS, techAvailable, maxConcurrentResearch, researchSpeedFactor, TECH_BY_ID } from '../../sim/research';
import { startResearch, cancelResearch } from '../../sim/researchActions';
import { fmtM } from '../../sim/finance';
import { fmtDate } from '../../sim/time';

export default function Research() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const cats = [...new Set(TECHS.map((t) => t.category))];
  const speed = researchSpeedFactor(s);
  const fmtEff = (k: string, v: number) => (['satisfaction', 'safety'].includes(k) ? `+${v} ${k}` : `${k} ${k === 'demand' || k === 'pricing' || k === 'cargo' || k === 'marketing' || k === 'ancillary' || k === 'connect' || k === 'range' || k === 'airportRev' || k === 'researchSpeed' || k === 'reliability' ? '+' : '-'}${(v * 100).toFixed(1)}%`);
  return (
    <div className="page fade-in">
      <PageHead title="Research & Technology" sub="Research consumes funding daily while active and needs R&D specialists (hire them on the Crew page)." right={<Btn onClick={() => navigate('crew')}>Hire R&D staff</Btn>} />
      <div className="grid g4">
        <Stat label="R&D specialists" value={al.staff.research.count} tone={al.staff.research.count < 5 ? 'warn' : undefined} sub="5 needed to start" />
        <Stat label="Concurrent projects" value={`${s.research.active.length} / ${maxConcurrentResearch(s)}`} sub="+1 slot per 25 specialists" />
        <Stat label="Research speed" value={`${(speed * 100).toFixed(0)}%`} />
        <Stat label="Completed" value={`${Object.keys(s.research.completed).length} / ${TECHS.length}`} />
      </div>
      {al.staff.research.count < 5 && <Note tone="warn">You need at least 5 R&D specialists to run research projects.</Note>}
      {s.research.active.length > 0 && <Panel title="Active projects">
        <div className="col">{s.research.active.map((a) => { const t = TECH_BY_ID[a.id]; return (
          <div key={a.id} className="col" style={{ gap: 3 }}><div className="row between"><b>{t.name}</b><span className="small muted">{fmtM(a.fundingPerDay * speed)}/day · ~{Math.ceil((1 - a.progress) * t.days / Math.max(0.05, speed))} days left <Btn size="xs" kind="danger" onClick={() => act((st) => cancelResearch(st, a.id), 'Project cancelled (spent funding is lost).')}>Cancel</Btn></span></div><Bar value={a.progress} /></div>
        ); })}</div>
      </Panel>}
      <div className="grid g3">
        {cats.map((c) => (
          <Panel key={c} title={c} tight>
            <div className="list">{TECHS.filter((t) => t.category === c).map((t) => {
              const done = s.research.completed[t.id]; const active = s.research.active.some((a) => a.id === t.id); const avail = techAvailable(s, t.id);
              return (
                <div key={t.id} className="list-item" style={{ opacity: done || avail || active ? 1 : 0.55 }}>
                  <div className="grow">
                    <div className="row"><b className="small">{t.name}</b>{done ? <Badge tone="good">done {fmtDate(done)}</Badge> : active ? <Badge tone="acc">researching</Badge> : null}{t.unlock && <Badge tone="violet">unlock</Badge>}</div>
                    <div className="tiny muted">{t.description}</div>
                    <div className="tiny">{Object.entries(t.effects).map(([k, v]) => fmtEff(k, v as number)).join(' · ')}</div>
                    <div className="tiny dim">{fmtM(t.costM * 1e6)} · {t.days} days{t.prereqs.length ? ` · requires ${t.prereqs.map((p) => TECH_BY_ID[p].name).join(', ')}` : ''}{t.minStaff > 5 ? ` · ${t.minStaff} staff` : ''}</div>
                  </div>
                  {!done && !active && <Btn size="xs" disabled={!avail} onClick={() => act((st) => startResearch(st, t.id), `Research started: ${t.name}`)}>Start</Btn>}
                </div>
              );
            })}</div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
