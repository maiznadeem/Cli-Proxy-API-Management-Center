import { readFileSync } from 'node:fs';
import { normalizeInstalledPayload } from '../../src/services/api/installed';
import { buildGraph } from '../../src/features/installed/model/graph';
import type { InstalledNode, InstalledPayload } from '../../src/types/installed';

export const loadInstalledFixture = (): unknown =>
  JSON.parse(readFileSync(new URL('../fixtures/installed.json', import.meta.url), 'utf8'));

export const fixturePayload = (): InstalledPayload =>
  normalizeInstalledPayload(loadInstalledFixture());

export const fixtureGraph = () => buildGraph(fixturePayload());

export const makeNode = (overrides: Partial<InstalledNode> & { id: string }): InstalledNode => ({
  type: 'skill',
  name: overrides.id,
  group: '',
  sourceKind: '',
  description: '',
  loads: {},
  reasons: {},
  facts: {},
  flags: [],
  dupes: [],
  offered: null,
  ...overrides,
});
