// The results screen in motion. The page is drawn with its last state; this puts
// it back to the start and plays it. Whoever skips, hides the tab or has motion
// off gets that last state at once.
import { RANKED_TIERS, rankedTier, type RankedTier } from '../../game/constants';
import { levelForXp } from '../../game/progression';
import { emit } from '../../juice/canvas';
import { Bar, barRuns } from '../../juice/bar';
import { CoinCounter } from '../../juice/coins';
import { flyTo } from '../../juice/fly';
import { level } from '../../juice/level';
import { bump, centre, hide, hop, knock, landIn, LAND_HIT, popIn, slideIn, type Point } from '../../juice/moves';
import { addPip, setPip } from '../../juice/pips';
import { hushed, sound, xpSound } from '../../juice/sound';
import { ease, lerp } from '../../juice/spring';
import { Timeline } from '../../juice/timeline';
import type { RowStage } from './row-stage';
import { kills, killsAt, risen, riseTime, type Row } from './rules';

const PAPER = ['#ffc71f', '#fbf0dc', '#ffd95c'];

export type Playing = { tl: Timeline; skip: () => void; cancel: () => void };

// One player's elements: `body` moves with a flat block (in 3D the stage says
// where a name is), `name` appears once it stands, `kills` counts, `mark` lands
// on the front.
export type Col = { body: HTMLElement; name: HTMLElement | null; kills: HTMLElement; short: boolean; mark: HTMLElement | null };

const START = 0.05;

export function playRow(row: Row, cols: readonly (Col | null)[], stage: RowStage | null, done: () => void): Playing {
  const tl = new Timeline();
  const how = level();
  // The flat blocks are cheap: they rise on slow machines too. In 3D those get
  // one picture instead.
  const rises = how === 'full' || (how === 'low' && !stage);
  const end = Math.max(...row.spots.map((s) => riseTime(s.h)));
  const text = (c: Col, n: number, points?: boolean) => {
    const node = c.kills.firstChild;
    if (node) node.nodeValue = c.short ? String(n) : kills(n, points);
  };
  if (stage && rises) stage.rise(0);
  else stage?.still();

  const at = (t: number) => {
    if (rises) stage?.rise(t);
    for (const [i, c] of cols.entries()) {
      if (!c) continue;
      const s = row.spots[i];
      if (!stage) {
        const left = rises ? 1 - risen(s.h, t) / s.h : 0;
        c.body.style.transform = Math.abs(left) < 0.0005 ? '' : `translateY(${(left * 100).toFixed(2)}%)`; // of its own height
      }
      text(c, rises ? killsAt(s, t) : Math.round(s.who.kills * ease.out(Math.min(1, t / 0.8))), s.points);
    }
  };
  for (const c of cols) {
    if (c?.name) hide(c.name);
    if (c?.mark) hide(c.mark);
  }
  at(0);
  tl.tween(START, end + 0.5, (k) => at(k >= 1 ? Infinity : k * (end + 0.5)), ease.linear);
  // Lowest first, each a step higher.
  const order = [...row.spots.keys()].sort((a, b) => row.spots[a].h - row.spots[b].h);
  for (const [step, i] of order.entries()) {
    const s = row.spots[i];
    const c = cols[i];
    if (!c) continue;
    const t = START + (rises ? riseTime(s.h) : 0.1 + step * 0.05);
    if (c.name) tl.tween(t, 0.16, (k) => (c.name!.style.opacity = k >= 1 ? '' : k.toFixed(3)), ease.linear);
    if (!s.who.me) tl.at(t, () => sound('blockStop', step));
    if (!c.mark) continue;
    if (s.who.me) {
      tl.tween(t + 0.02, 0.42, (k) => landIn(c.mark!, k, 2.1), ease.linear);
      tl.at(t + 0.02 + 0.42 * LAND_HIT, () => {
        sound('stamp');
        const p = centre(c.mark!);
        const r = c.mark!.getBoundingClientRect().width / 2;
        emit({ shape: 'chip', n: 14, x: p.x, y: p.y, spread: r * 0.6, speed: [140, 420], life: [0.3, 0.6], size: [4, 8], colors: [...PAPER], g: 900, drag: 2 });
      });
    } else tl.tween(t, 0.24, (k) => popIn(c.mark!, k), ease.linear);
  }
  tl.at(START + (rises ? end : 0.35), () => {
    if (rises && how === 'full') stage?.celebrate();
    if (row.spots.some((s) => s.won && s.who.me)) sound('youWon');
    done();
  });
  tl.play();
  if (how === 'off') tl.skip();
  return { tl, skip: () => tl.skip(), cancel: () => tl.cancel() };
}

// ── Ranked: the rating ──────────────────────────────────────────────────────
export type Rated = {
  from: number;
  to: number; // the rating before and after, as the server has it
  placement?: { n: number; of: number } | null; // one of the first matches: no rating until the last of them
  worth?: string; // the same opponent again: "Half rating today"
};
export const nextTier = (t: RankedTier): RankedTier | null => RANKED_TIERS[RANKED_TIERS.indexOf(t) - 1] ?? null;
export function inTier(rating: number, t = rankedTier(rating)): number {
  const next = nextTier(t);
  return next ? Math.max(0, Math.min(1, (rating - t.min) / (next.min - t.min))) : 1;
}
export const shows = (r: Rated): 'placement' | 'first' | 'rating' => (!r.placement ? 'rating' : r.placement.n < r.placement.of ? 'placement' : 'first');
export const signed = (n: number): string => (n < 0 ? `\u2212${-n}` : `+${n}`);
export const rating = (n: number): string => Math.round(n).toLocaleString('en-US');

export type RatedAt = {
  box: HTMLElement; // everything
  pips: readonly HTMLElement[];
  tier: HTMLElement | null; // symbol and name
  sym: HTMLElement | null;
  name: HTMLElement | null;
  num: HTMLElement | null;
  delta: HTMLElement | null;
  bar: HTMLElement | null; // two fills: what stays, what came or went
  next: HTMLElement | null;
};

// The rating runs from the old value to the new one. When that crosses into
// another rank, the bar ends there and the new badge takes the old one's place.
export function playRated(r: Rated, el: RatedAt, done: () => void): Playing {
  const tl = new Timeline();
  const kind = shows(r);
  const put = (e: HTMLElement | null, s: string) => { if (e?.firstChild) e.firstChild.nodeValue = s; };
  tl.tween(0, 0.2, (k) => slideIn(el.box, k, 0, -14), ease.linear);
  let t = 0.2;

  if (r.placement) {
    const pip = el.pips[r.placement.n - 1];
    if (pip) {
      setPip(pip, false);
      addPip(tl, t, pip, { last: kind === 'first', row: kind === 'first' ? pip.parentElement : null, color: '#ffc71f' });
      tl.at(t + 0.2, () => hop(pip, 9));
      t += 0.45;
    }
  }
  const land = (tier: RankedTier) => {
    if (!el.sym) return;
    tl.tween(t, 0.42, (k) => landIn(el.sym!, k, 2.1), ease.linear);
    if (el.name) tl.tween(t + 0.12, 0.24, (k) => popIn(el.name!, k), ease.linear);
    tl.at(t + 0.42 * LAND_HIT, () => {
      sound('levelUp');
      const p = centre(el.sym!);
      emit({ shape: 'chip', n: 18, x: p.x, y: p.y, spread: 20, speed: [140, 440], life: [0.35, 0.7], size: [4, 8], colors: [tier.color, '#fbf0dc', '#ffc71f'], g: 900, drag: 2 });
    });
    t += 0.42;
  };

  if (kind === 'first') {
    for (const e of [el.sym, el.name, el.num?.parentElement, el.bar, el.next]) if (e) hide(e);
    land(rankedTier(r.to));
    for (const e of [el.num?.parentElement, el.bar, el.next]) if (e) tl.tween(t, 0.2, (k) => slideIn(e, k, 0, 10), ease.linear);
  } else if (kind === 'rating' && el.num && el.bar) {
    const [stays, moves] = [...el.bar.children] as HTMLElement[];
    const up = r.to >= r.from;
    const [was, is] = [rankedTier(r.from), rankedTier(r.to)];
    const wear = (tier: RankedTier) => {
      el.sym?.style.setProperty('--own', tier.color);
      put(el.name, tier.name);
      const next = nextTier(tier);
      put(el.next, next ? `${next.name} ${rating(next.min)}` : '');
    };
    const fill = (from: number, to: number, k: number) => {
      stays.style.transform = `scaleX(${(up ? from : to).toFixed(4)})`;
      moves.style.transform = `scaleX(${lerp(from, to, k).toFixed(4)})`;
    };
    wear(was);
    put(el.num, rating(r.from));
    fill(inTier(r.from, was), inTier(r.from, was), 0);
    if (el.delta) {
      hide(el.delta);
      tl.tween(t, 0.24, (k) => popIn(el.delta!, k), ease.linear);
    }
    t += 0.3;
    let held: ReturnType<typeof xpSound> | null = null;
    const run = (from: number, to: number, tier: RankedTier, dur: number) => {
      const [a, b] = [inTier(from, tier), inTier(to, tier)];
      tl.at(t, () => (held = xpSound()));
      tl.tween(t, dur, (k) => {
        put(el.num, rating(lerp(from, to, k)));
        fill(a, b, k);
        held?.set(up ? k : 1 - k);
      }, ease.out);
      t += dur;
      tl.at(t, () => held?.stop());
    };
    if (was === is) {
      if (r.to !== r.from) run(r.from, r.to, is, 0.7);
    } else {
      const edge = up ? is.min : was.min;
      run(r.from, edge, was, 0.45);
      tl.at(t, () => {
        wear(is);
        fill(inTier(edge, is), inTier(edge, is), 0);
        if (!up) return sound('blockStop');
        for (const e of [el.sym, el.name]) if (e) hide(e);
      });
      // Up is a moment; down is only said.
      if (up) land(is);
      else if (el.tier) {
        tl.tween(t, 0.24, (k) => popIn(el.tier!, k), ease.linear);
        t += 0.24;
      }
      if (r.to !== edge) run(edge, r.to, is, 0.4);
    }
  }
  tl.at(t + 0.1, done);
  tl.play();
  if (level() === 'off') tl.skip();
  return { tl, skip: () => tl.skip(), cancel: () => tl.cancel() };
}

// ── What it paid ────────────────────────────────────────────────────────────
export type Gains = {
  coins: number;
  xp: { from: number; to: number }; // totals
  meter?: { have: number; of: number; counted?: boolean } | null; // matches until the next free case; `counted`: this one filled a pip (false: it didn't)
  twice?: { xp: number; coins: number }; // how much of it an event added
  box?: boolean; // a free case came with it, whether from the meter or for something else
};

export type GainsAt = {
  coins: HTMLElement | null;
  level: HTMLElement | null;
  meter: HTMLElement | null;
  gift: HTMLElement | null; // what the new level gave
  locker: HTMLElement | null;
  from: () => Point | null; // where the coins come from: you
  color: string;
  caseReady: () => void; // the crate is on the button: draw it as "Open case"
  done: () => void; // everything has landed
};

const LAND_S = 0.34;
function lands(tl: Timeline, t: number, two: HTMLElement): void {
  hide(two);
  tl.tween(t, LAND_S, (k) => landIn(two, k, 1.9), ease.linear);
  tl.at(t + LAND_S * LAND_HIT, () => sound('stamp'));
}

export function playGains(g: Gains, el: GainsAt): Playing {
  const tl = new Timeline();
  const flights: Timeline[] = [];
  for (const e of [el.coins, el.level, el.meter, el.gift]) if (e) hide(e);

  const number = el.coins?.querySelector<HTMLElement>('[data-num]') ?? null;
  const counter = el.coins && number ? new CoinCounter(number, 0, el.coins, el.coins.querySelector('img') ?? el.coins) : null;
  const more = g.twice?.coins ?? 0;
  if (el.coins && counter) {
    const box = el.coins;
    const once = g.coins - more;
    if (g.coins > 0) {
      tl.at(0, () => void counter.earn(once, el.from() ?? box, once, () => (box.style.opacity = '')));
      tl.at(1.05, () => {
        box.style.opacity = '';
        counter.settle();
      });
      // What the match paid by itself first, then the "2x" comes down on it.
      const two = more > 0 ? box.querySelector<HTMLElement>('.r-twice') : null;
      if (two) {
        lands(tl, 1.15, two);
        tl.at(1.15 + LAND_S * LAND_HIT, () => void counter.earn(more, two, g.coins));
        tl.at(2.2, () => counter.settle());
      }
    } else tl.tween(0, 0.2, (k) => slideIn(box, k, 0, -14), ease.linear);
  }

  // The bar: what you had, and what this match put on top of it.
  let t = 0.5;
  let up = false;
  const track = el.level?.querySelector<HTMLElement>('.k-bar') ?? null;
  const [had, fresh] = track ? ([...track.children] as HTMLElement[]) : [];
  const num = el.level?.querySelector<HTMLElement>('[data-num]') ?? null;
  if (el.level && track && had && fresh && num) {
    const box = el.level;
    const runs = barRuns(g.xp.from, g.xp.to);
    const bar = new Bar({ root: track, fill: fresh }, runs[0]?.from ?? 0);
    const put = (node: HTMLElement, n: number) => (node.firstChild ? (node.firstChild.nodeValue = String(n)) : (node.textContent = String(n)));
    if (runs[0]) {
      had.style.transform = `scaleX(${runs[0].from})`;
      put(num, runs[0].level);
    }
    tl.tween(t, 0.22, (k) => slideIn(box, k, 0, -14), ease.linear);
    const two = box.querySelector<HTMLElement>('.r-twice');
    if (two) lands(tl, t, two);
    t += 0.16;
    let held: ReturnType<typeof xpSound> | null = null;
    if (g.xp.to > g.xp.from) tl.at(t, () => (held = xpSound()));
    const width = runs.reduce((s, r) => s + r.to - r.from, 0) || 1;
    for (const r of runs) {
      const dur = Math.max(0.16, (0.62 * (r.to - r.from)) / width);
      tl.tween(t, dur, (k) => {
        bar.sweep(r.from, r.to, k);
        held?.set(bar.at);
      }, ease.linear);
      t += dur;
      if (!r.up) continue;
      up = true;
      tl.at(t, () => {
        bar.burst([el.color, '#fbf0dc', '#ffc71f']);
        sound('levelUp');
        put(num, r.level + 1);
        bump(box, 1.6);
        had.style.transform = 'scaleX(0)';
        bar.set(0);
      });
      t += 0.2;
    }
    tl.at(t, () => held?.stop());
  }
  // The new level's item: a look at it, then into the Locker.
  let crateAfter = 0;
  if (el.gift) {
    const gift = el.gift;
    if (up || levelForXp(g.xp.to) > levelForXp(g.xp.from)) {
      const show = t + 0.05;
      tl.tween(show, 0.3, (k) => popIn(gift, k), ease.linear);
      tl.at(show + 0.95, () => {
        if (el.locker) flights.push(flyTo(gift, el.locker, { ms: 480, size: 0.3, react: el.locker }));
        gift.style.opacity = '0';
      });
      crateAfter = show + 1.3;
    }
  }

  if (el.meter && g.meter) {
    const box = el.meter;
    const { have, of } = g.meter;
    const pips = [...box.querySelectorAll<HTMLElement>('.k-pips > *')];
    const mine = have > 0 && g.meter.counted !== false ? pips[have - 1] : null;
    const full = have >= of;
    if (mine) setPip(mine, false);
    t = Math.max(t, 0.9);
    tl.tween(t, 0.22, (k) => slideIn(box, k, 0, -14), ease.linear);
    t += 0.2;
    if (mine) {
      addPip(tl, t, mine, { last: full, row: full ? mine.parentElement : null, color: el.color });
      tl.at(t + 0.2, () => hop(mine, 9));
      t += 0.3;
    }
    if (full && mine) {
      // The full meter pays: a crate comes out of it and drops on the Locker.
      t = Math.max(t, crateAfter);
      tl.at(t, () => {
        const { locker } = el;
        if (!locker) return void el.caseReady();
        const crate = document.createElement('img');
        crate.src = '/ui/crate.webp';
        crate.alt = '';
        const at = centre(mine);
        const w = Math.max(60, locker.getBoundingClientRect().height * 0.8);
        crate.style.cssText = `position:fixed;left:${at.x - w / 2}px;top:${at.y - w * 0.4}px;width:${w}px;height:${w * 0.8}px;object-fit:contain`;
        document.body.append(crate);
        flights.push(flyTo(crate, locker, {
          ms: 460, size: 1, arc: 30, spin: 0, react: null,
          landed: () => {
            el.caseReady();
            sound('crateDrop');
            knock(locker, { y: 260, turn: 8 });
          },
        }));
        crate.remove();
      });
    }
  }
  if (g.box && !(g.meter && g.meter.have >= g.meter.of && g.meter.counted !== false)) tl.at(Math.max(t, crateAfter) + 0.15, () => {
    el.caseReady();
    sound('crateDrop');
    if (el.locker) knock(el.locker, { y: 260, turn: 8 });
  });
  tl.at(Math.max(tl.length, crateAfter) + (g.box ? 0.55 : 0.15), () => el.done());
  tl.play();
  const skip = () => {
    tl.skip();
    counter?.settle();
    for (const f of flights) f.skip();
  };
  if (level() === 'off') skip();
  return { tl, skip, cancel: () => { tl.cancel(); counter?.settle(); for (const f of flights) f.cancel(); } };
}

// ── Achievements ────────────────────────────────────────────────────────────
// Held while the replays ran. One medal after the other, then how many more:
// never longer than two seconds.
export const FEAT_STEP = 0.5;
export function playFeats(medals: readonly HTMLElement[], more: HTMLElement | null, first: () => void): Playing {
  const tl = new Timeline();
  if (more) hide(more);
  medals.forEach((e, i) => {
    const [medal, name] = [...e.children] as HTMLElement[]; // only the medal lands: the name before it is being read
    const t = i * FEAT_STEP;
    hide(medal);
    hide(name);
    tl.tween(t, 0.42, (k) => landIn(medal, k, 1.8), ease.linear);
    tl.tween(t + 0.42 * LAND_HIT, 0.2, (k) => slideIn(name, k, -12), ease.linear);
    tl.at(t + 0.42 * LAND_HIT, () => {
      if (i === 0 && !hushed()) first();
      sound('stamp');
      const p = centre(medal);
      emit({ shape: 'chip', n: 12, x: p.x, y: p.y, spread: 16, speed: [120, 380], life: [0.3, 0.6], size: [4, 7], colors: [...PAPER], g: 900, drag: 2 });
    });
  });
  if (more) tl.tween(medals.length * FEAT_STEP, 0.24, (k) => popIn(more, k), ease.linear);
  tl.play();
  if (level() === 'off') {
    if (medals.length) first();
    tl.skip();
  }
  return { tl, skip: () => tl.skip(), cancel: () => tl.cancel() };
}
