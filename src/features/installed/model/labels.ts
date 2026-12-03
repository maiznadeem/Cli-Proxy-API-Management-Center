/**
 * Codes to words. The backend sends codes (reasons, flags, fact keys, app ids, node types) and
 * raw values (bytes, RFC3339 dates, token counts); every user-facing string is built here from
 * i18n keys. A code this build does not know renders as the raw code, and a missing value renders
 * as "Unavailable". Nothing here touches React, so it is unit-testable with a fake `t`.
 */

import type { InstalledFactValue, InstalledFlag, InstalledFlagParam } from '@/types/installed';

export type Translate = (key: string, options?: Record<string, unknown>) => string;

export const KNOWN_CODES = {
  type: [
    'source',
    'marketplace',
    'plugin',
    'skill',
    'agent',
    'command',
    'hook',
    'mcp',
    'extension',
  ],
  app: ['claude_code', 't3', 'desktop', 'codex', 'vscode', 'cursor', 'gemini', 'opencode'],
  reason: [
    'enabled_in_settings',
    'disabled_in_settings',
    'disabled_by_t3_override',
    'inherited_from_settings',
    'skill_override_off',
    'personal_skill_folder',
    'sync_disabled_in_t3',
    'synced_from_claude_ai',
    'provisioned_by_org',
    'user_mcp_config',
    'project_mcp_config',
    'desktop_config',
    'desktop_extension',
    'desktop_no_code_plugins',
    'codex_config',
    'vscode_config',
    'cursor_config',
  ],
  flag: ['heavy_marketplace', 'duplicate', 'stale_sync_copies', 'mcp_config_invalid', 'mcp_health'],
  fact: [
    'version',
    'commit',
    'scope',
    'author',
    'owner',
    'marketplace',
    'repository',
    'installed_at',
    'updated_at',
    'last_refreshed',
    'auto_update',
    'bytes',
    'path',
    'context_tokens',
    'model',
    'transport',
    'target',
    'env_keys',
    'secrets_masked',
    'event',
    'matcher',
    'runs',
    'defined_in',
    'organization',
    'user',
    'account_email',
    'stale_copies',
    'copies',
    'offered_count',
    'installed_count',
  ],
  source_kind: ['github', 'claude_ai_sync', 'folder', 'config_file', 'app_config'],
  scope: ['user', 'project', 'local', 'managed'],
  op: ['enable', 'disable', 'update', 'remove'],
  action_scope: ['claude_code', 't3', 'desktop', 'everywhere'],
  /** Every reason the backend's actions.go sends, plus `local_only` (the dashboard's own). */
  action_reason: [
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
    'local_only',
  ],
  action_error: [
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
  plan_kind: ['edit', 'command', 'move'],
  warning: [
    't3_override_wins',
    'file_created',
    'restore_does_not_reinstall',
    'plugin_disabled',
    'may_need_confirmation',
  ],
  health: ['ok', 'auth_required', 'failed', 'timeout', 'unsupported', 'not_checked'],
  /** `http_<status>` is handled by `healthErrorLabel`. */
  health_error: [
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
} as const;

export type CodeGroup = keyof typeof KNOWN_CODES;

/** Where each group lives under `installed.` in the locale files. */
const GROUP_PATH: Record<CodeGroup, string> = {
  type: 'types',
  app: 'apps',
  reason: 'reasons',
  flag: 'flags',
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

/** The five apps that always get a "Where it loads" card, in order. */
export const LOAD_APPS = ['claude_code', 't3', 'desktop', 'codex', 'vscode'] as const;
/** The three apps shown as tiny dots in rows. */
export const DOT_APPS = ['claude_code', 't3', 'desktop'] as const;

const isKnown = (group: CodeGroup, code: string): boolean =>
  (KNOWN_CODES[group] as readonly string[]).includes(code);

/** i18n key for a known code, or null for a code this build does not know. */
export function codeKey(group: CodeGroup, code: string, suffix = ''): string | null {
  return isKnown(group, code) ? `installed.${GROUP_PATH[group]}.${code}${suffix}` : null;
}

/** Translated label, or the raw code when unknown. */
export function codeLabel(t: Translate, group: CodeGroup, code: string): string {
  const key = codeKey(group, code);
  return key ? t(key) : code;
}

/** Plural noun for a node type ("Plugins"), or the raw code when unknown. */
export function typePluralLabel(t: Translate, type: string): string {
  return isKnown('type', type) ? t(`installed.types_plural.${type}`) : type;
}

/** Health error label: known codes translate, `http_<status>` reads "HTTP <status>", others stay raw. */
export function healthErrorLabel(t: Translate, code: string): string {
  const http = /^http_(\d{3})$/.exec(code);
  if (http) return t('installed.health_errors.http', { status: http[1] });
  return codeLabel(t, 'health_error', code);
}

/* ---------------------------------------------------------------------------------------------
 * Values
 * ------------------------------------------------------------------------------------------- */

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Binary-scaled size ("18.8 MB"); null for a missing or invalid number. */
export function formatBytes(value: unknown, locale?: string): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const tier = value === 0 ? 0 : Math.min(Math.floor(Math.log(value) / Math.log(1024)), 4);
  const scaled = value / Math.pow(1024, tier);
  const fraction = tier === 0 || scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  const number = new Intl.NumberFormat(locale, {
    maximumFractionDigits: fraction,
    minimumFractionDigits: 0,
  }).format(scaled);
  return `${number} ${BYTE_UNITS[tier]}`;
}

/** Calendar date for an RFC3339 string; null when absent or unparsable. */
export function formatInstalledDate(value: unknown, locale?: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Date and time for an RFC3339 string; null when absent or unparsable. */
export function formatInstalledDateTime(value: unknown, locale?: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Table cells show a short About; the full text stays in the title attribute. */
export function truncateText(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export function formatCount(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

export interface FormatContext {
  t: Translate;
  locale?: string;
}

const isBlank = (value: InstalledFactValue | undefined): boolean =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

/** One fact value as text; "Unavailable" for a missing value. Dates and sizes use the locale. */
export function formatFactValue(
  key: string,
  value: InstalledFactValue | undefined,
  { t, locale }: FormatContext
): string {
  const unavailable = t('installed.unavailable');
  if (key === 'auto_update') {
    if (value === true) return t('installed.values.on');
    if (value === false) return t('installed.values.off');
    return t('installed.values.default');
  }
  if (isBlank(value)) return unavailable;
  switch (key) {
    case 'bytes': {
      return formatBytes(value, locale) ?? unavailable;
    }
    case 'installed_at':
    case 'updated_at':
    case 'last_refreshed':
      return formatInstalledDateTime(value, locale) ?? String(value);
    case 'context_tokens':
      return typeof value === 'number'
        ? t('installed.values.tokens', { tokens: formatCount(value, locale) })
        : unavailable;
    case 'scope':
      return typeof value === 'string' ? codeLabel(t, 'scope', value) : unavailable;
    default:
      break;
  }
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : t('installed.none');
  if (typeof value === 'boolean')
    return value ? t('installed.values.yes') : t('installed.values.no');
  if (typeof value === 'number') return formatCount(value, locale);
  return String(value);
}

/** Facts whose values are file paths or command lines: shown monospaced and breakable. */
export const MONO_FACTS: ReadonlySet<string> = new Set(['path', 'target', 'matcher', 'commit']);

const FACT_ORDER = KNOWN_CODES.fact as readonly string[];

export interface FactRow {
  key: string;
  label: string;
  text: string;
  mono: boolean;
}

/** Facts in a stable order: known keys first, then any unknown key alphabetically. */
export function buildFactRows(
  facts: Record<string, InstalledFactValue>,
  context: FormatContext
): FactRow[] {
  const keys = Object.keys(facts);
  const known = FACT_ORDER.filter((key) => keys.includes(key));
  const unknown = keys.filter((key) => !FACT_ORDER.includes(key)).sort();
  return [...known, ...unknown].map((key) => ({
    key,
    label: codeLabel(context.t, 'fact', key),
    text: formatFactValue(key, facts[key], context),
    mono: MONO_FACTS.has(key),
  }));
}

/* ---------------------------------------------------------------------------------------------
 * Flags
 * ------------------------------------------------------------------------------------------- */

const paramText = (value: InstalledFlagParam | undefined): string | null =>
  value === undefined ? null : String(value);

export interface FlagText {
  title: string;
  body: string;
}

/**
 * Title and body for a flag. `count` overrides `params.count` for collapsed duplicate cards
 * (the number of nodes in the family). An unknown flag code shows as itself with its params.
 */
export function describeFlag(
  { t, locale }: FormatContext,
  flag: InstalledFlag,
  options: { count?: number; family?: string } = {}
): FlagText {
  const { code, params } = flag;
  if (code === 'mcp_health') {
    const status = paramText(params.status) ?? 'not_checked';
    const error = paramText(params.error_code);
    return {
      title: t('installed.flags.mcp_health.title'),
      body: t('installed.flags.mcp_health.body', {
        status: error
          ? `${codeLabel(t, 'health', status)} · ${healthErrorLabel(t, error)}`
          : codeLabel(t, 'health', status),
      }),
    };
  }
  if (!isKnown('flag', code)) {
    const detail = Object.entries(params)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(' · ');
    return { title: code, body: detail };
  }
  const bytes = formatBytes(params.bytes, locale);
  const count = options.count ?? (typeof params.count === 'number' ? params.count : undefined);
  const family = options.family ?? paramText(params.family) ?? t('installed.unavailable');
  return {
    title: t(`installed.flags.${code}.title`),
    body: t(`installed.flags.${code}.body`, {
      size: bytes ?? t('installed.unavailable'),
      family,
      total: count === undefined ? t('installed.unavailable') : formatCount(count, locale),
    }),
  };
}
