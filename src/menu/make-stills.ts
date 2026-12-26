// Dev tool: open /play?stills on the dev server and every arena's shipped
// pictures (ui/map-stills.ts) are drawn again and saved to src/assets/maps.

import * as THREE from 'three';
import { applyMapShadowFlags, createRenderer, createScene, PostFxPipeline } from '../game/renderer';
import { buildMapMesh, mapById, MAPS, type ArenaMap } from '../game/map';
import { doorsOf } from '../game/doors/handle';
import { poolOf } from '../game/water/pool-handle';
import { loadLightmap } from '../game/world/prebaked';
import { planOrbits, type Shot } from './orbits';

const SIZES = [
  { ext: 'webp', w: 1280, h: 720, q: 0.78 },
  { ext: 'card.webp', w: 480, h: 270, q: 0.72 },
];
const FOV = 58; // cinematic, not the 90° gameplay FOV
const AT = 0.3; // how far along its orbit the picture is taken

function aim(s: Shot, cam: THREE.PerspectiveCamera) {
  const t = AT * 24;
  const a = s.a0 + s.span * (AT * AT * (3 - 2 * AT) * 0.35 + AT * 0.65);
  cam.position.set(s.cx + Math.cos(a) * s.rx, s.y + Math.sin(t * 0.21) * 0.22, s.cz + Math.sin(a) * s.rz);
  cam.lookAt(s.target.x + Math.sin(t * 0.09) * 1.6, s.target.y + Math.sin(t * 0.13) * 0.25, s.target.z + Math.cos(t * 0.07) * 1.6);
}

// Last resort when no orbit is clean: the spawn, raised, looking across.
function spawnShot(map: ArenaMap): Shot {
  const b = map.bounds;
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const sp = map.spawn;
  const r = Math.max(0.5, Math.hypot(sp.x - cx, sp.z - cz));
  return { cx, cz, rx: r, rz: r, y: sp.y + 2.6, a0: Math.atan2(sp.z - cz, sp.x - cx), span: 0.001, target: { x: cx, y: 1, z: cz } };
}

// One frame of an arena, on a renderer of its own. (Nothing in it is freed but
// the renderer: the tab is closed when the pictures are done.)
async function draw(id: string): Promise<HTMLCanvasElement> {
  const { w, h } = SIZES[0];
  const map = mapById(id);
  await loadLightmap(id);
  const canvas = document.createElement('canvas');
  const renderer = createRenderer(canvas);
  const scene = createScene(renderer);
  const cam = new THREE.PerspectiveCamera(FOV, w / h, 0.1, 1000);
  const post = new PostFxPipeline(renderer, scene, cam);
  post.setShadowMapSize(1024);
  post.setOptions({ bloom: true, shadows: true, aa: false, vignette: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  post.setPixelRatio(1);
  post.setSize(w, h);
  const mesh = buildMapMesh(map);
  applyMapShadowFlags(mesh, map);
  scene.add(mesh);
  await Promise.all([poolOf(mesh)?.ready, doorsOf(mesh)?.ready]);
  aim(planOrbits(map)[0] ?? spawnShot(map), cam);
  post.render();
  // Copied out in the same task as the render (no preserveDrawingBuffer).
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext('2d')?.drawImage(canvas, 0, 0);
  post.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return copy;
}

export async function makeStills(): Promise<void> {
  for (const { id } of MAPS) {
    const full = await draw(id);
    for (const s of SIZES) {
      const c = document.createElement('canvas');
      c.width = s.w;
      c.height = s.h;
      const g = c.getContext('2d');
      if (!g) return;
      g.imageSmoothingQuality = 'high';
      g.drawImage(full, 0, 0, s.w, s.h);
      const blob = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/webp', s.q));
      const res = await fetch(`/__stills/${id}.${s.ext}`, { method: 'POST', body: blob });
      if (!res.ok) throw new Error(`could not save ${id}`);
    }
  }
  document.title = 'stills saved';
}
