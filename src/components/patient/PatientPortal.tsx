import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileText,
  HeartPulse,
  KeyRound,
  LogOut,
  MessageSquare,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { AuthUser, PatientOverviewResponse } from '../../types/carepilot';
import { PatientCallView, type ScriptTriggerRequest } from '../PatientCallView';
import { AppointmentStatusPill, formatStateLabel, StateStatusPill } from '../ui/Primitives';

interface PatientPortalProps {
  authUser: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
  onBackHome: () => void;
  callerPhone: string | null;
  onCallerPhoneChange: (phone: string | null) => void;
  onSessionChange?: (sessionId: string) => void;
  isDark: boolean;
  onToggleDark: () => void;
  scriptTrigger: ScriptTriggerRequest | null;
  stopScriptSignal: number;
  onScriptStatusChange?: (label: string | null) => void;
}

type PatientTab = 'receptionist' | 'appointments' | 'records';
type EntryMode = 'receptionist' | 'manual';
type ManualSubTab = 'login' | 'register';

export const PatientPortal: React.FC<PatientPortalProps> = ({
  authUser,
  onAuthChange,
  onBackHome,
  callerPhone,
  onCallerPhoneChange,
  onSessionChange,
  isDark,
  onToggleDark,
  scriptTrigger,
  stopScriptSignal,
  onScriptStatusChange,
}) => {
  const isPatientAuth = authUser?.role === 'PATIENT' && Boolean(authUser.patient_id);

  // Receptionist-assisted login is ALWAYS the default entry mode
  const [entryMode, setEntryMode] = useState<EntryMode>('receptionist');
  const [manualSubTab, setManualSubTab] = useState<ManualSubTab>('login');
  const [activeTab, setActiveTab] = useState<PatientTab>('receptionist');

  // Patient-scoped overview data
  const [overview, setOverview] = useState<PatientOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  // Manual login state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginDob, setLoginDob] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Manual register state
  const [regName, setRegName] = useState('');
  const [regAge, setRegAge] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regDob, setRegDob] = useState('');
  const [regLang, setRegLang] = useState<'en' | 'hi' | 'hinglish'>('en');
  const [regConsent, setRegConsent] = useState(true);

  const fetchOverview = useCallback(async () => {
    if (!isPatientAuth) {
      setOverview(null);
      return;
    }
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/patient/me/overview');
      if (res.ok) {
        const data = (await res.json()) as PatientOverviewResponse;
        setOverview(data);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingOverview(false);
    }
  }, [isPatientAuth]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/patient/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: loginPhone, dob: loginDob }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Could not sign in.');
      } else {
        onAuthChange(data.user as AuthUser);
        setEntryMode('receptionist');
        setActiveTab('receptionist');
      }
    } catch {
      setAuthError('Network error signing in. Please try again.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleManualRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/patient/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          age: Number(regAge),
          phone: regPhone,
          dob: regDob,
          language: regLang,
          consent: regConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Could not complete registration.');
      } else {
        onAuthChange(data.user as AuthUser);
        setEntryMode('receptionist');
        setActiveTab('receptionist');
      }
    } catch {
      setAuthError('Network error during registration. Please try again.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    onCallerPhoneChange(null);
    onAuthChange(null);
    setOverview(null);
    setActiveTab('receptionist');
    setEntryMode('receptionist');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] dark:bg-[#0B0F14]">
      {/* Role-Isolated Patient Header (No Staff Console links) */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-[#E5E7EB] dark:border-[#232D3B] bg-white/95 dark:bg-[#131922]/95 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Hospital Site</span>
          </button>

          <span className="h-4 w-px bg-[#E5E7EB] dark:bg-[#232D3B]" />

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
              <HeartPulse className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                Patient Portal
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Aarogya Multi-Specialty Hospital
              </div>
            </div>
          </div>
        </div>

        {/* Center Switcher: Receptionist-Assisted (Default) vs Manual OR Patient Portal Tabs */}
        <div className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B]">
          {!isPatientAuth ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setEntryMode('receptionist');
                  setAuthError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  entryMode === 'receptionist'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                AI Receptionist (Default)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryMode('manual');
                  setAuthError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  entryMode === 'manual'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Manual Sign In / Register
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('receptionist')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'receptionist'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                AI Receptionist
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('appointments');
                  void fetchOverview();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'appointments'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                My Appointments
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('records');
                  void fetchOverview();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'records'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Reports &amp; Billing
              </button>
            </>
          )}
        </div>

        {/* Right Identity & Theme */}
        <div className="flex items-center gap-2 shrink-0">
          {isPatientAuth ? (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60">
                <UserCheck className="w-3.5 h-3.5" />
                {authUser?.display_name}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E5E7EB] dark:border-[#232D3B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEntryMode(entryMode === 'receptionist' ? 'manual' : 'receptionist')}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200"
            >
              {entryMode === 'receptionist' ? 'Manual Login' : 'AI Receptionist'}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDark}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Tab Bar when authenticated */}
      {isPatientAuth && (
        <div className="md:hidden border-b border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'receptionist', label: 'AI Receptionist' },
              { id: 'appointments', label: 'My Appointments' },
              { id: 'records', label: 'Reports & Billing' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                if (t.id !== 'receptionist') void fetchOverview();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-600 dark:text-slate-300 bg-[#F6F8FA] dark:bg-[#0F141C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Subtle Context Banner */}
      {!isPatientAuth && entryMode === 'receptionist' && (
        <div className="bg-teal-50/80 dark:bg-teal-950/30 border-b border-teal-200/70 dark:border-teal-900/50 px-4 py-2.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />
              <span>
                <strong>Receptionist-Assisted Entry:</strong> Tap the call button (or type below) to sign in as a returning patient or register as a new patient.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setEntryMode('manual')}
              className="font-semibold text-[#0F766E] dark:text-teal-300 hover:underline shrink-0"
            >
              Switch to Manual Sign In / Register →
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      {!isPatientAuth && entryMode === 'manual' ? (
        <main className="flex-1 w-full max-w-xl mx-auto px-4 py-10">
          <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] shadow-lg overflow-hidden">
            <div className="px-6 py-5 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  Manual Patient Access
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sign in with your mobile number &amp; date of birth, or register a new profile.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEntryMode('receptionist')}
                className="text-xs font-semibold text-[#0F766E] dark:text-teal-400 hover:underline shrink-0"
              >
                Use AI Receptionist
              </button>
            </div>

            {/* Sub-tabs */}
            <div className="grid grid-cols-2 border-b border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA] dark:bg-[#0F141C]">
              <button
                type="button"
                onClick={() => {
                  setManualSubTab('login');
                  setAuthError(null);
                }}
                className={`py-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  manualSubTab === 'login'
                    ? 'border-[#0F766E] text-[#0F766E] dark:text-teal-300 bg-white dark:bg-[#131922]'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Returning Patient Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualSubTab('register');
                  setAuthError(null);
                }}
                className={`py-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  manualSubTab === 'register'
                    ? 'border-[#0F766E] text-[#0F766E] dark:text-teal-300 bg-white dark:bg-[#131922]'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                New Patient Register
              </button>
            </div>

            <div className="p-6 space-y-4">
              {authError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200 font-medium">
                  {authError}
                </div>
              )}

              {manualSubTab === 'login' ? (
                <form onSubmit={handleManualLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Registered Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Date of Birth *
                    </label>
                    <input
                      type="date"
                      required
                      value={loginDob}
                      onChange={(e) => setLoginDob(e.target.value)}
                      className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white disabled:opacity-50 transition-colors"
                  >
                    {authSubmitting ? 'Signing In…' : 'Sign In to Patient Portal'}
                  </button>

                  {/* Demo helper pills (explicit click only, never auto-assumed) */}
                  <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#232D3B] space-y-2">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Quick-fill seeded patient accounts (for testing):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setLoginPhone('+919876544821');
                          setLoginDob('1994-03-12');
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-300 hover:border-[#0F766E]"
                      >
                        Priya Sharma (••••4821)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLoginPhone('+919811223344');
                          setLoginDob('1978-08-24');
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-300 hover:border-[#0F766E]"
                      >
                        Rajesh Verma (••••3344)
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleManualRegister} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Aarav Mehta"
                        className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3 py-2 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Age *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        required
                        value={regAge}
                        onChange={(e) => setRegAge(e.target.value)}
                        placeholder="29"
                        className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3 py-2 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Mobile Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Date of Birth *
                      </label>
                      <input
                        type="date"
                        required
                        value={regDob}
                        onChange={(e) => setRegDob(e.target.value)}
                        className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Preferred Language
                    </label>
                    <select
                      value={regLang}
                      onChange={(e) => setRegLang(e.target.value as 'en' | 'hi' | 'hinglish')}
                      className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3 py-2 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="en">English</option>
                      <option value="hi">Hindi (हिन्दी)</option>
                      <option value="hinglish">Hinglish</option>
                    </select>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 pt-1">
                    <input
                      type="checkbox"
                      checked={regConsent}
                      onChange={(e) => setRegConsent(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0F766E]"
                    />
                    <span>
                      I consent to patient registration and receiving appointment confirmation &amp; visit preparation updates via SMS/WhatsApp.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={authSubmitting || !regConsent}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white disabled:opacity-50 transition-colors"
                  >
                    {authSubmitting ? 'Creating Profile…' : 'Register & Continue to Receptionist'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </main>
      ) : activeTab === 'appointments' && isPatientAuth ? (
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                My Appointments
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Showing verified records exclusively for {overview?.patient.name || authUser?.display_name} ({overview?.patient.phone_masked})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('receptionist')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              Book / Reschedule via AI Receptionist
            </button>
          </div>

          {loadingOverview ? (
            <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-8 text-center text-sm text-slate-500">
              Loading your appointments…
            </div>
          ) : !overview || overview.appointments.length === 0 ? (
            <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-10 text-center space-y-3">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No appointments scheduled yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ask CarePilot AI Receptionist to check available slots with any specialist.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.appointments.map((apt) => (
                <div
                  key={apt.id}
                  className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-xs font-semibold text-[#0F766E] dark:text-teal-400">
                        {apt.booking_reference}
                      </span>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                        {apt.doctor_name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {apt.department_name} · {apt.floor}, {apt.wing}
                      </p>
                    </div>
                    <AppointmentStatusPill status={apt.status} />
                  </div>
                  <div className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Date: <span className="font-mono">{apt.slot_date}</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {apt.start_time.slice(11, 16)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      ) : activeTab === 'records' && isPatientAuth ? (
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Reports, Billing &amp; Visit History
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Private records for {overview?.patient.name || authUser?.display_name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('receptionist')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              Ask Receptionist About Records
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Lab Reports */}
            <section className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <FileText className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                Diagnostic Reports
              </div>
              {!overview || overview.reports.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No lab reports on file.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] p-3.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 dark:text-white">{rep.report_name}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          {rep.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Collection: {rep.collection_desk} · Ready {rep.ready_at}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Billing */}
            <section className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <CreditCard className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                Billing &amp; OPD Queue
              </div>
              {overview?.queue && overview.queue.length > 0 && (
                <div className="space-y-2">
                  {overview.queue.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/50 p-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#0F766E] dark:text-teal-300">
                          OPD Token {q.token_number}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 ml-2">
                          ({q.department_name})
                        </span>
                      </div>
                      <span className="font-mono text-slate-700 dark:text-slate-200">
                        {q.patients_ahead} ahead · ~{q.estimated_wait_mins} min
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {!overview || overview.billing.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No billing records found.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.billing.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-mono text-slate-500">{b.invoice_no}</div>
                        <div className="text-sm font-medium text-slate-900 dark:text-white">{b.description}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">₹{b.amount_inr}</div>
                        <div className="text-[11px] font-medium text-[#0F766E] dark:text-teal-400">
                          {b.status.replace(/_/g, ' ')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Notifications */}
            <section className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <MessageSquare className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                Hospital SMS &amp; WhatsApp History
              </div>
              {!overview || overview.notifications.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No hospital messages yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {overview.notifications.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-[#0F766E] dark:text-teal-400">
                          {n.channel} · {n.template.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono">{new Date(n.created_at).toLocaleDateString()}</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Call History */}
            <section className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Phone className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                Recent Reception Calls
              </div>
              {!overview || overview.past_calls.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No prior calls recorded.</p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {overview.past_calls.map((c) => (
                    <div
                      key={c.session_id}
                      className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {formatStateLabel(c.current_state)}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {new Date(c.started_at).toLocaleString()}
                        </div>
                      </div>
                      <StateStatusPill state={c.current_state} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </main>
      ) : (
        <div className="flex-1">
          <PatientCallView
            embedded
            authUser={authUser}
            onPatientAuthenticated={(user) => {
              onAuthChange(user);
              void fetchOverview();
            }}
            callerPhone={callerPhone}
            onCallerPhoneChange={onCallerPhoneChange}
            onSessionChange={onSessionChange}
            onBackToConsole={onBackHome}
            isDark={isDark}
            onToggleDark={onToggleDark}
            scriptTrigger={scriptTrigger}
            stopScriptSignal={stopScriptSignal}
            onScriptStatusChange={onScriptStatusChange}
          />
        </div>
      )}
    </div>
  );
};
