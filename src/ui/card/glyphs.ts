// One set of small pictures on a 24 x 24 grid, for emblems and achievement
// medals. Solid shapes in the current colour; `--cut` is what shows through.
const P = (d: string) => `<path d="${d}"/>`;
const S = (d: string, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const K = (d: string, w = 1.3) => `<path d="${d}" fill="none" stroke="var(--cut)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const H = (d: string) => `<path d="${d}" fill="var(--cut)"/>`;
const O = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const D = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--cut)"/>`;
const at = (t: string, g: string) => `<g transform="${t}">${g}</g>`;
const ring = (n: number, g: string, x = 12, y = 12) => Array.from({ length: n }, (_, i) => at(`rotate(${(360 / n) * i} ${x} ${y})`, g)).join('');

const slug = P('M10 8 Q10 3.5 12 2 Q14 3.5 14 8 V19 H10Z') + K('M10 10 H14 M10 16 H14') + P('M9.4 20 H14.6 V22 H9.4Z');
const hat = P('M6.4 14 C6.4 7 8 4.6 10 5.4 Q12 6.4 14 5.4 C16 4.6 17.6 7 17.6 14Z M2 15.4 Q12 19.6 22 15.4 Q21 19.4 12 19.4 Q3 19.4 2 15.4Z') + K('M6.4 12.6 Q12 14.6 17.6 12.6', 1.5);

export const GLYPHS: Record<string, string> = {
  // Emblems
  star: P('M12 1.8 L15 8.8 L22.6 9.5 L16.8 14.4 L18.6 21.8 L12 17.8 L5.4 21.8 L7.2 14.4 L1.4 9.5 L9 8.8Z'),
  reticle: S('M12 1.8 V7.4 M12 16.6 V22.2 M1.8 12 H7.4 M16.6 12 H22.2', 2.2) + '<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="2"/>' + O(12, 12, 1.7),
  rocket: P('M12 1 C16.4 4.4 17.2 9.6 15.8 16 H8.2 C6.8 9.6 7.6 4.4 12 1Z M7.4 11 L3.6 15.6 V19.6 L8 16.6Z M16.6 11 L20.4 15.6 V19.6 L16 16.6Z M9.6 17.4 H14.4 L12 23.4Z') + D(12, 8.6, 2),
  gear: ring(8, P('M10.2 1.4 H13.8 L14.6 6 H9.4Z')) + O(12, 12, 7.6) + D(12, 12, 3),
  bolt: P('M14.4 1 L4 13.6 H11 L8.6 23 L20 9.6 H12.8Z'),
  paw: P('M12 12.2 C15.6 12.2 19 16 18.4 19.2 C17.8 22 14.6 20.8 12 20.8 C9.4 20.8 6.2 22 5.6 19.2 C5 16 8.4 12.2 12 12.2Z') + '<ellipse cx="4.6" cy="11.4" rx="2.2" ry="3" transform="rotate(-24 4.6 11.4)"/><ellipse cx="9" cy="6.4" rx="2.3" ry="3.3" transform="rotate(-8 9 6.4)"/><ellipse cx="15" cy="6.4" rx="2.3" ry="3.3" transform="rotate(8 15 6.4)"/><ellipse cx="19.4" cy="11.4" rx="2.2" ry="3" transform="rotate(24 19.4 11.4)"/>',
  house: P('M12 2 L23 11.6 L21 13.6 L19.6 12.4 V21.6 H4.4 V12.4 L3 13.6 L1 11.6Z M16.6 3 H19.4 V7.4 L16.6 5Z') + H('M9.8 14 H14.2 V21.6 H9.8Z'),
  heart: P('M12 21.6 C4 15.6 1.6 11.6 1.6 7.8 C1.6 2.6 9 0.8 12 6.2 C15 0.8 22.4 2.6 22.4 7.8 C22.4 11.6 20 15.6 12 21.6Z') + K('M5 8.4 Q5 5.6 7.4 5.4', 1.5),
  dice: at('rotate(-9 12 12)', P('M5.4 3 H18.6 Q21 3 21 5.4 V18.6 Q21 21 18.6 21 H5.4 Q3 21 3 18.6 V5.4 Q3 3 5.4 3Z') + D(7.6, 7.6, 1.7) + D(16.4, 7.6, 1.7) + D(12, 12, 1.7) + D(7.6, 16.4, 1.7) + D(16.4, 16.4, 1.7)),
  banana: P('M5.4 2.4 L8 1.6 L8.8 5 C10 11.4 14.4 15.6 21.6 16 L22.4 18.4 C18.6 23.4 9.6 23 5.8 16.4 C3.6 12.6 4 8 6.2 5.4Z') + K('M7.6 6 C7.8 13 12.6 18.6 21 18', 1.2),
  scales: S('M12 3 V20 M4.6 6.6 H19.4 M7.6 21 H16.4', 2) + P('M1 14 H8.4 Q7.8 17.6 4.7 17.6 Q1.6 17.6 1 14Z M15.6 14 H23 Q22.4 17.6 19.3 17.6 Q16.2 17.6 15.6 14Z') + S('M4.7 7 L1.8 14 M4.7 7 L7.6 14 M19.3 7 L16.4 14 M19.3 7 L22.2 14', 1) + O(12, 3, 1.7),
  skull: P('M12 1.8 C18.4 1.8 21.6 6 21.6 11 C21.6 14.6 19.8 16.4 17.6 17.4 V21.8 H6.4 V17.4 C4.2 16.4 2.4 14.6 2.4 11 C2.4 6 5.6 1.8 12 1.8Z') + '<ellipse cx="7.9" cy="11.2" rx="2.7" ry="3" fill="var(--cut)"/><ellipse cx="16.1" cy="11.2" rx="2.7" ry="3" fill="var(--cut)"/>' + H('M12 14 L13.5 17 H10.5Z') + K('M10 19.4 V21.8 M14 19.4 V21.8'),
  flame: P('M12.6 1 C13.4 5.6 19.8 8.4 19.8 15 C19.8 19.8 16.4 23 12 23 C7.6 23 4.2 19.8 4.2 15.2 C4.2 11.8 6.2 9.8 7.2 7.2 C8.6 8 9.4 9.2 9.6 10.8 C11.8 8.4 12.8 5 12.6 1Z') + H('M12.2 12.6 C12.8 15 15.6 15.6 15.6 18.4 C15.6 20.4 14 21.6 12 21.6 C10 21.6 8.4 20.4 8.4 18.4 C8.4 16.2 11.4 15.4 12.2 12.6Z'),
  wing: P('M1.6 3 C9.6 2.6 14 5 16 8.8 L22.8 6.4 C22.4 10.2 20.4 12.4 17.8 13.4 L21.6 13.6 C20.2 16.8 17.6 18 14.8 18 L17.4 19.6 C11 23 4.4 19.4 3.2 13 C2.6 9.6 2.4 6.6 1.6 3Z') + K('M5.4 7.6 C9.4 7.4 13 9.6 16 8.8 M6.2 11.6 C10 12.2 14 14.2 17.8 13.4 M8 15.4 C10.4 16.8 12.4 18 14.8 18', 1.4),
  anchor: S('M12 7 V21.4 M7.4 10.6 H16.6 M3 14 C4 19.4 8 21.6 12 21.6 C16 21.6 20 19.4 21 14', 2.3) + '<circle cx="12" cy="4.4" r="2.4" fill="none" stroke="currentColor" stroke-width="2"/>' + P('M1 16.4 L3.4 11.4 L6.4 16Z M23 16.4 L20.6 11.4 L17.6 16Z'),
  table: '<ellipse cx="12" cy="9.6" rx="10.6" ry="3.9"/>' + P('M10.7 13 H13.3 V18 L18 21.6 H6 L10.7 18Z M1.4 10.6 Q12 17.4 22.6 10.6 V12.4 Q12 18.6 1.4 12.4Z') + K('M5 9.4 H8 M16 9.4 H19 M10.6 7.6 H13.4 M10.6 11.4 H13.4', 1.2),
  box: P('M12 1.6 L22 6.4 V17.6 L12 22.4 L2 17.6 V6.4Z') + K('M2.6 6.8 L12 11.4 L21.4 6.8 M12 11.4 V22 M7 4.2 L16.8 9 V13', 1.4),
  mountain: P('M1 21 L9 5.4 L12.6 11.4 L15.4 7.6 L23 21Z M12 5.2 V0.8 L16.4 2.6 L12.9 4 V5.2Z') + H('M9 7.8 L11.6 12.4 L9.8 11.6 L8.6 13.2 L7.2 11.6Z'),
  crown: P('M2 7 L7.2 11 L12 3 L16.8 11 L22 7 L20 18 H4Z M4 19.4 H20 V22 H4Z') + O(2, 6, 1.6) + O(22, 6, 1.6) + O(12, 2.6, 1.7) + D(12, 14.4, 1.5) + D(7.6, 15, 1.1) + D(16.4, 15, 1.1),
  // Achievements
  slug, hat,
  slugs: at('translate(-6 1)', slug) + at('translate(6 1)', slug) + at('translate(0 -1)', slug),
  tally: S('M5 4 V20 M9.7 4 V20 M14.3 4 V20 M19 4 V20', 2.4) + S('M1.8 17 L22.2 7', 2.4),
  trigger: P('M1.6 5 H22 V9.4 H16.8 L18.8 21 H13.4 L12.2 14.8 H8 Q6 14.8 5.4 12.6 L4.6 9.4 H1.6Z') + H('M7.4 9.6 H11.2 L11.8 12.8 H9.6 Q8 12.8 7.4 9.6Z'),
  coil: S('M6 3 V21 M18 3 V21', 2.2) + S('M6 5.4 L18 8.2 M6 9.4 L18 12.2 M6 13.4 L18 16.2 M6 17.4 L18 20.2', 1.9),
  phone: P('M1.6 8.6 C4.6 3 19.4 3 22.4 8.6 V11.6 H16.8 L16 8.8 Q12 7.6 8 8.8 L7.2 11.6 H1.6Z M8.6 11 H15.4 L20 17.4 V21 H4 V17.4Z') + D(12, 15.8, 2.7),
  caliper: P('M2 3 H22 V7.4 H8.4 V20 L5 13 V7.4 H2Z M11 8.4 H17 V13 L13.6 20 V13 H11Z') + K('M10.6 3.4 V5.4 M13 3.4 V6 M15.4 3.4 V5.4 M17.8 3.4 V6 M20 3.4 V5.4', 1),
  half: '<circle cx="12" cy="12" r="9.4" fill="none" stroke="currentColor" stroke-width="2.2"/>' + P('M12 2.6 A9.4 9.4 0 0 0 12 21.4Z'),
  bird: P('M1.4 9.4 L5.4 7.6 C6.4 4.4 10.4 4 12 7.2 C15 8.6 18.4 7.6 22.6 4.6 C21.6 11 19.6 17 12.6 17.6 L11.8 21.4 H9.8 L10.2 17.2 C6.6 16 5.2 13 5.2 10Z') + D(8.2, 7.6, 1) + K('M11 11.4 C13.6 13 16.4 12.4 18.8 10.4'),
  tag: at('rotate(12 12 12)', P('M12.6 2 H21 Q22 2 22 3 V11.4 L11.4 22 L2 12.6Z') + D(17.8, 6.2, 1.8) + K('M8.6 15 L14.4 9.4 M8.6 10.8 V11 M14 15 V15.2', 1.8)),
  roll: P('M6.6 3 H17.4 V14 H22 V21.4 L19.8 20 L17.6 21.4 L15.4 20 L13.2 21.4 L11 20 V15.6 H6.6Z') + '<ellipse cx="6.6" cy="9.3" rx="4.6" ry="6.3"/><ellipse cx="6.6" cy="9.3" rx="1.8" ry="2.6" fill="var(--cut)"/>' + K('M11 14 H17.4 M12 5 Q13 9 11.4 14', 1),
  hand: P('M7 12 V5.4 Q8.5 3.6 10 5.4 V11 L10.6 11 V3 Q12.1 1.2 13.6 3 V11 L14.2 11 V4.4 Q15.7 2.6 17.2 4.4 V12 L17.7 12 V7.4 Q19.2 5.8 20.6 7.4 V16 Q20 22.6 13.6 22.6 Q9.4 22.6 7.4 19 L3 12.6 Q3.4 10.4 5.6 11.4Z'),
  gem: P('M6 3.4 H18 L22.6 9.4 L12 21.8 L1.4 9.4Z') + K('M1.8 9.4 H22.2 M8.6 9.4 L12 21 L15.4 9.4 L12 3.8Z', 1.2),
  balloon: '<ellipse cx="12" cy="8.8" rx="7.2" ry="8"/>' + P('M10.4 18.6 L12 16.4 L13.6 18.6Z') + S('M12 18.8 C14 20.4 10 21.2 12 23', 1.4) + K('M8 8.4 Q8.2 5 11 4.2', 1.5),
  mail: P('M5.4 8 H22.4 V20 H5.4Z') + K('M5.6 8.4 L13.9 15 L22.2 8.4', 1.6) + S('M1.4 10.4 H3.8 M0.8 14 H3.8 M2 17.6 H3.8', 1.7),
  plane: P('M12 1 C13.6 1 14 3.6 14 5.4 V9 L22.6 14 V16.4 L14 13.8 L13.6 18.6 L16.6 20.8 V22.4 L12 21.2 L7.4 22.4 V20.8 L10.4 18.6 L10 13.8 L1.4 16.4 V14 L10 9 V5.4 C10 3.6 10.4 1 12 1Z'),
  bricks: P('M2 3.6 H22 V20.4 H2Z') + K('M2 9.2 H22 M2 14.8 H22 M9 3.8 V9 M16 3.8 V9 M5.6 9.4 V14.6 M12.4 9.4 V14.6 M19 9.4 V14.6 M9 15 V20.2 M16 15 V20.2', 1.4),
  ricochet: P('M1.4 2 H4.6 V22 H1.4Z') + S('M20.4 3.4 L6.4 11.6 L18.6 19', 2.2) + P('M22.6 21.4 L15 20.6 L18.8 14.4Z'),
  flower: ring(6, '<ellipse cx="12" cy="4" rx="2.6" ry="3.6"/>', 12, 9.4) + D(12, 9.4, 2.4) + S('M12 15 V23', 2) + P('M12 21.4 C8 21.6 6 19.4 5.4 17 C9 16.6 11.6 18 12 21.4Z'),
  gauge: P('M12 3.6 C18.6 3.6 23 8.6 23 14.6 Q23 17.6 21.8 20 H2.2 Q1 17.6 1 14.6 C1 8.6 5.4 3.6 12 3.6Z') + K('M4.4 14.4 H6 M6.4 8.6 L7.6 9.8 M12 6.2 V8 M19.6 14.4 H18', 1.4) + K('M12 15.6 L17.4 9.4', 2.2) + D(12, 15.8, 2),
  wind: S('M2 8.4 H14.4 C18 8.4 18 3.4 14.8 3.4 C12.8 3.4 12.4 5 12.8 6 M2 12.4 H19.4 C23 12.4 23 7.4 20 7.4 M2 16.4 H13 C16.6 16.4 16.6 21.4 13.6 21.4 C11.6 21.4 11.2 19.8 11.6 18.8', 2),
  comet: O(16.6, 16.6, 5.4) + P('M1.4 1.4 L18.4 10.6 L11.4 14Z M1.2 8.4 L12.6 15 L11 18Z M8.6 1.2 L20.2 12 L16 11Z') + K('M13.8 16.2 Q14 14 16 13.8', 1.4),
  shoe: P('M2 6 L6.4 5 C7.6 8.4 10.2 8 11.6 7 L16.6 12.6 C19.6 13.6 22.6 13.6 22.6 17 H2Z M2 18.2 H22.6 V20.4 H2Z') + K('M11.2 11.6 L13.4 9.8 M13.2 13.4 L15.2 11.6 M4 12.4 C6 13 7.6 14.6 8 16.8', 1.2),
  medal: P('M5 1 H10 L12.4 7 L14 1 H19 L15.4 9.6 H8.6Z') + O(12, 15.6, 6.6) + H('M12 11.6 L13.2 14.2 L16 14.5 L13.9 16.3 L14.5 19.1 L12 17.6 L9.5 19.1 L10.1 16.3 L8 14.5 L10.8 14.2Z'),
  podium: P('M8.4 7 H15.6 V21 H8.4Z M1.4 12 H7.4 V21 H1.4Z M16.6 14.6 H22.6 V21 H16.6Z') + O(12, 3.8, 2.2) + K('M11 11.4 L12.4 10.2 V15', 1.5),
  shapes: O(6.6, 7, 4.6) + P('M17.2 2 L22.4 11.4 H12Z M7 13.6 H17 V22.4 H7Z'),
  compass: '<circle cx="12" cy="12" r="9.6" fill="none" stroke="currentColor" stroke-width="2.2"/>' + P('M17.4 6.6 L13.8 13.8 L6.6 17.4 L10.2 10.2Z') + D(12, 12, 1.4),
  map: P('M1.6 5 L8.4 2.4 L15.6 5 L22.4 2.4 V19 L15.6 21.6 L8.4 19 L1.6 21.6Z') + K('M8.4 3 V18.6 M15.6 5.4 V21 M10.6 14.6 L13.6 9.6 M10.6 9.6 L13.6 14.6', 1.3),
  pin: P('M12 1.4 C16.8 1.4 20 5 20 9.2 C20 14.8 12 22.8 12 22.8 C12 22.8 4 14.8 4 9.2 C4 5 7.2 1.4 12 1.4Z') + D(12, 9.2, 3.1),
  loop: S('M4 11 C4 6.4 8 4.4 12 4.4 H17.6 M20 13 C20 17.6 16 19.6 12 19.6 H6.4', 2.4) + P('M16 0.4 L22.4 4.4 L16 8.4Z M8 23.6 L1.6 19.6 L8 15.6Z'),
  foils: S('M4 3 L19 20 M20 3 L5 20', 2.2) + S('M14.6 19.4 L20.4 14.4 M9.4 19.4 L3.6 14.4', 2.2) + O(20.4, 21.4, 1.7) + O(3.6, 21.4, 1.7),
  clock: O(12, 12, 10.2) + K('M12 5.6 V12 L16.4 14.6', 2) + K('M12 3 V3.8 M21 12 H20.2 M12 21 V20.2 M3 12 H3.8', 1.3),
  film: P('M2 3 H22 V21 H2Z') + H('M7 5.4 H17 V11 H7Z M7 13 H17 V18.6 H7Z') + K('M4.4 5.4 V6.6 M4.4 9.6 V10.8 M4.4 13.8 V15 M4.4 18 V19 M19.6 5.4 V6.6 M19.6 9.6 V10.8 M19.6 13.8 V15 M19.6 18 V19', 1.7),
  column: P('M3 2 H21 V5.4 H3Z M5.4 6.6 H18.6 V18 H5.4Z M3 19 H21 V22.4 H3Z') + K('M9 7.4 V17.4 M12 7.4 V17.4 M15 7.4 V17.4', 1.3),
  bus: P('M4 2.4 H20 Q21.6 2.4 21.6 4.4 V19 H19.6 V21.8 H16.4 V19 H7.6 V21.8 H4.4 V19 H2.4 V4.4 Q2.4 2.4 4 2.4Z') + H('M4.6 7.4 H19.4 V12.6 H4.6Z') + K('M8 4.9 H16', 1.3) + D(6, 15.8, 1.3) + D(18, 15.8, 1.3),
  calendar: P('M2 4.4 H22 V21.6 H2Z M6 1.4 H8.4 V5 H6Z M15.6 1.4 H18 V5 H15.6Z') + K('M2.4 8.8 H21.6', 1.4) + D(6.6, 12.6, 1.2) + D(12, 12.6, 1.2) + D(17.4, 12.6, 1.2) + D(6.6, 17.4, 1.2) + K('M10.4 17.2 L12 18.8 L15.6 15.4', 1.5),
  tree: P('M12 0.8 L17 7.4 H14.8 L19 13 H16.4 L21.4 19.4 H13.6 V23 H10.4 V19.4 H2.6 L7.6 13 H5 L9.2 7.4 H7Z'),
  lighthouse: P('M9 7.4 H15 L17 21 H7Z M8.2 5 H15.8 V6.6 H8.2Z M9.4 2.6 Q12 0 14.6 2.6 V5 H9.4Z M4.6 21 H19.4 V23 H4.6Z') + K('M8.4 11 L15.8 13 M7.8 16 L16.4 18.2', 1.8) + P('M17 2.2 L23.4 0 V7.6 L17 5.2Z M7 2.2 L0.6 0 V7.6 L7 5.2Z'),
  bowtie: P('M1.6 5.6 Q6 6.4 9.8 9.8 H14.2 Q18 6.4 22.4 5.6 V18.4 Q18 17.6 14.2 14.2 H9.8 Q6 17.6 1.6 18.4Z') + K('M9.8 9.6 V14.4 M14.2 9.6 V14.4 M4.4 10.4 L7.6 11.4 M19.6 10.4 L16.4 11.4', 1.3),
  shelf: P('M1.4 10 H22.6 V12 H1.4Z M1.4 20 H22.6 V22 H1.4Z M3 3 H5.6 V10 H3Z M6.4 1.8 H9 V10 H6.4Z M10.4 3.4 L12.8 2.8 L14.6 9.6 L12.2 10.2Z M16 5 H21.4 V10 H16Z M4 15 H9.4 V20 H4Z') + '<circle cx="16.4" cy="16.4" r="3.6"/>',
  lock: P('M4 10.4 H20 V22 H4Z') + S('M7.4 10.4 V7 C7.4 1.4 16.6 1.4 16.6 7 V10.4', 2.5) + D(12, 15, 1.8) + K('M12 15.6 V18.8', 1.8),
  list: P('M4 2.4 H20 V22.4 H4Z M8.4 0.8 H15.6 V4.4 H8.4Z') + K('M6.6 9 L7.8 10.2 L9.8 7.8 M6.6 14 L7.8 15.2 L9.8 12.8 M12 9.2 H17.4 M12 14.2 H17.4 M6.8 18.8 H9.4 M12 18.8 H17.4', 1.4),
  thumb: P('M9 11 L12.4 2 C15.4 1.8 15.6 4.4 14.8 8.8 H20.4 Q22.6 9.2 22 11.6 L20 19.8 Q19.4 21.4 17.4 21.4 H11 Q9 21 9 19.6Z M2 10.6 H7.4 V21.6 H2Z'),
  camera: P('M8.4 3.4 H15.6 L17.2 6.4 H22.4 V20.4 H1.6 V6.4 H6.8Z') + D(12, 13, 4.6) + '<circle cx="12" cy="13" r="2.5"/>',
  arm: P('M1.6 9 H15 V7.4 Q19.4 5.8 21.6 8 L22.6 12 L21.4 15.6 Q19.4 17.8 15 16.2 V14.8 H1.6Z') + K('M15 9 V14.8 M18 10 H22 M18 12 H22.4 M18 14 H21.8', 1.2),
  twins: at('translate(-1.4 -4) scale(.72)', hat) + at('translate(7.6 7.4) scale(.72)', hat),
  whistle: P('M1.6 6.4 H22.4 V11 H16.6 A6.4 6.4 0 1 1 6.2 9.6 L1.6 9.6Z') + D(10.8, 14.4, 2.2) + S('M12 3.6 V1.4 M16 3.6 L17 1.6 M8 3.6 L7 1.6', 1.5),
  egg: P('M11.4 2.4 C16.4 1.6 18.4 5.4 20.4 8.4 C23.6 12.6 21.2 18.4 16.8 18.8 C13.6 19 13.2 21.8 9 21.4 C3.8 20.8 1.4 15.8 2.6 11.4 C3.8 7.4 6.4 3.2 11.4 2.4Z') + D(11.6, 11.4, 4.6) + '<path d="M9.4 11 Q9.6 9 11.6 8.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  anvil: P('M1.4 5 H22.6 V8.6 C18.4 9 16 10.4 15 13.4 L18.4 18 V21 H5.6 V18 L9 13.4 C8 10 5 8.6 1.4 8.6Z') + S('M8 0.8 V2.6 M12 0.8 V3 M16 0.8 V2.6', 1.5),
  flag: P('M4 1.4 H6.4 V22.8 H4Z M7.4 3 Q11 0.8 14.4 3 T22.4 3 V13.4 Q18 15.4 14.4 13.4 T7.4 13.4Z') + K('M10.4 7.6 Q12.4 6.4 14.4 7.6 T18.4 7.8', 1.2),
  cat: P('M3.4 23 C2.6 15.4 5 12.6 6.2 10.4 L5.4 2 L9 5 H12.6 L16.4 2 L15.8 9.6 C14.8 12 16.8 14 16.8 23Z') + S('M16.6 21.8 C22.4 21.8 22.6 16.6 20.2 13.8', 2.2) + D(8.6, 8, 0.95) + D(12.8, 8, 0.95),
  mug: P('M3 8 H17 V18.4 Q17 22.6 12.8 22.6 H7.2 Q3 22.6 3 18.4Z') + S('M17 10.6 H19 Q22 10.6 22 13.8 Q22 17 19 17 H17 M7 1.6 Q5.4 3.4 7 5.4 M12.4 1.6 Q10.8 3.4 12.4 5.4', 2),
  throne: P('M5.6 5 L8.4 2 L12 5 L15.6 2 L18.4 5 V13.4 H21.4 V22.6 H18 V18.6 H6 V22.6 H2.6 V13.4 H5.6Z') + K('M5.8 13.6 H18.2 M9 8.4 H15', 1.5),
  hole: O(12, 12, 5) + '<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-24 12 12)"/>' + K('M7.2 11.4 Q12 14.6 16.4 9.4', 1.5),
  telescope: P('M1.4 12.6 L3 9.2 L15.4 2 L19.4 8.8 L6.6 15.6 L2.8 15.6Z M17 1.4 L19 0.4 L23 7.4 L21 8.6Z') + S('M11.4 13.6 V17 M11.4 16 L6.8 23 M11.4 16 L16 23', 2) + K('M7 7.2 L10.4 13.2', 1.3),
  orbit: O(8.4, 15.4, 6.6) + S('M3.4 6 C9 1 17.6 5.6 18.4 14.6', 1.9) + P('M14.6 13.6 L22.4 12.8 L19 20Z') + K('M4 13.4 C7 16.4 10.6 16.8 14 15.4', 1.3),
  odometer: P('M1.6 6 H22.4 V18 H1.6Z') + K('M8.6 6 V18 M15.4 6 V18', 1.4) + K('M4 9.8 L5.4 8.9 V15.1 M12 8.9 Q10.3 8.9 10.3 12 Q10.3 15.1 12 15.1 Q13.7 15.1 13.7 12 Q13.7 8.9 12 8.9 M19 8.9 Q17.3 8.9 17.3 12 Q17.3 15.1 19 15.1 Q20.7 15.1 20.7 12 Q20.7 8.9 19 8.9', 1.4),
  unknown: S('M7.6 8 C7.6 2.4 16.6 2.6 16.4 8.2 C16.2 11.6 12 11.4 12 15.4', 2.8) + O(12, 20.4, 1.9),
};

// Which picture each achievement wears; its emblem reward, if it has one, is
// usually the same.
const FEAT: Record<string, string> = {
  first_frag: 'reticle', first_head: 'hat', frags_10: 'tally', frags_100: 'slug', frags_500: 'slugs', frags_2500: 'trigger', frags_10000: 'coil',
  heads_50: 'skull', heads_500: 'hat', far_1: 'phone', acc_35: 'caliper', acc_50: 'half', double_1: 'bird', triple_1: 'tag', streak_3: 'roll',
  streak_5: 'hand', streak_10: 'flame', streak_20: 'gem', ender_1: 'balloon', boost_1: 'rocket', boostkill_1: 'mail', boostkill_50: 'plane',
  wall_1: 'bricks', wallkill_1: 'ricochet', wallkill_25: 'flower', speed_15: 'gauge', speed_20: 'wind', speed_30: 'comet', air_4: 'wing', marathon: 'shoe', metres_1000: 'odometer',
  podium_1: 'medal', podium_10: 'podium', win_1: 'crown', win_10: 'crown', win_50: 'crown', win_150: 'crown', modes_3: 'shapes', comeback_1: 'anchor',
  maps_3: 'compass', maps_6: 'map', mapswon_5: 'pin', regular_3: 'loop', regular_25: 'foils', regulars_5: 'table', house_1: 'house',
  match_1: 'clock', match_5: 'mug', match_25: 'film', match_200: 'column', days_5: 'bus', days_20: 'calendar', days_60: 'tree', days_200: 'lighthouse', level_50: 'mountain',
  case_1: 'box', worn_3: 'bowtie', owned_10: 'shelf', owned_40: 'lock', goals_75: 'list',
  streak_25: 'hole', ender_150: 'throne', far_200: 'telescope', boostkill_300: 'orbit',
  odd_drought: 'dice', odd_fell: 'banana', odd_taunt: 'thumb', odd_gg: 'heart', odd_byone: 'camera', odd_blank: 'arm', odd_even: 'scales', odd_twins: 'twins',
  lot_trade: 'hand', lot_trade5: 'mug', lot_trade25: 'clock', lot_battle: 'box', lot_sale: 'tag', lot_run: 'shoe', lot_gold: 'mountain',
  hall_bet: 'slug', hall_10k: 'house', hall_tour: 'compass', hall_natural: 'bolt', hall_four: 'shapes', hall_steady: 'caliper', hall_jackpot: 'star', hall_ahead: 'flag',
  odd_staff: 'whistle', odd_fresh: 'egg', odd_dive: 'anvil', odd_nemesis: 'flag', odd_deja: 'cat',
};
export const featGlyph = (id: string): string => FEAT[id] ?? 'unknown';
