import { describe, expect, it } from 'vitest';
import type { DownloadOptions } from '../src/shared/types';
import {
  buildYtdlpArgs,
  detectPlatform,
  formatDuration,
  isKnownMediaUrl,
  isNewerVersion,
  isValidTimecode,
  normalizeUrl,
  parseYtdlpProgressLine,
  sanitizeFolderName,
  timecodeToSeconds,
  validateMediaUrl,
} from '../src/shared/ytdlpParser';

const baseOptions: DownloadOptions = {
  mode: 'audio',
  audioFormat: 'mp3',
  embedMetadata: true,
  embedThumbnail: true,
  normalizeAudio: false,
  trimEnabled: false,
  trimStart: '',
  trimEnd: '',
  videoQuality: '1080p',
  videoFormat: 'mp4',
  subtitleMode: 'none',
  subtitleLangs: 'es,en',
  outputDir: '/Users/dj/Downloads/PullFlow',
  autoNumbering: true,
};

describe('URL normalization, validation, and platform detection', () => {
  it('extracts a clean URL from surrounding text', () => {
    expect(normalizeUrl('Check this track: https://youtu.be/dQw4w9WgXcQ.')).toBe(
      'https://youtu.be/dQw4w9WgXcQ'
    );
  });

  it('validates YouTube single videos and playlists', () => {
    const single = validateMediaUrl('https://www.youtube.com/watch?v=abc123XYZ');
    expect(single.valid).toBe(true);
    expect(single.platform).toBe('youtube');
    expect(single.isLikelyPlaylist).toBe(false);

    const playlist = validateMediaUrl(
      'https://www.youtube.com/playlist?list=PL1234567890abcdef'
    );
    expect(playlist.valid).toBe(true);
    expect(playlist.platform).toBe('youtube');
    expect(playlist.isLikelyPlaylist).toBe(true);

    const watchWithList = validateMediaUrl(
      'https://music.youtube.com/watch?v=abc123&list=RDCLAK5uy_example'
    );
    expect(watchWithList.valid).toBe(true);
    expect(watchWithList.platform).toBe('youtube');
    expect(watchWithList.isLikelyPlaylist).toBe(true);
  });

  it('detects SoundCloud tracks, SoundCloud sets, Vimeo, and generic yt-dlp hosts', () => {
    const scSet = validateMediaUrl('https://soundcloud.com/artist/sets/summer-dj-mix');
    expect(scSet.valid).toBe(true);
    expect(scSet.platform).toBe('soundcloud');
    expect(scSet.isLikelyPlaylist).toBe(true);

    expect(detectPlatform('https://vimeo.com/76979871')).toBe('vimeo');
    expect(detectPlatform('https://exampleartist.bandcamp.com/album/ep')).toBe('bandcamp');
    expect(detectPlatform('https://mixcloud.com/dj/live-set')).toBe('generic');
  });

  it('rejects empty, malformed, non-HTTP, and local/private URLs', () => {
    expect(validateMediaUrl('').valid).toBe(false);
    expect(validateMediaUrl('not a url').valid).toBe(false);
    expect(validateMediaUrl('file:///etc/passwd').valid).toBe(false);
    expect(validateMediaUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateMediaUrl('http://localhost:8080/video').valid).toBe(false);
    expect(validateMediaUrl('http://127.0.0.1/video.mp4').valid).toBe(false);
    expect(validateMediaUrl('http://192.168.1.5/stream').valid).toBe(false);
    expect(validateMediaUrl('https://anyspot-app.vercel.app/').valid).toBe(false);
    expect(validateMediaUrl('https://polar.sh/dashboard').valid).toBe(false);
    expect(isKnownMediaUrl('https://anyspot-app.vercel.app/')).toBe(false);
    expect(isKnownMediaUrl('https://www.youtube.com/watch?v=abc123XYZ')).toBe(true);
  });
});

describe('Timecode and duration helpers', () => {
  it('validates and converts SS, MM:SS, and HH:MM:SS timecodes', () => {
    expect(isValidTimecode('45')).toBe(true);
    expect(isValidTimecode('02:30')).toBe(true);
    expect(isValidTimecode('1:05:10')).toBe(true);
    expect(isValidTimecode('02:75')).toBe(false);
    expect(isValidTimecode('abc')).toBe(false);

    expect(timecodeToSeconds('45')).toBe(45);
    expect(timecodeToSeconds('02:30')).toBe(150);
    expect(timecodeToSeconds('1:05:10')).toBe(3910);
    expect(timecodeToSeconds('invalid')).toBeNull();
  });

  it('formats durations cleanly', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatDuration(undefined)).toBe('--:--');
  });

  it('sanitizes playlist titles into safe macOS folder names', () => {
    expect(sanitizeFolderName('Summer DJ Set / 2026: Live *Mix*')).toBe('Summer DJ Set 2026 Live Mix');
    expect(sanitizeFolderName('   ')).toBe('Playlist');
  });

  it('compares semantic versions for update checks', () => {
    expect(isNewerVersion('v1.1.0', '1.0.0')).toBe(true);
    expect(isNewerVersion('1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('0.9.9', '1.0.0')).toBe(false);
  });
});

describe('yt-dlp stdout progress & stage parsing', () => {
  it('parses standard yt-dlp download progress lines', () => {
    const parsed = parseYtdlpProgressLine(
      '[download]  42.8% of   15.20MiB at    4.12MiB/s ETA 00:02'
    );
    expect(parsed).toEqual({
      type: 'progress',
      percent: 42.8,
      totalSize: '15.20MiB',
      speed: '4.12MiB/s',
      eta: '00:02',
    });
  });

  it('parses approximate size (~) fragmented progress lines', () => {
    const parsed = parseYtdlpProgressLine(
      '[download]  75.0% of ~ 120.50MiB at  850.00KiB/s ETA 00:35 (frag 12/16)'
    );
    expect(parsed).toEqual({
      type: 'progress',
      percent: 75,
      totalSize: '120.50MiB',
      speed: '850.00KiB/s',
      eta: '00:35',
    });
  });

  it('parses custom PullFlow progress template lines', () => {
    const parsed = parseYtdlpProgressLine(
      'PULLFLOW_PROGRESS| 63.4%| 42.10MiB|  6.20MiB/s|00:04'
    );
    expect(parsed).toEqual({
      type: 'progress',
      percent: 63.4,
      totalSize: '42.10MiB',
      speed: '6.20MiB/s',
      eta: '00:04',
    });
  });

  it('parses final filepath marker, ExtractAudio, Merger, and already downloaded lines', () => {
    expect(parseYtdlpProgressLine('PULLFLOW_FILE:/Users/dj/Music/01 - Track.mp3')).toEqual({
      type: 'filepath',
      destination: '/Users/dj/Music/01 - Track.mp3',
    });

    expect(
      parseYtdlpProgressLine('[ExtractAudio] Destination: /Users/dj/Music/Track.mp3')
    ).toEqual({
      type: 'destination',
      destination: '/Users/dj/Music/Track.mp3',
      stageDetail: 'ExtractAudio',
    });

    expect(
      parseYtdlpProgressLine('[Merger] Merging formats into "/Users/dj/Videos/Clip.mp4"')
    ).toEqual({
      type: 'destination',
      destination: '/Users/dj/Videos/Clip.mp4',
      stageDetail: 'Merger',
    });

    expect(parseYtdlpProgressLine('[EmbedThumbnail] mutagen: Adding thumbnail')).toEqual({
      type: 'postprocess',
      stageDetail: 'EmbedThumbnail',
    });

    expect(
      parseYtdlpProgressLine('[download] /Users/dj/Music/Track.mp3 has already been downloaded')
    ).toEqual({
      type: 'already_downloaded',
      percent: 100,
      destination: '/Users/dj/Music/Track.mp3',
    });
  });
});

describe('buildYtdlpArgs CLI builder', () => {
  it('builds DJ MP3 320 kbps args with ID3 tags, cover art, loudnorm, trim, and auto-numbering', () => {
    const args = buildYtdlpArgs({
      url: 'https://www.youtube.com/watch?v=test123',
      playlistIndex: 3,
      ffmpegDir: '/opt/homebrew/bin',
      options: {
        ...baseOptions,
        mode: 'audio',
        audioFormat: 'mp3',
        embedMetadata: true,
        embedThumbnail: true,
        normalizeAudio: true,
        trimEnabled: true,
        trimStart: '0:15',
        trimEnd: '3:45',
        autoNumbering: true,
      },
    });

    expect(args).toContain('--ffmpeg-location');
    expect(args).toContain('/opt/homebrew/bin');
    expect(args).toContain('03 - %(title).180B.%(ext)s');
    expect(args).toContain('-x');
    expect(args).toContain('--audio-format');
    expect(args).toContain('mp3');
    expect(args).toContain('--audio-quality');
    expect(args).toContain('320K');
    expect(args).toContain('--embed-metadata');
    expect(args).toContain('--embed-thumbnail');
    expect(args).toContain('--postprocessor-args');
    expect(args).toContain('ExtractAudio+ffmpeg:-af loudnorm=I=-14:TP=-1.0:LRA=11');
    expect(args).toContain('--download-sections');
    expect(args).toContain('*0:15-3:45');
    expect(args).toContain('--force-keyframes-at-cuts');
  });

  it('omits --embed-thumbnail for WAV while preserving --embed-metadata', () => {
    const args = buildYtdlpArgs({
      url: 'https://soundcloud.com/dj/track',
      options: {
        ...baseOptions,
        mode: 'audio',
        audioFormat: 'wav',
        embedMetadata: true,
        embedThumbnail: true,
      },
    });

    expect(args).toContain('wav');
    expect(args).toContain('--embed-metadata');
    expect(args).not.toContain('--embed-thumbnail');
  });

  it('builds 4K MP4 video args with embedded subtitles', () => {
    const args = buildYtdlpArgs({
      url: 'https://vimeo.com/76979871',
      options: {
        ...baseOptions,
        mode: 'video',
        videoQuality: '2160p',
        videoFormat: 'mp4',
        subtitleMode: 'embed',
        subtitleLangs: 'es,en',
      },
    });

    expect(args).toContain('-f');
    expect(args).toContain('bestvideo[height<=2160]+bestaudio/best[height<=2160]/best');
    expect(args).toContain('--merge-output-format');
    expect(args).toContain('mp4');
    expect(args).toContain('--write-subs');
    expect(args).toContain('--embed-subs');
    expect(args).toContain('es,en');
  });
});
