import type { Airline, Livery } from '../../sim/types';
import type { AircraftCategory } from '../../data/aircraft';

export function AirlineLogo({ al, size = 32 }: { al: Pick<Airline, 'logo' | 'colors'>; size?: number }) {
  const { shape, text, icon } = al.logo; const p = al.colors.primary, s = al.colors.secondary, a = al.colors.accent;
  const bg = shape === 'circle' ? <circle cx="20" cy="20" r="19" fill={p} />
    : shape === 'square' ? <rect x="1" y="1" width="38" height="38" rx="8" fill={p} />
    : shape === 'shield' ? <path d="M20 1 38 7v12c0 10-8 17-18 20C10 36 2 29 2 19V7z" fill={p} />
    : shape === 'diamond' ? <path d="M20 1 39 20 20 39 1 20z" fill={p} />
    : <path d="M2 28C10 8 28 4 38 4 30 12 26 24 22 36 14 34 6 32 2 28z" fill={p} />;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ flex: 'none' }}>
      {bg}
      {icon === 'plane' && <path d="M30 22v-2l-8-5V10a1.5 1.5 0 0 0-3 0v5l-8 5v2l8-2.5V25l-2 1.5V28l3.5-1 3.5 1v-1.5L22 25v-5.5z" fill={a} opacity={0.55} />}
      {icon === 'star' && <path d="M20 6l3.5 8 8.5.7-6.5 5.6 2 8.4L20 24l-7.5 4.7 2-8.4L8 14.7l8.5-.7z" fill={a} opacity={0.5} />}
      {icon === 'globe' && <g stroke={a} fill="none" opacity={0.55} strokeWidth="1.6"><circle cx="20" cy="20" r="11" /><path d="M9 20h22M20 9c5 6 5 16 0 22M20 9c-5 6-5 16 0 22" /></g>}
      {icon === 'bird' && <path d="M8 22c6-2 9-8 12-12 1 5 4 8 12 9-5 2-9 4-13 9-2-4-6-6-11-6z" fill={a} opacity={0.55} />}
      <text x="20" y="25" textAnchor="middle" fontFamily="Inter, system-ui" fontWeight="800" fontSize={text.length > 2 ? 11 : 14} fill={s}>{text}</text>
    </svg>
  );
}

/** Side-view aircraft silhouette painted with the livery. Shape varies with category. */
export function LiveryView({ livery, category, logoText, width = 360, registration }: { livery: Livery; category: AircraftCategory; logoText?: string; width?: number; registration?: string }) {
  const wide = category === 'widebody' || category === 'jumbo' || category === 'freighter';
  const prop = category === 'turboprop';
  const len = wide ? 300 : category === 'regional' || prop || category === 'bizjet' ? 230 : 270;
  const h = wide ? 34 : 26;
  const x0 = (320 - len) / 2 + 10, y0 = 52;
  const body = `M${x0} ${y0 + h * 0.55} Q${x0} ${y0} ${x0 + 30} ${y0} L${x0 + len - 40} ${y0} Q${x0 + len - 5} ${y0 + 2} ${x0 + len} ${y0 - 26} L${x0 + len + 6} ${y0 - 26} L${x0 + len - 6} ${y0 + h} L${x0 + 30} ${y0 + h} Q${x0} ${y0 + h} ${x0} ${y0 + h * 0.55}Z`;
  const tail = `M${x0 + len - 48} ${y0} L${x0 + len - 4} ${y0 - 42} L${x0 + len + 12} ${y0 - 42} L${x0 + len - 4} ${y0 + 4}Z`;
  const id = `lv${Math.round(Math.random() * 1e6)}`;
  return (
    <svg viewBox="0 0 340 120" width={width} height={(width * 120) / 340}>
      <defs><clipPath id={id}><path d={body} /></clipPath><clipPath id={id + 't'}><path d={tail} /></clipPath></defs>
      <ellipse cx={170} cy={108} rx={140} ry={5} fill="#000" opacity={0.35} />
      <path d={body} fill="#eef2f7" />
      <g clipPath={`url(#${id})`}>
        {livery.tail === 'stripe' && <rect x={0} y={y0 + h * 0.45} width={340} height={h * 0.16} fill={livery.primary} />}
        {livery.tail === 'swoosh' && <path d={`M${x0} ${y0 + h} Q${x0 + len * 0.5} ${y0 + h * 0.2} ${x0 + len} ${y0 - 10} L${x0 + len} ${y0 + h} Z`} fill={livery.primary} opacity={0.95} />}
        {livery.tail === 'split' && <rect x={0} y={y0 + h * 0.58} width={340} height={h} fill={livery.primary} />}
        <rect x={0} y={y0 + h * 0.78} width={340} height={h} fill={livery.secondary} opacity={0.25} />
      </g>
      <path d={tail} fill={livery.primary} />
      <g clipPath={`url(#${id}t)`}><path d={`M${x0 + len - 30} ${y0 - 10} L${x0 + len + 12} ${y0 - 30} L${x0 + len + 12} ${y0 - 22} L${x0 + len - 20} ${y0}Z`} fill={livery.accent} /></g>
      {logoText && <text x={x0 + len - 4} y={y0 - 20} textAnchor="middle" fontWeight="800" fontSize="10" fill={livery.secondary}>{logoText}</text>}
      {Array.from({ length: Math.floor((len - 80) / 9) }).map((_, i) => <rect key={i} x={x0 + 40 + i * 9} y={y0 + 7} width={4} height={4} rx={1.5} fill="#24324c" />)}
      <path d={`M${x0 + 14} ${y0 + 8} l10 -2 v6 h-10z`} fill="#24324c" />
      {livery.titles && <text x={x0 + 60} y={y0 + h - 4} fontSize={wide ? 9 : 8} fontWeight="700" fill={livery.tail === 'split' ? livery.secondary : livery.primary}>{logoText}</text>}
      {registration && <text x={x0 + len - 60} y={y0 + h - 3} fontSize="6" fill="#64748b">{registration}</text>}
      <path d={`M${x0 + len * 0.38} ${y0 + h * 0.7} L${x0 + len * 0.62} ${y0 + h * 0.7} L${x0 + len * 0.5} ${y0 + h + 14} L${x0 + len * 0.42} ${y0 + h + 14}Z`} fill="#c9d2df" />
      {prop ? <><rect x={x0 + len * 0.42} y={y0 + h * 0.35} width={22} height={8} rx={3} fill="#9aa6b8" /><rect x={x0 + len * 0.42 - 2} y={y0 + h * 0.1} width={2} height={16} fill="#475569" /></>
        : <ellipse cx={x0 + len * 0.47} cy={y0 + h + 10} rx={wide ? 14 : 10} ry={wide ? 7 : 5} fill="#9aa6b8" />}
      <path d={`M${x0 + len - 30} ${y0 + 4} L${x0 + len + 4} ${y0 - 4} L${x0 + len + 4} ${y0 + 1} L${x0 + len - 26} ${y0 + 8}Z`} fill="#c9d2df" />
    </svg>
  );
}
