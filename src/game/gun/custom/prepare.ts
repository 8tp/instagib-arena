import { finish, nextFrame, spread } from '../../character/body';
import { bodyDone, bodyWork, type Lod } from './kit';

// Getting a special gun ready beside the match. Built in one go when somebody
// first shows up with one, it costs a slow laptop 30 to 80 ms in the middle of a
// fight. So it is built a few milliseconds per frame, one gun at a time, and
// whoever is to hold it holds the standard gun in its colours until then
// (character/gun.ts for other players, game.ts for the first-person gun).
// The robots do the same (character/body.ts prepareBody).

export const gunBuilt = bodyDone;

let queue: Promise<unknown> = Promise.resolve();
const preparing = new Map<string, Promise<void>>();

export function prepareGun(key: string, lod: Lod): Promise<void> {
  const id = `${key}-${lod}`;
  let p = preparing.get(id);
  if (!p) {
    p = queue
      .then(nextFrame) // the frame that brings a new player in has enough to do
      .then(() => {
        const work = bodyWork(key, lod);
        return work ? spread(work) : undefined;
      })
      .finally(() => preparing.delete(id));
    queue = p.catch(() => undefined);
    preparing.set(id, p);
  }
  return p;
}

// Behind a loading screen: all at once.
export function buildGunNow(key: string, lod: Lod): void {
  const work = bodyWork(key, lod);
  if (work) finish(work);
}

// A gun never changes shape within this long of its last shot (seconds).
export const SHOT_BUSY = 0.3;
