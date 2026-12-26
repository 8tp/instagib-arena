// The game's side of casino-worker.ts. The thread starts when somebody plays or an open round
// has to be ended. If it doesn't start, or stops, everything is played here, as without it.
import { MessageChannel, receiveMessageOnPort, Worker, type MessagePort } from 'node:worker_threads';
import { forgetNext } from './casino-book';
import { CasinoTable, refuse, STOP_MS, type Order, type Out, type Table, type TableHost } from './casino-table';
import type { TableData, TableJob } from './casino-worker';
import { walFlag } from './wal-keeper';
import { writeLater } from './write-buffer';

const CODE = new URL(import.meta.url.endsWith('.ts') ? './casino-worker.ts' : './casino-worker.js', import.meta.url);
const AGAIN_MS = 60_000; // after it has stopped by itself
const LAST_MS = 1_000; // of STOP_MS, for what is on its way there when the server stops

export class ThreadTable implements Table {
  private readonly here: CasinoTable;
  private line: { worker: Worker; port: MessagePort; gone: Int32Array } | null = null;
  private lostAt = -Infinity;
  private readonly unanswered = new Map<number, Order & { left?: true }>(); // left: they have got up since
  private open: boolean;
  private tidies = false;

  constructor(private readonly host: TableHost) {
    this.open = host.open;
    this.here = new CasinoTable({ ...host, out: (o) => this.hear(o) });
  }
  private hear(o: Out): void {
    if ('dealt' in o) for (const { id } of o.dealt) this.unanswered.delete(id);
    this.host.out(o);
  }
  // The thread, unless it has stopped a moment ago.
  private post(...job: TableJob): boolean {
    if (!this.line && (performance.now() - this.lostAt < AGAIN_MS || this.unanswered.size > 0)) return false;
    this.line ??= this.start();
    this.line.port.postMessage(job);
    return true;
  }
  private start(): NonNullable<typeof this.line> {
    const { port1: port, port2 } = new MessageChannel();
    const gone = new Int32Array(new SharedArrayBuffer(4));
    const worker = new Worker(CODE, { workerData: { port: port2, open: this.open, disk: walFlag, gone } satisfies TableData, transferList: [port2], resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 8 } });
    const line = { worker, port, gone };
    let why: unknown = 'without a reason';
    worker.on('error', (err) => { why = err; });
    worker.on('exit', () => {
      if (this.line !== line) return; // let go
      this.drain();
      console.error('[casino] the thread stopped, playing on the game\'s own', why);
      this.line = null;
      this.lostAt = performance.now();
      // Perhaps some of them are written already: a number is played once, so those are `old`.
      for (const order of [...this.unanswered.values()]) if (order.left) this.refuse(order, 'seat'); else this.here.deal(order);
    });
    port.on('message', (o: Out) => { if (this.line === line) this.hear(o); });
    port.unref();
    worker.unref();
    return line;
  }
  // What it has said and nobody has read yet.
  private drain(): void {
    for (let m = this.line && receiveMessageOnPort(this.line.port); m; m = receiveMessageOnPort(this.line!.port)) this.hear(m.message as Out);
  }

  deal(order: Order): void {
    const sent = this.post('deal', order);
    this.unanswered.set(order.id, order);
    if (!sent) this.here.deal(order);
  }
  drop(who: string): void {
    for (const order of this.unanswered.values()) if (order.who === who) order.left = true;
    if (this.line) this.post('drop', who);
    this.here.drop(who);
  }
  private refuse({ id, msg }: Order, why: 'seat' | 'error'): void {
    this.hear({ dealt: [{ id, answer: { msg: refuse(msg, why) } }] });
  }
  close(now: number): void { if (!this.post('close', now)) this.here.close(now); }
  forget(who: string): void { if (!this.post('forget', who)) this.here.forget(who); }
  // Not worth starting it for: then it waits for a moment without a match.
  forgetNext(now: number): void {
    if (this.line) return void this.post('forgetNext', now);
    if (this.tidies) return;
    this.tidies = true;
    writeLater(() => {
      this.tidies = false;
      forgetNext(now);
    });
  }
  setOpen(open: boolean): void {
    this.open = open;
    if (this.line) this.post('setOpen', open);
    this.here.setOpen(open);
  }
  // At once, like everything when the server stops: the last answers still go out. A thread
  // that doesn't come back may write nothing any more (`over`), and what it had is refused.
  stop(): void {
    const from = performance.now();
    if (this.line) {
      const { gone } = this.line;
      this.post('stop');
      if (Atomics.wait(gone, 0, 0, LAST_MS) === 'timed-out') Atomics.compareExchange(gone, 0, 0, 2);
      this.drain();
      this.line = null;
      for (const order of [...this.unanswered.values()]) this.refuse(order, 'error');
    }
    this.here.stop(STOP_MS - (performance.now() - from));
  }
}
