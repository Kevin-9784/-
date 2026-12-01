import { it } from 'vitest';
import { newGame } from '../tests/helpers';
import { advance } from '../src/sim/engine';
import { fmtM } from '../src/sim/finance';
import { allMetrics } from '../src/sim/analytics';
import { cancelStats } from '../src/sim/flights';
import { approveRec } from '../src/sim/advisor';

it('year', () => {
  const s = newGame({ cash: 60e6, startAirport: 'MAN', homeCountry: 'GB', aircraft: [{ typeId: 'AT76', count: 2, ownership: 'leased' }, { typeId: 'A20N', count: 1, ownership: 'leased' }] }, { aiCount: 6 });
  const t0 = Date.now();
  for (let q = 0; q < 8; q++) {
    // let the advisor play: approve all recommendations with actions
    for (const r of [...s.advisor.recs]) if (r.action && r.dept !== 'research') approveRec(s, r.id);
    advance(s, 60 * 24 * 45);
    const m = allMetrics(s);
    console.log(`--- day ${(q + 1) * 45} ${new Date(s.time).toISOString().slice(0, 10)} ms=${Date.now() - t0} flights=${Object.keys(s.flights).length} ac=${Object.keys(s.aircraft).length} events=${s.world.events.map((e) => e.type).join(',')} fuel=${Math.round(s.world.fuel.price)} econ=${s.world.economy.global.toFixed(2)}`);
    for (const x of m) console.log(`${x.isPlayer ? '*' : ' '} ${x.name.padEnd(24)} fleet ${String(x.fleet).padStart(3)} routes ${String(x.routes).padStart(3)} rev30 ${fmtM(x.revenue30).padStart(8)} net30 ${fmtM(x.profit30).padStart(8)} lf ${x.lf.toFixed(2)} cash ${fmtM(s.airlines[x.id].cash).padStart(8)} rep ${x.reputation.toFixed(0)} punct ${x.punctuality.toFixed(0)}`);
  }
  console.log(cancelStats, 'tier', s.progression, 'ach', s.achievements.map((a) => a.id).join(','), 'gameOver', s.gameOver);
  console.log(s.advisor.log.slice(0, 10).map((l) => `${l.title} => ${l.result}`));
});
import { requirements } from '../src/sim/crew';
it('diag', () => {
  const s = newGame({ cash: 60e6, startAirport: 'MAN', homeCountry: 'GB' }, { aiCount: 6 });
  advance(s, 60 * 24 * 120);
  for (const al of Object.values(s.airlines)) {
    const r = requirements(s, al);
    console.log(al.name, 'cancel', al.stats.cancelled, '/', al.stats.flightsTotal, 'cov', JSON.stringify(Object.fromEntries(Object.entries(al.coverage).map(([k, v]) => [k, Math.round(v * 100) / 100]))),
      'pilots', JSON.stringify(Object.fromEntries(Object.entries(al.staff.pilots).map(([k, p]) => [k, `${p.count}/${r.pilots[k]} f${Math.round(p.fatigue)} h${p.hiring.reduce((a, h) => a + h.count, 0)}`]))));
  }
});
it('conn', () => {
  const s = newGame({ cash: 60e6, startAirport: 'MAN', homeCountry: 'GB' }, { aiCount: 6 });
  advance(s, 60 * 24 * 60);
  const by: Record<string, { local: number; conn: number; cap: number }> = {};
  for (const [k, e] of Object.entries(s.marketCache)) {
    const id = k.split('|')[0];
    by[id] ??= { local: 0, conn: 0, cap: 0 };
    by[id].local += e.y + e.j + e.f; by[id].conn += e.conn;
  }
  for (const [id, v] of Object.entries(by)) console.log('CONN', s.airlines[id].name, Math.round(v.local), Math.round(v.conn), s.airlines[id].hubs.join(','));
});
import { cancelStatsBy } from '../src/sim/flights';
it('diag2', () => { for (const [k, v] of Object.entries(cancelStatsBy)) console.log('BY', k, JSON.stringify(v)); });
