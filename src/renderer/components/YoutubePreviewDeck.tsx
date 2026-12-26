import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  formatTimecode,
  isTrimActive,
  parseTimecode,
} from '../../shared/timecode';
import type { TranscodeSettings, YoutubeVideoInfo } from '../../shared/types';

interface YoutubePreviewDeckProps {
  videoInfo: YoutubeVideoInfo;
  settings: TranscodeSettings;
  onChangeSettings: (patch: Partial<TranscodeSettings>) => void;
}

type DragTarget = 'in' | 'out' | 'playhead' | null;

export const YoutubePreviewDeck: React.FC<YoutubePreviewDeckProps> = ({
  videoInfo,
  settings,
  onChangeSettings,
}) => {
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number>(videoInfo.durationSec ?? 0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [dragging, setDragging] = useState<DragTarget>(null);

  const [inDraft, setInDraft] = useState('');
  const [outDraft, setOutDraft] = useState('');

  const duration = mediaDuration > 0 ? mediaDuration : videoInfo.durationSec ?? 0;
  const trimActive = isTrimActive(settings);
  const startSec = settings.trimStartSec ?? 0;
  const endSec = settings.trimEndSec ?? duration;

  // Reset local player state whenever a new video is inspected
  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setMediaDuration(videoInfo.durationSec ?? 0);
    setVideoFailed(false);
    setAudioFailed(false);
  }, [videoInfo.url, videoInfo.durationSec, videoInfo.previewStreamUrl, videoInfo.previewAudioUrl]);

  // Keep inline timecode fields synced when handles or buttons update trim
  useEffect(() => {
    setInDraft(formatTimecode(startSec));
  }, [startSec]);

  useEffect(() => {
    setOutDraft(
      duration > 0
        ? formatTimecode(endSec)
        : settings.trimEndSec !== null
          ? formatTimecode(settings.trimEndSec)
          : ''
    );
  }, [endSec, duration, settings.trimEndSec]);

  const useVideo = Boolean(videoInfo.previewStreamUrl && !videoFailed && !videoInfo.isPlaylist);
  const useAudioFallback = Boolean(
    !useVideo && videoInfo.previewAudioUrl && !audioFailed && !videoInfo.isPlaylist
  );
  const hasPlayableMedia = useVideo || useAudioFallback;

  const seekTo = (sec: number) => {
    const clamped = Math.max(0, duration > 0 ? Math.min(duration, sec) : sec);
    setCurrentTime(clamped);
    if (mediaRef.current && hasPlayableMedia) {
      try {
        mediaRef.current.currentTime = clamped;
      } catch {
        // ignore seek before metadata loaded
      }
    }
  };

  const applyTrimRange = (nextStart: number | null, nextEnd: number | null) => {
    const cleanStart = nextStart !== null ? Math.max(0, Math.round(nextStart * 10) / 10) : null;
    const cleanEnd = nextEnd !== null ? Math.max(0, Math.round(nextEnd * 10) / 10) : null;

    const fullRange =
      (cleanStart === null || cleanStart <= 0.1) &&
      (cleanEnd === null || (duration > 0 && cleanEnd >= duration - 0.4));

    if (fullRange) {
      onChangeSettings({
        trimEnabled: false,
        trimStartSec: null,
        trimEndSec: null,
      });
    } else {
      onChangeSettings({
        trimEnabled: true,
        trimStartSec: cleanStart ?? 0,
        trimEndSec: cleanEnd,
      });
    }
  };

  const handleTogglePlay = () => {
    const el = mediaRef.current;
    if (!el || !hasPlayableMedia) return;
    if (el.paused) {
      if (
        trimActive &&
        (el.currentTime < startSec || (endSec > 0 && el.currentTime >= endSec - 0.15))
      ) {
        el.currentTime = startSec;
      }
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSetIn = () => {
    if (videoInfo.isPlaylist || settings.allowPlaylist) return;
    const t = Math.floor(currentTime);
    const maxStart = duration > 1 ? Math.min(t, (endSec || duration) - 1) : t;
    applyTrimRange(Math.max(0, maxStart), settings.trimEndSec);
  };

  const handleSetOut = () => {
    if (videoInfo.isPlaylist || settings.allowPlaylist) return;
    const t = Math.ceil(currentTime);
    const minEnd = Math.max(startSec + 1, t);
    const clampedEnd = duration > 0 ? Math.min(duration, minEnd) : minEnd;
    applyTrimRange(settings.trimStartSec ?? 0, clampedEnd);
  };

  const handleResetTrim = () => {
    onChangeSettings({
      trimEnabled: false,
      trimStartSec: null,
      trimEndSec: null,
    });
  };

  const commitInDraft = () => {
    const parsed = parseTimecode(inDraft);
    if (parsed === null) {
      setInDraft(formatTimecode(startSec));
      return;
    }
    const clamped =
      duration > 0 ? Math.min(parsed, Math.max(0, (endSec || duration) - 1)) : parsed;
    applyTrimRange(clamped, settings.trimEndSec);
    seekTo(clamped);
  };

  const commitOutDraft = () => {
    if (!outDraft.trim()) {
      applyTrimRange(settings.trimStartSec, null);
      return;
    }
    const parsed = parseTimecode(outDraft);
    if (parsed === null) {
      setOutDraft(duration > 0 ? formatTimecode(endSec) : '');
      return;
    }
    const clamped = Math.max(startSec + 1, duration > 0 ? Math.min(duration, parsed) : parsed);
    applyTrimRange(settings.trimStartSec ?? 0, clamped);
    seekTo(clamped);
  };

  // Pointer dragging on unified timeline
  useEffect(() => {
    if (!dragging) return;

    const calcTimeFromClientX = (clientX: number): number => {
      const rect = timelineRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || duration <= 0) return 0;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return ratio * duration;
    };

    const onMove = (e: PointerEvent) => {
      const t = calcTimeFromClientX(e.clientX);
      if (dragging === 'playhead') {
        seekTo(t);
      } else if (dragging === 'in') {
        const clamped = Math.min(t, Math.max(0, endSec - 1));
        applyTrimRange(clamped, settings.trimEndSec);
        seekTo(clamped);
      } else if (dragging === 'out') {
        const clamped = Math.max(t, Math.min(duration, startSec + 1));
        applyTrimRange(settings.trimStartSec ?? 0, clamped);
        seekTo(clamped);
      }
    };

    const onUp = () => setDragging(null);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, duration, startSec, endSec, settings.trimStartSec, settings.trimEndSec]);

  const startPct = duration > 0 ? Math.min(100, (startSec / duration) * 100) : 0;
  const endPct = duration > 0 ? Math.min(100, (endSec / duration) * 100) : 100;
  const playheadPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const clipDuration =
    duration > 0
      ? Math.max(0, endSec - startSec)
      : settings.trimEndSec !== null
        ? Math.max(0, settings.trimEndSec - startSec)
        : null;

  const sharedMediaHandlers = {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const d = e.currentTarget.duration;
      if (Number.isFinite(d) && d > 0) setMediaDuration(d);
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const t = e.currentTarget.currentTime;
      setCurrentTime(t);
      if (trimActive && endSec > 0 && t >= endSec) {
        e.currentTarget.pause();
        e.currentTarget.currentTime = endSec;
      }
    },
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      {/* Clean 16:9 Preview Viewport */}
      <div className="yt-preview-frame">
        {useVideo ? (
          <video
            ref={(el) => {
              mediaRef.current = el;
            }}
            className="yt-preview-video"
            src={videoInfo.previewStreamUrl!}
            poster={videoInfo.thumbnail || undefined}
            muted={muted}
            playsInline
            preload="metadata"
            onClick={handleTogglePlay}
            onError={() => {
              setPlaying(false);
              setVideoFailed(true);
            }}
            {...sharedMediaHandlers}
          />
        ) : (
          <>
            {videoInfo.thumbnail ? (
              <img
                src={videoInfo.thumbnail}
                alt=""
                className="yt-preview-video"
                style={{
                  filter: 'grayscale(25%) contrast(1.04)',
                  cursor: useAudioFallback ? 'pointer' : 'default',
                }}
                onClick={useAudioFallback ? handleTogglePlay : undefined}
              />
            ) : (
              <div style={{ fontSize: 10, letterSpacing: '0.16em', color: 'var(--text-muted)' }}>
                NO VIDEO PREVIEW AVAILABLE
              </div>
            )}

            {useAudioFallback && (
              <audio
                ref={(el) => {
                  mediaRef.current = el;
                }}
                src={videoInfo.previewAudioUrl!}
                muted={muted}
                preload="metadata"
                onError={() => {
                  setPlaying(false);
                  setAudioFailed(true);
                }}
                {...sharedMediaHandlers}
              />
            )}
          </>
        )}
      </div>

      {/* Single-line Title & Clip Telemetry */}
      <div className="yt-meta-strip">
        <div className="yt-meta-title" title={videoInfo.title}>
          {videoInfo.title}
        </div>
        <div className="yt-meta-sub">
          {videoInfo.width && videoInfo.height ? `${videoInfo.width}×${videoInfo.height}` : ''}
          {videoInfo.fps ? ` · ${videoInfo.fps}FPS` : ''}
          {clipDuration !== null
            ? ` · ${trimActive ? 'CLIP' : 'FULL'} ${formatTimecode(clipDuration)}`
            : ''}
        </div>
      </div>

      {/* Unified Monochrome Timeline Ruler (Playhead + IN / OUT) */}
      {duration > 0 && !videoInfo.isPlaylist && !settings.allowPlaylist && (
        <div
          ref={timelineRef}
          className="trim-timeline"
          onPointerDown={(e) => {
            const rect = timelineRef.current?.getBoundingClientRect();
            if (!rect || rect.width <= 0) return;
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            seekTo(ratio * duration);
            setDragging('playhead');
          }}
        >
          <div className="trim-track">
            <div
              className={`trim-range-fill ${trimActive ? 'active' : ''}`}
              style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
            />
          </div>

          <div className="trim-playhead" style={{ left: `${playheadPct}%` }} />

          <div
            className={`trim-handle ${dragging === 'in' ? 'dragging' : ''} ${trimActive ? 'active' : ''}`}
            style={{ left: `${startPct}%` }}
            title={`IN · ${formatTimecode(startSec)}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragging('in');
            }}
          />

          <div
            className={`trim-handle ${dragging === 'out' ? 'dragging' : ''} ${trimActive ? 'active' : ''}`}
            style={{ left: `${endPct}%` }}
            title={`OUT · ${formatTimecode(endSec)}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragging('out');
            }}
          />
        </div>
      )}

      {/* Slim Monochrome Transport & IN/OUT Controls */}
      {!videoInfo.isPlaylist && !settings.allowPlaylist ? (
        <div className="trim-transport">
          <div className="trim-transport-group">
            <button
              className="btn btn-sm"
              disabled={!hasPlayableMedia}
              onClick={handleTogglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              title={
                hasPlayableMedia
                  ? playing
                    ? 'Pause preview'
                    : useAudioFallback
                      ? 'Play audio preview'
                      : 'Play video preview'
                  : 'Preview stream unavailable'
              }
            >
              {playing ? <Pause size={11} strokeWidth={1.5} /> : <Play size={11} strokeWidth={1.5} />}
            </button>
            <button
              className="btn btn-sm btn-ghost"
              disabled={!hasPlayableMedia}
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              title={muted ? 'Unmute preview' : 'Mute preview'}
            >
              {muted ? <VolumeX size={11} strokeWidth={1.5} /> : <Volume2 size={11} strokeWidth={1.5} />}
            </button>
            <span style={{ fontSize: 10, color: 'var(--text-secondary)', letterSpacing: '0.08em' }}>
              {formatTimecode(currentTime)} / {formatTimecode(duration)}
            </span>
          </div>

          <div className="trim-transport-group">
            <button
              className="btn btn-sm btn-ghost"
              onClick={handleSetIn}
              title="Set IN point at current playhead"
            >
              SET IN
            </button>
            <input
              type="text"
              className={`timecode-inline ${trimActive ? 'active' : ''}`}
              value={inDraft}
              onChange={(e) => setInDraft(e.target.value)}
              onBlur={commitInDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitInDraft();
              }}
              aria-label="Trim start timecode"
            />
            <span style={{ color: 'var(--text-dim)' }}>—</span>
            <input
              type="text"
              className={`timecode-inline ${trimActive ? 'active' : ''}`}
              value={outDraft}
              onChange={(e) => setOutDraft(e.target.value)}
              onBlur={commitOutDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitOutDraft();
              }}
              aria-label="Trim end timecode"
            />
            <button
              className="btn btn-sm btn-ghost"
              onClick={handleSetOut}
              title="Set OUT point at current playhead"
            >
              SET OUT
            </button>
            <button
              className={`btn btn-sm ${trimActive ? '' : 'btn-ghost'}`}
              disabled={!trimActive}
              onClick={handleResetTrim}
              title="Reset to full video"
            >
              <RotateCcw size={10} strokeWidth={1.5} />
              FULL
            </button>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
          PLAYLIST MODE ACTIVE · IN/OUT TRIMMING IS DISABLED FOR MULTI-ITEM PLAYLISTS
        </div>
      )}
    </div>
  );
};
