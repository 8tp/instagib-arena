// At the cars of the market: the key for the spot before you, and the window once it is open.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { toast } from '../../deck-core';
import { hubCars, type HubCarsTalk } from '../../game/hub/cars-talk';
import { HUB_CARS } from '../../game/hub/protocol';
import type { HubTalk } from '../../game/hub/talk';
import { Cap, kitSfx } from '../../kit';
import { Booth } from './Booth';
import type { Who } from './Stand';
import { parkNo } from './words';
import './meet.css';

export default function Cars({ cars = hubCars, talk, spot, playing, askKey, you }: {
  cars?: HubCarsTalk;
  talk: HubTalk;
  spot: number | null; // before you
  playing: boolean; // nobody types and no menu is up
  askKey: string; // KeyboardEvent.code
  you: Who;
}) {
  const now = useSyncExternalStore(cars.watch, cars.get);
  const [off, setOff] = useState<ReadonlySet<number>>(new Set()); // a car is just driving off there
  useEffect(() => {
    const waits = new Set<number>();
    const stop = cars.on((e) => {
      if (e.kind === 'no') toast(parkNo(e.no), { sound: 'uiError' });
      if (e.kind !== 'left') return;
      const { place } = e.car;
      setOff((o) => new Set([...o, place]));
      waits.add(window.setTimeout(() => setOff((o) => new Set([...o].filter((x) => x !== place))), HUB_CARS.offMs));
    });
    return () => { stop(); waits.forEach((t) => window.clearTimeout(t)); };
  }, [cars]);
  const at = playing && !now.look && spot !== null && !off.has(spot) ? spot : null;
  useEffect(() => {
    if (at === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== askKey || e.repeat || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (cars.now.cars.has(at)) return cars.open(at);
      kitSfx.press();
      cars.park(at);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cars, at, askKey]);

  const { look } = now;
  if (look) return <Booth key={look.place} cars={cars} talk={talk} you={you} />;
  if (at === null) return null;
  const word = now.mine === at ? 'Your car' : now.cars.has(at) ? 'Look' : 'Park';
  return <p key={`${at} ${word}`} className='k pm-do pm-car'><span><Cap pad='inspect' code={askKey}>{askKey.replace(/^Key/, '')}</Cap><b>{word}</b></span></p>;
}
