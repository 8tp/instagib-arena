// The drawn card backgrounds (cosmetics.ts CARD_STYLES `scene`). Each returns
// its layers back to front; scenes.css moves them. The still frame (reduced
// motion, lowest graphics) is simply the layers where they stand here, so each
// drawing has to look finished without its motion. The lower third sits behind
// the stats strip: the subject belongs in the upper right.
import { BLUEPRINT } from './blueprint';
import { circle, H, line, n, path, poly, rect, rng, times, W, type Layer, wide } from './draw';

type Pt = [number, number];
const TAU = Math.PI * 2;

// ── Tide: a beach from above ────────────────────────────────────────────────
function shore(seed: number, x0: number, amp: number): string {
  // A scalloped waterline running down the card, water on its right.
  const r = rng(seed);
  let d = `M${W + 90} -10 L${n(x0)} -10`;
  let y = -10;
  let x = x0;
  while (y < H + 10) {
    const dy = 22 + r() * 22;
    const nx = x0 + (r() - 0.5) * amp + (y / H) * -34;
    d += ` C${n(x - amp * 0.55)} ${n(y + dy * 0.3)} ${n(nx - amp * 0.6)} ${n(y + dy * 0.7)} ${n(nx)} ${n(y + dy)}`;
    x = nx;
    y += dy;
  }
  return `${d} L${W + 90} ${H + 10}Z`;
}
function tide(): Layer[] {
  const r = rng(7);
  const sand =
    rect(0, 0, W, H, '#d8b684') +
    times(260, () => circle(r() * W, r() * H, 0.4 + r() * 0.6, r() < 0.5 ? '#b98f5d' : '#f0d9ae', `opacity="${n(0.4 + r() * 0.5)}"`)) +
    times(7, (i) => path(`M-10 ${n(12 + i * 21)} q40 ${n(-9 + r() * 6)} 90 ${n(r() * 6)} t100 ${n(-6 + r() * 8)} t120 4`, 'none', 'stroke="#c49b68" stroke-width="1.6" opacity=".35"')) +
    // bare footprints, heading for the water
    times(5, (i) => {
      const x = 96 + i * 21;
      const y = 74 - i * 7 + (i % 2) * 11;
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(68)"><ellipse cx="0" cy="0" rx="3.4" ry="6" fill="#b48a59"/><circle cx="0" cy="8.5" r="2.9" fill="#b48a59"/>${times(4, (k) => circle(-3 + k * 2, -7.6 + Math.abs(k - 1) * 0.7, 1, '#b48a59'))}</g>`;
    });
  const shell = `<g transform="translate(150 26) rotate(-24)"><path d="M0 9C-12 6 -12 -8 0 -9C12 -8 12 6 0 9Z" fill="#f4e3d0"/>${times(5, (i) => line(0, 8, -8 + i * 4, -6 - (i === 2 ? 2 : 0), '#d49a7e', 1))}</g>`;
  const water = (fill: string, foam: string, seed: number, x: number, amp: number) =>
    path(shore(seed, x - 5, amp), foam) + path(shore(seed, x, amp), fill);
  const lace = times(26, () => {
    const x = 232 + r() * 120;
    const y = r() * H;
    return path(`M${n(x)} ${n(y)} q${n(6 + r() * 8)} ${n(-6 + r() * 12)} ${n(14 + r() * 10)} ${n(r() * 5)}`, 'none', `stroke="#fff" stroke-width="${n(0.8 + r())}" opacity="${n(0.35 + r() * 0.4)}" stroke-linecap="round"`);
  });
  return [
    { c: 'tide-sand', svg: sand + shell },
    { c: 'tide-wet', svg: path(shore(3, 168, 20), '#8f6a42', 'opacity=".5"') },
    wide('tide-1', water('#58b7b2', '#eafffb', 3, 196, 20), 80),
    wide('tide-2', water('#2b9098', '#c9f3ee', 11, 246, 26) + lace, 80),
    wide('tide-3', water('#176f80', '#58b7b2', 23, 300, 22), 80),
  ];
}

// ── Cracked tile: breaks, then mends with gold ───────────────────────────────
function kiln(): Layer[] {
  const S = 74;
  const cols = 5;
  const motif = (x: number, y: number) =>
    `<g transform="translate(${x} ${y})" stroke="#2f5d8c" fill="none" stroke-width="1.6">${times(4, (i) => `<g transform="rotate(${i * 90} 37 37)"><path d="M37 37 C46 24 46 16 37 8 C28 16 28 24 37 37Z" fill="#3f73a6" stroke="none"/><path d="M4 4 C16 5 22 12 22 22 C12 22 5 16 4 4Z" fill="#5f90bd" stroke="none"/><path d="M37 5 C30 9 26 9 22 5 M37 5 C44 9 48 9 52 5"/></g>`)}<circle cx="37" cy="37" r="4.4" fill="#e9b44c" stroke="none"/></g>`;
  const tile = (x: number, y: number, m = true) =>
    rect(x + 1, y + 1, S - 2, S - 2, '#ece6d6') + rect(x + 1, y + 1, S - 2, 2, '#fffdf4') + rect(x + 1, y + S - 4, S - 2, 3, '#c9c1ac') + (m ? motif(x, y) : '');
  let wall = rect(0, 0, W, H, '#8d8574');
  for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) if (!(i === 3 && j === 0)) wall += tile(-14 + i * S, j * S);
  // The broken one, in shards around the point it was hit.
  const at: Pt = [44, 29];
  const rim: Pt[] = [[1, 1], [30, 1], [73, 1], [73, 26], [73, 73], [40, 73], [1, 73], [1, 40]];
  const jag = (a: Pt, b: Pt, k: number): Pt => [(a[0] + b[0]) / 2 + (k % 2 ? 4 : -4), (a[1] + b[1]) / 2 + (k % 3 ? 3 : -4)];
  const mids = rim.map((p, i) => jag(at, p, i));
  const crack = rim.map((p, i) => `M${at.join(' ')} L${n(mids[i][0])} ${n(mids[i][1])} L${p.join(' ')}`).join('');
  const x = -14 + 3 * S;
  const shards: Layer[] = rim.map((p, i) => {
    const q = rim[(i + 1) % rim.length];
    const m2 = mids[(i + 1) % rim.length];
    const id = `k${i}`;
    const pts = [at, mids[i], p, q, m2];
    return { c: `kiln-s kiln-s${i}`, box: [x, 0, S, S], svg: `<clipPath id="${id}"><polygon points="${pts.map((v) => v.map(n).join(',')).join(' ')}"/></clipPath><g clip-path="url(#${id})">${tile(0, 0)}</g>` };
  });
  return [
    { c: 'kiln-wall', svg: wall + rect(x, 0, S, S, '#4b4438') },
    ...shards,
    { c: 'kiln-crack', box: [x, 0, S, S], svg: path(crack, 'none', 'stroke="#2d2921" stroke-width="1.5" stroke-linejoin="round"') + circle(at[0], at[1], 4, '#2d2921') },
    { c: 'kiln-gold', box: [x, 0, S, S], svg: path(crack, 'none', 'stroke="#e2a72e" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"') + path(crack, 'none', 'stroke="#ffe9a8" stroke-width=".9"') + circle(at[0], at[1], 3.6, '#e2a72e') },
    { c: 'kiln-hit', box: [x + at[0] - 26, at[1] - 26, 52, 52], svg: poly(Array.from({ length: 20 }, (_, i): Pt => { const a = (i / 20) * TAU; const rr = i % 2 ? 8 : 25; return [26 + Math.cos(a) * rr, 26 + Math.sin(a) * rr]; }), '#fffbe6') },
    { c: 'kiln-shade', svg: '<defs><linearGradient id="kg" x1="0" x2="1"><stop offset="0" stop-color="#1d1a14" stop-opacity=".72"/><stop offset=".62" stop-color="#1d1a14" stop-opacity="0"/></linearGradient></defs>' + rect(0, 0, W, H, 'url(#kg)') },
  ];
}

// ── Radar ───────────────────────────────────────────────────────────────────
function radar(): Layer[] {
  const cx = 252;
  const cy = 62;
  const grid =
    rect(0, 0, W, H, '#0a1a14') +
    times(17, (i) => line(i * 21, 0, i * 21, H, '#123126', 1)) +
    times(8, (i) => line(0, i * 21 - 1, W, i * 21 - 1, '#123126', 1)) +
    circle(cx, cy, 88, '#0c241a') +
    [22, 44, 66, 87].map((rr) => circle(cx, cy, rr, 'none', 'stroke="#2f7a55" stroke-width="1.1"')).join('') +
    line(cx - 87, cy, cx + 87, cy, '#2f7a55', 0.9) + line(cx, cy - 87, cx, cy + 87, '#2f7a55', 0.9) +
    times(72, (i) => {
      const a = (i / 72) * TAU;
      const r0 = i % 6 ? 84 : 79;
      return line(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * 87.5, cy + Math.sin(a) * 87.5, '#4fae7c', i % 6 ? 0.7 : 1.4);
    }) +
    // coastline returns, always faintly there
    path('M206 14 q12 10 6 22 q-12 8 -4 20 q10 6 2 18', 'none', 'stroke="#2c6b4c" stroke-width="5" stroke-linecap="round" opacity=".7"') +
    path('M300 96 q10 -12 22 -8', 'none', 'stroke="#2c6b4c" stroke-width="5" stroke-linecap="round" opacity=".7"') +
    circle(cx, cy, 2.4, '#b8ffd0');
  const blip = (x: number, y: number, c: string): Layer => ({ c: `radar-blip ${c}`, box: [x - 9, y - 9, 18, 18], svg: circle(9, 9, 8, '#7dffab', 'opacity=".22"') + circle(9, 9, 3.4, '#d6ffe3') });
  return [
    { c: 'radar-bg', svg: grid },
    { c: 'radar-scope', box: [cx - 87, cy - 87, 174, 174], kids: [{ c: 'radar-sweep' }] },
    blip(cx + 38, cy - 26, 'rb1'),
    blip(cx - 52, cy + 14, 'rb2'),
    blip(cx + 12, cy + 34, 'rb3'),
    { c: 'radar-glass', svg: '<defs><radialGradient id="rg" cx=".72" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>' + rect(0, 0, W, H, 'url(#rg)') + path('M196 8 C214 -6 246 -12 268 -8 C236 0 214 14 202 36 C196 26 192 16 196 8Z', '#dfffee', 'opacity=".07"') },
  ];
}

// ── Angle grinder ───────────────────────────────────────────────────────────
function grinder(): Layer[] {
  const r = rng(41);
  // The wheel touches the plate at (252, 86); sparks leave up and to the left.
  const spray = (count: number, seed: number, long: number): string => {
    const q = rng(seed);
    return times(count, () => {
      const a = Math.PI + 0.02 + q() * 0.62;
      const d = 18 + q() * 190;
      const len = (5 + q() * long) * (0.5 + d / 210);
      const x = 252 + Math.cos(a) * d;
      const y = 86 + Math.sin(a) * d * 0.8 + (d / 210) ** 2 * 34;
      const hot = q();
      return path(`M${n(x)} ${n(y)} q${n(Math.cos(a) * len * 0.5)} ${n(Math.sin(a) * len * 0.4)} ${n(Math.cos(a) * len)} ${n(Math.sin(a) * len * 0.62 + len * 0.14)}`, 'none', `stroke="${hot > 0.6 ? '#fff3c4' : hot > 0.25 ? '#ffc04d' : '#ff7a1f'}" stroke-width="${n(0.8 + q() * 1.6)}" stroke-linecap="round"`) + (q() > 0.82 ? circle(x, y, 1.6 + q(), '#fff6d6') : '');
    });
  };
  const wheel = circle(42, 42, 41, '#5b5650') + circle(42, 42, 41, 'none', 'stroke="#2b2724" stroke-width="2"') + circle(42, 42, 31, '#6d675f') + times(28, (i) => line(42 + Math.cos((i / 28) * TAU) * 32, 42 + Math.sin((i / 28) * TAU) * 32, 42 + Math.cos((i / 28) * TAU + 0.16) * 40, 42 + Math.sin((i / 28) * TAU + 0.16) * 40, '#3b3632', 2.4)) + circle(42, 42, 17, '#c4412c') + circle(42, 42, 17, 'none', 'stroke="#7e2517" stroke-width="2"') + rect(39, 28, 6, 28, '#f0e3cf', 'opacity=".85"') + circle(42, 42, 6, '#24201d');
  const shop =
    rect(0, 0, W, H, '#201c1a') +
    times(9, (i) => rect(i * 40 - 8, 0, 38, 84, i % 2 ? '#2a2522' : '#26211f')) +
    rect(0, 20, W, 3, '#352f2b') +
    // hanging tools, only shapes
    `<g fill="#171412"><path d="M26 23v24l-5 7v12h10V54l-5-7V23z"/><rect x="58" y="23" width="4" height="34"/><rect x="49" y="55" width="22" height="10" rx="2"/><path d="M96 23h3v30h-3zM88 53h19l-4 18H92z"/></g>`;
  const plate = rect(0, 86, W, 62, '#4e5357') + rect(0, 86, W, 2.4, '#8c9499') + times(40, () => line(r() * W, 90 + r() * 54, r() * W + 26, 90 + r() * 54, '#5d6368', 0.6, 'opacity=".5"')) + path('M252 87 L120 87 L252 92Z', '#ffb454', 'opacity=".55"');
  return [
    { c: 'grind-bg', svg: shop },
    { c: 'grind-glow', svg: '<defs><radialGradient id="gg"><stop offset="0" stop-color="#ffb048" stop-opacity=".9"/><stop offset=".4" stop-color="#ff7a1f" stop-opacity=".35"/><stop offset="1" stop-color="#ff7a1f" stop-opacity="0"/></radialGradient></defs>' + `<ellipse cx="228" cy="78" rx="150" ry="82" fill="url(#gg)"/>` },
    { c: 'grind-plate', svg: plate },
    { c: 'grind-s grind-s1', svg: spray(46, 5, 22) },
    { c: 'grind-s grind-s2', svg: spray(46, 6, 26) },
    { c: 'grind-s grind-s3', svg: spray(46, 9, 20) },
    { c: 'grind-wheel', box: [212, 3, 84, 84], svg: wheel },
    { c: 'grind-guard', box: [204, -8, 140, 70], svg: path('M52 8 C74 -2 100 14 101 42 L92 54 C94 30 78 14 48 22Z', '#e0a51e') + path('M52 8 C74 -2 100 14 101 42', 'none', 'stroke="#ffd35e" stroke-width="2"') + path('M84 22 L140 2 L140 34 L98 44Z', '#2e6f77') + path('M84 22 L140 2 L140 9 L90 26Z', '#4b98a1') + rect(110, 16, 22, 4, '#1d484e', 'transform="rotate(-18 110 16)"') },
    { c: 'grind-hot', box: [234, 68, 36, 36], svg: circle(18, 18, 16, '#ffd98a', 'opacity=".5"') + circle(18, 18, 8, '#fffdf0') },
  ];
}

// ── Blueprint: a real map ───────────────────────────────────────────────────
function blueprint(): Layer[] {
  const paper = rect(0, 0, W, H, '#1c4c86') + times(35, (i) => line(i * 10, 0, i * 10, H, '#fff', i % 5 ? 0.3 : 0.7, 'opacity=".16"')) + times(15, (i) => line(0, i * 10 + 4, W, i * 10 + 4, '#fff', i % 5 ? 0.3 : 0.7, 'opacity=".16"'));
  const plan = `<g fill="none" stroke="#e6f1ff" stroke-linejoin="round">${path(BLUEPRINT.solid, 'rgba(214,232,255,.13)', 'stroke-width="1.1"')}${path(BLUEPRINT.high, 'rgba(214,232,255,.2)', 'stroke-width="1.3"')}${path(BLUEPRINT.wall, 'none', 'stroke-width="2.4"')}</g>`;
  const { w, h } = BLUEPRINT;
  const dims =
    line(0, -9, w, -9, '#cfe2ff', 0.8) + line(0, -13, 0, -5, '#cfe2ff', 0.8) + line(w, -13, w, -5, '#cfe2ff', 0.8) +
    `<text x="${n(w / 2)}" y="-12" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="7" fill="#dcebff">${BLUEPRINT.metres} m</text>` +
    BLUEPRINT.spawns.map(([x, y]) => `<g stroke="#ffd34d" stroke-width="1.1" fill="none"><circle cx="${x}" cy="${y}" r="3.2"/><path d="M${x - 5.5} ${y}h11M${x} ${y - 5.5}v11"/></g>`).join('');
  return [
    { c: 'blue-paper', svg: paper },
    { c: 'blue-plan', box: [92, -26, w + 20, h + 40], svg: `<g transform="translate(10 24)">${plan}${dims}</g>` },
    { c: 'blue-shine', svg: '<defs><linearGradient id="bg1" x1="0" x2="1"><stop offset="0" stop-color="#0d2c55" stop-opacity=".8"/><stop offset=".5" stop-color="#0d2c55" stop-opacity="0"/></linearGradient></defs>' + rect(0, 0, W, H, 'url(#bg1)') + path('M318 0 L340 0 L340 24Z', '#dfe9f7') + path('M318 0 L340 24 L321 22Z', '#9db7d8') },
    { c: 'blue-shot', box: [128, 60, 190, 3], svg: rect(0, 0.6, 190, 1.8, '#ffd34d') },
  ];
}

// ── Wet visor ───────────────────────────────────────────────────────────────
function visor(): Layer[] {
  const r = rng(19);
  const blobs = [[60, 30, 20, '#f3b05a'], [118, 52, 12, '#e8e2c8'], [176, 24, 25, '#6fd0c4'], [232, 58, 15, '#f3b05a'], [290, 26, 22, '#e35d4f'], [318, 70, 13, '#e8e2c8'], [30, 78, 12, '#6fd0c4'], [150, 84, 9, '#e35d4f']] as const;
  const street =
    '<defs><linearGradient id="vg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14252d"/><stop offset=".6" stop-color="#2f4a50"/><stop offset="1" stop-color="#182a30"/></linearGradient></defs>' +
    rect(0, 0, W, H, 'url(#vg)') +
    path('M0 92 V48 H40 V64 H84 V30 H128 V70 H164 V42 H206 V60 H250 V22 H300 V56 H340 V92Z', '#10201f', 'opacity=".55"') +
    blobs.map(([x, y, s, c]) => circle(x, y, s, c, 'opacity=".34"') + circle(x, y, s, 'none', `stroke="${c}" stroke-width="1.4" opacity=".5"`) + `<ellipse cx="${x}" cy="${118 + (y % 9)}" rx="${n(s * 0.5)}" ry="24" fill="${c}" opacity=".16"/>`).join('');
  const drop = (x: number, y: number, s: number) =>
    `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})"><path d="M0 -4.6 C3 -2 4 0 4 1.8 A4 4 0 0 1 -4 1.8 C-4 0 -3 -2 0 -4.6Z" fill="#cfe9ea" opacity=".3"/><path d="M-3.4 2.6 A3.6 3.6 0 0 0 3.4 2.6 A5 5 0 0 1 -3.4 2.6Z" fill="#fff" opacity=".75"/><circle cx="-1.2" cy="-.6" r=".9" fill="#fff" opacity=".9"/></g>`;
  const beads = times(74, () => drop(r() * W, r() * 118, 0.35 + r() * r() * 1.3));
  const runner = (x: number, w: number, c: string): Layer => ({
    c: `visor-run ${c}`,
    box: [x, -10, w, 74],
    svg: `<defs><linearGradient id="vr${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6f7f5" stop-opacity="0"/><stop offset="1" stop-color="#e6f7f5" stop-opacity=".42"/></linearGradient></defs>${rect(w * 0.32, 0, w * 0.36, 62, `url(#vr${c})`, 'rx="2"')}<ellipse cx="${n(w / 2)}" cy="64" rx="${n(w * 0.46)}" ry="8" fill="#dff3f1" opacity=".5"/><path d="M${n(w * 0.2)} 67 Q${n(w / 2)} 75 ${n(w * 0.8)} 67 Q${n(w / 2)} 70 ${n(w * 0.2)} 67Z" fill="#fff"/><circle cx="${n(w * 0.36)}" cy="60" r="1.4" fill="#fff"/>`,
  });
  return [
    { c: 'visor-street', box: [-12, -4, W + 24, H + 8], svg: `<g transform="translate(12 4)">${street}</g>` },
    { c: 'visor-beads', svg: beads },
    runner(56, 9, 'vr1'),
    runner(131, 7, 'vr2'),
    runner(196, 10, 'vr3'),
    runner(262, 7, 'vr4'),
    runner(311, 9, 'vr5'),
    { c: 'visor-rim', svg: path('M0 0H340V148H0Z M170 -22 C300 -22 352 22 352 74 C352 104 330 128 296 132 C250 138 214 118 170 118 C126 118 90 138 44 132 C10 128 -12 104 -12 74 C-12 22 40 -22 170 -22Z', '#0b1214', 'fill-rule="evenodd"') + path('M170 118 C214 118 250 138 296 132 C330 128 352 104 352 74', 'none', 'stroke="#49656a" stroke-width="1.6"') + path('M170 118 C126 118 90 138 44 132 C10 128 -12 104 -12 74', 'none', 'stroke="#49656a" stroke-width="1.6"') + path('M20 26 C60 2 110 -4 160 -4 C104 6 58 22 32 58Z', '#fff', 'opacity=".06"') },
  ];
}

// ── Rail shot, from the wrong end ───────────────────────────────────────────
function railshot(): Layer[] {
  const vx = 246;
  const vy = 50;
  const frame = (s: number): Pt[] => [[vx - vx * s, vy - 78 * s], [vx + 150 * s, vy - 78 * s], [vx + 150 * s, vy + 104 * s], [vx - vx * s, vy + 104 * s]];
  const steps = [1.12, 0.74, 0.47, 0.3, 0.19, 0.12, 0.075];
  let hall = rect(0, 0, W, H, '#12141d');
  const shade = ['#2a2f42', '#262b3c', '#212536', '#1c202f', '#181b28', '#141722'];
  for (let i = 0; i < steps.length - 1; i++) {
    const a = frame(steps[i]);
    const b = frame(steps[i + 1]);
    hall += poly([a[0], a[1], b[1], b[0]], shade[i]) + poly([a[1], a[2], b[2], b[1]], i % 2 ? '#1a1e2c' : '#1f2434') + poly([a[2], a[3], b[3], b[2]], i % 2 ? '#3a3130' : '#443836') + poly([a[3], a[0], b[0], b[3]], i % 2 ? '#1d2131' : '#23283a');
    hall += poly([b[0], b[1], b[2], b[3]], 'none', 'stroke="#0c0e15" stroke-width="1.6"');
    const g = [(a[0][0] + a[1][0]) / 2, a[0][1]];
    const h = [(b[0][0] + b[1][0]) / 2, b[0][1]];
    if (i % 2 === 0) hall += poly([[g[0] - 20 * steps[i], g[1]], [g[0] + 20 * steps[i], g[1]], [h[0] + 20 * steps[i + 1], h[1]], [h[0] - 20 * steps[i + 1], h[1]]], '#d9e6f2', 'opacity=".5"');
  }
  const e = frame(steps[steps.length - 1]);
  hall += poly(e, '#0b0c12');
  // The one who fired: a small robot at the far end.
  hall += `<g transform="translate(${vx} ${vy + 3.4})" fill="#d35b3f"><rect x="-1.7" y="-6" width="3.4" height="3" rx=".8"/><rect x="-2.6" y="-2.8" width="5.2" height="4.2" rx=".8"/><rect x="-2.2" y="1.6" width="1.7" height="3"/><rect x=".5" y="1.6" width="1.7" height="3"/><rect x="-1.2" y="-5.2" width="2.4" height="1" fill="#ffe9a8"/></g>`;
  // The spiral that comes at you, drawn round the middle of its own box.
  const coil = (seed: number) => {
    const q = rng(seed);
    return times(30, (i) => {
      const a = (i / 30) * TAU + q() * 0.1;
      const rr = 60 + (i % 3) * 14;
      const s = 3.2 + (i % 3) * 1.7;
      return `<ellipse cx="${n(100 + Math.cos(a) * rr)}" cy="${n(100 + Math.sin(a) * rr)}" rx="${n(s * 1.5)}" ry="${n(s * 0.62)}" transform="rotate(${n((a * 180) / Math.PI + 90)} ${n(100 + Math.cos(a) * rr)} ${n(100 + Math.sin(a) * rr)})" fill="${i % 3 === 1 ? '#eafaff' : '#5fc7f2'}"/>`;
    });
  };
  const box: [number, number, number, number] = [vx - 100, vy - 100, 200, 200];
  return [
    { c: 'rail-hall', svg: hall },
    { c: 'rail-lit', svg: '<defs><radialGradient id="rl" cx=".72" cy=".34" r=".75"><stop offset="0" stop-color="#9fe4ff" stop-opacity=".75"/><stop offset=".45" stop-color="#4aa9dc" stop-opacity=".22"/><stop offset="1" stop-color="#4aa9dc" stop-opacity="0"/></radialGradient></defs>' + rect(0, 0, W, H, 'url(#rl)') },
    { c: 'rail-beam', svg: poly([[vx, vy - 0.7], [vx, vy + 0.7], [-40, 128], [-60, 78]], '#c9f1ff', 'opacity=".9"') + poly([[vx, vy - 0.2], [vx, vy + 0.3], [-44, 110], [-52, 92]], '#fff') },
    { c: 'rail-ring rail-r1', box, svg: coil(1) },
    { c: 'rail-ring rail-r2', box, svg: coil(2) },
    { c: 'rail-ring rail-r3', box, svg: coil(3) },
    { c: 'rail-glint', box: [vx - 24, vy - 24, 48, 48], svg: poly([[24, 0], [26, 22], [48, 24], [26, 26], [24, 48], [22, 26], [0, 24], [22, 22]], '#fff') + circle(24, 24, 5, '#fff') },
  ];
}

// ── Slag: pouring metal ─────────────────────────────────────────────────────
function slag(): Layer[] {
  const crust = (seed: number, y0: number, y1: number, size: number, fill: string, edge: string) => {
    // Plates that repeat after one card width, so the river can loop.
    const q = rng(seed);
    const plates: string[] = [];
    for (let i = 0; i < 15; i++) {
      const cx = (i + 0.5) * (W / 15) * 1 + (q() - 0.5) * 14;
      const cy = y0 + q() * (y1 - y0);
      const k = 6 + Math.floor(q() * 3);
      const pts = Array.from({ length: k }, (_, j): Pt => {
        const a = (j / k) * TAU;
        const rr = size * (0.55 + q() * 0.6);
        return [cx + Math.cos(a) * rr * 1.5, cy + Math.sin(a) * rr * 0.62];
      });
      for (const dx of [0, W]) plates.push(poly(pts.map(([x, y]): Pt => [x + dx, y + 2]), edge) + poly(pts.map(([x, y]): Pt => [x + dx, y]), fill));
    }
    return plates.join('');
  };
  const pool = '<defs><linearGradient id="sl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf5e"/><stop offset=".35" stop-color="#ff8a1f"/><stop offset="1" stop-color="#c22d0a"/></linearGradient></defs>' + path('M0 62 q30 -8 70 -3 t90 1 t84 -4 t96 6 V148 H0Z', 'url(#sl)');
  const works =
    rect(0, 0, W, H, '#17100f') + times(6, (i) => rect(20 + i * 62, 0, 9, 74, '#241817')) + rect(0, 12, W, 7, '#2c1d1b') + rect(0, 40, W, 4, '#241817') +
    '<defs><radialGradient id="sg" cx=".78" cy=".55" r=".75"><stop offset="0" stop-color="#ff7a1f" stop-opacity=".75"/><stop offset="1" stop-color="#ff5a10" stop-opacity="0"/></radialGradient></defs>' + rect(0, 0, W, H, 'url(#sg)');
  const ladle = path('M34 0 H104 L96 34 Q92 46 78 46 H52 Q40 46 38 34Z', '#3b2b28') + path('M34 0 H104 L102 8 H36Z', '#6b4b40') + path('M38 34 Q26 32 24 40 L40 42Z', '#ffb84a') + rect(62, -20, 5, 22, '#4e3831') + path('M52 46 h26', 'none', 'stroke="#5e443b" stroke-width="2"');
  return [
    { c: 'slag-works', svg: works },
    { c: 'slag-stream', box: [246, 34, 16, 42], svg: path('M3 0 H13 C12 14 11 28 12 42 H4 C5 28 4 14 3 0Z', '#ff9a2b') + path('M6 0 H10 L9.4 42 H6.6Z', '#fff2b8') },
    { c: 'slag-ladle', box: [220, -4, 120, 50], svg: ladle },
    { c: 'slag-pool', svg: pool },
    { c: 'slag-glow', svg: '<defs><radialGradient id="sh" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#ffb52e" stop-opacity="0"/></radialGradient></defs><ellipse cx="254" cy="76" rx="74" ry="17" fill="url(#sh)"/>' },
    { c: 'slag-flow slag-f1', box: [0, 0, W * 2, H], svg: crust(4, 72, 88, 7, '#3a1d14', '#ffc04a') },
    { c: 'slag-flow slag-f2', box: [0, 0, W * 2, H], svg: crust(8, 94, 116, 12, '#2a1410', '#ff8a1f') },
    { c: 'slag-flow slag-f3', box: [0, 0, W * 2, H], svg: crust(15, 124, 148, 19, '#1c0d0b', '#e2501a') },
    ...[0, 1, 2, 3].map((i): Layer => ({ c: `slag-pop slag-p${i}`, box: [238 + i * 9, 66, 7, 7], svg: circle(3.5, 3.5, 2.4, '#ffe9a0') })),
  ];
}

// ── Departures board ────────────────────────────────────────────────────────
export const BOARD_ROWS = [
  ['CAUSEWAY', 'REACTOR ', 'DERRICK ', 'LOUNGE  '],
  ['ON TIME ', 'BOARDING', 'DELAYED ', 'GONE    '],
] as const;
function splitflap(): Layer[] {
  // Small and to the right, so a name has room beside it.
  const cw = 13;
  const ch = 19.5;
  const x0 = 219;
  const cell = (row: number, col: number): Layer => {
    const words = BOARD_ROWS[row];
    const strip = [...words, words[0]].map((w, i) => {
      const g = w[col];
      return rect(0, i * ch, cw, ch, '#26282b') + rect(0, i * ch, cw, ch / 2, '#303338') + (g === ' ' ? '' : `<text x="${cw / 2}" y="${i * ch + 14.6}" text-anchor="middle" font-family="'Arial Narrow','Helvetica Neue',Arial,sans-serif" font-weight="700" font-size="13.6" fill="${row ? '#ffd34d' : '#f2efe6'}">${g}</text>`) + rect(0, i * ch + ch / 2 - 0.6, cw, 1.2, '#0f1011');
    }).join('');
    return { c: 'flap-cell', box: [x0 + col * (cw + 1), 12 + row * (ch + 7), cw, ch], kids: [{ c: `flap-strip flap-d${(col * 3 + row * 5) % 12}`, box: [0, 0, cw, ch * 5], svg: strip }] };
  };
  const board =
    rect(0, 0, W, H, '#17181a') + rect(0, 0, W, 3, '#3a3d42') + rect(212, 6, 138, 58, '#0e0f10') +
    [0, 1].map((r) => rect(0, 12 + r * 26.5, 204, 19.5, '#1d1f22') + rect(0, 12 + r * 26.5 + 9.3, 204, 1, '#121315')).join('') +
    times(14, (i) => circle(12 + i * 25, 84, 1.3, '#33363b'));
  return [{ c: 'flap-board', svg: board }, ...[0, 1].flatMap((r) => Array.from({ length: 8 }, (_, c) => cell(r, c))), { c: 'flap-shine', svg: '<defs><linearGradient id="fs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".13"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs>' + rect(0, 0, W, H, 'url(#fs)') }];
}

// ── Papercut ────────────────────────────────────────────────────────────────
function papercut(): Layer[] {
  const sheet = (d: string, fill: string, lift: number, extra = '') => path(d, '#3a1408', `opacity=".28" transform="translate(${lift * 0.5} ${lift})"`) + path(d, fill) + path(d, 'none', 'stroke="#fff" stroke-opacity=".28" stroke-width=".9"') + extra;
  const hill = (seed: number, y: number, amp: number, step: number): string => {
    const q = rng(seed);
    let d = `M-40 ${H + 20} L-40 ${y}`;
    for (let x = -40; x < W + 40; x += step) d += ` Q${n(x + step / 2)} ${n(y - amp - q() * amp)} ${x + step} ${n(y + (q() - 0.5) * amp * 0.7)}`;
    return `${d} L${W + 120} ${H + 20}Z`;
  };
  const pines = (seed: number, y: number, k: number, fill: string) => {
    const q = rng(seed);
    return times(k, () => {
      const x = 120 + q() * 210;
      const s = 0.7 + q() * 0.6;
      return `<path transform="translate(${n(x)} ${n(y + q() * 8)}) scale(${n(s)})" d="M0 0 L-7 0 L-3 -7 L-6 -7 L-2 -14 L-4.4 -14 L0 -23 L4.4 -14 L2 -14 L6 -7 L3 -7 L7 0Z" fill="${fill}"/>`;
    });
  };
  const rays = times(20, (i) => {
    const a = (i / 20) * TAU;
    return poly([[60 + Math.cos(a - 0.07) * 31, 60 + Math.sin(a - 0.07) * 31], [60 + Math.cos(a) * 56, 60 + Math.sin(a) * 56], [60 + Math.cos(a + 0.07) * 31, 60 + Math.sin(a + 0.07) * 31]], '#ffd68f');
  });
  return [
    { c: 'paper-sky', svg: rect(0, 0, W, H, '#e9774a') + path('M-10 -10 H350 V30 Q290 46 226 30 T90 34 T-10 26Z', '#f3935f') },
    { c: 'paper-sun', box: [204, -12, 120, 120], svg: rays + circle(61, 63, 27, '#3a1408', 'opacity=".25"') + circle(60, 60, 27, '#fff0cf') },
    { c: 'paper-birds', box: [130, 14, 70, 34], svg: [[10, 18, 1], [28, 8, 0.8], [44, 20, 0.7]].map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0 C-4 -7 -10 -7 -13 -4 C-8 -5 -4 -2 0 4 C4 -2 8 -5 13 -4 C10 -7 4 -7 0 0Z" fill="#fff3dc"/>`).join('') },
    wide('paper-h1', sheet(hill(3, 62, 11, 60), '#cf4f3c', 3), 24),
    wide('paper-h2', sheet(hill(5, 76, 10, 76), '#a83a43', 3.4, pines(4, 80, 9, '#8a2d3b')), 24),
    wide('paper-h3', sheet(hill(9, 92, 9, 90), '#6d2b45', 4, pines(6, 95, 7, '#531f38')), 24),
    wide('paper-h4', sheet(hill(14, 112, 8, 70), '#3d1c36', 4.4), 24),
  ];
}

// ── Koi ─────────────────────────────────────────────────────────────────────
function koi(): Layer[] {
  const r = rng(27);
  const pond = '<defs><radialGradient id="kp" cx=".7" cy=".3" r=".9"><stop offset="0" stop-color="#2b7671"/><stop offset="1" stop-color="#0d3233"/></radialGradient></defs>' + rect(0, 0, W, H, 'url(#kp)') + times(34, () => `<ellipse cx="${n(r() * W)}" cy="${n(r() * H)}" rx="${n(4 + r() * 9)}" ry="${n(2.5 + r() * 5)}" fill="#0f3f3d" opacity="${n(0.3 + r() * 0.4)}"/>`);
  // Fish swim towards +x in their own box; the tail is its own picture.
  const fish = (a: string, b: string, seed: number): Pick<Layer, 'kids'> => {
    const q = rng(seed);
    const body = 'M18 13 C26 4 46 2 56 9 Q61 13 56 17 C46 24 26 22 18 13Z';
    const fins = path('M44 6 C40 -2 32 -3 29 -1 C33 2 35 5 36 7Z', b, 'opacity=".75"') + path('M44 20 C40 28 32 29 29 27 C33 24 35 21 36 19Z', b, 'opacity=".75"');
    const spots = `<clipPath id="kf${seed}"><path d="${body}"/></clipPath><g clip-path="url(#kf${seed})">${times(4, () => `<ellipse cx="${n(24 + q() * 30)}" cy="${n(5 + q() * 16)}" rx="${n(4 + q() * 6)}" ry="${n(3 + q() * 4)}" fill="${b}"/>`)}<path d="M20 13 H56" stroke="#000" stroke-opacity=".12" stroke-width="2"/></g>`;
    return {
      kids: [
        { c: 'koi-shade', box: [2, 7, 62, 26], svg: path(body, '#06201f', 'opacity=".4"') },
        { c: 'koi-tail', box: [0, 1, 24, 24], svg: path('M24 12 C16 8 8 2 1 2 C6 7 7 10 6 12 C7 14 6 17 1 22 C8 22 16 16 24 12Z', b, 'opacity=".9"') + path('M22 12 L5 5 M22 12 L5 19', 'none', `stroke="${a}" stroke-width=".8" opacity=".7"`) },
        { c: 'koi-body', box: [0, 0, 62, 26], svg: fins + path(body, a) + spots + circle(53, 9.4, 1.1, '#1a1a1a') + circle(53, 16.6, 1.1, '#1a1a1a') },
      ],
    };
  };
  const pad = (x: number, y: number, s: number, rot: number, c: string): Layer => ({
    c: `koi-pad ${c}`,
    box: [x, y, s, s],
    svg: `<g transform="scale(${n(s / 40)}) rotate(${rot} 20 20)"><circle cx="22" cy="24" r="18" fill="#06201f" opacity=".35"/><path d="M20 20 L36.5 13 A18 18 0 1 1 30 5Z" fill="#4c9a52"/><path d="M20 20 L36.5 13 A18 18 0 1 1 30 5Z" fill="none" stroke="#86c56f" stroke-width="1"/>${times(7, (i) => line(20, 20, 20 + Math.cos(1 + i * 0.72) * 16, 20 + Math.sin(1 + i * 0.72) * 16, '#86c56f', 0.7))}</g>`,
  });
  const flower = times(8, (i) => `<ellipse cx="13" cy="6" rx="3.4" ry="6.4" transform="rotate(${i * 45} 13 13)" fill="${i % 2 ? '#ffd3dc' : '#fff1f3'}"/>`) + circle(13, 13, 3.4, '#ffc94d');
  return [
    { c: 'koi-pond', svg: pond },
    { c: 'koi-swim koi-1', box: [150, 40, 62, 26], ...fish('#fff4ea', '#ef5b2a', 3) },
    { c: 'koi-swim koi-2', box: [250, 66, 62, 26], ...fish('#f7a13a', '#fff2dc', 8) },
    { c: 'koi-swim koi-3', box: [60, 72, 52, 22], ...fish('#f3ece4', '#33302f', 12) },
    { c: 'koi-ring koi-r1', box: [214, 20, 44, 26], svg: `<ellipse cx="22" cy="13" rx="20" ry="11.4" fill="none" stroke="#d6fff6" stroke-width="1.2"/><ellipse cx="22" cy="13" rx="12" ry="7" fill="none" stroke="#d6fff6" stroke-width=".8"/>` },
    { c: 'koi-light', box: [-40, -10, W + 80, H + 20], svg: times(16, () => { const x = r() * 420; const y = r() * 160; return path(`M${n(x)} ${n(y)} q14 ${n(-8 + r() * 5)} 28 0 t30 ${n(-3 + r() * 7)}`, 'none', `stroke="#c9fff2" stroke-width="${n(1 + r() * 1.6)}" opacity=".26" stroke-linecap="round"`); }) },
    pad(286, -8, 52, 20, 'kp1'),
    pad(236, 66, 34, 150, 'kp2'),
    pad(112, 6, 27, 260, 'kp3'),
    { c: 'koi-pad kp1', box: [300, 6, 26, 26], svg: flower },
  ];
}

// ── Clockwork ───────────────────────────────────────────────────────────────
function gear(teeth: number, R: number, fill: string, dark: string, spokes: number): string {
  const depth = 5.4;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * TAU;
    const p = TAU / teeth;
    const at = (rr: number, k: number) => `${n(R + 6 + Math.cos(a + p * k) * rr)} ${n(R + 6 + Math.sin(a + p * k) * rr)}`;
    d += `${i ? 'L' : 'M'}${at(R - depth, -0.32)} L${at(R + depth * 0.45, -0.15)} L${at(R + depth * 0.45, 0.15)} L${at(R - depth, 0.32)} `;
  }
  const c = R + 6;
  const hole = R * 0.62;
  let win = '';
  for (let i = 0; i < spokes; i++) {
    const a0 = (i / spokes) * TAU + 0.2;
    const a1 = ((i + 1) / spokes) * TAU - 0.2;
    const pt = (rr: number, a: number) => `${n(c + Math.cos(a) * rr)} ${n(c + Math.sin(a) * rr)}`;
    win += `M${pt(R * 0.3, a0)} L${pt(hole, a0)} A${n(hole)} ${n(hole)} 0 0 1 ${pt(hole, a1)} L${pt(R * 0.3, a1)} Z `;
  }
  return path(`${d}Z ${win}`, dark, 'fill-rule="evenodd" transform="translate(1.4 2.2)" opacity=".55"') + path(`${d}Z ${win}`, fill, 'fill-rule="evenodd"') + circle(c, c, R * 0.78, 'none', `stroke="${dark}" stroke-width="1" opacity=".5"`) + circle(c, c, R * 0.16, dark) + circle(c, c, R * 0.08, '#fff3cf');
}
function clockwork(): Layer[] {
  // Pitch radius is 1.5 per tooth: meshing pairs sit exactly r1 + r2 apart.
  const g = (teeth: number, x: number, y: number, fill: string, dark: string, spokes: number, c: string): Layer => {
    const R = teeth * 1.5;
    return { c: `gear ${c}`, box: [x - R - 6, y - R - 6, (R + 6) * 2, (R + 6) * 2], svg: gear(teeth, R, fill, dark, spokes) };
  };
  const A: Pt = [262, 50]; // 28 teeth, r 42
  const at = (from: Pt, r: number, deg: number): Pt => [from[0] + Math.cos((deg * Math.PI) / 180) * r, from[1] + Math.sin((deg * Math.PI) / 180) * r];
  const B = at(A, 42 + 24, 152); // 16 teeth, r 24
  const C = at(A, 42 + 18, 28); // 12 teeth, r 18
  const D = at(B, 24 + 30, 196); // 20 teeth, r 30
  const plate =
    rect(0, 0, W, H, '#33240f') +
    times(12, (i) => circle(262, 50, 20 + i * 24, 'none', 'stroke="#4a3517" stroke-width="7" opacity=".6"')) +
    times(9, (i) => circle(20 + i * 42, 8, 2.4, '#6e5226') + line(18 + i * 42, 6.6, 22 + i * 42, 9.4, '#2a1d0b', 0.9)) +
    path('M0 96 H340', 'none', 'stroke="#5c431c" stroke-width="2"');
  return [
    { c: 'clock-plate', svg: plate },
    g(20, D[0], D[1], '#8a6a35', '#1f1607', 5, 'g-d'),
    g(28, A[0], A[1], '#d9a441', '#2a1d08', 6, 'g-a'),
    g(16, B[0], B[1], '#b9824a', '#241606', 4, 'g-b'),
    g(12, C[0], C[1], '#e8c987', '#33240c', 3, 'g-c'),
    { c: 'clock-hand', box: [A[0] - 5, A[1] - 38, 10, 48], svg: path('M5 0 L7.6 12 L6 38 A3 3 0 1 1 4 38 L2.4 12Z', '#241a10') },
    { c: 'clock-shade', svg: '<defs><linearGradient id="cs1" x1="0" x2="1"><stop offset="0" stop-color="#150d04" stop-opacity=".78"/><stop offset=".6" stop-color="#150d04" stop-opacity="0"/></linearGradient></defs>' + rect(0, 0, W, H, 'url(#cs1)') },
  ];
}

// ── Lighthouse ──────────────────────────────────────────────────────────────
function lighthouse(): Layer[] {
  const r = rng(33);
  const lamp: Pt = [268, 36];
  const sky = '<defs><linearGradient id="ls" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1a33"/><stop offset=".7" stop-color="#33476a"/></linearGradient></defs>' + rect(0, 0, W, H, 'url(#ls)') + times(46, () => circle(r() * W, r() * 70, 0.4 + r() * 0.7, '#dfe8ff', `opacity="${n(0.3 + r() * 0.6)}"`)) + path('M0 88 q22 -16 50 -8 q18 -16 44 -4 q30 -8 44 8 L340 90 V100 H0Z', '#223250');
  const beam = '<defs><linearGradient id="lb" x1="1" x2="0"><stop offset="0" stop-color="#fff4c4" stop-opacity=".95"/><stop offset="1" stop-color="#fff4c4" stop-opacity="0"/></linearGradient></defs>' + poly([[260, 30], [260, 34], [0, 64], [0, 0]], 'url(#lb)');
  const tower =
    path('M40 112 Q50 84 78 80 Q108 78 128 96 L140 112Z', '#141c2b') + path('M62 84 q14 -5 26 -3 l-6 6z', '#2a374e') +
    path('M56 82 L60 26 H76 L80 82Z', '#f2ece0') + path('M57.6 60 L58.8 44 H77.2 L78.4 60Z', '#c5402f') + path('M68 82 L68 26 H76 L80 82Z', '#1a2236', 'opacity=".28"') +
    rect(56, 22, 24, 4, '#22283a') + rect(60, 10, 16, 12, '#fff1b0') + times(4, (i) => rect(60 + i * 5, 10, 1.2, 12, '#22283a')) + path('M57 10 L68 0 L79 10Z', '#c5402f') + rect(66, 70, 5, 12, '#22283a');
  const sea = (seed: number, y: number, fill: string, crest: string) => {
    const q = rng(seed);
    let d = `M0 ${H + 6} L0 ${y}`;
    for (let x = 0; x < W * 2; x += 34) d += ` q8.5 -5 17 0 t17 0`;
    return path(`${d} L${W * 2} ${H + 6}Z`, fill) + times(18, () => line(q() * W * 2, y + 5 + q() * 14, q() * W * 2 + 14, y + 5 + q() * 14, crest, 0.9, 'opacity="0"')) + times(16, () => { const x = q() * W * 2; const yy = y + 5 + q() * 16; return line(x, yy, x + 8 + q() * 12, yy, crest, 1, 'opacity=".55" stroke-linecap="round"'); });
  };
  return [
    { c: 'light-sky', svg: sky },
    { c: 'light-cloud', box: [-30, 8, 420, 44], svg: [[60, 24, 1], [190, 12, 0.8], [330, 26, 1.1]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#4c618a" opacity=".5"><ellipse cx="0" cy="8" rx="38" ry="6"/><ellipse cx="-8" cy="3" rx="16" ry="7"/><ellipse cx="12" cy="4" rx="12" ry="5"/></g>`).join('') },
    { c: 'light-beam light-b1', svg: beam },
    { c: 'light-beam light-b2', svg: `<g transform="translate(${lamp[0] * 2} 0) scale(-1 1)">${beam}</g>` },
    { c: 'light-tower', box: [200, 14, 140, 112], svg: tower },
    { c: 'light-flare', box: [lamp[0] - 46, lamp[1] - 50, 92, 92], svg: '<defs><radialGradient id="lf"><stop offset="0" stop-color="#fffbe0"/><stop offset=".22" stop-color="#ffeeb0" stop-opacity=".8"/><stop offset="1" stop-color="#ffeeb0" stop-opacity="0"/></radialGradient></defs>' + circle(46, 46, 46, 'url(#lf)') },
    { c: 'light-sea light-s1', box: [0, 0, W * 2, H], svg: sea(2, 92, '#1c2f4e', '#9fb7dc') },
    { c: 'light-sea light-s2', box: [0, 0, W * 2, H], svg: sea(6, 108, '#13223c', '#7f9cc9') },
  ];
}

// ── Arcade cabinet: real pixels ─────────────────────────────────────────────
const PX = 4;
function sprite(rows: readonly string[], pal: Record<string, string>, s = PX): string {
  return rows.map((row, y) => [...row].map((c, x) => (pal[c] ? rect(x * s, y * s, s + 0.15, s + 0.15, pal[c]) : '')).join('')).join('');
}
const BOT_TOP = ['..aaaa....', '.abbbba...', '.abyyba...', '.abbbbacc.', '..aaaa.cww', '.dddddcccc', '.d.dd.....'];
const BOT_A = ['..d..d....', '..e..e....'];
const BOT_B = ['.d....d...', '.e....e...'];
const BUG = ['r..rr..r', '.rrrrrr.', 'rrwrrwrr', 'rrrrrrrr', '.r.rr.r.', 'r......r'];
function cabinet(): Layer[] {
  const pal = { a: '#4de0c2', b: '#17333f', y: '#ffe45c', c: '#8d93b8', w: '#ffffff', d: '#2ea893', e: '#ff8a3c', r: '#ff4f7b' };
  const r = rng(61);
  const sky = rect(0, 0, W, H, '#150d26') + times(40, () => rect(Math.floor(r() * 85) * PX, Math.floor(r() * 24) * PX, r() < 0.2 ? 4 : 2, r() < 0.2 ? 4 : 2, ['#6b5aa0', '#fff', '#ffe45c'][Math.floor(r() * 3)], `opacity="${n(0.4 + r() * 0.6)}"`));
  const city = times(43, (i) => {
    const h = [5, 7, 7, 4, 9, 9, 6, 8, 3, 5, 10][(i * 7) % 11];
    return rect(i * 16, 96 - h * PX, 16.2, h * PX + 8, '#2a1b4a') + times(h - 1, (k) => (r() < 0.4 ? rect(i * 16 + 4, 96 - h * PX + 4 + k * PX, 3, 2.4, '#ffb347') : ''));
  });
  const ground = times(86, (i) => rect(i * 8, 100, 8.1, 4, i % 2 ? '#ff4f7b' : '#c53262') + rect(i * 8, 104, 8.1, 48, i % 4 < 2 ? '#3a1f55' : '#33194c'));
  const bug = sprite(BUG, pal, 3.4);
  const pop = [[0, -9], [7, -6], [9, 1], [5, 8], [-3, 9], [-9, 4], [-8, -5]].map(([x, y]) => rect(14 + x * 1.35, 12 + y * 1.35, 4, 4, '#ffe45c')).join('') + rect(12, 10, 7, 7, '#fff');
  return [
    { c: 'cab-sky', svg: sky },
    { c: 'cab-scroll cab-city', box: [0, 0, W * 2, H], svg: city },
    { c: 'cab-scroll cab-ground', box: [0, 0, W * 2, H], svg: ground },
    { c: 'cab-shot', box: [200, 78, 140, 4], svg: rect(0, 0, 140, 4, '#fff') + times(17, (i) => rect(i * 8 + 2, i % 2 ? 0 : 2.6, 4, 1.6, '#4de0c2')) },
    { c: 'cab-bug', box: [300, 66, 28, 21], svg: bug },
    { c: 'cab-pop', box: [298, 62, 32, 32], svg: pop },
    { c: 'cab-bot', box: [160, 64, 40, 36], kids: [{ c: 'cab-top', box: [0, 0, 40, 28], svg: sprite(BOT_TOP, pal) }, { c: 'cab-legs cab-l1', box: [0, 28, 40, 8], svg: sprite(BOT_A, pal) }, { c: 'cab-legs cab-l2', box: [0, 28, 40, 8], svg: sprite(BOT_B, pal) }] },
    { c: 'cab-lines', svg: times(50, (i) => rect(0, i * 3, W, 1, '#000', 'opacity=".2"')) + '<defs><radialGradient id="cv" cx=".5" cy=".4" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient></defs>' + rect(0, 0, W, H, 'url(#cv)') },
  ];
}

// ── Stained glass ───────────────────────────────────────────────────────────
function glasswork(): Layer[] {
  const cx = 256;
  const cy = 56;
  const cols = [['#b3261e', '#e0483b'], ['#d9851c', '#ffb84a'], ['#1f5f8b', '#3f95cc'], ['#2f7d4f', '#53b67c'], ['#6a3b8f', '#9a63c4'], ['#c9a227', '#ffdf6b']] as const;
  const groups = ['', '', ''];
  const lead: string[] = [];
  let base = '';
  const pane = (pts: Pt[], k: number, g: number) => {
    base += poly(pts, cols[k][0]);
    groups[g] += poly(pts, cols[k][1]);
    lead.push(`M${pts.map((p) => p.map(n).join(' ')).join('L')}Z`);
  };
  const pol = (rr: number, a: number): Pt => [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.94];
  const rings: [number, number, number, readonly number[]][] = [[14, 34, 8, [1, 5]], [34, 62, 16, [2, 0, 2, 4]], [62, 104, 16, [3, 2, 4, 2]], [104, 170, 20, [4, 2, 3, 2, 0]], [170, 300, 20, [2, 4, 2, 3]]];
  rings.forEach(([a, b, k, c], ri) => {
    for (let i = 0; i < k; i++) {
      const t0 = ((i + (ri % 2) * 0.5) / k) * TAU;
      const t1 = t0 + TAU / k;
      const m = (t0 + t1) / 2;
      pane(ri < 2 ? [pol(a, t0), pol(b * 0.9, t0), pol(b * 1.1, m), pol(b * 0.9, t1), pol(a, t1)] : [pol(a * 0.96, t0), pol(b, t0), pol(b, m), pol(b, t1), pol(a * 0.96, t1)], c[i % c.length], (i + ri) % 3);
    }
  });
  const sun = circle(cx, cy, 15, '#f7c843') + circle(cx, cy, 15, 'none', 'stroke="#17111d" stroke-width="3"') + circle(cx, cy, 6.5, '#fff1b8');
  return [
    { c: 'glass-base', svg: rect(0, 0, W, H, '#1d1428') + base },
    { c: 'glass-lit glass-g0', svg: groups[0] },
    { c: 'glass-lit glass-g1', svg: groups[1] },
    { c: 'glass-lit glass-g2', svg: groups[2] },
    { c: 'glass-lead', svg: path(lead.join(''), 'none', 'stroke="#17111d" stroke-width="2.6" stroke-linejoin="round"') + path(lead.join(''), 'none', 'stroke="#51465e" stroke-width=".6" stroke-linejoin="round"') + sun },
    { c: 'glass-ray', box: [120, -40, 120, 230], svg: '<defs><linearGradient id="gr" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff4cf" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' + rect(0, 0, 120, 230, 'url(#gr)') },
    { c: 'glass-shade', svg: '<defs><linearGradient id="gs" x1="0" x2="1"><stop offset="0" stop-color="#0d0813" stop-opacity=".72"/><stop offset=".55" stop-color="#0d0813" stop-opacity="0"/></linearGradient></defs>' + rect(0, 0, W, H, 'url(#gs)') },
  ];
}

export const SCENES: Record<string, () => Layer[]> = {
  tide, kiln, radar, grinder, blueprint, visor, railshot, slag, splitflap, papercut, koi, clockwork, lighthouse, cabinet, glasswork,
};
