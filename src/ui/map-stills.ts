// Shipped pictures of the arenas: src/assets/maps/<id>.webp (1280 × 720) for a
// loading screen or a still menu, <id>.card.webp (480 × 270) for map cards.
// Remake them after changing how a map looks: open /play?stills on the dev
// server (see menu/make-stills.ts).

const files = import.meta.glob<string>('../assets/maps/*.webp', { eager: true, query: '?url', import: 'default' });

export function mapStill(id: string, size: 'full' | 'card' = 'full'): string | null {
  return files[`../assets/maps/${id}${size === 'card' ? '.card' : ''}.webp`] ?? null;
}
