import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  AlertOctagon,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  FileClock,
  HeartPulse,
  Info,
  LayoutDashboard,
  LogOut,
  Mail,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  Search,
  ShieldCheck,
  Sun,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  ConsoleTab,
  ContactInquiryItem,
  DashboardSnapshot,
  DirectoryResponse,
  EscalationItem,
  PublicPageRoute,
  ScriptedJourneyKey,
  SessionDetail,
  ToastMessage,
} from './types/carepilot';
import { LandingLayout } from './components/landing/LandingLayout';
import { LandingPages } from './components/landing/LandingPages';
import { PatientPortal } from './components/patient/PatientPortal';
import { StaffLoginScreen } from './components/hospital/StaffLoginScreen';
import { OverviewScreen } from './components/console/OverviewScreen';
import { LiveCallsScreen } from './components/console/LiveCallsScreen';
import { EscalationsScreen } from './components/console/EscalationsScreen';
import {
  AppointmentsScreen,
  AuditLogScreen,
  PatientsScreen,
} from './components/console/DirectoryScreens';
import {
  AiSafetyScreen,
  IntegrationsScreen,
} from './components/console/GovernanceScreens';
import { InquiriesScreen } from './components/console/InquiriesScreen';
import type { ScriptTriggerRequest } from './components/PatientCallView';
import { DemoToolsDrawer } from './components/DemoToolsDrawer';
import { InitialsAvatar, ToastContainer } from './components/ui/Primitives';

type AppRouteState =
  | { portal: 'landing'; page: PublicPageRoute }
  | { portal: 'patient' }
  | { portal: 'hospital' };

function parseLocationRoute(): AppRouteState {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  if (path === '/patient' || path === '/call' || params.get('view') === 'call') {
    return { portal: 'patient' };
  }
  if (path === '/hospital' || path === '/hospital/login') {
    return { portal: 'hospital' };
  }
  if (path === '/about') return { portal: 'landing', page: 'about' };
  if (path === '/how-it-works') return { portal: 'landing', page: 'how-it-works' };
  if (path === '/departments') return { portal: 'landing', page: 'departments' };
  if (path === '/contact') return { portal: 'landing', page: 'contact' };
  return { portal: 'landing', page: 'home' };
}

function routeToPath(route: AppRouteState): string {
  if (route.portal === 'patient') return '/patient';
  if (route.portal === 'hospital') return '/hospital';
  if (route.page === 'home') return '/';
  return `/${route.page}`;
}

function getInitialDemoOpen(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('demo') === '1';
}

function playEscalationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.09, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
  } catch {
    // AudioContext may be blocked before first user interaction
  }
}

const NAV_ITEMS: Array<{
  id: ConsoleTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'live-calls', label: 'Live Calls', icon: PhoneCall },
  { id: 'escalations', label: 'Escalations', icon: AlertOctagon },
  { id: 'appointments', label: 'Appointments', icon: Calendar },
  { id: 'patients', label: 'Patients', icon: Users },
  { id: 'inquiries', label: 'Inquiries', icon: Mail },
  { id: 'audit-log', label: 'Audit Log', icon: FileClock },
  { id: 'ai-safety', label: 'AI & Safety', icon: ShieldCheck },
];

export default function App() {
  const [route, setRoute] = useState<AppRouteState>(parseLocationRoute);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [isDark, setIsDark] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // On-duty staff chip & About modal
  const [staffName, setStaffName] = useState<string>('Nurse Anjali Rao');
  const [staffMenuOpen, setStaffMenuOpen] = useState<boolean>(false);
  const [staffDraft, setStaffDraft] = useState<string>('Nurse Anjali Rao');
  const [aboutModalOpen, setAboutModalOpen] = useState<boolean>(false);
  const staffMenuRef = useRef<HTMLDivElement | null>(null);

  // Staff Dashboard real-time state
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [directory, setDirectory] = useState<DirectoryResponse | null>(null);
  const [inquiries, setInquiries] = useState<ContactInquiryItem[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionDetail, setSessionDetail] = useState<SessionDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [revealedPii, setRevealedPii] = useState<Record<string, { phone: string; dob: string }>>({});
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(true);
  const [wsReconnecting, setWsReconnecting] = useState<boolean>(false);

  // Patient Caller Phone: ALWAYS null by default (never assumes Priya Sharma!)
  const [callerPhone, setCallerPhone] = useState<string | null>(null);

  // Hidden Demo Tools state (Ctrl+Shift+D or ?demo=1 only)
  const [demoDrawerOpen, setDemoDrawerOpen] = useState<boolean>(getInitialDemoOpen);
  const [scriptTrigger, setScriptTrigger] = useState<ScriptTriggerRequest | null>(null);
  const [stopScriptSignal, setStopScriptSignal] = useState<number>(0);
  const [scriptRunning, setScriptRunning] = useState<string | null>(null);
  const [resetting, setResetting] = useState<boolean>(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const seenCriticalIdsRef = useRef<Set<string>>(new Set());
  const selectedSessionRef = useRef<string | null>(null);
  const chimeEnabledRef = useRef<boolean>(chimeEnabled);
  const hasConnectedOnceRef = useRef<boolean>(false);

  const isStaffAuth = authUser?.role === 'NURSE' || authUser?.role === 'ADMIN';

  useEffect(() => {
    selectedSessionRef.current = selectedSessionId;
  }, [selectedSessionId]);

  useEffect(() => {
    chimeEnabledRef.current = chimeEnabled;
  }, [chimeEnabled]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Hydrate role session on mount
  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then((data) => {
        if (data?.authenticated && data.user) {
          const u = data.user as AuthUser;
          setAuthUser(u);
          if (u.role === 'NURSE' || u.role === 'ADMIN') {
            setStaffName(u.display_name);
            setStaffDraft(u.display_name);
          }
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // History-synced navigation
  const navigateTo = useCallback((next: AppRouteState) => {
    setRoute(next);
    const targetPath = routeToPath(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global keyboard shortcut Ctrl+Shift+D / Cmd+Shift+D + Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDemoDrawerOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setDemoDrawerOpen(false);
        setStaffMenuOpen(false);
        setAboutModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close staff dropdown on outside click
  useEffect(() => {
    if (!staffMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (staffMenuRef.current && !staffMenuRef.current.contains(e.target as Node)) {
        setStaffMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [staffMenuOpen]);

  // Staff-only data fetchers (NEVER called unless staff authenticated)
  const fetchDirectory = useCallback(async () => {
    if (!isStaffAuth) return;
    try {
      const res = await fetch('/api/directory');
      if (res.ok) {
        const data = (await res.json()) as DirectoryResponse;
        setDirectory(data);
      }
    } catch {
      // handled on next refresh
    }
  }, [isStaffAuth]);

  const fetchSnapshot = useCallback(async () => {
    if (!isStaffAuth) return;
    try {
      const res = await fetch('/api/dashboard/state');
      if (res.ok) {
        const data = (await res.json()) as DashboardSnapshot;
        setSnapshot(data);
        for (const esc of data.escalations) {
          if (esc.urgency === 'CRITICAL' && esc.status === 'OPEN') {
            seenCriticalIdsRef.current.add(esc.id);
          }
        }
        if (!selectedSessionRef.current && data.calls.length > 0) {
          setSelectedSessionId(data.calls[0].session_id);
        }
      }
    } catch {
      // handled by WebSocket reconnect
    }
  }, [isStaffAuth]);

  const fetchInquiries = useCallback(async () => {
    if (!isStaffAuth) return;
    try {
      const res = await fetch('/api/staff/inquiries');
      if (res.ok) {
        const data = await res.json();
        setInquiries((data.inquiries || []) as ContactInquiryItem[]);
      }
    } catch {
      // ignore
    }
  }, [isStaffAuth]);

  const fetchSessionDetail = useCallback(
    async (sid: string) => {
      if (!isStaffAuth) return;
      setLoadingDetail(true);
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sid)}`);
        if (res.ok) {
          const data = (await res.json()) as SessionDetail;
          setSessionDetail(data);
        }
      } catch {
        // ignore transient error
      } finally {
        setLoadingDetail(false);
      }
    },
    [isStaffAuth]
  );

  useEffect(() => {
    if (!isStaffAuth) return;
    void fetchSnapshot();
    void fetchDirectory();
    void fetchInquiries();
  }, [fetchDirectory, fetchInquiries, fetchSnapshot, isStaffAuth]);

  useEffect(() => {
    if (!isStaffAuth) return;
    if (selectedSessionId) {
      void fetchSessionDetail(selectedSessionId);
    } else {
      setSessionDetail(null);
    }
  }, [fetchSessionDetail, isStaffAuth, selectedSessionId]);

  // Persistent /ws/dashboard WebSocket ONLY when staff authenticated
  useEffect(() => {
    if (!isStaffAuth) return;
    let closed = false;
    let reconnectTimer: number | null = null;
    let refreshTimer: number | null = null;

    const scheduleRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void fetchSnapshot();
        void fetchDirectory();
        void fetchInquiries();
        if (selectedSessionRef.current) {
          void fetchSessionDetail(selectedSessionRef.current);
        }
      }, 280);
    };

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/dashboard`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (hasConnectedOnceRef.current) {
          pushToast('Connection restored', 'Live updates resumed.', 'success');
        }
        hasConnectedOnceRef.current = true;
        setWsReconnecting(false);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'snapshot' && msg.data) {
            const snap = msg.data as DashboardSnapshot;
            setSnapshot(snap);
            if (!selectedSessionRef.current && snap.calls.length > 0) {
              setSelectedSessionId(snap.calls[0].session_id);
            }
          } else if (msg.type === 'event') {
            const eventData = msg.event || msg.data;
            if (eventData?.type === 'escalation' && eventData.payload?.urgency === 'CRITICAL') {
              const escId = String(eventData.payload?.escalation_id || eventData.id);
              if (!seenCriticalIdsRef.current.has(escId)) {
                seenCriticalIdsRef.current.add(escId);
                if (chimeEnabledRef.current) playEscalationChime();
                pushToast(
                  'Critical escalation received',
                  String(eventData.payload?.reason || 'Immediate clinical attention required.'),
                  'danger'
                );
              }
            }
            scheduleRefresh();
          } else if (msg.type === 'fail_mode') {
            setSnapshot((prev) => (prev ? { ...prev, fail_mode: Boolean(msg.enabled) } : prev));
          } else if (msg.type === 'demo_reset') {
            seenCriticalIdsRef.current.clear();
            setRevealedPii({});
            setSelectedSessionId(null);
            setSessionDetail(null);
            void fetchSnapshot();
            void fetchDirectory();
            void fetchInquiries();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!closed) {
          setWsReconnecting(true);
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (refreshTimer) window.clearTimeout(refreshTimer);
      wsRef.current?.close();
    };
  }, [fetchDirectory, fetchInquiries, fetchSessionDetail, fetchSnapshot, isStaffAuth, pushToast]);

  // Staff Actions
  const handleTakeOver = useCallback(
    async (esc: EscalationItem) => {
      try {
        const res = await fetch(`/api/escalations/${encodeURIComponent(esc.id)}/takeover`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staff_name: staffName }),
        });
        if (res.ok) {
          setSelectedSessionId(esc.session_id);
          pushToast('Call taken over', `${staffName} is now handling this patient.`, 'success');
          void fetchSnapshot();
          void fetchSessionDetail(esc.session_id);
        }
      } catch {
        pushToast('Take over failed', 'Could not reach hospital server.', 'danger');
      }
    },
    [fetchSessionDetail, fetchSnapshot, pushToast, staffName]
  );

  const handleResolve = useCallback(
    async (escId: string) => {
      try {
        const res = await fetch(`/api/escalations/${encodeURIComponent(escId)}/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staff_name: staffName }),
        });
        if (res.ok) {
          pushToast('Escalation resolved', `Marked resolved by ${staffName}.`, 'success');
          void fetchSnapshot();
        }
      } catch {
        pushToast('Action failed', 'Could not mark escalation resolved.', 'danger');
      }
    },
    [fetchSnapshot, pushToast, staffName]
  );

  const handleResolveInquiry = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/staff/inquiries/${encodeURIComponent(id)}/resolve`, { method: 'POST' });
        if (res.ok) {
          pushToast('Inquiry marked resolved', undefined, 'success');
          void fetchInquiries();
        }
      } catch {
        pushToast('Failed to update inquiry', undefined, 'danger');
      }
    },
    [fetchInquiries, pushToast]
  );

  const handleRevealPii = useCallback(
    async (sid: string) => {
      if (revealedPii[sid]) {
        setRevealedPii((prev) => {
          const next = { ...prev };
          delete next[sid];
          return next;
        });
        return;
      }
      try {
        const res = await fetch('/api/audit/reveal-pii', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sid, staff_name: staffName }),
        });
        if (res.ok) {
          const data = await res.json();
          setRevealedPii((prev) => ({
            ...prev,
            [sid]: { phone: data.phone || 'Not recorded', dob: data.dob || 'Not recorded' },
          }));
          pushToast('Protected details revealed', `Audited access logged for ${staffName}.`, 'info');
          void fetchSnapshot();
        }
      } catch {
        pushToast('Reveal failed', 'Unable to retrieve protected details.', 'danger');
      }
    },
    [fetchSnapshot, pushToast, revealedPii, staffName]
  );

  const handleInspectCall = useCallback(
    (sid: string) => {
      setSelectedSessionId(sid);
      setActiveTab('live-calls');
      navigateTo({ portal: 'hospital' });
    },
    [navigateTo]
  );

  const handleToggleFailMode = useCallback(async () => {
    const next = !(snapshot?.fail_mode ?? false);
    try {
      const res = await fetch('/admin/fail-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      if (res.ok) {
        setSnapshot((prev) => (prev ? { ...prev, fail_mode: next } : prev));
        pushToast(
          next ? 'Scheduling outage simulated' : 'Hospital scheduling restored',
          next
            ? 'New scheduling requests will be saved for staff follow-up.'
            : 'The hospital scheduling system is connected again.',
          next ? 'warning' : 'success'
        );
      }
    } catch {
      pushToast('Update failed', 'Could not update hospital system status.', 'danger');
    }
  }, [pushToast, snapshot?.fail_mode]);

  const handleResetDemo = useCallback(async () => {
    setResetting(true);
    try {
      const res = await fetch('/admin/reset-demo', { method: 'POST' });
      if (res.ok) {
        seenCriticalIdsRef.current.clear();
        setRevealedPii({});
        setSelectedSessionId(null);
        setSessionDetail(null);
        setCallerPhone(null);
        if (isStaffAuth) {
          await Promise.all([fetchSnapshot(), fetchDirectory(), fetchInquiries()]);
        }
        pushToast('Data reset complete', 'Seeded hospital records restored cleanly.', 'success');
      }
    } catch {
      pushToast('Reset failed', 'Could not reset hospital records.', 'danger');
    } finally {
      setResetting(false);
    }
  }, [fetchDirectory, fetchInquiries, fetchSnapshot, isStaffAuth, pushToast]);

  const handleRunJourney = useCallback(
    (key: ScriptedJourneyKey) => {
      navigateTo({ portal: 'patient' });
      setDemoDrawerOpen(false);
      setScriptTrigger({ id: Date.now(), key });
    },
    [navigateTo]
  );

  const handleStopScript = useCallback(() => {
    setStopScriptSignal((n) => n + 1);
  }, []);

  const handleStaffLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthUser(null);
    setSnapshot(null);
    setDirectory(null);
    setInquiries([]);
    navigateTo({ portal: 'landing', page: 'home' });
  };

  const openEscalationsCount = useMemo(
    () => (snapshot?.escalations || []).filter((e) => e.status !== 'RESOLVED').length,
    [snapshot?.escalations]
  );

  const filteredCalls = useMemo(() => {
    const all = snapshot?.calls || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) =>
      `${c.patient_name} ${c.phone_masked} ${c.session_id} ${c.current_state} ${c.intent}`.toLowerCase().includes(q)
    );
  }, [searchQuery, snapshot?.calls]);

  const filteredEscalations = useMemo(() => {
    const all = snapshot?.escalations || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((e) =>
      `${e.reason} ${e.summary} ${e.urgency} ${e.session_id} ${e.collected_slots.name || ''}`.toLowerCase().includes(q)
    );
  }, [searchQuery, snapshot?.escalations]);

  const saveStaffName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = staffDraft.trim();
    if (cleaned) {
      setStaffName(cleaned);
      pushToast('On-duty staff updated', `Active console user set to ${cleaned}.`, 'info');
    }
    setStaffMenuOpen(false);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F6F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
        {/* 1. PUBLIC ENTERPRISE LANDING WEBSITE (5 Pages) */}
        {route.portal === 'landing' && (
          <LandingLayout
            currentPage={route.page}
            onNavigatePage={(p) => navigateTo({ portal: 'landing', page: p })}
            onOpenPatientPortal={() => navigateTo({ portal: 'patient' })}
            onOpenHospitalPortal={() => navigateTo({ portal: 'hospital' })}
            authUser={authUser}
            isDark={isDark}
            onToggleDark={() => setIsDark((d) => !d)}
          >
            <LandingPages
              page={route.page}
              isDark={isDark}
              onNavigatePage={(p) => navigateTo({ portal: 'landing', page: p })}
              onOpenPatientPortal={() => navigateTo({ portal: 'patient' })}
              onOpenHospitalPortal={() => navigateTo({ portal: 'hospital' })}
            />
          </LandingLayout>
        )}

        {/* 2. PATIENT PORTAL (Lands directly on Receptionist, zero Priya default, Dual Login) */}
        {route.portal === 'patient' && (
          <PatientPortal
            authUser={authUser}
            onAuthChange={(u) => {
              setAuthUser(u);
              if (!u) setCallerPhone(null);
            }}
            onBackHome={() => navigateTo({ portal: 'landing', page: 'home' })}
            callerPhone={callerPhone}
            onCallerPhoneChange={setCallerPhone}
            onSessionChange={(sid) => setSelectedSessionId(sid)}
            isDark={isDark}
            onToggleDark={() => setIsDark((d) => !d)}
            scriptTrigger={scriptTrigger}
            stopScriptSignal={stopScriptSignal}
            onScriptStatusChange={setScriptRunning}
          />
        )}

        {/* 3. HOSPITAL STAFF PORTAL (Role-gated; NO AI Receptionist call UI here) */}
        {route.portal === 'hospital' && !isStaffAuth && (
          authChecked ? (
            <StaffLoginScreen
              currentAuth={authUser}
              onStaffAuthenticated={(user) => {
                setAuthUser(user);
                setStaffName(user.display_name);
                setStaffDraft(user.display_name);
                pushToast('Signed in', `Welcome, ${user.display_name}`, 'success');
              }}
              onBackHome={() => navigateTo({ portal: 'landing', page: 'home' })}
              onGoPatientPortal={() => navigateTo({ portal: 'patient' })}
              isDark={isDark}
              onToggleDark={() => setIsDark((d) => !d)}
            />
          ) : (
            <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
              Checking hospital credentials…
            </div>
          )
        )}

        {route.portal === 'hospital' && isStaffAuth && (
          <div className="min-h-screen flex">
            {/* Collapsible Left Sidebar */}
            <aside
              className={`shrink-0 bg-white dark:bg-[#131922] border-r border-[#E5E7EB] dark:border-[#232D3B] flex flex-col transition-all duration-200 sticky top-0 h-screen ${
                sidebarCollapsed ? 'w-[72px]' : 'w-[244px]'
              }`}
            >
              {/* Brand Logo */}
              <div className="h-16 px-4 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <HeartPulse className="w-5 h-5" />
                  </div>
                  {!sidebarCollapsed && (
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                        CarePilot AI
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Hospital Console
                      </div>
                    </div>
                  )}
                </div>

                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(true)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label="Collapse sidebar"
                    title="Collapse sidebar"
                  >
                    <PanelLeftClose className="w-4 h-4" />
                  </button>
                )}
              </div>

              {sidebarCollapsed && (
                <div className="px-3 pt-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(false)}
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label="Expand sidebar"
                    title="Expand sidebar"
                  >
                    <PanelLeftOpen className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Navigation */}
              <nav aria-label="Primary navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const isEscalations = item.id === 'escalations';
                  const isInquiries = item.id === 'inquiries';
                  const openInquiriesCount = inquiries.filter((i) => i.status !== 'RESOLVED').length;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 ${
                        sidebarCollapsed ? 'justify-center px-2' : 'justify-between'
                      } ${
                        active
                          ? 'bg-[#0F766E] text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && isEscalations && openEscalationsCount > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                            active ? 'bg-white text-[#DC2626]' : 'bg-[#DC2626] text-white'
                          }`}
                        >
                          {openEscalationsCount}
                        </span>
                      )}
                      {!sidebarCollapsed && isInquiries && openInquiriesCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                          {openInquiriesCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Back to Public Site */}
              <div className="p-3 border-t border-[#E5E7EB] dark:border-[#232D3B]">
                <button
                  type="button"
                  onClick={() => navigateTo({ portal: 'landing', page: 'home' })}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${
                    sidebarCollapsed ? 'justify-center px-2' : ''
                  }`}
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>Public Hospital Site</span>}
                </button>
              </div>
            </aside>

            {/* Main Area */}
            <div className="flex-1 min-w-0 flex flex-col">
              <header className="h-16 sticky top-0 z-30 bg-white/95 dark:bg-[#131922]/95 backdrop-blur-xs border-b border-[#E5E7EB] dark:border-[#232D3B] px-5 sm:px-7 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <div className="min-w-0 hidden md:block">
                    <div className="text-[15px] font-semibold text-slate-900 dark:text-white truncate">
                      Aarogya Multi-Specialty Hospital
                    </div>
                  </div>

                  {/* Global Search */}
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search calls, appointments, patients, or events…"
                      aria-label="Global search"
                      className="w-full pl-9 pr-8 py-2 text-sm rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-900 dark:text-white placeholder:text-slate-400 transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {wsReconnecting && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap">
                      <WifiOff className="w-3.5 h-3.5" /> Reconnecting…
                    </span>
                  )}
                </div>

                {/* Right Utilities (NO Patient Call button in Staff Console!) */}
                <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('escalations')}
                    className="relative p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label={`Escalations (${openEscalationsCount} open)`}
                    title="Escalation alerts"
                  >
                    <Bell className="w-4.5 h-4.5" />
                    {openEscalationsCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {openEscalationsCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsDark((d) => !d)}
                    className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    title={isDark ? 'Light mode' : 'Dark mode'}
                  >
                    {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
                  </button>

                  {/* On-Duty Staff Chip */}
                  <div className="relative" ref={staffMenuRef}>
                    <button
                      type="button"
                      onClick={() => {
                        setStaffDraft(staffName);
                        setStaffMenuOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full border border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA] dark:bg-[#0F141C] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      aria-expanded={staffMenuOpen}
                    >
                      <InitialsAvatar name={staffName} size="sm" />
                      <div className="text-left hidden sm:block">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[140px] truncate leading-tight">
                          {staffName}
                        </div>
                        <div className="text-[10px] font-mono text-[#0F766E] dark:text-teal-400 leading-tight">
                          {authUser?.role} {authUser?.staff_badge ? `· ${authUser.staff_badge}` : ''}
                        </div>
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    </button>

                    {staffMenuOpen && (
                      <div className="absolute right-0 mt-2 w-64 rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] shadow-xl p-4 z-40">
                        <form onSubmit={saveStaffName} className="space-y-3">
                          <div>
                            <label
                              htmlFor="on-duty-staff-input"
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                            >
                              On-duty display name
                            </label>
                            <input
                              id="on-duty-staff-input"
                              type="text"
                              value={staffDraft}
                              onChange={(e) => setStaffDraft(e.target.value)}
                              className="w-full px-3 py-2 text-sm rounded-lg bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-900 dark:text-white"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setStaffMenuOpen(false)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white"
                            >
                              <Check className="w-3.5 h-3.5" /> Save
                            </button>
                          </div>
                        </form>

                        <div className="mt-3 pt-3 border-t border-[#E5E7EB] dark:border-[#232D3B] space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setStaffMenuOpen(false);
                              setAboutModalOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Info className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
                            About CarePilot
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStaffMenuOpen(false);
                              void handleStaffLogout();
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Sign Out
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </header>

              {/* Main Screen Content */}
              <main className="flex-1 w-full max-w-[1520px] mx-auto px-5 sm:px-7 py-6">
                {activeTab === 'overview' && (
                  <OverviewScreen
                    snapshot={snapshot}
                    appointments={directory?.appointments || []}
                    staffName={staffName}
                    chimeEnabled={chimeEnabled}
                    onToggleChime={() => setChimeEnabled((v) => !v)}
                    onTakeOver={handleTakeOver}
                    onResolve={handleResolve}
                    onInspectCall={handleInspectCall}
                    onNavigate={(tab) => setActiveTab(tab)}
                  />
                )}

                {activeTab === 'live-calls' && (
                  <LiveCallsScreen
                    calls={filteredCalls}
                    selectedSessionId={selectedSessionId}
                    sessionDetail={sessionDetail}
                    loadingDetail={loadingDetail}
                    revealedPii={revealedPii}
                    onSelectSession={(sid) => setSelectedSessionId(sid)}
                    onRevealPii={handleRevealPii}
                  />
                )}

                {activeTab === 'escalations' && (
                  <EscalationsScreen
                    escalations={filteredEscalations}
                    chimeEnabled={chimeEnabled}
                    onToggleChime={() => setChimeEnabled((v) => !v)}
                    onTakeOver={handleTakeOver}
                    onResolve={handleResolve}
                    onInspectCall={handleInspectCall}
                  />
                )}

                {activeTab === 'appointments' && (
                  <AppointmentsScreen
                    appointments={directory?.appointments || []}
                    searchQuery={searchQuery}
                  />
                )}

                {activeTab === 'patients' && (
                  <PatientsScreen
                    patients={directory?.patients || []}
                    searchQuery={searchQuery}
                    onInspectCall={handleInspectCall}
                  />
                )}

                {activeTab === 'inquiries' && (
                  <InquiriesScreen inquiries={inquiries} onResolve={handleResolveInquiry} />
                )}

                {activeTab === 'audit-log' && (
                  <AuditLogScreen
                    events={snapshot?.audit_events || []}
                    searchQuery={searchQuery}
                  />
                )}

                {activeTab === 'ai-safety' && <AiSafetyScreen />}

                {activeTab === 'integrations' && (
                  <IntegrationsScreen snapshot={snapshot} directory={directory} />
                )}
              </main>
            </div>
          </div>
        )}

        {/* About CarePilot Modal */}
        {aboutModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="about-carepilot-title"
          >
            <div
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
              onClick={() => setAboutModalOpen(false)}
            />
            <div className="relative z-10 w-full max-w-md rounded-[14px] bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] shadow-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                    <HeartPulse className="w-5 h-5" />
                  </div>
                  <div>
                    <h2
                      id="about-carepilot-title"
                      className="text-[18px] font-semibold text-slate-900 dark:text-white"
                    >
                      CarePilot AI
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Version 2.0 · Role-Governed</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAboutModalOpen(false)}
                  aria-label="Close About CarePilot"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                Voice-first hospital receptionist for Aarogya Multi-Specialty Hospital with isolated patient and nurse/staff portals, receptionist-assisted onboarding, and instant staff handoff.
              </p>

              <div className="rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] p-3.5 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <p className="font-medium text-slate-800 dark:text-slate-100">
                  Patients are always told they are speaking with an AI assistant.
                </p>
                <p>
                  Demo environment: all hospital data is synthetic and the system is not clinically validated.
                </p>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setAboutModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden Demo Tools Drawer (Ctrl+Shift+D or ?demo=1 only) */}
        <DemoToolsDrawer
          isOpen={demoDrawerOpen}
          onClose={() => setDemoDrawerOpen(false)}
          currentPortal={route.portal}
          onNavigatePortal={(p) => {
            if (p === 'landing') navigateTo({ portal: 'landing', page: 'home' });
            else navigateTo({ portal: p });
            setDemoDrawerOpen(false);
          }}
          callerPhone={callerPhone}
          onChangeCallerPhone={setCallerPhone}
          failMode={Boolean(snapshot?.fail_mode)}
          onToggleFailMode={handleToggleFailMode}
          onResetDemo={handleResetDemo}
          resetting={resetting}
          scriptRunning={scriptRunning}
          onRunJourney={handleRunJourney}
          onStopScript={handleStopScript}
        />

        {/* Toast Notifications */}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
}
