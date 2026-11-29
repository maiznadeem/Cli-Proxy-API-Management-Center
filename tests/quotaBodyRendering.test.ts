/**
 * Provider bodies rendered end-to-end.
 *
 * Bodies receive their class map as a prop and import no stylesheet, so unlike
 * QuotaCard they can be rendered directly here — which is the only place the
 * "absolute plus countdown" pairing is checked as actual markup rather than as
 * a formatter's return value.
 */

import { beforeAll, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { CodexQuotaBody } from '@/features/quota/providers/codex/CodexQuotaBody';
import { ClaudeQuotaBody } from '@/features/quota/providers/claude/ClaudeQuotaBody';
import { ClaudeDetails } from '@/features/quota/providers/claude/ClaudeDetails';
import { KimiQuotaBody } from '@/features/quota/providers/kimi/KimiQuotaBody';
import { AntigravityQuotaBody } from '@/features/quota/providers/antigravity/AntigravityQuotaBody';
import { PluginQuotaBody } from '@/features/quota/providers/plugin/PluginQuotaBody';
import { QUOTA_CLASS_KEYS, bindQuotaClasses } from '@/features/quota/types';
import { formatInstantShort } from '@/utils/quota';
import { DAY_MS, HOUR_MS } from '@/utils/time/durations';
import type {
  AntigravityQuotaState,
  ClaudeQuotaState,
  CodexQuotaState,
  KimiQuotaState,
  PluginQuotaState,
} from '@/types';

const classes = bindQuotaClasses(
  Object.fromEntries(QUOTA_CLASS_KEYS.map((key) => [key, key])),
  'test-host'
);

/**
 * useNow() freezes to module-load time under renderToStaticMarkup (it reads
 * getServerSnapshot), so instants are placed relative to the real clock.
 */
const now = Date.now();

// The i18n fallback is zh-CN; pin English so the countdown assertions read.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});

describe('collapsed bodies', () => {
  test('Claude identifies weekly and Fable slots when the five-hour meter is absent', () => {
    const windows = [
      { id: 'seven-day', label: 'Weekly limit', usedPercent: 100, resetLabel: '' },
      { id: 'seven-day-fable', label: 'Weekly Fable limit', usedPercent: 20, resetLabel: '' },
      { id: 'seven-day-sonnet', label: 'Weekly Sonnet limit', usedPercent: 50, resetLabel: '' },
    ];
    const markup = renderToStaticMarkup(
      createElement(ClaudeQuotaBody, {
        quota: { status: 'success', windows },
        classes,
        expanded: false,
      })
    );
    expect(markup).toContain('data-quota-window="seven-day"');
    expect(markup).toContain('data-quota-window="seven-day-fable"');
    expect(markup).toContain('data-quota-window="seven-day-sonnet"');
    expect(markup).not.toContain('data-quota-window="five-hour"');
  });

  test('Claude shows the five-hour meter below the expanded surface breakdown', () => {
    const quota: ClaudeQuotaState = {
      status: 'success',
      windows: [
        {
          id: 'five-hour',
          label: '5-hour limit',
          usedPercent: 15,
          resetLabel: '',
          resetAtMs: now + HOUR_MS / 2,
        },
        { id: 'seven-day', label: 'Weekly limit', usedPercent: 20, resetLabel: '' },
        { id: 'seven-day-fable', label: 'Weekly Fable limit', usedPercent: 50, resetLabel: '' },
      ],
      breakdown: {
        rows: [{ key: 'cowork', label: 'Cowork', percent: 100 }],
        usedPercent: 20,
        asOfMs: null,
      },
    };
    const collapsed = renderToStaticMarkup(
      createElement(ClaudeQuotaBody, {
        quota,
        classes,
        expanded: false,
      })
    );
    const drawer = renderToStaticMarkup(
      createElement(ClaudeDetails, {
        quota,
        file: { name: 'claude.json' },
        classes,
        extras: { grants: [], grantMessage: '' },
      })
    );
    const sessionMeter = 'data-quota-window="five-hour"';
    expect(collapsed).toContain('data-quota-window="seven-day"');
    expect(collapsed).toContain('data-quota-window="seven-day-fable"');
    expect(collapsed).not.toContain(sessionMeter);
    expect(drawer).toContain('role="img" aria-label="This week by surface: Cowork 100%"');
    expect(drawer.indexOf('role="img" aria-label="This week by surface:')).toBeLessThan(
      drawer.indexOf(sessionMeter)
    );
    expect(drawer).toContain('85% left');
    expect(drawer).toContain('quotaResetRelativeSoon');

    const fullBody = renderToStaticMarkup(createElement(ClaudeQuotaBody, { quota, classes }));
    expect(fullBody).toContain(sessionMeter);
  });

  test('Claude keeps the meters and the billing pill, drops plan, credits and breakdown', () => {
    const quota: ClaudeQuotaState = {
      status: 'success',
      planType: 'max',
      billing: { access: 'past_due', status: 'past_due', invoiceUrl: null },
      windows: [
        {
          id: 'seven-day',
          label: '7-day limit',
          usedPercent: 40,
          resetLabel: '08-02 18:00',
          resetAtMs: now + 2 * DAY_MS,
          periodHours: 24 * 7,
        },
      ],
      breakdown: {
        asOfMs: null,
        usedPercent: 40,
        rows: [{ key: 'claude_code', label: 'Claude Code', percent: 100 }],
      },
    };
    const collapsed = renderToStaticMarkup(
      createElement(ClaudeQuotaBody, { quota, classes, expanded: false })
    );
    const expanded = renderToStaticMarkup(createElement(ClaudeQuotaBody, { quota, classes }));
    expect(collapsed).toContain('class="quotaRow"');
    expect(collapsed).not.toContain('Past due');
    expect(collapsed).not.toContain('class="codexPlan"');
    expect(collapsed).not.toContain('This week by surface');
    expect(collapsed).not.toContain('Pay the invoice');
    expect(expanded).toContain('class="codexPlan"');
    expect(expanded).toContain('This week by surface');
    expect(expanded).toContain('Pay the invoice');
  });

  test('Codex keeps the meters and drops plan chips and reset credits', () => {
    const quota: CodexQuotaState = {
      status: 'success',
      planType: 'pro',
      windows: [
        {
          id: 'primary',
          label: '5-hour limit',
          usedPercent: 38,
          resetLabel: '08-02 18:00',
          resetAtMs: now + 3 * HOUR_MS,
          periodHours: 5,
        },
      ],
      rateLimitResetCredits: [
        {
          id: 'credit-1',
          status: 'available',
          grantedAt: new Date(now - DAY_MS).toISOString(),
          expiresAt: new Date(now + 11 * DAY_MS).toISOString(),
        },
      ],
      rateLimitResetCreditsAvailableCount: 1,
    };
    const collapsed = renderToStaticMarkup(
      createElement(CodexQuotaBody, { quota, classes, expanded: false })
    );
    expect(collapsed).toContain('class="quotaRow"');
    expect(collapsed).not.toContain('class="codexPlan"');
    expect(collapsed).not.toContain('class="codexResetCredits"');
  });
});

describe('CodexQuotaBody', () => {
  const quota: CodexQuotaState = {
    status: 'success',
    planType: 'pro',
    windows: [
      {
        id: 'primary',
        label: '5-hour limit',
        usedPercent: 38,
        resetLabel: '08-02 18:00',
        resetAtMs: now + 3 * HOUR_MS,
        periodHours: 5,
      },
    ],
    rateLimitResetCredits: [
      {
        id: 'credit-1',
        status: 'available',
        grantedAt: new Date(now - DAY_MS).toISOString(),
        expiresAt: new Date(now + 11 * DAY_MS).toISOString(),
      },
    ],
    rateLimitResetCreditsAvailableCount: 1,
  };

  test.each(['en', 'zh-CN', 'zh-TW', 'ru'])(
    'renders Business Premium as a plain plan in %s',
    async (language) => {
      await i18n.changeLanguage(language);
      try {
        for (const planType of ['self_serve_business_prolite', '  SELF_SERVE_BUSINESS_PROLITE  ']) {
          const markup = renderToStaticMarkup(
            createElement(CodexQuotaBody, { quota: { ...quota, planType }, classes })
          );
          expect(markup).toContain('<span class="codexPlanValue">Business Premium</span>');
          expect(markup).not.toContain('self_serve_business_prolite');
        }
      } finally {
        await i18n.changeLanguage('en');
      }
    }
  );

  test.each([
    ['promax', 'Pro 500', 'elitePlanValue'],
    ['pro', 'Pro 200', 'premiumPlanValue'],
    ['prolite', 'Pro 100', 'premiumPlanValue'],
    ['team', 'Team', 'codexPlanValue'],
    ['self_serve_business_usage_based', 'self_serve_business_usage_based', 'codexPlanValue'],
  ])('preserves the label and badge for %s', (planType, label, className) => {
    const markup = renderToStaticMarkup(
      createElement(CodexQuotaBody, { quota: { ...quota, planType }, classes })
    );
    expect(markup).toContain(`<span class="${className}">${label}</span>`);
  });

  test.each([
    ['en', 'Credit balance', 'Unlimited'],
    ['zh-CN', 'Credit 余额', '无限额'],
    ['zh-TW', 'Credit 餘額', '無限額'],
    ['ru', 'Остаток кредитов', 'Без ограничений'],
  ])(
    'renders account credits independently of manual resets in %s',
    async (language, label, unlimited) => {
      await i18n.changeLanguage(language);
      try {
        const balance = renderToStaticMarkup(
          createElement(CodexQuotaBody, { quota: { ...quota, creditBalance: '0' }, classes })
        );
        expect(balance).toContain(label);
        expect(balance).toContain('<span class="codexPlanValue">0</span>');
        const infinite = renderToStaticMarkup(
          createElement(CodexQuotaBody, {
            quota: { ...quota, creditBalance: null, creditsUnlimited: true },
            classes,
          })
        );
        expect(infinite).toContain(label);
        expect(infinite).toContain(unlimited);
        const absent = renderToStaticMarkup(createElement(CodexQuotaBody, { quota, classes }));
        expect(absent).not.toContain(label);
      } finally {
        await i18n.changeLanguage('en');
      }
    }
  );

  test('renders a window reset as absolute plus countdown', () => {
    const markup = renderToStaticMarkup(createElement(CodexQuotaBody, { quota, classes }));

    expect(markup).toContain('08-02 18:00');
    expect(markup).toContain('quotaResetRelative');
    expect(markup).toMatch(/3 hours/);
  });

  test('renders reset-credit expiry in local time with a countdown', () => {
    const markup = renderToStaticMarkup(createElement(CodexQuotaBody, { quota, classes }));

    expect(markup).toContain(formatInstantShort(now + 11 * DAY_MS));
    expect(markup).toMatch(/11 days/);
  });

  test('highlights a credit expiring within the final hour', () => {
    const creditFirst: CodexQuotaState = {
      ...quota,
      windows: [{ ...quota.windows[0], resetAtMs: now + 5 * DAY_MS }],
      rateLimitResetCredits: [
        {
          id: 'credit-1',
          status: 'available',
          grantedAt: new Date(now - DAY_MS).toISOString(),
          expiresAt: new Date(now + 30 * 60_000).toISOString(),
        },
      ],
    };
    const markup = renderToStaticMarkup(
      createElement(CodexQuotaBody, { quota: creditFirst, classes })
    );

    expect(markup).toContain('codexResetCreditRowSoon');
    expect(markup).not.toContain('quotaRowSoon');
  });

  test('does not emphasize a reset countdown more than one hour away', () => {
    const markup = renderToStaticMarkup(createElement(CodexQuotaBody, { quota, classes }));

    expect(markup).not.toContain('quotaRowSoon');
    expect(markup).not.toContain('quotaResetRelativeSoon');
    expect(markup).not.toContain('codexResetCreditRowSoon');
  });

  test('emphasizes a reset countdown within the final hour', () => {
    const urgent: CodexQuotaState = {
      ...quota,
      windows: [{ ...quota.windows[0], resetAtMs: now + 30 * 60_000 }],
    };
    const markup = renderToStaticMarkup(createElement(CodexQuotaBody, { quota: urgent, classes }));

    expect(markup).toContain('quotaResetRelativeSoon');
  });

  test('highlights nothing once every instant is in the past', () => {
    const stale: CodexQuotaState = {
      ...quota,
      windows: [{ ...quota.windows[0], resetAtMs: now - HOUR_MS }],
      rateLimitResetCredits: [],
      rateLimitResetCreditsAvailableCount: null,
    };
    const markup = renderToStaticMarkup(createElement(CodexQuotaBody, { quota: stale, classes }));

    expect(markup).not.toContain('Soon');
  });

  test('keeps the baked label alone when the store entry predates resetAtMs', () => {
    const stale: CodexQuotaState = {
      ...quota,
      windows: [{ ...quota.windows[0], resetAtMs: undefined, periodHours: undefined }],
      rateLimitResetCredits: [],
      rateLimitResetCreditsAvailableCount: null,
    };
    const markup = renderToStaticMarkup(createElement(CodexQuotaBody, { quota: stale, classes }));

    expect(markup).toContain('08-02 18:00');
    expect(markup).not.toContain('quotaResetRelative');
  });
});

describe('KimiQuotaBody', () => {
  test('renders the concrete reset time alongside its countdown', () => {
    const resetAtMs = now + 3 * HOUR_MS;
    const quota: KimiQuotaState = {
      status: 'success',
      rows: [
        {
          id: 'summary',
          label: 'Weekly limit',
          used: 34,
          limit: 100,
          resetHint: '3h',
          resetAtMs,
          periodHours: 168,
        },
      ],
    };
    const markup = renderToStaticMarkup(createElement(KimiQuotaBody, { quota, classes }));

    expect(markup).toContain(formatInstantShort(resetAtMs));
    expect(markup).toContain('quotaResetRelative');
    expect(markup).toMatch(/3 hours/);
    expect(markup).not.toContain('resets in 3h');
  });
});

describe('ClaudeQuotaBody', () => {
  test('pairs each window reset with a countdown', () => {
    const quota: ClaudeQuotaState = {
      status: 'success',
      windows: [
        {
          id: 'five_hour',
          label: '5-hour',
          usedPercent: 12,
          resetLabel: '08-02 17:00',
          resetAtMs: now + 2 * HOUR_MS,
          periodHours: 5,
        },
        {
          id: 'seven_day',
          label: '7-day',
          usedPercent: 60,
          resetLabel: '08-06 04:00',
          resetAtMs: now + 4 * DAY_MS,
          periodHours: 168,
        },
      ],
    };
    const markup = renderToStaticMarkup(createElement(ClaudeQuotaBody, { quota, classes }));

    expect(markup).toContain('08-02 17:00');
    expect(markup).toContain('08-06 04:00');
    expect(markup).toMatch(/2 hours/);
    expect(markup).toMatch(/4 days/);
  });
});

describe('quota group notes', () => {
  const bucket = { id: 'b1', label: 'Daily', remainingFraction: 0.6 };

  test('Antigravity puts "models in this group" behind an InfoTip after the group title', () => {
    const quota: AntigravityQuotaState = {
      status: 'success',
      groups: [
        {
          id: 'g1',
          label: 'Custom group',
          description: 'Models within this group: model-a, model-b',
          buckets: [bucket],
        },
        { id: 'g2', label: 'Bare group', buckets: [{ ...bucket, id: 'b2' }] },
      ],
    };
    const markup = renderToStaticMarkup(createElement(AntigravityQuotaBody, { quota, classes }));
    const note = i18n.t('antigravity_quota.group_models_description', {
      models: 'model-a, model-b',
    });
    // Title, then the InfoTip as its sibling; no visible description line under the title.
    expect(markup).toContain(
      '<span class="antigravityQuotaGroupTitle">Custom group</span><button type="button" data-info-tip=""'
    );
    expect(markup).toContain(
      `aria-label="${i18n.t('common.more_info_about', { label: 'Custom group' })}"`
    );
    expect(markup).toContain(`hidden="">${note}</span>`);
    expect(markup).not.toContain('antigravityQuotaGroupDescription');
    // A group without a description gets no icon.
    expect(markup.match(/data-info-tip=""/g)).toHaveLength(1);
  });

  test('plugin groups carry their description the same way', () => {
    const quota: PluginQuotaState = {
      status: 'success',
      summary: [],
      groups: [
        { id: 'g1', label: 'Credits', description: 'Shared by every model', buckets: [bucket] },
      ],
    };
    const markup = renderToStaticMarkup(createElement(PluginQuotaBody, { quota, classes }));
    expect(markup).toContain(
      '<span class="antigravityQuotaGroupTitle">Credits</span><button type="button" data-info-tip=""'
    );
    expect(markup).toContain('hidden="">Shared by every model</span>');
    expect(markup).not.toContain('antigravityQuotaGroupDescription');
  });
});
