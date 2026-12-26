// What the server and the scripts of the image reach must be in the image: the
// Dockerfile copies a few folders and installs only the production packages. Here
// and on CI everything is there, so a file from anywhere else is missed only live.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const read = (f: string) => readFileSync(path.join(root, f), 'utf8');

// The last stage of the Dockerfile: what it copies out of the repository, and what it runs.
const stage = read('Dockerfile').replace(/\\\n/g, ' ').split(/^FROM /m).at(-1)!;
const copies = [...stage.matchAll(/^COPY +(?!--from)(.+)$/gm)].flatMap(([, line]) => {
  const words = line.trim().split(/\s+/);
  const to = words.pop()!;
  return words.map((from) => ({ from: path.normalize(from), to: path.join(path.normalize(to), /\/$/.test(to) ? path.basename(from) : '') }));
});
// Only what keeps its place: the imports are relative.
const kept = copies.filter((c) => !c.from.includes('*') && c.from === path.normalize(c.to)).map((c) => c.from);
const inImage = (f: string) => kept.some((k) => f === k || f.startsWith(k + path.sep));

const isScript = (f: string) => /\.(ts|mts|js|mjs)$/.test(f) && existsSync(path.join(root, f)) && statSync(path.join(root, f)).isFile();
// The server is started from its built file: what that is made of, and what it still imports.
const source = (f: string) => (f === 'dist-server/index.js' ? 'server/index.ts' : f);
const runs = (JSON.parse(stage.match(/^CMD (\[.*\])/m)![1]) as string[]).map(source).filter(isScript);
// These threads are started by their file names, which the reader does not follow.
const entries = [...new Set([...runs, 'server/run-worker.ts', 'server/wal-worker.ts', 'server/casino-worker.ts', ...kept.filter(isScript)])];

// Followed by the same reader that tsx runs the server with: dynamic imports count, type-only ones are gone.
type Built = { metafile: { inputs: Record<string, { imports: { path: string; external?: boolean }[] }> } };
const reader = createRequire(createRequire(import.meta.url).resolve('tsx'))('esbuild') as { build(o: object): Promise<Built> };
const reached = async (entry: string) => (await reader.build({
  entryPoints: [entry], absWorkingDir: root, bundle: true, write: false, metafile: true, packages: 'external', platform: 'node', format: 'esm', logLevel: 'silent',
})).metafile.inputs;

test('the image holds every file the server and its scripts import', async () => {
  assert.ok(entries.includes('server/index.ts') && entries.includes('scripts/backup-db.ts') && entries.includes('scripts/set-password.ts'), `starts: ${entries.join(', ')}`);
  assert.ok(inImage('src/game/net.ts') && !inImage('src/Shell.tsx'), `copied: ${kept.join(', ')}`);
  assert.ok(!read('railway.json').includes('startCommand'), 'Railway would start that and not what the image says');
  const packages = Object.keys(JSON.parse(read('package.json')).dependencies);
  for (const entry of entries) {
    const files = await reached(entry);
    for (const [file, { imports }] of Object.entries(files)) {
      const by = Object.entries(files).filter(([, f]) => f.imports.some((i) => i.path === file)).map(([f]) => f);
      assert.ok(inImage(path.normalize(file)), `${file} is not in the image (${by.join(', ')} imports it): move it into server/ or src/game/`);
      for (const { path: name } of imports.filter((i) => i.external && !isBuiltin(i.path))) {
        assert.ok(packages.some((p) => name === p || name.startsWith(p + '/')), `${file} imports ${name}, which is not a production package`);
      }
    }
    if (entry === 'server/index.ts') assert.ok(Object.keys(files).length > 50, `only ${Object.keys(files).length} files followed`);
  }
});
