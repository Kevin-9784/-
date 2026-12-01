import type { GameState, NewsCategory, NewsItem } from './types';
import { newId } from './rng';

const NEWS_CAP = 400;
/** Add a news item / notification generated from a simulation event. */
export function addNews(s: GameState, cat: NewsCategory, title: string, body: string, priority: NewsItem['priority'] = 1, airlineId?: string, link?: string): NewsItem {
  const n: NewsItem = { id: newId(s, 'n'), t: s.time, cat, title, body, priority, read: false, airlineId, link };
  s.news.push(n);
  if (s.news.length > NEWS_CAP) {
    // drop the oldest low-priority items first
    const idx = s.news.findIndex((x) => x.priority <= 1 && x.read);
    s.news.splice(idx >= 0 ? idx : 0, 1);
  }
  newsListeners.forEach((l) => l(n));
  return n;
}
type Listener = (n: NewsItem) => void;
const newsListeners = new Set<Listener>();
export function onNews(l: Listener): () => void { newsListeners.add(l); return () => newsListeners.delete(l); }
