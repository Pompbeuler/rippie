import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { MediaFileInfo, YoutubeVideoInfo } from '../shared/types';
import { registerPreviewStream } from './mediaProtocol';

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
  const runDump = async (usePreviewClient: boolean) => {
    const args = ['--dump-single-json', '--no-warnings', '--skip-download'];
    if (allowPlaylist) {
      args.push('--flat-playlist');
    } else {
      args.push('--no-playlist');
      if (usePreviewClient) {
        args.push('--extractor-args', 'youtube:player_client=android_vr');
      }
    }
    args.push(url);

    const res = await execFileAsync(ytdlpPath, args, {
      timeout: 45000,
      windowsHide: true,
      maxBuffer: 12 * 1024 * 1024,
    });
    return res.stdout;
  };

  let stdout = '';
  try {
    stdout = await runDump(true);
  } catch {
    try {
      stdout = await runDump(false);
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
    }>;
  };

  const isPlaylist = data._type === 'playlist' || Array.isArray(data.entries);

  let previewStreamUrl: string | null = null;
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

    const progressive = data.formats.filter(
      (f) =>
        Boolean(f.url && f.url.startsWith('https://')) &&
        f.vcodec &&
        f.vcodec !== 'none' &&
        f.acodec &&
        f.acodec !== 'none' &&
        (f.protocol === 'https' || f.protocol === 'http' || !f.protocol?.includes('m3u8'))
    );
    const mp4First = progressive.filter((f) => f.ext === 'mp4');
    const pool = mp4First.length > 0 ? mp4First : progressive;
    const sorted = [...pool].sort((a, b) => {
      const ha = a.height ?? 0;
      const hb = b.height ?? 0;
      const score = (h: number) => (h >= 360 && h <= 720 ? 1000 + h : h);
      return score(hb) - score(ha);
    });
    const rawStream = sorted[0];
    if (rawStream?.url) {
      const mime = rawStream.ext === 'webm' ? 'video/webm' : 'video/mp4';
      previewStreamUrl = await registerPreviewStream(rawStream.url, mime);
    }
  }

  return {
    url,
    title: data.title || 'Untitled Video',
    uploader: data.uploader || data.channel || null,
    durationSec: typeof data.duration === 'number' ? data.duration : null,
    thumbnail: data.thumbnail || null,
    previewStreamUrl,
    width: maxWidth,
    height: maxHeight,
    fps: maxFps,
    isPlaylist,
    playlistCount: isPlaylist && Array.isArray(data.entries) ? data.entries.length : undefined,
  };
}
