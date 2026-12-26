export type PlatformId = 'win32' | 'darwin' | 'linux';
export type ArchId = 'x64' | 'arm64' | string;

export type AppView = 'welcome' | 'download' | 'convert' | 'queue' | 'engine';

export type TargetPreset = 'mp3' | 'mp4_direct' | 'hap_q' | 'prores' | 'h264' | 'h265';

export type Mp3Quality = 'v0' | '320k' | '256k' | '192k' | '128k';

export type HapFormat = 'hap_q' | 'hap' | 'hap_alpha';

export type ProResProfile = '0' | '1' | '2' | '3' | '4';
// 0 = Proxy, 1 = LT, 2 = Standard 422, 3 = 422 HQ, 4 = 4444

export type RateControlMode = 'crf' | 'bitrate';

export type HardwareAccelPreference = 'auto' | 'cpu' | 'nvenc' | 'qsv' | 'amf' | 'videotoolbox';

export type AudioMode = 'aac_320' | 'aac_192' | 'pcm_s16le' | 'copy' | 'none';

export type VideoResolutionCap = 'best' | '2160' | '1440' | '1080' | '720';

export type TrimCutMode = 'exact' | 'fast';

export interface TranscodeSettings {
  preset: TargetPreset;
  // YouTube specific
  resolutionCap: VideoResolutionCap;
  allowPlaylist: boolean;
  trimEnabled: boolean;
  trimStartSec: number | null;
  trimEndSec: number | null;
  trimCutMode: TrimCutMode;
  // MP3 specific
  mp3Quality: Mp3Quality;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  // HAP Q specific
  hapFormat: HapFormat;
  hapChunks: 1 | 4 | 8 | 16;
  // ProRes specific
  proresProfile: ProResProfile;
  // H.264 / H.265 specific
  rateControl: RateControlMode;
  crf: number; // e.g. 16 - 28
  videoBitrateMbps: number; // e.g. 2 - 100
  hwAccel: HardwareAccelPreference;
  // Audio (for video codecs)
  audioMode: AudioMode;
  // Optional scale & fps override for conversions
  scaleHeight: 'source' | '2160' | '1440' | '1080' | '720';
  fpsOverride: 'source' | '60' | '30' | '25' | '24';
}

export interface BinaryInfo {
  name: 'ffmpeg' | 'ffprobe' | 'yt-dlp';
  path: string | null;
  source: 'custom' | 'managed' | 'system' | 'missing';
  version: string | null;
}

export interface DetectedEncoders {
  h264: HardwareAccelPreference[];
  h265: HardwareAccelPreference[];
  proresVideotoolbox: boolean;
  hap: boolean;
  proresKs: boolean;
}

export interface EngineStatus {
  platform: PlatformId;
  arch: ArchId;
  ready: boolean;
  managedBinDir: string;
  binaries: {
    ffmpeg: BinaryInfo;
    ffprobe: BinaryInfo;
    ytdlp: BinaryInfo;
  };
  encoders: DetectedEncoders;
}

export interface ProvisionProgress {
  stage: 'idle' | 'downloading' | 'extracting' | 'verifying' | 'done' | 'error';
  binary: 'ffmpeg' | 'ffprobe' | 'yt-dlp' | 'all';
  percent: number;
  message: string;
  bytesDownloaded?: number;
  bytesTotal?: number;
}

export interface EngineUpdateStatus {
  state: 'idle' | 'checking' | 'updating' | 'up_to_date' | 'updated' | 'error';
  message: string;
  updatedComponents: Array<'yt-dlp' | 'ffmpeg' | 'ffprobe'>;
  checkedAt: number | null;
}

export interface AppUpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'up_to_date'
    | 'error'
    | 'dev_mode';
  currentVersion: string;
  latestVersion: string | null;
  percent: number;
  message: string;
  releaseUrl: string | null;
}

export interface AppSettings {
  defaultOutputDir: string;
  customFfmpegPath: string;
  customFfprobePath: string;
  customYtdlpPath: string;
  skipWelcomeScreen: boolean;
  autoUpdateEngine: boolean;
  lastFfmpegSignature: string;
  lastUpdateCheckAt: number | null;
}

export interface MediaFileInfo {
  id: string;
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  pixelFormat: string | null;
  bitrateKbps: number | null;
}

export interface YoutubeVideoInfo {
  url: string;
  title: string;
  uploader: string | null;
  durationSec: number | null;
  thumbnail: string | null;
  previewStreamUrl: string | null;
  previewAudioUrl: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  isPlaylist: boolean;
  playlistCount?: number;
}

export type JobKind = 'youtube' | 'convert';
export type JobStatus = 'queued' | 'downloading' | 'encoding' | 'done' | 'error' | 'aborted';

export interface RippieJob {
  id: string;
  kind: JobKind;
  label: string;
  source: string; // URL or local filePath
  outputDir: string;
  outputPath: string | null;
  settings: TranscodeSettings;
  status: JobStatus;
  phaseLabel: string;
  progress: number; // 0..100
  speed: string | null;
  eta: string | null;
  error: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  commandPreview: string;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'cmd' | 'stderr' | 'warn' | 'error' | 'ok';
  jobId?: string;
  text: string;
}

export interface EnqueueYoutubePayload {
  url: string;
  titleHint?: string;
  outputDir: string;
  settings: TranscodeSettings;
}

export interface EnqueueConvertPayload {
  filePaths: string[];
  outputDir: string;
  settings: TranscodeSettings;
}

export const DEFAULT_TRANSCODE_SETTINGS: TranscodeSettings = {
  preset: 'hap_q',
  resolutionCap: 'best',
  allowPlaylist: false,
  trimEnabled: false,
  trimStartSec: null,
  trimEndSec: null,
  trimCutMode: 'exact',
  mp3Quality: 'v0',
  embedMetadata: true,
  embedThumbnail: true,
  hapFormat: 'hap_q',
  hapChunks: 4,
  proresProfile: '3',
  rateControl: 'crf',
  crf: 18,
  videoBitrateMbps: 18,
  hwAccel: 'auto',
  audioMode: 'pcm_s16le',
  scaleHeight: 'source',
  fpsOverride: 'source',
};

export interface RippieApi {
  // Window controls
  windowMinimize: () => Promise<void>;
  windowMaximize: () => Promise<void>;
  windowClose: () => Promise<void>;
  // Engine & Binaries
  getEngineStatus: () => Promise<EngineStatus>;
  provisionBinaries: () => Promise<EngineStatus>;
  updateYtdlp: () => Promise<{ ok: boolean; output: string }>;
  checkEngineUpdates: (force?: boolean) => Promise<EngineUpdateStatus>;
  // App Self-Updater (electron-updater via GitHub Releases)
  getAppUpdateStatus: () => Promise<AppUpdateStatus>;
  checkAppUpdates: () => Promise<AppUpdateStatus>;
  installAppUpdate: () => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  // Settings
  getSettings: () => Promise<AppSettings>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  // File dialogs & system
  pickDirectory: (initialPath?: string) => Promise<string | null>;
  pickMediaFiles: () => Promise<string[]>;
  pickExecutable: (title: string) => Promise<string | null>;
  openPath: (targetPath: string) => Promise<void>;
  revealInFolder: (targetPath: string) => Promise<void>;
  getFilePath: (file: File) => string;
  // Probing
  probeFiles: (filePaths: string[]) => Promise<MediaFileInfo[]>;
  inspectYoutubeUrl: (url: string, allowPlaylist?: boolean) => Promise<YoutubeVideoInfo>;
  previewCommand: (kind: JobKind, source: string, outputDir: string, settings: TranscodeSettings) => Promise<string>;
  // Jobs
  getJobs: () => Promise<RippieJob[]>;
  enqueueYoutube: (payload: EnqueueYoutubePayload) => Promise<RippieJob>;
  enqueueConvert: (payload: EnqueueConvertPayload) => Promise<RippieJob[]>;
  abortJob: (jobId: string) => Promise<void>;
  removeJob: (jobId: string) => Promise<void>;
  clearFinishedJobs: () => Promise<void>;
  // Events
  onJobsUpdated: (cb: (jobs: RippieJob[]) => void) => () => void;
  onLog: (cb: (entry: ConsoleLogEntry) => void) => () => void;
  onProvisionProgress: (cb: (progress: ProvisionProgress) => void) => () => void;
  onUpdateStatus: (cb: (status: EngineUpdateStatus) => void) => () => void;
  onAppUpdateStatus: (cb: (status: AppUpdateStatus) => void) => () => void;
}
