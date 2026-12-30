import type { DownloadOptions, PlatformId } from './types';

export interface UrlValidationResult {
  valid: boolean;
  url?: string;
  platform?: PlatformId;
  isLikelyPlaylist?: boolean;
  reason?: string;
}

export interface ParsedProgress {
  type: 'progress' | 'destination' | 'postprocess' | 'filepath' | 'already_downloaded';
  percent?: number;
  totalSize?: string;
  speed?: string;
  eta?: string;
  destination?: string;
  stageDetail?: string;
}

export interface BuildArgsInput {
  url: string;
  options: DownloadOptions;
  playlistIndex?: number;
  ffmpegDir?: string | null;
  tempDir?: string | null;
}

const URL_EXTRACT_REGEX = /https?:\/\/[^\s"'<>]+/i;

/**
 * Extracts and cleans the first HTTP/HTTPS URL from arbitrary text (clipboard, drag & drop).
 */
export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(URL_EXTRACT_REGEX);
  if (match) {
    return match[0].replace(/[),.;]+$/, '');
  }
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Identifies well-known media platforms while supporting any yt-dlp compatible host.
 */
export function detectPlatform(urlString: string): PlatformId {
  try {
    const host = new URL(urlString).hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'music.youtube.com'
    ) {
      return 'youtube';
    }
    if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com') || host === 'on.soundcloud.com') {
      return 'soundcloud';
    }
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com') || host === 'player.vimeo.com') {
      return 'vimeo';
    }
    if (host === 'bandcamp.com' || host.endsWith('.bandcamp.com')) {
      return 'bandcamp';
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return 'tiktok';
    }
    if (host === 'twitter.com' || host === 'x.com' || host.endsWith('.x.com')) {
      return 'twitter';
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      return 'instagram';
    }
    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) {
      return 'twitch';
    }
    return 'generic';
  } catch {
    return 'generic';
  }
}

/**
 * Detects whether a URL is likely a playlist/set/album across supported platforms.
 */
export function isLikelyPlaylistUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.toLowerCase();

    if (host.includes('youtube.com') || host === 'youtu.be') {
      const listParam = parsed.searchParams.get('list');
      if (pathname.startsWith('/playlist')) return true;
      if (listParam && listParam.length > 2) return true;
    }

    if (host.includes('soundcloud.com')) {
      if (pathname.includes('/sets/')) return true;
    }

    if (host.includes('vimeo.com')) {
      if (pathname.includes('/album/') || pathname.includes('/showcase/') || pathname.includes('/channels/')) {
        return true;
      }
    }

    if (host.includes('bandcamp.com')) {
      if (pathname.includes('/album/')) return true;
    }

    return false;
  } catch {
    return false;
  }
}

const KNOWN_MEDIA_HOSTS = [
  'youtube.com',
  'youtu.be',
  'soundcloud.com',
  'vimeo.com',
  'bandcamp.com',
  'tiktok.com',
  'twitter.com',
  'x.com',
  'instagram.com',
  'twitch.tv',
  'dailymotion.com',
  'dai.ly',
  'mixcloud.com',
  'facebook.com',
  'fb.watch',
  'reddit.com',
  'redd.it',
  'rumble.com',
  'streamable.com',
  'loom.com',
  'bilibili.com',
  'nicovideo.jp',
  'kick.com',
  'odysee.com',
  'ted.com',
  'audiomack.com',
];

const NON_MEDIA_HOSTS = [
  'vercel.app',
  'netlify.app',
  'polar.sh',
  'github.com',
  'gitlab.com',
  'google.com',
  'notion.so',
  'figma.com',
  'slack.com',
  'linear.app',
  'stripe.com',
  'npmjs.com',
  'apple.com',
  'icloud.com',
  'amazon.com',
  'mercadolibre.com',
];

function hostMatchesList(host: string, list: string[]): boolean {
  const clean = host.toLowerCase().replace(/^www\./, '');
  return list.some((domain) => clean === domain || clean.endsWith(`.${domain}`));
}

/**
 * Returns true if the URL belongs to a known audio/video platform (used for smart clipboard suggestions).
 */
export function isKnownMediaUrl(input: string): boolean {
  const res = validateMediaUrl(input);
  if (!res.valid || !res.url) return false;
  try {
    const host = new URL(res.url).hostname;
    return hostMatchesList(host, KNOWN_MEDIA_HOSTS);
  } catch {
    return false;
  }
}

/**
 * Validates that a string is a safe, downloadable HTTP(S) media URL.
 */
export function validateMediaUrl(input: string): UrlValidationResult {
  const cleaned = normalizeUrl(input);
  if (!cleaned) {
    return { valid: false, reason: 'EMPTY_URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'UNSUPPORTED_PROTOCOL' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.') || host === 'localhost') {
    return { valid: false, reason: 'INVALID_HOST' };
  }

  // Reject local/private IP literals for safety
  if (/^(127\.|10\.|192\.168\.|0\.0\.0\.0)/.test(host)) {
    return { valid: false, reason: 'PRIVATE_HOST' };
  }

  if (hostMatchesList(host, NON_MEDIA_HOSTS)) {
    return { valid: false, reason: 'NOT_MEDIA_SITE' };
  }

  return {
    valid: true,
    url: parsed.toString(),
    platform: detectPlatform(parsed.toString()),
    isLikelyPlaylist: isLikelyPlaylistUrl(parsed.toString()),
  };
}

/**
 * Validates a trim timecode in SS, MM:SS, or HH:MM:SS format.
 */
export function isValidTimecode(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return /^(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)$/.test(trimmed) || /^\d{1,5}$/.test(trimmed);
}

/**
 * Converts a timecode string (SS, MM:SS, or HH:MM:SS) to total seconds.
 */
export function timecodeToSeconds(input: string): number | null {
  const trimmed = input.trim();
  if (!isValidTimecode(trimmed)) return null;
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const parts = trimmed.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

/**
 * Formats seconds into MM:SS or H:MM:SS.
 */
export function formatDuration(seconds?: number): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

const STANDARD_PROGRESS_REGEX =
  /^\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*([^\s]+)(?:\s+at\s+([^\s]+))?(?:\s+ETA\s+([^\s]+))?/i;

const ALREADY_DOWNLOADED_REGEX = /^\[download\]\s+(.+)\s+has already been downloaded/i;
const DESTINATION_REGEX = /^\[download\]\s+Destination:\s+(.+)$/i;
const EXTRACT_AUDIO_DEST_REGEX = /^\[ExtractAudio\]\s+Destination:\s+(.+)$/i;
const MERGER_DEST_REGEX = /^\[Merger\]\s+Merging formats into\s+"(.+)"$/i;
const POSTPROCESS_STAGE_REGEX = /^\[(ExtractAudio|Merger|Metadata|EmbedThumbnail|EmbedSubtitle|ModifyChapters|Fixup[^\]]*|ffmpeg|VideoConvertor|VideoRemuxer)\]\s*(.*)$/i;

/**
 * Parses a single stdout line from yt-dlp into structured progress, stage, or final file info.
 */
export function parseYtdlpProgressLine(rawLine: string): ParsedProgress | null {
  const line = rawLine.trim();
  if (!line) return null;

  // Custom after_move filepath marker printed by yt-dlp
  if (line.startsWith('PULLFLOW_FILE:')) {
    const filePath = line.slice('PULLFLOW_FILE:'.length).trim();
    if (filePath) {
      return { type: 'filepath', destination: filePath };
    }
    return null;
  }

  // Custom structured progress template: PULLFLOW_PROGRESS|percent|total|speed|eta
  if (line.startsWith('PULLFLOW_PROGRESS|')) {
    const [, rawPct, rawTotal, rawSpeed, rawEta] = line.split('|');
    const pctNum = Number.parseFloat((rawPct || '').replace('%', '').trim());
    if (Number.isFinite(pctNum)) {
      const clean = (val?: string) => {
        const trimmed = (val || '').trim();
        return !trimmed || trimmed === 'NA' || trimmed === 'Unknown' ? undefined : trimmed;
      };
      return {
        type: 'progress',
        percent: Math.min(100, Math.max(0, pctNum)),
        totalSize: clean(rawTotal),
        speed: clean(rawSpeed),
        eta: clean(rawEta),
      };
    }
  }

  const alreadyMatch = line.match(ALREADY_DOWNLOADED_REGEX);
  if (alreadyMatch) {
    return {
      type: 'already_downloaded',
      percent: 100,
      destination: alreadyMatch[1].trim(),
    };
  }

  const progressMatch = line.match(STANDARD_PROGRESS_REGEX);
  if (progressMatch) {
    const percent = Number.parseFloat(progressMatch[1]);
    const totalSize = progressMatch[2]?.trim();
    const rawSpeed = progressMatch[3]?.trim();
    const rawEta = progressMatch[4]?.trim();
    return {
      type: 'progress',
      percent: Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0,
      totalSize: totalSize && totalSize !== 'Unknown' ? totalSize : undefined,
      speed: rawSpeed && rawSpeed !== 'Unknown' ? rawSpeed : undefined,
      eta: rawEta && rawEta !== 'Unknown' ? rawEta : undefined,
    };
  }

  const extractDest = line.match(EXTRACT_AUDIO_DEST_REGEX);
  if (extractDest) {
    return {
      type: 'destination',
      destination: extractDest[1].trim(),
      stageDetail: 'ExtractAudio',
    };
  }

  const mergerDest = line.match(MERGER_DEST_REGEX);
  if (mergerDest) {
    return {
      type: 'destination',
      destination: mergerDest[1].trim(),
      stageDetail: 'Merger',
    };
  }

  const downloadDest = line.match(DESTINATION_REGEX);
  if (downloadDest) {
    return {
      type: 'destination',
      destination: downloadDest[1].trim(),
    };
  }

  const postMatch = line.match(POSTPROCESS_STAGE_REGEX);
  if (postMatch) {
    return {
      type: 'postprocess',
      stageDetail: postMatch[1],
    };
  }

  return null;
}

/**
 * Compares two semver strings (e.g. "v1.1.0" vs "1.0.0").
 * Returns true if latest is strictly newer than current.
 */
export function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((n) => Number.parseInt(n.replace(/[^0-9]/g, ''), 10) || 0);
  const a = parse(latest);
  const b = parse(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

/**
 * Sanitizes a playlist title into a safe macOS folder name.
 */
export function sanitizeFolderName(name: string): string {
  const cleaned = name
    .replace(/[/\\:?*"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || 'Playlist';
}

/**
 * Sanitizes a subtitle language filter string (e.g. "es,en" -> "es,en").
 */
export function sanitizeSubtitleLangs(input: string): string {
  const cleaned = input
    .split(',')
    .map((s) => s.trim().replace(/[^a-zA-Z0-9._*-]/g, ''))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(',') : 'es,en';
}

/**
 * Builds the exact yt-dlp CLI argument array for a download job.
 */
export function buildYtdlpArgs({ url, options, playlistIndex, ffmpegDir, tempDir }: BuildArgsInput): string[] {
  const args: string[] = [
    '--newline',
    '--no-color',
    '--no-playlist',
    '--continue',
    '--progress',
    '--progress-delta',
    '0.25',
    '--concurrent-fragments',
    '8',
    '--http-chunk-size',
    '10M',
    '--retries',
    '3',
    '--fragment-retries',
    '3',
    '--extractor-retries',
    '3',
    '--progress-template',
    'download:PULLFLOW_PROGRESS|%(progress._percent_str)s|%(progress._total_bytes_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
    '--print',
    'after_move:PULLFLOW_FILE:%(filepath)s',
  ];

  if (ffmpegDir) {
    args.push('--ffmpeg-location', ffmpegDir);
  }

  if (options.cookiesFilePath) {
    args.push('--cookies', options.cookiesFilePath);
  }

  const outputTemplate =
    options.autoNumbering && typeof playlistIndex === 'number' && playlistIndex > 0
      ? `${String(playlistIndex).padStart(2, '0')} - %(title).180B.%(ext)s`
      : '%(title).180B.%(ext)s';

  args.push('-P', `home:${options.outputDir}`);
  if (tempDir) {
    args.push('-P', `temp:${tempDir}`);
  }
  args.push('-o', outputTemplate);

  // Trim range (start / end time using ffmpeg via yt-dlp --download-sections)
  if (options.trimEnabled) {
    const startSec = timecodeToSeconds(options.trimStart);
    const endSec = timecodeToSeconds(options.trimEnd);
    const startValid = startSec !== null;
    const endValid = endSec !== null;
    if ((startValid || endValid) && (!startValid || !endValid || endSec > startSec)) {
      const startPart = startValid ? options.trimStart.trim() : '0:00';
      const endPart = endValid ? options.trimEnd.trim() : 'inf';
      args.push('--download-sections', `*${startPart}-${endPart}`);
      args.push('--force-keyframes-at-cuts');
    }
  }

  if (options.mode === 'audio') {
    // Select native audio-only stream directly so yt-dlp never downloads full video just to extract audio
    if (options.audioFormat === 'm4a') {
      args.push('-f', 'bestaudio[ext=m4a]/bestaudio/best');
    } else {
      args.push('-f', 'bestaudio/best');
    }

    args.push('-x', '--audio-format', options.audioFormat);

    if (options.audioFormat === 'mp3') {
      args.push('--audio-quality', '320K');
    } else if (options.audioFormat === 'flac' || options.audioFormat === 'm4a') {
      args.push('--audio-quality', '0');
    }

    if (options.embedMetadata) {
      args.push('--embed-metadata');
    }

    // WAV containers do not support native thumbnail embedding in yt-dlp/ffmpeg
    if (options.embedThumbnail && options.audioFormat !== 'wav') {
      args.push('--embed-thumbnail', '--convert-thumbnails', 'jpg');
    }

    if (options.normalizeAudio) {
      args.push('--postprocessor-args', 'ExtractAudio+ffmpeg:-af loudnorm=I=-14:TP=-1.0:LRA=11');
    }
  } else {
    // Video mode
    const formatSelectorMap: Record<DownloadOptions['videoQuality'], string> = {
      '2160p': 'bestvideo[height<=2160]+bestaudio/best[height<=2160]/best',
      '1080p': 'bestvideo[height<=1080]+bestaudio/best[height<=1080]/best',
      '720p': 'bestvideo[height<=720]+bestaudio/best[height<=720]/best',
      best: 'bestvideo+bestaudio/best',
    };

    args.push('-f', formatSelectorMap[options.videoQuality]);
    args.push('--merge-output-format', options.videoFormat);

    if (options.videoFormat === 'mp4') {
      args.push('-S', 'ext:mp4:m4a');
    }

    if (options.embedMetadata) {
      args.push('--embed-metadata');
    }

    if (options.subtitleMode === 'embed') {
      const langs = sanitizeSubtitleLangs(options.subtitleLangs);
      args.push('--write-subs', '--write-auto-subs', '--sub-langs', langs, '--embed-subs');
    } else if (options.subtitleMode === 'srt') {
      const langs = sanitizeSubtitleLangs(options.subtitleLangs);
      args.push('--write-subs', '--write-auto-subs', '--sub-langs', langs, '--convert-subs', 'srt');
    }
  }

  args.push('--', url);
  return args;
}
