import crypto from 'node:crypto';

export function xmlEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Compute Twilio X-Twilio-Signature (HMAC-SHA1 base64 over URL + sorted POST params).
 * Spec: https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export function computeTwilioSignature({ authToken, url, params = {} }) {
  let payload = String(url || '');
  if (params && typeof params === 'object') {
    const keys = Object.keys(params).sort();
    for (const key of keys) {
      payload += key + String(params[key] ?? '');
    }
  }
  return crypto.createHmac('sha1', String(authToken)).update(payload, 'utf8').digest('base64');
}

/**
 * Constant-time validation of Twilio's X-Twilio-Signature header.
 */
export function validateTwilioSignature({ authToken, signature, url, params = {} }) {
  if (!authToken || !signature || !url) return false;
  const expected = computeTwilioSignature({ authToken, url, params });
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signature), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Resolve an optional reverse-proxy mount prefix (e.g. "/darkroom").
 */
export function resolveBasePath(req, config = {}) {
  const hdr =
    typeof req.headers['x-forwarded-prefix'] === 'string'
      ? req.headers['x-forwarded-prefix'].split(',')[0].trim()
      : '';
  const raw = hdr || config.basePath || '';
  if (!raw || raw === '/') return '';
  const cleaned = '/' + raw.replace(/^\/+|\/+$/g, '');
  return /^\/[a-zA-Z0-9/_-]+$/.test(cleaned) ? cleaned : '';
}

/**
 * Resolve the external HTTP(S) request URL for signature validation.
 */
export function resolveRequestUrl(req, config = {}) {
  const pathWithQuery = req.url || '/twiml';
  if (config.publicUrl) {
    return `${config.publicUrl}${pathWithQuery.startsWith('/') ? '' : '/'}${pathWithQuery}`;
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = forwardedProto
    ? String(forwardedProto).split(',')[0].trim()
    : req.socket?.encrypted
      ? 'https'
      : 'http';
  const host = String(
    req.headers['x-forwarded-host']
      ? String(req.headers['x-forwarded-host']).split(',')[0].trim()
      : req.headers.host || `localhost:${config.port || 3007}`
  );
  if (req.headers['x-darkroom-proxy'] === 'mcp') {
    return `${proto}://${host}/mcp?app=darkroom&p=${encodeURIComponent(pathWithQuery)}`;
  }
  const basePath = resolveBasePath(req, config);
  const fullPath =
    basePath && !pathWithQuery.startsWith(basePath) ? `${basePath}${pathWithQuery}` : pathWithQuery;
  return `${proto}://${host}${fullPath}`;
}

/**
 * Resolve the wss:// (or ws:// on localhost) ConversationRelay WebSocket URL.
 */
export function resolveWebSocketUrl(req, config = {}) {
  const isMcpProxy = req.headers['x-darkroom-proxy'] === 'mcp';
  if (isMcpProxy && config.publicWsHost) {
    return `wss://${config.publicWsHost}/ws/conversation`;
  }
  if (config.publicUrl) {
    const wsBase = config.publicUrl
      .replace(/^https:\/\//i, 'wss://')
      .replace(/^http:\/\//i, 'ws://');
    return `${wsBase}/ws/conversation`;
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const host = String(
    req.headers['x-forwarded-host']
      ? String(req.headers['x-forwarded-host']).split(',')[0].trim()
      : req.headers.host || `localhost:${config.port || 3007}`
  );
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const proto =
    forwardedProto && String(forwardedProto).split(',')[0].trim().toLowerCase() === 'https'
      ? 'wss'
      : isLocal
        ? 'ws'
        : 'wss';
  const basePath = resolveBasePath(req, config);
  return `${proto}://${host}${basePath}/ws/conversation`;
}

/**
 * Build valid Twilio ConversationRelay TwiML XML.
 */
export function buildConversationRelayTwiML({
  wsUrl,
  welcomeGreeting,
  ttsProvider = 'ElevenLabs',
  voice = 'UgBBYS2sOqTuMpoF3BR0',
  language = 'en-US',
  interruptible = true,
  dtmfDetection = true,
  customParameters = {},
}) {
  const attrs = [
    `url="${xmlEscape(wsUrl)}"`,
    `welcomeGreeting="${xmlEscape(welcomeGreeting)}"`,
    `interruptible="${interruptible ? 'true' : 'false'}"`,
    `ttsProvider="${xmlEscape(ttsProvider)}"`,
    voice ? `voice="${xmlEscape(voice)}"` : null,
    language ? `language="${xmlEscape(language)}"` : null,
    `dtmfDetection="${dtmfDetection ? 'true' : 'false'}"`,
  ].filter(Boolean);

  const paramEntries = Object.entries(customParameters || {});
  if (paramEntries.length === 0) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Response>',
      '  <Connect>',
      `    <ConversationRelay ${attrs.join(' ')} />`,
      '  </Connect>',
      '</Response>',
    ].join('\n');
  }

  const paramLines = paramEntries.map(
    ([name, value]) => `      <Parameter name="${xmlEscape(name)}" value="${xmlEscape(value)}" />`
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    '  <Connect>',
    `    <ConversationRelay ${attrs.join(' ')}>`,
    ...paramLines,
    '    </ConversationRelay>',
    '  </Connect>',
    '</Response>',
  ].join('\n');
}
