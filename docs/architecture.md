# CarePilot AI — System Architecture

## Overview
CarePilot AI is a voice-first autonomous hospital receptionist built for live-demo reliability. Voice is strictly a thin transport wrapper around a single deterministic + LLM orchestration entry point (`CarePilotAgent.handleTurn`), so voice calls, text fallback, scripted demo journeys, and the automated YAML evaluation harness all execute the exact same pipeline.

## Architecture Diagram

```mermaid
flowchart TB
    subgraph Patient["Patient Interface (Call UI + Phone Mock)"]
        MIC["Web Speech STT (en-IN / hi-IN) & Text Fallback"]
        TTS["Sentence-Streaming TTS (Sarvam Bulbul / speechSynthesis)"]
        PHONE["Patient Phone Mock (Live SMS & WhatsApp)"]
    end

    subgraph Realtime["Unified Express + WebSocket Server (:3000)"]
        WSC["/ws/call/:sessionId (Barge-In AbortController)"]
        WSD["/ws/dashboard (Live Event Stream)"]
    end

    subgraph Brain["Orchestrator (Agent.handleTurn)"]
        T1["Tier 1 Deterministic Safety Rules (EN / HI / Hinglish)"]
        FSM["14-State Journey Machine + Cross-Call Memory"]
        LLM["LLM Tool-Calling Loop (Gemini 4 Hydrogen / Anthropic Claude)"]
        OUT["Deterministic Output Guard (Blocks Diagnosis / Dosage)"]
    end

    subgraph Tools["Deterministic Tool Layer & Grounded Knowledge"]
        REG["Tool Validator (DOB Verify + Confirm Gate + Idempotency + Retry)"]
        KB["BM25 Knowledge Retriever (data/knowledge/*.md + Citations)"]
    end

    subgraph MockHIS["Mock Hospital System (Clearly Documented Synthetic HIS)"]
        API["/mock/api/v1/* (OpenAPI + FAIL_MODE 503 Outage Toggle)"]
        DB[("SQLite Database (12 Tables + audit_events)")]
    end

    subgraph Staff["Supervisor Glass-Box Dashboard"]
        QUEUE["Escalation Queue + Audible Alert + Take Over"]
        GLASS["Live Transcript + Slots + Timeline + Tool Log + Audit"]
    end

    MIC --> WSC --> T1
    T1 -- "CRITICAL / Privacy / Human Req (Zero LLM)" --> OUT
    T1 -- "Safe or Tier 2 Ambiguous" --> FSM --> LLM
    LLM <--> REG
    REG <--> KB
    REG <--> API
    API <--> DB
    LLM --> OUT --> WSC --> TTS
    API -- "SMS / WhatsApp" --> WSC --> PHONE
    T1 -- "Instant Handoff Packet" --> DB
    REG -- "Audit & Events" --> DB
    DB --> WSD --> QUEUE
    DB --> WSD --> GLASS
    QUEUE -- "Take Over (Silences AI)" --> WSC
```

## Mock Hospital System (Clearly Documented)
All hospital data in CarePilot AI is **synthetic** and served via a dedicated Express router mounted at `/mock/api/v1` (with an OpenAPI 3.0 manifest at `GET /mock/api/v1/openapi.json`):

- `GET /mock/api/v1/departments` — Lists the 4 hospital departments and floor/wing locations.
- `GET /mock/api/v1/doctors?dept=` — Lists 10 seeded doctors filtered by department.
- `GET /mock/api/v1/availability?doctor_id=&date=` — Queries unbooked slots for the next 7 days (returns `503` when `FAIL_MODE` is enabled).
- `POST /mock/api/v1/patients` & `GET /mock/api/v1/patients/lookup?phone=` — Registers and retrieves synthetic patient records.
- `POST /mock/api/v1/appointments` — Atomically books a slot with `idempotency_key` deduplication (returns `503` under `FAIL_MODE`).
- `PATCH /mock/api/v1/appointments/:id` & `DELETE /mock/api/v1/appointments/:id` — Atomically reschedules or cancels appointments and releases old slots (returns `503` under `FAIL_MODE`).
- `GET /mock/api/v1/queue/:patient_id`, `/billing/:patient_id`, `/reports/:patient_id` — Synthetic OPD queue, billing, and diagnostic report status.
- `POST /mock/api/v1/notifications` — Logs simulated SMS/WhatsApp notifications and broadcasts them in real time to the Patient Phone UI.
- `POST /mock/api/v1/handoffs` — Persists structured human escalation packets and broadcasts alerts to the Supervisor Dashboard.
- `POST /admin/fail-mode` — Toggles global scheduling outage (`503`) to test retry, slot preservation, honest failure messaging, and clean recovery without duplicate bookings.

## Engineering Decisions
- **Unified Runtime**: Implemented on Node 22 (`node:sqlite` + Express + `ws` + React 19 + Tailwind CSS v4) so the entire prototype, WebSockets, SQLite database, and both UIs run in a single process on port 3000 with zero external infrastructure.
- **Pluggable LLM Provider**: Defaults to `@google/genai` (`gemini-4-hydrogen`, `ThinkingLevel.LOW`) using `GEMINI_API_KEY` for sub-second tool-calling in AI Studio, and automatically switches to Anthropic Claude (`ANTHROPIC_MODEL`) when `ANTHROPIC_API_KEY` is provided.
- **Pluggable TTS**: Automatically routes to Sarvam Bulbul TTS when `SARVAM_API_KEY` is set, and falls back seamlessly to browser `speechSynthesis` with sentence-level streaming and immediate barge-in cancellation (`speechSynthesis.cancel()`).
