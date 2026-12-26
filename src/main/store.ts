import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppSettings } from '../shared/types';

function getDefaultOutputDir(): string {
  try {
    return app.getPath('desktop');
  } catch {
    return path.join(os.homedir(), 'Desktop');
  }
}

function getSettingsFilePath(): string {
  return path.join(app.getPath('userData'), 'rippie-settings.json');
}

export function getDefaultSettings(): AppSettings {
  return {
    defaultOutputDir: getDefaultOutputDir(),
    customFfmpegPath: '',
    customFfprobePath: '',
    customYtdlpPath: '',
    skipWelcomeScreen: false,
    autoUpdateEngine: true,
    lastFfmpegSignature: '',
    lastUpdateCheckAt: null,
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  const filePath = getSettingsFilePath();
  try {
    if (!fs.existsSync(filePath)) {
      return defaults;
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const next: AppSettings = { ...current, ...patch };
  const filePath = getSettingsFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}
