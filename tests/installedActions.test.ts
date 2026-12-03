import { afterAll, describe, expect, test } from 'bun:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '../src/i18n/index';
import { BackupsView } from '../src/features/installed/components/BackupsView';
import { CatalogView } from '../src/features/installed/components/CatalogView';
import { DetailPane } from '../src/features/installed/components/DetailPane';
import { InstalledHeader } from '../src/features/installed/components/InstalledHeader';
import { PreviewModal } from '../src/features/installed/components/PreviewModal';
import { phaseAfterApplyError, type ActionRequest } from '../src/features/installed/model/preview';
import { ProblemsRibbon } from '../src/features/installed/components/ProblemsRibbon';
import { useLabels, type Labels } from '../src/features/installed/components/useLabels';
import {
  buildActionRows,
  collectHealthProblems,
  formatCommand,
  parseDiff,
} from '../src/features/installed/model/actions';
import { buildGraph } from '../src/features/installed/model/graph';
import {
  codeLabel,
  describeFlag,
  healthErrorLabel,
  KNOWN_CODES,
  type Translate,
} from '../src/features/installed/model/labels';
import type { InstalledActionPlan } from '../src/types/installed';
import { fixturePayload, makeNode } from './helpers/installed';

const LOCALES = ['en', 'ko', 'ru', 'vi', 'zh-CN', 'zh-TW', 'tr'] as const;

const initialLanguage = i18n.language;
afterAll(async () => {
  await i18n.changeLanguage(initialLanguage);
});

const writable = buildGraph(fixturePayload());
const readOnly = buildGraph({ ...fixturePayload(), canWrite: false });

const render = (build: (labels: Labels) => ReactElement): string => {
  const Probe = () => build(useLabels());
  return renderToStaticMarkup(createElement(Probe));
};

const PLUGIN = 'pl:superpowers@claude-plugins-official';
const SLACK = 'mcp:slack@claude-plugins-official:slack';
const UNCHECKED = 'mcp:desktop:teamfs';

const plan: InstalledActionPlan = {
  planId: 'p1',
  nodeId: PLUGIN,
  op: 'disable',
  scope: 't3',
  kind: 'edit',
  files: [
    {
      path: 'C:\\Users\\example\\.claude\\t3-claude-overrides.json',
      sha256Before: 'abc',
      diff: '--- a/t3-claude-overrides.json\n+++ b/t3-claude-overrides.json\n@@ -1,3 +1,4 @@\n {\n   "enabledPlugins": {\n+    "superpowers@claude-plugins-official": false,\n-    "old": "<script>alert(1)</script>"\n',
    },
  ],
  command: [],
  restart: ['t3'],
  warnings: ['t3_override_wins'],
};

describe('action buttons', () => {
  test('several entries for one op group into one row; each scope keeps its own availability', () => {
    const node = makeNode({
      id: 'p',
      type: 'plugin',
      actions: [
        { op: 'enable', scopes: ['claude_code'], available: false, reason: 'already_enabled' },
        { op: 'disable', scopes: ['claude_code', 'everywhere'], available: true, reason: '' },
        { op: 'enable', scopes: ['t3', 'everywhere'], available: true, reason: '' },
        { op: 'disable', scopes: ['t3'], available: false, reason: 'already_disabled' },
      ],
    });
    const rows = buildActionRows(node, true);
    expect(rows.map((row) => row.op)).toEqual(['enable', 'disable']);
    expect(rows[0].buttons).toEqual([
      { op: 'enable', scope: 'claude_code', disabled: true, reason: 'already_enabled' },
      { op: 'enable', scope: 't3', disabled: false, reason: '' },
      { op: 'enable', scope: 'everywhere', disabled: false, reason: '' },
    ]);
    expect(rows[0].reasons).toEqual([{ reason: 'already_enabled', scopes: ['claude_code'] }]);
    expect(rows[1].buttons.map((button) => [button.scope, button.disabled])).toEqual([
      ['claude_code', false],
      ['everywhere', false],
      ['t3', true],
    ]);
    // Read-only: the backend's reason stays on its scope, the rest say local-only.
    const readOnlyRows = buildActionRows(node, false);
    expect(readOnlyRows[0].reasons).toEqual([
      { reason: 'already_enabled', scopes: ['claude_code'] },
      { reason: 'local_only', scopes: ['t3', 'everywhere'] },
    ]);
  });

  test('a split op renders one row with the reason tied to its scope', async () => {
    await i18n.changeLanguage('en');
    const node = writable.byId.get('pl:team-raptr@team-marketplace')!;
    const html = render((labels) =>
      createElement(DetailPane, { graph: writable, node, labels, onSelect: () => {} })
    );
    expect(html.match(/<span>Turn on<\/span>/g)?.length).toBe(1);
    expect(html).toContain('Claude Code: Already on');
    expect(html).toContain('T3 Code: Already off');
  });

  test('writable and available: enabled with no reason', () => {
    const rows = buildActionRows(writable.byId.get(PLUGIN)!, true);
    const disable = rows.find((row) => row.op === 'disable')!;
    expect(disable.buttons.map((button) => button.scope)).toEqual([
      'claude_code',
      't3',
      'everywhere',
    ]);
    expect(disable.buttons.every((button) => !button.disabled && button.reason === '')).toBe(true);
  });

  test('available false: disabled with the backend reason, still listed', () => {
    const rows = buildActionRows(writable.byId.get(PLUGIN)!, true);
    const enable = rows.find((row) => row.op === 'enable')!;
    expect(enable.buttons.every((button) => button.disabled)).toBe(true);
    expect(enable.buttons[0].reason).toBe('already_enabled');
  });

  test('can_write false: every button disabled with "Changes only from this PC"', () => {
    const rows = buildActionRows(writable.byId.get(PLUGIN)!, false);
    expect(rows.flatMap((row) => row.buttons).every((button) => button.disabled)).toBe(true);
    expect(rows.find((row) => row.op === 'disable')!.buttons[0].reason).toBe('local_only');
    // The backend's own reason is more specific, so it wins on a blocked op.
    expect(rows.find((row) => row.op === 'enable')!.buttons[0].reason).toBe('already_enabled');
  });

  test('blocked without a reason code stays disabled with an empty reason', () => {
    const node = makeNode({
      id: 'x',
      actions: [{ op: 'remove', scopes: ['claude_code'], available: false, reason: '' }],
    });
    expect(buildActionRows(node, true)[0].buttons[0]).toEqual({
      op: 'remove',
      scope: 'claude_code',
      disabled: true,
      reason: '',
    });
  });

  test('read-only detail pane renders the buttons disabled with the translated reason', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(DetailPane, {
        graph: readOnly,
        node: readOnly.byId.get(PLUGIN)!,
        labels,
        onSelect: () => {},
      })
    );
    expect(html).toContain('Changes only from this PC');
    const buttons = html.match(/<button class="btn[^"]*"[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(8);
    expect(buttons.every((button) => button.includes('disabled=""'))).toBe(true);
  });

  test('synced and unknown ops are shown, never dropped', async () => {
    await i18n.changeLanguage('en');
    const synced = writable.nodes.find((node) => node.id.startsWith('pl:sync:'))!;
    const html = render((labels) =>
      createElement('div', null, [
        createElement(DetailPane, {
          key: 'a',
          graph: writable,
          node: synced,
          labels,
          onSelect: () => {},
        }),
        createElement(DetailPane, {
          key: 'b',
          graph: writable,
          node: writable.byId.get('future:widget')!,
          labels,
          onSelect: () => {},
        }),
      ])
    );
    expect(html).toContain('Synced from claude.ai; change it there');
    expect(html).toContain('archive');
    expect(html).toContain('brand_new_block');
  });
});

describe('MCP health', () => {
  test('status row: badge, checked time, duration, error and Check now', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(DetailPane, {
        graph: writable,
        node: writable.byId.get(SLACK)!,
        labels,
        onSelect: () => {},
      })
    );
    expect(html).toContain('<h3>Status</h3>');
    expect(html).toContain('Failed');
    expect(html).toContain('HTTP 502');
    expect(html).toContain('95 ms');
    expect(html).toContain('Check now');
    expect(html).not.toContain('Changes only from this PC');
  });

  test('a never-checked server says "Not checked"; read-only disables Check now', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(DetailPane, {
        graph: readOnly,
        node: readOnly.byId.get(UNCHECKED)!,
        labels,
        onSelect: () => {},
      })
    );
    expect(html).toContain('Not checked');
    expect(html).toMatch(/<button class="btn btn-secondary btn-sm" disabled=""[^>]*>.*?Check now/);
    expect(html).toContain('Changes only from this PC');
  });

  test('ok server shows tools count', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(DetailPane, {
        graph: writable,
        node: writable.byId.get('mcp:playwright@claude-plugins-official:playwright')!,
        labels,
        onSelect: () => {},
      })
    );
    expect(html).toContain('Answering');
    expect(html).toContain('Tools: 22');
  });

  test('unsupported (env_not_read) reads "Can\'t check" and is not a problem', async () => {
    await i18n.changeLanguage('en');
    const id = 'mcp:user:plan';
    expect(writable.payload.health[id]).toMatchObject({
      status: 'unsupported',
      errorCode: 'env_not_read',
    });
    expect(
      collectHealthProblems(writable, writable.payload.health).some((p) => p.nodeId === id)
    ).toBe(false);
    const html = render((labels) =>
      createElement(DetailPane, {
        graph: writable,
        node: writable.byId.get(id)!,
        labels,
        onSelect: () => {},
      })
    );
    expect(html).toContain('Can&#x27;t check');
    expect(html).toContain('environment settings aren&#x27;t read');
  });

  test('problems count failed and timed-out servers only', () => {
    const problems = collectHealthProblems(writable, writable.payload.health);
    expect(problems.map((problem) => problem.nodeId).sort()).toEqual(
      [
        SLACK,
        'mcp:outlook-attachments@toolkit:outlook-attachments-org-a',
        'mcp:outlook-attachments@toolkit:outlook-attachments-org-b',
      ].sort()
    );
    expect(problems.find((problem) => problem.nodeId === SLACK)!.level).toBe('bad');
    expect(problems.find((problem) => problem.nodeId.endsWith('org-a'))!.level).toBe('warn');
    expect(collectHealthProblems(writable, {})).toEqual([]);
  });

  test('ribbon card reads the translated status', async () => {
    await i18n.changeLanguage('en');
    const problems = collectHealthProblems(writable, writable.payload.health);
    const html = render((labels) =>
      createElement(ProblemsRibbon, { problems, labels, selectedId: null, onSelect: () => {} })
    );
    expect(html).toContain('MCP server not answering');
    expect(html).toContain('Last check: Timed out');
    expect(html).toContain('Last check: Failed · The server stopped before answering');
  });

  test('catalog MCP table has a Status column with every state', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(CatalogView, { graph: writable, type: 'mcp', labels, onSelect: () => {} })
    );
    expect(html).toContain('<th>Status</th>');
    for (const text of [
      'Answering',
      'Needs sign-in',
      'Failed',
      'Timed out',
      'Can&#x27;t check',
      'Not checked',
    ]) {
      expect(html).toContain(text);
    }
  });

  test('header: Check all is enabled only when writable, with a reason otherwise', async () => {
    await i18n.changeLanguage('en');
    const header = (graph: typeof writable) =>
      render((labels) =>
        createElement(InstalledHeader, {
          graph,
          labels,
          view: 'map',
          catalogType: 'skill',
          problemCount: 0,
          refreshing: false,
          disabled: false,
          onRefresh: () => {},
          onOpenCatalog: () => {},
          onViewChange: () => {},
          onShowProblems: () => {},
          mcpCount: 10,
          onCheckAll: () => {},
        })
      );
    const on = header(writable);
    expect(on).toMatch(/<button class="btn btn-secondary"[^>]*title="Start each MCP server[^"]*"/);
    expect(on).toContain('Backups');
    const off = header(readOnly);
    expect(off).toMatch(
      /<button class="btn btn-secondary" disabled="" title="Changes only from this PC"/
    );
    expect(off).toContain('Check all MCP servers');
  });
});

describe('preview modal', () => {
  const request: ActionRequest = { node: writable.byId.get(PLUGIN)!, op: 'disable', scope: 't3' };

  test('ready: plain-words summary, diff as text, restart and backup notes, Apply', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(PreviewModal, {
        request,
        labels,
        onClose: () => {},
        onApplied: () => {},
        initialPhase: { kind: 'ready', plan },
      })
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('Turn off superpowers in T3 Code.');
    expect(html).toContain('These settings files will be edited:');
    expect(html).toContain('+    &quot;superpowers@claude-plugins-official&quot;: false,');
    expect(html).toContain('@@ -1,3 +1,4 @@');
    // Diff text is escaped, never injected as markup.
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Restart T3 Code to see the change.');
    expect(html).toContain('copied to the backups folder first');
    expect(html).toContain('T3 Code has its own setting for this plugin');
    expect(html).toContain('>Apply<');
    expect(html).toContain('>Cancel<');
  });

  test('command plan shows the command line and the no-restart line', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(PreviewModal, {
        request: { ...request, op: 'update', scope: 'claude_code' },
        labels,
        onClose: () => {},
        onApplied: () => {},
        initialPhase: {
          kind: 'ready',
          plan: {
            ...plan,
            kind: 'command',
            command: ['claude', 'plugin', 'update', 'superpowers@claude-plugins-official'],
            restart: [],
            warnings: [],
          },
        },
      })
    );
    expect(html).toContain('This command will run:');
    expect(html).toContain('claude plugin update superpowers@claude-plugins-official');
    expect(html).toContain('No restart needed.');
  });

  test('409 changed_since_preview: nothing written, offer a new preview (no Apply)', async () => {
    await i18n.changeLanguage('en');
    const phase = phaseAfterApplyError({
      status: 409,
      code: 'changed_since_preview',
      reason: '',
      message: '',
    });
    expect(phase).toEqual({ kind: 'stale' });
    const html = render((labels) =>
      createElement(PreviewModal, {
        request,
        labels,
        onClose: () => {},
        onApplied: () => {},
        initialPhase: phase,
      })
    );
    expect(html).toContain('nothing was written');
    expect(html).toContain('>Preview again<');
    expect(html).not.toContain('>Apply<');
  });

  test('other errors are translated, with the reason; transport errors keep the message', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(PreviewModal, {
        request,
        labels,
        onClose: () => {},
        onApplied: () => {},
        initialPhase: phaseAfterApplyError({
          status: 409,
          code: 'not_available',
          reason: 'no_cli',
          message: '',
        }),
      })
    );
    expect(html).toContain(
      'This change isn&#x27;t possible right now · The Claude CLI was not found on this PC'
    );
  });

  test('a failed command keeps the modal open with the output', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(PreviewModal, {
        request,
        labels,
        onClose: () => {},
        onApplied: () => {},
        initialPhase: {
          kind: 'failed',
          plan,
          result: {
            ok: false,
            backupId: 'b1',
            changed: [],
            output: 'Plugin not found',
            restart: [],
            error: 'command_failed',
          },
        },
      })
    );
    expect(html).toContain('The command failed');
    expect(html).toContain('Plugin not found');
    expect(html).toContain('>Close<');
  });
});

describe('backups view', () => {
  test('lists backups with Restore; read-only disables Restore with the reason', async () => {
    await i18n.changeLanguage('en');
    const backups = [
      {
        id: 'b2',
        createdAt: '2026-12-02T15:06:00Z',
        nodeId: PLUGIN,
        op: 'disable',
        scope: 't3',
        files: 1,
      },
      { id: 'b1', createdAt: '', nodeId: 'pl:gone@x', op: 'restore', scope: '', files: null },
    ];
    const on = render((labels) =>
      createElement(BackupsView, {
        graph: writable,
        labels,
        version: 0,
        onRestore: () => {},
        initialBackups: backups,
      })
    );
    expect(on).toContain('superpowers');
    expect(on).toContain('Turn off · T3 Code');
    expect(on).toContain('Before a restore');
    expect(on).toContain('pl:gone@x');
    expect(on).toContain('Unavailable');
    expect(on.match(/<button[^>]*><span>Restore</g)?.length).toBe(2);
    expect(on).not.toMatch(/disabled=""[^>]*><span>Restore/);
    const off = render((labels) =>
      createElement(BackupsView, {
        graph: readOnly,
        labels,
        version: 0,
        onRestore: () => {},
        initialBackups: backups,
      })
    );
    expect(off).toContain('Changes only from this PC');
    expect(off.match(/disabled=""[^>]*><span>Restore/g)?.length).toBe(2);
  });

  test('empty list says so', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(BackupsView, {
        graph: writable,
        labels,
        version: 0,
        onRestore: () => {},
        initialBackups: [],
      })
    );
    expect(html).toContain('No backups yet.');
  });
});

describe('pure helpers', () => {
  test('parseDiff tags lines and leaves text alone', () => {
    expect(parseDiff('--- a\n+++ b\n@@ -1 +1 @@\n x\n-y\n+z\n').map((line) => line.kind)).toEqual([
      'meta',
      'meta',
      'hunk',
      'ctx',
      'del',
      'add',
    ]);
    expect(parseDiff('')).toEqual([]);
    expect(parseDiff('+a\r\n-b')).toEqual([
      { kind: 'add', text: '+a' },
      { kind: 'del', text: '-b' },
    ]);
  });

  test('formatCommand quotes only arguments that need it', () => {
    expect(formatCommand(['claude', 'mcp', 'remove', '-s', 'user', 'my server', ''])).toBe(
      'claude mcp remove -s user "my server" ""'
    );
  });
});

describe('v2 labels in every locale', () => {
  const V2_GROUPS = {
    op: 'ops',
    action_scope: 'action_scopes',
    action_reason: 'action_reasons',
    action_error: 'action_errors',
    plan_kind: 'plan_kinds',
    warning: 'warnings',
    health: 'health',
    health_error: 'health_errors',
  } as const;

  for (const locale of LOCALES) {
    test(`${locale}: every new code has a real label`, async () => {
      await i18n.changeLanguage(locale);
      const t: Translate = (key, options) => String(i18n.t(key, options));
      for (const [group, path] of Object.entries(V2_GROUPS)) {
        for (const code of KNOWN_CODES[group as keyof typeof V2_GROUPS]) {
          const key = `installed.${path}.${code}`;
          expect(i18n.exists(key)).toBe(true);
          const label = codeLabel(t, group as keyof typeof V2_GROUPS, code);
          expect(label).not.toBe(key);
          expect(label.trim()).not.toBe('');
        }
      }
      expect(healthErrorLabel(t, 'http_503')).toContain('503');
      expect(i18n.exists('installed.flags.mcp_health.title')).toBe(true);
      const flag = describeFlag(
        { t },
        {
          level: 'bad',
          code: 'mcp_health',
          params: { status: 'failed', error_code: 'unreachable' },
        }
      );
      expect(flag.body).not.toContain('{{');
      expect(flag.body).not.toMatch(/installed\./);
    });
  }

  test('unknown codes fall back to the raw code', async () => {
    await i18n.changeLanguage('en');
    const t: Translate = (key, options) => String(i18n.t(key, options));
    expect(codeLabel(t, 'op', 'archive')).toBe('archive');
    expect(codeLabel(t, 'action_reason', 'brand_new_block')).toBe('brand_new_block');
    expect(codeLabel(t, 'health', 'degraded')).toBe('degraded');
    expect(healthErrorLabel(t, 'weird')).toBe('weird');
  });

  test('preview and backups render in every locale without raw keys', async () => {
    const request: ActionRequest = { node: writable.byId.get(PLUGIN)!, op: 'disable', scope: 't3' };
    for (const locale of LOCALES) {
      await i18n.changeLanguage(locale);
      const html = render((labels) =>
        createElement('div', null, [
          createElement(PreviewModal, {
            key: 'm',
            request,
            labels,
            onClose: () => {},
            onApplied: () => {},
            initialPhase: { kind: 'ready', plan },
          }),
          createElement(BackupsView, {
            key: 'b',
            graph: readOnly,
            labels,
            version: 0,
            onRestore: () => {},
            initialBackups: [],
          }),
          createElement(DetailPane, {
            key: 'd',
            graph: readOnly,
            node: readOnly.byId.get(SLACK)!,
            labels,
            onSelect: () => {},
          }),
        ])
      );
      expect(html).not.toMatch(/installed\.[a-z_]+\.[a-z_]/);
      if (locale !== 'en') expect(html).not.toContain('Changes only from this PC');
    }
  });
});
