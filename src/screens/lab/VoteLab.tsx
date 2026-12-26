import { useEffect, useState } from 'react';
import { mapStill } from '../../ui/map-stills';
import { slabColor } from '../look';
import { StageView } from '../StageView';
import { Vote, type VoteMap } from '../Vote';
import { LOOKS, YOU } from './sample';

// ?uilab=vote&few (two maps, one mode) &crowd (more than five on one) &over &none
export default function VoteLab() {
  const q = new URLSearchParams(window.location.search);
  const [mine, setMine] = useState<string | null>(q.has('none') ? null : 'lounge');
  const [ends] = useState(() => Date.now() + 12_400);
  const [over, setOver] = useState<string | undefined>();
  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color));
    if (!new URLSearchParams(window.location.search).has('over')) return;
    const t = window.setTimeout(() => setOver('lounge'), 1500);
    return () => window.clearTimeout(t);
  }, []);
  const who = (...names: (keyof typeof LOOKS)[]) => names.map((n) => ({ id: n, look: LOOKS[n] }));
  const all: [string, string, VoteMap['mode'], VoteMap['voters']][] = [
    ['causeway', 'Causeway', 'ffa', who('Ozzy B', 'plumtree')],
    ['lounge', 'Lounge', 'hill', q.has('crowd') ? who('Juniper', 'Kettle', 'sir_reginald', 'mossy', 'pancake', 'dot') : who('Juniper', 'Kettle', 'sir_reginald')],
    ['nuketown', 'Cul-de-sac', 'teams', q.has('crowd') ? [] : who('mossy')],
  ];
  const maps = all.slice(0, q.has('few') ? 2 : 3).map(([id, name, mode, voters]): VoteMap => ({
    id, name, mode: q.has('few') ? undefined : mode, voters, votes: voters.length + (mine === id ? 1 : 0), picture: mapStill(id, 'full') ?? '',
  }));
  return (
    <>
      <StageView place='street' you={null} stand={null} live={!q.has('still')} plain />
      <Vote maps={maps} you={YOU} mine={mine} endsAt={ends} winner={over} onVote={setMine} />
    </>
  );
}
