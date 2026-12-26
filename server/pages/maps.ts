// /maps and a page for every map. Sizes, player counts and the tide come from the
// game itself; the ways to the top and over the striped edges were flown with the
// real player (tests/gaps.test.ts keeps the edges as they are described here).

import { DUEL_MAP_POOL, mapPoolForMode, RANKED_MAP_POOL } from '../../src/game/arena-data';
import { mapById } from '../../src/game/arena-map-data';
import { MAX_PLAYERS } from '../../src/game/constants';
import type { Page } from './page';

type MapPage = {
  id: string; // the game's id
  slug: string; // …and the address: /maps/<slug>
  name: string;
  title: string;
  description: string;
  short: string; // on /maps
  view: string; // what the overview shows, for people who can't see it
  jump: string; // … and the second picture
  jumpNote: string; // under it
  lede: string;
  body: string; // `{jump}` is where the second picture goes
};

const tide = mapById('deepend').water!.tide;
const steps = mapById('library').floors!; // how far a step is heard, 1: as on every other map

export const MAPS: MapPage[] = [
  {
    id: 'deepend',
    slug: 'deep-end',
    name: 'Deep End',
    title: 'Deep End, the Pool Map With a Tide | Instagib Arena',
    description: 'An indoor swimming pool that fills and drains during the match. When the water moves, where it can take you, and the jump from the gantry.',
    short: 'An indoor swimming pool with a tide. The water lifts you to the deck, then drains and opens the tunnels.',
    view: 'A tiled swimming pool seen from above: shallow end on the left, diving well on the right, a wooden gantry and a white diving board over the water',
    jump: 'A yellow robot in mid-air between a wooden gantry and a diving board, high over the pool',
    jumpNote: 'Off the gantry, onto the high board.',
    lede: 'An indoor swimming pool that fills and drains while you play. Learn when the water moves and you always know the way out.',
    body: `
<h2>The tide</h2>
<table><thead><tr><th>Water</th><th class="n">Lasts</th><th>What it means</th></tr></thead><tbody>
<tr><td>High</td><td class="n">${tide.highHold} s</td><td>Swim, then leap out onto the deck. Add your double jump and you reach the side boards.</td></tr>
<tr><td>Falling</td><td class="n">${tide.drain} s</td><td>Last chance for the easy way up.</td></tr>
<tr><td>Low</td><td class="n">${tide.lowHold} s</td><td>The pool floor is dry and fast, and so are the two tunnels under the long decks.</td></tr>
<tr><td>Rising</td><td class="n">${tide.rise} s</td><td>The lamps turn amber ${tide.warn} seconds before. Leave the tunnels.</td></tr>
</tbody></table>
<p>Every match starts at high water. The water never hides anybody, and shots go straight through it.</p>
<h2>The Dive</h2>
<p>Four hops up the stands in the west, then the wooden gantry: 19 meters of run-up and a 10 meter gap to the high board. A plain running jump ends in the water. Dash and jump at once, or bring speed from one good strafe-jump.</p>
{jump}
<h2>The top</h2>
<p>From the tower behind the high board, boost up to the top board. You see about half of the map from there, and half of the map sees you. Shoot, then drop into the water.</p>`,
  },
  {
    id: 'library',
    slug: 'overdue',
    name: 'Overdue',
    title: 'Overdue, a Duel Map in a Library | Instagib Arena',
    description: 'A library in daylight, made for one against one. Which floors give you away, where the two halves meet, and the leap past the clock from window to window.',
    short: 'A library in daylight, made for duels. The floors tell you where the other one is.',
    view: 'The hall of a library with a wooden clock tower in the middle, bookcases all around, a blue room on the left and a green one on the right',
    jump: 'A purple robot in the air beside a clock tower, high over the hall of a library',
    jumpNote: 'Past the clock, seen from the window you land in.',
    lede: 'A library in daylight, made for one against one. Both halves are exactly the same, and whoever listens has the better cards.',
    body: `
<h2>Listen to the floor</h2>
<table><thead><tr><th>Floor</th><th class="n">Steps carry</th><th>Where</th></tr></thead><tbody>
<tr><td>Carpet</td><td class="n">as usual</td><td>The rooms around the hall, upstairs and downstairs.</td></tr>
<tr><td>Boards</td><td class="n">${steps.gallery} times as far</td><td>The gallery and the balconies.</td></tr>
<tr><td>Stone</td><td class="n">${steps.floor} times as far</td><td>The hall, and the stairs to the upper floor.</td></tr>
<tr><td>Old stairs</td><td class="n">${steps.flight} times as far</td><td>The wooden steps up to the lofts.</td></tr>
</tbody></table>
<h2>Green and blue</h2>
<p>The rooms in the north and east are green, the ones in the south and west are blue. If you see a green wall behind the other player, you know which stairs are next to them. Every room has three ways out or more, so nobody is ever stuck in one.</p>
<h2>Past the clock</h2>
<p>Each loft has a high window over the hall. It is 21 meters from one to the other, right past the clock tower. A plain run with both jumps falls short. Bring speed from strafe-jumping, or dash off the red carpet, and keep your double jump for the second half. If you fall, you land in the middle of the hall.</p>
{jump}`,
  },
  {
    id: 'backrooms',
    slug: 'backrooms',
    name: 'Backrooms',
    title: 'Backrooms Browser FPS, Free to Play | Instagib Arena',
    description: 'Play the Backrooms in your browser: a free multiplayer FPS map with Level 0 upstairs, the Poolrooms underneath and noclip doors between them. No download.',
    short: 'Yellow office upstairs, tiled pools underneath, and black doors that let you out on the other side of the map.',
    view: 'The yellow hall of Level 0 with the pit in the middle, the Poolrooms below and a black door under a red EXIT sign',
    jump: 'A blue robot jumping over a pit in a yellow office, toward two islands with carpet on top',
    jumpNote: 'Over the pit by way of the carpet islands. If you fall, you swim.',
    lede: 'A free multiplayer FPS map in the Backrooms. Two to six players, one shot kills, straight in your browser.',
    body: `
<h2>Upstairs: Level 0</h2>
<p>Yellow wallpaper, damp carpet, humming lights, and walls that never quite make rooms. In the middle the floor is missing: that is the pit. Four ceiling tiles are missing too, and there is a crawl space above them for whoever boosts that high.</p>
<h2>Downstairs: the Poolrooms</h2>
<p>White tile and warm water under the whole office. Jump through any hole to get down. Come back up by the wet stairs, a boost or a door. The water never hides anybody, and shots go straight through it.</p>
<h2>Noclip doors</h2>
<p>Six black doorways, in three pairs. Walk into one and you leave another across the map, as fast as you went in. Both doors ripple and make a sound, so listen before you turn your back on one. You can't shoot through them.</p>
<h2>Across the pit</h2>
<p>It is 10 meters to the first carpet island and 10 more to the other side. Start your dash three or four meters before the edge and jump at once: that carries you to the island. Your double jump takes you off it again.</p>
{jump}
<h2>Is it a horror game?</h2>
<p>No. There are no monsters and no jump scares, only other players. A few lights buzz, one clock runs backwards, and now and then part of the ceiling goes dark for a few seconds. Everybody stays easy to see.</p>
<h2>How to play it</h2>
<p>Choose Backrooms for practice against bots, or for a room of your own to share with friends. In public matches it comes up in the map vote with up to six players, for free-for-all and for King of the Hill.</p>
<p class="meta">Our own take on the internet legend that grew out of one photo of an empty yellow office. Not connected to any film, series or other game.</p>`,
  },
  {
    id: 'causeway',
    slug: 'causeway',
    name: 'Causeway',
    title: 'Causeway, the Space Map | Instagib Arena',
    description: 'Bridges, islands and a pit in deep space, for four to eight players. How to reach the Crown over the middle, and the gap that saves you the long way.',
    short: 'Islands and bridges in deep space around one tower. The Crown on top of it is the place everybody wants.',
    view: 'Dark towers with purple and blue lights against a starry sky, and a broad white roof over the tower in the middle',
    jump: 'A purple robot jumping between two dark pylons with blue lights, toward the deck in the middle',
    jumpNote: 'From the bridge to the hub. The Crown hangs over it.',
    lede: 'Islands and bridges in deep space. All four corners are the same, so once you know one you know them all.',
    body: `
<h2>Three floors</h2>
<p>A ring of islands and bridges runs around the outside, 6 meters up. Stairs lead from it to the hub in the middle at 10.5 meters. Below is the pit. It has a floor, so a fall costs you height and not your life, and there are crates, pods and tunnels to hide behind.</p>
<h2>The striped edge</h2>
<p>The two bridges from the east and the west stop 8 meters short of the hub. It is the easiest of these gaps, one good strafe-jump gives you enough speed. Without it you need your double jump, and then you don't have it when you land.</p>
{jump}
<h2>The Crown</h2>
<p>That is the roof over the middle, 17.5 meters up. Boost from the hub onto one of the four pylons, then boost again from the pylon. There is no cover up there. Take one shot, look around, take another and leave.</p>`,
  },
  {
    id: 'reactor',
    slug: 'reactor',
    name: 'Reactor',
    title: 'Reactor, a Power Plant for Eight | Instagib Arena',
    description: 'A power plant with three halls, catwalks and dark service corridors, for five to eight players. Three boosts to the top of the core, and a quiet way around.',
    short: 'A power plant: an orange turbine hall, a blue pump room and the glowing core between them.',
    view: 'A dark hall with a glowing cyan core in the middle and grated bridges leading to it',
    jump: 'A green robot jumping from one grated gallery to the next, high on an orange wall',
    jumpNote: 'The gallery on the west wall of the turbine hall.',
    lede: 'A power plant with three halls next to each other. The color of the walls tells you where you are.',
    body: `
<h2>Three halls</h2>
<p>Orange is the turbine hall in the west, blue the pump room in the east. The core stands between them. Big windows 12 meters up look from one hall into the next. Check them before you stop anywhere.</p>
<h2>Behind the walls</h2>
<p>Two closed service corridors run along the north and the south side, all the way from west to east. Nobody above can see in. Use them after a kill, when the others know where you are.</p>
<h2>The striped edge</h2>
<p>In the turbine hall a gallery runs along the west wall, 10 meters up, with a 9 meter gap in the middle. Dash and jump at once. You land on the other half and keep running.</p>
{jump}
<h2>The top of the core</h2>
<p>Three boosts: from the floor to the first ledge on the core, from there to the second, and up to the roof at 18 meters.</p>`,
  },
  {
    id: 'lounge',
    slug: 'lounge',
    name: 'Lounge',
    title: 'Lounge, Where You Are the Size of a Rat | Instagib Arena',
    description: 'A living room and a kitchen, ten times too big, for five to eight players. How to climb from the counter to the top of the fridge, and where to jump.',
    short: 'A living room and a kitchen, and you are as small as a rat. Climb the sofa, the shelves and the fridge.',
    view: 'A bright kitchen and living room seen from very low down: a sofa, toy blocks, a kitchen island with stools and a tall fridge',
    jump: 'A red robot in the air between a black speaker and a long white TV stand',
    jumpNote: 'Between the TV stand and the floor speaker, nine meters.',
    lede: 'A living room and a kitchen, and you are as small as a rat. Every piece of furniture is a step up to the next.',
    body: `
<h2>Finding your way</h2>
<p>The kitchen is in the north, the sofa and the TV in the south-west, the dining table in the east. The stairs along the south wall lead up to a gallery. The bookcase in the west has four shelves, and piles of books to climb them.</p>
<h2>Up the fridge</h2>
<p>The fridge is the highest place in the room, 19.5 meters. Start on the kitchen counter. Jump and boost to the open shelf over it, then boost once more from the shelf. Go to the edge. From the middle of the top you see very little.</p>
<h2>The striped edge</h2>
<p>Take the TV stand as your runway, 21 meters of it. The floor speaker is 9 meters further on. It is small, so start your dash about four meters before the edge. A later dash carries you right over it.</p>
{jump}`,
  },
  {
    id: 'nuketown',
    slug: 'cul-de-sac',
    name: 'Cul-de-sac',
    title: 'Cul-de-sac, a Street at Sunset | Instagib Arena',
    description: 'Two houses, parked cars and a water tower at the end of the street. Good with two players and with eight. The way up the tower, boost by boost.',
    short: 'A dead end at sunset: two houses that face each other, parked cars and a water tower over all of it.',
    view: 'A suburban street from above with a red house, a teal bus, parked cars and a water tower at the end',
    jump: 'A yellow robot jumping from the ledge of a billboard to a wooden lookout, houses and a pink sky behind',
    jumpNote: 'From the billboard to the lookout in the garden.',
    lede: 'A dead end at sunset, with two houses that face each other. The only map that works with two players and with eight.',
    body: `
<h2>Houses and street</h2>
<p>Both houses are the same inside: rooms on the ground floor, windows and a balcony above, a flat roof on top. The street between them is one long view, 60 meters from end to end. Cross it behind the bus, the truck or the cars, not beside them.</p>
<h2>Up the water tower</h2>
<p>Next to the tower stands a small pump house. Boost onto its roof, boost from there to the catwalk at 11 meters, and once more to the top of the tank at 16. You then see both roofs and the whole street.</p>
<h2>The striped edge</h2>
<p>At the other end of the street a billboard has a ledge, 6 meters up. Run along it and jump 9 meters to the wooden lookout in the garden. The lookout is small. Start the dash four meters before the edge, or you fly over it.</p>
{jump}`,
  },
  {
    id: 'containeryard',
    slug: 'container-yard',
    name: 'Container Yard',
    title: 'Container Yard, a Duel Map at Night | Instagib Arena',
    description: 'A container terminal at night, made for one against one. Both sides are the same, and the crane in the middle is worth the climb. Here is the way up.',
    short: 'A container terminal at night, made for duels. One warehouse each, and a crane in the middle.',
    view: 'A container terminal at night: a yellow gantry crane over colorful container stacks, lit by floodlights',
    jump: 'A red robot in the air between the roof of a dark blue warehouse and a metal gangway, at night',
    jumpNote: 'From the roof of the warehouse to the gangway, nine meters.',
    lede: 'A container terminal at night, made for one against one. Each side has its own warehouse, and both sides are exactly the same.',
    body: `
<h2>Lanes and roofs</h2>
<p>The containers are stacked in steps of 2.6 meters. Down below they make lanes and alleys, on top they are decks joined by gangways. The two lanes on the outside are 50 meters long. Look before you step into one.</p>
<h2>The crane</h2>
<p>The crane over the middle is the best place in the yard, 14 meters up. Boost from a crate onto the containers, double-jump to the highest stack and boost from there to the girder. Everybody looks up there first, so don't stay.</p>
<h2>The striped edge</h2>
<p>Your warehouse roof has a runway of 24 meters and a 9 meter gap to the gangway. Dash and jump at once, or hop along the roof with A and D and bring the speed with you.</p>
{jump}`,
  },
  {
    id: 'derrick',
    slug: 'derrick',
    name: 'Derrick',
    title: 'Derrick, a Duel Map Around a Tower | Instagib Arena',
    description: 'An oil refinery at dusk with one tall drilling tower, made for one against one. The climb to the crown in three boosts, and the jump along the pipes.',
    short: 'An oil refinery at dusk, made for duels. Everything turns around the drilling tower.',
    view: 'A drilling tower with a red-edged platform on top, against an orange evening sky',
    jump: 'A purple robot jumping between two raised steel platforms in an oil refinery, orange sky behind',
    jumpNote: 'Along the pipe rack, over the gap.',
    lede: 'An oil refinery at dusk, made for one against one. Everything turns around the drilling tower in the middle.',
    body: `
<h2>Climbing the tower</h2>
<ol>
<li>Boost from the yard to the low gantry, 5 meters up.</li>
<li>Boost to the high gantry around the corner, 10 meters up.</li>
<li>Boost to the crown at 14.5 meters.</li>
</ol>
<p>The other player hears every boost. If you hear one, look at the tower.</p>
<h2>The pipe racks</h2>
<p>Two rows of pipes cross the whole yard, 6 meters up. They are the fast way from one side to the other, and everybody sees you up there. The ground below them is slower and hides you better.</p>
<h2>The striped edge</h2>
<p>Each rack has a 9 meter gap, with 24 meters of run-up before it. Dash two meters before the edge and jump at once, or hop along the rack with A and D and bring the speed with you.</p>
{jump}`,
  },
];

const text = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// Who it is offered to, from the pools the server deals from.
function players(id: string): string {
  const fits: number[] = [];
  for (let n = 2; n <= MAX_PLAYERS; n++) if (mapPoolForMode('ffa', n).includes(id)) fits.push(n);
  return `${fits[0]} to ${fits[fits.length - 1]} players`;
}
const duels = (id: string) => (DUEL_MAP_POOL as readonly string[]).includes(id);
const ranked = (id: string) => (RANKED_MAP_POOL as readonly string[]).includes(id);
const and = (l: string[]) => `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
function size(id: string): string {
  const { min, max } = mapById(id).bounds;
  return `${Math.round(max.x - min.x)} × ${Math.round(max.z - min.z)} m`;
}
const facts = (id: string) => [players(id), ...(duels(id) ? [ranked(id) ? 'duels and ranked' : 'duels'] : []), size(id)].join(' · ');

export const MAP_PAGES: Page[] = [
  {
    path: '/maps',
    title: 'All Maps | Instagib Arena',
    description: 'Every map in Instagib Arena, from a swimming pool with a tide to the Backrooms: how many players each is for, and the ways up that are worth knowing.',
    heading: 'Maps',
    body: `
<p class="lede">Every map has several floors and long views. The best places are high up, and you get there with a boost, a wall-jump or a good run-up.</p>
<ul class="cards">${MAPS.map((m) => `
<li><a href="/maps/${m.slug}"><img src="/maps/${m.slug}-card.webp" width="480" height="270" alt="${text(m.view)}" loading="lazy" decoding="async"><strong>${m.name}</strong></a>
<p class="meta">${facts(m.id)}</p><p>${m.short}</p></li>`).join('')}
</ul>
<p>In public matches you vote for the next map, out of those that suit the number of people playing. <a href="/ranked">Ranked</a> is played on ${and(MAPS.filter((m) => ranked(m.id)).map((m) => m.name))}. Every map has places for <a href="/king-of-the-hill">King of the Hill</a>. How to get around: <a href="/movement">movement</a>.</p>`,
  },
  ...MAPS.map((m, i): Page => {
    const next = MAPS[(i + 1) % MAPS.length];
    return {
      path: `/maps/${m.slug}`,
      title: m.title,
      description: m.description,
      heading: m.name,
      image: { src: `/maps/${m.slug}.webp`, width: 1280, height: 720, alt: m.view },
      body: `
<p class="lede">${m.lede}</p>
<p class="meta">${facts(m.id)}</p>
<img class="wide" src="/maps/${m.slug}.webp" width="1280" height="720" alt="${text(m.view)}">
${m.body.trim().replace('{jump}', `<figure><img class="wide" src="/maps/${m.slug}-jump.webp" width="960" height="540" alt="${text(m.jump)}" loading="lazy" decoding="async"><figcaption>${m.jumpNote}</figcaption></figure>`)}
<p>New to these moves? They are explained on <a href="/movement">movement</a>. Next map: <a href="/maps/${next.slug}">${next.name}</a>.</p>`,
    };
  }),
];
