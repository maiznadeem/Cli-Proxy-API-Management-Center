import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  codeLabel,
  healthErrorLabel,
  typePluralLabel,
  type FormatContext,
  type Translate,
} from '../model/labels';
import type { InstalledLoadState } from '@/types/installed';

export interface Labels extends FormatContext {
  t: Translate;
  unavailable: string;
  none: string;
  type: (code: string) => string;
  typePlural: (code: string) => string;
  app: (code: string) => string;
  reason: (code: string) => string;
  loadState: (state: InstalledLoadState) => string;
  op: (code: string) => string;
  actionScope: (code: string) => string;
  actionReason: (code: string) => string;
  actionError: (code: string) => string;
  warning: (code: string) => string;
  health: (code: string) => string;
  healthError: (code: string) => string;
}

/** Translator plus the code-to-label helpers, memoised on the active language. */
export function useLabels(): Labels {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  return useMemo(() => {
    const translate: Translate = (key, options) => String(t(key, options));
    return {
      t: translate,
      locale,
      unavailable: translate('installed.unavailable'),
      none: translate('installed.none'),
      type: (code) => codeLabel(translate, 'type', code),
      typePlural: (code) => typePluralLabel(translate, code),
      app: (code) => codeLabel(translate, 'app', code),
      reason: (code) => codeLabel(translate, 'reason', code),
      loadState: (state) => translate(`installed.load_state.${state}`),
      op: (code) => codeLabel(translate, 'op', code),
      actionScope: (code) => codeLabel(translate, 'action_scope', code),
      actionReason: (code) => codeLabel(translate, 'action_reason', code),
      actionError: (code) => codeLabel(translate, 'action_error', code),
      warning: (code) => codeLabel(translate, 'warning', code),
      health: (code) => codeLabel(translate, 'health', code),
      healthError: (code) => healthErrorLabel(translate, code),
    };
  }, [t, locale]);
}
