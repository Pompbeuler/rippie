import { ChildProcess, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getTrimFilenameSuffix } from '../shared/timecode';
import type {
  ConsoleLogEntry,
  EnqueueConvertPayload,
  EnqueueYoutubePayload,
  JobKind,
  RippieJob,
  TranscodeSettings,
} from '../shared/types';
import { getEngineStatus, updateYtdlp } from './binaries';
import {
  buildFfmpegArgs,
  buildYtdlpArgs,
  formatCommandPreview,
  getOutputExtension,
  getOutputSuffix,
} from './encoders';
import { probeMediaFile } from './probe';
import { loadSettings } from './store';

function formatTimeStamp(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const s = Math.round(seconds);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class JobRunner {
  private jobs: RippieJob[] = [];
  private activeJobId: string | null = null;
  private activeProcess: ChildProcess | null = null;
  private abortedJobIds = new Set<string>();

  constructor(
    private readonly onJobsChanged: (jobs: RippieJob[]) => void,
    private readonly onLog: (entry: ConsoleLogEntry) => void
  ) {}

  private emitLog(
    level: ConsoleLogEntry['level'],
    text: string,
    jobId?: string
  ): void {
    this.onLog({
      id: crypto.randomUUID(),
      timestamp: formatTimeStamp(),
      level,
      jobId,
      text,
    });
  }

  private emitJobs(): void {
    this.onJobsChanged(this.jobs.map((j) => ({ ...j })));
  }

  public getJobs(): RippieJob[] {
    return this.jobs.map((j) => ({ ...j }));
  }

  public hasActiveJobs(): boolean {
    return this.activeJobId !== null;
  }

  public async previewCommand(
    kind: JobKind,
    source: string,
    outputDir: string,
    settings: TranscodeSettings
  ): Promise<string> {
    const engine = await getEngineStatus();
    const ffmpegPath = engine.binaries.ffmpeg.path ?? 'ffmpeg';
    const ytdlpPath = engine.binaries.ytdlp.path ?? 'yt-dlp';

    if (kind === 'youtube') {
      const needsTranscode = settings.preset !== 'mp3' && settings.preset !== 'mp4_direct';
      const ytdlpArgs = buildYtdlpArgs({
        url: source || '<YOUTUBE_URL>',
        outputDir: needsTranscode ? path.join(outputDir, '_rippie_tmp') : outputDir,
        ffmpegPath,
        settings,
        forTempTranscode: needsTranscode,
      });
      const step1 = formatCommandPreview(ytdlpPath, ytdlpArgs);
      if (!needsTranscode) return step1;

      const ext = getOutputExtension(settings);
      const suffix = getOutputSuffix(settings);
      const trimSuffix = getTrimFilenameSuffix(settings);
      const ffmpegArgs = buildFfmpegArgs({
        inputPath: path.join(outputDir, '_rippie_tmp', '<title>.mp4'),
        outputPath: path.join(outputDir, `<title>${trimSuffix}${suffix}${ext}`),
        settings,
        detectedEncoders: engine.encoders,
        withProgressPipe: false,
      });
      return `${step1}\n&& ${formatCommandPreview(ffmpegPath, ffmpegArgs)}`;
    }

    const inputPath = source || '<INPUT_FILE>';
    const baseName = source ? path.parse(source).name : '<filename>';
    const ext = getOutputExtension(settings);
    const suffix = getOutputSuffix(settings);
    let outPath = path.join(outputDir, `${baseName}${suffix}${ext}`);
    if (source && path.resolve(outPath) === path.resolve(source)) {
      outPath = path.join(outputDir, `${baseName}_rippie${ext}`);
    }
    const ffmpegArgs = buildFfmpegArgs({
      inputPath,
      outputPath: outPath,
      settings,
      detectedEncoders: engine.encoders,
      withProgressPipe: false,
    });
    return formatCommandPreview(ffmpegPath, ffmpegArgs);
  }

  public async enqueueYoutube(payload: EnqueueYoutubePayload): Promise<RippieJob> {
    const cmd = await this.previewCommand(
      'youtube',
      payload.url,
      payload.outputDir,
      payload.settings
    );
    const job: RippieJob = {
      id: crypto.randomUUID(),
      kind: 'youtube',
      label: payload.titleHint?.trim() || payload.url,
      source: payload.url.trim(),
      outputDir: payload.outputDir,
      outputPath: null,
      settings: { ...payload.settings },
      status: 'queued',
      phaseLabel: 'QUEUED',
      progress: 0,
      speed: null,
      eta: null,
      error: null,
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
      commandPreview: cmd,
    };
    this.jobs.unshift(job);
    this.emitJobs();
    this.emitLog('info', `QUEUED YOUTUBE JOB: ${job.label} [${job.settings.preset.toUpperCase()}]`, job.id);
    this.pumpQueue();
    return job;
  }

  public async enqueueConvert(payload: EnqueueConvertPayload): Promise<RippieJob[]> {
    const created: RippieJob[] = [];
    for (const filePath of payload.filePaths) {
      const cmd = await this.previewCommand(
        'convert',
        filePath,
        payload.outputDir,
        payload.settings
      );
      const job: RippieJob = {
        id: crypto.randomUUID(),
        kind: 'convert',
        label: path.basename(filePath),
        source: filePath,
        outputDir: payload.outputDir,
        outputPath: null,
        settings: { ...payload.settings },
        status: 'queued',
        phaseLabel: 'QUEUED',
        progress: 0,
        speed: null,
        eta: null,
        error: null,
        createdAt: Date.now(),
        startedAt: null,
        finishedAt: null,
        commandPreview: cmd,
      };
      this.jobs.unshift(job);
      created.push(job);
      this.emitLog('info', `QUEUED CONVERT JOB: ${job.label} → ${job.settings.preset.toUpperCase()}`, job.id);
    }
    this.emitJobs();
    this.pumpQueue();
    return created;
  }

  public abortJob(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;

    this.abortedJobIds.add(jobId);
    if (job.status === 'queued') {
      job.status = 'aborted';
      job.phaseLabel = 'ABORTED';
      job.finishedAt = Date.now();
      this.emitJobs();
      this.emitLog('warn', `JOB ABORTED BEFORE START: ${job.label}`, job.id);
      return;
    }

    if (this.activeJobId === jobId && this.activeProcess) {
      this.emitLog('warn', `ABORTING ACTIVE JOB: ${job.label}`, job.id);
      try {
        this.activeProcess.stdin?.write('q\n');
      } catch {
        // ignore
      }
      setTimeout(() => {
        if (this.activeJobId === jobId && this.activeProcess && !this.activeProcess.killed) {
          this.activeProcess.kill('SIGKILL');
        }
      }, 600);
    }
  }

  public removeJob(jobId: string): void {
    if (this.activeJobId === jobId) {
      this.abortJob(jobId);
    }
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
    this.emitJobs();
  }

  public clearFinishedJobs(): void {
    this.jobs = this.jobs.filter(
      (j) => j.status === 'queued' || j.status === 'downloading' || j.status === 'encoding'
    );
    this.emitJobs();
  }

  private pumpQueue(): void {
    if (this.activeJobId) return;
    // Process oldest queued job first (FIFO)
    const next = [...this.jobs].reverse().find((j) => j.status === 'queued');
    if (!next) return;
    void this.runJob(next);
  }

  private async runJob(job: RippieJob): Promise<void> {
    this.activeJobId = job.id;
    job.startedAt = Date.now();
    this.emitJobs();

    try {
      const engine = await getEngineStatus();
      if (!engine.binaries.ffmpeg.path) {
        throw new Error('FFmpeg binary is missing. Open M·04 ENGINE to install.');
      }
      if (job.kind === 'youtube' && !engine.binaries.ytdlp.path) {
        throw new Error('yt-dlp binary is missing. Open M·04 ENGINE to install.');
      }

      fs.mkdirSync(job.outputDir, { recursive: true });

      if (job.kind === 'youtube') {
        try {
          await this.executeYoutubeJob(
            job,
            engine.binaries.ytdlp.path!,
            engine.binaries.ffmpeg.path,
            engine.binaries.ffprobe.path,
            engine.encoders
          );
        } catch (firstErr) {
          // Auto-heal: if yt-dlp fails (often due to YouTube API change), update yt-dlp once & retry
          const appSettings = loadSettings();
          if (appSettings.autoUpdateEngine && !this.abortedJobIds.has(job.id)) {
            job.phaseLabel = 'AUTO-HEAL · UPDATING YT-DLP & RETRYING';
            job.progress = 0;
            this.emitJobs();
            this.emitLog(
              'warn',
              'YOUTUBE FETCH FAILED — AUTO-UPDATING YT-DLP AND RETRYING ONCE...',
              job.id
            );
            const upd = await updateYtdlp();
            this.emitLog(upd.ok ? 'ok' : 'warn', `AUTO-HEAL YT-DLP: ${upd.output}`, job.id);

            const refreshed = await getEngineStatus();
            if (!refreshed.binaries.ytdlp.path || !refreshed.binaries.ffmpeg.path) {
              throw firstErr;
            }
            await this.executeYoutubeJob(
              job,
              refreshed.binaries.ytdlp.path,
              refreshed.binaries.ffmpeg.path,
              refreshed.binaries.ffprobe.path,
              refreshed.encoders
            );
          } else {
            throw firstErr;
          }
        }
      } else {
        await this.executeConvertJob(job, engine.binaries.ffmpeg.path, engine.binaries.ffprobe.path, engine.encoders);
      }

      if (this.abortedJobIds.has(job.id)) {
        job.status = 'aborted';
        job.phaseLabel = 'ABORTED';
        job.finishedAt = Date.now();
        this.emitLog('warn', `JOB ABORTED: ${job.label}`, job.id);
      } else {
        job.status = 'done';
        job.phaseLabel = 'COMPLETE';
        job.progress = 100;
        job.eta = '00:00';
        job.finishedAt = Date.now();
        this.emitLog('ok', `COMPLETE: ${job.outputPath || job.outputDir}`, job.id);
      }
    } catch (err) {
      if (this.abortedJobIds.has(job.id)) {
        job.status = 'aborted';
        job.phaseLabel = 'ABORTED';
        job.finishedAt = Date.now();
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        job.status = 'error';
        job.phaseLabel = 'FAILED';
        job.error = msg;
        job.finishedAt = Date.now();
        this.emitLog('error', `JOB FAILED: ${msg}`, job.id);
      }
    } finally {
      this.activeJobId = null;
      this.activeProcess = null;
      this.abortedJobIds.delete(job.id);
      this.emitJobs();
      this.pumpQueue();
    }
  }

  private async executeYoutubeJob(
    job: RippieJob,
    ytdlpPath: string,
    ffmpegPath: string,
    ffprobePath: string | null,
    detectedEncoders: Awaited<ReturnType<typeof getEngineStatus>>['encoders']
  ): Promise<void> {
    const needsTranscode = job.settings.preset !== 'mp3' && job.settings.preset !== 'mp4_direct';

    if (!needsTranscode) {
      job.status = 'downloading';
      job.phaseLabel = job.settings.preset === 'mp3' ? 'FETCHING AUDIO · MP3' : 'FETCHING MP4 DIRECT';
      this.emitJobs();

      const args = buildYtdlpArgs({
        url: job.source,
        outputDir: job.outputDir,
        ffmpegPath,
        settings: job.settings,
        forTempTranscode: false,
      });

      const destPath = await this.spawnYtdlp(job, ytdlpPath, args, 0, 100);
      if (destPath) {
        job.outputPath = destPath;
      } else {
        job.outputPath = job.outputDir;
      }
      return;
    }

    // Two-stage YouTube -> Transcode pipeline (with guaranteed temp cleanup)
    const tempDir = path.join(job.outputDir, `_rippie_tmp_${job.id.slice(0, 8)}`);
    fs.mkdirSync(tempDir, { recursive: true });

    try {
      job.status = 'downloading';
      job.phaseLabel = 'STAGE 1/2 · DOWNLOADING SOURCE';
      this.emitJobs();

      const ytdlpArgs = buildYtdlpArgs({
        url: job.source,
        outputDir: tempDir,
        ffmpegPath,
        settings: job.settings,
        forTempTranscode: true,
      });

      await this.spawnYtdlp(job, ytdlpPath, ytdlpArgs, 0, 45);
      if (this.abortedJobIds.has(job.id)) return;

      const downloadedFiles = fs
        .readdirSync(tempDir)
        .filter((f) => /\.(mp4|mkv|webm|mov|m4v)$/i.test(f))
        .map((f) => path.join(tempDir, f));

      if (downloadedFiles.length === 0) {
        throw new Error('No downloaded video file found in temporary directory.');
      }

      job.status = 'encoding';
      const totalFiles = downloadedFiles.length;
      const ext = getOutputExtension(job.settings);
      const suffix = getOutputSuffix(job.settings);
      const trimSuffix = getTrimFilenameSuffix(job.settings);

      for (let i = 0; i < totalFiles; i++) {
        if (this.abortedJobIds.has(job.id)) return;
        const src = downloadedFiles[i];
        const baseName = path.parse(src).name;
        const dst = path.join(job.outputDir, `${baseName}${trimSuffix}${suffix}${ext}`);

        job.phaseLabel =
          totalFiles > 1
            ? `STAGE 2/2 · TRANSCODING (${i + 1}/${totalFiles})`
            : `STAGE 2/2 · TRANSCODING ${job.settings.preset.toUpperCase()}`;
        this.emitJobs();

        const probe = await probeMediaFile(ffprobePath, src);
        const rangeStart = 45 + Math.round((i / totalFiles) * 55);
        const rangeEnd = 45 + Math.round(((i + 1) / totalFiles) * 55);

        const ffmpegArgs = buildFfmpegArgs({
          inputPath: src,
          outputPath: dst,
          settings: job.settings,
          detectedEncoders,
          withProgressPipe: true,
        });

        await this.spawnFfmpeg(job, ffmpegPath, ffmpegArgs, probe.durationSec, rangeStart, rangeEnd);
        job.outputPath = dst;
      }
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }

  private async executeConvertJob(
    job: RippieJob,
    ffmpegPath: string,
    ffprobePath: string | null,
    detectedEncoders: Awaited<ReturnType<typeof getEngineStatus>>['encoders']
  ): Promise<void> {
    if (!fs.existsSync(job.source)) {
      throw new Error(`Source file does not exist: ${job.source}`);
    }

    job.status = 'encoding';
    job.phaseLabel = `ENCODING · ${job.settings.preset.toUpperCase()}`;
    this.emitJobs();

    const probe = await probeMediaFile(ffprobePath, job.source);
    const baseName = path.parse(job.source).name;
    const ext = getOutputExtension(job.settings);
    const suffix = getOutputSuffix(job.settings);

    let outPath = path.join(job.outputDir, `${baseName}${suffix}${ext}`);
    if (path.resolve(outPath) === path.resolve(job.source)) {
      outPath = path.join(job.outputDir, `${baseName}_rippie${ext}`);
    }

    const args = buildFfmpegArgs({
      inputPath: job.source,
      outputPath: outPath,
      settings: job.settings,
      detectedEncoders,
      withProgressPipe: true,
    });

    await this.spawnFfmpeg(job, ffmpegPath, args, probe.durationSec, 0, 100);
    job.outputPath = outPath;
  }

  private spawnYtdlp(
    job: RippieJob,
    ytdlpPath: string,
    args: string[],
    rangeStart: number,
    rangeEnd: number
  ): Promise<string | null> {
    return new Promise((resolve, reject) => {
      this.emitLog('cmd', formatCommandPreview(ytdlpPath, args), job.id);
      const child = spawn(ytdlpPath, args, { windowsHide: true });
      this.activeProcess = child;

      let detectedDest: string | null = null;
      let lastErrorLine = '';

      const handleLine = (line: string, isErr: boolean) => {
        const trimmed = line.trim();
        if (!trimmed) return;

        // Parse destination paths
        const extractMatch = trimmed.match(/^\[ExtractAudio\]\s+Destination:\s+(.+)$/i);
        if (extractMatch) detectedDest = extractMatch[1].trim();

        const mergeMatch = trimmed.match(/^\[Merger\]\s+Merging formats into\s+"(.+)"$/i);
        if (mergeMatch) detectedDest = mergeMatch[1].trim();

        const dlDestMatch = trimmed.match(/^\[download\]\s+Destination:\s+(.+)$/i);
        if (dlDestMatch && !detectedDest) detectedDest = dlDestMatch[1].trim();

        // Parse download progress
        const pctMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (pctMatch) {
          const rawPct = Math.min(100, Math.max(0, Number(pctMatch[1])));
          const speedMatch = trimmed.match(/at\s+([^\s]+)\s+ETA\s+([^\s]+)/i);
          job.progress = Math.round(rangeStart + (rawPct / 100) * (rangeEnd - rangeStart));
          if (speedMatch) {
            job.speed = speedMatch[1];
            job.eta = speedMatch[2];
          }
          this.emitJobs();
          return;
        }

        if (isErr) {
          lastErrorLine = trimmed;
          this.emitLog('stderr', trimmed, job.id);
        } else {
          this.emitLog('info', trimmed, job.id);
        }
      };

      let outBuf = '';
      child.stdout.on('data', (chunk: Buffer) => {
        outBuf += chunk.toString('utf-8');
        const lines = outBuf.split(/\r?\n/);
        outBuf = lines.pop() ?? '';
        for (const l of lines) handleLine(l, false);
      });

      let errBuf = '';
      child.stderr.on('data', (chunk: Buffer) => {
        errBuf += chunk.toString('utf-8');
        const lines = errBuf.split(/\r?\n/);
        errBuf = lines.pop() ?? '';
        for (const l of lines) handleLine(l, true);
      });

      child.on('error', (err) => reject(err));
      child.on('close', (code) => {
        if (outBuf.trim()) handleLine(outBuf, false);
        if (errBuf.trim()) handleLine(errBuf, true);
        if (this.abortedJobIds.has(job.id)) {
          resolve(null);
          return;
        }
        if (code === 0) {
          job.progress = rangeEnd;
          this.emitJobs();
          resolve(detectedDest);
        } else {
          reject(new Error(lastErrorLine || `yt-dlp exited with code ${code}`));
        }
      });
    });
  }

  private spawnFfmpeg(
    job: RippieJob,
    ffmpegPath: string,
    args: string[],
    durationSec: number | null,
    rangeStart: number,
    rangeEnd: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      this.emitLog('cmd', formatCommandPreview(ffmpegPath, args), job.id);
      const child = spawn(ffmpegPath, args, { windowsHide: true });
      this.activeProcess = child;

      let lastErrLine = '';
      let outTimeUs = 0;
      let speedStr: string | null = null;
      let speedNum = 0;

      let outBuf = '';
      child.stdout.on('data', (chunk: Buffer) => {
        outBuf += chunk.toString('utf-8');
        const lines = outBuf.split(/\r?\n/);
        outBuf = lines.pop() ?? '';

        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          const eq = line.indexOf('=');
          if (eq === -1) continue;
          const key = line.slice(0, eq).trim();
          const val = line.slice(eq + 1).trim();

          if (key === 'out_time_us' || key === 'out_time_ms') {
            const parsed = Number(val);
            if (Number.isFinite(parsed) && parsed >= 0) {
              outTimeUs = parsed;
            }
          } else if (key === 'speed') {
            speedStr = val === 'N/A' ? null : val;
            const m = val.match(/([\d.]+)x/);
            speedNum = m ? Number(m[1]) : 0;
          } else if (key === 'progress') {
            if (durationSec && durationSec > 0) {
              const currentSec = outTimeUs / 1_000_000;
              const frac = Math.min(1, Math.max(0, currentSec / durationSec));
              job.progress = Math.round(rangeStart + frac * (rangeEnd - rangeStart));
              if (speedNum > 0) {
                const remainingSec = Math.max(0, (durationSec - currentSec) / speedNum);
                job.eta = formatEta(remainingSec);
              }
            }
            job.speed = speedStr;
            this.emitJobs();
          }
        }
      });

      let errBuf = '';
      child.stderr.on('data', (chunk: Buffer) => {
        errBuf += chunk.toString('utf-8');
        const lines = errBuf.split(/\r?\n/);
        errBuf = lines.pop() ?? '';
        for (const raw of lines) {
          const trimmed = raw.trim();
          if (!trimmed) continue;
          lastErrLine = trimmed;
          this.emitLog('stderr', trimmed, job.id);
        }
      });

      child.on('error', (err) => reject(err));
      child.on('close', (code) => {
        if (errBuf.trim()) {
          lastErrLine = errBuf.trim();
          this.emitLog('stderr', lastErrLine, job.id);
        }
        if (this.abortedJobIds.has(job.id)) {
          resolve();
          return;
        }
        if (code === 0) {
          job.progress = rangeEnd;
          this.emitJobs();
          resolve();
        } else {
          reject(new Error(lastErrLine || `ffmpeg exited with code ${code}`));
        }
      });
    });
  }
}
