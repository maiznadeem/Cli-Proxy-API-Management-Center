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
import { useNow } from '@/hooks/useNow';
import { planValueClassForTier, resolveClaudeCardTier } from '../../cardTier';
import { collectQuotaRowInstants, pickUrgentRowId } from '../../resetSchedule';
import type { QuotaBodyProps } from '../../types';
import styles from './ClaudeCredits.module.scss';
import { ClaudeUsageDetails } from './ClaudeUsageDetails';
import { ClaudeWeekBreakdown } from './ClaudeWeekBreakdown';
import { CLAUDE_SESSION_WINDOW_ID, ClaudeWindowMeter } from './ClaudeWindowMeter';
import { formatResetDate, formatUsd } from './format';

export const CLAUDE_USAGE_SETTINGS_URL = 'https://claude.ai/settings/usage';
export const CLAUDE_BILLING_URL = 'https://claude.ai/settings/billing';

const PRIMARY_WINDOW_IDS = new Set(['seven-day', 'seven-day-fable']);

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
    () =>
      pickUrgentRowId(
        collectQuotaRowInstants('claude', quota).filter(
          ({ rowId }) => expanded || rowId !== CLAUDE_SESSION_WINDOW_ID
        ),
        now
      ),
    [quota, now, expanded]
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

  const renderMeter = (window: ClaudeQuotaWindow, index: number) => (
    <ClaudeWindowMeter
      key={window.id}
      window={window}
      classes={classes}
      now={now}
      soon={window.id === soonestRowId}
      index={index}
    />
  );

  if (!expanded) {
    const primary = windows.filter((window) => PRIMARY_WINDOW_IDS.has(window.id));
    const additional = windows.filter(
      ({ id }) => id !== CLAUDE_SESSION_WINDOW_ID && !PRIMARY_WINDOW_IDS.has(id)
    );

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
