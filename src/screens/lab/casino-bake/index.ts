// Everything the oven can bake, by name.
import type * as THREE from 'three';
import type { Shot } from './oven';
import { robot, YOU } from '../sample';
import { car, lateShow, lateSign } from './late-show';
import { bulb, dropBox, truck } from './drop';
import { dinerBack, dinerFront, napkins, sauces, shake } from './diner';
import { jukebox, key } from './jukebox';
import { battery, clod, gear, lawn, mine, pit, turf } from './lawn';
import { clapper, crumb, filmReel, glasses, glyph, popcorn, soda, ticket } from './props';
import { robotModel } from './robots';
import { butter, cart, charge, cob, dome, kettle, lamp, magnet, piece, plug, salt, wild } from './trio';
import { city, curtain, mesas, rustArm, rustBody, rustGrip, rustHead, rustJaw, star, tumbleweed, valance } from './show';

export type Recipe = { make: () => THREE.Object3D | Promise<THREE.Object3D>; shot: Shot };
const prop: Shot = { w: 190, h: 190, dist: 700, tilt: 0.14, turn: -0.2, scale: 2.5, reach: 130 };
const HERO = { sheriff: robot('#d98a4e', 'cowboy'), viking: robot('#7fa9c9', 'viking'), sleuth: robot('#b9a184', 'fedora'), wizard: robot('#8f6bc0', 'wizard') };
const FANS = [robot('#cf5a3a', 'cap'), robot('#e3bd80', 'party'), robot('#5a86b0', 'chef'), robot('#cb6a80', 'beanie'), robot('#8ea878', 'propeller')];
// From the middle to the outside: cool to hot.
export const TRUCKS = ['#3f7f9a', '#4f6fc4', '#7a55b8', '#b0508f', '#e0713c', '#e5402c', '#ffc71f'];
const DEALER = robot('#e8899f', 'chef');
const COURT = [['j', robot('#5a86b0', 'jester'), -0.3], ['q', robot('#cb6a80', 'catears'), 0.3], ['k', robot('#8f6bc0', 'crown'), -0.3]] as const;
const top: Shot = { w: 130, h: 130, y: 14, dist: 1400, tilt: 0.92, scale: 2.5, reach: 90 };
// Big Rust: a searchlight from below, a wet blue night above.
const night: Pick<Shot, 'from' | 'colors' | 'sun' | 'sky' | 'dist' | 'tilt'> = { from: [-0.55, -0.42, 0.8], colors: ['#e2ffb4', '#5a78e0', '#2f8f7c'], sun: 1.05, sky: 0.7, dist: 2600, tilt: -0.1 };
const carShot: Shot = { w: 170, h: 130, y: 40, dist: 900, tilt: 0.16, scale: 3, reach: 230 };
export const RECIPES: Record<string, Recipe> = {
  'late-show': { make: lateShow, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  'late-sign': { make: lateSign, shot: { w: 960, h: 170, x: 0, y: 320, scale: 2, reach: 560 } },
  curtain: { make: curtain, shot: { w: 520, h: 440, y: 190, dist: 1800, scale: 2, reach: 340 } },
  valance: { make: valance, shot: { w: 1000, h: 130, y: -30, dist: 1800, scale: 2, reach: 520 } },
  mesas: { make: mesas, shot: { w: 1440, h: 220, y: 80, dist: 2400, scale: 1.5, reach: 780, from: [0.75, 0.5, 0.42], colors: ['#ffbe6a', '#ff9f6a', '#a8483c'] } },
  city: { make: city, shot: { w: 1440, h: 250, y: 95, dist: 2400, scale: 1.5, reach: 780, sun: 0.35, sky: 0.55, from: [-0.6, 0.7, 0.6], colors: ['#8fb4ff', '#6a80e6', '#2c5a78'] } },
  tumbleweed: { make: tumbleweed, shot: { w: 110, h: 110, dist: 900, scale: 2, reach: 60 } },
  'star-badge': { make: star, shot: { w: 80, h: 80, dist: 500, tilt: 0.1, turn: -0.18, scale: 3, reach: 44 } },
  'rust-head': { make: rustHead, shot: { ...night, w: 480, h: 420, y: 170, scale: 1.8, reach: 330 } },
  'rust-jaw': { make: rustJaw, shot: { ...night, w: 320, h: 140, y: 20, scale: 1.8, reach: 220 } },
  'rust-body': { make: rustBody, shot: { ...night, w: 860, h: 860, y: -350, scale: 1.3, reach: 620 } },
  'rust-arm': { make: rustArm, shot: { ...night, w: 240, h: 640, y: -240, scale: 1.4, reach: 380 } },
  'rust-grip': { make: rustGrip, shot: { ...night, w: 260, h: 190, y: -20, scale: 2, reach: 160 } },
  ...Object.fromEntries(([['stand', undefined, 0], ['draw', 'flourish', 0.4], ['tip', 'wave', 0.42]] as const).map(([k, taunt, at]) => [`rider-${k}`, { make: () => robotModel(HERO.sheriff, { size: 92, turn: -0.5, taunt, at }), shot: { w: 260, h: 260, dist: 1200, tilt: -0.03, scale: 2.5, reach: 130, from: [0.7, 0.55, 0.35], colors: ['#ffc27a', '#ffb07a', '#b2503f'] } }])),
  'car-1': { make: () => car('#2f8f88', 'pickup', 'BOLT'), shot: carShot },
  'car-2': { make: () => car('#4f6fc4', 'sedan', 'RAIL'), shot: carShot },
  'car-3': { make: () => car('#efe3d3', 'wagon', 'WOW'), shot: carShot },
  'car-4': { make: () => car('#d5703d', 'sedan', 'GG'), shot: carShot },
  'car-5': { make: () => car('#6b45a8', 'pickup', 'ZAP'), shot: carShot },
  popcorn: { make: popcorn, shot: prop },
  soda: { make: soda, shot: prop },
  ticket: { make: ticket, shot: { ...prop, turn: 0 } },
  glasses: { make: glasses, shot: { ...prop, turn: 0.25 } },
  clapboard: { make: () => clapper('board'), shot: { ...prop, turn: 0 } },
  clapstick: { make: () => clapper('stick'), shot: { ...prop, w: 260, turn: 0 } },
  'film-reel': { make: filmReel, shot: prop },
  ...Object.fromEntries([0, 1, 2].map((k) => [`crumb-${k}`, { make: () => crumb(k), shot: { ...prop, w: 60, h: 60, reach: 40 } }])),
  ...Object.fromEntries(Object.entries(HERO).map(([k, look]) => [`hero-${k}`, { make: () => robotModel(look, { size: 250, turn: -0.35 }), shot: { mid: true, w: 230, h: 200, y: 185, dist: 900, tilt: 0.02, scale: 2.5, reach: 220 } }])),
  'star-sheriff': { make: () => robotModel(HERO.sheriff, { size: 360, turn: -0.2, taunt: 'flex', at: 0.45 }), shot: { mid: true, w: 640, h: 560, y: 210, dist: 1500, tilt: -0.05, scale: 2, reach: 430 } },
  'star-sheriff-2': { make: () => robotModel(HERO.sheriff, { size: 360, turn: 0.12, taunt: 'cheer', at: 0.3 }), shot: { mid: true, w: 700, h: 760, y: 310, dist: 1500, tilt: -0.05, scale: 2, reach: 480 } },
  ...Object.fromEntries(FANS.map((look, i) => [`fan-${i + 1}`, { make: () => robotModel(look, { part: 'head', size: 150, turn: Math.PI + (i - 2) * 0.12 }), shot: { w: 150, h: 150, dist: 900, tilt: 0.06, scale: 3, reach: 90 } }])),
  ...Object.fromEntries([...'BIGWNJACKPOT!HEDSLU'].filter((c, i, a) => a.indexOf(c) === i).map((c) => [`big-${c === '!' ? 'mark' : c}`, { make: glyph(c, 230, '#ffc71f', '#c8361c', 46), shot: { w: 230, h: 300, dist: 900, scale: 2, tilt: -0.34, turn: 0.06, reach: 190, sky: 1.15 } }])),
  ...Object.fromEntries([...'0123456789,+x.'].map((c) => [`num-${{ ',': 'comma', '+': 'plus', '.': 'dot' }[c] ?? c}`, { make: glyph(c === 'x' ? 'X' : c, 100, '#fff6e2', '#ff4d2e', 20), shot: { w: 100, h: 140, dist: 600, scale: 3, tilt: -0.34, reach: 90, sky: 1.15, crop: false } }])),
  drop: { make: dropBox, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  ...Object.fromEntries(TRUCKS.map((c, i) => [`truck-${i}`, { make: () => truck(c, i === TRUCKS.length - 1), shot: { w: 90, h: 100, y: 30, dist: 420, tilt: 0.3, scale: 4, reach: 110 } }])),
  ...Object.fromEntries((['cowboy', 'party', 'cap', 'propeller', 'crown', 'beanie', 'cone', 'wizard'] as const).map((k) => [`toss-${k}`, { make: () => robotModel(robot('#ffffff', k), { part: 'hat', size: 130, turn: -0.4, nod: 0.15 }), shot: { mid: true, w: 130, h: 150, y: 15, dist: 600, tilt: 0.1, scale: 2.5, reach: 60 } }])),
  'bulb-off': { make: () => bulb(false), shot: { w: 40, h: 40, dist: 300, scale: 4, reach: 24 } },
  'bulb-on': { make: () => bulb(true), shot: { w: 40, h: 40, dist: 300, scale: 4, reach: 24 } },
  'you-head': { make: () => robotModel({ ...YOU, items: {} }, { part: 'head', size: 150, turn: -0.35 }), shot: { w: 130, h: 130, dist: 600, tilt: 0.05, scale: 4, reach: 60 } },
  'you-hat': { make: () => robotModel(YOU, { part: 'hat', size: 150, turn: -0.35 }), shot: { w: 130, h: 160, dist: 600, tilt: 0.05, scale: 4, reach: 60 } },
  ...Object.fromEntries(([['stand', undefined, 0], ['cheer', 'cheer', 0.3], ['oops', 'facepalm', 0.6], ['shrug', 'wave', 0.42]] as const).map(([k, taunt, at]) => [`you-body-${k}`, { make: () => robotModel(YOU, { part: 'headless', size: 62, turn: -0.35, taunt, at }), shot: { w: 170, h: 170, dist: 600, tilt: 0.1, scale: 4, reach: 90 } }])),
  'diner-back': { make: dinerBack, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  'diner-front': { make: dinerFront, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  napkins: { make: napkins, shot: { w: 200, h: 180, y: 45, dist: 1400, tilt: 0.3, turn: 0.25, scale: 2.5, reach: 130 } },
  sauces: { make: sauces, shot: { w: 160, h: 180, y: 50, dist: 1400, tilt: 0.3, scale: 2.5, reach: 120 } },
  shake: { make: shake, shot: { w: 140, h: 220, y: 70, dist: 1400, tilt: 0.24, scale: 2.5, reach: 140 } },
  ...Object.fromEntries(([['idle', undefined, 0], ['deal', 'flourish', 0.72], ['win', 'facepalm', 0.7], ['happy', 'slowclap', 0.5]] as const).map(([k, taunt, at]) => [`dealer-${k}`, { make: () => robotModel(DEALER, { size: 232, turn: 0.05, taunt, at }), shot: { mid: true, w: 520, h: 360, y: 166, dist: 1400, tilt: 0.06, scale: 2, reach: 330 } }])),
  jukebox: { make: jukebox, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  'key-up': { make: () => key(false), shot: { w: 140, h: 70, dist: 1400, tilt: 0.28, scale: 2.5, reach: 80 } },
  'key-held': { make: () => key(true), shot: { w: 140, h: 70, dist: 1400, tilt: 0.28, scale: 2.5, reach: 80 } },
  ...Object.fromEntries(COURT.map(([k, look, turn]) => [`court-${k}`, { make: () => robotModel(look, { size: 190, turn }), shot: { mid: true, w: 190, h: 240, y: 110, dist: 900, tilt: 0.02, scale: 2.5, reach: 170 } }])),
  cart: { make: cart, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  charge: { make: charge, shot: { w: 1160, h: 820, scale: 2, reach: 820 } },
  'pop-piece': { make: piece, shot: prop }, 'pop-cob': { make: cob, shot: { ...prop, turn: 0.1 } }, 'pop-salt': { make: salt, shot: prop }, 'pop-butter': { make: butter, shot: { ...prop, tilt: 0.3 } }, 'pop-kettle': { make: kettle, shot: { ...prop, turn: 0.1 } },
  'amp-dome': { make: dome, shot: { ...prop, w: 60, h: 60, reach: 40, scale: 4 } }, 'amp-wild': { make: wild, shot: prop }, 'amp-lamp': { make: lamp, shot: prop }, 'amp-plug': { make: plug, shot: { ...prop, turn: -0.3 } }, 'amp-magnet': { make: magnet, shot: prop },
  'amp-battery': { make: battery, shot: { ...prop, w: 80, h: 90, y: 26, scale: 5, reach: 60 } }, 'amp-gear': { make: gear, shot: { ...prop, w: 90, h: 90, y: 26, turn: 0.3, scale: 5, reach: 60 } },
  lawn: { make: lawn, shot: { w: 1120, h: 820, scale: 2, reach: 820 } },
  ...Object.fromEntries([0, 1, 2, 3].map((k) => [`turf-${k}`, { make: turf(k), shot: top }])),
  pit: { make: pit, shot: top },
  battery: { make: battery, shot: { ...top, tilt: 0.5 } },
  gear: { make: gear, shot: { ...top, tilt: 0.3, turn: 0.35 } },
  'mine-asleep': { make: mine(false), shot: { ...top, tilt: 0.3 } },
  'mine-awake': { make: mine(true), shot: { ...top, tilt: 0.3 } },
  ...Object.fromEntries([0, 1].map((k) => [`clod-${k}`, { make: clod(k), shot: { ...top, w: 60, h: 60, y: 0 } }])),
  'you-peek': { make: () => robotModel(YOU, { size: 210, turn: 0.3 }), shot: { mid: true, w: 260, h: 230, y: 150, dist: 1200, tilt: 0.04, scale: 2.5, reach: 240 } },
};
