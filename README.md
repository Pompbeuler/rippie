# RIPPIE · Media Engine

Cross-platform desktop application (Windows `x64` & macOS Apple Silicon `arm64`) for one-pass YouTube downloading and studio codec transcoding built with Electron, React, TypeScript, and Vite.

## Features
- **Entrance Selection Screen** (*YouTube Download*, *Codec Converter*, *Batch Queue*) with optional *Skip on startup*.
- **YouTube Direct Pipeline**: Download as **MP3** (V0 / 320k / 256k / 192k / 128k with metadata & cover art), **MP4 Direct** (no re-encode), or download & transcode in a single pass directly to **HAP Q**, **Apple ProRes**, **H.264**, or **H.265** with automatic temporary folder cleanup.
- **Local Codec Converter**: Drag & drop single or multiple files with live `ffprobe` telemetry (resolution, FPS, source codec, duration).
- **Studio Codec Support**:
  - **HAP Q** (`.mov`): `hap_q`, `hap`, `hap_alpha`, parallel chunks (`1` / `4` / `8` / `16`), `pcm_s16le` audio.
  - **Apple ProRes** (`.mov`): Proxy / LT / 422 / 422 HQ / 4444 (10-bit & Alpha), auto-uses `prores_videotoolbox` on Apple Silicon when available.
  - **H.264** & **H.265 / HEVC** (`.mp4`): CRF or target bitrate (Mbps), auto hardware encoder detection (`NVENC` / `QSV` / `AMF` on Windows, `VideoToolbox` on Apple Silicon, plus CPU fallback), `-tag:v hvc1` for H.265 compatibility.
- **First-Run Auto-Installer**: Automatically detects existing `ffmpeg`, `ffprobe`, and `yt-dlp` installations (including Windows local paths and macOS `/opt/homebrew/bin`) and offers one-click automatic download of official static GPL builds if anything is missing.

## Commands
```bash
# Install dependencies
pnpm install

# Run in development mode (Vite HMR + Electron)
pnpm run dev

# Build and start production bundle locally
pnpm run start

# Package Windows installer + portable .exe (x64)
pnpm run package:win

# Package macOS Apple Silicon .dmg (run on macOS arm64)
pnpm run package:mac
```
