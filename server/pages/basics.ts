// /what-is-instagib and /how-to-play.

import {
  DUEL_FRAG_LIMIT,
  MATCH_FRAG_LIMIT,
  MAX_PLAYERS,
  RAIL_COOLDOWN,
  RANKED_DUEL_FRAG_LIMIT,
  TDM_FRAG_LIMIT,
} from '../../src/game/constants';
import { HILL_MS, TEAMS_FROM } from '../../src/game/hill/rules';
import { FEW, FEW_LIMIT, TIME_LIMIT_MS } from '../match-rules';
import type { Page } from './page';

// The default keys.
const CONTROLS: ReadonlyArray<readonly [string, string]> = [
  ['WASD', 'Move'],
  ['Mouse', 'Aim'],
  ['Left click', 'Fire. The railgun then recharges'],
  ['Space', 'Jump, double-jump, hold to hop'],
  ['A or D + turn', 'In the air: gain speed'],
  ['Shift', 'Dash. Jump out of it to keep the speed'],
  ['Right click', 'Boost off a floor or wall close by'],
  ['Wall + Space', 'Kick off the wall and keep your speed'],
  ['Tab', 'Scoreboard'],
  ['Esc', 'Menu'],
];

const MODES: ReadonlyArray<readonly [string, string]> = [
  ['Free-for-all', `Everyone for themselves. First to ${MATCH_FRAG_LIMIT} kills, up to ${MAX_PLAYERS} players.`],
  ['Team deathmatch', `Red vs Blue. First team to ${TDM_FRAG_LIMIT} kills.`],
  ['King of the Hill', `Be alone on the marked spot: a point a second, and it moves every ${HILL_MS / 1000} seconds. Two teams from ${TEAMS_FROM} players. <a href="/king-of-the-hill">Rules and places</a>`],
  ['Duel', `One on one. First to ${DUEL_FRAG_LIMIT} kills.`],
  ['Ranked duel', `One on one for your rank. First to ${RANKED_DUEL_FRAG_LIMIT} kills. You need a free account. <a href="/ranked">How it works</a>`],
  ['Solo vs bots', 'A match against bots. You choose how good they are.'],
  ['Training range', 'Nine drills for your aim and your feet. <a href="/training">What is in it</a>'],
  ['Weekly challenge', 'Every Monday a new one, the same for everybody. A medal pays coins. <a href="/training#weekly">All seven</a>'],
];

export const BASICS: Page[] = [
  {
    path: '/what-is-instagib',
    title: 'What Is Instagib? Meaning, History and How to Play',
    description: 'Instagib means that every hit kills. Where the mode comes from, how it differs from a normal shooter, and how to try it free in your browser.',
    heading: 'What is instagib?',
    body: `
<p class="lede">Instagib is a shooter mode where every hit kills. The name is short for “instant gib”. There is no health, no armor and nothing to pick up. One weapon, one shot, one kill.</p>
<h2>How it differs from a normal shooter</h2>
<table><thead><tr><th>Normal deathmatch</th><th>Instagib</th></tr></thead><tbody>
<tr><td>Several hits to win a fight</td><td>One hit</td></tr>
<tr><td>Better weapons lie around the map</td><td>Everybody has the same gun all the time</td></tr>
<tr><td>You control armor and health</td><td>You control high places and long views</td></tr>
<tr><td>You can run away hurt</td><td>You are hit or you are not</td></tr>
</tbody></table>
<p>The rules take a minute to learn. Getting good at them takes much longer.</p>
<h2>Where it comes from</h2>
<p>From the arena shooters of the late 1990s. <a href="https://quakeworld.nu/wiki/Instagib">QuakeWorld's wiki</a> says it began with the railgun of Quake II. Unreal Tournament then made it popular with its InstaGib mode, and Quake III Arena had servers with nothing but railguns. Players took every weapon out of the game except the one that kills with one hit. What is left is aim and movement.</p>
<h2>Three habits for the start</h2>
<ul>
<li><strong>Wait for the shot.</strong> Hold your crosshair where the other player is about to be, and fire when they cross it. If you miss, they get a turn.</li>
<li><strong>Never stand still.</strong> Nobody survives a hit, so being hard to hit is your armor. <a href="/movement">Movement</a> has the moves with numbers.</li>
<li><strong>Go up.</strong> From a high place you see the others first. Each <a href="/maps">map</a> has its own way up.</li>
</ul>
<h2 id="browser">Can I play it without a download?</h2>
<p>Yes. Instagib Arena is a free arena shooter that runs in the browser. You open the page, choose a name and play. You don't need an account. You need a mouse and a keyboard, or a controller. There are no touch controls. If your laptop is slow, there are graphics settings for that.</p>
<p>You can play everyone against everyone, in teams, King of the Hill, one against one and <a href="/ranked">ranked</a>, and against bots when nobody else is there. The server checks every shot. Items change looks and sounds, never how you move or shoot.</p>
<p>Next: <a href="/how-to-play">how to play</a>.</p>`,
  },
  {
    path: '/how-to-play',
    title: 'How to Play Instagib Arena: Keys, Modes and Tips',
    description: 'All keys, all game modes and a few tips for your first matches in Instagib Arena, the free browser FPS where every hit kills.',
    heading: 'How to play',
    body: `
<p class="lede">One railgun, and every hit is a kill. After a shot it recharges for ${RAIL_COOLDOWN} seconds. Hit first, and keep moving so nobody hits you.</p>
<h2>Keys</h2>
<table><tbody>${CONTROLS.map(([key, action]) => `<tr><td><kbd>${key}</kbd></td><td>${action}</td></tr>`).join('')}</tbody></table>
<p>You can change every key in Settings, and your mouse speed, field of view and crosshair too. With a controller the game shows its buttons in place of the keys.</p>
<h2>Your first matches</h2>
<ul>
<li>Hold your crosshair where the other player is about to be. Fire when they cross it.</li>
<li>Move right after you fire. The railgun is recharging, so you can't shoot back yet.</li>
<li>You are safe for a moment after you spawn. Firing ends that early.</li>
<li>Learn one move at a time, the dash with a jump first. They are all on <a href="/movement">movement</a>.</li>
<li>Get used to one <a href="/maps">map</a>. Each has a way up that is worth knowing.</li>
</ul>
<h2 id="modes">Game modes</h2>
<table><thead><tr><th>Mode</th><th>Goal</th></tr></thead><tbody>
${MODES.map(([mode, goal]) => `<tr><td>${mode}</td><td>${goal}</td></tr>`).join('\n')}
</tbody></table>
<p>With only 2 or ${FEW} players, a match goes to ${FEW_LIMIT} kills. After ${TIME_LIMIT_MS / 60_000} minutes the best score wins, and on a tie the next kill does. King of the Hill has points of its own.</p>
<p>After a public match you vote for the next map. Except in duels, one of the three is always King of the Hill.</p>
<p>If nobody else is online, you play against bots. They leave when real players join.</p>
<h2>Between matches</h2>
<p>The <a href="/drive-in">Drive-in</a> is always open from the menu. Hang out, climb the roofs, trade face to face or sell from your own car. Nobody can be shot there.</p>
<h2>Double coins and double XP</h2>
<p>Every day from 20:00 to 21:00 UTC is Rush hour: online matches pay double coins. Every second weekend they pay double XP. The menu tells you when it starts where you live.</p>
<h2>Playing with friends</h2>
<p>Create a match and send your friends its link. They can join without an account. If you both have one, you can add each other as friends, see who is on and ask for a duel. It doesn't change your rating.</p>
<h2>If flashing light bothers you</h2>
<p>Shots, kills and other effects flash. Turn on “Reduced effects” in Settings, under Comfort, before you play.</p>
<h2>With an account</h2>
<p>It is free. It keeps your level and items, lets you play ranked and trade, and puts you on the <a href="/leaderboard">leaderboard</a>.</p>
<p>More: <a href="/faq">questions and answers</a>.</p>`,
  },
];
