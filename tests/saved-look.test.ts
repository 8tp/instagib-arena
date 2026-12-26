// What a player wears is there as soon as it is known who they are: for a guest,
// after signing in and on Wavedash. Somebody signed out keeps one free color.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ORIGIN, rawClient, createRoom, startServer, testEnv, until, type TestServer } from './helpers/server';
import type { Ask, Who, Worn } from '../src/economy/saved-look';

testEnv('saved-look');
const db = await import('../server/db');
const { wavedashAccount } = await import('../server/wavedash');
const { wornBy, wornByNobody } = await import('../src/economy/saved-look');
const { FREE_COLORS } = await import('../src/game/free-colors');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

// One browser: its cookie, what the app has in its settings, what it asked for.
function browser() {
  const b = {
    cookie: '', worn: {} as Worn, was: null as Who | null, asked: 0,
    async call(path: string, body?: object) {
      const res = await fetch(`${server.http}/api${path}`, { method: body ? 'POST' : 'GET', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(b.cookie && { Cookie: `igsession=${b.cookie}` }) }, body: body && JSON.stringify(body) });
      const set = res.headers.getSetCookie().find((c) => c.startsWith('igsession='));
      if (set) b.cookie = set.split(';')[0].slice('igsession='.length);
      return { ok: res.ok, ...(await res.json()) };
    },
    async is(who: Who) {
      const ask = { inventory: () => (b.asked++, b.call('/inventory')), equip: (slot, uid) => b.call('/inventory/equip', { slot, uid }) } as Ask;
      const next = await wornBy(who, b.was, () => b.worn, ask, 1);
      b.was = who;
      if (next) b.worn = next;
    },
  };
  return b;
}
const seenAs = async (b: ReturnType<typeof browser>) => {
  const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
  const c = await rawClient(server, b.cookie);
  c.send({ type: 'loadout', uids: Object.values(b.worn.equippedUids ?? {}) });
  c.send({ type: 'join', roomId });
  const me = await until('the player in the roster', () => c.last('meta')?.players.find((p: any) => p.id === c.id));
  c.ws.close();
  return me.looks;
};

test('a guest who comes back wears it all before opening anything', { timeout: 20_000 }, async () => {
  const first = browser();
  assert.ok((await first.call('/auth/guest', { username: 'Moss' })).ok);
  const { cases } = await first.call('/cases');
  const { item } = await first.call('/cases/open', { caseId: cases.find((c: any) => !c.premium && c.slots.includes('hat')).id, pay: 'roll' });
  await first.call('/inventory/equip', { slot: 'hat', uid: item.uid });
  await first.call('/inventory/equip', { slot: 'body', uid: 'def:body.dart' });

  const back = browser(); // the same person, with nothing in the settings
  back.cookie = first.cookie;
  assert.equal((await back.call('/auth/me')).guest, true);
  await back.is('guest');
  assert.equal(back.worn.looks?.hat?.d, item.def);
  assert.equal(back.worn.looks?.body?.d, 'body.dart');
  assert.equal(back.worn.equippedUids?.hat, item.uid);
  assert.deepEqual((await seenAs(back))?.hat, back.worn.looks?.hat);
});

test('signing in brings what the account wears, and drops what the browser had', { timeout: 20_000 }, async () => {
  const home = browser();
  assert.ok((await home.call('/auth/register', { username: 'Nova_1', password: 'a long one' })).ok);
  await home.call('/inventory/equip', { slot: 'dye', uid: 'def:skin.jade' });

  const other = browser();
  await other.is('nobody');
  other.worn = { ...other.worn, looks: { ...other.worn.looks, hat: { d: 'hat.viking' } } }; // somebody else's
  assert.ok((await other.call('/auth/login', { username: 'Nova_1', password: 'a long one' })).ok);
  await other.is('account');
  assert.deepEqual(other.worn.looks, { dye: { d: 'skin.jade' } });
  assert.deepEqual(await seenAs(other), { dye: { d: 'skin.jade' } });
  // The account is as it was: a browser's color is not put on somebody who has one.
  assert.deepEqual((await home.call('/inventory')).equipped, { dye: 'def:skin.jade' });
});

test('a player on Wavedash has it at once', { timeout: 20_000 }, async () => {
  // What POST /auth/wavedash does once Wavedash has said who they are.
  const wave = () => {
    const token = `wave-${Math.random().toString(36).slice(2)}`.padEnd(43, 'x');
    db.createSession(token, wavedashAccount('wd-look-1', 'Swift').id, Date.now());
    return token;
  };
  const first = browser();
  first.cookie = wave();
  await first.call('/inventory/equip', { slot: 'body', uid: 'def:body.dart' });
  await first.call('/inventory/equip', { slot: 'dye', uid: 'def:skin.sky' });
  const next = browser(); // every launch is a new browser to us
  next.cookie = wave();
  assert.ok((await next.call('/auth/me')).user.username);
  await next.is('account');
  assert.deepEqual(next.worn.looks, { body: { d: 'body.dart' }, dye: { d: 'skin.sky' } });
  assert.deepEqual(await seenAs(next), next.worn.looks);
});

test('signed out: one of the ten, kept, and taken along on becoming somebody', { timeout: 20_000 }, async () => {
  const b = browser();
  await b.is('nobody');
  const color = b.worn.looks?.dye?.d;
  assert.ok(FREE_COLORS.some((c) => c.id === color));
  assert.equal(b.asked, 0);
  await b.is('nobody'); // the next visit
  assert.equal(b.worn.looks?.dye?.d, color);
  assert.deepEqual(await seenAs(b), { dye: { d: color } });
  assert.deepEqual(await seenAs(b), { dye: { d: color } }); // and in the match after it

  await b.call('/auth/guest', {});
  await b.is('guest');
  assert.equal(b.worn.looks?.dye?.d, color);
  assert.equal((await b.call('/inventory')).equipped.dye, `def:${color}`);

  const signedUp = browser();
  await signedUp.is('nobody');
  const mine = signedUp.worn.looks?.dye?.d;
  await signedUp.call('/auth/register', { username: 'Rook_9', password: 'a long one' });
  await signedUp.is('new');
  assert.equal(signedUp.worn.looks?.dye?.d, mine);
});

test('every one of the ten can be given; only what is free is kept', () => {
  assert.deepEqual(FREE_COLORS.map((_, i) => wornByNobody({}, () => i / 10).looks?.dye?.d), FREE_COLORS.map((c) => c.id));
  const kept = wornByNobody({ looks: { hat: { d: 'hat.viking' }, body: { d: 'body.dart' }, dye: { d: 'dye.gold' } }, equippedUids: { hat: 'it_1' } }, () => 0);
  assert.deepEqual(kept, { looks: { body: { d: 'body.dart' }, dye: { d: 'skin.blaze' } }, equippedUids: { body: 'def:body.dart', dye: 'def:skin.blaze' }, finishItem: null });
});

test('no answer changes nothing, and what was put on meanwhile stays', async () => {
  const worn: Worn = { looks: { hat: { d: 'hat.viking' } }, equippedUids: { hat: 'it_1' } };
  const deaf = { inventory: async () => ({ ok: false, status: 0 }), equip: async () => ({ ok: false, status: 0 }) } as Ask;
  assert.equal(await wornBy('unknown', null, () => worn, deaf, 1), null);
  assert.equal(await wornBy('account', null, () => worn, deaf, 1), null);
  let now: Worn = {};
  const late = { ...deaf, inventory: async () => { now = worn; return { ok: true, items: [], equipped: {}, looks: {} }; } } as unknown as Ask;
  assert.equal(await wornBy('guest', 'guest', () => now, late, 1), null);
});
