// Player cards, put together by the server: the look from what the account has
// equipped, the numbers from its own tables, the pins from what it has earned.
// The client picks; it never gets to state a value. Guests keep the plain card
// instagib-game.ts makes for them.
import { titleById } from '../src/game/cosmetics';
import { CARD_STATS, cleanStatKeys, DEFAULT_CARD_STATS, statsFrom, type CardNumbers } from '../src/game/card-stats';
import type { Loadout } from '../src/game/items/types';
import { PLACEMENT_GAMES } from '../src/game/ranked';
import type { CardPayload } from '../src/game/types';
import { achievementsOf, careerNumbers, cleanPins } from './achievements';
import { q, resolveEquipped } from './economy';
import { rankedTitle } from './ranked-title';
import { sqlite } from './sqlite';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_cards (
  player_id  TEXT PRIMARY KEY,
  data       TEXT NOT NULL, -- { stats: string[], pins: string[] }
  updated_at INTEGER NOT NULL
);`);

export type CardPrefs = { stats: string[]; pins: string[] };
type Stored = Partial<CardPrefs>;
function stored(playerId: string): Stored | null {
  const r = q(`SELECT data FROM instagib_cards WHERE player_id = ?`).get(playerId) as { data: string } | undefined;
  if (!r) return null;
  try {
    return JSON.parse(r.data) as Stored;
  } catch {
    return null;
  }
}
export function cardPrefs(playerId: string): CardPrefs {
  const s = stored(playerId);
  return { stats: cleanStatKeys(s?.stats) ?? [...DEFAULT_CARD_STATS], pins: cleanPins(playerId, s?.pins) };
}
export const cardSaved = (playerId: string): boolean => !!stored(playerId);
export function setCardPrefs(playerId: string, raw: Record<string, unknown>, now = Date.now()): CardPrefs {
  return sqlite.transaction((): CardPrefs => {
    const cur = cardPrefs(playerId);
    const next: CardPrefs = {
      stats: cleanStatKeys(raw.stats) ?? cur.stats,
      pins: Array.isArray(raw.pins) ? cleanPins(playerId, raw.pins) : cur.pins,
    };
    q(`INSERT INTO instagib_cards (player_id, data, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(playerId, JSON.stringify(next), now);
    return next;
  })();
}

export function cardNumbers(playerId: string): CardNumbers {
  const r = q(
    `SELECT total_kills AS kills, total_deaths AS deaths, total_wins AS wins, total_games AS games,
            best_kill_streak AS streak, headshots, best_accuracy AS accuracy,
            (SELECT rating FROM instagib_ranked WHERE player_id = s.player_id AND games >= ${PLACEMENT_GAMES}) AS rating,
            (SELECT games FROM instagib_ranked WHERE player_id = s.player_id AND games BETWEEN 1 AND ${PLACEMENT_GAMES - 1}) AS placing
       FROM instagib_stats s WHERE player_id = ?`,
  ).get(playerId) as CardNumbers | undefined;
  return { ...(r ?? { kills: 0, deaths: 0, wins: 0, games: 0, streak: 0, headshots: 0, accuracy: 0, rating: null }), ...careerNumbers(playerId) };
}

// The flair text shown under a player's name / on their killcard for their
// equipped title. Static titles use their manifest text; the live 'ranked' title
// resolves to the player's CURRENT standing — top-10 → "#N", otherwise their tier
// name, how far they are in placement, and '' if they've never played ranked. Resolved server-side so the badge
// is authoritative (a client can't fake "#1") and stays live as ratings move.
export function titleTextFor(playerId: string, titleId: string): string {
  const t = titleById(titleId);
  if (t.dynamic === 'ranked') return playerId ? rankedTitle(playerId) : '';
  return t.text;
}

// The parts of the card that come from equipment. Only non-defaults are sent.
export function dressCard<T extends CardPayload>(card: T, looks: Loadout): T {
  const c = { ...card };
  const put = (k: 'border' | 'fx' | 'emblem' | 'font' | 'nameColor', v: string | undefined) => {
    if (v) c[k] = v;
    else delete c[k];
  };
  put('border', looks.cardBorder?.d);
  put('fx', looks.cardFx?.d);
  put('emblem', looks.emblem?.d);
  put('font', looks.nameFont?.d);
  put('nameColor', looks.nameColor?.d);
  return c;
}

export type CardOwner = { name: string; level: number; title: string; admin: boolean; verified: boolean };

// `picked` = the stat labels an older client asks for; used only until the
// account has saved a choice of its own.
export function cardFor(playerId: string, who: CardOwner, looks: Loadout, picked?: unknown): CardPayload {
  let prefs = cardPrefs(playerId);
  if (!stored(playerId) && Array.isArray(picked)) {
    const keys = picked.flatMap((s) => CARD_STATS.find((d) => d.label === (s as { label?: unknown } | null)?.label)?.key ?? []);
    if (keys.length) prefs = { ...prefs, stats: keys.slice(0, 3) };
  }
  const card: CardPayload = {
    name: who.name.slice(0, 24),
    level: who.level,
    style: looks.card?.d ?? 'card.slate',
    stats: statsFrom(prefs.stats, cardNumbers(playerId)),
    title: who.title,
    verified: who.verified,
    admin: who.admin,
  };
  if (prefs.pins.length) card.pins = prefs.pins;
  return dressCard(card, looks);
}

// Someone's card by account name (the hover card, the profile).
export function publicCard(playerId: string, who: Omit<CardOwner, 'title'>): CardPayload {
  const looks = resolveEquipped(playerId).looks;
  return cardFor(playerId, { ...who, title: titleTextFor(playerId, looks.title?.d ?? 'title.none') }, looks);
}

export const achievementsPage = (playerId: string, hall: boolean) => achievementsOf(playerId, playerId ? cardPrefs(playerId).pins : [], hall);
