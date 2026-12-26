import React, { useState } from 'react';
import { FolderOpen, Link2, Scissors, Search } from 'lucide-react';
import { formatTimecode, isTrimActive, parseTimecode } from '../../shared/timecode';
import type { TranscodeSettings, YoutubeVideoInfo } from '../../shared/types';
import { YoutubePreviewDeck } from './YoutubePreviewDeck';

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
  const [showManualTrim, setShowManualTrim] = useState(false);
  const [manualIn, setManualIn] = useState('');
  const [manualOut, setManualOut] = useState('');

  const trimActive = isTrimActive(settings);

  const commitManualTrim = (rawIn: string, rawOut: string) => {
    const s = parseTimecode(rawIn);
    const e = parseTimecode(rawOut);
    if (s === null && e === null) {
      onChangeSettings({ trimEnabled: false, trimStartSec: null, trimEndSec: null });
      return;
    }
    const cleanStart = s ?? 0;
    const cleanEnd = e !== null && e > cleanStart ? e : null;
    onChangeSettings({
      trimEnabled: true,
      trimStartSec: cleanStart,
      trimEndSec: cleanEnd,
    });
  };

  return (
    <div className="yt-stage-root">
      {/* Slim Top URL Bar */}
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          type="text"
          className="mono-input"
          placeholder="Paste YouTube URL and press INSPECT for preview & trim..."
          value={url}
          onChange={(e) => onChangeUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && url.trim()) onInspect();
          }}
        />
        <button
          className="btn"
          disabled={!url.trim() || inspecting}
          onClick={onInspect}
        >
          <Search size={12} strokeWidth={1.5} />
          {inspecting ? 'LOADING...' : 'INSPECT'}
        </button>
      </div>

      {inspectError && (
        <div
          className="data-card"
          style={{ borderColor: '#5b3835', color: 'var(--status-err)', fontSize: 10, padding: '8px 12px' }}
        >
          {inspectError}
        </div>
      )}

      {/* Main Clean Stage: Preview Deck when inspected, quiet empty stage otherwise */}
      {videoInfo ? (
        <YoutubePreviewDeck
          videoInfo={videoInfo}
          settings={settings}
          onChangeSettings={onChangeSettings}
        />
      ) : (
        <div
          style={{
            flex: 1,
            minHeight: 190,
            border: '1px dashed var(--border-hairline)',
            background: 'var(--bg-panel)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: 20,
            color: 'var(--text-muted)',
          }}
        >
          <Link2 size={18} strokeWidth={1.2} />
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--text-secondary)' }}>
            YOUTUBE INGEST STAGE
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-dim)', textAlign: 'center' }}>
            Press INSPECT to preview &amp; set IN/OUT trim, or press BEGIN to download full stream.
          </div>

          {/* Optional quiet manual trim before inspect */}
          {!settings.allowPlaylist && (
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              {!showManualTrim && !trimActive ? (
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => setShowManualTrim(true)}
                >
                  <Scissors size={10} strokeWidth={1.5} />
                  MANUAL IN / OUT
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 9, letterSpacing: '0.14em' }}>IN</span>
                  <input
                    type="text"
                    className="timecode-inline"
                    placeholder="00:00"
                    value={manualIn || (settings.trimStartSec !== null ? formatTimecode(settings.trimStartSec) : '')}
                    onChange={(e) => {
                      setManualIn(e.target.value);
                      commitManualTrim(e.target.value, manualOut);
                    }}
                  />
                  <span style={{ color: 'var(--text-dim)' }}>—</span>
                  <span style={{ fontSize: 9, letterSpacing: '0.14em' }}>OUT</span>
                  <input
                    type="text"
                    className="timecode-inline"
                    placeholder="END"
                    value={manualOut || (settings.trimEndSec !== null ? formatTimecode(settings.trimEndSec) : '')}
                    onChange={(e) => {
                      setManualOut(e.target.value);
                      commitManualTrim(manualIn, e.target.value);
                    }}
                  />
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setManualIn('');
                      setManualOut('');
                      setShowManualTrim(false);
                      onChangeSettings({ trimEnabled: false, trimStartSec: null, trimEndSec: null });
                    }}
                  >
                    CLEAR
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Single Compact Footer Bar: Output Path + Playlist Toggle */}
      <div className="yt-footer-bar">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            minWidth: 0,
            flex: 1,
          }}
        >
          <span style={{ letterSpacing: '0.16em', flexShrink: 0 }}>OUT</span>
          <span
            style={{
              color: 'var(--text-secondary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={outputDir}
          >
            {outputDir}
          </span>
          <button className="btn btn-sm btn-ghost" onClick={onPickOutputDir}>
            <FolderOpen size={10} strokeWidth={1.5} />
            CHANGE
          </button>
        </div>

        <button
          className="toggle-row"
          style={{ gap: 8, flexShrink: 0, padding: 0 }}
          onClick={() => onChangeSettings({ allowPlaylist: !settings.allowPlaylist })}
        >
          <span>PLAYLIST</span>
          <span className={`toggle-pill ${settings.allowPlaylist ? 'on' : ''}`}>
            <span className="toggle-knob" />
          </span>
        </button>
      </div>
    </div>
  );
};
