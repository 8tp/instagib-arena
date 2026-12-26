import { CHUNK } from './chunk';
import { CRUMB } from './crumb';
import { DART } from './dart';
import type { RobotDef } from './kit';

// Loaded on demand by registry.ts, never with the first page.
export const ROBOTS = { 'body.chunk': CHUNK, 'body.dart': DART, 'body.crumb': CRUMB } satisfies Record<string, RobotDef>;
