/**
 * Installed inventory API (read-only).
 *
 * `GET /installed` returns the agent tooling found on the machine that runs the proxy, as a graph
 * of nodes and parent-to-child edges. The backend sends codes and raw values only; this module
 * normalises them defensively (a malformed entry is skipped, never thrown on) and the feature
 * turns codes into translated labels.
 */

import { apiClient } from './client';
import type {
  InstalledApp,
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
};
