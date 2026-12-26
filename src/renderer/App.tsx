import React, { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_TRANSCODE_SETTINGS,
  type AppSettings,
  type AppUpdateStatus,
  type AppView,
  type ConsoleLogEntry,
  type EngineStatus,
  type EngineUpdateStatus,
  type MediaFileInfo,
  type ProvisionProgress,
  type RippieJob,
  type TranscodeSettings,
  type YoutubeVideoInfo,
} from '../shared/types';
import { BottomStatusDock } from './components/BottomStatusDock';
import { ConsolePane } from './components/ConsolePane';
import { ConverterView } from './components/ConverterView';
import { DownloaderView } from './components/DownloaderView';
import { EngineView } from './components/EngineView';
import { LeftRail } from './components/LeftRail';
import { ProvisionModal } from './components/ProvisionModal';
import { QueueView } from './components/QueueView';
import { RightInspector } from './components/RightInspector';
import { TitleBar } from './components/TitleBar';
import { TopTelemetryBar } from './components/TopTelemetryBar';
import { WelcomeScreen } from './components/WelcomeScreen';

const INITIAL_SETTINGS: AppSettings = {
  defaultOutputDir: '',
  customFfmpegPath: '',
  customFfprobePath: '',
  customYtdlpPath: '',
  skipWelcomeScreen: false,
  autoUpdateEngine: true,
  lastFfmpegSignature: '',
  lastUpdateCheckAt: null,
};

export const App: React.FC = () => {
  const [view, setView] = useState<AppView>('welcome');
  const [canvasMode, setCanvasMode] = useState<'workspace' | 'console'>('workspace');

  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [outputDir, setOutputDir] = useState<string>('');
  const [transcode, setTranscode] = useState<TranscodeSettings>(DEFAULT_TRANSCODE_SETTINGS);

  // Provision modal & Auto-update state
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionProgress, setProvisionProgress] = useState<ProvisionProgress | null>(null);
  const [updateStatus, setUpdateStatus] = useState<EngineUpdateStatus | null>(null);
  const [appUpdate, setAppUpdate] = useState<AppUpdateStatus | null>(null);

  // Downloader state
  const [ytUrl, setYtUrl] = useState('');
  const [ytInfo, setYtInfo] = useState<YoutubeVideoInfo | null>(null);
  const [inspectingYt, setInspectingYt] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Converter state
  const [stagedFiles, setStagedFiles] = useState<MediaFileInfo[]>([]);
  const [probingFiles, setProbingFiles] = useState(false);

  // Queue & console
  const [jobs, setJobs] = useState<RippieJob[]>([]);
  const [logs, setLogs] = useState<ConsoleLogEntry[]>([]);
  const [commandPreview, setCommandPreview] = useState('');

  const refreshEngine = useCallback(async () => {
    const status = await window.rippie.getEngineStatus();
    setEngine(status);
    return status;
  }, []);

  // Boot initialization
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [settings, status, existingJobs, initialAppUpdate] = await Promise.all([
        window.rippie.getSettings(),
        window.rippie.getEngineStatus(),
        window.rippie.getJobs(),
        window.rippie.getAppUpdateStatus(),
      ]);
      if (!alive) return;

      setAppSettings(settings);
      setOutputDir(settings.defaultOutputDir);
      setEngine(status);
      setJobs(existingJobs);
      setAppUpdate(initialAppUpdate);

      if (settings.skipWelcomeScreen) {
        setView('download');
      }
      if (!status.ready) {
        setShowProvisionModal(true);
      } else if (settings.autoUpdateEngine) {
        // Non-blocking automatic background update check on startup
        void window.rippie.checkEngineUpdates(false).then(async (res) => {
          if (!alive) return;
          if (res.updatedComponents.length > 0) {
            await refreshEngine();
          }
          const latestSettings = await window.rippie.getSettings();
          if (alive) setAppSettings(latestSettings);
        });
      }

      if (settings.autoUpdateEngine) {
        void window.rippie.checkAppUpdates();
      }
    })();

    const offJobs = window.rippie.onJobsUpdated((updated) => setJobs(updated));
    const offLog = window.rippie.onLog((entry) => {
      setLogs((prev) => [...prev.slice(-400), entry]);
    });
    const offProv = window.rippie.onProvisionProgress((prog) => {
      setProvisionProgress(prog);
    });
    const offUpdate = window.rippie.onUpdateStatus((status) => {
      setUpdateStatus(status);
    });
    const offAppUpdate = window.rippie.onAppUpdateStatus((status) => {
      setAppUpdate(status);
    });

    return () => {
      alive = false;
      offJobs();
      offLog();
      offProv();
      offUpdate();
      offAppUpdate();
    };
  }, [refreshEngine]);

  // Update live command preview whenever inputs/settings change
  useEffect(() => {
    const kind = view === 'convert' ? 'convert' : 'youtube';
    const source =
      kind === 'convert' ? stagedFiles[0]?.filePath ?? '' : ytUrl.trim();
    if (!outputDir) return;
    void window.rippie
      .previewCommand(kind, source, outputDir, transcode)
      .then(setCommandPreview)
      .catch(() => setCommandPreview(''));
  }, [view, ytUrl, stagedFiles, outputDir, transcode]);

  const handleSaveAppSettings = async (patch: Partial<AppSettings>) => {
    const next = await window.rippie.saveSettings(patch);
    setAppSettings(next);
    if (patch.defaultOutputDir) {
      setOutputDir(patch.defaultOutputDir);
    }
    if (
      'customFfmpegPath' in patch ||
      'customFfprobePath' in patch ||
      'customYtdlpPath' in patch
    ) {
      await refreshEngine();
    }
  };

  const handleProvision = async () => {
    setProvisioning(true);
    try {
      const updated = await window.rippie.provisionBinaries();
      setEngine(updated);
      if (updated.ready) {
        setTimeout(() => setShowProvisionModal(false), 700);
      }
    } catch {
      // progress state already carries error message
    } finally {
      setProvisioning(false);
    }
  };

  const handlePickOutputDir = async () => {
    const picked = await window.rippie.pickDirectory(outputDir || appSettings.defaultOutputDir);
    if (picked) setOutputDir(picked);
  };

  const handlePickDefaultOutputDir = async () => {
    const picked = await window.rippie.pickDirectory(appSettings.defaultOutputDir);
    if (picked) {
      await handleSaveAppSettings({ defaultOutputDir: picked });
    }
  };

  const handleInspectYoutube = async () => {
    if (!ytUrl.trim()) return;
    setInspectingYt(true);
    setInspectError(null);
    try {
      const info = await window.rippie.inspectYoutubeUrl(ytUrl.trim(), transcode.allowPlaylist);
      setYtInfo(info);
      setTranscode((prev) => ({
        ...prev,
        trimEnabled: false,
        trimStartSec: null,
        trimEndSec: null,
      }));
    } catch (err) {
      setYtInfo(null);
      setInspectError(err instanceof Error ? err.message : String(err));
    } finally {
      setInspectingYt(false);
    }
  };

  const handleAddConvertFiles = async (filePaths: string[]) => {
    const existing = new Set(stagedFiles.map((f) => f.filePath));
    const uniqueNew = filePaths.filter((p) => !existing.has(p));
    if (uniqueNew.length === 0) return;

    setProbingFiles(true);
    try {
      const probed = await window.rippie.probeFiles(uniqueNew);
      setStagedFiles((prev) => [...prev, ...probed]);
    } finally {
      setProbingFiles(false);
    }
  };

  const handlePickMediaFiles = async () => {
    const picked = await window.rippie.pickMediaFiles();
    if (picked.length > 0) {
      await handleAddConvertFiles(picked);
    }
  };

  const handleBegin = async () => {
    if (!engine?.ready) {
      setShowProvisionModal(true);
      return;
    }

    if (view === 'download') {
      if (!ytUrl.trim()) return;
      await window.rippie.enqueueYoutube({
        url: ytUrl.trim(),
        titleHint: ytInfo?.title,
        outputDir: outputDir || appSettings.defaultOutputDir,
        settings: transcode,
      });
      setView('queue');
      setCanvasMode('workspace');
      return;
    }

    if (view === 'convert') {
      if (stagedFiles.length === 0) return;
      await window.rippie.enqueueConvert({
        filePaths: stagedFiles.map((f) => f.filePath),
        outputDir: outputDir || appSettings.defaultOutputDir,
        settings: transcode,
      });
      setStagedFiles([]);
      setView('queue');
      setCanvasMode('workspace');
    }
  };

  const canBegin =
    view === 'download'
      ? ytUrl.trim().length > 0
      : view === 'convert'
        ? stagedFiles.length > 0
        : false;

  const secondaryLabel =
    view === 'download'
      ? 'INSPECT URL'
      : view === 'convert'
        ? 'ADD FILES'
        : 'VIEW CONSOLE';

  const handleSecondaryAction = () => {
    if (view === 'download') {
      void handleInspectYoutube();
    } else if (view === 'convert') {
      void handlePickMediaFiles();
    } else {
      setCanvasMode((m) => (m === 'console' ? 'workspace' : 'console'));
    }
  };

  return (
    <div className="app-shell">
      <TitleBar platform={engine?.platform ?? 'win32'} />

      {view === 'welcome' ? (
        <WelcomeScreen
          engine={engine}
          skipOnStartup={appSettings.skipWelcomeScreen}
          onToggleSkip={(next) => void handleSaveAppSettings({ skipWelcomeScreen: next })}
          onSelectView={(nextView) => {
            setView(nextView);
            setCanvasMode('workspace');
          }}
          onOpenProvision={() => setShowProvisionModal(true)}
        />
      ) : (
        <div className="workspace-shell">
          <TopTelemetryBar
            engine={engine}
            updateStatus={updateStatus}
            appUpdate={appUpdate}
            jobs={jobs}
            outputDir={outputDir}
            onPickOutputDir={() => void handlePickOutputDir()}
            onInstallAppUpdate={() => void window.rippie.installAppUpdate()}
            onOpenExternal={(url) => void window.rippie.openExternalUrl(url)}
            onNavigate={(v) => {
              setView(v);
              setCanvasMode('workspace');
            }}
          />

          <div className="workspace-body">
            <LeftRail
              activeView={view}
              engine={engine}
              jobs={jobs}
              onNavigate={(v) => {
                setView(v);
                setCanvasMode('workspace');
              }}
            />

            <main className="center-canvas">
              <div className="canvas-frame">
                <span className="reticle reticle-tl" />
                <span className="reticle reticle-tr" />
                <span className="reticle reticle-bl" />
                <span className="reticle reticle-br" />

                <div className="canvas-scroll">
                  {canvasMode === 'console' ? (
                    <ConsolePane
                      commandPreview={commandPreview}
                      logs={logs}
                      onClearLogs={() => setLogs([])}
                    />
                  ) : view === 'download' ? (
                    <DownloaderView
                      url={ytUrl}
                      outputDir={outputDir}
                      settings={transcode}
                      videoInfo={ytInfo}
                      inspecting={inspectingYt}
                      inspectError={inspectError}
                      onChangeUrl={(val) => {
                        setYtUrl(val);
                        setInspectError(null);
                        if (!val.trim()) {
                          setYtInfo(null);
                          setTranscode((prev) => ({
                            ...prev,
                            trimEnabled: false,
                            trimStartSec: null,
                            trimEndSec: null,
                          }));
                        }
                      }}
                      onInspect={() => void handleInspectYoutube()}
                      onPickOutputDir={() => void handlePickOutputDir()}
                      onChangeSettings={(patch) =>
                        setTranscode((prev) => ({ ...prev, ...patch }))
                      }
                    />
                  ) : view === 'convert' ? (
                    <ConverterView
                      files={stagedFiles}
                      outputDir={outputDir}
                      probing={probingFiles}
                      onAddFiles={(paths) => void handleAddConvertFiles(paths)}
                      onPickFiles={() => void handlePickMediaFiles()}
                      onRemoveFile={(id) =>
                        setStagedFiles((prev) => prev.filter((f) => f.id !== id))
                      }
                      onClearFiles={() => setStagedFiles([])}
                      onPickOutputDir={() => void handlePickOutputDir()}
                    />
                  ) : view === 'queue' ? (
                    <QueueView
                      jobs={jobs}
                      onAbort={(id) => void window.rippie.abortJob(id)}
                      onRemove={(id) => void window.rippie.removeJob(id)}
                      onClearFinished={() => void window.rippie.clearFinishedJobs()}
                      onReveal={(target) => void window.rippie.revealInFolder(target)}
                    />
                  ) : (
                    <EngineView
                      engine={engine}
                      settings={appSettings}
                      provisionProgress={provisionProgress}
                      provisioning={provisioning}
                      updateStatus={updateStatus}
                      appUpdate={appUpdate}
                      onProvision={() => void handleProvision()}
                      onRefreshEngine={() => void refreshEngine()}
                      onCheckUpdates={async () => {
                        const [res] = await Promise.all([
                          window.rippie.checkEngineUpdates(true),
                          window.rippie.checkAppUpdates(),
                        ]);
                        if (res.updatedComponents.length > 0) {
                          await refreshEngine();
                        }
                        const latestSettings = await window.rippie.getSettings();
                        setAppSettings(latestSettings);
                      }}
                      onInstallAppUpdate={() => void window.rippie.installAppUpdate()}
                      onOpenExternal={(url) => void window.rippie.openExternalUrl(url)}
                      onUpdateYtdlp={async () => {
                        const res = await window.rippie.updateYtdlp();
                        await refreshEngine();
                        return res.output;
                      }}
                      onSaveSettings={(patch) => void handleSaveAppSettings(patch)}
                      onPickDefaultOutputDir={() => void handlePickDefaultOutputDir()}
                    />
                  )}
                </div>

                <div className="canvas-bottom-switch">
                  <div className="segmented-toggle">
                    <button
                      className={canvasMode === 'workspace' ? 'active' : ''}
                      onClick={() => setCanvasMode('workspace')}
                    >
                      WORKSPACE
                    </button>
                    <button
                      className={canvasMode === 'console' ? 'active' : ''}
                      onClick={() => setCanvasMode('console')}
                    >
                      CONSOLE
                    </button>
                  </div>
                </div>
              </div>
            </main>

            <RightInspector
              activeView={view}
              settings={transcode}
              engine={engine}
              canBegin={canBegin}
              secondaryLabel={secondaryLabel}
              onSecondaryAction={handleSecondaryAction}
              onBegin={() => void handleBegin()}
              onChange={(patch) => setTranscode((prev) => ({ ...prev, ...patch }))}
            />
          </div>

          <BottomStatusDock
            jobs={jobs}
            settings={transcode}
            outputDir={outputDir}
            onAbort={(id) => void window.rippie.abortJob(id)}
            onOpenOutput={(target) => {
              if (target) void window.rippie.revealInFolder(target);
            }}
          />
        </div>
      )}

      {showProvisionModal && engine && (
        <ProvisionModal
          engine={engine}
          progress={provisionProgress}
          busy={provisioning}
          onStartProvision={() => void handleProvision()}
          onDismiss={() => setShowProvisionModal(false)}
          onOpenSettings={() => {
            setShowProvisionModal(false);
            setView('engine');
          }}
        />
      )}
    </div>
  );
};
