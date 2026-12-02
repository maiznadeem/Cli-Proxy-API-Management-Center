const KNOWN_TYPE_COLORS = new Set([
  'source',
  'marketplace',
  'plugin',
  'skill',
  'agent',
  'command',
  'hook',
  'mcp',
  'extension',
]);

export const typeColor = (type: string): string =>
  `var(--inst-t-${KNOWN_TYPE_COLORS.has(type) ? type : 'other'})`;
