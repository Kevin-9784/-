import { useMemo, useState } from 'react';
import { searchAirports, ap, category } from '../../sim/world';
import { countryName } from '../../data/countries';

export function AirportPicker({ value, onChange, placeholder, filter, width }: { value: string; onChange: (id: string) => void; placeholder?: string; filter?: (id: string) => boolean; width?: number }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const res = useMemo(() => searchAirports(q, 40).filter((a) => !filter || filter(a.id)).slice(0, 12), [q, filter]);
  const cur = value ? ap(value) : null;
  return (
    <div style={{ position: 'relative', width: width ?? 260 }}>
      <input style={{ width: '100%' }} value={open ? q : cur ? `${cur.id} - ${cur.city}` : ''} placeholder={placeholder ?? 'Search IATA, ICAO, city, country'}
        onFocus={() => { setOpen(true); setQ(''); }} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => setQ(e.target.value)} />
      {open && res.length > 0 && (
        <div className="panel" style={{ position: 'absolute', zIndex: 20, top: '100%', left: 0, right: 0, marginTop: 2, maxHeight: 320, overflow: 'auto', boxShadow: '0 12px 30px rgba(0,0,0,.5)' }}>
          {res.map((a) => (
            <div key={a.id} className="list-item click" onMouseDown={() => { onChange(a.id); setOpen(false); }}>
              <b className="mono acc" style={{ width: 34 }}>{a.id}</b>
              <div className="grow"><div>{a.city} <span className="dim small">{a.icao}</span></div><div className="dim tiny">{a.name}, {countryName(a.country)}</div></div>
              <span className="tiny muted">C{category(a)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
