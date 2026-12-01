import { useMemo, useState } from 'react';
import { useGame, act, actResult } from '../store';
import { Panel, PageHead, Table, Badge, Btn, Stat, Money, Tabs, Field, NumInput, Seg, KV, Note, pct } from '../components/ui';
import { LineChart, BarChart, ShareBar } from '../components/charts';
import { balanceSheet, borrowingCapacity, incomeStatement, loanRate, repayLoan, sumCategories, takeLoan, fmtM, isIncome, totalDebt } from '../../sim/finance';
import { buyHedge, fuelForecast, hedgeQuote } from '../../sim/economy';
import { monthlyFuelT } from '../../sim/events';
import { fmtDate, fmtDateTime, fmtMonthKey } from '../../sim/time';
import type { TxnCategory } from '../../sim/types';

const PERIODS = [{ id: 7, label: '7d' }, { id: 30, label: '30d' }, { id: 90, label: '90d' }, { id: 365, label: '1y' }, { id: 5000, label: 'All' }];
const LABEL: Partial<Record<TxnCategory, string>> = { ticket: 'Passenger tickets', cargo: 'Cargo', charter: 'Charter', ancillary: 'Ancillaries', loyalty: 'Loyalty programme', codeshare: 'Codeshare commissions', airport_income: 'Airport operations', contract: 'Contracts', hedge_gain: 'Fuel hedge gains', other_income: 'Other income', fuel: 'Fuel', salaries: 'Salaries & crew pay', maintenance: 'Maintenance', lease: 'Aircraft leases', airport_fees: 'Airport & passenger fees', landing_fees: 'Landing fees', parking: 'Parking', navigation: 'Navigation charges', catering: 'Catering', handling: 'Ground handling', insurance: 'Insurance', marketing: 'Marketing', training: 'Training', infrastructure: 'Infrastructure', admin: 'Administration', tax: 'Taxes', interest: 'Interest', compensation: 'Passenger compensation', refunds: 'Refunds', hedge_loss: 'Fuel hedge losses & fees', research: 'Research', emissions: 'Emissions', recruitment: 'Recruitment', distribution: 'Distribution & sales', permits: 'Permits & rights', alliance: 'Alliance fees', penalty: 'Penalties', other_expense: 'Other expenses', depreciation: 'Depreciation (non-cash)' };
export const catLabel = (c: TxnCategory) => LABEL[c] ?? c.replace('_', ' ');

export default function Finance() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [tab, setTab] = useState<'statements' | 'ledger' | 'loans' | 'fuel' | 'monthly'>('statements');
  const [period, setPeriod] = useState(30);
  const inc = incomeStatement(sumCategories(al, period));
  const bs = balanceSheet(s, al);
  const daily = al.finance.daily.slice(-Math.min(period, 5000));
  return (
    <div className="page fade-in">
      <PageHead title="Finance" sub={`Credit rating ${al.finance.creditRating} · borrowing rate ${loanRate(s, al).toFixed(2)}% · every transaction is recorded in the ledger`} right={<Seg value={period} onChange={setPeriod} options={PERIODS} />} />
      <div className="grid g6">
        <Stat label="Cash" value={fmtM(al.cash)} tone={al.cash < 0 ? 'bad' : undefined} />
        <Stat label="Revenue" value={fmtM(inc.revenue)} sub={`last ${period > 2000 ? 'all' : period} days`} />
        <Stat label="EBITDA" value={fmtM(inc.ebitda)} tone={inc.ebitda >= 0 ? 'good' : 'bad'} />
        <Stat label="Net profit" value={fmtM(inc.net)} tone={inc.net >= 0 ? 'good' : 'bad'} sub={inc.revenue ? `margin ${pct(inc.net / inc.revenue)}` : ''} />
        <Stat label="Equity" value={fmtM(bs.equity)} />
        <Stat label="Debt" value={fmtM(totalDebt(al))} sub={`capacity ${fmtM(borrowingCapacity(s, al))}`} />
      </div>
      {al.finance.bankruptcyWarning && <Note tone="bad">Bankruptcy warning: {al.finance.negativeDays} consecutive days in overdraft. Creditors file after 45 days.</Note>}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'statements', label: 'Statements' }, { id: 'monthly', label: 'Monthly reports' }, { id: 'ledger', label: 'Ledger' }, { id: 'loans', label: 'Loans & financing' }, { id: 'fuel', label: 'Fuel & hedging' }]} />
      {tab === 'statements' && <>
        <div className="grid g2">
          <Panel title="Income statement" tight>
            <table className="tbl"><tbody>
              {inc.lines.filter((l) => isIncome(l.cat)).map((l) => <tr key={l.cat}><td>{catLabel(l.cat)}</td><td className="n"><Money v={l.amount} /></td></tr>)}
              <tr><td><b>Total revenue</b></td><td className="n"><b><Money v={inc.revenue} /></b></td></tr>
              {inc.lines.filter((l) => !isIncome(l.cat) && !['interest', 'tax', 'depreciation'].includes(l.cat)).sort((a, b) => a.amount - b.amount).map((l) => <tr key={l.cat}><td className="muted">{catLabel(l.cat)}</td><td className="n"><Money v={l.amount} /></td></tr>)}
              <tr><td><b>EBITDA</b></td><td className="n"><b><Money v={inc.ebitda} signed /></b></td></tr>
              <tr><td className="muted">Depreciation</td><td className="n"><Money v={-inc.depreciation} /></td></tr>
              <tr><td><b>EBIT</b></td><td className="n"><Money v={inc.ebit} signed /></td></tr>
              <tr><td className="muted">Interest</td><td className="n"><Money v={-inc.interest} /></td></tr>
              <tr><td className="muted">Taxes</td><td className="n"><Money v={-inc.tax} /></td></tr>
              <tr><td><b>Net profit</b></td><td className="n"><b><Money v={inc.net} signed /></b></td></tr>
            </tbody></table>
          </Panel>
          <div className="col">
            <Panel title="Balance sheet">
              <KV items={[['Cash', fmtM(bs.cash)], ['Aircraft (book value)', fmtM(bs.aircraft)], ['Airports & infrastructure', fmtM(bs.airports)], ['Order deposits', fmtM(bs.deposits)], [<b key="a">Total assets</b>, <b key="b">{fmtM(bs.assets)}</b>], ['Loans', fmtM(bs.loans)], ['Overdraft', fmtM(bs.overdraft)], [<b key="c">Total liabilities</b>, <b key="d">{fmtM(bs.liabilities)}</b>], [<b key="e">Equity</b>, <b key="f">{fmtM(bs.equity)}</b>]]} />
            </Panel>
            <Panel title="Cost structure">
              <ShareBar parts={inc.lines.filter((l) => !isIncome(l.cat) && l.amount < 0 && l.cat !== 'depreciation').sort((a, b) => a.amount - b.amount).slice(0, 7).map((l) => ({ label: catLabel(l.cat), value: -l.amount }))} />
            </Panel>
          </div>
        </div>
        <div className="grid g2">
          <Panel title="Cash balance"><LineChart series={[{ name: 'Cash', points: daily.map((d) => ({ x: d.d, y: d.cash })) }]} zero /></Panel>
          <Panel title="Daily operating result"><BarChart signed data={daily.slice(-60).map((d) => ({ label: new Date(d.d).toISOString().slice(5, 10), value: d.profit }))} /></Panel>
        </div>
      </>}
      {tab === 'monthly' && <Panel title="Monthly reports" tight>
        <Table rows={[...al.finance.months].reverse()} rowKey={(m) => String(m.m)} empty="Monthly reports appear after the first month closes."
          cols={[{ key: 'm', label: 'Month', render: (m) => fmtMonthKey(m.m) }, ...(['revenue', 'opex', 'ebitda', 'depreciation', 'interest', 'tax', 'net'] as const).map((k) => ({ key: k, label: k.toUpperCase(), n: true, render: (m: { byCat: Partial<Record<TxnCategory, number>> }) => <Money v={incomeStatement(m.byCat)[k]} signed={k === 'net' || k === 'ebitda'} /> }))]} />
      </Panel>}
      {tab === 'ledger' && <Ledger />}
      {tab === 'loans' && <Loans />}
      {tab === 'fuel' && <Fuel />}
    </div>
  );
}

function Ledger() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [cat, setCat] = useState<string>('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => [...al.finance.ledger].reverse().filter((t) => (cat === 'all' || t.cat === cat) && (!q || t.memo.toLowerCase().includes(q.toLowerCase()))), [al.finance.ledger.length, cat, q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel title={`Transactions (latest ${al.finance.ledger.length})`} right={<><input placeholder="Search memo" value={q} onChange={(e) => setQ(e.target.value)} /><select value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All categories</option>{Object.keys(LABEL).map((c) => <option key={c} value={c}>{catLabel(c as TxnCategory)}</option>)}</select></>} tight>
      <Table rows={rows} rowKey={(t) => `${t.t}${t.memo}${t.amount}`} maxHeight={620} limit={300}
        cols={[{ key: 't', label: 'Time (UTC)', render: (t) => <span className="mono small">{fmtDateTime(t.t)}</span> }, { key: 'c', label: 'Category', render: (t) => <Badge tone={isIncome(t.cat) ? 'good' : undefined}>{catLabel(t.cat)}</Badge> }, { key: 'm', label: 'Memo', render: (t) => <span className="small">{t.memo}</span> }, { key: 'a', label: 'Amount', n: true, render: (t) => <Money v={t.amount} signed decimals /> }]} />
    </Panel>
  );
}

function Loans() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [amount, setAmount] = useState(10e6);
  const [months, setMonths] = useState(60);
  const [kind, setKind] = useState<'term' | 'bond'>('term');
  const cap = borrowingCapacity(s, al);
  const rate = loanRate(s, al) + (kind === 'bond' ? -0.4 : 0);
  const r = rate / 100 / 12; const pay = r > 0 ? (amount * r) / (1 - Math.pow(1 + r, -months)) : amount / months;
  return (
    <div className="grid g2">
      <Panel title="Outstanding loans" tight>
        <Table rows={al.loans} rowKey={(l) => l.id} empty="No loans."
          cols={[{ key: 'l', label: 'Loan', render: (l) => <span>{l.label} <Badge>{l.kind}</Badge></span> }, { key: 'b', label: 'Balance', n: true, render: (l) => fmtM(l.balance) }, { key: 'r', label: 'Rate', n: true, render: (l) => `${l.ratePct.toFixed(2)}%` },
            { key: 'p', label: 'Monthly', n: true, render: (l) => fmtM(l.monthlyPayment) }, { key: 'm', label: 'Months left', n: true, render: (l) => l.monthsLeft },
            { key: 'x', label: '', render: (l) => <Btn size="xs" disabled={al.cash < l.balance} onClick={() => act((st) => repayLoan(st, st.airlines[st.playerId], l.id, l.balance), 'Loan repaid.')}>Repay</Btn> }]} />
      </Panel>
      <Panel title="New financing">
        <div className="col">
          <Seg value={kind} onChange={setKind} options={[{ id: 'term', label: 'Bank term loan' }, { id: 'bond', label: 'Corporate bond (1% early redemption premium)' }]} />
          <Field label={`Amount: ${fmtM(amount)} (capacity ${fmtM(cap)})`}><input type="range" min={1e6} max={Math.max(2e6, cap)} step={5e5} value={Math.min(amount, Math.max(2e6, cap))} onChange={(e) => setAmount(+e.target.value)} /></Field>
          <Field label={`Term: ${months} months`}><input type="range" min={6} max={240} step={6} value={months} onChange={(e) => setMonths(+e.target.value)} /></Field>
          <KV items={[['Interest rate', `${rate.toFixed(2)}%`], ['Monthly payment', fmtM(pay)], ['Total interest', fmtM(pay * months - amount)], ['Credit rating', al.finance.creditRating], ['Base rate', `${s.world.economy.interestBase.toFixed(2)}%`]]} />
          <Btn kind="primary" disabled={cap <= 0} onClick={() => actResult((st) => takeLoan(st, st.airlines[st.playerId], amount, months, kind, kind === 'bond' ? 'Corporate bond' : 'Term loan'), 'Funds received.')}>Borrow</Btn>
          <span className="small muted">Credit rating depends on leverage, liquidity and profitability; it sets your spread over the base rate. Missing cash (overdraft) costs base + 12%.</span>
        </div>
      </Panel>
    </div>
  );
}

function Fuel() {
  const { s } = useGame();
  const al = s.airlines[s.playerId];
  const [pctH, setPct] = useState(0.4); const [months, setMonths] = useState(6);
  const fc = fuelForecast(s, 180);
  const hist = s.world.fuel.history.slice(-365);
  const monthly = monthlyFuelT(s, al);
  const q = hedgeQuote(s, months);
  const active = al.hedges.filter((h) => h.endAt > s.time);
  return (
    <div className="grid g2">
      <Panel title="Jet fuel price ($/t) - history & 180-day forecast">
        <LineChart series={[{ name: 'Price', points: hist.map((h) => ({ x: h.d, y: h.p })) }, { name: 'Forecast', points: fc.filter((_, i) => i % 3 === 0).map((f) => ({ x: f.d, y: f.mid })) }, { name: '90% upper', points: fc.filter((_, i) => i % 3 === 0).map((f) => ({ x: f.d, y: f.hi })) }, { name: '90% lower', points: fc.filter((_, i) => i % 3 === 0).map((f) => ({ x: f.d, y: f.lo })) }]} />
        <div className="small muted">Regional price differentials apply (e.g. Middle East cheaper, Africa/Oceania more expensive). Forecasts assume mean reversion and carry real uncertainty.</div>
      </Panel>
      <Panel title="Fuel hedging">
        <div className="col">
          <KV items={[['Spot price', `$${Math.round(s.world.fuel.price)}/t`], ['Your monthly consumption', `${Math.round(monthly)} t`], ['Currently hedged', pct(active.reduce((a, h) => a + h.pct, 0))]]} />
          <Field label={`Hedge ${pct(pctH)} of consumption`}><input type="range" min={0.05} max={0.8} step={0.05} value={pctH} onChange={(e) => setPct(+e.target.value)} /></Field>
          <Field label={`For ${months} months`}><input type="range" min={1} max={24} value={months} onChange={(e) => setMonths(+e.target.value)} /></Field>
          <KV items={[['Locked-in price', `$${q.price}/t`], ['Arrangement fee', fmtM(Math.max(50, monthly) * months * pctH * q.price * q.feePct)]]} />
          <Btn kind="primary" onClick={() => actResult((st) => buyHedge(st, st.airlines[st.playerId], pctH, months, Math.max(50, monthly)), 'Hedge contract signed.')}>Buy hedge</Btn>
          <Note>Hedging settles every flight against the locked price: you gain when spot is above it and lose when spot is below. It reduces risk, not expected cost.</Note>
          {active.map((h) => <div key={h.id} className="small">{pct(h.pct)} at ${h.price}/t until {fmtDate(h.endAt)}</div>)}
        </div>
      </Panel>
    </div>
  );
}
