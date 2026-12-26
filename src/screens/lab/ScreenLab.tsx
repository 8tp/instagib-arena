// ?uilab=screen: the Plaza's big screen by itself, with people in its light.
// &people=8 (dancing, walking, jumping) &low &nofilm &noshadows; &pose=wave &yaw=90 &pitch=30
// &hat=hat.tophat &gun: one person, standing still at &far=8 metres from the lens
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { attachRailgun } from '../../game/character/gun';
import { CharacterAnimator } from '../../game/character-anim';
import { Character, SKIN_PALETTE } from '../../game/character/character';
import type { AnyEmoteKind } from '../../game/emotes';
import { FILM } from '../../game/hub/film';
import { BigScreen, SCREEN_DEFAULT, SCREEN_LOW, type ScreenPlace } from '../../game/hub/screen';
import { applyWorldAtmosphere, createRenderer, createScene, PostFxPipeline, type WorldAtmosphere } from '../../game/renderer';
import { BodyGear } from '../../game/look-runtime';

const PLACE: ScreenPlace = { at: { x: 0, y: 9.3, z: -36 }, yaw: Math.PI, w: 40, h: 18.2, lens: { x: 0, y: 0.35, z: 0 } };
const NIGHT: WorldAtmosphere = {
  id: 'screen-lab', exposure: 0.95, background: 0x1d1a33, fog: { color: 0x2a2440, near: 60, far: 240 },
  sky: { mode: 'lab', top: 0x15132a, horizon: 0x4a3350 }, sun: { dir: [0.4, 0.7, 0.6], color: 0xbfc8ff, intensity: 0.9 },
  hemi: { sky: 0x8d95c8, ground: 0x4a4458, intensity: 0.8 }, fill: { dir: [-0.575, 0.69, -0.46], color: 0xffb070, intensity: 0.5 }, envIntensity: 0.4,
};
const HATS = ['hat.tophat', 'hat.party', 'hat.catears', 'hat.chef', 'hat.pirate', 'hat.cowboy', 'hat.viking'];
const MOVES: (AnyEmoteKind | null)[] = ['dance', null, 'wave', null, 'airguitar', null, 'robot', 'cheer'];

export type ScreenLabStats = { update: number[]; render: number[]; pass: boolean[]; cast: number; calls: number };

export default function ScreenLab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const low = q.has('low');
    const el = canvas.current!;
    const renderer = createRenderer(el, !low);
    const scene = createScene(renderer);
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
    camera.position.set(2.5, 2.6, 7);
    camera.lookAt(0, 6.4, -30);
    if (q.has('front')) { // the picture fills the window
      camera.fov = 26;
      camera.position.set(0, 9.3, 4);
      camera.lookAt(0, 9.3, -36);
    }
    const post = new PostFxPipeline(renderer, scene, camera);
    post.setOptions(low ? { bloom: false, shadows: false, aa: false, vignette: false } : {});
    applyWorldAtmosphere(scene, NIGHT);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x3a3f4c, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const screen = new BigScreen(PLACE, FILM, { ...(low ? SCREEN_LOW : SCREEN_DEFAULT), ...(q.has('nofilm') && { film: false }), ...(q.has('film') && { film: true }), ...(q.has('noshadows') && { shadows: false }) });
    if (!q.has('noscreen')) scene.add(screen.group);
    const pose = q.get('pose');
    const count = pose !== null ? 1 : Number(q.get('people') ?? 8);
    const people = Array.from({ length: count }, (_, i) => {
      const ch = new Character({ colorHex: SKIN_PALETTE[i % SKIN_PALETTE.length], far: true });
      const gun = pose === null || q.has('gun') ? attachRailgun(ch, undefined, 'far') : null;
      const anim = new CharacterAnimator(ch, { driveYaw: true, holdGun: !!gun });
      const gear = new BodyGear(ch.sockets.headTop);
      gear.setLook('hat', pose === null ? { d: HATS[i % HATS.length] } : q.get('hat') ? { d: q.get('hat')! } : undefined);
      if (pose === null && i % 3 === 0) gear.setLook('back', { d: 'back.cape.crimson' });
      scene.add(ch.root);
      const row = Math.floor(i / 6);
      const at = new THREE.Vector3(((i % 6) - Math.min(5, count - 1) / 2) * 0.95 * (1 + row * 0.25), 0, -5.6 - row * 1.9);
      return { ch, anim, gear, at, pos: at.clone(), move: MOVES[i % MOVES.length] };
    });
    const stats: ScreenLabStats = { update: [], render: [], pass: [], cast: 0, calls: 0 };
    (window as unknown as { __screen: unknown }).__screen = { screen, stats, renderer, post };
    const step = (dt: number, t: number) => {
      for (const [i, p] of people.entries()) {
        if (pose !== null) {
          p.pos.set(Number(q.get('x') ?? 0), 0, -Number(q.get('far') ?? 8));
          p.anim.update({ dt, yaw: (Number(q.get('yaw') ?? 0) * Math.PI) / 180, pitch: (Number(q.get('pitch') ?? 0) * Math.PI) / 180, pos: p.pos });
          if (pose) p.anim.setEmoteTime(Number(q.get('t') ?? 1), 1);
        } else {
          // Those without a dance walk to and fro and jump.
          const u = t * 1.6 + i;
          const walk = p.move === null;
          p.pos.set(p.at.x + (walk ? Math.sin(u) * 1.6 : 0), walk ? Math.max(0, Math.sin(u * 2.3)) * 1.1 : 0, p.at.z);
          p.anim.update({ dt, yaw: walk ? (Math.cos(u) > 0 ? -Math.PI / 2 : Math.PI / 2) : i, pitch: 0, pos: p.pos });
        }
        p.ch.root.position.copy(p.pos);
        p.gear.update(dt);
      }
    };
    for (const p of people) if (pose === null ? p.move : pose) p.anim.playEmote((pose || p.move) as AnyEmoteKind, true);
    const size = () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      post.setSize(window.innerWidth, window.innerHeight);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };
    size();
    window.addEventListener('resize', size);
    let raf = 0;
    let gone = false;
    let last = performance.now();
    const all = people.map((p) => p.ch);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      step(dt, now / 1000);
      const before = screen.passes;
      const a = performance.now();
      if (!q.has('noscreen')) screen.update(dt, all, renderer);
      const b = performance.now();
      post.render();
      stats.update.push(b - a);
      stats.render.push(performance.now() - b);
      stats.pass.push(screen.passes > before);
      stats.cast = screen.cast;
      stats.calls = renderer.info.render.calls;
    };
    const go = () => {
      if (!gone) raf = requestAnimationFrame(frame);
    };
    if (q.has('cold')) go();
    else void screen.warm(renderer, scene, camera, all[0]).then(go, go);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      screen.dispose();
      post.dispose();
      renderer.dispose();
    };
  }, []);
  return <canvas ref={canvas} style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh' }} />;
}
