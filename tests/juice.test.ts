// The rules of the menu and match motion: the numbers are the server's however
// it ends, what flies out of a case is fair, a kill shows the right badges.
//   node --import tsx --test tests/juice.test.ts
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { badgeSvg } from '../src/juice/hud/badge-art';

const dataDir = mkdtempSync(join(tmpdir(), 'instagib-juice-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';

const { sqlite } = await import('../server/sqlite');
const econ = await import('../server/economy');
const { CASES, TIERS } = await import('../src/game/items/types');
const { badgeOf, planBadges, xpRows } = await import('../src/juice/hud/beats');
const { advance, setManual } = await import('../src/juice/loop');
const { Timeline } = await import('../src/juice/timeline');
const { FEEL, Spring } = await import('../src/juice/spring');
const { coinCount } = await import('../src/juice/coins');
const { barRuns } = await import('../src/juice/bar');
const R = await import('../src/screens/results/rules');
const { drawDeck } = await import('../src/screens/case/deck');
const { gainsOf, giftOf, lookOf, matchOf, ratedOf } = await import('../src/screens/results/from-match');

setManual(true);
after(() => {
  sqlite.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const words = (medals: string[]) => {
  const p = planBadges(medals);
  return [p.queue.map((b) => b.words || b.art), p.sides.map((b) => b.words || b.art)];
};

test('badges: several kills, then the streak, then First blood; small ones beside', () => {
  assert.deepEqual(words(['headshot']), [['head'], []]);
  assert.deepEqual(words(['mid-air', 'headshot']), [['head'], ['air']]);
  assert.deepEqual(words(['headshot', 'first-blood', 'killing-spree', 'double-kill']), [['Double kill', 'Killing spree', 'First blood'], ['head']]);
  // Two kills with one rail: Triple is skipped on the way to Quad.
  assert.deepEqual(words(['multi-kill', 'ultra-kill']), [['Quad kill'], []]);
  assert.deepEqual(words(['killing-spree', 'rampage']), [['Rampage'], []]);
  assert.deepEqual(words(['nothing-we-know']), [[], []]);
});

test('every chain has a badge of its own, big and small', () => {
  const chain = ['double-kill', 'multi-kill', 'ultra-kill', 'monster-kill', 'overload', 'meltdown', 'blackout', 'extinction'];
  const arts = chain.map((m) => badgeOf(m)!.art);
  assert.equal(new Set(arts).size, chain.length);
  assert.equal(new Set(arts.map(badgeSvg)).size, chain.length);
  for (const [i, m] of chain.entries()) assert.deepEqual(xpRows([{ why: m, xp: 5 }]).map((r) => r.icon), [`${arts[i]}+`]);
});

test('bonus XP rows add up to what the server paid', () => {
  const parts = [{ why: 'kill', xp: 10 }, { why: 'headshot', xp: 6 }, { why: 'double-kill', xp: 5 }, { why: 'streak', xp: 4 }, { why: 'killing-spree', xp: 5 }, { why: 'first-blood', xp: 5 }];
  assert.deepEqual(xpRows(parts).map((r) => [r.icon, r.xp]), [['head+', 10], ['sight+', 6], ['double+', 5], ['flame+', 9], ['first+', 5]]);
  const odd = [...parts, { why: 'something-new', xp: 3 }, { why: 'rampage', xp: 0 }];
  assert.equal(xpRows(odd).reduce((s, r) => s + r.xp, 0), odd.reduce((s, p) => s + p.xp, 0));
  assert.deepEqual(xpRows([{ why: 'kill', xp: 0 }]), []);
});

test('a skipped sequence ends exactly where a watched one ends', async () => {
  const play = async (how: 'watch' | 'skip' | 'late') => {
    const log: string[] = [];
    let x = 0;
    const tl = new Timeline().tween(0, 0.8, (k) => (x = Math.round(180 * k))).at(0.3, () => log.push('a')).at(0.9, () => log.push('b')).tween(0.9, 0.4, (k) => k >= 1 && log.push('end'));
    tl.play();
    if (how === 'watch') for (let i = 0; i < 120; i++) advance(1 / 60);
    if (how === 'late') for (let i = 0; i < 30; i++) advance(1 / 60);
    if (how !== 'watch') tl.skip();
    await tl.done;
    return { x, log };
  };
  const watched = await play('watch');
  assert.deepEqual(watched, { x: 180, log: ['a', 'b', 'end'] });
  assert.deepEqual(await play('skip'), watched);
  assert.deepEqual(await play('late'), watched);
});

test('springs land the same at 30 and at 240 frames a second', () => {
  for (const feel of Object.values(FEEL)) {
    const at = (fps: number) => {
      const s = new Spring(0, feel.hz, feel.damp, 1);
      for (let i = 0; i < fps * 0.2; i++) s.step(1 / fps);
      return s.x;
    };
    assert.ok(Math.abs(at(30) - at(240)) < 1e-9, `${at(30)} ${at(240)}`);
  }
});

test('a payout is 3 to 12 coins, more for more', () => {
  const counts = [1, 10, 50, 180, 1000, 100000].map(coinCount);
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
  assert.equal(counts[0], 3);
  assert.equal(counts.at(-1), 12);
});

test('the level bar runs through every level between two totals', () => {
  for (const [from, to] of [[0, 50], [900, 14000], [5000, 5000]]) {
    const runs = barRuns(from, to);
    assert.equal(runs.filter((r) => r.up).length, runs.length - 1);
    for (let i = 1; i < runs.length; i++) assert.deepEqual([runs[i - 1].to, runs[i].from, runs[i].level], [1, 0, runs[i - 1].level + 1]);
  }
});

type Who = Parameters<typeof R.rowOf>[0]['players'][number];
const look = { color: '#a4dd2b', items: {} } as Who['look'];
const who = (id: string, kills: number, more: Partial<Who> = {}): Who => ({ id, name: id, look, me: id === 'me', side: null, kills, deaths: 0, ...more }) as Who;
const front = (r: ReturnType<typeof R.rowOf>) => r.spots.map((s) => `${s.who.id}:${s.mark ? s.mark.kind + ('place' in s.mark ? s.mark.place : '') : ''}`);

test('results: everyone in order of kills, equal kills share a place and a height', () => {
  const r = R.rowOf({ kind: 'ffa', players: [who('a', 20), who('me', 20), who('b', 25), who('c', 3), who('d', 0), who('gone', 30, { left: true })] });
  assert.deepEqual(r.spots.map((s) => s.place), [1, 2, 2, 4, 5]);
  assert.equal(r.spots[1].h, r.spots[2].h);
  assert.ok(!r.spots.some((s) => s.who.id === 'gone'));
  assert.equal(front(r).filter((f) => f.includes('number')).length, 2);
  assert.deepEqual(r.spots.map((s) => s.won), [true, false, false, false, false]);
  // Without a kill you still stand on something, and nobody's block is taller than the best.
  assert.equal(r.spots[4].h, R.LOW);
  assert.ok(r.spots.every((s) => s.h <= r.spots[0].h));
});

test('results: at most eight blocks, one of them always yours', () => {
  const many = [...Array.from({ length: 11 }, (_, i) => who(`p${i}`, 30 - i)), who('me', 1)];
  const r = R.rowOf({ kind: 'ffa', players: many });
  assert.equal(r.spots.length, 8);
  assert.equal(r.spots[7].who.id, 'me');
  assert.equal(r.spots[7].place, 12);
  assert.deepEqual(R.rowOf({ kind: 'ffa', players: [] }).spots, []);
});

test('results: your team first, and the score is the server\'s', () => {
  const players = [who('a', 9, { side: 0 }), who('me', 4, { side: 1 }), who('b', 6, { side: 1 }), who('c', 2, { side: 0 }), who('gone', 10, { side: 1, left: true })];
  const r = R.rowOf({ kind: 'teams', players });
  assert.deepEqual(r.spots.map((s) => s.who.side), [1, 1, 0, 0]);
  assert.deepEqual(r.sides, [11, 20]); // whoever left still counts
  assert.deepEqual(r.spots.map((s) => s.foot), r.spots.map((s) => (s.who.me ? 'blue' : null))); // your colour, your team's foot
  assert.deepEqual(front(r).filter((f) => !f.endsWith(':')), ['me:win']);
  assert.deepEqual(front(R.rowOf({ kind: 'teams', players, sides: [30, 30] })).filter((f) => !f.endsWith(':')), ['me:draw']);
  assert.deepEqual(front(R.rowOf({ kind: 'teams', players, sides: [30, 20], winner: 0 })).filter((f) => !f.endsWith(':')), ['me:lost']);
});

test('results: the winner of a duel stands first, also when the other one left', () => {
  assert.deepEqual(front(R.rowOf({ kind: 'duel', players: [who('a', 9), who('me', 15)] })), ['me:win', 'a:']);
  assert.deepEqual(front(R.rowOf({ kind: 'duel', players: [who('a', 15), who('me', 9)] })), ['a:win', 'me:lost']);
  const left = R.rowOf({ kind: 'duel', players: [who('a', 9, { left: true }), who('me', 6)] });
  assert.deepEqual(front(left), ['me:win', 'a:']);
  assert.ok(left.spots[1].h > left.spots[0].h); // the kills stay true
  assert.deepEqual(left.spots.map((s) => s.note), ['Won, they left', null]); // and it says why
  assert.deepEqual(front(R.rowOf({ kind: 'duel', winner: null, players: [who('a', 9), who('me', 6)] })), ['a:', 'me:draw']);
});

test('results: kills count up with the block and end on the true number', () => {
  const r = R.rowOf({ kind: 'ffa', players: [who('a', 25), who('me', 14), who('b', 0)] });
  for (const s of r.spots) {
    let last = 0;
    for (let t = 0; t <= 2; t += 1 / 60) {
      const n = R.killsAt(s, t);
      assert.ok(n >= last && n <= s.who.kills);
      last = n;
    }
    assert.equal(last, s.who.kills);
    assert.ok(Math.abs(R.risen(s.h, 2) - s.h) < 1e-9);
  }
  assert.ok(R.riseTime(r.spots[0].h) < 1.2);
});

test('results: the whole row is in the window at every shape of it', () => {
  for (const n of [2, 3, 5, 8]) for (const kind of ['ffa', 'teams'] as const) {
    const r = R.rowOf({ kind, players: Array.from({ length: n }, (_, i) => who(i ? `p${i}` : 'me', 25 - i, { side: (i % 2) as 0 | 1 })) });
    for (const aspect of [1.25, 4 / 3, 1.6, 16 / 9, 21 / 9, 32 / 9]) for (const s of r.spots) for (const side of [-1, 1]) {
      const at = R.project(s.x + (side * s.w) / 2, 0, s.d - 0.5, aspect);
      assert.ok(at.x > 0 && at.x < 1 && at.y < 1, `${kind} ${n} ${aspect}: ${at.x} ${at.y}`);
    }
  }
});

test('what flies out of a case is a fair draw: its tiers are the odds the server publishes', () => {
  const served = econ.casesInfo().cases;
  for (const c of CASES) {
    const odds = served.find((x) => x.id === c.id)!.odds;
    const n = 60000;
    const deck = drawDeck(c, n);
    for (const t of TIERS) {
      const p = odds[t] ?? 0;
      const got = deck.filter((d) => d.tier === t).length / n;
      assert.ok(Math.abs(got - p) <= 5 * Math.sqrt((p * (1 - p)) / n) + 1e-9, `${c.id} ${t}: ${got} for ${p}`);
    }
  }
});

const score = (id: string, frags: number, more: object = {}) => ({ id, name: id, isLocal: id === 'you', frags, deaths: 0, bestStreak: 0, currentStreak: 0, ...more }) as Parameters<typeof matchOf>[0]['scores'][number];

test('a real match: the winner is who the server says, not who has the most kills', () => {
  const m = matchOf({ mode: 'ffa', scores: [score('you', 5), score('b', 5)], sides: null, winner: 'b', left: null });
  assert.equal(m.winner, 'b');
  assert.equal(m.players.find((p) => p.me)?.id, 'you');
  assert.ok(!('winner' in matchOf({ mode: 'ffa', scores: [score('you', 5)], sides: null, winner: undefined, left: null })), 'offline nobody says: counted');
  assert.equal(matchOf({ mode: 'tdm', scores: [score('you', 2, { team: 1 })], sides: [3, 9], winner: 1, left: null }).players[0].side, 1);
  const d = matchOf({ mode: 'duel', scores: [score('you', 0)], sides: null, winner: 'you', left: score('gone', 0) });
  assert.deepEqual(d.players.map((p) => [p.id, !!p.left]), [['you', false], ['gone', true]]);
});

test('a bot stands on the podium with its short name, in the color it had in the match', () => {
  const [bot, one] = matchOf({ mode: 'ffa', scores: [score('b', 5, { name: 'BOT Vex', bot: true }), score('you', 3)], sides: null, winner: 'b', left: null }).players;
  assert.deepEqual([bot.name, bot.bot, bot.look.color], ['Vex', true, lookOf('BOT Vex', undefined).color]);
  assert.deepEqual([one.name, !!one.bot], ['you', false]);
});

const paid = (more: object = {}) => ({ xpGained: 80, creditsGained: 41, leveledUp: false, newUnlocks: [], progression: { totalXp: 280, level: 2, credits: 90, unlocked: [], equipped: {} }, ...more }) as Parameters<typeof gainsOf>[0];

test('a real payout: coins, XP and the case are the ones the server sent', () => {
  assert.deepEqual(gainsOf(paid()), { coins: 41, xp: { from: 200, to: 280 }, meter: null, box: false });
  assert.deepEqual(gainsOf(paid({ meter: { have: 2, of: 3, cases: 0, counted: true } })).meter, { have: 2, of: 3, counted: true });
  assert.deepEqual(gainsOf(paid({ meter: { have: 2, of: 3, cases: 0, counted: false } })).meter, { have: 2, of: 3, counted: false }, 'too short a match fills nothing');
  const full = gainsOf(paid({ meter: { have: 0, of: 3, cases: 1, counted: true } }));
  assert.deepEqual([full.meter, full.box], [{ have: 3, of: 3, counted: true }, true], 'it paid and starts again: shown full');
  assert.equal(gainsOf(paid({ saved: false, meter: { have: 0, of: 3, cases: 1, counted: true } })).box, false, 'a guest has nothing to open');
  assert.equal(giftOf(paid({ newUnlocks: ['hat.bandana'] })), null, 'only a new level gives');
  assert.deepEqual(giftOf(paid({ leveledUp: true, newUnlocks: ['no.such', 'hat.bandana'] })), { slot: 'hat', look: { d: 'hat.bandana' } });
});

test('ranked: your side of the server\'s result, and which placement match it was', async () => {
  const { recordRankedResult, RANKED_PLACEMENT_GAMES } = await import('../server/db');
  const P = await import('../src/screens/results/play');
  const said = [];
  for (let i = 0; i <= RANKED_PLACEMENT_GAMES; i++) {
    const rating = recordRankedResult('r-me', 'Me', `r-other-${i}`, 'Other')!;
    said.push(ratedOf({ won: true, forfeit: false, reduced: false, winnerName: 'Me', loserName: 'Other', winnerFrags: 15, loserFrags: 3, fragLimit: 15, rating })!);
    assert.equal(ratedOf({ won: false, forfeit: false, reduced: false, winnerName: 'Me', loserName: 'Other', winnerFrags: 15, loserFrags: 3, fragLimit: 15, rating })!.to, rating.loser.rating);
  }
  assert.deepEqual(said.map((r) => r.placement?.n), [1, 2, 3, 4, 5, undefined]);
  assert.deepEqual(said.map(P.shows), ['placement', 'placement', 'placement', 'placement', 'first', 'rating']);
  assert.equal(said[0].from, 1000);
  for (let i = 1; i < said.length; i++) assert.equal(said[i].from, said[i - 1].to, 'nothing is lost between two matches');
  assert.equal(ratedOf({ won: true, forfeit: false, reduced: false, winnerName: 'a', loserName: 'b', winnerFrags: 1, loserFrags: 0, fragLimit: 15, rating: null }), null);
  assert.deepEqual([P.inTier(1200), P.inTier(1300), P.inTier(1399), P.inTier(2500)], [0, 0.5, 0.995, 1]);
  assert.equal(P.signed(-18), '\u221218');
});

test('no other sheet styles the results and the case by accident', () => {
  const names = (file: string, bare: boolean) => {
    const css = readFileSync(file, 'utf8').replace(/\/\*[^]*?\*\//g, '');
    const out = new Set<string>();
    for (const [, rule] of css.matchAll(/([^{}]+)\{/g)) for (const one of rule.split(',')) {
      const found = [...one.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((m) => m[1]);
      if (!bare || /^\s*\.[\w-]+\s*$/.test(one)) found.forEach((c) => out.add(c));
    }
    return out;
  };
  const mine = ['src/screens/results/results.css', 'src/screens/case/case.css'];
  for (const other of globSync('src/**/*.css').filter((f) => !mine.includes(f))) for (const file of mine) {
    const [a, b] = [names(file, false), names(other, false)];
    for (const c of names(other, true)) assert.ok(!a.has(c) || /^(k|m)-|^k$/.test(c), `.${c} of ${file} is also styled in ${other}`);
    for (const c of names(file, true)) assert.ok(!b.has(c), `.${c} of ${other} is also styled in ${file}`);
  }
});

test('names on the results never touch: the right one goes over its neighbor', () => {
  const at = (...n: [number, number, number][]) => R.liftsOf(n.map(([x, y, wide]) => ({ x, y, wide })), 30);
  assert.deepEqual(at([100, 200, 60], [245, 200, 60]), [0, 0]); // room enough
  assert.deepEqual(at([100, 200, 180], [245, 200, 180], [390, 200, 180]), [0, 30, 0]); // every second one
  assert.deepEqual(at([100, 200, 180], [245, 215, 180]), [0, 45]); // half a line lower would still touch
  assert.deepEqual(at([100, 200, 180], [245, 260, 180]), [0, 0]); // stands far lower
  // Whatever the names and heights: no two neighbors share a line.
  for (let k = 0; k < 300; k++) {
    const n = Array.from({ length: 8 }, (_, i) => ({ x: i * 145, y: 200 + ((k * 37 + i * i * 53) % 140), wide: 40 + ((k * 61 + i * 97) % 145) }));
    const y = R.liftsOf(n, 30).map((up, i) => n[i].y - up);
    for (let i = 1; i < 8; i++) assert.ok(145 >= (n[i].wide + n[i - 1].wide) / 2 + 14 || Math.abs(y[i] - y[i - 1]) >= 29.9, `${k} ${i}`);
  }
});
