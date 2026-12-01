/** Financial system: ledger, statements, loans, credit rating, taxes, depreciation, bankruptcy. */
import type { Airline, CreditRating, DaySnapshot, GameState, Loan, TxnCategory } from './types';
import { INCOME_CATS, NON_OPERATING } from './types';
import { newId } from './rng';
import { DAY, dayStart, monthKey } from './time';
import { acType } from './perf';
import { aircraftMarketValue } from './market';

const LEDGER_CAP = 4000;

/** Record a transaction. Positive = cash in, negative = cash out. */
export function post(s: GameState, al: Airline, cat: TxnCategory, amount: number, memo: string, ref?: string, nonCash = false): void {
  if (!isFinite(amount) || amount === 0) return;
  if (!nonCash) al.cash += amount;
  const f = al.finance;
  f.today[cat] = (f.today[cat] ?? 0) + amount;
  f.monthAcc[cat] = (f.monthAcc[cat] ?? 0) + amount;
  if (al.isPlayer) {
    f.ledger.push({ t: s.time, cat, amount: Math.round(amount * 100) / 100, memo, ref });
    if (f.ledger.length > LEDGER_CAP) f.ledger.splice(0, f.ledger.length - LEDGER_CAP);
  }
}

export function isIncome(cat: TxnCategory): boolean { return INCOME_CATS.includes(cat); }
export function isOperating(cat: TxnCategory): boolean { return !NON_OPERATING.includes(cat); }

export function totalDebt(al: Airline): number { return al.loans.reduce((a, l) => a + l.balance, 0) + Math.max(0, -al.cash); }

export function fleetValue(s: GameState, al: Airline, book = true): number {
  let v = 0;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.ownerId !== al.id || ac.ownership === 'leased') continue;
    v += book ? ac.bookValue : aircraftMarketValue(s, ac);
  }
  return v;
}
export function airportAssets(s: GameState, al: Airline): number {
  let v = 0;
  for (const a of Object.values(s.airports)) if (a.ownerId === al.id) v += a.purchasePrice ?? 0;
  return v;
}
export function orderDeposits(s: GameState, al: Airline): number {
  return s.market.orders.filter((o) => o.airlineId === al.id).reduce((a, o) => a + o.deposit * (o.count - o.deliveredCount) / Math.max(1, o.count), 0);
}
export function balanceSheet(s: GameState, al: Airline) {
  const cash = Math.max(0, al.cash);
  const aircraft = fleetValue(s, al, true);
  const airports = airportAssets(s, al);
  const deposits = orderDeposits(s, al);
  const assets = cash + aircraft + airports + deposits;
  const loans = al.loans.reduce((a, l) => a + l.balance, 0);
  const overdraft = Math.max(0, -al.cash);
  const liabilities = loans + overdraft;
  return { cash, aircraft, airports, deposits, assets, loans, overdraft, liabilities, equity: assets - liabilities };
}

/** Sum categories over the last n days of snapshots (plus today's running totals). */
export function sumCategories(al: Airline, days: number, includeToday = true): Partial<Record<TxnCategory, number>> {
  const out: Partial<Record<TxnCategory, number>> = {};
  const snaps = al.finance.daily.slice(-days);
  for (const sn of snaps) for (const [k, v] of Object.entries(sn.byCat)) out[k as TxnCategory] = (out[k as TxnCategory] ?? 0) + (v as number);
  if (includeToday) for (const [k, v] of Object.entries(al.finance.today)) out[k as TxnCategory] = (out[k as TxnCategory] ?? 0) + (v as number);
  return out;
}
export function incomeStatement(byCat: Partial<Record<TxnCategory, number>>) {
  let revenue = 0, opex = 0, interest = 0, tax = 0, depreciation = 0;
  const lines: { cat: TxnCategory; amount: number }[] = [];
  for (const [k, v] of Object.entries(byCat)) {
    const cat = k as TxnCategory; const val = v as number;
    if (!isOperating(cat)) continue;
    lines.push({ cat, amount: val });
    if (isIncome(cat)) revenue += val;
    else if (cat === 'interest') interest += -val;
    else if (cat === 'tax') tax += -val;
    else if (cat === 'depreciation') depreciation += -val;
    else opex += -val;
  }
  const ebitda = revenue - opex;
  const ebit = ebitda - depreciation;
  const pretax = ebit - interest;
  const net = pretax - tax;
  return { revenue, opex, ebitda, depreciation, ebit, interest, pretax, tax, net, lines: lines.sort((a, b) => b.amount - a.amount) };
}

const RATING_ORDER: CreditRating[] = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'D'];
export function ratingSpread(r: CreditRating): number {
  return { AAA: 0.6, AA: 1.0, A: 1.5, BBB: 2.3, BB: 3.6, B: 5.5, CCC: 9, D: 15 }[r];
}
export function computeCreditRating(s: GameState, al: Airline): CreditRating {
  const bs = balanceSheet(s, al);
  const inc = incomeStatement(sumCategories(al, 90));
  const monthlyCosts = Math.max(1, inc.opex / 3);
  const lev = bs.liabilities / Math.max(1, bs.assets);
  const liquidity = Math.max(0, al.cash) / monthlyCosts;
  const margin = inc.revenue > 0 ? inc.ebit / inc.revenue : -0.2;
  let score = 50;
  score += (0.5 - lev) * 60;
  score += Math.min(4, liquidity) * 6;
  score += margin * 120;
  if (al.cash < 0) score -= 25;
  if (al.finance.negativeDays > 0) score -= Math.min(30, al.finance.negativeDays);
  if (al.bankrupt) return 'D';
  const idx = score >= 90 ? 0 : score >= 78 ? 1 : score >= 66 ? 2 : score >= 54 ? 3 : score >= 42 ? 4 : score >= 28 ? 5 : score >= 10 ? 6 : 7;
  return RATING_ORDER[idx];
}
export function loanRate(s: GameState, al: Airline): number {
  return s.world.economy.interestBase + ratingSpread(al.finance.creditRating) * (0.6 + 0.4 * s.settings.economyDifficulty) - execBonus(al, 'CFO') * 1.0;
}
export function execBonus(al: Airline, role: string): number {
  const e = al.staff.execs.find((x) => x.role === role);
  return e ? (e.skill - 50) / 100 : -0.2;
}
/** Maximum additional borrowing. */
export function borrowingCapacity(s: GameState, al: Airline): number {
  const bs = balanceSheet(s, al);
  const inc = incomeStatement(sumCategories(al, 90));
  const ebitdaAnnual = Math.max(0, inc.ebitda * 4);
  const ratingIdx = RATING_ORDER.indexOf(al.finance.creditRating);
  const mult = [5, 4.5, 4, 3.5, 3, 2.2, 1, 0][ratingIdx];
  const assetBased = bs.assets * [0.75, 0.7, 0.65, 0.6, 0.5, 0.4, 0.2, 0][ratingIdx];
  const tier = s.progression.tier;
  const baseline = al.isPlayer ? 5e6 * (1 + tier) : 20e6;
  const cap = Math.max(baseline, ebitdaAnnual * mult, assetBased) - bs.loans;
  return Math.max(0, Math.round(cap / 1e5) * 1e5);
}

export function takeLoan(s: GameState, al: Airline, amount: number, months: number, kind: Loan['kind'] = 'term', label = 'Term loan'): Loan | string {
  if (amount <= 0 || !isFinite(amount)) return 'Invalid amount.';
  if (months < 6 || months > 240) return 'Term must be 6-240 months.';
  const cap = borrowingCapacity(s, al);
  if (amount > cap) return `Lenders will only extend ${fmtM(cap)} more at your current credit rating (${al.finance.creditRating}).`;
  if (al.finance.creditRating === 'D') return 'No lender will lend to a bankrupt airline.';
  const ratePct = loanRate(s, al) + (kind === 'bond' ? -0.4 : 0);
  const r = ratePct / 100 / 12;
  const pay = r > 0 ? (amount * r) / (1 - Math.pow(1 + r, -months)) : amount / months;
  const loan: Loan = { id: newId(s, 'ln'), principal: amount, balance: amount, ratePct, termMonths: months, monthsLeft: months, monthlyPayment: pay, takenAt: s.time, kind, label };
  al.loans.push(loan);
  post(s, al, 'loan_in', amount, `${label}: ${fmtM(amount)} @ ${ratePct.toFixed(2)}%`, loan.id);
  return loan;
}
export function repayLoan(s: GameState, al: Airline, loanId: string, amount: number): string | null {
  const l = al.loans.find((x) => x.id === loanId);
  if (!l) return 'Loan not found.';
  const amt = Math.min(amount, l.balance);
  if (amt <= 0) return 'Nothing to repay.';
  if (al.cash < amt) return 'Insufficient cash.';
  const fee = l.kind === 'bond' ? amt * 0.01 : 0;
  post(s, al, 'loan_repay', -amt, `Early repayment ${l.label}`, l.id);
  if (fee) post(s, al, 'interest', -fee, 'Bond early redemption premium', l.id);
  l.balance -= amt;
  if (l.balance < 1) al.loans = al.loans.filter((x) => x !== l);
  else {
    const r = l.ratePct / 100 / 12;
    l.monthlyPayment = r > 0 ? (l.balance * r) / (1 - Math.pow(1 + r, -Math.max(1, l.monthsLeft))) : l.balance / Math.max(1, l.monthsLeft);
  }
  return null;
}

/** Monthly loan servicing: interest + principal. */
export function serviceLoans(s: GameState, al: Airline): void {
  for (const l of [...al.loans]) {
    const interest = l.balance * (l.ratePct / 100 / 12);
    const principal = Math.min(l.balance, Math.max(0, l.monthlyPayment - interest));
    post(s, al, 'interest', -interest, `Interest ${l.label}`, l.id);
    post(s, al, 'loan_repay', -principal, `Principal ${l.label}`, l.id);
    l.balance -= principal; l.monthsLeft -= 1;
    if (l.balance < 1 || l.monthsLeft <= 0) {
      if (l.balance >= 1) { post(s, al, 'loan_repay', -l.balance, `Final balloon ${l.label}`, l.id); }
      al.loans = al.loans.filter((x) => x !== l);
    }
  }
}

/** Daily close: overdraft interest, snapshot, bankruptcy tracking. */
export function dailyClose(s: GameState, al: Airline, extra: Omit<DaySnapshot, 'd' | 'cash' | 'revenue' | 'expenses' | 'profit' | 'byCat' | 'debt' | 'reputation'>): void {
  if (al.cash < 0) {
    const odRate = (s.world.economy.interestBase + 12) / 100 / 365;
    post(s, al, 'interest', al.cash * odRate, 'Overdraft interest');
    al.finance.negativeDays += 1;
  } else al.finance.negativeDays = 0;
  const byCat = al.finance.today;
  let revenue = 0, expenses = 0;
  for (const [k, v] of Object.entries(byCat)) {
    const cat = k as TxnCategory;
    if (!isOperating(cat)) continue;
    if (isIncome(cat)) revenue += v as number; else expenses += -(v as number);
  }
  al.finance.daily.push({
    d: dayStart(s.time - 1), cash: Math.round(al.cash), revenue: Math.round(revenue), expenses: Math.round(expenses), profit: Math.round(revenue - expenses),
    byCat: roundCats(byCat), debt: Math.round(totalDebt(al)), reputation: Math.round(al.reputation.overall * 10) / 10, ...extra,
  });
  if (al.finance.daily.length > 1900) al.finance.daily.splice(0, al.finance.daily.length - 1900);
  al.finance.today = {};
}
function roundCats(c: Partial<Record<TxnCategory, number>>) {
  const o: Partial<Record<TxnCategory, number>> = {};
  for (const [k, v] of Object.entries(c)) o[k as TxnCategory] = Math.round(v as number);
  return o;
}

/** Month end: depreciation, taxes, loan servicing, credit rating, month archive. */
export function monthClose(s: GameState, al: Airline): void {
  // depreciation (non-cash)
  let dep = 0;
  for (const ac of Object.values(s.aircraft)) {
    if (ac.ownerId !== al.id || ac.ownership === 'leased' || ac.status === 'delivery') continue;
    const d = ac.bookValue * 0.0055;
    ac.bookValue -= d; dep += d;
  }
  if (dep > 0) post(s, al, 'depreciation', -dep, 'Aircraft depreciation (non-cash)', undefined, true);
  serviceLoans(s, al);
  // tax on monthly pre-tax operating profit with loss carry-forward
  const inc = incomeStatement(al.finance.monthAcc);
  al.finance.taxableYTD += inc.pretax;
  if (al.finance.taxableYTD > 0) {
    const rate = 0.21;
    const tax = al.finance.taxableYTD * rate;
    post(s, al, 'tax', -tax, `Corporate income tax (${(rate * 100).toFixed(0)}%)`);
    al.finance.taxableYTD = 0;
  }
  al.finance.months.push({ m: monthKey(s.time - DAY), byCat: roundCats(al.finance.monthAcc) });
  if (al.finance.months.length > 120) al.finance.months.shift();
  al.finance.monthAcc = {};
  al.finance.creditRating = computeCreditRating(s, al);
}

export function fmtM(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(0)}K`;
  return `${sign}$${a.toFixed(0)}`;
}
export function hullValueForInsurance(s: GameState, al: Airline): number {
  let v = 0;
  for (const ac of Object.values(s.aircraft)) if (ac.ownerId === al.id && ac.status !== 'delivery') v += acType(ac).priceM * 1e6 * 0.6;
  return v;
}
