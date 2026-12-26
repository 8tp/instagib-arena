// Watching a match: whose eyes you see through, the clock, the kills, and at the
// bottom everybody you can change to.
import { memo, useMemo } from 'react';
import type { Settings } from '../../app-types';
import { useHudSlice } from '../../hud-store';
import { Slab, Sym } from '../../kit';
import { calmly } from '../../juice/level';
import { decodeCrosshair } from '../../settings/codec';
import { Crosshair } from '../Crosshair';
import { HudNote } from '../match/Hud';
import { saidNote } from './hud-state';
import { Clock, Hill, Kills } from './MatchHud';

export const WatchHud = memo(function WatchHud({ settings, scores, onPrev, onNext, onPick, onScores, onSettings, onLeave }: {
  settings: Settings;
  scores: boolean; // the board is open
  onPrev: () => void;
  onNext: () => void;
  onPick: (index: number) => void;
  onScores: () => void;
  onSettings: () => void;
  onLeave: () => void;
}) {
  const w = useHudSlice((s) => s.spectator);
  const said = useHudSlice(saidNote);
  const away = useHudSlice((s) => s.netStatus !== 'open' && s.netStatus !== 'off');
  const code = w?.crosshairCode ?? '';
  const crosshair = useMemo(() => decodeCrosshair(code) ?? settings.crosshair, [code, settings.crosshair]);
  const none = !w || w.count === 0;
  return (
    <div className='k is-match o-root'>
      <div className='o-hud'>
        <i className='o-shade is-right' />
        <Clock />
        <Hill />
        <Kills calm={calmly(settings.reducedEffects)} />
        <div className='o-notes'>
          {away && <HudNote>Reconnecting</HudNote>}
          <div className='o-note is-watched' role='status'><Sym name='eye' />{w?.watchingId ? w.watchingName : 'Nobody is playing'}</div>
          {said && <HudNote>{said}</HudNote>}
        </div>
        {w?.watchingId && <div className='o-aim'><Crosshair cfg={crosshair} /></div>}
      </div>
      <nav className='o-watch' aria-label='Watching'>
        <Slab small mid sym='back' aria-label='Previous' disabled={none} onClick={onPrev} />
        {w?.players.map((p, i) => <Slab key={p.id} small tone={p.id === w.watchingId ? 'paper' : 'plum'} aria-pressed={p.id === w.watchingId} onClick={() => onPick(i)}>{p.name}</Slab>)}
        <Slab small mid sym='next' aria-label='Next' disabled={none} onClick={onNext} />
        <i />
        <Slab small sym='bars' aria-pressed={scores} tone={scores ? 'paper' : 'plum'} onClick={onScores}>Scores</Slab>
        <Slab small sym='settings' onClick={onSettings}>Settings</Slab>
        <Slab small sym='leave' sound='back' data-pad='out' onClick={onLeave}>Leave</Slab>
      </nav>
    </div>
  );
});
