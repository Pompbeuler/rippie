import { app } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import extractZip from 'extract-zip';
import type {
  BinaryInfo,
  DetectedEncoders,
  EngineStatus,
  EngineUpdateStatus,
  HardwareAccelPreference,
  PlatformId,
  ProvisionProgress,
} from '../shared/types';
import { loadSettings, saveSettings } from './store';

const execFileAsync = promisify(execFile);

export function getManagedBinDir(): string {
  return path.join(app.getPath('userData'), 'bin');
}

function exeName(base: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string {
  return process.platform === 'win32' ? `${base}.exe` : base;
}

function fileExistsExecutable(p: string): boolean {
  try {
    return fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findInSystemPath(binaryName: string): string | null {
  const envPath = process.env.PATH || '';
  const sep = process.platform === 'win32' ? ';' : ':';
  const dirs = envPath.split(sep).filter(Boolean);

  for (const dir of dirs) {
    const candidate = path.join(dir, binaryName);
    if (fileExistsExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function getKnownSystemCandidates(name: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): string[] {
  const file = exeName(name);
  if (process.platform === 'win32') {
    const home = os.homedir();
    if (name === 'yt-dlp') {
      return [
        'C:\\yt-dlp\\yt-dlp.exe',
        path.join(home, 'yt-dlp', 'yt-dlp.exe'),
        path.join(home, 'scoop', 'shims', 'yt-dlp.exe'),
      ];
    }
    return [
      path.join(home, 'Documents', 'ffmpeg-master-latest-win64-gpl-shared', 'bin', file),
      path.join(home, 'Documents', 'ffmpeg-master-latest-win64-gpl', 'bin', file),
      path.join('C:\\ffmpeg\\bin', file),
      path.join(home, 'scoop', 'shims', file),
    ];
  }

  // macOS (Apple Silicon Homebrew first, then Intel Homebrew) & Linux
  return [
    path.join('/opt/homebrew/bin', file),
    path.join('/usr/local/bin', file),
    path.join('/usr/bin', file),
  ];
}

async function readBinaryVersion(name: 'ffmpeg' | 'ffprobe' | 'yt-dlp', binPath: string): Promise<string | null> {
  try {
    const args = name === 'yt-dlp' ? ['--version'] : ['-version'];
    const { stdout } = await execFileAsync(binPath, args, {
      timeout: 8000,
      windowsHide: true,
    });
    const firstLine = stdout.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim() ?? '';
    if (name === 'yt-dlp') {
      return firstLine || null;
    }
    const match = firstLine.match(/version\s+([^\s]+)/i);
    return match ? match[1] : firstLine.slice(0, 32) || null;
  } catch {
    return null;
  }
}

export async function resolveBinary(name: 'ffmpeg' | 'ffprobe' | 'yt-dlp'): Promise<BinaryInfo> {
  const settings = loadSettings();
  const customPath =
    name === 'ffmpeg'
      ? settings.customFfmpegPath
      : name === 'ffprobe'
        ? settings.customFfprobePath
        : settings.customYtdlpPath;

  if (customPath && fileExistsExecutable(customPath)) {
    const version = await readBinaryVersion(name, customPath);
    return { name, path: customPath, source: 'custom', version };
  }

  // If custom ffmpeg path is set and ffprobe sits right next to it, prefer sibling ffprobe
  if (name === 'ffprobe' && settings.customFfmpegPath) {
    const sibling = path.join(path.dirname(settings.customFfmpegPath), exeName('ffprobe'));
    if (fileExistsExecutable(sibling)) {
      const version = await readBinaryVersion(name, sibling);
      return { name, path: sibling, source: 'custom', version };
    }
  }

  // Managed directory (downloaded by Rippie)
  const managedPath = path.join(getManagedBinDir(), exeName(name));
  if (fileExistsExecutable(managedPath)) {
    const version = await readBinaryVersion(name, managedPath);
    return { name, path: managedPath, source: 'managed', version };
  }

  // Known local paths
  for (const candidate of getKnownSystemCandidates(name)) {
    if (fileExistsExecutable(candidate)) {
      const version = await readBinaryVersion(name, candidate);
      return { name, path: candidate, source: 'system', version };
    }
  }

  // System PATH
  const inPath = findInSystemPath(exeName(name));
  if (inPath) {
    const version = await readBinaryVersion(name, inPath);
    return { name, path: inPath, source: 'system', version };
  }

  return { name, path: null, source: 'missing', version: null };
}

export async function detectEncoders(ffmpegPath: string | null): Promise<DetectedEncoders> {
  const fallback: DetectedEncoders = {
    h264: ['cpu'],
    h265: ['cpu'],
    proresVideotoolbox: false,
    hap: true,
    proresKs: true,
  };
  if (!ffmpegPath) return fallback;

  try {
    const { stdout } = await execFileAsync(ffmpegPath, ['-hide_banner', '-encoders'], {
      timeout: 10000,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });

    const has = (enc: string) => new RegExp(`\\b${enc}\\b`).test(stdout);

    const h264: HardwareAccelPreference[] = [];
    const h265: HardwareAccelPreference[] = [];

    if (process.platform === 'darwin') {
      if (has('h264_videotoolbox')) h264.push('videotoolbox');
      if (has('hevc_videotoolbox')) h265.push('videotoolbox');
    } else {
      if (has('h264_nvenc')) h264.push('nvenc');
      if (has('h264_qsv')) h264.push('qsv');
      if (has('h264_amf')) h264.push('amf');

      if (has('hevc_nvenc')) h265.push('nvenc');
      if (has('hevc_qsv')) h265.push('qsv');
      if (has('hevc_amf')) h265.push('amf');
    }

    h264.push('cpu');
    h265.push('cpu');

    return {
      h264,
      h265,
      proresVideotoolbox: process.platform === 'darwin' && has('prores_videotoolbox'),
      hap: has('hap'),
      proresKs: has('prores_ks'),
    };
  } catch {
    return fallback;
  }
}

export async function getEngineStatus(): Promise<EngineStatus> {
  const [ffmpeg, ffprobe, ytdlp] = await Promise.all([
    resolveBinary('ffmpeg'),
    resolveBinary('ffprobe'),
    resolveBinary('yt-dlp'),
  ]);
  const encoders = await detectEncoders(ffmpeg.path);

  return {
    platform: process.platform as PlatformId,
    arch: process.arch,
    ready: Boolean(ffmpeg.path && ffprobe.path && ytdlp.path),
    managedBinDir: getManagedBinDir(),
    binaries: { ffmpeg, ffprobe, ytdlp },
    encoders,
  };
}

async function downloadFileWithProgress(
  urls: string[],
  destPath: string,
  onProgress: (downloaded: number, total: number) => void
): Promise<void> {
  let lastError: unknown = null;

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Rippie-MediaEngine/1.0',
        },
      });
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status} (${url})`);
      }

      const total = Number(response.headers.get('content-length') || 0);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const fileStream = fs.createWriteStream(destPath);
      const reader = response.body.getReader();

      let downloaded = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            downloaded += value.byteLength;
            fileStream.write(Buffer.from(value));
            onProgress(downloaded, total);
          }
        }
      } finally {
        await new Promise<void>((resolve, reject) => {
          fileStream.end(() => resolve());
          fileStream.on('error', reject);
        });
      }
      return;
    } catch (err) {
      lastError = err;
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      } catch {
        // ignore
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Download failed');
}

function findFileRecursively(rootDir: string, targetFileName: string): string | null {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetFileName.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const nested = findFileRecursively(full, targetFileName);
      if (nested) return nested;
    }
  }
  return null;
}

function ensureExecutablePermission(filePath: string): void {
  if (process.platform !== 'win32') {
    fs.chmodSync(filePath, 0o755);
  }
}

export async function provisionMissingBinaries(
  emitProgress: (progress: ProvisionProgress) => void
): Promise<EngineStatus> {
  const binDir = getManagedBinDir();
  fs.mkdirSync(binDir, { recursive: true });

  const status = await getEngineStatus();
  const needYtdlp = !status.binaries.ytdlp.path;
  const needFfmpeg = !status.binaries.ffmpeg.path;
  const needFfprobe = !status.binaries.ffprobe.path;

  try {
    // 1) yt-dlp
    if (needYtdlp) {
      const ytdlpDest = path.join(binDir, exeName('yt-dlp'));
      const ytdlpUrls =
        process.platform === 'win32'
          ? ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe']
          : process.platform === 'darwin'
            ? ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos']
            : ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'];

      emitProgress({
        stage: 'downloading',
        binary: 'yt-dlp',
        percent: 0,
        message: 'DOWNLOADING YT-DLP LATEST RELEASE...',
      });

      await downloadFileWithProgress(ytdlpUrls, ytdlpDest, (downloaded, total) => {
        const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
        emitProgress({
          stage: 'downloading',
          binary: 'yt-dlp',
          percent: pct,
          message: `DOWNLOADING YT-DLP (${(downloaded / 1048576).toFixed(1)} MB${total ? ` / ${(total / 1048576).toFixed(1)} MB` : ''})`,
          bytesDownloaded: downloaded,
          bytesTotal: total,
        });
      });

      ensureExecutablePermission(ytdlpDest);
    }

    // 2) ffmpeg + ffprobe
    if (needFfmpeg || needFfprobe) {
      if (process.platform === 'win32') {
        const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rippie-ffmpeg-'));
        const zipPath = path.join(tempRoot, 'ffmpeg-win64-gpl.zip');
        const extractDir = path.join(tempRoot, 'extracted');

        try {
          emitProgress({
            stage: 'downloading',
            binary: 'ffmpeg',
            percent: 0,
            message: 'DOWNLOADING FFMPEG + FFPROBE (WIN64 GPL STATIC)...',
          });

          await downloadFileWithProgress(
            [
              'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
            ],
            zipPath,
            (downloaded, total) => {
              const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
              emitProgress({
                stage: 'downloading',
                binary: 'ffmpeg',
                percent: pct,
                message: `DOWNLOADING FFMPEG GPL (${(downloaded / 1048576).toFixed(1)} MB${total ? ` / ${(total / 1048576).toFixed(1)} MB` : ''})`,
                bytesDownloaded: downloaded,
                bytesTotal: total,
              });
            }
          );

          emitProgress({
            stage: 'extracting',
            binary: 'ffmpeg',
            percent: 100,
            message: 'EXTRACTING FFMPEG.EXE & FFPROBE.EXE...',
          });

          fs.mkdirSync(extractDir, { recursive: true });
          await extractZip(zipPath, { dir: extractDir });

          const foundFfmpeg = findFileRecursively(extractDir, 'ffmpeg.exe');
          const foundFfprobe = findFileRecursively(extractDir, 'ffprobe.exe');

          if (needFfmpeg && foundFfmpeg) {
            fs.copyFileSync(foundFfmpeg, path.join(binDir, 'ffmpeg.exe'));
          }
          if (needFfprobe && foundFfprobe) {
            fs.copyFileSync(foundFfprobe, path.join(binDir, 'ffprobe.exe'));
          }
        } finally {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        }
      } else if (process.platform === 'darwin') {
        const macArch = process.arch === 'arm64' ? 'arm64' : 'amd64';

        const installMacTool = async (tool: 'ffmpeg' | 'ffprobe') => {
          const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), `rippie-${tool}-`));
          const zipPath = path.join(tempRoot, `${tool}.zip`);
          const extractDir = path.join(tempRoot, 'extracted');

          const urls =
            tool === 'ffmpeg'
              ? [
                  `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${macArch}/release/ffmpeg.zip`,
                  'https://evermeet.cx/ffmpeg/getrelease/zip',
                ]
              : [
                  `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${macArch}/release/ffprobe.zip`,
                  'https://evermeet.cx/ffmpeg/getrelease/ffprobe/zip',
                ];

          try {
            emitProgress({
              stage: 'downloading',
              binary: tool,
              percent: 0,
              message: `DOWNLOADING ${tool.toUpperCase()} (MACOS ${macArch.toUpperCase()})...`,
            });

            await downloadFileWithProgress(urls, zipPath, (downloaded, total) => {
              const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
              emitProgress({
                stage: 'downloading',
                binary: tool,
                percent: pct,
                message: `DOWNLOADING ${tool.toUpperCase()} (${(downloaded / 1048576).toFixed(1)} MB${total ? ` / ${(total / 1048576).toFixed(1)} MB` : ''})`,
                bytesDownloaded: downloaded,
                bytesTotal: total,
              });
            });

            emitProgress({
              stage: 'extracting',
              binary: tool,
              percent: 100,
              message: `EXTRACTING ${tool.toUpperCase()}...`,
            });

            fs.mkdirSync(extractDir, { recursive: true });
            await extractZip(zipPath, { dir: extractDir });

            const found = findFileRecursively(extractDir, tool);
            if (!found) {
              throw new Error(`Could not locate ${tool} inside downloaded archive.`);
            }
            const dest = path.join(binDir, tool);
            fs.copyFileSync(found, dest);
            ensureExecutablePermission(dest);
          } finally {
            fs.rmSync(tempRoot, { recursive: true, force: true });
          }
        };

        if (needFfmpeg) await installMacTool('ffmpeg');
        if (needFfprobe) await installMacTool('ffprobe');
      } else {
        throw new Error(
          'Automatic FFmpeg download is configured for Windows and macOS. On Linux, please install ffmpeg via your package manager or set custom paths.'
        );
      }
    }

    emitProgress({
      stage: 'verifying',
      binary: 'all',
      percent: 100,
      message: 'VERIFYING BINARIES & DETECTING HARDWARE ENCODERS...',
    });

    const refreshed = await getEngineStatus();
    emitProgress({
      stage: refreshed.ready ? 'done' : 'error',
      binary: 'all',
      percent: 100,
      message: refreshed.ready ? 'ALL ENGINE BINARIES READY.' : 'ONE OR MORE BINARIES STILL MISSING.',
    });
    return refreshed;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitProgress({
      stage: 'error',
      binary: 'all',
      percent: 0,
      message: `PROVISION ERROR: ${message}`,
    });
    throw err;
  }
}

export async function updateYtdlp(): Promise<{ ok: boolean; output: string }> {
  const ytdlp = await resolveBinary('yt-dlp');
  if (!ytdlp.path) {
    return { ok: false, output: 'yt-dlp binary not found.' };
  }
  try {
    const { stdout, stderr } = await execFileAsync(ytdlp.path, ['-U'], {
      timeout: 60000,
      windowsHide: true,
    });
    const combined = `${stdout}\n${stderr}`.trim();
    // If self-update is blocked by permissions or external package manager, pull latest into managed bin dir
    if (/permission denied|installed via|cannot update|readonly|read-only/i.test(combined)) {
      await installManagedYtdlp(() => {});
      return {
        ok: true,
        output: `${combined}\nFallback: downloaded latest yt-dlp into Rippie managed bin directory.`,
      };
    }
    return { ok: true, output: combined };
  } catch (err: unknown) {
    // Fallback to downloading latest standalone release into managed bin dir
    try {
      await installManagedYtdlp(() => {});
      return {
        ok: true,
        output: 'Downloaded latest yt-dlp release directly into Rippie managed bin directory.',
      };
    } catch {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, output: message };
    }
  }
}

async function installManagedYtdlp(
  emitProgress: (progress: ProvisionProgress) => void
): Promise<string> {
  const binDir = getManagedBinDir();
  fs.mkdirSync(binDir, { recursive: true });
  const ytdlpDest = path.join(binDir, exeName('yt-dlp'));
  const tmpDest = `${ytdlpDest}.download`;
  const ytdlpUrls =
    process.platform === 'win32'
      ? ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe']
      : process.platform === 'darwin'
        ? ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos']
        : ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'];

  emitProgress({
    stage: 'downloading',
    binary: 'yt-dlp',
    percent: 0,
    message: 'UPDATING YT-DLP TO LATEST RELEASE...',
  });

  await downloadFileWithProgress(ytdlpUrls, tmpDest, (downloaded, total) => {
    const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
    emitProgress({
      stage: 'downloading',
      binary: 'yt-dlp',
      percent: pct,
      message: `UPDATING YT-DLP (${(downloaded / 1048576).toFixed(1)} MB${total ? ` / ${(total / 1048576).toFixed(1)} MB` : ''})`,
      bytesDownloaded: downloaded,
      bytesTotal: total,
    });
  });

  ensureExecutablePermission(tmpDest);
  fs.renameSync(tmpDest, ytdlpDest);
  return ytdlpDest;
}

async function fetchLatestYtdlpTag(): Promise<string | null> {
  try {
    const res = await fetch('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest', {
      headers: {
        'User-Agent': 'Rippie-MediaEngine/1.0',
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { tag_name?: string };
    return json.tag_name?.trim() || null;
  } catch {
    return null;
  }
}

async function fetchLatestFfmpegSignature(): Promise<string | null> {
  try {
    if (process.platform === 'win32') {
      const res = await fetch(
        'https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest',
        {
          headers: {
            'User-Agent': 'Rippie-MediaEngine/1.0',
            Accept: 'application/vnd.github+json',
          },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        assets?: Array<{ name?: string; updated_at?: string; id?: number }>;
      };
      const asset = json.assets?.find((a) => a.name === 'ffmpeg-master-latest-win64-gpl.zip');
      return asset ? `${asset.id ?? ''}:${asset.updated_at ?? ''}` : null;
    }

    if (process.platform === 'darwin') {
      const macArch = process.arch === 'arm64' ? 'arm64' : 'amd64';
      const res = await fetch(
        `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${macArch}/release/ffmpeg.zip`,
        {
          method: 'HEAD',
          redirect: 'follow',
          headers: { 'User-Agent': 'Rippie-MediaEngine/1.0' },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!res.ok) return null;
      return res.headers.get('etag') || res.headers.get('last-modified') || res.url;
    }
    return null;
  } catch {
    return null;
  }
}

async function replaceManagedFfmpegPair(
  emitProgress: (progress: ProvisionProgress) => void
): Promise<void> {
  const binDir = getManagedBinDir();
  fs.mkdirSync(binDir, { recursive: true });

  if (process.platform === 'win32') {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rippie-ffmpeg-upd-'));
    const zipPath = path.join(tempRoot, 'ffmpeg-win64-gpl.zip');
    const extractDir = path.join(tempRoot, 'extracted');
    try {
      emitProgress({
        stage: 'downloading',
        binary: 'ffmpeg',
        percent: 0,
        message: 'UPDATING FFMPEG + FFPROBE (WIN64 GPL)...',
      });
      await downloadFileWithProgress(
        ['https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'],
        zipPath,
        (downloaded, total) => {
          const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
          emitProgress({
            stage: 'downloading',
            binary: 'ffmpeg',
            percent: pct,
            message: `UPDATING FFMPEG (${(downloaded / 1048576).toFixed(1)} MB${total ? ` / ${(total / 1048576).toFixed(1)} MB` : ''})`,
            bytesDownloaded: downloaded,
            bytesTotal: total,
          });
        }
      );
      fs.mkdirSync(extractDir, { recursive: true });
      await extractZip(zipPath, { dir: extractDir });
      const foundFfmpeg = findFileRecursively(extractDir, 'ffmpeg.exe');
      const foundFfprobe = findFileRecursively(extractDir, 'ffprobe.exe');
      if (foundFfmpeg) fs.copyFileSync(foundFfmpeg, path.join(binDir, 'ffmpeg.exe'));
      if (foundFfprobe) fs.copyFileSync(foundFfprobe, path.join(binDir, 'ffprobe.exe'));
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  } else if (process.platform === 'darwin') {
    const macArch = process.arch === 'arm64' ? 'arm64' : 'amd64';
    for (const tool of ['ffmpeg', 'ffprobe'] as const) {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), `rippie-${tool}-upd-`));
      const zipPath = path.join(tempRoot, `${tool}.zip`);
      const extractDir = path.join(tempRoot, 'extracted');
      try {
        await downloadFileWithProgress(
          [`https://ffmpeg.martin-riedl.de/redirect/latest/macos/${macArch}/release/${tool}.zip`],
          zipPath,
          (downloaded, total) => {
            const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
            emitProgress({
              stage: 'downloading',
              binary: tool,
              percent: pct,
              message: `UPDATING ${tool.toUpperCase()} (${(downloaded / 1048576).toFixed(1)} MB)`,
              bytesDownloaded: downloaded,
              bytesTotal: total,
            });
          }
        );
        fs.mkdirSync(extractDir, { recursive: true });
        await extractZip(zipPath, { dir: extractDir });
        const found = findFileRecursively(extractDir, tool);
        if (found) {
          const dest = path.join(binDir, tool);
          fs.copyFileSync(found, dest);
          ensureExecutablePermission(dest);
        }
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    }
  }
}

let updateInFlight: Promise<EngineUpdateStatus> | null = null;
const FFMPEG_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export async function checkAndApplyEngineUpdates(opts: {
  force?: boolean;
  hasActiveJobs: () => boolean;
  emitUpdateStatus: (status: EngineUpdateStatus) => void;
  emitProvisionProgress: (progress: ProvisionProgress) => void;
  emitLog?: (level: 'info' | 'ok' | 'warn' | 'error', text: string) => void;
}): Promise<EngineUpdateStatus> {
  if (updateInFlight) return updateInFlight;

  const run = async (): Promise<EngineUpdateStatus> => {
    const updatedComponents: Array<'yt-dlp' | 'ffmpeg' | 'ffprobe'> = [];
    const settings = loadSettings();

    opts.emitUpdateStatus({
      state: 'checking',
      message: 'CHECKING ENGINE UPDATES (YT-DLP & FFMPEG)...',
      updatedComponents: [],
      checkedAt: Date.now(),
    });

    try {
      const engine = await getEngineStatus();

      // 1) Always keep yt-dlp current (critical for YouTube reliability)
      if (engine.binaries.ytdlp.path && !opts.hasActiveJobs()) {
        const latestTag = await fetchLatestYtdlpTag();
        const currentVer = engine.binaries.ytdlp.version?.trim() || '';

        const needsYtdlpUpdate =
          opts.force || !latestTag || (currentVer !== '' && currentVer !== latestTag);

        if (needsYtdlpUpdate) {
          opts.emitUpdateStatus({
            state: 'updating',
            message: latestTag
              ? `UPDATING YT-DLP (${currentVer || 'LOCAL'} → ${latestTag})...`
              : 'CHECKING YT-DLP SELF-UPDATE...',
            updatedComponents,
            checkedAt: Date.now(),
          });

          if (engine.binaries.ytdlp.source === 'managed' && latestTag && currentVer !== latestTag) {
            await installManagedYtdlp(opts.emitProvisionProgress);
            updatedComponents.push('yt-dlp');
            opts.emitLog?.('ok', `AUTO-UPDATE: YT-DLP UPDATED TO ${latestTag}`);
          } else {
            const res = await updateYtdlp();
            if (res.ok && /updated yt-dlp|fallback: downloaded|downloaded latest/i.test(res.output)) {
              updatedComponents.push('yt-dlp');
              opts.emitLog?.('ok', `AUTO-UPDATE: YT-DLP UPDATED (${res.output.split(/\r?\n/)[0]})`);
            } else if (!res.ok) {
              opts.emitLog?.('warn', `AUTO-UPDATE YT-DLP NOTE: ${res.output}`);
            }
          }
        }
      }

      // 2) Update Rippie-managed FFmpeg + FFprobe when a newer build exists (weekly or forced)
      const isManagedFfmpeg = engine.binaries.ffmpeg.source === 'managed';
      const ffmpegDue =
        opts.force ||
        !settings.lastUpdateCheckAt ||
        Date.now() - settings.lastUpdateCheckAt > FFMPEG_CHECK_INTERVAL_MS;

      if (isManagedFfmpeg && ffmpegDue && !opts.hasActiveJobs()) {
        const remoteSig = await fetchLatestFfmpegSignature();
        if (remoteSig && settings.lastFfmpegSignature && remoteSig !== settings.lastFfmpegSignature) {
          opts.emitUpdateStatus({
            state: 'updating',
            message: 'UPDATING FFMPEG & FFPROBE TO LATEST GPL BUILD...',
            updatedComponents,
            checkedAt: Date.now(),
          });
          await replaceManagedFfmpegPair(opts.emitProvisionProgress);
          updatedComponents.push('ffmpeg', 'ffprobe');
          saveSettings({ lastFfmpegSignature: remoteSig });
          opts.emitLog?.('ok', 'AUTO-UPDATE: FFMPEG & FFPROBE UPDATED TO LATEST GPL BUILD.');
        } else if (remoteSig && !settings.lastFfmpegSignature) {
          // Record baseline signature on first check so we only update when a newer build appears
          saveSettings({ lastFfmpegSignature: remoteSig });
        }
      }

      const checkedAt = Date.now();
      saveSettings({ lastUpdateCheckAt: checkedAt });

      const finalStatus: EngineUpdateStatus =
        updatedComponents.length > 0
          ? {
              state: 'updated',
              message: `UPDATED: ${updatedComponents.join(', ').toUpperCase()}`,
              updatedComponents,
              checkedAt,
            }
          : {
              state: 'up_to_date',
              message: 'ALL ENGINE BINARIES UP TO DATE',
              updatedComponents: [],
              checkedAt,
            };

      opts.emitUpdateStatus(finalStatus);
      opts.emitLog?.('info', `AUTO-UPDATE: ${finalStatus.message}`);
      return finalStatus;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errStatus: EngineUpdateStatus = {
        state: 'error',
        message: `UPDATE CHECK FAILED: ${msg}`,
        updatedComponents,
        checkedAt: Date.now(),
      };
      opts.emitUpdateStatus(errStatus);
      opts.emitLog?.('warn', errStatus.message);
      return errStatus;
    } finally {
      updateInFlight = null;
    }
  };

  updateInFlight = run();
  return updateInFlight;
}

