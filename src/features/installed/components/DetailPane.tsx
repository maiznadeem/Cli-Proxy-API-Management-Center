import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconSearch, IconX } from '@/components/ui/icons';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import {
  filterOffered,
  groupChildrenByType,
  orderedTypes,
  paginate,
  type InstalledGraph,
} from '../model/graph';
import {
  buildFactRows,
  describeFlag,
  formatCount,
  formatFactValue,
  truncateText,
  LOAD_APPS,
} from '../model/labels';
import type { InstalledNode } from '@/types/installed';
import { extraColumns } from '../model/columns';
import {
  CountsText,
  FlagDot,
  HealthBadge,
  LoadDots,
  TypeBadge,
  TypeDot,
  Unavailable,
} from './shared';
import { ActionsSection, HealthSection } from './ActionsSection';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

const OFFERED_PAGE_SIZE = 25;

/** Types that normally bring other things in, so "Nothing" is a real answer for them. */
const CONTAINER_TYPES: ReadonlySet<string> = new Set(['source', 'marketplace', 'plugin']);

interface DetailPaneProps {
  graph: InstalledGraph;
  node: InstalledNode;
  labels: Labels;
  onSelect: (id: string) => void;
  /** Opens the preview for one op and scope. */
  onAction?: (node: InstalledNode, op: string, scope: string) => void;
  /** Runs a live MCP health check for these node ids. */
  onCheckHealth?: (ids: string[]) => void;
  /** Node ids whose health check is running. */
  checkingIds?: ReadonlySet<string>;
}

const NO_IDS: ReadonlySet<string> = new Set();
const noop = () => {};

export function DetailPane({
  graph,
  node,
  labels,
  onSelect,
  onAction = noop,
  onCheckHealth = noop,
  checkingIds = NO_IDS,
}: DetailPaneProps) {
  const { t } = labels;
  const chain = graph.chain(node.id);
  const descendants = graph.descendantCounts(node.id);
  const showBringsIn = graph.descendantTotal(node.id) > 0 || CONTAINER_TYPES.has(node.type);
  const dupes = node.dupes;

  return (
    <article className={styles.detail} aria-label={node.name}>
      <nav className={styles.crumbs} aria-label={t('installed.breadcrumb_label')}>
        {chain.map((id, index) => {
          const crumb = graph.byId.get(id)!;
          const last = index === chain.length - 1;
          return (
            <span key={id} className={styles.crumb}>
              {last ? (
                <span aria-current="page" className={styles.crumbCurrent}>
                  {crumb.name}
                </span>
              ) : (
                <>
                  <button type="button" className={styles.linkButton} onClick={() => onSelect(id)}>
                    {crumb.name}
                  </button>
                  <span aria-hidden className={styles.crumbSep}>
                    ›
                  </span>
                </>
              )}
            </span>
          );
        })}
      </nav>

      <div className={styles.detailHead}>
        <TypeBadge type={node.type} labels={labels} />
        <h2 className={styles.detailName}>{node.name}</h2>
      </div>
      <p className={styles.detailDesc}>{node.description || <Unavailable labels={labels} />}</p>

      {node.flags.length > 0 && (
        <ul className={styles.flagList} aria-label={t('installed.flags_label')}>
          {node.flags.map((flag, index) => {
            const text = describeFlag(labels, flag);
            return (
              <li
                key={`${flag.code}:${index}`}
                className={`${styles.flagCard} ${styles[`level_${flag.level}`]}`}
              >
                <span className={styles.srOnly}>{t(`installed.levels.${flag.level}`)}: </span>
                <strong>{text.title}</strong>
                {text.body && <span className={styles.flagBody}> · {text.body}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {node.type === 'mcp' && (
        <HealthSection
          health={graph.payload.health[node.id]}
          canWrite={graph.payload.canWrite}
          checking={checkingIds.has(node.id)}
          labels={labels}
          onCheck={() => onCheckHealth([node.id])}
        />
      )}

      <ActionsSection
        node={node}
        canWrite={graph.payload.canWrite}
        labels={labels}
        onAction={(op, scope) => onAction(node, op, scope)}
      />

      {showBringsIn && (
        <Section title={t('installed.sections.brings_in')}>
          <p className={styles.broughtIn}>
            {orderedTypes(descendants).length === 0
              ? labels.none
              : orderedTypes(descendants).map((type) => (
                  <span key={type} className={styles.countChip}>
                    <TypeDot type={type} />
                    {labels.typePlural(type)}
                    <b>{formatCount(descendants[type], labels.locale)}</b>
                  </span>
                ))}
          </p>
        </Section>
      )}

      <Section title={t('installed.sections.where_loads')}>
        <LoadsGrid node={node} labels={labels} />
      </Section>

      <Section title={t('installed.sections.facts')}>
        <FactsGrid node={node} labels={labels} />
      </Section>

      {dupes.length > 0 && (
        <Section title={t('installed.sections.also_set_up')}>
          <Table>
            <TableHeader>
              <tr>
                <TableHead>{t('installed.columns.name')}</TableHead>
                <TableHead>{t('installed.columns.kind')}</TableHead>
                <TableHead>{t('installed.columns.comes_from')}</TableHead>
                <TableHead>{t('installed.columns.loads_in')}</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {dupes.map((id) => {
                const dupe = graph.byId.get(id);
                if (!dupe) {
                  return (
                    <TableRow key={id}>
                      <TableCell>{id}</TableCell>
                      <TableCell>
                        <Unavailable labels={labels} />
                      </TableCell>
                      <TableCell>
                        <Unavailable labels={labels} />
                      </TableCell>
                      <TableCell>
                        <Unavailable labels={labels} />
                      </TableCell>
                    </TableRow>
                  );
                }
                return (
                  <SelectableRow key={id} id={id} onSelect={onSelect}>
                    <TableCell>
                      <NameButton node={dupe} labels={labels} />
                    </TableCell>
                    <TableCell>
                      <TypeBadge type={dupe.type} labels={labels} />
                    </TableCell>
                    <TableCell className={styles.muted}>
                      {graph
                        .chain(id)
                        .slice(0, -1)
                        .map((x) => graph.byId.get(x)!.name)
                        .join(' › ') || labels.none}
                    </TableCell>
                    <TableCell>
                      <LoadDots node={dupe} labels={labels} />
                    </TableCell>
                  </SelectableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>
      )}

      {groupChildrenByType(graph, node.id).map((group) => (
        <ChildTable
          key={group.type}
          graph={graph}
          type={group.type}
          ids={group.ids}
          labels={labels}
          onSelect={onSelect}
        />
      ))}

      {node.offered && <OfferedTable key={node.id} node={node} labels={labels} />}
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

function SelectableRow({
  id,
  onSelect,
  children,
}: {
  id: string;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <TableRow className={styles.clickRow} onClick={() => onSelect(id)}>
      {children}
    </TableRow>
  );
}

/** Keyboard-reachable name; the row's click handler does the selecting (the click bubbles). */
export function NameButton({ node, labels }: { node: InstalledNode; labels: Labels }) {
  return (
    <button type="button" className={styles.nameButton}>
      <TypeDot type={node.type} />
      <span>{node.name}</span>
      <FlagDot node={node} labels={labels} />
    </button>
  );
}

function LoadsGrid({ node, labels }: { node: InstalledNode; labels: Labels }) {
  const extra = Array.from(
    new Set([...Object.keys(node.loads), ...Object.keys(node.reasons)])
  ).filter((app) => !(LOAD_APPS as readonly string[]).includes(app));
  const apps = [...LOAD_APPS, ...extra];
  return (
    <ul className={styles.loads}>
      {apps.map((app) => {
        const state = node.loads[app] ?? 'na';
        const reason = node.reasons[app];
        return (
          <li key={app} className={`${styles.loadCard} ${styles[`loadCard_${state}`]}`}>
            <span className={styles.loadApp}>
              <span className={`${styles.stateDot} ${styles[`load_${state}`]}`} aria-hidden />
              {labels.app(app)}
            </span>
            <span className={styles.loadReason}>
              {labels.loadState(state)}
              {reason ? ` · ${labels.reason(reason)}` : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function FactsGrid({ node, labels }: { node: InstalledNode; labels: Labels }) {
  const rows = useMemo(() => buildFactRows(node.facts, labels), [node.facts, labels]);
  if (rows.length === 0) {
    return (
      <p className={styles.muted}>
        <Unavailable labels={labels} />
      </p>
    );
  }
  return (
    <dl className={styles.facts}>
      {rows.map((row) => (
        <div key={row.key} className={styles.fact}>
          <dt>{row.label}</dt>
          <dd className={row.mono ? styles.mono : undefined}>
            {row.text === labels.unavailable ? <Unavailable labels={labels} /> : row.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------------------------------------------------------------------------------------------
 * Child tables
 * ------------------------------------------------------------------------------------------- */

export function FactCell({
  node,
  fact,
  labels,
}: {
  node: InstalledNode;
  fact: string;
  labels: Labels;
}) {
  const text = formatFactValue(fact, node.facts[fact], labels);
  if (text === labels.unavailable) return <Unavailable labels={labels} />;
  return (
    <span className={fact === 'target' || fact === 'matcher' ? styles.mono : undefined}>
      {text}
    </span>
  );
}

function ChildTable({
  graph,
  type,
  ids,
  labels,
  onSelect,
}: {
  graph: InstalledGraph;
  type: string;
  ids: readonly string[];
  labels: Labels;
  onSelect: (id: string) => void;
}) {
  const { t, locale } = labels;
  const columns = extraColumns(type, labels.t);
  return (
    <Section title={`${labels.typePlural(type)} · ${formatCount(ids.length, locale)}`}>
      <Table>
        <TableHeader>
          <tr>
            <TableHead>{t('installed.columns.name')}</TableHead>
            {columns.map((column) => (
              <TableHead key={column.key}>{column.header}</TableHead>
            ))}
            <TableHead>{t('installed.columns.loads_in')}</TableHead>
            <TableHead>{t('installed.columns.about')}</TableHead>
          </tr>
        </TableHeader>
        <TableBody>
          {ids.map((id) => {
            const child = graph.byId.get(id)!;
            return (
              <SelectableRow key={id} id={id} onSelect={onSelect}>
                <TableCell>
                  <NameButton node={child} labels={labels} />
                </TableCell>
                {columns.map((column) => (
                  <TableCell key={column.key} className={styles.muted}>
                    {'fact' in column ? (
                      <FactCell node={child} fact={column.fact} labels={labels} />
                    ) : column.key === 'health' ? (
                      <HealthBadge health={graph.payload.health[id]} labels={labels} />
                    ) : (
                      <CountsText counts={graph.descendantCounts(id)} labels={labels} />
                    )}
                  </TableCell>
                ))}
                <TableCell>
                  <LoadDots node={child} labels={labels} />
                </TableCell>
                <TableCell className={`${styles.muted} ${styles.aboutCell}`}>
                  {child.description ? (
                    <span title={child.description}>{truncateText(child.description)}</span>
                  ) : (
                    <Unavailable labels={labels} />
                  )}
                </TableCell>
              </SelectableRow>
            );
          })}
        </TableBody>
      </Table>
    </Section>
  );
}

/* ---------------------------------------------------------------------------------------------
 * Marketplace catalogue (what the marketplace offers)
 * ------------------------------------------------------------------------------------------- */

function OfferedTable({ node, labels }: { node: InstalledNode; labels: Labels }) {
  const { t, locale } = labels;
  const offered = useMemo(() => node.offered ?? [], [node.offered]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const installedCount = useMemo(() => offered.filter((item) => item.installed).length, [offered]);
  const filtered = useMemo(() => filterOffered(offered, query), [offered, query]);
  const view = paginate(filtered, page, OFFERED_PAGE_SIZE);

  return (
    <Section title={t('installed.sections.offered')}>
      <p className={styles.offeredSummary}>
        {t('installed.offered_offered', { total: formatCount(offered.length, locale) })}
        <span className={styles.metaSep} aria-hidden />
        {t('installed.offered_installed', { total: formatCount(installedCount, locale) })}
      </p>
      <div className={styles.toolbar}>
        <SearchBox
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(0);
          }}
          placeholder={t('installed.offered_search')}
          label={t('installed.offered_search_label')}
          clearLabel={t('installed.search_clear')}
        />
      </div>
      {offered.length === 0 ? (
        <EmptyState title={t('installed.offered_empty')} />
      ) : filtered.length === 0 ? (
        <EmptyState title={t('installed.no_matches')} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <tr>
                <TableHead>{t('installed.columns.plugin')}</TableHead>
                <TableHead>{t('installed.columns.category')}</TableHead>
                <TableHead>{t('installed.columns.status')}</TableHead>
                <TableHead>{t('installed.columns.about')}</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {view.items.map((item) => (
                <TableRow key={item.name}>
                  <TableCell>{item.name}</TableCell>
                  <TableCell className={styles.muted}>
                    {item.category || <Unavailable labels={labels} />}
                  </TableCell>
                  <TableCell>
                    <span className={item.installed ? styles.statusOn : styles.muted}>
                      {t(
                        item.installed ? 'installed.status.installed' : 'installed.status.available'
                      )}
                    </span>
                  </TableCell>
                  <TableCell className={`${styles.muted} ${styles.aboutCell}`}>
                    {item.description ? (
                      <span title={item.description}>{truncateText(item.description)}</span>
                    ) : (
                      <Unavailable labels={labels} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <nav className={styles.pager} aria-label={t('installed.pager_label')}>
            <Button
              variant="ghost"
              size="sm"
              disabled={view.page === 0}
              onClick={() => setPage(view.page - 1)}
            >
              {t('installed.pager_prev')}
            </Button>
            <span className={styles.pagerText} aria-live="polite">
              {t('installed.pager_position', {
                page: formatCount(view.page + 1, locale),
                pages: formatCount(view.pageCount, locale),
                total: formatCount(view.total, locale),
              })}
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={view.page >= view.pageCount - 1}
              onClick={() => setPage(view.page + 1)}
            >
              {t('installed.pager_next')}
            </Button>
          </nav>
        </>
      )}
    </Section>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
  clearLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  clearLabel: string;
}) {
  return (
    <div className={styles.searchBox}>
      <IconSearch size={14} aria-hidden="true" className={styles.searchIcon} />
      <input
        className={styles.searchInput}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
      {value && (
        <button
          type="button"
          className={styles.clearSearch}
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => onChange('')}
        >
          <IconX size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function EmptyDetail({ labels }: { labels: Labels }) {
  return (
    <div className={styles.detail}>
      <EmptyState
        title={labels.t('installed.select_title')}
        description={labels.t('installed.select_desc')}
      />
    </div>
  );
}
