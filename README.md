<div align="center">

```text
 ██████╗ ██╗   ██╗██╗     ██╗     ███████╗██╗      ██████╗ ██╗    ██╗
 ██╔══██╗██║   ██║██║     ██║     ██╔════╝██║     ██╔═══██╗██║    ██║
 ██████╔╝██║   ██║██║     ██║     █████╗  ██║     ██║   ██║██║ █╗ ██║
 ██╔═══╝ ██║   ██║██║     ██║     ██╔══╝  ██║     ██║   ██║██║███╗██║
 ██║     ╚██████╔╝███████╗███████╗██║     ███████╗╚██████╔╝╚███╔███╔╝
 ╚═╝      ╚═════╝ ╚══════╝╚══════╝╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝
```

<img src="assets/icon.png" alt="PullFlow Logo" width="112" height="112" />

<br />

**Local-first, private DJ audio & 4K video downloader for macOS & Windows.**<br />
**Descargador local-first y privado de audio DJ y video 4K para macOS y Windows.**

No subscriptions. No tracking. 100% open source and runs entirely on your computer.

<p>
  <a href="https://pullflow-five.vercel.app"><img src="https://img.shields.io/badge/Website-pullflow--five.vercel.app-18181b?style=flat-square&logo=vercel&logoColor=white" alt="Website" /></a>
  <a href="https://github.com/matiashenaol/pullflow/releases/latest"><img src="https://img.shields.io/badge/Download-v1.0.0%20(.dmg%20%7C%20.exe)-7c3aed?style=flat-square&logo=github&logoColor=white" alt="Download v1.0.0" /></a>
  <a href="https://buy.polar.sh/polar_cl_maLxVPh5NOD1UNKFMwbmtbJoItJv12dW4c7rG12hxRp"><img src="https://img.shields.io/badge/Support-Polar.sh-db2777?style=flat-square&logo=heart&logoColor=white" alt="Support on Polar.sh" /></a>
  <img src="https://img.shields.io/badge/Platforms-macOS%20%26%20Windows-0891b2?style=flat-square" alt="macOS & Windows" />
</p>

</div>

---

## Overview

**PullFlow** is a clean, lightweight macOS desktop app for downloading music in DJ-ready formats (**MP3 320 kbps, FLAC, WAV, M4A** with automatic ID3 metadata, cover art, EBU R128 loudness normalization, and ffmpeg trimming) and **4K / 1080p / 720p** video with subtitles from YouTube, Playlists, SoundCloud, Vimeo, Bandcamp, and 1,000+ sites. Everything runs locally on your Mac with zero terminal setup required — PullFlow automatically prepares `yt-dlp` and `ffmpeg` on first launch.

### Quick Install / Instalación rápida

**Download Installer (No Terminal required):**  
Grab the latest installer from [GitHub Releases](https://github.com/matiashenaol/pullflow/releases/latest):
- **macOS Apple Silicon (M1–M4):** `PullFlow-1.0.0-arm64.dmg`
- **macOS Intel (x64):** `PullFlow-1.0.0.dmg`
- **Windows 10/11 Installer (x64):** `PullFlow-Setup-1.0.0.exe`
- **Windows Portable (x64):** `PullFlow-Portable-1.0.0.exe`

**Developers — Run from source:**

```bash
git clone https://github.com/matiashenaol/pullflow.git
cd pullflow
npm install
npm run dev
```

### Build `.app` & `.dmg`

```bash
npm run typecheck   # Verify TypeScript (main + renderer)
npm test            # Run automated Vitest suite
npm run build       # Build Electron + React bundles
npm run dist:mac    # Package macOS .dmg and .zip into release/
```

---

## Highlights

- **DJ / Audio Mode:** MP3 320 kbps, FLAC, WAV, and M4A with automatic ID3 tags, embedded cover art, `-14 LUFS` loudness normalization, and start/end trimming.
- **Video Mode:** 4K (2160p), 1080p, 720p, or best available in MP4/MKV with embedded or `.srt` subtitles.
- **Smart Playlists:** Searchable track checklist, selective checkboxes, auto-numbering (`01 - Track`), and optional playlist subfolders.
- **Zero-Friction UX:** Compact dark macOS window, full-window drag & drop, toggleable clipboard detection, pause/resume/retry queue, Finder reveal, and **Español / English** UI.
- **Open Source & Private:** MIT licensed, no telemetry, no accounts. Configure your own Polar.sh funding link in [`src/config/app.ts`](src/config/app.ts).

---

<div align="center">
  <sub>MIT License • Built for macOS • Support development on <a href="https://buy.polar.sh/polar_cl_maLxVPh5NOD1UNKFMwbmtbJoItJv12dW4c7rG12hxRp">Polar.sh</a></sub>
</div>
