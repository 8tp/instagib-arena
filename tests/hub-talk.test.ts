// The browser's side of a trade in the Plaza (src/game/hub/talk.ts) against the server's
// real rules (server/hub-trade.ts), without sockets: what is shown while an answer is on
// its way, and that nothing is ever Ready or confirmed that you haven't seen.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, mock, test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv();
const { HubTrades } = await import('../server/hub-trade');
const { HubTalk } = await import('../src/game/hub/talk');
const { HUB_TRADE } = await import('../src/game/hub/protocol');
const { trader, thing } = await import('./helpers/hub');
const { toWire, getItemRow } = await import('../server/economy');
const { sqlite } = await import('../server/sqlite');
import type { HubClientMessage, HubServerMessage } from '../src/game/hub/protocol';
import type { TalkEvent } from '../src/game/hub/talk';

const PING = 40; // ms, each way
type Side = { talk: InstanceType<typeof HubTalk>; sent: HubClientMessage[]; events: TalkEvent[]; id: string };
let trades: InstanceType<typeof HubTrades>;
const sides: Record<string, Side> = {};
const kinds = (s: Side) => s.events.map((e) => (e.kind === 'theirs' ? `theirs ${e.what}` : e.kind));

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 }));
afterEach(() => mock.timers.reset());
after(() => sqlite.close());

const wait = (ms: number) => { for (let i = 0; i < ms; i += 10) mock.timers.tick(10); };
const item = (uid: string) => toWire(getItemRow(uid)!);
// How much the server's clock is ahead of the browser's.
async function sit(ahead = 0, believed = ahead): Promise<[Side, Side]> {
  trades = new HubTrades({
    send: (conn, msg: HubServerMessage) => void setTimeout(() => sides[conn].talk.hear(structuredClone(msg)), PING),
    friends: () => false, blocked: () => false, busy: () => {}, swapped: () => {},
  });
  const people = [];
  for (const conn of ['a', 'b']) {
    const id = await trader();
    const talk = new HubTalk();
    const s: Side = { talk, sent: [], events: [], id };
    sides[conn] = s;
    talk.plug((m) => {
      s.sent.push(m);
      setTimeout(() => trades.take(conn, { ...m }, Date.now() + ahead), PING);
    }, () => Date.now() + believed);
    talk.on((e) => s.events.push(e));
    people.push({ conn, id, name: `Player ${conn}`, admin: false, verified: false, card: null });
  }
  trades.open(people[0], people[1], Date.now() + ahead);
  wait(100);
  return [sides.a, sides.b];
}

test('what you put in is there at once, and stays while the answer is on its way', async () => {
  const [a, b] = await sit();
  const [hat, tie] = [item(thing(a.id)), item(thing(a.id, 'hat.party'))];
  assert.ok(a.talk.put(hat));
  assert.deepEqual(a.talk.half.items, [hat]);
  assert.equal(a.talk.now.trade!.you.items.length, 0);
  wait(20);
  a.talk.put(tie); // before the first answer
  wait(400);
  assert.equal(a.talk.now.mine, null, 'the server has said the same');
  assert.deepEqual(a.talk.now.trade!.you.items.map((i) => i.uid), [hat.uid, tie.uid]);
  assert.deepEqual(b.talk.now.trade!.they.items.map((i) => i.uid), [hat.uid, tie.uid]);
  assert.ok(kinds(b).includes('theirs in'));
});

test('in and out again before the answer: nothing is left behind', async () => {
  const [a, b] = await sit();
  const hat = item(thing(a.id));
  a.talk.put(hat);
  wait(20); // sent, not answered
  a.talk.take(hat.uid);
  wait(600);
  assert.equal(a.talk.now.mine, null);
  assert.equal(a.talk.now.trade!.you.items.length, 0);
  assert.equal(b.talk.now.trade!.they.items.length, 0);
});

test('coins go out once, after the last step, and never over the limit', async () => {
  const [a, b] = await sit();
  for (let n = 10; n <= 300; n += 10) { a.talk.coins(n); wait(30); }
  assert.equal(a.talk.half.coins, 300);
  wait(500);
  assert.equal(a.sent.filter((m) => m.type === 'hub-offer').length, 1);
  assert.equal(b.talk.now.trade!.they.coins, 300);
  a.talk.coins(99_999);
  assert.equal(a.talk.half.coins, 1000);
  assert.deepEqual(a.talk.most, { coins: 1000, by: 'purse' });
  a.talk.coins(-5);
  assert.equal(a.talk.half.coins, 0);
});

test('a hundred quick presses: the server drops none of the last ones', async () => {
  const [a, b] = await sit();
  const hats = Array.from({ length: 4 }, () => item(thing(a.id)));
  for (let i = 0; i < 100; i++) {
    const h = hats[i % 4];
    if (!a.talk.put(h)) a.talk.take(h.uid);
    wait(20);
  }
  a.talk.put(hats[2]);
  const want = a.talk.half.items.map((i) => i.uid).sort();
  wait(1500);
  assert.deepEqual(b.talk.now.trade!.they.items.map((i) => i.uid).sort(), want);
  assert.ok(!a.events.some((e) => e.kind === 'no'));
});

test('Ready only for what you see, and only after three seconds', async () => {
  const [a, b] = await sit();
  a.talk.put(item(thing(a.id)));
  a.talk.ready(true); // still on its way
  wait(400);
  a.talk.ready(true); // too early
  wait(1_000);
  assert.ok(!a.sent.some((m) => m.type === 'hub-ready'));
  wait(HUB_TRADE.waitMs);
  b.talk.put(item(thing(b.id))); // in the same moment
  a.talk.ready(true);
  wait(200);
  assert.equal(a.talk.now.trade!.you.ready, false, 'it was for the old offer');
  wait(5_000);
  assert.equal(a.talk.now.trade!.you.ready, false, 'and nobody says it again for you');
});

for (const ahead of [-400, 90_000]) {
  test(`the whole trade with the server's clock ${ahead} ms away`, async () => {
    const [a, b] = await sit(ahead);
    const hat = item(thing(a.id));
    a.talk.put(hat);
    b.talk.coins(120);
    wait(500);
    assert.ok(Math.abs(a.talk.readyFrom() - Date.now() - (HUB_TRADE.waitMs - 180)) < 200, 'the same three seconds here');
    wait(HUB_TRADE.waitMs);
    a.talk.ready(true);
    wait(100);
    assert.ok(kinds(b).includes('theirs ready'));
    a.talk.ready(false); // taken back
    wait(100);
    assert.ok(kinds(b).includes('theirs unready'));
    a.talk.ready(true);
    b.talk.ready(true);
    wait(100);
    assert.ok(a.talk.now.trade!.locked && b.talk.now.trade!.locked);
    assert.equal(a.talk.put(item(thing(a.id))), false, 'nothing changes on the last page');
    const { no } = a.talk.now.trade!;
    a.talk.ready(false); // back
    wait(100);
    assert.equal(b.talk.now.trade!.locked, false);
    b.talk.confirm(no); // held on a page that is gone
    wait(100);
    assert.ok(!b.sent.some((m) => m.type === 'hub-confirm'));
    wait(HUB_TRADE.waitMs);
    for (const s of [a, b]) s.talk.ready(true);
    wait(HUB_TRADE.lookMs + 100);
    for (const s of [a, b]) s.talk.confirm(s.talk.now.trade!.no);
    wait(200);
    const end = a.events.at(-1);
    assert.ok(end?.kind === 'end' && end.end.why === 'done');
    assert.equal(end.end.got!.coins, 120);
    assert.equal(a.talk.now.trade, null);
    assert.equal(getItemRow(hat.uid)!.owner_id, b.id);
  });
}

for (const wrong of [-2_500, 2_500]) {
  test(`the clock is believed ${wrong} ms off: Ready still counts the moment it can be pressed`, async () => {
    const [a, b] = await sit(0, wrong);
    a.talk.put(item(thing(a.id)));
    wait(200);
    assert.ok(a.talk.readyFrom() - Date.now() <= HUB_TRADE.waitMs);
    wait(a.talk.readyFrom() - Date.now());
    a.talk.ready(true);
    wait(100);
    assert.ok(b.talk.now.trade!.they.ready);
    assert.equal(a.sent.filter((m) => m.type === 'hub-ready').length, 1);
  });
}

test('confirmed before the last page was up long enough: once more by itself, for the same offer', async () => {
  const [a, b] = await sit();
  a.talk.put(item(thing(a.id)));
  wait(HUB_TRADE.waitMs + 300);
  for (const s of [a, b]) s.talk.ready(true);
  wait(100);
  a.talk.confirm(a.talk.now.trade!.no);
  wait(HUB_TRADE.lookMs + 300);
  assert.equal(a.talk.now.trade!.you.confirmed, true);
});

test('taken out: said once, with what it was, until the next change', async () => {
  const [a, b] = await sit();
  const hat = item(thing(b.id));
  b.talk.put(hat);
  wait(300);
  b.talk.take(hat.uid);
  wait(300);
  assert.deepEqual(a.talk.now.out.map((i) => i.uid), [hat.uid]);
  assert.ok(kinds(a).includes('theirs out'));
  a.talk.wish(thing(b.id));
  wait(300);
  assert.equal(a.talk.now.out.length, 1);
  a.talk.coins(5);
  wait(600);
  assert.equal(a.talk.now.out.length, 0);
});

test('fewer coins are as loud as a hat taken out: the old number stays, both Readys go, three seconds', async () => {
  const [a, b] = await sit();
  a.talk.put(item(thing(a.id)));
  b.talk.coins(400);
  wait(HUB_TRADE.waitMs + 600);
  a.talk.ready(true);
  wait(200);
  b.talk.coins(150);
  wait(500);
  assert.ok(a.talk.now.fell);
  assert.equal(a.talk.now.trade!.they.coinsTop, 400);
  assert.ok(kinds(a).includes('theirs less'));
  assert.ok(!a.talk.now.trade!.you.ready && !a.talk.now.trade!.they.ready);
  assert.ok(a.talk.readyFrom() - Date.now() > HUB_TRADE.waitMs - 700);
  b.talk.coins(100);
  wait(500);
  assert.equal(a.talk.now.trade!.they.coinsTop, 400, 'in small steps, too');
  a.talk.coins(10);
  wait(500);
  assert.equal(a.talk.now.fell, false);
  assert.equal(a.talk.now.trade!.they.coinsTop, 400, 'it stays, like the shadow of a hat');
  b.talk.coins(400);
  wait(500);
  assert.equal(a.talk.now.trade!.they.coinsTop, undefined);
});

test('the connection is lost: the trade is over here too, and nothing is sent any more', async () => {
  const [a] = await sit();
  a.talk.put(item(thing(a.id)));
  a.talk.unplug();
  const sent = a.sent.length;
  wait(3_000);
  assert.equal(a.sent.length, sent);
  const end = a.events.at(-1);
  assert.ok(end?.kind === 'end' && end.end.why === 'left');
  assert.equal(a.talk.now.trade, null);
});

test('phrases and signs of life are not sent more often than the server reads them', async () => {
  const [a, b] = await sit();
  assert.ok(a.talk.say('deal'));
  assert.ok(!a.talk.say('thanks'));
  for (let i = 0; i < 50; i++) a.talk.awake();
  wait(100);
  assert.equal(b.talk.now.said.they?.phrase, 'deal');
  assert.equal(a.sent.filter((m) => m.type === 'hub-awake').length, 1);
});
