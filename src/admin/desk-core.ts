// What every place of the staff page shares: where we are, whose page is open, what
// was done last, and asking the server again while somebody looks.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { SymbolName } from '../kit';
import { pollWhileVisible } from '../live';
import { getJSON, postJSON } from './api';
import type { Desk } from './desk';

export const PLACES = ['today', 'queue', 'players', 'growth', 'game', 'economy', 'tech', 'send', 'log'] as const;
export type Place = (typeof PLACES)[number];
export const PLACE: Record<Place, { word: string; sym: SymbolName }> = {
  today: { word: 'Today', sym: 'watch' },
  queue: { word: 'Queue', sym: 'flag' },
  players: { word: 'Players', sym: 'people' },
  growth: { word: 'Growth', sym: 'bars' },
  game: { word: 'Game', sym: 'gun' },
  economy: { word: 'Economy', sym: 'vault' },
  tech: { word: 'Tech', sym: 'screen' },
  send: { word: 'Send', sym: 'gift' },
  log: { word: 'Log', sym: 'news' },
};

// #place/sub/name?who=ID. The names the page had before still lead somewhere.
export type Route = { place: Place; sub: string; name: string; who: string };
const BEFORE: Record<string, [Place, string]> = {
  overview: ['today', ''], engagement: ['growth', ''], retention: ['growth', ''], matches: ['game', ''], feedback: ['queue', ''],
  items: ['send', 'items'], grant: ['send', 'grant'], codes: ['send', 'codes'], gifts: ['send', 'letters'], letters: ['send', 'letters'],
};
const plain = (s: string | undefined): string => {
  try { return decodeURIComponent(s ?? ''); } catch { return ''; }
};
export function readRoute(hash: string): Route {
  const [path, ask] = hash.replace(/^#/, '').split('?');
  const [a = '', b, c] = path.split('/');
  const who = new URLSearchParams(ask).get('who') ?? '';
  const old = BEFORE[a];
  if (old) return { place: old[0], sub: old[1], name: plain(b), who };
  const place = PLACES.find((p) => p === a) ?? 'today';
  if (place === 'players' && b) return { place, sub: '', name: '', who: who || plain(b) }; // #players/NAME opens them
  return { place, sub: plain(b), name: plain(c), who };
}
export function writeRoute(r: Route): string {
  const path = [r.place, r.sub, r.sub && r.name].filter(Boolean).map((s) => encodeURIComponent(s)).join('/');
  return `#${path}${r.who ? `?who=${encodeURIComponent(r.who)}` : ''}`;
}

// ── Asked again while the tab is in front ────────────────────────────────────
export type Kept<T> = { data: T | null; wrong: string; reload: () => Promise<void> };
export function useKept<T>(url: string | null, every = 60_000): Kept<T> {
  const [got, setGot] = useState<{ url: string | null; data: T | null; wrong: string }>({ url, data: null, wrong: '' });
  const now = useRef(url);
  useEffect(() => { now.current = url; }, [url]);
  const reload = useCallback(async () => {
    if (!url) return;
    const r = await getJSON<T>(url);
    if (now.current !== url) return; // another one is asked for by now
    setGot((had) => (r.ok ? { url, data: r.data, wrong: '' } : { url, data: had.url === url ? had.data : null, wrong: r.message }));
  }, [url]);
  useEffect(() => {
    if (!url) return;
    if (!every) return void reload();
    return pollWhileVisible(() => void reload(), every);
  }, [url, every, reload]);
  return got.url === url ? { data: got.data, wrong: got.wrong, reload } : { data: null, wrong: '', reload };
}

// ── Shared by all of them ────────────────────────────────────────────────────
export type DeskNow = {
  go: (place: Place, sub?: string, name?: string) => void;
  open: (id: string) => void; // somebody's page
  did: (text: string, undo?: () => Promise<boolean>) => void;
  queue: Kept<Desk>;
  changed: number; // goes up when something was done to somebody
};
export const DeskContext = createContext<DeskNow | null>(null);
export function useDesk(): DeskNow {
  const d = useContext(DeskContext);
  if (!d) throw new Error('outside the staff page');
  return d;
}

// ── A table as a file ────────────────────────────────────────────────────────
type Cell = string | number | boolean | null | undefined;
// A cell that starts like a formula would run in a spreadsheet: names are players' own words.
const cell = (v: Cell): string => {
  const s = v === null || v === undefined ? '' : String(v);
  const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
export const csvText = (rows: Cell[][]): string => `${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
// The log gets a line first; without it there is no file. False: that didn't work.
export async function saveCsv(name: string, rows: Cell[][]): Promise<boolean> {
  if (!(await postJSON('/api/admin/exported', { what: name, rows: rows.length - 1 }))) return false;
  const url = URL.createObjectURL(new Blob(['\ufeff', csvText(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `instagib-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
