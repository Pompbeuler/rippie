import React from 'react';
import type { AppView, EngineStatus } from '../../shared/types';

interface WelcomeScreenProps {
  engine: EngineStatus | null;
  skipOnStartup: boolean;
  onToggleSkip: (next: boolean) => void;
  onSelectView: (view: AppView) => void;
  onOpenProvision: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  engine,
  skipOnStartup,
  onToggleSkip,
  onSelectView,
  onOpenProvision,
}) => {
  return (
    <div className="welcome-root">
      <div className="welcome-eyebrow">WELCOME TO RIPPIE</div>
      <h1 className="welcome-title">What would you like to do?</h1>
      <p className="welcome-sub">
        One engine. Three ways in. Direct YouTube pipelines &amp; studio codec transcoding.
      </p>

      <div className="welcome-grid">
        <button className="welcome-card featured" onClick={() => onSelectView('download')}>
          <div className="welcome-card-top">
            <span className="welcome-card-title">YOUTUBE DOWNLOAD</span>
            <span className="welcome-card-idx">M·01</span>
          </div>
          <div className="welcome-card-desc">
            Fetch MP3, direct MP4, or download and transcode directly into HAP Q, ProRes, H.264 or
            H.265 in one pass.
          </div>
        </button>

        <button className="welcome-card" onClick={() => onSelectView('convert')}>
          <div className="welcome-card-top">
            <span className="welcome-card-title">CODEC CONVERTER</span>
            <span className="welcome-card-idx">M·02</span>
          </div>
          <div className="welcome-card-desc">
            Drop local clips for batch conversion to HAP Q, Apple ProRes, H.264 or H.265 with full
            bitrate &amp; encoder control.
          </div>
        </button>

        <button className="welcome-card" onClick={() => onSelectView('queue')}>
          <div className="welcome-card-top">
            <span className="welcome-card-title">BATCH QUEUE</span>
            <span className="welcome-card-idx">M·03</span>
          </div>
          <div className="welcome-card-desc">
            Monitor active downloads and renders, inspect FFmpeg logs, and open completed outputs.
          </div>
        </button>
      </div>

      <div className="welcome-footer">
        ONE COMPLETE RIPPIE · WINDOWS &amp; APPLE SILICON ARCHITECTURE
      </div>

      <div className="welcome-corner-left">
        <span>
          ENGINE:{' '}
          <strong style={{ color: engine?.ready ? 'var(--text-primary)' : 'var(--status-err)' }}>
            {engine ? (engine.ready ? 'READY' : 'SETUP REQUIRED') : 'PROBING...'}
          </strong>
        </span>
        {engine && !engine.ready && (
          <button className="btn btn-sm btn-primary" onClick={onOpenProvision}>
            INSTALL DEPENDENCIES
          </button>
        )}
      </div>

      <div className="welcome-corner-actions">
        <button
          className="toggle-row"
          style={{ gap: 10 }}
          onClick={() => onToggleSkip(!skipOnStartup)}
        >
          <span>SKIP ON STARTUP</span>
          <span className={`toggle-pill ${skipOnStartup ? 'on' : ''}`}>
            <span className="toggle-knob" />
          </span>
        </button>
        <button className="btn btn-sm btn-ghost" onClick={() => onSelectView('engine')}>
          ENGINE SETTINGS
        </button>
      </div>
    </div>
  );
};
