import type { Translate } from './labels';

export type ExtraColumn =
  | { key: string; header: string; fact: string }
  | { key: 'contents'; header: string }
  | { key: 'health'; header: string };

export const extraColumns = (type: string, t: Translate): ExtraColumn[] => {
  switch (type) {
    case 'plugin':
      return [
        { key: 'version', header: t('installed.columns.version'), fact: 'version' },
        { key: 'contents', header: t('installed.columns.contents') },
      ];
    case 'mcp':
      return [
        { key: 'transport', header: t('installed.columns.transport'), fact: 'transport' },
        { key: 'target', header: t('installed.columns.target'), fact: 'target' },
        { key: 'health', header: t('installed.columns.health') },
      ];
    case 'hook':
      return [
        { key: 'event', header: t('installed.columns.event'), fact: 'event' },
        { key: 'matcher', header: t('installed.columns.matcher'), fact: 'matcher' },
      ];
    case 'agent':
      return [{ key: 'model', header: t('installed.columns.model'), fact: 'model' }];
    case 'skill':
      return [{ key: 'context', header: t('installed.columns.context'), fact: 'context_tokens' }];
    default:
      return [];
  }
};
