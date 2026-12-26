// Economy: what comes in and goes out, what cases give, what things cost, who has most,
// and sales that look odd.
import { useEffect } from 'react';
import { itemDef } from '../game/items/catalog';
import { CASES, TIERS, TIER_META, type Tier } from '../game/items/types';
import { plainRobot } from '../screens/live/you';
import { Bit } from '../screens/live/Ware';
import type { Part } from '../screens/locker-data';
import { Casino } from './Casino';
import { LineChart } from './charts';
import type { Day, Days, Economy as Now, OddSale, Pace, Price, Totals } from './desk';
import { useKept } from './desk-core';
import { compact, fmt } from './format';
import { drawItems } from './item-pictures-late';
import { share } from './numbers';
import { Box, Csv, dayName, Nothing, Who, Wrong } from './parts';
import { DaysPage, fair, Figure, GroupBox, Groups, Sheet, type Group, type Many } from './several';
import { ago, at } from './when';

const n = (t: Totals, key: string): number => t[key] ?? 0;
const sum = (t: Totals, start: string): number => Object.entries(t).reduce((all, [k, v]) => (k.startsWith(start) ? all + v : all), 0);
const coins = (x: number): string => compact(x);
const signed = (x: number): string => `${x > 0 ? '+' : x < 0 ? '−' : ''}${compact(Math.abs(x))}`;

const FIGURES: Many[] = [
  { word: 'Coins in, a day', how: 'New coins: matches, levels, spare items turned in, codes, gifts, the weekly challenge.', daily: true, of: (t) => sum(t, 'in.') },
  { word: 'Coins out, a day', how: 'Gone for good: cases, case battles, items from the shop, what the market keeps of a sale and the games hall of the bets.', daily: true, of: (t) => sum(t, 'out.') },
  { word: 'Left over, a day', how: 'In minus out. Far above nothing for a long time, and coins are worth less and less.', daily: true, show: signed, of: (t) => sum(t, 'in.') - sum(t, 'out.') },
  { word: 'Cases a day', how: 'For coins, free ones too.', daily: true, good: 'up', of: (t) => n(t, 'cases') },
  { word: 'Sold by players, a day', how: 'Things sold on the market, one for each sale.', daily: true, good: 'up', of: (t) => n(t, 'sales') },
];

export function Economy() {
  const now = useKept<Now>('/api/admin/economy', 10 * 60_000);
  const e = now.data;
  return (
    <DaysPage fresh=''>
      {(d, when) => (
        <>
          <div className='d-tiles'>{FIGURES.map((f) => <Figure key={f.word} num={f} d={d} when={when} />)}</div>
          <Flow d={d} />
          <div className='d-three'>
            <GroupBox title='Where coins come from' name='coins-in' list={flows(d, 'in', IN)} show={coins} why='Coins a day. The number behind it is the days before.' empty='Coins people get show up here.' />
            <GroupBox title='Where they go' name='coins-out' list={flows(d, 'out', OUT)} show={coins} why='Coins a day. The number behind it is the days before.' empty='Coins people spend show up here.' />
            <GroupBox title='Cases' name='cases' list={cases(d)} why={`Which cases are opened. ${share(n(d.now.sum, 'cases.repeat') / Math.max(1, n(d.now.sum, 'cases')))} gave something they had already.`} empty='Every kind of case somebody opens shows up here.' />
          </div>
          {!e && now.wrong && <Wrong says={now.wrong} again={() => void now.reload()} />}
          {e && <Held e={e} />}
          <Hours />
        </>
      )}
    </DaysPage>
  );
}

// ── In and out ───────────────────────────────────────────────────────────────
const IN: [string, string, string?][] = [['matches', 'Matches', 'With the bonus for the first win, goals and new levels.'], ['salvage', 'Spare items'], ['weekly', 'Weekly challenge'], ['codes', 'Codes'], ['gifts', 'Gifts from us'], ['staff', 'Given by staff']];
const OUT: [string, string, string?][] = [['cases', 'Cases'], ['battles', 'Case battles'], ['items', 'Shop items'], ['tax', 'Market fee', 'What the market keeps of every sale.'], ['fees', 'Listing fee', 'What it costs to offer something on the market.'], ['casino', 'Games hall', 'Bets, less everything paid out.']];
const flows = (d: Days, side: 'in' | 'out', words: [string, string, string?][]): Group[] => words
  .map(([id, w, how]) => ({ id, word: w, how, n: n(d.now.sum, `${side}.${id}`) / Math.max(1, d.now.known), was: fair(d) ? n(d.before.sum, `${side}.${id}`) / d.before.known : null }))
  .filter((g) => g.n > 0 || (g.was ?? 0) > 0).sort((a, b) => b.n - a.n);
const cases = (d: Days): Group[] => CASES.map(({ id, name }) => ({ id, word: name, n: n(d.now.sum, `cases.${id}`), was: fair(d) ? n(d.before.sum, `cases.${id}`) : null })).sort((a, b) => b.n - a.n);
function Flow({ d }: { d: Days }) {
  const days = d.days.slice(d.back);
  if (!d.now.known) return <Box title='Coins in and out, day by day'><Nothing title='No day is over yet'>Tomorrow the first point stands here: how many coins people got, and how many they spent.</Nothing></Box>;
  const line = (side: string) => days.map((x: Day) => x.totals && sum(x.totals, side));
  return (
    <Box className='is-chart' title='Coins in and out, day by day' why='New coins against coins that are gone for good. Sales between players change hands and count in neither.'
      right={<><span className='d-key'><i className='is-now' />In<i className='is-out' />Out</span><Csv name='coins' rows={() => [['day', 'in', 'out'], ...days.map((x) => [new Date(x.day * 86_400_000).toISOString().slice(0, 10), x.totals && sum(x.totals, 'in.'), x.totals && sum(x.totals, 'out.')])]} /></>}>
      <LineChart height='fill' area={false} labels={days.map((x) => String(x.day))} xLabel={(s) => dayName(Number(s))}
        series={[{ key: 'in', label: 'In', color: '#ffc71f', points: line('in.') }, { key: 'out', label: 'Out', color: '#3987e5', points: line('out.') }]} />
    </Box>
  );
}

// ── Right now ────────────────────────────────────────────────────────────────
const inTier = (def: string, name = itemDef(def)?.name ?? def) => <span className='d-item' style={{ color: TIER_META[itemDef(def)?.tier ?? 'common'].color }}>{name}</span>;
function Held({ e }: { e: Now }) {
  const top = e.held.top.length > 0;
  useEffect(() => { if (top) void drawItems(); }, [top]);
  const you = plainRobot('staff');
  const tiers: Group[] = [...TIERS].reverse().map((t: Tier) => ({ id: t, word: TIER_META[t].label, n: e.held.tiers[t] ?? 0, more: fmt(e.held.tiers[t] ?? 0), color: TIER_META[t].color })).filter((g) => g.n > 0);
  return (
    <>
      <div className='d-two'>
        <Sheet<Now['richest'][number]> title='Who has most' why='Coins right now, the ten with the most.' name='richest' first='coins' rows={e.richest} keyOf={(r) => r.id} empty='The ten with the most coins show up here.'
          cols={[
            { id: 'name', word: 'Player', raw: (r) => r.name, of: (r) => <Who id={r.id} name={r.name} /> },
            { id: 'coins', word: 'Coins', raw: (r) => r.coins, of: (r) => fmt(r.coins) },
            { id: 'part', word: 'Of all coins', raw: (r) => r.coins / Math.max(1, e.coins), of: (r) => share(r.coins / Math.max(1, e.coins)) },
            { id: 'items', word: 'Items', raw: (r) => r.items, of: (r) => fmt(r.items) },
            { id: 'made', word: 'Account made', raw: (r) => r.made, of: (r) => (r.made ? ago(r.made) : '–') },
          ]} />
        <Box title='What everybody has' why='Right now, all accounts together.'>
          <dl className='d-nums is-three'>
            <div><dt>Coins</dt><dd>{compact(e.coins)}</dd></div>
            <div><dt>Items</dt><dd>{compact(e.held.items)}</dd></div>
            <div><dt>Free cases</dt><dd>{compact(e.cases)}</dd></div>
          </dl>
          <Groups list={tiers} empty='' />
          <p className='d-dim'>{fmt(e.holders)} people have coins, {fmt(e.held.listed)} things are up for sale.</p>
        </Box>
      </div>
      {top && (
        <Box title='What most people have' why='Items by how many there are, all accounts together.' right={<Csv name='most-owned' rows={() => [['item', 'how many'], ...e.held.top.map((x) => [itemDef(x.def)?.name ?? x.def, x.n])]} />}>
          <div className='d-things k-x'>
            {e.held.top.map((x) => { const def = itemDef(x.def); return <div key={x.def}><Bit t={{ key: x.def, part: (def?.slot ?? 'hat') as Part, id: x.def, name: def?.name ?? x.def, tier: def?.tier ?? 'common', own: true, on: false }} you={you} name='' /><span className='d-dim'>{fmt(x.n)}</span></div>; })}
          </div>
        </Box>
      )}
      <Sheet<Price> title='Prices on the market' why='What players paid each other in the last 30 days.' name='prices' first='sold' rows={e.prices} keyOf={(r) => r.def} className='is-long' empty='Everything players sell each other gets a row here: how often, for how much, and what it is offered for now.'
        cols={[
          { id: 'item', word: 'Item', raw: (r) => itemDef(r.def)?.name ?? r.def, of: (r) => inTier(r.def) },
          { id: 'sold', word: 'Sold', raw: (r) => r.sold, of: (r) => fmt(r.sold) },
          { id: 'middle', word: 'Usual price', how: 'The one in the middle: half went for less, half for more.', raw: (r) => r.middle, of: (r) => fmt(r.middle) },
          { id: 'low', word: 'Lowest', raw: (r) => r.low, of: (r) => fmt(r.low) },
          { id: 'high', word: 'Highest', raw: (r) => r.high, of: (r) => fmt(r.high) },
          { id: 'offer', word: 'Now from', how: 'The cheapest one offered right now.', raw: (r) => r.offer, of: (r) => (r.offer === null ? '–' : fmt(r.offer)) },
          { id: 'offers', word: 'Offered', raw: (r) => r.offers, of: (r) => (r.offers ? fmt(r.offers) : '–') },
        ]} />
      <Odd list={e.odd} />
      <Casino />
    </>
  );
}
function Odd({ list }: { list: OddSale[] }) {
  return (
    <Box title='Odd sales' why='Sold for five times the usual price or a fifth of it, in the last 30 days. Often a friend’s gift, sometimes one person with two accounts.' right={list.length > 0 && <Csv name='odd-sales' rows={() => [['when', 'item', 'price', 'usual', 'from', 'to'], ...list.map((s) => [new Date(s.at).toISOString(), itemDef(s.def)?.name ?? s.def, s.price, s.usual, s.from.name, s.to.name])]} />}>
      {list.length === 0 && <Nothing title='None'>Something sold for five times the usual price, or a fifth of it, shows up here with who sold it to whom.</Nothing>}
      <ul className='d-rows'>{list.map((s) => <li key={`${s.at} ${s.def} ${s.to.id}`}>{inTier(s.def)}<b className={s.price > s.usual ? 'd-hot' : ''}>{fmt(s.price)}</b><span className='d-dim'>usually {fmt(s.usual)}, from</span><Who id={s.from.id} name={s.from.name} /><span className='d-dim'>to</span><Who id={s.to.id} name={s.to.name} /><span className='d-dim'>{at(s.at)}</span></li>)}</ul>
    </Box>
  );
}

// ── New players, hour by hour ────────────────────────────────────────────────
// Next to what scripts/economy-sim.mts says our numbers should give.
function Hours() {
  const { data } = useKept<Pace>('/api/admin/economy/pace', 10 * 60_000);
  if (!data) return null;
  type Mark = Pace['marks'][number];
  const off = (key: 'opens' | 'repeats' | 'paid') => (r: Mark): boolean => r.players >= 5 && Math.abs(r[key] - r.expected[key]) > r.expected[key] / 3;
  const pair = (r: Mark, real: string, plan: string) => <>{r.players ? real : '–'}<i className='d-was'>{plan}</i></>;
  return (
    <Sheet<Mark> title='New players, hour by hour' name='new-players-by-hour' rows={data.marks} keyOf={(r) => String(r.hours)} empty=''
      why={`Accounts made since ${new Date(data.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, the newest 300. Planned is what our prices and odds should give (scripts/economy-sim.mts). Red: more than a third off it.`} note='Gray = planned'
      cols={[
        { id: 'hours', word: 'Played', raw: (r) => r.hours, of: (r) => `${r.hours} ${r.hours === 1 ? 'hour' : 'hours'}` },
        { id: 'players', word: 'Players', how: 'New players who got this far.', raw: (r) => r.players, of: (r) => fmt(r.players) },
        { id: 'opens', word: 'Cases opened', raw: (r) => r.opens, of: (r) => pair(r, fmt(r.opens), fmt(r.expected.opens)), hot: off('opens') },
        { id: 'repeats', word: 'Had it already', raw: (r) => r.repeats, of: (r) => pair(r, share(r.repeats), share(r.expected.repeats)), hot: off('repeats') },
        { id: 'paid', word: 'Coins an hour', raw: (r) => r.paid, of: (r) => pair(r, fmt(r.paid), fmt(r.expected.paid)), hot: off('paid') },
      ]} />
  );
}
