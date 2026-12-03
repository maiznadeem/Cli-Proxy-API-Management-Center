/**
 * Installed inventory API.
 *
 * `GET /installed` returns the agent tooling found on the machine that runs the proxy, as a graph
 * of nodes and parent-to-child edges. The backend sends codes and raw values only; this module
 * normalises them defensively (a malformed entry is skipped, never thrown on) and the feature
 * turns codes into translated labels.
 *
 * Changes go preview, then apply: `actions/preview` returns a plan (diff or command), `actions/apply`
 * runs it after a backup. Writes, restores and MCP health checks are accepted only from the PC
 * that runs the proxy (`can_write`); everything else answers `403 local_only`.
 */

import { apiClient } from './client';
import type {
  InstalledAction,
  InstalledActionError,
  InstalledActionPlan,
  InstalledApp,
  InstalledApplyResult,
  InstalledBackup,
  InstalledHealth,
  InstalledRestoreResult,
  InstalledFactValue,
  InstalledFlag,
  InstalledFlagLevel,
  InstalledFlagParam,
  InstalledLoadState,
  InstalledNode,
  InstalledOffered,
  InstalledPayload,
} from '@/types/installed';
import { isRecord } from '@/utils/helpers';

const INSTALLED_TIMEOUT_MS = 60_000;
/** Commands run up to 120 s on the backend; leave room for the backup and the reply. */
const APPLY_TIMEOUT_MS = 150_000;
/** 20 s per server, four at a time: a long list takes a while. */
const HEALTH_TIMEOUT_MS = 180_000;

const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const readNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const normalizeLoadState = (value: unknown): InstalledLoadState =>
  value === 'on' || value === 'off' ? value : 'na';

const normalizeLevel = (value: unknown): InstalledFlagLevel =>
  value === 'bad' || value === 'warn' ? value : 'info';

const normalizeFactValue = (value: unknown): InstalledFactValue | undefined => {
  if (value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return undefined;
};

const normalizeFacts = (value: unknown): Record<string, InstalledFactValue> => {
  const facts: Record<string, InstalledFactValue> = {};
  if (!isRecord(value)) return facts;
  for (const [key, raw] of Object.entries(value)) {
    const fact = normalizeFactValue(raw);
    if (fact !== undefined) facts[key] = fact;
  }
  return facts;
};

const normalizeFlags = (value: unknown): InstalledFlag[] => {
  if (!Array.isArray(value)) return [];
  const flags: InstalledFlag[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const code = readText(entry.code);
    if (!code) continue;
    const params: Record<string, InstalledFlagParam> = {};
    if (isRecord(entry.params)) {
      for (const [key, raw] of Object.entries(entry.params)) {
        if (typeof raw === 'string' || typeof raw === 'boolean') params[key] = raw;
        else if (typeof raw === 'number' && Number.isFinite(raw)) params[key] = raw;
      }
    }
    flags.push({ level: normalizeLevel(entry.level), code, params });
  }
  return flags;
};

const normalizeOffered = (value: unknown): InstalledOffered[] | null => {
  if (!Array.isArray(value)) return null;
  const offered: InstalledOffered[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const name = readText(entry.name);
    if (!name) continue;
    offered.push({
      name,
      description: readText(entry.description),
      category: readText(entry.category),
      installed: entry.installed === true,
    });
  }
  return offered;
};

const normalizeStringMap = (value: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!isRecord(value)) return out;
  for (const [key, raw] of Object.entries(value)) {
    const text = readText(raw);
    if (text) out[key] = text;
  }
  return out;
};

const normalizeLoads = (value: unknown): Record<string, InstalledLoadState> => {
  const out: Record<string, InstalledLoadState> = {};
  if (!isRecord(value)) return out;
  for (const [key, raw] of Object.entries(value)) out[key] = normalizeLoadState(raw);
  return out;
};

const readStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(readText).filter(Boolean) : [];

const normalizeActions = (value: unknown): InstalledAction[] => {
  if (!Array.isArray(value)) return [];
  const actions: InstalledAction[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const op = readText(entry.op);
    const scopes = readStrings(entry.scopes);
    if (!op || scopes.length === 0) continue;
    actions.push({
      op,
      scopes,
      available: entry.available === true,
      reason: readText(entry.reason),
    });
  }
  return actions;
};

export const normalizeHealth = (value: unknown): InstalledHealth | null => {
  if (!isRecord(value)) return null;
  const status = readText(value.status);
  if (!status) return null;
  const tools = readNumber(value.tools);
  return {
    status,
    ms: readNumber(value.ms),
    tools: tools !== null && tools >= 0 ? Math.round(tools) : null,
    errorCode: readText(value.error_code),
    checkedAt: readText(value.checked_at),
  };
};

export const normalizeHealthMap = (value: unknown): Record<string, InstalledHealth> => {
  const out: Record<string, InstalledHealth> = {};
  if (!isRecord(value)) return out;
  for (const [id, raw] of Object.entries(value)) {
    const health = normalizeHealth(raw);
    if (id && health) out[id] = health;
  }
  return out;
};

const normalizeNode = (value: unknown): InstalledNode | null => {
  if (!isRecord(value)) return null;
  const id = readText(value.id);
  const type = readText(value.type);
  if (!id || !type) return null;
  return {
    id,
    type,
    name: readText(value.name) || id,
    group: readText(value.group),
    sourceKind: readText(value.source_kind),
    description: readText(value.description),
    loads: normalizeLoads(value.loads),
    reasons: normalizeStringMap(value.reasons),
    facts: normalizeFacts(value.facts),
    flags: normalizeFlags(value.flags),
    dupes: Array.isArray(value.dupes) ? value.dupes.map(readText).filter(Boolean) : [],
    offered: normalizeOffered(value.offered),
    actions: normalizeActions(value.actions),
  };
};

const normalizeApp = (value: unknown): InstalledApp | null => {
  if (!isRecord(value)) return null;
  const id = readText(value.id);
  if (!id) return null;
  return {
    id,
    installed: value.installed === true,
    configPath: readText(value.config_path),
  };
};

export const normalizeInstalledPayload = (value: unknown): InstalledPayload => {
  const raw = isRecord(value) ? value : {};
  const seen = new Set<string>();
  const nodes: InstalledNode[] = [];
  for (const entry of Array.isArray(raw.nodes) ? raw.nodes : []) {
    const node = normalizeNode(entry);
    if (!node || seen.has(node.id)) continue;
    seen.add(node.id);
    nodes.push(node);
  }
  const edges: Array<[string, string]> = [];
  for (const edge of Array.isArray(raw.edges) ? raw.edges : []) {
    if (!Array.isArray(edge)) continue;
    const parent = readText(edge[0]);
    const child = readText(edge[1]);
    if (parent && child && parent !== child && seen.has(parent) && seen.has(child)) {
      edges.push([parent, child]);
    }
  }
  return {
    generatedAt: readText(raw.generated_at),
    scanMs: readNumber(raw.scan_ms),
    apps: (Array.isArray(raw.apps) ? raw.apps : [])
      .map(normalizeApp)
      .filter((app): app is InstalledApp => app !== null),
    nodes,
    edges,
    canWrite: raw.can_write === true,
    health: normalizeHealthMap(raw.health),
  };
};

export const normalizeActionPlan = (value: unknown): InstalledActionPlan => {
  const raw = isRecord(value) ? value : {};
  return {
    planId: readText(raw.plan_id),
    nodeId: readText(raw.node_id),
    op: readText(raw.op),
    scope: readText(raw.scope),
    kind: readText(raw.kind),
    files: (Array.isArray(raw.files) ? raw.files : []).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const path = readText(entry.path);
      if (!path) return [];
      return [
        {
          path,
          sha256Before: readText(entry.sha256_before),
          // Keep the diff's own whitespace: leading spaces are context-line markers.
          diff: typeof entry.diff === 'string' ? entry.diff : '',
        },
      ];
    }),
    command: Array.isArray(raw.command)
      ? raw.command.filter((arg): arg is string => typeof arg === 'string')
      : [],
    restart: readStrings(raw.restart),
    warnings: readStrings(raw.warnings),
  };
};

export const normalizeApplyResult = (value: unknown): InstalledApplyResult => {
  const raw = isRecord(value) ? value : {};
  return {
    ok: raw.ok === true,
    backupId: readText(raw.backup_id),
    changed: readStrings(raw.changed),
    output: typeof raw.output === 'string' ? raw.output.trimEnd() : '',
    restart: readStrings(raw.restart),
    error: readText(raw.error),
  };
};

export const normalizeBackups = (value: unknown): InstalledBackup[] => {
  const raw = isRecord(value) ? value : {};
  const backups: InstalledBackup[] = [];
  for (const entry of Array.isArray(raw.backups) ? raw.backups : []) {
    if (!isRecord(entry)) continue;
    const id = readText(entry.id);
    if (!id) continue;
    backups.push({
      id,
      createdAt: readText(entry.created_at),
      nodeId: readText(entry.node_id),
      op: readText(entry.op),
      scope: readText(entry.scope),
      files: readNumber(entry.files),
    });
  }
  return backups;
};

export const normalizeRestoreResult = (value: unknown): InstalledRestoreResult => {
  const raw = isRecord(value) ? value : {};
  return {
    ok: raw.ok === true,
    backupId: readText(raw.backup_id),
    restored: readStrings(raw.restored),
  };
};

/** Reads `{error, reason}` from a rejected action call; transport failures get an empty code. */
export const readActionError = (err: unknown): InstalledActionError => {
  const error = (err ?? {}) as {
    status?: unknown;
    apiCode?: unknown;
    data?: unknown;
    message?: unknown;
  };
  const data = isRecord(error.data) ? error.data : {};
  return {
    status: typeof error.status === 'number' ? error.status : null,
    code: readText(error.apiCode) || readText(data.error),
    reason: readText(data.reason),
    message: readText(error.message),
  };
};

export const installedApi = {
  /** `refresh` bypasses the backend's 60 s scan cache. */
  async get(refresh = false): Promise<InstalledPayload> {
    const data = await apiClient.get<unknown>('/installed', {
      params: refresh ? { refresh: 1 } : undefined,
      timeout: INSTALLED_TIMEOUT_MS,
    });
    return normalizeInstalledPayload(data);
  },

  async preview(nodeId: string, op: string, scope: string): Promise<InstalledActionPlan> {
    const data = await apiClient.post<unknown>('/installed/actions/preview', {
      node_id: nodeId,
      op,
      scope,
    });
    return normalizeActionPlan(data);
  },

  /** A command that exits non-zero still resolves, with `ok: false` and `error: command_failed`. */
  async apply(planId: string): Promise<InstalledApplyResult> {
    const data = await apiClient.post<unknown>(
      '/installed/actions/apply',
      { plan_id: planId },
      { timeout: APPLY_TIMEOUT_MS }
    );
    return normalizeApplyResult(data);
  },

  /** Newest first, at most 50. */
  async backups(): Promise<InstalledBackup[]> {
    const data = await apiClient.get<unknown>('/installed/backups');
    return normalizeBackups(data);
  },

  async restore(id: string): Promise<InstalledRestoreResult> {
    const data = await apiClient.post<unknown>(
      '/installed/backups/restore',
      { id },
      { timeout: APPLY_TIMEOUT_MS }
    );
    return normalizeRestoreResult(data);
  },

  /** No ids checks every MCP server. */
  async health(nodeIds?: readonly string[]): Promise<Record<string, InstalledHealth>> {
    const data = await apiClient.post<unknown>(
      '/installed/health',
      nodeIds && nodeIds.length > 0 ? { node_ids: [...nodeIds] } : {},
      { timeout: HEALTH_TIMEOUT_MS }
    );
    return normalizeHealthMap(isRecord(data) ? data.health : undefined);
  },
};
