import WebSocket from 'ws';
import {
  appendTranscript,
  CLUE_CATALOG,
  createCallSession,
  processDtmfDigit,
  processVoicePrompt,
  recordInterrupt,
  serializeSession,
} from './npc-engine.mjs';
import { isLiveLlmEnabled, streamLlmResponse } from './llm.mjs';

/**
 * Split spoken text into natural streaming word-group chunks for low-latency TTS streaming.
 */
export function chunkSpeechTokens(text, wordsPerChunk = 2) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const chunks = [];
  for (let i = 0; i < words.length; i += wordsPerChunk) {
    const slice = words.slice(i, i + wordsPerChunk).join(' ');
    chunks.push(i + wordsPerChunk < words.length ? `${slice} ` : slice);
  }
  return chunks;
}

function abortableDelay(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve(!signal?.aborted);
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Manages live call sessions and broadcasts synchronized Darkroom HUD updates.
 */
export class DarkroomHub {
  constructor(config) {
    this.config = config;
    this.sessions = new Map();
    this.hudClients = new Set();
    this.activeCallSid = null;
    this.isNpcSpeaking = false;
    this.eventSeq = 0;
    this.recentEvents = [];
    this.wireLog = [];
  }

  recordWire(direction, text) {
    this.wireLog.push({
      id: ++this.eventSeq,
      direction,
      text,
      timestamp: new Date().toISOString(),
    });
    if (this.wireLog.length > 50) {
      this.wireLog.shift();
    }
  }

  getHudSnapshot() {
    const active = this.getActiveSession();
    return {
      ok: true,
      mode: this.getMode(),
      clueCatalog: CLUE_CATALOG,
      activeCallSid: active?.callSid || null,
      npcSpeaking: this.isNpcSpeaking,
      eventSeq: this.eventSeq,
      recentEvents: this.recentEvents.slice(-20),
      wireLog: this.wireLog.slice(-40),
      state: active ? serializeSession(active) : null,
      sessionsCount: this.sessions.size,
    };
  }

  getMode() {
    return isLiveLlmEnabled(this.config) ? 'live-llm' : 'story-engine';
  }

  getOrCreateSession({ callSid, from, to }) {
    if (callSid && this.sessions.has(callSid)) {
      const existing = this.sessions.get(callSid);
      this.activeCallSid = existing.callSid;
      return existing;
    }
    const session = createCallSession({
      callSid,
      from,
      to,
      mode: this.getMode(),
    });
    this.sessions.set(session.callSid, session);
    this.activeCallSid = session.callSid;
    return session;
  }

  resetSession(callSid) {
    const old = callSid ? this.sessions.get(callSid) : null;
    const fresh = createCallSession({
      callSid: callSid || undefined,
      from: old?.from,
      to: old?.to,
      mode: this.getMode(),
    });
    this.sessions.set(fresh.callSid, fresh);
    this.activeCallSid = fresh.callSid;
    this.broadcastHud({
      type: 'session_reset',
      callSid: fresh.callSid,
      state: serializeSession(fresh),
    });
    return fresh;
  }

  getActiveSession() {
    if (this.activeCallSid && this.sessions.has(this.activeCallSid)) {
      return this.sessions.get(this.activeCallSid);
    }
    const all = Array.from(this.sessions.values());
    return all.length ? all[all.length - 1] : null;
  }

  listSessions() {
    return Array.from(this.sessions.values()).map((s) => serializeSession(s));
  }

  registerHudClient(ws) {
    this.hudClients.add(ws);
    const active = this.getActiveSession();
    this.sendJson(ws, {
      type: 'hud_init',
      mode: this.getMode(),
      clueCatalog: CLUE_CATALOG,
      activeCallSid: active?.callSid || null,
      state: active ? serializeSession(active) : null,
      sessionsCount: this.sessions.size,
    });

    ws.on('close', () => {
      this.hudClients.delete(ws);
    });
    ws.on('error', () => {
      this.hudClients.delete(ws);
    });
  }

  broadcastHud(payload) {
    if (payload.type === 'npc_stream_start') {
      this.isNpcSpeaking = true;
    } else if (
      payload.type === 'npc_turn_complete' ||
      payload.type === 'barge_in' ||
      payload.type === 'ending_triggered' ||
      payload.type === 'call_disconnected' ||
      payload.type === 'session_reset' ||
      payload.type === 'call_started'
    ) {
      this.isNpcSpeaking = false;
    }

    if (
      payload.type === 'barge_in' ||
      payload.type === 'shutter_impact' ||
      payload.type === 'clue_unlocked' ||
      payload.type === 'ending_triggered'
    ) {
      this.recentEvents.push({
        seq: ++this.eventSeq,
        type: payload.type,
        clue: payload.clue || null,
        ending: payload.ending || null,
        callSid: payload.callSid || null,
        timestamp: new Date().toISOString(),
      });
      if (this.recentEvents.length > 30) {
        this.recentEvents.shift();
      }
    }

    if (payload.relayFrame) {
      const f = payload.relayFrame;
      if (f.type === 'setup') {
        this.recordWire('tx', `setup {"callSid":"${f.callSid}"}`);
      } else if (f.type === 'prompt') {
        this.recordWire('tx', `prompt "${String(f.voicePrompt || '').slice(0, 52)}"`);
      } else if (f.type === 'interrupt') {
        this.recordWire('cut', `interrupt {"utteranceUntilInterrupt":"${String(f.utteranceUntilInterrupt || '').slice(0, 36)}"}`);
      } else if (f.type === 'dtmf') {
        this.recordWire('tx', `dtmf {"digit":"${f.digit}"}`);
      }
    }

    const raw = JSON.stringify({
      ...payload,
      serverTimestamp: new Date().toISOString(),
    });
    for (const client of this.hudClients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(raw);
        } catch {
          // ignore closed socket race
        }
      }
    }
  }

  sendJson(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}

/**
 * Attach Twilio ConversationRelay WebSocket protocol handler to an incoming socket.
 * Protocol frames handled:
 *   Incoming: setup | prompt | interrupt | dtmf | error
 *   Outgoing: text { token, last } | end { handoffData }
 */
export function handleConversationConnection(ws, hub, config) {
  let session = null;
  let activeController = null;
  let activeTranscriptEntry = null;
  let activeSpokenBuffer = '';

  const cancelActiveStream = (reason = 'interrupt') => {
    if (session) {
      session.streamGeneration += 1;
    }
    if (activeController) {
      const ctrl = activeController;
      activeController = null;
      try {
        ctrl.abort(reason);
      } catch {
        // ignore
      }
    }
  };

  const sendRelayFrame = (frame) => {
    if (ws.readyState !== WebSocket.OPEN) return false;
    if (frame.type === 'text') {
      if (frame.last) {
        hub.recordWire('rx', 'text {"token":"","last":true}');
      } else if (frame.token) {
        hub.recordWire('rx', `text "${String(frame.token).trim()}"`);
      }
    } else if (frame.type === 'end') {
      hub.recordWire('rx', `end ${frame.handoffData || '{}'}`);
    }
    ws.send(JSON.stringify(frame));
    return true;
  };

  const streamNpcReply = async ({
    fallbackText,
    callerText = null,
    actionOutcome = null,
    allowLlm = false,
    ending = null,
    shouldEndCall = false,
    chunkMsOverride = null,
  }) => {
    if (!session) return;

    // Abort any prior stream before launching a new generation
    cancelActiveStream('superseded');
    const myGeneration = session.streamGeneration;
    const controller = new AbortController();
    activeController = controller;
    const { signal } = controller;

    activeSpokenBuffer = '';
    const entry = appendTranscript(session, {
      role: 'npc',
      text: '',
      emotion: session.npcEmotion,
      interrupted: false,
    });
    activeTranscriptEntry = entry;

    const chunkMs =
      chunkMsOverride !== null && Number.isFinite(chunkMsOverride)
        ? chunkMsOverride
        : config.streamChunkMs;

    hub.broadcastHud({
      type: 'npc_stream_start',
      callSid: session.callSid,
      entryId: entry.id,
      emotion: session.npcEmotion,
      state: serializeSession(session),
    });

    const emitToken = (token) => {
      if (signal.aborted || session.streamGeneration !== myGeneration || ws.readyState !== WebSocket.OPEN) {
        return false;
      }
      activeSpokenBuffer += token;
      entry.text = activeSpokenBuffer;
      sendRelayFrame({
        type: 'text',
        token,
        last: false,
      });
      hub.broadcastHud({
        type: 'npc_token',
        callSid: session.callSid,
        entryId: entry.id,
        token,
        emotion: session.npcEmotion,
      });
      return true;
    };

    let streamedFromLlm = false;

    if (allowLlm && isLiveLlmEnabled(config) && callerText && actionOutcome) {
      try {
        for await (const token of streamLlmResponse({
          config,
          session,
          callerText,
          actionOutcome,
          signal,
        })) {
          if (!emitToken(token)) {
            return;
          }
          streamedFromLlm = true;
        }
      } catch (err) {
        if (signal.aborted || session.streamGeneration !== myGeneration) {
          return;
        }
        // Gracefully fall back to Zero-Key Story Engine on LLM error
        hub.broadcastHud({
          type: 'llm_fallback',
          callSid: session.callSid,
          reason: err?.message || 'LLM stream error',
        });
      }
    }

    if (!streamedFromLlm) {
      const chunks = chunkSpeechTokens(fallbackText, 2);
      for (let i = 0; i < chunks.length; i += 1) {
        if (signal.aborted || session.streamGeneration !== myGeneration || ws.readyState !== WebSocket.OPEN) {
          return;
        }
        if (!emitToken(chunks[i])) {
          return;
        }
        if (i < chunks.length - 1 && chunkMs > 0) {
          const ok = await abortableDelay(chunkMs, signal);
          if (!ok || signal.aborted || session.streamGeneration !== myGeneration) {
            return;
          }
        }
      }
    }

    // Final check before emitting last:true (guarantee 0 stale tokens after interrupt!)
    if (signal.aborted || session.streamGeneration !== myGeneration || ws.readyState !== WebSocket.OPEN) {
      return;
    }

    sendRelayFrame({
      type: 'text',
      token: '',
      last: true,
    });

    if (activeController === controller) {
      activeController = null;
    }
    if (activeTranscriptEntry === entry) {
      activeTranscriptEntry = null;
    }

    hub.broadcastHud({
      type: 'npc_turn_complete',
      callSid: session.callSid,
      entryId: entry.id,
      text: entry.text,
      state: serializeSession(session),
    });

    if (shouldEndCall && ending) {
      const handoffData = JSON.stringify({
        ending,
        callSid: session.callSid,
        shutterIntegrity: session.shutterIntegrity,
        tensionLevel: session.tensionLevel,
        cluesFound: session.cluesFound,
        bargeInCount: session.bargeInCount,
      });

      sendRelayFrame({
        type: 'end',
        handoffData,
      });

      hub.broadcastHud({
        type: 'ending_triggered',
        callSid: session.callSid,
        ending,
        state: serializeSession(session),
      });
    }
  };

  ws.on('message', async (raw) => {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }

    const msgType = message?.type;

    if (msgType === 'setup') {
      session = hub.getOrCreateSession({
        callSid: message.callSid,
        from: message.from || '+15550199',
        to: message.to || '+15550107',
      });

      hub.broadcastHud({
        type: 'call_started',
        callSid: session.callSid,
        relayFrame: { type: 'setup', callSid: session.callSid, from: session.from, to: session.to },
        state: serializeSession(session),
      });
      return;
    }

    // Auto-initialize session if a test or simulator sends prompt/dtmf before setup
    if (!session) {
      session = hub.getOrCreateSession({ callSid: message.callSid });
    }

    if (msgType === 'interrupt') {
      cancelActiveStream('caller_barge_in');
      const spokenUntilNow =
        message.utteranceUntilInterrupt !== undefined && String(message.utteranceUntilInterrupt).trim() !== ''
          ? String(message.utteranceUntilInterrupt)
          : activeSpokenBuffer;

      if (activeTranscriptEntry) {
        activeTranscriptEntry.interrupted = true;
        activeTranscriptEntry.text = `${(spokenUntilNow || activeTranscriptEntry.text).trim()}— [INTERRUPTED]`;
        activeTranscriptEntry = null;
      }

      const interruptCtx = recordInterrupt(session, {
        utteranceUntilInterrupt: spokenUntilNow,
        durationUntilInterruptMs: message.durationUntilInterruptMs,
      });

      hub.broadcastHud({
        type: 'barge_in',
        callSid: session.callSid,
        utteranceUntilInterrupt: interruptCtx.utteranceUntilInterrupt,
        bargeInCount: session.bargeInCount,
        relayFrame: {
          type: 'interrupt',
          utteranceUntilInterrupt: interruptCtx.utteranceUntilInterrupt,
        },
        state: serializeSession(session),
      });
      return;
    }

    if (msgType === 'prompt') {
      // Wait for complete prompt if ConversationRelay streams partial ASR prompts with last:false
      if (message.last === false) {
        return;
      }

      const voicePrompt = String(message.voicePrompt || '').trim();
      const outcome = processVoicePrompt(session, voicePrompt);

      hub.broadcastHud({
        type: 'caller_prompt',
        callSid: session.callSid,
        voicePrompt,
        intent: outcome.intent,
        wasInterrupted: outcome.wasInterrupted,
        clueUnlocked: outcome.clueUnlocked,
        shutterImpact: outcome.shutterImpact,
        relayFrame: { type: 'prompt', voicePrompt, last: true },
        state: serializeSession(session),
      });

      if (outcome.clueUnlocked) {
        hub.broadcastHud({
          type: 'clue_unlocked',
          callSid: session.callSid,
          clue: outcome.clueUnlocked,
          state: serializeSession(session),
        });
      }

      if (outcome.shutterImpact?.damaged) {
        hub.broadcastHud({
          type: 'shutter_impact',
          callSid: session.callSid,
          impact: outcome.shutterImpact,
          state: serializeSession(session),
        });
      }

      if (outcome.text) {
        await streamNpcReply({
          fallbackText: outcome.text,
          callerText: voicePrompt,
          actionOutcome: outcome,
          allowLlm: true,
          ending: outcome.ending,
          shouldEndCall: outcome.shouldEndCall,
        });
      }
      return;
    }

    if (msgType === 'dtmf') {
      const digit = String(message.digit ?? '').trim();
      const outcome = processDtmfDigit(session, digit);

      if (outcome.interruptSpeech) {
        cancelActiveStream('dtmf_priority');
      }

      hub.broadcastHud({
        type: 'dtmf_press',
        callSid: session.callSid,
        digit,
        action: outcome.action,
        dtmfBuffer: session.dtmfBuffer,
        clueUnlocked: outcome.clueUnlocked,
        shutterImpact: outcome.shutterImpact,
        relayFrame: { type: 'dtmf', digit },
        state: serializeSession(session),
      });

      if (outcome.clueUnlocked) {
        hub.broadcastHud({
          type: 'clue_unlocked',
          callSid: session.callSid,
          clue: outcome.clueUnlocked,
          state: serializeSession(session),
        });
      }

      if (outcome.shutterImpact?.damaged) {
        hub.broadcastHud({
          type: 'shutter_impact',
          callSid: session.callSid,
          impact: outcome.shutterImpact,
          state: serializeSession(session),
        });
      }

      if (outcome.text) {
        await streamNpcReply({
          fallbackText: outcome.text,
          allowLlm: false,
          ending: outcome.ending,
          shouldEndCall: outcome.shouldEndCall,
        });
      }
      return;
    }

    if (msgType === 'error') {
      hub.broadcastHud({
        type: 'relay_error',
        callSid: session.callSid,
        description: message.description || 'Unknown ConversationRelay error',
        relayFrame: message,
      });
    }
  });

  ws.on('close', () => {
    cancelActiveStream('socket_closed');
    if (session && session.status === 'active') {
      session.status = 'disconnected';
      hub.broadcastHud({
        type: 'call_disconnected',
        callSid: session.callSid,
        state: serializeSession(session),
      });
    }
  });

  ws.on('error', () => {
    cancelActiveStream('socket_error');
  });
}
