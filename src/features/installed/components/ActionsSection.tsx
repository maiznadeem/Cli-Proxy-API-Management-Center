import { useId } from 'react';
import { Button } from '@/components/ui/Button';
import { IconRefreshCw } from '@/components/ui/icons';
import type { InstalledHealth, InstalledNode } from '@/types/installed';
import { buildActionRows, LOCAL_ONLY_REASON } from '../model/actions';
import { formatCount, formatInstalledDateTime } from '../model/labels';
import { HealthBadge } from './shared';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

/**
 * Every op the backend listed for this node, one button per scope. Blocked ops stay visible,
 * disabled, with the reason written out next to them (not only in a tooltip).
 */
export function ActionsSection({
  node,
  canWrite,
  labels,
  onAction,
}: {
  node: InstalledNode;
  canWrite: boolean;
  labels: Labels;
  onAction: (op: string, scope: string) => void;
}) {
  const { t } = labels;
  const rows = buildActionRows(node, canWrite);
  const baseId = useId();
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{t('installed.sections.actions')}</h3>
      {rows.length === 0 ? (
        <p className={styles.muted}>{t('installed.actions_none')}</p>
      ) : (
        <ul className={styles.actionRows}>
          {rows.map((row, index) => {
            const reasonId = (group: number) => `${baseId}-${index}-${group}`;
            const shared =
              row.reasons.length === 1 && row.reasons[0].scopes.length === row.buttons.length;
            const reasonText = (reason: string, scopes: string[]) =>
              shared
                ? labels.actionReason(reason)
                : t('installed.action_reason_for', {
                    scopes: scopes.map(labels.actionScope).join(', '),
                    reason: labels.actionReason(reason),
                  });
            return (
              <li key={row.op} className={styles.actionRow}>
                <span className={styles.actionOp}>{labels.op(row.op)}</span>
                <span className={styles.actionScopes}>
                  {row.buttons.map((button) => {
                    const group = row.reasons.findIndex((entry) => entry.reason === button.reason);
                    return (
                      <Button
                        key={button.scope}
                        variant={row.op === 'remove' ? 'danger' : 'secondary'}
                        size="sm"
                        disabled={button.disabled}
                        title={button.reason ? labels.actionReason(button.reason) : undefined}
                        aria-describedby={group >= 0 ? reasonId(group) : undefined}
                        onClick={() => onAction(button.op, button.scope)}
                      >
                        {labels.actionScope(button.scope)}
                      </Button>
                    );
                  })}
                </span>
                {row.reasons.map((entry, group) => (
                  <span key={entry.reason} id={reasonId(group)} className={styles.actionReason}>
                    {reasonText(entry.reason, entry.scopes)}
                  </span>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** MCP server status: last check result, when, how long, how many tools, and "Check now". */
export function HealthSection({
  health,
  canWrite,
  checking,
  labels,
  onCheck,
}: {
  health: InstalledHealth | undefined;
  canWrite: boolean;
  checking: boolean;
  labels: Labels;
  onCheck: () => void;
}) {
  const { t, locale } = labels;
  const reasonId = useId();
  const checkedAt = health ? formatInstalledDateTime(health.checkedAt, locale) : null;
  const meta: string[] = [];
  if (health) {
    meta.push(t('installed.health_meta.checked_at', { time: checkedAt ?? labels.unavailable }));
    if (health.ms !== null)
      meta.push(t('installed.health_meta.took', { ms: formatCount(health.ms, locale) }));
    if (health.tools !== null)
      meta.push(t('installed.health_meta.tools', { total: formatCount(health.tools, locale) }));
    if (health.errorCode) meta.push(labels.healthError(health.errorCode));
  }
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{t('installed.sections.status')}</h3>
      <div className={styles.healthRow}>
        <HealthBadge health={health} labels={labels} />
        <span className={styles.healthMeta} aria-live="polite">
          {checking ? t('installed.health_meta.checking') : meta.join(' · ')}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={onCheck}
          loading={checking}
          disabled={!canWrite}
          title={canWrite ? undefined : labels.actionReason(LOCAL_ONLY_REASON)}
          aria-describedby={canWrite ? undefined : reasonId}
        >
          <span className={styles.refreshLabel}>
            <IconRefreshCw size={13} aria-hidden="true" />
            {t('installed.health_check_now')}
          </span>
        </Button>
      </div>
      {!canWrite && (
        <p id={reasonId} className={styles.actionReason}>
          {labels.actionReason(LOCAL_ONLY_REASON)}
        </p>
      )}
    </section>
  );
}
