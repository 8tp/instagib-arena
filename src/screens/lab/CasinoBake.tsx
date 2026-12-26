// Bakes one picture of the casino: ?uilab=casinobake&what=late-show&n=72. Then window.__baked holds it.
import { useEffect, useState } from 'react';
import { kitFontReady } from '../../juice/kit-font';
import { RECIPES } from './casino-bake';
import { Oven } from './casino-bake/oven';

export default function CasinoBake() {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let oven: Oven | null = null;
    const bake = async (what: string, n?: number) => {
      await Promise.all([kitFontReady('big', 'THE LATE'), kitFontReady('text', 'BOLT')]);
      oven ??= new Oven();
      const { make, shot } = RECIPES[what];
      const got = await oven.shoot(await make(), { ...shot, n: n ?? shot.n });
      setUrl(got.url);
      return got;
    };
    Object.assign(window, { __bake: bake, __names: Object.keys(RECIPES) });
    const q = new URLSearchParams(window.location.search);
    if (q.has('what')) void bake(q.get('what')!, Number(q.get('n')) || undefined);
  }, []);
  return <img src={url || undefined} alt='' style={{ maxWidth: '100%', maxHeight: '100%' }} />;
}
