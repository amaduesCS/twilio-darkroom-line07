import { loadDotEnv } from './config.mjs';
import { createApp } from './app.mjs';

loadDotEnv();

const app = createApp();

app
  .start()
  .then(({ port }) => {
    const modeLabel = app.hub.getMode() === 'live-llm' ? `LIVE LLM (${app.config.llmProvider}/${app.config.llmModel})` : 'ZERO-KEY STORY ENGINE';
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║   DARKROOM LINE 07 — 1999 Photo Lab Mystery Hotline (NPC)   ║');
    console.log('╚══════════════════════════════════════════════════════════════╝');
    console.log(`  HUD & Simulator : http://localhost:${port}`);
    console.log(`  Twilio TwiML    : POST http://localhost:${port}/twiml`);
    console.log(`  Relay WebSocket : ws://localhost:${port}/ws/conversation`);
    console.log(`  HUD Telemetry   : ws://localhost:${port}/ws/hud`);
    console.log(`  Engine Mode     : ${modeLabel}`);
    console.log(`  HMAC Validation : ${app.config.validateTwilioSignature ? 'ENABLED (X-Twilio-Signature)' : 'DISABLED (Local Dev)'}`);
    console.log('');
  })
  .catch((err) => {
    console.error('[Darkroom Line 07] Fatal startup error:', err);
    process.exit(1);
  });

async function shutdown(signal) {
  console.log(`\n[Darkroom Line 07] Received ${signal}, shutting down cleanly...`);
  try {
    await app.close();
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
