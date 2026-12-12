import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Globe2,
  HeartPulse,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Mic,
  Phone,
  PhoneCall,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { PublicDirectoryResponse, PublicPageRoute } from '../../types/carepilot';
import { AmbientHeroCanvas } from './AmbientHeroCanvas';

interface LandingPagesProps {
  page: PublicPageRoute;
  isDark: boolean;
  onNavigatePage: (page: PublicPageRoute) => void;
  onOpenPatientPortal: () => void;
  onOpenHospitalPortal: () => void;
}

const fadeUp = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] as const },
};

export const LandingPages: React.FC<LandingPagesProps> = ({
  page,
  isDark,
  onNavigatePage,
  onOpenPatientPortal,
  onOpenHospitalPortal,
}) => {
  const [directory, setDirectory] = useState<PublicDirectoryResponse | null>(null);
  const [selectedDept, setSelectedDept] = useState<string>('ALL');

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('Appointment & OPD Inquiry');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactResult, setContactResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    fetch('/api/public/directory')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setDirectory(data as PublicDirectoryResponse);
      })
      .catch(() => {});
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactMessage.trim()) return;
    setContactSubmitting(true);
    setContactResult(null);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName,
          phone: contactPhone,
          email: contactEmail,
          topic: contactTopic,
          message: contactMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setContactResult({ ok: false, msg: data.error || 'Could not submit inquiry.' });
      } else {
        setContactResult({
          ok: true,
          msg: `Inquiry received (Ref: ${data.inquiry_id}). Our hospital reception desk will follow up shortly.`,
        });
        setContactName('');
        setContactPhone('');
        setContactEmail('');
        setContactMessage('');
      }
    } catch {
      setContactResult({ ok: false, msg: 'Network error submitting inquiry. Please try again.' });
    } finally {
      setContactSubmitting(false);
    }
  };

  if (page === 'about') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
        <motion.section {...fadeUp} className="max-w-3xl space-y-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300 border border-[#0F766E]/20 dark:border-teal-800/60">
            <Building2 className="w-3.5 h-3.5" />
            About Aarogya Multi-Specialty Hospital &amp; CarePilot AI
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Hospital-grade voice reception built around clinical safety and patient privacy.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Aarogya Multi-Specialty Hospital serves patients across General Medicine, Dermatology, Cardiology, and Orthopaedics. CarePilot AI modernizes front-desk access so patients never wait on hold to register, schedule, reschedule, or verify visit preparation instructions.
          </p>
        </motion.section>

        <motion.section {...fadeUp} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Lock,
              title: 'Strict Role Separation',
              body: 'Patients interact strictly with their own verified appointments, reports, and reception tools—isolated completely from hospital staff consoles.',
            },
            {
              icon: ShieldCheck,
              title: 'Administrative-Only AI',
              body: 'CarePilot AI handles registration, scheduling, and grounded hospital policies. It never diagnoses symptoms or recommends medications.',
            },
            {
              icon: Globe2,
              title: 'Multilingual Continuity',
              body: 'Patients speak naturally in English, Hindi, or Hinglish and switch seamlessly mid-sentence with live voice barge-in.',
            },
            {
              icon: UserCheck,
              title: 'Human Nurse Supervision',
              body: 'Every critical symptom or distressed caller triggers an immediate escalation packet, allowing an on-duty nurse to take over in one click.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">{item.title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.body}</p>
              </div>
            );
          })}
        </motion.section>

        <motion.section
          {...fadeUp}
          className="rounded-2xl bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
        >
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Transparent AI governance from first ring to confirmation.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Every call is governed by a 14-state deterministic state machine, date-of-birth verification gates before touching personal records, explicit spoken confirmation before booking or modifying slots, and full audit logging for hospital compliance teams.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenPatientPortal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
              >
                <Phone className="w-4 h-4" />
                Talk to Receptionist
              </button>
              <button
                type="button"
                onClick={() => onNavigatePage('how-it-works')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA] dark:bg-[#0F141C] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Explore Architecture
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            {[
              { metric: '4', label: 'Specialty Departments' },
              { metric: '10', label: 'Senior Consultants' },
              { metric: '14', label: 'Governed Journey States' },
              { metric: '11', label: 'Grounded Prep Docs' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] p-4"
              >
                <div className="text-2xl font-bold font-mono tabular-nums text-[#0F766E] dark:text-teal-400">
                  {stat.metric}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">{stat.label}</div>
              </div>
            ))}
          </div>
        </motion.section>
      </div>
    );
  }

  if (page === 'how-it-works') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
        <motion.section {...fadeUp} className="max-w-3xl space-y-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300 border border-[#0F766E]/20 dark:border-teal-800/60">
            <Sparkles className="w-3.5 h-3.5" />
            How CarePilot AI Works
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Seamless role-based entry for patients and real-time oversight for hospital staff.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Whether you prefer speaking directly with our AI Receptionist to sign in or register, or using manual credentials, every step enforces deterministic verification and safety boundaries.
          </p>
        </motion.section>

        {/* Patient 3-step workflow */}
        <motion.section {...fadeUp} className="space-y-6">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Patient Journey</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                icon: Mic,
                title: 'Land Directly on AI Receptionist',
                desc: 'Patients begin in Receptionist-Assisted mode by default—never pre-assumed as another caller. Speak or type to sign in, register as a new patient, or switch anytime to Manual Sign-In.',
              },
              {
                step: '02',
                icon: ShieldCheck,
                title: 'Deterministic DOB & Role Verification',
                desc: 'Returning callers verify their Date of Birth before viewing appointments, lab reports, billing, or rescheduling. New callers register with explicit consent in one guided flow.',
              },
              {
                step: '03',
                icon: CalendarCheck,
                title: 'Confirm Slot & Instant Prep Notes',
                desc: 'After explicit spoken confirmation, CarePilot books the slot with idempotency protection and dispatches SMS & WhatsApp visit preparation reminders in real time.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-400">STEP {item.step}</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </motion.section>

        {/* Two-Tier Safety & Staff Takeover */}
        <motion.section {...fadeUp} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#DC2626] dark:text-red-400">
              <ShieldAlert className="w-4 h-4" />
              Two-Tier Clinical Safety Guardrail
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Zero-latency emergency interception before any LLM call
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-0.5 shrink-0" />
                <span>
                  <strong>Tier 1 Deterministic Rules:</strong> Chest pain, breathlessness, stroke signs, or severe distress in English, Hindi, or Hinglish bypass the AI model immediately, advise 108/Emergency Desk, and alert nurses.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-0.5 shrink-0" />
                <span>
                  <strong>Tier 2 + Output Guard:</strong> Ambiguous symptoms auto-escalate after clarifying turns, and an output filter blocks any diagnostic or medication advice.
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F766E] dark:text-teal-400">
              <Stethoscope className="w-4 h-4" />
              Dedicated Hospital Staff Console
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Role-gated operations dashboard for nurses &amp; supervisors
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-0.5 shrink-0" />
                <span>
                  <strong>Live Call Telemetry &amp; Escalations:</strong> Nurses sign in with staff credentials to monitor active calls, audible critical chimes, and structured handoff packets.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-0.5 shrink-0" />
                <span>
                  <strong>One-Click Take Over:</strong> Clicking Take Over pauses CarePilot AI instantaneously and notifies the patient in real time that a hospital nurse has joined.
                </span>
              </li>
            </ul>
          </div>
        </motion.section>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onOpenPatientPortal}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
          >
            <Phone className="w-4 h-4" />
            Launch Patient Receptionist
          </button>
          <button
            type="button"
            onClick={onOpenHospitalPortal}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold border border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Stethoscope className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
            Hospital Staff Sign-In
          </button>
        </div>
      </div>
    );
  }

  if (page === 'departments') {
    const depts = directory?.departments || [];
    const doctors = (directory?.doctors || []).filter(
      (d) => selectedDept === 'ALL' || d.department_id === selectedDept
    );

    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <motion.div {...fadeUp} className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300 border border-[#0F766E]/20 dark:border-teal-800/60">
              <Stethoscope className="w-3.5 h-3.5" />
              Clinical Departments &amp; Specialists
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              OPD Departments &amp; Consulting Doctors
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              Browse our live outpatient directory and book your visit directly through the CarePilot AI Receptionist.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPatientPortal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
          >
            <Phone className="w-4 h-4" />
            Book with Receptionist
          </button>
        </motion.div>

        {/* Department Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {depts.map((dept) => {
            const active = selectedDept === dept.id;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => setSelectedDept(active ? 'ALL' : dept.id)}
                className={`text-left rounded-[14px] border p-5 transition-all ${
                  active
                    ? 'bg-[#0F766E]/5 dark:bg-teal-950/40 border-[#0F766E] dark:border-teal-500 shadow-sm'
                    : 'bg-white dark:bg-[#131922] border-[#E5E7EB] dark:border-[#232D3B] hover:border-[#0F766E]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">{dept.name}</h2>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {dept.wing}
                  </span>
                </div>
                <p className="text-xs text-[#0F766E] dark:text-teal-400 font-medium mt-1">
                  {dept.floor} · {dept.wing}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2.5 leading-relaxed">
                  {dept.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDept('ALL')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              selectedDept === 'ALL'
                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                : 'bg-white dark:bg-[#131922] text-slate-600 dark:text-slate-300 border-[#E5E7EB] dark:border-[#232D3B]'
            }`}
          >
            All Specialists ({directory?.doctors.length || 0})
          </button>
          {depts.map((dept) => (
            <button
              key={dept.id}
              type="button"
              onClick={() => setSelectedDept(dept.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                selectedDept === dept.id
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white dark:bg-[#131922] text-slate-600 dark:text-slate-300 border-[#E5E7EB] dark:border-[#232D3B]'
              }`}
            >
              {dept.name}
            </button>
          ))}
        </div>

        {/* Doctors Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {doctors.map((doc) => (
            <div
              key={doc.id}
              className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">{doc.name}</h3>
                    <p className="text-xs text-[#0F766E] dark:text-teal-400 font-medium">{doc.department_name}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 tabular-nums">
                    ₹{doc.consultation_fee}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{doc.qualification}</p>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                  <span>Languages: {doc.languages}</span>
                  <span>·</span>
                  <span>{doc.floor}, {doc.wing}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenPatientPortal}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F6F8FA] dark:bg-[#0F141C] hover:bg-[#0F766E] hover:text-white dark:hover:bg-[#0F766E] text-slate-800 dark:text-slate-200 border border-[#E5E7EB] dark:border-[#232D3B] transition-colors"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                Check Availability via Receptionist
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (page === 'contact') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <motion.div {...fadeUp} className="max-w-2xl space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300 border border-[#0F766E]/20 dark:border-teal-800/60">
            <Mail className="w-3.5 h-3.5" />
            Contact &amp; Hospital Desk
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Reach Aarogya Multi-Specialty Hospital
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            For instant appointments, prep questions, or patient registration, start a live call with CarePilot AI. For written inquiries, submit the form below to reach our front-desk coordinators.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Contact Details */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-[14px] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#DC2626] dark:text-red-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                24×7 Medical Emergency Desk
              </div>
              <p className="text-xs text-red-900 dark:text-red-200 leading-relaxed">
                For chest pain, severe breathlessness, acute trauma, or stroke symptoms, do not wait for a callback—call{' '}
                <strong className="font-mono">108</strong> or Hospital Emergency{' '}
                <strong className="font-mono">+91-80-4000-1080</strong> immediately.
              </p>
            </div>

            <div className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-1 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">Hospital Campus</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-1 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">OPD &amp; Visiting Hours</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    OPD Consultations: Mon–Sat, 08:00 AM – 08:00 PM<br />
                    Inpatient Visiting Hours: 11:00 AM – 01:00 PM &amp; 05:00 PM – 07:00 PM
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <PhoneCall className="w-4 h-4 text-[#0F766E] dark:text-teal-400 mt-1 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">24/7 AI Voice Reception</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Instant multilingual voice or chat reception directly from the Patient Portal.
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPatientPortal}
                    className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] dark:text-teal-400 hover:underline"
                  >
                    Open Patient Receptionist →
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Inquiry Form */}
          <form
            onSubmit={handleContactSubmit}
            className="lg:col-span-7 rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 sm:p-8 space-y-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
          >
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Send a Front-Desk Inquiry</h2>

            {contactResult && (
              <div
                className={`rounded-xl border p-3.5 text-xs font-medium ${
                  contactResult.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                    : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200'
                }`}
              >
                {contactResult.msg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Topic
                </label>
                <select
                  value={contactTopic}
                  onChange={(e) => setContactTopic(e.target.value)}
                  className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                >
                  <option>Appointment &amp; OPD Inquiry</option>
                  <option>Lab Reports &amp; Diagnostics</option>
                  <option>Billing &amp; Insurance Desk</option>
                  <option>Hospital Partnership / Feedback</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Message *
              </label>
              <textarea
                required
                rows={4}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="How can our front-desk team assist you?"
                className="w-full rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={contactSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white disabled:opacity-50 transition-colors"
            >
              <Send className="w-4 h-4" />
              {contactSubmitting ? 'Sending Inquiry…' : 'Submit Inquiry'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // DEFAULT PAGE: HOME (Hero + 3D Ambient Canvas + Role Entry + Capabilities + Departments Preview)
  return (
    <div className="space-y-16">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#0E131B]">
        <AmbientHeroCanvas isDark={isDark} className="absolute inset-0 w-full h-full opacity-75" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-22 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#0F766E]/10 text-[#0F766E] dark:bg-teal-950/70 dark:text-teal-300 border border-[#0F766E]/20 dark:border-teal-800/60 backdrop-blur-xs">
                <Activity className="w-3.5 h-3.5" />
                Aarogya Multi-Specialty Hospital · Enterprise Voice Front Desk
              </div>

              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
                Autonomous hospital reception,{' '}
                <span className="text-[#0F766E] dark:text-teal-400">
                  role-governed from first greeting.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                CarePilot AI welcomes patients in English, Hindi, and Hinglish—assisting with registration, sign-in, doctor scheduling, and grounded visit prep while giving hospital nurses a dedicated real-time supervision console.
              </p>

              {/* Dual Role Entry Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenPatientPortal}
                  className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white shadow-md shadow-[#0F766E]/15 transition-all"
                >
                  <Phone className="w-4 h-4" />
                  <span>Patient Portal · Talk to AI Receptionist</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenHospitalPortal}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm font-semibold border border-[#E5E7EB] dark:border-[#232D3B] bg-white/95 dark:bg-[#131922]/95 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Stethoscope className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                  <span>Hospital Nurse / Staff Login</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Receptionist-assisted &amp; manual sign-in
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Zero clinical diagnosis · 108 triage safety
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Role-isolated patient records
                </span>
              </div>
            </motion.div>

            {/* Right Interactive Role-Entry Preview Card */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <div className="rounded-2xl bg-white/95 dark:bg-[#131922]/95 backdrop-blur-md border border-[#E5E7EB] dark:border-[#232D3B] shadow-xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#232D3B] pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center">
                      <HeartPulse className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Role-Based Entry
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Select your portal to begin
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Live
                  </span>
                </div>

                {/* Patient Card */}
                <button
                  type="button"
                  onClick={onOpenPatientPortal}
                  className="w-full text-left rounded-xl border border-[#0F766E]/30 dark:border-teal-800/60 bg-[#0F766E]/[0.04] dark:bg-teal-950/30 hover:bg-[#0F766E]/[0.08] p-4 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                        <PhoneCall className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          Patient &amp; Visitor Portal
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          Starts with CarePilot AI Receptionist (sign in, register, or switch to manual login)
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#0F766E] dark:text-teal-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                </button>

                {/* Hospital Staff Card */}
                <button
                  type="button"
                  onClick={onOpenHospitalPortal}
                  className="w-full text-left rounded-xl border border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA] dark:bg-[#0F141C] hover:border-slate-300 dark:hover:border-slate-600 p-4 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shrink-0">
                        <Stethoscope className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          Hospital Nurse &amp; Operations Console
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          Monitor live calls, handle escalations, take over, and inspect audit logs
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                </button>

                <div className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Voice Languages: EN · हिन्दी · Hinglish</span>
                  <span className="font-mono text-[#0F766E] dark:text-teal-400 font-semibold">RBAC Protected</span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Capabilities Bento */}
      <motion.section {...fadeUp} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Designed for clinical trust and zero front-desk friction
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              Every patient journey is isolated by role and verified before personal records or schedules are touched.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePage('how-it-works')}
            className="text-sm font-semibold text-[#0F766E] dark:text-teal-400 inline-flex items-center gap-1 hover:underline"
          >
            See how it works <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              icon: UserPlus,
              title: 'Receptionist-Assisted Onboarding',
              desc: 'New visitors land directly on the AI Receptionist who can register them or sign them in—with a one-click toggle to Manual Login anytime.',
            },
            {
              icon: Lock,
              title: 'Zero Cross-Patient Leakage',
              desc: 'Patient calls never assume a default identity. Personal appointments, billing, and lab reports remain locked to the authenticated patient only.',
            },
            {
              icon: BookOpen,
              title: 'Grounded Visit Preparation',
              desc: 'Answers fasting, ECG, X-ray, visiting hours, and report desk questions directly from verified hospital policy documents with cited sources.',
            },
            {
              icon: MessageSquare,
              title: 'Real-Time SMS & WhatsApp Prep',
              desc: 'Booking references (ARG-XXXXXX) and tailored department preparation instructions appear instantly in the patient portal.',
            },
            {
              icon: ShieldAlert,
              title: 'Deterministic Red-Flag Guard',
              desc: 'Emergency phrases in English, Hindi, or Hinglish bypass the LLM in milliseconds and alert on-duty nurses with an audible chime.',
            },
            {
              icon: Stethoscope,
              title: 'Live Nurse Take Over',
              desc: 'Hospital nurses monitor active calls from their protected dashboard and can step into any call immediately, pausing AI replies.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-6 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#0F766E]/40 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">{feat.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </motion.section>

      {/* Departments Strip */}
      <motion.section {...fadeUp} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Specialty Departments
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Instant slot discovery and appointment booking across Aarogya Multi-Specialty Hospital.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePage('departments')}
            className="text-sm font-semibold text-[#0F766E] dark:text-teal-400 inline-flex items-center gap-1 hover:underline"
          >
            View all doctors &amp; fees <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(directory?.departments || []).map((dept) => (
            <div
              key={dept.id}
              className="rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-5 space-y-2"
            >
              <div className="text-xs font-mono text-[#0F766E] dark:text-teal-400 font-semibold">
                {dept.floor} · {dept.wing}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">{dept.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{dept.description}</p>
            </div>
          ))}
        </div>
      </motion.section>
    </div>
  );
};
