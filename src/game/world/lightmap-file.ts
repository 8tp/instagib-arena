// A baked lightmap as a file. The atlas is split into its four channels and
// each texel is stored as its difference from a guess made from its neighbours
// (PNG's Paeth predictor), which gzips to about 60% of the plain bytes.
//   u16 width · u16 height · f32 scale · R, G, B, A planes

export type LightmapAtlas = { width: number; height: number; scale: number; data: Uint8Array<ArrayBuffer> };

const HEADER = 8;

export function packLightmap(a: LightmapAtlas): Uint8Array {
  const { width: w, height: h, data } = a;
  const n = w * h;
  const out = new Uint8Array(HEADER + n * 4);
  const head = new DataView(out.buffer);
  head.setUint16(0, w, true);
  head.setUint16(2, h, true);
  head.setFloat32(4, a.scale, true);
  for (let c = 0, o = HEADER; c < 4; c++) {
    for (let y = 0, i = c; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4, o++) {
        const l = x ? data[i - 4] : 0;
        const u = y ? data[i - w * 4] : 0;
        out[o] = data[i] - paeth(l, u, x && y ? data[i - w * 4 - 4] : 0);
      }
    }
  }
  return out;
}

export function unpackLightmap(file: Uint8Array): LightmapAtlas {
  const head = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const w = head.getUint16(0, true);
  const h = head.getUint16(2, true);
  const stride = w * 4;
  if (file.length !== HEADER + stride * h) throw new Error('lightmap file: wrong size');
  const data = new Uint8Array(stride * h);
  for (let c = 0, o = HEADER; c < 4; c++) {
    for (let y = 0, i = c; y < h; y++) {
      let l = 0;
      let ul = 0;
      for (let x = 0; x < w; x++, i += 4, o++) {
        const u = y ? data[i - stride] : 0;
        l = data[i] = file[o] + paeth(l, u, ul);
        l &= 255;
        ul = u;
      }
    }
  }
  return { width: w, height: h, scale: head.getFloat32(4, true), data };
}

function paeth(l: number, u: number, ul: number): number {
  const p = l + u - ul;
  const a = Math.abs(p - l);
  const b = Math.abs(p - u);
  const c = Math.abs(p - ul);
  return a <= b && a <= c ? l : b <= c ? u : ul;
}
