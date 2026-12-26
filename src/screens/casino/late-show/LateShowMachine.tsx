// The Late Show in its window: a bet turns the reels, and when a show opens, the film
// somebody picks goes out as a move. Whatever comes back is played; nothing is known before.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Slab } from '../../../kit';
import type { CasinoRound } from '../../../game/casino/protocol';
import { betsFor } from '../../../game/casino/rules';
import { FILMS, type Film } from '../../../game/casino/slots';
import { Bet, Machine, type MachineOf } from '../Machine';
import { useBet, usePress, useTill } from '../till';
import type { Phase } from './Feature';
import { LateShow } from './LateShow';
import { FILM_NAMES, POSTER } from './posters';
import { restOf, showOf, spinOf } from './rolls';

const BETS = betsFor('double', {});
const u = (v: number) => `calc(${v} * var(--u))`;

export function LateShowMachine({ table, pot = 0, onScene, onInfo, onNo, onClose, children }: MachineOf<LateShow>) {
  const [scene] = useState(() => { const s = new LateShow(); s.rest(restOf([4, 9, 13, 20, 2])); return s; });
  const [bet, setBet] = useBet('double', BETS);
  const [phase, setPhase] = useState<Phase>('off');
  const [busy, setBusy] = useState(false);
  const posters = useRef<Partial<Record<Film, HTMLButtonElement>>>({});
  const film = useRef<{ r: CasinoRound; got: number } | null>(null); // the whole show, until the posters are there
  const last = useRef<Film | null>(null);
  const showing = phase !== 'off';

  const roll = (r: CasinoRound, got = 0) => { setBusy(true); setBet(r.bet); scene.begin(spinOf(r, r.bet, got)); };
  const till = useTill(table, {
    round: (r, got) => {
      if (!r.view.show?.film) return roll(r, got);
      film.current = { r, got };
      play();
    },
    back: (r) => roll(r), // a show was open: the roll that opened it once more
    no: (n) => {
      onNo?.(n);
      if (!showing) return setBusy(false);
      const f = last.current;
      if (n.what === 'move' && f) window.setTimeout(() => till.move(`film:${f}`), 1200); // it is picked: it stays that one
    },
  });
  // The film was picked here, or by the server, when nobody did.
  const play = () => {
    const f = film.current;
    if (!f || (scene.phase !== 'pick' && scene.phase !== 'starting')) return;
    film.current = null;
    scene.start(showOf(f.r, f.r.bet, f.got));
  };
  useEffect(() => {
    onScene?.(scene);
    scene.onPhase = setPhase;
    scene.onCount = (v) => till.pay(v);
    scene.onDone = () => { setBusy(false); till.settle(); };
  }, [scene, onScene, till]);
  useEffect(() => { scene.setPot(pot); }, [scene, pot]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the moment the posters hang there
  useEffect(() => { if (phase === 'pick') play(); }, [phase]);

  const why = till.why(bet);
  const [down, press] = usePress();
  const go = useCallback(() => {
    if (showing) return scene.hurry();
    if (busy || !till.bet(bet)) return;
    setBusy(true);
    press();
  }, [showing, scene, busy, till, bet, press]);
  const pick = (f: Film) => {
    if (scene.phase !== 'pick' || !till.move(`film:${f}`)) return;
    last.current = f;
    scene.pick(f);
  };

  // Space presses the big button; at the posters only the arrows lead to one, so nobody who
  // hurries picks a film without wanting to.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (phase !== 'pick' || (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') || e.defaultPrevented) return;
      e.preventDefault();
      posters.current[e.code === 'ArrowLeft' ? 'western' : 'monster']?.focus();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [phase]);

  const at = useMemo(() => (f: Film): CSSProperties => ({ left: u(POSTER.x[f] - POSTER.w / 2), top: u(POSTER.y - POSTER.h / 2), width: u(POSTER.w), height: u(POSTER.h) }), []);
  return (
    <Machine back='late-show' scene={scene} name='The Late Show' purse={till.shown.purse} calm={phase === 'starting' || phase === 'rolling'} why={busy ? null : why} onGo={phase === 'pick' ? undefined : go} onInfo={onInfo} onClose={onClose}
      desk={phase === 'pick' || phase === 'opening' ? null : <Bet value={bet} all={BETS} onChange={setBet} off={busy} />}
      go={!showing ? <Slab tone='yellow' data-first sound='none' className={down ? 'is-down' : ''} aria-disabled={(busy && !down) || !!why} onClick={go}>Roll it</Slab>
        : phase === 'pick' ? null : <Slab tone='yellow' data-first className='cas-quick' aria-label='Faster' onClick={go}><svg viewBox='0 0 46 38' aria-hidden='true'><path d='M2 4.500C2 2 4.500.800 6.600 2.200L22 13.500V4.500C22 2 24.500.800 26.600 2.200L43.500 15.800C45.700 17.500 45.700 20.500 43.500 22.200L26.600 35.800C24.500 37.200 22 36 22 33.500V24.500L6.600 35.800C4.500 37.200 2 36 2 33.500Z' /></svg></Slab>}>
      {showing && phase !== 'pick' && <button type='button' className='cas-poster' tabIndex={-1} aria-hidden='true' style={{ left: 0, top: 0, width: '100%', height: u(690) }} onClick={go} />}
      {phase === 'pick' && FILMS.map((f) => (
        <button key={f} type='button' className='cas-poster' style={at(f)} aria-label={`${FILM_NAMES[f][0]}. ${FILM_NAMES[f][1]}.`} ref={(el) => { posters.current[f] = el ?? undefined; }}
          onPointerEnter={() => scene.look(f)} onPointerLeave={() => scene.look(null)} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) scene.look(f); }} onBlur={() => scene.look(null)} onClick={() => pick(f)} />
      ))}
      {children}
    </Machine>
  );
}
