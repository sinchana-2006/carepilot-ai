import React, { useMemo, useState } from 'react';
import {
  Bot,
  Calendar,
  FileClock,
  History,
  PhoneCall,
  Users,
} from 'lucide-react';
import type {
  AppointmentDirectoryItem,
  CarePilotEvent,
  PatientDirectoryItem,
} from '../../types/carepilot';
import {
  AppointmentStatusPill,
  describeAuditEvent,
  EmptyState,
  formatIntentLabel,
  formatLanguageLabel,
  InitialsAvatar,
  StateStatusPill,
} from '../ui/Primitives';

/* ============================================================================
 * APPOINTMENTS SCREEN
 * ============================================================================ */
export const AppointmentsScreen: React.FC<{
  appointments: AppointmentDirectoryItem[];
  searchQuery: string;
}> = ({ appointments, searchQuery }) => {
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const departments = useMemo(
    () => Array.from(new Set(appointments.map((a) => a.department_name))).sort(),
    [appointments]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments.filter((a) => {
      if (deptFilter !== 'ALL' && a.department_name !== deptFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (q) {
        const hay = `${a.booking_reference} ${a.patient_name} ${a.patient_ref} ${a.doctor_name} ${a.department_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [appointments, deptFilter, statusFilter, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">Appointments</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Live hospital appointment bookings synchronized with Aarogya scheduling records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="RESCHEDULED">Rescheduled</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-5 h-5" />}
            title="No matching appointments"
            message="Adjust your filters or wait for new bookings from CarePilot AI."
          />
        ) : (
          <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#0F141C] border-b border-[#E5E7EB] dark:border-[#232D3B] text-xs font-semibold text-slate-500 dark:text-slate-400 sticky top-0 z-10">
                <tr>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Doctor</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Date & time</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Booked by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#0F766E] dark:text-teal-400 whitespace-nowrap">
                      {a.booking_reference}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <InitialsAvatar name={a.patient_name} size="sm" />
                        <div>
                          <div className="font-medium text-slate-900 dark:text-white">{a.patient_name}</div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{a.patient_ref}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {a.doctor_name}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {a.department_name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {a.slot_date} · {a.start_time}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <AppointmentStatusPill status={a.status} />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <Bot className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
                        {a.booked_by}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * PATIENTS DIRECTORY SCREEN
 * ============================================================================ */
export const PatientsScreen: React.FC<{
  patients: PatientDirectoryItem[];
  searchQuery: string;
  onInspectCall: (sessionId: string) => void;
}> = ({ patients, searchQuery, onInspectCall }) => {
  const [selectedId, setSelectedId] = useState<string | null>(patients[0]?.id || null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) =>
      `${p.name} ${p.phone_masked} ${p.language}`.toLowerCase().includes(q)
    );
  }, [patients, searchQuery]);

  const selected = filtered.find((p) => p.id === selectedId) || filtered[0] || null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">Patients</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Registered patient profiles and cross-call journey history (read-only)
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No matching patients"
              message="Registered patients appear here once enrolled in Aarogya records."
            />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
              {filtered.map((p) => {
                const active = selected?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`w-full text-left p-4 flex items-center justify-between gap-3 transition-colors ${
                      active
                        ? 'bg-[#0F766E]/[0.07] dark:bg-teal-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <InitialsAvatar name={p.name} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono">{p.phone_masked}</span>
                          <span aria-hidden="true">·</span>
                          <span>{p.age} yrs</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatLanguageLabel(p.language)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                        {p.appointment_count} visit{p.appointment_count === 1 ? '' : 's'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {p.journeys.length} call{p.journeys.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {!selected ? (
            <EmptyState
              icon={<History className="w-5 h-5" />}
              title="Select a patient"
              message="Choose a patient record on the left to inspect their call and journey history."
            />
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB] dark:border-[#232D3B]">
                <div className="flex items-center gap-3">
                  <InitialsAvatar name={selected.name} size="lg" />
                  <div>
                    <h2 className="text-[18px] font-semibold text-slate-900 dark:text-white">{selected.name}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span className="font-mono">{selected.phone_masked}</span> · Age {selected.age} · Preferred language:{' '}
                      {formatLanguageLabel(selected.language)}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-400">{selected.id}</span>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Journey history ({selected.journeys.length})
                </h3>
                {selected.journeys.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center bg-slate-50 dark:bg-[#0F141C] rounded-xl border border-[#E5E7EB] dark:border-[#232D3B]">
                    No CarePilot voice calls recorded for this patient yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selected.journeys.map((j) => (
                      <div
                        key={j.session_id}
                        className="p-3.5 rounded-xl border border-[#E5E7EB] dark:border-[#232D3B] bg-slate-50/70 dark:bg-[#0F141C] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <StateStatusPill state={j.current_state} />
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {formatIntentLabel(j.intent)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
                            {new Date(j.started_at).toLocaleString()} · {j.session_id}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectCall(j.session_id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] text-[#0F766E] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors"
                        >
                          <PhoneCall className="w-3.5 h-3.5" /> Open Call
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * AUDIT LOG SCREEN
 * ============================================================================ */
export const AuditLogScreen: React.FC<{
  events: CarePilotEvent[];
  searchQuery: string;
}> = ({ events, searchQuery }) => {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (typeFilter === 'tools' && ev.type !== 'tool_call' && ev.type !== 'tool_result') return false;
      if (typeFilter === 'state' && ev.type !== 'state_change') return false;
      if (typeFilter === 'safety' && ev.type !== 'safety_flag' && ev.type !== 'escalation') return false;
      if (typeFilter === 'staff' && ev.actor !== 'staff' && ev.type !== 'handoff') return false;
      if (actorFilter !== 'all' && ev.actor !== actorFilter) return false;
      if (q) {
        const desc = describeAuditEvent(ev).toLowerCase();
        if (!`${ev.session_id} ${ev.actor} ${ev.type} ${desc}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [events, typeFilter, actorFilter, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">Audit log</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Complete record of safety decisions, tool actions and staff actions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-xl">
            {(
              [
                { id: 'all', label: 'All events' },
                { id: 'safety', label: 'Safety' },
                { id: 'tools', label: 'Tools' },
                { id: 'state', label: 'States' },
                { id: 'staff', label: 'Staff' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  typeFilter === opt.id
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by actor"
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="all">All actors</option>
            <option value="rules">Safety rules</option>
            <option value="llm">AI</option>
            <option value="staff">Staff</option>
            <option value="patient">Patient</option>
            <option value="system">System</option>
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileClock className="w-5 h-5" />}
            title="No audit events match this filter"
            message="Events are recorded automatically as patient calls, safety checks, and bookings take place."
            action={
              (typeFilter !== 'all' || actorFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('all');
                    setActorFilter('all');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
                >
                  Show all events
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#0F141C] border-b border-[#E5E7EB] dark:border-[#232D3B] text-xs font-semibold text-slate-500 dark:text-slate-400 sticky top-0 z-10">
                <tr>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Event type</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
                {filtered.map((ev) => {
                  const actorChip =
                    ev.actor === 'rules'
                      ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60'
                      : ev.actor === 'staff'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60'
                        : ev.actor === 'llm' || ev.actor === 'agent'
                          ? 'bg-teal-50 text-[#0F766E] border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-900/60'
                          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

                  const actorLabel =
                    ev.actor === 'llm' || ev.actor === 'agent'
                      ? 'AI'
                      : ev.actor === 'rules'
                        ? 'Safety rules'
                        : ev.actor.charAt(0).toUpperCase() + ev.actor.slice(1);

                  const eventLabel = ev.type
                    .replace(/_/g, ' ')
                    .replace(/^\w/, (c) => c.toUpperCase());

                  const isAlert = ev.type === 'safety_flag' || ev.type === 'escalation';
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium border ${actorChip}`}>
                          {actorLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            isAlert ? 'text-[#DC2626] dark:text-red-400 font-semibold' : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {eventLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-sm text-slate-800 dark:text-slate-200">
                        {describeAuditEvent(ev)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
