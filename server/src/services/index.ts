import { purge } from './purge';
import { runs } from './runs';
import { settings } from './settings';

// Explicit annotation: avoids TS2742 under pnpm.
const services: Record<string, unknown> = { settings, runs, purge };

export default services;
