// /king-of-the-hill. The numbers are the game's own (src/game/hill/rules.ts);
// tests/pages.test.ts counts the places against src/game/hill/hills.ts.

import { HILL_MS, hillLimit, NEXT_MS, TEAMS_FROM } from '../../src/game/hill/rules';
import { TIME_LIMIT_MS } from '../match-rules';
import { MAPS } from './maps';
import type { Page } from './page';

// By map id: where they are, and how many that makes.
export const PLACES: Record<string, readonly [string, number]> = {
  deepend: ['The stands, the tower behind the high board, both long decks', 4],
  library: ['Both lofts, two rooms upstairs', 4],
  backrooms: ['Three upstairs in the office, one in the shallow water below', 4],
  causeway: ['The north and the south gate, the west and the east keep', 4],
  reactor: ['Both balconies, the turbine casing, the tanks in the pump room', 4],
  lounge: ['The dining table, the coffee table, a box, the armchair', 4],
  nuketown: ['Both house roofs, both garage roofs', 4],
  containeryard: ['Both warehouse roofs, two container stacks', 4],
  derrick: ['The drilling tower, both pump houses', 3],
};

const s = (ms: number) => ms / 1000;

export const HILL: Page = {
  path: '/king-of-the-hill',
  title: 'King of the Hill, One Shot One Kill | Instagib Arena',
  description: 'King of the Hill in the browser, where every hit kills. How points work, when the hill moves, how many you need, and where the hills are on every map.',
  heading: 'King of the Hill',
  image: { src: '/maps/hill.webp', width: 1280, height: 720, alt: 'A robot on a roof inside a marked square, with a thin column of light over it' },
  body: `
<p class="lede">One marked spot. Be alone on it and you get a point a second. Every ${s(HILL_MS)} seconds it moves.</p>
<img class="wide" src="/maps/hill.webp" width="1280" height="720" alt="A robot on a roof inside a marked square, with a thin column of light over it">
<h2>The rules</h2>
<ul>
<li>While two sides are on the hill, nobody gets anything.</li>
<li>The next hill shows ${s(NEXT_MS)} seconds before it counts, in gold.</li>
<li>Kills are no points. They only clear the way.</li>
<li>From ${TEAMS_FROM} players on, it is Red against Blue. Below that, everyone for themselves.</li>
<li>After ${TIME_LIMIT_MS / 60_000} minutes the best score wins. On a tie, the next full second alone on the hill decides.</li>
</ul>
<table><thead><tr><th>Playing</th><th class="n">Points to win</th></tr></thead><tbody>${[2, 3, 4, 5].map((n) => `
<tr><td>${n} players</td><td class="n">${hillLimit(n, false)}</td></tr>`).join('')}
<tr><td>Two teams</td><td class="n">${hillLimit(TEAMS_FROM, true)}</td></tr>
</tbody></table>
<h2>How to hold it</h2>
<ul>
<li>Shoot first, then step on. A hill with two people on it is worth nothing to you.</li>
<li>In a team, one on the hill is enough. The others watch the ways up.</li>
<li>When the gold column shows, go. Whoever is there first gets the first points.</li>
<li>Every hill has at least three ways up. Don't look at only one.</li>
</ul>
<h2 id="places">Where the hills are</h2>
<table><tbody>${MAPS.map((m) => `
<tr><td><a href="/maps/${m.slug}">${m.name}</a></td><td>${PLACES[m.id][0]}</td></tr>`).join('')}
</tbody></table>
<h2>How to get into one</h2>
<p>After every public match except a duel, one of the three maps in the vote is King of the Hill. You can also create a match yourself, with friends or against bots. The moves that get you up there are on <a href="/movement">movement</a>.</p>`,
};
