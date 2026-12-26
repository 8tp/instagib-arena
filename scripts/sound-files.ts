// Vite plugin: serves the git-ignored sounds/ folder as /sounds in dev and copies
// it into a build. Without it the client is told so, and asks for nothing. The trailer
// for link previews (index.html) lies in there too: the site has it as /trailer.mp4,
// the Wavedash build does without.
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const HOME = resolve(import.meta.dirname, '..', 'sounds');
const PUBLIC = /^\/((sfx|voice|music|intro|corner)\/[a-z0-9_/-]+\.(mp3|json)|CREDITS\.txt)$/;

export function soundFiles(): Plugin {
  const have = existsSync(join(HOME, 'sfx'));
  let out = '';
  let site = true;
  return {
    name: 'sound-files',
    config: () => ({ define: { 'import.meta.env.HAS_SOUNDS': JSON.stringify(have) } }),
    configResolved(config) {
      if (config.command === 'build') out = resolve(config.root, config.build.outDir);
      site = config.mode !== 'wavedash';
      if (!have) config.logger.warn('[sounds] no recorded clips here: building without them (npm run sounds)');
    },
    configureServer(server) {
      server.middlewares.use('/sounds', (req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (!PUBLIC.test(path)) return next();
        const file = join(HOME, path);
        if (!existsSync(file)) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader('Content-Type', path.endsWith('.mp3') ? 'audio/mpeg' : path.endsWith('.json') ? 'application/json' : 'text/plain');
        // A song is played while it loads, and Safari asks for it in parts.
        const { size } = statSync(file);
        const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '') ?? [];
        const start = Number(from ?? 0);
        const end = Math.min(size - 1, to ? Number(to) : size - 1);
        res.setHeader('Accept-Ranges', 'bytes');
        if (from) res.setHeader('Content-Range', `bytes ${start > end ? '*' : `${start}-${end}`}/${size}`);
        res.writeHead(start > end ? 416 : from ? 206 : 200, { 'Content-Length': Math.max(0, end - start + 1) });
        if (start > end) res.end();
        else createReadStream(file, { start, end }).pipe(res);
      });
    },
    closeBundle() {
      if (!out || !have) return;
      const trailer = join(HOME, 'trailer.mp4');
      cpSync(HOME, join(out, 'sounds'), { recursive: true, filter: (f) => !f.endsWith('list.json') && f !== trailer });
      if (site && existsSync(trailer)) cpSync(trailer, join(out, 'trailer.mp4'));
    },
  };
}
