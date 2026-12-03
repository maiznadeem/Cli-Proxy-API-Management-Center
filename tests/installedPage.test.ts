import { afterAll, describe, expect, test } from 'bun:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '../src/i18n/index';
import { CatalogView } from '../src/features/installed/components/CatalogView';
import { DetailPane } from '../src/features/installed/components/DetailPane';
import { InstalledHeader } from '../src/features/installed/components/InstalledHeader';
import { ProblemsRibbon } from '../src/features/installed/components/ProblemsRibbon';
import { TreePane } from '../src/features/installed/components/TreePane';
import { useLabels, type Labels } from '../src/features/installed/components/useLabels';
import { InstalledPage } from '../src/features/installed/InstalledPage';
import { collectProblems } from '../src/features/installed/model/graph';
import { fixtureGraph } from './helpers/installed';

const initialLanguage = i18n.language;
afterAll(async () => {
  await i18n.changeLanguage(initialLanguage);
});

const graph = fixtureGraph();

/** Renders `build(labels)` inside a component so the hook-based translator is real. */
const render = (build: (labels: Labels) => ReactElement): string => {
  const Probe = () => build(useLabels());
  return renderToStaticMarkup(createElement(Probe));
};

const idOf = (type: string, predicate: (id: string) => boolean = () => true): string =>
  graph.nodes.find((node) => node.type === type && predicate(node.id))!.id;

describe('Installed page markup', () => {
  test('the page itself renders (disconnected) without a backend', async () => {
    await i18n.changeLanguage('en');
    const html = renderToStaticMarkup(createElement(InstalledPage));
    expect(html).toContain('<h1>Installed</h1>');
    expect(html).toContain('Connect to the proxy to see what is installed.');
  });

  test('header shows counts per type, Problems, a Refresh button and no action buttons', async () => {
    await i18n.changeLanguage('en');
    const problems = collectProblems(graph);
    const html = render((labels) =>
      createElement(InstalledHeader, {
        graph,
        labels,
        view: 'map',
        catalogType: 'skill',
        problemCount: problems.length,
        refreshing: false,
        disabled: false,
        onRefresh: () => {},
        onOpenCatalog: () => {},
        onViewChange: () => {},
        onShowProblems: () => {},
      })
    );
    expect(html).toContain('Scanned');
    expect(html).toContain('Refresh');
    expect(html).toContain('Skills');
    expect(html).toContain(`<b>${graph.typeCounts.skill}</b>`);
    expect(html).toContain('Problems');
    // The unknown node type renders as its raw code.
    expect(html).toContain('widget');
    expect(html).not.toMatch(/Turn off|Remove server|Delete old copies|Apply/);
  });

  test('tree groups roots, shows counts and load dots, and lists apps that are not installed', async () => {
    await i18n.changeLanguage('en');
    const root = graph.roots.find((id) => graph.byId.get(id)!.group === 'marketplaces')!;
    const html = render((labels) =>
      createElement(TreePane, {
        graph,
        labels,
        selectedId: root,
        open: new Set([root]),
        onSelect: () => {},
        onToggle: () => {},
      })
    );
    expect(html).toContain('role="tree"');
    expect(html).toContain('GitHub marketplaces');
    expect(html).toContain('claude.ai sync');
    expect(html).toContain('Local config');
    expect(html).toContain('Apps not installed');
    expect(html).toContain('Cursor');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('Claude Code: Loads');
  });

  test('plugin detail: chain, brings in, five load cards with reasons, facts, children', async () => {
    await i18n.changeLanguage('en');
    const id = 'pl:superpowers@claude-plugins-official';
    const node = graph.byId.get(id)!;
    const html = render((labels) =>
      createElement(DetailPane, { graph, node, labels, onSelect: () => {} })
    );
    expect(html).toContain('claude-plugins-official');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('Everything it brings in');
    expect(html).toContain('Where it loads');
    for (const app of ['Claude Code', 'T3 Code', 'Claude Desktop', 'Codex', 'VS Code']) {
      expect(html).toContain(app);
    }
    expect(html).toContain('Enabled in settings.json');
    expect(html).toContain('Claude Desktop doesn&#x27;t load Claude Code plugins');
    expect(html).toContain('Not applicable');
    expect(html).toContain('Facts');
    expect(html).toContain('Skills · ');
    expect(html).toContain('Context cost');
    // v2: the actions block lists every op; the blocked one says why.
    expect(html).toContain('<h3>Actions</h3>');
    expect(html).toContain('Turn off');
    expect(html).toContain('Already on');
  });

  test('marketplace detail lists the offered catalogue, installed first, paginated', async () => {
    await i18n.changeLanguage('en');
    const node = graph.byId.get(idOf('marketplace', (value) => value.includes('claude-plugins')))!;
    const html = render((labels) =>
      createElement(DetailPane, { graph, node, labels, onSelect: () => {} })
    );
    expect(html).toContain('Marketplace catalogue');
    expect(html).toContain('Offered: ');
    expect(html).toContain('Page 1 of 2');
    expect(html.indexOf('>Installed<')).toBeGreaterThan(-1);
    expect(html.indexOf('Available')).toBeGreaterThan(html.indexOf('>Installed<'));
  });

  test('flags and duplicates render translated, with the also-set-up table', async () => {
    await i18n.changeLanguage('en');
    const node = graph.nodes.find(
      (candidate) => candidate.dupes.length > 0 && candidate.type === 'mcp'
    )!;
    const html = render((labels) =>
      createElement(DetailPane, { graph, node, labels, onSelect: () => {} })
    );
    expect(html).toContain('Set up more than once');
    expect(html).toContain('Also set up as');
  });

  test('unknown codes and missing data still render', async () => {
    await i18n.changeLanguage('en');
    const node = graph.byId.get('future:widget')!;
    const html = render((labels) =>
      createElement(DetailPane, { graph, node, labels, onSelect: () => {} })
    );
    expect(html).toContain('widget');
    expect(html).toContain('brand_new_reason');
    expect(html).toContain('brand_new_flag');
    expect(html).toContain('shiny_new_fact');
    expect(html).toContain('Unavailable');
    expect(html).toContain('mcp:does-not-exist');
  });

  test('problems ribbon shows one card per problem and is a button list', async () => {
    await i18n.changeLanguage('en');
    const problems = collectProblems(graph);
    const html = render((labels) =>
      createElement(ProblemsRibbon, { problems, labels, selectedId: null, onSelect: () => {} })
    );
    expect(html.match(/<button/g)?.length).toBe(problems.length);
    expect(html).toContain('Heavy marketplace');
  });

  test('an empty problems list says so instead of vanishing', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(ProblemsRibbon, { problems: [], labels, selectedId: null, onSelect: () => {} })
    );
    expect(html).toContain('No problems found.');
  });

  test('catalog of skills: columns, provider, search box', async () => {
    await i18n.changeLanguage('en');
    const html = render((labels) =>
      createElement(CatalogView, { graph, type: 'skill', labels, onSelect: () => {} })
    );
    for (const column of ['Provided by', 'Comes from', 'Loads in', 'Context cost', 'About']) {
      expect(html).toContain(column);
    }
    expect(html).toContain('type="search"');
    expect(html).toContain('Showing ');
  });

  test('renders in every locale without raw keys leaking', async () => {
    const node = graph.byId.get('pl:superpowers@claude-plugins-official')!;
    for (const locale of ['en', 'ko', 'ru', 'vi', 'zh-CN', 'zh-TW', 'tr']) {
      await i18n.changeLanguage(locale);
      const html = render((labels) =>
        createElement(
          'div',
          null,
          createElement(DetailPane, { graph, node, labels, onSelect: () => {} }),
          createElement(CatalogView, { graph, type: 'mcp', labels, onSelect: () => {} })
        )
      );
      expect(html).not.toMatch(/installed\.[a-z_]+\./);
      expect(html.length).toBeGreaterThan(2000);
    }
  });
});
