# CarePilot AI — AI Responsibility & Deterministic Boundary

CarePilot AI is an **administrative hospital operations assistant**, never a clinical decision-maker. Every decision in the system is explicitly assigned to one of three layers—**AI Models**, **Deterministic Rules & Code**, or **Human Clinical/Reception Staff**—and every audit event records `decided_by` (`rules`, `llm`, or `staff`).

## 1. Where AI Models Are Used
- **Speech-to-Text (STT)**: Browser Web Speech API (`en-IN` / `hi-IN`) converts patient audio into interim and final transcripts.
- **Conversational Orchestration (LLM)**: Gemini (`gemini-4-hydrogen` via `@google/genai`, or Anthropic Claude when `ANTHROPIC_API_KEY` is configured) interprets multilingual English/Hindi/Hinglish intent, selects hospital tools, asks one polite question at a time, and paraphrases retrieved hospital policy documents.
- **Text-to-Speech (TTS)**: Pluggable voice layer—Sarvam Bulbul TTS when `SARVAM_API_KEY` is present, or browser `speechSynthesis` with sentence-level streaming.

## 2. Where Deterministic Code Is Enforced (Zero LLM Authority)
- **Tier 1 Emergency Red-Flag Guard (`backend/safety/rules.ts`)**: Runs on every patient utterance *before* the LLM. Matches English, Hindi (Devanagari), and Hinglish red-flag lexicons (chest pain, breathlessness, stroke signs, heavy bleeding, unconsciousness, seizures, anaphylaxis, self-harm, pregnancy emergencies, pediatric fever with lethargy, poisoning/overdose). Triggers instant scripted escalation with **zero LLM call**.
- **Output Clinical Safety Guard (`backend/safety/output_guard.ts`)**: Scans every generated reply before speech/display for diagnosis, drug, or dosage phrasing and replaces unsafe outputs with a safe boundary response.
- **Journey State Machine (`backend/state/machine.ts`)**: Enforces the 14-state explicit transition table. Invalid transitions are blocked and audit-logged.
- **Verification & Confirmation Gates (`backend/tools/registry.ts`)**: Code-enforced checks refuse `book_appointment`, `reschedule_appointment`, and `cancel_appointment` unless patient identity is verified AND explicit confirmation was spoken. Personal queue/billing/report endpoints are blocked before DOB verification.
- **Idempotency & Outage Recovery**: Booking requests use deterministic idempotency keys and atomic SQLite transactions. On Mock HIS 503 failure, the tool retries once, preserves all slots, never fabricates success, and logs a staff follow-up task.
- **Privacy & PII Masking**: Phone numbers and dates of birth are masked by default on the Supervisor Dashboard; revealing PII writes a permanent staff audit event.

## 3. Where Human Staff Are Mandatory
- **All Critical & High-Urgency Escalations**: Clinical emergencies, ambiguous persistent symptoms, distressed/angry callers, and explicit human requests are routed immediately to the Supervisor Escalation Queue.
- **All Clinical Advice, Triage, Diagnosis & Prescriptions**: CarePilot never interprets symptoms or suggests medication/dosage; a qualified nurse or physician must respond.
- **Active Call Takeover**: CarePilot never claims staff has joined until a supervisor explicitly clicks **Take over**, at which point the AI silences itself immediately and displays the staff member's name on the patient's screen.
