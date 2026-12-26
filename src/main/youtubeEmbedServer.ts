import http from 'node:http';

function buildEmbedBridgeHtml(videoId: string): string {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    html, body, #player {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #0a0b0d;
      overflow: hidden;
    }
    iframe {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
    }
  </style>
</head>
<body>
  <div id="player"></div>
  <script src="https://www.youtube.com/iframe_api"></script>
  <script>
    let player = null;
    let ready = false;
    let pollTimer = null;

    function emit(msg) {
      window.parent.postMessage({ source: 'rippie-yt', ...msg }, '*');
    }

    function sendState(overrideMuted) {
      if (!player || !ready) return;
      try {
        emit({
          type: 'state',
          currentTime: player.getCurrentTime() || 0,
          duration: player.getDuration() || 0,
          playerState: player.getPlayerState(),
          muted: typeof overrideMuted === 'boolean' ? overrideMuted : Boolean(player.isMuted()),
        });
      } catch {}
    }

    function startPolling() {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => sendState(), 200);
    }

    window.onYouTubeIframeAPIReady = function () {
      player = new YT.Player('player', {
        width: '100%',
        height: '100%',
        videoId: ${JSON.stringify(videoId)},
        playerVars: {
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          playsinline: 1,
          origin: location.origin,
        },
        events: {
          onReady: () => {
            ready = true;
            emit({
              type: 'ready',
              duration: player.getDuration() || 0,
              muted: Boolean(player.isMuted()),
            });
            startPolling();
          },
          onStateChange: () => sendState(),
          onError: (e) => {
            emit({ type: 'error', code: e.data });
          },
        },
      });
    };

    window.addEventListener('message', (ev) => {
      const data = ev.data;
      if (!data || data.target !== 'rippie-yt' || !player || !ready) return;
      try {
        if (data.cmd === 'play') {
          player.playVideo();
        } else if (data.cmd === 'pause') {
          player.pauseVideo();
        } else if (data.cmd === 'mute') {
          player.mute();
          sendState(true);
        } else if (data.cmd === 'unmute') {
          player.unMute();
          sendState(false);
        } else if (data.cmd === 'seek' && typeof data.sec === 'number') {
          player.seekTo(data.sec, true);
        }
      } catch {}
    });
  </script>
</body>
</html>`;
}

class YoutubeEmbedServer {
  private server: http.Server | null = null;
  private port = 0;

  private async ensureStarted(): Promise<number> {
    if (this.server && this.port > 0) return this.port;

    return new Promise<number>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const vid = u.searchParams.get('v') || '';
        if (u.pathname === '/player' && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(buildEmbedBridgeHtml(vid));
          return;
        }
        res.writeHead(404);
        res.end('Not found');
      });

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local YouTube embed bridge'));
          return;
        }
        this.server = server;
        this.port = addr.port;
        resolve(this.port);
      });
    });
  }

  public async getPlayerUrl(videoId: string): Promise<string | null> {
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
    const port = await this.ensureStarted();
    return `http://127.0.0.1:${port}/player?v=${encodeURIComponent(videoId)}`;
  }

  public close(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
    }
  }
}

export const youtubeEmbedServer = new YoutubeEmbedServer();
