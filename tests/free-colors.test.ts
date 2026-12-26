// The ten colors everybody may pick: free, never an item, worn by guests and by
// people who are signed out, and seen by everybody in the match.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, createRoom, ORIGIN, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('free-colors');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const econ = await import('../server/economy');
const { claimGuest, createGuest } = await import('../server/guests');
const { FREE_COLORS } = await import('../src/game/free-colors');
const { SKIN_PALETTE, skinColorFor } = await import('../src/game/character/skin');
const { dyeById, DYES } = await import('../src/game/dyes');
const { casePoolFor, itemDef } = await import('../src/game/items/catalog');
const { ITEM_SLOTS } = await import('../src/game/items/types');
const { decodeReplay, encodeReplay } = await import('../src/game/replay-codec');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

test('they are the colors names get, no more and no less', () => {
  assert.deepEqual(FREE_COLORS.map((c) => [c.id, c.name, c.hex]), [
    ['skin.blaze', 'Blaze', '#ff6b4e'], ['skin.amber', 'Amber', '#ffb21e'], ['skin.lime', 'Lime', '#99df2c'], ['skin.jade', 'Jade', '#1fd6a0'],
    ['skin.sky', 'Sky', '#27b8ff'], ['skin.cobalt', 'Cobalt', '#8791ff'], ['skin.violet', 'Violet', '#c976ff'], ['skin.magenta', 'Magenta', '#ff5fa5'],
    ['skin.volt', 'Volt', '#e7cb34'], ['skin.crimson', 'Crimson', '#ff6873'],
  ]);
  assert.deepEqual(FREE_COLORS.map((c) => c.hex), [...SKIN_PALETTE]);
  assert.ok(FREE_COLORS.some((c) => c.hex === skinColorFor('Moss')));
  // Plain paint: no finish, pattern or second color that could read differently.
  for (const c of FREE_COLORS) assert.deepEqual(dyeById(c.id), { id: c.id, name: c.name, blurb: '', tier: 'common', pattern: 'solid', a: c.hex });
  assert.equal(dyeById('dye.none'), null);
  assert.ok(!DYES.some((d) => d.id.startsWith('skin.')));
});

test('everybody has them, nobody can own, sell or be given one', async () => {
  await account('nova', 'NovaReg');
  for (const { id } of FREE_COLORS) {
    const def = itemDef(id)!;
    assert.ok(econ.entitlementsFor('').has(id) && econ.entitlementsFor('nova').has(id), id);
    assert.ok(!def.tradable && !def.inCases && econ.buyPriceOf(def) === null, id);
    assert.ok(!casePoolFor(ITEM_SLOTS).includes(def), id);
    assert.equal(econ.buyItem('nova', id).ok, false);
    assert.deepEqual(econ.prepareAdminItem({ def: id }), { ok: false, error: 'not_an_item' });
    assert.ok(econ.equipSlot('nova', 'dye', `def:${id}`).ok, id);
    assert.deepEqual(econ.looksFor('nova').dye, { d: id });
  }
  assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_items WHERE def LIKE 'skin.%'").pluck().get(), 0);
  assert.deepEqual(econ.equipSlot('nova', 'hat', 'def:skin.sky'), { ok: false, error: 'slot_mismatch' });
  assert.deepEqual(econ.equipSlot('nova', 'dye', 'def:dye.gold'), { ok: false, error: 'not_owned' }); // the sold ones stay sold
  assert.ok(econ.equipSlot('nova', 'dye', null).ok);
  assert.equal(econ.looksFor('nova').dye, undefined); // the color of the name again
});

test('guests and signed-out players wear one, and the others in the match see it', { timeout: 20_000 }, async () => {
  const res = await fetch(`${server.http}/api/auth/guest`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{"username":"Moss"}' });
  const cookie = res.headers.getSetCookie()[0].split(';')[0];
  const equip = async (uid: string | null) => (await fetch(`${server.http}/api/inventory/equip`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ slot: 'dye', uid }) })).json();
  assert.deepEqual((await equip('def:skin.jade')).looks, { dye: { d: 'skin.jade' } });

  const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
  const viewer = await rawClient(server);
  viewer.send({ type: 'join', roomId });
  await viewer.wait('joined');
  const guest = await rawClient(server, cookie.slice('igsession='.length));
  guest.send({ type: 'join', roomId });
  const out = await rawClient(server);
  out.send({ type: 'loadout', uids: ['def:skin.violet', 'def:dye.gold', 'def:body.dart'] });
  out.send({ type: 'join', roomId });
  const looks = (id: string) => viewer.last('meta')?.players.find((p: any) => p.id === id)?.looks;
  await until('the guest in jade', () => looks(guest.id)?.dye?.d === 'skin.jade');
  await until('the other in violet', () => looks(out.id)?.dye?.d === 'skin.violet');
  assert.deepEqual(looks(out.id), { body: { d: 'body.dart' }, dye: { d: 'skin.violet' } });
  out.send({ type: 'loadout', uids: [] });
  await until('back to the color of the name', () => looks(out.id) && !looks(out.id).dye);
  for (const c of [viewer, guest, out]) c.ws.close();
});

test('a guest without a name has one color everywhere, until they pick or sign up', { timeout: 20_000 }, async () => {
  const visit = async (body: object) => {
    const res = await fetch(`${server.http}/api/auth/guest`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const cookie = res.headers.getSetCookie()[0].split(';')[0];
    const token = cookie.slice('igsession='.length);
    return { token, id: db.ownerFromSession(token).id, inventory: async () => (await fetch(`${server.http}/api/inventory`, { headers: { Cookie: cookie } })).json() };
  };
  const guest = await visit({});
  const { looks, equipped } = await guest.inventory();
  const dye = looks.dye.d as string;
  assert.ok(FREE_COLORS.some((c) => c.id === dye));
  assert.equal(equipped.dye, undefined); // nothing picked, and nothing saved
  // Two matches, a different "Guest N" in each.
  const names = new Set<string>();
  for (const before of [0, 2]) {
    const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
    const others = await Promise.all(Array.from({ length: before }, () => rawClient(server)));
    for (const o of others) { o.send({ type: 'join', roomId }); await o.wait('joined'); }
    const me = await rawClient(server, guest.token);
    me.send({ type: 'loadout', uids: [] });
    me.send({ type: 'join', roomId });
    const mine = await until('me in the roster', () => me.last('meta')?.players.find((p: any) => p.id === me.id && p.looks?.dye));
    assert.equal(mine.looks.dye.d, dye);
    names.add(mine.name);
    for (const c of [me, ...others]) c.ws.close();
  }
  assert.equal(names.size, 2);
  assert.deepEqual(econ.resolveTokens(guest.id, ['def:dye.none', 'def:body.dart']).looks, { body: { d: 'body.dart' }, dye: { d: dye } });
  // Their own pick wins. With a name of their own, the name decides as for everybody.
  const pick = FREE_COLORS.find((c) => c.id !== dye)!.id;
  assert.ok(econ.equipSlot(guest.id, 'dye', `def:${pick}`).ok);
  assert.equal(econ.looksFor(guest.id).dye?.d, pick);
  assert.ok(econ.equipSlot(guest.id, 'dye', null).ok);
  assert.equal(econ.looksFor(guest.id).dye?.d, dye);
  assert.equal((await visit({ username: 'Tern' }).then((g) => g.inventory())).looks.dye, undefined);
  assert.equal(claimGuest(guest.id, { username: 'RookReg', pwHash: 'x', pwSalt: 'x', email: null }), 'ok');
  assert.equal(econ.looksFor(guest.id).dye, undefined);
  // All ten turn up.
  assert.equal(new Set(Array.from({ length: 200 }, () => econ.looksFor(createGuest('')).dye?.d)).size, FREE_COLORS.length);
});

test('a recorded match keeps it', () => {
  const profiles = [{ id: 'a', name: 'Moss', kind: 'local' as const, hat: 'hat.none', unusual: 'unusual.none', nameColor: 'name.default', team: null, looks: { dye: { d: 'skin.volt' } } }];
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, visible: true };
  const raw = encodeReplay({ version: 3, hz: 20, mapId: 'causeway', durationMs: 50, localId: 'a', won: false, frames: [{ t: 0, poses: { a: pose } }], kills: [], shots: [], taunts: [], profiles } as never);
  assert.equal(decodeReplay(raw).profiles[0].looks?.dye?.d, 'skin.volt');
});
