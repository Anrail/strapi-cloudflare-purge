import { run } from './run';

// Explicit annotation: avoids TS2742 under pnpm.
const contentTypes: Record<string, unknown> = { run };

export default contentTypes;
