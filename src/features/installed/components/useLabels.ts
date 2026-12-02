import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { codeLabel, typePluralLabel, type FormatContext, type Translate } from '../model/labels';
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
    };
  }, [t, locale]);
}
