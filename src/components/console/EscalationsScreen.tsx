import React, { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  PhoneCall,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { EscalationItem } from '../../types/carepilot';
import {
  DecisionBadge,
  EmptyState,
  formatStateLabel,
  StateStatusPill,
  UrgencyPill,
} from '../ui/Primitives';

interface EscalationsScreenProps {
  escalations: EscalationItem[];
  chimeEnabled: boolean;
  onToggleChime: () => void;
  onTakeOver: (esc: EscalationItem) => void;
  onResolve: (escId: string) => void;
  onInspectCall: (sessionId: string) => void;
}

export const EscalationsScreen: React.FC<EscalationsScreenProps> = ({
  escalations,
  chimeEnabled,
  onToggleChime,
  onTakeOver,
  onResolve,
  onInspectCall,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(escalations[0]?.id || null);

  const filtered = escalations.filter((e) => {
    if (statusFilter === 'open') return e.status !== 'RESOLVED';
    if (statusFilter === 'resolved') return e.status === 'RESOLVED';
    return true;
  });

  const selected = filtered.find((e) => e.id === selectedId) || filtered[0] || null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">Escalations</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Clinical red flags, ambiguous symptoms, and requests requiring human clinical or front-desk intervention
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-xl">
            {(
              [
                { id: 'all', label: `All (${escalations.length})` },
                { id: 'open', label: `Active (${escalations.filter((e) => e.status !== 'RESOLVED').length})` },
                { id: 'resolved', label: `Resolved (${escalations.filter((e) => e.status === 'RESOLVED').length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleChime}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {chimeEnabled ? (
              <Volume2 className="w-4 h-4 text-[#DC2626]" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            Audio chime {chimeEnabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Table */}
        <div className="xl:col-span-7 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
              title="No escalations in this view"
              message="When CarePilot AI detects clinical risk or a patient asks for staff, the escalation packet appears here."
            />
          ) : (
            <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-[#0F141C] border-b border-[#E5E7EB] dark:border-[#232D3B] text-xs font-semibold text-slate-500 dark:text-slate-400 sticky top-0 z-10">
                  <tr>
                    <th className="py-3 px-4">Urgency</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Origin</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
                  {filtered.map((esc) => {
                    const isSelected = selected?.id === esc.id;
                    const isCriticalOpen = esc.urgency === 'CRITICAL' && esc.status === 'OPEN';
                    return (
                      <tr
                        key={esc.id}
                        onClick={() => setSelectedId(esc.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#0F766E]/[0.07] dark:bg-teal-950/40'
                            : isCriticalOpen
                              ? 'bg-red-50/50 dark:bg-red-950/20 hover:bg-red-50 dark:hover:bg-red-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <UrgencyPill urgency={esc.urgency} />
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900 dark:text-white line-clamp-1">{esc.reason}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {esc.collected_slots?.name || 'Unidentified caller'} · {formatStateLabel(esc.journey_state)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <DecisionBadge decidedBy={esc.decided_by} />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium">
                          {esc.status === 'OPEN' ? (
                            <span className="text-[#DC2626] dark:text-red-400">Waiting for staff</span>
                          ) : esc.status === 'ACKNOWLEDGED' ? (
                            <span className="text-[#0F766E] dark:text-teal-400">
                              {esc.assigned_staff || 'Staff joined'}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">Resolved</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {new Date(esc.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Detail Drawer Panel */}
        <aside className="xl:col-span-5">
          {!selected ? (
            <div className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px]">
              <EmptyState
                icon={<AlertOctagon className="w-5 h-5" />}
                title="Select an escalation"
                message="Click any row to view the full handoff summary, collected patient details, and staff takeover controls."
              />
            </div>
          ) : (
            <div
              className={`bg-white dark:bg-[#131922] border rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-5 ${
                selected.urgency === 'CRITICAL' && selected.status === 'OPEN'
                  ? 'border-[#DC2626] critical-pulse'
                  : 'border-[#E5E7EB] dark:border-[#232D3B]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <UrgencyPill urgency={selected.urgency} />
                    <DecisionBadge decidedBy={selected.decided_by} />
                  </div>
                  <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">{selected.reason}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 xl:hidden"
                  aria-label="Close detail"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B]">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Handoff summary</div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{selected.summary}</p>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                  Collected patient details
                </div>
                <dl className="grid grid-cols-2 gap-3 text-xs bg-slate-50/60 dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] rounded-xl p-3.5">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Name</dt>
                    <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                      {selected.collected_slots?.name || 'Not yet captured'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Journey state</dt>
                    <dd className="mt-0.5">
                      <StateStatusPill state={selected.journey_state} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Department</dt>
                    <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                      {selected.collected_slots?.department || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Doctor</dt>
                    <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                      {selected.collected_slots?.doctor || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Assigned staff</dt>
                    <dd className="font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {selected.assigned_staff || 'Unassigned'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Reference</dt>
                    <dd className="font-mono text-slate-700 dark:text-slate-300 mt-0.5">{selected.id}</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#E5E7EB] dark:border-[#232D3B]">
                {selected.status === 'OPEN' && (
                  <button
                    type="button"
                    onClick={() => onTakeOver(selected)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap ${
                      selected.urgency === 'CRITICAL'
                        ? 'bg-[#DC2626] hover:bg-red-700'
                        : 'bg-[#0F766E] hover:bg-[#0D655E]'
                    }`}
                  >
                    <UserCheck className="w-4 h-4" /> Take Over Call
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onInspectCall(selected.session_id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800 border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> Inspect Transcript
                </button>
                {selected.status !== 'RESOLVED' && (
                  <button
                    type="button"
                    onClick={() => onResolve(selected.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
