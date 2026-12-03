import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { apiClient } from '../src/services/api/client';
import {
  installedApi,
  normalizeActionPlan,
  normalizeInstalledPayload,
  readActionError,
} from '../src/services/api/installed';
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

describe('installed API v2: actions, backups, health', () => {
  test('GET carries can_write, health and per-node actions', () => {
    const payload = normalizeInstalledPayload(loadInstalledFixture());
    expect(payload.canWrite).toBe(true);
    expect(payload.health['mcp:slack@claude-plugins-official:slack']).toEqual({
      status: 'failed',
      ms: 95,
      tools: null,
      errorCode: 'http_502',
      checkedAt: '2026-12-02T20:05:10+05:00',
    });
    const plugin = payload.nodes.find(
      (node) => node.id === 'pl:superpowers@claude-plugins-official'
    )!;
    expect(plugin.actions.map((action) => action.op)).toEqual([
      'enable',
      'disable',
      'update',
      'remove',
    ]);
    expect(plugin.actions[0]).toEqual({
      op: 'enable',
      scopes: ['claude_code', 't3', 'everywhere'],
      available: false,
      reason: 'already_enabled',
    });
    expect(payload.nodes.find((node) => node.type === 'source')!.actions).toEqual([]);
  });

  test('an older backend (no v2 fields) reads as read-only with nothing checked', () => {
    const payload = normalizeInstalledPayload({
      nodes: [{ id: 'a', type: 'plugin', actions: [{ op: 'x' }, { scopes: ['t3'] }, 'junk'] }],
      health: { a: { ms: 3 }, b: 'nope' },
      can_write: 'yes',
    });
    expect(payload.canWrite).toBe(false);
    expect(payload.health).toEqual({});
    expect(payload.nodes[0].actions).toEqual([]);
  });

  test('preview posts node, op and scope and normalises the plan', async () => {
    const spy = spyOn(apiClient, 'post').mockResolvedValue({
      plan_id: 'p1',
      node_id: 'pl:x@y',
      op: 'disable',
      scope: 't3',
      kind: 'edit',
      files: [
        {
          path: 'C:\\a\\t3-claude-overrides.json',
          sha256_before: 'abc',
          diff: ' {\n-  "a": true\n+  "a": false\n',
        },
        { sha256_before: 'no path' },
      ],
      restart: ['t3', 7],
      warnings: ['secrets_masked'],
    } as never);
    spies.push(spy);
    const plan = await installedApi.preview('pl:x@y', 'disable', 't3');
    expect(spy.mock.calls[0][0]).toBe('/installed/actions/preview');
    expect(spy.mock.calls[0][1]).toEqual({ node_id: 'pl:x@y', op: 'disable', scope: 't3' });
    expect(plan.planId).toBe('p1');
    expect(plan.files).toHaveLength(1);
    // Leading spaces are diff context markers and must survive.
    expect(plan.files[0].diff.startsWith(' {')).toBe(true);
    expect(plan.command).toEqual([]);
    expect(plan.restart).toEqual(['t3']);
    expect(plan.warnings).toEqual(['secrets_masked']);
  });

  test('a command plan keeps argv as given', () => {
    const plan = normalizeActionPlan({
      plan_id: 'p2',
      kind: 'command',
      command: ['claude', 'plugin', 'update', 'x@y', 3],
      files: [{ path: '/home/u/.claude/plugins/installed_plugins.json', diff: '' }],
    });
    expect(plan.command).toEqual(['claude', 'plugin', 'update', 'x@y']);
    expect(plan.files[0].diff).toBe('');
  });

  test('apply posts the plan id; a failed command resolves with ok false and output', async () => {
    const spy = spyOn(apiClient, 'post').mockResolvedValue({
      ok: false,
      backup_id: '20261202-200510-update',
      error: 'command_failed',
      output: 'Plugin not found\n',
    } as never);
    spies.push(spy);
    const result = await installedApi.apply('p2');
    expect(spy.mock.calls[0][0]).toBe('/installed/actions/apply');
    expect(spy.mock.calls[0][1]).toEqual({ plan_id: 'p2' });
    expect(spy.mock.calls[0][2]?.timeout).toBeGreaterThanOrEqual(120_000);
    expect(result).toEqual({
      ok: false,
      backupId: '20261202-200510-update',
      changed: [],
      output: 'Plugin not found',
      restart: [],
      error: 'command_failed',
    });
  });

  test('409 changed_since_preview surfaces as a code the modal can act on', async () => {
    const apiError = Object.assign(new Error('changed_since_preview'), {
      name: 'ApiError',
      status: 409,
      apiCode: 'changed_since_preview',
      data: { error: 'changed_since_preview' },
    });
    const spy = spyOn(apiClient, 'post').mockRejectedValue(apiError);
    spies.push(spy);
    const error = await installedApi.apply('stale').catch(readActionError);
    expect(error).toEqual({
      status: 409,
      code: 'changed_since_preview',
      reason: '',
      message: 'changed_since_preview',
    });
    expect(
      readActionError({ status: 409, data: { error: 'not_available', reason: 'no_cli' } })
    ).toEqual({
      status: 409,
      code: 'not_available',
      reason: 'no_cli',
      message: '',
    });
    expect(readActionError(new Error('Network Error')).code).toBe('');
  });

  test('backups list, restore and health use their routes and shapes', async () => {
    const get = spyOn(apiClient, 'get').mockResolvedValue({
      backups: [
        {
          id: 'b2',
          created_at: '2026-12-02T20:06:00Z',
          node_id: 'n',
          op: 'restore',
          scope: '',
          files: 2,
        },
        { created_at: 'no id' },
      ],
    } as never);
    spies.push(get);
    const backups = await installedApi.backups();
    expect(get.mock.calls[0][0]).toBe('/installed/backups');
    expect(backups).toEqual([
      {
        id: 'b2',
        createdAt: '2026-12-02T20:06:00Z',
        nodeId: 'n',
        op: 'restore',
        scope: '',
        files: 2,
      },
    ]);

    const post = spyOn(apiClient, 'post');
    spies.push(post);
    post.mockResolvedValueOnce({ ok: true, backup_id: 'b3', restored: ['C:\\x.json'] } as never);
    expect(await installedApi.restore('b2')).toEqual({
      ok: true,
      backupId: 'b3',
      restored: ['C:\\x.json'],
    });
    expect(post.mock.calls[0][0]).toBe('/installed/backups/restore');
    expect(post.mock.calls[0][1]).toEqual({ id: 'b2' });

    post.mockResolvedValueOnce({
      health: { m1: { status: 'ok', ms: 12, tools: 4, checked_at: 'now' }, m2: { ms: 1 } },
    } as never);
    expect(await installedApi.health(['m1', 'm2'])).toEqual({
      m1: { status: 'ok', ms: 12, tools: 4, errorCode: '', checkedAt: 'now' },
    });
    expect(post.mock.calls[1][0]).toBe('/installed/health');
    expect(post.mock.calls[1][1]).toEqual({ node_ids: ['m1', 'm2'] });

    post.mockResolvedValueOnce({ health: {} } as never);
    await installedApi.health();
    // No ids: the backend checks every MCP server.
    expect(post.mock.calls[2][1]).toEqual({});
  });
});
