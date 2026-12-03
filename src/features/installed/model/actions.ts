/**
 * Actions and MCP health: pure helpers (no React) for which buttons are live, which MCP servers
 * count as problems, and how a unified diff splits into coloured lines.
 */

import type { InstalledHealth, InstalledNode } from '@/types/installed';
import type { InstalledGraph, ProblemItem } from './graph';

/** Reason shown on every action button when the dashboard is not on the proxy's own PC. */
export const LOCAL_ONLY_REASON = 'local_only';

export interface ActionButton {
  op: string;
  scope: string;
  disabled: boolean;
  /** Reason code when disabled: the backend's reason, or `local_only`. `''` when enabled. */
  reason: string;
}

/** Disabled scopes that share one reason, so the reason is written once. */
export interface ActionReasonGroup {
  reason: string;
  scopes: string[];
}

export interface ActionRow {
  op: string;
  buttons: ActionButton[];
  /** One entry per distinct reason among the disabled buttons, in button order. */
  reasons: ActionReasonGroup[];
}

/**
 * One row per op, one button per scope. The backend may send several entries for one op when
 * availability differs by scope (enable `[claude_code]` already on, enable `[t3, everywhere]`
 * possible), so rows group by op and each button takes the entry that lists its scope (the first
 * one, if a scope appears twice). A blocked scope stays visible with its reason; without
 * `canWrite` every button is disabled with the local-only reason (the backend's own reason wins
 * on a blocked scope, since it says more).
 */
export function buildActionRows(node: InstalledNode, canWrite: boolean): ActionRow[] {
  const rows: ActionRow[] = [];
  for (const action of node.actions) {
    let row = rows.find((candidate) => candidate.op === action.op);
    if (!row) {
      row = { op: action.op, buttons: [], reasons: [] };
      rows.push(row);
    }
    for (const scope of action.scopes) {
      if (row.buttons.some((button) => button.scope === scope)) continue;
      const reason = !action.available ? action.reason : canWrite ? '' : LOCAL_ONLY_REASON;
      row.buttons.push({
        op: action.op,
        scope,
        disabled: !action.available || !canWrite,
        reason,
      });
    }
  }
  for (const row of rows) {
    for (const button of row.buttons) {
      if (!button.reason) continue;
      const group = row.reasons.find((entry) => entry.reason === button.reason);
      if (group) group.scopes.push(button.scope);
      else row.reasons.push({ reason: button.reason, scopes: [button.scope] });
    }
  }
  return rows;
}

/** MCP node ids, in graph order. */
export const mcpNodeIds = (graph: InstalledGraph): string[] =>
  graph.nodes.filter((node) => node.type === 'mcp').map((node) => node.id);

/** Statuses that make an MCP server a problem once checked. */
const PROBLEM_STATUS: Record<string, 'bad' | 'warn'> = { failed: 'bad', timeout: 'warn' };

export const isHealthProblem = (health: InstalledHealth | undefined): boolean =>
  health !== undefined && health.status in PROBLEM_STATUS;

/** One problem card per MCP server whose last check failed or timed out. */
export function collectHealthProblems(
  graph: InstalledGraph,
  health: Readonly<Record<string, InstalledHealth>>
): ProblemItem[] {
  const items: ProblemItem[] = [];
  for (const node of graph.nodes) {
    if (node.type !== 'mcp') continue;
    const result = health[node.id];
    if (!result || !isHealthProblem(result)) continue;
    const params: Record<string, string> = { status: result.status };
    if (result.errorCode) params.error_code = result.errorCode;
    const flag = { level: PROBLEM_STATUS[result.status], code: 'mcp_health', params };
    items.push({
      key: `mcp_health:${node.id}`,
      level: flag.level,
      code: flag.code,
      flag,
      nodeId: node.id,
      title: node.name,
      count: 1,
      nodeIds: [node.id],
    });
  }
  return items;
}

export type DiffLineKind = 'add' | 'del' | 'hunk' | 'meta' | 'ctx';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

/** Splits a unified diff into lines tagged for colouring; the text itself is untouched. */
export function parseDiff(diff: string): DiffLine[] {
  if (!diff) return [];
  const lines = diff.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  return lines.map((text) => {
    if (text.startsWith('+++') || text.startsWith('---')) return { kind: 'meta', text };
    if (text.startsWith('@@')) return { kind: 'hunk', text };
    if (text.startsWith('+')) return { kind: 'add', text };
    if (text.startsWith('-')) return { kind: 'del', text };
    return { kind: 'ctx', text };
  });
}

/** argv as one readable line: arguments with spaces or quotes are double-quoted. */
export function formatCommand(argv: readonly string[]): string {
  return argv.map((arg) => (/[\s"]/.test(arg) || arg === '' ? JSON.stringify(arg) : arg)).join(' ');
}
