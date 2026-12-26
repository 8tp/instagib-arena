// The player, once it is wanted: plugged into the page, its keys and the media keys.
import { makeDesk, tuneDesk } from './decks';
import { Player } from './player';
import { musicNow, onMusic } from './signals';
import { SONGS, TUNES } from './songs';
import { Tunes } from './tunes';

// What was heard last, for the next visit: four songs of the matches, a win tune and a lose tune.
const LAST = 'instagib-music';
const stored = (): string[] => {
  try {
    return (localStorage.getItem(LAST) ?? '').split(',').filter(Boolean);
  } catch {
    return [];
  }
};
const last = stored();
const matchSong = (id: string) => SONGS.some((s) => s.id === id && s.for === 'match');

const TUNES_AFTER_MS = 30_000; // into a match: whoever leaves at once needs none
export const tunes: Tunes = new Tunes(tuneDesk, musicNow, last.filter((id) => TUNES.some((t) => t.id === id)), () => player.update());
export const player: Player = new Player(makeDesk(() => player?.update()), musicNow, { recent: last.filter(matchSong), paused: musicNow().asks }, () => tunes.busy);
let soon = 0;
onMusic(() => {
  tunes.level();
  player.update();
  const plays = musicNow().place === 'match';
  if (plays && !soon) soon = window.setTimeout(() => tunes.fetch(), TUNES_AFTER_MS);
  else if (!plays) soon = (window.clearTimeout(soon), 0);
});

// The control's own buttons say what they want themselves.
const press = (e: Event) => { if (!(e.target as Element | null)?.closest?.('.u-music')) player.press(); };
window.addEventListener('pointerdown', press, { capture: true, passive: true });
window.addEventListener('keydown', press, { capture: true });

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
const next = (code: string, e: Event) => { if (code === musicNow().key && !typing(e.target) && player.playing) player.skip(); };
window.addEventListener('keydown', (e) => { if (!e.repeat) next(e.code, e); });
window.addEventListener('mousedown', (e) => next(`Mouse${e.button}`, e));

// Not for an empty chair.
const hide = () => player.hide(document.visibilityState === 'hidden');
document.addEventListener('visibilitychange', hide);
hide();

const media = navigator.mediaSession as MediaSession | undefined;
const KEYS = { play: player.toggle, pause: player.toggle, nexttrack: player.skip, previoustrack: player.back } as const;
let shown = '';
player.subscribe(() => {
  const p = player.playing;
  try {
    localStorage.setItem(LAST, [...player.recent.filter(matchSong), ...tunes.last].join());
  } catch { /* storage blocked */ }
  if (!media) return;
  media.playbackState = p ? (p.on ? 'playing' : 'paused') : 'none';
  if (shown === (p?.id ?? '')) return;
  if (!p !== !shown) {
    for (const [key, go] of Object.entries(KEYS)) {
      try {
        media.setActionHandler(key as MediaSessionAction, p && go);
      } catch { /* a key this browser doesn't know */ }
    }
  }
  shown = p?.id ?? '';
  media.metadata = p && new MediaMetadata({ title: p.name, artist: 'Instagib Arena' });
});

export { NowPlaying, SongTitle } from './NowPlaying';
