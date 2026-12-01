import { useState } from 'react';
import { useGame, act } from '../store';
import { Panel, PageHead, Btn, Field, NumInput, Note, Table } from '../components/ui';
import { AirportPicker } from '../components/AirportPicker';
import { Sandbox } from '../../sim/sandbox';
import { advance } from '../../sim/engine';
import { AIRCRAFT_LIST } from '../../data/aircraft';
import { acType } from '../../sim/perf';
import { fmtDateTime } from '../../sim/time';
import { fmtM } from '../../sim/finance';

export default function SandboxPage() {
  const { s } = useGame();
  const [money, setMoney] = useState(50e6);
  const [debt, setDebt] = useState(0);
  const [type, setType] = useState('A20N');
  const [apt, setApt] = useState(s.airlines[s.playerId].hubs[0]);
  const [count, setCount] = useState(1);
  const [acId, setAcId] = useState('');
  const [cond, setCond] = useState(100);
  const [comp, setComp] = useState('');
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId);
  const ais = Object.values(s.airlines).filter((a) => !a.isPlayer && !a.bankrupt);
  if (!s.settings.sandboxEnabled) return (
    <div className="page"><PageHead title="Sandbox Editor" /><Note>The sandbox editor lets you change money, aircraft, demand, fuel, events, reputation, time, competitors, airports, research and regulations. It is separate from normal play and every change is logged.</Note>
      <div><Btn kind="primary" onClick={() => act((st) => { st.settings.sandboxEnabled = true; })}>Enable sandbox mode for this game</Btn></div></div>
  );
  return (
    <div className="page fade-in">
      <PageHead title="Sandbox Editor" sub="Changes here bypass normal game rules. They are recorded in the sandbox log." right={<label className="check"><input type="checkbox" checked={s.settings.sandboxLogging} onChange={(e) => act((st) => { st.settings.sandboxLogging = e.target.checked; })} />Log changes</label>} />
      <div className="grid g3">
        <Panel title="Money & debt"><div className="col">
          <Field label="Amount ($)"><NumInput value={money} onChange={setMoney} width={160} step={1e6} /></Field>
          <div className="row"><Btn onClick={() => act((st) => Sandbox.addMoney(st, money), 'Cash added.')}>Add</Btn><Btn onClick={() => act((st) => Sandbox.addMoney(st, -money), 'Cash removed.')}>Remove</Btn></div>
          <Field label="Set total debt ($)"><NumInput value={debt} onChange={setDebt} width={160} step={1e6} /></Field>
          <Btn onClick={() => act((st) => Sandbox.setDebt(st, debt), 'Debt set.')}>Apply debt</Btn>
        </div></Panel>
        <Panel title="Aircraft"><div className="col">
          <Field label="Spawn type"><select value={type} onChange={(e) => setType(e.target.value)}>{AIRCRAFT_LIST.map((t) => <option key={t.id} value={t.id}>{t.model}</option>)}</select></Field>
          <div className="row"><AirportPicker value={apt} onChange={setApt} width={170} /><NumInput value={count} min={1} max={50} onChange={setCount} width={60} /><Btn onClick={() => act((st) => Sandbox.spawnAircraft(st, type, apt, count), 'Aircraft spawned.')}>Spawn</Btn></div>
          <Field label="Aircraft"><select value={acId} onChange={(e) => setAcId(e.target.value)}><option value="">-</option>{fleet.map((a) => <option key={a.id} value={a.id}>{a.registration} {acType(a).model}</option>)}</select></Field>
          <div className="row"><NumInput value={cond} min={0} max={100} onChange={setCond} width={60} /><Btn disabled={!acId} onClick={() => act((st) => Sandbox.setCondition(st, acId, cond), 'Condition set.')}>Set condition</Btn><Btn kind="danger" disabled={!acId} onClick={() => act((st) => Sandbox.removeAircraft(st, acId), 'Removed.')}>Remove</Btn></div>
        </div></Panel>
        <Panel title="World & economy"><div className="col">
          <Field label={`Demand multiplier ${s.settings.demandMult.toFixed(2)}`}><input type="range" min={0.2} max={3} step={0.05} value={s.settings.demandMult} onChange={(e) => act((st) => Sandbox.setDemand(st, +e.target.value))} /></Field>
          <Field label={`Fuel price $${Math.round(s.world.fuel.price)}/t`}><input type="range" min={200} max={3000} step={10} value={s.world.fuel.price} onChange={(e) => act((st) => Sandbox.setFuel(st, +e.target.value))} /></Field>
          <Field label={`Global economy ${s.world.economy.global.toFixed(2)}`}><input type="range" min={0.5} max={1.5} step={0.01} value={s.world.economy.global} onChange={(e) => act((st) => Sandbox.setEconomy(st, +e.target.value))} /></Field>
          <Field label={`Regulation intensity ${s.settings.regulationIntensity.toFixed(1)}`}><input type="range" min={0} max={2} step={0.1} value={s.settings.regulationIntensity} onChange={(e) => act((st) => Sandbox.setRegulation(st, +e.target.value))} /></Field>
          <div className="row wrap">{['fuel_crisis', 'recession', 'pandemic', 'boom'].map((e) => <Btn key={e} size="sm" onClick={() => act((st) => Sandbox.triggerEvent(st, e), `Event: ${e}`)}>Trigger {e.replace('_', ' ')}</Btn>)}</div>
        </div></Panel>
        <Panel title="Airline"><div className="col">
          <div className="row wrap">{[30, 50, 70, 90].map((v) => <Btn key={v} size="sm" onClick={() => act((st) => Sandbox.setReputation(st, v), `Reputation ${v}`)}>Reputation {v}</Btn>)}</div>
          <div className="row wrap">{[1, 2, 3, 4, 5, 6].map((t) => <Btn key={t} size="sm" onClick={() => act((st) => Sandbox.setTier(st, t), `Tier ${t}`)}>Tier {t}</Btn>)}</div>
          <Btn onClick={() => act((st) => Sandbox.unlockResearch(st), 'All research unlocked.')}>Unlock all research</Btn>
        </div></Panel>
        <Panel title="Time & airports"><div className="col">
          <div className="row wrap">{[6, 24, 168, 720].map((h) => <Btn key={h} size="sm" onClick={() => act((st) => Sandbox.skipTime(st, h, advance), `Skipped ${h} h.`)}>Skip {h < 48 ? `${h} h` : `${h / 24} days`}</Btn>)}</div>
          <AirportPicker value={apt} onChange={setApt} width={200} />
          <div className="row wrap"><Btn size="sm" onClick={() => act((st) => Sandbox.closeAirport(st, apt, 24), 'Airport closed for 24 h.')}>Close 24 h</Btn><Btn size="sm" onClick={() => act((st) => Sandbox.setAirportWeather(st, apt, 'storm'), 'Storm set.')}>Storm</Btn><Btn size="sm" onClick={() => act((st) => Sandbox.setAirportWeather(st, apt, 'clear'), 'Weather cleared.')}>Clear weather</Btn></div>
        </div></Panel>
        <Panel title="Competitors"><div className="col">
          <select value={comp} onChange={(e) => setComp(e.target.value)}><option value="">-</option>{ais.map((a) => <option key={a.id} value={a.id}>{a.name} ({fmtM(a.cash)})</option>)}</select>
          <div className="row"><Btn size="sm" disabled={!comp} onClick={() => act((st) => Sandbox.competitorCash(st, comp, 100e6), '+$100M')}>+$100M</Btn><Btn size="sm" disabled={!comp} onClick={() => act((st) => Sandbox.competitorCash(st, comp, -100e6), '-$100M')}>-$100M</Btn></div>
        </div></Panel>
      </div>
      <Panel title="Sandbox log" tight>
        <Table rows={s.sandboxLog} rowKey={(l) => `${l.real}${l.action}`} empty="No sandbox changes yet." cols={[{ key: 't', label: 'Game time', render: (l) => fmtDateTime(l.t) }, { key: 'r', label: 'Real time', render: (l) => new Date(l.real).toLocaleString() }, { key: 'a', label: 'Action', render: (l) => l.action }]} />
      </Panel>
    </div>
  );
}
