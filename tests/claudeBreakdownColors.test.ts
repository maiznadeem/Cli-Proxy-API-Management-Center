import { beforeAll, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { ClaudeWeekBreakdown } from '@/features/quota/providers/claude/ClaudeWeekBreakdown';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

const render = (rows: { key: string; label: string; percent: number }[]) =>
  renderToStaticMarkup(
    createElement(ClaudeWeekBreakdown, {
      breakdown: { asOfMs: null, usedPercent: 90, rows },
      classes: {} as never,
    })
  );

// Code and Cowork keep their colour on every account, whichever is larger.
describe('week breakdown colours follow the surface, not the rank', () => {
  test('the same surface is tagged the same way in either order', () => {
    const codeFirst = render([
      { key: 'claude_code', label: 'Claude Code', percent: 90 },
      { key: 'cowork', label: 'Cowork', percent: 10 },
    ]);
    const coworkFirst = render([
      { key: 'cowork', label: 'Cowork', percent: 90 },
      { key: 'claude_code', label: 'Claude Code', percent: 10 },
    ]);
    for (const markup of [codeFirst, coworkFirst]) {
      expect(markup).toContain('data-surface="claude_code"');
      expect(markup).toContain('data-surface="cowork"');
      expect(markup).not.toContain('data-rank');
    }
  });

  test('each surface has its own colour token in every theme', async () => {
    const styles = await Bun.file(
      'src/features/quota/providers/claude/ClaudeCredits.module.scss'
    ).text();
    expect(styles).toContain('var(--surface-code)');
    expect(styles).toContain('var(--surface-cowork)');
    const themes = await Bun.file('src/styles/themes.scss').text();
    for (const token of ['--surface-code:', '--surface-cowork:', '--surface-chat:']) {
      expect(themes.split(token).length - 1).toBe(3);
    }
  });
});
