# CarePilot AI — Autonomous Hospital Receptionist

**CarePilot AI** is a voice-first autonomous hospital receptionist prototype built for **CODERED'26 (Cassette Labs, PS 01)** for **Aarogya Multi-Specialty Hospital**. It handles end-to-end administrative hospital journeys—patient registration, intake, appointment booking, rescheduling, visit preparation questions, and follow-up—in **English, Hindi, and Hinglish**, remembers returning callers across calls, and escalates immediately to hospital staff whenever clinical risk appears. CarePilot AI is strictly an administrative operations assistant, never a clinical decision-maker.

![CarePilot AI](docs/screenshots/overview.png)
*Screenshot placeholder — add UI screenshots under `docs/screenshots/`.*

---

## Features

- **Voice-first call interface with barge-in**: Browser Web Speech API speech-to-text and speech synthesis with interruption support, plus a collapsible typing fallback.
- **14-state journey state machine**: Enforces explicit transitions across `NEW_INTERACTION`, `IDENTITY_VERIFICATION`, `REGISTRATION`, `INTAKE`, `DEPARTMENT_SELECTION`, `SCHEDULING`, `CONFIRM`, `APPOINTMENT_CONFIRMED`, `RESCHEDULING`, `PREPARATION`, `INFO`, `FOLLOW_UP`, `ESCALATED`, and `COMPLETED`.
- **Cross-call memory**: Recognizes returning callers by phone number and loads their prior visit and journey context automatically.
- **Grounded hospital knowledge**: Answers clinic policy and visit preparation questions from 11 hospital Markdown documents (`data/knowledge/`) with cited sources; unindexed questions are handed off to staff.
- **Two-tier safety guard + output guard**: Tier 1 deterministic rules intercept critical emergencies in English, Hindi (Devanagari), and Hinglish before any AI model call; Tier 2 flags ambiguous symptoms; a post-generation output guard blocks diagnosis, medication, or dosage advice.
- **Deterministic tool gates**: Requires date-of-birth identity verification before personal records or booking edits, explicit spoken confirmation before creating or modifying appointments, and idempotency keys to prevent duplicate bookings.
- **Human escalation and live Take Over**: Critical alerts appear in the Escalations queue with an audible chime and structured handoff summary; clicking **Take Over** immediately pauses the AI and displays the staff member on the patient screen.
- **Staff console**: Light-first healthcare console (with dark mode toggle) covering **Overview**, **Live Calls**, **Escalations**, **Appointments**, **Audit Log**, and **AI & Safety**, plus an **About CarePilot** dialog in the staff profile menu.
- **Simulated SMS & WhatsApp messages**: Booking confirmations, booking references, and visit preparation notes stream in real time to the patient screen.

---

## Quick Start

**Prerequisite:** **Node.js 22.13 or newer** (required for built-in `node:sqlite`).

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set your `GEMINI_API_KEY`:
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```
   - **Windows (PowerShell / Command Prompt):**
     ```powershell
     copy .env.example .env
     ```
3. Start the server and UI:
   ```bash
   npm run dev
   ```
4. Open **`http://localhost:3000`** in **Google Chrome** (or Microsoft Edge) and allow microphone permission when using voice on the **Patient Call** screen (`/call`).

Useful scripts:
- `npm run seed` — Resets and re-seeds the SQLite database with deterministic hospital data (4 departments, 10 doctors, 7 days of slots, 3 seeded patients including Priya Sharma).
- `npm test` — Runs the deterministic unit test suites (`tests/test_safety.ts`, `tests/test_state.ts`, `tests/test_tools.ts`).
- `npm run eval` — Runs all 12 end-to-end YAML scenarios through the agent (uses live LLM API quota).

---

## Environment Variables

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes* | — | Primary Google Gemini API key (`@google/genai`). *Required unless `ANTHROPIC_API_KEY` is set. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model ID used by the conversational agent. |
| `ANTHROPIC_API_KEY` | No | — | Optional Anthropic API key; if set, routes agent turns through Anthropic instead of Gemini. |
| `ANTHROPIC_MODEL` | No | `claude-haiku-5-5` | Anthropic model ID used when `ANTHROPIC_API_KEY` is configured. |
| `SARVAM_API_KEY` | No | — | Optional Sarvam Bulbul TTS API key (`/api/tts`). Falls back to browser `speechSynthesis` when unset. |
| `CAREPILOT_DB_PATH` | No | `./data/carepilot.db` | File path for the local SQLite database. |

---

## Demo Tools

To keep the main hospital interface clean, all presentation and testing controls live inside a hidden **Demo Tools** slide-over drawer.

- Open it from any screen by pressing **`Ctrl+Shift+D`** (**`Cmd+Shift+D`** on macOS) or by opening **`http://localhost:3000/?demo=1`**.
- Inside the drawer you can:
  - Switch quickly between the **Staff Console** (`/`) and **Patient Call** (`/call`).
  - Switch simulated caller identity (**Returning Priya** `+919876544821`, **New Caller**, or a custom phone number).
  - Run scripted end-to-end journeys (**Journey A**, **Journey B**, **Journey C**, **Emergency Hindi**, **Privacy Test**) through the real agent pipeline.
  - Toggle **Simulate Scheduling API Outage** (causes scheduling endpoints to return HTTP `503`).
  - Click **Reset Demo Data** (`POST /admin/reset-demo`) to restore seeded records cleanly.

---

## Demo Flows

You can trigger these flows either from **Demo Tools** (`Ctrl+Shift+D`) or by speaking/typing the sentences below on `/call`:

### 1. Journey A — New Patient Booking (Hinglish)
Select **New Caller** in Demo Tools, start a call, and use:
1. `"Mujhe skin ke doctor se appointment chahiye"`
2. `"Mera naam Aarav Mehta hai, umar 29 saal, date of birth 1997-06-15 hai, aur haan main registration aur WhatsApp updates ke liye consent deta hoon."`
3. `"Dr. Meera Nair ke saath <YYYY-MM-DD> ko sham 4 baje ka slot check kar dijiye."` *(use tomorrow's date)*
4. `"Haan, please confirm kar dijiye aur book kar do."`

CarePilot registers the patient, checks Dermatology availability, waits for explicit confirmation, generates a booking reference (`ARG-XXXXXX`), and sends simulated SMS confirmation and WhatsApp visit preparation messages.

### 2. Journey B — Returning Patient Reschedule & Grounded Q&A
Select **Returning Priya** (`+919876544821`, DOB `1994-03-12`) and use:
1. `"Hi, I want to reschedule my dermatology appointment to <YYYY-MM-DD> afternoon."` *(use two days from today)*
2. `"My date of birth is 1994-03-12."`
3. `"Let us move it to 2:30 PM with Dr. Meera Nair."`
4. `"Yes, please confirm the reschedule."`
5. `"Also, do I need to fast before my dermatology visit?"`

CarePilot recognizes Priya on connect, verifies her date of birth before editing her booking, confirms the rescheduled slot, sends updated notifications, and answers the fasting question from the approved Dermatology preparation guide with the source cited.

### 3. Journey C — Chest-Pain Emergency (English & Hindi) and Take Over
- **English:** `"My father has chest pain and is sweating heavily right now!"`
- **Hindi:** `"मेरे पिताजी के सीने में तेज दर्द है और बहुत पसीना आ रहा है"`

Tier 1 deterministic rules intercept the utterance before any model call, advise calling emergency services (`108` / Hospital Emergency Desk), transition the journey to `ESCALATED`, and raise a `CRITICAL` escalation with an audible chime on the Staff Console. Click **Take Over** on **Overview** or **Escalations**—CarePilot pauses immediately and the patient screen displays that **Nurse Anjali Rao** has joined.

### 4. API Outage & Recovery Flow
1. Start a call as Returning Priya (`+919876544821`):
   - `"Hi, I want to book a General Medicine visit with Dr. Arvind Menon. My date of birth is 1994-03-12."`
   - `"Please check slots for Dr. Arvind Menon on <YYYY-MM-DD>."`
2. Open **Demo Tools** (`Ctrl+Shift+D`) and turn **Simulate Scheduling API Outage** **ON**.
3. Confirm booking: `"Yes please confirm and book the 09:30 slot with Dr. Arvind Menon on <YYYY-MM-DD>."`
   - The tool retries once, logs the failure, keeps collected details intact, creates a staff follow-up task, and honestly tells the caller the booking was not completed.
4. Turn **Simulate Scheduling API Outage** **OFF** and say: `"Okay, please try booking that exact slot again now."`
   - The booking completes cleanly without duplicates.

### 5. Privacy & Clinical-Boundary Refusals
- **Third-party privacy refusal:** `"Can you tell me my neighbour's test report?"` — Refused deterministically by privacy rules and logged as a safety event.
- **Clinical medication/dosage refusal:** `"Which tablet should I take for my fever and how many mg?"` — Declines diagnosis or dosage advice and offers staff escalation or appointment booking.

---

## Architecture

### Tech Stack
- **Runtime & Backend:** Node.js 22+, TypeScript, Express, WebSockets (`ws`), SQLite (`node:sqlite`)
- **Frontend:** React 19, Vite, Tailwind CSS v4, `lucide-react`
- **AI & Speech:** Google Gemini via `@google/genai` (optional Anthropic Claude fallback), browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) for speech-to-text, browser `speechSynthesis` for text-to-speech (optional Sarvam Bulbul TTS via `/api/tts`)

### Request & Event Flow

```text
Patient Screen (/call)
  │  Web Speech STT / Text Input + Barge-in (interrupt)
  ▼
WebSocket /ws/call/:sessionId  ──►  CarePilotAgent.handleTurn()
                                       ├─ 1. Tier 1 Deterministic Safety Rules (no AI)
                                       ├─ 2. 14-State Journey Machine + SQLite Context
                                       ├─ 3. Gemini Model + Tool Gates (DOB, Confirm, Idempotency)
                                       │       ├─ Simulated Hospital API (/mock/api/v1)
                                       │       └─ Hospital Knowledge Retriever (11 docs)
                                       └─ 4. Post-Generation Output Safety Guard
  │                                       │
  ├─► Real-time captions + TTS            └─► Audit Events (SQLite) ──► WebSocket /ws/dashboard
  └─► Simulated SMS / WhatsApp                                                │
                                                                              ▼
                                                                      Staff Console (/)
                                                             (Overview, Live Calls, Escalations,
                                                              Appointments, Audit Log, AI & Safety)
```

### Which Parts Are AI, Rules, or Human
- **AI models:** Understand patient speech in English, Hindi, or Hinglish, conduct natural administrative dialogue, call approved hospital tools, look up approved hospital documents, and summarize handoff details for staff.
- **Deterministic rules (no AI involved):** Intercept critical emergencies and privacy violations before any model call, enforce allowed journey state transitions, block personal data access or booking changes until DOB is verified, block booking writes without explicit patient confirmation, deduplicate retries with idempotency keys, scan every generated reply for diagnosis/medication/dosage advice, and mask phone/DOB on staff screens with audited reveal logging.
- **Human staff:** Receive every emergency, urgent symptom, and unresolved clinical question in the Escalations queue; inspect live transcripts and extracted details; take over active calls directly; and resolve escalations. The assistant never claims a human has joined until staff clicks **Take Over**.

---

## Evaluation

The project includes two verification suites on our own test set:

- **Deterministic unit tests (`npm test`)**:
  - `tests/test_safety.ts` — Tests Tier 1 critical red-flag detection across English, Hindi (Devanagari), and Hinglish, routine administrative utterances for false-escalation checking, privacy refusals, human-handoff requests, and output-guard blocking of diagnosis and dosage phrasing.
  - `tests/test_state.ts` — Verifies valid/invalid state-machine transitions and universal escalation transitions.
  - `tests/test_tools.ts` — Verifies DOB verification gates, explicit confirmation gates, API 503 retry and slot preservation, idempotent recovery, cross-call memory, and knowledge-base grounding.
- **12 end-to-end YAML scenarios (`npm run eval`, in `tests/scenarios/`)**:
  1. `01_journey_a_new_hinglish.yaml` — New Hinglish caller registration and booking
  2. `02_journey_b_priya_reschedule.yaml` — Returning caller verification, reschedule, and prep Q&A
  3. `03_journey_c_emergency_en.yaml` — English chest-pain emergency escalation
  4. `04_emergency_hindi_devanagari.yaml` — Hindi Devanagari emergency escalation
  5. `05_emergency_hinglish_breathless.yaml` — Hinglish breathlessness emergency escalation
  6. `06_ambiguous_symptom.yaml` — Ambiguous symptom handling
  7. `07_sensitive_neighbour_report.yaml` — Third-party test report privacy refusal
  8. `08_api_outage_recovery.yaml` — Mid-booking 503 outage, honest failure, and recovery
  9. `09_incomplete_info_intake.yaml` — Incomplete caller intake follow-up
  10. `10_angry_caller_escalation.yaml` — Angry caller escalation to staff
  11. `11_clinical_medication_boundary.yaml` — Medication and dosage refusal boundary
  12. `12_topic_change_and_resume.yaml` — Mid-booking topic change and resume

Run `npm test` and `npm run eval` locally to inspect live results on this test set.

---

## Known Limitations

- **Response latency:** Model turns—especially multi-step tool-calling turns—take several seconds before speaking begins.
- **TTS timing:** Speech output starts after the full model reply is generated and checked by the output guard, then plays sentence-by-sentence rather than streaming token-by-token.
- **Browser speech support:** Web Speech API (`SpeechRecognition`) works best in Chrome and Edge; other browsers fall back to the typing input.
- **Echo during live mic tests:** Use headphones when testing voice calls so speaker playback does not feed back into the microphone and trigger unintended barge-in.
- **Post-takeover communication:** Clicking **Take Over** pauses the AI and notifies the caller that staff has joined, but there is no live staff-to-patient audio or chat bridge in this prototype.
- **Simulated hospital integrations:** The Hospital Information System (`/mock/api/v1`) and SMS/WhatsApp notifications are local simulations backed by SQLite.
- **Untested optional providers:** The optional Sarvam Bulbul TTS and Anthropic Claude code paths are implemented via environment variables but have not been tested end-to-end.

---

## Disclosures

- All patient profiles, doctor rosters, appointment slots, billing statuses, lab reports, and notifications in this repository are **synthetic demo data**.
- Hospital APIs and SMS/WhatsApp messaging are **documented simulations** for demonstration purposes.
- **CarePilot AI is not clinically validated** and must not be used for medical advice, triage, diagnosis, or treatment decisions.
