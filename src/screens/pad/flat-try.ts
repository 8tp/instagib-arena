// The spot to try a pad out where no renderer is to spare: over a match. The same street and
// the same robots, photographed (scripts/try-pictures.mjs): a strip that goes all the way
// round, and eight steps of a run in three colors.
import { EYE_HEIGHT } from '../../game/constants';
import { EYE, type Tryout } from '../../pad/tryout';
import run from '../../assets/try/run.webp';
import street from '../../assets/try/street.webp';

const RAD = Math.PI / 180;
const SLICE = 3; // px of the picture that share a direction
const [WIDE, HIGH, STEPS, METER, LONG] = [140, 150, 8, 150 / 2.1, 2.52]; // run.webp: a robot's box, its px a meter, meters a whole step takes them
const MIDDLE = 0.92; // m, what is in the middle of that box
const COLORS = ['#e3bd80', '#c8674b', '#5a86b0']; // its rows
const [SKY, GROUND] = ['#83719c', '#67586b'];

type Bit = { x: number; y: number; vx: number; vy: number; turn: number; size: number; color: string };

export function flatTry(out: HTMLCanvasElement, game: Tryout, fov: { wide: number; near: number }) {
  const g = out.getContext('2d');
  const [round, robots] = [street, run].map((src) => Object.assign(new Image(), { src }));
  const gone = game.targets.map((t) => ({ x: t.x, z: t.z, m: 0 })); // how far each ran
  let bits: Bit[] = [];
  let flash = 0;
  let zoom = 0; // px that are as far away as they are wide

  // To the right on the picture and up, and how far ahead; behind you: null. Looking up moves
  // it all down, straight, as a lens would that shifts: what is in the middle is what is hit.
  const at = (x: number, y: number, z: number): [number, number, number] | null => {
    const [dx, dz] = [x - EYE.x, z - EYE.z];
    const right = dx * Math.cos(game.yaw) - dz * Math.sin(game.yaw);
    const ahead = -dx * Math.sin(game.yaw) - dz * Math.cos(game.yaw);
    return ahead < 0.3 ? null : [out.width / 2 + (right / ahead) * zoom, out.height / 2 + (Math.tan(game.pitch) - (y - EYE_HEIGHT) / ahead) * zoom, zoom / ahead];
  };

  return {
    fired(hit: number | null): void {
      flash = 1;
      if (hit === null) return;
      const p = at(game.targets[hit].x, 1, game.targets[hit].z);
      if (!p) return;
      for (let i = 0; i < 22; i++) {
        const way = Math.random() * 2 * Math.PI;
        const pace = (1 + 3 * Math.random()) * p[2];
        bits.push({ x: p[0], y: p[1], vx: Math.cos(way) * pace, vy: Math.sin(way) * pace - 2 * p[2], turn: way, size: (0.06 + 0.1 * Math.random()) * p[2], color: i % 4 ? COLORS[hit % 3] : '#fbf0dc' });
      }
    },
    frame(dt: number): void {
      if (!g) return;
      const [w, h] = [out.width, out.height];
      zoom = h / 2 / Math.tan(((fov.wide + (fov.near - fov.wide) * game.zoomT) * RAD) / 2);
      const level = h / 2 + Math.tan(game.pitch) * zoom; // the horizon
      g.fillStyle = SKY;
      g.fillRect(0, 0, w, h);
      g.fillStyle = GROUND;
      g.fillRect(0, level, w, h);
      if (round.complete && round.naturalWidth) {
        const long = round.naturalWidth;
        const a = long / (2 * Math.PI); // its px for a radian, and for a height as far away as it is high
        for (let x = 0; x < w; x += SLICE) {
          const side = (x + SLICE / 2 - w / 2) / zoom;
          const cos = 1 / Math.hypot(1, side);
          const k = zoom / a / cos;
          const wide = Math.max(1, (SLICE / k) * cos);
          const from = (((Math.atan(side) - game.yaw) * a - wide / 2) % long + long) % long;
          const high = round.naturalHeight;
          const sx = Math.min(from, long - wide);
          const [top, foot] = [level - (high / 2) * k, level + (high / 2) * k];
          g.drawImage(round, sx, 0, wide, high, x, top, SLICE + 0.5, foot - top);
          // Higher or lower than it was photographed: more of that sky, more of that street.
          if (top > 0) g.drawImage(round, sx, 0, wide, 1, x, 0, SLICE + 0.5, top + 1);
          if (foot < h) g.drawImage(round, sx, high - 1, wide, 1, x, foot - 1, SLICE + 0.5, h - foot + 1);
        }
      }
      game.targets.forEach((t, i) => {
        gone[i].m += Math.hypot(t.x - gone[i].x, t.z - gone[i].z) % LONG;
        [gone[i].x, gone[i].z] = [t.x, t.z];
      });
      const near = game.targets.map((t, i) => ({ t, i, p: at(t.x, MIDDLE, t.z) })).filter((r) => r.p && !r.t.gone).sort((a, b) => a.p![2] - b.p![2]);
      for (const { t, i, p } of near) {
        const [x, y, m] = p!;
        g.fillStyle = 'rgba(36, 22, 48, 0.4)';
        g.beginPath();
        g.ellipse(x, y + MIDDLE * m, 0.42 * m, 0.09 * m, 0, 0, 7);
        g.fill();
        if (!robots.complete || !robots.naturalWidth) continue;
        const step = Math.floor((gone[i].m / LONG) * STEPS) % STEPS;
        const k = m / METER;
        g.save();
        g.translate(x, y);
        // They run where they look: to the left it is the same picture from behind the mirror.
        if (-Math.sin(t.yaw) * Math.cos(game.yaw) + Math.cos(t.yaw) * Math.sin(game.yaw) < 0) g.scale(-1, 1);
        g.drawImage(robots, step * WIDE, (i % 3) * HIGH, WIDE, HIGH, (-WIDE / 2) * k, (-HIGH / 2) * k, WIDE * k, HIGH * k);
        g.restore();
      }
      if (flash > 0) {
        for (const [wide, color] of [[16, 'rgba(255, 199, 31, 0.35)'], [6, '#ffd95c'], [2.5, '#fffbe8']] as const) {
          g.globalAlpha = flash;
          g.strokeStyle = color;
          g.lineWidth = (wide * h * (0.4 + 0.6 * flash)) / 400;
          g.beginPath();
          g.moveTo(w * 0.76, h * 1.02);
          g.lineTo(w / 2, h / 2);
          g.stroke();
        }
        g.globalAlpha = 1;
        flash = Math.max(0, flash - dt * 4);
      }
      bits = bits.filter((b) => b.size > 0.6 && b.y < h + 20);
      for (const b of bits) {
        b.vy += h * 1.6 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.size *= Math.exp(-2.2 * dt);
        b.turn += 6 * dt;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.turn);
        g.fillStyle = b.color;
        g.fillRect(-b.size / 2, -b.size / 2, b.size, b.size);
        g.restore();
      }
    },
    dispose(): void { /* nothing is kept */ },
  };
}
