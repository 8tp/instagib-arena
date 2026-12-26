// /training: the training range. The drills are listed in
// src/game/training/drills.ts, the medals in medals.ts, the course in layout.ts.

import { WEEKLY_MEDAL_CREDITS } from '../../src/game/economy-numbers';
import { MEDALS, TURN, type WeeklyId } from '../../src/game/training/weekly';
import type { Page } from './page';

const DRILLS: ReadonlyArray<readonly [string, string]> = [
  ['Warm\u2011up', '75 seconds without a stop: flicks, then robots all around you, then one who shoots back.'],
  ['Flick', 'Somebody steps out. Turn, shoot, next.'],
  ['Strafe', 'Robots on the ground that change direction.'],
  ['Air', 'Robots that jump, boost and drop from ledges.'],
  ['Doors', 'Somebody comes through a doorway. Watch the edge and wait.'],
  ['Behind', 'You hear them before you see them. Turn around.'],
  ['Heads', 'Only the head is showing, or only the head counts.'],
  ['Duel', 'One robot that fights back, in ten levels.'],
  ['Course', 'Strafe-jump, dash, boost and wall-jump against the clock.'],
];

// The same words as in src/screens/weekly-words.ts, which is not in the server's image. tests/pages.test.ts compares them.
export const WEEKLY: Record<WeeklyId, readonly [name: string, how: string]> = {
  flick: ['Flick', 'Robots step out, 40 seconds'],
  course: ['Course', 'The whole course, once'],
  nomiss: ['No miss', 'The first miss ends it'],
  climb: ['Climb', 'Better and better bots, three lives'],
  doors: ['Doors', 'Hit them before they shoot'],
  air: ['Air', 'Robots in the air, 40 seconds'],
  strikes: ['Three strikes', 'Three get away and it ends'],
};
const limits = (id: WeeklyId) => `${MEDALS[id].slice(0, 3).join(' · ')}${id === 'course' ? ' s' : ''}`;
const [, bronze, silver, gold] = WEEKLY_MEDAL_CREDITS;

export const TRAINING: Page = {
  path: '/training',
  title: 'Aim Trainer and Movement Course | Instagib Arena',
  description: 'A free aim trainer in the browser: nine drills with real robots, every miss drawn for you, and a movement course where you race your own ghost.',
  heading: 'Training range',
  image: { src: '/maps/training.webp', width: 1280, height: 720, alt: 'A shooting range with big painted numbers, beside it a deep pit with blue edges, and high platforms behind' },
  body: `
<p class="lede">An aim trainer with the real gun, real robots and the speed of a real match. No account, no download.</p>
<img class="wide" src="/maps/training.webp" width="1280" height="720" alt="A shooting range with big painted numbers, beside it a deep pit with blue edges, and high platforms behind">
<h2>Nine drills</h2>
<table><tbody>${DRILLS.map(([name, what]) => `<tr><td>${name}</td><td>${what}</td></tr>`).join('\n')}
</tbody></table>
<p>The aim drills last 40 seconds. The robots stand as far away as people do in matches: half of them within 16 meters.</p>
<h2>What you see afterwards</h2>
<p>All your misses, drawn around one robot. If most of them went the same way, you get one word for it, like late, early or high. If they are all over the place, it says nothing.</p>
<p>After thirty flicks it may offer you another mouse speed, but only if most of them ended on the same side of the robot. You can try it and undo it.</p>
<h2>The course</h2>
<p>Six parts: hops, a corner, a dash, a boost, wall-jumps, and then everything at once. Your best run goes along as a ghost. If you fall, you go on from the start of that part. The moves and their numbers are on <a href="/movement">movement</a>.</p>
<h2 id="weekly">The weekly challenge</h2>
<p>A new one starts every Monday at 00:00 UTC, the same for everybody. Try as often as you like, your best run counts.</p>
<table><thead><tr><th>Challenge</th><th class="n">Bronze · silver · gold</th></tr></thead><tbody>${TURN.map((id) => `
<tr><td>${WEEKLY[id][0]}<br><span class="meta">${WEEKLY[id][1]}</span></td><td class="n">${limits(id)}</td></tr>`).join('')}
</tbody></table>
<p>Bronze pays ${bronze} coins, silver ${silver}, gold ${gold}. A better medal later in the week pays the difference. Above gold there is a star, for the honor. You can play as a guest, but the board and the coins need a free account.</p>
<h2>Ten good minutes</h2>
<ol>
<li>Warm-up, once.</li>
<li>Flick, twice. Go for hits, not for speed.</li>
<li>Strafe or Air, whichever you like less.</li>
<li>The course, three times.</li>
<li>Then play. People move in ways no robot does.</li>
</ol>
<p>Your bests in the drills stay in your browser. The drills don't give XP or coins, so nobody is ahead of you for having sat here.</p>`,
};
