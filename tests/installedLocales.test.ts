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

describe('installed locale keys', () => {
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
