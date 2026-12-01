/** Minimal inline SVG icon set (stroke icons, 16px). */
const P: Record<string, string> = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  airport: 'M12 2v6M5 10h14l-2 4H7zM8 14l-1 8M16 14l1 8M10 22h4',
  routes: 'M5 19c4-8 10-8 14-14M5 19a2 2 0 1 0 0 .1M19 5a2 2 0 1 0 0 .1',
  flights: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z',
  timetable: 'M4 5h16v15H4zM4 9h16M9 5V3M15 5V3M8 13h3M13 13h3M8 16h3',
  fleet: 'M2 12h20M12 3l2 9-2 9M6 12l-2-4M6 12l-2 4M18 12l2-3M18 12l2 3',
  market: 'M3 6h18l-2 9H5zM5 15l-1 4h16M9 21h.01M17 21h.01',
  maintenance: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  crew: 'M16 20v-2a4 4 0 0 0-8 0v2M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 20v-2a3 3 0 0 0-2-2.8M4 20v-2a3 3 0 0 1 2-2.8',
  passengers: 'M9 7a2 2 0 1 0 0-.1M7 22v-7H5l2-6h4l2 6h-2v7M17 10h3v9h-3zM18.5 10V8',
  cargo: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  finance: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  marketing: 'M3 11v2l13 5V6zM16 9a3 3 0 0 1 0 6M6 13l1 6h3l-1-5',
  research: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7 15h10',
  advisor: 'M12 3a7 7 0 0 0-4 12.7V18h8v-2.3A7 7 0 0 0 12 3zM9 21h6',
  competitors: 'M3 21h18M5 21V10l4-3v14M13 21V5l6 3v13',
  alliances: 'M8 12a4 4 0 1 0 0-.1M16 12a4 4 0 1 0 0-.1',
  infrastructure: 'M3 21h18M4 21V9l8-6 8 6v12M9 21v-6h6v6',
  news: 'M4 4h13v16H6a2 2 0 0 1-2-2zM17 8h3v10a2 2 0 0 1-2 2M7 8h7M7 12h7M7 16h4',
  analytics: 'M3 3v18h18M7 15l4-4 3 3 6-7',
  rankings: 'M8 21V11M16 21V7M12 21V3M4 21v-5M20 21v-8',
  achievements: 'M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  sandbox: 'M4 20h16M6 20l2-8h8l2 8M9 12V8a3 3 0 0 1 6 0v4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.6l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.4 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  play: 'M7 4l13 8-13 8z', pause: 'M7 4h4v16H7zM13 4h4v16h-4z', save: 'M5 3h11l3 3v15H5zM8 3v6h8M8 21v-7h8v7',
  menu: 'M3 6h18M3 12h18M3 18h18', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  plane: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z',
};
export function Icon({ name, size = 16, color }: { name: string; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name] ?? P.dashboard} />
    </svg>
  );
}
