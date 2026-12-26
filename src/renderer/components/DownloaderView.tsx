import React from 'react';
import { FolderOpen, Link2, Search } from 'lucide-react';
import type { TranscodeSettings, YoutubeVideoInfo } from '../../shared/types';

interface DownloaderViewProps {
  url: string;
  outputDir: string;
  settings: TranscodeSettings;
  videoInfo: YoutubeVideoInfo | null;
  inspecting: boolean;
  inspectError: string | null;
  onChangeUrl: (url: string) => void;
  onInspect: () => void;
  onPickOutputDir: () => void;
  onChangeSettings: (patch: Partial<TranscodeSettings>) => void;
}

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const DownloaderView: React.FC<DownloaderViewProps> = ({
  url,
  outputDir,
  settings,
  videoInfo,
  inspecting,
  inspectError,
  onChangeUrl,
  onInspect,
  onPickOutputDir,
  onChangeSettings,
}) => {
  const isTwoStage = settings.preset !== 'mp3' && settings.preset !== 'mp4_direct';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <div className="metric-label" style={{ marginBottom: 6 }}>
          M·01 · YOUTUBE INGEST &amp; DIRECT PIPELINE
        </div>
        <div style={{ fontSize: 16, fontWeight: 300, letterSpacing: '0.06em' }}>
          Download &amp; Transcode in One Pass
        </div>
      </div>

      {/* URL Input Row */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="inspector-section-title" style={{ marginBottom: 0 }}>
          <span>SOURCE URL</span>
          <span>YOUTUBE / SUPPORTED YT-DLP LINKS</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <input
              type="text"
              className="mono-input"
              placeholder="https://www.youtube.com/watch?v=..."
              value={url}
              onChange={(e) => onChangeUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && url.trim()) onInspect();
              }}
            />
          </div>
          <button
            className="btn"
            disabled={!url.trim() || inspecting}
            onClick={onInspect}
          >
            <Search size={12} strokeWidth={1.5} />
            {inspecting ? 'PROBING...' : 'INSPECT'}
          </button>
        </div>
      </div>

      {/* Output Folder Row */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="inspector-section-title" style={{ marginBottom: 0 }}>
          <span>DESTINATION DIRECTORY</span>
          <span>AUTO-CLEAN TEMP</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="text" className="mono-input" value={outputDir} readOnly />
          <button className="btn" onClick={onPickOutputDir}>
            <FolderOpen size={12} strokeWidth={1.5} />
            BROWSE
          </button>
        </div>
      </div>

      {/* Playlist Toggle */}
      <div className="data-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 10, letterSpacing: '0.14em', color: 'var(--text-primary)' }}>
            PIPELINE MODE · {isTwoStage ? `DOWNLOAD → ${settings.preset.toUpperCase()}` : settings.preset.toUpperCase()}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
            {isTwoStage
              ? 'Fetches best source into temporary folder, transcodes via FFmpeg, and removes temp automatically.'
              : 'Direct yt-dlp extraction into target directory without re-encoding video.'}
          </div>
        </div>

        <button
          className="toggle-row"
          style={{ gap: 10, flexShrink: 0 }}
          onClick={() => onChangeSettings({ allowPlaylist: !settings.allowPlaylist })}
        >
          <span>ALLOW PLAYLIST</span>
          <span className={`toggle-pill ${settings.allowPlaylist ? 'on' : ''}`}>
            <span className="toggle-knob" />
          </span>
        </button>
      </div>

      {inspectError && (
        <div
          className="data-card"
          style={{ borderColor: '#5b3835', color: 'var(--status-err)', fontSize: 11 }}
        >
          INSPECT ERROR: {inspectError}
        </div>
      )}

      {/* Video Telemetry Card */}
      {videoInfo ? (
        <div className="data-card" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          {videoInfo.thumbnail && (
            <img
              src={videoInfo.thumbnail}
              alt=""
              style={{
                width: 152,
                height: 86,
                objectFit: 'cover',
                border: '1px solid var(--border-mid)',
                filter: 'grayscale(35%) contrast(1.05)',
                flexShrink: 0,
              }}
            />
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
            <div className="metric-label">
              {videoInfo.isPlaylist
                ? `PLAYLIST · ${videoInfo.playlistCount ?? '?'} ITEMS`
                : 'VERIFIED SOURCE STREAM'}
            </div>
            <div
              style={{
                fontSize: 13,
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={videoInfo.title}
            >
              {videoInfo.title}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 18,
                fontSize: 10,
                color: 'var(--text-secondary)',
                flexWrap: 'wrap',
              }}
            >
              <span>CHANNEL: {videoInfo.uploader || 'N/A'}</span>
              <span>DURATION: {formatDuration(videoInfo.durationSec)}</span>
              {videoInfo.width && videoInfo.height && (
                <span>
                  SOURCE: {videoInfo.width}×{videoInfo.height}
                  {videoInfo.fps ? ` @ ${videoInfo.fps}FPS` : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className="data-card"
          style={{
            flex: 1,
            minHeight: 150,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            color: 'var(--text-muted)',
            borderStyle: 'dashed',
          }}
        >
          <Link2 size={18} strokeWidth={1.2} />
          <div style={{ fontSize: 10, letterSpacing: '0.18em' }}>
            PASTE A YOUTUBE URL &amp; SELECT YOUR CODEC ON THE RIGHT
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
            Press INSPECT to preview metadata or hit BEGIN directly to queue.
          </div>
        </div>
      )}
    </div>
  );
};
