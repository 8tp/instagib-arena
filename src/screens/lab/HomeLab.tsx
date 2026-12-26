import { useState } from 'react';
import { NowPlayingView } from '../../music/NowPlaying';
import type { GameEvent } from '../../game/events';
import { mapStill } from '../../ui/map-stills';
import { mapName } from '../live/map-names';
import { Home, type HomeData } from '../Home';
import { StageView } from '../StageView';
import { LOOKS, robot, YOU } from './sample';

const FULL: HomeData = {
  level: 12, at: 0.64, coins: 1240, mail: { waiting: 2, news: true }, signIn: false,
  next: { map: 'Derrick', picture: mapStill('derrick') ?? '', players: 5, of: 8 },
  cases: 1, untilCase: null,
  weekly: { name: 'Flick', left: '2 days left', top: [{ name: 'mossy', score: '31', look: LOOKS.mossy }, { name: 'Ozzy B', score: '29', look: LOOKS['Ozzy B'] }, { name: 'pancake', score: '27', look: LOOKS.pancake }] },
  friends: { online: [{ name: 'Kettle', look: LOOKS.Kettle }, { name: 'sir_reginald', look: LOOKS.sir_reginald }, { name: 'dot', look: LOOKS.dot }], asks: 0 },
  live: [{ id: 1, killer: 'mossy', victim: 'Kettle' }, { id: 2, killer: 'plumtree', victim: 'dot' }],
};
const STATES: Record<string, Partial<HomeData>> = {
  full: { ready: 2 },
  plaza: { ready: 2, plaza: 9 },
  guest: { level: 3, at: 0.4, coins: 240, signIn: true, friends: null, online: 7 },
  new: { level: 1, at: 0, coins: 0, signIn: true, friends: null, live: [], cases: 1, weekly: { name: 'Three strikes', left: '2 days left', top: [] } },
  nobody: { next: { map: 'Derrick', picture: mapStill('derrick') ?? '', players: 0, of: 8 }, live: [], friends: { online: [], asks: 0 }, cases: 0, untilCase: 1, weekly: { name: 'Three strikes', left: '6 days left', top: [] } },
  away: { next: null, live: [], friends: { online: [], asks: 0 }, cases: 0, untilCase: 2, weekly: null },
  busy: { busy: true },
  fresh: { fresh: 2, cases: 0, untilCase: 2 },
  monday: { weekly: { ...FULL.weekly!, name: 'No miss', left: '6 days left', past: true } },
};

const H = 3_600_000;
const T0 = Date.now();
const EVENTS: Record<string, GameEvent[]> = {
  rush: [{ id: 'a', kind: 'rush', from: T0 - 26 * 60_000, to: T0 + 34 * 60_000 }],
  xp: [{ id: 'b', kind: 'xp', from: T0 - 6 * H, to: T0 + 47 * H }],
  soon: [{ id: 'c', kind: 'rush', from: Math.ceil(T0 / H) * H, to: T0 + 9 * H }],
  friday: [{ id: 'd', kind: 'xp', from: Math.ceil(T0 / H) * H + 30 * H, to: T0 + 90 * H }],
  map: [{ id: 'e', kind: 'map', map: 'derrick', from: T0 - 6 * H, to: T0 + 47 * H }],
  hill: [{ id: 'f', kind: 'hill', from: T0 - 1 * H, to: T0 + 3 * H }],
};

// ?uilab=home&state=full|plaza|guest|new|nobody|away|busy|fresh|monday&event=rush|xp|soon|friday|map|hill&touch&still&flat
export default function HomeLab() {
  const q = new URLSearchParams(window.location.search);
  const state = q.get('state') ?? 'full';
  const [said, say] = useState('');
  const isNew = state === 'new';
  return (
    <>
      <StageView place='street' you={isNew ? robot('#3fb4e8') : YOU} stand='.h-stand' taunt='emote.airguitar' plain={isNew} live={!q.has('still')} low={q.has('still')} flat={q.has('flat')} />
      <Home data={{ ...FULL, ...STATES[state], events: { list: EVENTS[q.get('event') ?? ''] ?? [], skew: 0 }, touch: q.has('touch') }} mapName={mapName} go={say} music={<NowPlayingView name='Loose Bolts' on={!q.has('paused')} still={q.has('still')} />} />
      <output hidden>{said}</output>
    </>
  );
}
