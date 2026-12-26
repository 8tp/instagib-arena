// A duel with a friend, unrated: you ask, they have a minute, and a yes puts both into a
// private one. What the server and a client say to each other about it, and where this
// player stands, whatever is on the screen. Times in the messages are the server's clock,
// in `now` this computer's (Date.now()).
export const DUEL_ASK_SEC = 60;

type Asking = { id: string; name: string; until: number };
export type DuelWaitingMessage = { type: 'duel-waiting' } & Asking; // you asked `name`
export type DuelAskedMessage = { type: 'duel-asked' } & Asking; // `name` asks you
// It is settled, for both. With a room: go there. `why` not: they said no; nobody answered;
// it is off (cancelled, or somebody can't any more); you ask too often. None: another tab
// of yours went.
export type DuelAnswerMessage = { type: 'duel-answer'; id: string; roomId?: string; mapId?: string; why?: DuelWhy };
export type DuelWhy = 'no' | 'late' | 'gone' | 'often';
export type DuelMessage = DuelWaitingMessage | DuelAskedMessage | DuelAnswerMessage;
export type DuelAsk = { type: 'duel-ask'; name: string } | { type: 'duel-cancel' } | { type: 'duel-reply'; id: string; yes: boolean };

export type DuelQuestion = { id: string; name: string; endsAt: number };
export type DuelNow = {
  waiting: DuelQuestion | null; // for this friend's answer
  asked: readonly DuelQuestion[]; // friends who ask you, the oldest first
  why: DuelWhy | null; // why your last question came to nothing; until you ask again
};
type Wire = (ask: DuelAsk) => void;

export class FriendDuel {
  now: DuelNow = { waiting: null, asked: [], why: null };
  private wires = new Set<Wire>();
  private readers = new Set<() => void>();
  // `go`: out of whatever is being played, into the duel (RankedLine.leaveFor).
  constructor(private readonly go: (to: { roomId: string; mapId: string }) => void) {}

  subscribe = (fn: () => void): (() => void) => {
    this.readers.add(fn);
    return () => { this.readers.delete(fn); };
  };
  get = (): DuelNow => this.now;

  ask(name: string): void {
    this.set({ why: null });
    this.say({ type: 'duel-ask', name });
  }
  cancel(): void {
    this.say({ type: 'duel-cancel' });
    this.set({ waiting: null, why: null });
  }
  reply(id: string, yes: boolean): void {
    this.say({ type: 'duel-reply', id, yes });
    if (!yes) this.set({ asked: this.now.asked.filter((q) => q.id !== id) });
  }

  // ── For the connections (net.ts) ──
  open(wire: Wire): void { this.wires.add(wire); }
  close(wire: Wire): void { this.wires.delete(wire); }
  // `ahead`: the server's clock minus this one's. True if the message was one of these.
  hear(raw: { type?: string }, ahead: number): boolean {
    const m = raw as DuelMessage;
    const asked = this.now.asked.filter((q) => q.id !== (m as { id?: string }).id && q.endsAt > Date.now() - 2_000);
    if (m.type === 'duel-waiting') this.set({ waiting: { id: m.id, name: m.name, endsAt: m.until - ahead }, why: null });
    else if (m.type === 'duel-asked') this.set({ asked: [...asked, { id: m.id, name: m.name, endsAt: m.until - ahead }] });
    else if (m.type === 'duel-answer') {
      const mine = m.why === 'often' || this.now.waiting?.id === m.id;
      this.set({ asked, ...(mine && { waiting: m.why === 'often' ? this.now.waiting : null, why: m.why ?? null }) });
      if (m.roomId && m.mapId) this.go({ roomId: m.roomId, mapId: m.mapId });
    } else return false;
    return true;
  }

  private say(ask: DuelAsk): void { [...this.wires].at(-1)?.(ask); }
  private set(part: Partial<DuelNow>): void {
    this.now = { ...this.now, ...part };
    for (const fn of this.readers) fn();
  }
}
