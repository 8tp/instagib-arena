import type { ArenaMap } from '../arena-map-data';
import { B, C, shell, slab, spawnAt, sym, symPoints, type MapBox } from './kit';

// "Deep End" — an indoor swimming pool for 2–4 players, 56 × 44 m, mirrored
// north/south (z), with a tide. Tiers: diving well 0 · pool floor 2.4 ·
// shallow end 3.6 / 4.8 · deck 6 · side boards 8.4 · cabin roofs 9.4 · high
// board 9.6 · stands + gantry 10.8 · top board 13.2 (apex).
//
// The water (water/tide.ts) moves between 1.6 and 5.7:
//   low   only the diving well holds water; the pool floor and the two filter
//         tunnels under the long decks are dry, fast ground, and getting back
//         up to the deck takes a boost or the shallow end;
//   high  the shallow end is waist deep, the rest is for swimming, the tunnels
//         are flooded, and a leap off the surface reaches the deck, or with the
//         air jump the side boards.
// Every spawn stands on the deck (6), above high water.
//
// Signature line ("the Dive"): up the stands (4 hops) → sprint the 19.5 m
// gantry → 10 m gap over the bulkhead → high board → dive tower.
const HX = 28;
const HZ = 22;
const CAP = 26;
export const POOL_FLOOR = 2.4;
const F = POOL_FLOOR;
const DECK = 6;
const TUNNEL = 5.4; // underside of the decks: 3 m clear

export const DEEPEND: ArenaMap = (() => {
  const { boxes, bounds } = shell(HX, HZ, CAP);
  // mirrored across z = 0 (author z > 0 = south)
  const half: MapBox[] = [
    // pool floor under the long deck, tunnel and notch; and the ledge past the well
    B(-15, 0, 8, 15, F, 21, 'basin'),
    B(4.5, 0, 5.5, 15, F, 8, 'basin'),
    // ── long-side deck over the filter tunnel (z 11–14.5, 3 m clear) ──
    B(-15, F, 8, -4.5, DECK, 11, 'deck'), // basin wall, W of portal A (x −4.5…−1.5)
    B(-4.5, TUNNEL, 8, -1.5, DECK, 11, 'deck'),
    B(-1.5, F, 8, 2, DECK, 11, 'deck'),
    B(8, F, 8, 12, DECK, 11, 'deck'), // E of the notch; portal B (x 12…15)
    B(12, TUNNEL, 8, 15, DECK, 11, 'deck'),
    B(-15, TUNNEL, 11, 2, DECK, 14.5, 'deck'),
    B(8, TUNNEL, 11, 15, DECK, 14.5, 'deck'),
    B(-15, F, 14.5, 2, DECK, 21, 'deck'),
    B(8, F, 14.5, 15, DECK, 21, 'deck'),
    // notch x 2…8: jump-steps back up to the deck at its wall end
    B(2, F, 17.4, 5, F + 1.2, 21, 'poolstep'),
    B(2, F + 1.2, 17.4, 3.5, F + 2.4, 21, 'poolstep'),
    // changing cabins: 3.4 m tall; a 3.6 m corridor behind them (z 17.4–21)
    B(-15, DECK, 14.8, -3, 9.4, 17.4, 'cabin'),
    B(9.5, DECK, 14.8, 18, 9.4, 17.4, 'cabin'),
    // locker bench beside each cabin = the step up to its roof
    B(-17.2, DECK, 14.8, -15, 7.7, 17.4, 'locker'),
    B(18, DECK, 14.8, 20.2, 7.7, 17.4, 'locker'),
    // hall columns, deck to roof (sight breakers at the basin corners)
    C(-12.5, 9.2, 1.4, 1.4, DECK, CAP, 'column'),
    C(10.5, 9.2, 1.4, 1.4, DECK, CAP, 'column'),
    // 3 m side boards, fed by the tower's side block
    slab(12.5, 4.6, 19, 7, 8.4, 'board', 0.4),
    B(19, DECK, 4.6, 24, 8.4, 8, 'tower'),
    B(20, DECK, 8, 23, 7.2, 9.6, 'step'),
    // stands end walls (a 5 m bay behind each is the SW / NW spawn pocket)
    B(-27, DECK, 12, -18.5, 12, 12.6, 'rail'),
    // bulkhead lane board: closes the middle of the bridge at eye height
    B(-0.3, DECK, 1.6, 0.3, DECK + 2.2, 5.4, 'screen'),
  ];
  const mid: MapBox[] = [
    B(-27, 0, -21, -15, DECK, 21, 'deck'),
    B(15, 0, -21, 27, DECK, 21, 'deck'),
    // pool floor west of the diving well (x 4.5…14, z ±5.5), and its east lip
    B(-5, 0, -8, 4.5, F, 8, 'basin'),
    B(14, 0, -5.5, 15, F, 5.5, 'basin'),
    B(4.5, 0, -2.2, 5.7, 1.2, 2.2, 'wellstep'),
    // shallow end: two 1.2 m steps
    B(-15, 0, -8, -10, F + 2.4, 8, 'shallow'),
    B(-10, 0, -8, -5, F + 1.2, 8, 'shallow'),
    // bulkhead bridge (3 m clear under it) — joins the long decks at x −1.2…1.2
    slab(-1.2, -8, 1.2, 8, DECK, 'bulkhead', 0.6),
    // west stands: jump-steps 7.2 / 8.4 / 9.6 / 10.8
    B(-20.5, DECK, -12, -18.5, 7.2, 12, 'stand'),
    B(-22.5, DECK, -12, -20.5, 8.4, 12, 'stand'),
    B(-24.5, DECK, -12, -22.5, 9.6, 12, 'stand'),
    B(-27, DECK, -12, -24.5, 10.8, 12, 'stand'),
    // the gantry: runway off the top row, over the shallow end
    slab(-24.5, -1.3, -5, 1.3, 10.8, 'gantry', 0.5),
    // dive tower (3 m alley behind it, x 24…27) — high board, top board
    B(19, DECK, -4.6, 24, 9.6, 4.6, 'tower'),
    slab(5, -1.6, 19, 1.6, 9.6, 'board', 0.5),
    B(20.5, 9.6, -2.2, 24, 13.2, 2.2, 'tower'),
    slab(13.5, -1.4, 20.5, 1.4, 13.2, 'board', 0.4),
    // the turning block between the bulkhead and the well: cover on the pool floor
    C(3.1, 0, 1.4, 5, F, F + 2, 'float'),
  ];
  boxes.push(...mid, ...sym(half, 'z'));
  const spawns = symPoints(
    [
      spawnAt(-23, 17, DECK), // pocket behind the stands' end wall
      spawnAt(-9, 19.2, DECK), // corridor behind the west cabins
      spawnAt(12, 19.2, DECK), // corridor behind the east cabins
      spawnAt(25.5, 4, DECK), // alley behind the dive tower
      spawnAt(24.5, 18.8, DECK), // SE corner, behind the east cabins
    ],
    'z',
  );
  return {
    name: 'Deep End',
    boxes,
    spawns,
    spawn: spawnAt(-9, 19.2, DECK),
    duel: [spawnAt(22.8, 20.4, DECK), spawnAt(22.8, -20.4, DECK)], // the corners behind the east cabins
    bounds,
    accent: 0x5ce1ff,
    water: {
      x0: -15,
      z0: -21,
      x1: 15,
      z1: 21,
      well: { x: 9.25, z: 0 },
      tide: { low: 1.6, high: 5.7, highHold: 24, drain: 14, lowHold: 22, rise: 14, warn: 4 },
    },
  };
})();
export default DEEPEND;
