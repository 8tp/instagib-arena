// Gets shader programs ready before anything needs them.
//
// Drawing a material for the first time makes the browser compile its program
// and three.js then asks for the result, which stalls the page until the
// driver is done. So: start every compile first, wait for the driver without
// blocking, then do three's own first-use work in short slices.

import * as THREE from 'three';

type Program = { program?: WebGLProgram; isReady?: () => boolean; getUniforms: () => unknown };
type Drawable = THREE.Object3D & { material: THREE.Material | THREE.Material[]; geometry: THREE.BufferGeometry };

const SLICE_MS = 8;
const DRIVER_LIMIT_MS = 20000;

export const pause = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Lets the browser put a frame on screen (or carries on when the tab is hidden).
export function painted(): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(resolve, 120);
    requestAnimationFrame(() => {
      setTimeout(() => {
        clearTimeout(late);
        resolve();
      }, 0);
    });
  });
}

// Runs `step` over `items`, giving the page a turn every few milliseconds.
export async function inSlices<T>(items: Iterable<T>, step: (item: T) => void, alive: () => boolean): Promise<void> {
  let from = performance.now();
  for (const item of items) {
    if (!alive()) return;
    step(item);
    if (performance.now() - from > SLICE_MS) {
      await pause();
      from = performance.now();
    }
  }
}

// Does work that comes in pieces, giving the page a turn every few milliseconds.
// `gently`: a little per frame, for what is only needed later. It only stops asking
// when nobody wants it any more: the work can be gone on with from there.
export const GENTLE_MS = 2;
export async function inTurns(work: Generator<void>, wanted: () => boolean, gently = false): Promise<void> {
  for (;;) {
    const until = performance.now() + (gently ? GENTLE_MS : SLICE_MS);
    do if (!wanted() || work.next().done) return;
    while (performance.now() < until);
    await (gently ? painted() : pause());
  }
}

function isDrawable(o: THREE.Object3D): o is Drawable {
  const d = o as Partial<THREE.Mesh & THREE.Points & THREE.Line & THREE.Sprite>;
  return !!(d.isMesh || d.isPoints || d.isLine || d.isSprite);
}

// What three builds a program from, besides the material and the lights.
function layout(o: Drawable): string {
  const m = o as Partial<THREE.SkinnedMesh & THREE.InstancedMesh>;
  const g = o.geometry;
  const attributes = g ? Object.keys(g.attributes).sort().join() : '';
  return `${o.type}|${!!m.isSkinnedMesh}|${!!m.isInstancedMesh}|${!!m.instanceColor}|${o.receiveShadow}|${attributes}`;
}

// One object per material and geometry layout under `root`, hidden ones too.
export function distinctDrawables(root: THREE.Object3D): THREE.Object3D[] {
  const seen = new Set<string>();
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (!isDrawable(o) || !o.material) return;
    const kind = layout(o);
    let fresh = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      const key = `${m.uuid}|${kind}`;
      if (!seen.has(key)) fresh = true;
      seen.add(key);
    }
    if (fresh) out.push(o);
  });
  return out;
}

// Resolves when every program started so far can be drawn without a stall. Only
// those: one that somebody else starts while we wait isn't ready when ours are,
// and to ask it anything stops the page until it is.
export async function programsReady(renderer: THREE.WebGLRenderer, alive: () => boolean): Promise<void> {
  const ours = [...((renderer.info.programs ?? []) as unknown as Program[])];
  const until = performance.now() + DRIVER_LIMIT_MS;
  while (alive() && performance.now() < until && ours.some((p) => p.program && p.isReady?.() === false)) await pause(12);
  await gpuIdle(renderer, until);
  await inSlices(ours, (p) => p.program && p.getUniforms(), alive); // no `program`: freed meanwhile
}

// Compiles what `object` draws with and resolves when it can be drawn without a
// stall. (three's compileAsync never resolves if a material is disposed while
// it waits.)
export function compiled(
  renderer: THREE.WebGLRenderer,
  object: THREE.Object3D,
  camera: THREE.Camera,
  scene: THREE.Scene | null = null,
  alive: () => boolean = () => true,
): Promise<void> {
  renderer.compile(object, camera, scene);
  return programsReady(renderer, alive);
}

// What a full-screen pass is drawn with. The attributes are those of three's own
// triangle: a normal would make it a different program.
export const fullScreen = (): THREE.BufferGeometry => new THREE.PlaneGeometry(2, 2).deleteAttribute('normal');

// The same for a picture that is drawn into `target`. A program for the page is
// not the one for a target (tone mapping, colour space): prepared for the wrong
// one, the right one is built on the first draw, and the page waits for the driver.
export function compiledFor(
  renderer: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget,
  object: THREE.Object3D,
  camera: THREE.Camera,
  alive: () => boolean = () => true,
): Promise<void> {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try {
    renderer.compile(object, camera);
  } finally {
    renderer.setRenderTarget(was);
  }
  return programsReady(renderer, alive);
}

// Asking a program about its uniforms waits for everything the GPU still has
// queued, so let it finish first (a fence, checked now and then).
async function gpuIdle(renderer: THREE.WebGLRenderer, until: number): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const fence = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  do await pause(8);
  while (!gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() < until);
  gl.deleteSync(fence);
}
