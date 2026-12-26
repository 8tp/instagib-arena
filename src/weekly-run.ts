// This week's challenge, as the training range asks for it, and the way its runs
// take to the server. What is sent is the tape, never a score.
import { apiFetch, backendOrigin } from './backend';
import type { WeeklyHost } from './game/training';
import type { WeeklyLine, WeeklyNews, WeeklyNext } from './game/training/hud';
import { MEDALS, TAPE_RULES, medalOf, pointsFor, weekOf, weekStart, weeklyOf, type Weekly, type WeeklyBoard, type WeeklyPlace } from './game/training/weekly';
import { wavedashBuild } from './wavedash';

const AGAIN = [2, 5, 10, 20]; // s; a release takes the server away for a moment
const LINES = 10; // of the board, while you play
const wait = (s: number) => new Promise((done) => setTimeout(done, s * 1000));
const post = (path: string, type: string, body: BodyInit) => apiFetch(path, { method: 'POST', headers: { 'Content-Type': type }, body });
type Answer = { ticket?: string; week?: number; best?: boolean; paid?: number; me?: WeeklyPlace; error?: string };

export type WeeklyYou = {
  name: string; // on the board; '' for a guest
  // Nobody yet, and a run is ready to be sent: from now on you are a guest, so it
  // has an owner. The page you came from has told you what is kept (GuestNote).
  toGuest: () => Promise<unknown>;
  signUp: () => void;
};

export function weeklyRuns({ name, toGuest, signUp }: WeeklyYou): WeeklyHost {
  let ahead = 0; // ms the server's clock is before ours: it says when Monday is
  let news: WeeklyNews | null = null;
  let board: WeeklyBoard | null = null;
  let lines: WeeklyLine[] = [];
  // `late`: how long after the try began the ticket came (ms).
  let ticket: Promise<{ t: string; late: number } | null> = Promise.resolve(null);
  let tries = 0;

  const now = () => weekOf(Date.now() + ahead);
  const of = (on: Weekly) => (board?.week === on.week ? board : null);
  const oldGame: WeeklyNews = { is: 'old game', reload: !wavedashBuild && !backendOrigin };

  async function look() {
    const d = await apiFetch('/api/weekly').then((r) => (r.ok ? (r.json() as Promise<WeeklyBoard>) : null), () => null);
    if (!d) return;
    ahead = d.now - Date.now();
    board = d;
    lines = topLines(d, name);
  }
  void look();

  async function begin(on: Weekly, again: () => void): Promise<{ t: string; late: number } | null> {
    const from = Date.now();
    for (const s of [0, ...AGAIN]) {
      if (s) await wait(s);
      try {
        const d = (await (await post('/api/weekly/start', 'application/json', JSON.stringify({ week: on.week, rules: TAPE_RULES }))).json()) as Answer;
        if (d.ticket) return { t: d.ticket, late: Date.now() - from };
        if (d.error === 'rules') news = oldGame;
        if (d.error === 'week') {
          // Monday came in this second, or the clock here is wrong.
          await look();
          if (d.week !== undefined && now() !== d.week) ahead = weekStart(d.week) - Date.now();
          again();
        }
        if (d.error !== 'rate_limited') return null;
      } catch {
        // Offline for a moment.
      }
    }
    return null;
  }

  async function send(on: Weekly, tape: Uint8Array): Promise<WeeklyNews | null> {
    const got = await ticket;
    if (news === oldGame) return news;
    // The server counts from the ticket: a run that seems too short is no run.
    if (got && got.late > 1000) await wait(got.late / 1000);
    const put = () => post(`/api/weekly/run?ticket=${got!.t}`, 'application/octet-stream', tape.slice().buffer);
    for (const s of [0, ...AGAIN]) {
      if (s) await wait(s);
      if (!got) break;
      try {
        let res = await put();
        let d = (await res.json()) as Answer;
        if (d.error === 'nobody') {
          await toGuest();
          res = await put();
          d = (await res.json()) as Answer;
        }
        if (d.me) {
          if (board?.week === on.week) board.me = d.me;
          void look();
          return { is: d.best ? 'saved' : 'kept', place: d.me.place, of: d.me.of, guest: d.me.guest, paid: d.paid ?? 0, over: on.week < now() };
        }
        if (d.error === 'rules') return oldGame;
        if (d.error !== 'nobody' && res.status !== 429 && res.status < 500) return { is: 'refused' };
      } catch {
        // Offline for a moment.
      }
    }
    return { is: 'away' };
  }

  return {
    get is() {
      return weeklyOf(now());
    },
    get news() {
      return news;
    },
    get board() {
      return lines;
    },
    best: (on) => of(on)?.me?.score ?? null,
    started() {
      tries++;
      if (news !== oldGame) news = null;
      if (board && board.week !== now()) {
        lines = []; // it is Monday
        void look();
      }
    },
    begun: (on, again) => void (ticket = begin(on, again)),
    ended(on, tape, run) {
      if (!run.score && on.id !== 'course') return; // nothing to save, and nobody becomes a guest for it
      const me = of(on)?.me;
      if (me && pointsFor(on.id, run) <= me.points) news = { is: 'kept', place: me.place, of: me.of, guest: me.guest, paid: 0, over: false };
      else {
        const mine = tries;
        if (news !== oldGame) news = { is: 'saving' };
        // An answer that comes in the middle of the next try is about nothing you see.
        void send(on, tape).then((n) => void (mine === tries && (news = n)));
      }
    },
    next: (on, score) => nextUp(on, score, of(on), name),
    enter() {
      if (news?.is === 'old game' && news.reload) window.location.reload();
      else if (news && 'guest' in news && news.guest) signUp();
    },
  };
}

// The first ten, and you among them or under them. A guest's row stands where it would.
export function topLines({ board, me }: WeeklyBoard, name: string): WeeklyLine[] {
  const all = board.map((r, i): WeeklyLine => ({ place: i + 1, name: r.name, score: r.score, me: !!name && r.name === name }));
  if (me && !all.some((l) => l.me)) {
    all.splice(me.place - 1, 0, { place: me.place, name: name || 'You', score: me.score, me: true });
    if (me.guest) all.forEach((l, i) => i >= me.place && l.place++);
  }
  const top = all.slice(0, LINES);
  const mine = all.find((l) => l.me);
  return mine && !top.includes(mine) ? [...top.slice(0, LINES - 1), mine] : top;
}

// What stands right above `score`: with a run on the board, your own first, then only
// what is better than that.
export function nextUp(on: Weekly, score: number, board: WeeklyBoard | null, name: string): WeeklyNext | null {
  const fast = on.id === 'course';
  const best = board?.me?.score ?? null;
  const above = (a: number, b: number) => (fast ? a < b : a > b);
  const goals: WeeklyNext[] = MEDALS[on.id].map((limit, i) => ({ who: 'medal', name: '', medal: (i + 1) as WeeklyNext['medal'], score: limit }));
  for (const r of board?.board ?? []) if (r.name !== name) goals.push({ who: 'player', name: r.name, medal: 0, score: r.score });
  const open = goals.filter((g) => best === null || (g.who === 'medal' ? g.medal > medalOf(on.id, best) : above(g.score, best)));
  if (best !== null) open.push({ who: 'you', name: '', medal: 0, score: best });
  // The course: the clock runs away from the best ones first.
  return open.filter((g) => (fast ? g.score > score : g.who === 'medal' ? g.score > score : g.score >= score)).sort((a, b) => a.score - b.score)[0] ?? null;
}
