import React from 'react';
import { isTrimActive } from '../../shared/timecode';
import type {
  AppView,
  AudioMode,
  EngineStatus,
  HapFormat,
  HardwareAccelPreference,
  Mp3Quality,
  ProResProfile,
  TargetPreset,
  TranscodeSettings,
  VideoResolutionCap,
} from '../../shared/types';

interface RightInspectorProps {
  activeView: AppView;
  settings: TranscodeSettings;
  engine: EngineStatus | null;
  canBegin: boolean;
  secondaryLabel: string;
  onSecondaryAction: () => void;
  onBegin: () => void;
  onChange: (patch: Partial<TranscodeSettings>) => void;
}

const CODEC_TILES: Array<{
  id: TargetPreset;
  name: string;
  meta: string;
  desc: string;
  defaultAudio: AudioMode;
}> = [
  {
    id: 'mp3',
    name: 'MP3 AUDIO',
    meta: 'V0 / CBR · TAGS',
    desc: 'Extracts pure MP3 audio via LAME. Supports V0 VBR or fixed bitrates up to 320 kbps with embedded tags & cover art.',
    defaultAudio: 'aac_320',
  },
  {
    id: 'mp4_direct',
    name: 'MP4 DIRECT',
    meta: 'H264+AAC · COPY',
    desc: 'Zero re-encode path. Pulls H.264+AAC directly from YouTube or remuxes local files into faststart MP4.',
    defaultAudio: 'copy',
  },
  {
    id: 'hap_q',
    name: 'HAP Q',
    meta: 'MOV · GPU VJ',
    desc: 'High-quality GPU-decoded DXTC codec (.mov) with multi-chunk threading & PCM 16-bit audio. Built for Resolume & TouchDesigner.',
    defaultAudio: 'pcm_s16le',
  },
  {
    id: 'prores',
    name: 'PRORES',
    meta: 'MOV · 422 / 4444',
    desc: 'Apple ProRes intermediate (.mov) via prores_ks or Apple Silicon VideoToolbox. Select Proxy, LT, 422, 422 HQ, or 4444 Alpha.',
    defaultAudio: 'pcm_s16le',
  },
  {
    id: 'h264',
    name: 'H.264',
    meta: 'MP4 · AVC',
    desc: 'Universal delivery codec (yuv420p, faststart). Choose constant quality (CRF) or target bitrate (Mbps) with CPU or GPU acceleration.',
    defaultAudio: 'aac_192',
  },
  {
    id: 'h265',
    name: 'H.265',
    meta: 'MP4 · HEVC HVC1',
    desc: 'High-efficiency HEVC with hvc1 tag for native macOS/Apple Silicon & NLE compatibility. Supports CRF or bitrate target.',
    defaultAudio: 'aac_192',
  },
];

const MP3_QUALITIES: Array<{ id: Mp3Quality; label: string }> = [
  { id: 'v0', label: 'V0' },
  { id: '320k', label: '320K' },
  { id: '256k', label: '256K' },
  { id: '192k', label: '192K' },
  { id: '128k', label: '128K' },
];

const HAP_FORMATS: Array<{ id: HapFormat; label: string }> = [
  { id: 'hap_q', label: 'HAP Q' },
  { id: 'hap', label: 'HAP' },
  { id: 'hap_alpha', label: 'ALPHA' },
];

const PRORES_PROFILES: Array<{ id: ProResProfile; label: string }> = [
  { id: '0', label: 'PROXY' },
  { id: '1', label: 'LT' },
  { id: '2', label: '422' },
  { id: '3', label: '422 HQ' },
  { id: '4', label: '4444' },
];

const RES_CAPS: Array<{ id: VideoResolutionCap; label: string }> = [
  { id: 'best', label: 'BEST' },
  { id: '2160', label: '4K' },
  { id: '1440', label: '1440P' },
  { id: '1080', label: '1080P' },
  { id: '720', label: '720P' },
];

export const RightInspector: React.FC<RightInspectorProps> = ({
  activeView,
  settings,
  engine,
  canBegin,
  secondaryLabel,
  onSecondaryAction,
  onBegin,
  onChange,
}) => {
  const currentTile = CODEC_TILES.find((t) => t.id === settings.preset) ?? CODEC_TILES[0];
  const isYoutube = activeView === 'download';
  const isVideoTranscode =
    settings.preset === 'hap_q' ||
    settings.preset === 'prores' ||
    settings.preset === 'h264' ||
    settings.preset === 'h265';

  const hwOptions: HardwareAccelPreference[] =
    settings.preset === 'h264'
      ? ['auto', ...(engine?.encoders.h264 ?? ['cpu'])]
      : settings.preset === 'h265'
        ? ['auto', ...(engine?.encoders.h265 ?? ['cpu'])]
        : ['auto', 'cpu'];

  const handleSelectCodec = (preset: TargetPreset) => {
    const tile = CODEC_TILES.find((t) => t.id === preset);
    const patch: Partial<TranscodeSettings> = { preset };
    if (tile) {
      patch.audioMode = tile.defaultAudio;
    }
    onChange(patch);
  };

  return (
    <aside className="right-inspector">
      <div className="inspector-header">
        <span>CODEC MATRIX</span>
        <span style={{ color: 'var(--text-muted)' }}>
          {isYoutube ? 'INGEST + ENCODE' : 'TRANSCODE'}
        </span>
      </div>

      <div className="inspector-body">
        {/* 2x3 Codec Grid */}
        <div className="codec-grid">
          {CODEC_TILES.map((tile) => (
            <button
              key={tile.id}
              className={`codec-tile ${settings.preset === tile.id ? 'active' : ''}`}
              onClick={() => handleSelectCodec(tile.id)}
            >
              <span className="codec-tile-name">{tile.name}</span>
              <span className="codec-tile-meta">{tile.meta}</span>
            </button>
          ))}
        </div>

        {/* Context box */}
        <div className="context-box">{currentTile.desc}</div>

        {/* YouTube Resolution Cap (for all video outputs in Downloader) */}
        {isYoutube && settings.preset !== 'mp3' && (
          <div>
            <div className="inspector-section-title">
              <span>SOURCE MAX RESOLUTION</span>
              <span>YT-DLP</span>
            </div>
            <div className="choice-grid cols-5">
              {RES_CAPS.map((r) => (
                <button
                  key={r.id}
                  className={`choice-btn ${settings.resolutionCap === r.id ? 'active' : ''}`}
                  onClick={() => onChange({ resolutionCap: r.id })}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Contextual Trim Cut Mode (only shown when MP4 Direct + Trim are active) */}
        {isYoutube && settings.preset === 'mp4_direct' && isTrimActive(settings) && (
          <div>
            <div className="inspector-section-title">
              <span>TRIM CUT PRECISION</span>
              <span>MP4</span>
            </div>
            <div className="choice-grid cols-2">
              <button
                className={`choice-btn ${settings.trimCutMode === 'exact' ? 'active' : ''}`}
                onClick={() => onChange({ trimCutMode: 'exact' })}
              >
                EXACT CUT
              </button>
              <button
                className={`choice-btn ${settings.trimCutMode === 'fast' ? 'active' : ''}`}
                onClick={() => onChange({ trimCutMode: 'fast' })}
              >
                KEYFRAME FAST
              </button>
            </div>
          </div>
        )}

        {/* MP3 Controls */}
        {settings.preset === 'mp3' && (
          <>
            <div>
              <div className="inspector-section-title">
                <span>MP3 BITRATE / QUALITY</span>
                <span>LAME</span>
              </div>
              <div className="choice-grid cols-5">
                {MP3_QUALITIES.map((q) => (
                  <button
                    key={q.id}
                    className={`choice-btn ${settings.mp3Quality === q.id ? 'active' : ''}`}
                    onClick={() => onChange({ mp3Quality: q.id })}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {isYoutube && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <button
                  className="toggle-row"
                  onClick={() => onChange({ embedMetadata: !settings.embedMetadata })}
                >
                  <span>EMBED METADATA TAGS</span>
                  <span className={`toggle-pill ${settings.embedMetadata ? 'on' : ''}`}>
                    <span className="toggle-knob" />
                  </span>
                </button>
                <button
                  className="toggle-row"
                  onClick={() => onChange({ embedThumbnail: !settings.embedThumbnail })}
                >
                  <span>EMBED COVER THUMBNAIL</span>
                  <span className={`toggle-pill ${settings.embedThumbnail ? 'on' : ''}`}>
                    <span className="toggle-knob" />
                  </span>
                </button>
              </div>
            )}
          </>
        )}

        {/* HAP Q Controls */}
        {settings.preset === 'hap_q' && (
          <>
            <div>
              <div className="inspector-section-title">
                <span>HAP VARIANT</span>
                <span>.MOV</span>
              </div>
              <div className="choice-grid cols-3">
                {HAP_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    className={`choice-btn ${settings.hapFormat === f.id ? 'active' : ''}`}
                    onClick={() => onChange({ hapFormat: f.id })}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="inspector-section-title">
                <span>PARALLEL CHUNKS</span>
                <span>THREADING</span>
              </div>
              <div className="choice-grid cols-4">
                {([1, 4, 8, 16] as const).map((c) => (
                  <button
                    key={c}
                    className={`choice-btn ${settings.hapChunks === c ? 'active' : ''}`}
                    onClick={() => onChange({ hapChunks: c })}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ProRes Controls */}
        {settings.preset === 'prores' && (
          <div>
            <div className="inspector-section-title">
              <span>PRORES PROFILE</span>
              <span>{engine?.encoders.proresVideotoolbox ? 'VT / KS' : 'PRORES_KS'}</span>
            </div>
            <div className="choice-grid cols-5">
              {PRORES_PROFILES.map((p) => (
                <button
                  key={p.id}
                  className={`choice-btn ${settings.proresProfile === p.id ? 'active' : ''}`}
                  onClick={() => onChange({ proresProfile: p.id })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* H.264 & H.265 Controls */}
        {(settings.preset === 'h264' || settings.preset === 'h265') && (
          <>
            <div>
              <div className="inspector-section-title">
                <span>RATE CONTROL</span>
                <span>{settings.rateControl.toUpperCase()}</span>
              </div>
              <div className="choice-grid cols-2">
                <button
                  className={`choice-btn ${settings.rateControl === 'crf' ? 'active' : ''}`}
                  onClick={() => onChange({ rateControl: 'crf' })}
                >
                  QUALITY (CRF)
                </button>
                <button
                  className={`choice-btn ${settings.rateControl === 'bitrate' ? 'active' : ''}`}
                  onClick={() => onChange({ rateControl: 'bitrate' })}
                >
                  BITRATE (MBPS)
                </button>
              </div>
            </div>

            {settings.rateControl === 'crf' ? (
              <div className="slider-row">
                <div className="slider-header">
                  <span>CRF VALUE (LOWER = HIGHER QUALITY)</span>
                  <span style={{ color: 'var(--text-primary)' }}>CRF {settings.crf}</span>
                </div>
                <input
                  type="range"
                  className="mono-slider"
                  min={14}
                  max={32}
                  step={1}
                  value={settings.crf}
                  onChange={(e) => onChange({ crf: Number(e.target.value) })}
                />
              </div>
            ) : (
              <div className="slider-row">
                <div className="slider-header">
                  <span>TARGET VIDEO BITRATE</span>
                  <span style={{ color: 'var(--text-primary)' }}>
                    {settings.videoBitrateMbps} MBPS
                  </span>
                </div>
                <input
                  type="range"
                  className="mono-slider"
                  min={2}
                  max={80}
                  step={1}
                  value={settings.videoBitrateMbps}
                  onChange={(e) => onChange({ videoBitrateMbps: Number(e.target.value) })}
                />
              </div>
            )}

            <div>
              <div className="inspector-section-title">
                <span>HARDWARE ENCODER</span>
                <span>{engine?.platform.toUpperCase() ?? ''}</span>
              </div>
              <div className={`choice-grid cols-${Math.min(4, hwOptions.length)}`}>
                {hwOptions.map((hw) => (
                  <button
                    key={hw}
                    className={`choice-btn ${settings.hwAccel === hw ? 'active' : ''}`}
                    onClick={() => onChange({ hwAccel: hw })}
                  >
                    {hw === 'videotoolbox' ? 'APPLE VT' : hw.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Audio Track & Video Scaling for Video Transcodes */}
        {isVideoTranscode && (
          <>
            <div>
              <div className="inspector-section-title">
                <span>AUDIO TRACK</span>
              </div>
              <div className="choice-grid cols-5">
                {(
                  [
                    { id: 'pcm_s16le', label: 'PCM' },
                    { id: 'aac_320', label: '320K' },
                    { id: 'aac_192', label: '192K' },
                    { id: 'copy', label: 'COPY' },
                    { id: 'none', label: 'MUTE' },
                  ] as const
                ).map((a) => (
                  <button
                    key={a.id}
                    className={`choice-btn ${settings.audioMode === a.id ? 'active' : ''}`}
                    onClick={() => onChange({ audioMode: a.id })}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="inspector-section-title">
                <span>SCALE HEIGHT</span>
                <span>OPTIONAL</span>
              </div>
              <div className="choice-grid cols-5">
                {(
                  [
                    { id: 'source', label: 'SRC' },
                    { id: '2160', label: '4K' },
                    { id: '1440', label: '1440' },
                    { id: '1080', label: '1080' },
                    { id: '720', label: '720' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    className={`choice-btn ${settings.scaleHeight === s.id ? 'active' : ''}`}
                    onClick={() => onChange({ scaleHeight: s.id })}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="inspector-section-title">
                <span>FRAME RATE</span>
                <span>FPS</span>
              </div>
              <div className="choice-grid cols-5">
                {(['source', '60', '30', '25', '24'] as const).map((f) => (
                  <button
                    key={f}
                    className={`choice-btn ${settings.fpsOverride === f ? 'active' : ''}`}
                    onClick={() => onChange({ fpsOverride: f })}
                  >
                    {f === 'source' ? 'SRC' : f}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="inspector-footer">
        <button className="btn" onClick={onSecondaryAction}>
          {secondaryLabel}
        </button>
        <button className="btn btn-primary" disabled={!canBegin} onClick={onBegin}>
          BEGIN
        </button>
      </div>
    </aside>
  );
};
