// ?juicelab=results : the end of a match with made-up players.
//   &show=first|fifth|win|loss|duelwin|duellost|duelleft|three|tie|last|alone|none
//   &rated=win|loss|up|down|low|third|last|less  a ranked duel
//   &feats=first_frag,win_1,..  achievements earned meanwhile
//   &shelf=face.incognito,..    new on the Top Shelf
//   &theme=white|plum|clear|robot  &map=lounge  &colors=ink|paper|..  &pay=usual|level|case|twice|guest|late|nothing  &flat  &again  &low  &still
import { useEffect, useMemo, useRef, useState } from 'react';
import { EffectsManager } from '../../game/effects';
import { totalXpForLevel } from '../../game/progression';
import { loadFlat, skinOf } from '../../game/world/flat-load';
import { flatOf, type FlatPick } from '../../game/world/flat-sets';
import { loadLightmap } from '../../game/world/prebaked';
import { nameFace, useNameFaces } from '../../screens/lab/name-face';
import { LOOKS } from '../../screens/lab/sample';
import { useHudTheme } from '../../screens/live/theme-now';
import { slabColor } from '../../screens/look';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import { lendPictures } from '../../screens/pictures';
import { Results, ResultsPictures, type VoteNow } from '../../screens/results/Results';
import type { Find } from '../../screens/live/find';
import type { Rematch } from '../../screens/results/Rematch';
import type { Gains, Rated } from '../../screens/results/play';
import { rowOf } from '../../screens/results/rules';
import { RowStage } from '../../screens/results/row-stage';
import { SPOTS } from '../../screens/results/spots';
import { Studio } from '../../screens/stage/studio';
import { mapStill } from '../../ui/map-stills';
import { run } from '../loop';
import { Street } from '../stage/street';
import { lab, labLow, labQuery } from './handle';
import { hostOf } from './row-host';
import { MATCHES } from './sample-match';
import './lab.css';

const FACES: Record<string, [string, string]> = { mossy: ['block', ''], 'Ozzy B': ['serif', '#c79bff'], biscuit: ['round', '#c4f25a'], Juniper: ['script', ''], Kettle: ['wide', '#ffc71f'], sir_reginald: ['narrow', ''], dot: ['pixel', ''], TheLongestNameEver20: ['serif', '#c79bff'], mr_kettle_boils_over: ['wide', '#ffc71f'] };
const L12 = totalXpForLevel(12);
const STEP = totalXpForLevel(13) - L12;
const GIFT = { slot: 'hat', look: { d: 'hat.pirate' } } as const;
const PAY: Record<string, Gains> = {
  usual: { coins: 0, xp: { from: L12 + Math.round(STEP * 0.5), to: L12 + Math.round(STEP * 0.8) }, meter: { have: 2, of: 3 } },
  level: { coins: 0, xp: { from: L12 + Math.round(STEP * 0.72), to: L12 + STEP + 90 }, meter: { have: 1, of: 3 } },
  twice: { coins: 0, xp: { from: L12 + Math.round(STEP * 0.2), to: L12 + Math.round(STEP * 0.8) }, meter: { have: 2, of: 3 }, twice: { xp: 1, coins: 1 } },
  case: { coins: 0, xp: { from: L12 + Math.round(STEP * 0.3), to: L12 + Math.round(STEP * 0.62) }, meter: { have: 3, of: 3 } },
};

const RATED: Record<string, Rated> = {
  win: { from: 1296, to: 1314 }, loss: { from: 1314, to: 1296 }, up: { from: 1388, to: 1409 }, down: { from: 1207, to: 1189 }, low: { from: 1212, to: 1201 }, less: { from: 1296, to: 1300, worth: 'Half rating today' },
  third: { from: 1040, to: 1061, placement: { n: 3, of: 5 } }, last: { from: 1190, to: 1214, placement: { n: 5, of: 5 } },
};

const NO_FIND: Find = { since: null, wait: 0, alone: false, press: () => console.info('[results] find') };
const REMATCH: Rematch = {
  name: 'Ozzy B', maps: ['causeway', 'lounge', 'nuketown'].map((id) => ({ id, name: { causeway: 'Causeway', lounge: 'Lounge' }[id] ?? 'Cul-de-sac', picture: mapStill(id, 'card') ?? '' })),
  strike: null, you: false, they: false, off: null, endsAt: 0, worth: '', going: null, onReady: () => console.info('[results] rematch'), onStrike: () => {},
};
// &rematch=  they (want one) | you (wait) | going | off
const rematch = (is: string): Rematch => ({ ...REMATCH, strike: is === 'you' ? 'lounge' : null, you: is === 'you', they: is === 'they', off: is === 'off' ? 'they' : null, going: is === 'going' ? 'causeway' : null, worth: is === 'they' ? 'Half rating today' : '', endsAt: labStart + 15_000 });
const labStart = Date.now();

export default function ResultsLab() {
  const q = labQuery;
  const map = q.get('map') ?? 'nuketown';
  const pay = q.get('pay') ?? 'usual';
  const sample = MATCHES[q.get('show') ?? (q.has('rated') ? 'duelwin' : 'fifth')] ?? MATCHES.fifth;
  useNameFaces();
  const match = useMemo(() => ({
    ...sample.match,
    players: sample.match.players.map((p) => {
      const f = FACES[p.name];
      return f ? { ...p, label: <span style={{ ...nameFace(f[0]), color: f[1] || undefined }}>{p.name}</span> } : p;
    }),
  }), [sample]);
  const you = sample.match.players.find((p) => p.me)!.look;
  useHudTheme(useMemo(() => ({ ...DEFAULT_SETTINGS, hudTheme: labQuery.get('theme') ?? undefined }), []));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [row, setRow] = useState<Promise<RowStage | null> | null>(null);
  const [on, setOn] = useState(false);
  const [gains, setGains] = useState<Gains | null>(pay === 'late' || pay === 'nothing' ? null : { ...(PAY[pay] ?? PAY.usual), ...(pay === 'twice' ? { coins: sample.coins * 2, twice: { xp: 1, coins: sample.coins } } : { coins: sample.coins }) });
  const [vote, setVote] = useState<VoteNow | null>(null);

  // Ready once the row stands and the heads are drawn.
  const [ready] = useState(() => {
    let left = 2;
    return () => {
      if (--left > 0) return;
      lab.ready = true;
      if (!labQuery.has('hold')) lab.play?.();
    };
  });

  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.k');
    page?.classList.add('is-match');
    page?.style.setProperty('--r-you', slabColor(you.color));
    let gone = false;
    let held = false;
    let stop = () => {};
    let street: Street | null = null;
    let stage: RowStage | null = null;
    let unlend = () => {};
    let studio: Studio | null = null;
    const colors = labQuery.get('colors') as FlatPick | null;
    void Promise.all([loadLightmap(map), colors && loadFlat()]).then(async () => {
      if (gone || !canvas.current) return;
      const s = (street = new Street(canvas.current, labLow, map, undefined, skinOf(flatOf({ mapStyle: colors ? 'flat' : undefined, mapColors: colors ?? undefined }))));
      studio = new Studio(s.renderer, null);
      const spot = SPOTS[map];
      if (!labQuery.has('flat') && spot) {
        const host = hostOf(s, new EffectsManager(), (h) => (held = h));
        const build = () => (stage = new RowStage(host, spot, rowOf(sample.match)));
        const ok = await build().ready;
        if (gone) return;
        setRow(Promise.resolve(ok ? stage : null));
        let building = false;
        // After the page's own steps: what they set is what is drawn.
        stop = run(() => {
          if ((stage?.active || building) && !held) s.render();
        });
        lab.stage = () => stage;
        // As after a match: built while the map is being drawn. For measuring.
        lab.rebuild = async () => {
          stage?.dispose();
          building = true;
          await new Promise((r) => setTimeout(r, 1500)); // the map's own first pictures
          const next = build();
          const t0 = performance.now();
          setRow(next.ready.then((good) => (good ? next : null)));
          await next.ready;
          building = false;
          return Math.round(performance.now() - t0);
        };
      }
      unlend = lendPictures(studio.make);
      lab.play = () => {
        const now = Date.now();
        if (!labQuery.has('again') && !labQuery.has('rated')) {
          setVote({
            endsAt: now + 18_400, mine: labQuery.has('voted') ? 'lounge' : null, maps: [
              { id: 'causeway', name: 'Causeway', picture: mapStill('causeway', 'card') ?? '', votes: 2, voters: [{ id: 'a', look: LOOKS['Ozzy B'] }, { id: 'b', look: LOOKS.plumtree }] },
              { id: 'lounge', name: 'Lounge', picture: mapStill('lounge', 'card') ?? '', votes: 3, voters: [{ id: 'c', look: LOOKS.Juniper }, { id: 'd', look: LOOKS.Kettle }, { id: 'e', look: LOOKS.sir_reginald }] },
              { id: 'nuketown', name: 'Cul-de-sac', picture: mapStill('nuketown', 'card') ?? '', votes: 0, voters: [] },
            ],
          });
        }
        setOn(true);
      };
      lab.pay = () => setGains({ ...PAY.usual, coins: sample.coins });
      lab.off = () => setOn(false);
      ready();
    });
    return () => {
      gone = true;
      stop();
      unlend();
      stage?.dispose();
      studio?.dispose();
      street?.dispose();
    };
  }, [map, pay, sample, you.color, ready]);

  const feats = useMemo(() => (q.get('feats') ?? '').split(',').filter(Boolean), [q]);
  const say = (what: string) => () => console.info(`[results] ${what}`);
  return (
    <>
      <canvas ref={canvas} className='jl-canvas' />
      <ResultsPictures match={match} flat={labQuery.has('flat')} onReady={ready} />
      {on && (
        <Results
          match={match} you={you} photo={mapStill(map)} row={row} vote={vote} gains={pay === 'guest' ? undefined : gains} rated={RATED[q.get('rated') ?? '']} unrated={q.get('rated') === 'none' ? 'Unrated today' : undefined} feats={feats} shelf={(q.get('shelf') ?? '').split(',').filter(Boolean)} find={q.has('rated') ? NO_FIND : undefined} rematch={q.has('rematch') ? rematch(q.get('rematch') ?? '') : undefined} gift={pay === 'level' ? GIFT : null} unknown={pay === 'guest'}
          onVotePage={say('vote page')} onVote={(id) => setVote((v) => v && { ...v, mine: id })} onAgain={say('again')}
          onLocker={say('locker')} onCase={say('case')} onLeave={say('leave')} onLogin={say('log in')}
        />
      )}
    </>
  );
}
