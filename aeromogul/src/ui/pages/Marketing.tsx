import { useState } from 'react';
import { useGame, act, actResult } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Stat, Field, Seg, Note, KV } from '../components/ui';
import { AirlineLogo } from '../components/brand';
import { LiveryEditor } from './Fleet';
import { launchCampaign, campaignEffect } from '../../sim/reputation';
import { fmtM } from '../../sim/finance';
import { fmtDate } from '../../sim/time';
import { COUNTRIES, REGIONS } from '../../data/countries';
import type { Campaign, Airline } from '../../sim/types';

export default function Marketing() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [kind, setKind] = useState<Campaign['kind']>('global');
  const [target, setTarget] = useState('global');
  const [budget, setBudget] = useState(10000);
  const [days, setDays] = useState(30);
  const eff = campaignEffect(s, al, kind, budget);
  const countries = [...new Set(Object.values(s.routes).filter((r) => r.airlineId === s.playerId).flatMap((r) => [r.a, r.b]).map((id) => s.airports[id] && id))];
  const brand = (k: keyof Airline, v: unknown) => act((st) => { (st.airlines[st.playerId] as unknown as Record<string, unknown>)[k] = v; });
  return (
    <div className="page fade-in">
      <PageHead title="Marketing & Brand" sub="Awareness and campaigns shift passenger choice; reputation metrics come from your actual operations." />
      <div className="grid g6">
        <Stat label="Brand awareness" value={al.reputation.awareness.toFixed(1)} />
        <Stat label="Overall reputation" value={al.reputation.overall.toFixed(1)} />
        <Stat label="Active campaigns" value={al.campaigns.length} />
        <Stat label="Daily marketing spend" value={fmtM(al.marketingBudget + al.campaigns.reduce((a, c) => a + c.budgetPerDay, 0))} />
        <Stat label="Service quality" value={al.reputation.service.toFixed(1)} />
        <Stat label="Loyalty" value={al.reputation.loyalty.toFixed(1)} />
      </div>
      <div className="grid g2">
        <Panel title="Launch campaign">
          <div className="col">
            <Seg value={kind} onChange={(k) => { setKind(k); setTarget(k === 'regional' ? Object.keys(REGIONS)[3] : 'global'); }} options={[{ id: 'global', label: 'Global brand' }, { id: 'regional', label: 'Regional / country' }, { id: 'sale', label: 'Fare sale promotion' }]} />
            {kind === 'regional' && <Field label="Target"><select value={target} onChange={(e) => setTarget(e.target.value)}>
              <optgroup label="Regions">{Object.entries(REGIONS).map(([id, r]) => <option key={id} value={id}>{r.name}</option>)}</optgroup>
              <optgroup label="Countries">{Object.values(COUNTRIES).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>
            </select></Field>}
            <Field label={`Daily budget ${fmtM(budget)}`}><input type="range" min={1000} max={200000} step={1000} value={budget} onChange={(e) => setBudget(+e.target.value)} /></Field>
            <Field label={`Duration ${days} days`}><input type="range" min={7} max={180} value={days} onChange={(e) => setDays(+e.target.value)} /></Field>
            <KV items={[['Total cost', fmtM(budget * days)], ['Effect on booking utility', `+${eff.toFixed(3)}`], ['Diminishing returns', 'Yes - doubling the budget adds less than double the effect']]} />
            <Btn kind="primary" onClick={() => actResult((st) => launchCampaign(st, st.airlines[st.playerId], kind, target, budget, days, `${kind === 'sale' ? 'Fare sale' : kind === 'regional' ? `Campaign ${target}` : 'Global brand campaign'}`), 'Campaign launched.')}>Launch</Btn>
            <Field label={`Baseline brand budget ${fmtM(al.marketingBudget)}/day`}><input type="range" min={0} max={100000} step={500} value={al.marketingBudget} onChange={(e) => act((st) => { st.airlines[st.playerId].marketingBudget = +e.target.value; })} /></Field>
            <span className="tiny dim">Route-specific campaigns are launched from each route's page. Markets you serve: {countries.length} airports.</span>
          </div>
        </Panel>
        <Panel title="Active campaigns" tight>
          <Table rows={al.campaigns} rowKey={(c) => c.id} empty="No active campaigns."
            cols={[{ key: 'l', label: 'Campaign', render: (c) => c.label }, { key: 'k', label: 'Type', render: (c) => <Badge>{c.kind}</Badge> }, { key: 'b', label: 'Budget/day', n: true, render: (c) => fmtM(c.budgetPerDay) }, { key: 'e', label: 'Effect', n: true, render: (c) => `+${c.effect.toFixed(3)}` }, { key: 'u', label: 'Ends', render: (c) => fmtDate(c.endAt) },
              { key: 'x', label: '', render: (c) => <Btn size="xs" kind="danger" onClick={() => act((st) => { const a = st.airlines[st.playerId]; a.campaigns = a.campaigns.filter((x) => x.id !== c.id); }, 'Campaign stopped.')}>Stop</Btn> }]} />
        </Panel>
      </div>
      <Panel title="Airline identity">
        <div className="grid g3">
          <div className="col">
            <Field label="Name"><input value={al.name} onChange={(e) => brand('name', e.target.value)} /></Field>
            <Field label="Slogan"><input value={al.slogan} onChange={(e) => brand('slogan', e.target.value)} /></Field>
            <div className="row">{(['primary', 'secondary', 'accent'] as const).map((k) => <Field key={k} label={k}><input type="color" value={al.colors[k]} onChange={(e) => brand('colors', { ...al.colors, [k]: e.target.value })} /></Field>)}</div>
            <Field label="Logo shape"><Seg value={al.logo.shape} onChange={(v) => brand('logo', { ...al.logo, shape: v })} options={(['circle', 'square', 'shield', 'wing', 'diamond'] as const).map((x) => ({ id: x, label: x }))} /></Field>
            <Field label="Logo emblem"><Seg value={al.logo.icon} onChange={(v) => brand('logo', { ...al.logo, icon: v })} options={(['plane', 'star', 'globe', 'bird', 'none'] as const).map((x) => ({ id: x, label: x }))} /></Field>
          </div>
          <div className="col">
            <Field label="Uniform style"><Seg value={al.uniformStyle} onChange={(v) => brand('uniformStyle', v)} options={['classic', 'modern', 'luxury', 'casual'].map((x) => ({ id: x, label: x }))} /></Field>
            <Field label="Branding style"><Seg value={al.brandStyle} onChange={(v) => brand('brandStyle', v)} options={['modern', 'heritage', 'minimal', 'bold'].map((x) => ({ id: x, label: x }))} /></Field>
            <h3>Fleet livery template</h3>
            <LiveryEditor livery={Object.values(s.aircraft).find((a) => a.ownerId === s.playerId)?.livery ?? { primary: al.colors.primary, secondary: al.colors.secondary, accent: al.colors.accent, tail: 'swoosh', titles: true }}
              onChange={(l) => act((st) => { for (const a of Object.values(st.aircraft)) if (a.ownerId === st.playerId) a.livery = l; })} />
          </div>
          <div className="col" style={{ alignItems: 'center' }}><AirlineLogo al={al} size={110} /><b>{al.name}</b><span className="muted">{al.slogan}</span>
            <Note>Uniform and branding styles are cosmetic identity choices.</Note></div>
        </div>
      </Panel>
    </div>
  );
}
