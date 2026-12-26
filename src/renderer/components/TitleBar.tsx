import React from 'react';
import { Minus, Square, X } from 'lucide-react';
import type { PlatformId } from '../../shared/types';

interface TitleBarProps {
  platform: PlatformId;
}

export const TitleBar: React.FC<TitleBarProps> = ({ platform }) => {
  const isMac = platform === 'darwin';

  return (
    <div className={`titlebar ${isMac ? 'is-mac' : ''}`}>
      <div className="titlebar-brand">
        <span className="titlebar-dot" />
        <span>RIPPIE · MEDIA ENGINE</span>
      </div>

      {!isMac && (
        <div className="titlebar-controls">
          <button
            className="titlebar-btn"
            onClick={() => void window.rippie.windowMinimize()}
            aria-label="Minimize"
          >
            <Minus size={12} strokeWidth={1.4} />
          </button>
          <button
            className="titlebar-btn"
            onClick={() => void window.rippie.windowMaximize()}
            aria-label="Maximize"
          >
            <Square size={10} strokeWidth={1.4} />
          </button>
          <button
            className="titlebar-btn close"
            onClick={() => void window.rippie.windowClose()}
            aria-label="Close"
          >
            <X size={13} strokeWidth={1.4} />
          </button>
        </div>
      )}
    </div>
  );
};
