// Vite plugin: works out each map's lightmap while the site is being built, and
// hands them to the client as `virtual:baked-maps`. They come straight from the
// map code of the same build, so they can't go stale. The dev server gets an
// empty table and the client computes them live;
// it also saves the map pictures drawn by /play?stills (menu/make-stills.ts).

import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

const ID = 'virtual:baked-maps';

export function bakedMaps(): Plugin {
  let building = false;
  return {
    name: 'baked-maps',
    configResolved(config) {
      building = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use('/__stills', (req, res) => {
        const name = /^\/([a-z0-9-]+(\.card)?\.webp)$/.exec(req.url ?? '')?.[1];
        const local = /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress ?? '');
        if (req.method !== 'POST' || !name || !local) {
          res.writeHead(400).end();
          return;
        }
        const parts: Buffer[] = [];
        req.on('data', (b: Buffer) => parts.push(b));
        req.on('end', () => {
          writeFileSync(new URL(`../src/assets/maps/${name}`, import.meta.url), Buffer.concat(parts));
          res.writeHead(204).end();
        });
      });
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    async load(id) {
      if (id !== `\0${ID}`) return null;
      if (!building) return 'export default { lightmaps: {} };';
      const { MAPS, bakeMapLightmap } = await import('../src/game/map');
      const { packLightmap } = await import('../src/game/world/lightmap-file');
      const files: string[] = [];
      for (const { id: map, map: arena } of MAPS) {
        const ref = this.emitFile({
          type: 'asset',
          name: `${map}.lm`,
          source: gzipSync(packLightmap(bakeMapLightmap(arena)), { level: 9 }),
        });
        files.push(`${JSON.stringify(map)}: import.meta.ROLLUP_FILE_URL_${ref}`);
      }
      return `export default { lightmaps: { ${files.join(', ')} } };`;
    },
  };
}
