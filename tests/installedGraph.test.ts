import { describe, expect, test } from 'bun:test';
import {
  buildCatalogRows,
  buildGraph,
  buildTreeSections,
  collectProblems,
  filterCatalogRows,
  filterOffered,
  flattenTree,
  groupChildrenByType,
  orderedTypes,
  paginate,
  worstLevel,
} from '../src/features/installed/model/graph';
import {
  buildFactRows,
  codeKey,
  codeLabel,
  describeFlag,
  formatBytes,
  formatFactValue,
  KNOWN_CODES,
  typePluralLabel,
  type Translate,
} from '../src/features/installed/model/labels';
import type { InstalledPayload } from '../src/types/installed';
import { fixtureGraph, fixturePayload, makeNode } from './helpers/installed';

/** A translator that echoes its key and options, so assertions can see what was asked for. */
const echo: Translate = (key, options) => (options ? `${key}${JSON.stringify(options)}` : key);

const payloadOf = (
  nodes: InstalledPayload['nodes'],
  edges: InstalledPayload['edges'] = []
): InstalledPayload => ({ generatedAt: '', scanMs: null, apps: [], nodes, edges });

describe('graph indexes', () => {
  const graph = fixtureGraph();

  test('chain runs from the root down to the node', () => {
    const chain = graph.chain('pl:superpowers@claude-plugins-official');
    expect(chain.map((id) => graph.byId.get(id)!.type)).toEqual([
      'source',
      'marketplace',
      'plugin',
    ]);
    expect(chain[chain.length - 1]).toBe('pl:superpowers@claude-plugins-official');
    expect(graph.chain('does-not-exist')).toEqual([]);
  });

  test('a skill chain ends at the skill and includes its plugin as direct parent', () => {
    const skill = graph.nodes.find(
      (node) => node.type === 'skill' && graph.chain(node.id).length === 4
    )!;
    const chain = graph.chain(skill.id);
    expect(graph.byId.get(chain[2])!.type).toBe('plugin');
    expect(graph.parentOf.get(skill.id)).toBe(chain[2]);
  });

  test('descendant counts cover every level, exclude the node itself, and are memoised', () => {
    const marketplace = graph.nodes.find((node) => node.type === 'marketplace')!;
    const counts = graph.descendantCounts(marketplace.id);
    const direct = graph.childrenOf.get(marketplace.id)!;
    expect(counts.plugin).toBe(direct.length);
    expect(counts.skill).toBeGreaterThan(0);
    expect(counts.marketplace).toBeUndefined();
    expect(graph.descendantTotal(marketplace.id)).toBe(
      Object.values(counts).reduce((sum, value) => sum + value, 0)
    );
    expect(graph.descendantCounts(marketplace.id)).toBe(counts);
  });

  test('a leaf has no descendants', () => {
    const leaf = graph.nodes.find((node) => node.type === 'skill')!;
    expect(graph.descendantTotal(leaf.id)).toBe(0);
    expect(graph.descendantCounts(leaf.id)).toEqual({});
  });

  test('type counts include a type this build does not know', () => {
    expect(graph.typeCounts.widget).toBe(1);
    expect(orderedTypes(graph.typeCounts).at(-1)).toBe('widget');
    expect(orderedTypes(graph.typeCounts)[0]).toBe('source');
  });

  test('edges that point at unknown nodes, and cycles, never break indexing', () => {
    const a = makeNode({ id: 'a', type: 'plugin' });
    const b = makeNode({ id: 'b', type: 'plugin' });
    const cyclic = buildGraph(
      payloadOf(
        [a, b],
        [
          ['a', 'b'],
          ['b', 'a'],
          ['a', 'ghost'],
        ]
      )
    );
    expect(cyclic.chain('a').length).toBeLessThanOrEqual(2);
    expect(cyclic.descendantTotal('a')).toBe(1);
    expect(cyclic.childrenOf.get('a')).toEqual(['b']);
  });

  test('stays fast and correct on a large payload', () => {
    const nodes = [makeNode({ id: 'root', type: 'source' })];
    const edges: Array<[string, string]> = [];
    for (let p = 0; p < 40; p += 1) {
      nodes.push(makeNode({ id: `p${p}`, type: 'plugin' }));
      edges.push(['root', `p${p}`]);
      for (let s = 0; s < 10; s += 1) {
        nodes.push(makeNode({ id: `p${p}s${s}`, type: 'skill' }));
        edges.push([`p${p}`, `p${p}s${s}`]);
      }
    }
    const big = buildGraph(payloadOf(nodes, edges));
    expect(big.nodes.length).toBe(441);
    expect(big.descendantTotal('root')).toBe(440);
    expect(big.chain('p3s4')).toEqual(['root', 'p3', 'p3s4']);
  });
});

describe('tree', () => {
  const graph = fixtureGraph();

  test('roots are grouped marketplaces, sync, local and counted', () => {
    const sections = buildTreeSections(graph);
    expect(sections.map((section) => section.id)).toEqual(['marketplaces', 'sync', 'local']);
    for (const section of sections) {
      const expected = section.rootIds.reduce((sum, id) => sum + 1 + graph.descendantTotal(id), 0);
      expect(section.itemCount).toBe(expected);
    }
    const marketplaceRoots = sections[0].rootIds.map((id) => graph.byId.get(id)!.group);
    expect(new Set(marketplaceRoots)).toEqual(new Set(['marketplaces']));
  });

  test('a node with an unknown group lands in local config', () => {
    const odd = buildGraph(payloadOf([makeNode({ id: 'x', type: 'source', group: 'brand_new' })]));
    expect(buildTreeSections(odd).map((section) => section.id)).toEqual(['local']);
  });

  test('closed nodes hide children; open ones list them under type headers', () => {
    const [section] = buildTreeSections(graph);
    const root = section.rootIds[0];
    const closed = flattenTree(graph, [root], new Set());
    expect(closed).toHaveLength(1);
    const marketplace = graph.childrenOf.get(root)![0];
    const open = flattenTree(graph, [root], new Set([root, marketplace]));
    expect(open.some((row) => row.kind === 'node' && row.id === marketplace)).toBe(true);
    const plugin = graph.childrenOf.get(marketplace)![0];
    expect(open.some((row) => row.kind === 'node' && row.id === plugin && row.depth === 2)).toBe(
      true
    );
    // A plugin always lists its children under type headers.
    const withKids = graph.childrenOf.get(marketplace)!.find((id) => graph.childrenOf.has(id))!;
    const deeper = flattenTree(graph, [root], new Set([root, marketplace, withKids]));
    const headers = deeper.filter((row) => row.kind === 'group' && row.key.startsWith(withKids));
    expect(headers.length).toBeGreaterThan(0);
    expect(headers.every((row) => row.kind === 'group' && row.depth === 3)).toBe(true);
  });

  test('children are grouped by type in display order', () => {
    const plugin = graph.nodes.find(
      (node) =>
        node.type === 'plugin' &&
        new Set((graph.childrenOf.get(node.id) ?? []).map((id) => graph.byId.get(id)!.type)).size >
          1
    )!;
    const groups = groupChildrenByType(graph, plugin.id);
    expect(groups.length).toBeGreaterThan(1);
    const order = ['source', 'marketplace', 'plugin', 'skill', 'agent', 'command', 'hook', 'mcp'];
    const ranks = groups.map((group) => order.indexOf(group.type));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});

describe('problems', () => {
  const graph = fixtureGraph();
  const problems = collectProblems(graph);

  test('duplicates collapse to one card per family', () => {
    const duplicateNodes = graph.nodes.filter((node) =>
      node.flags.some((flag) => flag.code === 'duplicate')
    );
    const duplicates = problems.filter((problem) => problem.code === 'duplicate');
    expect(duplicates.length).toBeGreaterThan(0);
    expect(duplicates.length).toBeLessThan(duplicateNodes.length);
    expect(new Set(duplicates.map((problem) => problem.title.toLowerCase())).size).toBe(
      duplicates.length
    );
    const playwright = duplicates.find((problem) => problem.title === 'playwright')!;
    expect(playwright.count).toBe(playwright.nodeIds.length);
    expect(playwright.nodeIds).toContain(playwright.nodeId);
  });

  test('sorted bad, then warn, then info', () => {
    const ranks = problems.map((problem) => ({ bad: 0, warn: 1, info: 2 })[problem.level]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(problems[0].level).toBe('bad');
  });

  test('non-duplicate flags stay one card per node and code', () => {
    const stale = problems.filter((problem) => problem.code === 'stale_sync_copies');
    expect(stale.every((problem) => problem.count === 1)).toBe(true);
  });

  test('worst level of a node', () => {
    expect(
      worstLevel(
        makeNode({
          id: 'n',
          flags: [
            { level: 'info', code: 'a', params: {} },
            { level: 'bad', code: 'b', params: {} },
          ],
        })
      )
    ).toBe('bad');
    expect(worstLevel(makeNode({ id: 'n' }))).toBeNull();
  });

  test('a duplicate flag without a family falls back to the node name', () => {
    const lone = buildGraph(
      payloadOf([
        makeNode({
          id: 'm1',
          name: 'solo',
          type: 'mcp',
          flags: [{ level: 'warn', code: 'duplicate', params: {} }],
        }),
      ])
    );
    expect(collectProblems(lone)[0].title).toBe('solo');
  });
});

describe('catalog', () => {
  const graph = fixtureGraph();

  test('rows carry direct parent and the rest of the chain', () => {
    const rows = buildCatalogRows(graph, 'skill');
    expect(rows.length).toBe(graph.typeCounts.skill);
    const names = rows.map((row) => row.node.name.toLowerCase());
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const nested = rows.find((row) => graph.chain(row.node.id).length === 4)!;
    expect(nested.providedBy?.type).toBe('plugin');
    expect(nested.comesFrom.map((node) => node.type)).toEqual(['source', 'marketplace']);
  });

  test('a root has no provider', () => {
    const rows = buildCatalogRows(graph, 'source');
    expect(rows.every((row) => row.providedBy === null && row.comesFrom.length === 0)).toBe(true);
  });

  test('search matches name, description and provider, case-insensitively', () => {
    const rows = buildCatalogRows(graph, 'skill');
    const sample = rows.find((row) => row.providedBy)!;
    const byName = filterCatalogRows(rows, sample.node.name.toUpperCase());
    expect(byName.some((row) => row.node.id === sample.node.id)).toBe(true);
    const byProvider = filterCatalogRows(rows, ` ${sample.providedBy!.name} `);
    expect(byProvider.some((row) => row.node.id === sample.node.id)).toBe(true);
    expect(filterCatalogRows(rows, 'zzz-no-such-thing')).toEqual([]);
    expect(filterCatalogRows(rows, '   ')).toHaveLength(rows.length);
  });

  test('an unknown type still has a catalog', () => {
    expect(buildCatalogRows(graph, 'widget').map((row) => row.node.name)).toEqual([
      'future-widget',
    ]);
  });
});

describe('marketplace catalogue', () => {
  const offered = [
    { name: 'zeta', description: 'last', category: 'misc', installed: false },
    { name: 'beta', description: 'Security scanner', category: 'security', installed: true },
    { name: 'alpha', description: 'first', category: 'misc', installed: false },
  ];

  test('installed first, then by name', () => {
    expect(filterOffered(offered, '').map((item) => item.name)).toEqual(['beta', 'alpha', 'zeta']);
  });

  test('search covers name, category and description', () => {
    expect(filterOffered(offered, 'SECURITY').map((item) => item.name)).toEqual(['beta']);
    expect(filterOffered(offered, 'ZET').map((item) => item.name)).toEqual(['zeta']);
  });

  test('316 offered plugins paginate and clamp the page', () => {
    const many = Array.from({ length: 316 }, (_, index) => ({
      name: `plugin-${String(index).padStart(3, '0')}`,
      description: '',
      category: '',
      installed: index < 17,
    }));
    const all = filterOffered(many, '');
    const first = paginate(all, 0, 25);
    expect(first.pageCount).toBe(13);
    expect(first.items).toHaveLength(25);
    expect(first.items.slice(0, 17).every((item) => item.installed)).toBe(true);
    expect(first.items[17].installed).toBe(false);
    const last = paginate(all, 99, 25);
    expect(last.page).toBe(12);
    expect(last.items).toHaveLength(316 - 12 * 25);
    expect(paginate([], 3, 25)).toMatchObject({ page: 0, pageCount: 1, total: 0, items: [] });
    expect(paginate(all, -4, 25).page).toBe(0);
  });
});

describe('codes become words', () => {
  test('known codes map to keys under installed.*', () => {
    expect(codeKey('reason', 'enabled_in_settings')).toBe('installed.reasons.enabled_in_settings');
    expect(codeKey('app', 't3')).toBe('installed.apps.t3');
    expect(codeKey('fact', 'bytes')).toBe('installed.facts.bytes');
    expect(codeKey('flag', 'duplicate')).toBe('installed.flags.duplicate');
    expect(codeKey('type', 'mcp')).toBe('installed.types.mcp');
  });

  test('unknown codes render as the raw code', () => {
    expect(codeKey('reason', 'brand_new_reason')).toBeNull();
    expect(codeLabel(echo, 'reason', 'brand_new_reason')).toBe('brand_new_reason');
    expect(codeLabel(echo, 'app', 'zed')).toBe('zed');
    expect(codeLabel(echo, 'fact', 'shiny_new_fact')).toBe('shiny_new_fact');
    expect(typePluralLabel(echo, 'widget')).toBe('widget');
    expect(typePluralLabel(echo, 'plugin')).toBe('installed.types_plural.plugin');
  });

  test('an unknown flag shows its code and params instead of disappearing', () => {
    const text = describeFlag(
      { t: echo, locale: 'en' },
      { level: 'warn', code: 'brand_new_flag', params: { note: 'x', n: 3 } }
    );
    expect(text.title).toBe('brand_new_flag');
    expect(text.body).toBe('note: x · n: 3');
  });

  test('known flags format their params (bytes, family, count)', () => {
    const heavy = describeFlag(
      { t: echo, locale: 'en' },
      { level: 'warn', code: 'heavy_marketplace', params: { bytes: 1044000000 } }
    );
    expect(heavy.body).toContain('"size":"996 MB"');
    const dup = describeFlag(
      { t: echo, locale: 'en' },
      { level: 'warn', code: 'duplicate', params: { family: 'playwright', count: 2 } },
      { count: 6 }
    );
    expect(dup.body).toContain('"total":"6"');
    expect(dup.body).toContain('"family":"playwright"');
    const missing = describeFlag(
      { t: echo, locale: 'en' },
      { level: 'warn', code: 'heavy_marketplace', params: {} }
    );
    expect(missing.body).toContain('installed.unavailable');
  });

  test('every known code has a unique-per-group entry', () => {
    for (const codes of Object.values(KNOWN_CODES)) {
      expect(new Set(codes).size).toBe(codes.length);
    }
  });
});

describe('values', () => {
  const ctx = { t: echo, locale: 'en' };

  test('bytes', () => {
    expect(formatBytes(0, 'en')).toBe('0 B');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(19762264, 'en')).toBe('18.8 MB');
    expect(formatBytes(1044000000, 'en')).toBe('996 MB');
    expect(formatBytes(null, 'en')).toBeNull();
    expect(formatBytes(-1, 'en')).toBeNull();
    expect(formatBytes('12', 'en')).toBeNull();
  });

  test('missing values show Unavailable, never nothing', () => {
    expect(formatFactValue('version', undefined, ctx)).toBe('installed.unavailable');
    expect(formatFactValue('version', null, ctx)).toBe('installed.unavailable');
    expect(formatFactValue('path', '   ', ctx)).toBe('installed.unavailable');
    expect(formatFactValue('bytes', null, ctx)).toBe('installed.unavailable');
    expect(formatFactValue('installed_at', null, ctx)).toBe('installed.unavailable');
    expect(formatFactValue('context_tokens', null, ctx)).toBe('installed.unavailable');
  });

  test('zero is a value, not a gap', () => {
    expect(formatFactValue('secrets_masked', 0, ctx)).toBe('0');
    expect(formatFactValue('bytes', 0, ctx)).toBe('0 B');
    expect(formatFactValue('stale_copies', 0, ctx)).toBe('0');
  });

  test('dates, tokens, auto-update, scope and lists', () => {
    expect(formatFactValue('updated_at', '2026-10-28T00:00:00Z', ctx)).toMatch(/2026/);
    expect(formatFactValue('updated_at', 'not a date', ctx)).toBe('not a date');
    expect(formatFactValue('context_tokens', 2340, ctx)).toContain('"tokens":"2,340"');
    expect(formatFactValue('auto_update', true, ctx)).toBe('installed.values.on');
    expect(formatFactValue('auto_update', false, ctx)).toBe('installed.values.off');
    expect(formatFactValue('auto_update', null, ctx)).toBe('installed.values.default');
    expect(formatFactValue('scope', 'user', ctx)).toBe('installed.scopes.user');
    expect(formatFactValue('scope', 'enterprise', ctx)).toBe('enterprise');
    expect(formatFactValue('env_keys', ['A', 'B'], ctx)).toBe('A, B');
    expect(formatFactValue('env_keys', [], ctx)).toBe('installed.none');
  });

  test('fact rows: known keys first in a stable order, unknown keys after, raw', () => {
    const rows = buildFactRows({ zzz_new: 'x', path: 'C:/a', version: '1.0.0', bytes: 2048 }, ctx);
    expect(rows.map((row) => row.key)).toEqual(['version', 'bytes', 'path', 'zzz_new']);
    expect(rows[3].label).toBe('zzz_new');
    expect(rows.find((row) => row.key === 'path')!.mono).toBe(true);
  });
});

describe('fixture', () => {
  test('is realistic: every type, a bad flag, dangling dupes and no secrets', () => {
    const payload = fixturePayload();
    const types = new Set(payload.nodes.map((node) => node.type));
    for (const type of [
      'source',
      'marketplace',
      'plugin',
      'skill',
      'agent',
      'command',
      'hook',
      'mcp',
      'extension',
    ]) {
      expect(types.has(type)).toBe(true);
    }
    const text = JSON.stringify(payload);
    expect(text).not.toMatch(/sk-[A-Za-z0-9]{8,}|Bearer\s|password|api[_-]?key\s*[:=]/i);
    expect(payload.nodes.some((node) => node.dupes.includes('mcp:does-not-exist'))).toBe(true);
  });
});
