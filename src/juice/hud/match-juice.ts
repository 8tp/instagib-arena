// What you see when you do well in a match: the points under the crosshair, badges
// that slam in, and your place, kills and streak at the top left. Times and
// sizes are the design's (audit/design.md, "Kill feedback, timed").
//
// It runs while people aim, so:
// - every element and every animation is made once, when the match loads, and
//   only started again; nothing is created or measured on a kill;
// - only transform and opacity move, so the browser can do it without us;
// - the points are gone before the rail has reloaded; they and the badges stay
//   away from the crosshair, and nothing here knows or shows where other players are.
// Between two kills no loop runs here.
import { after, type Stop } from '../loop';
import { sound } from '../sound';
import { MAX_ROWS, planBadges, xpRows, type Badge, type XpPart } from './beats';
import { onPaint, need, prepareMatchJuice, sprite, type SpriteId } from './sprites';

export type BadgePlace = 'top' | 'low' | 'off';
export type KillBeat = {
  xp?: readonly XpPart[]; // what it paid, by reason, from the server's kill message
  twice?: { xp: boolean; coins: boolean }; // what an event doubles of it
  medals?: readonly string[]; // those the message has no part for (Jump shot, or alone with bots)
};
export type TeamSide = { score: number; color: string };
export type MatchState = {
  place: number; // 1 = leading
  kills: number;
  limit: number | null;
  streak: number;
  // The one that matters: the player ahead of you, or right behind if you lead.
  rival: { name: string; kills: number; head?: string | null; font?: string; fit?: number } | null; // fit: how large that font is drawn, 1 = as the usual one
  // Team match: two scores instead of the badge, yours first; `limit` is the team's.
  teams?: [TeamSide, TeamSide] | null;
};
export type JuiceMode = 'full' | 'low' | 'calm'; // low: no ring; calm: nothing flies, things only appear

const el = (cls: string, parent: HTMLElement, tag = 'div'): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
};
const art = (cls: string, parent: HTMLElement): HTMLCanvasElement => el(cls, parent, 'canvas') as HTMLCanvasElement;

function copy(to: HTMLCanvasElement, id: SpriteId): boolean {
  const from = sprite(id);
  if (!from) {
    void need(id);
    return false;
  }
  if (to.dataset.id === id) return true;
  if (to.width !== from.width) to.width = to.height = from.width;
  const g = to.getContext('2d')!;
  g.clearRect(0, 0, to.width, to.height);
  g.drawImage(from, 0, 0);
  to.dataset.id = id;
  return true;
}

// One prepared animation: made once, started as often as needed.
class Clip {
  private readonly a: Animation | null;
  constructor(e: HTMLElement, frames: Keyframe[], o: KeyframeAnimationOptions) {
    this.a = typeof e.animate === 'function' ? e.animate(frames, o) : null;
    this.a?.cancel();
  }
  play(): void {
    if (!this.a) return;
    this.a.cancel();
    this.a.play();
  }
  stop(): void {
    this.a?.cancel();
  }
  get on(): boolean {
    return this.a?.playState === 'running' || this.a?.playState === 'paused';
  }
  dispose(): void {
    this.a?.cancel();
  }
}

const IN = 'cubic-bezier(.5,0,.9,.6)'; // falls onto the screen
const OUT = 'cubic-bezier(.2,.8,.3,1)';
const HOLD = 900; // ms each badge has to itself
const OFF = 160; // and to go
const SIDE = 260; // the small one beside it comes this much later
const STAY = 2400; // longer than any badge is up: its leaving is another clip
const ONE_SHOT = 220; // kills closer than this were one rail
const GAIN = 2400; // longer than the points are up: their leaving is another clip
const STEP = 110; // from one reason to the next
const STAND = 640; // and the sum to be read
const PUSH = 116.8 / 148; // how far to the right a pushed badge goes, in badges
const SMALL = 56 / 148;

// 210% at 0, 90% at .08, 108% at .16, still at .30.
const slam = (total: number): Keyframe[] => [
  { transform: 'scale(2.1)', opacity: 0.4, offset: 0, easing: IN },
  { transform: 'scale(.9)', opacity: 1, offset: 80 / total, easing: 'ease-out' },
  { transform: 'scale(1.08)', opacity: 1, offset: 160 / total, easing: 'ease-in-out' },
  { transform: 'scale(1)', opacity: 1, offset: 300 / total },
];
const appear = (total: number): Keyframe[] => [
  { transform: 'none', opacity: 0, offset: 0 },
  { transform: 'none', opacity: 1, offset: 100 / total },
];
const still = (offset = 1): Keyframe => ({ transform: 'scale(1)', opacity: 1, offset });

type Slot = { box: HTMLElement; pic: HTMLCanvasElement; word: HTMLElement; slam: Clip; say: Clip; leave: Clip; aside: Clip };
type Row = { pic: HTMLCanvasElement; pop: Clip };

export class MatchJuice {
  private readonly unpaint: () => void;
  readonly root: HTMLElement;
  private readonly spot: HTMLElement;
  private readonly rings: HTMLElement;
  private readonly slots: Slot[] = [];
  private readonly sides: { pic: HTMLCanvasElement; pop: Clip }[] = [];
  private readonly rows: Row[] = [];
  private readonly sum: { num: HTMLElement; hits: Clip[]; leave: Clip };
  private readonly twice: { box: HTMLElement; pop: Clip };
  private counting: Stop[] = [];
  private readonly clips: Clip[] = [];
  private readonly ringOut: Clip;
  private readonly duck: Clip;
  private now = 0; // which slot is in front
  private front: Badge | null = null;
  private frontAt = -1e9;
  private queue: Badge[] = [];
  private next: Stop | null = null;
  // The rail being added up.
  private shotAt = -1e9;
  private medals: string[] = [];
  private parts: XpPart[] = [];
  private gone = false;
  readonly unit: Unit;

  constructor(
    host: HTMLElement,
    private at: BadgePlace = 'top',
    private readonly mode: JuiceMode = 'full',
  ) {
    const root = (this.root = el('mj', host)); // inside the page's .k, for the player's color
    root.dataset.at = at;
    root.setAttribute('aria-hidden', 'true');
    const calm = mode === 'calm';
    const clip = (e: HTMLElement, f: Keyframe[], o: KeyframeAnimationOptions): Clip => {
      const c = new Clip(e, f, o);
      this.clips.push(c);
      return c;
    };
    const come = calm ? appear : slam;

    // The ring lives in a window that ends under the clock.
    this.rings = el('mj-spot', el('mj-window', root));
    const ring = art('mj-ring', this.rings);
    this.ringOut = clip(ring, [
      { transform: 'scale(.71)', opacity: 1, easing: OUT },
      { transform: 'scale(1)', opacity: 1, offset: 0.2, easing: 'ease-out' },
      { transform: 'scale(1.2)', opacity: 0 },
    ], { duration: 340, delay: 80 });

    this.spot = el('mj-spot', root);
    this.duck = clip(this.spot, [{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' });
    for (let i = 0; i < 2; i++) {
      const slot = el('mj-slot', this.spot);
      const box = el('mj-out', slot);
      const body = el('mj-badge', box);
      const word = el('mj-word', box);
      this.slots.push({
        box: slot,
        pic: art('mj-pic', body),
        word,
        slam: clip(body, [...come(STAY), still()], { duration: STAY }),
        say: clip(word, calm
          ? [...appear(STAY), still()]
          : [{ transform: 'scale(1.3)', opacity: 0, easing: OUT }, still(100 / STAY), still()], { duration: STAY, delay: calm ? 0 : 140 }),
        leave: clip(box, [{ transform: 'scale(1)', opacity: 1, easing: 'ease-in' }, { transform: calm ? 'none' : 'scale(.88)', opacity: 0 }], { duration: OFF, delay: HOLD, fill: 'forwards' }),
        // Pushed by the next one: small, on its right, and gone with it.
        aside: clip(box, [
          { transform: 'translate(0,0) scale(1)', opacity: 1, easing: calm ? 'step-start' : OUT },
          { transform: `translate(${PUSH * 100}%,0) scale(${SMALL})`, opacity: 1, offset: 160 / (HOLD + OFF) },
          { transform: `translate(${PUSH * 100}%,0) scale(${SMALL})`, opacity: 1, offset: HOLD / (HOLD + OFF) },
          { transform: `translate(${PUSH * 100}%,0) scale(${SMALL})`, opacity: 0 },
        ], { duration: HOLD + OFF, fill: 'forwards' }),
      });
    }
    for (let i = 0; i < 2; i++) {
      const box = el('mj-side', this.spot);
      box.style.setProperty('--i', String(i));
      const d = HOLD + OFF - SIDE;
      this.sides.push({ pic: art('mj-pic', box), pop: clip(box, [...come(d), still(1 - OFF / d), { transform: 'scale(1)', opacity: 0 }], { duration: d, delay: SIDE }) });
    }

    // One line: a picture for every reason, and one sum that jumps up with each of them.
    const gain = el('mj-gain', root);
    const pop = (e: HTMLElement, big: number, from: number): Clip => clip(e, calm ? [...appear(GAIN), still()] : [
      { transform: `scale(${from})`, opacity: 1, easing: 'ease-out' },
      { transform: `scale(${big})`, opacity: 1, offset: 70 / GAIN, easing: 'ease-in-out' },
      { transform: 'scale(1)', opacity: 1, offset: 170 / GAIN },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: GAIN });
    for (let i = 0; i < MAX_ROWS; i++) {
      const pic = art('mj-ico', gain);
      this.rows.push({ pic, pop: pop(pic, 1.35, 0.4) });
    }
    const num = el('mj-num', gain, 'span');
    const two = el('mj-twice e-twice', gain, 'span');
    two.hidden = true;
    this.twice = { box: two, pop: pop(two, 1.3, 0.4) };
    this.sum = {
      num,
      hits: [pop(num, 1.18, 0.6), pop(num, 1.24, 1)], // the first, and every one that is added
      leave: clip(gain, [{ transform: 'none', opacity: 1, easing: 'ease-in' }, { transform: calm ? 'none' : 'translateY(-60%)', opacity: 0 }], { duration: 240, fill: 'forwards' }),
    };
    this.unit = new Unit(root, mode);
    this.unpaint = onPaint(() => this.unit.repaint());
    void this.warm(ring);
  }

  // Pictures copied, letters cut and everything on the graphics card before the
  // first kill.
  private async warm(ring: HTMLCanvasElement): Promise<void> {
    await prepareMatchJuice({ low: this.mode !== 'full' });
    if (this.gone) return;
    copy(ring, 'ring');
    this.rows.forEach((r, i) => copy(r.pic, i === 1 ? 'sight+' : 'head+'));
    this.sum.num.textContent = '+1234567890';
    for (const s of this.slots) {
      copy(s.pic, 'double');
      s.word.textContent = 'Double Triple Quad Penta kill spree';
    }
    for (const s of this.sides) copy(s.pic, 'head');
    this.unit.ready();
    this.root.dataset.warm = '';
    requestAnimationFrame(() => requestAnimationFrame(() => delete this.root.dataset.warm));
  }

  // Where the badges go, from the setting; "+10" always stays.
  setPlace(at: BadgePlace): void {
    this.at = at;
    this.root.dataset.at = at;
    if (at === 'off') this.clear();
  }

  // Call it when the message arrives, once per kill: two in the same tick are two
  // calls. What belongs to one rail is added up here.
  kill(k: KillBeat): void {
    const t = performance.now();
    const same = t - this.shotAt < ONE_SHOT;
    if (!same) {
      this.shotAt = t;
      this.medals = [];
      this.parts = [];
    }
    if (k.medals) this.medals.push(...k.medals);
    if (k.xp) {
      this.parts.push(...k.xp);
      for (const p of k.xp) this.medals.push(p.why);
    }
    if (k.xp) this.gain(k.twice); // a medal that comes a moment later leaves "+10" alone
    if (this.at === 'off') return;
    const { queue, sides } = planBadges(this.medals);
    const lead = queue.shift();
    if (!lead) return;
    // One rail, a second kill: the higher badge takes the first one's place.
    if (same && this.front && t - this.frontAt < HOLD) {
      if (lead !== this.front) this.show(lead, false);
    } else {
      // Not shown yet from the rail before: after this one's, unless outdone.
      queue.push(...this.queue.filter((o) => !queue.includes(o) && o.kind !== lead.kind));
      this.show(lead, this.up());
    }
    this.beside(sides);
    this.line(queue);
  }

  private up(): boolean {
    return !!this.front && performance.now() - this.frontAt < HOLD;
  }

  private show(b: Badge, push: boolean): void {
    const old = this.slots[this.now];
    if (push && old.slam.on && this.front?.words) this.push(old);
    else this.drop(old);
    this.now ^= 1;
    const s = this.slots[this.now];
    this.drop(s);
    this.duck.stop();
    this.front = b;
    this.frontAt = performance.now();
    s.box.dataset.size = this.rings.dataset.size = b.words ? '' : 's';
    if (s.word.textContent !== b.words) s.word.textContent = b.words;
    if (copy(s.pic, b.art)) s.slam.play();
    if (b.words) s.say.play();
    s.leave.play();
    if (this.mode === 'full') this.ringOut.play();
    if (b.words) after(70, () => sound('stamp', 0));
  }
  private push(s: Slot): void {
    for (const x of this.sides) x.pop.stop(); // it goes where they are
    s.leave.stop();
    s.say.stop();
    s.aside.play();
  }
  private drop(s: Slot): void {
    s.leave.stop();
    s.slam.stop();
    s.say.stop();
    s.aside.stop();
  }

  private beside(list: readonly Badge[]): void {
    this.sides.forEach((side, i) => {
      const b = list[i];
      if (!b) side.pop.stop();
      else if ((!side.pop.on || side.pic.dataset.id !== b.art) && copy(side.pic, b.art)) side.pop.play();
    });
  }

  // The rest, each when the one before has had its time.
  private line(queue: Badge[]): void {
    this.queue = queue;
    this.next?.();
    this.next = null;
    if (!queue.length) return;
    this.next = after(HOLD - (performance.now() - this.frontAt), () => {
      const b = this.queue.shift();
      if (!b || this.gone) return;
      this.show(b, true);
      this.line(this.queue);
    });
  }

  private gain(more: KillBeat['twice']): void {
    const rows = xpRows(this.parts);
    const { box, pop } = this.twice;
    pop.stop();
    box.hidden = !more;
    if (more) box.innerHTML = `2x${more.coins ? '<img src="/ui/coin.svg" alt="">' : ''}`;
    const { num, hits, leave } = this.sum;
    for (const stop of this.counting) stop();
    for (const c of [...hits, leave]) c.stop();
    this.rows.forEach((r, i) => {
      r.pop.stop();
      r.pic.hidden = !rows[i];
      if (rows[i]) copy(r.pic, rows[i].icon);
    });
    const beat = (i: number, xp: number): void => {
      num.textContent = `+${xp}`;
      this.rows[i].pop.play();
      hits[i ? 1 : 0].play();
    };
    const all = rows.reduce((n, r) => n + r.xp, 0);
    let xp = 0;
    this.counting = rows.map((r, i) => {
      xp += r.xp;
      const now = this.mode === 'calm' ? all : xp;
      return after(this.mode === 'calm' ? 0 : 30 + i * STEP, () => beat(i, now));
    });
    if (more) this.counting.push(after(this.mode === 'calm' ? 0 : 30 + rows.length * STEP, () => pop.play()));
    this.counting.push(after(30 + (rows.length - 1) * STEP + STAND, () => leave.play()));
  }

  // The match ended or the film starts: nothing hangs over it. Not for a death,
  // a badge you earned gets its time.
  clear(): void {
    this.line([]);
    if (this.up()) this.duck.play();
    this.front = null;
  }

  dispose(): void {
    this.gone = true;
    this.next?.();
    for (const stop of this.counting) stop();
    for (const c of this.clips) c.dispose();
    this.unpaint();
    this.unit.dispose();
    this.root.remove();
  }
}

// ── Top left ────────────────────────────────────────────────────────────────
// The place badge turns over when your place changes: with a hop and sparks going
// up, with a sag going down. Kills jump, the bar runs to the limit with your
// rival's head on it, the flame shows from three in a row. In a team match the
// two scores stand where the badge is.
class Unit {
  readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private readonly faces: HTMLCanvasElement[];
  private readonly glint: HTMLCanvasElement;
  private readonly num: HTMLElement;
  private readonly of: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly runner: HTMLElement;
  private readonly head: HTMLImageElement;
  private readonly them: HTMLElement;
  private readonly who: HTMLElement;
  private readonly whoName: HTMLElement;
  private readonly whoKills: HTMLElement;
  private readonly fire: HTMLElement;
  private readonly fireArt: HTMLCanvasElement;
  private readonly fireNum: HTMLElement;
  private readonly teams: HTMLElement;
  private readonly blocks: { box: HTMLElement; jump: Clip }[] = [];
  private readonly clips: Record<'up' | 'down' | 'tick' | 'swap' | 'punch' | 'glint', Clip>;
  private s: MatchState | null = null;
  private front = 0;
  private faceClips: { away: Clip; come: Clip }[] = [];

  constructor(host: HTMLElement, private readonly mode: JuiceMode) {
    const r = (this.root = el('mj-unit k-x', host));
    r.style.visibility = 'hidden';
    this.card = el('mj-place', r);
    this.glint = art('mj-glint', this.card);
    this.faces = [art('mj-face', this.card), art('mj-face', this.card)];
    this.faces[1].style.opacity = '0';
    this.teams = el('mj-teams', r);
    for (let i = 0; i < 2; i++) {
      const box = el('mj-team', this.teams);
      this.blocks.push({ box: el('mj-score', box, 'span'), jump: new Clip(box, [{ transform: 'none', easing: OUT }, { transform: 'scale(1.16)', offset: 0.25, easing: 'ease-in-out' }, { transform: 'none' }], { duration: 240 }) });
    }
    const line = el('mj-kills', r);
    this.num = el('mj-now', line, 'span');
    this.of = el('mj-of', line, 'span');
    const bar = el('mj-bar', r);
    this.bar = el('mj-fill', bar, 'b');
    this.runner = el('mj-runner', bar);
    this.head = el('mj-rival', this.runner, 'img') as HTMLImageElement;
    this.them = el('mj-them', this.runner, 'i');
    this.who = el('mj-who', r);
    this.whoName = el('mj-who-name', this.who, 'span');
    this.whoKills = el('mj-who-kills', this.who, 'span');
    this.fire = el('mj-fire', r);
    this.fireArt = art('mj-ico', this.fire);
    this.fireNum = el('mj-num', this.fire, 'span');
    // Counted from the kill: away .10 to .21, the new one .21 to .44.
    const T = 340;
    const at = (k: number): number => k / T;
    for (const f of this.faces) {
      this.faceClips.push({
        away: new Clip(f, [{ transform: 'scaleX(1)', opacity: 1, easing: 'ease-in' }, { transform: 'scaleX(0)', opacity: 1 }], { duration: 110, delay: 100, fill: 'backwards' }),
        come: new Clip(f, [{ transform: 'scaleX(0)', easing: OUT }, { transform: 'scaleX(1.12)', offset: 0.56, easing: 'ease-in-out' }, { transform: 'scaleX(1)' }], { duration: T - 110, delay: 210, fill: 'backwards' }),
      });
    }
    const beat = (e: HTMLElement, frames: Keyframe[], duration: number, delay = 0): Clip => new Clip(e, frames, { duration, delay, fill: delay ? 'backwards' : 'none' });
    this.clips = {
      up: beat(this.card, [{ transform: 'none', easing: OUT }, { transform: 'translateY(-7%) scale(1.18)', offset: at(110), easing: 'ease-in-out' }, { transform: 'scale(.96)', offset: at(250) }, { transform: 'none' }], T, 100),
      down: beat(this.card, [{ transform: 'none', easing: OUT }, { transform: 'translateY(9%) scale(.88) rotate(-7deg)', offset: at(110), easing: 'ease-in-out' }, { transform: 'rotate(3deg)', offset: at(250) }, { transform: 'none' }], T, 100),
      tick: beat(this.num, [{ transform: 'none' }, { transform: 'scale(1.24)', offset: 0.25, easing: 'ease-out' }, { transform: 'none' }], 200),
      swap: beat(this.who, [{ opacity: 0, transform: 'translateY(35%)', easing: OUT }, { opacity: 1, transform: 'none' }], 200, 100),
      punch: beat(this.fire, [{ transform: 'none' }, { transform: 'scale(1.35)', offset: 0.25, easing: 'ease-out' }, { transform: 'none' }], 240),
      glint: new Clip(this.glint, [{ transform: 'scale(.62)', opacity: 1, easing: OUT }, { transform: 'scale(.9)', opacity: 0.8, offset: 0.3 }, { transform: 'scale(1.05)', opacity: 0 }], { duration: 340, delay: 210 }),
    };
  }

  ready(): void {
    copy(this.glint, 'ring');
    copy(this.fireArt, 'flame+');
    this.repaint();
  }
  // Again in the theme's colors.
  repaint(): void {
    for (const f of this.faces) delete f.dataset.id;
    if (this.s) this.face(this.s.place, 0);
  }

  // The badge with `n` on it. `way`: +1 climbed, -1 dropped, 0 just there.
  private face(n: number, way: number): void {
    const id: SpriteId = `place${n}`;
    void need(id).then(() => {
      if (this.s?.place !== n) return;
      if (!way || this.mode === 'calm') {
        copy(this.faces[this.front], id);
        return;
      }
      const a = this.front;
      const b = (this.front = a ^ 1);
      copy(this.faces[b], id);
      for (const f of this.faceClips) {
        f.away.stop();
        f.come.stop();
      }
      this.faces[a].style.opacity = '0';
      this.faces[b].style.opacity = '1';
      this.faceClips[a].away.play();
      this.faceClips[b].come.play();
      this.clips.up.stop();
      this.clips.down.stop();
      (way > 0 ? this.clips.up : this.clips.down).play();
      this.clips.glint.stop();
      if (way > 0 && this.mode === 'full') this.clips.glint.play();
      // The neighbours next: the badge may turn again any moment.
      for (const k of [n - 1, n + 1]) if (k > 0) void need(`place${k}`);
    });
  }

  set(n: MatchState): void {
    const o = this.s;
    this.s = n;
    const calm = this.mode === 'calm';
    if (!o) this.root.style.visibility = '';
    this.score(n, o);
    if (o?.place !== n.place) this.face(n.place, o ? Math.sign(o.place - n.place) : 0);
    if (o?.kills !== n.kills) {
      this.num.textContent = String(n.kills);
      if (o && n.kills > o.kills && !calm) this.clips.tick.play();
    }
    if (o?.limit !== n.limit) this.of.textContent = n.limit ? `/${n.limit}` : '';
    const top = n.limit ?? Math.max(10, n.kills, n.rival?.kills ?? 0, ...(n.teams?.map((t) => t.score) ?? []));
    const share = (v: number): number => Math.max(0, Math.min(1, v / top));
    this.bar.style.transform = `scaleX(${share(n.teams ? n.teams[0].score : n.kills).toFixed(4)})`;
    const r = n.teams ? null : n.rival;
    const q = o?.teams ? null : o?.rival;
    if (n.teams) this.runner.style.transform = `translateX(${(share(n.teams[1].score) * 100).toFixed(2)}%)`;
    if (r) {
      const at = Math.max(0.09, Math.min(0.95, share(r.kills))) * 100; // the head stays on the bar
      this.runner.style.transform = `translateX(${at.toFixed(2)}%)`;
      // The name stays under the head: from its left edge, past the middle up to its right one.
      const end = at > 50 ? '1' : '';
      this.who.style.transition = (this.who.dataset.end ?? '') === end ? '' : 'none';
      this.who.dataset.end = end;
      this.who.style.translate = end ? `calc(${(at - 100).toFixed(2)}% + 21 * var(--u))` : `calc(${at.toFixed(2)}% - 21 * var(--u))`;
      if (q?.name !== r.name) this.whoName.textContent = r.name;
      if (q?.kills !== r.kills) this.whoKills.textContent = String(r.kills);
      if (q?.font !== r.font || q?.fit !== r.fit) {
        this.whoName.style.fontFamily = r.font ?? '';
        this.whoName.style.fontSize = r.fit ? `${r.fit}em` : '';
      }
      if (q?.name !== r.name || q?.head !== r.head) {
        if (r.head) this.head.src = r.head;
        this.head.style.visibility = r.head ? '' : 'hidden';
        if (o && q?.name !== r.name && !calm) this.clips.swap.play();
      }
    }
    if (!r !== !q || !o || !n.teams !== !o.teams) {
      this.who.style.visibility = r ? '' : 'hidden';
      this.runner.style.visibility = r || n.teams ? '' : 'hidden';
    }
    if (o?.streak !== n.streak) {
      const on = n.streak >= 3;
      if (on) this.fireNum.textContent = String(n.streak);
      this.fire.dataset.on = on ? '1' : '';
      if (on && o && n.streak > o.streak && !calm) this.clips.punch.play();
    }
  }

  private score(n: MatchState, o: MatchState | null): void {
    if (!n.teams !== !o?.teams || !o) this.root.dataset.teams = n.teams ? '1' : '';
    if (n.teams?.[0].color !== o?.teams?.[0].color) this.bar.style.background = n.teams?.[0].color ?? '';
    if (n.teams?.[1].color !== o?.teams?.[1].color) this.them.style.background = n.teams?.[1].color ?? '';
    n.teams?.forEach((t, i) => {
      const was = o?.teams?.[i];
      const b = this.blocks[i];
      if (was?.color !== t.color) b.box.parentElement!.style.color = t.color;
      if (was?.score === t.score) return;
      b.box.textContent = String(t.score);
      if (was && t.score > was.score && this.mode !== 'calm') b.jump.play();
    });
  }

  dispose(): void {
    for (const b of this.blocks) b.jump.dispose();
    for (const c of Object.values(this.clips)) c.dispose();
    for (const f of this.faceClips) {
      f.away.dispose();
      f.come.dispose();
    }
  }
}
