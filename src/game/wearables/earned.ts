import * as THREE from 'three';
import {
  GOLD,
  HELM_Z0,
  HELM_ZS,
  accent,
  ball,
  cbox,
  cyl,
  extrude,
  faceOut,
  glow,
  helmR,
  hardLight,
  hull,
  octa,
  onHelm,
  paint,
  plate,
  revolve,
  shell,
  surf,
  sweep,
  type Surf,
  type V3,
} from './kit';
import type { Form } from './form';
import { Wall, roll } from './hatkit';
import type { WearSpec } from './spec';
import { backPlate, behind, harness, ribbon } from './straps';

// Wearables you earn rather than find: they are never in a case. Merged into
// HAT_SPECS / BACK_SPECS (hats.ts, backs.ts). Same kit, one draw call each.

const PI = Math.PI;
const TAU = PI * 2;

// ── The crown ladder ─────────────────────────────────────────────────────────
// Four crowns for matches won. Each has its own outline, so the step shows from
// across a room and not only its colour does: paper = five fat points, foil =
// nine sharp ones, brass = a cog, glass = a ring of standing crystals.
const SEAT = 1.6855; // where they rest on the head

// The bottle cap's rim: how high it lies in the middle, how much higher it gets towards the
// back. Its front edge stays clear of the eyes; on a flat head it tips less.
function capRim(f: Form): { y: number; slope: number } {
  const flat = f.face.brow > 1.74;
  const slope = flat ? 0.1 : 0.2;
  return { slope, y: (flat ? 1.741 : 1.699) + 0.205 * slope };
}

export const EARNED_HATS: Record<string, WearSpec> = {
  // Paper: yellow card with a folded brim, a cut edge, crayon dots and a staple where
  // the ends overlap.
  'hat.crown.paper': {
    seat: 'top',
    build(k) {
      const body = paint(0xf7d23c, 0.95, 0);
      const inner = surf(0xfff3c4, 0.95, 0);
      const heights = [0.112, 0.1, 0.115, 0.098, 0.108]; // cut by hand
      const n = 5 * [4, 4, 6][k.detail];
      const h = (phi: number) => {
        const t = (((phi / TAU) * 5) % 5 + 5) % 5;
        return 0.036 + heights[Math.floor(t)] * (1 - Math.abs((t % 1) * 2 - 1));
      };
      const on = (phi: number, v: number, off: number) => {
        const y = SEAT + h(phi) * v;
        const p = onHelm(phi, SEAT, off + 0.016 * v ** 1.4 + 0.0016 * Math.sin(phi * 7) * v);
        return [p[0], y, p[2]] as V3;
      };
      const at = (i: number, v: number, off: number) => on((i / n) * TAU, v, off);
      // Outside, inside and the cut edge between them.
      const rows = k.low ? 1 : 2;
      const strip = (a: (i: number, j: number) => V3, m: number) => {
        const pos: number[] = [];
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < m; j++) pos.push(...a(i, j), ...a(i + 1, j), ...a(i + 1, j + 1), ...a(i, j), ...a(i + 1, j + 1), ...a(i, j + 1));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        return g;
      };
      k.add(strip((i, j) => at(i, j / rows, 0.0045), rows), body);
      k.add(strip((i, j) => at(i, j / rows, 0.0015), rows), inner);
      k.add(strip((i, j) => at(i, 1, j ? 0.0045 : 0.0015), 1), inner);
      // The brim: folded up and pressed flat.
      k.add(shell([[helmR(SEAT) + 0.0012, SEAT - 0.0005], [helmR(SEAT) + 0.0075, SEAT + 0.0002], [helmR(SEAT) + 0.0092, SEAT + 0.021], [helmR(SEAT) + 0.0068, SEAT + 0.0215]], k.seg(30, 18)), inner);
      const ink = [0xd8394a, 0x2f7fe0, 0xd8394a, 0x2fa65a, 0x2f7fe0];
      const dots = k.fine ? 12 : 7;
      for (let i = 0; i < 5; i++) {
        // Drawn on the card itself, so each follows its bend.
        const spot = (c: number, r: number, off: number) => {
          const phi = ((i + 0.5) / 5) * TAU + (Math.cos(c) * r) / 0.168;
          return on(phi, (0.056 + Math.sin(c) * r) / h(phi), off);
        };
        const pos: number[] = [];
        for (let q = 0; q < dots; q++) {
          const [a, b] = [(q / dots) * TAU, ((q + 1) / dots) * TAU];
          const r = (c: number) => 0.0178 * (1 + 0.05 * Math.sin(c * 3 + i));
          pos.push(...spot(0, 0, 0.0074), ...spot(b, r(b), 0.0058), ...spot(a, r(a), 0.0058));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        k.add(g, surf(ink[i], 0.8, 0));
      }
      const b = onHelm(0.24, SEAT, 0.0098);
      k.add(faceOut(cbox(0, 0, 0, 0.016, 0.0022, 0.0016, 0.0005).rotateZ(0.5), 0.24, [b[0], SEAT + 0.011, b[2]]), surf(0xdfe4ea, 0.2, 0.9));
    },
  },
  // Foil: nine thin creased points on a crimped roll, one bent over, taped at the back.
  'hat.crown.foil': {
    seat: 'top',
    build(k) {
      const body = surf(0xf8fbff, 0.2, 0.45);
      const inner = surf(0x9fb2c6, 0.3, 0.4);
      const heights = [0.134, 0.094, 0.126, 0.1, 0.134, 0.09, 0.124, 0.102, 0.12];
      const n = 9 * [2, 4, 10][k.detail];
      const rows = [1, 2, 8][k.detail];
      const [BENT, FOLD] = [2, 0.084];
      const at = (u: number, v: number, off: number): V3 => {
        const phi = u * TAU;
        const t = (((u * 9) % 9) + 9) % 9;
        const i = Math.floor(t + 1e-6) % 9;
        const f = Math.max(0, t - Math.floor(t + 1e-6));
        const ridge = 1 - Math.abs(f * 2 - 1);
        const h = 0.03 + heights[i] * ridge;
        // (On the bent one a row of corners lies along the fold.)
        const s = i !== BENT || k.low ? v * h : v < 0.5 ? 2 * v * Math.min(h, FOLD) : Math.min(h, FOLD) + (2 * v - 1) * Math.max(0, h - FOLD);
        // A crease up every point, the foil crumpled in between.
        let o = off + 0.0035 + 0.014 * v ** 1.3 + 0.0052 * (ridge - 0.5) * Math.min(1, s / 0.03);
        if (k.fine) o += 0.0017 * Math.sin(phi * 31 + s * 190) * Math.sin(s * 260 - phi * 17) * Math.min(1, s / 0.02) * (i === BENT ? 0.4 : 1.7);
        let y = s;
        if (i === BENT && s > FOLD) {
          // Folded over outwards, where somebody sat on it.
          const [R, d] = [0.0085, s - FOLD];
          const turn = Math.min(PI * 0.92, d / R);
          const rest = d - turn * R;
          y = FOLD + R * Math.sin(turn) + rest * Math.cos(turn);
          o += R * (1 - Math.cos(turn)) + rest * Math.sin(turn);
        }
        const p = onHelm(phi, SEAT, o);
        return [p[0], SEAT + y, p[2]];
      };
      k.add(plate((u, v) => at(u, v, 0.0014), n, rows).top, body);
      k.add(plate((u, v) => at(u, v, 0), n, rows).top, inner);
      if (!k.low) k.add(plate((u, v) => at(u, 1, 0.0014 * v), n, 1).top, body);
      // The rolled edge: crimped, so it glitters as the head turns.
      const r0 = helmR(SEAT);
      k.add(shell(k.fine ? [[r0 - 0.001, SEAT + 0.0005], [r0 + 0.0065, SEAT - 0.001], [r0 + 0.0105, SEAT + 0.003], [r0 + 0.011, SEAT + 0.009], [r0 + 0.0085, SEAT + 0.0145], [r0 + 0.003, SEAT + 0.0155]] : [[r0 - 0.001, SEAT], [r0 + 0.0095, SEAT], [r0 + 0.0105, SEAT + 0.011], [r0 + 0.003, SEAT + 0.0155]], [18, 36, 108][k.detail], { rmul: (phi) => 1 + (k.fine ? 0.009 : 0.012) * Math.cos(phi * 18) + (k.fine ? 0.004 * Math.sin(phi * 47) : 0) }), body);
      // Tape at the back, where the ends meet, stuck on a little askew.
      const tape = (w: number, h: number, y: number, turn: number, off: number) => {
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        return plate((u, v) => { const [a, b] = [(u - 0.5) * w, (v - 0.5) * h]; const [x, z] = [a * c - b * s, a * s + b * c]; const p = onHelm(x / 0.16, SEAT, off + 0.006 * (y + z) / 0.05); return [p[0], SEAT + y + z, p[2]]; }, k.fine ? 10 : 3, 1).top;
      };
      k.add(tape(0.058, 0.021, 0.031, 0.16, 0.0128), paint(0x2f8fe0, 0.4, 0.1));
      if (k.fine) k.add(tape(0.05, 0.017, 0.039, -0.34, 0.0138), paint(0x3f9df0, 0.4, 0.1));
    },
  },
  // Brass: a cog worn as a crown, jewels between its teeth and a small cog at the brow.
  'hat.crown.brass': {
    seat: 'top',
    build(k) {
      const brass = surf(0xf0ac34, 0.32, 0.45);
      const dark = surf(0x8f5f1c, 0.45, 0.35);
      const seg = k.fine ? 64 : k.seg(30, 16);
      const w = new Wall(k.fine ? [[0.1435, 1.6845], [0.1585, 1.6835], [0.1645, 1.6855], [0.1665, 1.689], [0.1665, 1.7045], [0.1645, 1.706], [0.1645, 1.7255], [0.1665, 1.727], [0.1665, 1.7375], [0.165, 1.74], [0.1515, 1.74], [0.1495, 1.737], [0.1475, 1.7]] : [[0.1435, 1.6845], [0.165, 1.685], [0.1665, 1.7385], [0.15, 1.74], [0.1475, 1.7]]);
      k.add(w.mesh(seg), brass);
      if (!k.low) k.add(shell(k.fine ? roll(0.1662, 1.6968, 0.0024) : [[0.1655, 1.693], [0.169, 1.697], [0.1655, 1.701]], seg), dark);
      const y = 1.7162;
      for (let i = 0; i < 8; i++) {
        const phi = (i / 8) * TAU;
        // A tooth: wide at the root, its edges broken.
        const at = (a: number, h: number, r: number): V3 => [r * Math.sin(phi + a), h, HELM_Z0 + HELM_ZS * r * Math.cos(phi + a)];
        const box = (a: number, h: number, r0: number, r1: number) => [at(-a, h, r0), at(a, h, r0), at(-a, h, r1), at(a, h, r1)];
        const top = 1.801;
        k.add(hull(k.fine ? [...box(0.245, 1.738, 0.151, 0.1652), ...box(0.225, 1.752, 0.1505, 0.1665), ...box(0.172, top - 0.004, 0.1535, 0.1712), ...box(0.155, top, 0.156, 0.1688)] : [...box(0.245, 1.738, 0.151, 0.1658), ...box(0.165, top, 0.1545, 0.171)]), brass);
        if (k.fine) k.add(hull([...box(0.125, 1.754, 0.16, 0.1682), ...box(0.09, top - 0.013, 0.16, 0.1716)]), dark);
        const mid = phi + PI / 8;
        const m0 = k.mark();
        const p = w.at(mid, w.v(y), 0.0028);
        if (k.fine) k.add(faceOut(revolve([[0.0165, 0], [0.0165, 0.0025], [0.0145, 0.004], [0.0125, 0.0035], [0.012, 0]], 20).rotateX(-PI / 2), mid, w.at(mid, w.v(y), -0.0005)), brass);
        k.add(faceOut(k.fine ? cyl([0, 0, 0], [0, 0, -0.0062], 0.0122, 0.0072, 8) : octa(0, 0, 0, 0.0138, 1.05), mid, p), glow(0x45e0ff, 1.1));
        k.pin(m0, p);
        if (k.fine) for (const s of [1, -1]) k.add(w.stud(mid + s * 0.165, w.v(y), 0.0036, true), dark);
      }
      if (k.low) return;
      // The small cog at the brow, in mesh with nothing.
      const m0 = k.mark();
      const c = w.at(PI, w.v(y), 0.0004);
      const cog = new THREE.Shape();
      const N = 10;
      for (let i = 0; i < N; i++) for (const [a, r] of [[0, 0.0168], [0.32, 0.0168], [0.42, 0.0222], [0.78, 0.0222], [0.88, 0.0168]] as const) {
        const q = ((i + a) / N) * TAU;
        if (i + a === 0) cog.moveTo(0, r);
        else cog.lineTo(Math.sin(q) * r, Math.cos(q) * r);
      }
      cog.closePath();
      if (k.fine) for (let i = 0; i < 5; i++) { const hole = new THREE.Path(); hole.absarc(0.0106 * Math.sin((i / 5) * TAU), 0.0106 * Math.cos((i / 5) * TAU), 0.0032, 0, TAU, true); cog.holes.push(hole); }
      k.add(faceOut(extrude(cog, 0.0046, k.fine ? 0.0007 : 0, 5).translate(0, 0, -0.0028), PI, c), k.fine ? surf(0xc98a2a, 0.3, 0.6) : dark);
      k.add(faceOut(cyl([0, 0, -0.004], [0, 0, -0.0085], 0.0056, 0.0046, k.fine ? 6 : 5), PI, c), dark);
      k.pin(m0, c);
    },
  },
  // Glass: standing crystals on a ring of ice; the cut tips carry the wearer's colour.
  'hat.crown.glass': {
    seat: 'top',
    build(k) {
      const ice = surf(0xd6f3ff, 0.06, 0.12, { e: 0.22 });
      const deep = surf(0x7fc4e8, 0.08, 0.15, { e: 0.12 });
      const N = 10;
      const heights = [0.165, 0.09, 0.135, 0.08, 0.15, 0.1, 0.15, 0.08, 0.135, 0.09]; // tallest over the brow, symmetric
      const y0 = 1.698;
      const S = Math.min(1, (k.ceiling('top') - 0.002 - y0) / 0.165);
      k.add(shell(k.fine ? [[0.1435, 1.6845], [0.156, 1.6833], [0.1625, 1.687], [0.1645, 1.692], [0.1625, 1.7], [0.156, 1.7055], [0.149, 1.7045], [0.1465, 1.698]] : [[0.1435, 1.6845], [0.159, 1.684], [0.1645, 1.692], [0.157, 1.705], [0.1465, 1.7]], k.fine ? 40 : k.seg(26, 14), { rmul: (phi, t) => 1 + 0.012 * Math.sin(phi * 13) * Math.sin(PI * t) }), deep);
      // A crystal at angle `phi`: `a` half as wide (radians), leaning `lean` out.
      const crystal = (phi: number, a: number, h: number, lean: number, turn: number, main: Surf, tipS: Surf, detail: boolean) => {
        const sides = detail ? 6 : 4;
        const mid = 0.1555;
        const ringAt = (y: number, s: number, out: number): V3[] => Array.from({ length: sides }, (_, i) => {
          const q = turn + (i / sides) * TAU;
          const p = phi + a * s * Math.sin(q);
          const r = mid + out + 0.0125 * s * Math.cos(q);
          return [r * Math.sin(p), y, HELM_Z0 + HELM_ZS * r * Math.cos(p)];
        });
        const yS = y0 + h * 0.7;
        const top = ringAt(yS, 1, lean * 0.7);
        k.add(hull([...ringAt(y0 - 0.002, 0.74, 0), ...top]), main);
        const r = mid + lean + 0.002;
        const tip: V3 = [r * Math.sin(phi + a * 0.18), y0 + h, HELM_Z0 + HELM_ZS * r * Math.cos(phi + a * 0.18)];
        k.add(hull([...top, tip]), tipS);
        if (!detail) return;
        // Light caught along one edge, and a line of bubbles inside it.
        const [lo, hi] = [ringAt(y0 + 0.006, 0.765, 0), top];
        k.add(sweep([lo[1], hi[1], tip], 0.0009, 4, { caps: false }), hardLight(0xffffff, 1.1, 0));
        k.add(sweep([lo[0], hi[0]], 0.0006, 4, { caps: false }), hardLight(0xffffff, 0.8, 0));
      };
      const tipS = hardLight(0xffffff, 0.55, 1);
      for (let i = 0; i < N; i++) {
        const phi = PI + (i / N) * TAU; // 0 = over the brow
        crystal(phi, i % 2 ? 0.15 : 0.185, heights[i] * S, i % 2 ? 0.0135 : 0.0105, k.fine ? 0.3 + i : 0, i % 2 ? deep : ice, tipS, k.fine);
        // Young ones at the foot.
        if (k.fine) for (const [d, h, a] of [[0.24, 0.036, 0.045], [0.37, 0.026, 0.038]] as const) crystal(phi + d, a, h, 0.0145, i * 1.7, ice, tipS, false);
      }
    },
  },

  // Bottle cap: a crimped steel cap with its cork, tipped over the brow like a beret.
  'hat.bottlecap': {
    fitted: true,
    press(f) {
      const { y, slope } = capRim(f);
      return [y - 0.001, -slope, -slope, 1];
    },
    build(k) {
      const flutes = 21; // a real one has 21
      const seg = flutes * (k.fine ? 6 : k.low ? 2 : 3);
      const m0 = k.mark();
      // One flute is bent up, where it was opened.
      const pried = (phi: number) => Math.exp(-((Math.atan2(Math.sin(phi - 2.2), Math.cos(phi - 2.2)) / 0.16) ** 2));
      const crimp = (phi: number, t: number) => 1 + 0.085 * (0.55 - Math.abs(Math.sin((phi * flutes) / 2)) ** (k.fine ? 0.75 : 1)) * Math.max(0, 1 - t / 0.7) ** 1.15;
      const lift = (phi: number, t: number) => 0.022 * pried(phi) * Math.max(0, 1 - t / 0.55);
      const red = paint(0xe5322d, 0.32, 0.2);
      const white = surf(0xffffff, 0.4, 0.1);
      const steel = surf(0xc3c9d2, 0.3, 0.55);
      k.add(revolve(k.fine ? [[0.2035, -0.0005], [0.2055, 0.001], [0.2, 0.017], [0.192, 0.036], [0.183, 0.0525], [0.174, 0.064], [0.162, 0.0735]] : [[0.205, 0], [0.198, 0.022], [0.183, 0.0525], [0.162, 0.0735]], seg, { rmul: crimp, ydel: lift }), red);
      // Bare metal inside, and the cork the head goes into.
      k.add(revolve(k.fine ? [[0.2035, -0.0005], [0.2015, 0.0005], [0.19, 0.015], [0.178, 0.022]] : [[0.205, 0], [0.178, 0.022]], seg, { rmul: (phi, t) => crimp(phi, t * 0.5), ydel: (phi, t) => lift(phi, t * 0.4) }), steel);
      k.add(revolve(k.fine ? [[0, 0.0085], [0.15, 0.0085], [0.153, 0.012], [0.168, 0.0125], [0.171, 0.0175], [0.182, 0.0205]] : [[0, 0.0085], [0.166, 0.01], [0.182, 0.0205]], k.fine ? 48 : k.seg(20, 12)), surf(0x8f6a43, 0.9, 0));
      const round = k.fine ? 64 : k.seg(30, 16);
      const dome = (r: number) => 0.0735 + 0.01 * (1 - (r / 0.162) ** 2);
      k.add(revolve([0.162, 0.13, 0.08, 0].map((r) => [r, dome(r)] as [number, number]), round), red);
      // Printed on top: a ring, a hex nut and small print round the edge.
      const print = (r0: number, r1: number, up: number, s: Surf, n = round) => k.add(revolve([[r0, dome(r0) + up], [r1, dome(r1) + up]], n), s);
      print(0.136, 0.113, 0.0012, white);
      print(0.074, 0.034, 0.0014, white, 6);
      if (k.fine) {
        print(0.142, 0.1395, 0.0009, white);
        print(0.081, 0.0785, 0.0012, white, 6);
        for (let i = 0; i < 34; i++) {
          if (i === 16 || i === 33) continue;
          const [w, h] = [[0.0052, 0.0095], [0.0068, 0.0095], [0.0024, 0.0095], [0.0062, 0.0066]][(i * 7) % 4];
          k.add(new THREE.PlaneGeometry(w, h).rotateX(-PI / 2).translate(0, dome(0.151) + 0.0012, 0.1515).rotateY((i / 34) * TAU), white);
        }
      }
      const { y, slope } = capRim(k.form);
      k.xf(m0, new THREE.Matrix4().makeRotationX(-Math.atan(slope)).setPosition(0, y - 0.006, HELM_Z0));
    },
  },
};

export const EARNED_BACKS: Record<string, WearSpec> = {
  // Double-A Pack: two household batteries in a spring clip, worn like a jetpack.
  'back.aapack': {
    build(k) {
      const f = k.form;
      const z = behind(f, 0.13, 1.14, 1.42) + 0.01;
      const c = z + 0.08;
      const seg = k.seg(26, 12);
      const steel = surf(0xc4ccd6, 0.25, 0.45);
      const tray = surf(0x3a414d, 0.5, 0.2);
      const MID = 1.292;
      for (const sx of [1, -1]) {
        const o = { x0: sx * 0.074, z0: c };
        const up = sx > 0; // one up, one down, as in a real holder
        const Y = (y: number) => MID + (up ? y : -y);
        const turn = (prof: [number, number][], s: Surf) => {
          const p = prof.map(([r, y]) => [r, Y(y)] as [number, number]);
          k.add(revolve(up ? p : p.reverse(), seg, o), s);
        };
        turn(k.fine ? [[0.0655, -0.168], [0.066, -0.164], [0.066, 0.034]] : [[0.066, -0.17], [0.066, 0.034]], accent(0xffffff, 0.3, 0.25));
        turn([[0.066, 0.034], [0.066, 0.05]], surf(0xf4f1ea, 0.5, 0));
        turn(k.fine ? [[0.066, 0.05], [0.066, 0.148], [0.0645, 0.152]] : [[0.066, 0.05], [0.066, 0.152]], surf(0x1b1e24, 0.38, 0.2));
        turn(k.fine ? [[0, -0.173], [0.05, -0.173], [0.06, -0.171], [0.0655, -0.168]] : [[0, -0.173], [0.066, -0.17]], steel);
        turn(k.fine ? [[0.0645, 0.152], [0.06, 0.157], [0.03, 0.158], [0.0265, 0.16], [0.0265, 0.176], [0.022, 0.179], [0, 0.1795]] : [[0.066, 0.152], [0.0265, 0.158], [0.0265, 0.178], [0, 0.1795]], steel);
        // What it is, printed round the label.
        const print = (h: number, w: number, t: number, turnBy: number, s: Surf) =>
          k.add(cbox(0, 0, 0, w, t, 0.0014, 0.0004).applyMatrix4(new THREE.Matrix4().makeRotationY(turnBy).setPosition(sx * 0.074 + 0.0663 * Math.sin(turnBy), Y(h), c + 0.0663 * Math.cos(turnBy))), s);
        const white = surf(0xffffff, 0.5, 0);
        print(0.1, 0.046, 0.0135, 0, white);
        print(0.1, 0.0135, 0.046, 0, white);
        print(-0.135, 0.034, 0.0095, 0, white);
        if (k.fine) for (let i = 0; i < 9; i++) print(-0.02 + (i % 2) * 0.004 - 0.05, [0.003, 0.0016, 0.0042, 0.0016, 0.003, 0.0016, 0.0016, 0.0042, 0.003][i], 0.03, sx * (0.62 + i * 0.075), surf(0x1b1e24, 0.6, 0));
        // The spring at the flat end, the contact at the other.
        const end = Y(-0.173);
        const wall = Y(-0.196);
        if (!k.fine) k.add(cyl([o.x0, wall, c], [o.x0, end, c], 0.028, 0.022, 6, true), steel);
        else k.add(sweep(Array.from({ length: 37 }, (_, i): V3 => { const t = i / 36; const a = t * PI * 2 * 4; const r = 0.03 - 0.01 * t; return [o.x0 + r * Math.sin(a), wall + (end - wall) * t, c + r * Math.cos(a)]; }), 0.0024, 5, { caps: false }), steel);
        k.add(cbox(o.x0, Y(0.183), c, 0.05, 0.005, 0.05, 0.001), GOLD);
      }
      k.add(cbox(0, MID, z + 0.007, 0.276, 0.404, 0.014, 0.005), tray);
      for (const s of [1, -1]) k.add(cbox(0, MID + s * 0.194, c - 0.012, 0.276, 0.012, 0.122, 0.004), tray);
      k.add(cbox(0, MID, c - 0.02, 0.01, 0.38, 0.09, 0.003), tray);
      // The strap that keeps them in, and the light that says they are full.
      const turnTo = k.fine ? 12 : 5;
      for (const sx of [1, -1]) {
        const at = (a: number): THREE.Vector3 => new THREE.Vector3(sx * (0.074 + 0.066 * Math.sin(a)), MID - 0.02, c + 0.066 * Math.cos(a));
        const way = Array.from({ length: turnTo + 1 }, (_, i) => { const a = -1.12 + (i / turnTo) * 2.75; return { p: at(a), n: new THREE.Vector3(sx * Math.sin(a), 0, Math.cos(a)) }; });
        k.add(ribbon(way, 0.017, 0.0028), surf(0x14161a, 0.8, 0));
      }
      k.add(cbox(0, MID + 0.194, c + 0.051, 0.034, 0.02, 0.012, 0.003), tray);
      k.add(ball(0, MID + 0.194, c + 0.058, 0.0062, k.fine ? 1 : 0), glow(0x59ff8a, 1.6));
      k.add(backPlate(f, 0.1, 1.15, 1.41, z + 0.002), tray);
      // Red and black leads, over the shoulder into the collar.
      for (const [sx, col] of [[1, 0xd8303a], [-1, 0x1c1f25]] as const) {
        const [ax, az] = [0.062, 0.052];
        k.add(sweep([[sx * 0.07, MID + 0.198, c - 0.03], [sx * 0.078, MID + 0.222, c - 0.052], [sx * 0.07, f.shoulder(0.07, 0.09) + 0.04, 0.105], [sx * ax, f.shoulder(ax, az) - 0.004, az]], 0.0066, k.fine ? 7 : 4, { smooth: k.fine ? 5 : 1 }), surf(col, 0.55, 0));
        k.add(cyl([sx * 0.07, MID + 0.196, c - 0.03], [sx * 0.07, MID + 0.206, c - 0.03], 0.011, 0.009, k.seg(10, 6)), GOLD);
      }
      harness(k, { top: 1.4, foot: 1.22, w: 0.028, surf: accent(0x747a82, 0.8, 0.05), clip: steel });
    },
  },
};
