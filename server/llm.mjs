/**
 * Flexible OpenAI-compatible streaming LLM client (OpenAI / OpenRouter / Custom Base URL).
 * Gracefully falls back to null when no key/URL is configured or if an upstream request fails,
 * allowing Darkroom Line 07 to run 100% offline in Zero-Key Interactive Story Engine Mode.
 */

export function isLiveLlmEnabled(config) {
  return Boolean(config && config.llmProvider && config.llmProvider !== 'story-engine' && config.llmBaseUrl);
}

export function buildNpcSystemPrompt(session, actionOutcome) {
  const clues = session.cluesFound;
  const remaining = [];
  if (!clues.receipt_code) remaining.push('Safe Dial Code (0319 on develop-order ticket under enlarger bench)');
  if (!clues.darkroom_negative) remaining.push('Forged Policy Ledger #0419 (35mm negatives at red-light fixer sink)');
  if (!clues.safe_unlocked) remaining.push('Bad Sector 0714 Drive (locked inside darkroom wall safe, combo 0319)');

  return [
    'You are Marcus Lin, a terrified 1999 photo-studio retoucher locked inside the pitch-red back darkroom of Starlight Photo Lab during a midnight thunderstorm.',
    'Someone with a crowbar is prying open the alley metal roller shutter outside. The caller is the midnight computer-shop technician on the landline helping you.',
    'STRICT VOICE-FIRST RULES:',
    '- Respond ONLY in natural spoken English (1 to 3 tense whispered sentences, max ~45 words).',
    '- NEVER use markdown, asterisks, bullet lists, or [bracketed stage directions].',
    '- Sound breathless, urgent, grounded, and reactive—like a real thriller voice call.',
    '',
    'CURRENT LIVE DARKROOM STATE:',
    `- Shutter Integrity: ${session.shutterIntegrity}%`,
    `- Tension Level: ${session.tensionLevel}/100 (${session.npcEmotion})`,
    `- Deadbolt Locked: ${session.deadboltLocked ? 'YES' : 'NO'}`,
    `- Stealth Silence Active: ${session.stealthActive ? 'YES' : 'NO'}`,
    `- Marcus Location: ${session.marcusLocation}`,
    `- Intruder Location: ${session.intruderLocation}`,
    `- Clues Remaining: ${remaining.length ? remaining.join('; ') : 'ALL 3 CLUES SECURED — tell caller to press 9 to patch Precinct 07 Dispatch!'}`,
    actionOutcome.wasInterrupted
      ? `- BARGE-IN ALERT: The caller just interrupted you mid-sentence right after you said: "${actionOutcome.utteranceUntilInterrupt || 'checking the bench'}". Immediately acknowledge stopping and pivot to what they asked!`
      : '',
    `- REQUIRED CANONICAL OUTCOME TO CONVEY IN CHARACTER: ${actionOutcome.canonBeat}`,
    actionOutcome.ending ? `- FINAL ENDING REACHED: ${actionOutcome.ending}. Deliver the dramatic closing lines.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Streams spoken tokens from an OpenAI-compatible SSE endpoint.
 * Yields string chunks. Honors AbortSignal for zero-leak mid-sentence barge-in.
 */
export async function* streamLlmResponse({ config, session, callerText, actionOutcome, signal }) {
  if (!isLiveLlmEnabled(config)) {
    return;
  }

  const endpoint = `${config.llmBaseUrl}/chat/completions`;
  const headers = {
    'Content-Type': 'application/json',
  };
  if (config.llmApiKey) {
    headers.Authorization = `Bearer ${config.llmApiKey}`;
  }
  if (config.llmProvider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/darkroom-line07';
    headers['X-Title'] = 'Darkroom Line 07';
  }

  const recentHistory = session.transcript
    .filter((entry) => entry.role === 'npc' || entry.role === 'caller')
    .slice(-6)
    .map((entry) => ({
      role: entry.role === 'npc' ? 'assistant' : 'user',
      content: entry.text,
    }));

  const body = {
    model: config.llmModel || 'gpt-4o-mini',
    temperature: 0.75,
    max_tokens: 120,
    stream: true,
    messages: [
      { role: 'system', content: buildNpcSystemPrompt(session, actionOutcome) },
      ...recentHistory,
      { role: 'user', content: callerText },
    ],
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`LLM HTTP ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (signal?.aborted) return;
      const { value, done } = await reader.read();
      if (done) break;
      if (signal?.aborted) return;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') return;
        try {
          const parsed = JSON.parse(data);
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) {
            yield token;
          }
        } catch {
          // Ignore malformed SSE heartbeats
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
