/**
 * Darkroom Line 07 — Voice-First Thriller NPC State Machine & Interactive Story Engine.
 *
 * Character: Marcus Lin (顾明), terrified photo-studio retoucher locked inside the back
 * darkroom of Starlight Photo Lab during a midnight thunderstorm (1999) while a crowbar-wielding
 * intruder pries open the alley metal roller shutter outside.
 *
 * Caller: The midnight computer-shop technician on the landline helping Marcus secure 3 clues
 * before the shutter gives way in 4 tension turns.
 */

export const SAFE_CODE = '0319';
export const FORGED_LEDGER_CODE = '0419';
export const BAD_SECTOR_ID = '0714';
export const MAX_TENSION_TURNS = 4;

export const ENDINGS = Object.freeze({
  ESCAPED_WITH_EVIDENCE: 'ESCAPED_WITH_EVIDENCE',
  SHUTTER_BREACHED: 'SHUTTER_BREACHED',
  WRONG_HANDOFF: 'WRONG_HANDOFF',
});

export const WELCOME_GREETING =
  "Hey—don't hang up! It's Marcus at Starlight Photo Lab. I'm locked inside the back darkroom and somebody's prying the alley shutter with a crowbar! You're the night tech from the computer shop, right? Tell me what to check first—or press star if you need me to go completely silent.";

export const CLUE_CATALOG = Object.freeze([
  {
    key: 'receipt_code',
    code: '0319',
    title: 'Safe Dial Code (0319)',
    location: 'Enlarger Bench',
    detail: 'Soaked develop-order ticket #0319 from the night of the warehouse fire.',
  },
  {
    key: 'darkroom_negative',
    code: '#0419',
    title: 'Forged Policy Ledger #0419',
    location: 'Red-Light Fixer Sink',
    detail: '35mm hanging negative strip showing altered Starlight insurance ledger stamps.',
  },
  {
    key: 'safe_unlocked',
    code: '0714',
    title: 'Bad Sector 0714 Drive',
    location: 'Darkroom Wall Safe',
    detail: 'Unretouched crime-scene scan archive recovered from the wall safe via DTMF 0-3-1-9.',
  },
  {
    key: 'police_dispatch',
    code: 'DTMF 9',
    title: 'Precinct 07 Dispatch',
    location: 'Landline Patch',
    detail: 'Emergency dispatch patched live with evidence secured before the shutter breaks.',
  },
]);

let entrySeq = 0;
function nextEntryId() {
  entrySeq += 1;
  return `evt-${Date.now()}-${entrySeq}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function deriveHeartbeatBpm(tensionLevel, ending) {
  if (ending === ENDINGS.ESCAPED_WITH_EVIDENCE) return 82;
  if (ending === ENDINGS.SHUTTER_BREACHED || ending === ENDINGS.WRONG_HANDOFF) return 0;
  return Math.round(74 + (clamp(tensionLevel, 0, 100) / 100) * 84);
}

function deriveIntruderLocation(shutterIntegrity, ending) {
  if (ending === ENDINGS.SHUTTER_BREACHED || ending === ENDINGS.WRONG_HANDOFF) {
    return 'darkroom_door';
  }
  if (shutterIntegrity <= 25) return 'darkroom_door';
  if (shutterIntegrity <= 50) return 'hallway_corridor';
  if (shutterIntegrity <= 75) return 'front_counter';
  return 'alley_shutter';
}

function deriveEmotion(session) {
  if (session.ending === ENDINGS.ESCAPED_WITH_EVIDENCE) return 'relieved';
  if (session.ending === ENDINGS.SHUTTER_BREACHED || session.ending === ENDINGS.WRONG_HANDOFF) {
    return 'panicked';
  }
  if (session.stealthActive) return 'whispering';
  if (session.shutterIntegrity <= 25 || session.tensionLevel >= 78) return 'panicked';
  if (session.deadboltLocked || session.cluesFound.safe_unlocked) return 'focused';
  return 'whispering';
}

export function createCallSession({ callSid, from = '+15550199', to = '+15550107', mode = 'story-engine' } = {}) {
  const sid = callSid || `CA-DARKROOM-${Date.now().toString(36).toUpperCase()}`;
  const session = {
    callSid: sid,
    from,
    to,
    mode,
    status: 'active',
    startedAt: new Date().toISOString(),
    endedAt: null,
    turnCount: 0,
    maxTensionTurns: MAX_TENSION_TURNS,
    tensionLevel: 38,
    shutterIntegrity: 100,
    npcEmotion: 'whispering',
    deadboltLocked: false,
    stealthActive: false,
    marcusLocation: 'enlarger_bench',
    intruderLocation: 'alley_shutter',
    dtmfBuffer: '',
    cluesFound: {
      receipt_code: false,
      darkroom_negative: false,
      safe_unlocked: false,
      police_dispatch: false,
    },
    ending: null,
    bargeInCount: 0,
    stealthSaves: 0,
    lastShutterImpact: null,
    pendingInterrupt: null,
    streamGeneration: 0,
    transcript: [],
  };

  appendTranscript(session, {
    role: 'npc',
    text: WELCOME_GREETING,
    emotion: 'whispering',
  });

  return session;
}

export function appendTranscript(session, { role, text, emotion = session.npcEmotion, interrupted = false, meta = null }) {
  const entry = {
    id: nextEntryId(),
    role,
    text,
    emotion,
    interrupted,
    meta,
    timestamp: new Date().toISOString(),
  };
  session.transcript.push(entry);
  if (session.transcript.length > 80) {
    session.transcript.shift();
  }
  return entry;
}

export function hasCoreEvidence(session) {
  const c = session.cluesFound;
  return Boolean(c.receipt_code && c.darkroom_negative && c.safe_unlocked);
}

export function serializeSession(session) {
  const cluesCount = ['receipt_code', 'darkroom_negative', 'safe_unlocked'].filter(
    (k) => session.cluesFound[k]
  ).length;

  return {
    callSid: session.callSid,
    from: session.from,
    to: session.to,
    mode: session.mode,
    status: session.status,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    turnCount: session.turnCount,
    maxTensionTurns: session.maxTensionTurns,
    tensionLevel: session.tensionLevel,
    heartbeatBpm: deriveHeartbeatBpm(session.tensionLevel, session.ending),
    shutterIntegrity: session.shutterIntegrity,
    npcEmotion: session.npcEmotion,
    deadboltLocked: session.deadboltLocked,
    stealthActive: session.stealthActive,
    marcusLocation: session.marcusLocation,
    intruderLocation: session.intruderLocation,
    dtmfBuffer: session.dtmfBuffer,
    cluesFound: { ...session.cluesFound },
    cluesCollectedCount: cluesCount,
    allCoreEvidenceSecured: hasCoreEvidence(session),
    ending: session.ending,
    bargeInCount: session.bargeInCount,
    stealthSaves: session.stealthSaves,
    lastShutterImpact: session.lastShutterImpact,
    transcript: session.transcript.slice(-40),
  };
}

function getNextHint(session) {
  const c = session.cluesFound;
  if (!c.receipt_code && !c.darkroom_negative) {
    return "Should I check the enlarger bench for the safe receipt code, or check the red-light fixer sink negatives?";
  }
  if (!c.receipt_code) {
    return "I still need the four-digit safe code—want me to check the order ticket under the enlarger bench?";
  }
  if (!c.darkroom_negative) {
    return "We still need the forged ledger negatives hanging over the red-light fixer sink!";
  }
  if (!c.safe_unlocked) {
    return "Punch 0-3-1-9 into your phone keypad right now so I can pop open the wall safe and grab the Bad Sector 0714 drive!";
  }
  return "We've got all three pieces of evidence! Press 9 on your keypad—or tell me to patch Precinct 07 Dispatch right now!";
}

/**
 * Apply an intruder crowbar strike against the shop's metal roller shutter.
 * Respects stealth silence (`*`) and deadbolt reinforcement.
 */
function applyIntrusionWave(session, { baseDamage = null, extraTension = 0, forceDamage = false } = {}) {
  session.turnCount += 1;

  if (session.stealthActive && !forceDamage) {
    session.stealthActive = false;
    session.stealthSaves += 1;
    session.tensionLevel = clamp(session.tensionLevel - 4, 22, 95);
    session.lastShutterImpact = {
      turn: session.turnCount,
      damage: 0,
      blockedByStealth: true,
      shutterIntegrity: session.shutterIntegrity,
      timestamp: new Date().toISOString(),
    };
    return {
      damaged: false,
      blockedByStealth: true,
      damage: 0,
      breached: false,
      soundCue: "Wait—heavy boots just stopped outside the glass... he listened, didn't hear a sound, and walked back toward the counter.",
    };
  }

  const damage = baseDamage !== null ? baseDamage : session.deadboltLocked ? 15 : 25;
  session.shutterIntegrity = clamp(session.shutterIntegrity - damage, 0, 100);
  session.tensionLevel = clamp(
    session.tensionLevel + (session.deadboltLocked ? 12 : 18) + extraTension,
    0,
    100
  );
  session.intruderLocation = deriveIntruderLocation(session.shutterIntegrity, session.ending);
  session.lastShutterImpact = {
    turn: session.turnCount,
    damage,
    blockedByStealth: false,
    shutterIntegrity: session.shutterIntegrity,
    timestamp: new Date().toISOString(),
  };

  if (session.shutterIntegrity <= 0) {
    session.ending = ENDINGS.SHUTTER_BREACHED;
    session.status = 'ended';
    session.endedAt = new Date().toISOString();
    session.tensionLevel = 100;
    session.npcEmotion = 'panicked';
    session.intruderLocation = 'darkroom_door';
    return {
      damaged: true,
      blockedByStealth: false,
      damage,
      breached: true,
      soundCue: '',
    };
  }

  let soundCue = '';
  if (session.shutterIntegrity <= 25) {
    soundCue = `God, another metal crack—the shutter's down to ${session.shutterIntegrity} percent, I can see his flashlight beam under the door!`;
  } else if (session.shutterIntegrity <= 50) {
    soundCue = `Clang—he just forced the front latch! Shutter's down to ${session.shutterIntegrity} percent and he's coming down the hallway!`;
  } else {
    soundCue = `Did you hear that screech? Crowbar just bent the alley shutter to ${session.shutterIntegrity} percent!`;
  }

  return {
    damaged: true,
    blockedByStealth: false,
    damage,
    breached: false,
    soundCue,
  };
}

function classifyCallerIntent(rawText) {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();

  // 1. Check deadbolt / lock barricade BEFORE wrong-handoff ("lock the door" vs "unlock/open the door")
  if (
    /\b(deadbolt|dead bolt|bolt the door|slide the bolt|throw the bolt|lock the door|lock the darkroom|barricade|brace the door|wedge the door|lock up)\b/i.test(
      lower
    ) &&
    !/\b(unlock|unbolt|open)\b/i.test(lower)
  ) {
    return 'deadbolt';
  }

  // 2. Wrong Handoff twist ending (surrender / open door / trust Boss Vance)
  if (
    /\b(open the door|unlock the door|unbolt|let him in|hand it over|hand over|give (him|them|vance|the boss)|surrender|trust (vance|mr\.?\s*vance|your boss|the boss|the night manager)|give up|turn yourself in)\b/i.test(
      lower
    )
  ) {
    return 'wrong_handoff';
  }

  // 3. Stealth / Silence command
  if (
    /\b(be quiet|stay quiet|keep quiet|silence|shh+|hush|shut up|don't make a sound|freeze|hide|kill the light|turn off the light|lights out|hold your breath|stop breathing|footsteps)\b/i.test(
      lower
    )
  ) {
    return 'stealth';
  }

  // 4. Police Dispatch / Escape
  if (
    /\b(police|911|dispatch|precinct|cops|sirens?|call for help|patch (me|us|the line|dispatch|911)|escape|vent|hatch|get out of there|run)\b/i.test(
      lower
    )
  ) {
    return 'dispatch_police';
  }

  // 5. Direct spoken safe code 0319
  if (/(0\s*[- ]?\s*3\s*[- ]?\s*1\s*[- ]?\s*9|zero\s+three\s+one\s+nine|oh\s+three\s+one\s+nine)/i.test(lower)) {
    return 'speak_safe_code';
  }

  // 6. Red-light sink / negatives / forged policy ledger #0419
  if (
    /\b(sink|fixer|negative|negatives|film|strip|drying|rack|safelight|red light|ledger|policy|0419|bath|wash|contact sheet|hanging)\b/i.test(
      lower
    )
  ) {
    return 'find_negative';
  }

  // 7. Enlarger bench / receipt / safe code
  if (
    /\b(receipt|code|combo|combination|enlarger|desk|bench|tray|ticket|order|drawer|easel|note|paper|safe code)\b/i.test(
      lower
    )
  ) {
    return 'find_receipt_code';
  }

  // 8. Wall safe / Bad Sector 0714 drive
  if (/\b(safe|vault|wall safe|keypad|hard drive|drive|sector|0714|lockbox)\b/i.test(lower)) {
    return 'inspect_safe';
  }

  // 9. Room description / status inquiry
  if (/\b(where|what do you see|look around|status|report|help|what's in|what is in|darkroom|how close|shutter)\b/i.test(lower)) {
    return 'describe_room';
  }

  return 'general_probe';
}

function buildBreachSpeech(session, wasInterrupted) {
  const prefix = wasInterrupted ? "Wait—no time—" : "";
  return `${prefix}Oh God, the alley shutter just tore off the rail! Heavy boots right outside—the door frame's splitting! Listen to me—Policy 0419 and Bad Sector 0714, tell Precinct 07 it was Vance—he's coming through—!`;
}

function buildVictorySpeech(session, viaDtmf = false) {
  const lead = viaDtmf
    ? "Nine confirmed—tone just patched straight through to Precinct 07 Dispatch!"
    : "Patching Precinct 07 Dispatch on line two right now!";
  return `${lead} I've got the Bad Sector 0714 drive and the forged Policy 0419 negatives sealed inside my waterproof film canister. Wait—listen! Sirens echoing down the rain-soaked alley! The footsteps outside just bolted back toward the street! I'm unlatching the rear vent hatch—you just saved my life!`;
}

/**
 * Record a mid-sentence barge-in interrupt from Twilio ConversationRelay.
 */
export function recordInterrupt(session, { utteranceUntilInterrupt = '', durationUntilInterruptMs = 0 } = {}) {
  session.bargeInCount += 1;
  session.pendingInterrupt = {
    utteranceUntilInterrupt: String(utteranceUntilInterrupt || '').trim(),
    durationUntilInterruptMs: Number(durationUntilInterruptMs) || 0,
    timestamp: new Date().toISOString(),
  };

  // Mark the most recent NPC transcript entry as interrupted
  for (let i = session.transcript.length - 1; i >= 0; i -= 1) {
    if (session.transcript[i].role === 'npc') {
      session.transcript[i].interrupted = true;
      if (utteranceUntilInterrupt && utteranceUntilInterrupt.trim().length > 0) {
        session.transcript[i].text = `${utteranceUntilInterrupt.trim()}— [INTERRUPTED]`;
      }
      break;
    }
  }

  return session.pendingInterrupt;
}

/**
 * Process a caller voice prompt and advance the Darkroom Line 07 state machine.
 */
export function processVoicePrompt(session, voicePrompt) {
  const callerText = String(voicePrompt || '').trim();
  const interruptCtx = session.pendingInterrupt;
  session.pendingInterrupt = null;
  const wasInterrupted = Boolean(interruptCtx);
  const utteranceUntilInterrupt = interruptCtx?.utteranceUntilInterrupt || '';

  appendTranscript(session, {
    role: 'caller',
    text: callerText || '(static on the line)',
    emotion: session.npcEmotion,
    meta: wasInterrupted ? { bargeIn: true, utteranceUntilInterrupt } : null,
  });

  if (session.ending) {
    return {
      intent: 'ended',
      text: '',
      canonBeat: 'Call already ended.',
      ending: session.ending,
      shouldEndCall: true,
      wasInterrupted,
      utteranceUntilInterrupt,
      shutterImpact: null,
      clueUnlocked: null,
    };
  }

  const intent = classifyCallerIntent(callerText);
  let speech = '';
  let canonBeat = '';
  let clueUnlocked = null;
  let shutterImpact = null;

  switch (intent) {
    case 'deadbolt': {
      session.marcusLocation = 'darkroom_door';
      if (!session.deadboltLocked) {
        session.deadboltLocked = true;
        session.tensionLevel = clamp(session.tensionLevel - 8, 22, 95);
        session.npcEmotion = 'focused';
        const lead = wasInterrupted
          ? "Okay, okay—stopping right now, sliding the steel deadbolt!"
          : "Smart call—crossing to the darkroom door and throwing the heavy steel deadbolt!";
        speech = `${lead} Clack—it's bolted solid. That'll slow him down if he gets past the alley shutter. ${getNextHint(session)}`;
        canonBeat = `Marcus immediately stops and throws the heavy darkroom deadbolt. Shutter is reinforced (${session.shutterIntegrity}%). Ask caller what to check next.`;
      } else {
        session.tensionLevel = clamp(session.tensionLevel - 2, 22, 95);
        speech = `${wasInterrupted ? 'Got it—' : ''}The steel deadbolt's already locked tight and holding! ${getNextHint(session)}`;
        canonBeat = `Deadbolt is already locked. Remind caller of remaining clues.`;
      }
      break;
    }

    case 'wrong_handoff': {
      session.marcusLocation = 'darkroom_door';
      session.intruderLocation = 'darkroom_door';
      session.ending = ENDINGS.WRONG_HANDOFF;
      session.status = 'ended';
      session.endedAt = new Date().toISOString();
      session.tensionLevel = 100;
      session.npcEmotion = 'panicked';
      const lead = wasInterrupted ? "Wait—if you're sure, I'm stopping and unbolting it—" : "Are you sure? Maybe Vance really did send night security—";
      speech = `${lead} I'm sliding the latch back now. Hey, I've got the Policy 0419 negatives and the drive—wait. That's not security. Why are you holding a crowbar? Vance sent you to burn the 0714 drive—no, get back—!`;
      canonBeat = 'TWIST ENDING WRONG_HANDOFF: Marcus unbolts the door trusting Boss Vance, realizes Vance sent the intruder to erase Policy #0419, and the line cuts dead.';
      break;
    }

    case 'stealth': {
      session.stealthActive = true;
      session.npcEmotion = 'whispering';
      session.tensionLevel = clamp(session.tensionLevel - 10, 18, 95);
      const lead = wasInterrupted ? "Shhh—stopping cold, killing the safelight." : "Shhh—clicking off the red enlarger bulb and ducking behind the chemical tank.";
      speech = `${lead} I'm holding my breath. The next sweep down the hall won't give us away. Whisper our next move—or punch digits on your keypad.`;
      canonBeat = 'Marcus kills the light and enters stealth silence; next intruder wave will be absorbed with 0% shutter loss.';
      break;
    }

    case 'find_receipt_code': {
      session.marcusLocation = 'enlarger_bench';
      const firstTime = !session.cluesFound.receipt_code;
      session.cluesFound.receipt_code = true;
      if (firstTime) clueUnlocked = 'receipt_code';
      shutterImpact = applyIntrusionWave(session);

      if (shutterImpact.breached) {
        speech = buildBreachSpeech(session, wasInterrupted);
        canonBeat = 'SHUTTER_BREACHED while checking the enlarger bench.';
      } else {
        const lead = wasInterrupted ? "Got it—dropping everything, checking the enlarger bench!" : "I'm at the enlarger bench under the red bulb—";
        const findLine = firstTime
          ? "Wait, under the easel tray! A soaked develop-order ticket stamped 0-3-1-9—March 19th, the night of the warehouse fire! That's the four-digit code for the wall safe!"
          : "I've still got that soaked order ticket right here—safe code is 0-3-1-9.";
        const cue = shutterImpact.soundCue ? ` ${shutterImpact.soundCue}` : '';
        speech = `${lead} ${findLine}${cue} ${getNextHint(session)}`;
        canonBeat = `Found Safe Dial Code 0319 on develop-order ticket under enlarger bench. Shutter now ${session.shutterIntegrity}%. Tell caller to dial 0-3-1-9 on keypad or check remaining clues.`;
      }
      break;
    }

    case 'find_negative': {
      session.marcusLocation = 'red_safelight_sink';
      const firstTime = !session.cluesFound.darkroom_negative;
      session.cluesFound.darkroom_negative = true;
      if (firstTime) clueUnlocked = 'darkroom_negative';
      shutterImpact = applyIntrusionWave(session);

      if (shutterImpact.breached) {
        speech = buildBreachSpeech(session, wasInterrupted);
        canonBeat = 'SHUTTER_BREACHED while inspecting the red-light fixer sink.';
      } else {
        const lead = wasInterrupted ? "Copy—moving straight to the red-light fixer sink!" : "Reaching above the fixer sink under the red safelight—";
        const findLine = firstTime
          ? "My hands are shaking—this hanging 35-millimeter negative strip is Starlight's Forged Policy Ledger number 0419! Someone altered the fire valuation stamps before the audit!"
          : "I already tucked the Forged Policy Ledger 0419 negatives into my coat pocket.";
        const cue = shutterImpact.soundCue ? ` ${shutterImpact.soundCue}` : '';
        speech = `${lead} ${findLine}${cue} ${getNextHint(session)}`;
        canonBeat = `Found Forged Policy Ledger #0419 on 35mm negatives over the red-light sink. Shutter now ${session.shutterIntegrity}%. Guide caller to remaining steps.`;
      }
      break;
    }

    case 'speak_safe_code': {
      session.marcusLocation = 'wall_safe';
      if (!session.cluesFound.safe_unlocked) {
        session.cluesFound.safe_unlocked = true;
        clueUnlocked = 'safe_unlocked';
        session.dtmfBuffer = '';
        session.tensionLevel = clamp(session.tensionLevel - 12, 20, 95);
        session.npcEmotion = 'focused';
        const lead = wasInterrupted ? "Okay, punching 0-3-1-9 right now—" : "Dialing 0-3-1-9 into the wall safe—";
        speech = `${lead} Green LED—click! The safe popped open! Inside is the Bad Sector 0714 hard drive wrapped in anti-static foil! ${getNextHint(session)}`;
        canonBeat = `Safe unlocked with 0319! Secured Bad Sector 0714 Drive. Guide caller to remaining clues or pressing 9 for Precinct 07 Dispatch.`;
      } else {
        speech = `The wall safe is already open and I've got the Bad Sector 0714 drive tight in my jacket! ${getNextHint(session)}`;
        canonBeat = `Safe already unlocked with Bad Sector 0714 Drive secured.`;
      }
      break;
    }

    case 'inspect_safe': {
      session.marcusLocation = 'wall_safe';
      if (session.cluesFound.safe_unlocked) {
        speech = `${wasInterrupted ? 'Right—' : ''}The wall safe is already cracked open and the Bad Sector 0714 drive is in my hand! ${getNextHint(session)}`;
        canonBeat = `Safe is already open. Guide caller to remaining steps.`;
      } else if (session.cluesFound.receipt_code) {
        speech = `${wasInterrupted ? 'Okay, right by the safe—' : "I'm kneeling by the darkroom wall safe—"}it's got a four-digit keypad wired to the studio buzzer. Punch 0-3-1-9 right on your phone keypad and I'll mirror every beep!`;
        canonBeat = `At wall safe; remind caller to punch 0-3-1-9 on their phone keypad via DTMF.`;
      } else {
        shutterImpact = applyIntrusionWave(session);
        if (shutterImpact.breached) {
          speech = buildBreachSpeech(session, wasInterrupted);
          canonBeat = 'SHUTTER_BREACHED while checking the locked safe without a code.';
        } else {
          speech = `I'm by the wall safe, but it's sealed behind a four-digit electronic lock—I can't guess it blindly or the error buzzer will give me away! ${shutterImpact.soundCue} Check the enlarger bench for the order ticket first!`;
          canonBeat = `Safe needs a 4-digit code; intruder struck shutter (${session.shutterIntegrity}%). Suggest checking enlarger bench.`;
        }
      }
      break;
    }

    case 'dispatch_police': {
      if (hasCoreEvidence(session)) {
        session.cluesFound.police_dispatch = true;
        clueUnlocked = 'police_dispatch';
        session.marcusLocation = 'fire_escape_vent';
        session.ending = ENDINGS.ESCAPED_WITH_EVIDENCE;
        session.status = 'ended';
        session.endedAt = new Date().toISOString();
        session.tensionLevel = 16;
        session.npcEmotion = 'relieved';
        speech = buildVictorySpeech(session, false);
        canonBeat = 'TRUE VICTORY ESCAPED_WITH_EVIDENCE: Police dispatched, sirens drive off intruder, Marcus escapes through rear vent with all evidence.';
      } else {
        shutterImpact = applyIntrusionWave(session);
        if (shutterImpact.breached) {
          speech = buildBreachSpeech(session, wasInterrupted);
          canonBeat = 'SHUTTER_BREACHED before evidence could be secured for dispatch.';
        } else {
          speech = `Wait—if we call Precinct 07 before I grab all three pieces of proof, Vance's people will torch the lab before a patrol car turns the corner! ${shutterImpact.soundCue} ${getNextHint(session)}`;
          canonBeat = `Not all 3 clues secured yet; urge caller to secure missing clues first.`;
        }
      }
      break;
    }

    case 'describe_room':
    case 'general_probe':
    default: {
      shutterImpact = applyIntrusionWave(session);
      if (shutterImpact.breached) {
        speech = buildBreachSpeech(session, wasInterrupted);
        canonBeat = 'SHUTTER_BREACHED after 4 tension turns.';
      } else {
        const lead = wasInterrupted
          ? "Hold on—I stopped talking, I'm listening!"
          : "I'm crouched under the red safelight trying not to breathe too loud.";
        const roomGuide = !session.deadboltLocked
          ? "The darkroom door's steel deadbolt isn't even slid yet, and I can see the enlarger bench, the red-light fixer sink, and the wall safe."
          : "The deadbolt is holding for now, and I can reach the enlarger bench, the red-light fixer sink, or the wall safe.";
        speech = `${lead} ${shutterImpact.soundCue} ${roomGuide} ${getNextHint(session)}`;
        canonBeat = `Describe darkroom layout and pressure from shutter at ${session.shutterIntegrity}%. Prompt caller to pick next action.`;
      }
      break;
    }
  }

  session.npcEmotion = deriveEmotion(session);

  return {
    intent,
    text: speech,
    canonBeat,
    ending: session.ending,
    shouldEndCall: Boolean(session.ending),
    wasInterrupted,
    utteranceUntilInterrupt,
    shutterImpact,
    clueUnlocked,
  };
}

/**
 * Process a tactile Twilio ConversationRelay DTMF keypad digit (`0-9`, `*`, `#`).
 */
export function processDtmfDigit(session, rawDigit) {
  const digit = String(rawDigit ?? '').trim();

  if (session.ending) {
    return {
      digit,
      action: 'ignored_ended',
      text: '',
      ending: session.ending,
      shouldEndCall: true,
      clueUnlocked: null,
      shutterImpact: null,
      interruptSpeech: false,
    };
  }

  appendTranscript(session, {
    role: 'dtmf',
    text: `KEYPAD [ ${digit} ]`,
    emotion: session.npcEmotion,
    meta: { digit },
  });

  // 1. `*` -> Immediate Stealth Silence Protocol
  if (digit === '*') {
    session.stealthActive = true;
    session.npcEmotion = 'whispering';
    session.tensionLevel = clamp(session.tensionLevel - 10, 18, 95);
    return {
      digit,
      action: 'stealth_silence',
      text: "Shhh... got your star signal. Killed the enlarger bulb and dropped flat behind the sink. Heavy footsteps just paused right outside the glass... he didn't hear us. Tell me our next move.",
      ending: null,
      shouldEndCall: false,
      clueUnlocked: null,
      shutterImpact: null,
      interruptSpeech: true,
    };
  }

  // 2. `#` -> Clear safe combination buffer
  if (digit === '#') {
    session.dtmfBuffer = '';
    return {
      digit,
      action: 'clear_buffer',
      text: "Okay, reset the safe keypad back to zero. Punch four digits when you're ready.",
      ending: null,
      shouldEndCall: false,
      clueUnlocked: null,
      shutterImpact: null,
      interruptSpeech: false,
    };
  }

  // 3. `9` -> Precinct 07 Dispatch once safe is unlocked (or all 3 core clues ready)
  if (digit === '9' && session.dtmfBuffer.length === 0 && (hasCoreEvidence(session) || session.cluesFound.safe_unlocked)) {
    if (hasCoreEvidence(session)) {
      session.cluesFound.police_dispatch = true;
      session.marcusLocation = 'fire_escape_vent';
      session.ending = ENDINGS.ESCAPED_WITH_EVIDENCE;
      session.status = 'ended';
      session.endedAt = new Date().toISOString();
      session.tensionLevel = 16;
      session.npcEmotion = 'relieved';
      return {
        digit,
        action: 'police_dispatch',
        text: buildVictorySpeech(session, true),
        ending: ENDINGS.ESCAPED_WITH_EVIDENCE,
        shouldEndCall: true,
        clueUnlocked: 'police_dispatch',
        shutterImpact: null,
        interruptSpeech: true,
      };
    }

    return {
      digit,
      action: 'dispatch_not_ready',
      text: `Hold on—I can't patch Precinct 07 yet! ${getNextHint(session)}`,
      ending: null,
      shouldEndCall: false,
      clueUnlocked: null,
      shutterImpact: null,
      interruptSpeech: false,
    };
  }

  // 4. Digits 0-9 -> Accumulate 4-digit Wall Safe Combination
  if (/^[0-9]$/.test(digit)) {
    if (session.cluesFound.safe_unlocked) {
      return {
        digit,
        action: 'safe_already_open',
        text: `The wall safe's already wide open—I've got the Bad Sector 0714 drive! ${getNextHint(session)}`,
        ending: null,
        shouldEndCall: false,
        clueUnlocked: null,
        shutterImpact: null,
        interruptSpeech: false,
      };
    }

    session.dtmfBuffer = (session.dtmfBuffer + digit).slice(0, 4);
    session.marcusLocation = 'wall_safe';

    // Intermediate digits 1..3: silent keypad beep so caller can dial 0-3-1-9 smoothly without speech collisions
    if (session.dtmfBuffer.length < 4) {
      return {
        digit,
        action: 'dtmf_buffered',
        buffer: session.dtmfBuffer,
        text: '',
        ending: null,
        shouldEndCall: false,
        clueUnlocked: null,
        shutterImpact: null,
        interruptSpeech: false,
      };
    }

    const enteredCode = session.dtmfBuffer;
    session.dtmfBuffer = '';

    if (enteredCode === SAFE_CODE) {
      session.cluesFound.safe_unlocked = true;
      session.tensionLevel = clamp(session.tensionLevel - 14, 18, 95);
      session.npcEmotion = deriveEmotion(session);
      return {
        digit,
        action: 'safe_unlocked',
        enteredCode,
        text: `Zero, three, one, nine—green light, click! The wall safe popped open! I've got the Bad Sector 0714 drive wrapped in anti-static foil! ${getNextHint(session)}`,
        ending: null,
        shouldEndCall: false,
        clueUnlocked: 'safe_unlocked',
        shutterImpact: null,
        interruptSpeech: true,
      };
    }

    if (enteredCode === FORGED_LEDGER_CODE) {
      session.tensionLevel = clamp(session.tensionLevel + 5, 0, 100);
      session.npcEmotion = deriveEmotion(session);
      return {
        digit,
        action: 'safe_wrong_ledger_code',
        enteredCode,
        text: "Wait—0419 is the forged insurance policy number on the negatives, not the safe combo! Try the develop-order code from the enlarger bench—0-3-1-9!",
        ending: null,
        shouldEndCall: false,
        clueUnlocked: null,
        shutterImpact: null,
        interruptSpeech: true,
      };
    }

    // Wrong 4-digit combination: loud jam buzzer alerts intruder!
    const impact = applyIntrusionWave(session, { baseDamage: 15, extraTension: 4, forceDamage: true });
    session.npcEmotion = deriveEmotion(session);
    if (impact.breached) {
      return {
        digit,
        action: 'safe_wrong_breach',
        enteredCode,
        text: buildBreachSpeech(session, false),
        ending: ENDINGS.SHUTTER_BREACHED,
        shouldEndCall: true,
        clueUnlocked: null,
        shutterImpact: impact,
        interruptSpeech: true,
      };
    }

    return {
      digit,
      action: 'safe_wrong_code',
      enteredCode,
      text: `Red buzz—${enteredCode.split('').join('-')} jammed the safe lock and he heard the beep! ${impact.soundCue} ${getNextHint(session)}`,
      ending: null,
      shouldEndCall: false,
      clueUnlocked: null,
      shutterImpact: impact,
      interruptSpeech: true,
    };
  }

  return {
    digit,
    action: 'unknown_digit',
    text: '',
    ending: null,
    shouldEndCall: false,
    clueUnlocked: null,
    shutterImpact: null,
    interruptSpeech: false,
  };
}
