// The Parting Shot "Swallowed": the whole picture is drawn into a hole in its middle, turning, and
// comes back out of it. One flat picture over everything else in the scene, made of what is there.
import * as THREE from 'three';

const SEC = 0.95; // as long as ui/kill-screen.tsx
const FRAG = `
uniform sampler2D map; uniform float pull; uniform float turn; uniform float aspect; varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float r = length(p), near = exp(-r * 2.3), hole = 0.2 * pull;
  float a = turn * near * near * 9.0 + turn * 0.5;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p * (1.0 + pull * (0.35 + 1.5 * near));
  vec2 uv = q / vec2(aspect, 1.0) + 0.5;
  vec2 out2 = max(abs(uv - 0.5) - 0.5, 0.0);
  vec3 c = texture2D(map, 1.0 - abs(1.0 - abs(uv))).rgb;
  float arm = 0.5 + 0.5 * sin(atan(p.y, p.x) * 3.0 + log(r + 0.03) * 7.0 + turn * 5.0);
  c *= mix(1.0, 0.45 + 0.75 * arm, pull * smoothstep(0.75, 0.2, r));
  c *= exp(-length(out2) * 5.0) * mix(1.0, smoothstep(hole * 0.55, hole * 1.5, r), step(0.001, pull));
  c += vec3(0.35, 0.2, 0.75) * pull * 0.35 * smoothstep(hole * 0.6, hole, r) * smoothstep(hole * 2.2, hole, r);
  gl_FragColor = vec4(c, 1.0);
}`;

export class Swallow {
  private readonly u = { map: { value: null as THREE.Texture | null }, pull: { value: 0 }, turn: { value: 0 }, aspect: { value: 1 } };
  readonly group = new THREE.Group();
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: this.u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG,
    transparent: true, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  private readonly size = new THREE.Vector2();

  constructor(scene: THREE.Scene) {
    this.group.renderOrder = 2; // after the effects, which come after the grade (replay-grade.ts)
    this.quad.frustumCulled = false;
    this.quad.userData.shared = true; // (freed in here)
    this.quad.userData.noShadow = true;
    this.quad.onBeforeRender = (r) => this.take(r);
    this.group.visible = false;
    this.group.add(this.quad);
    scene.add(this.group);
  }

  private take(r: THREE.WebGLRenderer) {
    const to = r.getRenderTarget();
    const { x: w, y: h } = to ? this.size.set(to.width, to.height) : r.getDrawingBufferSize(this.size);
    const type = to ? to.texture.type : THREE.UnsignedByteType;
    let t = this.u.map.value as THREE.FramebufferTexture | null;
    if (!t || t.image.width !== w || t.image.height !== h || t.type !== type) {
      t?.dispose();
      t = this.u.map.value = new THREE.FramebufferTexture(w, h);
      t.type = type;
      t.minFilter = t.magFilter = THREE.LinearFilter;
    }
    this.u.aspect.value = w / h;
    r.copyFramebufferToTexture(t);
  }

  /** `sec` of the killcam. */
  set(sec: number) {
    const s = Math.max(0, sec) / SEC, ease = (t: number) => t * t * (3 - 2 * t);
    const pull = s < 0.44 ? ease(s / 0.44) : 1 - ease(Math.min(1, (s - 0.44) / 0.5));
    this.group.visible = pull > 0.002;
    this.u.pull.value = pull;
    this.u.turn.value = pull;
  }

  clear() {
    this.group.visible = false;
  }

  dispose() {
    this.group.removeFromParent();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
    this.u.map.value?.dispose();
  }
}
