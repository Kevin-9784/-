/** Web-Mercator style projection into unit space x∈[0,1], y∈[0,~1] with view transform. */
export interface View { cx: number; cy: number; z: number; w: number; h: number }
const MAXLAT = 82;
export function project(lat: number, lon: number): [number, number] {
  const la = Math.max(-MAXLAT, Math.min(MAXLAT, lat)) * Math.PI / 180;
  const m = Math.log(Math.tan(Math.PI / 4 + la / 2));
  return [(lon + 180) / 360, 0.5 - m / (2 * Math.PI)];
}
export function unproject(x: number, y: number): [number, number] {
  const lon = x * 360 - 180;
  const m = (0.5 - y) * 2 * Math.PI;
  const lat = (2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180 / Math.PI;
  return [lat, ((lon + 540) % 360) - 180];
}
export function toScreen(v: View, ux: number, uy: number): [number, number] { return [(ux - v.cx) * v.z + v.w / 2, (uy - v.cy) * v.z + v.h / 2]; }
export function toUnit(v: View, sx: number, sy: number): [number, number] { return [(sx - v.w / 2) / v.z + v.cx, (sy - v.h / 2) / v.z + v.cy]; }
/** Horizontal world copies (-1,0,1) visible in the viewport. */
export function wraps(v: View): number[] {
  const left = v.cx - v.w / 2 / v.z, right = v.cx + v.w / 2 / v.z;
  const out: number[] = [];
  for (let k = Math.floor(left) - 1; k <= Math.ceil(right); k++) if (k + 1 > left && k < right) out.push(k);
  return out;
}
export function clampView(v: View): View {
  const z = Math.max(v.w / 1.02, Math.min(v.w * 60, v.z));
  const halfH = v.h / 2 / z;
  const y0 = project(MAXLAT, 0)[1], y1 = project(-MAXLAT, 0)[1];
  const cy = halfH * 2 >= (y1 - y0) ? (y0 + y1) / 2 : Math.max(y0 + halfH, Math.min(y1 - halfH, v.cy));
  let cx = v.cx; if (cx < 0) cx += 1; if (cx > 1) cx -= 1;
  return { ...v, z, cy, cx };
}
