import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AppSettings,
  AppUpdateStatus,
  ConsoleLogEntry,
  EngineUpdateStatus,
  EnqueueConvertPayload,
  EnqueueYoutubePayload,
  JobKind,
  ProvisionProgress,
  RippieApi,
  RippieJob,
  TranscodeSettings,
} from '../shared/types';

const api: RippieApi = {
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),

  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  provisionBinaries: () => ipcRenderer.invoke('engine:provision'),
  updateYtdlp: () => ipcRenderer.invoke('engine:update-ytdlp'),
  checkEngineUpdates: (force?: boolean) => ipcRenderer.invoke('engine:check-updates', force),

  getAppUpdateStatus: () => ipcRenderer.invoke('app-update:status'),
  checkAppUpdates: () => ipcRenderer.invoke('app-update:check'),
  installAppUpdate: () => ipcRenderer.invoke('app-update:install'),
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:open-external', url),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:save', patch),

  pickDirectory: (initialPath?: string) => ipcRenderer.invoke('dialog:pick-dir', initialPath),
  pickMediaFiles: () => ipcRenderer.invoke('dialog:pick-media'),
  pickExecutable: (title: string) => ipcRenderer.invoke('dialog:pick-exe', title),
  openPath: (targetPath: string) => ipcRenderer.invoke('shell:open-path', targetPath),
  revealInFolder: (targetPath: string) => ipcRenderer.invoke('shell:reveal', targetPath),
  getFilePath: (file: File) => webUtils.getPathForFile(file),

  probeFiles: (filePaths: string[]) => ipcRenderer.invoke('probe:files', filePaths),
  inspectYoutubeUrl: (url: string, allowPlaylist = false) =>
    ipcRenderer.invoke('probe:youtube', url, allowPlaylist),
  previewCommand: (
    kind: JobKind,
    source: string,
    outputDir: string,
    settings: TranscodeSettings
  ) => ipcRenderer.invoke('runner:preview', { kind, source, outputDir, settings }),

  getJobs: () => ipcRenderer.invoke('runner:get-jobs'),
  enqueueYoutube: (payload: EnqueueYoutubePayload) =>
    ipcRenderer.invoke('runner:enqueue-youtube', payload),
  enqueueConvert: (payload: EnqueueConvertPayload) =>
    ipcRenderer.invoke('runner:enqueue-convert', payload),
  abortJob: (jobId: string) => ipcRenderer.invoke('runner:abort', jobId),
  removeJob: (jobId: string) => ipcRenderer.invoke('runner:remove', jobId),
  clearFinishedJobs: () => ipcRenderer.invoke('runner:clear-finished'),

  onJobsUpdated: (cb: (jobs: RippieJob[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, jobs: RippieJob[]) => cb(jobs);
    ipcRenderer.on('runner:jobs-updated', listener);
    return () => ipcRenderer.removeListener('runner:jobs-updated', listener);
  },

  onLog: (cb: (entry: ConsoleLogEntry) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, entry: ConsoleLogEntry) => cb(entry);
    ipcRenderer.on('runner:log', listener);
    return () => ipcRenderer.removeListener('runner:log', listener);
  },

  onProvisionProgress: (cb: (progress: ProvisionProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ProvisionProgress) =>
      cb(progress);
    ipcRenderer.on('engine:provision-progress', listener);
    return () => ipcRenderer.removeListener('engine:provision-progress', listener);
  },

  onUpdateStatus: (cb: (status: EngineUpdateStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: EngineUpdateStatus) =>
      cb(status);
    ipcRenderer.on('engine:update-status', listener);
    return () => ipcRenderer.removeListener('engine:update-status', listener);
  },

  onAppUpdateStatus: (cb: (status: AppUpdateStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: AppUpdateStatus) =>
      cb(status);
    ipcRenderer.on('app-update:status-changed', listener);
    return () => ipcRenderer.removeListener('app-update:status-changed', listener);
  },
};

contextBridge.exposeInMainWorld('rippie', api);
