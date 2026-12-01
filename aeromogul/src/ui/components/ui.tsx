import { useEffect, useMemo, useState, type ReactNode, type CSSProperties } from 'react';
import { fmtM } from '../../sim/finance';

export function Panel({ title, right, children, tight, className, style }: { title?: ReactNode; right?: ReactNode; children?: ReactNode; tight?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <div className={`panel ${className ?? ''}`} style={style}>
      {(title || right) && <div className="panel-h"><h2>{title}</h2><div className="row">{right}</div></div>}
      <div className={`panel-b ${tight ? 'tight' : ''}`}>{children}</div>
    </div>
  );
}
export function Stat({ label, value, sub, tone, title }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'acc'; title?: string }) {
  return <div className="stat" title={title}><span className="l">{label}</span><span className={`v ${tone ?? ''}`}>{value}</span>{sub !== undefined && <span className="s">{sub}</span>}</div>;
}
export function Btn({ children, onClick, kind, size, disabled, title, type }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'danger' | 'good' | 'ghost'; size?: 'sm' | 'xs'; disabled?: boolean; title?: string; type?: 'submit' | 'button' }) {
  return <button type={type ?? 'button'} className={`btn ${kind ?? ''} ${size ?? ''}`} onClick={onClick} disabled={disabled} title={title}>{children}</button>;
}
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return <div className="tabs">{tabs.map((t) => <div key={t.id} className={`tab ${value === t.id ? 'on' : ''}`} onClick={() => onChange(t.id)}>{t.label}</div>)}</div>;
}
export function Seg<T extends string | number>({ options, value, onChange }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return <div className="seg">{options.map((o) => <button key={String(o.id)} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}
export function Badge({ children, tone, title }: { children: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'acc' | 'violet'; title?: string }) {
  return <span className={`badge ${tone ?? ''}`} title={title}>{children}</span>;
}
export function Bar({ value, max = 1, tone }: { value: number; max?: number; tone?: 'good' | 'warn' | 'bad' }) {
  const p = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return <div className={`bar ${tone ?? ''}`}><i style={{ width: `${p}%` }} /></div>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <em className="dim tiny" style={{ fontStyle: 'normal' }}>{hint}</em>}</label>;
}
export function NumInput({ value, onChange, min, max, step, width }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; width?: number }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { setTxt(String(value)); }, [value]);
  return <input type="number" value={txt} min={min} max={max} step={step} style={{ width: width ?? 90 }}
    onChange={(e) => { setTxt(e.target.value); const v = Number(e.target.value); if (e.target.value !== '' && isFinite(v)) onChange(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v))); }} />;
}
export function Modal({ title, children, onClose, footer, wide }: { title: ReactNode; children: ReactNode; onClose: () => void; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <div className="modal-h"><h2>{title}</h2><Btn kind="ghost" size="sm" onClick={onClose}>✕</Btn></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}
export function Confirm({ title, body, onYes, onNo, yesLabel, danger }: { title: string; body: ReactNode; onYes: () => void; onNo: () => void; yesLabel?: string; danger?: boolean }) {
  return <Modal title={title} onClose={onNo} footer={<><Btn onClick={onNo}>Cancel</Btn><Btn kind={danger ? 'danger' : 'primary'} onClick={onYes}>{yesLabel ?? 'Confirm'}</Btn></>}>{body}</Modal>;
}

export interface Col<T> { key: string; label: ReactNode; render: (r: T) => ReactNode; sort?: (r: T) => number | string; n?: boolean; title?: string; width?: number }
export function Table<T>({ rows, cols, rowKey, onRow, selected, empty, maxHeight, initialSort, limit }: { rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; onRow?: (r: T) => void; selected?: string; empty?: string; maxHeight?: number; initialSort?: { key: string; dir: 1 | -1 }; limit?: number }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(initialSort ?? null);
  const [shown, setShown] = useState(limit ?? 200);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const c = cols.find((x) => x.key === sort.key);
    if (!c?.sort) return rows;
    const f = c.sort;
    return [...rows].sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, cols, sort]);
  if (!rows.length) return <div className="empty">{empty ?? 'Nothing to show.'}</div>;
  return (
    <div className="tbl-wrap" style={maxHeight ? { maxHeight } : undefined}>
      <table className="tbl">
        <thead><tr>{cols.map((c) => (
          <th key={c.key} className={`${c.n ? 'n' : ''} ${c.sort ? 'sortable' : ''}`} title={c.title} style={c.width ? { width: c.width } : undefined}
            onClick={() => c.sort && setSort((s) => (s?.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: -1 }))}>
            {c.label}{sort?.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
          </th>))}</tr></thead>
        <tbody>
          {sorted.slice(0, shown).map((r) => {
            const k = rowKey(r);
            return <tr key={k} className={`${onRow ? 'click' : ''} ${selected === k ? 'sel' : ''}`} onClick={onRow ? () => onRow(r) : undefined}>
              {cols.map((c) => <td key={c.key} className={c.n ? 'n' : ''}>{c.render(r)}</td>)}
            </tr>;
          })}
        </tbody>
      </table>
      {sorted.length > shown && <div className="empty"><Btn size="sm" onClick={() => setShown(shown + 200)}>Show more ({sorted.length - shown} remaining)</Btn></div>}
    </div>
  );
}
export function Money({ v, signed, decimals }: { v: number; signed?: boolean; decimals?: boolean }) {
  const cls = signed ? (v > 0 ? 'good' : v < 0 ? 'bad' : '') : '';
  return <span className={`num ${cls}`}>{signed && v > 0 ? '+' : ''}{decimals ? `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : fmtM(v)}</span>;
}
export const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;
export const int = (x: number) => Math.round(x).toLocaleString();
export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }
export function Note({ children, tone }: { children: ReactNode; tone?: 'warn' | 'bad' | 'good' }) { return <div className={`note ${tone ?? ''}`}>{children}</div>; }
export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return <div className="kv">{items.flatMap(([k, v], i) => [<span key={'k' + i}>{k}</span>, <span key={'v' + i}>{v}</span>])}</div>;
}
export function PageHead({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return <div className="page-head"><div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div><div className="row wrap">{right}</div></div>;
}
export function toneOf(v: number, good: number, bad: number): 'good' | 'warn' | 'bad' {
  if (good > bad) return v >= good ? 'good' : v <= bad ? 'bad' : 'warn';
  return v <= good ? 'good' : v >= bad ? 'bad' : 'warn';
}
