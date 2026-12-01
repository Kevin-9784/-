/**
 * Built-in AI management advisor. A rule-based, data-driven recommendation engine: every recommendation
 * is computed from live simulation data (route results, demand model, fleet, staff, finance, research).
 * No external API is required. Actions are only executed after explicit player approval.
 */
import { AIRCRAFT_TYPES } from '../data/aircraft';
import type { AdvisorAction, AdvisorDept, AdvisorRec, Aircraft, Airline, GameState } from './types';
import { allAirports, ap, airportDist, category } from './world';
import { acType } from './perf';
import { closeRoute, createRoute, evaluateRoute, maxRoundTripsPerDay, routeAircraft, routeStats, type RouteEvaluation } from './routes';
import { optimizePrice } from './pricing';
import { canLease, leaseAircraft, leaseQuote, disposeAircraft, disposalQuote, aircraftMarketValue } from './market';
import { checkStatus, checkCapable, startCheck, CHECK_LABEL, checkCost } from './maintenance';
import { requirements, hire, available, pilotPool, setSalary, GROUP_LABEL, RECRUIT_COST } from './crew';
import { borrowingCapacity, fmtM, incomeStatement, sumCategories, takeLoan, repayLoan, loanRate } from './finance';
import { launchCampaign, campaignEffect } from './reputation';
import { TECHS, techAvailable, maxConcurrentResearch, TECH_BY_ID } from './research';
import { startResearch } from './researchActions';
import { addHub } from './infrastructure';
import { autoSchedule, applySchedule, validateSchedule, scheduleHasErrors, weeklyBlockHours } from './schedule';
import { buyHedge, hedgeQuote, fuelForecast } from './economy';
import { monthlyFuelT } from './events';
import { checkRights } from './regulation';
import { DAY } from './time';
import { newId } from './rng';
import { addNews } from './news';

type Draft = Omit<AdvisorRec, 'id' | 'createdAt' | 'status'>;

/* ------------------------------------------------------------------ voice */
function voice(s: GameState, text: string): string {
  const p = s.settings.advisor;
  let t = text;
  if (p.formality < 0.35) t = t.replace(/^I recommend/, "Let's").replace(/^Recommendation:/, 'Idea:');
  if (p.tone === 'optimistic') t = t.replace(/\.$/, ' - a solid opportunity.');
  if (p.tone === 'cautious') t = t.replace(/\.$/, ', but proceed carefully.');
  if (p.tone === 'blunt') t = t.replace(/^I recommend (that you )?/, '').replace(/^(.)/, (m) => m.toUpperCase());
  return t;
}
function trimReasons(s: GameState, r: string[]): string[] {
  const d = s.settings.advisor.detail;
  const n = d === 'summary' ? 1 : d === 'standard' ? 3 : 10;
  return r.slice(0, Math.max(1, Math.round(n * (1.2 - s.settings.advisor.conciseness * 0.4))));
}
const pct = (x: number) => `${Math.round(x * 100)}%`;

/* ------------------------------------------------------------------ analysis */
function routeOpportunity(s: GameState, al: Airline, ac: Aircraft | null, typeId: string, sample = 30): RouteEvaluation | null {
  const t = AIRCRAFT_TYPES[typeId];
  const bases = ac?.location ? [ac.location] : al.hubs;
  let best: RouteEvaluation | null = null;
  for (const base of bases) {
    const served = new Set(Object.values(s.routes).filter((r) => r.airlineId === al.id).flatMap((r) => (r.a === base ? [r.b] : r.b === base ? [r.a] : [])));
    const cands = allAirports().filter((a) => a.id !== base && !served.has(a.id) && category(a) >= 2 && airportDist(base, a.id) >= 200 && airportDist(base, a.id) <= t.rangeKm * 0.95)
      .sort((a, b) => b.paxM / Math.sqrt(airportDist(base, b.id) + 300) - a.paxM / Math.sqrt(airportDist(base, a.id) + 300)).slice(0, sample);
    for (const c of cands) {
      const rights = checkRights(s, al, base, c.id);
      if (rights.status === 'prohibited' || rights.status === 'denied') continue;
      const max = Math.max(1, Math.min(3, maxRoundTripsPerDay(s, t, al.id, base, c.id)));
      for (let f = 1; f <= max; f++) {
        const e = evaluateRoute(s, al.id, base, c.id, typeId, f, ac?.cabin);
        if (!e.feasible || e.aircraftNeeded > 1) break;
        if (!best || e.profitWeek > best.profitWeek) best = e;
      }
    }
  }
  return best;
}

export function runAdvisor(s: GameState, deep = false): void {
  const al = s.airlines[s.playerId];
  if (!al) return;
  const drafts: Draft[] = [];
  const fleet = Object.values(s.aircraft).filter((a) => a.ownerId === al.id);
  const routes = Object.values(s.routes).filter((r) => r.airlineId === al.id);
  const inc30 = incomeStatement(sumCategories(al, 30));
  const dailyBurn = Math.max(1, inc30.opex / 30);

  // ---- ROUTES: idle aircraft -> best route
  const idle = fleet.filter((a) => !a.schedule.length && a.status !== 'delivery' && a.location);
  for (const ac of idle.slice(0, deep ? 3 : 1)) {
    const e = routeOpportunity(s, al, ac, ac.typeId, deep ? 40 : 22);
    if (e && e.profitWeek > 0) {
      drafts.push({
        dept: 'routes', key: `open:${ac.id}`, priority: 80,
        title: `Deploy idle ${acType(ac).model} ${ac.registration} on ${e.from}-${e.to}`,
        recommendation: voice(s, `I recommend opening ${e.from}-${e.to} with ${e.roundTripsPerDay} daily round trip(s) using ${ac.registration}.`),
        reasoning: trimReasons(s, [
          `${ac.registration} has no schedule and costs money every day it sits idle.`,
          `The demand model estimates ${Math.round(e.demandDaily)} daily O&D passengers between ${ap(e.from).city} and ${ap(e.to).city}.`,
          `Expected load factor ${pct(e.lf)} versus break-even ${pct(e.breakEvenLF)}.`,
          e.competitors ? `${e.competitors} competitor(s) operate ${Math.round(e.competitorFreq)} weekly flights here.` : 'No competitor currently serves this market nonstop.',
        ]),
        data: [
          { label: 'Distance', value: `${e.distanceKm} km` }, { label: 'Block time', value: `${Math.round(e.blockMin)} min` },
          { label: 'Revenue / week', value: fmtM(e.revenueWeek) }, { label: 'Cost / week', value: fmtM(e.costWeek) },
          { label: 'Slots', value: `${e.slotsFrom} / ${e.slotsTo} free per peak hour` }, { label: 'Rights', value: e.rights.status === 'ok' ? 'Granted' : e.rights.reason },
        ],
        benefit: `${fmtM(e.profitWeek)} estimated profit per week`, cost: e.rights.status === 'needs_permit' ? `Permit ${fmtM(e.rights.permitCost ?? 0)}` : 'No upfront cost',
        risks: e.riskFactors.length ? e.riskFactors : ['Competitors may respond with lower fares'], confidence: e.confidence, horizon: '4-8 weeks to mature',
        assumptions: e.assumptions, preview: `Weekly: ${e.weeklyFlights} flights, ~${Math.round(e.paxPerFlight)} pax/flight, profit ${fmtM(e.profitWeek)}.`,
        action: { type: 'open_route', from: e.from, to: e.to, aircraftId: ac.id, roundTrips: e.roundTripsPerDay },
      });
    } else if (fleet.length > 1 && idle.length > 0 && s.time - ac.acquiredAt > 14 * DAY) {
      const q = disposalQuote(s, ac);
      drafts.push({
        dept: 'fleet', key: `dispose:${ac.id}`, priority: 45,
        title: `No profitable use found for ${ac.registration}`,
        recommendation: voice(s, `I recommend ${ac.ownership === 'leased' ? 'returning' : 'selling'} ${ac.registration} (${acType(ac).model}).`),
        reasoning: trimReasons(s, ['The aircraft has been idle for over two weeks.', 'No candidate route from its current location shows a positive expected profit.']),
        data: [{ label: 'Proceeds', value: fmtM(q.proceeds) }, { label: 'Ownership', value: ac.ownership }],
        benefit: ac.ownership === 'leased' ? `Saves ${fmtM(ac.lease?.monthly ?? 0)} per month` : `Releases ${fmtM(q.proceeds)} cash`, cost: q.kind === 'return' ? `Early return penalty ${fmtM(q.earlyPenalty)}` : 'Loss of capacity',
        risks: ['You may need capacity again when demand recovers'], confidence: 0.6, horizon: 'Immediate', assumptions: ['Current market valuation'],
        preview: `Fleet shrinks to ${fleet.length - 1} aircraft.`, action: { type: 'sell_aircraft', aircraftId: ac.id },
      });
    }
  }
  // ---- ROUTES: unprofitable routes
  for (const r of routes) {
    if (s.time - r.openedAt < 30 * DAY) continue;
    const st = routeStats(r, 30);
    if (st.flights >= 10 && st.profit < 0 && st.lf < 0.6) {
      drafts.push({
        dept: 'routes', key: `close:${r.id}`, priority: 70,
        title: `Route ${r.a}-${r.b} is losing money`,
        recommendation: voice(s, `I recommend closing ${r.a}-${r.b} or cutting fares; it lost ${fmtM(-st.profit)} in the last 30 days.`),
        reasoning: trimReasons(s, [`Load factor ${pct(st.lf)} over ${st.flights} flights.`, `Revenue ${fmtM(st.rev)} vs cost ${fmtM(st.cost)}.`, 'Aircraft could be redeployed to a better market.']),
        data: [{ label: '30-day profit', value: fmtM(st.profit) }, { label: 'Load factor', value: pct(st.lf) }, { label: 'Passengers', value: st.pax.toLocaleString() }],
        benefit: `Avoid ~${fmtM(-st.profit)} monthly losses`, cost: 'Lost network connectivity', risks: ['Connecting traffic on other routes may decline'], confidence: 0.7, horizon: 'Immediate',
        assumptions: ['Past 30 days are representative'], preview: 'Aircraft on this route become idle and can be redeployed.', action: { type: 'close_route', routeId: r.id },
      });
    }
    // pricing
    if (st.flights >= 6 && (st.lf > 0.93 || (st.lf < 0.62 && st.lf > 0))) {
      const opt = optimizePrice(s, r.id);
      if (opt && Math.abs(opt.y - r.priceY) >= 0.05 && opt.profitWeek > opt.currentProfitWeek + 2000) {
        drafts.push({
          dept: 'routes', key: `price:${r.id}`, priority: 60,
          title: `${st.lf > 0.9 ? 'Raise' : 'Adjust'} fares on ${r.a}-${r.b}`,
          recommendation: voice(s, `I recommend setting economy fares to ${pct(opt.y)} of the reference (now ${pct(r.priceY)}).`),
          reasoning: trimReasons(s, [`Current load factor is ${pct(st.lf)}.`, st.lf > 0.9 ? 'Flights are nearly full - passengers are being turned away (spill).' : 'Seats are going empty at current fares.', 'Price optimisation used the passenger choice model including competitor fares.']),
          data: [{ label: 'Current profit/week', value: fmtM(opt.currentProfitWeek) }, { label: 'Expected profit/week', value: fmtM(opt.profitWeek) }, { label: 'Expected load factor', value: pct(opt.lf) }],
          benefit: `+${fmtM(opt.profitWeek - opt.currentProfitWeek)} per week`, cost: 'None', risks: ['Competitors may react'], confidence: 0.65, horizon: '1-2 weeks',
          assumptions: ['Competitor fares unchanged'], preview: `Y ${pct(opt.y)}, J ${pct(opt.j)}, F ${pct(opt.f)}`, action: { type: 'set_price', routeId: r.id, y: opt.y, j: opt.j, f: opt.f },
        });
      }
    }
  }
  // ---- FLEET: growth
  const lf30 = (() => { let p = 0, c = 0; for (const r of routes) { const x = routeStats(r, 30); p += x.pax; c += x.cap; } return c ? p / c : 0; })();
  if (deep && routes.length >= 2 && lf30 > 0.82 && al.cash > 15e6 && inc30.ebitda > 0) {
    const typeCount: Record<string, number> = {};
    for (const a of fleet) typeCount[a.typeId] = (typeCount[a.typeId] ?? 0) + 1;
    const typeId = Object.entries(typeCount).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (typeId && !canLease(s, AIRCRAFT_TYPES[typeId], al)) {
      const e = routeOpportunity(s, al, null, typeId, 25);
      const q = leaseQuote(s, AIRCRAFT_TYPES[typeId], 72);
      if (e && e.profitWeek > q.monthly / 4.35 * 0.2) {
        drafts.push({
          dept: 'fleet', key: `grow:${typeId}`, priority: 55,
          title: `Grow the fleet: lease another ${AIRCRAFT_TYPES[typeId].model}`,
          recommendation: voice(s, `I recommend leasing one more ${AIRCRAFT_TYPES[typeId].model} and opening ${e.from}-${e.to}.`),
          reasoning: trimReasons(s, [`Network load factor is ${pct(lf30)} - you are capacity constrained.`, `Best new market found: ${e.from}-${e.to} (${Math.round(e.demandDaily)} daily O&D passengers).`, 'Leasing keeps capital free for growth.']),
          data: [{ label: 'Lease / month', value: fmtM(q.monthly) }, { label: 'Deposit', value: fmtM(q.deposit) }, { label: 'Expected route profit / week', value: fmtM(e.profitWeek) }],
          benefit: `${fmtM(e.profitWeek * 4.35)} per month (after lease cost)`, cost: `${fmtM(q.deposit + q.monthly)} upfront`, risks: e.riskFactors.length ? e.riskFactors : ['Demand may soften'],
          confidence: e.confidence * 0.9, horizon: '1-3 months', assumptions: e.assumptions, preview: `Fleet grows to ${fleet.length + 1}.`,
          action: { type: 'open_route', from: e.from, to: e.to, typeId, acquire: 'lease', roundTrips: e.roundTripsPerDay },
        });
      }
    }
  }
  // ---- FLEET: old aircraft
  for (const ac of fleet) {
    const age = (s.time - ac.builtAt) / (365.25 * DAY);
    if (age > 22 && ac.ownership !== 'leased') {
      drafts.push({
        dept: 'fleet', key: `replace:${ac.id}`, priority: 35, title: `Plan replacement for ${ac.registration} (${age.toFixed(0)} years)`,
        recommendation: voice(s, `I recommend replacing ${ac.registration}: maintenance costs and failure rates rise sharply with age.`),
        reasoning: trimReasons(s, [`Age ${age.toFixed(1)} years, condition ${Math.round(ac.condition)}%.`, 'Older airframes burn more fuel and need costlier heavy checks.']),
        data: [{ label: 'Market value', value: fmtM(aircraftMarketValue(s, ac)) }, { label: '30-day result', value: fmtM(ac.stats30.revenue - ac.stats30.cost) }],
        benefit: 'Lower maintenance and fuel cost, better reliability', cost: 'Replacement aircraft cost', risks: ['Capital outlay'], confidence: 0.55, horizon: '3-12 months',
        assumptions: ['Current maintenance cost trends continue'], preview: 'Sell now and acquire a newer aircraft in the Aircraft Market.', action: { type: 'sell_aircraft', aircraftId: ac.id },
      });
    }
  }
  // ---- SCHEDULING: low utilisation
  for (const ac of fleet) {
    if (!ac.schedule.length) continue;
    const util = weeklyBlockHours(s, ac) / 7;
    const t = acType(ac);
    if (util < (t.category === 'widebody' || t.category === 'jumbo' ? 9 : 6) && ac.schedule.every((l) => l.routeId === ac.schedule[0].routeId) && ac.schedule[0].routeId) {
      const r = s.routes[ac.schedule[0].routeId];
      const maxRt = maxRoundTripsPerDay(s, t, al.id, r.a, r.b);
      const current = Math.round(ac.schedule.length / 14);
      if (r && maxRt > current) {
        const st = routeStats(r, 21);
        if (st.lf > 0.7 || st.flights < 4) {
          const e = evaluateRoute(s, al.id, r.a, r.b, ac.typeId, current + 1, ac.cabin);
          drafts.push({
            dept: 'scheduling', key: `util:${ac.id}`, priority: 40, title: `${ac.registration} flies only ${util.toFixed(1)} h/day`,
            recommendation: voice(s, `I recommend adding a daily round trip on ${r.a}-${r.b} (to ${current + 1}x daily).`),
            reasoning: trimReasons(s, ['Aircraft ownership and crew costs are fixed; higher utilisation spreads them over more flights.', `Route load factor is ${pct(st.lf)}.`]),
            data: [{ label: 'Utilisation', value: `${util.toFixed(1)} h/day` }, { label: 'Estimated weekly profit at new frequency', value: fmtM(e.profitWeek) }],
            benefit: `${fmtM(e.profitWeek)} per week at higher frequency`, cost: 'More crew hours', risks: ['Lower load factor per flight'], confidence: 0.6, horizon: '2-4 weeks',
            assumptions: e.assumptions, preview: `${(current + 1) * 14} flights/week`, action: { type: 'open_route', from: r.a, to: r.b, aircraftId: ac.id, roundTrips: current + 1 },
          });
        }
      }
    }
  }
  // ---- MAINTENANCE
  for (const ac of fleet) {
    const sts = checkStatus(s, ac);
    const heavy = sts.find((c) => (c.type === 'C' || c.type === 'D') && c.pct > 0.92);
    if (heavy && ac.status === 'active' && !s.settings.autoMaintenance) {
      const cap = ac.location ? checkCapable(s, ac.location, heavy.type, al.id) : { ok: false, own: false };
      drafts.push({
        dept: 'maintenance', key: `check:${ac.id}:${heavy.type}`, priority: heavy.overdue ? 90 : 65,
        title: `${ac.registration} ${heavy.type}-check ${heavy.overdue ? 'OVERDUE' : 'due soon'}`,
        recommendation: voice(s, cap.ok ? `I recommend starting the ${CHECK_LABEL[heavy.type]} now at ${ac.location}.` : `I recommend ferrying ${ac.registration} to a major airport with heavy maintenance facilities.`),
        reasoning: trimReasons(s, [`Interval used: ${heavy.label}.`, 'Overdue checks sharply increase failure probability and the regulator will ground the aircraft.']),
        data: [{ label: 'Estimated cost', value: fmtM(checkCost(s, ac, heavy.type)) }, { label: 'Condition', value: `${Math.round(ac.condition)}%` }],
        benefit: 'Restores condition and reliability; avoids forced grounding', cost: fmtM(checkCost(s, ac, heavy.type)), risks: ['Scheduled flights during downtime will be cancelled unless a spare aircraft is available'],
        confidence: 0.9, horizon: 'Now', assumptions: [], preview: `${ac.registration} unavailable for the check duration.`, action: cap.ok ? { type: 'schedule_check', aircraftId: ac.id, check: heavy.type } : undefined,
      });
    }
  }
  // ---- STAFFING
  const req = requirements(s, al);
  for (const [fam, need] of Object.entries(req.pilots)) {
    const p = pilotPool(al, fam);
    const incoming = p.hiring.reduce((a, h) => a + h.count, 0);
    const gap = Math.ceil(need * 1.05) - available(p) - incoming;
    if (gap > 0 && !s.settings.autoHR) drafts.push({
      dept: 'staffing', key: `hire:pilots:${fam}`, priority: 85, title: `Pilot shortage on ${fam} fleet`,
      recommendation: voice(s, `I recommend hiring ${gap} ${fam}-rated pilots.`),
      reasoning: trimReasons(s, [`Schedules require ${need} pilots; ${available(p)} are available and ${incoming} are joining.`, 'Shortages cause crew-related cancellations and rising fatigue.']),
      data: [{ label: 'Coverage', value: pct(al.coverage['pilots:' + fam] ?? 1) }, { label: 'Fatigue', value: `${Math.round(p.fatigue)}` }],
      benefit: 'Fewer cancellations, lower fatigue', cost: `${fmtM(gap * RECRUIT_COST.pilots)} recruitment + salaries`, risks: ['Higher payroll'], confidence: 0.9, horizon: '3 weeks (recruitment time)',
      assumptions: ['Current schedules'], preview: `${available(p) + incoming + gap} pilots after hiring.`, action: { type: 'hire', group: 'pilots:' + fam, count: gap },
    });
  }
  for (const g of ['cabin', 'mechanics', 'ground'] as const) {
    const need = req[g]; const p = al.staff[g];
    const incoming = p.hiring.reduce((a, h) => a + h.count, 0);
    const gap = Math.ceil(need * 1.05) - p.count - incoming;
    if (gap > 0 && !s.settings.autoHR) drafts.push({
      dept: 'staffing', key: `hire:${g}`, priority: g === 'cabin' ? 75 : 60, title: `${GROUP_LABEL[g]} understaffed`,
      recommendation: voice(s, `I recommend hiring ${gap} ${GROUP_LABEL[g].toLowerCase()}.`),
      reasoning: trimReasons(s, [`Requirement ${need}, current ${p.count}, joining ${incoming}.`, g === 'mechanics' ? 'Too few mechanics slow checks and raise failure rates.' : g === 'ground' ? 'Ground staff shortages delay turnarounds.' : 'Cabin crew shortages cause cancellations.']),
      data: [{ label: 'Coverage', value: pct(al.coverage[g] ?? 1) }], benefit: 'Operational stability', cost: fmtM(gap * RECRUIT_COST[g]), risks: [], confidence: 0.85, horizon: '1-2 weeks',
      assumptions: [], preview: `${p.count + incoming + gap} staff`, action: { type: 'hire', group: g, count: gap },
    });
  }
  for (const g of ['cabin', 'mechanics', 'ground'] as const) {
    const p = al.staff[g];
    if (p.count > 10 && p.morale < 48) drafts.push({
      dept: 'staffing', key: `morale:${g}`, priority: 50, title: `Low morale among ${GROUP_LABEL[g].toLowerCase()}`,
      recommendation: voice(s, `I recommend a 5% pay rise for ${GROUP_LABEL[g].toLowerCase()}.`),
      reasoning: trimReasons(s, [`Morale is ${Math.round(p.morale)}%. Low morale increases resignations and the risk of industrial action.`]),
      data: [{ label: 'Salary level', value: pct(p.salaryMult) }], benefit: 'Retention, service quality', cost: 'Higher payroll', risks: [], confidence: 0.7, horizon: '1 month',
      assumptions: [], preview: `Salary level to ${pct(p.salaryMult * 1.05)}`, action: { type: 'raise_salaries', group: g, pct: 5 },
    });
  }
  // ---- FINANCE
  const runwayDays = al.cash / dailyBurn;
  if (al.cash < 0 || (runwayDays < 25 && inc30.ebitda < 0)) {
    const cap = borrowingCapacity(s, al);
    const amount = Math.min(cap, Math.max(2e6, dailyBurn * 60));
    if (amount > 0) drafts.push({
      dept: 'finance', key: 'liquidity', priority: 95, title: 'Liquidity warning',
      recommendation: voice(s, `I recommend securing a ${fmtM(amount)} loan to cover about two months of costs.`),
      reasoning: trimReasons(s, [`Cash covers ${Math.max(0, Math.round(runwayDays))} days of operating costs.`, `30-day EBITDA is ${fmtM(inc30.ebitda)}.`, 'Overdrafts are charged at a punitive rate and damage your credit rating.']),
      data: [{ label: 'Cash', value: fmtM(al.cash) }, { label: 'Rate', value: `${loanRate(s, al).toFixed(2)}%` }, { label: 'Credit rating', value: al.finance.creditRating }],
      benefit: 'Avoid overdraft and bankruptcy risk', cost: `Interest ~${fmtM(amount * loanRate(s, al) / 100)} per year`, risks: ['Higher leverage'], confidence: 0.85, horizon: 'Immediate',
      assumptions: ['Lenders approve at current rating'], preview: `Cash +${fmtM(amount)}`, action: { type: 'take_loan', amount, months: 36 },
    });
  }
  const expensive = al.loans.filter((l) => l.kind !== 'aircraft').sort((a, b) => b.ratePct - a.ratePct)[0];
  if (expensive && al.cash > dailyBurn * 90 + expensive.balance && inc30.ebitda > 0) drafts.push({
    dept: 'finance', key: `repay:${expensive.id}`, priority: 30, title: `Repay ${expensive.label}`,
    recommendation: voice(s, `I recommend repaying ${expensive.label} (${expensive.ratePct.toFixed(2)}%) early.`),
    reasoning: trimReasons(s, ['You have cash well beyond 90 days of costs.', 'Repaying expensive debt improves the credit rating and saves interest.']),
    data: [{ label: 'Balance', value: fmtM(expensive.balance) }], benefit: `Saves ~${fmtM(expensive.balance * expensive.ratePct / 100)} per year`, cost: fmtM(expensive.balance), risks: ['Less cash buffer'],
    confidence: 0.75, horizon: 'Immediate', assumptions: [], preview: 'Debt reduced', action: { type: 'repay_loan', loanId: expensive.id, amount: expensive.balance },
  });
  const fuelT = monthlyFuelT(s, al);
  const hedged = al.hedges.filter((h) => h.endAt > s.time).reduce((a, h) => a + h.pct, 0);
  const fc = fuelForecast(s, 90);
  if (fuelT > 50 && hedged < 0.25 && fc[fc.length - 1].mid > s.world.fuel.price * 1.03) {
    const q = hedgeQuote(s, 6);
    drafts.push({
      dept: 'finance', key: 'hedge', priority: 35, title: 'Consider fuel hedging',
      recommendation: voice(s, `I recommend hedging 40% of fuel for 6 months at $${q.price}/t.`),
      reasoning: trimReasons(s, [`Fuel is $${Math.round(s.world.fuel.price)}/t and the forecast points to $${Math.round(fc[fc.length - 1].mid)}/t in 90 days.`, `You burn ~${Math.round(fuelT)} t per month and only ${pct(hedged)} is hedged.`]),
      data: [{ label: 'Hedge price', value: `$${q.price}/t` }], benefit: 'Protection against price spikes', cost: `Arrangement fee ~${fmtM(fuelT * 6 * 0.4 * q.price * q.feePct)}`,
      risks: ['If prices fall you pay more than spot - hedging is insurance, not profit'], confidence: 0.5, horizon: '6 months', assumptions: ['Mean-reverting fuel forecast'], preview: '40% cover for 6 months',
      action: { type: 'hedge', pct: 0.4, months: 6 },
    });
  }
  // ---- MARKETING
  if (al.reputation.awareness < 40 && al.cash > 5e6 && fleet.length > 0) {
    const budget = Math.round(Math.max(5000, Math.min(60000, al.cash / 600)) / 1000) * 1000;
    const eff = campaignEffect(s, al, 'global', budget);
    drafts.push({
      dept: 'marketing', key: 'awareness', priority: 40, title: 'Brand awareness is low',
      recommendation: voice(s, `I recommend a 30-day brand campaign at ${fmtM(budget)}/day.`),
      reasoning: trimReasons(s, [`Awareness is ${Math.round(al.reputation.awareness)}/100; unknown airlines win fewer bookings.`, `Campaign effect on passenger choice: +${eff.toFixed(2)} utility.`]),
      data: [{ label: 'Awareness', value: `${Math.round(al.reputation.awareness)}` }], benefit: 'Higher market share on all routes', cost: fmtM(budget * 30), risks: ['Diminishing returns'],
      confidence: 0.55, horizon: '1-2 months', assumptions: [], preview: 'Awareness rises over the campaign', action: { type: 'campaign', kind: 'global', target: 'global', budgetPerDay: budget, days: 30 },
    });
  }
  // ---- AIRPORTS
  const airportRouteCount: Record<string, number> = {};
  for (const r of routes) { airportRouteCount[r.a] = (airportRouteCount[r.a] ?? 0) + 1; airportRouteCount[r.b] = (airportRouteCount[r.b] ?? 0) + 1; }
  const hubCand = Object.entries(airportRouteCount).filter(([id, n]) => n >= 4 && !al.hubs.includes(id)).sort((a, b) => b[1] - a[1])[0];
  if (hubCand) drafts.push({
    dept: 'airports', key: `hub:${hubCand[0]}`, priority: 45, title: `Make ${hubCand[0]} a hub`,
    recommendation: voice(s, `I recommend designating ${ap(hubCand[0]).name} as a hub.`),
    reasoning: trimReasons(s, [`You already operate ${hubCand[1]} routes there.`, 'Hubs receive a connection bonus that converts O&D demand into connecting traffic.']),
    data: [{ label: 'Routes', value: String(hubCand[1]) }], benefit: 'More connecting passengers', cost: 'Setup and monthly hub fees', risks: [], confidence: 0.6, horizon: '1 month',
    assumptions: [], preview: 'Connecting traffic increases', action: { type: 'add_hub', airport: hubCand[0] },
  });
  // ---- RESEARCH
  if (s.research.active.length < maxConcurrentResearch(s) && al.staff.research.count >= 5 && al.cash > 8e6) {
    const fuelShare = -(sumCategories(al, 30).fuel ?? 0) / Math.max(1, inc30.opex);
    const scored = TECHS.filter((t) => techAvailable(s, t.id)).map((t) => {
      let v = (t.effects.fuel ?? 0) * fuelShare * 400 + (t.effects.pricing ?? 0) * 300 + (t.effects.maint ?? 0) * 150 + (t.effects.reliability ?? 0) * 60 + (t.effects.turnaround ?? 0) * 100 + (t.effects.delay ?? 0) * 80 + (t.effects.demand ?? 0) * 400 + (t.effects.crew ?? 0) * 150;
      v += (t.effects.satisfaction ?? 0) * 2 + (t.effects.ancillary ?? 0) * 40 + (t.effects.cargo ?? 0) * 40 + (t.effects.marketing ?? 0) * 30;
      return { t, v: v / t.costM };
    }).sort((a, b) => b.v - a.v);
    const best = scored[0];
    if (best) drafts.push({
      dept: 'research', key: `research:${best.t.id}`, priority: 30, title: `Research: ${best.t.name}`,
      recommendation: voice(s, `I recommend starting "${best.t.name}".`), reasoning: trimReasons(s, [best.t.description, `Fuel is ${pct(fuelShare)} of your operating costs.`, 'Ranked by benefit per research dollar for your current cost structure.']),
      data: Object.entries(best.t.effects).map(([k, v]) => ({ label: k, value: typeof v === 'number' && v < 1 ? `${(v * 100).toFixed(1)}%` : String(v) })),
      benefit: 'Permanent efficiency gain', cost: `${fmtM(best.t.costM * 1e6)} over ${best.t.days} days`, risks: ['Funding is consumed whether or not you use the benefit'], confidence: 0.75, horizon: `${best.t.days} days`,
      assumptions: ['Research staff level stays the same'], preview: best.t.name, action: { type: 'research', techId: best.t.id },
    });
  } else if (al.staff.research.count < 5 && fleet.length >= 4 && al.cash > 10e6) drafts.push({
    dept: 'research', key: 'research_staff', priority: 25, title: 'Set up an R&D department',
    recommendation: voice(s, 'I recommend hiring 8 R&D specialists to unlock research projects.'), reasoning: trimReasons(s, ['Research needs at least 5 specialists.', 'Early fuel and turnaround technologies pay back quickly.']),
    data: [], benefit: 'Access to the technology tree', cost: fmtM(8 * RECRUIT_COST.research), risks: ['Additional payroll'], confidence: 0.7, horizon: '3 weeks', assumptions: [], preview: '8 R&D specialists',
    action: { type: 'hire', group: 'research', count: 8 },
  });
  // ---- OPERATIONS
  if (al.reputation.punctuality < 70 && al.stats.flightsTotal > 50) drafts.push({
    dept: 'operations', key: 'punctuality', priority: 55, title: `Punctuality is ${Math.round(al.reputation.punctuality)}%`,
    recommendation: voice(s, 'I recommend adding 10-15 minutes of turnaround buffer to tight rotations and checking crew coverage.'),
    reasoning: trimReasons(s, ['Late inbound aircraft propagate delays through the day.', 'Poor punctuality lowers demand from business travellers.']),
    data: [{ label: 'On-time rate', value: pct(al.rolling.onTimeRate) }], benefit: 'Higher reputation and demand', cost: 'Slightly lower utilisation', risks: [], confidence: 0.6, horizon: '1 month', assumptions: [],
    preview: 'Use the Timetable auto-scheduler with a larger buffer.',
  });

  // merge into state
  const open = new Map(s.advisor.recs.filter((r) => r.status === 'open').map((r) => [r.key, r]));
  const now = s.time;
  const fresh: AdvisorRec[] = [];
  for (const d of drafts) {
    const prev = open.get(d.key);
    if (prev) { Object.assign(prev, d); fresh.push(prev); open.delete(d.key); }
    else if (!s.advisor.log.some((l) => l.key === d.key && now - l.createdAt < 10 * DAY && (l.status === 'rejected' || l.status === 'ignored'))) fresh.push({ ...d, id: newId(s, 'rc'), createdAt: now, status: 'open' });
  }
  s.advisor.recs = fresh.sort((a, b) => b.priority - a.priority).slice(0, 25);
  s.advisor.lastRun = now;
}

/* ------------------------------------------------------------------ execution */
export function executeAction(s: GameState, a: AdvisorAction): string | null {
  const al = s.airlines[s.playerId];
  switch (a.type) {
    case 'open_route': {
      let ac = a.aircraftId ? s.aircraft[a.aircraftId] : undefined;
      if (!ac && a.typeId && a.acquire === 'lease') {
        const r = leaseAircraft(s, al, a.typeId, 72, a.from, undefined, false);
        if (typeof r === 'string') return r;
        ac = r; ac.location = a.from; ac.deliveryAirport = a.from;
      }
      if (!ac) return 'No aircraft available.';
      const rights = checkRights(s, al, a.from, a.to);
      if (rights.status === 'needs_permit') return `Apply for traffic rights first: ${rights.reason}`;
      const route = createRoute(s, al, a.from, a.to);
      if (typeof route === 'string') return route;
      const others = ac.schedule.filter((l) => l.routeId !== route.id);
      if (others.length) return `${ac.registration} already flies other routes; adjust its timetable manually.`;
      const legs = autoSchedule(s, ac, route, { roundTripsPerDay: a.roundTrips, firstDepLocalMin: 7 * 60, days: [true, true, true, true, true, true, true], mode: route.distanceKm > 4500 ? 'max' : 'daily', base: a.from });
      const fresh = !Object.values(s.aircraft).some((x) => x.schedule.some((l) => l.routeId === route.id));
      if (!legs.length) { if (fresh) closeRoute(s, route.id); return 'Could not build a valid rotation (curfews or block times).'; }
      const issues = validateSchedule(s, ac, legs);
      if (scheduleHasErrors(issues) && ac.status !== 'delivery') { if (fresh) closeRoute(s, route.id); return issues.find((i) => i.severity === 'error')!.message; }
      applySchedule(s, ac, legs);
      return null;
    }
    case 'set_price': { const r = s.routes[a.routeId]; if (!r) return 'Route not found.'; r.priceY = a.y; r.priceJ = a.j; r.priceF = a.f; r.pricingMode = 'manual'; return null; }
    case 'close_route': closeRoute(s, a.routeId); return null;
    case 'lease_aircraft': { const r = leaseAircraft(s, al, a.typeId, 72, a.base); return typeof r === 'string' ? r : null; }
    case 'sell_aircraft': { const ac = s.aircraft[a.aircraftId]; if (!ac) return 'Aircraft not found.'; return disposeAircraft(s, ac.id, ac.ownership === 'leased' ? 'return' : 'sell'); }
    case 'schedule_check': { const ac = s.aircraft[a.aircraftId]; if (!ac) return 'Aircraft not found.'; return startCheck(s, ac, a.check); }
    case 'hire': return hire(s, al, a.group, a.count);
    case 'campaign': { const r = launchCampaign(s, al, a.kind, a.target, a.budgetPerDay, a.days); return typeof r === 'string' ? r : null; }
    case 'take_loan': { const r = takeLoan(s, al, a.amount, a.months); return typeof r === 'string' ? r : null; }
    case 'repay_loan': return repayLoan(s, al, a.loanId, a.amount);
    case 'research': return startResearch(s, a.techId);
    case 'pricing_mode': { const r = s.routes[a.routeId]; if (r) r.pricingMode = a.mode; return null; }
    case 'add_hub': return addHub(s, al, a.airport);
    case 'hedge': { const r = buyHedge(s, al, a.pct, a.months, Math.max(50, monthlyFuelT(s, al))); return typeof r === 'string' ? r : null; }
    case 'raise_salaries': { const p = al.staff[a.group as 'cabin']; if (p) setSalary(al, a.group, p.salaryMult * (1 + a.pct / 100)); return null; }
  }
  return 'Unsupported action.';
}
function baselineFor(s: GameState, rec: AdvisorRec): number {
  const al = s.airlines[s.playerId];
  const inc = incomeStatement(sumCategories(al, 14));
  return inc.net;
}
export function approveRec(s: GameState, id: string): string | null {
  const rec = s.advisor.recs.find((r) => r.id === id);
  if (!rec) return 'Recommendation not found.';
  if (!rec.action) return 'This recommendation has no automatic action; follow the guidance manually.';
  const err = executeAction(s, rec.action);
  rec.status = err ? 'failed' : 'approved';
  rec.result = err ?? 'Executed. Results will be reviewed in 14 days.';
  rec.baseline = baselineFor(s, rec);
  rec.followUpAt = s.time + 14 * DAY;
  s.advisor.log.unshift({ ...rec });
  if (s.advisor.log.length > 100) s.advisor.log.pop();
  s.advisor.recs = s.advisor.recs.filter((r) => r.id !== id);
  runAdvisor(s, false);
  return err;
}
export function dismissRec(s: GameState, id: string, status: 'rejected' | 'ignored'): void {
  const rec = s.advisor.recs.find((r) => r.id === id);
  if (!rec) return;
  rec.status = status;
  s.advisor.log.unshift({ ...rec });
  if (s.advisor.log.length > 100) s.advisor.log.pop();
  s.advisor.recs = s.advisor.recs.filter((r) => r.id !== id);
}
/** Follow-up: report outcomes of approved recommendations. */
export function advisorFollowUps(s: GameState): void {
  for (const l of s.advisor.log) {
    if (l.status !== 'approved' || !l.followUpAt || s.time < l.followUpAt || l.result?.startsWith('Outcome')) continue;
    let outcome = '';
    const a = l.action;
    if (a?.type === 'open_route') {
      const r = Object.values(s.routes).find((x) => x.airlineId === s.playerId && ((x.a === a.from && x.b === a.to) || (x.a === a.to && x.b === a.from)));
      if (r) { const st = routeStats(r, 14); outcome = `Route ${r.a}-${r.b}: ${st.flights} flights, LF ${pct(st.lf)}, profit ${fmtM(st.profit)} in 14 days.`; }
      else outcome = 'Route no longer exists.';
    } else if (a?.type === 'set_price') {
      const r = s.routes[a.routeId];
      if (r) { const st = routeStats(r, 14); outcome = `After repricing: LF ${pct(st.lf)}, profit ${fmtM(st.profit)} over 14 days.`; }
    } else {
      const inc = incomeStatement(sumCategories(s.airlines[s.playerId], 14));
      outcome = `Airline 14-day net result moved from ${fmtM(l.baseline ?? 0)} to ${fmtM(inc.net)} (many factors contribute).`;
    }
    l.result = `Outcome: ${outcome}`;
    addNews(s, 'player', `Advisor follow-up: ${l.title}`, outcome, 1, s.playerId);
  }
}
export const DEPT_LABEL: Record<AdvisorDept, string> = {
  routes: 'Route planning', finance: 'Finance', fleet: 'Fleet', scheduling: 'Scheduling', marketing: 'Marketing', staffing: 'Staffing',
  maintenance: 'Maintenance', operations: 'Operations', airports: 'Airport development', research: 'Research',
};
export { TECH_BY_ID, routeAircraft };
