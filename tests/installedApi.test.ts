import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { apiClient } from '../src/services/api/client';
import { installedApi, normalizeInstalledPayload } from '../src/services/api/installed';
import { loadInstalledFixture } from './helpers/installed';

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => spies.splice(0).forEach((spy) => spy.mockRestore()));

describe('installed API', () => {
  test('reads GET /installed, and asks for a fresh scan only on refresh', async () => {
    const spy = spyOn(apiClient, 'get').mockResolvedValue(loadInstalledFixture() as never);
    spies.push(spy);
    const first = await installedApi.get();
    expect(spy.mock.calls[0][0]).toBe('/installed');
    expect(spy.mock.calls[0][1]?.params).toBeUndefined();
    expect(first.nodes.length).toBeGreaterThan(50);
    await installedApi.get(true);
    expect(spy.mock.calls[1][1]?.params).toEqual({ refresh: 1 });
  });

  test('normalises the contract shape', () => {
    const payload = normalizeInstalledPayload(loadInstalledFixture());
    expect(payload.generatedAt).toBe('2026-12-02T20:01:30+05:00');
    expect(payload.scanMs).toBe(840);
    expect(payload.apps.find((app) => app.id === 'vscode')).toEqual({
      id: 'vscode',
      installed: false,
      configPath: '',
    });
    const marketplace = payload.nodes.find((node) => node.type === 'marketplace')!;
    expect(marketplace.offered?.length).toBeGreaterThan(10);
    expect(marketplace.facts.offered_count).toBeGreaterThan(0);
    const source = payload.nodes.find((node) => node.type === 'source')!;
    expect(source.sourceKind).toBe('github');
    expect(source.group).toBe('marketplaces');
  });

  test('survives garbage: wrong types, missing arrays, duplicate ids, dangling edges', () => {
    const payload = normalizeInstalledPayload({
      generated_at: 42,
      scan_ms: 'slow',
      apps: [null, { id: 'x' }, { installed: true }],
      nodes: [
        null,
        'text',
        { id: 'a', type: 'plugin' },
        { id: 'a', type: 'skill', name: 'dup' },
        { id: '', type: 'plugin' },
        {
          id: 'b',
          type: 'skill',
          name: 'B',
          loads: { claude_code: 'maybe', t3: 'on' },
          flags: [{ level: 'loud', code: 'x' }, { code: '' }, 7],
        },
        {
          id: 'c',
          type: 'hook',
          facts: { ok: 1, nested: { a: 1 }, list: ['a', 2, 'b'], nan: Number.NaN, nil: null },
          offered: [{ name: 'p' }, { description: 'no name' }],
        },
      ],
      edges: [['a', 'b'], ['a', 'ghost'], ['b', 'b'], 'nope', ['a'], ['b', 'c']],
    });
    expect(payload.generatedAt).toBe('');
    expect(payload.scanMs).toBeNull();
    expect(payload.apps).toEqual([{ id: 'x', installed: false, configPath: '' }]);
    expect(payload.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c']);
    const [a, b, c] = payload.nodes;
    expect(a.name).toBe('a');
    expect(b.loads).toEqual({ claude_code: 'na', t3: 'on' });
    expect(b.flags).toEqual([{ level: 'info', code: 'x', params: {} }]);
    expect(c.facts).toEqual({ ok: 1, list: ['a', 'b'], nan: null, nil: null });
    expect(c.offered).toEqual([{ name: 'p', description: '', category: '', installed: false }]);
    expect(payload.edges).toEqual([
      ['a', 'b'],
      ['b', 'c'],
    ]);
  });

  test('an empty or non-object body becomes an empty inventory, not an exception', () => {
    for (const body of [null, undefined, 'x', 5, [], {}]) {
      const payload = normalizeInstalledPayload(body);
      expect(payload.nodes).toEqual([]);
      expect(payload.edges).toEqual([]);
      expect(payload.apps).toEqual([]);
    }
  });

  test('keeps codes this build does not know', () => {
    const payload = normalizeInstalledPayload(loadInstalledFixture());
    const widget = payload.nodes.find((node) => node.type === 'widget')!;
    expect(widget.reasons.claude_code).toBe('brand_new_reason');
    expect(widget.flags[0].code).toBe('brand_new_flag');
    expect(widget.loads.cursor).toBe('off');
    expect(widget.facts.shiny_new_fact).toBe('abc');
  });
});
