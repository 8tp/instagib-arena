// Lays a card's pictures (card, effect, border) on top of each other for the board
// in the killcam. In a worker: on a slow computer it is worth two or three frames.
export type StackJob = { id: number; urls: (string | null)[]; light: [string, string]; w: number; h: number };
export type StackDone = { id: number; picture: ImageBitmap | null };

const post = self.postMessage as (m: StackDone, transfer?: Transferable[]) => void;

async function stack({ urls, light, w, h }: StackJob): Promise<ImageBitmap> {
  const layers = await Promise.all(
    urls.map(async (url) => {
      if (!url) return null;
      const r = await fetch(url);
      if (!r.ok) throw new Error('card');
      return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
    }),
  );
  const canvas = new OffscreenCanvas(w, h);
  // (In plain memory: the page copies it onto its board, and never waits for the graphics card.)
  const g = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
  if (!layers[0]) {
    // No picture of the card: a plain colour, lit from the top as the board does it.
    const shine = g.createRadialGradient(w / 2, 0, 0, w / 2, 0, w * 0.6);
    light.forEach((c, i) => shine.addColorStop(i, c));
    g.fillStyle = shine;
    g.fillRect(0, 0, w, h);
  }
  for (const b of layers) {
    if (!b) continue;
    g.drawImage(b, 0, 0);
    b.close();
  }
  return canvas.transferToImageBitmap();
}

self.onmessage = (e: MessageEvent<StackJob>) => {
  const { id } = e.data;
  stack(e.data).then(
    (picture) => post({ id, picture }, [picture]),
    () => post({ id, picture: null }),
  );
};
