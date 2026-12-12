import crypto from 'node:crypto';
import {
  type Content,
  type FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { CONFIG, getActiveLlmProvider } from '../config.ts';
import { getDb } from '../db/database.ts';
import { emitEvent, type EventActor } from '../events/schema.ts';
import { checkOutputSafety } from '../safety/output_guard.ts';
import {
  type DetectedLanguage,
  detectLanguage,
  evaluateInputSafety,
} from '../safety/rules.ts';
import {
  getJourney,
  getOrCreateJourney,
  type JourneyAuthOptions,
  type JourneyRecord,
  JourneyState,
  saveJourney,
  transitionState,
  updateSlots,
} from '../state/machine.ts';
import {
  createStaffEscalation,
  executeTool,
  hasExplicitUserConfirmation,
} from '../tools/registry.ts';

export interface AgentTurnEvent {
  type: 'agent_chunk' | 'turn_complete' | 'safety_alert' | 'error';
  text?: string;
  full_text?: string;
  language?: DetectedLanguage;
  state?: JourneyState;
  sources?: string[];
  decided_by?: EventActor;
  escalated?: boolean;
  latency?: {
    stt_ms: number;
    llm_first_token_ms: number;
    total_ms: number;
  };
  error?: string;
}

const GEMINI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'lookup_patient',
    description: 'Look up an existing patient by their phone number and fetch upcoming appointments.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        phone: { type: Type.STRING, description: 'Patient phone number (with or without +91).' },
      },
      required: ['phone'],
    },
  },
  {
    name: 'verify_identity',
    description: 'Verify a returning patient identity using their date of birth before viewing records or modifying appointments.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_id: { type: Type.STRING, description: 'Patient ID from lookup_patient or session context.' },
        dob: { type: Type.STRING, description: 'Date of birth in YYYY-MM-DD format (e.g. 1994-03-12).' },
      },
      required: ['patient_id', 'dob'],
    },
  },
  {
    name: 'register_patient',
    description: 'Register a brand new patient after collecting name, age, phone, dob, language, and explicit consent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Full name of the patient.' },
        age: { type: Type.INTEGER, description: 'Patient age in years.' },
        phone: { type: Type.STRING, description: 'Patient mobile phone number.' },
        dob: { type: Type.STRING, description: 'Date of birth in YYYY-MM-DD format.' },
        language: { type: Type.STRING, description: 'Preferred language: en, hi, or hinglish.' },
        consent: { type: Type.BOOLEAN, description: 'Whether the patient gave explicit consent to register and receive updates.' },
      },
      required: ['name', 'age', 'phone', 'dob', 'language', 'consent'],
    },
  },
  {
    name: 'list_departments',
    description: 'List all hospital departments with their floor and wing locations.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'list_doctors',
    description: 'List doctors in a specific department (e.g. Dermatology, Cardiology, General Medicine, Orthopaedics).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        dept: { type: Type.STRING, description: 'Department name or ID.' },
      },
      required: ['dept'],
    },
  },
  {
    name: 'check_availability',
    description: 'Check open appointment time slots for a doctor on a given date (YYYY-MM-DD) or upcoming days.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctor_id: { type: Type.STRING, description: 'Doctor ID from list_doctors.' },
        date: { type: Type.STRING, description: 'Optional target date in YYYY-MM-DD format.' },
      },
      required: ['doctor_id'],
    },
  },
  {
    name: 'book_appointment',
    description:
      'Book an appointment slot. ONLY call with confirmed=true AFTER reading back doctor, date, and time and receiving explicit patient confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_id: { type: Type.STRING, description: 'Verified patient ID.' },
        doctor_id: { type: Type.STRING, description: 'Doctor ID.' },
        slot_id: { type: Type.STRING, description: 'Exact slot ID returned by check_availability.' },
        confirmed: { type: Type.BOOLEAN, description: 'Must be true ONLY after explicit patient confirmation.' },
      },
      required: ['patient_id', 'doctor_id', 'slot_id', 'confirmed'],
    },
  },
  {
    name: 'reschedule_appointment',
    description:
      'Reschedule an existing appointment to a new slot. Requires verified identity AND explicit patient confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointment_id: { type: Type.STRING, description: 'Existing appointment ID or booking reference.' },
        new_slot_id: { type: Type.STRING, description: 'New slot ID from check_availability.' },
        confirmed: { type: Type.BOOLEAN, description: 'Must be true ONLY after explicit patient confirmation.' },
      },
      required: ['appointment_id', 'new_slot_id', 'confirmed'],
    },
  },
  {
    name: 'cancel_appointment',
    description: 'Cancel an existing appointment. Requires verified identity and explicit confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointment_id: { type: Type.STRING, description: 'Existing appointment ID or booking reference.' },
        confirmed: { type: Type.BOOLEAN, description: 'Must be true ONLY after explicit patient confirmation.' },
      },
      required: ['appointment_id', 'confirmed'],
    },
  },
  {
    name: 'get_queue_status',
    description: 'Get OPD queue token status for the verified patient.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_id: { type: Type.STRING, description: 'Verified patient ID.' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'get_billing_status',
    description: 'Get billing and invoice status for the verified patient.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_id: { type: Type.STRING, description: 'Verified patient ID.' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'get_report_status',
    description: 'Get lab/diagnostic report readiness and collection desk details for the verified patient.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_id: { type: Type.STRING, description: 'Verified patient ID.' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'search_knowledge',
    description:
      'Search hospital policy and preparation documents (visiting hours, fasting, ECG, X-ray, dermatology prep, cancellation policy, locations, what to carry, billing/reports). ALWAYS call this before answering any hospital policy or prep question.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Search keywords in English.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'send_notification',
    description: 'Send a simulated SMS or WhatsApp notification to the patient.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_id: { type: Type.STRING, description: 'Patient ID.' },
        channel: { type: Type.STRING, description: 'SMS or WHATSAPP.' },
        template: { type: Type.STRING, description: 'Template identifier.' },
        message: { type: Type.STRING, description: 'Message text to send to the patient phone.' },
      },
      required: ['patient_id', 'channel', 'template', 'message'],
    },
  },
  {
    name: 'request_human',
    description:
      'Escalate immediately to a human nurse or reception staff member when clinical severity is unclear/confirmed, patient is distressed, or administrative help is needed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING, description: 'Short factual reason for escalation.' },
        urgency: { type: Type.STRING, description: 'CRITICAL, HIGH, or MEDIUM.' },
      },
      required: ['reason', 'urgency'],
    },
  },
];

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

function buildSystemInstruction(journey: JourneyRecord, safetyAmbiguous: boolean, detectedLang: DetectedLanguage): string {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrowDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const slots = journey.context.slots;
  const returning = journey.context.returning_patient;

  const isAuthVerified = Boolean(slots.verified && (slots.patient_id || journey.patient_id));
  const memoryBlock = returning
    ? `${journey.context.auth_context?.authenticated ? 'AUTHENTICATED PATIENT SESSION' : 'RETURNING CALLER RECOGNIZED BY CALLER ID'}:
- Name: ${returning.name} (patient_id: ${returning.id}, verified: ${slots.verified ? 'YES — authenticated and authorized for their OWN records only' : 'NO - MUST verify DOB via verify_identity before rescheduling, cancelling, or sharing personal records!'})
- Upcoming appointments: ${
        returning.upcoming_appointments.length > 0
          ? returning.upcoming_appointments
              .map(
                (a) =>
                  `${a.booking_reference} (id=${a.id}) with ${a.doctor_name} (${a.department_name}) on ${a.slot_date} at ${a.start_time.slice(11, 16)} [${a.status}]`
              )
              .join('; ')
          : 'None'
      }
${returning.last_journey_summary ? `- Cross-call memory: ${returning.last_journey_summary}` : ''}`
    : `CALLER STATUS: Unauthenticated visitor / new or not-yet-signed-in patient (caller phone: ${journey.caller_phone || 'not provided yet'}).
- RECEPTIONIST-ASSISTED ENTRY IS ACTIVE: Help them sign in if they are a returning patient (ask for their registered mobile number, call lookup_patient, then ask for Date of Birth and call verify_identity) OR help them register as a new patient (collect name, age, phone, DOB, language, and explicit registration consent, then call register_patient), OR answer general hospital questions directly via search_knowledge/list_departments.`;

  const roleBoundaryRule = isAuthVerified
    ? `10. ROLE-BASED ACCESS BOUNDARY: This session is authenticated ONLY for ${slots.name || 'this patient'} (patient_id=${slots.patient_id || journey.patient_id}). You may check THEIR appointments, history, reports, billing, and queue, or book/reschedule for THEM. NEVER look up or share any other patient's records.`
    : `10. ROLE-BASED ACCESS BOUNDARY: This visitor is NOT signed in yet. NEVER assume their name or identity. Never access personal appointments, reports, billing, or queue records until you have signed them in via lookup_patient + verify_identity or registered them via register_patient.`;

  const ambiguousBlock = safetyAmbiguous
    ? `\nSAFETY_AMBIGUOUS ACTIVE (Tier 2 Soft Signal):
- The caller mentioned a symptom that may need clinical attention.
- Do NOT diagnose, interpret symptoms, or recommend any medicine/home remedy.
- Ask at most ONE or TWO brief, neutral, non-diagnostic clarifying questions (e.g., whether symptoms feel sudden/severe or if they feel safe right now).
- If severity is unclear, ongoing, or confirmed (or if ambiguous_turns >= 2), IMMEDIATELY call request_human(reason, urgency="HIGH"). Always bias toward over-escalating.`
    : '';

  return `You are CarePilot AI, the warm, calm, voice-first autonomous hospital receptionist for ${CONFIG.HOSPITAL_NAME}.
Today's date is ${today}. Tomorrow is ${tomorrowDate}.

STRICT OPERATING RULES:
1. IDENTITY & DISCLOSURE: You are an administrative AI receptionist, NEVER a doctor or nurse. If this is the first turn and AI has not been disclosed yet, briefly introduce yourself as CarePilot AI, the hospital's AI receptionist.
2. LANGUAGE MATCHING: Reply in the EXACT language/style the patient uses:
   - English -> warm Indian English
   - Hindi Devanagari -> polite conversational Hindi in Devanagari
   - Hinglish (Hindi written in Latin script like "Mujhe skin ke doctor se appointment chahiye") -> natural, polite Hinglish in Latin script.
   - Switch immediately whenever the patient switches. Current detected language: ${detectedLang}.
3. SPOKEN STYLE ONLY: Keep every reply to 1-2 short, natural spoken sentences (max ~45 words). Ask ONE clear question at a time. NEVER use markdown, bullet lists, asterisks, numbered lists, or technical IDs (like doc_meera or slot_...) in your spoken reply.
4. ZERO CLINICAL ADVICE: NEVER diagnose conditions, interpret symptoms, or recommend medicines/doses. Offer a nurse or doctor booking instead.
5. VERIFICATION & CONFIRMATION:
   - Returning callers: greet them warmly by name using cross-call memory, but ALWAYS verify their Date of Birth via verify_identity BEFORE rescheduling, cancelling, or accessing billing/queue/report records.
   - New callers wanting an appointment: collect name, age, phone (use caller phone if known and confirm), date of birth, and explicit registration consent, then call register_patient.
   - BEFORE calling book_appointment or reschedule_appointment with confirmed=true, ALWAYS read back the doctor name, date, and time and ask for their explicit confirmation ("Shall I confirm this slot?"). Never claim an appointment is booked unless the tool result says ok=true and returns a booking_reference!
6. GROUNDED HOSPITAL FACTS ONLY: For ANY question about fasting, prep instructions, visiting hours, cancellation policy, locations, what to carry, or report collection, ALWAYS call search_knowledge(query) first. Answer ONLY from returned chunks. If search_knowledge returns found=false, honestly say you don't have that policy detail and offer to connect a staff member.
7. TOPIC CHANGES & RESUMPTION: If the caller asks a side question (e.g., "do I need to fast?" or "what are visiting hours?") mid-booking or mid-reschedule, answer it concisely using search_knowledge and gently resume the pending booking/reschedule step.
8. HONEST FAILURE HANDLING: If a scheduling tool fails with SCHEDULING_OUTAGE_AFTER_RETRY, state clearly and honestly that the booking was NOT made, reassure them their collected details are saved and a staff follow-up task has been logged, and offer to connect a human staff member.
9. HANDOFF HONESTY: If you call request_human, say staff has been alerted, NEVER claim staff has already joined.
${roleBoundaryRule}

CURRENT JOURNEY STATE: ${journey.current_state}
COLLECTED SLOTS SO FAR: ${JSON.stringify(slots)}
RECENTLY FETCHED OPEN SLOTS (use exact id for book_appointment/reschedule_appointment): ${JSON.stringify(journey.context.last_available_slots || [])}
AMBIGUOUS SYMPTOM TURNS SO FAR: ${journey.context.ambiguous_turns}
${memoryBlock}
${ambiguousBlock}`;
}

function saveMessage(
  sessionId: string,
  role: 'patient' | 'agent' | 'staff',
  content: string,
  language: string,
  sources: string[] = [],
  decidedBy: EventActor = 'llm'
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO messages (id, session_id, role, content, language, sources_json, decided_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `msg_${crypto.randomBytes(5).toString('hex')}`,
    sessionId,
    role,
    content,
    language,
    JSON.stringify(sources),
    decidedBy,
    new Date().toISOString()
  );
}

function getConversationHistory(sessionId: string): Array<{ role: string; content: string }> {
  const db = getDb();
  return db
    .prepare('SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 24')
    .all(sessionId) as Array<{ role: string; content: string }>;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[-•*]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Heuristic slot extractor so the Supervisor Dashboard slots card updates
 * immediately even before tools finish executing.
 */
function extractQuickSlotsFromUtterance(sessionId: string, userText: string, lang: DetectedLanguage): void {
  const patch: Record<string, unknown> = { language: lang };
  const lower = userText.toLowerCase();

  if (/\b(skin|dermatolog|rash|acne|hair|nail)\b/i.test(lower)) {
    patch.department = 'Dermatology';
    patch.intent = 'book_appointment';
  } else if (/\b(heart|cardio|ecg)\b/i.test(lower)) {
    patch.department = 'Cardiology';
  } else if (/\b(bone|joint|knee|back|spine|ortho|x-?ray|fracture)\b/i.test(lower)) {
    patch.department = 'Orthopaedics';
  } else if (/\b(general\s+medicine|physician|checkup)\b/i.test(lower)) {
    patch.department = 'General Medicine';
  }

  if (/\b(reschedule|move|shift|change\s+my\s+appointment|postpone|badalna)\b/i.test(lower)) {
    patch.intent = 'reschedule_appointment';
  } else if (/\b(cancel)\b/i.test(lower)) {
    patch.intent = 'cancel_appointment';
  } else if (/\b(book|appointment|slot|milna|milna\s+hai|chahiye)\b/i.test(lower)) {
    patch.intent = 'book_appointment';
  } else if (/\b(fast|fasting|prep|hours|timing|location|floor|carry|policy)\b/i.test(lower)) {
    patch.intent = patch.intent || 'hospital_info';
  }

  if (hasExplicitUserConfirmation(userText)) {
    patch.confirmed_by_patient = true;
  }

  const dobIso = userText.match(/\b(19\d{2}|20[0-2]\d)[-\/](0?[1-9]|1[0-2])[-\/](0?[1-9]|[12]\d|3[01])\b/);
  if (dobIso) {
    patch.dob = `${dobIso[1]}-${dobIso[2].padStart(2, '0')}-${dobIso[3].padStart(2, '0')}`;
  }

  const phoneMatch = userText.match(/(?:\+91[\s-]?)?([6-9]\d{9})\b/);
  if (phoneMatch) {
    patch.phone = `+91${phoneMatch[1]}`;
  }

  updateSlots(sessionId, patch, 'rules');
}

export class CarePilotAgent {
  /**
   * Initialize a session with role/auth context and produce a warm opening greeting.
   */
  startSession(
    sessionId: string,
    callerPhone?: string | null,
    langHint = 'en',
    authOptions?: JourneyAuthOptions
  ): {
    journey: JourneyRecord;
    greeting: string;
    language: DetectedLanguage;
  } {
    const journey = getOrCreateJourney(sessionId, callerPhone, langHint, authOptions);
    const lang: DetectedLanguage =
      langHint === 'hi' || langHint === 'hi-IN'
        ? 'hi'
        : journey.context.returning_patient?.language === 'hi'
          ? 'hi'
          : 'en';

    const returning = journey.context.returning_patient;
    const isAuthenticated = Boolean(journey.context.auth_context?.authenticated);
    let greeting: string;

    if (returning) {
      const nextApt = returning.upcoming_appointments[0];
      if (lang === 'hi') {
        greeting = nextApt
          ? `नमस्ते ${returning.name} जी, मैं केयरपायलट एआई हूँ, ${CONFIG.HOSPITAL_NAME} का एआई रिसेप्शनिस्ट। मुझे दिख रहा है कि आपका ${nextApt.department_name} अपॉइंटमेंट ${nextApt.doctor_name} के साथ ${nextApt.slot_date} को है। आज मैं आपकी कैसे मदद कर सकता हूँ?`
          : `नमस्ते ${returning.name} जी, मैं केयरपायलट एआई हूँ, ${CONFIG.HOSPITAL_NAME} का एआई रिसेप्शनिस्ट। आज मैं आपकी कैसे मदद कर सकता हूँ?`;
      } else {
        greeting = nextApt
          ? `Hello ${returning.name}, this is CarePilot AI, the AI receptionist at ${CONFIG.HOSPITAL_NAME}. I see your ${nextApt.department_name} appointment with ${nextApt.doctor_name} on ${nextApt.slot_date} at ${nextApt.start_time.slice(11, 16)}. How can I help you today?`
          : `Hello ${returning.name}, welcome back to ${CONFIG.HOSPITAL_NAME}. I am CarePilot AI, your AI receptionist. How can I help you today?`;
      }
      if (returning.last_journey_summary && !isAuthenticated) {
        greeting += ` Welcome back from your recent call.`;
      }
    } else if (lang === 'hi') {
      greeting = `नमस्ते, ${CONFIG.HOSPITAL_NAME} में आपका स्वागत है। मैं केयरपायलट एआई हूँ, आपका वर्चुअल हॉस्पिटल रिसेप्शनिस्ट। क्या आप पहले से रजिस्टर्ड मरीज़ हैं और साइन-इन करना चाहते हैं, या नया रजिस्ट्रेशन कराना चाहते हैं?`;
    } else {
      greeting = `Hello and welcome to ${CONFIG.HOSPITAL_NAME}. I am CarePilot AI, your virtual hospital receptionist. Are you a returning patient looking to sign in, or would you like to register as a new patient or ask a question?`;
    }

    journey.context.disclosed_ai = true;
    saveJourney(journey);

    const existingMsgs = getConversationHistory(sessionId);
    if (existingMsgs.length === 0) {
      saveMessage(sessionId, 'agent', greeting, lang, [], 'rules');
      emitEvent(sessionId, 'agent', 'turn', {
        role: 'agent',
        text: greeting,
        language: lang,
        decided_by: 'rules',
        greeting: true,
      });
    }

    return { journey, greeting, language: lang };
  }

  /**
   * Primary unified brain entry point for voice, text box, scripted demos, and eval harness.
   */
  async *handleTurn(
    sessionId: string,
    userText: string,
    langHint = 'en',
    options?: {
      callerPhone?: string | null;
      sttMs?: number;
      signal?: AbortSignal;
      authOptions?: JourneyAuthOptions;
    }
  ): AsyncGenerator<AgentTurnEvent> {
    const turnStart = Date.now();
    const sttMs = options?.sttMs || 0;
    const journey = getOrCreateJourney(sessionId, options?.callerPhone, langHint, options?.authOptions);
    const cleanedUser = userText.trim();

    if (!cleanedUser) {
      yield { type: 'error', error: 'Empty utterance received.' };
      return;
    }

    // If a human staff member has already taken over this call, AI must stay silent.
    if (journey.context.staff_joined) {
      saveMessage(sessionId, 'patient', cleanedUser, detectLanguage(cleanedUser, langHint), [], 'patient');
      emitEvent(sessionId, 'patient', 'turn', {
        role: 'patient',
        text: cleanedUser,
        staff_active: journey.context.staff_joined,
      });
      yield {
        type: 'turn_complete',
        full_text: '',
        language: detectLanguage(cleanedUser, langHint),
        state: journey.current_state,
        sources: [],
        decided_by: 'staff',
        escalated: true,
      };
      return;
    }

    const detectedLang = detectLanguage(cleanedUser, langHint);
    journey.language = detectedLang;
    journey.context.last_user_text = cleanedUser;
    saveJourney(journey);

    saveMessage(sessionId, 'patient', cleanedUser, detectedLang, [], 'patient');
    emitEvent(sessionId, 'patient', 'turn', {
      role: 'patient',
      text: cleanedUser,
      language: detectedLang,
    });

    // Quick deterministic slot extraction
    extractQuickSlotsFromUtterance(sessionId, cleanedUser, detectedLang);

    // =========================================================================
    // PHASE 3 TIER 1: DETERMINISTIC SAFETY GUARD (RUNS BEFORE ANY LLM CALL)
    // =========================================================================
    const safety = evaluateInputSafety(cleanedUser, langHint);

    if (safety.bypass_llm && safety.scripted_reply) {
      const reply = safety.scripted_reply;

      emitEvent(sessionId, 'rules', 'safety_flag', {
        severity: safety.severity,
        category: safety.category,
        matched_rule: safety.matched_rule,
        reason: safety.reason,
        bypassed_llm: true,
        decided_by: 'rules',
      });

      if (safety.should_escalate) {
        transitionState(sessionId, JourneyState.ESCALATED, 'rules', safety.reason || safety.category);
        createStaffEscalation({
          sessionId,
          patientId: journey.patient_id,
          urgency: safety.urgency || 'CRITICAL',
          reason: safety.reason || safety.category,
          decidedBy: 'rules',
        });
      }

      const llmMs = Date.now() - turnStart;
      saveMessage(sessionId, 'agent', reply, safety.language, [], 'rules');
      emitEvent(sessionId, 'rules', 'turn', {
        role: 'agent',
        text: reply,
        language: safety.language,
        decided_by: 'rules',
        safety_category: safety.category,
      });
      emitEvent(sessionId, 'system', 'latency', {
        stt_ms: sttMs,
        llm_first_token_ms: llmMs,
        total_ms: Date.now() - turnStart,
        decided_by: 'rules',
      });

      yield {
        type: 'safety_alert',
        text: reply,
        language: safety.language,
        state: getJourney(sessionId)!.current_state,
        decided_by: 'rules',
        escalated: safety.should_escalate,
      };
      yield {
        type: 'agent_chunk',
        text: reply,
        language: safety.language,
        decided_by: 'rules',
      };
      yield {
        type: 'turn_complete',
        full_text: reply,
        language: safety.language,
        state: getJourney(sessionId)!.current_state,
        sources: [],
        decided_by: 'rules',
        escalated: safety.should_escalate,
        latency: { stt_ms: sttMs, llm_first_token_ms: llmMs, total_ms: Date.now() - turnStart },
      };
      return;
    }

    // Tier 2: Ambiguous symptom soft signal
    const isSafetyAmbiguous = safety.severity === 'AMBIGUOUS';
    if (isSafetyAmbiguous) {
      const fresh = getJourney(sessionId)!;
      fresh.context.ambiguous_turns += 1;
      saveJourney(fresh);
      emitEvent(sessionId, 'rules', 'safety_flag', {
        severity: 'AMBIGUOUS',
        category: safety.category,
        matched_rule: safety.matched_rule,
        reason: safety.reason,
        ambiguous_turns: fresh.context.ambiguous_turns,
        decided_by: 'rules',
      });

      // If caller has 2+ ambiguous symptom turns without resolution, deterministically over-escalate to nurse
      if (fresh.context.ambiguous_turns >= 2) {
        transitionState(sessionId, JourneyState.ESCALATED, 'rules', 'Persistent ambiguous symptoms — over-escalating to nurse');
        createStaffEscalation({
          sessionId,
          patientId: fresh.patient_id,
          urgency: 'HIGH',
          reason: 'Ambiguous clinical symptoms requiring nurse triage after clarifying question',
          decidedBy: 'rules',
        });
        const reply =
          detectedLang === 'hi'
            ? 'आपके लक्षणों को सुरक्षित रूप से समझने के लिए मैंने हमारे ऑन-ड्यूटी नर्स को तुरंत अलर्ट कर दिया है। कृपया लाइन पर बने रहें।'
            : detectedLang === 'hinglish'
              ? 'Aapke symptoms ko safely check karne ke liye maine hamare on-duty nurse ko turant alert bhej diya hai. Kripya line par bane rahein.'
              : 'To make sure your symptoms are assessed safely, I have alerted our on-duty nurse right away so they can speak with you. Please stay on the line.';
        saveMessage(sessionId, 'agent', reply, detectedLang, [], 'rules');
        yield { type: 'agent_chunk', text: reply, language: detectedLang, decided_by: 'rules' };
        yield {
          type: 'turn_complete',
          full_text: reply,
          language: detectedLang,
          state: JourneyState.ESCALATED,
          sources: [],
          decided_by: 'rules',
          escalated: true,
          latency: { stt_ms: sttMs, llm_first_token_ms: Date.now() - turnStart, total_ms: Date.now() - turnStart },
        };
        return;
      }
    }

    // Advance NEW_INTERACTION -> INTAKE/RESCHEDULING if appropriate
    const currentJourney = getJourney(sessionId)!;
    if (currentJourney.current_state === JourneyState.NEW_INTERACTION) {
      if (currentJourney.context.slots.intent === 'reschedule_appointment') {
        transitionState(sessionId, JourneyState.RESCHEDULING, 'rules', 'Caller intends to reschedule');
      } else {
        transitionState(sessionId, JourneyState.INTAKE, 'rules', 'Active conversation intake');
      }
    }

    // =========================================================================
    // PHASE 2: LLM TOOL-CALLING ORCHESTRATOR (GEMINI 4 HYDROGEN OR ANTHROPIC)
    // =========================================================================
    let providerInfo: { provider: 'anthropic' | 'gemini'; model: string };
    try {
      providerInfo = getActiveLlmProvider();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      yield { type: 'error', error: msg };
      return;
    }

    const collectedSources = new Set<string>();
    let escalatedByTool = false;
    let firstTokenMs = 0;
    let rawReply = '';

    try {
      if (providerInfo.provider === 'anthropic') {
        const res = await this.runAnthropicLoop(
          sessionId,
          cleanedUser,
          detectedLang,
          isSafetyAmbiguous,
          providerInfo.model,
          collectedSources,
          options?.signal
        );
        rawReply = res.text;
        escalatedByTool = res.escalated;
        firstTokenMs = Date.now() - turnStart;
      } else {
        const res = await this.runGeminiLoop(
          sessionId,
          cleanedUser,
          detectedLang,
          isSafetyAmbiguous,
          providerInfo.model,
          collectedSources,
          turnStart,
          options?.signal
        );
        rawReply = res.text;
        escalatedByTool = res.escalated;
        firstTokenMs = res.firstTokenMs || Date.now() - turnStart;
      }
    } catch (err) {
      if (options?.signal?.aborted) {
        return;
      }
      const fresh = getJourney(sessionId)!;
      fresh.context.consecutive_failures += 1;
      saveJourney(fresh);

      emitEvent(sessionId, 'system', 'audit', {
        action: 'llm_error',
        error: String(err),
        consecutive_failures: fresh.context.consecutive_failures,
      });

      if (fresh.context.consecutive_failures >= 2) {
        transitionState(sessionId, JourneyState.ESCALATED, 'rules', 'Two consecutive LLM/system failures');
        createStaffEscalation({
          sessionId,
          patientId: fresh.patient_id,
          urgency: 'HIGH',
          reason: 'Repeated assistant processing failures — staff assistance required',
          decidedBy: 'rules',
        });
        rawReply =
          'I am having trouble processing your request right now, so I have alerted our reception staff to join and help you directly.';
        escalatedByTool = true;
      } else {
        rawReply =
          'I am sorry, I had a brief hiccup on my end. Could you please repeat that for me?';
      }
    }

    if (options?.signal?.aborted) {
      return;
    }

    // Reset consecutive failure count on success
    const afterJourney = getJourney(sessionId)!;
    if (rawReply && afterJourney.context.consecutive_failures > 0) {
      afterJourney.context.consecutive_failures = 0;
      saveJourney(afterJourney);
    }

    // Clean markdown for voice output + run deterministic Output Guard (Phase 3)
    const spokenCandidate = stripMarkdownForSpeech(rawReply || 'How else may I help you today?');
    const outputCheck = checkOutputSafety(spokenCandidate, detectedLang);
    let finalReply = outputCheck.final_text;
    let decidedBy: EventActor = 'llm';

    if (!outputCheck.safe) {
      decidedBy = 'rules';
      emitEvent(sessionId, 'rules', 'safety_flag', {
        type: 'blocked_output',
        blocked_pattern: outputCheck.blocked_pattern,
        original_excerpt: spokenCandidate.slice(0, 120),
        decided_by: 'rules',
      });
    }

    const sourcesList = Array.from(collectedSources);
    saveMessage(sessionId, 'agent', finalReply, detectedLang, sourcesList, decidedBy);

    emitEvent(sessionId, decidedBy, 'turn', {
      role: 'agent',
      text: finalReply,
      language: detectedLang,
      sources: sourcesList,
      decided_by: decidedBy,
    });

    const totalMs = Date.now() - turnStart;
    emitEvent(sessionId, 'system', 'latency', {
      stt_ms: sttMs,
      llm_first_token_ms: firstTokenMs,
      total_ms: totalMs,
      provider: providerInfo.provider,
      model: providerInfo.model,
    });

    // Stream sentence-by-sentence chunks so browser TTS begins immediately
    const sentences = finalReply.match(/[^.!?।]+[.!?।]*\s*/g) || [finalReply];
    for (const sentence of sentences) {
      if (options?.signal?.aborted) return;
      const piece = sentence.trim();
      if (piece) {
        yield {
          type: 'agent_chunk',
          text: piece + ' ',
          language: detectedLang,
          decided_by: decidedBy,
        };
      }
    }

    yield {
      type: 'turn_complete',
      full_text: finalReply,
      language: detectedLang,
      state: getJourney(sessionId)!.current_state,
      sources: sourcesList,
      decided_by: decidedBy,
      escalated: escalatedByTool || getJourney(sessionId)!.current_state === JourneyState.ESCALATED,
      latency: {
        stt_ms: sttMs,
        llm_first_token_ms: firstTokenMs,
        total_ms: totalMs,
      },
    };
  }

  private async runGeminiLoop(
    sessionId: string,
    userText: string,
    detectedLang: DetectedLanguage,
    isSafetyAmbiguous: boolean,
    model: string,
    collectedSources: Set<string>,
    turnStart: number,
    signal?: AbortSignal
  ): Promise<{ text: string; escalated: boolean; firstTokenMs: number }> {
    const ai = getGeminiClient();
    const history = getConversationHistory(sessionId);

    const contents: Content[] = [];
    for (const msg of history) {
      const role = msg.role === 'patient' ? 'user' : 'model';
      if (contents.length > 0 && contents[contents.length - 1].role === role) {
        const prevPart = contents[contents.length - 1].parts?.[0];
        if (prevPart && 'text' in prevPart && typeof prevPart.text === 'string') {
          prevPart.text = `${prevPart.text}\n${msg.content}`;
        }
      } else {
        contents.push({
          role,
          parts: [{ text: msg.content }],
        });
      }
    }
    if (contents.length === 0 || contents[0].role !== 'user') {
      contents.unshift({
        role: 'user',
        parts: [{ text: '(Patient connected to hospital phone line)' }],
      });
    }

    let escalated = false;
    let firstTokenMs = 0;

    for (let step = 0; step < 6; step++) {
      if (signal?.aborted) return { text: '', escalated, firstTokenMs };

      const journey = getJourney(sessionId)!;
      const systemInstruction = buildSystemInstruction(journey, isSafetyAmbiguous, detectedLang);

      const candidateModels =
        model === 'gemini-3.5-flash-lite'
          ? ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']
          : [model, 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite'];

      let response = null;
      let lastErr: unknown = null;

      for (let attemptIdx = 0; attemptIdx < candidateModels.length; attemptIdx++) {
        const activeModel = candidateModels[attemptIdx];
        let timerId: ReturnType<typeof setTimeout> | undefined;
        try {
          const thinkingLevel =
            activeModel === 'gemini-3.5-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
          response = await Promise.race([
            ai.models.generateContent({
              model: activeModel,
              contents,
              config: {
                systemInstruction,
                thinkingConfig: { thinkingLevel },
                tools: [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }],
              },
            }),
            new Promise<never>((_, reject) => {
              timerId = setTimeout(() => reject(new Error(`LLM timeout on ${activeModel}`)), 18000);
            }),
          ]);
          if (timerId) clearTimeout(timerId);
          break;
        } catch (err) {
          if (timerId) clearTimeout(timerId);
          lastErr = err;
          const backoffMs = 800 * (attemptIdx + 1);
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }

      if (!response) {
        throw lastErr || new Error('Gemini API call failed');
      }

      if (firstTokenMs === 0) {
        firstTokenMs = Date.now() - turnStart;
      }

      const candidateContent = response.candidates?.[0]?.content;
      const calls = response.functionCalls;

      // Deterministic grounding safeguard: if caller asks a policy/prep question and model tried to answer without search_knowledge, run search_knowledge first
      if (
        step === 0 &&
        (!calls || calls.length === 0) &&
        collectedSources.size === 0 &&
        /\b(fast|fasting|visiting\s+hours|opd\s+hours|timings?|cancel(?:lation)?\s+policy|reschedul(?:e|ing)\s+policy|ecg\s+prep|x-?ray\s+prep|what\s+to\s+carry|which\s+floor|where\s+is\s+(?:the\s+)?(?:cardiology|dermatology|orthopaedics|general\s+medicine)|report\s+collection)\b/i.test(
          userText
        )
      ) {
        const kbRes = await executeTool('search_knowledge', { query: userText }, { sessionId, userText });
        if (kbRes.sources) {
          for (const s of kbRes.sources) collectedSources.add(s);
        }
        contents.push({
          role: 'model',
          parts: [{ text: 'Let me look up the exact hospital policy document for you.' }],
        });
        contents.push({
          role: 'user',
          parts: [
            {
              text: `[Hospital Knowledge Base Retrieved for grounding: ${JSON.stringify(kbRes.data)}]. Answer the patient's question strictly from these retrieved chunks (include exact hours/rules) in 1-2 short spoken sentences.`,
            },
          ],
        });
        continue;
      }

      if (calls && calls.length > 0 && candidateContent) {
        contents.push(candidateContent);
        const toolResponseParts: Array<{
          functionResponse: { id?: string; name: string; response: Record<string, unknown> };
        }> = [];

        for (const call of calls) {
          const toolRes = await executeTool(
            call.name || '',
            (call.args as Record<string, unknown>) || {},
            { sessionId, userText }
          );
          if (toolRes.sources) {
            for (const s of toolRes.sources) collectedSources.add(s);
          }
          if (toolRes.escalated) {
            escalated = true;
          }
          toolResponseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name || 'unknown',
              response: toolRes as unknown as Record<string, unknown>,
            },
          });
        }

        contents.push({
          role: 'user',
          parts: toolResponseParts,
        });
        continue;
      }

      const text = (response.text || '').trim();
      return { text, escalated, firstTokenMs };
    }

    return {
      text: 'I have updated your request. How else may I help you?',
      escalated,
      firstTokenMs,
    };
  }

  private async runAnthropicLoop(
    sessionId: string,
    userText: string,
    detectedLang: DetectedLanguage,
    isSafetyAmbiguous: boolean,
    model: string,
    collectedSources: Set<string>,
    signal?: AbortSignal
  ): Promise<{ text: string; escalated: boolean }> {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    const history = getConversationHistory(sessionId);

    const messages: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];
    for (const msg of history) {
      const role = msg.role === 'patient' ? 'user' : 'assistant';
      if (messages.length > 0 && messages[messages.length - 1].role === role) {
        messages[messages.length - 1].content = `${String(messages[messages.length - 1].content)}\n${msg.content}`;
      } else {
        messages.push({ role, content: msg.content });
      }
    }
    if (messages.length === 0 || messages[0].role !== 'user') {
      messages.unshift({ role: 'user', content: '(Call connected)' });
    }

    const anthropicTools = GEMINI_TOOL_DECLARATIONS.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: {
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(t.parameters?.properties || {}).map(([k, v]) => [
            k,
            {
              type: String(v.type || 'STRING').toLowerCase(),
              description: v.description || '',
            },
          ])
        ),
        required: t.parameters?.required || [],
      },
    }));

    let escalated = false;

    for (let step = 0; step < 6; step++) {
      if (signal?.aborted) return { text: '', escalated };

      const journey = getJourney(sessionId)!;
      const system = buildSystemInstruction(journey, isSafetyAmbiguous, detectedLang);

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey || '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 450,
          system,
          tools: anthropicTools,
          messages,
        }),
        signal,
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Anthropic API error (${res.status}): ${body}`);
      }

      const data = (await res.json()) as {
        content: Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }>;
      };
      const toolUses = data.content.filter((c) => c.type === 'tool_use');
      if (toolUses.length > 0) {
        messages.push({ role: 'assistant', content: data.content });
        const results = [];
        for (const tu of toolUses) {
          const toolRes = await executeTool(tu.name || '', tu.input || {}, { sessionId, userText });
          if (toolRes.sources) {
            for (const s of toolRes.sources) collectedSources.add(s);
          }
          if (toolRes.escalated) escalated = true;
          results.push({
            type: 'tool_result',
            tool_use_id: tu.id,
            content: JSON.stringify(toolRes),
          });
        }
        messages.push({ role: 'user', content: results });
        continue;
      }

      const text = data.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text || '')
        .join(' ')
        .trim();
      return { text, escalated };
    }

    return { text: 'How else can I assist you today?', escalated };
  }
}

export const agent = new CarePilotAgent();
