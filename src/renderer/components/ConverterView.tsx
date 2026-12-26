import React, { useState } from 'react';
import { FolderOpen, Plus, Trash2, Upload } from 'lucide-react';
import type { MediaFileInfo } from '../../shared/types';

interface ConverterViewProps {
  files: MediaFileInfo[];
  outputDir: string;
  probing: boolean;
  onAddFiles: (paths: string[]) => void;
  onPickFiles: () => void;
  onRemoveFile: (id: string) => void;
  onClearFiles: () => void;
  onPickOutputDir: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ConverterView: React.FC<ConverterViewProps> = ({
  files,
  outputDir,
  probing,
  onAddFiles,
  onPickFiles,
  onRemoveFile,
  onClearFiles,
  onPickOutputDir,
}) => {
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);

    const dropped = Array.from(e.dataTransfer.files);
    const paths: string[] = [];
    for (const file of dropped) {
      try {
        const fp = window.rippie.getFilePath(file);
        if (fp) paths.push(fp);
      } catch {
        // ignore
      }
    }
    if (paths.length > 0) {
      onAddFiles(paths);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div className="metric-label" style={{ marginBottom: 6 }}>
            M·02 · LOCAL STUDIO CODEC CONVERTER
          </div>
          <div style={{ fontSize: 16, fontWeight: 300, letterSpacing: '0.06em' }}>
            Batch Transcode · HAP Q / ProRes / H.264 / H.265 / MP3
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm" onClick={onPickFiles}>
            <Plus size={12} strokeWidth={1.5} />
            ADD FILES
          </button>
          {files.length > 0 && (
            <button className="btn btn-sm btn-ghost" onClick={onClearFiles}>
              CLEAR LIST
            </button>
          )}
        </div>
      </div>

      {/* Output Directory */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span className="metric-label" style={{ width: 96, flexShrink: 0 }}>
          OUTPUT DIR
        </span>
        <input type="text" className="mono-input" value={outputDir} readOnly />
        <button className="btn" onClick={onPickOutputDir}>
          <FolderOpen size={12} strokeWidth={1.5} />
          BROWSE
        </button>
      </div>

      {/* Drag & Drop Area */}
      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onClick={onPickFiles}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <Upload size={18} strokeWidth={1.2} color="var(--text-secondary)" />
        <div style={{ fontSize: 11, letterSpacing: '0.18em', color: 'var(--text-primary)' }}>
          {probing ? 'PROBING MEDIA TELEMETRY...' : 'DROP MEDIA FILES HERE OR CLICK TO BROWSE'}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          MP4 · MOV · MKV · WEBM · MXF · AVI · WAV · MP3 · FLAC — Multiple files supported
        </div>
      </div>

      {/* Loaded Files Telemetry List */}
      {files.length > 0 && (
        <div className="data-table">
          <div
            className="data-row"
            style={{
              background: '#111215',
              padding: '7px 14px',
              fontSize: 9,
              letterSpacing: '0.18em',
              color: 'var(--text-muted)',
            }}
          >
            <span>STAGED INPUTS ({String(files.length).padStart(2, '0')})</span>
            <span>TELEMETRY (FFPROBE)</span>
          </div>

          {files.map((file) => (
            <div key={file.id} className="data-row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={file.filePath}
                >
                  {file.fileName}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                  {formatBytes(file.fileSizeBytes)} · DUR {formatDuration(file.durationSec)}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  fontSize: 10,
                  color: 'var(--text-secondary)',
                  flexShrink: 0,
                }}
              >
                <span>
                  {file.width && file.height ? `${file.width}×${file.height}` : 'AUDIO'}
                  {file.fps ? ` · ${file.fps}FPS` : ''}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {(file.videoCodec || file.audioCodec || 'RAW').toUpperCase()}
                </span>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => onRemoveFile(file.id)}
                  aria-label="Remove file"
                >
                  <Trash2 size={11} strokeWidth={1.4} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
