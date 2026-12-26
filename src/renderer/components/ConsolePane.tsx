import React, { useEffect, useRef } from 'react';
import type { ConsoleLogEntry } from '../../shared/types';

interface ConsolePaneProps {
  commandPreview: string;
  logs: ConsoleLogEntry[];
  onClearLogs: () => void;
}

export const ConsolePane: React.FC<ConsolePaneProps> = ({
  commandPreview,
  logs,
  onClearLogs,
}) => {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [logs.length]);

  return (
    <div className="console-box">
      <div>
        <div className="inspector-section-title">
          <span>COMPILED PIPELINE COMMAND PREVIEW</span>
          <span>LIVE</span>
        </div>
        <div className="cmd-preview-box">{commandPreview || '—'}</div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="inspector-section-title" style={{ marginBottom: 0 }}>
          <span>ENGINE TELEMETRY STREAM ({logs.length})</span>
          <button className="btn btn-sm btn-ghost" onClick={onClearLogs}>
            CLEAR LOG
          </button>
        </div>

        <div className="log-stream">
          {logs.length === 0 ? (
            <div style={{ color: 'var(--text-dim)' }}>
              Awaiting pipeline execution. Commands &amp; FFmpeg output stream here live.
            </div>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="log-line">
                <span className="log-time">{entry.timestamp}</span>
                <span className={`log-${entry.level}`}>{entry.text}</span>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      </div>
    </div>
  );
};
