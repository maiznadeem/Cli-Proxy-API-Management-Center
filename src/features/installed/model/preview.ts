/**
 * Words for the preview flow (summary line, restart line, error line) and the 409 decision.
 * Pure: takes the `Labels` translator, touches no React state.
 */

import type {
  InstalledActionError,
  InstalledActionPlan,
  InstalledApplyResult,
  InstalledNode,
} from '@/types/installed';
import type { Labels } from '../components/useLabels';
import { KNOWN_CODES } from './labels';

export interface ActionRequest {
  node: InstalledNode;
  op: string;
  scope: string;
}

export type PreviewPhase =
  | { kind: 'loading' }
  | { kind: 'ready'; plan: InstalledActionPlan }
  | { kind: 'applying'; plan: InstalledActionPlan }
  | { kind: 'stale' }
  | { kind: 'error'; error: InstalledActionError }
  | { kind: 'failed'; plan: InstalledActionPlan; result: InstalledApplyResult };

const KNOWN_OPS = KNOWN_CODES.op as readonly string[];

/** "Turn off superpowers in T3 Code." in the active language; unknown ops still read sensibly. */
export function actionSummary(labels: Labels, request: ActionRequest): string {
  const values = {
    name: request.node.name,
    where: labels.actionScope(request.scope),
    op: labels.op(request.op),
  };
  return KNOWN_OPS.includes(request.op)
    ? labels.t(`installed.preview.summary.${request.op}`, values)
    : labels.t('installed.preview.summary.other', values);
}

/**
 * A rejected apply: `changed_since_preview` (409) means nothing was written and the plan is stale,
 * so the modal offers a fresh preview; anything else is shown as an error.
 */
export const phaseAfterApplyError = (error: InstalledActionError): PreviewPhase =>
  error.code === 'changed_since_preview' ? { kind: 'stale' } : { kind: 'error', error };

/** Translated error line for a failed preview, apply or restore. */
export function describeActionError(labels: Labels, error: InstalledActionError): string {
  if (!error.code) {
    return labels.t('installed.action_failed', { message: error.message || labels.unavailable });
  }
  const text = labels.actionError(error.code);
  return error.reason ? `${text} · ${labels.actionReason(error.reason)}` : text;
}

/** Restart line, or the explicit "no restart" line (never silent). */
export function restartText(labels: Labels, restart: readonly string[]): string {
  return restart.length > 0
    ? labels.t('installed.preview.restart', { apps: restart.map(labels.app).join(', ') })
    : labels.t('installed.preview.restart_none');
}
