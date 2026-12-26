import crypto from 'node:crypto';
import http from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

interface RegisteredStream {
  url: string;
  headers: Record<string, string>;
  contentType: string;
}

class LocalPreviewProxy {
  private server: http.Server | null = null;
  private port = 0;
  private readonly streams = new Map<string, RegisteredStream>();

  private async ensureStarted(): Promise<number> {
    if (this.server && this.port > 0) return this.port;

    return new Promise<number>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local preview proxy'));
          return;
        }
        this.server = server;
        this.port = addr.port;
        resolve(this.port);
      });
    });
  }

  public async register(
    url: string,
    headers: Record<string, string> | undefined,
    contentType: string
  ): Promise<string> {
    const port = await this.ensureStarted();
    const token = crypto.randomBytes(12).toString('hex');

    // Keep map tiny (latest 10 streams)
    if (this.streams.size >= 10) {
      const oldest = this.streams.keys().next().value;
      if (oldest) this.streams.delete(oldest);
    }

    const cleanHeaders: Record<string, string> = {};
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        if (typeof v === 'string' && v.trim()) {
          cleanHeaders[k] = v;
        }
      }
    }
    if (!cleanHeaders['Referer'] && !cleanHeaders['referer']) {
      cleanHeaders['Referer'] = 'https://www.youtube.com/';
    }

    this.streams.set(token, { url, headers: cleanHeaders, contentType });
    return `http://127.0.0.1:${port}/stream/${token}`;
  }

  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const match = (req.url || '').match(/^\/stream\/([a-f0-9]+)/);
    const entry = match ? this.streams.get(match[1]) : undefined;
    if (!entry) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const controller = new AbortController();
    res.on('close', () => controller.abort());

    const outboundHeaders: Record<string, string> = {
      ...entry.headers,
    };
    if (req.headers.range) {
      outboundHeaders['Range'] = req.headers.range;
    }

    try {
      const upstream = await fetch(entry.url, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: outboundHeaders,
        redirect: 'follow',
        signal: controller.signal,
      });

      const responseHeaders: Record<string, string> = {
        'Content-Type': upstream.headers.get('content-type') || entry.contentType,
        'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      };
      const len = upstream.headers.get('content-length');
      if (len) responseHeaders['Content-Length'] = len;
      const range = upstream.headers.get('content-range');
      if (range) responseHeaders['Content-Range'] = range;

      res.writeHead(upstream.status, responseHeaders);

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as WebReadableStream);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.writeHead(502);
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  public close(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
    }
    this.streams.clear();
  }
}

export const previewProxy = new LocalPreviewProxy();
