/**
 * Pure graph logic for the Installed page: indexes, provenance chains, descendant counts, the
 * left tree, collapsed problems and the catalog / offered-plugin filters. No React, no i18n.
 *
 * `buildGraph` is called once per payload; every lookup after that is a map hit (chains and
 * descendant counts are computed lazily and memoised).
 */

import {
  INSTALLED_NODE_TYPES,
  type InstalledFlag,
  type InstalledApp,
  type InstalledFlagLevel,
  type InstalledNode,
  type InstalledOffered,
  type InstalledPayload,
} from '@/types/installed';

export type TypeCounts = Record<string, number>;

export interface InstalledGraph {
  payload: InstalledPayload;
  nodes: InstalledNode[];
  byId: ReadonlyMap<string, InstalledNode>;
  /** Children per parent, sorted by type then name. */
  childrenOf: ReadonlyMap<string, readonly string[]>;
  /** First parent per child (a node reached by two edges keeps the first). */
  parentOf: ReadonlyMap<string, string>;
  roots: readonly string[];
  /** Node count per type, including types this build does not know. */
  typeCounts: Readonly<TypeCounts>;
  /** Ids from the root down to `id`, inclusive; `[]` for an unknown id. Cycle safe. */
  chain: (id: string) => readonly string[];
  /** Count of every descendant by type (unique nodes, self excluded). */
  descendantCounts: (id: string) => Readonly<TypeCounts>;
  descendantTotal: (id: string) => number;
}

const typeRank = (type: string): number => {
  const index = (INSTALLED_NODE_TYPES as readonly string[]).indexOf(type);
  return index === -1 ? INSTALLED_NODE_TYPES.length : index;
};

export const compareNodes = (a: InstalledNode, b: InstalledNode): number =>
  typeRank(a.type) - typeRank(b.type) ||
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
  a.id.localeCompare(b.id);

export function buildGraph(payload: InstalledPayload): InstalledGraph {
  const byId = new Map<string, InstalledNode>();
  for (const node of payload.nodes) byId.set(node.id, node);

  const rawChildren = new Map<string, string[]>();
  const parentOf = new Map<string, string>();
  for (const [parent, child] of payload.edges) {
    if (!byId.has(parent) || !byId.has(child) || parentOf.has(child)) continue;
    parentOf.set(child, parent);
    const list = rawChildren.get(parent);
    if (list) list.push(child);
    else rawChildren.set(parent, [child]);
  }

  const childrenOf = new Map<string, readonly string[]>();
  for (const [parent, ids] of rawChildren) {
    childrenOf.set(
      parent,
      [...ids].sort((a, b) => compareNodes(byId.get(a)!, byId.get(b)!))
    );
  }

  const roots = payload.nodes
    .filter((node) => !parentOf.has(node.id))
    .sort(compareNodes)
    .map((node) => node.id);

  const typeCounts: TypeCounts = {};
  for (const node of payload.nodes) typeCounts[node.type] = (typeCounts[node.type] ?? 0) + 1;

  const chainCache = new Map<string, readonly string[]>();
  const chain = (id: string): readonly string[] => {
    const cached = chainCache.get(id);
    if (cached) return cached;
    if (!byId.has(id)) return [];
    const out: string[] = [];
    const visited = new Set<string>();
    let current: string | undefined = id;
    while (current && !visited.has(current)) {
      visited.add(current);
      out.unshift(current);
      current = parentOf.get(current);
    }
    chainCache.set(id, out);
    return out;
  };

  const countsCache = new Map<string, Readonly<TypeCounts>>();
  const totalCache = new Map<string, number>();
  const descendantCounts = (id: string): Readonly<TypeCounts> => {
    const cached = countsCache.get(id);
    if (cached) return cached;
    const counts: TypeCounts = {};
    let total = 0;
    const visited = new Set<string>([id]);
    const stack = [...(childrenOf.get(id) ?? [])];
    while (stack.length > 0) {
      const next = stack.pop()!;
      if (visited.has(next)) continue;
      visited.add(next);
      const node = byId.get(next);
      if (!node) continue;
      counts[node.type] = (counts[node.type] ?? 0) + 1;
      total += 1;
      stack.push(...(childrenOf.get(next) ?? []));
    }
    countsCache.set(id, counts);
    totalCache.set(id, total);
    return counts;
  };
  const descendantTotal = (id: string): number => {
    descendantCounts(id);
    return totalCache.get(id) ?? 0;
  };

  return {
    payload,
    nodes: payload.nodes,
    byId,
    childrenOf,
    parentOf,
    roots,
    typeCounts,
    chain,
    descendantCounts,
    descendantTotal,
  };
}

/** Types in display order: known types first (in their canonical order), then unknown codes. */
export function orderedTypes(counts: Readonly<TypeCounts>): string[] {
  const known = INSTALLED_NODE_TYPES.filter((type) => (counts[type] ?? 0) > 0) as string[];
  const unknown = Object.keys(counts)
    .filter((type) => !(INSTALLED_NODE_TYPES as readonly string[]).includes(type))
    .sort();
  return [...known, ...unknown];
}

/** Children of `id` grouped by type, in display order. */
export function groupChildrenByType(
  graph: InstalledGraph,
  id: string
): Array<{ type: string; ids: readonly string[] }> {
  const groups = new Map<string, string[]>();
  for (const childId of graph.childrenOf.get(id) ?? []) {
    const type = graph.byId.get(childId)!.type;
    const list = groups.get(type);
    if (list) list.push(childId);
    else groups.set(type, [childId]);
  }
  const counts: TypeCounts = {};
  for (const [type, ids] of groups) counts[type] = ids.length;
  return orderedTypes(counts).map((type) => ({ type, ids: groups.get(type)! }));
}

/* ---------------------------------------------------------------------------------------------
 * Left tree
 * ------------------------------------------------------------------------------------------- */

export type TreeSectionId = 'marketplaces' | 'sync' | 'local';

export interface TreeSection {
  id: TreeSectionId;
  rootIds: string[];
  /** Everything under the section's roots, roots included. */
  itemCount: number;
}

const TREE_SECTION_ORDER: TreeSectionId[] = ['marketplaces', 'sync', 'local'];

const sectionOf = (node: InstalledNode): TreeSectionId =>
  node.group === 'marketplaces' || node.group === 'sync' ? node.group : 'local';

/** Roots grouped Marketplaces / claude.ai sync / Local config; empty sections are omitted. */
export function buildTreeSections(graph: InstalledGraph): TreeSection[] {
  const sections = new Map<TreeSectionId, TreeSection>();
  for (const id of graph.roots) {
    const node = graph.byId.get(id)!;
    const sectionId = sectionOf(node);
    const section = sections.get(sectionId) ?? { id: sectionId, rootIds: [], itemCount: 0 };
    section.rootIds.push(id);
    section.itemCount += 1 + graph.descendantTotal(id);
    sections.set(sectionId, section);
  }
  return TREE_SECTION_ORDER.flatMap((id) => {
    const section = sections.get(id);
    return section ? [section] : [];
  });
}

export type TreeRow =
  | { kind: 'group'; key: string; type: string; count: number; depth: number }
  | { kind: 'node'; key: string; id: string; depth: number; expandable: boolean; open: boolean };

/**
 * Visible rows for the given roots. Children of an open node are listed under a small "type ·
 * count" group header whenever the node has more than one child type (or is a plugin).
 */
export function flattenTree(
  graph: InstalledGraph,
  rootIds: readonly string[],
  open: ReadonlySet<string>
): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (id: string, depth: number, path: ReadonlySet<string>) => {
    const node = graph.byId.get(id);
    if (!node) return;
    const children = graph.childrenOf.get(id) ?? [];
    const isOpen = open.has(id) && children.length > 0;
    rows.push({
      kind: 'node',
      key: id,
      id,
      depth,
      expandable: children.length > 0,
      open: isOpen,
    });
    if (!isOpen) return;
    const groups = groupChildrenByType(graph, id);
    const showHeaders = groups.length > 1 || node.type === 'plugin';
    const nextPath = new Set(path).add(id);
    for (const group of groups) {
      if (showHeaders) {
        rows.push({
          kind: 'group',
          key: `${id}#${group.type}`,
          type: group.type,
          count: group.ids.length,
          depth: depth + 1,
        });
      }
      for (const childId of group.ids) {
        if (!nextPath.has(childId)) walk(childId, depth + 1, nextPath);
      }
    }
  };
  for (const id of rootIds) walk(id, 0, new Set());
  return rows;
}

/** Apps the scan looked for and did not find. Never an error. */
export const missingApps = (apps: readonly InstalledApp[]): InstalledApp[] =>
  apps.filter((app) => !app.installed);

/** Ids to expand so that `id` is visible (every ancestor). */
export function ancestorsOf(graph: InstalledGraph, id: string): string[] {
  return graph.chain(id).slice(0, -1) as string[];
}

/* ---------------------------------------------------------------------------------------------
 * Problems
 * ------------------------------------------------------------------------------------------- */

export interface ProblemItem {
  key: string;
  level: InstalledFlagLevel;
  code: string;
  flag: InstalledFlag;
  /** Node the card selects. */
  nodeId: string;
  /** Duplicate cards: the family name; otherwise the node name. */
  title: string;
  /** Duplicates: nodes in the family; otherwise 1. */
  count: number;
  nodeIds: string[];
}

const LEVEL_RANK: Record<InstalledFlagLevel, number> = { bad: 0, warn: 1, info: 2 };

export const flagLevelRank = (level: InstalledFlagLevel): number => LEVEL_RANK[level];

/** The worst flag level on a node, or null when it has none. */
export function worstLevel(node: InstalledNode): InstalledFlagLevel | null {
  let worst: InstalledFlagLevel | null = null;
  for (const flag of node.flags) {
    if (worst === null || LEVEL_RANK[flag.level] < LEVEL_RANK[worst]) worst = flag.level;
  }
  return worst;
}

const familyOf = (node: InstalledNode, flag: InstalledFlag): string => {
  const family = flag.params.family;
  return typeof family === 'string' && family ? family : node.name;
};

/**
 * One card per problem, worst first. Duplicate flags collapse to one card per family (a family
 * of six nodes is one card, not six); the card selects the first node of the family in tree
 * order. Every other flag is one card per node and code.
 */
export function collectProblems(graph: InstalledGraph): ProblemItem[] {
  const items = new Map<string, ProblemItem>();
  for (const node of [...graph.nodes].sort(compareNodes)) {
    for (const flag of node.flags) {
      const isDuplicate = flag.code === 'duplicate';
      const title = isDuplicate ? familyOf(node, flag) : node.name;
      const key = isDuplicate ? `duplicate:${title.toLowerCase()}` : `${flag.code}:${node.id}`;
      const existing = items.get(key);
      if (existing) {
        existing.nodeIds.push(node.id);
        existing.count += 1;
        if (LEVEL_RANK[flag.level] < LEVEL_RANK[existing.level]) existing.level = flag.level;
        continue;
      }
      items.set(key, {
        key,
        level: flag.level,
        code: flag.code,
        flag,
        nodeId: node.id,
        title,
        count: 1,
        nodeIds: [node.id],
      });
    }
  }
  return [...items.values()].sort(
    (a, b) =>
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
      a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  );
}

/* ---------------------------------------------------------------------------------------------
 * Catalog (flat table per type)
 * ------------------------------------------------------------------------------------------- */

export interface CatalogRow {
  node: InstalledNode;
  /** Direct parent, or null for a root. */
  providedBy: InstalledNode | null;
  /** The rest of the chain above the direct parent, root first. */
  comesFrom: InstalledNode[];
}

export function buildCatalogRows(graph: InstalledGraph, type: string): CatalogRow[] {
  return graph.nodes
    .filter((node) => node.type === type)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    .map((node) => {
      const above = graph
        .chain(node.id)
        .slice(0, -1)
        .map((id) => graph.byId.get(id)!);
      const providedBy = above.length > 0 ? above[above.length - 1] : null;
      return { node, providedBy, comesFrom: above.slice(0, -1) };
    });
}

const normalizeQuery = (query: string): string => query.trim().toLowerCase();

export function filterCatalogRows(rows: readonly CatalogRow[], query: string): CatalogRow[] {
  const needle = normalizeQuery(query);
  if (!needle) return [...rows];
  return rows.filter((row) =>
    [
      row.node.name,
      row.node.description,
      row.providedBy?.name ?? '',
      ...row.comesFrom.map((node) => node.name),
    ]
      .join('\n')
      .toLowerCase()
      .includes(needle)
  );
}

/* ---------------------------------------------------------------------------------------------
 * Marketplace catalogue (offered plugins)
 * ------------------------------------------------------------------------------------------- */

/** Installed first, then by name; filtered by name, category and description. */
export function filterOffered(
  offered: readonly InstalledOffered[],
  query: string
): InstalledOffered[] {
  const needle = normalizeQuery(query);
  return offered
    .filter(
      (item) =>
        !needle ||
        `${item.name}\n${item.category}\n${item.description}`.toLowerCase().includes(needle)
    )
    .sort(
      (a, b) =>
        Number(b.installed) - Number(a.installed) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );
}

export interface Page<T> {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
}

/** 0-based page, clamped into range. */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(0, Math.floor(page) || 0), pageCount - 1);
  return {
    items: items.slice(current * size, (current + 1) * size),
    page: current,
    pageCount,
    total: items.length,
  };
}
