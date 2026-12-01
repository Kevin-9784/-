import { useState } from 'react';
import { useGame, act } from '../store';
import { Panel, PageHead, Badge, Btn, Seg } from '../components/ui';
import { fmtDateTime } from '../../sim/time';
import { openLink } from '../App';
import type { NewsCategory } from '../../sim/types';

const CATS: (NewsCategory | 'all' | 'mine')[] = ['all', 'mine', 'player', 'airline', 'emergency', 'competitors', 'aviation', 'economy', 'fuel', 'market', 'airport', 'world', 'achievement'];
export default function News() {
  const { s } = useGame();
  const [cat, setCat] = useState<typeof CATS[number]>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [minPrio, setMinPrio] = useState(0);
  const items = [...s.news].reverse().filter((n) => (cat === 'all' || (cat === 'mine' ? n.airlineId === s.playerId : n.cat === cat)) && (!unreadOnly || !n.read) && n.priority >= minPrio);
  const unread = s.news.filter((n) => !n.read).length;
  return (
    <div className="page fade-in">
      <PageHead title="News & Notifications" sub={`${unread} unread · all items are generated from simulation events`} right={<Btn size="sm" onClick={() => act((st) => { st.news.forEach((n) => { n.read = true; }); })}>Mark all read</Btn>} />
      <div className="row wrap">
        <select value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>{CATS.map((c) => <option key={c} value={c}>{c === 'mine' ? 'My airline' : c}</option>)}</select>
        <Seg value={minPrio} onChange={setMinPrio} options={[{ id: 0, label: 'All priorities' }, { id: 2, label: 'Important' }, { id: 3, label: 'Critical' }]} />
        <label className="check"><input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />Unread only</label>
      </div>
      <Panel tight>
        <div className="list">{items.length ? items.slice(0, 300).map((n) => (
          <div key={n.id} className="list-item click" onClick={() => { act(() => { n.read = true; }); if (n.link) openLink(n.link); }}>
            <span className="dot" style={{ background: n.read ? 'transparent' : '#38bdf8', marginTop: 6 }} />
            <div className="grow">
              <div className="row"><b style={{ fontWeight: n.read ? 500 : 700 }}>{n.title}</b><Badge tone={n.priority >= 3 ? 'bad' : n.priority === 2 ? 'warn' : undefined}>{n.cat}</Badge></div>
              <div className="small muted">{n.body}</div>
              <div className="tiny dim">{fmtDateTime(n.t)}{n.airlineId && n.airlineId !== s.playerId ? ` · ${s.airlines[n.airlineId]?.name}` : ''}</div>
            </div>
          </div>
        )) : <div className="empty">No news matching the filters.</div>}</div>
      </Panel>
    </div>
  );
}
