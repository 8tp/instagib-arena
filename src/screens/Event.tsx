// Events on the screens: the "2x" that is the same everywhere (Home, a kill, the
// results, the staff page), and the sign on Play.
import { useEffect, useState } from 'react';
import { EVENT_KINDS, eventName, eventToShow, isOn, type EventKind, type GameEvent, type Twice } from '../game/events';
import { timeLeft } from './words';
import './event.css';

// What is doubled: "2x XP", "2x" and a coin, or only "2x" where the thing itself stands beside it.
export function TwiceSign({ of, anchor, className = '' }: { of?: Partial<Twice>; anchor?: string; className?: string }) {
  return (
    <span className={`e-twice k-big ${className}`} data-anchor={anchor}>
      2x{of?.xp && <small>XP</small>}{of?.coins && <img src='/ui/coin.svg' alt='coins' draggable={false} />}
    </span>
  );
}

const DAY = 86_400_000;
const midnight = (at: number): number => new Date(at).setHours(0, 0, 0, 0);
// "3 PM", "tomorrow, 3 PM", "Friday, 7 PM", "Jan 22, 7 PM", on the player's own clock.
const at = (t: number, now: number): [day: string, hour: string] => {
  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', ...(new Date(t).getMinutes() && { minute: '2-digit' }) }).format(t);
  const days = Math.round((midnight(t) - midnight(now)) / DAY);
  return [days < 1 ? '' : days < 2 ? 'tomorrow' : new Intl.DateTimeFormat('en-US', days < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' }).format(t), hour];
};

// One line: "Rush hour, 42 min left", "Rush hour at 3 PM", "Double XP weekend Friday at 7 PM".
export type EventSays = { event: GameEvent; on: boolean; soon: boolean; name: string; when: string }; // soon: within a day
export function eventSays(events: readonly GameEvent[], now: number, mapName?: (id: string) => string): EventSays | null {
  const is = eventToShow(events, now);
  if (!is) return null;
  const { event, on } = is;
  const left = event.to - now;
  const [day, hour] = at(on ? event.to : event.from, now);
  return {
    event, on, soon: !on && event.from - now < DAY, name: eventName(event),
    when: !on ? ` ${day && `${day} `}at ${hour}` : event.map ? `, ${mapName?.(event.map) ?? event.map}` : left < DAY ? `, ${timeLeft(left)}` : `, until ${day} ${hour}`,
  };
}

type Known = { list: readonly GameEvent[]; skew: number };
// Whether one of these is on, for whoever only wants to know that.
export function useEventOn(e: Known | undefined, kind: EventKind): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const look = () => setOn(!!e && isOn(e.list, kind, Date.now() + e.skew));
    look();
    const t = window.setInterval(look, 5000);
    return () => window.clearInterval(t);
  }, [e, kind]);
  return on;
}

export function useEventSays(e: Known | undefined, mapName?: (id: string) => string): EventSays | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(t);
  }, []);
  return e?.list.length ? eventSays(e.list, now + e.skew, mapName) : null;
}

export function EventTab({ says }: { says: EventSays }) {
  const { twice } = EVENT_KINDS[says.event.kind];
  return (
    <span className={`e-tab ${says.on ? 'is-on' : ''}`} data-event={says.event.id}>
      {twice && <TwiceSign key={String(says.on)} of={{ [twice]: true }} />}
      <span><b>{says.name}</b>{says.when}</span>
    </span>
  );
}
