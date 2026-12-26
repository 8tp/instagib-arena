// /movement. The numbers were measured with the game's own Player on a flat floor;
// tests/pages-movement.test.ts measures them again and fails when the movement changes.

import { MOVE } from '../../src/game/move-tuning';
import type { Page } from './page';

const n = (v: number) => String(Math.round(v * 10) / 10);

// From a run at full speed: how far along the floor and how high the feet get, in meters.
export const MOVES = [
  { id: 'jump', name: 'Running jump', far: 7.5, high: 1.7 },
  { id: 'double', name: 'Double jump, second press at the top', far: 12.8, high: 3.4 },
  { id: 'dash', name: 'Dash, jump at once', far: 16.7, high: 1.7 },
  { id: 'dashDouble', name: 'Dash, jump, double jump', far: 28.7, high: 3.4 },
  { id: 'boost', name: 'Boost off the floor', far: 27.5, high: 6.5 },
] as const;

// Strafe-jumping with only A or D held and a turn of so many degrees a second:
// speed at each landing, in meters a second.
export const STRAFE = { turn: 150, speeds: [10, 12.6, 15, 17.2, 19.4, 21.5, 23.4] } as const;

const fastest = STRAFE.speeds[STRAFE.speeds.length - 1];

export const MOVEMENT: Page = {
  path: '/movement',
  title: 'Strafe Jumping and Movement Guide | Instagib Arena',
  description: 'How to strafe-jump, dash-jump, boost and wall-jump, with speeds and distances measured in the game. Everything here is faster than running.',
  heading: 'Movement',
  image: { src: '/maps/move-strafe.webp', width: 960, height: 540, alt: 'The same yellow robot eleven times along two strafe-jumps through a garden' },
  body: `
<p class="lede">Running gets you ${n(MOVE.runSpeed)} meters a second. Everything on this page is faster, and somebody fast is hard to hit.</p>
<table><thead><tr><th>Out of a run</th><th class="n">Far</th><th class="n">High</th></tr></thead><tbody>${MOVES.map((m) => `
<tr><td>${m.name}</td><td class="n">${m.far} m</td><td class="n">${m.high} m</td></tr>`).join('')}
</tbody></table>
<h2 id="dash">Dash and jump</h2>
<p>Learn this one first. Press <kbd>Shift</kbd>, then <kbd>Space</kbd> right away. The jump ends the dash but keeps its speed, ${n(MOVE.dashSpeed)} meters a second. The dash lasts ${n(MOVE.dashTime * 1000)} milliseconds. If you jump after it is over, the speed is gone.</p>
<p>You can only dash on the ground, once every ${n(MOVE.dashCooldown)} seconds.</p>
<h2 id="strafe">Strafe-jumping</h2>
<p>In the air, the mouse makes you faster. It feels odd for ten minutes and then it stays with you.</p>
<ol>
<li>Run, then hold <kbd>Space</kbd>. You hop again at every landing.</li>
<li>In the air, let go of <kbd>W</kbd>. Hold <kbd>D</kbd> and turn smoothly to the right.</li>
<li>On the next hop hold <kbd>A</kbd> and turn to the left. Keep changing.</li>
</ol>
<figure><img class="wide" src="/maps/move-strafe.webp" width="960" height="540" alt="The same yellow robot eleven times along two strafe-jumps through a garden, the gaps between them growing" loading="lazy" decoding="async"><figcaption>Two strafe-jumps, right to left. The path bends one way, then the other.</figcaption></figure>
<table class="bars"><caption>Speed at each landing, turning ${STRAFE.turn} degrees a second</caption><tbody>${STRAFE.speeds.map((v, i) => `
<tr><th scope="row">${i ? `Hop ${i}` : 'Running'}</th><td><i style="width:${Math.round((v / fastest) * 100)}%">${v} m/s</i></td></tr>`).join('')}
</tbody></table>
<p>Not getting faster? You are holding <kbd>W</kbd>, or turning away from the key you hold, or turning too little. A slow turn still helps, about half as much.</p>
<p>The floor eats speed quickly. Land with 18 and stay on the ground for a sixteenth of a second, and 12 are left. That is why you hold <kbd>Space</kbd>.</p>
<h2 id="boost">Boost</h2>
<p>Look at a floor or a wall no more than ${n(MOVE.boostRange)} meters away and click the right mouse button. It throws you away from there, and always a bit forward too. Straight down gives the most height.</p>
<figure><img class="wide" src="/maps/move-boost.webp" width="960" height="540" alt="The same yellow robot five times on its way from a wooden catwalk up to the top of a white water tank" loading="lazy" decoding="async"><figcaption>One boost, straight down, from the catwalk to the top of the water tower.</figcaption></figure>
<p>A boost gives your double jump back. Jump, boost and jump again at the top: that is 15 meters high and almost 50 meters far.</p>
<h2 id="wall">Wall-jump</h2>
<p>Touch a wall in the air and press <kbd>Space</kbd>. You go up and away from it and keep ${n(MOVE.wallKeep * 100)} percent of your speed along the wall. That gives your double jump back too. Between two walls close together you can climb: left, right, left, about a meter each time.</p>
<h2 id="stripes">Black and yellow stripes</h2>
<p>They mark an edge with a gap that a plain running jump doesn't clear. There is at least one on <a href="/maps">every map</a>. Three ways over:</p>
<ul>
<li>Dash and jump at once. Works everywhere, but you may fly past a small landing.</li>
<li>Bring speed. With 14 meters a second, two good strafe-jumps, you clear all of them.</li>
<li>Use your double jump. Always works, but you land without one.</li>
</ul>
<h2>In a match</h2>
<ul>
<li>Shoot, then move. Your railgun needs a moment to recharge, and that is when they shoot back.</li>
<li>Change direction in the air. A straight jump is easy to hit.</li>
<li>Everybody hears a boost. Don't use it to sneak up.</li>
</ul>
<p>The <a href="/training">training range</a> has a course for all of this, without anybody shooting at you. The keys are on <a href="/how-to-play">how to play</a>, and you can change them in the game's settings.</p>`,
};
