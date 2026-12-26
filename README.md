# RIPPIE · Media Engine

Clean, cross-platform desktop app for **Windows (`x64`)** and **macOS Apple Silicon (`M1–M4 / arm64`)** — YouTube downloader & studio codec transcoder (**MP3, MP4, HAP Q, Apple ProRes, H.264, H.265**).

> **No manual setup required:** On first launch, Rippie automatically downloads `ffmpeg`, `ffprobe`, and `yt-dlp` if they aren't installed yet, and keeps everything up to date automatically.

---

## Download

Click to download directly in your browser (no terminal or coding required):

[![Download for Windows](https://img.shields.io/badge/DOWNLOAD-WINDOWS%20INSTALLER%20(.EXE)-1b1c20?style=for-the-badge&logo=windows&logoColor=e4e6eb&labelColor=111214)](https://github.com/Pompbeuler/rippie/releases/download/v1.1.4/Rippie-1.1.4-win-x64-setup.exe)
[![Download Windows Portable](https://img.shields.io/badge/DOWNLOAD-WINDOWS%20PORTABLE%20(.EXE)-1b1c20?style=for-the-badge&logo=windows&logoColor=989ca6&labelColor=111214)](https://github.com/Pompbeuler/rippie/releases/download/v1.1.4/Rippie-1.1.4-win-x64-portable.exe)

[![Download for macOS Apple Silicon](https://img.shields.io/badge/DOWNLOAD-MACOS%20APPLE%20SILICON%20(.DMG)-1b1c20?style=for-the-badge&logo=apple&logoColor=e4e6eb&labelColor=111214)](https://github.com/Pompbeuler/rippie/releases/download/v1.1.4/Rippie-1.1.4-mac-arm64.dmg)
[![All Releases](https://img.shields.io/badge/RELEASES-ALL%20VERSIONS%20%26%20FILES-25282e?style=for-the-badge&logo=github&logoColor=e4e6eb&labelColor=111214)](https://github.com/Pompbeuler/rippie/releases/latest)

### Quick Start
- **Windows:** Run `Rippie-1.1.4-win-x64-setup.exe` (includes automatic app updates) or start `Rippie-1.1.4-win-x64-portable.exe` directly without installation.
- **macOS (Apple Silicon M1/M2/M3/M4):** Open `Rippie-1.1.4-mac-arm64.dmg` and drag **Rippie** into **Applications**.
  - *First launch note:* Since the app is not notarized with a paid Apple Developer ID, if macOS blocks the first launch, open Terminal once and run:
    ```bash
    xattr -cr /Applications/Rippie.app
    ```

---

## Features
- **YouTube Direct Pipeline + In/Out Trimming:** Inspect & preview YouTube videos directly inside Rippie, scrub the monochrome timeline to set exact `IN` / `OUT` cuts, and download as **MP3** (`V0`, `320k`–`128k`, with embedded cover art & tags), **MP4 Direct**, or transcode in one pass straight to **HAP Q**, **ProRes**, **H.264**, or **H.265** (with automatic temp cleanup).
- **Local Studio Codec Converter:** Drag & drop single files or batches with live `ffprobe` telemetry (resolution, FPS, source codec, duration).
- **Codecs & Hardware Acceleration:**
  - **HAP Q (`.mov`):** `hap_q` / `hap` / `hap_alpha`, multi-threaded chunks (`1` / `4` / `8` / `16`), `pcm_s16le` audio.
  - **Apple ProRes (`.mov`):** Proxy / LT / 422 / 422 HQ / 4444 (10-bit & Alpha), uses hardware `prores_videotoolbox` on Apple Silicon when available.
  - **H.264 & H.265 / HEVC (`.mp4`):** CRF or target bitrate (Mbps), auto-detects `NVENC` / `QSV` / `AMF` (Windows) and `VideoToolbox` (Apple Silicon), includes `-tag:v hvc1` for H.265 compatibility.
- **Self-Updating Engine:** Automatically installs missing `ffmpeg`/`ffprobe`/`yt-dlp` on first launch, updates them in the background (with auto-heal retry on YouTube failures), and checks GitHub Releases for new Rippie versions.

---

<details>
<summary><strong>For Developers (Build from Source)</strong></summary>

```bash
# Install dependencies
pnpm install

# Run in development mode (Vite HMR + Electron)
pnpm run dev

# Build and start production bundle locally
pnpm run start

# Package Windows installer + portable .exe (x64)
pnpm run package:win

# Package macOS Apple Silicon .dmg + .zip (on macOS)
pnpm run package:mac
```

</details>
