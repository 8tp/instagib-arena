import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Settings } from '../app-types';
import { Cap } from '../kit';
import '../screens/match/theme.css';
import { keyName } from '../screens/keys';
import { Loading } from '../screens/Loading';
import type { ModeId } from '../screens/match/modes';

// When the loading screen shows and goes; how it looks is src/screens/Loading.tsx.
// The bar counts REAL load steps, from the engine and the server. When `complete`
// it holds for the rest of `minMs`, fades out, then calls onGone.

export type LoadStep = { id: string; label: string; done: boolean };

const tipsFor = (k: Settings['keybinds']): readonly ReactNode[] => [
  'One hit kills. Never stand still.',
  <><Cap plain pad='boost'>{keyName(k.boost)}</Cap> near a wall or the floor throws you off it</>,
  <><Cap plain pad='dash'>{keyName(k.dash)}</Cap> jumps you aside, out of their aim</>,
  `Jump against a wall in the air to go higher`,
  'Every gun needs 1.2 seconds after a shot. Count theirs.',
  <><Cap plain pad='jump'>{keyName(k.jump)}</Cap> again in the air to change direction</>,
  'It is easier to hit from above',
  <>Hold <Cap plain pad='scores'>{keyName(k.scoreboard)}</Cap> for the scores</>,
];

const FADE_MS = 420;

export const LoadingScreen = memo(function LoadingScreen({
  picture,
  mode,
  goal,
  title,
  steps,
  complete,
  minMs = 900,
  holdMs = 0,
  shotWaitMs = 600,
  onOpen,
  onGone,
  keys,
  row,
}: {
  picture: string | null; // the map's
  mode?: ModeId; // left out: not known yet
  goal?: number | null;
  title: string; // the map's name
  steps: LoadStep[];
  complete: boolean;
  minMs?: number; // never flash: stay at least this long after first paint
  holdMs?: number; // extra hold after complete (interstitials)
  shotWaitMs?: number; // max extra wait for the picture to land
  onOpen?: () => void; // it begins to fade: what is behind it can be seen
  onGone: () => void;
  keys?: Settings['keybinds']; // for the tips; left out: no tip
  row?: ReactNode; // in place of the tip
}) {
  const [leaving, setLeaving] = useState(false);
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  // The minimum hold counts from the first frame the player actually SAW,
  // not from mount: the match boot (arena build, lightmap bake, shader
  // compile) blocks the main thread right after mount, and timing from mount
  // let a fast offline start spend its whole minimum frozen and then vanish.
  const [shownAt, setShownAt] = useState<number | null>(null);
  useEffect(() => {
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setShownAt(performance.now()));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, []);

  // Give the levelshot a short window to land so the screen reads as a
  // levelshot, never longer than shotWaitMs past the minimum.
  const hasShot = picture !== null;
  // Latch completion: an input can flip back (e.g. a disconnect → reconnect
  // inside the fade), which used to cancel onGone and leave the screen opaque.
  const [completed, setCompleted] = useState(false);
  if (complete && !completed) setCompleted(true);
  useEffect(() => {
    if (!completed || shownAt === null) return;
    const now = performance.now();
    const minLeft = Math.max(0, shownAt + minMs - now);
    const shotLeft = hasShot || minMs === 0 ? 0 : Math.max(0, shownAt + minMs + shotWaitMs - now);
    const wait = Math.max(minLeft, shotLeft) + holdMs;
    let gone = 0;
    const t = window.setTimeout(() => {
      setLeaving(true);
      onOpenRef.current?.();
      gone = window.setTimeout(() => onGoneRef.current(), FADE_MS);
    }, wait);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(gone);
    };
  }, [completed, shownAt, minMs, holdMs, hasShot, shotWaitMs]);

  const [tip, setTip] = useState(() => Math.floor(Math.random() * 100));
  const tips = !!keys;
  useEffect(() => {
    if (!tips) return;
    const id = window.setInterval(() => setTip((t) => t + 1), 5200);
    return () => window.clearInterval(id);
  }, [tips]);
  const list = keys ? tipsFor(keys) : [];

  return (
    <div className='k is-match g-over'>
      <Loading map={{ name: title, picture }} mode={mode} goal={goal} at={completed || !steps.length ? 1 : steps.filter((s) => s.done).length / steps.length} tip={row ?? (list.length ? <p className='g-tip' key={tip}>{list[tip % list.length]}</p> : undefined)} going={leaving} />
    </div>
  );
});
