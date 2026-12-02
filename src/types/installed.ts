/**
 * Installed inventory (read-only agent tooling scan) as normalised by `services/api/installed`.
 *
 * The backend sends codes and raw values only; the dashboard turns them into labels. Every code
 * field is therefore a plain string: a code this build does not know still renders (as itself).
 */

export const INSTALLED_NODE_TYPES = [
  'source',
  'marketplace',
  'plugin',
  'skill',
  'agent',
  'command',
  'hook',
  'mcp',
  'extension',
] as const;

export type KnownInstalledNodeType = (typeof INSTALLED_NODE_TYPES)[number];

export type InstalledLoadState = 'on' | 'off' | 'na';
export type InstalledFlagLevel = 'bad' | 'warn' | 'info';
export type InstalledFlagParam = string | number | boolean;
export type InstalledFactValue = string | number | boolean | string[] | null;

export interface InstalledApp {
  id: string;
  installed: boolean;
  configPath: string;
}

export interface InstalledFlag {
  level: InstalledFlagLevel;
  code: string;
  params: Record<string, InstalledFlagParam>;
}

export interface InstalledOffered {
  name: string;
  description: string;
  category: string;
  installed: boolean;
}

export interface InstalledNode {
  id: string;
  /** A known type, or the raw type code from a newer backend. */
  type: string;
  name: string;
  /** Tree section for sources: `marketplaces`, `sync`, `local` (anything else lands in local). */
  group: string;
  sourceKind: string;
  description: string;
  loads: Record<string, InstalledLoadState>;
  /** Reason code per app id. */
  reasons: Record<string, string>;
  facts: Record<string, InstalledFactValue>;
  flags: InstalledFlag[];
  dupes: string[];
  /** Marketplaces only; `null` when the backend sent no catalogue. */
  offered: InstalledOffered[] | null;
}

export interface InstalledPayload {
  generatedAt: string;
  scanMs: number | null;
  apps: InstalledApp[];
  nodes: InstalledNode[];
  /** Parent id to child id; edges that reference an unknown node are dropped on read. */
  edges: Array<[string, string]>;
}
