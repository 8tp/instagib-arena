// The voice packs a player can pick (Settings → Audio). Free for everyone.
// What each says: ../announcer-lines.ts. Who voices them: docs/audio.md.

export const ANNOUNCER_PACKS = [
  { id: 'arena', name: 'Arena' },
  { id: 'anime', name: 'Anime' },
  { id: 'guy', name: 'Guy' },
  { id: 'girl', name: 'Girl' },
  { id: 'robot', name: 'Robot' },
  { id: 'pirate', name: 'Pirate' },
  { id: 'referee', name: 'Referee' },
  { id: 'villain', name: 'Villain' },
] as const;

export type AnnouncerPackId = (typeof ANNOUNCER_PACKS)[number]['id'];
export const DEFAULT_ANNOUNCER_PACK: AnnouncerPackId = 'arena';

// Packs that no longer exist, as saved in players' settings and share codes.
const RETIRED: Record<string, AnnouncerPackId> = { legacy: 'arena', kuon: 'anime' };

/** Any saved or pasted value → a pack that exists. */
export function announcerPackId(saved: unknown): AnnouncerPackId {
  if (typeof saved !== 'string') return DEFAULT_ANNOUNCER_PACK;
  const hit = ANNOUNCER_PACKS.find((p) => p.id === saved);
  return hit?.id ?? (Object.hasOwn(RETIRED, saved) ? RETIRED[saved] : DEFAULT_ANNOUNCER_PACK);
}
