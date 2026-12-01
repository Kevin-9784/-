import { useState } from 'react';
import { useGame, uiState } from '../store';
import { MapView, DEFAULT_LAYERS, type Layers, type Selection } from '../map/MapView';
import { Panel, Seg, Btn } from '../components/ui';
import { AirportPicker } from '../components/AirportPicker';
import { AirportInfo, FlightInfo, RouteInfo } from '../components/details';

function loadLayers(): Layers { try { return { ...DEFAULT_LAYERS, ...JSON.parse(localStorage.getItem('am:layers') ?? '{}') }; } catch { return DEFAULT_LAYERS; } }

export default function MapPage() {
  const { s } = useGame();
  const [layers, setLayersS] = useState<Layers>(loadLayers);
  const p = uiState().params;
  const [sel, setSel] = useState<Selection>(p.airport ? { kind: 'airport', id: p.airport } : null);
  const [focus, setFocus] = useState<{ id: string; n: number } | undefined>(p.airport ? { id: p.airport, n: 1 } : undefined);
  const setLayers = (l: Layers) => { setLayersS(l); try { localStorage.setItem('am:layers', JSON.stringify(l)); } catch { /* ignore */ } };
  const T = (k: keyof Layers, label: string) => <label className="check small"><input type="checkbox" checked={layers[k] as boolean} onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })} />{label}</label>;
  const own = Object.values(s.flights).filter((f) => f.airlineId === s.playerId && f.takeoff && s.time >= f.takeoff && s.time < f.landing).length;
  const all = Object.values(s.flights).filter((f) => f.takeoff && s.time >= f.takeoff && s.time < f.landing).length;
  return (
    <div className="page full">
      <MapView layers={layers} selection={sel} onSelect={setSel} focus={focus} />
      <div className="map-ui">
        <Panel>
          <AirportPicker value="" width={294} placeholder="Find airport, city, country…" onChange={(id) => { setSel({ kind: 'airport', id }); setFocus({ id, n: Date.now() }); }} />
        </Panel>
        <Panel title="Layers">
          <div className="col" style={{ gap: 5 }}>
            <div className="grid g2" style={{ gap: 4 }}>
              {T('ownRoutes', 'My routes')}{T('compRoutes', 'Competitor routes')}{T('ownAircraft', 'My aircraft')}{T('compAircraft', 'Competitor aircraft')}
              {T('airports', 'Airports')}{T('hubs', 'Hub highlight')}{T('traffic', 'Airport traffic')}{T('congestion', 'Slot congestion')}{T('weather', 'Weather')}{T('demand', 'Demand (selected)')}
            </div>
            <Seg value={layers.kind} onChange={(v) => setLayers({ ...layers, kind: v })} options={[{ id: 'all', label: 'All' }, { id: 'pax', label: 'Passenger' }, { id: 'cargo', label: 'Cargo' }]} />
            <label className="field"><span>Min. airport category: {layers.minCat}</span><input type="range" min={1} max={7} value={layers.minCat} onChange={(e) => setLayers({ ...layers, minCat: +e.target.value })} /></label>
            <span className="tiny dim">{own} of your aircraft airborne · {all} total tracked. Drag to pan, scroll to zoom. Demand overlay shows the strongest O&D markets from the selected airport.</span>
          </div>
        </Panel>
      </div>
      {sel && <div className="map-side"><Panel title={sel.kind === 'airport' ? 'Airport' : sel.kind === 'flight' ? 'Flight' : 'Route'} right={<Btn size="sm" kind="ghost" onClick={() => setSel(null)}>✕</Btn>}>
        {sel.kind === 'airport' && <AirportInfo id={sel.id} />}
        {sel.kind === 'flight' && <FlightInfo id={sel.id} />}
        {sel.kind === 'route' && <RouteInfo id={sel.id} />}
      </Panel></div>}
      <div className="map-legend"><span className="row"><svg width="12" height="12"><path d="M6 0 L11 11 L6 8 L1 11Z" fill="#fff" /></svg>Your aircraft</span><span className="row"><i className="dot" style={{ background: '#a78bfa' }} />Owned airport</span><span className="row"><i className="dot" style={{ border: '2px solid #38bdf8' }} />Hub</span><span className="row"><i className="dot" style={{ background: '#f87171' }} />Closed</span><span className="dim">Dashed = cargo route</span></div>
    </div>
  );
}
