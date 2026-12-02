import { useMemo, useRef, type KeyboardEvent } from 'react';
import { IconChevronDown } from '@/components/ui/icons';
import { buildTreeSections, flattenTree, missingApps, type InstalledGraph } from '../model/graph';
import { formatCount } from '../model/labels';
import { FlagDot, LoadDots, TypeDot } from './shared';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

interface TreePaneProps {
  graph: InstalledGraph;
  labels: Labels;
  selectedId: string | null;
  open: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}

export function TreePane({ graph, labels, selectedId, open, onSelect, onToggle }: TreePaneProps) {
  const { t, locale } = labels;
  const treeRef = useRef<HTMLDivElement>(null);
  const sections = useMemo(() => buildTreeSections(graph), [graph]);
  const sectionRows = useMemo(
    () => sections.map((section) => ({ section, rows: flattenTree(graph, section.rootIds, open) })),
    [graph, sections, open]
  );
  const notInstalled = useMemo(() => missingApps(graph.payload.apps), [graph]);

  const firstNodeId = sectionRows.find((entry) => entry.rows.length > 0)?.rows[0];
  const visibleIds = new Set(
    sectionRows.flatMap((entry) =>
      entry.rows.flatMap((row) => (row.kind === 'node' ? [row.id] : []))
    )
  );
  const tabStopId =
    selectedId && visibleIds.has(selectedId)
      ? selectedId
      : firstNodeId && firstNodeId.kind === 'node'
        ? firstNodeId.id
        : null;

  const items = (): HTMLElement[] =>
    Array.from(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    if (!current) return;
    const list = items();
    const index = list.indexOf(current);
    const id = current.dataset.id ?? '';
    const expandable = current.getAttribute('aria-expanded') !== null;
    const isOpen = current.getAttribute('aria-expanded') === 'true';
    const focusAt = (next: number) => {
      const target = list[Math.min(Math.max(next, 0), list.length - 1)];
      if (target) {
        event.preventDefault();
        target.focus();
      }
    };
    switch (event.key) {
      case 'ArrowDown':
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        focusAt(index - 1);
        break;
      case 'Home':
        focusAt(0);
        break;
      case 'End':
        focusAt(list.length - 1);
        break;
      case 'ArrowRight':
        if (expandable && !isOpen) {
          event.preventDefault();
          onToggle(id);
        } else if (isOpen) {
          focusAt(index + 1);
        }
        break;
      case 'ArrowLeft':
        if (expandable && isOpen) {
          event.preventDefault();
          onToggle(id);
        } else {
          const parentId = graph.parentOf.get(id);
          const parent = list.find((el) => el.dataset.id === parentId);
          if (parent) {
            event.preventDefault();
            parent.focus();
          }
        }
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        onSelect(id);
        break;
      default:
        break;
    }
  };

  return (
    <div
      ref={treeRef}
      className={styles.tree}
      role="tree"
      aria-label={t('installed.tree_label')}
      onKeyDown={handleKeyDown}
    >
      {sectionRows.map(({ section, rows }) => (
        <div key={section.id} role="presentation">
          <div className={styles.treeGroup} role="presentation">
            <span>{t(`installed.groups.${section.id}`)}</span>
            <span>{t('installed.items', { total: formatCount(section.itemCount, locale) })}</span>
          </div>
          {rows.map((row) => {
            if (row.kind === 'group') {
              return (
                <div
                  key={row.key}
                  role="presentation"
                  className={styles.treeSubgroup}
                  style={{ paddingInlineStart: 28 + row.depth * 16 }}
                >
                  {labels.typePlural(row.type)} · {formatCount(row.count, locale)}
                </div>
              );
            }
            const node = graph.byId.get(row.id)!;
            const children = graph.childrenOf.get(row.id)?.length ?? 0;
            return (
              <div
                key={row.key}
                role="treeitem"
                data-id={row.id}
                aria-level={row.depth + 1}
                aria-selected={selectedId === row.id}
                aria-expanded={row.expandable ? row.open : undefined}
                tabIndex={tabStopId === row.id ? 0 : -1}
                className={`${styles.treeRow} ${selectedId === row.id ? styles.treeRowOn : ''}`}
                style={{ paddingInlineStart: 8 + row.depth * 16 }}
                onClick={() => onSelect(row.id)}
              >
                <span
                  className={`${styles.twisty} ${row.open ? styles.twistyOpen : ''}`}
                  aria-hidden
                  onClick={(event) => {
                    if (!row.expandable) return;
                    event.stopPropagation();
                    onToggle(row.id);
                  }}
                >
                  {row.expandable && <IconChevronDown size={12} />}
                </span>
                <TypeDot type={node.type} />
                <span className={styles.treeName} title={node.name}>
                  {node.name}
                </span>
                <FlagDot node={node} labels={labels} />
                <span className={styles.treeCount}>
                  {children > 0 ? formatCount(children, locale) : ''}
                </span>
                <LoadDots node={node} labels={labels} />
              </div>
            );
          })}
        </div>
      ))}

      {notInstalled.length > 0 && (
        <div role="presentation">
          <div className={styles.treeGroup} role="presentation">
            <span>{t('installed.groups.not_installed')}</span>
            <span>{formatCount(notInstalled.length, locale)}</span>
          </div>
          <ul className={styles.notInstalled}>
            {notInstalled.map((app) => (
              <li key={app.id}>{labels.app(app.id)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
