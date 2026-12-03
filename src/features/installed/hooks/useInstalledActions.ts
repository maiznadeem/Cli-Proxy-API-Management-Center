import { useCallback, useState } from 'react';
import { installedApi, readActionError } from '@/services/api/installed';
import { useNotificationStore } from '@/stores';
import type { InstalledApplyResult, InstalledBackup, InstalledHealth } from '@/types/installed';
import { formatCount, formatInstalledDateTime } from '../model/labels';
import {
  actionSummary,
  describeActionError,
  restartText,
  type ActionRequest,
} from '../model/preview';
import type { Labels } from '../components/useLabels';

/** Long enough to read the result and reach Undo. */
const UNDO_TOAST_MS = 12_000;
const NO_IDS: ReadonlySet<string> = new Set();

interface Options {
  labels: Labels;
  refresh: () => Promise<void> | void;
  mergeHealth: (health: Record<string, InstalledHealth>) => void;
}

/**
 * Write-side state for the Installed page: the open preview, toasts with Undo after apply,
 * restores (from the toast or the Backups view, the latter behind a confirm), and live MCP
 * health checks. Every change refreshes the inventory and bumps `backupsVersion`.
 */
export function useInstalledActions({ labels, refresh, mergeHealth }: Options) {
  const { t, locale } = labels;
  const showNotification = useNotificationStore((state) => state.showNotification);
  const showConfirmation = useNotificationStore((state) => state.showConfirmation);
  const [request, setRequest] = useState<ActionRequest | null>(null);
  const [checkingIds, setCheckingIds] = useState<ReadonlySet<string>>(NO_IDS);
  const [checkingAll, setCheckingAll] = useState(false);
  const [backupsVersion, setBackupsVersion] = useState(0);

  const afterChange = useCallback(() => {
    setBackupsVersion((value) => value + 1);
    void refresh();
  }, [refresh]);

  const restore = useCallback(
    async (id: string) => {
      try {
        const result = await installedApi.restore(id);
        showNotification(
          result.ok
            ? t('installed.restore_done', { total: formatCount(result.restored.length, locale) })
            : t('installed.restore_partial', {
                total: formatCount(result.restored.length, locale),
              }),
          result.ok ? 'success' : 'warning'
        );
      } catch (err) {
        showNotification(describeActionError(labels, readActionError(err)), 'error');
      } finally {
        afterChange();
      }
    },
    [afterChange, labels, locale, showNotification, t]
  );

  const onApplied = useCallback(
    (applied: ActionRequest, result: InstalledApplyResult) => {
      const summary = actionSummary(labels, applied);
      const message = result.ok
        ? `${t('installed.apply_done', { action: summary })}\n${restartText(labels, result.restart)}`
        : t('installed.apply_failed', { action: summary });
      showNotification(
        message,
        result.ok ? 'success' : 'error',
        UNDO_TOAST_MS,
        result.backupId
          ? { label: t('installed.undo'), onAction: () => void restore(result.backupId) }
          : undefined
      );
      afterChange();
    },
    [afterChange, labels, restore, showNotification, t]
  );

  const confirmRestore = useCallback(
    (backup: InstalledBackup) => {
      const when = formatInstalledDateTime(backup.createdAt, locale) ?? backup.id;
      const message = [t('installed.backups.confirm_body', { time: when })];
      if (backup.op === 'remove') message.push(t('installed.backups.confirm_remove_note'));
      showConfirmation({
        title: t('installed.backups.confirm_title'),
        message: message.join('\n\n'),
        confirmText: t('installed.backups.restore'),
        cancelText: t('installed.preview.cancel'),
        variant: 'primary',
        onConfirm: () => restore(backup.id),
      });
    },
    [locale, restore, showConfirmation, t]
  );

  /** `ids` empty means every MCP server (the backend's default); `all` lists them for spinners. */
  const checkHealth = useCallback(
    async (ids: string[], all: readonly string[] = []) => {
      const marking = ids.length > 0 ? ids : all;
      if (ids.length === 0) setCheckingAll(true);
      setCheckingIds((current) => new Set([...current, ...marking]));
      try {
        const health = await installedApi.health(ids);
        mergeHealth(health);
        if (ids.length === 0) {
          showNotification(
            t('installed.health_done', { total: formatCount(Object.keys(health).length, locale) }),
            'info'
          );
        }
      } catch (err) {
        showNotification(describeActionError(labels, readActionError(err)), 'error');
      } finally {
        if (ids.length === 0) setCheckingAll(false);
        setCheckingIds((current) => {
          const next = new Set(current);
          marking.forEach((id) => next.delete(id));
          return next;
        });
      }
    },
    [labels, locale, mergeHealth, showNotification, t]
  );

  return {
    request,
    openPreview: setRequest,
    closePreview: useCallback(() => setRequest(null), []),
    onApplied,
    confirmRestore,
    checkHealth,
    checkingIds,
    checkingAll,
    backupsVersion,
  };
}
