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
  /** What the backend says can be changed; `[]` when nothing can. */
  actions: InstalledAction[];
}

/** Op codes: `enable`, `disable`, `update`, `remove` (a newer backend may send others). */
export interface InstalledAction {
  op: string;
  /** Scope codes: `claude_code`, `t3`, `desktop`, `everywhere`. */
  scopes: string[];
  available: boolean;
  /** Reason code when `available` is false; `''` when the backend sent none. */
  reason: string;
}

/** Health status codes: `ok`, `auth_required`, `failed`, `timeout`, `unsupported`. */
export interface InstalledHealth {
  status: string;
  ms: number | null;
  tools: number | null;
  errorCode: string;
  checkedAt: string;
}

export interface InstalledPayload {
  generatedAt: string;
  scanMs: number | null;
  apps: InstalledApp[];
  nodes: InstalledNode[];
  /** Parent id to child id; edges that reference an unknown node are dropped on read. */
  edges: Array<[string, string]>;
  /** True only when this dashboard talks to the proxy from the same PC (loopback). */
  canWrite: boolean;
  /** Last MCP health results by node id; `{}` when nothing was checked. */
  health: Record<string, InstalledHealth>;
}

export interface InstalledPlanFile {
  path: string;
  sha256Before: string;
  /** Unified diff for edits (secret values masked by the backend); `''` for command and move. */
  diff: string;
}

export interface InstalledActionPlan {
  planId: string;
  nodeId: string;
  op: string;
  scope: string;
  /** `edit`, `command` or `move`. */
  kind: string;
  files: InstalledPlanFile[];
  /** argv for `command` plans; `[]` otherwise. */
  command: string[];
  /** App codes that need a restart to notice the change. */
  restart: string[];
  warnings: string[];
}

export interface InstalledApplyResult {
  ok: boolean;
  backupId: string;
  changed: string[];
  /** Command output (trimmed, secret-masked); `''` when none. */
  output: string;
  restart: string[];
  /** Error code when `ok` is false (`command_failed`). */
  error: string;
}

export interface InstalledBackup {
  id: string;
  createdAt: string;
  nodeId: string;
  op: string;
  scope: string;
  files: number | null;
}

export interface InstalledRestoreResult {
  ok: boolean;
  /** The safety backup taken before restoring. */
  backupId: string;
  restored: string[];
}

/** Error from an action endpoint, read from the backend's code envelope. */
export interface InstalledActionError {
  status: number | null;
  /** `local_only`, `unknown_node`, `unsupported_op`, `bad_scope`, `not_available`, `changed_since_preview`... */
  code: string;
  /** Reason code that came with `not_available`. */
  reason: string;
  message: string;
}
