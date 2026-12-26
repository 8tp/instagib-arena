// ?uilab=plaza&show=list: who is at the Drive-in, in the pause menu. &n=32: so many people.
import { useMemo, useState } from 'react';
import { DYES } from '../../game/dyes';
import { mapById } from '../../game/arena-map-data';
import { HUB_MAP, type HubRequests } from '../../game/hub/protocol';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import type { RobotLook } from '../look';
import { MatchMenu } from '../match/MatchMenu';
import { PeopleBoard, type Bond, type Person } from '../plaza/People';
import { lookOf } from '../results/from-match';
import { LOOKS, YOU } from './sample';

const MORE = ['Fennel', 'half_past', 'Orla', 'tin can', 'Wobbly Table', 'nine', 'Marigold', 'soup', 'Captain Lint', 'velvet', 'Birch', 'OK then', 'zigzag', 'Pepperoni Pete', 'quill', 'Hazel', 'lampshade', 'Noodle', 'the_real_ghost_9000', 'Tully', 'ivy', 'Gus', 'marble', 'Sundial'];
const HATS = ['wizard', 'cowboy', 'chef', 'viking', 'pirate', 'cone', 'beanie', 'samurai', 'knight'];
const CARDS = ['tide', 'koi', 'papercut', 'visor', 'slate'];
const BONDS: Bond[] = ['friend', 'none', 'none', 'friend', 'sent', 'none', 'asks', 'none', 'blocked', 'none', 'none'];

export function PeopleLab({ n, src }: { n: number; src: string }) {
  const [bonds, set] = useState<Record<string, Bond>>({});
  const [requests, take] = useState<HubRequests>('everyone');
  const people = useMemo(() => {
    const names = [...Object.keys(LOOKS), ...MORE];
    const all = Array.from({ length: n - 1 }, (_, i): Person => {
      const name = names[i];
      const look: RobotLook = (LOOKS as Record<string, RobotLook>)[name] ?? { color: '#888888', items: { hat: { d: `hat.${HATS[i % HATS.length]}` }, dye: { d: DYES[(i * 5) % DYES.length].id } } };
      const now = i % 7 === 2 ? 'Playing' : i % 6 === 3 ? (i % 4 === 3 ? 'Battling' : 'Trading') : undefined;
      const guest = i % 9 === 5;
      return { id: name, name, look: { ...look, items: { ...look.items, card: { d: `card.${CARDS[i % CARDS.length]}` } } }, bond: guest ? null : bonds[name] ?? BONDS[i % BONDS.length], now, does: now || guest || i % 10 === 7 ? [] : [{ word: 'Trade', sym: 'trades', go: () => {} }, { word: 'Battle', sym: 'duel', go: () => {} }] };
    });
    return [{ id: 'you', name: 'biscuit', look: { ...YOU, items: { ...YOU.items, card: { d: 'card.koi' } } }, me: true, bond: null, does: [] }, ...all.sort((a, b) => Number(b.bond === 'friend') - Number(a.bond === 'friend') || a.name.localeCompare(b.name))];
  }, [n, bonds]);
  const locals = useMemo(() => (mapById(HUB_MAP).hub?.residents ?? []).map((r) => ({ id: r.name, name: r.name, look: lookOf(r.name, r.looks) })), []);
  const none = () => {};
  return (
    <div className='k is-match m-live' data-paused='' style={{ background: `url(${src}) 50% 50% / 100% 100% no-repeat` }}>
      <MatchMenu pause={{ onResume: none, onSettings: none, onLeave: none, keys: DEFAULT_SETTINGS.keybinds, plaza: true, who: (
        <PeopleBoard people={people} locals={locals} room={32} requests={requests} onRequests={take} onReport={none}
          onFriend={(what, name) => set((b) => ({ ...b, [name]: ({ add: 'sent', accept: 'friend', block: 'blocked', unblock: 'none' } as const)[what] }))} />
      ) }} />
    </div>
  );
}
