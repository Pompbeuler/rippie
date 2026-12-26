import React from 'react';
import type {
  AppUpdateStatus,
  AppView,
  EngineStatus,
  EngineUpdateStatus,
  RippieJob,
} from '../../shared/types';

interface TopTelemetryBarProps {
  engine: EngineStatus | null;
  updateStatus: EngineUpdateStatus | null;
  appUpdate: AppUpdateStatus | null;
  jobs: RippieJob[];
  outputDir: string;
  onPickOutputDir: () => void;
  onInstallAppUpdate: () => void;
  onOpenExternal: (url: string) => void;
  onNavigate: (view: AppView) => void;
}

function shortFolderName(fullPath: string): string {
  if (!fullPath) return 'NOT SET';
  const normalized = fullPath.replace(/[/\\]+$/, '');
  const parts = normalized.split(/[/\\]/);
  return parts[parts.length - 1] || normalized;
}

export const TopTelemetryBar: React.FC<TopTelemetryBarProps> = ({
  engine,
  updateStatus,
  appUpdate,
  jobs,
  outputDir,
  onPickOutputDir,
  onInstallAppUpdate,
  onOpenExternal,
  onNavigate,
}) => {
  const activeCount = jobs.filter(
    (j) => j.status === 'downloading' || j.status === 'encoding' || j.status === 'queued'
  ).length;

  const hwLabel = engine
    ? engine.encoders.h264[0]
      ? engine.encoders.h264[0].toUpperCase()
      : 'CPU'
    : '...';

  return (
    <header className="telemetry-bar">
      <div className="telemetry-brand">RIPPIE</div>

      <div className="telemetry-metrics">
        <div className="metric-item clickable" onClick={() => onNavigate('engine')}>
          <span className="metric-label">FFMPEG</span>
          <span className={`metric-value ${engine && !engine.binaries.ffmpeg.path ? 'err' : ''}`}>
            {engine
              ? engine.binaries.ffmpeg.path
                ? engine.binaries.ffmpeg.source.toUpperCase()
                : 'MISSING'
              : '...'}
          </span>
        </div>

        <div className="metric-item clickable" onClick={() => onNavigate('engine')}>
          <span className="metric-label">YT-DLP</span>
          <span className={`metric-value ${engine && !engine.binaries.ytdlp.path ? 'err' : ''}`}>
            {updateStatus?.state === 'updating'
              ? 'UPDATING...'
              : updateStatus?.state === 'checking'
                ? 'CHECKING...'
                : engine
                  ? engine.binaries.ytdlp.path
                    ? engine.binaries.ytdlp.version || 'OK'
                    : 'MISSING'
                  : '...'}
          </span>
        </div>

        <div className="metric-item">
          <span className="metric-label">HW ENGINE</span>
          <span className="metric-value">{hwLabel}</span>
        </div>

        <div className="metric-item clickable" onClick={() => onNavigate('queue')}>
          <span className="metric-label">QUEUE</span>
          <span className="metric-value">
            {String(activeCount).padStart(2, '0')} ACTIVE · {String(jobs.length).padStart(2, '0')} TOTAL
          </span>
        </div>

        <div
          className="metric-item clickable"
          onClick={onPickOutputDir}
          title={outputDir}
        >
          <span className="metric-label">OUTPUT DIR</span>
          <span className="metric-value">{shortFolderName(outputDir)}</span>
        </div>
      </div>

      <div className="telemetry-actions">
        {appUpdate?.state === 'downloaded' && (
          <button className="btn btn-sm btn-primary" onClick={onInstallAppUpdate}>
            INSTALL v{appUpdate.latestVersion}
          </button>
        )}
        {appUpdate?.state === 'available' && appUpdate.releaseUrl && (
          <button
            className="btn btn-sm btn-primary"
            onClick={() => onOpenExternal(appUpdate.releaseUrl!)}
          >
            GET v{appUpdate.latestVersion}
          </button>
        )}
        <button className="btn btn-sm btn-ghost" onClick={() => onNavigate('welcome')}>
          ENTRANCE
        </button>
        <button className="btn btn-sm" onClick={() => onNavigate('engine')}>
          ENGINE
        </button>
      </div>
    </header>
  );
};
