import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { AppUpdateStatus } from '../shared/types';

const GITHUB_RELEASES_URL = 'https://github.com/Pompbeuler/rippie/releases/latest';

export class AppUpdaterController {
  private status: AppUpdateStatus;
  private initialized = false;

  constructor(
    private readonly onStatus: (status: AppUpdateStatus) => void,
    private readonly onLog: (level: 'info' | 'ok' | 'warn' | 'error', text: string) => void
  ) {
    this.status = {
      state: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      percent: 0,
      message: `RIPPIE v${app.getVersion()}`,
      releaseUrl: GITHUB_RELEASES_URL,
    };
  }

  private emit(patch: Partial<AppUpdateStatus>): AppUpdateStatus {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
    return this.status;
  }

  public getStatus(): AppUpdateStatus {
    return { ...this.status };
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    // On Windows NSIS, auto-download & install seamlessly.
    // On unsigned macOS builds, still check for updates and provide direct release download if Squirrel rejects unsigned replacement.
    autoUpdater.autoDownload = process.platform === 'win32';
    autoUpdater.autoInstallOnAppQuit = process.platform === 'win32';
    autoUpdater.allowPrerelease = false;

    autoUpdater.on('checking-for-update', () => {
      this.emit({
        state: 'checking',
        message: 'CHECKING GITHUB FOR RIPPIE APP UPDATES...',
      });
    });

    autoUpdater.on('update-available', (info) => {
      const releaseUrl = `https://github.com/Pompbeuler/rippie/releases/tag/v${info.version}`;
      this.onLog('ok', `APP UPDATE AVAILABLE: RIPPIE v${info.version}`);
      this.emit({
        state: autoUpdater.autoDownload ? 'downloading' : 'available',
        latestVersion: info.version,
        percent: 0,
        releaseUrl,
        message: autoUpdater.autoDownload
          ? `DOWNLOADING RIPPIE v${info.version}...`
          : `RIPPIE v${info.version} AVAILABLE ON GITHUB`,
      });
    });

    autoUpdater.on('update-not-available', (info) => {
      this.onLog('info', `APP UP TO DATE: RIPPIE v${info.version || app.getVersion()}`);
      this.emit({
        state: 'up_to_date',
        latestVersion: info.version || app.getVersion(),
        percent: 100,
        message: `RIPPIE v${app.getVersion()} IS UP TO DATE`,
      });
    });

    autoUpdater.on('download-progress', (prog) => {
      const pct = Math.round(prog.percent || 0);
      this.emit({
        state: 'downloading',
        percent: pct,
        message: `DOWNLOADING RIPPIE UPDATE (${pct}%)...`,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      const releaseUrl = `https://github.com/Pompbeuler/rippie/releases/tag/v${info.version}`;
      this.onLog('ok', `APP UPDATE READY: RIPPIE v${info.version} (RESTART TO INSTALL)`);
      this.emit({
        state: 'downloaded',
        latestVersion: info.version,
        percent: 100,
        releaseUrl,
        message: `RIPPIE v${info.version} READY — RESTART TO INSTALL`,
      });
    });

    autoUpdater.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.onLog('warn', `APP UPDATER: ${msg}`);
      // On unsigned macOS or missing release metadata, degrade cleanly with link to GitHub Releases
      this.emit({
        state: 'error',
        message: `UPDATE CHECK NOTE: ${msg.split(/\r?\n/)[0]}`,
        releaseUrl: GITHUB_RELEASES_URL,
      });
    });
  }

  public async checkForUpdates(): Promise<AppUpdateStatus> {
    if (!app.isPackaged) {
      return this.emit({
        state: 'dev_mode',
        message: `DEV MODE (v${app.getVersion()}) · AUTO-UPDATE ACTIVE IN PACKAGED BUILDS`,
        releaseUrl: GITHUB_RELEASES_URL,
      });
    }

    this.init();
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({
        state: 'error',
        message: `UPDATE CHECK FAILED: ${msg.split(/\r?\n/)[0]}`,
        releaseUrl: GITHUB_RELEASES_URL,
      });
    }
    return this.getStatus();
  }

  public quitAndInstall(): void {
    if (this.status.state === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
    }
  }
}
