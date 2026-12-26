// ?juicelab=match&badges=top|low|off&calm&low&teams : a short scripted match on the
// street, seen through your eyes, to look at the in-match feedback. The robots,
// beams and bursts are the game's own; the match itself is made up.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getThumbnail } from '../../game/thumbs';
import { railColorById, railgunFinishById } from '../../game/cosmetics';
import { attachRailgun, disposeRailgun } from '../../game/character/gun';
import { Character } from '../../game/character/character';
import { KillLines, type KillLine } from '../hud/KillLines';
import { MatchFeedback } from '../hud/MatchFeedback';
import type { BadgePlace, JuiceMode, KillBeat, MatchJuice, MatchState } from '../hud/match-juice';
import { ALL_BADGES } from '../hud/badge-art';
import { prepareMatchJuice, sprite } from '../hud/sprites';
import { run } from '../loop';
import { Spring } from '../spring';
import { Actor } from '../stage/actor';
import { StageFx, Street } from '../stage/street';
import { lab, labLow, labQuery } from './handle';
import './lab.css';

type Line = [string, string, boolean?];
type Beat = { t: number; who?: number[]; kills?: KillBeat[]; state?: Partial<MatchState>; lines?: Line[]; voice?: string };
const RIVAL = { name: 'mossy', kills: 17, head: null };
const START: MatchState = { place: 4, kills: 12, limit: 25, streak: 0, rival: { name: 'Juniper', kills: 13, head: null } };
const k10 = { why: 'kill', xp: 10 };
const best = { why: 'streak', xp: 4 };
// The amounts are kill-xp.ts's own, for exactly these kills.
const SCRIPT: Beat[] = [
  { t: 0.6, who: [0], kills: [{ xp: [k10, { why: 'headshot', xp: 10 }, best] }], state: { kills: 13, streak: 1 }, lines: [['biscuit', 'Kettle', true]] },
  { t: 2.1, who: [1], kills: [{ xp: [k10, best, { why: 'double-kill', xp: 5 }], medals: ['mid-air'] }], state: { kills: 14, streak: 2, place: 3, rival: { name: 'Ozzy B', kills: 15, head: null } }, lines: [['biscuit', 'Juniper']], voice: 'double-kill' },
  // Two with one rail: two messages, one badge.
  { t: 4, who: [2, 0], kills: [{ xp: [k10, best, { why: 'multi-kill', xp: 10 }] }, { xp: [k10, best, { why: 'ultra-kill', xp: 20 }] }], state: { kills: 16, streak: 4, place: 2, rival: RIVAL }, lines: [['biscuit', 'plumtree'], ['biscuit', 'Kettle']], voice: 'quad-kill' },
  { t: 6.1, who: [1], kills: [{ xp: [k10, { why: 'headshot', xp: 10 }, best, { why: 'monster-kill', xp: 30 }, { why: 'killing-spree', xp: 5 }] }], state: { kills: 18, streak: 5, place: 1 }, lines: [['biscuit', 'Juniper', true]], voice: 'penta-kill' },
  { t: 8.6, state: { place: 2, rival: { ...RIVAL, kills: 19 } }, lines: [['mossy', 'dot']] },
];
const BOTS = [
  { color: '#e3bd80', hat: 'hat.chef', at: [-0.6, 12], run: 0.9 },
  { color: '#cb6a80', hat: 'hat.beanie', at: [1.6, 9.5], run: -1.1 },
  { color: '#5a86b0', hat: 'hat.cowboy', at: [0.4, 14.5], run: 0.7 },
] as const;

function BadgeSheet() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void prepareMatchJuice().then(() => {
      for (const id of [...ALL_BADGES, 'place1', 'place2', 'place3', 'place4'] as const) {
        const c = sprite(id);
        if (c) box.current?.append(c);
      }
      lab.ready = true;
    });
  }, []);
  return <div ref={box} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: 20 }} />;
}

function Match() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState(START);
  const juice = useRef<MatchJuice | null>(null);
  const [feed, setFeed] = useState<KillLine[]>([]);
  const [hit, setHit] = useState(0);
  const mode: JuiceMode = labQuery.has('calm') ? 'calm' : labLow ? 'low' : 'full';

  useEffect(() => {
    const street = new Street(canvas.current!, labLow);
    const fx = new StageFx(street);
    const cam = street.camera;
    cam.fov = 58;
    street.resize();
    const bots = BOTS.map((b) => new Actor(street.scene, fx, { name: b.hat, color: b.color, looks: { hat: { d: b.hat } }, pos: [b.at[0], 0, b.at[1]], yaw: Math.PI, shadows: !labLow }));
    const body = new Character({ colorHex: '#a4dd2b', castShadow: false });
    const gun = attachRailgun(body, railgunFinishById('gun.gold').data);
    const hand = new THREE.Group();
    hand.add(gun);
    gun.position.set(0, 0, 0);
    gun.rotation.set(0, 0, 0);
    gun.scale.setScalar(0.9);
    hand.position.set(0.24, -0.24, -0.34);
    cam.add(hand);
    street.scene.add(cam);
    const kick = new Spring(0, 5, 0.6);
    const aim = new THREE.Vector3(0, 1.3, 8);
    const look = new THREE.Vector3().copy(aim);
    let t = -1;
    let i = 0;
    let id = 0;
    const beam = railColorById('rail.cyan');
    const heads: Record<string, string | null> = {};
    void Promise.all([['Juniper', 'hat.beanie'], ['Ozzy B', 'hat.wizard'], ['mossy', 'hat.viking']].map(async ([n, h]) => (heads[n] = await getThumbnail(h)))).then(() => setState(face(START)));
    const face = (s: MatchState): MatchState => ({ ...s, rival: s.rival && { ...s.rival, head: heads[s.rival.name] ?? null }, ...(labQuery.has('teams') && { limit: 40, teams: [{ score: s.kills + 9, color: '#2f6fa8' }, { score: s.rival?.kills ?? 0, color: '#cf4a3a' }] }) });
    let cur = START;
    const step = (dt: number): void => {
      if (t >= 0) t += dt;
      const time = Math.max(0, t);
      bots.forEach((b, n) => {
        if (b.dead) return;
        const [x, z] = BOTS[n].at;
        b.root.position.set(x + Math.sin(time * BOTS[n].run + n) * 1.1, 0, z);
      });
      const next = SCRIPT.slice(i).find((s) => s.who !== undefined);
      if (next && t >= 0) aim.copy(bots[next.who![0]].root.position).setY(1.35);
      look.lerp(aim, 1 - Math.exp(-(next && next.t - time < 0.35 ? 16 : 3) * dt));
      cam.position.set(0.5 + Math.sin(time * 0.6) * 0.7, 1.62 + Math.abs(Math.sin(time * 5)) * 0.02, 20.5 - time * 0.25);
      cam.lookAt(look);
      const k = kick.step(dt);
      hand.position.z = -0.34 + k * 0.12;
      hand.rotation.x = k * 0.5;
      while (i < SCRIPT.length && t >= SCRIPT[i].t) {
        const b = SCRIPT[i++];
        cur = { ...cur, ...b.state };
        setState(face(cur));
        b.lines?.forEach(([by, to, head]) => {
          const l: KillLine = { id: ++id, by, to, head, mine: by === 'biscuit' };
          setFeed((f) => [l, ...f].slice(0, 5));
        });
        if (b.voice) lab.tape.push({ t: lab.now(), name: `voice:${b.voice}` as never, detail: 0 });
        if (!b.who) continue;
        cam.updateMatrixWorld(true);
        const from = gun.muzzleWorld(new THREE.Vector3());
        const to = bots[b.who[0]].root.position.clone().setY(1.35);
        look.copy(to);
        fx.context.beams.spawn(from, to.clone().addScaledVector(to.clone().sub(from).normalize(), 8), beam.data.core, beam.data.helix, false, { mode: beam.mode });
        fx.fx.spawnMuzzleFlash(street.scene, from, beam.data.helix, to.clone().sub(from), false);
        gun.notifyFire(beam.data.helix);
        kick.v += 9;
        for (const w of b.who) {
          const v = bots[w];
          v.die('pulse');
          v.after(1.2, () => v.back());
        }
        lab.tape.push({ t: lab.now(), name: 'game:rail' as never, detail: 0 }, { t: lab.now(), name: 'game:gib' as never, detail: 0 });
        setHit(++id);
        if (!labQuery.has('bare')) for (const k of b.kills ?? []) juice.current?.kill(k); // bare: to measure what this adds
      }
      for (const b of bots) b.update(dt);
      fx.update(dt);
      street.render();
    };
    const stop = run(step);
    lab.play = () => {
      t = 0;
    };
    lab.stage = { host: street };
    void prepareMatchJuice({ low: labLow }).then(() => fx.warm()).then(() => street.warm(street.scene)).then(() => (lab.ready = true));
    return () => {
      stop();
      for (const b of bots) b.dispose();
      disposeRailgun(gun);
      body.dispose();
      street.dispose();
    };
  }, []);

  return (
    <>
      <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      <div className='ml-shade' />
      <div className='ml-clock'>2:41</div>
      <KillLines lines={feed} calm={mode === 'calm'} />
      <div className='ml-cross' />
      {hit > 0 && <div key={hit} className='ml-hit' />}
      <MatchFeedback state={state} badges={(labQuery.get('badges') ?? 'top') as BadgePlace} mode={mode} onReady={(j) => (lab.juice = juice.current = j)} />
    </>
  );
}

export default function MatchLab() {
  return labQuery.has('sheet') ? <BadgeSheet /> : <Match />;
}
