import { useState } from 'react';
import { useGame, act } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Stat, Bar, pct, int, NumInput, Field, Note } from '../components/ui';
import { requirements, hire, fire, trainPilots, setSalary, salaryOf, GROUP_LABEL, RECRUIT_COST, RECRUIT_DAYS, available, headcount, monthlyPayroll, execCandidates, hireExecutive, promoteExecutive, EXEC_ROLES, pilotPool } from '../../sim/crew';
import { fmtM } from '../../sim/finance';
import { fmtDate } from '../../sim/time';
import type { StaffGroup, StaffPool } from '../../sim/types';

interface Row { key: string; label: string; group: StaffGroup; pool: StaffPool; need: number }

export default function Crew() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const req = requirements(s, al);
  const [amt, setAmt] = useState<Record<string, number>>({});
  const [train, setTrain] = useState({ from: Object.keys(al.staff.pilots)[0] ?? '', to: Object.keys(req.pilots)[0] ?? '', n: 4 });
  const rows: Row[] = [
    ...Object.entries(al.staff.pilots).map(([fam, p]) => ({ key: 'pilots:' + fam, label: `Pilots - ${fam} rating`, group: 'pilots' as StaffGroup, pool: p, need: req.pilots[fam] ?? 0 })),
    ...Object.entries(req.pilots).filter(([fam]) => !al.staff.pilots[fam]).map(([fam, n]) => ({ key: 'pilots:' + fam, label: `Pilots - ${fam} rating`, group: 'pilots' as StaffGroup, pool: pilotPool(al, fam), need: n })),
    ...(['cabin', 'mechanics', 'ground', 'admin', 'airport', 'research'] as const).map((g) => ({ key: g, label: GROUP_LABEL[g], group: g, pool: al.staff[g], need: req[g] })),
  ];
  const [role, setRole] = useState(EXEC_ROLES[1].role);
  return (
    <div className="page fade-in">
      <PageHead title="Crew & Staff" sub="Requirements are derived from your timetables: block hours, augmented long-haul crews, duty limits and reserves."
        right={<label className="check"><input type="checkbox" checked={s.settings.autoHR} onChange={(e) => act((st) => { st.settings.autoHR = e.target.checked; })} />Automatic hiring (keeps staff at 105% of requirement)</label>} />
      <div className="grid g6">
        <Stat label="Headcount" value={int(headcount(al))} />
        <Stat label="Monthly payroll" value={fmtM(monthlyPayroll(al))} />
        <Stat label="Weekly block hours" value={int(req.blockHoursWeek)} />
        <Stat label="Cabin morale" value={pct(al.staff.cabin.morale / 100)} tone={al.staff.cabin.morale < 50 ? 'bad' : undefined} />
        <Stat label="Next negotiation" value={fmtDate(al.staff.nextNegotiation)} />
        <Stat label="Strike" value={al.staff.strikeUntil > s.time ? `until ${fmtDate(al.staff.strikeUntil)}` : 'None'} tone={al.staff.strikeUntil > s.time ? 'bad' : 'good'} />
      </div>
      {rows.some((r) => available(r.pool) < r.need) && <Note tone="warn">Shortages cause crew-related cancellations and rising fatigue; recruitment takes {RECRUIT_DAYS.pilots} days for pilots.</Note>}
      <Panel title="Workforce" tight>
        <Table rows={rows} rowKey={(r) => r.key}
          cols={[
            { key: 'l', label: 'Group', render: (r) => <b>{r.label}</b> },
            { key: 'c', label: 'Staff', n: true, render: (r) => int(r.pool.count) },
            { key: 'n', label: 'Required', n: true, render: (r) => int(r.need) },
            { key: 'cov', label: 'Coverage', render: (r) => { const c = r.need ? available(r.pool) / r.need : 1; return <span className={c < 1 ? 'bad' : 'good'}>{pct(Math.min(9.99, c))}</span>; } },
            { key: 'h', label: 'Joining', n: true, render: (r) => r.pool.hiring.reduce((a, h) => a + h.count, 0) || '-' },
            { key: 'm', label: 'Morale', render: (r) => <div style={{ width: 70 }}><Bar value={r.pool.morale} max={100} tone={r.pool.morale < 45 ? 'bad' : r.pool.morale < 60 ? 'warn' : 'good'} /></div> },
            { key: 'f', label: 'Fatigue', n: true, render: (r) => <span className={r.pool.fatigue > 60 ? 'bad' : ''}>{Math.round(r.pool.fatigue)}</span> },
            { key: 'e', label: 'Experience', n: true, render: (r) => Math.round(r.pool.experience) },
            { key: 's', label: 'Salary / month', n: true, render: (r) => <span>{fmtM(salaryOf(al, r.group, r.pool.salaryMult))} <span className="dim tiny">{pct(r.pool.salaryMult)}</span></span> },
            { key: 'sal', label: 'Pay level', render: (r) => <span className="row"><Btn size="xs" onClick={() => act(() => setSalary(al, r.key, r.pool.salaryMult - 0.05))}>−5%</Btn><Btn size="xs" onClick={() => act(() => setSalary(al, r.key, r.pool.salaryMult + 0.05))}>+5%</Btn></span> },
            { key: 'a', label: 'Hire / lay off', render: (r) => <span className="row"><NumInput value={amt[r.key] ?? Math.max(1, Math.ceil(r.need - r.pool.count))} min={1} max={500} width={64} onChange={(v) => setAmt({ ...amt, [r.key]: v })} />
              <Btn size="xs" kind="good" title={`${fmtM(RECRUIT_COST[r.group])} each, arrive in ${RECRUIT_DAYS[r.group]} days`} onClick={() => act((st) => hire(st, st.airlines[st.playerId], r.key, amt[r.key] ?? Math.max(1, Math.ceil(r.need - r.pool.count))), 'Recruitment started.')}>Hire</Btn>
              <Btn size="xs" kind="danger" title="Severance = 3 months salary; morale falls" onClick={() => act((st) => fire(st, st.airlines[st.playerId], r.key, amt[r.key] ?? 1), 'Staff laid off.')}>Lay off</Btn></span> },
          ]} />
      </Panel>
      <div className="grid g2">
        <Panel title="Pilot type-rating conversion">
          <div className="row wrap">
            <Field label="From rating"><select value={train.from} onChange={(e) => setTrain({ ...train, from: e.target.value })}>{Object.keys(al.staff.pilots).map((f) => <option key={f}>{f}</option>)}</select></Field>
            <Field label="To rating"><select value={train.to} onChange={(e) => setTrain({ ...train, to: e.target.value })}>{[...new Set([...Object.keys(req.pilots), ...Object.keys(al.staff.pilots)])].map((f) => <option key={f}>{f}</option>)}</select></Field>
            <Field label="Pilots"><NumInput value={train.n} min={1} max={200} width={70} onChange={(v) => setTrain({ ...train, n: v })} /></Field>
            <Btn onClick={() => act((st) => trainPilots(st, st.airlines[st.playerId], train.from, train.to, train.n), 'Training started (45 days).')}>Start training ($35K each)</Btn>
          </div>
          <div className="small muted" style={{ marginTop: 8 }}>{Object.values(al.staff.pilots).flatMap((p) => p.training.map((t, i) => <div key={p.family + i}>{t.count} {p.family} pilots converting to {(t as { to?: string }).to} until {fmtDate(t.until)}</div>))}</div>
        </Panel>
        <Panel title="Executive team" tight>
          <Table rows={al.staff.execs} rowKey={(e) => e.id} empty="No executives."
            cols={[{ key: 'r', label: 'Role', render: (e) => <Badge tone="acc">{e.role}</Badge> }, { key: 'n', label: 'Name', render: (e) => e.name }, { key: 's', label: 'Skill', n: true, render: (e) => e.skill }, { key: 'l', label: 'Level', n: true, render: (e) => e.level },
              { key: 'sal', label: 'Salary', n: true, render: (e) => fmtM(e.salary) }, { key: 'p', label: '', render: (e) => <Btn size="xs" onClick={() => act((st) => promoteExecutive(st, st.airlines[st.playerId], e.id), 'Promoted.')}>Promote</Btn> }]} />
          <div className="panel-b">
            <div className="row wrap"><select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>{EXEC_ROLES.map((r) => <option key={r.role} value={r.role}>{r.title}</option>)}</select><span className="small muted">{EXEC_ROLES.find((r) => r.role === role)?.effect}</span></div>
            <div className="col" style={{ marginTop: 8 }}>{execCandidates(s, role).map((c) => <div key={c.name} className="row between small"><span>{c.name} · skill {c.skill} · {fmtM(c.salary)}/month</span><Btn size="xs" onClick={() => act((st) => hireExecutive(st, st.airlines[st.playerId], c), `${c.name} hired as ${role}.`)}>Hire</Btn></div>)}</div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
