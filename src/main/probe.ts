import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { MediaFileInfo, YoutubeVideoInfo } from '../shared/types';
import { previewProxy } from './previewProxy';

const execFileAsync = promisify(execFile);

function parseFps(rate?: string): number | null {
  if (!rate || rate === '0/0') return null;
  const parts = rate.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num)) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const n = Number(rate);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export async function probeMediaFile(
  ffprobePath: string | null,
  filePath: string
): Promise<MediaFileInfo> {
  const fileName = path.basename(filePath);
  let fileSizeBytes = 0;
  try {
    fileSizeBytes = fs.statSync(filePath).size;
  } catch {
    fileSizeBytes = 0;
  }

  const base: MediaFileInfo = {
    id: crypto.randomUUID(),
    filePath,
    fileName,
    fileSizeBytes,
    durationSec: null,
    width: null,
    height: null,
    fps: null,
    videoCodec: null,
    audioCodec: null,
    pixelFormat: null,
    bitrateKbps: null,
  };

  if (!ffprobePath) return base;

  try {
    const { stdout } = await execFileAsync(
      ffprobePath,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string; bit_rate?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        r_frame_rate?: string;
        avg_frame_rate?: string;
        pix_fmt?: string;
      }>;
    };

    const streams = parsed.streams ?? [];
    const video = streams.find((s) => s.codec_type === 'video');
    const audio = streams.find((s) => s.codec_type === 'audio');

    const durationSec = parsed.format?.duration ? Number(parsed.format.duration) : null;
    const bitrateKbps = parsed.format?.bit_rate
      ? Math.round(Number(parsed.format.bit_rate) / 1000)
      : null;

    return {
      ...base,
      durationSec: durationSec && Number.isFinite(durationSec) ? durationSec : null,
      width: video?.width ?? null,
      height: video?.height ?? null,
      fps: parseFps(video?.avg_frame_rate) ?? parseFps(video?.r_frame_rate),
      videoCodec: video?.codec_name ?? null,
      audioCodec: audio?.codec_name ?? null,
      pixelFormat: video?.pix_fmt ?? null,
      bitrateKbps: bitrateKbps && Number.isFinite(bitrateKbps) ? bitrateKbps : null,
    };
  } catch {
    return base;
  }
}

export async function inspectYoutubeUrl(
  ytdlpPath: string,
  url: string,
  allowPlaylist = false
): Promise<YoutubeVideoInfo> {
  const args = ['--dump-single-json', '--no-warnings', '--skip-download'];
  if (allowPlaylist) {
    args.push('--flat-playlist');
  } else {
    args.push('--no-playlist');
  }
  args.push(url);

  let stdout = '';
  try {
    const res = await execFileAsync(ytdlpPath, args, {
      timeout: 45000,
      windowsHide: true,
      maxBuffer: 12 * 1024 * 1024,
    });
    stdout = res.stdout;
  } catch (err: unknown) {
    const e = err as { stderr?: string; message?: string };
    const detail = (e.stderr || e.message || 'yt-dlp inspect failed')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-3)
      .join(' · ');
    throw new Error(detail);
  }

  const data = JSON.parse(stdout) as {
    _type?: string;
    title?: string;
    uploader?: string;
    channel?: string;
    duration?: number;
    thumbnail?: string;
    width?: number;
    height?: number;
    fps?: number;
    entries?: unknown[];
    formats?: Array<{
      url?: string;
      ext?: string;
      vcodec?: string;
      acodec?: string;
      protocol?: string;
      width?: number;
      height?: number;
      fps?: number;
      abr?: number;
      http_headers?: Record<string, string>;
    }>;
  };

  const isPlaylist = data._type === 'playlist' || Array.isArray(data.entries);

  // Pick a fast progressive MP4 preview stream (video + audio, <=720p) AND an audio fallback stream
  let previewStreamUrl: string | null = null;
  let previewAudioUrl: string | null = null;
  let maxWidth = typeof data.width === 'number' ? data.width : null;
  let maxHeight = typeof data.height === 'number' ? data.height : null;
  let maxFps = typeof data.fps === 'number' ? data.fps : null;

  if (!isPlaylist && Array.isArray(data.formats)) {
    for (const f of data.formats) {
      if (f.vcodec && f.vcodec !== 'none' && typeof f.height === 'number') {
        if (maxHeight === null || f.height > maxHeight) {
          maxHeight = f.height;
          if (typeof f.width === 'number') maxWidth = f.width;
        }
        if (typeof f.fps === 'number' && (maxFps === null || f.fps > maxFps)) {
          maxFps = Math.round(f.fps);
        }
      }
    }

    const isDirectHttp = (proto?: string) =>
      proto === 'https' || proto === 'http' || (!proto?.includes('m3u8') && !proto?.includes('dash'));

    const progressive = data.formats.filter(
      (f) =>
        Boolean(f.url && f.url.startsWith('https://')) &&
        f.vcodec &&
        f.vcodec !== 'none' &&
        f.acodec &&
        f.acodec !== 'none' &&
        isDirectHttp(f.protocol)
    );
    const mp4First = progressive.filter((f) => f.ext === 'mp4');
    const pool = mp4First.length > 0 ? mp4First : progressive;
    const sorted = [...pool].sort((a, b) => {
      const ha = a.height ?? 0;
      const hb = b.height ?? 0;
      const score = (h: number) => (h >= 360 && h <= 720 ? 1000 + h : h);
      return score(hb) - score(ha);
    });
    const bestVideo = sorted[0];
    if (bestVideo?.url) {
      const mime = bestVideo.ext === 'webm' ? 'video/webm' : 'video/mp4';
      previewStreamUrl = await previewProxy.register(bestVideo.url, bestVideo.http_headers, mime);
    }

    // Audio-only fallback (e.g. m4a / webm) if progressive video is unavailable or fails
    const audioOnly = data.formats.filter(
      (f) =>
        Boolean(f.url && f.url.startsWith('https://')) &&
        (!f.vcodec || f.vcodec === 'none') &&
        f.acodec &&
        f.acodec !== 'none' &&
        isDirectHttp(f.protocol)
    );
    const m4aFirst = audioOnly.filter((f) => f.ext === 'm4a' || f.ext === 'mp4');
    const audioPool = m4aFirst.length > 0 ? m4aFirst : audioOnly;
    const sortedAudio = [...audioPool].sort((a, b) => (b.abr ?? 0) - (a.abr ?? 0));
    const bestAudio = sortedAudio[0];
    if (bestAudio?.url) {
      const mime = bestAudio.ext === 'webm' ? 'audio/webm' : 'audio/mp4';
      previewAudioUrl = await previewProxy.register(bestAudio.url, bestAudio.http_headers, mime);
    }
  }

  return {
    url,
    title: data.title || 'Untitled Video',
    uploader: data.uploader || data.channel || null,
    durationSec: typeof data.duration === 'number' ? data.duration : null,
    thumbnail: data.thumbnail || null,
    previewStreamUrl,
    previewAudioUrl,
    width: maxWidth,
    height: maxHeight,
    fps: maxFps,
    isPlaylist,
    playlistCount: isPlaylist && Array.isArray(data.entries) ? data.entries.length : undefined,
  };
}
