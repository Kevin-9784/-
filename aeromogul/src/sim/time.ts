export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;
export const WEEK_MIN = 7 * 1440;

/** Speed table: game seconds per real second. Index 0 = paused. */
export const SPEEDS = [0, 60, 120, 300, 600, 1800, 3600, 14400, 43200];
export const SPEED_LABELS = ['Pause', '1×', '2×', '5×', '10×', '30×', '60×', '240×', '720×'];
export const SPEED_HINT = ['', '1 min/s', '2 min/s', '5 min/s', '10 min/s', '30 min/s', '1 h/s', '4 h/s', '12 h/s'];

export function dayStart(t: number): number { return Math.floor(t / DAY) * DAY; }
/** Monday 00:00 UTC of the week containing t (1970-01-05 was a Monday). */
export function weekStart(t: number): number {
  const MONDAY0 = 4 * DAY; // 1970-01-05
  return Math.floor((t - MONDAY0) / WEEK) * WEEK + MONDAY0;
}
export function weekMinuteOf(t: number): number { return Math.floor((t - weekStart(t)) / MIN); }
export function fmtDate(t: number): string {
  const d = new Date(t);
  return d.toISOString().slice(0, 10);
}
export function fmtDateTime(t: number): string {
  const d = new Date(t);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)}Z`;
}
export function fmtHM(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function fmtTimeUTC(t: number): string { return new Date(t).toISOString().slice(11, 16); }
/** Local clock time for an airport UTC offset (hours). */
export function fmtLocal(t: number, utc: number): string { return fmtTimeUTC(t + utc * HOUR); }
export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function monthOf(t: number): number { return new Date(t).getUTCMonth(); }
export function yearOf(t: number): number { return new Date(t).getUTCFullYear(); }
export function monthKey(t: number): number { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
export function fmtMonthKey(k: number): string {
  const y = Math.floor(k / 12); const m = k % 12;
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m]} ${y}`;
}
