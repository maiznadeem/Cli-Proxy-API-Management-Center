/**
 * Installed: a read-only inventory of the agent tooling on the machine that runs the proxy
 * (marketplaces, plugins, skills, agents, commands, hooks, MCP servers, extensions) and which
 * apps load each item. The backend sends a graph of codes and raw values; `model/` turns it into
 * indexes (once per payload) and `model/labels` into words. This page holds view state only.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import { useInstalled } from './hooks/useInstalled';
import { ancestorsOf, buildGraph, buildTreeSections, collectProblems } from './model/graph';
import { CatalogView } from './components/CatalogView';
import { DetailPane, EmptyDetail } from './components/DetailPane';
import { InstalledHeader, type InstalledView } from './components/InstalledHeader';
import { ProblemsRibbon } from './components/ProblemsRibbon';
import { useLabels } from './components/useLabels';
import { TreePane } from './components/TreePane';
import styles from './InstalledPage.module.scss';

const NARROW_QUERY = '(max-width: 900px)';

export function InstalledPage() {
  const { t } = useTranslation();
  const labels = useLabels();
  const { payload, loading, refreshing, error, refresh, connected } = useInstalled();

  const [view, setView] = useState<InstalledView>('map');
  const [catalogType, setCatalogType] = useState('skill');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const problemsRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  // Indexes are built once per payload; everything else is a lookup.
  const graph = useMemo(() => (payload ? buildGraph(payload) : null), [payload]);
  const problems = useMemo(() => (graph ? collectProblems(graph) : []), [graph]);

  // Pick something to show on first load, and drop a selection a refresh removed.
  useEffect(() => {
    if (!graph) return;
    setSelectedId((current) => {
      if (current && graph.byId.has(current)) return current;
      const first = buildTreeSections(graph)[0]?.rootIds[0] ?? null;
      return first;
    });
  }, [graph]);

  useEffect(() => {
    if (!graph || !selectedId) return;
    const ancestors = ancestorsOf(graph, selectedId);
    setOpen((current) => {
      if (current.has(selectedId) && ancestors.every((id) => current.has(id))) return current;
      const next = new Set(current);
      ancestors.forEach((id) => next.add(id));
      // The selected item itself starts open so its children are visible.
      next.add(selectedId);
      return next;
    });
  }, [graph, selectedId]);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    setView('map');
    if (typeof window !== 'undefined' && window.matchMedia?.(NARROW_QUERY).matches) {
      // Stacked layout: bring the detail into view after the tree row was tapped.
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: 'start' }));
    }
  }, []);

  const toggle = useCallback((id: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const showProblems = useCallback(() => {
    problemsRef.current?.scrollIntoView({ block: 'nearest' });
    problemsRef.current?.focus();
  }, []);

  const selected = graph && selectedId ? (graph.byId.get(selectedId) ?? null) : null;

  const renderBody = () => {
    if (!connected) {
      return <p className={styles.notice}>{t('installed.disconnected')}</p>;
    }
    if (error && !graph) {
      return (
        <div className={styles.notice} role="alert">
          <p className={styles.noticeText}>
            {error.unsupported
              ? t('installed.unsupported')
              : t('installed.load_error', { message: error.message || labels.unavailable })}
          </p>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            {t('installed.retry')}
          </Button>
        </div>
      );
    }
    if (loading || !graph) {
      return (
        <div className={styles.skeletons} aria-busy="true" aria-label={t('installed.loading')}>
          <Skeleton height={56} rounded={10} />
          <Skeleton height={420} rounded={10} />
        </div>
      );
    }
    if (graph.nodes.length === 0) {
      return (
        <EmptyState title={t('installed.empty_title')} description={t('installed.empty_desc')} />
      );
    }
    return (
      <>
        {error && (
          <div className={styles.errorBanner} role="alert">
            {t('installed.load_error', { message: error.message || labels.unavailable })}
          </div>
        )}
        <ProblemsRibbon
          ref={problemsRef}
          problems={problems}
          labels={labels}
          selectedId={selectedId}
          onSelect={select}
        />
        {view === 'map' ? (
          <div className={styles.workbench}>
            <TreePane
              graph={graph}
              labels={labels}
              selectedId={selectedId}
              open={open}
              onSelect={select}
              onToggle={toggle}
            />
            <div ref={detailRef} className={styles.detailPane}>
              {selected ? (
                <DetailPane
                  key={selected.id}
                  graph={graph}
                  node={selected}
                  labels={labels}
                  onSelect={select}
                />
              ) : (
                <EmptyDetail labels={labels} />
              )}
            </div>
          </div>
        ) : (
          <CatalogView
            key={catalogType}
            graph={graph}
            type={catalogType}
            labels={labels}
            onSelect={select}
          />
        )}
      </>
    );
  };

  return (
    <div className={styles.page}>
      <InstalledHeader
        graph={graph}
        labels={labels}
        view={view}
        catalogType={catalogType}
        problemCount={problems.length}
        refreshing={refreshing}
        disabled={!connected || loading}
        onRefresh={() => void refresh()}
        onOpenCatalog={(type) => {
          setCatalogType(type);
          setView('catalog');
        }}
        onViewChange={setView}
        onShowProblems={showProblems}
      />
      {renderBody()}
    </div>
  );
}
