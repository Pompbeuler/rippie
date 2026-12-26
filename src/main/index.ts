import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import crypto from 'node:crypto';
import path from 'node:path';
import type {
  AppSettings,
  EnqueueConvertPayload,
  EnqueueYoutubePayload,
  JobKind,
  TranscodeSettings,
} from '../shared/types';
import { AppUpdaterController } from './appUpdater';
import {
  checkAndApplyEngineUpdates,
  getEngineStatus,
  provisionMissingBinaries,
  resolveBinary,
  updateYtdlp,
} from './binaries';
import { inspectYoutubeUrl, probeMediaFile } from './probe';
import { JobRunner } from './runner';
import { loadSettings, saveSettings } from './store';
import { youtubeEmbedServer } from './youtubeEmbedServer';

// Allow parent-frame postMessage PLAY button to start YouTube preview with audio immediately
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow: BrowserWindow | null = null;
let runner: JobRunner | null = null;
let appUpdater: AppUpdaterController | null = null;

const CLEAN_YT_EMBED_CSS = `
  .ytPlayerControlsContainerHost,
  .new-controls,
  .player-controls-content,
  .player-controls-top,
  .player-controls-middle,
  .player-controls-bottom,
  .player-controls-background,
  .player-controls-background-container,
  .fullscreen-action-menu,
  .watch-on-youtube-button-wrapper,
  .ytmFullscreenRelatedVideosEntryPointViewModelButton,
  .ytp-chrome-top,
  .ytp-chrome-bottom,
  .ytp-gradient-top,
  .ytp-gradient-bottom,
  .ytp-pause-overlay,
  .ytp-pause-overlay-container,
  .ytp-scroll-min,
  .ytp-watermark,
  .ytp-youtube-button,
  .ytp-large-play-button,
  .ytp-title,
  .ytp-title-channel,
  .ytp-share-button,
  .ytp-watch-later-button,
  .ytp-ce-element,
  .ytp-endscreen-content,
  .ytp-suggested-action,
  .ytp-cards-teaser,
  .ytp-bezel,
  .ytp-bezel-text-wrapper,
  .ytp-impression-link,
  .iv-branding,
  .annotation {
    display: none !important;
    opacity: 0 !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
`;

function injectCleanYoutubeEmbedCss(win: BrowserWindow): void {
  for (const frame of win.webContents.mainFrame.framesInSubtree) {
    if (frame.url && /youtube(?:-nocookie)?\.com\/embed\//i.test(frame.url)) {
      void frame
        .executeJavaScript(
          `(() => {
            if (!document.getElementById('rippie-clean-yt')) {
              const s = document.createElement('style');
              s.id = 'rippie-clean-yt';
              s.textContent = ${JSON.stringify(CLEAN_YT_EMBED_CSS)};
              (document.head || document.documentElement).appendChild(s);
            }
          })()`
        )
        .catch(() => {});
    }
  }
}

function createWindow(): void {
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#111214',
    frame: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const isDev = process.argv.includes('--dev');
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (isDev && !app.isPackaged) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.on('did-frame-finish-load', () => {
    if (mainWindow) injectCleanYoutubeEmbedCss(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  runner = new JobRunner(
    (jobs) => {
      mainWindow?.webContents.send('runner:jobs-updated', jobs);
    },
    (entry) => {
      mainWindow?.webContents.send('runner:log', entry);
    }
  );

  appUpdater = new AppUpdaterController(
    (status) => {
      mainWindow?.webContents.send('app-update:status-changed', status);
    },
    (level, text) => {
      mainWindow?.webContents.send('runner:log', {
        id: crypto.randomUUID(),
        timestamp: new Date().toTimeString().slice(0, 8),
        level,
        text,
      });
    }
  );

  // Window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });
  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  // Engine & Binaries
  const runEngineUpdateCheck = (force = false) =>
    checkAndApplyEngineUpdates({
      force,
      hasActiveJobs: () => runner?.hasActiveJobs() ?? false,
      emitUpdateStatus: (status) => {
        mainWindow?.webContents.send('engine:update-status', status);
      },
      emitProvisionProgress: (progress) => {
        mainWindow?.webContents.send('engine:provision-progress', progress);
      },
      emitLog: (level, text) => {
        mainWindow?.webContents.send('runner:log', {
          id: crypto.randomUUID(),
          timestamp: new Date().toTimeString().slice(0, 8),
          level,
          text,
        });
      },
    });

  ipcMain.handle('engine:status', () => getEngineStatus());
  ipcMain.handle('engine:provision', () =>
    provisionMissingBinaries((progress) => {
      mainWindow?.webContents.send('engine:provision-progress', progress);
    })
  );
  ipcMain.handle('engine:update-ytdlp', () => updateYtdlp());
  ipcMain.handle('engine:check-updates', (_e, force?: boolean) => runEngineUpdateCheck(Boolean(force)));

  // App Self-Updater (electron-updater)
  ipcMain.handle('app-update:status', () => appUpdater!.getStatus());
  ipcMain.handle('app-update:check', () => appUpdater!.checkForUpdates());
  ipcMain.handle('app-update:install', () => {
    appUpdater!.quitAndInstall();
  });
  ipcMain.handle('shell:open-external', async (_e, url: string) => {
    if (/^https:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  // Settings
  ipcMain.handle('settings:get', () => loadSettings());
  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettings>) => saveSettings(patch));

  // Dialogs & Shell
  ipcMain.handle('dialog:pick-dir', async (_e, initialPath?: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select Output Folder',
      defaultPath: initialPath || undefined,
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:pick-media', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select Media Files',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Video & Audio',
          extensions: [
            'mp4',
            'mov',
            'mkv',
            'webm',
            'avi',
            'm4v',
            'mxf',
            'prores',
            'wav',
            'mp3',
            'flac',
            'm4a',
            'aac',
          ],
        },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('dialog:pick-exe', async (_e, title: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title,
      properties: ['openFile'],
      filters:
        process.platform === 'win32'
          ? [
              { name: 'Executable', extensions: ['exe'] },
              { name: 'All Files', extensions: ['*'] },
            ]
          : [{ name: 'All Files', extensions: ['*'] }],
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('shell:open-path', async (_e, targetPath: string) => {
    await shell.openPath(targetPath);
  });

  ipcMain.handle('shell:reveal', async (_e, targetPath: string) => {
    shell.showItemInFolder(targetPath);
  });

  // Probing
  ipcMain.handle('probe:files', async (_e, filePaths: string[]) => {
    const ffprobe = await resolveBinary('ffprobe');
    return Promise.all(filePaths.map((fp) => probeMediaFile(ffprobe.path, fp)));
  });

  ipcMain.handle('probe:youtube', async (_e, url: string, allowPlaylist = false) => {
    const ytdlp = await resolveBinary('yt-dlp');
    if (!ytdlp.path) {
      throw new Error('yt-dlp is not installed.');
    }
    return inspectYoutubeUrl(ytdlp.path, url, Boolean(allowPlaylist));
  });

  // Runner
  ipcMain.handle(
    'runner:preview',
    (
      _e,
      args: {
        kind: JobKind;
        source: string;
        outputDir: string;
        settings: TranscodeSettings;
      }
    ) => runner!.previewCommand(args.kind, args.source, args.outputDir, args.settings)
  );

  ipcMain.handle('runner:get-jobs', () => runner!.getJobs());
  ipcMain.handle('runner:enqueue-youtube', (_e, payload: EnqueueYoutubePayload) =>
    runner!.enqueueYoutube(payload)
  );
  ipcMain.handle('runner:enqueue-convert', (_e, payload: EnqueueConvertPayload) =>
    runner!.enqueueConvert(payload)
  );
  ipcMain.handle('runner:abort', (_e, jobId: string) => {
    runner!.abortJob(jobId);
  });
  ipcMain.handle('runner:remove', (_e, jobId: string) => {
    runner!.removeJob(jobId);
  });
  ipcMain.handle('runner:clear-finished', () => {
    runner!.clearFinishedJobs();
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  youtubeEmbedServer.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
