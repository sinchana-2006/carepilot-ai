import React, { useState } from 'react';
import {
  HeartPulse,
  Menu,
  Moon,
  Phone,
  ShieldCheck,
  Stethoscope,
  Sun,
  X,
} from 'lucide-react';
import type { AuthUser, PublicPageRoute } from '../../types/carepilot';

interface LandingLayoutProps {
  currentPage: PublicPageRoute;
  onNavigatePage: (page: PublicPageRoute) => void;
  onOpenPatientPortal: () => void;
  onOpenHospitalPortal: () => void;
  authUser: AuthUser | null;
  isDark: boolean;
  onToggleDark: () => void;
  children: React.ReactNode;
}

const NAV_LINKS: Array<{ id: PublicPageRoute; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About Us' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'departments', label: 'Departments' },
  { id: 'contact', label: 'Contact Us' },
];

export const LandingLayout: React.FC<LandingLayoutProps> = ({
  currentPage,
  onNavigatePage,
  onOpenPatientPortal,
  onOpenHospitalPortal,
  authUser,
  isDark,
  onToggleDark,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLink = (id: PublicPageRoute) => {
    setMobileOpen(false);
    onNavigatePage(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      {/* Top Emergency & Governance Ribbon */}
      <div className="bg-[#0F766E] text-white text-[12px] py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            Aarogya Multi-Specialty Hospital · 24/7 AI Voice Reception & Clinical Triage Handoff
          </span>
          <span className="font-mono text-[11px] opacity-95">
            Emergency Desk: 108 / +91-80-4000-1080
          </span>
        </div>
      </div>

      {/* Main Enterprise Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#E5E7EB] dark:border-[#232D3B] bg-white/90 dark:bg-[#131922]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => handleLink('home')}
            className="flex items-center gap-2.5 text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shadow-xs">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                CarePilot AI
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Aarogya Multi-Specialty Hospital
              </div>
            </div>
          </button>

          {/* 5-Page Desktop Navigation */}
          <nav aria-label="Primary" className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((item) => {
              const active = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLink(item.id)}
                  className={`px-3.5 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Role-Based Entry Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenHospitalPortal}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#0F141C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Stethoscope className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
              {authUser && (authUser.role === 'NURSE' || authUser.role === 'ADMIN')
                ? `Staff Console (${authUser.display_name.split(' ')[0]})`
                : 'Hospital Staff'}
            </button>

            <button
              type="button"
              onClick={onOpenPatientPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white shadow-xs transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              {authUser?.role === 'PATIENT'
                ? `Patient Portal (${authUser.display_name.split(' ')[0]})`
                : 'Patient Portal'}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] px-4 py-3 space-y-1.5">
            {NAV_LINKS.map((item) => {
              const active = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLink(item.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-sm font-medium ${
                    active
                      ? 'bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#232D3B] grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenPatientPortal();
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#0F766E] text-white text-center"
              >
                Patient Portal
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenHospitalPortal();
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 text-center"
              >
                Hospital Staff
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Enterprise Footer */}
      <footer className="border-t border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#0F766E] text-white flex items-center justify-center">
                  <HeartPulse className="w-4 h-4" />
                </div>
                <span className="text-base font-bold text-slate-900 dark:text-white">
                  CarePilot AI · Aarogya Multi-Specialty Hospital
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-md">
                Voice-first autonomous administrative reception with strict role-based isolation, deterministic identity verification, grounded clinical preparation guidance, and instant nurse takeover.
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                CarePilot AI assists with hospital administration only and never provides clinical diagnosis or medication advice.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Explore
              </h3>
              <ul className="space-y-1.5 text-sm">
                {NAV_LINKS.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleLink(item.id)}
                      className="text-slate-600 dark:text-slate-300 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="md:col-span-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Role Portals
              </h3>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onOpenPatientPortal}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA] dark:bg-[#0F141C] hover:border-[#0F766E]/50 text-left transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Patient &amp; Visitor Portal
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      AI Receptionist sign-in, registration &amp; bookings
                    </div>
                  </div>
                  <Phone className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={onOpenHospitalPortal}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA] dark:bg-[#0F141C] hover:border-[#0F766E]/50 text-left transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Hospital Nurse &amp; Staff Console
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Live call telemetry, escalations &amp; audit logs
                    </div>
                  </div>
                  <Stethoscope className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-[#E5E7EB] dark:border-[#232D3B] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>© {new Date().getFullYear()} Aarogya Multi-Specialty Hospital · CarePilot AI</span>
            <span>Bengaluru · OPD Hours 08:00 – 20:00 IST · Emergency 24×7</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
