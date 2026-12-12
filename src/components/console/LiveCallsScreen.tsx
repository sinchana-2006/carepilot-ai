import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { DashboardCallSummary, SessionDetail } from '../../types/carepilot';
import {
  DecisionBadge,
  EmptyState,
  formatDurationSince,
  formatIntentLabel,
  formatLanguageLabel,
  formatSourceTitle,
  formatStateLabel,
  formatToolLabel,
  InitialsAvatar,
  SkeletonRows,
  StateStatusPill,
} from '../ui/Primitives';

interface LiveCallsScreenProps {
  calls: DashboardCallSummary[];
  selectedSessionId: string | null;
  sessionDetail: SessionDetail | null;
  loadingDetail: boolean;
  revealedPii: Record<string, { phone: string; dob: string }>;
  onSelectSession: (sid: string) => void;
  onRevealPii: (sid: string) => void;
  onOpenPatientCall: () => void;
}

const ORDERED_MILESTONES = [
  'NEW_INTERACTION',
  'IDENTITY_VERIFICATION',
  'REGISTRATION',
  'INTAKE',
  'DEPARTMENT_SELECTION',
  'SCHEDULING',
  'CONFIRM',
  'APPOINTMENT_CONFIRMED',
  'RESCHEDULING',
  'PREPARATION',
  'INFO',
  'FOLLOW_UP',
  'ESCALATED',
  'COMPLETED',
];

export const LiveCallsScreen: React.FC<LiveCallsScreenProps> = ({
  calls,
  selectedSessionId,
  sessionDetail,
  loadingDetail,
  revealedPii,
  onSelectSession,
  onRevealPii,
  onOpenPatientCall,
}) => {
  const visitedStates = new Set((sessionDetail?.state_history || []).map((s) => s.to));
  if (sessionDetail?.current_state) visitedStates.add(sessionDetail.current_state);

  // Build concise, chronological horizontal stepper from visited states + next milestone
  const stepperStates = ORDERED_MILESTONES.filter(
    (st) =>
      visitedStates.has(st) ||
      (!visitedStates.has('ESCALATED') &&
        ['NEW_INTERACTION', 'SCHEDULING', 'CONFIRM', 'APPOINTMENT_CONFIRMED'].includes(st))
  );

  const turnLatencies = (sessionDetail?.events || [])
    .filter((e) => e.type === 'latency')
    .slice(-5)
    .map((e, idx) => ({
      turn: idx + 1,
      stt: Number(e.payload.stt_ms || 0),
      llm: Number(e.payload.llm_first_token_ms || 0),
      total: Number(e.payload.total_ms || 0),
    }));

  const piiForSelected = selectedSessionId ? revealedPii[selectedSessionId] : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">Live calls</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Real-time call transcripts, verified patient intake, journey progress, and hospital system actions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Pane: Call List */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">Call queue</h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">{calls.length}</span>
          </div>

          {calls.length === 0 ? (
            <EmptyState
              icon={<PhoneCall className="w-5 h-5" />}
              title="No calls recorded yet"
              message="Start a patient call to watch transcripts, slots, and hospital bookings update live."
              action={
                <button
                  type="button"
                  onClick={onOpenPatientCall}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white transition-colors"
                >
                  Open Patient Call
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B] max-h-[760px] overflow-y-auto">
              {calls.map((c) => {
                const selected = c.session_id === selectedSessionId;
                return (
                  <button
                    key={c.session_id}
                    type="button"
                    onClick={() => onSelectSession(c.session_id)}
                    className={`w-full text-left p-4 transition-colors ${
                      selected
                        ? 'bg-[#0F766E]/[0.07] dark:bg-teal-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <InitialsAvatar
                          name={c.patient_name}
                          size="sm"
                          tone={c.current_state === 'ESCALATED' ? 'red' : 'teal'}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {c.patient_name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {c.phone_masked}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatDurationSince(c.started_at)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <StateStatusPill state={c.current_state} />
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {formatLanguageLabel(c.language)} · {formatIntentLabel(c.intent)}
                      </span>
                    </div>

                    {c.staff_name && (
                      <div className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5" /> Handled by {c.staff_name}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Pane: Call Inspector */}
        <section className="lg:col-span-8 space-y-5">
          {loadingDetail && !sessionDetail ? (
            <div className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-4">
              <SkeletonRows count={5} />
            </div>
          ) : !sessionDetail ? (
            <div className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px]">
              <EmptyState
                icon={<PhoneCall className="w-5 h-5" />}
                title="Select a call to inspect"
                message="Choose any active or recent conversation on the left to view its journey progress, transcript, and tool activity."
              />
            </div>
          ) : (
            <>
              {/* Header + Horizontal Journey Stepper */}
              <div className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <InitialsAvatar
                      name={sessionDetail.slots.name || 'Caller'}
                      size="lg"
                      tone={sessionDetail.current_state === 'ESCALATED' ? 'red' : 'teal'}
                    />
                    <div>
                      <h2 className="text-[18px] font-semibold text-slate-900 dark:text-white">
                        {sessionDetail.slots.name || 'New Caller'}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono">
                          {piiForSelected ? piiForSelected.phone : sessionDetail.phone_masked}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatLanguageLabel(sessionDetail.language)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <StateStatusPill state={sessionDetail.current_state} />
                    {sessionDetail.staff_joined && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60">
                        <UserCheck className="w-3.5 h-3.5" /> {sessionDetail.staff_joined}
                      </span>
                    )}
                  </div>
                </div>

                {/* Horizontal Journey Progress Stepper */}
                <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#232D3B]">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">Journey progress</div>
                  <ol className="flex items-center gap-2 overflow-x-auto pb-1">
                    {stepperStates.map((st, idx) => {
                      const isCurrent = sessionDetail.current_state === st;
                      const isVisited = visitedStates.has(st);
                      const isEscalated = st === 'ESCALATED';
                      return (
                        <li key={st} className="flex items-center gap-2 shrink-0">
                          <div
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              isCurrent
                                ? isEscalated
                                  ? 'bg-[#DC2626] text-white border-[#DC2626]'
                                  : 'bg-[#0F766E] text-white border-[#0F766E]'
                                : isVisited
                                  ? 'bg-teal-50/70 dark:bg-teal-950/40 text-[#0F766E] dark:text-teal-300 border-teal-200 dark:border-teal-900/60'
                                  : 'bg-slate-50 dark:bg-[#0F141C] text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <span className="w-4 h-4 rounded-full text-[10px] font-mono inline-flex items-center justify-center bg-black/10 dark:bg-white/10">
                              {idx + 1}
                            </span>
                            <span>{formatStateLabel(st)}</span>
                          </div>
                          {idx < stepperStates.length - 1 && (
                            <span className="w-4 h-px bg-slate-300 dark:bg-slate-700 shrink-0" aria-hidden="true" />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>

              {/* Extracted Information + Latency Row */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Extracted Information Card */}
                <div className="xl:col-span-7 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                      Extracted information
                    </h3>
                    <button
                      type="button"
                      onClick={() => onRevealPii(sessionDetail.session_id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      {piiForSelected ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Hide phone & DOB
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> Reveal phone & DOB
                        </>
                      )}
                    </button>
                  </div>

                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3.5 text-sm">
                    {[
                      { label: 'Patient name', value: sessionDetail.slots.name },
                      { label: 'Age', value: sessionDetail.slots.age ? `${sessionDetail.slots.age} yrs` : null },
                      {
                        label: 'Phone',
                        value: piiForSelected ? piiForSelected.phone : sessionDetail.slots.phone || sessionDetail.phone_masked,
                        mono: true,
                      },
                      {
                        label: 'Date of birth',
                        value: piiForSelected ? piiForSelected.dob : sessionDetail.slots.dob,
                        mono: true,
                      },
                      { label: 'Department', value: sessionDetail.slots.department },
                      { label: 'Doctor', value: sessionDetail.slots.doctor },
                      { label: 'Selected slot', value: sessionDetail.slots.chosen_slot, mono: true },
                      { label: 'Booking ref', value: sessionDetail.slots.booking_reference, mono: true },
                      { label: 'Language', value: formatLanguageLabel(sessionDetail.slots.language || sessionDetail.language) },
                    ].map((field) => (
                      <div key={field.label} className="min-w-0">
                        <dt className="text-[12px] text-slate-500 dark:text-slate-400">{field.label}</dt>
                        <dd
                          className={`mt-0.5 truncate font-medium ${
                            field.value
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-400 dark:text-slate-600'
                          } ${field.mono ? 'font-mono text-xs' : 'text-sm'}`}
                        >
                          {field.value || '—'}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-4 pt-3 border-t border-[#E5E7EB] dark:border-[#232D3B] flex flex-wrap items-center gap-3 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        sessionDetail.slots.verified
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {sessionDetail.slots.verified ? 'Identity verified' : 'Awaiting DOB verification'}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-slate-600 dark:text-slate-400">
                      Booking confirmation: {sessionDetail.slots.confirmed_by_patient ? 'Confirmed by patient' : 'Not yet confirmed'}
                    </span>
                  </div>
                </div>

                {/* Compact Latency Breakdown */}
                <div className="xl:col-span-5 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-center gap-2 mb-4">
                    <Clock className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                    <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">Response latency</h3>
                  </div>

                  {turnLatencies.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                      Per-turn latency measurements appear after the first patient reply.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {turnLatencies.map((l) => {
                        const maxScale = Math.max(2000, l.total);
                        const sttPct = Math.min(100, (l.stt / maxScale) * 100);
                        const llmPct = Math.min(100, (l.llm / maxScale) * 100);
                        return (
                          <div key={l.turn} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                              <span>Turn {l.turn}</span>
                              <span>
                                {l.llm}ms first response · {l.total}ms total
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                              <div className="bg-slate-400 dark:bg-slate-500 h-full" style={{ width: `${sttPct}%` }} />
                              <div className="bg-[#0F766E] dark:bg-teal-500 h-full" style={{ width: `${Math.max(4, llmPct)}%` }} />
                            </div>
                          </div>
                        );
                      })}
                      <div className="pt-2 flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" /> Speech capture
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E] inline-block" /> Assistant response
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Transcript Chat Bubbles + Tool Activity Timeline */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Transcript Chat Bubbles */}
                <div className="xl:col-span-7 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col">
                  <div className="px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#232D3B]">
                    <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">Conversation transcript</h3>
                  </div>

                  <div className="p-4 space-y-3.5 max-h-[440px] overflow-y-auto bg-[#F8FAFC] dark:bg-[#0D1117]">
                    {sessionDetail.messages.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8">No transcript messages yet.</p>
                    ) : (
                      sessionDetail.messages.map((m) => {
                        const isPatient = m.role === 'patient';
                        const isStaff = m.role === 'staff';
                        return (
                          <div
                            key={m.id}
                            className={`flex flex-col ${isPatient ? 'items-end' : 'items-start'}`}
                          >
                            <div className="flex items-center gap-2 mb-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-medium">
                                {isPatient ? 'Patient' : isStaff ? 'Hospital Staff' : 'CarePilot AI'}
                              </span>
                              {!isPatient && <DecisionBadge decidedBy={m.decided_by} />}
                              <span className="font-mono tabular-nums">
                                {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>

                            <div
                              className={`max-w-[88%] rounded-[14px] px-4 py-2.5 text-sm leading-relaxed ${
                                isPatient
                                  ? 'bg-[#0F766E] text-white'
                                  : isStaff
                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100 border border-emerald-200 dark:border-emerald-800'
                                    : 'bg-white dark:bg-[#131922] text-slate-800 dark:text-slate-100 border border-[#E5E7EB] dark:border-[#232D3B]'
                              }`}
                            >
                              <p>{m.content}</p>
                              {m.sources && m.sources.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px] text-[#0F766E] dark:text-teal-400">
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span>Approved guide:</span>
                                  <span>{m.sources.map(formatSourceTitle).join(', ')}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Tool Activity Timeline */}
                <div className="xl:col-span-5 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col">
                  <div className="px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                      <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">Tool activity</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {sessionDetail.tool_executions.length}
                    </span>
                  </div>

                  <div className="p-4 max-h-[440px] overflow-y-auto">
                    {sessionDetail.tool_executions.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                        No hospital system tools invoked during this call yet.
                      </p>
                    ) : (
                      <ol className="space-y-3">
                        {sessionDetail.tool_executions.map((t) => {
                          const ok = t.status === 'SUCCESS';
                          return (
                            <li
                              key={t.id}
                              className="p-3 rounded-xl border border-[#E5E7EB] dark:border-[#232D3B] bg-slate-50/60 dark:bg-[#0F141C] space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                  {formatToolLabel(t.tool_name)}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                                    ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#DC2626] dark:text-red-400'
                                  }`}
                                >
                                  {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                                  {ok ? 'Success' : 'Failed'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                <span>{t.latency_ms}ms</span>
                                {t.retried === 1 && (
                                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-sans font-medium">
                                    <RefreshCw className="w-3 h-3" /> Retried once
                                  </span>
                                )}
                                <span>{new Date(t.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
