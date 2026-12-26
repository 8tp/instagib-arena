// Somebody's run at the weekly challenge, through their eyes.
import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../../app-types';
import { apiFetch } from '../../backend';
import { decodeReplay } from '../../game/replay-codec';
import { ReplayViewer, type ReplayViewerState } from '../../game/replay-viewer';
import { loadLightmap } from '../../game/world/prebaked';
import { Page, Pick, Slab, Track } from '../../kit';
import { Nothing } from '../Ladder';
import { runTime } from '../words';
import './film.css';

const SPEEDS = [{ id: 0.5, label: 'Half' }, { id: 1, label: 'Normal' }, { id: 2, label: 'Double' }] as const;
const HIDE_MS = 2500; // the controls, while it plays and the mouse rests

export default function Film({ of, name, settings, onBack }: { of: string; name: string; settings: Settings; onBack: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<ReplayViewer | null>(null);
  const [now, setNow] = useState<ReplayViewerState | null>(null);
  const [away, setAway] = useState(false);
  const [n, again] = useState(0);
  const [quiet, setQuiet] = useState(false);
  const looks = useRef(settings); // as they were when it began

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let here = true;
    let v: ReplayViewer | null = null;
    void (async () => {
      const r = await apiFetch(`/api/challenge/weekly/replay?player=${encodeURIComponent(of)}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error(String(r.status));
      const film = decodeReplay(await r.arrayBuffer());
      await loadLightmap(film.mapId);
      if (!here) return;
      v = new ReplayViewer(el, film, (s) => here && setNow(s), looks.current);
      viewer.current = v;
      await v.start();
      if (here) v.play();
    })().catch(() => here && setAway(true));
    return () => {
      here = false;
      v?.dispose();
      viewer.current = null;
    };
  }, [of, n]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest?.('button')) return;
      e.preventDefault();
      viewer.current?.togglePlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const playing = !!now?.playing;
  useEffect(() => {
    let t = 0;
    const wake = () => {
      setQuiet(false);
      window.clearTimeout(t);
      if (playing) t = window.setTimeout(() => setQuiet(true), HIDE_MS);
    };
    wake();
    for (const e of ['pointermove', 'pointerdown', 'keydown']) window.addEventListener(e, wake);
    return () => {
      window.clearTimeout(t);
      for (const e of ['pointermove', 'pointerdown', 'keydown']) window.removeEventListener(e, wake);
    };
  }, [playing]);

  const ready = !!now?.ready;
  const long = Math.max(0.1, now?.duration ?? 0);
  return (
    <Page title={name} onBack={onBack} className={`e-page ${quiet && ready ? 'is-quiet' : ''}`}
      right={ready && <Slab sym='screen' className='e-full' onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}>Fullscreen</Slab>}>
      <canvas ref={canvas} key={n} className={ready ? 'is-on' : ''} />
      {!ready && <Nothing state={away ? 'away' : 'loading'} onRetry={() => { setAway(false); again((x) => x + 1); }} />}
      {ready && now && (
        <div className='e-bar k-x'>
          <Slab sym={playing ? undefined : 'play'} className='e-go' aria-label={playing ? 'Pause' : 'Play'} onClick={() => viewer.current?.togglePlay()}>{playing ? <i className='e-pause' /> : null}</Slab>
          <span>{runTime(now.t * 1000)}</span>
          <Track label='Time' min={0} max={long} step={0.05} value={Math.min(now.t, long)} onChange={(t) => viewer.current?.seek(t)} show={(t) => runTime(t * 1000)} />
          <span>{runTime(long * 1000)}</span>
          <Pick label='Speed' value={now.speed} choices={SPEEDS} onChange={(s) => viewer.current?.setSpeed(s)} />
        </div>
      )}
    </Page>
  );
}
