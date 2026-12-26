import { useEffect, useMemo, useState } from 'react';
import { econ, type CardSheet } from '../../../economy/api';
import { achievementById, FEAT_CATS, fmtStat, type AchievementsResp } from '../../../game/achievements';
import { bestAccuracy, statName, type CardNumbers } from '../../../game/card-stats';
import { SET_CASES } from '../../../game/challenges';
import { itemDef } from '../../../game/items/catalog';
import { claimChallengeReward } from '../../../menu/menu-hooks';
import { careerRoad, resetTime, xpFraction, type ChallengeView } from '../../../menu/road-data';
import { Medal } from '../../../ui/card/medal';
import { PlayerCard } from '../../../ui/player-card';
import type { SymbolName } from '../../../kit';
import { lookColor } from '../../look';
import { Progress, wearNext, type Feat, type Goal, type GoalSet, type LevelStep, type ProgressTab, type Reward, type Stat } from '../../Progress';
import { timeLeft } from '../../words';
import { FlatArt, isFlat } from '../ItemArt';
import type { PageProps } from '../Menu';

const SYMS: Record<string, SymbolName> = { kills: 'cross', headshots: 'target', wins: 'crown', podium: 'crown', games: 'play', streak: 'flame', accuracy: 'eye', boost: 'bolt', frag: 'cross', frags10: 'cross', match: 'play' };
const nf = new Intl.NumberFormat('en');
const SAID: Record<string, string> = { ACCURACY: 'Best accuracy', GAMES: 'Matches' }; // on the card, and here
const goal = (c: ChallengeView): Goal => ({ id: c.id, name: c.title, sym: SYMS[c.metric ?? ''] ?? 'target', have: Math.min(c.goal, c.progress), of: c.goal, coins: c.rewardCredits, xp: c.rewardXp, ready: c.complete && !c.claimed });

function statsOf(n: CardNumbers, playedMs?: number): Stat[] {
  return [
    { name: 'Kills', value: nf.format(n.kills) },
    { name: 'Wins', value: nf.format(n.wins), more: n.games ? `${Math.round((n.wins / n.games) * 100)}%` : undefined },
    ...(Math.round(n.accuracy ?? 0) > 0 ? [{ name: 'Best accuracy', value: bestAccuracy(n.accuracy) }] : []),
    { name: 'Headshots', value: nf.format(n.headshots) },
    { name: 'K/D', value: (n.kills / Math.max(1, n.deaths)).toFixed(2) },
    { name: 'Best streak', value: nf.format(n.streak) },
    { name: 'Matches', value: nf.format(n.games) },
    ...(playedMs ? [{ name: 'Played', value: nf.format(Math.round(playedMs / 3_600_000)), unit: 'h' }] : []),
    ...(n.speed ? [{ name: 'Top speed', value: n.speed.toFixed(1), unit: 'm/s' }] : []),
    ...(n.metres ? [{ name: 'Distance', value: (n.metres / 1000).toFixed(1), unit: 'km' }] : []),
    ...(n.far ? [{ name: 'Long shots', value: nf.format(n.far) }] : []),
  ];
}

export default function ProgressPage({ name, you, me, what, onSpot, onBack }: PageProps) {
  const [tab, setTab] = useState<ProgressTab>((what as ProgressTab | undefined) ?? 'level');
  const [feats, setFeats] = useState<AchievementsResp | null>(null);
  const [sheet, setSheet] = useState<CardSheet | null>(null);
  const [now] = useState(() => Date.now());
  const { profile, goals, refresh } = me;
  const color = lookColor(you);

  useEffect(() => {
    let here = true;
    void econ.achievements().then((r) => here && r.ok && setFeats(r));
    void econ.card().then((r) => here && r.ok && setSheet(r));
    return () => { here = false; };
  }, []);

  const road = useMemo(() => careerRoad().filter((n) => n.rewards.length).map((n): LevelStep => ({
    level: n.level,
    rewards: n.rewards.map((r): Reward => {
      if (r.type === 'credits') return { type: 'coins', amount: r.amount };
      if (r.type === 'case') return { type: 'case', count: r.count ?? 1 };
      const d = itemDef(r.id);
      if (!d) return { type: 'item', name: r.id };
      return isFlat(d.slot) ? { type: 'item', name: d.name, art: <FlatArt slot={d.slot} id={d.id} name={d.name} you={name} live /> } : { type: 'item', name: d.name, slot: d.slot, look: { d: d.id }, color };
    }),
  })), [name, color]);

  const level = profile?.level ?? 1;
  // On Rewards your robot has the next one on; on Stats it stands on your card.
  const dressed = useMemo(() => (tab === 'level' ? wearNext(you, road, level) : undefined), [tab, you, road, level]);
  useEffect(() => onSpot({ stand: tab === 'stats' ? null : '.p-stand', you: dressed }), [tab, dressed, onSpot]);

  const set = (period: 'daily' | 'weekly'): GoalSet | null => goals && { goals: goals[period].map(goal), left: timeLeft(resetTime(period, goals, now) - now), cases: SET_CASES[period] };
  const steps: GoalSet | null = goals?.steps?.length ? {
    goals: goals.steps.map((s) => ({ id: s.id, name: s.label, sym: SYMS[s.id] ?? 'target', have: s.progress, of: s.goal, coins: 0, xp: s.xp })), left: '', cases: 0,
  } : null;

  const list = useMemo(() => (feats?.list ?? []).flatMap((f): Feat[] => {
    const a = achievementById(f.id);
    if (!a) return [];
    return [{
      id: a.id, name: a.name, how: a.how, group: FEAT_CATS.find((c) => c.id === a.cat)?.label ?? '', have: Math.min(f.have, a.goal), of: a.goal, got: !!f.at,
      medal: <Medal feat={a} off={!f.at} />, show: (n) => fmtStat(a, n),
    }];
  }), [feats]);

  const own = profile?.stats;
  // What your card already says isn't said again beside it.
  const said = new Set(sheet?.card?.stats.map((s) => SAID[s.label] ?? statName(s.label)));
  const all = sheet ? statsOf(sheet.numbers) : own ? statsOf({ kills: own.totalKills, deaths: own.totalDeaths, wins: own.totalWins, games: own.totalGames, streak: own.bestKillStreak, headshots: own.headshots, accuracy: own.bestAccuracy, rating: null }) : [];
  const stats = all.filter((s) => !said.has(s.name));

  return (
    <Progress tab={tab} onTab={setTab} level={level} at={xpFraction(profile)} xp={profile?.xpIntoLevel ?? 0} of={profile?.xpForNext ?? 0}
      road={road} steps={steps} daily={set('daily')} weekly={set('weekly')} feats={list} hidden={feats?.hiddenLeft ?? 0} stats={stats}
      card={sheet?.card && <PlayerCard card={sheet.card} />} state={profile ? 'ready' : 'loading'}
      onCollectGoal={(id) => { void claimChallengeReward(id).then((ok) => ok && refresh()); }} onBack={onBack} onRetry={refresh} />
  );
}
