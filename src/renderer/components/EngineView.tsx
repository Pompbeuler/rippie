import React, { useState } from 'react';
import { Download, FolderOpen, RefreshCw } from 'lucide-react';
import type {
  AppSettings,
  AppUpdateStatus,
  EngineStatus,
  EngineUpdateStatus,
  ProvisionProgress,
} from '../../shared/types';

interface EngineViewProps {
  engine: EngineStatus | null;
  settings: AppSettings;
  provisionProgress: ProvisionProgress | null;
  provisioning: boolean;
  updateStatus: EngineUpdateStatus | null;
  appUpdate: AppUpdateStatus | null;
  onProvision: () => void;
  onRefreshEngine: () => void;
  onCheckUpdates: () => Promise<void>;
  onInstallAppUpdate: () => void;
  onOpenExternal: (url: string) => void;
  onUpdateYtdlp: () => Promise<string>;
  onSaveSettings: (patch: Partial<AppSettings>) => void;
  onPickDefaultOutputDir: () => void;
}

export const EngineView: React.FC<EngineViewProps> = ({
  engine,
  settings,
  provisionProgress,
  provisioning,
  updateStatus,
  appUpdate,
  onProvision,
  onRefreshEngine,
  onCheckUpdates,
  onInstallAppUpdate,
  onOpenExternal,
  onUpdateYtdlp,
  onSaveSettings,
  onPickDefaultOutputDir,
}) => {
  const [updatingYtdlp, setUpdatingYtdlp] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [ytdlpMsg, setYtdlpMsg] = useState<string | null>(null);

  const handleCheckAll = async () => {
    setCheckingAll(true);
    try {
      await onCheckUpdates();
    } finally {
      setCheckingAll(false);
    }
  };

  const handleUpdateYtdlp = async () => {
    setUpdatingYtdlp(true);
    setYtdlpMsg(null);
    try {
      const msg = await onUpdateYtdlp();
      setYtdlpMsg(msg);
    } finally {
      setUpdatingYtdlp(false);
    }
  };

  const handlePickBin = async (
    key: 'customFfmpegPath' | 'customFfprobePath' | 'customYtdlpPath',
    title: string
  ) => {
    const picked = await window.rippie.pickExecutable(title);
    if (picked) {
      onSaveSettings({ [key]: picked });
    }
  };

  const binaries = engine
    ? [
        {
          label: 'FFMPEG',
          info: engine.binaries.ffmpeg,
          customKey: 'customFfmpegPath' as const,
          customVal: settings.customFfmpegPath,
        },
        {
          label: 'FFPROBE',
          info: engine.binaries.ffprobe,
          customKey: 'customFfprobePath' as const,
          customVal: settings.customFfprobePath,
        },
        {
          label: 'YT-DLP',
          info: engine.binaries.ytdlp,
          customKey: 'customYtdlpPath' as const,
          customVal: settings.customYtdlpPath,
        },
      ]
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div className="metric-label" style={{ marginBottom: 6 }}>
            M·04 · ENGINE &amp; DEPENDENCY MANAGER
          </div>
          <div style={{ fontSize: 16, fontWeight: 300, letterSpacing: '0.06em' }}>
            Cross-Platform Binaries &amp; Hardware Encoders
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn btn-sm"
            disabled={checkingAll || updateStatus?.state === 'checking' || updateStatus?.state === 'updating'}
            onClick={() => void handleCheckAll()}
          >
            <RefreshCw size={11} strokeWidth={1.5} />
            {checkingAll || updateStatus?.state === 'updating'
              ? 'UPDATING...'
              : 'CHECK UPDATES'}
          </button>
          <button className="btn btn-sm btn-ghost" onClick={onRefreshEngine}>
            RE-SCAN
          </button>
          <button
            className="btn btn-sm btn-primary"
            disabled={provisioning}
            onClick={onProvision}
          >
            <Download size={11} strokeWidth={1.5} />
            {provisioning ? 'INSTALLING...' : 'AUTO-INSTALL MISSING'}
          </button>
        </div>
      </div>

      {updateStatus && (
        <div
          className="data-card"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 10,
            borderColor:
              updateStatus.state === 'error'
                ? '#5b3835'
                : updateStatus.state === 'updated'
                  ? 'var(--border-bright)'
                  : 'var(--border-hairline)',
          }}
        >
          <span
            style={{
              color:
                updateStatus.state === 'error'
                  ? 'var(--status-err)'
                  : 'var(--text-primary)',
            }}
          >
            AUTO-UPDATER · {updateStatus.message}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            {updateStatus.checkedAt
              ? new Date(updateStatus.checkedAt).toLocaleTimeString()
              : ''}
          </span>
        </div>
      )}

      {appUpdate && (
        <div
          className="data-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            borderColor:
              appUpdate.state === 'downloaded' || appUpdate.state === 'available'
                ? 'var(--border-bright)'
                : 'var(--border-hairline)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 10, color: 'var(--text-primary)' }}>
              RIPPIE APP (v{appUpdate.currentVersion}) · {appUpdate.message}
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {appUpdate.state === 'downloaded' && (
                <button className="btn btn-sm btn-primary" onClick={onInstallAppUpdate}>
                  RESTART &amp; INSTALL
                </button>
              )}
              {appUpdate.releaseUrl && (
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => onOpenExternal(appUpdate.releaseUrl!)}
                >
                  GITHUB RELEASES
                </button>
              )}
            </div>
          </div>
          {appUpdate.state === 'downloading' && (
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${appUpdate.percent}%` }} />
            </div>
          )}
        </div>
      )}

      {provisionProgress && (
        <div className="data-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
            <span>{provisionProgress.message}</span>
            <span>{provisionProgress.percent}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${provisionProgress.percent}%` }} />
          </div>
        </div>
      )}

      {/* Detected Binaries */}
      <div className="data-table">
        {binaries.map((b) => (
          <div
            key={b.label}
            className="data-row"
            style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 11, letterSpacing: '0.16em' }}>{b.label}</span>
                <span
                  style={{
                    fontSize: 9,
                    padding: '1px 6px',
                    border: '1px solid var(--border-mid)',
                    color: b.info.path ? 'var(--text-primary)' : 'var(--status-err)',
                  }}
                >
                  {b.info.path ? `${b.info.source.toUpperCase()} · ${b.info.version ?? 'OK'}` : 'MISSING'}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                {b.label === 'YT-DLP' && b.info.path && (
                  <button
                    className="btn btn-sm"
                    disabled={updatingYtdlp}
                    onClick={() => void handleUpdateYtdlp()}
                  >
                    {updatingYtdlp ? 'UPDATING...' : 'UPDATE (YT-DLP -U)'}
                  </button>
                )}
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => void handlePickBin(b.customKey, `Select ${b.label} executable`)}
                >
                  CUSTOM PATH
                </button>
                {b.customVal && (
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => onSaveSettings({ [b.customKey]: '' })}
                  >
                    RESET
                  </button>
                )}
              </div>
            </div>

            <div
              style={{
                fontSize: 10,
                color: 'var(--text-muted)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={b.info.path ?? 'Not found'}
            >
              {b.info.path || 'Not installed — click AUTO-INSTALL MISSING above.'}
            </div>
          </div>
        ))}
      </div>

      {ytdlpMsg && (
        <div className="cmd-preview-box" style={{ maxHeight: 90, overflowY: 'auto' }}>
          {ytdlpMsg}
        </div>
      )}

      {/* Hardware Capabilities */}
      {engine && (
        <div className="data-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="metric-label">DETECTED ENGINE CAPABILITIES</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 10 }}>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>HOST: </span>
              <span>
                {engine.platform.toUpperCase()} ({engine.arch.toUpperCase()})
              </span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>HAP / PRORES: </span>
              <span>
                {engine.encoders.hap ? 'HAP OK' : 'HAP N/A'} ·{' '}
                {engine.encoders.proresVideotoolbox
                  ? 'PRORES VIDEOTOOLBOX'
                  : engine.encoders.proresKs
                    ? 'PRORES_KS OK'
                    : 'PRORES N/A'}
              </span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>H.264 ENCODERS: </span>
              <span>{engine.encoders.h264.join(', ').toUpperCase()}</span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>H.265 ENCODERS: </span>
              <span>{engine.encoders.h265.join(', ').toUpperCase()}</span>
            </div>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
            MANAGED BIN DIR: {engine.managedBinDir}
          </div>
        </div>
      )}

      {/* App Preferences */}
      <div className="data-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="metric-label">PREFERENCES</div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: 'var(--text-secondary)', width: 120, flexShrink: 0 }}>
            DEFAULT OUTPUT
          </span>
          <input type="text" className="mono-input" value={settings.defaultOutputDir} readOnly />
          <button className="btn btn-sm" onClick={onPickDefaultOutputDir}>
            <FolderOpen size={11} strokeWidth={1.5} />
            CHANGE
          </button>
        </div>

        <button
          className="toggle-row"
          onClick={() => onSaveSettings({ autoUpdateEngine: !settings.autoUpdateEngine })}
        >
          <span>AUTO-UPDATE YT-DLP &amp; FFMPEG ON STARTUP (+ AUTO-HEAL RETRY)</span>
          <span className={`toggle-pill ${settings.autoUpdateEngine ? 'on' : ''}`}>
            <span className="toggle-knob" />
          </span>
        </button>

        <button
          className="toggle-row"
          onClick={() => onSaveSettings({ skipWelcomeScreen: !settings.skipWelcomeScreen })}
        >
          <span>SKIP ENTRANCE SELECTION SCREEN ON STARTUP</span>
          <span className={`toggle-pill ${settings.skipWelcomeScreen ? 'on' : ''}`}>
            <span className="toggle-knob" />
          </span>
        </button>
      </div>
    </div>
  );
};
