// Dev-only: every name font on the real 3D name tag, at 5, 20 and 40 m, in the
// pixels a 1080p player sees (/cardlab?show=tags). The last column is the 20 m
// one, three times larger.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { DEFAULT_FOV } from '../game/constants';
import { NAME_FONTS } from '../game/card-parts';
import { NAME_COLORS } from '../game/cosmetics';
import type { RemotePlayerSnapshot } from '../game/net';
import { RemotePlayer } from '../game/remote-player';
import { nameFace } from './name-font';

const NAMES = ['pancake', 'Quiet Goose', 'jager_92', 'WWWWWWWWWW', 'iillii', 'Mr. Biscuit'];
const SHOTS = [
  { m: 5, w: 250, zoom: 1, y: 1.75 },
  { m: 20, w: 90, zoom: 1, y: 1.6 },
  { m: 40, w: 60, zoom: 1, y: 1.3 },
  { m: 20, w: 90, zoom: 3, y: 1.9 },
];
const ROW = 150;

export default function TagLab() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    let dead = false;
    void (async () => {
      const same = new URLSearchParams(location.search).get('same');
      for (const f of NAME_FONTS) nameFace(f.id);
      while (NAME_FONTS.some((f) => f.face && !nameFace(f.id))) await new Promise((r) => setTimeout(r, 50));
      if (dead) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#9fb4c2');
      scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6358, 1.6));
      const sun = new THREE.DirectionalLight(0xfff0d8, 2);
      sun.position.set(3, 8, 5);
      scene.add(sun);
      const cam = new THREE.PerspectiveCamera(DEFAULT_FOV, 1920 / 1080, 0.05, 200);
      cam.position.set(0, 1.6, 0);
      cam.updateMatrixWorld();
      NAME_FONTS.forEach((f, i) => {
        const p = new RemotePlayer(`t${i}`, same ?? NAMES[i % NAMES.length], scene, { kind: 'combatant' });
        const color = NAME_COLORS[(i * 3) % NAME_COLORS.length].id;
        const snap = {
          id: `t${i}`, name: '', pos: { x: 0, y: 0, z: 0 }, yaw: Math.PI, pitch: 0, frags: 0, deaths: 0, invulnMs: 0, team: null,
          hat: 'hat.none', unusual: 'unusual.none', emote: 'emote.cheer', nameColor: color, spawnEffect: 'spawn.beam', title: 'title.none',
          railColor: 'rail.cyan', railgunFinish: 'railgun.default', crosshair: '', ping: 0, admin: false, verified: false, receivedAt: 0,
          looks: { nameFont: { d: f.id }, nameColor: { d: color } },
        } as unknown as RemotePlayerSnapshot;
        const row = document.createElement('div');
        row.style.cssText = `display:flex;align-items:center;gap:6px;height:${ROW + 4}px;color:#fff4dc;font:600 14px sans-serif`;
        row.innerHTML = `<span style="flex:0 0 90px">${f.name}</span>`;
        for (const s of SHOTS) {
          snap.pos.z = -s.m;
          p.apply(snap, 0.016);
          const h = Math.round(ROW / s.zoom);
          // The tag's place on a 1920x1080 screen, cut out at its true size.
          const at = new THREE.Vector3(0, s.y, -s.m).project(cam);
          renderer.setPixelRatio(s.zoom);
          renderer.setSize(s.w, h, false);
          cam.setViewOffset(1920, 1080, 960 - s.w / 2, (1 - at.y) * 540 - h / 2, s.w, h);
          renderer.render(scene, cam);
          cam.clearViewOffset();
          const c = document.createElement('canvas');
          c.width = s.w * s.zoom;
          c.height = h * s.zoom;
          c.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
          row.append(c);
        }
        el.append(row);
        p.dispose(scene);
      });
      renderer.dispose();
      el.dataset.ready = 'true';
    })();
    return () => {
      dead = true;
    };
  }, []);
  return <div ref={host} id='lab' style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 16, width: 1610, padding: 12, background: '#3b4148' }} />;
}
