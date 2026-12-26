import path from 'node:path';
import {
  formatYtdlpTimecode,
  getTrimFilenameSuffix,
  isTrimActive,
} from '../shared/timecode';
import type {
  DetectedEncoders,
  HardwareAccelPreference,
  TranscodeSettings,
} from '../shared/types';

export function resolveEffectiveHwAccel(
  codec: 'h264' | 'h265',
  requested: HardwareAccelPreference,
  detected: DetectedEncoders
): HardwareAccelPreference {
  const available = codec === 'h264' ? detected.h264 : detected.h265;
  if (requested === 'auto') {
    // Prefer hardware if available, otherwise CPU
    return available[0] ?? 'cpu';
  }
  if (available.includes(requested)) {
    return requested;
  }
  return 'cpu';
}

export function getOutputExtension(settings: TranscodeSettings): string {
  switch (settings.preset) {
    case 'mp3':
      return '.mp3';
    case 'mp4_direct':
    case 'h264':
    case 'h265':
      return '.mp4';
    case 'hap_q':
    case 'prores':
      return '.mov';
  }
}

export function getOutputSuffix(settings: TranscodeSettings): string {
  switch (settings.preset) {
    case 'mp3':
      return '';
    case 'mp4_direct':
      return '_remux';
    case 'hap_q':
      return `_${settings.hapFormat}`;
    case 'prores': {
      const names: Record<string, string> = {
        '0': 'prores_proxy',
        '1': 'prores_lt',
        '2': 'prores_422',
        '3': 'prores_422hq',
        '4': 'prores_4444',
      };
      return `_${names[settings.proresProfile] ?? 'prores'}`;
    }
    case 'h264':
      return '_h264';
    case 'h265':
      return '_h265';
  }
}

export function buildYtdlpArgs(params: {
  url: string;
  outputDir: string;
  ffmpegPath: string;
  settings: TranscodeSettings;
  forTempTranscode: boolean;
}): string[] {
  const { url, outputDir, ffmpegPath, settings, forTempTranscode } = params;
  const args: string[] = [
    '--ffmpeg-location',
    path.dirname(ffmpegPath),
    '--newline',
    '--progress',
  ];

  if (!settings.allowPlaylist) {
    args.push('--no-playlist');
  }

  const trimActive = isTrimActive(settings);
  const trimSuffix = !forTempTranscode ? getTrimFilenameSuffix(settings) : '';

  if (trimActive) {
    const startSec = Math.max(0, settings.trimStartSec ?? 0);
    const startStr = formatYtdlpTimecode(startSec);
    const endStr =
      settings.trimEndSec !== null && settings.trimEndSec > startSec
        ? formatYtdlpTimecode(settings.trimEndSec)
        : 'inf';
    args.push('--download-sections', `*${startStr}-${endStr}`);

    const needForceKeyframes =
      forTempTranscode ||
      settings.preset === 'mp3' ||
      (settings.preset === 'mp4_direct' && settings.trimCutMode === 'exact');
    if (needForceKeyframes) {
      args.push('--force-keyframes-at-cuts');
    }
  }

  const outTemplate = path.join(outputDir, `%(title)s${trimSuffix}.%(ext)s`);

  if (!forTempTranscode && settings.preset === 'mp3') {
    const qualityArg =
      settings.mp3Quality === 'v0' ? '0' : settings.mp3Quality.toUpperCase();
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', qualityArg);
    if (settings.embedMetadata) args.push('--add-metadata');
    if (settings.embedThumbnail) args.push('--embed-thumbnail');
    args.push('-o', outTemplate, url);
    return args;
  }

  const heightFilter =
    settings.resolutionCap !== 'best' ? `[height<=${settings.resolutionCap}]` : '';

  if (!forTempTranscode && settings.preset === 'mp4_direct') {
    const fmt = heightFilter
      ? `bv*${heightFilter}[vcodec^=avc1]+ba[acodec^=mp4a]/bv*${heightFilter}+ba/b${heightFilter}/b`
      : 'bv*[vcodec^=avc1]+ba[acodec^=mp4a]/bv*+ba/b';
    args.push('-f', fmt, '--merge-output-format', 'mp4', '-o', outTemplate, url);
    return args;
  }

  // Download best quality into temp folder for subsequent FFmpeg transcode
  const bestFmt = heightFilter
    ? `bv*${heightFilter}+ba/b${heightFilter}/b`
    : 'bestvideo+bestaudio/best';
  args.push('-f', bestFmt, '--merge-output-format', 'mp4', '-o', outTemplate, url);
  return args;
}

export function buildFfmpegArgs(params: {
  inputPath: string;
  outputPath: string;
  settings: TranscodeSettings;
  detectedEncoders: DetectedEncoders;
  withProgressPipe?: boolean;
}): string[] {
  const { inputPath, outputPath, settings, detectedEncoders, withProgressPipe } = params;
  const args: string[] = ['-y', '-hide_banner', '-i', inputPath];

  if (withProgressPipe) {
    args.push('-progress', 'pipe:1', '-nostats');
  }

  // Audio-only MP3 transcode (from local file)
  if (settings.preset === 'mp3') {
    args.push('-vn', '-c:a', 'libmp3lame');
    if (settings.mp3Quality === 'v0') {
      args.push('-q:a', '0');
    } else {
      args.push('-b:a', settings.mp3Quality);
    }
    args.push(outputPath);
    return args;
  }

  // Direct MP4 remux (from local file)
  if (settings.preset === 'mp4_direct') {
    args.push('-c', 'copy', '-movflags', '+faststart', outputPath);
    return args;
  }

  // Build optional video filters
  const vfParts: string[] = [];
  if (settings.scaleHeight !== 'source') {
    if (settings.preset === 'hap_q') {
      // HAP DXT blocks require dimensions divisible by 4
      vfParts.push(`scale=trunc(oh*a/4)*4:${settings.scaleHeight}`);
    } else {
      vfParts.push(`scale=-2:${settings.scaleHeight}`);
    }
  } else if (settings.preset === 'hap_q') {
    // Ensure non-mod4 sources don't crash HAP encoder while keeping mod4 untouched
    vfParts.push('scale=trunc(iw/4)*4:trunc(ih/4)*4');
  }

  if (settings.fpsOverride !== 'source') {
    vfParts.push(`fps=${settings.fpsOverride}`);
  }

  if (vfParts.length > 0) {
    args.push('-vf', vfParts.join(','));
  }

  // Video codec arguments
  if (settings.preset === 'hap_q') {
    args.push(
      '-c:v',
      'hap',
      '-format',
      settings.hapFormat,
      '-chunks',
      String(settings.hapChunks)
    );
  } else if (settings.preset === 'prores') {
    const useVt =
      detectedEncoders.proresVideotoolbox &&
      (settings.hwAccel === 'auto' || settings.hwAccel === 'videotoolbox');
    if (useVt) {
      args.push('-c:v', 'prores_videotoolbox', '-profile:v', settings.proresProfile);
    } else {
      args.push(
        '-c:v',
        'prores_ks',
        '-profile:v',
        settings.proresProfile,
        '-vendor',
        'apl0'
      );
    }
    const pixFmt = settings.proresProfile === '4' ? 'yuva444p10le' : 'yuv422p10le';
    args.push('-pix_fmt', pixFmt);
  } else if (settings.preset === 'h264') {
    const hw = resolveEffectiveHwAccel('h264', settings.hwAccel, detectedEncoders);
    if (hw === 'nvenc') {
      args.push('-c:v', 'h264_nvenc', '-preset', 'p5');
      if (settings.rateControl === 'crf') {
        args.push('-rc', 'vbr', '-cq', String(settings.crf), '-b:v', '0');
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else if (hw === 'qsv') {
      args.push('-c:v', 'h264_qsv');
      if (settings.rateControl === 'crf') {
        args.push('-global_quality', String(settings.crf));
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else if (hw === 'amf') {
      args.push('-c:v', 'h264_amf');
      if (settings.rateControl === 'crf') {
        args.push(
          '-rc',
          'cqp',
          '-qp_i',
          String(settings.crf),
          '-qp_p',
          String(settings.crf)
        );
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else if (hw === 'videotoolbox') {
      args.push('-c:v', 'h264_videotoolbox');
      if (settings.rateControl === 'crf') {
        // Map CRF 14..32 roughly to VideoToolbox quality 85..35
        const q = Math.max(30, Math.min(90, Math.round(110 - settings.crf * 2.2)));
        args.push('-q:v', String(q));
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else {
      args.push('-c:v', 'libx264', '-preset', 'medium');
      if (settings.rateControl === 'crf') {
        args.push('-crf', String(settings.crf));
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    }
    args.push('-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  } else if (settings.preset === 'h265') {
    const hw = resolveEffectiveHwAccel('h265', settings.hwAccel, detectedEncoders);
    if (hw === 'nvenc') {
      args.push('-c:v', 'hevc_nvenc', '-preset', 'p5');
      if (settings.rateControl === 'crf') {
        args.push('-rc', 'vbr', '-cq', String(settings.crf), '-b:v', '0');
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else if (hw === 'qsv') {
      args.push('-c:v', 'hevc_qsv');
      if (settings.rateControl === 'crf') {
        args.push('-global_quality', String(settings.crf));
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else if (hw === 'amf') {
      args.push('-c:v', 'hevc_amf');
      if (settings.rateControl === 'crf') {
        args.push(
          '-rc',
          'cqp',
          '-qp_i',
          String(settings.crf),
          '-qp_p',
          String(settings.crf)
        );
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else if (hw === 'videotoolbox') {
      args.push('-c:v', 'hevc_videotoolbox');
      if (settings.rateControl === 'crf') {
        const q = Math.max(30, Math.min(90, Math.round(110 - settings.crf * 2.2)));
        args.push('-q:v', String(q));
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    } else {
      args.push('-c:v', 'libx265', '-preset', 'medium');
      if (settings.rateControl === 'crf') {
        args.push('-crf', String(settings.crf));
      } else {
        args.push('-b:v', `${settings.videoBitrateMbps}M`);
      }
    }
    args.push('-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-movflags', '+faststart');
  }

  // Audio track handling
  switch (settings.audioMode) {
    case 'none':
      args.push('-an');
      break;
    case 'copy':
      args.push('-c:a', 'copy');
      break;
    case 'pcm_s16le':
      args.push('-c:a', 'pcm_s16le');
      break;
    case 'aac_320':
      args.push('-c:a', 'aac', '-b:a', '320k');
      break;
    case 'aac_192':
      args.push('-c:a', 'aac', '-b:a', '192k');
      break;
  }

  args.push(outputPath);
  return args;
}

export function formatCommandPreview(executable: string, args: string[]): string {
  const quote = (s: string) => (/[\s"&|<>^()]/.test(s) ? `"${s}"` : s);
  return [quote(path.basename(executable)), ...args.map(quote)].join(' ');
}
