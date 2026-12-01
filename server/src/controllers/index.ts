import { admin } from './admin';
import { deploy } from './deploy';

// Explicit annotation: avoids TS2742 under pnpm.
const controllers: Record<string, unknown> = { admin, deploy };

export default controllers;
