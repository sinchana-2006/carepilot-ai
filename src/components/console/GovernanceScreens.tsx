import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  MessageSquare,
  Mic,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { DashboardSnapshot, DirectoryResponse } from '../../types/carepilot';

/* ============================================================================
 * AI & SAFETY SCREEN
 * ============================================================================ */
const AI_BOUNDARY_COLUMNS = [
  {
    title: 'AI models',
    subtitle: 'Natural conversation and hospital information lookup',
    icon: Cpu,
    iconBox: 'bg-teal-50 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300',
    items: [
      'Understands patient speech and replies in English, Hindi or Hinglish.',
      'Guides callers through registration, booking, rescheduling and general inquiries.',
      'Looks up approved hospital information to answer visit preparation and policy questions.',
      'Summarizes call details for hospital staff whenever a handoff is needed.',
    ],
  },
  {
    title: 'Safety rules',
    subtitle: 'Always on, no AI involved',
    icon: ShieldCheck,
    iconBox: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    items: [
      'Detects emergencies before the AI responds and alerts staff instantly.',
      'Blocks any diagnosis, medicine or dosage advice.',
      'Requires identity verification and explicit confirmation before bookings or record access.',
      'Answers only from approved hospital documents; anything else goes to staff.',
    ],
  },
  {
    title: 'Human oversight',
    subtitle: 'Hospital staff stay in full control of care',
    icon: UserCheck,
    iconBox: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    items: [
      'Every emergency and urgent request goes to a staff member.',
      'The AI never says a person has joined until staff take over the call.',
      'Clinical questions are answered only by qualified staff.',
      'Staff can inspect live transcripts, take over any call and resolve escalations.',
    ],
  },
];

const CORE_SAFEGUARDS = [
  {
    title: 'Instant emergency alerts',
    detail: 'Urgent symptoms in English, Hindi or Hinglish alert on-duty staff immediately before any AI reply.',
  },
  {
    title: 'Identity verification before personal access',
    detail: 'Date of birth is checked before sharing reports, billing details, queue numbers or changing bookings.',
  },
  {
    title: 'Spoken confirmation for every booking',
    detail: 'Appointments are only confirmed after the caller clearly agrees, preventing accidental or duplicate visits.',
  },
  {
    title: 'Approved hospital answers only',
    detail: 'Answers only from approved hospital documents; anything else goes to staff.',
  },
  {
    title: 'Privacy protection on staff screens',
    detail: 'Phone numbers and dates of birth stay masked by default, and every staff reveal is recorded.',
  },
  {
    title: 'Clear AI disclosure to every caller',
    detail: 'Patients are always told they are speaking with an AI assistant at the start of every call.',
  },
];

export const AiSafetyScreen: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">AI & Safety</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          How CarePilot AI separates automated reception, safety rules and hospital staff oversight
        </p>
      </div>

      {/* Three Plain-Language Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {AI_BOUNDARY_COLUMNS.map((col) => {
          const Icon = col.icon;
          return (
            <section
              key={col.title}
              className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col"
            >
              <div className="flex items-start gap-3 mb-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${col.iconBox}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">{col.title}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{col.subtitle}</p>
                </div>
              </div>

              <ul className="space-y-3 divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
                {col.items.map((item, i) => (
                  <li key={item} className={i > 0 ? 'pt-3' : ''}>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{item}</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {/* Safeguards Overview */}
      <section className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-[#0F766E] dark:text-teal-400" />
          <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Built-in safeguards</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {CORE_SAFEGUARDS.map((g) => (
            <div
              key={g.title}
              className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B]"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{g.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{g.detail}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

/* ============================================================================
 * INTEGRATIONS SCREEN (kept in codebase; removed from sidebar navigation)
 * ============================================================================ */
export const IntegrationsScreen: React.FC<{
  snapshot: DashboardSnapshot | null;
  directory: DirectoryResponse | null;
}> = ({ snapshot, directory }) => {
  const hospitalHealthy = !snapshot?.fail_mode;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">System connections</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Connected hospital systems, messaging channels, approved documents and voice reception
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Hospital system</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Departments, doctors, schedules, bookings and visit records
                </p>
              </div>
            </div>
            {hospitalHealthy ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5" /> Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60 whitespace-nowrap">
                <AlertTriangle className="w-3.5 h-3.5" /> Unavailable
              </span>
            )}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0F141C] rounded-xl p-3 border border-[#E5E7EB] dark:border-[#232D3B]">
            Active records: {directory?.patients.length ?? 0} patients · {directory?.appointments.length ?? 0} appointments
          </div>
        </section>

        <section className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Patient messaging</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Booking confirmations, reschedule updates and visit preparation notes
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" /> Active
            </span>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0F141C] rounded-xl p-3 border border-[#E5E7EB] dark:border-[#232D3B]">
            Messages delivered: {directory?.notifications_count ?? 0}
          </div>
        </section>

        <section className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Knowledge base</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Approved hospital preparation guides and clinic policies
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" /> Ready
            </span>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0F141C] rounded-xl p-3 border border-[#E5E7EB] dark:border-[#232D3B]">
            Answers only from approved hospital documents; anything else goes to staff.
          </div>
        </section>

        <section className="bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 flex items-center justify-center shrink-0">
                <Mic className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Voice reception</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bilingual English, Hindi and Hinglish speech conversation with interruption support
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" /> Ready
            </span>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0F141C] rounded-xl p-3 border border-[#E5E7EB] dark:border-[#232D3B]">
            Callers can speak naturally or switch to typing at any point during the call.
          </div>
        </section>
      </div>
    </div>
  );
};
