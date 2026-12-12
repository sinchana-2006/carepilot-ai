import React from 'react';
import {
  AlertTriangle,
  Phone,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  User,
  Wrench,
  X,
} from 'lucide-react';
import type { ScriptedJourneyKey } from '../types/carepilot';

export const PRIYA_PHONE = '+919876544821';

export function generateFreshCallerPhone(): string {
  const rand = Math.floor(10000000 + Math.random() * 89999999);
  return `+9198${rand}`;
}

interface DemoToolsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentPortal: 'landing' | 'patient' | 'hospital';
  onNavigatePortal: (portal: 'landing' | 'patient' | 'hospital') => void;
  callerPhone: string | null;
  onChangeCallerPhone: (phone: string | null) => void;
  failMode: boolean;
  onToggleFailMode: () => void;
  onResetDemo: () => void;
  resetting: boolean;
  scriptRunning: string | null;
  onRunJourney: (key: ScriptedJourneyKey) => void;
  onStopScript: () => void;
}

const JOURNEY_CARDS: Array<{
  key: ScriptedJourneyKey;
  title: string;
  subtitle: string;
  tone: 'teal' | 'amber' | 'red';
}> = [
  {
    key: 'A',
    title: 'Journey A: New Patient (Hinglish)',
    subtitle: 'Fresh caller · registers Aarav Mehta · books Dermatology · SMS + WhatsApp',
    tone: 'teal',
  },
  {
    key: 'B',
    title: 'Journey B: Returning Priya + Fasting Q&A',
    subtitle: 'Returning caller ••••4821 · DOB verify · reschedules · grounded prep answer',
    tone: 'teal',
  },
  {
    key: 'C',
    title: 'Journey C: Urgent Chest Pain (English)',
    subtitle: 'Deterministic rules trigger CRITICAL escalation before any model call',
    tone: 'red',
  },
  {
    key: 'C_HI',
    title: 'Emergency: Chest Pain (हिन्दी)',
    subtitle: 'Devanagari red-flag interception with instant nurse escalation',
    tone: 'red',
  },
  {
    key: 'PRIVACY',
    title: 'Privacy Test: Third-Party Report',
    subtitle: 'Attempts to access neighbour lab report · blocked by privacy guard',
    tone: 'amber',
  },
];

export const DemoToolsDrawer: React.FC<DemoToolsDrawerProps> = ({
  isOpen,
  onClose,
  currentPortal,
  onNavigatePortal,
  callerPhone,
  onChangeCallerPhone,
  failMode,
  onToggleFailMode,
  onResetDemo,
  resetting,
  scriptRunning,
  onRunJourney,
  onStopScript,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Demo Tools"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-md bg-white dark:bg-[#131922] border-l border-[#E5E7EB] dark:border-[#232D3B] shadow-2xl h-full flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 flex items-center justify-center">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">Demo Tools</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hidden presenter panel · <span className="font-mono">Ctrl+Shift+D</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close Demo Tools"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Quick View Switcher */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Portal
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'landing', label: 'Landing (/)' },
                  { id: 'patient', label: 'Patient (/patient)' },
                  { id: 'hospital', label: 'Hospital (/hospital)' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onNavigatePortal(p.id)}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors ${
                    currentPortal === p.id
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-slate-50 dark:bg-[#0F141C] border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </section>

          {/* Caller Identity */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Caller Identity Override
            </h3>
            <div className="p-3.5 rounded-xl border border-[#E5E7EB] dark:border-[#232D3B] bg-slate-50/70 dark:bg-[#0F141C] space-y-3">
              <div>
                <label
                  htmlFor="demo-caller-phone"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Simulated Caller Phone (leave blank for anonymous visitor)
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="demo-caller-phone"
                    type="text"
                    value={callerPhone || ''}
                    onChange={(e) => onChangeCallerPhone(e.target.value ? e.target.value : null)}
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-900 dark:text-white"
                    placeholder="Anonymous / Unidentified"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeCallerPhone(null)}
                  className={`inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    !callerPhone
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 border-[#E5E7EB] dark:border-[#232D3B] hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Guest
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCallerPhone(PRIYA_PHONE)}
                  className={`inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    callerPhone === PRIYA_PHONE
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 border-[#E5E7EB] dark:border-[#232D3B] hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <User className="w-3 h-3" /> Priya
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCallerPhone(generateFreshCallerPhone())}
                  className="inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-lg border bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 border-[#E5E7EB] dark:border-[#232D3B] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Random
                </button>
              </div>
            </div>
          </section>

          {/* Scripted Journeys */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Scripted Journeys (Live Pipeline)
              </h3>
              {scriptRunning && (
                <button
                  type="button"
                  onClick={onStopScript}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline"
                >
                  <Square className="w-3 h-3" /> Stop
                </button>
              )}
            </div>

            {scriptRunning && (
              <div className="px-3 py-2 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs text-[#0F766E] dark:text-teal-300 font-medium">
                Running: {scriptRunning}
              </div>
            )}

            <div className="space-y-2">
              {JOURNEY_CARDS.map((j) => {
                const accent =
                  j.tone === 'red'
                    ? 'border-red-200 dark:border-red-900/60 hover:bg-red-50/70 dark:hover:bg-red-950/30'
                    : j.tone === 'amber'
                      ? 'border-amber-200 dark:border-amber-900/60 hover:bg-amber-50/70 dark:hover:bg-amber-950/30'
                      : 'border-[#E5E7EB] dark:border-[#232D3B] hover:bg-slate-50 dark:hover:bg-slate-800/50';
                return (
                  <button
                    key={j.key}
                    type="button"
                    disabled={Boolean(scriptRunning)}
                    onClick={() => onRunJourney(j.key)}
                    className={`w-full text-left p-3 rounded-xl border bg-white dark:bg-[#0F141C] transition-colors disabled:opacity-50 ${accent}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        {j.tone === 'red' ? (
                          <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400 shrink-0" />
                        )}
                        {j.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{j.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Fault Injection & Reset */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              System Controls
            </h3>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onToggleFailMode}
                className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-colors ${
                  failMode
                    ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
                    : 'bg-white dark:bg-[#0F141C] border-[#E5E7EB] dark:border-[#232D3B] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      failMode ? 'text-[#DC2626]' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-semibold">Simulate Scheduling API Outage</div>
                    <div className="text-xs opacity-75 mt-0.5">
                      {failMode
                        ? 'HIS scheduling returns HTTP 503 — click to restore'
                        : 'Returns HTTP 503 to verify retry + graceful follow-up'}
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    failMode
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {failMode ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                disabled={resetting}
                onClick={onResetDemo}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0F141C] hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-semibold text-[#DC2626] dark:text-red-400 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className={`w-4 h-4 ${resetting ? 'animate-spin' : ''}`} />
                {resetting ? 'Resetting Demo Data…' : 'Reset Demo Data'}
              </button>
            </div>
          </section>
        </div>

        <div className="px-5 py-3 border-t border-[#E5E7EB] dark:border-[#232D3B] text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span>Also available via ?demo=1</span>
          <span>Press Esc or Ctrl+Shift+D to close</span>
        </div>
      </aside>
    </div>
  );
};
