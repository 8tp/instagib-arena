// After a real match: the results, the vote for the next map and a case that
// came with it. It is put up the moment the match is over, while the replays
// still run, so that the row stands and the heads are drawn when they are done.
import '../../kit';
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import type { Texture } from 'three';
import type { ProgressionResp, Settings } from '../../app-types';
import { DEFAULT_NAME_COLOR, nameColorById } from '../../game/cosmetics';
import type { GameMode } from '../../game/constants';
import type { Game } from '../../game/game';
import { mapById } from '../../game/map';
import type { RankedResult } from '../../game/net';
import { rankedLine } from '../../game/ranked-line';
import type { HudState, PlayerScore } from '../../game/types';
import { useStoreSlice, type HudStore } from '../../hud-store';
import { setGraphics } from '../../juice/level';
import { kitFontReady } from '../../juice/kit-font';
import { byKeys, cameFrom, focusIn, Page as Empty, Slab } from '../../kit';
import { featsShown, featsWaiting, onFeats } from '../../profile/feat-bus';
import { loadCardArt } from '../../ui/card/use-art';
import { mapStill } from '../../ui/map-stills';
import { NameBadges } from '../../ui/badges';
import { PlayerName } from '../../ui/PlayerName';
import { pressReady, useRanked } from '../../use-ranked';
import { lookColor, slabColor, type RobotLook } from '../look';
import { lendPictures } from '../pictures';
import { Studio } from '../stage/studio';
import { Vote, type VoteMap } from '../Vote';
import { prepareCases } from '../case/ahead';
import Cases from '../case/Door';
import { door } from '../door';
import { useFind } from '../live/find';
import { NowLine } from '../NowLine';
import { WORTH, worthOf } from '../worth';
import { gainsOf, giftOf, lookOf, matchOf, ratedOf } from './from-match';
import { Left, Results as Page, ResultsPictures, useSeconds, type VoteNow } from './Results';
import { RowStage } from './row-stage';
import { rowOf, type Match } from './rules';
import { SPOTS } from './spots';

const Results = memo(Page);
const locker = door(() => import('../live/LockerPage'));

const SLOW = 40; // frames a second in the match; under it the row is one picture
const CALM = 600; // ms: the first moments of the replay are left alone
const THEN = 4000; // ms the results have to themselves before the Locker is fetched
const BEAT = 900; // ms: no replay after a ranked match, but its last kill is seen
const CROWN = 1500; // ms the winning map is shown
const CASE_LATE = 1500; // ms: the case page comes up without its picture then

export type MatchEndProps = {
  game: Game;
  store: HudStore;
  settings: Settings;
  mode: GameMode;
  online: boolean;
  pays: boolean; // false: nothing is earned here, don't wait for it
  ranked?: RankedResult | null;
  note?: string;
  progression: ProgressionResp | null;
  over: boolean; // the next match is on: go, when what is open allows it
  onGone: () => void;
  onAgain?: () => void; // after a ranked match: look for the next
  onLeave: () => void;
  onSettings: (s: Settings) => void;
  onLogin: () => void;
};

// The vote goes on over the Locker.
function VoteCorner({ vote, onClick }: { vote: VoteNow; onClick: () => void }) {
  const left = useSeconds(vote.endsAt);
  const mine = vote.maps.find((m) => m.id === vote.mine);
  return <Slab tone={mine ? 'plum' : 'yellow'} className='r-corner' onClick={onClick}>{mine?.name ?? 'Vote'}<Left s={left} /></Slab>;
}

// Their name as everywhere: own font, own color.
function labelOf(s: PlayerScore): ReactNode {
  const color = s.nameColor && s.nameColor !== DEFAULT_NAME_COLOR ? nameColorById(s.nameColor).color : undefined;
  const pad = s.aim === 'pad' && !s.bot;
  return color || s.nameFont || pad ? <span className={color && 'm-own'} style={{ '--own': color } as CSSProperties}><PlayerName name={s.name} font={s.nameFont} />{pad && <> <NameBadges aim={s.aim} /></>}</span> : undefined;
}

type Final = { match: Match; you: RobotLook; name: string; looks: Map<string, RobotLook>; map: string; slow: boolean };
function finalOf(game: Game, hud: HudState, p: MatchEndProps): Final {
  const scores = p.online ? game.getFinalScores() : hud.scores;
  const match = matchOf({ mode: p.mode, scores, sides: hud.teamScores, ...game.getVerdict() });
  const looks = new Map(match.players.map((w) => [w.id, w.look]));
  const labels = new Map(scores.map((s) => [s.id, labelOf(s)]));
  const me = match.players.find((w) => w.me);
  return {
    match: { ...match, players: match.players.map((w) => ({ ...w, label: labels.get(w.id) })) },
    you: me?.look ?? lookOf(p.settings.playerName, p.settings.looks), name: me?.name ?? p.settings.playerName,
    looks, map: hud.mapId, slow: hud.fps > 0 && hud.fps < SLOW,
  };
}

const voteKey = (s: HudState): string => (s.vote ? JSON.stringify([s.vote.options, s.vote.counts, s.vote.myVote, s.vote.by, s.vote.endsAtClient, s.vote.modes]) : '');
type VoteKey = [string[], Record<string, number>, string | null, Record<string, string> | undefined, number, GameMode[] | undefined];

export default function MatchEnd(p: MatchEndProps) {
  const { game, store, settings, over, onGone } = p;
  const [end] = useState(() => {
    const f = finalOf(game, store.getState(), p);
    setGraphics({ lowSpec: settings.lowSpec || f.slow, reducedEffects: settings.reducedEffects });
    return f;
  });
  useEffect(() => setGraphics({ lowSpec: settings.lowSpec || end.slow, reducedEffects: settings.reducedEffects }), [settings.lowSpec, settings.reducedEffects, end.slow]);
  const { ranked } = p;
  const [beat, setBeat] = useState(!!ranked && !ranked.forfeit);
  useEffect(() => {
    if (!beat) return;
    const t = window.setTimeout(() => setBeat(false), BEAT);
    return () => window.clearTimeout(t);
  }, [beat]);
  const playing = useStoreSlice(store, (s) => s.pom !== null, Object.is) || beat;
  const [shown, setShown] = useState(!playing); // and it stays
  if (!playing && !shown) setShown(true);

  // ── The row, built under the replays ──
  const [{ row, ready }] = useState(() => {
    let ready: (s: Promise<RowStage | null>) => void = () => {};
    // A small window has no room for it (Results.tsx).
    const fits = !!SPOTS[end.map] && window.matchMedia('(min-width: 1100px) and (min-height: 481px)').matches;
    return { row: fits ? new Promise<RowStage | null>((r) => (ready = r)) : null, ready: (s: Promise<RowStage | null>) => ready(s) };
  });
  const built = useRef<RowStage | null>(null);
  const build = useCallback(() => {
    if (!row || built.current) return;
    const s = (built.current = new RowStage(game.rowHost(), SPOTS[end.map], rowOf(end.match)));
    ready(s.ready.then((ok) => (ok ? s : null)));
  }, [row, ready, game, end]);
  useEffect(() => {
    if (shown) return build();
    const t = window.setTimeout(build, ranked ? CALM / 2 : CALM);
    return () => window.clearTimeout(t);
  }, [shown, build, ranked]);
  useEffect(() => {
    void kitFontReady();
    const { renderer, world } = game.rowHost();
    const studio = new Studio(renderer, world.environment as Texture | null);
    const back = lendPictures(studio.make);
    return () => {
      back();
      studio.dispose();
      built.current?.dispose();
      game.rest('page', false);
    };
  }, [game]);

  // ── What it paid ──
  const { progression, pays } = p;
  // Somebody without a name or a case yet: the server keeps nothing of it, so nothing is shown.
  const unknown = progression?.saved === false;
  const gains = useMemo(() => (unknown ? undefined : progression ? gainsOf(progression) : pays ? null : undefined), [unknown, progression, pays]);
  const gift = useMemo(() => (progression && !unknown ? giftOf(progression) : null), [progression, unknown]);
  const box = !!gains?.box;
  useEffect(() => (box ? prepareCases() : undefined), [box]);

  const rated = useMemo(() => ranked && ratedOf(ranked), [ranked]);

  // What nobody has seen yet.
  const feats = useSyncExternalStore(onFeats, featsWaiting);
  const some = feats.length > 0;
  useEffect(() => { if (some) void loadCardArt(); }, [some]);

  // ── The vote ──
  const key = useStoreSlice(store, voteKey, Object.is);
  const [lastKey, setLastKey] = useState(key); // the last one stays for the winner's moment
  if (key && key !== lastKey) setLastKey(key);
  const vote = useMemo((): VoteNow | null => {
    if (!lastKey) return null;
    const [options, counts, mine, by, endsAt, modes] = JSON.parse(lastKey) as VoteKey;
    const several = new Set(modes ?? []).size > 1;
    const maps = options.map((id, i): VoteMap => ({
      mode: several ? (modes![i] === 'tdm' ? 'teams' : modes![i]) : undefined,
      id, name: mapById(id).name, picture: mapStill(id, 'card') ?? '', votes: counts[id] ?? 0,
      voters: Object.entries(by ?? {}).flatMap(([who, map]) => {
        const look = map === id && who !== 'you' ? end.looks.get(who) : undefined;
        return look ? [{ id: who, look }] : [];
      }),
    }));
    return { maps, mine, endsAt };
  }, [lastKey, end]);

  // ── Pages over it ──
  // One opens the next: the vote or a case from the Locker, and back to it.
  const [pages, setPages] = useState<readonly ('vote' | 'case' | 'locker')[]>([]);
  const open = pages.at(-1) ?? null;
  const self = useRef<HTMLDivElement>(null);
  const votePage = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null); // the button on the results, for when they come back to them
  useEffect(() => {
    if (open === 'vote') focusIn(votePage.current); // the Locker and the case page do it themselves
    else if (!open && byKeys()) (opener.current as HTMLElement | null)?.focus({ preventScroll: true });
    if (!open && shown) focusIn(self.current);
  }, [open, shown]);
  const [emptied, setEmptied] = useState(false);
  const back = useCallback(() => setPages((p) => p.slice(0, -1)), []);
  const caseBack = useCallback((waiting?: number) => {
    cameFrom('cases');
    back();
    setEmptied(waiting === 0);
  }, [back]);
  useEffect(() => {
    if (!shown) return;
    const t = window.setTimeout(() => {
      void locker.ready().catch(() => {});
      void import('../live/LockerPage').then((m) => m.prepareLocker(end.name, end.you.color), () => {});
    }, THEN);
    return () => window.clearTimeout(t);
  }, [shown, end.name, end.you.color]);
  const [flat, setFlat] = useState(false);
  const covered = shown && (flat || open !== null);
  useEffect(() => game.rest('page', covered), [game, covered]);
  useEffect(() => {
    if (open !== 'vote' || over) return; // the Locker and the case page have their own
    const on = (e: KeyboardEvent) => e.key === 'Escape' && back();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, over, back]);

  // The next match is on. A case that is open is seen to its end, whoever was
  // voting sees which map it is, and the Locker closes: what they put on is on.
  const [next, setNext] = useState<{ map: string; at: number } | null>(null);
  if (over && open === 'vote' && !next) setNext({ map: store.getState().mapId, at: Date.now() + store.getState().warmupMsLeft });
  useEffect(() => { if (over) built.current?.dispose(); }, [over]);
  useEffect(() => {
    if (!over || open === 'case') return;
    const t = window.setTimeout(onGone, open === 'vote' ? CROWN : 0);
    return () => window.clearTimeout(t);
  }, [over, open, onGone]);

  const onVote = useCallback((id: string) => game.voteForMap(id), [game]);
  const show = useCallback((page: 'vote' | 'case' | 'locker') => {
    cameFrom(null);
    setPages((p) => {
      if (!p.length) opener.current = document.activeElement;
      return [...p, page];
    });
  }, []);
  const onVotePage = useCallback(() => show('vote'), [show]);
  // The results stand until the case does, with the button down: its page builds a picture first.
  const [caseUp, setCaseUp] = useState(false);
  const opening = open === 'case' && pages.length === 1 && !caseUp && !over;
  useEffect(() => {
    if (!opening) return;
    const t = window.setTimeout(() => setCaseUp(true), CASE_LATE);
    return () => window.clearTimeout(t);
  }, [opening]);
  const onUp = useCallback(() => setCaseUp(true), []);
  const onCase = useCallback(() => {
    setCaseUp(false);
    show('case');
  }, [show]);
  const onLocker = useCallback(() => show('locker'), [show]);
  const onFlat = useCallback(() => setFlat(true), []);
  const { onAgain, onLeave, onLogin, onSettings } = p;
  const find = useFind();
  const { rematch: again, going } = useRanked();
  const rematch = ranked && again ? {
    name: again.opponent.name, maps: again.maps.map((id) => ({ id, name: mapById(id).name, picture: mapStill(id, 'card') ?? '' })), strike: again.strike,
    you: again.you, they: again.they, off: again.off, endsAt: again.endsAt, worth: WORTH[again.counts], going: going?.mapId ?? null,
    onReady: pressReady, onStrike: (id: string) => rankedLine.strike(id),
  } : null;
  const yours = slabColor(lookColor(end.you));
  const you = useMemo(() => ({ ...end.you, items: settings.looks ?? end.you.items }), [end, settings.looks]);

  const me = { name: end.name, color: end.you.color, looks: you.items };
  const corner = vote && <VoteCorner vote={vote} onClick={onVotePage} />;
  const place = `absolute inset-0 ${over ? 'z-[75]' : 'z-30'}`;
  return (
    <>
    <div ref={self} data-results={shown ? '' : undefined} role={shown ? 'dialog' : undefined} data-stays='' aria-label='Results' className={`k is-match ${place} ${shown ? '' : 'pointer-events-none'}`} style={{ '--r-you': yours } as CSSProperties}>
      <ResultsPictures match={end.match} flat={row === null} />
      {shown && <NowLine />}
      {shown && !next && (
        <div style={{ visibility: (open && !opening) || over ? 'hidden' : undefined }} inert={open !== null || over}>
          <Results
            match={end.match} you={end.you} photo={mapStill(end.map)} row={row} vote={vote} gains={gains} gift={gift} unknown={unknown} feats={feats} onFeats={featsShown} shelf={unknown ? undefined : progression?.shelf} away={open !== null || over} unrated={ranked && !rated ? worthOf(ranked.counts) || 'Not rated' : undefined} note={p.note}
            rated={rated} find={ranked ? find : undefined} rematch={rematch}
            onVotePage={onVotePage} onVote={onVote} onAgain={ranked ? find.press : onAgain} onLocker={onLocker} onCase={onCase} emptied={emptied} opening={opening} onLeave={onLeave} onLogin={onLogin} onFlat={onFlat}
          />
        </div>
      )}
      {open === 'vote' && vote && (
        <div className='r-vote-page' ref={votePage}>
          <div className='r-photo' style={{ backgroundImage: `url(${mapStill(end.map) ?? ''})` }} />
          <Vote maps={vote.maps} you={end.you} mine={vote.mine} endsAt={next?.at ?? vote.endsAt} winner={next?.map} onVote={onVote} />
          {!next && <Slab sym='back' sound='back' className='r-back' onClick={back}>Back</Slab>}
        </div>
      )}
    </div>
    {open === 'case' && (
      // In the menu's look, whatever the match has: so not inside of that.
      <div className={`k ${place} ${opening ? 'opacity-0 pointer-events-none' : ''}`} style={{ '--k-you': yours } as CSSProperties}>
        <Cases me={me} low={settings.lowSpec} closing={over} onUp={onUp} onBack={caseBack} />
      </div>
    )}
    {open === 'locker' && (
      <div className={place} style={{ '--k-you': yours } as CSSProperties}>
        <locker.Door
          me={me} low={settings.lowSpec} still={settings.reducedEffects} settings={settings} onSettings={onSettings} corner={corner}
          onBack={back} go={onCase} onSignIn={onLogin} meanwhile={<div className='k absolute inset-0'><Empty title='Locker' onBack={back}>{null}</Empty></div>}
        />
      </div>
    )}
    </>
  );
}
