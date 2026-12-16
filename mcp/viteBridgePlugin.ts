import type { Plugin, ViteDevServer } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import crypto from 'node:crypto';

interface PendingRequest {
  resolve: (value: { ok: boolean; result?: unknown; error?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function meaMcpBridgePlugin(): Plugin {
  const clients = new Set<ServerResponse>();
  const pending = new Map<string, PendingRequest>();

  return {
    name: 'mea-mcp-bridge',
    configureServer(server: ViteDevServer) {
      // Heartbeat keepalive for SSE clients
      const heartbeat = setInterval(() => {
        for (const res of clients) {
          try {
            res.write(': ping\n\n');
          } catch {
            clients.delete(res);
          }
        }
      }, 20000);

      server.httpServer?.on('close', () => {
        clearInterval(heartbeat);
        for (const [, p] of pending) {
          clearTimeout(p.timer);
          p.resolve({ ok: false, error: 'Server closed' });
        }
        pending.clear();
        clients.clear();
      });

      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';

        if (!url.startsWith('/api/mcp/')) {
          return next();
        }

        // 1. Status endpoint
        if (url === '/api/mcp/status' && req.method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            bridgeReady: true,
            connectedClients: clients.size,
          });
        }

        // 2. SSE stream for browser tabs
        if (url === '/api/mcp/events' && req.method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          });
          res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
          clients.add(res);

          req.on('close', () => {
            clients.delete(res);
          });
          return;
        }

        // 3. Browser returns execution result
        if (url === '/api/mcp/result' && req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            const id = String(body.id ?? '');
            const entry = pending.get(id);
            if (entry) {
              clearTimeout(entry.timer);
              pending.delete(id);
              entry.resolve({
                ok: Boolean(body.ok),
                result: body.result,
                error: body.error ? String(body.error) : undefined,
              });
            }
            return sendJson(res, 200, { ok: true });
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: String(err) });
          }
        }

        // 4. Local MCP server dispatches a tool command to the active browser tab
        if (url === '/api/mcp/command' && req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            const tool = String(body.tool ?? '');
            const args = (body.args ?? {}) as Record<string, unknown>;

            if (!tool) {
              return sendJson(res, 400, { ok: false, error: 'Missing "tool" name' });
            }

            if (clients.size === 0) {
              return sendJson(res, 503, {
                ok: false,
                error:
                  'No MEA Studio browser tab is connected. Open http://localhost:5180/ in your browser first.',
              });
            }

            const id = crypto.randomUUID();
            const targetClient = Array.from(clients)[clients.size - 1];

            const resultPromise = new Promise<{
              ok: boolean;
              result?: unknown;
              error?: string;
            }>((resolve) => {
              const timer = setTimeout(() => {
                pending.delete(id);
                resolve({
                  ok: false,
                  error: `Timed out waiting for MEA Studio tab to execute "${tool}"`,
                });
              }, 15000);
              pending.set(id, { resolve, timer });
            });

            const payload = JSON.stringify({ id, tool, args });
            targetClient.write(`event: command\ndata: ${payload}\n\n`);

            const outcome = await resultPromise;
            return sendJson(res, outcome.ok ? 200 : 500, outcome);
          } catch (err) {
            return sendJson(res, 500, { ok: false, error: String(err) });
          }
        }

        return next();
      });
    },
  };
}
