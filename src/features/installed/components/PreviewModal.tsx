import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { installedApi, readActionError } from '@/services/api/installed';
import type { InstalledActionPlan, InstalledApplyResult } from '@/types/installed';
import { formatCommand, parseDiff } from '../model/actions';
import { KNOWN_CODES } from '../model/labels';
import {
  actionSummary,
  describeActionError,
  phaseAfterApplyError,
  restartText,
  type ActionRequest,
  type PreviewPhase,
} from '../model/preview';
import type { Labels } from './useLabels';
import styles from '../InstalledPage.module.scss';

interface PreviewModalProps {
  request: ActionRequest;
  labels: Labels;
  onClose: () => void;
  /** Called once the backend answered an apply (ok or command failure) with a backup id. */
  onApplied: (request: ActionRequest, result: InstalledApplyResult) => void;
  /** Test seam: the first phase to show without calling the backend. */
  initialPhase?: PreviewPhase;
}

/**
 * Preview, then apply. Opens on a fresh preview; Apply sends the plan id. If a file changed after
 * the preview the backend writes nothing and answers 409 `changed_since_preview`; the modal says
 * so and offers a new preview instead of retrying the stale plan.
 */
export function PreviewModal({
  request,
  labels,
  onClose,
  onApplied,
  initialPhase,
}: PreviewModalProps) {
  const { t } = labels;
  const [phase, setPhase] = useState<PreviewPhase>(initialPhase ?? { kind: 'loading' });
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const preview = useCallback(async () => {
    setPhase({ kind: 'loading' });
    try {
      const plan = await installedApi.preview(request.node.id, request.op, request.scope);
      if (alive.current) setPhase({ kind: 'ready', plan });
    } catch (err) {
      if (alive.current) setPhase({ kind: 'error', error: readActionError(err) });
    }
  }, [request]);

  useEffect(() => {
    if (!initialPhase) void preview();
  }, [initialPhase, preview]);

  const apply = async (plan: InstalledActionPlan) => {
    setPhase({ kind: 'applying', plan });
    try {
      const result = await installedApi.apply(plan.planId);
      if (!alive.current) return;
      onApplied(request, result);
      if (result.ok) onClose();
      else setPhase({ kind: 'failed', plan, result });
    } catch (err) {
      if (!alive.current) return;
      setPhase(phaseAfterApplyError(readActionError(err)));
    }
  };

  const busy = phase.kind === 'loading' || phase.kind === 'applying';
  const plan = phase.kind === 'ready' || phase.kind === 'applying' ? phase.plan : null;

  const footer = (
    <>
      <Button variant="ghost" onClick={onClose} disabled={phase.kind === 'applying'}>
        {phase.kind === 'failed' ? t('installed.preview.close') : t('installed.preview.cancel')}
      </Button>
      {(phase.kind === 'stale' || phase.kind === 'error') && (
        <Button variant="secondary" onClick={() => void preview()}>
          {t('installed.preview.again')}
        </Button>
      )}
      {(phase.kind === 'ready' || phase.kind === 'applying' || phase.kind === 'loading') && (
        <Button
          variant={request.op === 'remove' ? 'danger' : 'primary'}
          onClick={() => plan && void apply(plan)}
          loading={phase.kind === 'applying'}
          disabled={!plan || busy}
        >
          {t('installed.preview.apply')}
        </Button>
      )}
    </>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={t('installed.preview.title')}
      width={720}
      closeDisabled={phase.kind === 'applying'}
      footer={footer}
    >
      <div className={styles.preview}>
        <p className={styles.previewSummary}>{actionSummary(labels, request)}</p>
        {phase.kind === 'loading' && (
          <p className={styles.muted} aria-live="polite">
            {t('installed.preview.loading')}
          </p>
        )}
        {phase.kind === 'stale' && (
          <p className={styles.previewAlert} role="alert">
            {t('installed.preview.stale')}
          </p>
        )}
        {phase.kind === 'error' && (
          <p className={styles.previewAlert} role="alert">
            {describeActionError(labels, phase.error)}
          </p>
        )}
        {plan && <PlanBody plan={plan} labels={labels} />}
        {phase.kind === 'failed' && (
          <>
            <p className={styles.previewAlert} role="alert">
              {labels.actionError(phase.result.error || 'command_failed')}
            </p>
            <OutputBlock output={phase.result.output} labels={labels} />
            <p className={styles.previewNote}>{t('installed.preview.failed_backup')}</p>
          </>
        )}
      </div>
    </Modal>
  );
}

export function PlanBody({ plan, labels }: { plan: InstalledActionPlan; labels: Labels }) {
  const { t } = labels;
  const kindKey = (KNOWN_CODES.plan_kind as readonly string[]).includes(plan.kind)
    ? `installed.preview.kind_${plan.kind}`
    : null;
  return (
    <>
      <p className={styles.previewKind}>
        {kindKey ? t(kindKey) : t('installed.preview.kind_other', { kind: plan.kind || '—' })}
      </p>

      {plan.command.length > 0 && (
        <pre className={styles.commandBlock}>
          <code>{formatCommand(plan.command)}</code>
        </pre>
      )}

      {plan.files.length > 0 && (
        <ul className={styles.planFiles}>
          {plan.files.map((file) => (
            <li key={file.path} className={styles.planFile}>
              <span className={styles.mono}>{file.path}</span>
              {plan.kind === 'edit' &&
                (file.diff ? (
                  <DiffBlock diff={file.diff} labels={labels} />
                ) : (
                  <span className={styles.faint}>{t('installed.preview.no_diff')}</span>
                ))}
            </li>
          ))}
        </ul>
      )}
      {plan.files.length === 0 && plan.kind !== 'edit' && (
        <p className={styles.faint}>{t('installed.preview.no_files')}</p>
      )}

      {plan.warnings.length > 0 && (
        <ul className={styles.previewWarnings}>
          {plan.warnings.map((code) => (
            <li key={code}>{labels.warning(code)}</li>
          ))}
        </ul>
      )}

      <dl className={styles.previewFacts}>
        <div>
          <dt>{t('installed.preview.restart_label')}</dt>
          <dd>{restartText(labels, plan.restart)}</dd>
        </div>
        <div>
          <dt>{t('installed.preview.backup_label')}</dt>
          <dd>
            {plan.kind === 'move'
              ? t('installed.preview.backup_move')
              : t('installed.preview.backup_note')}
          </dd>
        </div>
      </dl>
    </>
  );
}

/** Unified diff as text, one span per line; + green, - red, @@ accent. Never parsed as HTML. */
export function DiffBlock({ diff, labels }: { diff: string; labels: Labels }) {
  const lines = parseDiff(diff);
  return (
    <pre className={styles.diff} aria-label={labels.t('installed.preview.diff_label')}>
      <code>
        {lines.map((line, index) => (
          <span key={index} className={`${styles.diffLine} ${styles[`diff_${line.kind}`]}`}>
            {line.text || ' '}
            {'\n'}
          </span>
        ))}
      </code>
    </pre>
  );
}

function OutputBlock({ output, labels }: { output: string; labels: Labels }) {
  if (!output) return <p className={styles.faint}>{labels.t('installed.preview.no_output')}</p>;
  return (
    <pre className={styles.commandBlock} aria-label={labels.t('installed.preview.output_label')}>
      <code>{output}</code>
    </pre>
  );
}
