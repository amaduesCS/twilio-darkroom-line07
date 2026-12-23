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
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${config.port || 3007}`;
  return `${proto}://${host}${pathWithQuery}`;
}

/**
 * Resolve the wss:// (or ws:// on localhost) ConversationRelay WebSocket URL.
 */
export function resolveWebSocketUrl(req, config = {}) {
  if (config.publicUrl) {
    const wsBase = config.publicUrl
      .replace(/^https:\/\//i, 'wss://')
      .replace(/^http:\/\//i, 'ws://');
    return `${wsBase}/ws/conversation`;
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${config.port || 3007}`);
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const proto =
    forwardedProto && String(forwardedProto).split(',')[0].trim().toLowerCase() === 'https'
      ? 'wss'
      : isLocal
        ? 'ws'
        : 'wss';
  return `${proto}://${host}/ws/conversation`;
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
