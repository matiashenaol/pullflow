import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { BinaryInfo, DependencyStatus, InstallProgressEvent } from '../../src/shared/types';

const execFileAsync = promisify(execFile);

export type ProgressEmitter = (event: InstallProgressEvent) => void;

const COMMON_MAC_BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];

/**
 * Extracts a clean version string from yt-dlp or ffmpeg stdout.
 */
export function parseVersionOutput(tool: 'yt-dlp' | 'ffmpeg', stdout: string): string | null {
  const firstLine = stdout.split(/\r?\n/).find((line) => line.trim().length > 0)?.trim();
  if (!firstLine) return null;

  if (tool === 'yt-dlp') {
    const match = firstLine.match(/\d{4}\.\d{2}\.\d{2}(?:\.\d+)?/);
    return match ? match[0] : firstLine.slice(0, 32);
  }

  // ffmpeg version 7.1.1 Copyright ...
  const match = firstLine.match(/ffmpeg\s+version\s+([^\s]+)/i);
  return match ? match[1] : firstLine.slice(0, 32);
}

/**
 * Returns ordered candidate paths for locating a binary on macOS.
 */
export function buildCandidatePaths(
  binaryName: string,
  managedBinDir: string,
  envPath: string = process.env.PATH || '',
  bundledBinDir?: string | null
): Array<{ fullPath: string; source: 'managed' | 'bundled' | 'homebrew' | 'system' }> {
  const seen = new Set<string>();
  const results: Array<{ fullPath: string; source: 'managed' | 'bundled' | 'homebrew' | 'system' }> = [];

  const pushUnique = (dir: string, source: 'managed' | 'bundled' | 'homebrew' | 'system') => {
    if (!dir) return;
    const fullPath = path.join(dir, binaryName);
    if (!seen.has(fullPath)) {
      seen.add(fullPath);
      results.push({ fullPath, source });
    }
  };

  pushUnique(managedBinDir, 'managed');
  if (bundledBinDir) {
    pushUnique(bundledBinDir, 'bundled');
  }
  pushUnique('/opt/homebrew/bin', 'homebrew');
  pushUnique('/usr/local/bin', 'homebrew');

  for (const dir of envPath.split(path.delimiter)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    const source: 'homebrew' | 'system' =
      trimmed.includes('homebrew') || trimmed === '/usr/local/bin' ? 'homebrew' : 'system';
    pushUnique(trimmed, source);
  }

  for (const dir of COMMON_MAC_BIN_DIRS) {
    pushUnique(dir, dir.includes('homebrew') ? 'homebrew' : 'system');
  }

  return results;
}

function isExecutable(filePath: string): boolean {
  try {
    const mode = process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK;
    fs.accessSync(filePath, mode);
    const stat = fs.statSync(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

export class BinaryManager {
  public readonly managedBinDir: string;
  public readonly bundledBinDir: string | null;
  private binaryCache = new Map<'yt-dlp' | 'ffmpeg', BinaryInfo>();

  constructor(managedBinDir: string, bundledBinDir: string | null = null) {
    this.managedBinDir = managedBinDir;
    this.bundledBinDir = bundledBinDir;
  }

  public clearCache(): void {
    this.binaryCache.clear();
  }

  public getEnhancedEnv(): NodeJS.ProcessEnv {
    const currentPath = process.env.PATH || '';
    const extra = [
      this.managedBinDir,
      ...(this.bundledBinDir ? [this.bundledBinDir] : []),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
    ];
    const merged = Array.from(new Set([...extra, ...currentPath.split(path.delimiter).filter(Boolean)])).join(
      path.delimiter
    );
    return {
      ...process.env,
      PATH: merged,
    };
  }

  public findBrewPath(): string | null {
    for (const candidate of ['/opt/homebrew/bin/brew', '/usr/local/bin/brew']) {
      if (isExecutable(candidate)) return candidate;
    }
    return null;
  }

  public async detectBinary(tool: 'yt-dlp' | 'ffmpeg', forceRefresh = false): Promise<BinaryInfo> {
    if (!forceRefresh) {
      const cached = this.binaryCache.get(tool);
      if (cached?.installed && cached.path && isExecutable(cached.path)) {
        return cached;
      }
    }

    const binaryName = process.platform === 'win32' ? `${tool}.exe` : tool;
    const candidates = buildCandidatePaths(
      binaryName,
      this.managedBinDir,
      process.env.PATH || '',
      this.bundledBinDir
    );

    for (const candidate of candidates) {
      if (!isExecutable(candidate.fullPath)) continue;
      // For bundled/managed binaries, return immediately so app startup is instant (0ms wait)
      if (!forceRefresh && (candidate.source === 'bundled' || candidate.source === 'managed')) {
        const fastInfo: BinaryInfo = {
          installed: true,
          path: candidate.fullPath,
          version: 'ready',
          source: candidate.source,
        };
        this.binaryCache.set(tool, fastInfo);
        // Resolve exact version lazily in the background
        const versionArg = tool === 'yt-dlp' ? '--version' : '-version';
        execFileAsync(candidate.fullPath, [versionArg], {
          timeout: 30000,
          env: this.getEnhancedEnv(),
        })
          .then(({ stdout }) => {
            const parsed = parseVersionOutput(tool, stdout);
            if (parsed) {
              this.binaryCache.set(tool, { ...fastInfo, version: parsed });
            }
          })
          .catch(() => {
            // ignore background version lookup errors
          });
        return fastInfo;
      }

      try {
        const versionArg = tool === 'yt-dlp' ? '--version' : '-version';
        const { stdout } = await execFileAsync(candidate.fullPath, [versionArg], {
          timeout: 30000,
          env: this.getEnhancedEnv(),
        });
        const version = parseVersionOutput(tool, stdout);
        const info: BinaryInfo = {
          installed: true,
          path: candidate.fullPath,
          version,
          source: candidate.source,
        };
        this.binaryCache.set(tool, info);
        return info;
      } catch {
        // Candidate exists but failed to run; keep searching
      }
    }

    return {
      installed: false,
      path: null,
      version: null,
      source: null,
    };
  }

  public async getStatus(forceRefresh = false): Promise<DependencyStatus> {
    const [ytdlp, ffmpeg] = await Promise.all([
      this.detectBinary('yt-dlp', forceRefresh),
      this.detectBinary('ffmpeg', forceRefresh),
    ]);

    return {
      ytdlp,
      ffmpeg,
      homebrewAvailable: this.findBrewPath() !== null,
      managedBinDir: this.managedBinDir,
    };
  }

  private ensurePromise: Promise<{ success: boolean; message: string; status: DependencyStatus }> | null = null;

  public async ensureAllReady(
    emit?: ProgressEmitter
  ): Promise<{ success: boolean; message: string; status: DependencyStatus }> {
    if (this.ensurePromise) return this.ensurePromise;

    this.ensurePromise = (async () => {
      let status = await this.getStatus();
      if (status.ytdlp.installed && status.ffmpeg.installed) {
        return { success: true, message: 'Ready', status };
      }

      if (!status.ytdlp.installed) {
        const res = await this.installYtdlp(emit);
        status = res.status;
        if (!res.success) {
          return { success: false, message: res.message, status };
        }
      }

      if (!status.ffmpeg.installed) {
        const res = await this.installFfmpeg(emit);
        status = res.status;
        if (!res.success) {
          return { success: false, message: res.message, status };
        }
      }

      return { success: true, message: 'All engines ready', status };
    })().finally(() => {
      this.ensurePromise = null;
    });

    return this.ensurePromise;
  }

  public async installYtdlp(emit?: ProgressEmitter): Promise<{ success: boolean; message: string; status: DependencyStatus }> {
    fs.mkdirSync(this.managedBinDir, { recursive: true });
    const isWin = process.platform === 'win32';
    const targetPath = path.join(this.managedBinDir, isWin ? 'yt-dlp.exe' : 'yt-dlp');
    const tempPath = `${targetPath}.tmp`;
    const downloadUrl =
      process.platform === 'darwin'
        ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos'
        : isWin
          ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
          : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

    try {
      emit?.({
        tool: 'yt-dlp',
        stage: 'downloading',
        progress: 0,
        message: 'Downloading yt-dlp from GitHub Releases…',
      });

      await this.downloadFile(downloadUrl, tempPath, (pct) => {
        emit?.({
          tool: 'yt-dlp',
          stage: 'downloading',
          progress: pct,
          message: `Downloading yt-dlp… ${Math.round(pct)}%`,
        });
      });

      if (!isWin) {
        fs.chmodSync(tempPath, 0o755);
      }
      fs.renameSync(tempPath, targetPath);

      if (process.platform === 'darwin') {
        try {
          await execFileAsync('/usr/bin/xattr', ['-d', 'com.apple.quarantine', targetPath]);
        } catch {
          // Ignore if quarantine attribute is absent
        }
      }

      emit?.({
        tool: 'yt-dlp',
        stage: 'verifying',
        progress: 100,
        message: 'Verifying yt-dlp binary…',
      });

      this.clearCache();
      const status = await this.getStatus(true);
      if (!status.ytdlp.installed) {
        throw new Error('yt-dlp downloaded but failed verification.');
      }

      emit?.({
        tool: 'yt-dlp',
        stage: 'done',
        progress: 100,
        message: `yt-dlp ${status.ytdlp.version || ''} ready`,
      });

      return {
        success: true,
        message: `yt-dlp ${status.ytdlp.version || ''} installed successfully`,
        status,
      };
    } catch (err) {
      if (fs.existsSync(tempPath)) {
        fs.rmSync(tempPath, { force: true });
      }
      const message = err instanceof Error ? err.message : String(err);
      emit?.({
        tool: 'yt-dlp',
        stage: 'error',
        message,
      });
      return {
        success: false,
        message,
        status: await this.getStatus(),
      };
    }
  }

  public async updateYtdlp(emit?: ProgressEmitter): Promise<{ success: boolean; message: string; status: DependencyStatus }> {
    const current = await this.detectBinary('yt-dlp');

    if (current.installed && current.source === 'managed' && current.path) {
      try {
        emit?.({
          tool: 'yt-dlp',
          stage: 'downloading',
          message: 'Updating yt-dlp…',
        });
        await execFileAsync(current.path, ['-U'], {
          timeout: 60000,
          env: this.getEnhancedEnv(),
        });
        this.clearCache();
      const status = await this.getStatus(true);
        emit?.({
          tool: 'yt-dlp',
          stage: 'done',
          progress: 100,
          message: `yt-dlp ${status.ytdlp.version || ''} up to date`,
        });
        return {
          success: true,
          message: `yt-dlp ${status.ytdlp.version || ''} updated`,
          status,
        };
      } catch {
        // Fallback to fresh download of latest macOS binary
        return this.installYtdlp(emit);
      }
    }

    // If not managed (e.g. Homebrew or missing), install latest managed binary so updates are instant
    return this.installYtdlp(emit);
  }

  public async installFfmpeg(emit?: ProgressEmitter): Promise<{ success: boolean; message: string; status: DependencyStatus }> {
    fs.mkdirSync(this.managedBinDir, { recursive: true });

    if (process.platform === 'win32') {
      return this.installFfmpegWindows(emit);
    }

    const arch = os.arch() === 'arm64' ? 'arm64' : 'amd64';
    const ffmpegZipUrl = `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${arch}/release/ffmpeg.zip`;
    const ffprobeZipUrl = `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${arch}/release/ffprobe.zip`;

    try {
      await this.downloadAndExtractMacZip('ffmpeg', ffmpegZipUrl, 'ffmpeg', emit, 0, 70);
      try {
        await this.downloadAndExtractMacZip('ffmpeg', ffprobeZipUrl, 'ffprobe', emit, 70, 95);
      } catch {
        // ffprobe is helpful but optional; continue if ffmpeg succeeded
      }

      emit?.({
        tool: 'ffmpeg',
        stage: 'verifying',
        progress: 98,
        message: 'Verifying ffmpeg binary…',
      });

      this.clearCache();
      const status = await this.getStatus(true);
      if (status.ffmpeg.installed) {
        emit?.({
          tool: 'ffmpeg',
          stage: 'done',
          progress: 100,
          message: `ffmpeg ${status.ffmpeg.version || ''} ready`,
        });
        return {
          success: true,
          message: `ffmpeg ${status.ffmpeg.version || ''} installed successfully`,
          status,
        };
      }
      throw new Error('Static ffmpeg binary failed verification.');
    } catch (staticErr) {
      // Fallback to Homebrew if available on the user's Mac
      const brewPath = this.findBrewPath();
      if (brewPath) {
        try {
          emit?.({
            tool: 'ffmpeg',
            stage: 'downloading',
            message: 'Installing ffmpeg via Homebrew (this may take a few minutes)…',
          });
          await this.runSpawn(brewPath, ['install', 'ffmpeg']);
          this.clearCache();
      const status = await this.getStatus(true);
          if (status.ffmpeg.installed) {
            emit?.({
              tool: 'ffmpeg',
              stage: 'done',
              progress: 100,
              message: `ffmpeg ${status.ffmpeg.version || ''} installed via Homebrew`,
            });
            return {
              success: true,
              message: `ffmpeg ${status.ffmpeg.version || ''} installed via Homebrew`,
              status,
            };
          }
        } catch (brewErr) {
          const message = brewErr instanceof Error ? brewErr.message : String(brewErr);
          emit?.({ tool: 'ffmpeg', stage: 'error', message });
          return { success: false, message, status: await this.getStatus() };
        }
      }

      const message = staticErr instanceof Error ? staticErr.message : String(staticErr);
      emit?.({ tool: 'ffmpeg', stage: 'error', message });
      return {
        success: false,
        message,
        status: await this.getStatus(),
      };
    }
  }

  private async installFfmpegWindows(
    emit?: ProgressEmitter
  ): Promise<{ success: boolean; message: string; status: DependencyStatus }> {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pullflow-ffmpeg-win-'));
    const zipPath = path.join(tmpDir, 'ffmpeg.zip');
    const extractDir = path.join(tmpDir, 'extracted');
    const winZipUrl = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';

    try {
      emit?.({
        tool: 'ffmpeg',
        stage: 'downloading',
        progress: 0,
        message: 'Downloading ffmpeg for Windows…',
      });

      await this.downloadFile(winZipUrl, zipPath, (pct) => {
        emit?.({
          tool: 'ffmpeg',
          stage: 'downloading',
          progress: pct * 0.85,
          message: `Downloading ffmpeg… ${Math.round(pct)}%`,
        });
      });

      emit?.({
        tool: 'ffmpeg',
        stage: 'extracting',
        progress: 90,
        message: 'Extracting ffmpeg…',
      });

      fs.mkdirSync(extractDir, { recursive: true });
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        { timeout: 120000 }
      );

      // Find ffmpeg.exe and ffprobe.exe inside extracted subdirectories
      const findFile = (dir: string, target: string): string | null => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isFile() && entry.name.toLowerCase() === target) return full;
          if (entry.isDirectory()) {
            const found = findFile(full, target);
            if (found) return found;
          }
        }
        return null;
      };

      const ffmpegExe = findFile(extractDir, 'ffmpeg.exe');
      if (!ffmpegExe) throw new Error('ffmpeg.exe not found in archive.');
      fs.copyFileSync(ffmpegExe, path.join(this.managedBinDir, 'ffmpeg.exe'));

      const ffprobeExe = findFile(extractDir, 'ffprobe.exe');
      if (ffprobeExe) {
        fs.copyFileSync(ffprobeExe, path.join(this.managedBinDir, 'ffprobe.exe'));
      }

      this.clearCache();
      const status = await this.getStatus(true);
      emit?.({
        tool: 'ffmpeg',
        stage: 'done',
        progress: 100,
        message: `ffmpeg ${status.ffmpeg.version || ''} ready`,
      });
      return {
        success: status.ffmpeg.installed,
        message: status.ffmpeg.installed ? 'ffmpeg installed' : 'ffmpeg verification failed',
        status,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emit?.({ tool: 'ffmpeg', stage: 'error', message });
      return { success: false, message, status: await this.getStatus() };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  private async downloadAndExtractMacZip(
    tool: 'ffmpeg',
    url: string,
    binaryName: string,
    emit: ProgressEmitter | undefined,
    rangeStart: number,
    rangeEnd: number
  ): Promise<void> {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pullflow-ffmpeg-'));
    const zipPath = path.join(tmpDir, `${binaryName}.zip`);

    try {
      emit?.({
        tool,
        stage: 'downloading',
        progress: rangeStart,
        message: `Downloading ${binaryName}…`,
      });

      await this.downloadFile(url, zipPath, (pct) => {
        const scaled = rangeStart + ((rangeEnd - rangeStart) * pct) / 100;
        emit?.({
          tool,
          stage: 'downloading',
          progress: scaled,
          message: `Downloading ${binaryName}… ${Math.round(scaled)}%`,
        });
      });

      emit?.({
        tool,
        stage: 'extracting',
        progress: rangeEnd,
        message: `Extracting ${binaryName}…`,
      });

      await execFileAsync('/usr/bin/unzip', ['-o', zipPath, '-d', tmpDir], { timeout: 60000 });

      const extracted = path.join(tmpDir, binaryName);
      if (!fs.existsSync(extracted)) {
        throw new Error(`Archive did not contain ${binaryName}`);
      }

      const dest = path.join(this.managedBinDir, binaryName);
      fs.copyFileSync(extracted, dest);
      fs.chmodSync(dest, 0o755);

      // Remove quarantine extended attribute if present so macOS Gatekeeper does not block execution
      try {
        await execFileAsync('/usr/bin/xattr', ['-d', 'com.apple.quarantine', dest]);
      } catch {
        // Ignore if attribute does not exist
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  private runSpawn(cmd: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { env: this.getEnhancedEnv() });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `${cmd} exited with code ${code}`));
      });
    });
  }

  private downloadFile(
    url: string,
    destination: string,
    onProgress?: (percent: number) => void,
    redirectCount = 0
  ): Promise<void> {
    if (redirectCount > 6) {
      return Promise.reject(new Error('Too many HTTP redirects while downloading binary.'));
    }

    return new Promise((resolve, reject) => {
      const client = url.startsWith('https:') ? https : http;
      const req = client.get(
        url,
        {
          headers: {
            'User-Agent': 'PullFlow-Desktop/1.0 (+https://github.com/pullflow-app/pullflow)',
          },
        },
        (res) => {
          const status = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
            const nextUrl = new URL(res.headers.location, url).toString();
            res.resume();
            this.downloadFile(nextUrl, destination, onProgress, redirectCount + 1)
              .then(resolve)
              .catch(reject);
            return;
          }

          if (status < 200 || status >= 300) {
            res.resume();
            reject(new Error(`HTTP ${status} while downloading ${url}`));
            return;
          }

          const totalBytes = Number.parseInt(res.headers['content-length'] || '0', 10);
          let downloaded = 0;
          let lastEmittedPct = -1;
          const fileStream = fs.createWriteStream(destination);

          res.on('data', (chunk: Buffer) => {
            downloaded += chunk.length;
            if (totalBytes > 0 && onProgress) {
              const pct = Math.min(100, (downloaded / totalBytes) * 100);
              const rounded = Math.floor(pct);
              if (rounded > lastEmittedPct) {
                lastEmittedPct = rounded;
                onProgress(pct);
              }
            }
          });

          res.pipe(fileStream);

          fileStream.on('finish', () => {
            fileStream.close(() => resolve());
          });

          fileStream.on('error', (err) => {
            fs.rmSync(destination, { force: true });
            reject(err);
          });
        }
      );

      req.setTimeout(60000, () => {
        req.destroy(new Error('Download timed out.'));
      });
      req.on('error', reject);
    });
  }
}
