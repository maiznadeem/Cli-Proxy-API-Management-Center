import { useMemo, useState } from 'react';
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
import { buildCatalogRows, filterCatalogRows, type InstalledGraph } from '../model/graph';
import { formatCount, truncateText } from '../model/labels';
import { extraColumns } from '../model/columns';
import { FactCell, NameButton, SearchBox } from './DetailPane';
import { CountsText, HealthBadge, LoadDots, TypeBadge, Unavailable } from './shared';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

/** Rows rendered at once; "Show more" adds another chunk so a long table stays quick. */
const CATALOG_CHUNK = 100;

interface CatalogViewProps {
  graph: InstalledGraph;
  type: string;
  labels: Labels;
  onSelect: (id: string) => void;
}

/** Flat table of one node type: who provides it, where it comes from, where it loads. */
export function CatalogView({ graph, type, labels, onSelect }: CatalogViewProps) {
  const { t, locale } = labels;
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(CATALOG_CHUNK);
  const rows = useMemo(() => buildCatalogRows(graph, type), [graph, type]);
  const filtered = useMemo(() => filterCatalogRows(rows, query), [rows, query]);
  const columns = extraColumns(type, labels.t);
  const visible = filtered.slice(0, shown);

  return (
    <section
      className={styles.catalog}
      aria-label={t('installed.catalog_label', { type: labels.typePlural(type) })}
    >
      <div className={styles.toolbar}>
        <SearchBox
          value={query}
          onChange={(value) => {
            setQuery(value);
            setShown(CATALOG_CHUNK);
          }}
          placeholder={t('installed.catalog_search', { type: labels.typePlural(type) })}
          label={t('installed.catalog_search_label')}
          clearLabel={t('installed.search_clear')}
        />
        <p className={styles.legend}>
          <span className={styles.legendItem}>
            <i className={`${styles.legendDot} ${styles.load_on}`} />
            {t('installed.load_state.on')}
          </span>
          <span className={styles.legendItem}>
            <i className={`${styles.legendDot} ${styles.load_off}`} />
            {t('installed.load_state.off')}
          </span>
          <span className={styles.legendItem}>
            <i className={`${styles.legendDot} ${styles.load_na}`} />
            {t('installed.load_state.na')}
          </span>
          <span>{t('installed.dots_legend')}</span>
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={t('installed.catalog_empty', { type: labels.typePlural(type) })} />
      ) : filtered.length === 0 ? (
        <EmptyState title={t('installed.no_matches')} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <tr>
                <TableHead>{labels.type(type)}</TableHead>
                <TableHead>{t('installed.columns.provided_by')}</TableHead>
                <TableHead>{t('installed.columns.comes_from')}</TableHead>
                <TableHead>{t('installed.columns.loads_in')}</TableHead>
                {columns.map((column) => (
                  <TableHead key={column.key}>{column.header}</TableHead>
                ))}
                <TableHead>{t('installed.columns.about')}</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {visible.map(({ node, providedBy, comesFrom }) => (
                <TableRow
                  key={node.id}
                  className={styles.clickRow}
                  onClick={() => onSelect(node.id)}
                >
                  <TableCell>
                    <NameButton node={node} labels={labels} />
                  </TableCell>
                  <TableCell>
                    {providedBy ? (
                      <span className={styles.providedBy}>
                        <TypeBadge type={providedBy.type} labels={labels} /> {providedBy.name}
                      </span>
                    ) : (
                      <span className={styles.faint}>{labels.none}</span>
                    )}
                  </TableCell>
                  <TableCell className={styles.muted}>
                    {comesFrom.length > 0 ? comesFrom.map((n) => n.name).join(' › ') : labels.none}
                  </TableCell>
                  <TableCell>
                    <LoadDots node={node} labels={labels} />
                  </TableCell>
                  {columns.map((column) => (
                    <TableCell key={column.key} className={styles.muted}>
                      {'fact' in column ? (
                        <FactCell node={node} fact={column.fact} labels={labels} />
                      ) : column.key === 'health' ? (
                        <HealthBadge health={graph.payload.health[node.id]} labels={labels} />
                      ) : (
                        <CountsText counts={graph.descendantCounts(node.id)} labels={labels} />
                      )}
                    </TableCell>
                  ))}
                  <TableCell className={`${styles.muted} ${styles.aboutCell}`}>
                    {node.description ? (
                      <span title={node.description}>{truncateText(node.description)}</span>
                    ) : (
                      <Unavailable labels={labels} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className={styles.pager}>
            <span className={styles.pagerText} aria-live="polite">
              {t('installed.catalog_showing', {
                shown: formatCount(visible.length, locale),
                total: formatCount(filtered.length, locale),
              })}
            </span>
            {visible.length < filtered.length && (
              <Button variant="ghost" size="sm" onClick={() => setShown(shown + CATALOG_CHUNK)}>
                {t('installed.catalog_more')}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
