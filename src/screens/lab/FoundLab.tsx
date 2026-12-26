// ?uilab=found &small &maps=3|4 &ready &they &strike=2 &placing &counts=0.5 &long &going=1
import { useEffect, useState } from 'react';
import { mapStill } from '../../ui/map-stills';
import { mapName } from '../live/map-names';
import { RankedFound } from '../RankedFound';
import { StageView } from '../StageView';

const q = new URLSearchParams(window.location.search);
const IDS = ['causeway', 'reactor', 'lounge', 'derrick'].slice(0, Number(q.get('maps') ?? 3));
const small = q.has('small');

export default function FoundLab() {
  const [endsAt] = useState(() => Date.now() + 10_000);
  const [ready, setReady] = useState(q.has('ready'));
  const [strike, setStrike] = useState<string | null>(IDS[Number(q.get('strike') ?? 0) - 1] ?? null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { const id = IDS[Number(e.key) - 1]; if (id) setStrike((s) => (s === id ? null : id)); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  return (
    <>
      {small ? <img src={mapStill('derrick') ?? ''} alt='' style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} /> : <StageView place='street' you={null} stand={null} live low={false} />}
      <RankedFound
        you={{ name: 'tin_2349', look: { color: '#d8402f', items: { hat: { d: 'hat.tophat' } } }, rating: q.has('placing') ? null : 1184, ready }}
        them={{ name: q.has('long') ? 'WWWWWWWWWWWWWWWW' : 'Kettle', look: { color: '#3f7fd0', items: { hat: { d: 'hat.viking' } } }, rating: 1240, ready: q.has('they') }}
        maps={IDS.map((id) => ({ id, name: mapName(id), picture: mapStill(id, 'card') ?? '' }))}
        strike={strike} endsAt={endsAt} counts={Number(q.get('counts') ?? 1) as 1} placement={q.has('placing') ? { n: 2, of: 5 } : undefined} small={small} going={IDS[Number(q.get('going') ?? (ready && q.has('they') ? 1 : 0)) - 1]}
        onReady={() => setReady(true)} onStrike={(id) => setStrike((s) => (s === id ? null : id))} onCancel={() => undefined}
      />
    </>
  );
}
