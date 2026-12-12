import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Info,
  Shield,
  ShieldAlert,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { CarePilotEvent, ToastMessage } from '../../types/carepilot';

export const STATE_LABELS: Record<string, string> = {
  NEW_INTERACTION: 'Connected',
  IDENTITY_VERIFICATION: 'Verifying identity',
  REGISTRATION: 'New patient registration',
  INTAKE: 'Understanding request',
  DEPARTMENT_SELECTION: 'Selecting department',
  SCHEDULING: 'Checking availability',
  CONFIRM: 'Confirming details',
  APPOINTMENT_CONFIRMED: 'Appointment confirmed',
  RESCHEDULING: 'Rescheduling visit',
  PREPARATION: 'Visit preparation',
  INFO: 'Hospital information',
  FOLLOW_UP: 'Staff follow-up',
  ESCALATED: 'Escalated to staff',
  COMPLETED: 'Completed',
};

export const PATIENT_FRIENDLY_STATE: Record<string, string> = {
  IDLE: 'Ready when you are',
  NEW_INTERACTION: 'Connected to reception',
  IDENTITY_VERIFICATION: 'Confirming your details',
  REGISTRATION: 'Creating your patient profile',
  INTAKE: 'Listening to how we can help',
  DEPARTMENT_SELECTION: 'Finding the right department',
  SCHEDULING: 'Checking doctor availability',
  CONFIRM: 'Reviewing your appointment details',
  APPOINTMENT_CONFIRMED: 'Appointment confirmed',
  RESCHEDULING: 'Updating your appointment',
  PREPARATION: 'Sharing visit preparation details',
  INFO: 'Answering your hospital question',
  FOLLOW_UP: 'Saving your details for our desk team',
  ESCALATED: 'Alerting our on-duty care team',
  COMPLETED: 'All set for your visit',
};

export function formatStateLabel(state: string): string {
  return STATE_LABELS[state] || state.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function formatLanguageLabel(lang?: string | null): string {
  if (!lang) return 'English';
  const l = lang.toLowerCase();
  if (l === 'hi' || l === 'hi-in') return 'हिन्दी';
  if (l === 'hinglish') return 'Hinglish';
  return 'English';
}

export function formatIntentLabel(intent?: string | null): string {
  if (!intent || intent === 'general_inquiry') return 'General inquiry';
  return intent.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

export function getInitials(name?: string | null): string {
  if (!name || name === 'New Caller' || name === 'Unidentified Caller') return 'NC';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatDurationSince(startedAt: string): string {
  const sec = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatToolLabel(toolName: string): string {
  const map: Record<string, string> = {
    lookup_patient: 'Look up patient profile',
    verify_identity: 'Verify date of birth',
    register_patient: 'Register new patient',
    list_departments: 'List hospital departments',
    list_doctors: 'Find available doctors',
    check_availability: 'Check open appointment slots',
    book_appointment: 'Create appointment booking',
    reschedule_appointment: 'Reschedule appointment',
    cancel_appointment: 'Cancel appointment',
    get_queue_status: 'Check OPD queue token',
    get_billing_status: 'Check billing status',
    get_report_status: 'Check diagnostic reports',
    search_knowledge: 'Search hospital knowledge base',
    send_notification: 'Send SMS / WhatsApp message',
    request_human: 'Alert on-duty staff',
  };
  return map[toolName] || toolName.replace(/_/g, ' ');
}

export function formatSourceTitle(source: string): string {
  const clean = source
    .replace(/^.*[\\/]/, '')
    .replace(/\.md$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!clean) return 'Hospital guide';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function describeAuditEvent(ev: CarePilotEvent): string {
  const p = ev.payload || {};
  switch (ev.type) {
    case 'state_change':
      return `Journey moved ${p.from ? `from ${formatStateLabel(String(p.from))} ` : ''}to ${formatStateLabel(String(p.to || ''))}${p.reason ? ` — ${String(p.reason)}` : ''}`;
    case 'turn':
      return `${String(p.role || ev.actor) === 'patient' ? 'Patient said' : 'CarePilot replied'}: "${String(p.text || '').slice(0, 95)}${String(p.text || '').length > 95 ? '…' : ''}"`;
    case 'tool_call':
      return `Requested ${formatToolLabel(String(p.tool_name || ''))}`;
    case 'tool_result':
      return `${formatToolLabel(String(p.tool_name || ''))} ${p.ok ? 'succeeded' : 'failed'} in ${p.latency_ms ?? 0}ms${p.retried ? ' (retried)' : ''}${p.summary ? ` · ${String(p.summary)}` : ''}`;
    case 'safety_flag':
      return `Safety guardrail triggered (${String(p.category || p.type || 'policy')})${p.reason ? ` — ${String(p.reason)}` : ''}`;
    case 'escalation':
      return `${String(p.urgency || 'HIGH')} escalation opened: ${String(p.reason || 'Staff review required')}`;
    case 'handoff':
      if (p.action === 'staff_takeover') {
        return `${String(p.staff_name || 'Staff member')} took over the active call`;
      }
      return `Escalation handoff packet sent to staff queue (${String(p.urgency || 'HIGH')})`;
    case 'notification':
      return `Sent ${String(p.channel || 'SMS')} (${String(p.template || 'Update').replace(/_/g, ' ')}) to ${String(p.phone_masked || 'patient')}`;
    case 'slots_updated': {
      const changed = p.changed ? Object.keys(p.changed as Record<string, unknown>) : [];
      return changed.length > 0
        ? `Updated patient fields: ${changed.join(', ')}`
        : 'Loaded returning patient context from hospital records';
    }
    case 'latency':
      return `Turn completed in ${p.total_ms ?? 0}ms (first response ${p.llm_first_token_ms ?? 0}ms)`;
    case 'audit':
      if (p.message) return String(p.message);
      if (p.action) return String(p.action).replace(/_/g, ' ');
      return 'System audit entry recorded';
    default:
      return String(p.message || ev.type);
  }
}

export const InitialsAvatar: React.FC<{
  name?: string | null;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'teal' | 'slate' | 'red';
}> = ({ name, size = 'md', tone = 'teal' }) => {
  const sizes = {
    sm: 'w-7 h-7 text-[11px]',
    md: 'w-9 h-9 text-xs',
    lg: 'w-11 h-11 text-sm',
  }[size];
  const tones = {
    teal: 'bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/80 dark:text-teal-300 border-[#0F766E]/20 dark:border-teal-800/60',
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700',
    red: 'bg-red-50 text-[#DC2626] dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-900/60',
  }[tone];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full font-semibold border shrink-0 select-none ${sizes} ${tones}`}
    >
      {getInitials(name)}
    </span>
  );
};

export const StateStatusPill: React.FC<{ state: string }> = ({ state }) => {
  const label = formatStateLabel(state);
  if (state === 'ESCALATED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-50 text-[#DC2626] border border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900/60 whitespace-nowrap">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (state === 'APPOINTMENT_CONFIRMED' || state === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (state === 'FOLLOW_UP' || state === 'CONFIRM' || state === 'IDENTITY_VERIFICATION') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-teal-50 text-[#0F766E] border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-900/60 whitespace-nowrap">
      <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
      {label}
    </span>
  );
};

export const UrgencyPill: React.FC<{ urgency: string }> = ({ urgency }) => {
  const u = urgency.toUpperCase();
  if (u === 'CRITICAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#DC2626] text-white whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        Critical
      </span>
    );
  }
  if (u === 'HIGH') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        High priority
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0" />
      Standard
    </span>
  );
};

export const AppointmentStatusPill: React.FC<{ status: string }> = ({ status }) => {
  const s = status.toUpperCase();
  if (s === 'CONFIRMED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Confirmed
      </span>
    );
  }
  if (s === 'RESCHEDULED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-teal-50 text-[#0F766E] border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-900/60 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        Rescheduled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      Cancelled
    </span>
  );
};

export const DecisionBadge: React.FC<{ decidedBy?: string | null }> = ({ decidedBy }) => {
  if (decidedBy === 'rules') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60 whitespace-nowrap">
        <Shield className="w-3 h-3 shrink-0" />
        Rules
      </span>
    );
  }
  if (decidedBy === 'staff') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
        <UserCheck className="w-3 h-3 shrink-0" />
        Staff
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-teal-50 text-[#0F766E] border border-teal-200/80 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-900/60 whitespace-nowrap">
      <Bot className="w-3 h-3 shrink-0" />
      AI
    </span>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  message: string;
  action?: React.ReactNode;
}> = ({ icon, title, message, action }) => (
  <div className="py-12 px-6 text-center flex flex-col items-center justify-center">
    <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-3">
      {icon}
    </div>
    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</p>
    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">{message}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const SkeletonRows: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="p-4 flex items-center gap-3 animate-pulse">
        <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
          <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-2/3" />
        </div>
        <div className="h-6 w-20 bg-slate-200 dark:bg-slate-800 rounded-full" />
      </div>
    ))}
  </div>
);

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none"
    >
      {toasts.map((t) => {
        const styles =
          t.tone === 'danger'
            ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/95 dark:text-red-100'
            : t.tone === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/95 dark:text-amber-100'
              : t.tone === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/95 dark:text-emerald-100'
                : 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-[#131922] dark:text-slate-100';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-[14px] border p-3.5 shadow-lg flex items-start justify-between gap-3 transition-all duration-150 ${styles}`}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t.title}</p>
              {t.description && <p className="text-xs opacity-85 mt-0.5">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="p-1 rounded-md opacity-70 hover:opacity-100 shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
