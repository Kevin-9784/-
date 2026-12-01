import { useState } from 'react';
import { useGame, act } from '../store';
import { Panel, PageHead, Table, Badge, Btn, KV, Field, Note, Stat, NumInput, Bar } from '../components/ui';
import { AirportPicker } from '../components/AirportPicker';
import { addHub, removeHub, hubSetupCost, hubMonthlyCost, airportEligibility, buyAirport, sellAirport, INFRA, constructionQuote, canConstruct, startConstruction, newAirportQuote, buildNewAirport } from '../../sim/infrastructure';
import { establishAOC, aocCost } from '../../sim/regulation';
import { ap } from '../../sim/world';
import { fmtM } from '../../sim/finance';
import { fmtDate } from '../../sim/time';
import { COUNTRIES, countryName } from '../../data/countries';
import { TIERS } from '../../sim/progression';
import type { InfraKind } from '../../sim/types';

export default function Infrastructure() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [apt, setApt] = useState(al.hubs[0]);
  const [aocC, setAocC] = useState('US');
  const owned = Object.values(s.airports).filter((a) => a.ownerId === s.playerId);
  const el = airportEligibility(s, al, apt);
  const [na, setNa] = useState({ iata: 'NEW', name: '', city: '', country: al.homeCountry, lat: 0, lon: 0 });
  const nq = newAirportQuote(s, na.lat, na.lon, na.country);
  return (
    <div className="page fade-in">
      <PageHead title="Airports & Infrastructure" sub={`Progression tier ${s.progression.tier} (${TIERS[s.progression.tier - 1].name}). Airport acquisition unlocks at tier 4, new airport construction at tier 5.`} />
      <div className="grid g4">
        <Stat label="Hubs" value={al.hubs.length} sub={`limit ${2 + s.progression.tier}`} />
        <Stat label="Owned airports" value={owned.length} />
        <Stat label="Operating certificates" value={al.aocs.length} sub={al.aocs.map(countryName).join(', ')} />
        <Stat label="Construction projects" value={s.constructions.filter((c) => c.ownerId === s.playerId).length} />
      </div>
      <div className="grid g3">
        <Panel title="Hubs">
          <div className="col">{al.hubs.map((h) => <div key={h} className="row between"><span><b className="mono">{h}</b> {ap(h).city} <span className="dim tiny">{fmtM(hubMonthlyCost(s, h))}/month</span></span>{al.hubs.length > 1 && <Btn size="xs" kind="danger" onClick={() => act((st) => removeHub(st, st.airlines[st.playerId], h), 'Hub removed.')}>Remove</Btn>}</div>)}
            <div className="row"><AirportPicker value={apt} onChange={setApt} width={180} /><Btn size="sm" onClick={() => act((st) => addHub(st, st.airlines[st.playerId], apt), 'Hub established.')}>Add hub ({fmtM(hubSetupCost(s, apt))})</Btn></div>
            <span className="tiny dim">Hubs boost connecting traffic (schedule banking) and host crew bases and lounges.</span></div>
        </Panel>
        <Panel title="Subsidiaries (air operator certificates)">
          <div className="col"><span className="small muted">An AOC in another country lets you fly domestic routes there and international routes from it (avoiding cabotage and fifth-freedom limits).</span>
            <div className="row"><select value={aocC} onChange={(e) => setAocC(e.target.value)}>{Object.values(COUNTRIES).filter((c) => !al.aocs.includes(c.code)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
              <Btn size="sm" onClick={() => act((st) => establishAOC(st, st.airlines[st.playerId], aocC), 'Subsidiary established.')}>Establish ({fmtM(aocCost(s, aocC))})</Btn></div>
            <span className="tiny dim">Unlocks at tier 3.</span></div>
        </Panel>
        <Panel title={`Acquire airport: ${apt}`}>
          <KV items={[['Airport', ap(apt).name], ['Price (est.)', fmtM(el.price)], ['Government approval', `${Math.round(el.approval * 100)}%`], ['Current owner', s.airports[apt].ownerId ? s.airlines[s.airports[apt].ownerId!]?.name : 'Public authority']]} />
          {el.reasons.map((r) => <div key={r} className="tiny warn">• {r}</div>)}
          <div className="row" style={{ marginTop: 8 }}><Btn kind="primary" disabled={!el.ok} onClick={() => act((st) => buyAirport(st, st.airlines[st.playerId], apt), 'Airport acquired!')}>Submit bid</Btn></div>
        </Panel>
      </div>
      <Panel title="Owned airports" tight>
        <Table rows={owned} rowKey={(a) => a.id} empty="You do not own any airports yet."
          cols={[
            { key: 'a', label: 'Airport', render: (a) => <span><b className="mono">{a.id}</b> {ap(a.id).name}</span> },
            { key: 'r', label: 'Revenue/mo', n: true, render: (a) => fmtM(a.stats.revenueMonth) }, { key: 'c', label: 'Costs/mo', n: true, render: (a) => fmtM(a.stats.costMonth) },
            { key: 'lv', label: 'Infrastructure', render: (a) => <span className="small">Terminal +{a.terminalLevel} · runways +{a.extraRunways} · ext. +{a.extraRunwayM} m · cargo +{a.cargoLevel} · hangar {a.hangarLevel} · ground {a.groundLevel}</span> },
            { key: 'f', label: 'Fees', render: (a) => <span className="row"><NumInput value={a.feeMult} min={0.5} max={2} step={0.05} width={60} onChange={(v) => act((st) => { st.airports[a.id].feeMult = v; })} /><span className="tiny dim">× · own discount</span><NumInput value={a.ownerDiscount} min={0} max={0.5} step={0.05} width={60} onChange={(v) => act((st) => { st.airports[a.id].ownerDiscount = v; })} /></span> },
            { key: 'x', label: '', render: (a) => <Btn size="xs" kind="danger" onClick={() => act((st) => sellAirport(st, st.airlines[st.playerId], a.id), 'Airport sold.')}>Sell</Btn> },
          ]} />
      </Panel>
      <div className="grid g2">
        <Panel title={`Construction at ${apt}`}>
          <div className="col">{(Object.keys(INFRA) as Exclude<InfraKind, 'new_airport'>[]).map((k) => {
            const q = constructionQuote(s, apt, k); const why = canConstruct(s, al, apt, k);
            return <div key={k} className="row between"><div><b className="small">{INFRA[k].label}</b><div className="tiny dim">{INFRA[k].describe} · {fmtM(q.cost)} · {q.days} days</div></div>
              <Btn size="xs" disabled={!!why} title={why ?? ''} onClick={() => act((st) => startConstruction(st, st.airlines[st.playerId], apt, k), 'Construction started.')}>Build</Btn></div>;
          })}</div>
        </Panel>
        <Panel title="Projects in progress" tight>
          <div className="list">{s.constructions.filter((c) => c.ownerId === s.playerId).map((c) => <div key={c.id} className="list-item"><div className="grow"><div className="small">{c.label} at {c.airportId}</div><Bar value={s.time - c.startedAt} max={c.completesAt - c.startedAt} /><div className="tiny dim">completes {fmtDate(c.completesAt)} · {fmtM(c.cost)}</div></div></div>)}
            {!s.constructions.some((c) => c.ownerId === s.playerId) && <div className="empty">No active projects.</div>}</div>
        </Panel>
      </div>
      <Panel title="Build a brand-new airport">
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <Field label="IATA code"><input value={na.iata} maxLength={3} style={{ width: 70 }} onChange={(e) => setNa({ ...na, iata: e.target.value.toUpperCase() })} /></Field>
          <Field label="Name"><input value={na.name} onChange={(e) => setNa({ ...na, name: e.target.value })} /></Field>
          <Field label="City"><input value={na.city} onChange={(e) => setNa({ ...na, city: e.target.value })} /></Field>
          <Field label="Country"><select value={na.country} onChange={(e) => setNa({ ...na, country: e.target.value })}>{Object.values(COUNTRIES).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
          <Field label="Latitude"><NumInput value={na.lat} min={-80} max={80} step={0.01} onChange={(v) => setNa({ ...na, lat: v })} /></Field>
          <Field label="Longitude"><NumInput value={na.lon} min={-180} max={180} step={0.01} onChange={(v) => setNa({ ...na, lon: v })} /></Field>
          <Btn kind="primary" onClick={() => act((st) => buildNewAirport(st, st.airlines[st.playerId], na), 'Construction of the new airport has begun.')}>Build ({fmtM(nq.cost)}, ~3 years)</Btn>
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>Estimated catchment: ~{nq.paxM}M passengers/yr{nq.nearby.length ? ` (draws on nearby ${nq.nearby.join(', ')})` : ''}. New airport data is a gameplay estimate.</div>
        <Note>Tip: use the airport search on the World Map to find coordinates of a region you want to serve.</Note>
      </Panel>
    </div>
  );
}
