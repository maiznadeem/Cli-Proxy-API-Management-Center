import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { installedApi, readActionError } from '@/services/api/installed';
import type { InstalledBackup } from '@/types/installed';
import type { InstalledGraph } from '../model/graph';
import { LOCAL_ONLY_REASON } from '../model/actions';
import { formatCount, formatInstalledDateTime } from '../model/labels';
import { describeActionError } from '../model/preview';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

interface BackupsViewProps {
  graph: InstalledGraph;
  labels: Labels;
  /** Bumped after every apply or restore so the list reloads. */
  version: number;
  onRestore: (backup: InstalledBackup) => void;
  /** Test seam: rows to show without calling the backend. */
  initialBackups?: InstalledBackup[];
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; backups: InstalledBackup[] }
  | { kind: 'error'; message: string };

/** Backups taken before each change, newest first; Restore is local-only and asks first. */
export function BackupsView({
  graph,
  labels,
  version,
  onRestore,
  initialBackups,
}: BackupsViewProps) {
  const { t, locale } = labels;
  const canWrite = graph.payload.canWrite;
  const [state, setState] = useState<LoadState>(
    initialBackups ? { kind: 'ready', backups: initialBackups } : { kind: 'loading' }
  );
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setState((current) => (current.kind === 'ready' ? current : { kind: 'loading' }));
    try {
      const backups = await installedApi.backups();
      if (requestId === requestRef.current) setState({ kind: 'ready', backups });
    } catch (err) {
      if (requestId === requestRef.current) {
        setState({ kind: 'error', message: describeActionError(labels, readActionError(err)) });
      }
    }
  }, [labels]);

  useEffect(() => {
    if (initialBackups) return;
    void load();
    return () => {
      requestRef.current += 1;
    };
  }, [initialBackups, load, version]);

  return (
    <section className={styles.catalog} aria-label={t('installed.backups.title')}>
      <div className={styles.toolbar}>
        <p className={styles.backupsIntro}>{t('installed.backups.intro')}</p>
        {!canWrite && (
          <p className={styles.actionReason}>{labels.actionReason(LOCAL_ONLY_REASON)}</p>
        )}
      </div>
      {state.kind === 'loading' && <p className={styles.muted}>{t('installed.backups.loading')}</p>}
      {state.kind === 'error' && (
        <div className={styles.notice} role="alert">
          <p className={styles.noticeText}>
            {t('installed.backups.load_error', { message: state.message })}
          </p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            {t('installed.retry')}
          </Button>
        </div>
      )}
      {state.kind === 'ready' &&
        (state.backups.length === 0 ? (
          <EmptyState title={t('installed.backups.empty')} />
        ) : (
          <Table>
            <TableHeader>
              <tr>
                <TableHead>{t('installed.backups.when')}</TableHead>
                <TableHead>{t('installed.backups.item')}</TableHead>
                <TableHead>{t('installed.backups.change')}</TableHead>
                <TableHead>{t('installed.backups.files')}</TableHead>
                <TableHead>
                  <span className={styles.srOnly}>{t('installed.backups.restore')}</span>
                </TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {state.backups.map((backup) => {
                const node = graph.byId.get(backup.nodeId);
                return (
                  <TableRow key={backup.id}>
                    <TableCell>
                      {formatInstalledDateTime(backup.createdAt, locale) ?? (
                        <span className={styles.mono}>{backup.id}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {node ? (
                        node.name
                      ) : (
                        <span className={styles.mono}>{backup.nodeId || labels.unavailable}</span>
                      )}
                    </TableCell>
                    <TableCell className={styles.muted}>
                      {backup.op === 'restore'
                        ? t('installed.backups.before_restore')
                        : `${labels.op(backup.op)} · ${labels.actionScope(backup.scope)}`}
                    </TableCell>
                    <TableCell className={styles.muted}>
                      {backup.files === null
                        ? labels.unavailable
                        : formatCount(backup.files, locale)}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!canWrite}
                        title={canWrite ? undefined : labels.actionReason(LOCAL_ONLY_REASON)}
                        onClick={() => onRestore(backup)}
                      >
                        {t('installed.backups.restore')}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ))}
    </section>
  );
}
