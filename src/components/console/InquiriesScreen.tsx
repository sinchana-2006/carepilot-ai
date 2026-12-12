import React from 'react';
import { CheckCircle2, Mail } from 'lucide-react';
import type { ContactInquiryItem } from '../../types/carepilot';
import { EmptyState } from '../ui/Primitives';

interface InquiriesScreenProps {
  inquiries: ContactInquiryItem[];
  onResolve: (id: string) => void;
}

export const InquiriesScreen: React.FC<InquiriesScreenProps> = ({ inquiries, onResolve }) => (
  <div className="space-y-4">
    <div>
      <h1 className="text-[24px] font-semibold tracking-tight text-slate-900 dark:text-white">
        Front-Desk Inquiries
      </h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
        Messages submitted through the public Contact Us portal
      </p>
    </div>

    <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
      {inquiries.length === 0 ? (
        <EmptyState
          icon={<Mail className="w-5 h-5" />}
          title="No inquiries yet"
          message="Inquiries submitted from the hospital Contact Us page will appear here for staff follow-up."
        />
      ) : (
        <div className="divide-y divide-[#E5E7EB] dark:divide-[#232D3B]">
          {inquiries.map((inq) => (
            <div key={inq.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{inq.name}</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300">
                    {inq.topic}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      inq.status === 'RESOLVED'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    {inq.status}
                  </span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{inq.message}</p>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono flex flex-wrap gap-3">
                  {inq.phone && <span>{inq.phone}</span>}
                  {inq.email && <span>{inq.email}</span>}
                  <span>{new Date(inq.created_at).toLocaleString()}</span>
                </div>
              </div>

              {inq.status !== 'RESOLVED' && (
                <button
                  type="button"
                  onClick={() => onResolve(inq.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-colors shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Mark Resolved
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);
