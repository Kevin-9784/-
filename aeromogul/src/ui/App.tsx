import { lazy, Suspense, type ReactNode } from 'react';
import { useGame, navigate, setSpeed, togglePause, manualSave, quitToMenu, finishCatchUp, type Page, uiState } from './store';
import { Icon } from './components/icons';
import { AirlineLogo } from './components/brand';
import { MainMenu } from './pages/MainMenu';
import { SPEED_LABELS, SPEED_HINT, fmtLocal } from '../sim/time';
import { fmtM } from '../sim/finance';
import { ap } from '../sim/world';
import { Btn, Modal } from './components/ui';
import { CatchUpScreen } from './pages/CatchUp';
import { Sandbox } from '../sim/sandbox';

const Pages: Record<Page, React.LazyExoticComponent<() => ReactNode>> = {
  dashboard: lazy(() => import('./pages/Dashboard')), map: lazy(() => import('./pages/MapPage')), airports: lazy(() => import('./pages/Airports')),
  routes: lazy(() => import('./pages/Routes')), flights: lazy(() => import('./pages/Flights')), timetable: lazy(() => import('./pages/Timetable')),
  fleet: lazy(() => import('./pages/Fleet')), market: lazy(() => import('./pages/Market')), maintenance: lazy(() => import('./pages/Maintenance')),
  crew: lazy(() => import('./pages/Crew')), passengers: lazy(() => import('./pages/Passengers')), cargo: lazy(() => import('./pages/Cargo')),
  finance: lazy(() => import('./pages/Finance')), marketing: lazy(() => import('./pages/Marketing')), research: lazy(() => import('./pages/Research')),
  advisor: lazy(() => import('./pages/Advisor')), competitors: lazy(() => import('./pages/Competitors')), alliances: lazy(() => import('./pages/Alliances')),
  infrastructure: lazy(() => import('./pages/Infrastructure')), news: lazy(() => import('./pages/News')), analytics: lazy(() => import('./pages/Analytics')),
  rankings: lazy(() => import('./pages/Rankings')), achievements: lazy(() => import('./pages/Achievements')), sandbox: lazy(() => import('./pages/SandboxPage')),
  settings: lazy(() => import('./pages/Settings')),
};
const NAV: { group: string; items: { id: Page; label: string; icon: string }[] }[] = [
  { group: 'Overview', items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }, { id: 'map', label: 'World Map', icon: 'map' }, { id: 'advisor', label: 'AI Advisor', icon: 'advisor' }, { id: 'news', label: 'News', icon: 'news' }] },
  { group: 'Network', items: [{ id: 'airports', label: 'Airports', icon: 'airport' }, { id: 'routes', label: 'Routes', icon: 'routes' }, { id: 'timetable', label: 'Timetable', icon: 'timetable' }, { id: 'flights', label: 'Flight Operations', icon: 'flights' }] },
  { group: 'Fleet', items: [{ id: 'fleet', label: 'Fleet', icon: 'fleet' }, { id: 'market', label: 'Aircraft Market', icon: 'market' }, { id: 'maintenance', label: 'Maintenance', icon: 'maintenance' }] },
  { group: 'Business', items: [{ id: 'passengers', label: 'Passengers', icon: 'passengers' }, { id: 'cargo', label: 'Cargo & Charter', icon: 'cargo' }, { id: 'crew', label: 'Crew & Staff', icon: 'crew' }, { id: 'finance', label: 'Finance', icon: 'finance' }, { id: 'marketing', label: 'Marketing', icon: 'marketing' }, { id: 'research', label: 'Research', icon: 'research' }] },
  { group: 'World', items: [{ id: 'competitors', label: 'Competitors', icon: 'competitors' }, { id: 'alliances', label: 'Alliances', icon: 'alliances' }, { id: 'infrastructure', label: 'Airports & Infra', icon: 'infrastructure' }] },
  { group: 'Insights', items: [{ id: 'analytics', label: 'Analytics', icon: 'analytics' }, { id: 'rankings', label: 'Rankings', icon: 'rankings' }, { id: 'achievements', label: 'Achievements', icon: 'achievements' }] },
  { group: 'System', items: [{ id: 'sandbox', label: 'Sandbox', icon: 'sandbox' }, { id: 'settings', label: 'Settings & Saves', icon: 'settings' }] },
];

export function App() {
  const { s, ui } = useGame();
  return (
    <>
      {ui.screen === 'menu' && <MainMenu />}
      {ui.screen === 'catchup' && <CatchUpScreen onDone={finishCatchUp} />}
      {ui.screen === 'game' && s && <GameLayout />}
      <div className="toasts">{ui.toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`} onClick={() => t.link && openLink(t.link)} style={t.link ? { cursor: 'pointer' } : undefined}>{t.text}</div>)}</div>
    </>
  );
}
export function openLink(link: string): void {
  const [kind, id] = link.split(':');
  if (kind === 'aircraft') navigate('fleet', { ac: id });
  else if (kind === 'flight') navigate('flights', { flight: id });
  else if (kind === 'route') navigate('routes', { route: id });
  else if (kind === 'airport') navigate('airports', { id });
}

function GameLayout() {
  const { s, ui } = useGame();
  const al = s.airlines[s.playerId];
  const PageC = Pages[ui.page] ?? Pages.dashboard;
  const unread = s.news.filter((n) => !n.read && (n.airlineId === s.playerId || n.priority >= 2)).length;
  const recs = s.advisor.recs.length;
  const decisions = s.decisions.filter((d) => !d.resolved).length;
  const hub = al.hubs[0];
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><AirlineLogo al={al} size={30} /><div><div className="brand-name">{al.name}</div><div className="brand-sub">{al.iata} · {al.slogan}</div></div></div>
        <div className="clock" title="Game time (UTC) and local time at your main hub">
          <span className="d">{new Date(s.time).toISOString().slice(0, 10)}</span>{new Date(s.time).toISOString().slice(11, 16)}Z
          <span className="dim small" style={{ marginLeft: 8 }}>{hub} {fmtLocal(s.time, ap(hub).utc)}</span>
        </div>
        {s.settings.realTime ? <span className="badge acc" title="Real-time mode: one game second per real second">REAL-TIME</span> : (
          <div className="speed">
            <button className={s.paused ? 'on' : ''} onClick={togglePause} title="Pause / resume (Space)"><Icon name={s.paused ? 'play' : 'pause'} size={12} /></button>
            {SPEED_LABELS.slice(1).map((l, i) => <button key={l} className={!s.paused && s.speed === i + 1 ? 'on' : ''} title={SPEED_HINT[i + 1]} onClick={() => setSpeed(i + 1)}>{l}</button>)}
          </div>
        )}
        <div className="tb-sep" />
        <div className="tb-stat"><span className="l">Cash</span><span className={`v ${al.cash < 0 ? 'bad' : ''}`}>{fmtM(al.cash)}</span></div>
        <div className="tb-stat"><span className="l">Fleet</span><span className="v">{Object.values(s.aircraft).filter((a) => a.ownerId === s.playerId).length}</span></div>
        <div className="tb-stat"><span className="l">Airborne</span><span className="v">{Object.values(s.flights).filter((f) => f.airlineId === s.playerId && f.actDep && !f.actArr).length}</span></div>
        <div className="tb-stat"><span className="l">Rating</span><span className="v">{al.finance.creditRating}</span></div>
        <div className="grow" />
        {decisions > 0 && <Btn kind="primary" size="sm" onClick={() => navigate('dashboard', { decisions: '1' })}>{decisions} decision{decisions > 1 ? 's' : ''} pending</Btn>}
        <span className="dim tiny">{ui.saving ? 'Saving…' : ui.lastSaveAt ? `Saved ${new Date(ui.lastSaveAt).toLocaleTimeString()}` : ''}</span>
        <Btn size="sm" kind="ghost" title="Quick save" onClick={() => manualSave(ui.slotId)}><Icon name="save" size={14} /></Btn>
        <Btn size="sm" kind="ghost" onClick={() => quitToMenu()}>Menu</Btn>
      </header>
      <nav className="sidebar">
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="sb-group">{g.group}</div>
            {g.items.map((it) => (
              <div key={it.id} className={`sb-item ${ui.page === it.id ? 'active' : ''}`} onClick={() => navigate(it.id)} title={it.label}>
                <Icon name={it.icon} /><span className="sb-label">{it.label}</span>
                {it.id === 'news' && unread > 0 && <span className="sb-badge">{unread > 99 ? '99+' : unread}</span>}
                {it.id === 'advisor' && recs > 0 && <span className="sb-badge info">{recs}</span>}
              </div>
            ))}
          </div>
        ))}
      </nav>
      <main className="main">
        <Suspense fallback={<div className="empty">Loading…</div>}><PageC /></Suspense>
      </main>
      {s.gameOver && <GameOverModal />}
    </div>
  );
}
function GameOverModal() {
  const { s } = useGame();
  return (
    <Modal title="Bankruptcy" onClose={() => undefined} footer={<>
      <Btn onClick={() => navigate('settings')}>Load a save</Btn>
      <Btn onClick={() => quitToMenu()}>Main menu</Btn>
      <Btn kind="primary" onClick={() => { Sandbox.bailout(s); navigate('dashboard'); }}>Continue in sandbox (bailout)</Btn>
    </>}>
      <p>{s.gameOver?.reason}</p>
      <p className="muted">You can load an earlier save, start a new airline, or continue playing in sandbox mode with an emergency cash injection (the bailout is recorded in the sandbox log).</p>
    </Modal>
  );
}
// keyboard shortcuts
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (uiState().screen !== 'game') return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (/^Digit[1-8]$/.test(e.code)) setSpeed(Number(e.code.slice(5)));
  });
}
