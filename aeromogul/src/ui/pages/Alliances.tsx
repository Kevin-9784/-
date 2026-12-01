import { useState } from 'react';
import { useGame, act } from '../store';
import { Panel, PageHead, Badge, Btn, KV, Field, Note, pct } from '../components/ui';
import { AirlineLogo } from '../components/brand';
import { allianceEligibility, joinAlliance, leaveAlliance, createAlliance, inviteToAlliance, fleetSize } from '../../sim/alliances';
import { fmtM } from '../../sim/finance';

export default function Alliances() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [name, setName] = useState('Horizon Alliance');
  const [color, setColor] = useState('#facc15');
  const mine = s.alliances.find((a) => a.id === al.allianceId);
  return (
    <div className="page fade-in">
      <PageHead title="Alliances & Partnerships" sub="Alliance members feed each other connecting passengers, share loyalty benefits and gain a small appeal bonus. Codeshares are negotiated with individual airlines on the Competitors page." />
      {mine && <Note tone="good">You are a member of {mine.name}. Membership fee {fmtM(mine.annualFeeM * 1e6)}/year. Partner connecting passengers this period: ~{Math.round(al.partnerPax)}/day (commission $6 each).</Note>}
      <div className="grid g3">
        {s.alliances.map((a) => {
          const el = allianceEligibility(s, al, a.id);
          return (
            <Panel key={a.id} title={<span className="row"><i className="dot" style={{ background: a.color }} />{a.name}</span>} right={a.id === al.allianceId ? <Badge tone="good">member</Badge> : null}>
              <KV items={[['Members', a.members.length], ['Alliance reputation', a.reputation.toFixed(0)], ['Min. reputation', a.minReputation], ['Min. fleet', a.minFleet], ['Annual fee', fmtM(a.annualFeeM * 1e6)], ['Founder', a.founderId ? s.airlines[a.founderId]?.name : 'Founding members']]} />
              <div className="col" style={{ marginTop: 8 }}>{a.members.map((m) => s.airlines[m] && <div key={m} className="row small"><AirlineLogo al={s.airlines[m]} size={18} />{s.airlines[m].name} <span className="dim">({fleetSize(s, m)} aircraft)</span></div>)}</div>
              <div className="row" style={{ marginTop: 10 }}>
                {a.id === al.allianceId ? <Btn size="sm" kind="danger" onClick={() => act((st) => leaveAlliance(st, st.airlines[st.playerId]), 'Left alliance.')}>Leave</Btn>
                  : <Btn size="sm" disabled={!el.ok} title={el.reasons.join(' ')} onClick={() => act((st) => joinAlliance(st, st.airlines[st.playerId], a.id), `Welcome to ${a.name}!`)}>Apply ({pct(el.chance)} approval)</Btn>}
              </div>
              {!el.ok && a.id !== al.allianceId && <div className="tiny warn" style={{ marginTop: 6 }}>{el.reasons.join(' ')}</div>}
              {a.founderId === s.playerId && <div className="col" style={{ marginTop: 10 }}><h3>Invite airline</h3>
                {Object.values(s.airlines).filter((x) => !x.isPlayer && !x.bankrupt && !x.allianceId).map((x) => <div key={x.id} className="row between small">{x.name}<Btn size="xs" onClick={() => act((st) => inviteToAlliance(st, st.airlines[st.playerId], x.id), `${x.name} joined.`)}>Invite</Btn></div>)}</div>}
            </Panel>
          );
        })}
        {!al.allianceId && <Panel title="Found your own alliance">
          <div className="col"><Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Colour"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></Field>
            <Btn kind="primary" onClick={() => act((st) => createAlliance(st, st.airlines[st.playerId], name, color), 'Alliance founded.')}>Found alliance ($5M)</Btn>
            <span className="tiny dim">Unlocks at progression tier 4.</span></div>
        </Panel>}
      </div>
      <Panel title="Codeshare partners">{al.codeshares.length ? al.codeshares.map((c) => <Badge key={c}>{s.airlines[c]?.name}</Badge>) : <span className="muted small">No codeshares. Propose them from the Competitors page.</span>}</Panel>
    </div>
  );
}
