import { useMemo, useState } from 'react';
import { useGame, uiState, navigate } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Note, int } from '../components/ui';
import { AirportInfo } from '../components/details';
import { allAirports, category, derived, CATEGORY_LABEL, isCargoHub } from '../../sim/world';
import { COUNTRIES, REGIONS, countryName } from '../../data/countries';
import { baseDemand } from '../../sim/demand';
import type { AirportStatic } from '../../sim/types';

export default function Airports() {
  const { s } = useGame();
  const p = uiState().params;
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('all');
  const [minCat, setMinCat] = useState(1);
  const sel = p.id;
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return allAirports().filter((a) => category(a) >= minCat && (region === 'all' || COUNTRIES[a.country]?.region === region) &&
      (!t || a.id.toLowerCase().includes(t) || a.icao.toLowerCase().includes(t) || a.city.toLowerCase().includes(t) || a.name.toLowerCase().includes(t) || countryName(a.country).toLowerCase().includes(t)));
  }, [q, region, minCat]);
  const hub = s.airlines[s.playerId].hubs[0];
  const top = sel ? allAirports().filter((b) => b.id !== sel && category(b) >= 3).map((b) => ({ b, d: baseDemand(s, sel, b.id).total })).sort((x, y) => y.d - x.d).slice(0, 12) : [];
  return (
    <div className="page fade-in">
      <PageHead title="Airports" sub={`${allAirports().length} airports in the database (${allAirports().filter((a) => a.custom).length} custom). Core figures are approximate public data; fees, slots, curfews and secondary runways are generated estimates.`} />
      <div className="grid g3">
        <Panel title="Browse" className={sel ? 'span2' : 'span3'} right={<><input placeholder="IATA, ICAO, city, country…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={region} onChange={(e) => setRegion(e.target.value)}><option value="all">All regions</option>{Object.entries(REGIONS).map(([id, r]) => <option key={id} value={id}>{r.name}</option>)}</select>
          <select value={minCat} onChange={(e) => setMinCat(+e.target.value)}>{[1, 2, 3, 4, 5, 6, 7].map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}+</option>)}</select></>} tight>
          <Table<AirportStatic> rows={rows} rowKey={(a) => a.id} selected={sel} onRow={(a) => navigate('airports', { id: a.id })} maxHeight={640} initialSort={{ key: 'pax', dir: -1 }}
            cols={[
              { key: 'id', label: 'IATA', render: (a) => <b className="mono acc">{a.id}</b>, sort: (a) => a.id },
              { key: 'icao', label: 'ICAO', render: (a) => <span className="mono dim">{a.icao}</span> },
              { key: 'n', label: 'Airport', render: (a) => <span>{a.name}{isCargoHub(a) && <Badge tone="violet">cargo hub</Badge>}</span>, sort: (a) => a.name },
              { key: 'c', label: 'City', render: (a) => a.city, sort: (a) => a.city },
              { key: 'co', label: 'Country', render: (a) => countryName(a.country), sort: (a) => countryName(a.country) },
              { key: 'cat', label: 'Category', render: (a) => derived(s, a.id).catLabel, sort: (a) => category(a) },
              { key: 'pax', label: 'Pax (M/yr)', n: true, render: (a) => a.paxM, sort: (a) => a.paxM },
              { key: 'rw', label: 'Runway', n: true, render: (a) => `${int(derived(s, a.id).longestRunwayM)} m`, sort: (a) => a.runwayM },
              { key: 'w', label: 'Wx', render: (a) => s.airports[a.id]?.weather.cond },
            ]} />
        </Panel>
        {sel && <div className="col">
          <Panel title="Airport details" right={<Btn size="sm" kind="ghost" onClick={() => navigate('airports')}>✕</Btn>}><AirportInfo id={sel} actions={<Btn size="sm" onClick={() => navigate('map', { airport: sel })}>Show on map</Btn>} /></Panel>
          <Panel title={`Strongest O&D markets from ${sel}`} tight>
            <Table rows={top} rowKey={(x) => x.b.id} onRow={(x) => navigate('routes', { plan: '1', from: sel, to: x.b.id })}
              cols={[{ key: 'a', label: 'Destination', render: (x) => <span><b className="mono">{x.b.id}</b> {x.b.city}</span> }, { key: 'd', label: 'Daily pax (one way)', n: true, render: (x) => int(x.d) }]} />
          </Panel>
        </div>}
      </div>
      {!sel && <Note>Select an airport to see details, its strongest demand markets and to plan routes. Your main hub is {hub}.</Note>}
    </div>
  );
}
