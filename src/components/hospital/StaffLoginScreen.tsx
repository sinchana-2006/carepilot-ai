import React, { useState } from 'react';
import {
  ArrowLeft,
  HeartPulse,
  Lock,
  Moon,
  ShieldAlert,
  Stethoscope,
  Sun,
} from 'lucide-react';
import type { AuthUser } from '../../types/carepilot';

interface StaffLoginScreenProps {
  currentAuth: AuthUser | null;
  onStaffAuthenticated: (user: AuthUser) => void;
  onBackHome: () => void;
  onGoPatientPortal: () => void;
  isDark: boolean;
  onToggleDark: () => void;
}

export const StaffLoginScreen: React.FC<StaffLoginScreenProps> = ({
  currentAuth,
  onStaffAuthenticated,
  onBackHome,
  onGoPatientPortal,
  isDark,
  onToggleDark,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/staff/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid hospital staff credentials.');
      } else {
        onStaffAuthenticated(data.user as AuthUser);
      }
    } catch {
      setError('Unable to reach hospital authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] dark:bg-[#0B0F14]">
      <header className="h-14 px-4 sm:px-6 border-b border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Hospital Site
        </button>

        <button
          type="button"
          onClick={onToggleDark}
          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] shadow-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Hospital Staff &amp; Nurse Sign-In
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aarogya Multi-Specialty Hospital · Operations Console
              </p>
            </div>
          </div>

          {currentAuth?.role === 'PATIENT' && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-3.5 space-y-2 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Patient session active ({currentAuth.display_name})
              </div>
              <p>
                Role separation requires Nurse or Admin credentials to view hospital operations.
              </p>
              <button
                type="button"
                onClick={onGoPatientPortal}
                className="font-semibold text-[#0F766E] dark:text-teal-300 hover:underline"
              >
                Return to Patient Portal →
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Staff Email or Badge ID *
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="anjali.rao@aarogyahospital.org or RN-204"
                className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Password *
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter staff password"
                className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white disabled:opacity-50 transition-colors"
            >
              <Lock className="w-4 h-4" />
              {submitting ? 'Verifying Credentials…' : 'Sign In to Staff Console'}
            </button>
          </form>

          {/* Demo Staff Helper */}
          <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#232D3B] space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Demo staff credentials</span>
              <span className="font-mono">CarePilot@2026</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIdentifier('anjali.rao@aarogyahospital.org');
                  setPassword('CarePilot@2026');
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:border-[#0F766E] text-left"
              >
                <div className="font-semibold">Nurse Anjali Rao</div>
                <div className="text-[11px] text-slate-500 font-mono">RN-204 · NURSE</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIdentifier('ops.lead@aarogyahospital.org');
                  setPassword('CarePilot@2026');
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:border-[#0F766E] text-left"
              >
                <div className="font-semibold">Dr. Kavita Ops</div>
                <div className="text-[11px] text-slate-500 font-mono">ADM-01 · ADMIN</div>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <HeartPulse className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
            Protected by Role-Based Access Control
          </div>
        </div>
      </main>
    </div>
  );
};
