export interface ExtractedSlots {
  patient_id?: string | null;
  name?: string | null;
  age?: number | null;
  phone?: string | null;
  dob?: string | null;
  consent?: boolean | null;
  department?: string | null;
  department_id?: string | null;
  doctor?: string | null;
  doctor_id?: string | null;
  preferred_date?: string | null;
  chosen_slot?: string | null;
  chosen_slot_id?: string | null;
  appointment_id?: string | null;
  booking_reference?: string | null;
  language?: string | null;
  intent?: string | null;
  verified?: boolean;
  confirmed_by_patient?: boolean;
}

export interface CarePilotEvent {
  id: string;
  session_id: string;
  ts: string;
  actor: 'patient' | 'agent' | 'rules' | 'llm' | 'staff' | 'system';
  type:
    | 'turn'
    | 'state_change'
    | 'slots_updated'
    | 'tool_call'
    | 'tool_result'
    | 'safety_flag'
    | 'escalation'
    | 'handoff'
    | 'notification'
    | 'latency'
    | 'audit';
  payload: Record<string, unknown>;
}

export interface PhoneNotification {
  notification_id: string;
  channel: 'SMS' | 'WHATSAPP';
  template: string;
  body: string;
  ts: string;
}

export interface ChatCaption {
  id: string;
  role: 'patient' | 'agent' | 'staff' | 'system';
  text: string;
  ts: string;
  language?: string;
  sources?: string[];
  decided_by?: string;
  latency?: {
    stt_ms: number;
    llm_first_token_ms: number;
    first_audio_ms?: number;
    total_ms: number;
  };
  safety?: boolean;
}

export interface DashboardCallSummary {
  session_id: string;
  patient_id: string | null;
  patient_name: string;
  phone_masked: string;
  language: string;
  intent: string;
  current_state: string;
  status: string;
  staff_name: string | null;
  slots: ExtractedSlots;
  state_history: Array<{ from: string | null; to: string; ts: string; actor: string; reason?: string }>;
  started_at: string;
  updated_at: string;
}

export interface EscalationItem {
  id: string;
  session_id: string;
  patient_id: string | null;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  reason: string;
  summary: string;
  collected_slots: ExtractedSlots;
  journey_state: string;
  decided_by: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  assigned_staff: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardSnapshot {
  metrics: {
    active_calls: number;
    completed_journeys: number;
    pending_escalations: number;
    tool_failures: number;
    avg_latency_ms: number;
  };
  fail_mode: boolean;
  llm: { provider: string; model: string };
  calls: DashboardCallSummary[];
  escalations: EscalationItem[];
  audit_events: CarePilotEvent[];
}

export interface SessionDetail {
  session_id: string;
  current_state: string;
  status: string;
  language: string;
  intent: string | null;
  phone_masked: string;
  staff_joined: string | null;
  slots: ExtractedSlots;
  state_history: Array<{ from: string | null; to: string; ts: string; actor: string; reason?: string }>;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    language: string;
    sources: string[];
    decided_by: string;
    created_at: string;
  }>;
  tool_executions: Array<{
    id: string;
    tool_name: string;
    args: Record<string, unknown>;
    result: Record<string, unknown>;
    status: string;
    latency_ms: number;
    retried: number;
    created_at: string;
  }>;
  notifications: Array<{
    id: string;
    channel: string;
    template: string;
    body: string;
    created_at: string;
  }>;
  escalations: EscalationItem[];
  events: CarePilotEvent[];
}

export interface AppointmentDirectoryItem {
  id: string;
  booking_reference: string;
  status: string;
  patient_id: string;
  patient_name: string;
  patient_ref: string;
  doctor_name: string;
  department_name: string;
  slot_date: string;
  start_time: string;
  booked_by: string;
  created_at: string;
}

export interface PatientDirectoryItem {
  id: string;
  name: string;
  age: number;
  phone_masked: string;
  language: string;
  appointment_count: number;
  created_at: string;
  journeys: Array<{
    session_id: string;
    current_state: string;
    status: string;
    intent: string | null;
    language: string;
    started_at: string;
    updated_at: string;
  }>;
}

export interface DirectoryResponse {
  appointments: AppointmentDirectoryItem[];
  patients: PatientDirectoryItem[];
  knowledge_count: number;
  knowledge_files: string[];
  notifications_count: number;
}

export type UserRole = 'PATIENT' | 'NURSE' | 'ADMIN';

export interface AuthUser {
  session_id: string;
  user_id: string;
  role: UserRole;
  patient_id: string | null;
  display_name: string;
  auth_method: 'receptionist_assisted' | 'manual_patient' | 'staff_credentials';
  staff_badge?: string | null;
  department_name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface PublicDepartment {
  id: string;
  name: string;
  floor: string;
  wing: string;
  description: string;
}

export interface PublicDoctor {
  id: string;
  name: string;
  qualification: string;
  languages: string;
  consultation_fee: number;
  department_id: string;
  department_name: string;
  floor: string;
  wing: string;
}

export interface PublicDirectoryResponse {
  hospital_name: string;
  emergency_number: string;
  departments: PublicDepartment[];
  doctors: PublicDoctor[];
}

export interface PatientOverviewResponse {
  patient: {
    id: string;
    name: string;
    age: number;
    phone_masked: string;
    language: string;
    created_at: string;
  };
  appointments: Array<{
    id: string;
    booking_reference: string;
    status: string;
    notes: string;
    doctor_name: string;
    qualification: string;
    department_name: string;
    floor: string;
    wing: string;
    slot_date: string;
    start_time: string;
    end_time: string;
  }>;
  reports: Array<{
    id: string;
    report_name: string;
    status: string;
    ready_at: string;
    collection_desk: string;
  }>;
  billing: Array<{
    id: string;
    invoice_no: string;
    description: string;
    amount_inr: number;
    status: string;
    updated_at: string;
  }>;
  queue: Array<{
    id: string;
    token_number: string;
    patients_ahead: number;
    estimated_wait_mins: number;
    status: string;
    department_name: string;
  }>;
  notifications: Array<{
    id: string;
    channel: string;
    template: string;
    body: string;
    created_at: string;
  }>;
  past_calls: Array<{
    session_id: string;
    current_state: string;
    status: string;
    intent: string | null;
    language: string;
    started_at: string;
    updated_at: string;
  }>;
}

export interface ContactInquiryItem {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  topic: string;
  message: string;
  status: string;
  created_at: string;
}

export type PublicPageRoute = 'home' | 'about' | 'how-it-works' | 'departments' | 'contact';

export type ConsoleTab =
  | 'overview'
  | 'live-calls'
  | 'escalations'
  | 'appointments'
  | 'patients'
  | 'audit-log'
  | 'ai-safety'
  | 'integrations'
  | 'inquiries';

export type ScriptedJourneyKey = 'A' | 'B' | 'C' | 'C_HI' | 'PRIVACY';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'warning' | 'danger' | 'info';
}
