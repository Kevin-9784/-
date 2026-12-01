/** SVG charts: line (multi-series, crosshair tooltip), bar (signed, hover), sparkline. Single y-axis only. */
import { useRef, useState, type ReactNode } from 'react';

/** Categorical palette, validated (CVD/contrast) against the dark panel surface #0e1729. Fixed order. */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

export interface Series { name: string; color?: string; points: { x: number; y: number }[] }

function niceTicks(min: number, max: number, n = 4): number[] {
  if (!isFinite(min) || !isFinite(max)) return [0];
  if (min === max) { max = min + 1; }
  const span = max - min;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 0.5) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.01; v += step) out.push(Math.round(v / step) * step);
  return out;
}
export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  if (a < 10 && a % 1) return v.toFixed(2);
  return v.toFixed(0);
}
const fmtX = (x: number) => new Date(x).toISOString().slice(5, 10);

export function LineChart({ series, height = 200, yFmt = compact, xFmt = fmtX, zero = false, area = false, legend = true }: { series: Series[]; height?: number; yFmt?: (v: number) => string; xFmt?: (x: number) => string; zero?: boolean; area?: boolean; legend?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ i: number; px: number } | null>(null);
  const W = 640, H = height, L = 52, R = 12, T = 10, B = 22;
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return <div className="empty">Not enough data yet - let the simulation run.</div>;
  const xs = series[0].points.map((p) => p.x);
  const xmin = Math.min(...all.map((p) => p.x)), xmax = Math.max(...all.map((p) => p.x));
  let ymin = Math.min(...all.map((p) => p.y)), ymax = Math.max(...all.map((p) => p.y));
  if (zero) { ymin = Math.min(0, ymin); ymax = Math.max(0, ymax); }
  const ticks = niceTicks(ymin, ymax);
  ymin = Math.min(ymin, ticks[0]); ymax = Math.max(ymax, ticks[ticks.length - 1]);
  const sx = (x: number) => L + ((x - xmin) / Math.max(1, xmax - xmin)) * (W - L - R);
  const sy = (y: number) => T + (1 - (y - ymin) / Math.max(1e-9, ymax - ymin)) * (H - T - B);
  const xticks = [0, 0.25, 0.5, 0.75, 1].map((f) => xmin + f * (xmax - xmin));
  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const x = xmin + ((fx - L) / (W - L - R)) * (xmax - xmin);
    let best = 0;
    for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
    setHover({ i: best, px: (sx(xs[best]) / W) * r.width });
  };
  return (
    <div ref={ref} style={{ position: 'relative' }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      {legend && series.length > 1 && <div className="row wrap small" style={{ gap: 12, marginBottom: 4 }}>{series.map((s, i) => <span key={s.name} className="row" style={{ gap: 5 }}><i className="dot" style={{ background: s.color ?? SERIES[i % 8] }} />{s.name}</span>)}</div>}
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img">
        <g className="grid">{ticks.map((t) => <line key={t} x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} />)}</g>
        {ticks.map((t) => <text key={t} x={L - 6} y={sy(t) + 3} textAnchor="end">{yFmt(t)}</text>)}
        {xticks.map((t, i) => <text key={i} x={sx(t)} y={H - 6} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>{xFmt(t)}</text>)}
        {zero && ymin < 0 && <line x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} stroke="#33507f" />}
        {series.map((s, i) => {
          const c = s.color ?? SERIES[i % 8];
          const d = s.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
          return <g key={s.name}>
            {area && <path d={`${d}L${sx(s.points[s.points.length - 1].x)},${sy(Math.max(0, ymin))}L${sx(s.points[0].x)},${sy(Math.max(0, ymin))}Z`} fill={c} opacity={0.12} />}
            <path d={d} fill="none" stroke={c} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </g>;
        })}
        {hover && <line x1={sx(xs[hover.i])} x2={sx(xs[hover.i])} y1={T} y2={H - B} stroke="#4b5f86" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        {hover && series.map((s, i) => s.points[hover.i] && <circle key={s.name} cx={sx(s.points[hover.i].x)} cy={sy(s.points[hover.i].y)} r={4} fill={s.color ?? SERIES[i % 8]} stroke="#0e1729" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
      </svg>
      {hover && <div className="chart-tip" style={{ left: Math.min(hover.px + 10, (ref.current?.clientWidth ?? 300) - 160), top: 20 }}>
        <div className="muted">{new Date(xs[hover.i]).toISOString().slice(0, 10)}</div>
        {series.map((s, i) => s.points[hover.i] && <div key={s.name} className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color ?? SERIES[i % 8] }} /><span>{s.name}</span><b className="num" style={{ marginLeft: 'auto' }}>{yFmt(s.points[hover.i].y)}</b></div>)}
      </div>}
    </div>
  );
}

export function BarChart({ data, height = 180, yFmt = compact, color = SERIES[0], signed = false }: { data: { label: string; value: number; color?: string }[]; height?: number; yFmt?: (v: number) => string; color?: string; signed?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <div className="empty">No data.</div>;
  const W = 640, H = height, L = 52, R = 8, T = 8, B = 22;
  let ymin = Math.min(0, ...data.map((d) => d.value)), ymax = Math.max(0, ...data.map((d) => d.value));
  const ticks = niceTicks(ymin, ymax);
  ymin = Math.min(ymin, ticks[0]); ymax = Math.max(ymax, ticks[ticks.length - 1]);
  const sy = (y: number) => T + (1 - (y - ymin) / Math.max(1e-9, ymax - ymin)) * (H - T - B);
  const bw = (W - L - R) / data.length;
  const every = Math.ceil(data.length / 12);
  return (
    <div style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none">
        <g className="grid">{ticks.map((t) => <line key={t} x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} />)}</g>
        {ticks.map((t) => <text key={t} x={L - 6} y={sy(t) + 3} textAnchor="end">{yFmt(t)}</text>)}
        {data.map((d, i) => {
          const y0 = sy(0), y1 = sy(d.value);
          const c = d.color ?? (signed ? (d.value >= 0 ? '#0aac23' : '#eb6263') : color);
          return <g key={i} onMouseEnter={() => setHover(i)}>
            <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
            <rect x={L + i * bw + 1} y={Math.min(y0, y1)} width={Math.max(1, bw - 2)} height={Math.max(1, Math.abs(y1 - y0))} rx={Math.min(3, bw / 4)} fill={c} opacity={hover === null || hover === i ? 1 : 0.55} />
            {i % every === 0 && <text x={L + i * bw + bw / 2} y={H - 6} textAnchor="middle">{d.label}</text>}
          </g>;
        })}
        <line x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} stroke="#33507f" />
      </svg>
      {hover !== null && <div className="chart-tip" style={{ left: `${((L + hover * bw) / W) * 100}%`, top: 4 }}><span className="muted">{data[hover].label}: </span><b className="num">{yFmt(data[hover].value)}</b></div>}
    </div>
  );
}

export function Sparkline({ values, color = SERIES[0], width = 90, height = 24 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return <span className="dim tiny">-</span>;
  const min = Math.min(...values), max = Math.max(...values);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / Math.max(1e-9, max - min)) * (height - 4)).toFixed(1)}`).join('');
  return <svg width={width} height={height}><path d={d} fill="none" stroke={color} strokeWidth={1.6} /></svg>;
}

/** Horizontal stacked share bar with labels (for market share / cost mix). */
export function ShareBar({ parts }: { parts: { label: string; value: number; color?: string }[] }): ReactNode {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  return (
    <div className="col" style={{ gap: 6 }}>
      <div style={{ display: 'flex', height: 12, borderRadius: 4, overflow: 'hidden', gap: 2 }}>
        {parts.map((p, i) => <div key={p.label} title={`${p.label}: ${((p.value / total) * 100).toFixed(1)}%`} style={{ width: `${(Math.max(0, p.value) / total) * 100}%`, background: p.color ?? SERIES[i % 8] }} />)}
      </div>
      <div className="row wrap small" style={{ gap: 10 }}>{parts.map((p, i) => <span key={p.label} className="row" style={{ gap: 4 }}><i className="dot" style={{ background: p.color ?? SERIES[i % 8] }} />{p.label} <span className="muted num">{((p.value / total) * 100).toFixed(0)}%</span></span>)}</div>
    </div>
  );
}
