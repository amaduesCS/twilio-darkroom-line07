import { EventEmitter } from 'node:events';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { getConfig } from './config.mjs';
import { CLUE_CATALOG, serializeSession, WELCOME_GREETING } from './npc-engine.mjs';
import {
  buildConversationRelayTwiML,
  resolveRequestUrl,
  resolveWebSocketUrl,
  validateTwilioSignature,
} from './twiml.mjs';
import { DarkroomHub, handleConversationConnection } from './relay.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function readBody(req, limitBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseFormEncoded(raw) {
  const params = {};
  const sp = new URLSearchParams(raw);
  for (const [k, v] of sp.entries()) {
    params[k] = v;
  }
  return params;
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function stripRoutePrefix(rawPathname, config) {
  const prefixes = [];
  if (config.basePath) prefixes.push(config.basePath);
  if (!prefixes.includes('/darkroom')) prefixes.push('/darkroom');
  for (const prefix of prefixes) {
    if (rawPathname === prefix) return '/';
    if (rawPathname.startsWith(`${prefix}/`)) {
      return rawPathname.slice(prefix.length) || '/';
    }
  }
  return rawPathname;
}

function serveStaticFile(req, reqPath, res, config) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const normalized = path.normalize(safePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, normalized);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  if (safePath === '/index.html' && req.headers['x-darkroom-proxy'] === 'mcp') {
    let html = fs.readFileSync(fullPath, 'utf8');
    html = html
      .replace(/href="\.?\/styles\.css"/, 'href="/mcp?app=darkroom&amp;p=/styles.css"')
      .replace(/src="\.?\/app\.js"/, 'src="/mcp?app=darkroom&amp;p=/app.js"');
    if (config.publicWsHost) {
      const wsMeta = `<meta name="darkroom-ws-base" content="wss://${config.publicWsHost}" />`;
      html = html.replace('</head>', `  ${wsMeta}\n</head>`);
    }
    const payload = Buffer.from(html, 'utf8');
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(payload);
    return;
  }

  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=60',
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(fullPath).pipe(res);
}

export function createApp(overrides = {}) {
  const config = getConfig(overrides);
  const startedAt = Date.now();
  const hub = new DarkroomHub(config);

  // Lightweight virtual WebSocket bridge for HTTP-only reverse proxies (e.g. ourano.us/mcp?app=darkroom)
  let httpSimSocket = null;
  function getOrCreateHttpSimSocket(forceFresh = false) {
    if (forceFresh && httpSimSocket) {
      httpSimSocket.close();
      httpSimSocket = null;
    }
    if (httpSimSocket && httpSimSocket.readyState === 1) return httpSimSocket;
    const sock = new EventEmitter();
    sock.readyState = 1;
    sock.outboundFrames = [];
    sock.send = (raw) => {
      try {
        sock.outboundFrames.push(JSON.parse(raw));
        if (sock.outboundFrames.length > 120) sock.outboundFrames.shift();
      } catch {
        // ignore parse errors
      }
    };
    sock.close = () => {
      if (sock.readyState !== 1) return;
      sock.readyState = 3;
      sock.emit('close');
    };
    handleConversationConnection(sock, hub, config);
    httpSimSocket = sock;
    return sock;
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const method = (req.method || 'GET').toUpperCase();
    if (urlObj.pathname === '/darkroom' && (method === 'GET' || method === 'HEAD')) {
      res.writeHead(301, { Location: '/darkroom/' });
      res.end();
      return;
    }
    const pathname = stripRoutePrefix(urlObj.pathname, config);

    try {
      if (pathname === '/health' && method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          service: 'twilio-darkroom-line07',
          npc: 'Marcus Lin (Starlight Photo Lab)',
          mode: hub.getMode(),
          twilioSignatureProtected: config.validateTwilioSignature,
          activeCalls: hub.sessions.size,
          uptimeMs: Date.now() - startedAt,
        });
        return;
      }

      if (pathname === '/twiml' && (method === 'POST' || method === 'GET')) {
        let params = {};
        if (method === 'POST') {
          const rawBody = await readBody(req);
          const contentType = String(req.headers['content-type'] || '').toLowerCase();
          if (contentType.includes('application/x-www-form-urlencoded')) {
            params = parseFormEncoded(rawBody);
          } else if (contentType.includes('application/json') && rawBody.trim()) {
            try {
              params = JSON.parse(rawBody);
            } catch {
              params = {};
            }
          }
        }

        if (config.validateTwilioSignature) {
          const signature = req.headers['x-twilio-signature'];
          const fullUrl = resolveRequestUrl(req, config);
          const valid = validateTwilioSignature({
            authToken: config.twilioAuthToken,
            signature,
            url: fullUrl,
            params: method === 'POST' ? params : {},
          });
          if (!valid) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Forbidden: Invalid X-Twilio-Signature');
            return;
          }
        }

        const wsUrl = resolveWebSocketUrl(req, config);
        const xml = buildConversationRelayTwiML({
          wsUrl,
          welcomeGreeting: WELCOME_GREETING,
          ttsProvider: config.ttsProvider,
          voice: config.voice,
          language: config.language,
          interruptible: true,
          dtmfDetection: true,
          customParameters: {
            story: 'darkroom-line-07',
            npc: 'Marcus Lin',
          },
        });

        res.writeHead(200, {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(xml);
        return;
      }

      if (pathname === '/api/state' && method === 'GET') {
        sendJson(res, 200, hub.getHudSnapshot());
        return;
      }

      if (pathname === '/api/sim/frame' && method === 'POST') {
        const rawBody = await readBody(req).catch(() => '{}');
        let frame = {};
        try {
          frame = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { ok: false, error: 'Invalid JSON frame' });
          return;
        }
        if (frame.type === 'disconnect') {
          if (httpSimSocket) {
            httpSimSocket.close();
            httpSimSocket = null;
          }
          sendJson(res, 200, hub.getHudSnapshot());
          return;
        }
        const forceFresh = frame.type === 'setup' && Boolean(frame.forceFresh);
        const sock = getOrCreateHttpSimSocket(forceFresh);
        sock.emit('message', Buffer.from(JSON.stringify(frame), 'utf8'));
        sendJson(res, 200, hub.getHudSnapshot());
        return;
      }

      if (pathname === '/api/sessions' && method === 'GET') {
        sendJson(res, 200, {
          mode: hub.getMode(),
          activeCallSid: hub.activeCallSid,
          clueCatalog: CLUE_CATALOG,
          sessions: hub.listSessions(),
        });
        return;
      }

      if (pathname.startsWith('/api/session/')) {
        const rest = pathname.slice('/api/session/'.length);
        if (rest.endsWith('/reset') && method === 'POST') {
          const callSid = decodeURIComponent(rest.slice(0, -'/reset'.length));
          const fresh = hub.resetSession(callSid);
          sendJson(res, 200, { ok: true, state: serializeSession(fresh) });
          return;
        }
        if (method === 'GET' && rest && !rest.includes('/')) {
          const callSid = decodeURIComponent(rest);
          const session = hub.sessions.get(callSid);
          if (!session) {
            sendJson(res, 404, { error: 'Session not found' });
            return;
          }
          sendJson(res, 200, { ok: true, state: serializeSession(session) });
          return;
        }
      }

      if (method === 'GET' || method === 'HEAD') {
        serveStaticFile(req, pathname, res, config);
        return;
      }

      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err?.message || 'Internal Server Error' }));
    }
  });

  const conversationWss = new WebSocketServer({ noServer: true });
  const hudWss = new WebSocketServer({ noServer: true });

  conversationWss.on('connection', (ws) => {
    handleConversationConnection(ws, hub, config);
  });

  hudWss.on('connection', (ws) => {
    hub.registerHudClient(ws);
  });

  server.on('upgrade', (req, socket, head) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const wsPathname = stripRoutePrefix(urlObj.pathname, config);
    if (wsPathname === '/ws/conversation') {
      conversationWss.handleUpgrade(req, socket, head, (ws) => {
        conversationWss.emit('connection', ws, req);
      });
      return;
    }
    if (wsPathname === '/ws/hud') {
      hudWss.handleUpgrade(req, socket, head, (ws) => {
        hudWss.emit('connection', ws, req);
      });
      return;
    }
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
  });

  async function start(listenPort = config.port, listenHost = config.host) {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(listenPort, listenHost, () => {
        server.off('error', reject);
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : listenPort;
        resolve({ port, host: listenHost });
      });
    });
  }

  async function close() {
    for (const client of conversationWss.clients) {
      client.terminate();
    }
    for (const client of hudWss.clients) {
      client.terminate();
    }
    await new Promise((resolve) => conversationWss.close(() => resolve()));
    await new Promise((resolve) => hudWss.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    hub,
    config,
    conversationWss,
    hudWss,
    start,
    close,
  };
}
