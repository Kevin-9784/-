/** Procedural weather: climate by latitude/season with persistence. Updated every 3 game hours. */
import type { GameState, Weather, WeatherCond } from './types';
import { allAirports } from './world';
import { rand } from './rng';
import { monthOf } from './time';

export function updateWeather(s: GameState): void {
  const m = monthOf(s.time);
  for (const a of allAirports()) {
    const dyn = s.airports[a.id];
    if (!dyn) continue;
    const w = dyn.weather;
    if (rand(s) < 0.55) continue; // persistence
    const lat = a.lat; const absLat = Math.abs(lat);
    const winter = lat >= 0 ? (m <= 1 || m === 11) : (m >= 5 && m <= 7);
    const summer = lat >= 0 ? (m >= 5 && m <= 8) : (m <= 1 || m === 11);
    const tropical = absLat < 23;
    const r = rand(s);
    let cond: WeatherCond = 'clear'; let sev = 0;
    const pStorm = tropical ? (summer ? 0.1 : 0.05) : summer ? 0.05 : 0.02;
    const pSnow = winter && absLat > 38 ? (absLat > 55 ? 0.12 : 0.06) : 0;
    const pFog = absLat > 30 && !summer ? 0.05 : 0.02;
    const pRain = 0.15; const pWind = absLat > 45 ? 0.06 : 0.03;
    if (r < pStorm) { cond = 'storm'; sev = 0.5 + rand(s) * 0.5; }
    else if (r < pStorm + pSnow) { cond = 'snow'; sev = 0.35 + rand(s) * 0.6; }
    else if (r < pStorm + pSnow + pFog) { cond = 'fog'; sev = 0.3 + rand(s) * 0.6; }
    else if (r < pStorm + pSnow + pFog + pWind) { cond = 'wind'; sev = 0.25 + rand(s) * 0.45; }
    else if (r < pStorm + pSnow + pFog + pWind + pRain) { cond = 'rain'; sev = 0.1 + rand(s) * 0.3; }
    else if (r < 0.6) { cond = 'cloudy'; sev = rand(s) * 0.1; }
    const base = 28 - absLat * 0.55 + (summer ? 8 : winter ? -8 : 0);
    const nw: Weather = {
      cond, severity: Math.round(sev * 100) / 100,
      windKts: Math.round(5 + rand(s) * 15 + (cond === 'storm' || cond === 'wind' ? 20 + rand(s) * 20 : 0)),
      windDir: Math.round(rand(s) * 36) * 10, tempC: Math.round(base + (rand(s) - 0.5) * 8),
    };
    dyn.weather = nw;
    void w;
  }
}
export const WEATHER_ICON: Record<WeatherCond, string> = { clear: '☀', cloudy: '☁', rain: '🌧', storm: '⛈', snow: '❄', fog: '🌫', wind: '💨' };
