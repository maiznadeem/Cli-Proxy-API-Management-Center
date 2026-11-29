/**
 * Claude quota body.
 *
 * One line, three zones: account facts (plan, usage credits, cloud session
 * credit) on the left, the capacity columns in the middle, and the week split
 * by surface on the right. Billing notices take their own full-width line above.
 */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ClaudeDollarBucket, ClaudeQuotaState, ClaudeQuotaWindow } from '@/types';
import { buildResetDisplay } from '@/utils/quota';
import { useNow } from '@/hooks/useNow';
import { planValueClassForTier, resolveClaudeCardTier } from '../../cardTier';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import { collectQuotaRowInstants, pickUrgentRowId } from '../../resetSchedule';
import type { QuotaBodyProps } from '../../types';
import styles from './ClaudeCredits.module.scss';
import { ClaudeUsageDetails } from './ClaudeUsageDetails';
import { ClaudeWeekBreakdown } from './ClaudeWeekBreakdown';
import { formatResetDate, formatUsd } from './format';

export const CLAUDE_USAGE_SETTINGS_URL = 'https://claude.ai/settings/usage';
export const CLAUDE_BILLING_URL = 'https://claude.ai/settings/billing';

const PRIMARY_WINDOW_IDS = new Set(['five-hour', 'seven-day', 'seven-day-fable']);

export function ClaudeQuotaBody({
  quota,
  classes,
  expanded = true,
  planItems,
  afterPlan,
}: QuotaBodyProps<ClaudeQuotaState>) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const soonestRowId = useMemo(
    () => pickUrgentRowId(collectQuotaRowInstants('claude', quota), now),
    [quota, now]
  );
  const windows = quota.windows ?? [];
  const credits = quota.credits ?? null;
  const allowances = quota.allowances ?? [];
  const language = i18n.resolvedLanguage;
  const planType = quota.planType ?? null;
  const billing = quota.billing ?? null;
  const billingAccess = billing?.access ?? 'active';
  const locked = windows.some((window) => window.locked === true);
  const breakdown = locked ? null : (quota.breakdown ?? null);
  const billingNoticeKey =
    billingAccess === 'inactive'
      ? 'claude_quota.billing_inactive_notice'
      : billingAccess === 'ending'
        ? 'claude_quota.billing_ending_notice'
        : locked
          ? 'claude_quota.billing_locked_notice'
          : 'claude_quota.billing_warning_notice';
  const showCredits = Boolean(credits && credits.status !== 'unknown');
  const showDetails = Boolean(quota.extraUsage || quota.dollarWindows?.length || quota.stale);
  const hasFacts =
    Boolean(planType) ||
    Boolean(planItems) ||
    Boolean(afterPlan) ||
    showCredits ||
    allowances.some((bucket) => bucket.limitDollars !== null) ||
    showDetails;

  if (
    windows.length === 0 &&
    !credits &&
    !allowances.length &&
    !quota.extraUsage &&
    !quota.dollarWindows?.length &&
    // Hosts that show everything still list the account facts (plan, stale notice).
    (!expanded || !hasFacts)
  ) {
    return <div className={classes.quotaMessage}>{t('claude_quota.empty_windows')}</div>;
  }

  const renderMeter = (window: ClaudeQuotaWindow, index: number) => {
    const used = window.usedPercent;
    const clampedUsed = used === null ? null : Math.max(0, Math.min(100, used));
    const remaining = clampedUsed === null ? null : Math.max(0, Math.min(100, 100 - clampedUsed));
    const percentLabel =
      remaining === null
        ? '--'
        : t('quota_management.percent_left', { percent: Math.round(remaining) });
    const windowLabel = window.labelKey ? t(window.labelKey) : window.label;
    const resetDisplay = buildResetDisplay(
      window.resetLabel,
      window.resetAtMs,
      now,
      i18n.resolvedLanguage
    );
    const soon = window.id === soonestRowId;

    return (
      <div
        key={window.id}
        className={classes.quotaRow}
        data-quota-window={expanded ? undefined : window.id}
        title={soon ? t('quota_management.soonest_row_hint') : undefined}
      >
        <div className={classes.quotaRowHeader}>
          <span className={classes.quotaModel}>{windowLabel}</span>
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
  };

  if (!expanded) {
    const primary = windows.filter((window) => PRIMARY_WINDOW_IDS.has(window.id));
    const additional = windows.filter((window) => !PRIMARY_WINDOW_IDS.has(window.id));

    return (
      <div className={styles.ribbon}>
        {primary.length > 0 && (
          <div className={`${styles.ribbonMeters} ${styles.primaryMeters}`}>
            {primary.map(renderMeter)}
          </div>
        )}
        {additional.length > 0 && (
          <div className={styles.ribbonMeters}>{additional.map(renderMeter)}</div>
        )}
      </div>
    );
  }

  const billingPill = billingAccess !== 'active' && (
    <span className={`${styles.pill} ${styles.pillWarn}`}>
      <span className={styles.dot} aria-hidden="true" />
      {t(`claude_quota.billing_${billingAccess}`)}
    </span>
  );

  return (
    <>
      {billingAccess !== 'active' && (
        <div className={styles.notice} role="status">
          <span>{t(billingNoticeKey)}</span>
          <a
            className={styles.link}
            href={billing?.invoiceUrl ?? CLAUDE_BILLING_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t(
              billingAccess === 'past_due'
                ? 'claude_quota.billing_pay_invoice'
                : 'claude_quota.billing_manage'
            )}
          </a>
        </div>
      )}
      <div className={styles.layout}>
        {hasFacts && (
          <div className={styles.facts}>
            {(planType || planItems) && (
              <div className={classes.codexPlan}>
                {planType && (
                  <span className={classes.codexPlanItem} data-quota-plan="">
                    <span className={classes.codexPlanLabel}>{t('claude_quota.plan_label')}</span>
                    <span
                      className={planValueClassForTier(resolveClaudeCardTier(planType), classes)}
                    >
                      {t(`claude_quota.${planType}`)}
                    </span>
                  </span>
                )}
                {billingPill}
                {planItems}
              </div>
            )}
            {afterPlan}
            {credits && showCredits && (
              <div className={styles.credits}>
                <div className={styles.line}>
                  <span className={styles.label}>{t('claude_quota.credits_label')}</span>
                  <span
                    className={`${styles.pill} ${credits.status === 'enabled' ? styles.pillOn : ''}`}
                  >
                    <span className={styles.dot} aria-hidden="true" />
                    {t(`claude_quota.credits_${credits.status}`)}
                  </span>
                  {credits.limitCents !== null && (
                    <span className={styles.amount}>
                      {t('claude_quota.credits_spent', {
                        used: formatUsd((credits.usedCents ?? 0) / 100, language),
                        limit: formatUsd(credits.limitCents / 100, language),
                      })}
                    </span>
                  )}
                </div>
                {!credits.canToggle && (
                  <div className={styles.line}>
                    <a
                      className={styles.link}
                      href={CLAUDE_USAGE_SETTINGS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('claude_quota.credits_hint')}
                    </a>
                  </div>
                )}
              </div>
            )}
            {allowances.map((bucket: ClaudeDollarBucket) => {
              if (bucket.limitDollars === null) return null;
              const used = formatUsd(
                Math.max(bucket.limitDollars - (bucket.usedDollars ?? 0), 0),
                language
              );
              const limit = formatUsd(bucket.limitDollars, language);
              return (
                <div key={bucket.id} className={styles.credits}>
                  <div className={styles.line}>
                    <span className={styles.label}>{t(bucket.labelKey)}</span>
                    <span className={styles.amount}>
                      {bucket.resetAtMs !== null
                        ? t('claude_quota.allowance_amount', {
                            used,
                            limit,
                            date: formatResetDate(bucket.resetAtMs, language),
                          })
                        : t('claude_quota.allowance_amount_no_reset', { used, limit })}
                    </span>
                    {bucket.lockedReason && (
                      <span className={styles.hint}>
                        {t('claude_quota.allowance_locked', { reason: bucket.lockedReason })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {showDetails && (
              <ClaudeUsageDetails
                quota={{
                  ...quota,
                  windows: [],
                  planType: null,
                  extraUsage: showCredits ? null : quota.extraUsage,
                  dollarWindows: quota.dollarWindows?.filter(
                    (balance) =>
                      balance.key !== 'iguana_necktie' ||
                      !allowances.some((bucket) => bucket.limitDollars !== null)
                  ),
                }}
                classes={classes}
              />
            )}
          </div>
        )}
        {windows.length > 0 && <div className={styles.meters}>{windows.map(renderMeter)}</div>}
        {breakdown && <ClaudeWeekBreakdown breakdown={breakdown} classes={classes} />}
      </div>
    </>
  );
}
