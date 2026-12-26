import React from 'react';
import { FolderOpen, Square, Trash2 } from 'lucide-react';
import type { RippieJob } from '../../shared/types';

interface QueueViewProps {
  jobs: RippieJob[];
  onAbort: (jobId: string) => void;
  onRemove: (jobId: string) => void;
  onClearFinished: () => void;
  onReveal: (targetPath: string) => void;
}

export const QueueView: React.FC<QueueViewProps> = ({
  jobs,
  onAbort,
  onRemove,
  onClearFinished,
  onReveal,
}) => {
  const hasFinished = jobs.some(
    (j) => j.status === 'done' || j.status === 'error' || j.status === 'aborted'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div className="metric-label" style={{ marginBottom: 6 }}>
            M·03 · EXECUTION QUEUE
          </div>
          <div style={{ fontSize: 16, fontWeight: 300, letterSpacing: '0.06em' }}>
            Active &amp; Completed Pipelines
          </div>
        </div>
        {hasFinished && (
          <button className="btn btn-sm btn-ghost" onClick={onClearFinished}>
            CLEAR FINISHED
          </button>
        )}
      </div>

      {jobs.length === 0 ? (
        <div
          className="data-card"
          style={{
            minHeight: 180,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            color: 'var(--text-muted)',
            borderStyle: 'dashed',
          }}
        >
          <div style={{ fontSize: 10, letterSpacing: '0.2em' }}>QUEUE IS EMPTY</div>
          <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
            Queue jobs from M·01 YOUTUBE or M·02 CONVERTER to monitor progress here.
          </div>
        </div>
      ) : (
        <div className="data-table">
          {jobs.map((job) => {
            const isActive = job.status === 'downloading' || job.status === 'encoding';
            const isQueued = job.status === 'queued';

            return (
              <div
                key={job.id}
                className="data-row"
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: 11,
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 9,
                          padding: '1px 6px',
                          border: '1px solid var(--border-mid)',
                          color: 'var(--text-secondary)',
                          letterSpacing: '0.12em',
                          flexShrink: 0,
                        }}
                      >
                        {job.kind === 'youtube' ? 'YT' : 'CV'} · {job.settings.preset.toUpperCase()}
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={job.label}
                      >
                        {job.label}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 10,
                        color:
                          job.status === 'error'
                            ? 'var(--status-err)'
                            : 'var(--text-muted)',
                        marginTop: 4,
                      }}
                    >
                      {job.phaseLabel}
                      {job.speed ? ` · ${job.speed}` : ''}
                      {job.eta && isActive ? ` · ETA ${job.eta}` : ''}
                      {job.error ? ` — ${job.error}` : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: 11,
                        color:
                          job.status === 'error'
                            ? 'var(--status-err)'
                            : 'var(--text-primary)',
                        minWidth: 38,
                        textAlign: 'right',
                      }}
                    >
                      {job.progress}%
                    </span>

                    {job.status === 'done' && (job.outputPath || job.outputDir) && (
                      <button
                        className="btn btn-sm"
                        onClick={() => onReveal(job.outputPath || job.outputDir)}
                      >
                        <FolderOpen size={11} strokeWidth={1.4} />
                        REVEAL
                      </button>
                    )}

                    {(isActive || isQueued) && (
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => onAbort(job.id)}
                      >
                        <Square size={10} strokeWidth={1.5} />
                        ABORT
                      </button>
                    )}

                    {!isActive && (
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => onRemove(job.id)}
                        aria-label="Remove job"
                      >
                        <Trash2 size={11} strokeWidth={1.4} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${job.progress}%`,
                      background:
                        job.status === 'error' ? 'var(--status-err)' : 'var(--border-bright)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
