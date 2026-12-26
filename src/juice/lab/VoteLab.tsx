// ?juicelab=vote : the real map vote with heads that hop, and the winner
// growing into the next match. The votes are made up.
import { useEffect, useMemo, useRef, useState } from 'react';
import { slabColor } from '../../screens/look';
import { LOOKS, YOU } from '../../screens/lab/sample';
import { StageView } from '../../screens/StageView';
import { Vote, type VoteMap } from '../../screens/Vote';
import { mapStill } from '../../ui/map-stills';
import { growPhoto, type Grown } from '../menu/grow';
import { lab, labLow, labQuery } from './handle';
import './lab.css';

type Who = keyof typeof LOOKS;
const MAPS = [['causeway', 'Causeway', 'ffa'], ['lounge', 'Lounge', 'hill'], ['nuketown', 'Cul-de-sac', 'teams']] as const;
type Votes = Partial<Record<Who | 'me', string>>;

export default function VoteLab() {
  const [votes, setVotes] = useState<Votes>({ mossy: 'lounge', 'Ozzy B': 'causeway' });
  const [winner, setWinner] = useState<string>();
  const [ends, setEnds] = useState(() => Date.now() + 9000);
  const [load, setLoad] = useState(false);
  const grown = useRef<Grown | null>(null);
  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color));
    lab.vote = (who: unknown, map: unknown) => setVotes((v) => ({ ...v, [who as Who]: map as string }));
    lab.over = (map: unknown) => {
      setWinner(map as string);
      setEnds(Date.now() + 2000);
    };
    lab.grow = () => {
      const img = document.querySelector<HTMLImageElement>('.v-map.is-next img:not(.v-head img)');
      if (img) grown.current = growPhoto(img);
      setLoad(true);
    };
    lab.play = () => setEnds(Date.now() + 9000);
    const t = window.setInterval(() => {
      if (document.querySelectorAll('.v-head img').length < 2) return;
      window.clearInterval(t);
      window.setTimeout(() => (lab.ready = true), 1500);
    }, 200);
    return () => window.clearInterval(t);
  }, []);
  const maps = useMemo(() => MAPS.map(([id, name, mode]): VoteMap => {
    const voters = (Object.keys(votes) as (Who | 'me')[]).filter((w): w is Who => w !== 'me' && votes[w] === id).map((w) => ({ id: w, look: LOOKS[w] }));
    return { id, name, mode, voters, votes: voters.length + (votes.me === id ? 1 : 0), picture: mapStill(id) ?? '' };
  }), [votes]);
  return (
    <>
      <StageView place='street' you={null} stand={null} live={!labQuery.has('still')} low={labLow} plain active={!load} />
      <Vote maps={maps} you={YOU} mine={votes.me ?? null} endsAt={ends} winner={winner} onVote={(id) => setVotes((v) => ({ ...v, me: id }))} />
      {load && <div className='jl-load'><b>{MAPS.find((m) => m[0] === winner)?.[1]}</b><span>Loading</span></div>}
    </>
  );
}
