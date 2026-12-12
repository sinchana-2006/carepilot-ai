import React from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  PhoneCall,
  UserCheck,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type {
  AppointmentDirectoryItem,
  DashboardCallSummary,
  DashboardSnapshot,
  EscalationItem,
} from '../../types/carepilot';
import {
  AppointmentStatusPill,
  DecisionBadge,
  EmptyState,
  formatDurationSince,
  formatIntentLabel,
  formatLanguageLabel,
  InitialsAvatar,
  SkeletonRows,
  StateStatusPill,
  UrgencyPill,
} from '../ui/Primitives';

interface OverviewScreenProps {
  snapshot: DashboardSnapshot | null;
  appointments: AppointmentDirectoryItem[];
  staffName: string;
  chimeEnabled: boolean;
  onToggleChime: () => void;
  onTakeOver: (esc: EscalationItem) => void;
  onResolve: (escId: string) => void;
  onInspectCall: (sessionId: string) => void;
  onNavigate: (tab: 'live-calls' | 'escalations' | 'appointments') => void;
  onOpenPatientCall: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const OverviewScreen: React.FC<OverviewScreenProps> = ({
  snapshot,
  appointments,
  staffName,
  chimeEnabled,
  onToggleChime,
  onTakeOver,
  onResolve,
  onInspectCall,
  onNavigate,
  onOpenPatientCall,
}) => {
  const calls = snapshot?.calls || [];
  const openEscalations = (snapshot?.escalations || []).filter((e) => e.status !== 'RESOLVED');
  const totalCalls = calls.length;
  const escalatedCalls = calls.filter((c) => c.current_state === 'ESCALATED' || Boolean(c.staff_name)).length;
  const resolvedWithoutStaffPct =
    totalCalls > 0 ? Math.round(((totalCalls - escalatedCalls) / totalCalls) * 100) : null;

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const kpis = [
    {
      label: 'Calls today',
      value: totalCalls,
      sub: `${snapshot?.metrics.active_calls ?? 0} currently active`,
      accent: 'text-slate-900 dark:text-white',
    },
    {
      label: 'Resolved without staff',
      value: resolvedWithoutStaffPct !== null ? `${resolvedWithoutStaffPct}%` : '—',
      sub: totalCalls > 0 ? `${totalCalls - escalatedCalls} of ${totalCalls} calls` : 'No calls recorded yet',
      accent: 'text-[#0F766E] dark:text-teal-400',
    },
    {
      label: 'Open escalations',
      value: openEscalations.length,
      sub: openEscalations.some((e) => e.urgency === 'CRITICAL') ? 'Critical alert active' : 'Queue clear',
      accent: openEscalations.length > 0 ? 'text-[#DC2626] dark:text-red-400' : 'text-slate-900 dark:text-white',
    },
    {
      label: 'Appointments booked by AI',
      value: appointments.filter((a) => a.status !== 'CANCELLED').length,
      sub: 'Confirmed & rescheduled',
      accent: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Avg response time',
      value: snapshot?.metrics.avg_latency_ms ? `${snapshot.metrics.avg_latency_ms} ms` : '—',
      sub: 'First-response latency',
      accent: 'text-slate-900 dark:text-white',
      mono: true,
    },
    {
      label: 'Tool failures',
      value: snapshot?.metrics.tool_failures ?? 0,
      sub: snapshot?.fail_mode ? 'Scheduling unavailable' : 'Hospital system connected',
      accent:
        (snapshot?.metrics.tool_failures ?? 0) > 0
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-slate-900 dark:text-white',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">
            {getGreeting()}, {staffName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {todayLabel} · Front-desk voice operations at Aarogya Multi-Specialty Hospital
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleChime}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
        >
          {chimeEnabled ? (
            <Volume2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-400" />
          )}
          Escalation chime {chimeEnabled ? 'On' : 'Muted'}
        </button>
      </div>

      {/* Slim System Status Row */}
      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <span className="font-medium text-slate-500 dark:text-slate-400 mr-1">System status</span>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-medium ${
            snapshot?.fail_mode
              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60'
              : 'bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 border-[#E5E7EB] dark:border-[#232D3B]'
          }`}
        >
          <CheckCircle2
            className={`w-3.5 h-3.5 shrink-0 ${
              snapshot?.fail_mode ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          />
          Hospital system: {snapshot?.fail_mode ? 'Unavailable' : 'Connected'}
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          Messaging: Active
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          Knowledge base: Ready
        </span>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div
              className={`text-2xl font-semibold mt-1.5 tabular-nums ${kpi.accent} ${
                kpi.mono ? 'font-mono text-xl leading-8' : ''
              }`}
            >
              {kpi.value}
            </div>
            <div className="text-[12px] text-slate-500 dark:text-slate-400 mt-1 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Needs Attention Now (Escalation Queue) */}
      <section className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertOctagon
              className={`w-5 h-5 ${
                openEscalations.length > 0 ? 'text-[#DC2626]' : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Needs attention now</h2>
            {openEscalations.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-[#DC2626] dark:bg-red-950/60 dark:text-red-300 tabular-nums">
                {openEscalations.length} open
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('escalations')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline whitespace-nowrap"
          >
            View all escalations <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {!snapshot ? (
          <SkeletonRows count={2} />
        ) : openEscalations.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
            title="All clear — no patients waiting for staff"
            message="Clinical red flags, ambiguous symptoms, and manual assistance requests appear here immediately."
          />
        ) : (
          <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
            {openEscalations.map((esc) => {
              const isCriticalOpen = esc.urgency === 'CRITICAL' && esc.status === 'OPEN';
              return (
                <div
                  key={esc.id}
                  className={`rounded-[12px] border p-4 space-y-3 transition-all duration-150 ${
                    isCriticalOpen
                      ? 'bg-red-50/70 dark:bg-red-950/30 border-[#DC2626] critical-pulse'
                      : 'bg-slate-50/70 dark:bg-[#0F141C] border-[#E5E7EB] dark:border-[#232D3B]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UrgencyPill urgency={esc.urgency} />
                      <DecisionBadge decidedBy={esc.decided_by} />
                    </div>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(esc.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{esc.reason}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{esc.summary}</p>
                  </div>

                  {esc.assigned_staff && (
                    <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5" /> Assigned to {esc.assigned_staff}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {esc.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => onTakeOver(esc)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap ${
                          esc.urgency === 'CRITICAL'
                            ? 'bg-[#DC2626] hover:bg-red-700'
                            : 'bg-[#0F766E] hover:bg-[#0D655E]'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" /> Take Over
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectCall(esc.session_id)}
                      className="px-3 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      Open Call
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolve(esc.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom Split: Live Calls + Recent Bookings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Live Calls */}
        <section className="xl:col-span-7 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
              <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Live calls</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live-calls')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline"
            >
              Open workspace <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!snapshot ? (
            <SkeletonRows count={3} />
          ) : calls.length === 0 ? (
            <EmptyState
              icon={<PhoneCall className="w-5 h-5" />}
              title="No active calls right now"
              message="Incoming calls handled by CarePilot AI will appear here with live state and transcripts."
              action={
                <button
                  type="button"
                  onClick={onOpenPatientCall}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white transition-colors"
                >
                  Open Patient Call
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
              {calls.slice(0, 6).map((call: DashboardCallSummary) => (
                <button
                  key={call.session_id}
                  type="button"
                  onClick={() => onInspectCall(call.session_id)}
                  className="w-full text-left px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <InitialsAvatar
                      name={call.patient_name}
                      tone={call.current_state === 'ESCALATED' ? 'red' : 'teal'}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {call.patient_name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 truncate">
                        <span className="font-mono">{call.phone_masked}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatLanguageLabel(call.language)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{formatIntentLabel(call.intent)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <StateStatusPill state={call.current_state} />
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums w-10 text-right">
                      {formatDurationSince(call.started_at)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Bookings */}
        <section className="xl:col-span-5 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
              <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Recent bookings</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline"
            >
              All appointments <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {appointments.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck className="w-5 h-5" />}
              title="No appointments scheduled"
              message="Appointments booked or rescheduled by CarePilot AI will appear here automatically."
            />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
              {appointments.slice(0, 6).map((apt) => (
                <div key={apt.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {apt.patient_name}
                      </span>
                      <span className="text-xs font-mono text-[#0F766E] dark:text-teal-400">
                        {apt.booking_reference}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {apt.doctor_name} · {apt.department_name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      {apt.slot_date} at {apt.start_time}
                    </div>
                  </div>
                  <AppointmentStatusPill status={apt.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Outage Alert Strip only when fail_mode is active */}
      {snapshot?.fail_mode && (
        <div className="rounded-[14px] border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 px-4 py-3 flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
          <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            The hospital scheduling system is temporarily unavailable. CarePilot AI is saving caller details and creating staff follow-up tasks automatically.
          </span>
        </div>
      )}
    </div>
  );
};
