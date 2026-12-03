import { Button } from '@/components/ui/Button';
import { IconPlug, IconRefreshCw } from '@/components/ui/icons';
import { LOCAL_ONLY_REASON } from '../model/actions';
import { formatCount, formatInstalledDateTime } from '../model/labels';
import { orderedTypes, type InstalledGraph } from '../model/graph';
import { TypeDot } from './shared';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

export type InstalledView = 'map' | 'catalog' | 'backups';

const VIEWS: readonly InstalledView[] = ['map', 'catalog', 'backups'];

interface InstalledHeaderProps {
  graph: InstalledGraph | null;
  labels: Labels;
  view: InstalledView;
  catalogType: string;
  problemCount: number;
  refreshing: boolean;
  disabled: boolean;
  onRefresh: () => void;
  onOpenCatalog: (type: string) => void;
  onViewChange: (view: InstalledView) => void;
  onShowProblems: () => void;
  /** MCP servers in the inventory; the check-all button is disabled (with a reason) at zero. */
  mcpCount?: number;
  checkingAll?: boolean;
  onCheckAll?: () => void;
}

export function InstalledHeader({
  graph,
  labels,
  view,
  catalogType,
  problemCount,
  refreshing,
  disabled,
  onRefresh,
  onOpenCatalog,
  onViewChange,
  onShowProblems,
  mcpCount = 0,
  checkingAll = false,
  onCheckAll,
}: InstalledHeaderProps) {
  const { t, locale } = labels;
  const payload = graph?.payload ?? null;
  const scanned = payload ? formatInstalledDateTime(payload.generatedAt, locale) : null;
  const types = graph ? orderedTypes(graph.typeCounts) : [];
  const canWrite = payload?.canWrite ?? false;
  const checkAllReason = !canWrite
    ? labels.actionReason(LOCAL_ONLY_REASON)
    : mcpCount === 0
      ? t('installed.health_none')
      : t('installed.health_check_all_hint');

  return (
    <header className={styles.header}>
      <div className={styles.headerTop}>
        <div className={styles.copy}>
          <h1 className={styles.title}>{t('installed.title')}</h1>
          <p className={styles.meta} aria-live="polite">
            <span>{t('installed.scanned_at', { time: scanned ?? labels.unavailable })}</span>
            {payload && (
              <>
                <span className={styles.metaSep} aria-hidden />
                <span>
                  {t('installed.scan_duration', {
                    ms:
                      payload.scanMs === null
                        ? labels.unavailable
                        : formatCount(payload.scanMs, locale),
                  })}
                </span>
                {!canWrite && (
                  <>
                    <span className={styles.metaSep} aria-hidden />
                    <span className={styles.readOnly}>
                      {labels.actionReason(LOCAL_ONLY_REASON)}
                    </span>
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.viewSwitch} role="group" aria-label={t('installed.view_label')}>
            {VIEWS.map((value) => (
              <button
                key={value}
                type="button"
                className={`${styles.viewButton} ${view === value ? styles.viewButtonOn : ''}`}
                aria-pressed={view === value}
                onClick={() => onViewChange(value)}
                disabled={disabled}
              >
                {t(`installed.views.${value}`)}
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={onCheckAll}
            loading={checkingAll}
            disabled={disabled || !canWrite || mcpCount === 0 || !onCheckAll}
            title={checkAllReason}
          >
            <span className={styles.refreshLabel}>
              <IconPlug size={14} aria-hidden="true" />
              {t('installed.health_check_all')}
            </span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={onRefresh}
            loading={refreshing}
            disabled={disabled}
            title={t('installed.refresh_hint')}
          >
            <span className={styles.refreshLabel}>
              <IconRefreshCw size={14} aria-hidden="true" />
              {t('installed.refresh')}
            </span>
          </Button>
        </div>
      </div>

      {graph && (
        <ul className={styles.chips} aria-label={t('installed.counts_label')}>
          {types.map((type) => (
            <li key={type}>
              <button
                type="button"
                className={`${styles.chip} ${view === 'catalog' && catalogType === type ? styles.chipOn : ''}`}
                aria-pressed={view === 'catalog' && catalogType === type}
                onClick={() => onOpenCatalog(type)}
              >
                <TypeDot type={type} />
                <span>{labels.typePlural(type)}</span>
                <b>{formatCount(graph.typeCounts[type], locale)}</b>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className={styles.chip} onClick={onShowProblems}>
              <span className={`${styles.typeDot} ${styles.problemDot}`} aria-hidden />
              <span>{t('installed.problems')}</span>
              <b>{formatCount(problemCount, locale)}</b>
            </button>
          </li>
        </ul>
      )}
    </header>
  );
}
