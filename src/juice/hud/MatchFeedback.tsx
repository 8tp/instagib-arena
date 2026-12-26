// The whole in-match feedback as one element for the HUD. It re-renders only
// when a value changes and then moves nothing itself: MatchJuice does.
import { memo, useLayoutEffect, useRef } from 'react';
import { MatchJuice, type BadgePlace, type JuiceMode, type KillBeat, type MatchState } from './match-juice';
import '../../screens/event.css';
import './match.css';

export type MatchFeedbackProps = {
  // The last kill, with an id that changes for each one.
  kill?: (KillBeat & { id: number }) | null;
  state: MatchState | null; // null: training, spectating (nothing top left)
  badges: BadgePlace; // the "Kill badge" setting
  mode: JuiceMode; // calm: "Reduce effects" or reduced motion; low: low graphics
  // For the game itself: `j.kill(beat)` the moment the message arrives. The HUD
  // gets its state 20 times a second and only the last kill, so two with one
  // rail need this way in. `kill` above is for pages without a game.
  onReady?: (j: MatchJuice | null) => void;
};

export const MatchFeedback = memo(function MatchFeedback({ kill, state, badges, mode, onReady }: MatchFeedbackProps) {
  const host = useRef<HTMLDivElement>(null);
  const juice = useRef<MatchJuice | null>(null);
  const seen = useRef(kill?.id ?? 0);
  const ready = useRef(onReady);
  const at = useRef(badges);

  useLayoutEffect(() => {
    const j = new MatchJuice(host.current!, at.current, mode);
    juice.current = j;
    const tell = ready.current;
    tell?.(j);
    return () => {
      tell?.(null);
      j.dispose();
      juice.current = null;
    };
  }, [mode]);

  useLayoutEffect(() => {
    at.current = badges;
    juice.current?.setPlace(badges);
  }, [badges]);
  useLayoutEffect(() => {
    const j = juice.current;
    if (!j) return;
    if (state) j.unit.set(state);
    j.unit.root.style.display = state ? '' : 'none';
  }, [state, mode]);
  useLayoutEffect(() => {
    if (!kill || kill.id === seen.current) return;
    seen.current = kill.id;
    juice.current?.kill(kill);
  }, [kill]);

  return <div ref={host} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />;
});
