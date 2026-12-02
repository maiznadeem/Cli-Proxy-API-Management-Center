import { forwardRef } from 'react';
import { describeFlag } from '../model/labels';
import type { ProblemItem } from '../model/graph';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

interface ProblemsRibbonProps {
  problems: readonly ProblemItem[];
  labels: Labels;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** One card per problem (duplicates collapsed per family), worst first. */
export const ProblemsRibbon = forwardRef<HTMLElement, ProblemsRibbonProps>(function ProblemsRibbon(
  { problems, labels, selectedId, onSelect },
  ref
) {
  const { t } = labels;
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={styles.problems}
      aria-label={t('installed.problems_label')}
    >
      {problems.length === 0 ? (
        <p className={styles.noProblems}>{t('installed.problems_none')}</p>
      ) : (
        <ul className={styles.problemList}>
          {problems.map((problem) => {
            const isDuplicate = problem.code === 'duplicate';
            const text = describeFlag(labels, problem.flag, {
              count: isDuplicate ? problem.count : undefined,
              family: isDuplicate ? problem.title : undefined,
            });
            const level = t(`installed.levels.${problem.level}`);
            return (
              <li key={problem.key}>
                <button
                  type="button"
                  className={`${styles.problemCard} ${styles[`level_${problem.level}`]} ${
                    selectedId !== null && problem.nodeIds.includes(selectedId)
                      ? styles.problemCardOn
                      : ''
                  }`}
                  onClick={() => onSelect(problem.nodeId)}
                  title={`${level}: ${text.title}`}
                >
                  <span className={styles.problemTitle}>
                    <span className={styles.srOnly}>{level}: </span>
                    {problem.title}
                  </span>
                  <span className={styles.problemSub}>
                    {text.title}
                    {text.body ? ` · ${text.body}` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
});
