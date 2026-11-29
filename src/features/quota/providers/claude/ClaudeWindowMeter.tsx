import { useTranslation } from 'react-i18next';
import type { ClaudeQuotaWindow } from '@/types';
import { buildResetDisplay } from '@/utils/quota';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import type { QuotaClassMap } from '../../types';

export const CLAUDE_SESSION_WINDOW_ID = 'five-hour';

interface ClaudeWindowMeterProps {
  window: ClaudeQuotaWindow;
  classes: QuotaClassMap;
  now: number;
  soon: boolean;
  index?: number;
}

export function ClaudeWindowMeter({ window, classes, now, soon, index }: ClaudeWindowMeterProps) {
  const { t, i18n } = useTranslation();
  const remaining =
    window.usedPercent === null ? null : Math.max(0, Math.min(100, 100 - window.usedPercent));
  const percentLabel =
    remaining === null
      ? '--'
      : t('quota_management.percent_left', { percent: Math.round(remaining) });
  const resetDisplay = buildResetDisplay(
    window.resetLabel,
    window.resetAtMs,
    now,
    i18n.resolvedLanguage
  );

  return (
    <div
      className={classes.quotaRow}
      data-quota-window={window.id}
      title={soon ? t('quota_management.soonest_row_hint') : undefined}
    >
      <div className={classes.quotaRowHeader}>
        <span className={classes.quotaModel}>
          {window.labelKey ? t(window.labelKey) : window.label}
        </span>
        <div className={classes.quotaMeta}>
          <span className={classes.quotaPercent}>{percentLabel}</span>
          {window.locked ? (
            <span className={classes.quotaReset}>{t('claude_quota.locked_reset')}</span>
          ) : resetDisplay ? (
            <QuotaResetLabel display={resetDisplay} classes={classes} soon={soon} verb="resets" />
          ) : (
            <span className={classes.quotaReset}>{t('quota_management.no_reset_pending')}</span>
          )}
        </div>
      </div>
      <QuotaMeter percent={remaining} classes={classes} index={index} />
    </div>
  );
}
