import { DOT_APPS, formatCount } from '../model/labels';
import { typeColor } from '../model/typeColor';
import type { Labels } from './useLabels';
import { worstLevel, type TypeCounts, orderedTypes } from '../model/graph';
import type { InstalledHealth, InstalledNode } from '@/types/installed';
import styles from '../InstalledPage.module.scss';

export function TypeDot({ type }: { type: string }) {
  return <span className={styles.typeDot} style={{ background: typeColor(type) }} aria-hidden />;
}

export function TypeBadge({ type, labels }: { type: string; labels: Labels }) {
  return (
    <span className={styles.typeBadge} style={{ color: typeColor(type) }}>
      {labels.type(type)}
    </span>
  );
}

export function FlagDot({ node, labels }: { node: InstalledNode; labels: Labels }) {
  const level = worstLevel(node);
  if (!level) return null;
  return (
    <span
      className={`${styles.flagDot} ${styles[`level_${level}`]}`}
      role="img"
      aria-label={labels.t(`installed.levels.${level}`)}
      title={labels.t(`installed.levels.${level}`)}
    />
  );
}

/** Three tiny dots: Claude Code, T3, Desktop. */
export function LoadDots({ node, labels }: { node: InstalledNode; labels: Labels }) {
  const summary = DOT_APPS.map(
    (app) => `${labels.app(app)}: ${labels.loadState(node.loads[app] ?? 'na')}`
  ).join(' · ');
  return (
    <span className={styles.loadDots} role="img" aria-label={summary} title={summary}>
      {DOT_APPS.map((app) => (
        <i key={app} className={styles[`load_${node.loads[app] ?? 'na'}`]} />
      ))}
    </span>
  );
}

/** "Skills 3 · Hooks 1" for a set of per-type counts; "None" when empty. */
export function CountsText({ counts, labels }: { counts: Readonly<TypeCounts>; labels: Labels }) {
  const types = orderedTypes(counts);
  if (types.length === 0) return <>{labels.none}</>;
  return (
    <>
      {types
        .map((type) => `${labels.typePlural(type)} ${formatCount(counts[type], labels.locale)}`)
        .join(' · ')}
    </>
  );
}

const HEALTH_TONES: ReadonlySet<string> = new Set([
  'ok',
  'auth_required',
  'failed',
  'timeout',
  'unsupported',
]);

/** MCP health badge; a server never checked reads "Not checked", an unknown status its raw code. */
export function HealthBadge({
  health,
  labels,
}: {
  health: InstalledHealth | undefined;
  labels: Labels;
}) {
  const status = health?.status ?? 'not_checked';
  const tone = HEALTH_TONES.has(status) ? status : 'not_checked';
  const text = labels.health(status);
  const detail = health?.errorCode ? `${text} · ${labels.healthError(health.errorCode)}` : text;
  return (
    <span className={`${styles.healthBadge} ${styles[`health_${tone}`]}`} title={detail}>
      <span className={styles.healthDot} aria-hidden />
      {text}
    </span>
  );
}

export function Unavailable({ labels }: { labels: Labels }) {
  return <span className={styles.faint}>{labels.unavailable}</span>;
}
