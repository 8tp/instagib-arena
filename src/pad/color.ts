// #rrggbb to hue (0 to 360), strength and brightness (0 to 100), and back.
export function hsvOf(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) || 0) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), max ? Math.round((d / max) * 100) : 0, Math.round(max * 100)];
}
export function hexOf(h: number, s: number, v: number): string {
  const at = (n: number): string => {
    const k = (n + h / 60) % 6;
    const c = (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${at(5)}${at(3)}${at(1)}`;
}
