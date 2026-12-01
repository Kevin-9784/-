import { useEffect, useMemo, useRef, useState } from 'react';
import { game, onFrame, useGame, navigate, uiState } from '../store';
import { allAirports, ap, category, derived } from '../../sim/world';
import { project, toScreen, toUnit, wraps, clampView, type View } from './projection';
import { getLand } from './land';
import { interpolateGC, bearing, greatCircle } from '../../sim/geo';
import { flightProgress } from '../../sim/flights';
import type { Flight, GameState } from '../../sim/types';
import { WEATHER_ICON } from '../../sim/weather';
import { slotHeadroom } from '../../sim/routes';
import { baseDemand } from '../../sim/demand';

export interface Layers {
  ownRoutes: boolean; compRoutes: boolean; airports: boolean; ownAircraft: boolean; compAircraft: boolean;
  demand: boolean; traffic: boolean; congestion: boolean; weather: boolean; hubs: boolean; kind: 'all' | 'pax' | 'cargo'; minCat: number;
}
export const DEFAULT_LAYERS: Layers = { ownRoutes: true, compRoutes: false, airports: true, ownAircraft: true, compAircraft: true, demand: false, traffic: false, congestion: false, weather: false, hubs: true, kind: 'all', minCat: 3 };
export type Selection = { kind: 'airport'; id: string } | { kind: 'flight'; id: string } | { kind: 'route'; id: string } | null;

interface RouteGeom { id: string; airlineId: string; pts: [number, number][]; kind: 'pax' | 'cargo'; color: string; own: boolean }
const geomCache = new Map<string, [number, number][]>();
function routePts(a: string, b: string): [number, number][] {
  const k = a + b;
  let g = geomCache.get(k);
  if (!g) {
    const A = ap(a), B = ap(b);
    const gc = greatCircle(A.lat, A.lon, B.lat, B.lon, 40);
    let prev = gc[0][1], off = 0;
    g = gc.map(([lat, lon], i) => { if (i && Math.abs(lon - prev) > 180) off += lon < prev ? 360 : -360; prev = lon; return project(lat, lon + off); });
    geomCache.set(k, g);
  }
  return g;
}

export function MapView({ layers, selection, onSelect, focus }: { layers: Layers; selection: Selection; onSelect: (s: Selection) => void; focus?: { id: string; n: number } }) {
  const { s, v } = useGame();
  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>({ cx: project(0, ap(s.airlines[s.playerId].hubs[0]).lon)[0], cy: project(ap(s.airlines[s.playerId].hubs[0]).lat, 0)[1], z: 2400, w: 800, h: 600 });
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const baseDirty = useRef(true);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const hitAircraft = useRef<{ x: number; y: number; id: string }[]>([]);

  const routes = useMemo<RouteGeom[]>(() => Object.values(s.routes).map((r) => {
    const al = s.airlines[r.airlineId];
    return { id: r.id, airlineId: r.airlineId, pts: routePts(r.a, r.b), kind: r.kind, color: al?.colors.primary ?? '#888', own: r.airlineId === s.playerId };
  }), [s, v]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { baseDirty.current = true; }, [v, layers, selection]);
  useEffect(() => {
    if (!focus) return;
    const A = ap(focus.id); if (!A) return;
    const [x, y] = project(A.lat, A.lon);
    viewRef.current = clampView({ ...viewRef.current, cx: x, cy: y, z: Math.max(viewRef.current.z, 3500) });
    baseDirty.current = true;
  }, [focus]);

  // resize
  useEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => {
      if (!baseRef.current || !topRef.current) return;
      const dpr = window.devicePixelRatio || 1;
      for (const c of [baseRef.current!, topRef.current!]) { c.width = el.clientWidth * dpr; c.height = el.clientHeight * dpr; }
      viewRef.current = clampView({ ...viewRef.current, w: el.clientWidth, h: el.clientHeight, z: Math.max(viewRef.current.z, el.clientWidth) });
      baseDirty.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // render loop
  useEffect(() => {
    const draw = () => {
      const st = game(); if (!st || !baseRef.current || !topRef.current) return;
      const view = viewRef.current;
      if (baseDirty.current) { drawBase(baseRef.current!, view, st, layers, routes, selection); baseDirty.current = false; }
      hitAircraft.current = drawTop(topRef.current!, view, st, layers, selection, uiState().renderTime || st.time);
    };
    draw();
    return onFrame(draw);
  }, [layers, routes, selection]);

  const airportsForHit = useMemo(() => allAirports(), [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const hitTest = (mx: number, my: number): Selection => {
    for (const h of hitAircraft.current) if (Math.hypot(h.x - mx, h.y - my) < 9) return { kind: 'flight', id: h.id };
    const view = viewRef.current;
    let best: Selection = null; let bd = 10;
    for (const a of airportsForHit) {
      if (!visibleAirport(s, a.id, layers, view.z)) continue;
      const [ux, uy] = project(a.lat, a.lon);
      for (const k of wraps(view)) {
        const [x, y] = toScreen(view, ux + k, uy);
        const d = Math.hypot(x - mx, y - my);
        if (d < bd) { bd = d; best = { kind: 'airport', id: a.id }; }
      }
    }
    if (best) return best;
    let br: Selection = null; let rd = 6;
    for (const r of routes) {
      if (!routeVisible(r, layers)) continue;
      for (const k of wraps(view)) for (let i = 1; i < r.pts.length; i++) {
        const [x1, y1] = toScreen(view, r.pts[i - 1][0] + k, r.pts[i - 1][1]); const [x2, y2] = toScreen(view, r.pts[i][0] + k, r.pts[i][1]);
        const d = segDist(mx, my, x1, y1, x2, y2);
        if (d < rd) { rd = d; br = { kind: 'route', id: r.id }; }
      }
    }
    return br;
  };
  const onDown = (e: React.MouseEvent) => { drag.current = { x: e.clientX, y: e.clientY, cx: viewRef.current.cx, cy: viewRef.current.cy, moved: false }; };
  const onMove = (e: React.MouseEvent) => {
    const r = wrapRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (drag.current) {
      const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
      viewRef.current = clampView({ ...viewRef.current, cx: drag.current.cx - dx / viewRef.current.z, cy: drag.current.cy - dy / viewRef.current.z });
      baseDirty.current = true; setTip(null);
      return;
    }
    const h = hitTest(mx, my);
    if (!h) { setTip(null); return; }
    setTip({ x: mx + 14, y: my + 10, text: tipText(s, h) });
  };
  const onUp = (e: React.MouseEvent) => {
    const d = drag.current; drag.current = null;
    if (d && !d.moved) {
      const r = wrapRef.current!.getBoundingClientRect();
      onSelect(hitTest(e.clientX - r.left, e.clientY - r.top));
    }
  };
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const view = viewRef.current;
      const [ux, uy] = toUnit(view, mx, my);
      const z = view.z * Math.exp(-e.deltaY * 0.0015);
      const nv = clampView({ ...view, z });
      nv.cx = ux - (mx - nv.w / 2) / nv.z; nv.cy = uy - (my - nv.h / 2) / nv.z;
      viewRef.current = clampView(nv); baseDirty.current = true;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const zoom = (f: number) => { viewRef.current = clampView({ ...viewRef.current, z: viewRef.current.z * f }); baseDirty.current = true; };

  return (
    <div ref={wrapRef} className="map-wrap">
      <canvas ref={baseRef} style={{ position: 'absolute', inset: 0 }} />
      <canvas ref={topRef} className={drag.current ? 'drag' : ''} style={{ position: 'absolute', inset: 0 }} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { drag.current = null; setTip(null); }} />
      {tip && <div className="map-tip" style={{ left: tip.x, top: tip.y }}>{tip.text.split('\n').map((l, i) => <div key={i} className={i ? 'muted' : ''}>{l}</div>)}</div>}
      <div className="map-zoom"><button className="btn sm" onClick={() => zoom(1.5)}>+</button><button className="btn sm" onClick={() => zoom(1 / 1.5)}>−</button></div>
    </div>
  );
}

function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1; const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function routeVisible(r: RouteGeom, L: Layers): boolean {
  if (L.kind !== 'all' && r.kind !== L.kind) return false;
  return r.own ? L.ownRoutes : L.compRoutes;
}
function visibleAirport(s: GameState, id: string, L: Layers, z: number): boolean {
  if (!L.airports) return false;
  const c = category(ap(id));
  const zoomCat = z > 9000 ? 1 : z > 5000 ? 2 : z > 2500 ? 3 : z > 1600 ? 4 : 5;
  const al = s.airlines[s.playerId];
  if (al.hubs.includes(id)) return true;
  return c >= Math.max(L.minCat, zoomCat) || c >= 6;
}
function tipText(s: GameState, h: NonNullable<Selection>): string {
  if (h.kind === 'airport') { const a = ap(h.id); return `${a.id} ${a.name}\n${a.city} · ${derived(s, h.id).catLabel} · ~${a.paxM}M pax/yr`; }
  if (h.kind === 'flight') { const f = s.flights[h.id]; if (!f) return ''; return `${f.flightNo} ${f.from}→${f.to}\n${s.airlines[f.airlineId]?.name} · ${f.status}`; }
  const r = s.routes[h.id]; if (!r) return '';
  return `${r.a} - ${r.b} (${r.distanceKm} km)\n${s.airlines[r.airlineId]?.name}`;
}

/* ------------------------------------------------------------------ drawing */
function drawBase(c: HTMLCanvasElement, v: View, s: GameState, L: Layers, routes: RouteGeom[], sel: Selection): void {
  const ctx = c.getContext('2d')!;
  const dpr = c.width / Math.max(1, v.w);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#050b16'; ctx.fillRect(0, 0, v.w, v.h);
  // graticule
  ctx.strokeStyle = 'rgba(56,90,140,.12)'; ctx.lineWidth = 1;
  const { land, borders, scale } = getLand();
  for (const k of wraps(v)) {
    ctx.save();
    ctx.translate(v.w / 2 + (k - v.cx) * v.z, v.h / 2 - v.cy * v.z);
    ctx.scale(v.z / scale, v.z / scale);
    ctx.fillStyle = '#132038'; ctx.fill(land);
    ctx.lineWidth = scale / v.z * 0.7; ctx.strokeStyle = '#22355a'; ctx.stroke(borders);
    ctx.restore();
    for (let lon = -180; lon <= 180; lon += 30) { const [x] = toScreen(v, project(0, lon)[0] + k, 0); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, v.h); ctx.stroke(); }
  }
  for (let lat = -60; lat <= 60; lat += 30) { const [, y] = toScreen(v, 0, project(lat, 0)[1]); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(v.w, y); ctx.stroke(); }
  const player = s.airlines[s.playerId];
  // demand overlay from selected airport
  const selAirport = sel?.kind === 'airport' ? sel.id : null;
  // routes
  ctx.lineCap = 'round';
  for (const r of routes) {
    if (!routeVisible(r, L)) continue;
    const isSel = sel?.kind === 'route' && sel.id === r.id;
    ctx.strokeStyle = r.own ? (isSel ? '#ffffff' : player.colors.primary === '#ffffff' ? '#38bdf8' : brighten(player.colors.primary)) : hexA(r.color, 0.35);
    ctx.lineWidth = isSel ? 3 : r.own ? 1.8 : 1;
    if (r.kind === 'cargo') ctx.setLineDash([5, 4]); else ctx.setLineDash([]);
    for (const k of wraps(v)) {
      ctx.beginPath();
      r.pts.forEach(([x, y], i) => { const [sx, sy] = toScreen(v, x + k, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  // demand lines from selected airport
  if (L.demand && selAirport) {
    const A = ap(selAirport);
    const cands = allAirports().filter((b) => b.id !== selAirport && category(b) >= 3);
    const list = cands.map((b) => ({ b, d: baseDemand(s, selAirport, b.id).total })).sort((x, y) => y.d - x.d).slice(0, 40);
    const max = list[0]?.d || 1;
    for (const { b, d } of list) {
      const pts = routePts(A.id, b.id);
      ctx.strokeStyle = `rgba(251,191,36,${0.15 + 0.6 * d / max})`; ctx.lineWidth = 0.6 + 2.5 * d / max;
      for (const k of wraps(v)) { ctx.beginPath(); pts.forEach(([x, y], i) => { const [sx, sy] = toScreen(v, x + k, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); }); ctx.stroke(); }
    }
  }
  // airports
  const hubs = new Set(player.hubs);
  ctx.font = '10px Inter, system-ui';
  for (const a of allAirports()) {
    if (!visibleAirport(s, a.id, L, v.z)) continue;
    const [ux, uy] = project(a.lat, a.lon);
    const dyn = s.airports[a.id];
    const cat = category(a);
    for (const k of wraps(v)) {
      const [x, y] = toScreen(v, ux + k, uy);
      if (x < -20 || y < -20 || x > v.w + 20 || y > v.h + 20) continue;
      if (L.traffic) { ctx.fillStyle = 'rgba(56,189,248,.14)'; ctx.beginPath(); ctx.arc(x, y, 2 + Math.sqrt(a.paxM) * 2.2, 0, 7); ctx.fill(); }
      if (L.congestion) {
        const head = slotHeadroom(s, a.id), cap = derived(s, a.id).slotsPerHour;
        const u = 1 - head / Math.max(1, cap);
        ctx.fillStyle = u > 0.85 ? 'rgba(248,113,113,.5)' : u > 0.6 ? 'rgba(251,191,36,.45)' : 'rgba(52,211,153,.35)';
        ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
      }
      const r = cat >= 6 ? 3.2 : cat >= 4 ? 2.4 : 1.7;
      const closed = dyn.closedUntil > s.time;
      ctx.fillStyle = closed ? '#f87171' : dyn.ownerId === s.playerId ? '#a78bfa' : '#9fb3d6';
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      if (L.hubs && hubs.has(a.id)) { ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.stroke(); }
      if (selAirport === a.id) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.stroke(); }
      if (L.weather && dyn.weather.severity > 0.35) { ctx.fillStyle = '#fde68a'; ctx.fillText(WEATHER_ICON[dyn.weather.cond], x + 5, y - 5); }
      if (v.z > 2200 && (cat >= 6 || v.z > 5000 || hubs.has(a.id))) { ctx.fillStyle = hubs.has(a.id) ? '#b5e4fb' : '#6f82a6'; ctx.fillText(a.id, x + r + 3, y + 3); }
    }
  }
}
function drawTop(c: HTMLCanvasElement, v: View, s: GameState, L: Layers, sel: Selection, now: number): { x: number; y: number; id: string }[] {
  const ctx = c.getContext('2d')!;
  const dpr = c.width / Math.max(1, v.w);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, v.w, v.h);
  const hits: { x: number; y: number; id: string }[] = [];
  const player = s.playerId;
  for (const f of Object.values(s.flights) as Flight[]) {
    if (!f.takeoff || now < f.takeoff || now >= f.landing) continue;
    const own = f.airlineId === player;
    if (own ? !L.ownAircraft : !L.compAircraft) continue;
    if (L.kind !== 'all' && (L.kind === 'cargo') !== (f.kind === 'cargo')) continue;
    const A = ap(f.from), B = ap(f.to);
    const p = flightProgress(f, now);
    const [lat, lon] = interpolateGC(A.lat, A.lon, B.lat, B.lon, p);
    const [lat2, lon2] = interpolateGC(A.lat, A.lon, B.lat, B.lon, Math.min(1, p + 0.01));
    const brg = bearing(lat, lon, lat2, lon2) * Math.PI / 180;
    const [ux, uy] = project(lat, lon);
    const color = own ? '#ffffff' : s.airlines[f.airlineId]?.colors.primary ?? '#999';
    const size = own ? 6 : 4.5;
    for (const k of wraps(v)) {
      const [x, y] = toScreen(v, ux + k, uy);
      if (x < -10 || y < -10 || x > v.w + 10 || y > v.h + 10) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(brg);
      ctx.fillStyle = f.status === 'emergency' ? '#f87171' : color;
      ctx.strokeStyle = '#050b16'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * 0.75, size * 0.8); ctx.lineTo(0, size * 0.35); ctx.lineTo(-size * 0.75, size * 0.8); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      if (sel?.kind === 'flight' && sel.id === f.id) { ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.stroke(); }
      hits.push({ x, y, id: f.id });
    }
  }
  return hits;
}
function hexA(hex: string, a: number): string {
  const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function brighten(hex: string): string {
  const h = hex.replace('#', ''); const n = parseInt(h, 16);
  const f = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.35));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
export { navigate };
