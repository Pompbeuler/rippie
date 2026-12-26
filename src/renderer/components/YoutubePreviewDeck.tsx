import React, { useCallback, useEffect, useRef, useState } from 'react';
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

interface BridgeMessage {
  source?: string;
  type?: 'ready' | 'state' | 'error';
  currentTime?: number;
  duration?: number;
  playerState?: number; // YT.PlayerState: 1=PLAYING, 2=PAUSED, 3=BUFFERING, 0=ENDED
  muted?: boolean;
  code?: number;
}

export const YoutubePreviewDeck: React.FC<YoutubePreviewDeckProps> = ({
  videoInfo,
  settings,
  onChangeSettings,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  const [playerReady, setPlayerReady] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number>(videoInfo.durationSec ?? 0);
  const [dragging, setDragging] = useState<DragTarget>(null);

  const [inDraft, setInDraft] = useState('');
  const [outDraft, setOutDraft] = useState('');

  const duration = mediaDuration > 0 ? mediaDuration : videoInfo.durationSec ?? 0;
  const trimActive = isTrimActive(settings);
  const startSec = settings.trimStartSec ?? 0;
  const endSec = settings.trimEndSec ?? duration;

  // Keep latest values accessible inside window message listener without re-binding
  const stateRef = useRef({ dragging, trimActive, endSec });
  stateRef.current = { dragging, trimActive, endSec };

  const sendCommand = useCallback((cmd: string, extra?: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ target: 'rippie-yt', cmd, ...extra }, '*');
  }, []);

  // Reset player state when loading a different video
  useEffect(() => {
    setPlayerReady(false);
    setEmbedFailed(false);
    setPlaying(false);
    setMuted(false);
    setCurrentTime(0);
    setMediaDuration(videoInfo.durationSec ?? 0);
  }, [videoInfo.url, videoInfo.durationSec, videoInfo.previewEmbedUrl]);

  // Receive state updates from YouTube IFrame Player bridge
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as BridgeMessage | null;
      if (!data || data.source !== 'rippie-yt') return;

      if (data.type === 'ready') {
        setPlayerReady(true);
        if (typeof data.duration === 'number' && data.duration > 0) {
          setMediaDuration(data.duration);
        }
        if (typeof data.muted === 'boolean') {
          setMuted(data.muted);
        }
        return;
      }

      if (data.type === 'error') {
        setEmbedFailed(true);
        setPlayerReady(false);
        setPlaying(false);
        return;
      }

      if (data.type === 'state') {
        if (typeof data.duration === 'number' && data.duration > 0) {
          setMediaDuration(data.duration);
        }
        if (typeof data.muted === 'boolean') {
          setMuted(data.muted);
        }
        const isNowPlaying = data.playerState === 1 || data.playerState === 3;
        setPlaying(isNowPlaying);

        if (typeof data.currentTime === 'number' && !stateRef.current.dragging) {
          setCurrentTime(data.currentTime);
          if (
            stateRef.current.trimActive &&
            stateRef.current.endSec > 0 &&
            data.playerState === 1 &&
            data.currentTime >= stateRef.current.endSec
          ) {
            sendCommand('pause');
            sendCommand('seek', { sec: stateRef.current.endSec });
          }
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendCommand]);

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

  const canUseEmbed = Boolean(videoInfo.previewEmbedUrl && !embedFailed && !videoInfo.isPlaylist);
  const controlsReady = canUseEmbed && playerReady;

  const seekTo = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, duration > 0 ? Math.min(duration, sec) : sec);
      setCurrentTime(clamped);
      if (controlsReady) {
        sendCommand('seek', { sec: clamped });
      }
    },
    [duration, controlsReady, sendCommand]
  );

  const applyTrimRange = useCallback(
    (nextStart: number | null, nextEnd: number | null) => {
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
    },
    [duration, onChangeSettings]
  );

  const handleTogglePlay = () => {
    if (!controlsReady) return;
    if (!playing) {
      if (
        trimActive &&
        (currentTime < startSec || (endSec > 0 && currentTime >= endSec - 0.25))
      ) {
        seekTo(startSec);
      }
      sendCommand('play');
      setPlaying(true);
    } else {
      sendCommand('pause');
      setPlaying(false);
    }
  };

  const handleToggleMute = () => {
    if (!controlsReady) return;
    const nextMuted = !muted;
    setMuted(nextMuted);
    sendCommand(nextMuted ? 'mute' : 'unmute');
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

  const dragTargetRef = useRef<DragTarget>(null);
  const lastDragTimeRef = useRef<number | null>(null);

  const calcTimeFromClientX = useCallback(
    (clientX: number): number => {
      const rect = timelineRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || duration <= 0) return 0;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return ratio * duration;
    },
    [duration]
  );

  const beginDrag = (target: Exclude<DragTarget, null>, e: React.PointerEvent) => {
    dragTargetRef.current = target;
    lastDragTimeRef.current = null;
    setDragging(target);
    try {
      timelineRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // synthetic events without active pointerId
    }
    if (target === 'playhead') {
      const t = calcTimeFromClientX(e.clientX);
      lastDragTimeRef.current = t;
      setCurrentTime(t);
    }
  };

  const handleTimelinePointerMove = (e: React.PointerEvent) => {
    const target = dragTargetRef.current;
    if (!target) return;
    const t = calcTimeFromClientX(e.clientX);
    if (target === 'playhead') {
      lastDragTimeRef.current = t;
      setCurrentTime(t);
    } else if (target === 'in') {
      const clamped = Math.min(t, Math.max(0, endSec - 1));
      lastDragTimeRef.current = clamped;
      applyTrimRange(clamped, settings.trimEndSec);
      setCurrentTime(clamped);
    } else if (target === 'out') {
      const clamped = Math.max(t, Math.min(duration, startSec + 1));
      lastDragTimeRef.current = clamped;
      applyTrimRange(settings.trimStartSec ?? 0, clamped);
      setCurrentTime(clamped);
    }
  };

  const finishDrag = (e: React.PointerEvent) => {
    if (!dragTargetRef.current) return;
    const targetTime = lastDragTimeRef.current;
    dragTargetRef.current = null;
    lastDragTimeRef.current = null;
    setDragging(null);
    try {
      timelineRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (targetTime !== null) {
      seekTo(targetTime);
    }
  };

  const startPct = duration > 0 ? Math.min(100, (startSec / duration) * 100) : 0;
  const endPct = duration > 0 ? Math.min(100, (endSec / duration) * 100) : 100;
  const playheadPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const clipDuration =
    duration > 0
      ? Math.max(0, endSec - startSec)
      : settings.trimEndSec !== null
        ? Math.max(0, settings.trimEndSec - startSec)
        : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      {/* Clean 16:9 Preview Viewport */}
      <div className="yt-preview-frame">
        {canUseEmbed ? (
          <>
            <iframe
              ref={iframeRef}
              key={videoInfo.previewEmbedUrl}
              src={videoInfo.previewEmbedUrl!}
              className="yt-preview-video"
              style={{ border: 0 }}
              allow="autoplay; encrypted-media"
              title="YouTube Preview"
            />
            {/* Clean click overlay so clicking video toggles Play/Pause and blocks accidental popouts */}
            <div
              onClick={handleTogglePlay}
              style={{
                position: 'absolute',
                inset: 0,
                cursor: controlsReady ? 'pointer' : 'default',
                background: 'transparent',
              }}
            />
          </>
        ) : videoInfo.thumbnail ? (
          <img
            src={videoInfo.thumbnail}
            alt=""
            className="yt-preview-video"
            style={{ filter: 'grayscale(25%) contrast(1.04)' }}
          />
        ) : (
          <div style={{ fontSize: 10, letterSpacing: '0.16em', color: 'var(--text-muted)' }}>
            NO VIDEO PREVIEW AVAILABLE
          </div>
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
          onPointerDown={(e) => beginDrag('playhead', e)}
          onPointerMove={handleTimelinePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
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
              beginDrag('in', e);
            }}
          />

          <div
            className={`trim-handle ${dragging === 'out' ? 'dragging' : ''} ${trimActive ? 'active' : ''}`}
            style={{ left: `${endPct}%` }}
            title={`OUT · ${formatTimecode(endSec)}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              beginDrag('out', e);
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
              disabled={!controlsReady}
              onClick={handleTogglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? <Pause size={11} strokeWidth={1.5} /> : <Play size={11} strokeWidth={1.5} />}
            </button>
            <button
              className="btn btn-sm btn-ghost"
              disabled={!controlsReady}
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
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
