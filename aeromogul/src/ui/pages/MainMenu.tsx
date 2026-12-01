import { useEffect, useMemo, useState } from 'react';
import { Btn, Field, NumInput, Panel, Seg, Note, Badge, Confirm } from '../components/ui';
import { AirlineLogo } from '../components/brand';
import { AirportPicker } from '../components/AirportPicker';
import { createGame, DEFAULT_SETTINGS, DIFFICULTY_PRESETS, PRESETS, type NewGameSetup, type StartAircraft } from '../../sim/newGame';
import { enterGame, loadSlot, toast } from '../store';
import { listSlots, deleteSlot, importSave, lastSlotId, type SlotInfo } from '../../save/saveManager';
import { ap } from '../../sim/world';
import { fmtM } from '../../sim/finance';
import { AIRCRAFT_LIST, STATUS_LABEL } from '../../data/aircraft';
import { COUNTRIES, countryName } from '../../data/countries';
import type { Airline, Difficulty, Settings } from '../../sim/types';
import { fmtDate } from '../../sim/time';
import { BASE_AIRPORTS } from '../../sim/world';

export function MainMenu() {
  const [mode, setMode] = useState<'home' | 'new' | 'load'>('home');
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const [last, setLast] = useState<string | undefined>();
  const refresh = () => { listSlots().then(setSlots).catch(() => setSlots([])); lastSlotId().then(setLast).catch(() => undefined); };
  useEffect(refresh, []);
  return (
    <div className="menu-screen">
      <div className="menu-inner">
        <div className="hero">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="#38bdf8"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" /></svg>
          <div><h1>AeroMogul</h1><p>Build a global airline group: plan routes, schedule rotations, manage fleet, crew, finance and compete against AI carriers in a living aviation economy.</p></div>
        </div>
        {mode === 'home' && (
          <div className="grid g3">
            <Panel title="Continue">
              {last && slots.find((x) => x.id === last) ? <SlotCard sl={slots.find((x) => x.id === last)!} /> : <p className="muted">No recent save found.</p>}
              <div className="row" style={{ marginTop: 10 }}><Btn kind="primary" disabled={!last} onClick={() => last && loadSlot(last)}>Continue</Btn></div>
            </Panel>
            <Panel title="New airline"><p className="muted">Configure your airline, starting airport, capital, fleet, competitors and simulation settings.</p><Btn kind="primary" onClick={() => setMode('new')}>Start new game</Btn></Panel>
            <Panel title="Load / import">
              <p className="muted">{slots.length} save slot(s) stored in this browser.</p>
              <div className="row"><Btn onClick={() => setMode('load')}>Load game</Btn>
                <label className="btn">Import save<input type="file" accept=".json" style={{ display: 'none' }} onChange={async (e) => {
                  const f = e.target.files?.[0]; if (!f) return;
                  try { const r = importSave(await f.text()); await enterGame(r.state, { catchUp: false, log: r.log }); } catch (er) { toast((er as Error).message, 'error'); }
                }} /></label></div>
            </Panel>
            <Panel title="About this build" className="span3">
              <div className="small muted">
                Airport database: {BASE_AIRPORTS.length} real airports with approximate public figures (coordinates, longest runway, traffic); fees, slots, curfews and secondary runways are generated gameplay estimates. More airports can be imported (Settings → Data). Aircraft: {AIRCRAFT_LIST.length} types incl. in-service, discontinued, in-development and one clearly labelled fictional concept. All AI airlines and alliances are fictional. Runs fully offline - no accounts or external services.
              </div>
            </Panel>
          </div>
        )}
        {mode === 'load' && <LoadList slots={slots} onBack={() => setMode('home')} onChange={refresh} />}
        {mode === 'new' && <NewGameWizard onBack={() => setMode('home')} />}
      </div>
    </div>
  );
}
function SlotCard({ sl }: { sl: SlotInfo }) {
  return <div className="col" style={{ gap: 2 }}><b>{sl.name}</b><span className="small muted">{sl.airline} · game date {fmtDate(sl.gameTime)} · {sl.fleet} aircraft · {fmtM(sl.cash)}</span><span className="tiny dim">Saved {new Date(sl.savedAt).toLocaleString()} · {sl.kind} · v{sl.version}</span></div>;
}
function LoadList({ slots, onBack, onChange }: { slots: SlotInfo[]; onBack: () => void; onChange: () => void }) {
  const [del, setDel] = useState<string | null>(null);
  return (
    <Panel title="Saved games" right={<Btn onClick={onBack}>Back</Btn>} tight>
      {!slots.length && <div className="empty">No saves yet.</div>}
      <div className="list">{slots.map((sl) => (
        <div key={sl.id} className="list-item"><div className="grow"><SlotCard sl={sl} /></div><Btn kind="primary" size="sm" onClick={() => loadSlot(sl.id)}>Load</Btn><Btn kind="danger" size="sm" onClick={() => setDel(sl.id)}>Delete</Btn></div>
      ))}</div>
      {del && <Confirm danger title="Delete save?" body={`This permanently deletes "${slots.find((x) => x.id === del)?.name}".`} onNo={() => setDel(null)} onYes={async () => { await deleteSlot(del); setDel(null); onChange(); }} yesLabel="Delete" />}
    </Panel>
  );
}

const STARTER_TYPES = AIRCRAFT_LIST.filter((t) => t.status === 'in_service' || t.status === 'discontinued');
function NewGameWizard({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState('startup');
  const [name, setName] = useState('Skyline Airways');
  const [iata, setIata] = useState('SK'); const [icao, setIcao] = useState('SKY');
  const [slogan, setSlogan] = useState('Your world, closer');
  const [colors, setColors] = useState({ primary: '#1d4ed8', secondary: '#ffffff', accent: '#38bdf8' });
  const [logo, setLogo] = useState<Airline['logo']>({ shape: 'circle', text: 'SK', icon: 'plane' });
  const [airport, setAirport] = useState('MAN');
  const [country, setCountry] = useState('GB');
  const p0 = PRESETS[0];
  const [cash, setCash] = useState(p0.cash); const [debt, setDebt] = useState(p0.debt); const [rep, setRep] = useState(p0.reputation);
  const [aircraft, setAircraft] = useState<StartAircraft[]>(p0.aircraft);
  const [staffing, setStaffing] = useState<'auto' | 'lean' | 'generous'>('auto');
  const [startDate, setStartDate] = useState('2027-01-04');
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS });
  const [busy, setBusy] = useState(false);
  const applyPreset = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) { setCash(p.cash); setDebt(p.debt); setRep(p.reputation); setAircraft(p.aircraft.map((a) => ({ ...a }))); }
  };
  useEffect(() => { const a = ap(airport); if (a) setCountry(a.country); }, [airport]);
  const setDiff = (d: Difficulty) => setSettings({ ...settings, difficulty: d, ...DIFFICULTY_PRESETS[d] });
  const S = (k: keyof Settings, v: unknown) => setSettings({ ...settings, [k]: v });
  const problems = useMemo(() => {
    const p: string[] = [];
    if (!name.trim()) p.push('Airline name is required.');
    if (!/^[A-Z0-9]{2}$/.test(iata)) p.push('IATA code must be 2 letters/digits.');
    if (!/^[A-Z]{3}$/.test(icao)) p.push('ICAO code must be 3 letters.');
    if (!ap(airport)) p.push('Choose a starting airport.');
    if (ap(airport) && ap(airport).country !== country) p.push('Starting airport must be in the home country (you can add foreign subsidiaries later).');
    if (cash < 1e6) p.push('Starting cash must be at least $1M.');
    return p;
  }, [name, iata, icao, airport, country, cash]);
  const start = async () => {
    if (problems.length) { toast(problems[0], 'error'); return; }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    const setup: NewGameSetup = { airlineName: name.trim(), iata, icao, slogan, colors, logo, homeCountry: country, startAirport: airport, cash, debt, reputation: rep, aircraft, staffing, startDate, scenario: preset, settings };
    try { const s = createGame(setup); await enterGame(s); } catch (e) { toast(`Could not create game: ${(e as Error).message}`, 'error'); setBusy(false); }
  };
  const steps = ['Scenario', 'Identity', 'Base & capital', 'Fleet & staff', 'World & simulation'];
  return (
    <Panel title="New airline" right={<><div className="steps">{steps.map((st, i) => <span key={st} className={`st ${i === step ? 'on' : ''}`} onClick={() => setStep(i)}>{i + 1}. {st}</span>)}</div></>}>
      {step === 0 && (
        <div className="grid g4">
          {PRESETS.map((p) => (
            <div key={p.id} className={`preset ${preset === p.id ? 'on' : ''}`} onClick={() => applyPreset(p.id)}>
              <b>{p.name}</b><p className="small muted">{p.description}</p>
              <div className="tiny dim">{fmtM(p.cash)} cash · {fmtM(p.debt)} debt · {p.aircraft.map((a) => `${a.count}× ${a.typeId}`).join(', ')}</div>
            </div>
          ))}
          <div className={`preset ${preset === 'custom' ? 'on' : ''}`} onClick={() => setPreset('custom')}><b>Custom scenario</b><p className="small muted">Keep the current values and tailor everything in the next steps.</p></div>
        </div>
      )}
      {step === 1 && (
        <div className="grid g2">
          <div className="col">
            <Field label="Airline name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <div className="row"><Field label="IATA (2)"><input value={iata} maxLength={2} onChange={(e) => { setIata(e.target.value.toUpperCase()); setLogo({ ...logo, text: e.target.value.toUpperCase() }); }} style={{ width: 70 }} /></Field>
              <Field label="ICAO (3)"><input value={icao} maxLength={3} onChange={(e) => setIcao(e.target.value.toUpperCase())} style={{ width: 80 }} /></Field></div>
            <Field label="Slogan"><input value={slogan} onChange={(e) => setSlogan(e.target.value)} /></Field>
            <div className="row">{(['primary', 'secondary', 'accent'] as const).map((k) => <Field key={k} label={k}><input type="color" value={colors[k]} onChange={(e) => setColors({ ...colors, [k]: e.target.value })} /></Field>)}</div>
            <Field label="Logo shape"><Seg value={logo.shape} onChange={(v) => setLogo({ ...logo, shape: v })} options={(['circle', 'square', 'shield', 'wing', 'diamond'] as const).map((x) => ({ id: x, label: x }))} /></Field>
            <Field label="Logo emblem"><Seg value={logo.icon} onChange={(v) => setLogo({ ...logo, icon: v })} options={(['plane', 'star', 'globe', 'bird', 'none'] as const).map((x) => ({ id: x, label: x }))} /></Field>
            <Field label="Logo text"><input value={logo.text} maxLength={3} onChange={(e) => setLogo({ ...logo, text: e.target.value.toUpperCase() })} style={{ width: 80 }} /></Field>
          </div>
          <div className="col" style={{ alignItems: 'center', justifyContent: 'center' }}>
            <AirlineLogo al={{ logo, colors }} size={120} />
            <h2>{name}</h2><span className="muted">{slogan}</span>
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="grid g2">
          <div className="col">
            <Field label="Starting airport (main hub)"><AirportPicker value={airport} onChange={setAirport} width={340} /></Field>
            {ap(airport) && <div className="small muted">{ap(airport).name}, {countryName(ap(airport).country)} · ~{ap(airport).paxM}M passengers/yr · longest runway ~{ap(airport).runwayM} m</div>}
            <Field label="Home country"><select value={country} onChange={(e) => setCountry(e.target.value)}>{Object.values(COUNTRIES).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
            <Note>Your home country determines domestic route rights. Later you can establish subsidiaries abroad.</Note>
          </div>
          <div className="col">
            <Field label={`Starting cash: ${fmtM(cash)}`}><input type="range" min={5e6} max={2e9} step={5e6} value={cash} onChange={(e) => setCash(+e.target.value)} /></Field>
            <Field label={`Starting debt: ${fmtM(debt)}`}><input type="range" min={0} max={1.5e9} step={5e6} value={debt} onChange={(e) => setDebt(+e.target.value)} /></Field>
            <Field label={`Starting reputation: ${rep}`}><input type="range" min={20} max={85} value={rep} onChange={(e) => setRep(+e.target.value)} /></Field>
            <Field label="Start date"><input type="date" value={startDate} min="2020-01-01" max="2040-12-31" onChange={(e) => setStartDate(e.target.value)} /></Field>
          </div>
        </div>
      )}
      {step === 3 && (
        <div className="col">
          {aircraft.map((a, i) => (
            <div key={i} className="row wrap">
              <select value={a.typeId} onChange={(e) => setAircraft(aircraft.map((x, j) => (j === i ? { ...x, typeId: e.target.value } : x)))}>
                {STARTER_TYPES.map((t) => <option key={t.id} value={t.id}>{t.manufacturer} {t.model} ({STATUS_LABEL[t.status]})</option>)}
              </select>
              <NumInput value={a.count} min={1} max={60} onChange={(v) => setAircraft(aircraft.map((x, j) => (j === i ? { ...x, count: v } : x)))} width={70} />
              <Seg value={a.ownership} onChange={(v) => setAircraft(aircraft.map((x, j) => (j === i ? { ...x, ownership: v } : x)))} options={[{ id: 'leased', label: 'Leased' }, { id: 'owned', label: 'Owned' }]} />
              <Btn size="sm" kind="danger" onClick={() => setAircraft(aircraft.filter((_, j) => j !== i))}>Remove</Btn>
            </div>
          ))}
          <div className="row"><Btn size="sm" onClick={() => setAircraft([...aircraft, { typeId: 'A20N', count: 1, ownership: 'leased' }])}>+ Add aircraft type</Btn></div>
          <Field label="Starting employees"><Seg value={staffing} onChange={setStaffing} options={[{ id: 'lean', label: 'Lean (cheaper, risk of shortages)' }, { id: 'auto', label: 'Standard' }, { id: 'generous', label: 'Generous (reserve crews)' }]} /></Field>
          <Note>Owned aircraft are worth their market value as assets; leased aircraft cost a monthly rent but need no capital.</Note>
        </div>
      )}
      {step === 4 && (
        <div className="grid g3">
          <div className="col">
            <h3>Difficulty</h3>
            <Seg value={settings.difficulty} onChange={setDiff} options={(['easy', 'normal', 'hard', 'brutal'] as Difficulty[]).map((d) => ({ id: d, label: d }))} />
            <Field label={`AI competitors: ${settings.aiCount}`}><input type="range" min={0} max={16} value={settings.aiCount} onChange={(e) => S('aiCount', +e.target.value)} /></Field>
            <Field label={`AI skill: ${settings.aiDifficulty.toFixed(2)}`}><input type="range" min={0.5} max={1.5} step={0.05} value={settings.aiDifficulty} onChange={(e) => S('aiDifficulty', +e.target.value)} /></Field>
            <Field label={`Economy harshness: ${settings.economyDifficulty.toFixed(2)}`}><input type="range" min={0.5} max={1.5} step={0.05} value={settings.economyDifficulty} onChange={(e) => S('economyDifficulty', +e.target.value)} /></Field>
          </div>
          <div className="col">
            <h3>World</h3>
            <Field label={`Fuel price level: ${settings.fuelPriceMult.toFixed(2)}×`}><input type="range" min={0.5} max={2} step={0.05} value={settings.fuelPriceMult} onChange={(e) => S('fuelPriceMult', +e.target.value)} /></Field>
            <Field label={`Passenger demand: ${settings.demandMult.toFixed(2)}×`}><input type="range" min={0.5} max={2} step={0.05} value={settings.demandMult} onChange={(e) => S('demandMult', +e.target.value)} /></Field>
            <Field label={`Regulation intensity: ${settings.regulationIntensity.toFixed(2)}`}><input type="range" min={0} max={2} step={0.1} value={settings.regulationIntensity} onChange={(e) => S('regulationIntensity', +e.target.value)} /></Field>
            <Field label={`Event frequency: ${settings.eventFrequency.toFixed(2)}×`}><input type="range" min={0} max={2} step={0.1} value={settings.eventFrequency} onChange={(e) => S('eventFrequency', +e.target.value)} /></Field>
            <Field label={`Technical failure rate: ${settings.failureRateMult.toFixed(2)}×`}><input type="range" min={0} max={2} step={0.1} value={settings.failureRateMult} onChange={(e) => S('failureRateMult', +e.target.value)} /></Field>
          </div>
          <div className="col">
            <h3>Time & automation</h3>
            <label className="check"><input type="checkbox" checked={settings.realTime} onChange={(e) => S('realTime', e.target.checked)} />Real-time mode (1 game second = 1 real second)</label>
            <label className="check"><input type="checkbox" checked={settings.offlineProgress} onChange={(e) => S('offlineProgress', e.target.checked)} />Continue simulation while away</label>
            <Field label={`Max offline catch-up: ${settings.offlineMaxHours} game hours`}><input type="range" min={1} max={720} value={settings.offlineMaxHours} onChange={(e) => S('offlineMaxHours', +e.target.value)} /></Field>
            <label className="check"><input type="checkbox" checked={settings.autoMaintenance} onChange={(e) => S('autoMaintenance', e.target.checked)} />Automatic heavy-check planning</label>
            <label className="check"><input type="checkbox" checked={settings.autoHR} onChange={(e) => S('autoHR', e.target.checked)} />Automatic staff hiring</label>
            <label className="check"><input type="checkbox" checked={settings.autoFerry} onChange={(e) => S('autoFerry', e.target.checked)} />Auto-reposition out-of-position aircraft</label>
            <label className="check"><input type="checkbox" checked={settings.earlyAirportOwnership} onChange={(e) => S('earlyAirportOwnership', e.target.checked)} />Scenario: allow airport ownership from day one</label>
            <label className="check"><input type="checkbox" checked={settings.sandboxEnabled} onChange={(e) => S('sandboxEnabled', e.target.checked)} />Enable sandbox editor</label>
          </div>
        </div>
      )}
      <div className="hr" style={{ margin: '14px 0' }} />
      {problems.length > 0 && step >= 1 && <Note tone="warn">{problems.join(' ')}</Note>}
      <div className="row between" style={{ marginTop: 10 }}>
        <Btn onClick={step === 0 ? onBack : () => setStep(step - 1)}>{step === 0 ? 'Back' : 'Previous'}</Btn>
        <div className="row">
          <Badge>{name} · {airport} · {fmtM(cash)} · {aircraft.reduce((a, x) => a + x.count, 0)} aircraft · {settings.aiCount} AI</Badge>
          {step < steps.length - 1 && <Btn onClick={() => setStep(step + 1)}>Next</Btn>}
          <Btn kind="primary" disabled={busy || problems.length > 0} onClick={start}>{busy ? 'Building world…' : 'Launch airline'}</Btn>
        </div>
      </div>
    </Panel>
  );
}
