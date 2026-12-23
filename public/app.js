/**
 * Darkroom Line 07 — Live Companion HUD & Authentic Twilio ConversationRelay Simulator.
 *
 * Connects to BOTH:
 *   1. /ws/hud          -> Real-time darkroom telemetry, floorplan radar, evidence board, shutter hits
 *   2. /ws/conversation -> Real Twilio ConversationRelay JSON protocol (setup, prompt, interrupt, dtmf -> text, end)
 */

const MARCUS_COORDS = {
  enlarger_bench: [66, 176],
  red_safelight_sink: [151, 177],
  wall_safe: [235, 176],
  darkroom_door: [150, 134],
  fire_escape_vent: [222, 205],
};

const INTRUDER_COORDS = {
  alley_shutter: [150, 42],
  front_counter: [86, 89],
  hallway_corridor: [220, 89],
  darkroom_door: [150, 99],
};

const DTMF_FREQS = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

/**
 * Procedural WebAudio Noir Sound Engine (zero external audio files).
 * Generates darkroom thunderstorm rain, muffled shutter crowbar bangs,
 * authentic ITU-T DTMF dialpad tones, and wall-safe unlock chimes.
 */
class DarkroomAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.rainGain = null;
    this.rainSource = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.startRain();
    } else {
      this.stopRain();
    }
    return this.enabled;
  }

  startRain() {
    const ctx = this.ensureContext();
    if (!ctx || this.rainSource) return;

    // Synthesize 3 seconds of warm pink-filtered thunderstorm rain hiss
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.35;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 880;

    const gain = ctx.createGain();
    gain.gain.value = 0.14;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.rainSource = src;
    this.rainGain = gain;
  }

  stopRain() {
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // ignore
      }
      this.rainSource = null;
    }
    if (this.rainGain) {
      try {
        this.rainGain.disconnect();
      } catch {
        // ignore
      }
      this.rainGain = null;
    }
  }

  playDtmf(digit) {
    if (!this.enabled) return;
    const freqs = DTMF_FREQS[digit];
    if (!freqs) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    gain.connect(ctx.destination);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  }

  playShutterBang() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Low metallic thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.32);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.37);
  }

  playSafeUnlock() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.09, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.24);
    });
  }

  playBargeCut() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }
}

const audioEngine = new DarkroomAudioEngine();

// DOM references
const el = {
  safelightBulb: document.getElementById('safelight-bulb'),
  modeBadge: document.getElementById('mode-badge'),
  connBadge: document.getElementById('conn-badge'),
  connLabel: document.getElementById('conn-label'),
  audioToggleBtn: document.getElementById('audio-toggle-btn'),
  audioLabel: document.getElementById('audio-label'),
  connectCallBtn: document.getElementById('connect-call-btn'),
  resetCallBtn: document.getElementById('reset-call-btn'),

  shutterCard: document.getElementById('shutter-card'),
  turnCounter: document.getElementById('turn-counter'),
  shutterPct: document.getElementById('shutter-pct'),
  shutterBar: document.getElementById('shutter-bar'),
  shutterStatusNote: document.getElementById('shutter-status-note'),
  deadboltBadge: document.getElementById('deadbolt-badge'),
  stealthBadge: document.getElementById('stealth-badge'),

  emotionBadge: document.getElementById('emotion-badge'),
  bpmVal: document.getElementById('bpm-val'),
  tensionVal: document.getElementById('tension-val'),
  bargeinCount: document.getElementById('bargein-count'),
  heartbeatCanvas: document.getElementById('heartbeat-canvas'),

  marcusMarker: document.getElementById('marcus-marker'),
  intruderMarker: document.getElementById('intruder-marker'),
  mapDoorBolt: document.getElementById('map-door-bolt'),
  mapDoorLabel: document.getElementById('map-door-label'),
  mapSafeLabel: document.getElementById('map-safe-label'),

  callSidLabel: document.getElementById('call-sid-label'),
  streamStatusBadge: document.getElementById('stream-status-badge'),
  waveformCanvas: document.getElementById('waveform-canvas'),
  bargeinFlash: document.getElementById('bargein-flash'),
  endingBanner: document.getElementById('ending-banner'),
  endingTag: document.getElementById('ending-tag'),
  endingTitle: document.getElementById('ending-title'),
  endingSub: document.getElementById('ending-sub'),

  transcriptFeed: document.getElementById('transcript-feed'),
  emptyState: document.getElementById('empty-state'),
  promptForm: document.getElementById('prompt-form'),
  promptInput: document.getElementById('prompt-input'),
  bargeInBtn: document.getElementById('barge-in-btn'),
  sendPromptBtn: document.getElementById('send-prompt-btn'),

  dtmfLcd: document.getElementById('dtmf-lcd'),
  dialpadGrid: document.getElementById('dialpad-grid'),
  evidenceCount: document.getElementById('evidence-count'),
  evidenceList: document.getElementById('evidence-list'),
  wireLog: document.getElementById('wire-log'),
};

// Proxy / HTTP-Bridge detection for ourano.us/mcp?app=darkroom
const isMcpProxy = new URLSearchParams(window.location.search).get('app') === 'darkroom';
const basePath = isMcpProxy
  ? ''
  : window.location.pathname.replace(/\/index\.html$/i, '').replace(/\/+$/, '');
const wsBaseMeta =
  document.querySelector('meta[name="darkroom-ws-base"]')?.getAttribute('content')?.replace(/\/+$/, '') || '';
const useHttpBridge = isMcpProxy && !wsBaseMeta;

function apiUrl(routePath) {
  if (isMcpProxy) {
    return `/mcp?app=darkroom&p=${encodeURIComponent(routePath)}`;
  }
  return `${basePath}${routePath}`;
}

// Runtime client state
const client = {
  hudWs: null,
  relayWs: null,
  httpBridgeConnected: false,
  hudPollTimer: null,
  lastEventSeq: 0,
  lastWireId: 0,
  lastTranscriptKey: '',
  callSid: null,
  connected: false,
  npcSpeaking: false,
  activeNpcText: '',
  activeNpcBubble: null,
  waveformEnergy: 0.14,
  heartbeatBpm: 106,
  tensionLevel: 38,
  ending: null,
  state: null,
};

function wsUrlFor(pathname) {
  if (wsBaseMeta) {
    return `${wsBaseMeta}${pathname}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${basePath}${pathname}`;
}

function logWire(direction, text) {
  const div = document.createElement('div');
  div.className = `wire-line ${direction}`;
  const ts = new Date().toTimeString().slice(0, 8);
  const prefix = direction === 'tx' ? 'TX →' : direction === 'rx' ? 'RX ←' : direction === 'cut' ? 'CUT ⚡' : 'SYS';
  div.textContent = `[${ts}] ${prefix} ${text}`;
  el.wireLog.appendChild(div);
  while (el.wireLog.children.length > 48) {
    el.wireLog.removeChild(el.wireLog.firstChild);
  }
  el.wireLog.scrollTop = el.wireLog.scrollHeight;
}

function setStreamStatus(status) {
  el.streamStatusBadge.className = `stream-badge ${status}`;
  if (status === 'speaking') {
    el.streamStatusBadge.textContent = 'MARCUS SPEAKING';
    client.npcSpeaking = true;
    client.waveformEnergy = 0.85;
  } else if (status === 'interrupted') {
    el.streamStatusBadge.textContent = 'BARGE-IN CUT';
    client.npcSpeaking = false;
    client.waveformEnergy = 0.2;
  } else if (status === 'ended') {
    el.streamStatusBadge.textContent = 'CALL COMPLETE';
    client.npcSpeaking = false;
    client.waveformEnergy = 0.08;
  } else {
    el.streamStatusBadge.textContent = 'LISTENING';
    client.npcSpeaking = false;
    client.waveformEnergy = 0.18;
  }
}

function flashBargeInBanner() {
  el.bargeinFlash.classList.add('visible');
  setTimeout(() => {
    el.bargeinFlash.classList.remove('visible');
  }, 1150);
}

function shakeShutterCard() {
  el.shutterCard.classList.remove('shake');
  void el.shutterCard.offsetWidth;
  el.shutterCard.classList.add('shake');
}

function renderEndingBanner(ending) {
  if (!ending) {
    el.endingBanner.classList.add('hidden');
    el.endingBanner.className = 'ending-banner hidden';
    return;
  }
  el.endingBanner.classList.remove('hidden');
  if (ending === 'ESCAPED_WITH_EVIDENCE') {
    el.endingBanner.className = 'ending-banner victory';
    el.endingTag.textContent = 'TRUE VICTORY · CALL COMPLETE';
    el.endingTitle.textContent = 'ESCAPED WITH EVIDENCE — PRECINCT 07 ARRIVED';
    el.endingSub.textContent =
      'Marcus secured Safe Code 0319, Forged Ledger #0419, and the Bad Sector 0714 Drive before slipping out the rear vent as patrol sirens scattered the intruder.';
  } else if (ending === 'WRONG_HANDOFF') {
    el.endingBanner.className = 'ending-banner twist';
    el.endingTag.textContent = 'TWIST ENDING · LINE DEAD';
    el.endingTitle.textContent = 'WRONG HANDOFF — VANCE SENT THE CLEANER';
    el.endingSub.textContent =
      'Marcus unbolted the darkroom door thinking Boss Vance sent security—straight into the crowbar sent to bury Policy #0419.';
  } else {
    el.endingBanner.className = 'ending-banner breach';
    el.endingTag.textContent = 'CLIFFHANGER ENDING · LINE SEVERED';
    el.endingTitle.textContent = 'SHUTTER BREACHED — DARKROOM OVERRUN';
    el.endingSub.textContent =
      'The alley roller shutter tore off its track before all evidence could be dispatched. Reset to replay and lock the deadbolt or use * Stealth!';
  }
}

function renderTranscript(transcript = []) {
  if (!transcript.length) return;
  if (el.emptyState) {
    el.emptyState.style.display = 'none';
  }
  el.transcriptFeed.innerHTML = '';

  for (const item of transcript) {
    const div = document.createElement('div');
    if (item.role === 'dtmf') {
      div.className = 'msg dtmf';
      div.textContent = item.text;
    } else if (item.role === 'system') {
      div.className = 'msg system';
      div.textContent = item.text;
    } else {
      div.className = `msg ${item.role}${item.interrupted ? ' interrupted' : ''}`;
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      const speaker =
        item.role === 'npc'
          ? `MARCUS LIN · ${(item.emotion || 'whispering').toUpperCase()}`
          : item.meta?.bargeIn
            ? 'YOU (MID-SENTENCE BARGE-IN)'
            : 'YOU (NIGHT TECH)';
      const ts = item.timestamp ? item.timestamp.slice(11, 19) : '';
      meta.innerHTML = `<span>${speaker}</span><span>${ts}</span>`;
      const body = document.createElement('div');
      body.className = 'msg-body';
      body.textContent = item.text;
      div.appendChild(meta);
      div.appendChild(body);
    }
    el.transcriptFeed.appendChild(div);
  }
  el.transcriptFeed.scrollTop = el.transcriptFeed.scrollHeight;
}

function appendLiveNpcBubble(emotion) {
  if (el.emptyState) {
    el.emptyState.style.display = 'none';
  }
  const div = document.createElement('div');
  div.className = 'msg npc';
  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const ts = new Date().toTimeString().slice(0, 8);
  meta.innerHTML = `<span>MARCUS LIN · ${(emotion || 'whispering').toUpperCase()} · STREAMING</span><span>${ts}</span>`;
  const body = document.createElement('div');
  body.className = 'msg-body';
  body.textContent = '';
  div.appendChild(meta);
  div.appendChild(body);
  el.transcriptFeed.appendChild(div);
  el.transcriptFeed.scrollTop = el.transcriptFeed.scrollHeight;
  client.activeNpcBubble = body;
  client.activeNpcText = '';
}

function applyState(state) {
  if (!state) return;
  client.state = state;
  client.heartbeatBpm = state.heartbeatBpm ?? 100;
  client.tensionLevel = state.tensionLevel ?? 38;
  client.ending = state.ending || null;

  // Header & Call SID
  el.callSidLabel.textContent = state.callSid || 'NO ACTIVE CALL';

  // Connection badge
  if (state.ending) {
    el.connBadge.className = 'pill pill-conn ended';
    el.connLabel.textContent = `ENDED · ${state.ending}`;
    el.connectCallBtn.textContent = 'REDIAL LINE 07';
    el.connectCallBtn.classList.remove('connected');
    setStreamStatus('ended');
  } else if (client.connected) {
    el.connBadge.className = 'pill pill-conn live';
    el.connLabel.textContent = 'LIVE RELAY ACTIVE';
  }

  // Shutter Integrity
  const pct = state.shutterIntegrity ?? 100;
  el.shutterPct.textContent = `${pct}%`;
  el.shutterPct.classList.toggle('critical', pct <= 25);
  el.shutterBar.style.width = `${pct}%`;
  el.shutterBar.classList.toggle('danger', pct <= 30);
  el.turnCounter.textContent = `TURN ${state.turnCount || 0} / ${state.maxTensionTurns || 4}`;

  if (pct <= 0) {
    el.shutterStatusNote.textContent = 'ALLEY SHUTTER TORN OFF TRACK — BREACH!';
  } else if (state.stealthActive) {
    el.shutterStatusNote.textContent = 'SILENCE PROTOCOL ARMED — next intrusion sweep absorbed (0% damage).';
  } else if (state.deadboltLocked) {
    el.shutterStatusNote.textContent = 'Darkroom steel deadbolt LOCKED — crowbar damage reduced to 15%/turn.';
  } else {
    el.shutterStatusNote.textContent = 'Deadbolt unlatched — crowbar strikes deal 25%/turn (4 turns to breach).';
  }

  el.deadboltBadge.textContent = state.deadboltLocked ? 'DEADBOLT: LOCKED' : 'DEADBOLT: OPEN';
  el.deadboltBadge.className = `mini-badge${state.deadboltLocked ? ' active-good' : ''}`;

  el.stealthBadge.textContent = state.stealthActive ? 'STEALTH: ARMED' : 'STEALTH: OFF';
  el.stealthBadge.className = `mini-badge${state.stealthActive ? ' active-amber' : ''}`;

  // Safelight bulb mood
  el.safelightBulb.className = 'safelight-bulb';
  if (state.ending === 'ESCAPED_WITH_EVIDENCE') {
    el.safelightBulb.classList.add('relieved');
  } else if (state.stealthActive) {
    el.safelightBulb.classList.add('stealth');
  }

  // Vitals & Emotion
  const emo = state.npcEmotion || 'whispering';
  el.emotionBadge.textContent = emo.toUpperCase();
  el.emotionBadge.className = `emotion-pill ${emo}`;
  el.bpmVal.textContent = String(state.heartbeatBpm ?? 0);
  el.tensionVal.textContent = String(state.tensionLevel ?? 0);
  el.bargeinCount.textContent = String(state.bargeInCount ?? 0);

  // Floorplan Radar Markers
  const mPos = MARCUS_COORDS[state.marcusLocation] || MARCUS_COORDS.enlarger_bench;
  const iPos = INTRUDER_COORDS[state.intruderLocation] || INTRUDER_COORDS.alley_shutter;
  el.marcusMarker.setAttribute('transform', `translate(${mPos[0]}, ${mPos[1]})`);
  el.intruderMarker.setAttribute('transform', `translate(${iPos[0]}, ${iPos[1]})`);

  if (state.deadboltLocked) {
    el.mapDoorBolt.setAttribute('fill', '#195c43');
    el.mapDoorBolt.setAttribute('stroke', '#2ee59d');
    el.mapDoorLabel.textContent = 'DOOR [BOLTED]';
  } else {
    el.mapDoorBolt.setAttribute('fill', '#4f2228');
    el.mapDoorBolt.setAttribute('stroke', '#e12d39');
    el.mapDoorLabel.textContent = 'DARKROOM DOOR';
  }

  el.mapSafeLabel.textContent = state.cluesFound?.safe_unlocked ? 'UNLOCKED' : 'LOCKED';

  // Safe DTMF LCD
  if (state.cluesFound?.safe_unlocked) {
    el.dtmfLcd.textContent = 'OPEN';
    el.dtmfLcd.classList.add('unlocked');
  } else {
    const buf = state.dtmfBuffer || '';
    const padded = (buf + '____').slice(0, 4).split('').join(' ');
    el.dtmfLcd.textContent = padded;
    el.dtmfLcd.classList.remove('unlocked');
  }

  // Evidence Board
  const clues = state.cluesFound || {};
  el.evidenceCount.textContent = `${state.cluesCollectedCount || 0} / 3 CLUES`;
  el.evidenceList.querySelectorAll('.evidence-item').forEach((node) => {
    const key = node.getAttribute('data-clue');
    node.classList.toggle('secured', Boolean(clues[key]));
  });

  renderEndingBanner(state.ending);
}

// =============================================================================
// 1. HUD Telemetry WebSocket (/ws/hud) or HTTP Bridge Polling (/api/state)
// =============================================================================
function applyHttpSnapshot(snap) {
  if (!snap) return;
  el.modeBadge.textContent =
    snap.mode === 'live-llm' ? 'ENGINE: LIVE LLM' : 'ENGINE: ZERO-KEY STORY';

  if (Array.isArray(snap.wireLog)) {
    for (const row of snap.wireLog) {
      if (row.id > client.lastWireId) {
        client.lastWireId = row.id;
        logWire(row.direction, row.text);
      }
    }
  }

  if (Array.isArray(snap.recentEvents)) {
    for (const ev of snap.recentEvents) {
      if (ev.seq > client.lastEventSeq) {
        client.lastEventSeq = ev.seq;
        if (ev.type === 'barge_in') {
          setStreamStatus('interrupted');
          flashBargeInBanner();
          audioEngine.playBargeCut();
        } else if (ev.type === 'shutter_impact') {
          shakeShutterCard();
          audioEngine.playShutterBang();
        } else if (ev.type === 'clue_unlocked' && ev.clue === 'safe_unlocked') {
          audioEngine.playSafeUnlock();
        } else if (ev.type === 'ending_triggered') {
          setStreamStatus('ended');
          renderEndingBanner(ev.ending);
        }
      }
    }
  }

  if (snap.state) {
    applyState(snap.state);
    const transcript = snap.state.transcript || [];
    const lastEntry = transcript[transcript.length - 1];
    const tKey = `${snap.state.callSid}:${transcript.length}:${lastEntry?.text || ''}:${lastEntry?.interrupted || false}`;
    if (tKey !== client.lastTranscriptKey) {
      client.lastTranscriptKey = tKey;
      renderTranscript(transcript);
    }
    if (lastEntry && lastEntry.role === 'npc') {
      client.activeNpcText = lastEntry.text || '';
    }
    if (snap.state.ending) {
      setStreamStatus('ended');
    } else if (snap.npcSpeaking) {
      setStreamStatus('speaking');
    } else if (client.npcSpeaking) {
      setStreamStatus('idle');
    }
  }
}

function connectHudSocket() {
  if (useHttpBridge) {
    const poll = async () => {
      try {
        const res = await fetch(apiUrl('/api/state'), { cache: 'no-store' });
        if (res.ok) {
          const snap = await res.json();
          applyHttpSnapshot(snap);
        }
      } catch {
        // transient network hiccup
      }
      const fast = Boolean(client.npcSpeaking || client.httpBridgeConnected);
      client.hudPollTimer = setTimeout(poll, fast ? 240 : 1000);
    };
    poll();
    return;
  }

  if (client.hudWs && (client.hudWs.readyState === WebSocket.OPEN || client.hudWs.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const ws = new WebSocket(wsUrlFor('/ws/hud'));
  client.hudWs = ws;

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'hud_init') {
      el.modeBadge.textContent =
        msg.mode === 'live-llm' ? 'ENGINE: LIVE LLM' : 'ENGINE: ZERO-KEY STORY';
      if (msg.state) {
        applyState(msg.state);
        renderTranscript(msg.state.transcript);
      }
      return;
    }

    if (msg.state) {
      applyState(msg.state);
    }

    if (msg.type === 'call_started' || msg.type === 'session_reset') {
      if (msg.state?.transcript) {
        renderTranscript(msg.state.transcript);
      }
      setStreamStatus('idle');
      return;
    }

    if (msg.type === 'caller_prompt') {
      if (msg.state?.transcript) {
        renderTranscript(msg.state.transcript);
      }
      return;
    }

    if (msg.type === 'npc_stream_start') {
      setStreamStatus('speaking');
      appendLiveNpcBubble(msg.emotion);
      return;
    }

    if (msg.type === 'npc_token') {
      client.waveformEnergy = Math.min(1, 0.55 + Math.random() * 0.45);
      if (client.activeNpcBubble) {
        client.activeNpcText += msg.token;
        client.activeNpcBubble.textContent = client.activeNpcText;
        el.transcriptFeed.scrollTop = el.transcriptFeed.scrollHeight;
      }
      return;
    }

    if (msg.type === 'npc_turn_complete') {
      client.activeNpcBubble = null;
      setStreamStatus('idle');
      if (msg.state?.transcript) {
        renderTranscript(msg.state.transcript);
      }
      return;
    }

    if (msg.type === 'barge_in') {
      client.activeNpcBubble = null;
      setStreamStatus('interrupted');
      flashBargeInBanner();
      audioEngine.playBargeCut();
      if (msg.state?.transcript) {
        renderTranscript(msg.state.transcript);
      }
      return;
    }

    if (msg.type === 'shutter_impact') {
      shakeShutterCard();
      audioEngine.playShutterBang();
      return;
    }

    if (msg.type === 'clue_unlocked' && msg.clue === 'safe_unlocked') {
      audioEngine.playSafeUnlock();
      return;
    }

    if (msg.type === 'dtmf_press') {
      if (msg.state?.transcript) {
        renderTranscript(msg.state.transcript);
      }
      return;
    }

    if (msg.type === 'ending_triggered') {
      setStreamStatus('ended');
      renderEndingBanner(msg.ending);
      if (msg.state?.transcript) {
        renderTranscript(msg.state.transcript);
      }
    }
  });

  ws.addEventListener('close', () => {
    setTimeout(connectHudSocket, 1500);
  });
}

// =============================================================================
// 2. Twilio ConversationRelay Client Simulator (/ws/conversation or HTTP Bridge)
// =============================================================================
async function postSimFrame(frame) {
  const res = await fetch(apiUrl('/api/sim/frame'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(frame),
  });
  const snap = await res.json().catch(() => null);
  if (snap) {
    applyHttpSnapshot(snap);
  }
  return snap;
}

function connectRelayCall(forceFreshSid = false) {
  if (useHttpBridge) {
    const callSid =
      !forceFreshSid && client.callSid
        ? client.callSid
        : `CA-LINE07-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    client.callSid = callSid;
    client.connected = true;
    client.httpBridgeConnected = true;
    client.ending = null;
    el.connectCallBtn.textContent = 'LINE 07 LIVE';
    el.connectCallBtn.classList.add('connected');
    el.connBadge.className = 'pill pill-conn live';
    el.connLabel.textContent = 'LIVE RELAY (HTTP BRIDGE)';

    return postSimFrame({
      type: 'setup',
      callSid,
      from: '+14155550199',
      to: '+14155550107',
      direction: 'inbound',
      forceFresh: Boolean(forceFreshSid),
    }).then(() => ({ httpBridge: true }));
  }

  return new Promise((resolve) => {
    if (client.relayWs) {
      try {
        client.relayWs.close();
      } catch {
        // ignore
      }
      client.relayWs = null;
    }

    const callSid =
      !forceFreshSid && client.callSid
        ? client.callSid
        : `CA-LINE07-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    client.callSid = callSid;

    const ws = new WebSocket(wsUrlFor('/ws/conversation'));
    client.relayWs = ws;

    ws.addEventListener('open', () => {
      client.connected = true;
      el.connectCallBtn.textContent = 'LINE 07 LIVE';
      el.connectCallBtn.classList.add('connected');
      el.connBadge.className = 'pill pill-conn live';
      el.connLabel.textContent = 'LIVE RELAY ACTIVE';

      const setupFrame = {
        type: 'setup',
        callSid,
        from: '+14155550199',
        to: '+14155550107',
        direction: 'inbound',
      };
      ws.send(JSON.stringify(setupFrame));
      logWire('tx', `setup {"callSid":"${callSid}"}`);
      resolve(ws);
    });

    ws.addEventListener('message', (event) => {
      let frame;
      try {
        frame = JSON.parse(event.data);
      } catch {
        return;
      }

      if (frame.type === 'text') {
        if (frame.last) {
          logWire('rx', 'text {"token":"","last":true}');
        } else if (frame.token) {
          logWire('rx', `text "${frame.token.trim()}"`);
        }
      } else if (frame.type === 'end') {
        logWire('rx', `end ${frame.handoffData || '{}'}`);
      }
    });

    ws.addEventListener('close', () => {
      client.connected = false;
      el.connectCallBtn.textContent = 'DIAL LINE 07';
      el.connectCallBtn.classList.remove('connected');
      if (!client.ending) {
        el.connBadge.className = 'pill pill-conn standby';
        el.connLabel.textContent = 'LINE STANDBY';
      }
      logWire('sys', 'Relay socket closed');
    });
  });
}

async function ensureRelayConnected() {
  if (useHttpBridge) {
    if (client.httpBridgeConnected && !client.ending) {
      return { httpBridge: true };
    }
    return connectRelayCall(Boolean(client.ending));
  }
  if (client.relayWs && client.relayWs.readyState === WebSocket.OPEN && !client.ending) {
    return client.relayWs;
  }
  return connectRelayCall(Boolean(client.ending));
}

async function sendInterruptFrame() {
  const conn = await ensureRelayConnected();
  const frame = {
    type: 'interrupt',
    utteranceUntilInterrupt: client.activeNpcText || 'Hold on, checking the bench',
    durationUntilInterruptMs: 920,
  };
  if (useHttpBridge || conn?.httpBridge) {
    await postSimFrame(frame);
    return;
  }
  conn.send(JSON.stringify(frame));
  logWire('cut', `interrupt {"utteranceUntilInterrupt":"${frame.utteranceUntilInterrupt.slice(0, 36)}"}`);
}

async function sendVoicePrompt(text, { forceBargeIn = false } = {}) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return;

  const conn = await ensureRelayConnected();

  if (forceBargeIn || client.npcSpeaking) {
    const interruptFrame = {
      type: 'interrupt',
      utteranceUntilInterrupt: client.activeNpcText || 'Wait, checking the enlarger desk',
      durationUntilInterruptMs: 850,
    };
    if (useHttpBridge || conn?.httpBridge) {
      await postSimFrame(interruptFrame);
    } else {
      conn.send(JSON.stringify(interruptFrame));
      logWire('cut', `interrupt {"utteranceUntilInterrupt":"${interruptFrame.utteranceUntilInterrupt.slice(0, 34)}"}`);
    }
  }

  const promptFrame = {
    type: 'prompt',
    voicePrompt: trimmed,
    lang: 'en-US',
    last: true,
  };
  if (useHttpBridge || conn?.httpBridge) {
    await postSimFrame(promptFrame);
    return;
  }
  conn.send(JSON.stringify(promptFrame));
  logWire('tx', `prompt "${trimmed.slice(0, 52)}"`);
}

async function sendDtmfDigit(digit) {
  audioEngine.playDtmf(digit);
  const conn = await ensureRelayConnected();
  const frame = { type: 'dtmf', digit };
  if (useHttpBridge || conn?.httpBridge) {
    await postSimFrame(frame);
    return;
  }
  conn.send(JSON.stringify(frame));
  logWire('tx', `dtmf {"digit":"${digit}"}`);
}

// =============================================================================
// 3. UI Event Bindings
// =============================================================================
el.audioToggleBtn.addEventListener('click', () => {
  const on = audioEngine.toggle();
  el.audioToggleBtn.classList.toggle('active', on);
  el.audioLabel.textContent = on ? 'SFX: RAIN + FX ON' : 'SFX: MUTED';
});

el.connectCallBtn.addEventListener('click', () => {
  connectRelayCall(true);
});

el.resetCallBtn.addEventListener('click', async () => {
  client.ending = null;
  renderEndingBanner(null);
  el.wireLog.innerHTML = '<div class="wire-line sys">[RESET] Starting fresh Darkroom Line 07 call...</div>';
  await connectRelayCall(true);
});

el.promptForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = el.promptInput.value.trim();
  if (!value) return;
  el.promptInput.value = '';
  await sendVoicePrompt(value);
});

el.bargeInBtn.addEventListener('click', async () => {
  await sendInterruptFrame();
  el.promptInput.focus();
});

document.querySelectorAll('.chip[data-prompt]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const prompt = btn.getAttribute('data-prompt');
    const forceBarge = btn.getAttribute('data-barge') === 'true';
    await sendVoicePrompt(prompt, { forceBargeIn: forceBarge });
  });
});

el.dialpadGrid.querySelectorAll('.dtmf-key').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const digit = btn.getAttribute('data-digit');
    btn.classList.add('pressed');
    setTimeout(() => btn.classList.remove('pressed'), 140);
    await sendDtmfDigit(digit);
  });
});

// =============================================================================
// 4. Live Canvas Renderers (ECG Heartbeat + Audio Waveform)
// =============================================================================
function startCanvasLoops() {
  const hbCtx = el.heartbeatCanvas.getContext('2d');
  const wfCtx = el.waveformCanvas.getContext('2d');
  let phase = 0;
  let hbX = 0;
  const hbSamples = new Array(140).fill(0);

  function tick() {
    phase += 0.14;

    // --- ECG Heartbeat ---
    const w = el.heartbeatCanvas.width;
    const h = el.heartbeatCanvas.height;
    const bpm = client.heartbeatBpm;
    let ecgY = 0;

    if (bpm > 0) {
      const cycleLen = Math.max(16, Math.round(60 / (bpm / 60)));
      const step = hbX % cycleLen;
      if (step === 2) ecgY = -0.25;
      else if (step === 4) ecgY = 0.2;
      else if (step === 5) ecgY = -0.95;
      else if (step === 6) ecgY = 0.52;
      else if (step === 8) ecgY = -0.28;
      else ecgY = (Math.random() - 0.5) * 0.04;
      hbX += 1;
    }

    hbSamples.push(ecgY);
    if (hbSamples.length > 140) hbSamples.shift();

    hbCtx.fillStyle = '#0c0608';
    hbCtx.fillRect(0, 0, w, h);

    // Subtle ECG grid
    hbCtx.strokeStyle = 'rgba(225, 45, 57, 0.09)';
    hbCtx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 20) {
      hbCtx.beginPath();
      hbCtx.moveTo(gx, 0);
      hbCtx.lineTo(gx, h);
      hbCtx.stroke();
    }

    hbCtx.beginPath();
    hbCtx.lineWidth = 1.8;
    hbCtx.strokeStyle =
      client.ending === 'ESCAPED_WITH_EVIDENCE'
        ? '#2ee59d'
        : client.tensionLevel >= 75
          ? '#ff3b4e'
          : '#f5a623';
    for (let i = 0; i < hbSamples.length; i += 1) {
      const x = (i / (hbSamples.length - 1)) * w;
      const y = h / 2 + hbSamples[i] * (h * 0.4);
      if (i === 0) hbCtx.moveTo(x, y);
      else hbCtx.lineTo(x, y);
    }
    hbCtx.stroke();

    // --- Voice Waveform ---
    const ww = el.waveformCanvas.width;
    const wh = el.waveformCanvas.height;
    wfCtx.fillStyle = '#0b0607';
    wfCtx.fillRect(0, 0, ww, wh);

    // Decay energy gently when Marcus isn't streaming
    if (!client.npcSpeaking) {
      const floor = client.connected && !client.ending ? 0.22 : 0.08;
      client.waveformEnergy = Math.max(floor, client.waveformEnergy * 0.94);
    }

    // Center horizon
    wfCtx.strokeStyle = 'rgba(245, 166, 35, 0.14)';
    wfCtx.beginPath();
    wfCtx.moveTo(0, wh / 2);
    wfCtx.lineTo(ww, wh / 2);
    wfCtx.stroke();

    const barCount = 66;
    const gap = ww / barCount;
    for (let i = 0; i < barCount; i += 1) {
      const env = Math.sin((i / barCount) * Math.PI);
      const wave =
        Math.abs(Math.sin(phase * 1.4 + i * 0.38)) * 0.65 +
        Math.abs(Math.cos(phase * 2.1 - i * 0.22)) * 0.35;
      const amp = Math.max(2, wave * env * client.waveformEnergy * (wh * 0.82));
      const x = i * gap + 2;
      const y = (wh - amp) / 2;
      wfCtx.fillStyle = client.npcSpeaking
        ? i % 3 === 0
          ? '#ff4558'
          : '#f5a623'
        : 'rgba(225, 45, 57, 0.45)';
      wfCtx.fillRect(x, y, Math.max(2, gap - 4), amp);
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

// Boot HUD telemetry & animations immediately on page load
connectHudSocket();
startCanvasLoops();
