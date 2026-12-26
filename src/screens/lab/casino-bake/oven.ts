// Bakes the casino's machines and props: small models made of boxes, lit by an evening sky
// and a low sun. Each picture is the mean of many renders with the lights (and the camera, by
// less than a pixel) moved a little, so shadows are soft and corners darken as they do in a
// real model. Dev only; the game loads the finished pictures.
//
// One unit is one pixel of a 1440x810 window at z = 0; y goes up from the middle.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Shot = {
  w: number; // units
  h: number;
  x?: number; // middle of the picture
  y?: number;
  dist?: number; // of the camera from z = 0
  tilt?: number; // camera above (radians)
  turn?: number;
  scale?: number; // pixels per unit
  n?: number;
  sun?: number;
  sky?: number;
  reach?: number; // half the size of what throws shadows
  crop?: boolean;
  mid?: boolean; // measured from the middle of the picture instead of the model's own zero
  from?: [number, number, number]; // the sun
  colors?: [string, string, string]; // sun, sky above, light along the ground
};
export type Baked = { url: string; x: number; y: number; w: number; h: number }; // units; x, y: left and top from the middle of the shot

const quad = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec2 v; ${frag}`,
});
const ADD = quad('uniform sampler2D a; uniform float k; void main(){ gl_FragColor = texture2D(a, v) * k; }', { a: { value: null }, k: { value: 1 } });
ADD.blending = THREE.CustomBlending;
ADD.blendSrc = ADD.blendDst = ADD.blendSrcAlpha = ADD.blendDstAlpha = THREE.OneFactor;
// Bright parts bend instead of being cut off, colors stay as strong as the kit's.
const OUT = quad(`uniform sampler2D a;
  vec3 bend(vec3 c){ vec3 t = max(c - .72, 0.); return min(c, .72) + .28 * (1. - exp(-t / .28)); }
  void main(){ vec4 c = texture2D(a, v); vec3 rgb = c.a > .001 ? c.rgb / c.a : vec3(0.);
    rgb = bend(rgb); rgb = mix(rgb * 12.92, 1.055 * pow(max(rgb, 0.), vec3(1. / 2.4)) - .055, step(.0031308, rgb));
    gl_FragColor = vec4(rgb, min(c.a, 1.)); }`, { a: { value: null } });

let seed = 7;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export const reseed = (n: number) => { seed = n; };
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Oven {
  readonly renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: false });
  private readonly q = new FullScreenQuad();
  readonly env: THREE.Texture;
  private readonly sun = new THREE.DirectionalLight('#ffd3a1', 1);
  private readonly sky = new THREE.DirectionalLight('#ffffff', 1);
  private readonly fill = new THREE.HemisphereLight('#cbb6e6', '#6a4a62', 0.34);

  constructor() {
    const r = this.renderer;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    const p = new THREE.PMREMGenerator(r);
    this.env = p.fromScene(new RoomEnvironment(), 0.03).texture;
    for (const l of [this.sun, this.sky]) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
    }
  }

  async shoot(root: THREE.Object3D, s: Shot): Promise<Baked> {
    const { renderer: r, sun, sky } = this;
    const k = s.scale ?? 2;
    const [w, h] = [Math.round(s.w * k), Math.round(s.h * k)];
    const n = s.n ?? 72;
    const dist = s.dist ?? 2400;
    const [x, y] = [s.x ?? 0, s.y ?? 0];
    const scene = new THREE.Scene();
    scene.environment = this.env;
    scene.environmentIntensity = 0.22;
    scene.add(root, this.fill, sun, sun.target, sky, sky.target);
    const reach = s.reach ?? Math.max(s.w, s.h) * 0.62;
    for (const l of [sun, sky]) {
      Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 8 });
      l.shadow.camera.updateProjectionMatrix();
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = reach / 700;
      l.target.position.set(x, y, 0);
    }
    const cam = new THREE.PerspectiveCamera(1, 1, dist * 0.2, dist * 3);
    const eye = new THREE.Vector3(0, 0, dist).applyEuler(new THREE.Euler(-(s.tilt ?? 0), s.turn ?? 0, 0, 'YXZ'));
    // The picture's middle may lie off the camera's axis: the front stays flat, sides still show.
    cam.position.copy(eye);
    cam.lookAt(0, 0, 0);
    const near = cam.near / dist;
    const one = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    const sum = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false });
    const out = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
    r.setClearColor(0, 0);
    r.setRenderTarget(sum);
    r.clear();
    await r.compileAsync(scene, cam);
    const [warm, high, ground] = s.colors ?? ['#ffd3a1', '#cdb9ff', '#ffb794'];
    sun.color.set(warm);
    const low = new THREE.Vector3(...(s.from ?? [-0.62, 0.82, 0.9])).normalize();
    const d = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const [a, b, c, e] = [halton(i + 1, 2), halton(i + 1, 3), halton(i + 1, 5), halton(i + 1, 7)];
      const [ox, oy] = [(a - 0.5) / k, (b - 0.5) / k];
      cam.projectionMatrix.makePerspective((x - s.w / 2 + ox) * near, (x + s.w / 2 + ox) * near, (y + s.h / 2 + oy) * near, (y - s.h / 2 + oy) * near, cam.near, cam.far, THREE.WebGLCoordinateSystem);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      // The sun is wide and low, so its shadows are soft at the end.
      const [ra, rr] = [c * Math.PI * 2, Math.sqrt(e) * 0.13];
      d.copy(low).add(new THREE.Vector3(Math.cos(ra) * rr, Math.sin(ra) * rr, 0)).normalize();
      sun.position.copy(sun.target.position).addScaledVector(d, reach * 4);
      sun.intensity = (s.sun ?? 1) * 2.5;
      // The sky: violet above, orange along the ground, both sides.
      const [az, up] = [(b - 0.5) * Math.PI * 1.15, Math.asin(-0.35 + 1.33 * a)];
      d.set(Math.sin(az) * Math.cos(up), Math.sin(up), Math.cos(az) * Math.cos(up));
      sky.position.copy(sky.target.position).addScaledVector(d, reach * 4);
      const t = THREE.MathUtils.clamp(d.y * 1.4 + 0.1, 0, 1);
      sky.color.set(ground).lerp(new THREE.Color(high), t);
      sky.intensity = (s.sky ?? 1) * 2.6;
      r.setRenderTarget(one);
      r.clear();
      r.render(scene, cam);
      ADD.uniforms.a.value = one.texture;
      ADD.uniforms.k.value = 1 / n;
      this.q.material = ADD;
      r.setRenderTarget(sum);
      r.autoClear = false;
      this.q.render(r);
      r.autoClear = true;
      if (i % 8 === 7) await new Promise((f) => setTimeout(f));
    }
    OUT.uniforms.a.value = sum.texture;
    this.q.material = OUT;
    r.setRenderTarget(out);
    r.clear();
    this.q.render(r);
    const px = new Uint8Array(w * h * 4);
    await r.readRenderTargetPixelsAsync(out, 0, 0, w, h, px);
    r.setRenderTarget(null);
    one.dispose();
    sum.dispose();
    out.dispose();
    scene.remove(root);
    let [x0, y0, x1, y1] = [0, 0, w - 1, h - 1];
    if (s.crop !== false) {
      [x0, y0, x1, y1] = [w, h, -1, -1];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (px[(j * w + i) * 4 + 3] < 3) continue;
        x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j);
      }
    }
    const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];
    const c = document.createElement('canvas');
    [c.width, c.height] = [cw, ch];
    const g = c.getContext('2d')!;
    const img = g.createImageData(cw, ch);
    for (let j = 0; j < ch; j++) {
      const at = ((y1 - j) * w + x0) * 4;
      img.data.set(px.subarray(at, at + cw * 4), j * cw * 4);
    }
    g.putImageData(img, 0, 0);
    const blob = await new Promise<Blob>((f) => c.toBlob((b) => f(b!), 'image/webp', 0.92));
    const url = await new Promise<string>((f) => { const fr = new FileReader(); fr.onload = () => f(fr.result as string); fr.readAsDataURL(blob); });
    const [ox, oy] = s.mid ? [0, 0] : [x, -y];
    return { url, x: x0 / k - s.w / 2 + ox, y: (h - 1 - y1) / k - s.h / 2 + oy, w: cw / k, h: ch / k };
  }
}
