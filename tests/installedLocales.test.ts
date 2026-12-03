import { describe, expect, test } from 'bun:test';
import { KNOWN_CODES } from '../src/features/installed/model/labels';

const LOCALES = ['en', 'ko', 'ru', 'vi', 'zh-CN', 'zh-TW', 'tr'] as const;

type Leaves = Record<string, string>;

const flatten = (value: unknown, prefix = ''): Leaves => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return prefix ? { [prefix]: String(value ?? '') } : {};
  }
  return Object.entries(value).reduce<Leaves>(
    (leaves, [key, child]) => ({ ...leaves, ...flatten(child, prefix ? `${prefix}.${key}` : key) }),
    {}
  );
};

const tokens = (text: string): string => (text.match(/\{\{[^}]+\}\}/g) ?? []).sort().join('|');

const load = async (locale: string): Promise<Leaves> => {
  const json = (await Bun.file(`src/i18n/locales/${locale}.json`).json()) as {
    installed: unknown;
    nav: Record<string, string>;
    nav_meta: Record<string, string>;
  };
  return {
    ...flatten(json.installed, 'installed'),
    'nav.installed': json.nav.installed,
    'nav_meta.installed': json.nav_meta.installed,
  };
};

const english = await load('en');

/**
 * Every code the backend (backend-actions @ 7c3cb4cf8: internal/inventory/actions.go, backup.go,
 * health.go, handlers/management/installed.go) can send. Adding a code there means adding it
 * here, and this test then fails until the code has a label.
 */
const BACKEND_CODES = {
  action_reasons: [
    'already_enabled',
    'already_disabled',
    'not_user_scope',
    'managed_by_org',
    'synced_from_claude_ai',
    'no_cli',
    'app_not_installed',
    'linked_folder',
    'missing_config',
    'config_unreadable',
  ],
  warnings: [
    't3_override_wins',
    'file_created',
    'restore_does_not_reinstall',
    'plugin_disabled',
    'may_need_confirmation',
  ],
  health: ['ok', 'auth_required', 'failed', 'timeout', 'unsupported'],
  health_errors: [
    'not_found',
    'spawn_failed',
    'init_error',
    'no_result',
    'bad_url',
    'env_not_read',
    'no_config',
    'unreachable',
    'exited',
    'timeout',
  ],
  action_errors: [
    'local_only',
    'bad_request',
    'unknown_node',
    'unsupported_op',
    'bad_scope',
    'not_available',
    'changed_since_preview',
    'unknown_plan',
    'unknown_backup',
    'bad_backup',
    'backup_failed',
    'backup_missing',
    'write_failed',
    'command_failed',
  ],
  ops: ['enable', 'disable', 'update', 'remove'],
  action_scopes: ['claude_code', 't3', 'desktop', 'everywhere'],
  plan_kinds: ['edit', 'command', 'move'],
} as const;

describe('installed locale keys', () => {
  test('every code the backend can send has a label (and is a known code)', () => {
    const groups: Record<string, string> = {
      action_reasons: 'action_reason',
      warnings: 'warning',
      health: 'health',
      health_errors: 'health_error',
      action_errors: 'action_error',
      ops: 'op',
      action_scopes: 'action_scope',
      plan_kinds: 'plan_kind',
    };
    const missing: string[] = [];
    for (const [path, codes] of Object.entries(BACKEND_CODES)) {
      const known = KNOWN_CODES[groups[path] as keyof typeof KNOWN_CODES] as readonly string[];
      for (const code of codes) {
        if (!english[`installed.${path}.${code}`] || !known.includes(code)) {
          missing.push(`${path}.${code}`);
        }
      }
    }
    expect(missing).toEqual([]);
    expect(english['installed.health_errors.http']).toContain('{{status}}');
  });

  test('no labels for codes the backend never sends', () => {
    for (const path of ['action_reasons', 'warnings', 'health_errors', 'action_errors'] as const) {
      const block = Object.keys(english)
        .filter((key) => key.startsWith(`installed.${path}.`))
        .map((key) => key.slice(`installed.${path}.`.length));
      const allowed: readonly string[] = [
        ...BACKEND_CODES[path],
        ...(path === 'action_reasons' ? ['local_only'] : []),
        ...(path === 'health_errors' ? ['http'] : []),
      ];
      expect(block.filter((code) => !allowed.includes(code))).toEqual([]);
    }
  });

  test('the English block is non-trivial and has the nav entry', () => {
    expect(Object.keys(english).length).toBeGreaterThan(150);
    expect(english['nav.installed']).toBe('Installed');
  });

  for (const locale of LOCALES.filter((value) => value !== 'en')) {
    test(`${locale} has every English key with the same placeholders, and no extras`, async () => {
      const leaves = await load(locale);
      expect(Object.keys(english).filter((key) => !(key in leaves))).toEqual([]);
      expect(Object.keys(leaves).filter((key) => !(key in english))).toEqual([]);
      const mismatched = Object.keys(english).filter(
        (key) => tokens(english[key]) !== tokens(leaves[key])
      );
      expect(mismatched).toEqual([]);
      expect(Object.keys(leaves).filter((key) => !leaves[key].trim())).toEqual([]);
    });

    test(`${locale} is translated, not an English copy`, async () => {
      const leaves = await load(locale);
      const sameAsEnglish = Object.keys(english).filter(
        (key) => /[A-Za-z]{4,}/.test(english[key]) && leaves[key] === english[key]
      );
      // Brand names and shared technical words (Codex, Commit, Cursor, Plugin...) may match.
      expect(sameAsEnglish.length / Object.keys(english).length).toBeLessThan(0.12);
      expect(leaves['installed.title']).not.toBe('Installed');
      expect(leaves['installed.sections.where_loads']).not.toBe(
        english['installed.sections.where_loads']
      );
    });
  }

  test('every code the page knows has a label in English', () => {
    const paths: Record<string, string> = {
      type: 'types',
      app: 'apps',
      reason: 'reasons',
      fact: 'facts',
      source_kind: 'source_kinds',
      scope: 'scopes',
      op: 'ops',
      action_scope: 'action_scopes',
      action_reason: 'action_reasons',
      action_error: 'action_errors',
      plan_kind: 'plan_kinds',
      warning: 'warnings',
      health: 'health',
      health_error: 'health_errors',
    };
    for (const [group, codes] of Object.entries(KNOWN_CODES)) {
      for (const code of codes) {
        if (group === 'flag') {
          expect(english[`installed.flags.${code}.title`]).toBeTruthy();
          expect(english[`installed.flags.${code}.body`]).toBeTruthy();
        } else {
          expect(english[`installed.${paths[group]}.${code}`]).toBeTruthy();
        }
        if (group === 'type') expect(english[`installed.types_plural.${code}`]).toBeTruthy();
      }
    }
  });
});
