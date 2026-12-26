import { protocol } from 'electron';
import crypto from 'node:crypto';

const CHUNK_SIZE = 512 * 1024; // 512 KB chunks (within YouTube googlevideo per-range limit)

interface MediaEntry {
  url: string;
  totalSize: number;
  contentType: string;
}

const entries = new Map<string, MediaEntry>();

export function registerMediaProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'rippie-media',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
      },
    },
  ]);
}

export async function registerPreviewStream(
  url: string,
  contentType = 'video/mp4'
): Promise<string | null> {
  // Probe total byte length with a 1-byte Range request (guaranteed within chunk limit)
  let totalSize = 0;
  try {
    const clenParam = url.match(/[?&]clen=(\d+)/);
    if (clenParam) {
      totalSize = Number(clenParam[1]);
    }
    const probe = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      signal: AbortSignal.timeout(10000),
    });
    if (!probe.ok) {
      probe.body?.cancel().catch(() => {});
      return null;
    }
    const cr = probe.headers.get('content-range') || '';
    const m = cr.match(/\/(\d+)$/);
    if (m) totalSize = Number(m[1]);
    const ct = probe.headers.get('content-type');
    if (ct && !ct.startsWith('text/')) {
      contentType = ct.split(';')[0].trim();
    }
    probe.body?.cancel().catch(() => {});
  } catch {
    return null;
  }

  if (!totalSize || !Number.isFinite(totalSize)) {
    return null;
  }

  if (entries.size >= 8) {
    const oldest = entries.keys().next().value;
    if (oldest) entries.delete(oldest);
  }

  const token = crypto.randomBytes(12).toString('hex');
  entries.set(token, { url, totalSize, contentType });
  return `rippie-media://stream/${token}`;
}

export function mountMediaProtocolHandler(): void {
  protocol.handle('rippie-media', async (request) => {
    const u = new URL(request.url);
    const token = u.pathname.replace(/^\/+/, '');
    const entry = entries.get(token);

    if (!entry) {
      return new Response('Not Found', { status: 404 });
    }

    const rangeHeader = request.headers.get('range') || '';
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/i);
    const start = match ? Number(match[1]) : 0;
    const end =
      match && match[2]
        ? Math.min(Number(match[2]), entry.totalSize - 1)
        : entry.totalSize - 1;

    if (start >= entry.totalSize || start > end || !Number.isFinite(start)) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${entry.totalSize}` },
      });
    }

    const contentLength = end - start + 1;
    const headers: Record<string, string> = {
      'Content-Type': entry.contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(contentLength),
      'Cache-Control': 'no-store',
    };
    if (rangeHeader) {
      headers['Content-Range'] = `bytes ${start}-${end}/${entry.totalSize}`;
    }

    if (request.method === 'HEAD') {
      return new Response(null, { status: rangeHeader ? 206 : 200, headers });
    }

    let pos = start;
    let activeAbort: AbortController | null = null;
    let cancelled = false;

    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (cancelled || pos > end) {
          try {
            controller.close();
          } catch {
            // already closed
          }
          return;
        }

        const chunkEnd = Math.min(pos + CHUNK_SIZE - 1, end);
        const abort = new AbortController();
        activeAbort = abort;

        try {
          const res = await fetch(entry.url, {
            headers: { Range: `bytes=${pos}-${chunkEnd}` },
            signal: abort.signal,
          });
          if (!res.ok) {
            controller.error(new Error(`Upstream HTTP ${res.status}`));
            return;
          }
          const buf = new Uint8Array(await res.arrayBuffer());
          if (cancelled) return;
          pos += buf.byteLength;
          controller.enqueue(buf);
          if (pos > end || buf.byteLength === 0) {
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        } catch (err) {
          if (!cancelled) {
            controller.error(err);
          }
        } finally {
          if (activeAbort === abort) {
            activeAbort = null;
          }
        }
      },
      cancel() {
        cancelled = true;
        if (activeAbort) {
          activeAbort.abort();
          activeAbort = null;
        }
      },
    });

    return new Response(body, {
      status: rangeHeader ? 206 : 200,
      headers,
    });
  });
}
