import { useEffect, useState } from 'react';
import { mapStill } from '../../ui/map-stills';
import { Create, MatchLink, type BotsChoice, type CreateTab, type MapChoice, type OnlineChoice, type OpenMatch } from '../Create';
import { slabColor } from '../look';
import type { ModeId } from '../match/modes';
import { StageView } from '../StageView';
import { YOU } from './sample';

const map = (id: string, name: string): MapChoice => ({ id, name, picture: mapStill(id, 'card') });
const BIG = [map('causeway', 'Causeway'), map('reactor', 'Reactor'), map('lounge', 'Lounge'), map('nuketown', 'Cul-de-sac')];
const SMALL = [map('deepend', 'Deep End'), map('derrick', 'Derrick'), map('containeryard', 'Container Yard')];
const MATCHES: OpenMatch[] = [
  { id: '1', map: SMALL[1], mode: 'ffa', players: 5, of: 8, watching: 2 },
  { id: '2', map: BIG[2], mode: 'teams', players: 8, of: 8, watching: 0, full: true },
  { id: '3', map: BIG[3], mode: 'ffa', players: 3, of: 6, watching: 0, voting: true },
  { id: '4', map: SMALL[2], mode: 'duel', players: 1, of: 2, watching: 1 },
];

// ?uilab=create&tab=online|bots|open &state=loading|away|none &duel &link
export default function CreateLab() {
  const q = new URLSearchParams(window.location.search);
  const state = q.get('state');
  const [tab, setTab] = useState<CreateTab>((q.get('tab') as CreateTab | null) ?? 'online');
  const mode: ModeId = q.has('duel') ? 'duel' : 'ffa';
  const [online, setOnline] = useState<OnlineChoice>({ mode, map: 'derrick', players: 8, open: !q.has('link'), bots: true });
  const [bots, setBots] = useState<BotsChoice>({ mode, map: 'any', bots: 5, skill: 'easy' });
  const [link, setLink] = useState(q.has('link'));
  useEffect(() => { document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color)); }, []);
  return (
    <>
      <StageView place='room' you={tab === 'open' ? YOU : null} stand={tab === 'open' ? '.p-stand' : null} live={!q.has('still')} low={q.has('still')} flat={q.has('flat')} />
      <Create
        tab={tab} onTab={setTab} modes={['ffa', 'teams', 'duel']} mapsFor={(m) => (m === 'duel' ? SMALL : [...BIG, ...SMALL])} most={8}
        online={online} onOnline={setOnline} bots={bots} onBots={setBots}
        matches={state === 'loading' || state === 'away' ? state : state === 'none' ? [] : MATCHES}
        onCreate={() => !online.open && setLink(true)} onPlayBots={() => undefined} onJoin={() => undefined} onWatch={() => undefined} onBack={() => window.location.assign('?uilab=home')} onRetry={() => undefined}
      />
      {link && <MatchLink link='instagib.win/?join=k3f9a2' onCopy={() => undefined} onPlay={() => setLink(false)} onClose={() => setLink(false)} />}
    </>
  );
}
