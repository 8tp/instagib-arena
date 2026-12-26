// ?juicelab=spots&map=deepend : the results row on a map's spot, or on others to
// compare: window.__juice.stand(x, y, z, yaw in degrees, exposure).
import { useEffect, useRef } from 'react';
import { EffectsManager } from '../../game/effects';
import { loadLightmap } from '../../game/world/prebaked';
import { rowOf } from '../../screens/results/rules';
import { RowStage } from '../../screens/results/row-stage';
import { SPOTS, type RowSpot } from '../../screens/results/spots';
import { run } from '../loop';
import { Street } from '../stage/street';
import { lab, labLow, labQuery } from './handle';
import { hostOf } from './row-host';
import { MATCHES } from './sample-match';

export default function SpotsLab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const map = labQuery.get('map') ?? 'nuketown';
    let stage: RowStage | null = null;
    let street: Street | null = null;
    let stop = () => {};
    let gone = false;
    void loadLightmap(map).then(async () => {
      if (gone) return;
      street = new Street(canvas.current!, labLow, map);
      const spot: RowSpot = SPOTS[map] ?? { at: [0, 0, 0], yaw: 0 };
      stage = new RowStage(hostOf(street, new EffectsManager()), spot, rowOf(MATCHES[labQuery.get('show') ?? 'fifth'].match));
      await stage.ready;
      if (gone) return;
      stage.open();
      stage.rise(Infinity);
      stop = run((dt) => {
        stage?.step(dt);
        street?.render();
      });
      lab.stand = (x: unknown, y: unknown, z: unknown, yaw: unknown, exposure?: unknown) =>
        stage?.stand({ at: [Number(x), Number(y), Number(z)], yaw: (Number(yaw) * Math.PI) / 180, exposure: exposure ? Number(exposure) : undefined });
      lab.ready = true;
    });
    return () => {
      gone = true;
      stop();
      stage?.dispose();
      street?.dispose();
    };
  }, []);
  return <canvas ref={canvas} className='jl-canvas' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />;
}
