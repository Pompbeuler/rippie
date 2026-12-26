import React from 'react';
import { formatTimecode, isTrimActive } from '../../shared/timecode';
import type { RippieJob, TranscodeSettings } from '../../shared/types';

interface BottomStatusDockProps {
  jobs: RippieJob[];
  settings: TranscodeSettings;
  outputDir: string;
  onAbort: (jobId: string) => void;
  onOpenOutput: (targetPath: string) => void;
}

function summarizePipeline(settings: TranscodeSettings): string {
  const trimTag = isTrimActive(settings)
    ? ` · ${formatTimecode(settings.trimStartSec ?? 0)}–${settings.trimEndSec !== null ? formatTimecode(settings.trimEndSec) : 'END'}`
    : '';
  switch (settings.preset) {
    case 'mp3':
      return `MP3 · ${settings.mp3Quality.toUpperCase()}${trimTag}`;
    case 'mp4_direct':
      return `MP4 · DIRECT COPY${trimTag}`;
    case 'hap_q':
      return `${settings.hapFormat.toUpperCase()} · ${settings.hapChunks} CHUNKS${trimTag}`;
    case 'prores': {
      const p: Record<string, string> = {
        '0': 'PROXY',
        '1': 'LT',
        '2': '422',
        '3': '422 HQ',
        '4': '4444',
      };
      return `PRORES ${p[settings.proresProfile] ?? '422'}${trimTag}`;
    }
    case 'h264':
      return `H.264 · ${settings.rateControl === 'crf' ? `CRF ${settings.crf}` : `${settings.videoBitrateMbps}M`}${trimTag}`;
    case 'h265':
      return `H.265 · ${settings.rateControl === 'crf' ? `CRF ${settings.crf}` : `${settings.videoBitrateMbps}M`}${trimTag}`;
  }
}

export const BottomStatusDock: React.FC<BottomStatusDockProps> = ({
  jobs,
  settings,
  outputDir,
  onAbort,
  onOpenOutput,
}) => {
  const activeJob =
    jobs.find((j) => j.status === 'downloading' || j.status === 'encoding') ?? null;
  const lastDoneJob = jobs.find((j) => j.status === 'done') ?? null;

  const stateText = activeJob
    ? activeJob.status === 'downloading'
      ? 'DOWNLOADING'
      : 'ENCODING'
    : 'STANDBY';

  return (
    <footer className="status-dock">
      <div className="dock-cell">
        <span className="dock-label">STATE</span>
        <span className="dock-value">{stateText}</span>
      </div>

      <div className="dock-cell">
        <span className="dock-label">ACTIVE JOB</span>
        <span className="dock-value" title={activeJob?.label ?? ''}>
          {activeJob ? activeJob.label : 'IDLE · READY FOR INPUT'}
        </span>
      </div>

      <div className="dock-cell">
        <span className="dock-label">PIPELINE</span>
        <span className="dock-value">
          {activeJob ? summarizePipeline(activeJob.settings) : summarizePipeline(settings)}
        </span>
      </div>

      <div className="dock-cell">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            width: '100%',
            alignItems: 'center',
          }}
        >
          <span className="dock-label">PROGRESS</span>
          <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
            {activeJob
              ? `${activeJob.progress}%${activeJob.speed ? ` · ${activeJob.speed}` : ''}`
              : '0%'}
          </span>
        </div>
        <div className="progress-track" style={{ marginTop: 4 }}>
          <div className="progress-fill" style={{ width: `${activeJob?.progress ?? 0}%` }} />
        </div>
      </div>

      <div className="dock-cell">
        <span className="dock-label">ETA</span>
        <span className="dock-value">{activeJob?.eta ?? '--:--'}</span>
      </div>

      <div className="dock-cell">
        {activeJob ? (
          <button
            className="btn btn-sm btn-danger"
            onClick={() => onAbort(activeJob.id)}
          >
            ABORT
          </button>
        ) : (
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => onOpenOutput(lastDoneJob?.outputPath || outputDir)}
          >
            OPEN OUT
          </button>
        )}
      </div>
    </footer>
  );
};
