import { useState } from 'react';
import { useGame, act, navigate } from '../store';
import { Panel, PageHead, Table, Badge, Btn, KV, pct, int, Note } from '../components/ui';
import { AirlineLogo } from '../components/brand';
import { LineChart } from '../components/charts';
import { allMetrics } from '../../sim/analytics';
import { fmtM } from '../../sim/finance';
import { acType } from '../../sim/perf';
import { routeStats } from '../../sim/routes';
import { proposeCodeshare, endCodeshare } from '../../sim/alliances';
import { countryName } from '../../data/countries';

export default function Competitors() {
  const { s } = useGame();
  const metrics = allMetrics(s);
  const ais = metrics.filter((m) => !m.isPlayer);
  const [sel, setSel] = useState(ais[0]?.id ?? '');
  const al = s.airlines[sel];
  const me = s.airlines[s.playerId];
  const bankrupt = Object.values(s.airlines).filter((a) => a.bankrupt && !a.isPlayer);
  return (
    <div className="page fade-in">
      <PageHead title="Competitors" sub="AI airlines operate real aircraft, routes, schedules and finances under the same rules as you." />
      <Panel title="Airlines" tight>
        <Table rows={metrics} rowKey={(m) => m.id} selected={sel} onRow={(m) => !m.isPlayer && setSel(m.id)} initialSort={{ key: 'rev', dir: -1 }}
          cols={[
            { key: 'n', label: 'Airline', render: (m) => <span className="row"><AirlineLogo al={s.airlines[m.id]} size={20} /><b>{m.name}</b>{m.isPlayer && <Badge tone="acc">you</Badge>}</span>, sort: (m) => m.name },
            { key: 'p', label: 'Strategy', render: (m) => s.airlines[m.id].personality ?? 'player' },
            { key: 'h', label: 'Hubs', render: (m) => <span className="mono">{s.airlines[m.id].hubs.join(', ')}</span> },
            { key: 'f', label: 'Fleet', n: true, render: (m) => m.fleet, sort: (m) => m.fleet },
            { key: 'r', label: 'Routes', n: true, render: (m) => m.routes, sort: (m) => m.routes },
            { key: 'pax', label: 'Pax 30d', n: true, render: (m) => int(m.pax30), sort: (m) => m.pax30 },
            { key: 'lf', label: 'LF', n: true, render: (m) => pct(m.lf), sort: (m) => m.lf },
            { key: 'rev', label: 'Revenue 30d', n: true, render: (m) => fmtM(m.revenue30), sort: (m) => m.revenue30 },
            { key: 'pr', label: 'Net 30d', n: true, render: (m) => <span className={m.profit30 >= 0 ? 'good' : 'bad'}>{fmtM(m.profit30)}</span>, sort: (m) => m.profit30 },
            { key: 'rep', label: 'Reputation', n: true, render: (m) => m.reputation.toFixed(0), sort: (m) => m.reputation },
            { key: 'sh', label: 'Market share', n: true, render: (m) => pct(m.marketShare, 1), sort: (m) => m.marketShare },
            { key: 'a', label: 'Alliance', render: (m) => s.alliances.find((x) => x.id === s.airlines[m.id].allianceId)?.name ?? '-' },
          ]} />
      </Panel>
      {al && <div className="grid g3">
        <Panel title={<span className="row"><AirlineLogo al={al} size={24} />{al.name}</span>}>
          <KV items={[['Slogan', al.slogan], ['Home', countryName(al.homeCountry)], ['Strategy', al.personality ?? ''], ['Cash', fmtM(al.cash)], ['Credit rating', al.finance.creditRating], ['Punctuality', pct(al.reputation.punctuality / 100)], ['Safety', al.reputation.safety.toFixed(0)], ['Codeshare with you', al.codeshares.includes(s.playerId) ? 'Yes' : 'No']]} />
          <div className="row" style={{ marginTop: 10 }}>
            {me.codeshares.includes(al.id) ? <Btn size="sm" kind="danger" onClick={() => act((st) => endCodeshare(st, st.airlines[st.playerId], al.id), 'Codeshare ended.')}>End codeshare</Btn>
              : <Btn size="sm" onClick={() => act((st) => proposeCodeshare(st, st.airlines[st.playerId], al.id), 'Codeshare agreed!')}>Propose codeshare ($250K)</Btn>}
          </div>
        </Panel>
        <Panel title="Fleet" tight>
          <Table rows={Object.entries(Object.values(s.aircraft).filter((a) => a.ownerId === al.id).reduce((acc, a) => { acc[acType(a).model] = (acc[acType(a).model] ?? 0) + 1; return acc; }, {} as Record<string, number>))} rowKey={(r) => r[0]}
            cols={[{ key: 't', label: 'Type', render: (r) => r[0] }, { key: 'n', label: 'Count', n: true, render: (r) => r[1] }]} />
        </Panel>
        <Panel title="Daily revenue"><LineChart series={[{ name: 'Revenue', points: al.finance.daily.slice(-90).map((d) => ({ x: d.d, y: d.revenue })) }, { name: 'Expenses', points: al.finance.daily.slice(-90).map((d) => ({ x: d.d, y: d.expenses })) }]} height={170} /></Panel>
        <Panel title="Routes" className="span3" tight>
          <Table rows={Object.values(s.routes).filter((r) => r.airlineId === al.id)} rowKey={(r) => r.id} onRow={(r) => navigate('map')}
            cols={[{ key: 'r', label: 'Route', render: (r) => <span className="mono">{r.a}⇄{r.b}</span> }, { key: 'd', label: 'Distance', n: true, render: (r) => `${int(r.distanceKm)} km` }, { key: 'lf', label: 'LF 30d', n: true, render: (r) => pct(routeStats(r).lf), sort: (r) => routeStats(r).lf }, { key: 'p', label: 'Fare level', n: true, render: (r) => pct(r.priceY) }, { key: 'm', label: 'Pricing', render: (r) => r.pricingMode }]} />
        </Panel>
      </div>}
      {bankrupt.length > 0 && <Note>Defunct airlines: {bankrupt.map((b) => b.name).join(', ')}.</Note>}
    </div>
  );
}
