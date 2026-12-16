import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DEFAULT_PORT = Number(process.env.MEA_STUDIO_PORT || 5180);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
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

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function startEmbeddedServer() {
  const sseClients = new Set();
  const pending = new Map();

  const server = http.createServer(async (req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];

    // Local MCP bridge endpoints
    if (reqUrl === '/api/mcp/status' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        bridgeReady: true,
        runtime: 'electron',
        connectedClients: sseClients.size,
      });
    }

    if (reqUrl === '/api/mcp/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (reqUrl === '/api/mcp/result' && req.method === 'POST') {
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

    if (reqUrl === '/api/mcp/command' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const tool = String(body.tool ?? '');
        const args = body.args ?? {};
        if (!tool) return sendJson(res, 400, { ok: false, error: 'Missing "tool"' });
        if (sseClients.size === 0) {
          return sendJson(res, 503, {
            ok: false,
            error: 'MEA Studio window is not connected yet.',
          });
        }

        const id = crypto.randomUUID();
        const client = Array.from(sseClients)[sseClients.size - 1];
        const resultPromise = new Promise((resolve) => {
          const timer = setTimeout(() => {
            pending.delete(id);
            resolve({ ok: false, error: `Timeout waiting for "${tool}"` });
          }, 15000);
          pending.set(id, { resolve, timer });
        });

        client.write(`event: command\ndata: ${JSON.stringify({ id, tool, args })}\n\n`);
        const outcome = await resultPromise;
        return sendJson(res, outcome.ok ? 200 : 500, outcome);
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: String(err) });
      }
    }

    // Serve built dist/ static files
    const relPath = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '');
    let filePath = path.join(DIST_DIR, relPath);
    if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
  });

  const heartbeat = setInterval(() => {
    for (const c of sseClients) {
      try {
        c.write(': ping\n\n');
      } catch {
        sseClients.delete(c);
      }
    }
  }, 20000);

  server.on('close', () => clearInterval(heartbeat));

  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, port: addr.port });
        });
      } else {
        reject(err);
      }
    });
    server.listen(DEFAULT_PORT, '127.0.0.1', () => {
      resolve({ server, port: DEFAULT_PORT });
    });
  });
}

let mainWindow = null;
let embeddedServer = null;
let activeUpdateAbort = null;

function getUpdateTempDir() {
  return path.join(app.getPath('temp'), 'mea-studio-updates');
}

function cleanupOldUpdateFiles() {
  try {
    const dir = getUpdateTempDir();
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      try {
        fs.unlinkSync(path.join(dir, name));
      } catch {
        // Ignore if installer is still running
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function createWindow() {
  let targetUrl = process.env.MEA_DEV_URL;

  if (!targetUrl) {
    const started = await startEmbeddedServer();
    embeddedServer = started.server;
    targetUrl = `http://127.0.0.1:${started.port}/`;
  }

  const isMac = process.platform === 'darwin';
  const appIconPath = path.join(ROOT_DIR, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'MEA Studio — Physics-Assisted 3D Animation',
    icon: fs.existsSync(appIconPath) ? appIconPath : undefined,
    backgroundColor: '#111318',
    frame: isMac ? true : false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  await mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  cleanupOldUpdateFiles();

  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });
  ipcMain.handle('window:isMaximized', () => {
    return mainWindow ? mainWindow.isMaximized() : false;
  });

  ipcMain.handle('update:cancel', () => {
    if (activeUpdateAbort) {
      activeUpdateAbort.abort();
      activeUpdateAbort = null;
      return true;
    }
    return false;
  });

  ipcMain.handle('update:downloadAndInstall', async (_event, payload) => {
    const url = String(payload?.url ?? '');
    const rawName = String(payload?.filename ?? 'MEA.Studio.Update.exe');
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');

    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error('Invalid update download URL');
    }

    if (activeUpdateAbort) {
      activeUpdateAbort.abort();
    }
    const controller = new AbortController();
    activeUpdateAbort = controller;

    const sendProgress = (data) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:progress', data);
      }
    };

    const updateDir = getUpdateTempDir();
    fs.mkdirSync(updateDir, { recursive: true });
    const destPath = path.join(updateDir, safeName);

    try {
      sendProgress({ status: 'downloading', percent: 0, receivedBytes: 0, totalBytes: 0 });
      const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} while downloading update`);
      }

      const totalBytes = Number(res.headers.get('content-length') || 0);
      let receivedBytes = 0;
      let lastSentAt = 0;

      const fileStream = fs.createWriteStream(destPath);
      const reader = res.body.getReader();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          receivedBytes += value.byteLength;
          fileStream.write(Buffer.from(value));

          const now = Date.now();
          if (now - lastSentAt >= 120 || (totalBytes > 0 && receivedBytes >= totalBytes)) {
            lastSentAt = now;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 0;
            sendProgress({ status: 'downloading', percent, receivedBytes, totalBytes });
          }
        }
      } finally {
        await new Promise((resolve, reject) => {
          fileStream.end((err) => (err ? reject(err) : resolve()));
        });
      }

      activeUpdateAbort = null;
      sendProgress({ status: 'launching', percent: 100, receivedBytes, totalBytes });

      // Launch downloaded installer/executable, schedule temp file cleanup after exit, and quit current app
      if (process.platform === 'win32') {
        const escaped = destPath.replace(/'/g, "''");
        const psCmd = `Start-Process -FilePath '${escaped}' -Wait; Remove-Item -LiteralPath '${escaped}' -Force -ErrorAction SilentlyContinue`;
        const child = spawn(
          'powershell.exe',
          ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psCmd],
          { detached: true, stdio: 'ignore' }
        );
        child.unref();
      } else {
        await shell.openPath(destPath);
      }

      setTimeout(() => {
        if (embeddedServer) {
          embeddedServer.close();
          embeddedServer = null;
        }
        app.quit();
      }, 450);

      return { ok: true, filePath: destPath };
    } catch (err) {
      activeUpdateAbort = null;
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      } catch {
        // ignore cleanup error
      }
      const isAbort = err && err.name === 'AbortError';
      sendProgress({
        status: isAbort ? 'cancelled' : 'error',
        percent: 0,
        receivedBytes: 0,
        totalBytes: 0,
        error: isAbort ? 'Cancelled' : String(err?.message || err),
      });
      return { ok: false, cancelled: isAbort, error: String(err?.message || err) };
    }
  });

  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (embeddedServer) {
    embeddedServer.close();
    embeddedServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
