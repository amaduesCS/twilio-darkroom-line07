# Devpost Submission Packet — Darkroom Line 07 (Track 2: The Voice-First NPC)

> **Event:** Twilio Voice AI Hackathon (`$30,000 USD` Cash · Deadline: Jan 25, 2027)
> **Track:** Track 2 — The Voice-First NPC
> **Status:** 100% Submission-Ready (Live HTTPS Deployment · 6/6 Tests Passing · Narrated `< 2.5 min` Demo Video)

---

## Quick Paste Metadata

- **Project Name:** `Darkroom Line 07 — 1999 Photo Lab Mystery Hotline (Voice-First Thriller NPC)`
- **Tagline (Elevator Pitch, ≤ 200 chars):**
  `1999 noir voice-first thriller NPC on Twilio ConversationRelay: guide panicked Marcus Lin via mid-sentence barge-in, tactile phone-keypad DTMF safe puzzles (0-3-1-9), and 3 playable endings.`
- **Live Interactive Demo URL:** `https://ourano.us/mcp?app=darkroom`
  - **Health Check:** `GET https://ourano.us/mcp?app=darkroom&p=/health`
  - **Official Twilio TwiML Webhook:** `POST https://ourano.us/mcp?app=darkroom&p=/twiml`
- **Public Open-Source GitHub Repository (MIT):** `https://github.com/Shah-Limon/twilio-darkroom-line07`
- **Demo Video File (Upload to YouTube / Vimeo / Loom & paste link on Devpost):** `dist/darkroom-line07-demo.mp4` (`1280×720`, 30fps H.264 + 48kHz stereo AAC with atmospheric darkroom rain bed, live call shown within first 10 seconds!)
- **Built With:**
  `twilio-voice`, `twilio-conversationrelay`, `elevenlabs`, `deepgram`, `node.js`, `websockets`, `webaudio-api`, `svg`, `canvas`, `javascript`, `html5`, `css3`

---

## Story (Ready to Paste into Devpost Markdown Editor)

### Inspiration

Most "AI NPCs" are just chatbots wearing a fantasy costume — slow, polite turn-by-turn text boxes stripped of urgency. Real telephone suspense in noir cinema (*The Guilty*, *Phone Booth*, *Rear Window*) lives on **timing, breath, interruption, and tactile pressure**: cutting someone off mid-sentence because you heard footsteps outside their door, whispering to go dark, or punching a 4-digit safe code directly into a telephone keypad while metal scrapes in the dark. We designed **Darkroom Line 07** specifically around **Twilio ConversationRelay's** real-time voice primitives (`interrupt`, `dtmf`, streamed `text` tokens, and `end` handoffs) to create a playable 3-minute 1999 photo-lab thriller where the phone line *is* the game controller.

### What it does

It is **00:42 AM during a 1999 midnight thunderstorm**. When you dial **Darkroom Line 07** (or click **DIAL LINE 07** in the live Companion Noir HUD), you connect to **Marcus Lin (顾明)** — a terrified photo-studio retoucher trapped inside the pitch-red back darkroom of **Starlight Photo Lab** while a crowbar-wielding intruder pries open the alley metal roller shutter outside.

You are the midnight computer-shop technician on the other end of the landline. You have **4 noisy tension turns** before the shutter tears off its track to guide Marcus to **3 hidden pieces of evidence** and get him out alive:

1. **Dynamic Thriller NPC State Machine (`server/npc-engine.mjs`)** — Continuously tracks `shutterIntegrity` (`100% → 0%`), `tensionLevel` (`0..100`), `heartbeatBpm` (`74..158` BPM), `npcEmotion` (`whispering` | `focused` | `panicked` | `relieved`), `deadboltLocked`, `stealthActive`, `marcusLocation`, and `intruderLocation` across Starlight Photo Lab.
2. **True Mid-Sentence Barge-In (`interrupt`) with 0 Leaked Stale Tokens** — Interrupting Marcus mid-sentence (*"Wait—stop checking the desk, lock the deadbolt first!"*) immediately aborts his active speech stream, stamps **`— [INTERRUPTED]`**, flashes **`⚡ BARGE-IN CUT — STREAM ABORTED (0 STALE TOKENS)`**, and causes Marcus to pivot **in character** (*"Okay, okay—stopping right now, sliding the steel deadbolt!"*) — cutting crowbar damage per turn from `25%` to `15%` and bolting the darkroom door on the floorplan radar.
3. **Tactile Phone-Keypad DTMF Puzzles (`dtmfDetection="true"`)**:
   - **`0` `3` `1` `9`**: Physically dial the 4-digit code found on the enlarger bench order ticket to crack open the darkroom wall safe live on the call (recovering the **Bad Sector `0714` Drive**). Wrong 4-digit guesses trigger a loud red jam buzzer (`-15%` shutter integrity)!
   - **`*` (Silence Stealth Protocol)**: Immediately silences Marcus and kills the red enlarger bulb so footsteps pass outside the frosted glass with **0% shutter damage** on the next sweep.
   - **`9` (Precinct 07 Dispatch)**: Patches emergency police dispatch once all 3 clues (`0319`, Forged Ledger `#0419`, Bad Sector `0714`) are secured.
   - **`#`**: Clears the wall-safe keypad buffer.
4. **3 Distinct Playable Voice Endings** — Every ending streams a dramatic finale and cleanly terminates the call with Twilio ConversationRelay's `{ type: "end", handoffData }` frame:
   - **`ESCAPED_WITH_EVIDENCE`** (*True Victory*): All 3 clues secured + Precinct 07 Dispatch patched (`DTMF 9`). Sirens scatter the intruder as Marcus slips out the rear ventilation hatch.
   - **`SHUTTER_BREACHED`** (*Cliffhanger*): Shutter integrity hits `0%` after 4 unshielded noisy turns.
   - **`WRONG_HANDOFF`** (*Twist Ending*): Telling Marcus to open the door or trust Boss Vance reveals Vance *hired* the cleaner to burn Policy `#0419`.
5. **1999 Crimson Safelight × Amber CRT Companion HUD (`/`)** — Displays live Shutter Integrity, ECG Heartbeat Canvas, Animated SVG Floorplan Radar, Voice Waveform, Physical Landline DTMF Dialpad with Safe LCD (`_ _ _ _` → `OPEN`), Evidence Board, procedural **WebAudio** thunderstorm rain / crowbar bangs / ITU-T DTMF tones, and the live **ConversationRelay Wire Log**.

### How we built it

- **Official Twilio ConversationRelay Protocol (`server/twiml.mjs`, `server/relay.mjs`)**: Serves valid `<Response><Connect><ConversationRelay ... interruptible="true" ttsProvider="ElevenLabs" voice="UgBBYS2sOqTuMpoF3BR0" dtmfDetection="true">` XML with custom parameters (`story="darkroom-line-07"`, `npc="Marcus Lin"`) and constant-time HMAC-SHA1 `X-Twilio-Signature` enforcement when `TWILIO_AUTH_TOKEN` is set.
- **Zero-Leak Mid-Sentence Barge-In (`server/relay.mjs`)**: Combines per-turn `AbortController` cancellation with a monotonic `session.streamGeneration` guard checked before every chunk emit and before `{ type: "text", token: "", last: true }`. Even under rapid caller barge-ins, zero stale tokens ever reach Twilio.
- **Zero-Key Story Engine + Optional Live LLM Streaming (`server/npc-engine.mjs`, `server/llm.mjs`)**: Runs 100% out of the box with zero API keys via a rich, reactive narrative state machine so judges can play immediately, while supporting drop-in `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or custom OpenAI-compatible `LLM_BASE_URL` SSE streaming grounded in the deterministic darkroom canon (with automatic fallback on upstream error).
- **Procedural WebAudio Noir Sound Engine & Live Canvas HUD (`public/app.js`, `public/styles.css`)**: Zero external audio files — synthesizes pink-filtered thunderstorm rain, low metallic crowbar shutter impacts, authentic ITU-T dual-frequency DTMF tones, and wall-safe unlock chimes directly in the browser, paired with an HTML5 Canvas ECG heartbeat monitor and animated SVG darkroom radar.
- **Dual WebSocket + HTTP Virtual-Socket Bridge (`server/app.mjs`)**: Runs native `/ws/conversation` + `/ws/hud` WebSockets locally or on WSS hosts, and automatically switches to our HTTP simulation frame bridge (`POST /api/sim/frame` + `GET /api/state`) behind HTTP-only HTTPS proxies (`https://ourano.us/mcp?app=darkroom`).

### Challenges we ran into

- **Making Barge-In Feel In-Character Instead of Robotic**: Simply cutting off audio isn't enough for an NPC — Marcus has to *acknowledge* being interrupted mid-breath. Recording `utteranceUntilInterrupt` onto `session.pendingInterrupt` and feeding it into the very next intent handler lets Marcus snap out of searching the bench and gasp *"Okay, okay—stopping right now, sliding the steel deadbolt!"*
- **Deterministic Intent Routing Without False-Positive Endings**: Commands like *"Lock the darkroom door!"* and *"Open the door for Mr. Vance!"* share the word *"door"*, yet one saves Marcus's life and the other triggers the `WRONG_HANDOFF` twist ending! Structuring intent priority explicitly (`deadbolt` checked before `wrong_handoff` with negation guards) eliminated false triggers across natural phrasing.
- **Zero-Audio-Asset Atmosphere**: Shipping external MP3/WAV sound effects bloats repos and breaks offline demos. Writing a pure procedural WebAudio synthesizer for rain, crowbar impacts, barge-in cuts, and ITU-T DTMF keypad tones kept the entire project lightweight (`1` npm runtime dependency: `ws`) while feeling like a 1999 midnight noir film.

### Accomplishments that we're proud of

- **6/6 Automated End-to-End Tests Passing (`0` Failures)** verifying TwiML XML + constant-time HMAC-SHA1 verification, streamed receipt clue discovery (`0319`), deterministic 0-stale-token barge-in + deadbolt reaction, tactile DTMF safe unlocking (`0-3-1-9`) + wrong-code jam penalty + `*` stealth silence protection, full `ESCAPED_WITH_EVIDENCE` victory + `/ws/hud` sync, and both dramatic endings (`SHUTTER_BREACHED` & `WRONG_HANDOFF`).
- **Playable in 10 Seconds Live at `https://ourano.us/mcp?app=darkroom`** — zero signup, zero API keys, full tactile landline keypad + mid-sentence barge-in right in the browser.
- **Real Phone-Call Ready** — drop in a Voice-only US Twilio phone number to call Marcus from your real phone and unlock the darkroom safe using your handset's physical keypad!

### What we learned

- **DTMF + Barge-In Turns Voice Into a True Tactile Game Mechanic**: Pressing `*` to hush an NPC while footsteps pass or punching a 4-digit safe code on your phone keypad while listening to whispered clues creates an immersion level impossible in screen-only games.
- **Grounding LLM Dialogue in a Deterministic State Machine**: Letting `npc-engine.mjs` own ground-truth inventory, shutter integrity, and endings while optionally delegating prose coloring to `llm.mjs` guarantees the mystery can never hallucinate itself into an unwinnable soft-lock.

### What's next for Darkroom Line 07

- Multi-episode anthology (*Line 08: Harbor Radio Tower*, *Line 09: Subway Signal Box 1998*) using the same ConversationRelay thriller engine.
- Caller voice-cadence / whisper-volume cues using Deepgram acoustic metadata so whispering softly into the phone naturally triggers Stealth Silence without even pressing `*`.
- Persistent Twilio `CallSid` leaderboard tracking fastest escapes, stealth saves, and endings unlocked by callers.

---

## Twilio `$25` Hackathon Promo & Voice-Only US Phone Number Guide

> **Zero A2P 10DLC Paperwork Required!** Darkroom Line 07 is **100% Voice-only** (Twilio ConversationRelay + Voice Webhooks). Buy a Voice-only US number and skip US A2P 10DLC messaging registration completely.

1. **Redeem Your `$25` Hackathon Promo Credit**:
   - Sign in at [console.twilio.com](https://console.twilio.com/) → **Billing → Upgrade / Promo Code** and redeem the Twilio Voice AI Hackathon `$25` credit code.
2. **Buy a Voice-Only US Phone Number (`~$1.15/mo`)**:
   - Go to **Phone Numbers → Manage → Buy a number** → Country: **United States (`+1`)** → Check **Voice** ONLY (leave SMS/MMS unchecked).
3. **Enable ConversationRelay & Configure Voice Webhook**:
   - In **Voice → Settings → General**, ensure **ConversationRelay** / **Predictive & AI Features** are enabled.
   - Open your `+1` number under **Phone Numbers → Manage → Active numbers** → **Voice Configuration → A call comes in**:
     - Select **Webhook** (`HTTP POST`)
     - URL: `https://<your-wss-host>/twiml` (inspect live TwiML output directly at `POST https://ourano.us/mcp?app=darkroom&p=/twiml`).
4. **Configure `.env` and Dial Line 07**:
   ```dotenv
   PORT=3007
   PUBLIC_URL=https://your-wss-host.example.com
   TWILIO_AUTH_TOKEN=your_twilio_auth_token
   TWILIO_TTS_PROVIDER=ElevenLabs
   TWILIO_VOICE=UgBBYS2sOqTuMpoF3BR0
   # Optional live LLM (leave blank for Zero-Key Story Engine):
   OPENAI_API_KEY=sk-...
   ```
   Run `npm start`, dial your `+1` Twilio number, talk to Marcus Lin, interrupt him mid-sentence to lock the deadbolt, and punch **`0-3-1-9`** and **`9`** right on your physical phone keypad!
