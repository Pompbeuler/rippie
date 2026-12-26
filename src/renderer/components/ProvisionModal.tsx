import React from 'react';
import type { EngineStatus, ProvisionProgress } from '../../shared/types';

interface ProvisionModalProps {
  engine: EngineStatus;
  progress: ProvisionProgress | null;
  busy: boolean;
  onStartProvision: () => void;
  onDismiss: () => void;
  onOpenSettings: () => void;
}

export const ProvisionModal: React.FC<ProvisionModalProps> = ({
  engine,
  progress,
  busy,
  onStartProvision,
  onDismiss,
  onOpenSettings,
}) => {
  const rows = [
    { label: 'FFMPEG (GPL · HAP / PRORES / H264 / H265)', info: engine.binaries.ffmpeg },
    { label: 'FFPROBE (MEDIA TELEMETRY)', info: engine.binaries.ffprobe },
    { label: 'YT-DLP (YOUTUBE EXTRACTOR)', info: engine.binaries.ytdlp },
  ];

  return (
    <div className="modal-overlay">
      <div className="modal-panel">
        <div>
          <div className="metric-label" style={{ marginBottom: 6 }}>
            FIRST-RUN ENGINE PROVISIONING · {engine.platform.toUpperCase()} ({engine.arch.toUpperCase()})
          </div>
          <div style={{ fontSize: 18, fontWeight: 300, letterSpacing: '0.06em' }}>
            Required binaries missing
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 8 }}>
            Rippie can automatically download the official static builds for your system into its
            local app folder so everything works immediately out of the box.
          </p>
        </div>

        <div className="data-table">
          {rows.map((r) => (
            <div key={r.label} className="data-row">
              <div style={{ fontSize: 10, letterSpacing: '0.1em', color: 'var(--text-secondary)' }}>
                {r.label}
              </div>
              <div
                style={{
                  fontSize: 10,
                  letterSpacing: '0.14em',
                  color: r.info.path ? 'var(--text-primary)' : 'var(--status-err)',
                }}
              >
                {r.info.path ? `OK · ${r.info.source.toUpperCase()}` : 'MISSING'}
              </div>
            </div>
          ))}
        </div>

        {progress && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                color: progress.stage === 'error' ? 'var(--status-err)' : 'var(--text-secondary)',
              }}
            >
              <span>{progress.message}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost" disabled={busy} onClick={onOpenSettings}>
              SET PATHS MANUALLY
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={onDismiss}>
              LATER
            </button>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={onStartProvision}>
            {busy ? 'INSTALLING...' : 'AUTO-INSTALL MISSING'}
          </button>
        </div>
      </div>
    </div>
  );
};
