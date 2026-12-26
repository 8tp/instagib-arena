// /ranked. The numbers are the game's own: src/game/ranked.ts, RANKED_TIERS in
// src/game/constants.ts, RANKED_MAP_POOL in src/game/arena-data.ts. How often the
// same two count is COUNTS in server/ranked-pairs.ts.

import { RANKED_MAP_POOL } from '../../src/game/arena-data';
import { RANKED_DUEL_FRAG_LIMIT, RANKED_TIERS } from '../../src/game/constants';
import { PLACEMENT_GAMES, READY_SEC, SEASON_GAMES } from '../../src/game/ranked';
import { RANKED_BASE_RATING } from '../db';
import { TIME_LIMIT_MS } from '../match-rules';
import { MAPS } from './maps';
import type { Page } from './page';

const pool = MAPS.filter((m) => (RANKED_MAP_POOL as readonly string[]).includes(m.id));

export const RANKED: Page = {
  path: '/ranked',
  title: 'Ranked 1v1 Duels in the Browser | Instagib Arena',
  description: 'Ranked one against one with railguns, free in the browser: placement matches, the three maps, all ranks with their ratings, and seasons with titles.',
  heading: 'Ranked duels',
  image: { src: '/maps/ranked.webp', width: 1280, height: 720, alt: 'Two robots aiming at each other across the hall of a library' },
  body: `
<p class="lede">One against one, first to ${RANKED_DUEL_FRAG_LIMIT} kills. Both have the same gun, so only you make the difference. You need a free account.</p>
<img class="wide" src="/maps/ranked.webp" width="1280" height="720" alt="Two robots aiming at each other across the hall of a library">
<h2>From search to match</h2>
<ol>
<li>Press Find match. You can play something else, watch or train while the search goes on.</li>
<li>When somebody is found, you both have ${READY_SEC} seconds to press Ready.</li>
<li>Each of you can ban one of the three maps.</li>
<li>After ${TIME_LIMIT_MS / 60_000} minutes the better score wins, and on a tie the next kill does. If you leave, you lose.</li>
</ol>
<h2>The maps</h2>
<ul class="cards">${pool.map((m) => `
<li><a href="/maps/${m.slug}"><img src="/maps/${m.slug}-card.webp" width="480" height="270" alt="${m.view.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" loading="lazy" decoding="async"><strong>${m.name}</strong></a></li>`).join('')}
</ul>
<h2>Your first ${PLACEMENT_GAMES} matches</h2>
<p>They find out how good you are, so they move your rating a lot. You see it after the last one, and from then on you are on the ladder.</p>
<h2 id="ranks">Ranks</h2>
<table><thead><tr><th>Rank</th><th class="n">From</th></tr></thead><tbody>${RANKED_TIERS.map((t) => `
<tr><td>${t.name}</td><td class="n">${t.min || `under ${RANKED_TIERS[RANKED_TIERS.length - 2].min}`}</td></tr>`).join('')}
</tbody></table>
<p>Everybody starts at ${RANKED_BASE_RATING}. A win against somebody better is worth more.</p>
<p>The same two people on one day count less and less: the second match half, the third a quarter, and after that nothing until tomorrow.</p>
<h2>Seasons</h2>
<p>${SEASON_GAMES} matches in a season earn you a title with your best rank in it. When a new season starts, every rating moves halfway back to ${RANKED_BASE_RATING}.</p>
<h2>Without a rating</h2>
<p>Ask somebody on your friends list for a duel. It doesn't change your rating. Or warm up on the <a href="/training">training range</a>, where one drill is a duel in ten levels.</p>`,
};
