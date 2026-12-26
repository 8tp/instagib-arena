// The client build this server hands out (src/game/new-build.ts); null without one (dev).
import fs from 'node:fs';
import path from 'node:path';
import { buildOf } from '../src/game/new-build';

const page = path.join(process.cwd(), 'dist', 'index.html');
export const CLIENT_BUILD = fs.existsSync(page) ? buildOf(fs.readFileSync(page, 'utf8')) : null;
