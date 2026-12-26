// /drive-in: the place to hang out, trade and sell (docs/hub.md), and the games hall in it
// (docs/casino.md). While the hall is closed nothing here speaks of it or of case battles.

import { GAME_NAMES } from '../../src/game/casino/names';
import { CASINO } from '../../src/game/economy-numbers';
import { HUB } from '../../src/game/hub/protocol';
import { TRADE } from '../../src/game/items/types';
import { hallOpen, type Page } from './page';

const VIEW = 'The gate of a drive-in cinema at dusk, with parked cars, strings of lamps and a big screen';
const GAMES = Object.values(GAME_NAMES);
// The names: src/game/hub/cars.ts. How to get them: src/game/top-shelf.ts.

const CARS: ReadonlyArray<readonly [string, string]> = [
  ['Hatchback', 'Yours from the start'],
  ['Pickup', 'Level 10'],
  ['Muscle Car', 'Level 40'],
  ['Sports Car', 'Level 60'],
  ['Supercar', 'Level 100, or Master in ranked'],
  ['Monster Truck', 'Play in 10 Rush hours'],
];

const HALL = `
<h2 id="battles">Case battles</h2>
<p>Two players open the same cases, one, three or five each. Both pay for their own. What counts is what the things are worth in Salvage: whoever has more gets everything. If it's equal, everybody keeps their own.</p>
<p>The terms stand on one page, and nothing starts before both of you have agreed to them. The chances are the same for both.</p>
<h2 id="games">The games hall</h2>
<p>Games of chance, played with coins: ${GAMES.slice(0, -1).join(', ')} and ${GAMES.at(-1)}.</p>
<ul>
<li>It is only for fun. Coins come from playing. They can't be bought, sold or paid out.</li>
<li>Every game shows its chances. They are the same for everybody.</li>
<li>Over time you get back a little less than you bet. This is no way to get rich.</li>
<li>Once you have lost ${CASINO.lossADay.toLocaleString('en-US')} coins in a day, that's it until tomorrow.</li>
<li>You don't want it? Switch it off in Settings, under Comfort. Then its shutters are down.</li>
</ul>`;

export const DRIVE_IN: Page = {
  path: '/drive-in',
  title: 'The Drive-in: Hang Out, Climb and Trade | Instagib Arena',
  description: 'The place to hang out in Instagib Arena: climb the roofs, race the course, trade face to face and sell from your own car. Free, in your browser.',
  heading: 'The Drive-in',
  image: { src: '/news/drive-in.webp', width: 1280, height: 720, alt: VIEW },
  body: `
<p class="lede">A drive-in cinema in the evening. No score, no kills, no hurry: shots hurt nobody there. It is always open from the menu, for up to ${HUB.people} players at a time, and you don't need an account to look around.</p>
<img class="wide" src="/news/drive-in.webp" width="1280" height="720" alt="${VIEW}">
<h2>What to do there</h2>
<ul>
<li><strong>Climb.</strong> Cars, roofs, a slide, a car wash: you can jump around on nearly everything.</li>
<li><strong>Race.</strong> The roof course has a clock, three medals and a board with the best times of the day.</li>
<li><strong>Search.</strong> Three secrets are hidden there.</li>
<li><strong>Show off.</strong> Press <kbd>V</kbd> to see yourself from behind.</li>
<li><strong>Wait for a match.</strong> Search for a ranked duel and stay. When somebody is found, off you go.</li>
</ul>
<h2 id="trade">Trade face to face</h2>
<ol>
<li>Walk up to somebody and press <kbd>E</kbd>. They say yes or no.</li>
<li>Both of you put in items, coins or both. After every change you wait three seconds before you can press Ready.</li>
<li>The last page shows what you give and what you get. Read it, then hold Confirm.</li>
</ol>
<p>Nothing changes hands until both have confirmed the same page. If somebody takes something out, you see it crossed out. A trade is final.</p>
<p>You need a free account, level ${TRADE.minLevel}, ${TRADE.minMatches} finished matches and one day of patience. You decide who may ask you: everyone, friends or nobody. That's in the list of players, on <kbd>Tab</kbd>.</p>
<h2 id="cars">Your own car</h2>
<p>Park on a free spot and sell from your trunk. Three of your things stand on show with their prices, and whoever walks up sees the rest and can buy. It is the Market on wheels, with the same rules and fees. When you leave, your car drives off and your things stay on the Market.</p>
<table><thead><tr><th>Car</th><th>How to get it</th></tr></thead><tbody>${CARS.map(([car, how]) => `
<tr><td>${car}</td><td>${how}</td></tr>`).join('')}
</tbody></table>
<p>Once you have earned one, you find it on the Top Shelf in the Market. Most cost coins. They all sell the same.</p>${hallOpen ? HALL : ''}`,
};
