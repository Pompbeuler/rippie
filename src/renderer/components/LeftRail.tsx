import React from 'react';
import type { AppView, EngineStatus, RippieJob } from '../../shared/types';

interface LeftRailProps {
  activeView: AppView;
  engine: EngineStatus | null;
  jobs: RippieJob[];
  onNavigate: (view: AppView) => void;
}

export const LeftRail: React.FC<LeftRailProps> = ({
  activeView,
  engine,
  jobs,
  onNavigate,
}) => {
  const activeCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'downloading' || j.status === 'encoding'
  ).length;

  const items: Array<{ id: AppView; code: string; title: string; badge?: string }> = [
    { id: 'download', code: 'M·01', title: 'YOUTUBE' },
    { id: 'convert', code: 'M·02', title: 'CONVERTER' },
    {
      id: 'queue',
      code: 'M·03',
      title: 'QUEUE',
      badge: activeCount > 0 ? String(activeCount).padStart(2, '0') : undefined,
    },
    {
      id: 'engine',
      code: 'M·04',
      title: 'ENGINE',
      badge: engine && !engine.ready ? '!' : undefined,
    },
  ];

  return (
    <aside className="left-rail">
      <div>
        <div className="rail-section-label">MODULES</div>
        <nav className="rail-nav">
          {items.map((item) => (
            <button
              key={item.id}
              className={`rail-item ${activeView === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="rail-item-code">{item.code}</span>
              <span className="rail-item-title">
                <span>{item.title}</span>
                {item.badge && <span className="rail-badge">{item.badge}</span>}
              </span>
            </button>
          ))}
        </nav>
      </div>

      <div className="rail-footer">
        <div>
          {engine
            ? `${engine.platform.toUpperCase()} · ${engine.arch.toUpperCase()}`
            : 'PROBING HOST'}
        </div>
        <div style={{ marginTop: 4 }}>
          one pipeline · direct ingest &amp; lossless-ready transcode
        </div>
      </div>
    </aside>
  );
};
