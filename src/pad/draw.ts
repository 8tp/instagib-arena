// A button's picture on a canvas, for signs that stand in the arena: the same shapes as
// in glyphs.ts, element by element.
const INK = '#241630';
const FILL: Record<string, string> = { c: '#fbf0dc', d: '#9a8aa6', y: '#ffc71f', i: INK };

export function drawGlyph(g: CanvasRenderingContext2D, inner: string, size: number): void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.innerHTML = inner;
  const n = (el: Element, name: string): number => Number(el.getAttribute(name) ?? 0);
  g.save();
  g.scale(size / 32, size / 32);
  g.lineJoin = g.lineCap = 'round';
  for (const el of svg.children) {
    const cls = el.classList;
    g.save();
    const turn = /rotate\((\d+)/.exec(el.getAttribute('transform') ?? '');
    if (turn) {
      g.translate(16, 16);
      g.rotate((Number(turn[1]) * Math.PI) / 180);
      g.translate(-16, -16);
    }
    if (el.tagName === 'text') {
      g.fillStyle = INK;
      g.font = `800 ${n(el, 'font-size')}px "Sofia Sans Condensed", "Arial Narrow", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(el.textContent ?? '', n(el, 'x'), n(el, 'y') + 1);
    } else {
      const p = new Path2D(el.tagName === 'path' ? el.getAttribute('d')! : undefined);
      if (el.tagName === 'circle') p.arc(n(el, 'cx'), n(el, 'cy'), n(el, 'r'), 0, Math.PI * 2);
      else if (el.tagName === 'rect') p.roundRect(n(el, 'x'), n(el, 'y'), n(el, 'width'), n(el, 'height'), n(el, 'rx'));
      if (cls.contains('s')) {
        g.strokeStyle = INK;
        g.lineWidth = cls.contains('is-thin') ? 2.2 : 3;
        g.stroke(p);
      } else {
        g.fillStyle = FILL[cls[0]] ?? INK;
        g.fill(p);
      }
    }
    g.restore();
  }
  g.restore();
}
