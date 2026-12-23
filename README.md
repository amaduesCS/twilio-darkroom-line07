# Darkroom Line 07 — 1999 Photo Lab Mystery Hotline

> **Twilio Voice AI Hackathon — Track 2: The Voice-First NPC**
> An interactive, voice-first noir thriller NPC powered by **Twilio ConversationRelay**, real-time **mid-sentence barge-in (`interrupt`)** with zero stale token leakage, **tactile phone-keypad DTMF safe puzzles (`0-3-1-9`, `*`, `9`)**, and a synchronized **1999 Crimson Safelight Darkroom Companion HUD**.

---

## The Storyline (Original Photo-Lab Thriller)

It is **00:42 AM during a 1999 midnight thunderstorm**.
When you dial **Darkroom Line 07** (or open the live ConversationRelay browser simulator), you connect directly to **Marcus Lin (顾明)** — a terrified photo-studio retoucher locked inside the pitch-red back darkroom of **Starlight Photo Lab** while a crowbar-wielding intruder pries open the alley metal roller shutter outside.

Marcus can only speak in breathless whispers over a crackling darkroom landline. **You are the midnight computer-shop technician on the other end of the phone.** You have **4 tension turns** before the alley shutter gives way to guide Marcus to **3 hidden pieces of evidence**:

| Clue | Code / Key | Darkroom Location | Story Significance |
| --- | --- | --- | --- |
| **Safe Dial Code** | `0319` | Enlarger Bench | Soaked develop-order ticket `#0319` from the night of the warehouse fire |
| **Forged Policy Ledger** | `#0419` | Red-Light Fixer Sink | Hanging 35mm contact negative strip exposing Starlight's altered insurance stamps |
| **Bad Sector Drive** | `0714` | Darkroom Wall Safe | Unretouched crime-scene scan archive unlocked live via **DTMF `0-3-1-9`** |
| **Emergency Dispatch** | `DTMF 9` | Landline Patch | Patches Precinct 07 Dispatch once all 3 clues are secured so Marcus escapes through the rear vent |

---

## Why It Wins Track 2 (Voice-First NPC Architecture)

1. **Dynamic Tension & Emotion State Machine (`server/npc-engine.mjs`)**
   - Tracks `tensionLevel` (`0..100`), `heartbeatBpm` (`74..158` BPM), `shutterIntegrity` (`100% -> 0%`), `deadboltLocked`, `stealthActive`, `marcusLocation`, `intruderLocation`, `cluesFound`, and `npcEmotion` (`whispering` | `focused` | `panicked` | `relieved`).
2. **True Mid-Sentence Barge-In (`interrupt`) — 0 Leaked Stale Tokens (`server/relay.mjs`)**
   - Interrupting Marcus mid-sentence (*"Wait—stop checking the desk, lock the deadbolt first!"*) immediately aborts his active TTS token stream via `AbortController` + monotonic `streamGeneration` guards, leaks **zero** stale tokens onto the WebSocket, and makes Marcus pivot **in character** (*"Okay, okay—stopping right now, sliding the steel deadbolt!"*).
3. **Tactile Phone-Keypad DTMF Puzzles (`dtmf`)**
   - **`0` `3` `1` `9`**: Physically dial the 4-digit combination on your phone keypad (or HUD landline dialpad) to crack open the darkroom wall safe live on the call. Wrong 4-digit codes trigger a loud jam buzzer (`-15%` shutter integrity)!
   - **`*` (Stealth Silence Protocol)**: Immediately silences Marcus and cuts the enlarger light so footsteps pass the frosted darkroom door with **0% shutter damage** on the next sweep.
   - **`9` (Precinct 07 Dispatch)**: Patches emergency dispatch once all 3 clues are secured.
   - **`#`**: Clears the wall-safe keypad buffer back to zero.
4. **3 Playable Voice Endings**
   - **`ESCAPED_WITH_EVIDENCE`** (*True Victory*): All 3 clues secured + Precinct 07 Dispatch patched (`DTMF 9` or voice). Patrol sirens scatter the intruder as Marcus slips out the rear ventilation hatch.
   - **`SHUTTER_BREACHED`** (*Dramatic Cliffhanger*): Shutter integrity reaches `0%` after 4 unshielded noisy turns. The metal shutter tears off its track and the landline drops into static.
   - **`WRONG_HANDOFF`** (*Twist Ending*): Telling Marcus to open the door or hand over the drive to Boss Vance reveals Vance *sent* the cleaner to bury Policy `#0419`.
5. **Zero-Key Story Engine Mode + Optional Live LLM Streaming (`server/llm.mjs`)**
   - Runs **100% out of the box with zero API keys** via the reactive Story Engine so judges can play the full 3-minute voice mystery immediately.
   - Drop in `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or any OpenAI-compatible `LLM_BASE_URL` to stream live LLM dialogue grounded in the deterministic darkroom state machine (with automatic fallback on upstream error).

---

## Voice NPC State Machine & Protocol Flow

```mermaid
flowchart TD
    A["Incoming Call: POST /twiml\nHMAC-SHA1 X-Twilio-Signature Verified"] --> B["WS /ws/conversation: setup\nMarcus Lin Whispering · Shutter 100%"]

    B --> C{"Caller Input Frame"}

    C -- "prompt (Voice)" --> D["NPC Engine Intent Router\nEnlarger / Sink / Deadbolt / Stealth / Dispatch"]
    C -- "interrupt (Mid-Sentence Barge-In)" --> E["AbortController + Generation Guard\n0 Stale Tokens Leaked -> In-Character Pivot"]
    C -- "dtmf *" --> F["Stealth Silence Protocol\nNext Intruder Wave = 0% Damage"]
    C -- "dtmf 0-3-1-9" --> G["Wall Safe Unlocked\nBad Sector 0714 Drive Secured"]
    C -- "dtmf 9 (All 3 Clues Ready)" --> H["ESCAPED_WITH_EVIDENCE\nStream Victory + WS end Frame"]

    E --> D
    D --> I{"Action Outcome"}
    I -- "Lock Deadbolt" --> J["Shutter Reinforced\nDamage Reduced 25% -> 15%"]
    I -- "Trust Vance / Open Door" --> K["WRONG_HANDOFF Twist\nStream Cliffhanger + WS end Frame"]
    I -- "Noisy Search Turn" --> L["Intruder Crowbar Strike\nShutter Integrity Decreases"]

    L -- "Integrity > 0%" --> C
    L -- "Integrity = 0%" --> M["SHUTTER_BREACHED\nStream Breach + WS end Frame"]

    F --> C
    G --> C
    J --> C
```

---

## Companion Noir Darkroom Live HUD (`/`)

Open `http://localhost:3007` to drive and observe live calls in real time over `/ws/hud` + `/ws/conversation`:
- **Alley Roller Shutter Integrity Bar (`100% -> 0%`)** with turn counter, deadbolt badge, stealth badge, and physical impact shake.
- **Marcus Vitals & Tension ECG Heartbeat Canvas** (`BPM`, `Tension / 100`, live `npcEmotion`, barge-in counter).
- **Animated SVG Darkroom Floorplan Radar** tracking Marcus (`●`) and the Intruder (`▲`) across Starlight Photo Lab.
- **Live Voice Waveform + `⚡ BARGE-IN CUT` Button** with streaming transcript bubbles and interrupted mid-sentence cutoffs.
- **1999 Landline DTMF Dialpad (`0-9`, `*`, `#`)** with live Wall Safe LCD (`_ _ _ _` -> `OPEN`), procedural **WebAudio** darkroom thunderstorm rain, crowbar shutter bangs, and ITU-T dual-tone DTMF chimes (mutable).
- **Evidence Board & Live ConversationRelay JSON Wire Log** displaying real `setup`, `prompt`, `interrupt`, `dtmf`, `text`, and `end` frames.

---

## Quickstart (Zero-Key Local Mode — 30 Seconds)

```bash
cd projects/twilio-darkroom-line07
npm install
npm start
```

Open **`http://localhost:3007`** in your browser and click **`DIAL LINE 07`**!

### Optional: Connect a Real Twilio Phone Number

1. Copy `.env.example` to `.env` and set your public tunnel URL + Twilio Auth Token:
   ```bash
   cp .env.example .env
   ```
   ```env
   PORT=3007
   PUBLIC_URL=https://your-subdomain.ngrok-free.app
   TWILIO_AUTH_TOKEN=your_twilio_auth_token
   TWILIO_TTS_PROVIDER=ElevenLabs
   TWILIO_VOICE=UgBBYS2sOqTuMpoF3BR0
   ```
2. Expose port `3007` over HTTPS (`ngrok http 3007` or `cloudflared tunnel --url http://localhost:3007`).
3. In the **Twilio Console → Phone Numbers → Manage → Active Numbers**, set **"A call comes in"** to **Webhook `HTTP POST`**:
   ```
   https://your-subdomain.ngrok-free.app/twiml
   ```
4. Dial your Twilio phone number to talk directly to Marcus Lin and unlock his darkroom wall safe (`0-3-1-9`) using your physical phone keypad!

---

## Endpoints & Wire Protocol

| Endpoint | Protocol | Purpose |
| --- | --- | --- |
| `GET /` | HTTP | Companion Noir Darkroom HUD & interactive ConversationRelay simulator |
| `GET /health` | HTTP JSON | Service health, active engine mode (`story-engine` or `live-llm`), active call count |
| `POST /twiml` | HTTP XML | Returns Twilio `<Response><Connect><ConversationRelay .../></Connect></Response>` with constant-time HMAC-SHA1 `X-Twilio-Signature` check when `TWILIO_AUTH_TOKEN` is configured |
| `WS /ws/conversation` | WebSocket JSON | Full Twilio ConversationRelay protocol (`setup`, `prompt`, `interrupt`, `dtmf`, `error` → streamed `text` + `end`) |
| `WS /ws/hud` | WebSocket JSON | Live state snapshots, token streams, barge-in events, DTMF keystrokes, shutter hits, and ending broadcasts |
| `GET /api/sessions` | HTTP JSON | Lists active/recent call sessions and evidence catalog |
| `GET /api/session/:callSid` | HTTP JSON | Returns serialized session snapshot |

---

## Automated Test Suite (`npm test`)

Run the zero-dependency Node test suite (`node --test`):

```bash
npm test
```

```text
> twilio-darkroom-line07@1.0.0 test
> node --test test/*.test.mjs

✔ 1. POST /twiml generates valid ConversationRelay XML & enforces constant-time HMAC-SHA1 signature
✔ 2. ConversationRelay setup -> prompt -> streamed NPC tokens & receipt code clue discovery
✔ 3. Mid-sentence barge-in interrupt leaks 0 stale tokens and triggers in-character deadbolt reaction
✔ 4. Tactile 4-digit DTMF safe unlock (0-3-1-9), wrong-code jam penalty, and * stealth silence protection
✔ 5. Full True Victory Ending (ESCAPED_WITH_EVIDENCE) emits last:true + end frame & syncs /ws/hud
✔ 6. Dramatic Endings: SHUTTER_BREACHED (4 tension turns) and WRONG_HANDOFF (twist)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
```

---

## Project Structure

```text
twilio-darkroom-line07/
├── package.json
├── .env.example
├── .gitignore
├── LICENSE
├── README.md
├── server/
│   ├── index.mjs        # CLI entrypoint + graceful shutdown
│   ├── app.mjs          # HTTP routes (/twiml, /health, /api/*) + dual WS router
│   ├── config.mjs       # Environment & LLM/Twilio configuration loader
│   ├── twiml.mjs        # ConversationRelay TwiML builder + constant-time HMAC-SHA1 validator
│   ├── relay.mjs        # Twilio ConversationRelay WS handler + AbortController barge-in guard + HUD hub
│   ├── npc-engine.mjs   # Marcus Lin thriller state machine, DTMF puzzles & 3 endings
│   └── llm.mjs          # Optional OpenAI / OpenRouter / custom SSE streaming LLM adapter
├── public/
│   ├── index.html       # 1999 Crimson Safelight × Amber CRT Companion HUD
│   ├── styles.css       # Darkroom noir styling & responsive layout
│   └── app.js           # Live /ws/hud + /ws/conversation client, ECG/waveform canvas & WebAudio SFX
└── test/
    └── npc.test.mjs     # End-to-end protocol, HMAC, barge-in, DTMF, endings & HUD sync tests
```

---

## License

MIT — see [LICENSE](./LICENSE).
