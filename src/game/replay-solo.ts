// A robot drawn alone, with nothing behind it: onto the clear canvas in front of
// a picture on the page (the full-screen moments), or into a small picture of its
// own (heads, busts).
//
// With the post chain on, the materials are drawn as they are in play, into a
// float buffer, and a last pass does what the chain's own would (tone, sRGB). With
// it off they do that themselves. Either way every program is one that exists.
//
// And, with the chain on, into the world's picture with smooth edges (the killcam).

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = `
precision highp float;
uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// Light without anything solid (a glow over nothing) keeps its brightness.
const FRAG = `
precision highp float;
uniform sampler2D map; uniform float done; varying vec2 vUv;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  if (done > 0.5) { gl_FragColor = t; return; }
  float a = clamp(t.a, 0.0, 1.0);
  float k = max(a, 0.2);
  gl_FragColor = vec4(sRGBTransferOETF(vec4(ACESFilmicToneMapping(t.rgb / k), 1.0)).rgb * k, a);
}`;

// A target the materials treat like the canvas: they do tone and sRGB themselves.
export function canvasLike(w: number, h: number, samples = 0): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', samples });
  (rt as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  return rt;
}

export class Solo {
  private readonly mat = new THREE.RawShaderMaterial({
    uniforms: { map: { value: null }, done: { value: 0 }, toneMappingExposure: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly quad = new FullScreenQuad(this.mat);
  private wide: THREE.WebGLRenderTarget | null = null;
  private near: THREE.WebGLRenderTarget | null = null;
  private small: { composed: boolean; rt: THREE.WebGLRenderTarget } | null = null;
  private readonly was = new THREE.Color();
  private readonly size = new THREE.Vector2();

  // The last pass's program, ahead of its first use.
  async warm(r: THREE.WebGLRenderer) {
    const geo = new THREE.PlaneGeometry(2, 2);
    await r.compileAsync(new THREE.Mesh(geo, this.mat), new THREE.PerspectiveCamera());
    geo.dispose();
  }

  // Clear canvas, robot on it. `left`: the share of the width that stays empty (so
  // the buffer needs only the rest).
  toCanvas(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, composed: boolean, left: number) {
    r.getSize(this.size);
    const { x: w, y: h } = this.size;
    this.clear(r, () => {
      if (!composed) {
        r.render(scene, cam);
        return;
      }
      const pr = r.getPixelRatio();
      const x0 = Math.floor(w * left);
      const bw = Math.ceil((w - x0) * pr);
      const bh = Math.ceil(h * pr);
      const samples = pr > 1.5 ? 2 : 4;
      if (!this.wide || this.wide.width !== bw || this.wide.height !== bh || this.wide.samples !== samples) {
        this.wide?.dispose();
        this.wide = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, samples });
      }
      const ox = cam.view?.offsetX ?? 0;
      const oy = cam.view?.offsetY ?? 0;
      cam.setViewOffset(w, h, ox + x0, oy, w - x0, h);
      r.setRenderTarget(this.wide);
      r.clear();
      r.render(scene, cam);
      cam.setViewOffset(w, h, ox, oy, w, h);
      r.setRenderTarget(null);
      r.setViewport(x0, 0, w - x0, h);
      this.develop(r, this.wide);
      r.setViewport(0, 0, w, h);
    });
  }

  // Into the picture the chain is making, over what is there. The chain's buffer has
  // one sample per pixel. A face seen almost edge-on (the ledge of a sole, the
  // chamfer of a rail) is thinner than that and at its brightest, so every few pixels
  // one hit it: a row of white dots. Here it is drawn with four: columns `x0` to `x1`
  // (0..1 of the width) are copied out, drawn over and copied back.
  intoPicture(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, x0: number, x1: number) {
    const to = r.getRenderTarget()!;
    const { width: w, height: h } = to;
    const from = Math.max(0, Math.floor(w * x0));
    const bw = Math.min(w - from, Math.ceil((w * (x1 - x0)) / 64) * 64);
    if (bw <= 0) return;
    if (!this.near || this.near.width !== bw || this.near.height !== h) {
      this.near?.dispose();
      this.near = new THREE.WebGLRenderTarget(bw, h, { type: THREE.HalfFloatType, samples: h > 1300 ? 2 : 4 });
    }
    const { near } = this;
    near.viewport.set(-from, 0, w, h);
    r.setRenderTarget(near);
    this.develop(r, to, true);
    near.viewport.set(0, 0, bw, h);
    r.setRenderTarget(near);
    r.clearDepth();
    cam.setViewOffset(w, h, from, 0, bw, h);
    r.render(scene, cam);
    cam.clearViewOffset();
    to.viewport.set(from, 0, bw, h);
    r.setRenderTarget(to);
    this.develop(r, near, true);
    to.viewport.set(0, 0, w, h);
    r.setRenderTarget(to);
  }

  // An empty canvas: the page shows through.
  empty(r: THREE.WebGLRenderer) {
    this.clear(r, () => {});
  }

  // One small picture, for the page. Drawn in a corner of the canvas and copied
  // from there, all on the graphics card: reading it back would make the frame wait
  // for everything the card still has to do. So only right before the canvas is
  // drawn over (see Game.render).
  toPicture(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, composed: boolean, w: number, h: number): HTMLCanvasElement {
    const s = this.small;
    if (!s || s.rt.width !== w || s.rt.height !== h || s.composed !== composed) {
      s?.rt.dispose();
      this.small = { composed, rt: composed ? new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }) : canvasLike(w, h, 4) };
    }
    const { rt } = this.small!;
    const from = r.domElement;
    const k = Math.min(1, from.width / w, from.height / h); // (a small window: a coarser picture)
    const [cw, ch] = [Math.floor(w * k), Math.floor(h * k)];
    const target = r.getRenderTarget();
    const pr = r.getPixelRatio();
    this.clear(r, () => {
      r.setRenderTarget(rt);
      r.clear();
      r.render(scene, cam);
      r.setRenderTarget(null);
      r.setViewport(0, 0, cw / pr, ch / pr);
      this.develop(r, rt, !composed);
    }, false);
    r.getSize(this.size);
    r.setViewport(0, 0, this.size.x, this.size.y);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')?.drawImage(from, 0, from.height - ch, cw, ch, 0, 0, w, h);
    r.setRenderTarget(target);
    return c;
  }

  // `done`: the materials did tone and sRGB already, it is only copied.
  private develop(r: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, done = false) {
    this.mat.uniforms.done.value = done ? 1 : 0;
    this.mat.uniforms.map.value = from.texture;
    this.mat.uniforms.toneMappingExposure.value = r.toneMappingExposure;
    const auto = r.autoClear;
    r.autoClear = false;
    this.quad.render(r);
    r.autoClear = auto;
  }

  private clear(r: THREE.WebGLRenderer, draw: () => void, canvas = true) {
    const alpha = r.getClearAlpha();
    r.getClearColor(this.was);
    r.setClearColor(0x000000, 0);
    if (canvas) {
      r.setRenderTarget(null);
      r.clear();
    }
    draw();
    r.setClearColor(this.was, alpha);
  }

  // The full-screen moments are over: the big buffer goes.
  rest() {
    this.wide?.dispose();
    this.wide = null;
  }

  dispose() {
    this.rest();
    this.near?.dispose();
    this.near = null;
    this.small?.rt.dispose();
    this.small = null;
    this.quad.dispose();
    this.mat.dispose();
  }
}
