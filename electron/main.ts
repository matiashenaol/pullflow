import { app, BrowserWindow, clipboard, dialog, ipcMain, session, shell } from 'electron';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import type { AppUpdateInfo, EnqueueRequest, InstallProgressEvent, QueueItem } from '../src/shared/types';
import { isKnownMediaUrl, isNewerVersion, validateMediaUrl } from '../src/shared/ytdlpParser';
import { BinaryManager } from './services/binaryManager';
import { DownloadManager } from './services/downloadManager';

const GITHUB_RELEASES_API = 'https://api.github.com/repos/matiashenaol/pullflow/releases/latest';
const GITHUB_RELEASES_PAGE = 'https://github.com/matiashenaol/pullflow/releases/latest';

function fetchLatestGithubRelease(): Promise<{
  tag_name?: string;
  html_url?: string;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
}> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      GITHUB_RELEASES_API,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `PullFlow/${app.getVersion()}`,
        },
      },
      (res) => {
        if ((res.statusCode || 0) < 200 || (res.statusCode || 0) >= 300) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        let body = '';
        res.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf8');
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.setTimeout(10000, () => req.destroy(new Error('Update check timed out')));
    req.on('error', reject);
  });
}

async function checkAppUpdates(): Promise<AppUpdateInfo> {
  const currentVersion = app.getVersion();
  try {
    const release = await fetchLatestGithubRelease();
    const latestTag = release.tag_name || `v${currentVersion}`;
    const latestVersion = latestTag.replace(/^v/i, '');
    const updateAvailable = isNewerVersion(latestVersion, currentVersion);
    const assets = Array.isArray(release.assets) ? release.assets : [];

    let assetDownloadUrl: string | null = null;
    if (process.platform === 'darwin') {
      const targetSuffix = os.arch() === 'arm64' ? '-arm64.dmg' : '.dmg';
      const match =
        assets.find((a) =>
          os.arch() === 'arm64'
            ? a.name?.endsWith(targetSuffix)
            : a.name?.endsWith('.dmg') && !a.name?.includes('arm64')
        ) || assets.find((a) => a.name?.endsWith('.dmg'));
      assetDownloadUrl = match?.browser_download_url || null;
    } else if (process.platform === 'win32') {
      const match = assets.find((a) => a.name?.includes('Setup') && a.name?.endsWith('.exe'));
      assetDownloadUrl = match?.browser_download_url || null;
    }

    return {
      currentVersion,
      latestVersion,
      updateAvailable,
      releaseUrl: release.html_url || GITHUB_RELEASES_PAGE,
      assetDownloadUrl,
    };
  } catch {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      releaseUrl: GITHUB_RELEASES_PAGE,
      assetDownloadUrl: null,
    };
  }
}

async function maybeAutoUpdateYtdlpInBackground(): Promise<void> {
  try {
    const stampFile = path.join(app.getPath('userData'), 'last-ytdlp-update.json');
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (fs.existsSync(stampFile)) {
      const data = JSON.parse(fs.readFileSync(stampFile, 'utf8')) as { lastCheck?: number };
      if (data.lastCheck && now - data.lastCheck < sevenDaysMs) return;
    }
    const status = await binaryManager.getStatus();
    if (!status.ytdlp.installed) return;
    fs.writeFileSync(stampFile, JSON.stringify({ lastCheck: now }));
    await binaryManager.updateYtdlp();
  } catch {
    // Silent background check; ignore offline errors
  }
}

let mainWindow: BrowserWindow | null = null;
let binaryManager: BinaryManager;
let downloadManager: DownloadManager;
let pendingDeepLink: { url: string; mode?: 'audio' | 'video'; format?: string } | null = null;

function parseDeepLinkUrl(rawProtocolUrl: string): { url: string; mode?: 'audio' | 'video'; format?: string } | null {
  try {
    const parsed = new URL(rawProtocolUrl);
    if (parsed.protocol !== 'pullflow:') return null;
    const targetUrl = parsed.searchParams.get('url');
    if (!targetUrl) return null;
    const validation = validateMediaUrl(targetUrl);
    if (!validation.valid || !validation.url) return null;
    const modeParam = parsed.searchParams.get('mode');
    const mode = modeParam === 'audio' || modeParam === 'video' ? modeParam : undefined;
    const format = parsed.searchParams.get('format') || undefined;
    return { url: validation.url, mode, format };
  } catch {
    return null;
  }
}

function handleDeepLink(rawProtocolUrl: string): void {
  const payload = parseDeepLinkUrl(rawProtocolUrl);
  if (!payload) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    sendToRenderer('app:deep-link', payload);
  } else {
    pendingDeepLink = payload;
  }
}

let clipboardMonitorEnabled = false;
let clipboardPollInterval: NodeJS.Timeout | null = null;
let lastClipboardValue = '';

function getDefaultDownloadsDir(): string {
  return path.join(app.getPath('downloads'), 'PullFlow');
}

function getYoutubeCookiesPath(): string {
  return path.join(app.getPath('userData'), 'yt-cookies.txt');
}

function hasValidYoutubeCookiesFile(): boolean {
  const file = getYoutubeCookiesPath();
  if (!fs.existsSync(file)) return false;
  try {
    const content = fs.readFileSync(file, 'utf8');
    return content.includes('youtube.com') && (content.includes('SID') || content.includes('SAPISID') || content.includes('LOGIN_INFO'));
  } catch {
    return false;
  }
}

async function exportYoutubeSessionCookies(): Promise<boolean> {
  const authSession = session.fromPartition('persist:youtube-auth');
  const allCookies = await authSession.cookies.get({});
  const ytCookies = allCookies.filter((c) => {
    const d = (c.domain || '').toLowerCase();
    return d.includes('youtube.com') || d.includes('google.com') || d.includes('youtu.be');
  });

  const hasAuth = ytCookies.some(
    (c) => c.name === 'SID' || c.name === 'SAPISID' || c.name === 'LOGIN_INFO' || c.name === '__Secure-3PSID'
  );
  if (!hasAuth) return false;

  const lines = ['# Netscape HTTP Cookie File', '# Generated locally by PullFlow'];
  for (const c of ytCookies) {
    const domain = c.domain || '.youtube.com';
    const includeSubdomains = domain.startsWith('.') ? 'TRUE' : 'FALSE';
    const cookiePath = c.path || '/';
    const secure = c.secure ? 'TRUE' : 'FALSE';
    const expiry = c.expirationDate ? Math.floor(c.expirationDate) : 0;
    lines.push([domain, includeSubdomains, cookiePath, secure, expiry, c.name, c.value].join('\t'));
  }

  const dest = getYoutubeCookiesPath();
  fs.writeFileSync(dest, `${lines.join('\n')}\n`, { mode: 0o600 });
  return true;
}

function openYoutubeConnectWindow(): Promise<{ connected: boolean }> {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (connected: boolean) => {
      if (resolved) return;
      resolved = true;
      resolve({ connected });
    };

    const loginWin = new BrowserWindow({
      width: 500,
      height: 680,
      parent: mainWindow || undefined,
      modal: false,
      title: 'Conectar YouTube — PullFlow',
      backgroundColor: '#111217',
      webPreferences: {
        partition: 'persist:youtube-auth',
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const checkAndSave = async () => {
      try {
        const ok = await exportYoutubeSessionCookies();
        if (ok) {
          if (!loginWin.isDestroyed()) loginWin.close();
          finish(true);
        }
      } catch {
        // wait for user to finish sign-in
      }
    };

    loginWin.webContents.on('did-navigate', (_event, navUrl) => {
      if (navUrl.startsWith('https://www.youtube.com') || navUrl.startsWith('https://m.youtube.com')) {
        void checkAndSave();
      }
    });

    loginWin.webContents.on('did-finish-load', () => {
      const current = loginWin.webContents.getURL();
      if (current.startsWith('https://www.youtube.com') || current.startsWith('https://m.youtube.com')) {
        void checkAndSave();
      }
    });

    loginWin.on('closed', async () => {
      const ok = await exportYoutubeSessionCookies().catch(() => false);
      finish(ok || hasValidYoutubeCookiesFile());
    });

    void loginWin.loadURL(
      'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/'
    );
  });
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function startClipboardPolling(): void {
  if (clipboardPollInterval) return;

  const checkClipboard = (forceEmit = false) => {
    const text = clipboard.readText().trim();
    if (!forceEmit && text === lastClipboardValue) return;
    lastClipboardValue = text;

    if (isKnownMediaUrl(text)) {
      const validation = validateMediaUrl(text);
      if (validation.valid && validation.url) {
        sendToRenderer('clipboard:url-detected', validation.url);
        return;
      }
    }
    sendToRenderer('clipboard:url-detected', '');
  };

  checkClipboard(true);
  clipboardPollInterval = setInterval(() => checkClipboard(false), 1200);
}

function stopClipboardPolling(): void {
  if (clipboardPollInterval) {
    clearInterval(clipboardPollInterval);
    clipboardPollInterval = null;
  }
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../../assets/icon.png');
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 480,
    height: 620,
    minWidth: 420,
    minHeight: 500,
    show: false,
    backgroundColor: '#111217',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 14 } : undefined,
    vibrancy: isMac ? 'under-window' : undefined,
    visualEffectState: isMac ? 'active' : undefined,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    clipboardMonitorEnabled = true;
    startClipboardPolling();
    if (pendingDeepLink) {
      sendToRenderer('app:deep-link', pendingDeepLink);
      pendingDeepLink = null;
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('deps:status', async () => {
    return binaryManager.getStatus();
  });

  ipcMain.handle('deps:ensure-ready', async () => {
    const emit = (payload: InstallProgressEvent) => sendToRenderer('deps:install-progress', payload);
    return binaryManager.ensureAllReady(emit);
  });

  ipcMain.handle('deps:install', async (_event, tool: 'yt-dlp' | 'ffmpeg') => {
    const emit = (payload: InstallProgressEvent) => sendToRenderer('deps:install-progress', payload);
    if (tool === 'yt-dlp') {
      return binaryManager.installYtdlp(emit);
    }
    return binaryManager.installFfmpeg(emit);
  });

  ipcMain.handle('deps:update-ytdlp', async () => {
    const emit = (payload: InstallProgressEvent) => sendToRenderer('deps:install-progress', payload);
    return binaryManager.updateYtdlp(emit);
  });

  ipcMain.handle('app:check-updates', async () => {
    return checkAppUpdates();
  });

  ipcMain.handle('app:default-download-dir', () => {
    return getDefaultDownloadsDir();
  });

  ipcMain.handle('dialog:choose-dir', async (_event, currentDir?: string) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      defaultPath: currentDir && fs.existsSync(currentDir) ? currentDir : app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('media:probe', async (_event, url: string) => {
    return downloadManager.probeUrl(url);
  });

  ipcMain.handle('queue:enqueue', (_event, items: EnqueueRequest[]) => {
    return downloadManager.enqueue(items);
  });

  ipcMain.handle('queue:get', () => {
    return downloadManager.getQueue();
  });

  ipcMain.handle('queue:pause', (_event, id: string) => {
    downloadManager.pause(id);
  });

  ipcMain.handle('queue:resume', (_event, id: string) => {
    downloadManager.resume(id);
  });

  ipcMain.handle('queue:cancel', (_event, id: string) => {
    downloadManager.cancel(id);
  });

  ipcMain.handle('queue:pause-all', () => {
    downloadManager.pauseAll();
  });

  ipcMain.handle('queue:resume-all', () => {
    downloadManager.resumeAll();
  });

  ipcMain.handle('queue:cancel-all', () => {
    downloadManager.cancelAll();
  });

  ipcMain.handle('auth:youtube-status', () => {
    return { connected: hasValidYoutubeCookiesFile() };
  });

  ipcMain.handle('auth:connect-youtube', async () => {
    return openYoutubeConnectWindow();
  });

  ipcMain.handle('auth:disconnect-youtube', async () => {
    const authSession = session.fromPartition('persist:youtube-auth');
    await authSession.clearStorageData();
    const file = getYoutubeCookiesPath();
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    return { connected: false };
  });

  ipcMain.handle('queue:retry', (_event, id: string) => {
    downloadManager.retry(id);
  });

  ipcMain.handle('queue:remove', (_event, id: string) => {
    downloadManager.remove(id);
  });

  ipcMain.handle('queue:clear-completed', () => {
    downloadManager.clearCompleted();
  });

  ipcMain.handle('queue:set-concurrency', (_event, max: number) => {
    downloadManager.setMaxConcurrency(max);
  });

  ipcMain.handle('shell:reveal', async (_event, filePath: string) => {
    if (!filePath) return;
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      const parent = path.dirname(filePath);
      if (fs.existsSync(parent)) {
        await shell.openPath(parent);
      }
    }
  });

  ipcMain.handle('shell:open-external', async (_event, url: string) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      await shell.openExternal(parsed.toString());
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('clipboard:read', () => {
    return clipboard.readText();
  });

  ipcMain.handle('clipboard:set-monitor', (_event, enabled: boolean) => {
    clipboardMonitorEnabled = Boolean(enabled);
    if (clipboardMonitorEnabled) {
      startClipboardPolling();
    } else {
      stopClipboardPolling();
    }
  });
}

app.setName('PullFlow');

// Register pullflow:// custom protocol for web-to-app launching
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('pullflow', process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient('pullflow');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const deepUrl = commandLine.find((arg) => arg.startsWith('pullflow://'));
    if (deepUrl) handleDeepLink(deepUrl);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

app.whenReady().then(() => {
  const startupDeepUrl = process.argv.find((arg) => arg.startsWith('pullflow://'));
  if (startupDeepUrl) {
    pendingDeepLink = parseDeepLinkUrl(startupDeepUrl);
  }
  const managedBinDir = path.join(app.getPath('userData'), 'bin');
  const bundledBinDir = app.isPackaged
    ? path.join(process.resourcesPath, 'bin')
    : path.join(__dirname, '../../vendor-bin', `${process.platform}-${process.arch}`);
  binaryManager = new BinaryManager(managedBinDir, bundledBinDir);
  downloadManager = new DownloadManager(
    binaryManager,
    (queue: QueueItem[]) => {
      sendToRenderer('queue:updated', queue);
    },
    () => (hasValidYoutubeCookiesFile() ? getYoutubeCookiesPath() : null)
  );

  registerIpcHandlers();
  createWindow();

  // Gently auto-update yt-dlp in the background at most once per week
  setTimeout(() => {
    void maybeAutoUpdateYtdlpInBackground();
  }, 15000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  stopClipboardPolling();
  downloadManager?.shutdown();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
