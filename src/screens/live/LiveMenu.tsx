// Tab and the pause menu over the real match.
import type { Settings } from '../../app-types';
import { useHudSlice } from '../../hud-store';
import { Music } from '../../music/Music';
import { MatchMenu, type PauseMenu } from '../match/MatchMenu';
import { NowLine } from '../NowLine';
import { useMatchNow, type MatchInfo } from './match-now';

// The same page while something keeps you from playing, with a line that says what.
export function LiveStop({ title, pause }: { title: string; pause: PauseMenu }) {
  return (
    <div className='k is-match m-live is-stop' data-paused=''>
      <MatchMenu title={title} pause={pause} />
      <NowLine />
    </div>
  );
}

export function LiveMenu({ settings, info, pause }: { settings: Settings; info: MatchInfo; pause?: PauseMenu }) {
  const match = useMatchNow(info, settings.showPing);
  const plaza = useHudSlice((s) => s.hub !== null);
  const secs = useHudSlice((s) => (s.netStatus !== 'off' && s.warmupMsLeft > 0 ? Math.ceil(s.warmupMsLeft / 1000) : 0));
  return (
    <div className='k is-match m-live' data-paused={pause ? '' : undefined}>
      <MatchMenu match={plaza || info.mode === 'training' ? undefined : match /* no scores there */} pause={pause && { ...pause, secs, plaza }} music={pause && <Music reduced={settings.reducedEffects} />} />
      {pause && <NowLine />}
    </div>
  );
}

// While Tab is held.
export function LiveBoard({ settings, info }: { settings: Settings; info: MatchInfo }) {
  return useHudSlice((s) => s.showScoreboard && s.hub === null) ? <LiveMenu settings={settings} info={info} /> : null;
}
