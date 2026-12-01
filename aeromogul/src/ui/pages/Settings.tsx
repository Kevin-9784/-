import { useEffect, useState } from 'react';
import { useGame, act, manualSave, loadSlot, quitToMenu, toast, uiState } from '../store';
import { Panel, PageHead, Btn, Field, Table, Badge, Confirm, Note, Tabs, NumInput } from '../components/ui';
import { listSlots, deleteSlot, exportSave, importSave, type SlotInfo } from '../../save/saveManager';
import { enterGame } from '../store';
import { fmtDate } from '../../sim/time';
import { fmtM } from '../../sim/finance';
import { parseAirportImport, rebuildRegistry, makeAirportDyn, hasAirport } from '../../sim/world';
import type { Settings as S } from '../../sim/types';

export default function Settings() {
  const { s } = useGame();
  const [tab, setTab] = useState<'saves' | 'game' | 'data'>('saves');
  return (
    <div className="page fade-in">
      <PageHead title="Settings & Saves" right={<Btn onClick={() => quitToMenu()}>Save & quit to menu</Btn>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'saves', label: 'Save slots' }, { id: 'game', label: 'Simulation settings' }, { id: 'data', label: 'Data & import' }]} />
      {tab === 'saves' && <Saves />}
      {tab === 'game' && <GameSettings />}
      {tab === 'data' && <DataImport />}
      <div className="tiny dim">Game id {s.meta.id} · save format v{s.version} · seed {s.meta.seed} · play time {Math.round(s.meta.playTimeSec / 60)} min</div>
    </div>
  );
}

function Saves() {
  const { s } = useGame();
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const [name, setName] = useState(`${s.airlines[s.playerId].name} ${fmtDate(s.time)}`);
  const [confirm, setConfirm] = useState<{ kind: 'load' | 'delete' | 'overwrite'; id: string } | null>(null);
  const refresh = () => listSlots().then(setSlots);
  useEffect(() => { refresh(); }, []);
  const manual = ['slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5'];
  return (
    <div className="grid g2">
      <Panel title="Save game">
        <div className="col">
          <Field label="Save name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="row wrap">{manual.map((id) => { const ex = slots.find((x) => x.id === id); return <Btn key={id} kind={uiState().slotId === id ? 'primary' : undefined} onClick={() => ex ? setConfirm({ kind: 'overwrite', id }) : manualSave(id, name).then(refresh)}>{id.replace('slot-', 'Slot ')}{ex ? ' (used)' : ''}</Btn>; })}</div>
          <Note>Autosave runs every {s.settings.autosaveMinutes} min (3 rotating slots) and whenever the tab is hidden or closed. Overwriting a manual slot keeps the previous version as a backup. Saves are stored in this browser (IndexedDB) - export to keep a file copy.</Note>
          <div className="row">
            <Btn onClick={() => { const blob = new Blob([exportSave(s)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `aeromogul-${s.airlines[s.playerId].iata}-${fmtDate(s.time)}.json`; a.click(); URL.revokeObjectURL(a.href); }}>Export save file</Btn>
            <label className="btn">Import save file<input type="file" accept=".json" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const r = importSave(await f.text()); await enterGame(r.state, { catchUp: false, log: r.log }); toast('Save imported.', 'success'); } catch (er) { toast((er as Error).message, 'error'); } }} /></label>
          </div>
        </div>
      </Panel>
      <Panel title="Stored saves" tight>
        <Table rows={slots} rowKey={(x) => x.id} empty="No saves."
          cols={[{ key: 'n', label: 'Name', render: (x) => <span>{x.name}<div className="tiny dim">{x.id}</div></span> }, { key: 'k', label: 'Kind', render: (x) => <Badge tone={x.kind === 'manual' ? 'acc' : undefined}>{x.kind}</Badge> },
            { key: 'g', label: 'Game date', render: (x) => fmtDate(x.gameTime) }, { key: 'c', label: 'Cash', n: true, render: (x) => fmtM(x.cash) }, { key: 's', label: 'Saved', render: (x) => <span className="small">{new Date(x.savedAt).toLocaleString()}</span> },
            { key: 'sz', label: 'Size', n: true, render: (x) => `${(x.size / 1e6).toFixed(1)} MB` },
            { key: 'x', label: '', render: (x) => <span className="row"><Btn size="xs" onClick={() => setConfirm({ kind: 'load', id: x.id })}>Load</Btn><Btn size="xs" kind="danger" onClick={() => setConfirm({ kind: 'delete', id: x.id })}>Delete</Btn></span> }]} />
      </Panel>
      {confirm && <Confirm danger={confirm.kind !== 'load'} title={confirm.kind === 'load' ? 'Load this save?' : confirm.kind === 'delete' ? 'Delete this save?' : 'Overwrite slot?'}
        body={confirm.kind === 'load' ? 'Unsaved progress in the current game will be lost (the current game is autosaved first).' : confirm.kind === 'delete' ? 'This cannot be undone.' : 'The previous save in this slot is kept as a backup.'}
        onNo={() => setConfirm(null)} onYes={async () => { const c = confirm; setConfirm(null); if (c.kind === 'load') await loadSlot(c.id); else if (c.kind === 'delete') { await deleteSlot(c.id); refresh(); } else { await manualSave(c.id, name); refresh(); } }} />}
    </div>
  );
}

function GameSettings() {
  const { s } = useGame();
  const set = <K extends keyof S>(k: K, v: S[K]) => act((st) => { st.settings[k] = v; });
  const C = (k: keyof S, label: string) => <label className="check"><input type="checkbox" checked={s.settings[k] as boolean} onChange={(e) => set(k, e.target.checked as never)} />{label}</label>;
  return (
    <div className="grid g3">
      <Panel title="Time"><div className="col">
        {C('realTime', 'Real-time mode (1 game second = 1 real second)')}
        {C('offlineProgress', 'Simulate time while the game is closed')}
        <Field label={`Offline rate (game seconds per real second, accelerated mode): ${s.settings.offlineRate}`}><input type="range" min={0} max={60} value={s.settings.offlineRate} onChange={(e) => set('offlineRate', +e.target.value)} /></Field>
        <Field label={`Maximum offline catch-up: ${s.settings.offlineMaxHours} game hours`}><input type="range" min={1} max={720} value={s.settings.offlineMaxHours} onChange={(e) => set('offlineMaxHours', +e.target.value)} /></Field>
        <Field label={`Autosave every ${s.settings.autosaveMinutes} minutes`}><NumInput value={s.settings.autosaveMinutes} min={1} max={30} onChange={(v) => set('autosaveMinutes', v)} width={70} /></Field>
        <span className="tiny dim">Catch-up handles clock changes safely: negative elapsed time is ignored and long absences are capped.</span>
      </div></Panel>
      <Panel title="Automation"><div className="col">
        {C('autoMaintenance', 'Automatic heavy-check planning')}{C('autoHR', 'Automatic staff hiring')}{C('autoFerry', 'Automatic repositioning flights')}{C('showLocalTimes', 'Show local times')}
      </div></Panel>
      <Panel title="Difficulty & world"><div className="col">
        <Field label={`Failure rate ${s.settings.failureRateMult.toFixed(1)}×`}><input type="range" min={0} max={2} step={0.1} value={s.settings.failureRateMult} onChange={(e) => set('failureRateMult', +e.target.value)} /></Field>
        <Field label={`Event frequency ${s.settings.eventFrequency.toFixed(1)}×`}><input type="range" min={0} max={2} step={0.1} value={s.settings.eventFrequency} onChange={(e) => set('eventFrequency', +e.target.value)} /></Field>
        <Field label={`AI skill ${s.settings.aiDifficulty.toFixed(2)}`}><input type="range" min={0.5} max={1.5} step={0.05} value={s.settings.aiDifficulty} onChange={(e) => set('aiDifficulty', +e.target.value)} /></Field>
        <Field label={`Max AI airlines ${s.settings.aiCount}`}><input type="range" min={0} max={16} value={s.settings.aiCount} onChange={(e) => set('aiCount', +e.target.value)} /></Field>
        <span className="tiny dim">Demand, fuel and regulation levels can be changed in the Sandbox editor.</span>
      </div></Panel>
    </div>
  );
}

function DataImport() {
  const { s } = useGame();
  const [text, setText] = useState('');
  const [res, setRes] = useState<string | null>(null);
  return (
    <Panel title="Import additional airports">
      <div className="col">
        <span className="small muted">Paste CSV (columns: IATA, ICAO, name, city, country ISO2, lat, lon, UTC offset, annual pax millions, longest runway m, cargo kt, flags) or a JSON array with the same field names (id, icao, name, city, country, lat, lon, utc, paxM, runwayM, cargoKt, flags). Imported airports are saved with this game and marked as custom data.</span>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="ZZZ,ZZZZ,Example Regional,Exampleton,DE,50.1,8.6,1,0.6,2200,," />
        <div className="row"><Btn kind="primary" onClick={() => {
          const r = parseAirportImport(text);
          const fresh = r.airports.filter((a) => !hasAirport(a.id));
          act((st) => { st.customAirports.push(...fresh); rebuildRegistry(st.customAirports); for (const a of fresh) st.airports[a.id] = makeAirportDyn(a.id); });
          setRes(`Imported ${fresh.length} airport(s). ${r.airports.length - fresh.length} skipped (code already exists). ${r.errors.length ? 'Errors: ' + r.errors.join('; ') : ''}`);
        }}>Import</Btn><span className="small">{s.customAirports.length} custom airports in this game.</span></div>
        {res && <Note>{res}</Note>}
      </div>
    </Panel>
  );
}
