import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createApp } from '../server/app.mjs';
import { computeTwilioSignature } from '../server/twiml.mjs';
import { ENDINGS } from '../server/npc-engine.mjs';

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const parsed = JSON.parse(String(raw));
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const w = waiters[i];
        if (w.predicate(parsed, messages)) {
          waiters.splice(i, 1);
          clearTimeout(w.timer);
          w.resolve(parsed);
        }
      }
    });

    ws.once('open', () => {
      resolve({
        ws,
        messages,
        sendJson(obj) {
          ws.send(JSON.stringify(obj));
        },
        waitFor(predicate, timeoutMs = 4000) {
          const existing = messages.find((m) => predicate(m, messages));
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const idx = waiters.findIndex((x) => x.timer === timer);
              if (idx >= 0) waiters.splice(idx, 1);
              rej(new Error(`Timed out waiting for WS message (${messages.length} received)`));
            }, timeoutMs);
            waiters.push({ predicate, resolve: res, timer });
          });
        },
        waitForTurnComplete(startIndex = messages.length, timeoutMs = 4000) {
          return new Promise((res, rej) => {
            const check = () => {
              const slice = messages.slice(startIndex);
              const doneIdx = slice.findIndex((m) => m.type === 'text' && m.last === true);
              if (doneIdx >= 0) {
                const turnFrames = slice.slice(0, doneIdx + 1);
                const fullText = turnFrames
                  .filter((m) => m.type === 'text')
                  .map((m) => m.token || '')
                  .join('');
                return { frames: turnFrames, fullText };
              }
              return null;
            };

            const immediate = check();
            if (immediate) {
              res(immediate);
              return;
            }

            const timer = setTimeout(() => {
              const idx = waiters.findIndex((x) => x.timer === timer);
              if (idx >= 0) waiters.splice(idx, 1);
              rej(new Error('Timed out waiting for last:true text frame'));
            }, timeoutMs);

            waiters.push({
              predicate: () => Boolean(check()),
              resolve: () => res(check()),
              timer,
            });
          });
        },
        async close() {
          if (ws.readyState === WebSocket.CLOSED) return;
          await new Promise((res) => {
            ws.once('close', res);
            ws.close();
          });
        },
      });
    });

    ws.once('error', reject);
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('1. POST /twiml generates valid ConversationRelay XML & enforces constant-time HMAC-SHA1 signature', async (t) => {
  const authToken = 'test-twilio-auth-token-darkroom-07';
  const publicUrl = 'https://darkroom-line07.example.com';

  const app = createApp({
    port: 0,
    host: '127.0.0.1',
    publicUrl,
    twilioAuthToken: authToken,
    validateSignature: true,
    streamChunkMs: 2,
  });

  const { port } = await app.start(0, '127.0.0.1');
  t.after(() => app.close());

  const params = {
    CallSid: 'CA00000000000000000000000000000007',
    From: '+14155550199',
    To: '+14155550107',
  };
  const body = new URLSearchParams(params).toString();

  // Missing signature -> 403
  const resNoSig = await fetch(`http://127.0.0.1:${port}/twiml`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  assert.equal(resNoSig.status, 403);

  // Tampered signature -> 403
  const resBadSig = await fetch(`http://127.0.0.1:${port}/twiml`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Twilio-Signature': 'INVALID_SIGNATURE_BASE64==',
    },
    body,
  });
  assert.equal(resBadSig.status, 403);

  // Valid HMAC-SHA1 signature -> 200 TwiML
  const validSig = computeTwilioSignature({
    authToken,
    url: `${publicUrl}/twiml`,
    params,
  });

  const resOk = await fetch(`http://127.0.0.1:${port}/twiml`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Twilio-Signature': validSig,
    },
    body,
  });
  assert.equal(resOk.status, 200);
  assert.match(resOk.headers.get('content-type') || '', /application\/xml/i);

  const xml = await resOk.text();
  assert.match(xml, /<Response>/);
  assert.match(xml, /<Connect>/);
  assert.match(xml, /<ConversationRelay /);
  assert.match(xml, /url="wss:\/\/darkroom-line07\.example\.com\/ws\/conversation"/);
  assert.match(xml, /interruptible="true"/);
  assert.match(xml, /ttsProvider="ElevenLabs"/);
  assert.match(xml, /dtmfDetection="true"/);
  assert.match(xml, /welcomeGreeting="[^"]*Marcus at Starlight Photo Lab/);
});

test('2. ConversationRelay setup -> prompt -> streamed NPC tokens & receipt code clue discovery', async (t) => {
  const app = createApp({ port: 0, host: '127.0.0.1', streamChunkMs: 2 });
  const { port } = await app.start(0, '127.0.0.1');
  t.after(() => app.close());

  const relay = await openWs(`ws://127.0.0.1:${port}/ws/conversation`);
  t.after(() => relay.close());

  const callSid = 'CA-TEST-FLOW-01';
  relay.sendJson({ type: 'setup', callSid, from: '+14155550111', to: '+14155550107' });

  const startIdx = relay.messages.length;
  relay.sendJson({
    type: 'prompt',
    voicePrompt: 'Check the enlarger bench tray for the safe receipt code!',
    lang: 'en-US',
    last: true,
  });

  const turn = await relay.waitForTurnComplete(startIdx);
  assert.ok(turn.frames.length >= 3, 'Should stream multiple token chunks before last:true');
  assert.equal(turn.frames[turn.frames.length - 1].last, true);
  assert.match(turn.fullText, /0-3-1-9|0319/i);

  const res = await fetch(`http://127.0.0.1:${port}/api/session/${callSid}`);
  const { state } = await res.json();
  assert.equal(state.cluesFound.receipt_code, true);
  assert.equal(state.shutterIntegrity, 75);
  assert.equal(state.turnCount, 1);
});

test('3. Mid-sentence barge-in interrupt leaks 0 stale tokens and triggers in-character deadbolt reaction', async (t) => {
  // Slow chunk cadence so we deterministically interrupt mid-stream
  const app = createApp({ port: 0, host: '127.0.0.1', streamChunkMs: 45 });
  const { port } = await app.start(0, '127.0.0.1');
  t.after(() => app.close());

  const relay = await openWs(`ws://127.0.0.1:${port}/ws/conversation`);
  t.after(() => relay.close());

  const callSid = 'CA-TEST-BARGEIN-02';
  relay.sendJson({ type: 'setup', callSid });

  // Kick off a verbose room-description turn
  relay.sendJson({
    type: 'prompt',
    voicePrompt: 'Look around the darkroom and tell me everything you see.',
    last: true,
  });

  // Wait until at least 2 streamed chunks arrive (Marcus is actively mid-sentence)
  await relay.waitFor((_m, all) => all.filter((x) => x.type === 'text' && !x.last).length >= 2);

  // Fire Twilio ConversationRelay mid-sentence interrupt
  relay.sendJson({
    type: 'interrupt',
    utteranceUntilInterrupt: "I'm crouched under the red safelight—",
    durationUntilInterruptMs: 650,
  });

  // Small settle window for the server to process the WebSocket interrupt frame, then verify 0 stale tokens arrive!
  await delay(15);
  const countAtInterrupt = relay.messages.length;
  await delay(220);
  const countAfterWait = relay.messages.length;

  assert.equal(
    countAfterWait,
    countAtInterrupt,
    `Expected 0 stale tokens after interrupt, but got ${countAfterWait - countAtInterrupt}`
  );
  assert.equal(
    relay.messages.some((m) => m.type === 'text' && m.last === true),
    false,
    'Aborted turn must NOT emit stale last:true frame'
  );

  // Now send the caller's urgent barge-in instruction
  const nextStartIdx = relay.messages.length;
  relay.sendJson({
    type: 'prompt',
    voicePrompt: 'Wait—stop checking the desk, lock the deadbolt first!',
    last: true,
  });

  const reaction = await relay.waitForTurnComplete(nextStartIdx, 6000);
  assert.match(reaction.fullText, /stopping|deadbolt|bolted/i);

  const res = await fetch(`http://127.0.0.1:${port}/api/session/${callSid}`);
  const { state } = await res.json();
  assert.equal(state.deadboltLocked, true);
  assert.equal(state.bargeInCount, 1);
  assert.equal(state.marcusLocation, 'darkroom_door');
});

test('4. Tactile 4-digit DTMF safe unlock (0-3-1-9), wrong-code jam penalty, and * stealth silence protection', async (t) => {
  const app = createApp({ port: 0, host: '127.0.0.1', streamChunkMs: 2 });
  const { port } = await app.start(0, '127.0.0.1');
  t.after(() => app.close());

  const relay = await openWs(`ws://127.0.0.1:${port}/ws/conversation`);
  t.after(() => relay.close());

  const callSid = 'CA-TEST-DTMF-03';
  relay.sendJson({ type: 'setup', callSid });

  // A) Press '*' for Silence Stealth Protocol
  let idx = relay.messages.length;
  relay.sendJson({ type: 'dtmf', digit: '*' });
  const stealthTurn = await relay.waitForTurnComplete(idx);
  assert.match(stealthTurn.fullText, /shhh|silent|star signal|footsteps/i);

  // Perform a noisy search while stealth is armed -> 0% shutter integrity damage!
  idx = relay.messages.length;
  relay.sendJson({ type: 'prompt', voicePrompt: 'Check the red-light fixer sink negatives.', last: true });
  const sinkTurn = await relay.waitForTurnComplete(idx);
  assert.match(sinkTurn.fullText, /0419/i);

  let state = (await (await fetch(`http://127.0.0.1:${port}/api/session/${callSid}`)).json()).state;
  assert.equal(state.cluesFound.darkroom_negative, true);
  assert.equal(state.shutterIntegrity, 100, 'Stealth * must absorb the next intruder strike with 0% shutter loss');
  assert.equal(state.stealthSaves, 1);

  // B) Dial wrong 4-digit code (9-9-9-9) -> buzzer penalty (-15% integrity)
  idx = relay.messages.length;
  for (const d of ['9', '9', '9', '9']) {
    relay.sendJson({ type: 'dtmf', digit: d });
  }
  const wrongTurn = await relay.waitForTurnComplete(idx);
  assert.match(wrongTurn.fullText, /jammed|red buzz/i);

  state = (await (await fetch(`http://127.0.0.1:${port}/api/session/${callSid}`)).json()).state;
  assert.equal(state.cluesFound.safe_unlocked, false);
  assert.equal(state.shutterIntegrity, 85);

  // C) Dial correct 4-digit safe combination (0-3-1-9) -> unlocks Bad Sector 0714 Drive!
  idx = relay.messages.length;
  for (const d of ['0', '3', '1', '9']) {
    relay.sendJson({ type: 'dtmf', digit: d });
  }
  const unlockTurn = await relay.waitForTurnComplete(idx);
  assert.match(unlockTurn.fullText, /0714|safe popped open/i);

  state = (await (await fetch(`http://127.0.0.1:${port}/api/session/${callSid}`)).json()).state;
  assert.equal(state.cluesFound.safe_unlocked, true);
  assert.equal(state.dtmfBuffer, '');
});

test('5. Full True Victory Ending (ESCAPED_WITH_EVIDENCE) emits last:true + end frame & syncs /ws/hud', async (t) => {
  const app = createApp({ port: 0, host: '127.0.0.1', streamChunkMs: 2 });
  const { port } = await app.start(0, '127.0.0.1');
  t.after(() => app.close());

  const hud = await openWs(`ws://127.0.0.1:${port}/ws/hud`);
  t.after(() => hud.close());
  await hud.waitFor((m) => m.type === 'hud_init');

  const relay = await openWs(`ws://127.0.0.1:${port}/ws/conversation`);
  t.after(() => relay.close());

  const callSid = 'CA-TEST-VICTORY-04';
  relay.sendJson({ type: 'setup', callSid });
  await hud.waitFor((m) => m.type === 'call_started' && m.callSid === callSid);

  // Clue 1: Receipt code (0319)
  let idx = relay.messages.length;
  relay.sendJson({ type: 'prompt', voicePrompt: 'Check the enlarger bench receipt.', last: true });
  await relay.waitForTurnComplete(idx);
  await hud.waitFor((m) => m.type === 'clue_unlocked' && m.clue === 'receipt_code');

  // Clue 2: Forged Policy Ledger (#0419)
  idx = relay.messages.length;
  relay.sendJson({ type: 'prompt', voicePrompt: 'Grab the negatives from the red-light sink.', last: true });
  await relay.waitForTurnComplete(idx);
  await hud.waitFor((m) => m.type === 'clue_unlocked' && m.clue === 'darkroom_negative');

  // Clue 3: Unlock Wall Safe via DTMF 0-3-1-9
  idx = relay.messages.length;
  for (const d of ['0', '3', '1', '9']) {
    relay.sendJson({ type: 'dtmf', digit: d });
  }
  await relay.waitForTurnComplete(idx);
  await hud.waitFor((m) => m.type === 'clue_unlocked' && m.clue === 'safe_unlocked');

  // Step 4: Press DTMF 9 to patch Precinct 07 Dispatch -> True Victory Ending!
  idx = relay.messages.length;
  relay.sendJson({ type: 'dtmf', digit: '9' });
  const victoryTurn = await relay.waitForTurnComplete(idx);
  assert.match(victoryTurn.fullText, /precinct 07|sirens|vent hatch/i);

  const endFrame = await relay.waitFor((m) => m.type === 'end');
  const handoff = JSON.parse(endFrame.handoffData);
  assert.equal(handoff.ending, ENDINGS.ESCAPED_WITH_EVIDENCE);
  assert.equal(handoff.cluesFound.receipt_code, true);
  assert.equal(handoff.cluesFound.darkroom_negative, true);
  assert.equal(handoff.cluesFound.safe_unlocked, true);
  assert.equal(handoff.cluesFound.police_dispatch, true);

  const hudEnding = await hud.waitFor((m) => m.type === 'ending_triggered');
  assert.equal(hudEnding.ending, ENDINGS.ESCAPED_WITH_EVIDENCE);
  assert.equal(hudEnding.state.npcEmotion, 'relieved');
});

test('6. Dramatic Endings: SHUTTER_BREACHED (4 tension turns) and WRONG_HANDOFF (twist)', async (t) => {
  const app = createApp({ port: 0, host: '127.0.0.1', streamChunkMs: 2 });
  const { port } = await app.start(0, '127.0.0.1');
  t.after(() => app.close());

  // Ending A: SHUTTER_BREACHED after 4 unshielded turns (100 -> 75 -> 50 -> 25 -> 0)
  const breachRelay = await openWs(`ws://127.0.0.1:${port}/ws/conversation`);
  t.after(() => breachRelay.close());
  breachRelay.sendJson({ type: 'setup', callSid: 'CA-TEST-BREACH-05' });

  for (let i = 0; i < 4; i += 1) {
    const startIdx = breachRelay.messages.length;
    breachRelay.sendJson({ type: 'prompt', voicePrompt: `What do you see right now turn ${i + 1}?`, last: true });
    await breachRelay.waitForTurnComplete(startIdx);
  }
  const breachEnd = await breachRelay.waitFor((m) => m.type === 'end');
  assert.equal(JSON.parse(breachEnd.handoffData).ending, ENDINGS.SHUTTER_BREACHED);

  // Ending B: WRONG_HANDOFF twist ending
  const twistRelay = await openWs(`ws://127.0.0.1:${port}/ws/conversation`);
  t.after(() => twistRelay.close());
  twistRelay.sendJson({ type: 'setup', callSid: 'CA-TEST-TWIST-06' });

  const startIdx = twistRelay.messages.length;
  twistRelay.sendJson({
    type: 'prompt',
    voicePrompt: 'Just open the door and hand the drive over to Mr. Vance.',
    last: true,
  });
  const twistTurn = await twistRelay.waitForTurnComplete(startIdx);
  assert.match(twistTurn.fullText, /vance|crowbar/i);
  const twistEnd = await twistRelay.waitFor((m) => m.type === 'end');
  assert.equal(JSON.parse(twistEnd.handoffData).ending, ENDINGS.WRONG_HANDOFF);
});
