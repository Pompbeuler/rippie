import type { TranscodeSettings } from './types';

export function formatTimecode(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
    return '00:00';
  }
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatYtdlpTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const total = Math.floor(safe);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const tenths = Math.round((safe - total) * 10);
  const base = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return tenths > 0 && tenths < 10 ? `${base}.${tenths}` : base;
}

export function formatFilenameTimecode(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}h${String(m).padStart(2, '0')}m${String(s).padStart(2, '0')}s`;
  }
  return `${String(m).padStart(2, '0')}m${String(s).padStart(2, '0')}s`;
}

export function parseTimecode(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Pure numeric seconds (e.g. "75" or "75.5")
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  // MM:SS or HH:MM:SS (with optional decimals on seconds)
  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (parts.length === 2) {
    const [m, s] = nums;
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  return h * 3600 + m * 60 + s;
}

export function isTrimActive(settings: TranscodeSettings): boolean {
  if (!settings.trimEnabled || settings.allowPlaylist) return false;
  const hasStart = settings.trimStartSec !== null && settings.trimStartSec > 0;
  const hasEnd = settings.trimEndSec !== null;
  return hasStart || hasEnd;
}

export function getTrimFilenameSuffix(settings: TranscodeSettings): string {
  if (!isTrimActive(settings)) return '';
  const startLabel = formatFilenameTimecode(settings.trimStartSec ?? 0);
  const endLabel =
    settings.trimEndSec !== null ? formatFilenameTimecode(settings.trimEndSec) : 'end';
  return `_${startLabel}-${endLabel}`;
}
