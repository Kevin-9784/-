import { useGame, act } from '../store';
import { Panel, PageHead, Badge, Btn, Bar, Stat } from '../components/ui';
import { ACHIEVEMENTS, TIERS, acceptChallenge, metricValue } from '../../sim/progression';
import { fmtDate } from '../../sim/time';
import { fmtM } from '../../sim/finance';

export default function Achievements() {
  const { s } = useGame();
  const got = new Map(s.achievements.map((a) => [a.id, a.unlockedAt]));
  const tier = TIERS[s.progression.tier - 1];
  return (
    <div className="page fade-in">
      <PageHead title="Progression, Achievements & Challenges" sub="Sandbox play has no forced ending. Goals here are optional." />
      <div className="grid g4">
        <Stat label="Tier" value={`${tier.tier}. ${tier.name}`} />
        <Stat label="Progression score" value={s.progression.score} sub="fleet · passengers · revenue · reputation · network · airports" />
        <Stat label="Achievements" value={`${s.achievements.length} / ${ACHIEVEMENTS.length}`} />
        <Stat label="Challenges completed" value={s.challenges.filter((c) => c.status === 'completed').length} />
      </div>
      <Panel title="Tiers & unlocks">
        <div className="grid g3">{TIERS.map((t) => <div key={t.tier} className={`preset ${t.tier === s.progression.tier ? 'on' : ''}`} style={{ opacity: t.tier > s.progression.tier ? 0.6 : 1 }}>
          <b>{t.tier}. {t.name}</b> <span className="tiny dim">{t.min}+ pts</span>{s.progression.milestones[`tier${t.tier}`] && <Badge tone="good">{fmtDate(s.progression.milestones[`tier${t.tier}`])}</Badge>}
          <ul className="small muted" style={{ paddingLeft: 16, margin: '4px 0 0' }}>{t.unlocks.map((u) => <li key={u}>{u}</li>)}</ul></div>)}</div>
      </Panel>
      <Panel title="Challenges & missions" tight>
        <div className="list">{s.challenges.length ? s.challenges.map((c) => {
          const v = metricValue(s, c.metric);
          return (
            <div key={c.id} className="list-item">
              <Badge tone={c.status === 'completed' ? 'good' : c.status === 'failed' ? 'bad' : c.kind === 'crisis' ? 'warn' : 'acc'}>{c.kind === 'crisis' ? 'crisis' : c.status}</Badge>
              <div className="grow"><b className="small">{c.title}</b><div className="tiny muted">{c.description} Deadline {fmtDate(c.endAt)}. Reward: {c.reward.cash ? fmtM(c.reward.cash) : ''} {c.reward.reputation ? `+${c.reward.reputation} rep` : ''}</div>
                {c.status === 'active' && c.kind !== 'crisis' && <div style={{ maxWidth: 300 }}><Bar value={Math.max(0, v - c.startValue)} max={Math.max(1e-9, c.target - c.startValue)} /></div>}</div>
              {c.status === 'offered' && <Btn size="sm" kind="primary" onClick={() => act((st) => acceptChallenge(st, c.id), 'Challenge accepted.')}>Accept</Btn>}
            </div>
          );
        }) : <div className="empty">New challenges are offered weekly. Crisis missions appear during major world events.</div>}</div>
      </Panel>
      <Panel title="Achievements">
        <div className="grid g4">{ACHIEVEMENTS.map((a) => {
          const t = got.get(a.id);
          if (a.hidden && !t) return <div key={a.id} className="preset" style={{ opacity: 0.5 }}><b>??? Hidden achievement</b><div className="tiny dim">Keep playing to discover it.</div></div>;
          return <div key={a.id} className={`preset ${t ? 'on' : ''}`} style={{ opacity: t ? 1 : 0.65 }}><b className="small">{t ? '🏆 ' : ''}{a.name}</b><div className="tiny muted">{a.desc}</div>{t && <div className="tiny good">Unlocked {fmtDate(t)}</div>}</div>;
        })}</div>
      </Panel>
    </div>
  );
}
