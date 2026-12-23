import fs from 'node:fs';
import path from 'node:path';

/**
 * Lightweight zero-dependency .env loader (does not overwrite existing process.env).
 */
export function loadDotEnv(cwd = process.cwd()) {
  const envPath = path.join(cwd, '.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getConfig(overrides = {}) {
  const env = process.env;
  const openAiKey = overrides.openaiApiKey ?? env.OPENAI_API_KEY ?? '';
  const openRouterKey = overrides.openrouterApiKey ?? env.OPENROUTER_API_KEY ?? '';
  const customBaseUrl = overrides.llmBaseUrl ?? env.LLM_BASE_URL ?? '';

  let llmProvider = 'story-engine';
  let llmApiKey = '';
  let llmBaseUrl = '';
  let llmModel = overrides.llmModel ?? env.LLM_MODEL ?? 'gpt-4o-mini';

  if (openAiKey) {
    llmProvider = 'openai';
    llmApiKey = openAiKey;
    llmBaseUrl = customBaseUrl || 'https://api.openai.com/v1';
  } else if (openRouterKey) {
    llmProvider = 'openrouter';
    llmApiKey = openRouterKey;
    llmBaseUrl = customBaseUrl || 'https://openrouter.ai/api/v1';
    if (!overrides.llmModel && !env.LLM_MODEL) {
      llmModel = 'openai/gpt-4o-mini';
    }
  } else if (customBaseUrl) {
    llmProvider = 'custom';
    llmApiKey = overrides.llmApiKey ?? env.LLM_API_KEY ?? '';
    llmBaseUrl = customBaseUrl;
  }

  const twilioAuthToken = overrides.twilioAuthToken ?? env.TWILIO_AUTH_TOKEN ?? '';
  const validateFlag = overrides.validateSignature ?? env.TWILIO_VALIDATE_SIGNATURE;
  const validateTwilioSignature =
    validateFlag === undefined ? Boolean(twilioAuthToken) : String(validateFlag).toLowerCase() !== 'false';

  const parsedPort = overrides.port !== undefined ? Number(overrides.port) : Number(env.PORT ?? 3007);
  const parsedChunkMs =
    overrides.streamChunkMs !== undefined ? Number(overrides.streamChunkMs) : Number(env.STREAM_CHUNK_MS ?? 28);

  return {
    port: Number.isFinite(parsedPort) ? parsedPort : 3007,
    host: overrides.host ?? env.HOST ?? '0.0.0.0',
    publicUrl: (overrides.publicUrl ?? env.PUBLIC_URL ?? '').replace(/\/+$/, ''),
    basePath: (overrides.basePath ?? env.PUBLIC_BASE_PATH ?? '').replace(/\/+$/, ''),
    publicWsHost: (overrides.publicWsHost ?? env.PUBLIC_WS_HOST ?? '')
      .replace(/^(https?|wss?):\/\//i, '')
      .replace(/\/+$/, ''),
    twilioAuthToken,
    validateTwilioSignature: Boolean(twilioAuthToken) && validateTwilioSignature,
    ttsProvider: overrides.ttsProvider ?? env.TWILIO_TTS_PROVIDER ?? 'ElevenLabs',
    voice: overrides.voice ?? env.TWILIO_VOICE ?? 'UgBBYS2sOqTuMpoF3BR0',
    language: overrides.language ?? env.TWILIO_LANGUAGE ?? 'en-US',
    llmProvider,
    llmApiKey,
    llmBaseUrl: llmBaseUrl.replace(/\/+$/, ''),
    llmModel,
    streamChunkMs: Number.isFinite(parsedChunkMs) && parsedChunkMs >= 0 ? parsedChunkMs : 28,
  };
}
