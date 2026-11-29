/**
 * Claude details drawer: the explanatory layer behind a ribbon.
 *
 * Sections, left to right: the account (plan, credits, allowances, the file),
 * billing when it is in the way, free reset grants, and the week by surface
 * with the five-hour meter when the provider reports it.
 */

import { useTranslation } from 'react-i18next';
import type { AnthropicResetGrant } from '@/services/api/claudeResetGrants';
import type { ClaudeQuotaState } from '@/types';
import { buildResetDisplay, formatQuotaResetTime, resolveResetMs } from '@/utils/quota';
import { useNow } from '@/hooks/useNow';
import {
  FactLink,
  FactNotice,
  FactPill,
  FactRow,
  FactSection,
  FactSheet,
} from '../../components/FactSheet';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import type { QuotaDetailsProps } from '../types';
import { collectQuotaRowInstants, pickUrgentRowId } from '../../resetSchedule';
import { ClaudeResetGrantDetails } from './ClaudeResetGrantDetails';
import { ClaudeWeekBreakdown } from './ClaudeWeekBreakdown';
import { CLAUDE_SESSION_WINDOW_ID, ClaudeWindowMeter } from './ClaudeWindowMeter';
import { resolveQuotaRenewal } from '../../renewal';
import { CLAUDE_BILLING_URL, CLAUDE_USAGE_SETTINGS_URL } from './ClaudeQuotaBody';
import { planValueClassForTier, resolveClaudeCardTier } from '../../cardTier';
import {
  claudeExtraUsageNotes,
  claudeExtraUsageStatusKey,
  formatResetDate,
  formatUsd,
} from './format';
import styles from './ClaudeCredits.module.scss';

export interface ClaudeDetailsExtras {
  grants: readonly AnthropicResetGrant[];
  /** A grant read or claim message, already a `claude_reset.*` key suffix. */
  grantMessage: string;
}

export function ClaudeDetails({
  quota,
  file,
  classes,
  extras,
}: QuotaDetailsProps<ClaudeQuotaState, ClaudeDetailsExtras>) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const language = i18n.resolvedLanguage;
  const renewal = resolveQuotaRenewal('claude', quota, now);
  const renewalDisplay = renewal ? buildResetDisplay(null, renewal.atMs, now, language) : null;
  const billing = quota.billing ?? null;
  const billingAccess = billing?.access ?? 'active';
  const locked = (quota.windows ?? []).some((window) => window.locked === true);
  const hasGrants = extras.grants.some((grant) => grant.resetsLeft > 0);
  const weekUsed =
    (quota.windows ?? []).find((window) => window.id === 'seven-day')?.usedPercent ?? null;
  const sessionWindow = quota.windows?.find(({ id }) => id === CLAUDE_SESSION_WINDOW_ID);
  const credits = quota.credits ?? null;
  const creditsKnown = credits !== null && credits.status !== 'unknown';
  const unavailable = <FactPill>{t('quota_management.unavailable')}</FactPill>;
  const allowances = quota.allowances ?? [];
  const extraUsage = quota.extraUsage ?? null;
  const extraUsageStatusKey = claudeExtraUsageStatusKey(extraUsage);
  const extraUsageOff = extraUsageStatusKey === 'claude_quota.extra_usage_disabled';
  const extraUsageNotes = claudeExtraUsageNotes(extraUsage, t);
  const planTier = resolveClaudeCardTier(quota.planType ?? null);
  const dollarWindows = (quota.dollarWindows ?? []).filter(
    (balance) =>
      balance.key !== 'iguana_necktie' || !allowances.some((bucket) => bucket.limitDollars !== null)
  );
  const observedMs = resolveResetMs([quota.observedAt ?? null]);
  // Server and browser clocks drift; a snapshot stamped at or ahead of now reads "just now".
  const observed =
    observedMs === null
      ? null
      : observedMs >= now - 30_000
        ? { absolute: formatQuotaResetTime(quota.observedAt ?? undefined), relative: null }
        : buildResetDisplay(null, observedMs, now, language);
  const billingNoticeKey =
    billingAccess === 'inactive'
      ? 'claude_quota.billing_inactive_notice'
      : billingAccess === 'ending'
        ? 'claude_quota.billing_ending_notice'
        : locked
          ? 'claude_quota.billing_locked_notice'
          : 'claude_quota.billing_warning_notice';
  const money = (value: number | null, currency = 'USD', divisor = 1) =>
    value === null
      ? '--'
      : new Intl.NumberFormat(language, { style: 'currency', currency }).format(value / divisor);

  return (
    <FactSheet>
      <FactSection title={t('quota_management.details_account')}>
        <FactRow label={t('claude_quota.plan_label')}>
          {quota.planType ? (
            <span
              className={
                planTier === 'standard' ? undefined : planValueClassForTier(planTier, classes)
              }
            >
              {t(`claude_quota.${quota.planType}`)}
            </span>
          ) : (
            unavailable
          )}
        </FactRow>
        {!creditsKnown && !extraUsage && (
          <FactRow label={t('claude_quota.credits_label')}>{unavailable}</FactRow>
        )}
        {credits && creditsKnown && (
          <FactRow
            label={t('claude_quota.credits_label')}
            hint={
              credits.canToggle ? undefined : (
                <FactLink href={CLAUDE_USAGE_SETTINGS_URL}>
                  {t('claude_quota.credits_hint')}
                </FactLink>
              )
            }
          >
            <FactPill tone={credits.status === 'enabled' ? 'on' : 'default'}>
              {t(`claude_quota.credits_${credits.status}`)}
            </FactPill>
            {credits.limitCents !== null && (
              <span>
                {t('claude_quota.credits_spent', {
                  used: formatUsd((credits.usedCents ?? 0) / 100, language),
                  limit: formatUsd(credits.limitCents / 100, language),
                })}
              </span>
            )}
          </FactRow>
        )}
        {allowances.map((bucket) => {
          if (bucket.limitDollars === null) return null;
          const used = formatUsd(
            Math.max(bucket.limitDollars - (bucket.usedDollars ?? 0), 0),
            language
          );
          const limit = formatUsd(bucket.limitDollars, language);
          return (
            <FactRow
              key={bucket.id}
              label={t(bucket.labelKey)}
              hint={
                bucket.lockedReason
                  ? t('claude_quota.allowance_locked', { reason: bucket.lockedReason })
                  : undefined
              }
            >
              {bucket.resetAtMs !== null
                ? t('claude_quota.allowance_amount', {
                    used,
                    limit,
                    date: formatResetDate(bucket.resetAtMs, language),
                  })
                : t('claude_quota.allowance_amount_no_reset', { used, limit })}
            </FactRow>
          );
        })}
        {extraUsage && !creditsKnown && (
          <FactRow
            label={t('claude_quota.extra_usage_label')}
            hint={extraUsageNotes.length > 0 ? extraUsageNotes.join('. ') : undefined}
          >
            <FactPill tone={extraUsageOff ? 'default' : extraUsage.isEnabled ? 'on' : 'default'}>
              {t(extraUsageStatusKey)}
            </FactPill>
            {extraUsage.utilization !== null && (
              <span>
                {t('claude_quota.usage_utilization', { percent: extraUsage.utilization })}
              </span>
            )}
            <span>
              {t('claude_quota.usage_spent_limit', {
                spent: money(extraUsage.usedCredits, extraUsage.currency ?? 'USD', 100),
                limit: money(extraUsage.monthlyLimit, extraUsage.currency ?? 'USD', 100),
              })}
            </span>
          </FactRow>
        )}
        {dollarWindows.map((balance) => {
          const resetDisplay = buildResetDisplay(
            formatQuotaResetTime(balance.resetsAt ?? undefined),
            resolveResetMs([balance.resetsAt]),
            now,
            language
          );
          return (
            <FactRow
              key={balance.key}
              label={balance.key}
              aside={
                resetDisplay ? (
                  <QuotaResetLabel display={resetDisplay} classes={classes} verb="resets" />
                ) : undefined
              }
            >
              {t('claude_quota.usage_spent_limit', {
                spent: money(balance.usedDollars),
                limit: money(balance.limitDollars),
              })}
            </FactRow>
          );
        })}
        <FactRow label={t('quota_management.details_credential')}>
          <span className={classes.quotaAmount}>{file.name}</span>
        </FactRow>
        <FactRow
          label={t('quota_management.details_checked')}
          tone={observed && quota.stale ? 'warn' : 'default'}
          hint={
            observed && quota.stale
              ? t('claude_quota.stale_snapshot', { time: observed.absolute })
              : undefined
          }
        >
          {observed ? (
            <span>{observed.relative ?? t('quota_management.just_now')}</span>
          ) : (
            unavailable
          )}
        </FactRow>
      </FactSection>

      <FactSection title={t('quota_management.details_billing')}>
        <FactRow label={t('claude_quota.billing_status_label')}>
          <FactPill tone={billingAccess === 'active' ? 'on' : 'warn'}>
            {t(`claude_quota.billing_${billingAccess}`)}
          </FactPill>
        </FactRow>
        <FactRow
          label={t(
            renewal?.ending
              ? 'quota_management.renewal_ends_label'
              : 'quota_management.renewal_label'
          )}
          hint={t(
            renewalDisplay
              ? 'quota_management.renewal_estimated_hint'
              : 'quota_management.renewal_unavailable_hint'
          )}
        >
          {renewalDisplay ? (
            <QuotaResetLabel display={renewalDisplay} classes={classes} />
          ) : (
            unavailable
          )}
        </FactRow>
        {billingAccess !== 'active' && (
          <FactNotice>
            {t(billingNoticeKey)}
            <FactLink href={billing?.invoiceUrl ?? CLAUDE_BILLING_URL}>
              {t(
                billingAccess === 'past_due'
                  ? 'claude_quota.billing_pay_invoice'
                  : 'claude_quota.billing_manage'
              )}
            </FactLink>
          </FactNotice>
        )}
      </FactSection>

      {hasGrants ? (
        <ClaudeResetGrantDetails grants={extras.grants} classes={classes} />
      ) : (
        <FactSection
          title={t('claude_reset.section_title')}
          count={0}
          note={locked ? t('claude_reset.locked') : t('claude_reset.empty')}
        >
          {extras.grantMessage && !locked && (
            <FactNotice tone="error">{t(`claude_reset.${extras.grantMessage}`)}</FactNotice>
          )}
        </FactSection>
      )}
      {hasGrants && extras.grantMessage && (
        <FactSection title={t('claude_reset.section_title')}>
          <FactNotice tone="error">{t(`claude_reset.${extras.grantMessage}`)}</FactNotice>
        </FactSection>
      )}

      <FactSection
        title={t('claude_quota.breakdown_title')}
        note={
          quota.breakdown
            ? undefined
            : weekUsed !== null && weekUsed < 1
              ? t('claude_quota.breakdown_empty')
              : t('claude_quota.breakdown_unavailable')
        }
      >
        {quota.breakdown && (
          <ClaudeWeekBreakdown breakdown={quota.breakdown} classes={classes} bare />
        )}
        {sessionWindow && (
          <div className={styles.sessionMeter}>
            <ClaudeWindowMeter
              window={sessionWindow}
              classes={classes}
              now={now}
              soon={
                pickUrgentRowId(collectQuotaRowInstants('claude', quota), now) === sessionWindow.id
              }
            />
          </div>
        )}
      </FactSection>
    </FactSheet>
  );
}
