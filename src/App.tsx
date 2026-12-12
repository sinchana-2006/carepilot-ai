import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  FileClock,
  HeartPulse,
  Info,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  PhoneCall,
  Search,
  ShieldCheck,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ConsoleTab,
  DashboardSnapshot,
  DirectoryResponse,
  EscalationItem,
  ScriptedJourneyKey,
  SessionDetail,
  ToastMessage,
} from './types/carepilot';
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
import {
  PatientCallView,
  type ScriptTriggerRequest,
} from './components/PatientCallView';
import { DemoToolsDrawer, PRIYA_PHONE } from './components/DemoToolsDrawer';
import { InitialsAvatar, ToastContainer } from './components/ui/Primitives';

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

function getInitialIsPatientView(): boolean {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  return path === '/call' || params.get('view') === 'call';
}

function getInitialDemoOpen(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('demo') === '1';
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
  { id: 'audit-log', label: 'Audit Log', icon: FileClock },
  { id: 'ai-safety', label: 'AI & Safety', icon: ShieldCheck },
];

export default function App() {
  const [isPatientView, setIsPatientView] = useState<boolean>(getInitialIsPatientView);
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

  // Dashboard real-time state
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [directory, setDirectory] = useState<DirectoryResponse | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionDetail, setSessionDetail] = useState<SessionDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [revealedPii, setRevealedPii] = useState<Record<string, { phone: string; dob: string }>>({});
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(true);
  const [wsReconnecting, setWsReconnecting] = useState<boolean>(false);

  // Hidden Demo Tools state (Ctrl+Shift+D or ?demo=1 only)
  const [demoDrawerOpen, setDemoDrawerOpen] = useState<boolean>(getInitialDemoOpen);
  const [callerPhone, setCallerPhone] = useState<string>(PRIYA_PHONE);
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

  useEffect(() => {
    selectedSessionRef.current = selectedSessionId;
  }, [selectedSessionId]);

  useEffect(() => {
    chimeEnabledRef.current = chimeEnabled;
  }, [chimeEnabled]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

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

  // Route sync with browser history
  const navigateToPatientView = useCallback((showPatient: boolean) => {
    setIsPatientView(showPatient);
    const targetPath = showPatient ? '/call' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsPatientView(getInitialIsPatientView());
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

  // Data fetchers
  const fetchDirectory = useCallback(async () => {
    try {
      const res = await fetch('/api/directory');
      if (res.ok) {
        const data = (await res.json()) as DirectoryResponse;
        setDirectory(data);
      }
    } catch {
      // handled on next refresh
    }
  }, []);

  const fetchSnapshot = useCallback(async () => {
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
  }, []);

  const fetchSessionDetail = useCallback(async (sid: string) => {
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
  }, []);

  useEffect(() => {
    void fetchSnapshot();
    void fetchDirectory();
  }, [fetchDirectory, fetchSnapshot]);

  useEffect(() => {
    if (selectedSessionId) {
      void fetchSessionDetail(selectedSessionId);
    } else {
      setSessionDetail(null);
    }
  }, [fetchSessionDetail, selectedSessionId]);

  // Persistent /ws/dashboard WebSocket with auto-reconnect
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let refreshTimer: number | null = null;

    const scheduleRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void fetchSnapshot();
        void fetchDirectory();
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
          } else if (msg.type === 'event' && msg.data) {
            const eventData = msg.data;
            if (eventData.type === 'escalation' && eventData.payload?.urgency === 'CRITICAL') {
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
  }, [fetchDirectory, fetchSessionDetail, fetchSnapshot, pushToast]);

  // Actions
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

  const handleInspectCall = useCallback((sid: string) => {
    setSelectedSessionId(sid);
    setActiveTab('live-calls');
    setIsPatientView(false);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, []);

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
        await Promise.all([fetchSnapshot(), fetchDirectory()]);
        pushToast('Data reset complete', 'Seeded hospital records restored cleanly.', 'success');
      }
    } catch {
      pushToast('Reset failed', 'Could not reset hospital records.', 'danger');
    } finally {
      setResetting(false);
    }
  }, [fetchDirectory, fetchSnapshot, pushToast]);

  const handleRunJourney = useCallback(
    (key: ScriptedJourneyKey) => {
      navigateToPatientView(true);
      setDemoDrawerOpen(false);
      setScriptTrigger({ id: Date.now(), key });
    },
    [navigateToPatientView]
  );

  const handleStopScript = useCallback(() => {
    setStopScriptSignal((n) => n + 1);
  }, []);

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
    <div className="min-h-screen bg-[#F6F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      {/* Keep PatientCallView mounted across route toggles so active WebSocket calls stay alive */}
      <div className={isPatientView ? 'block' : 'hidden'}>
        <PatientCallView
          callerPhone={callerPhone}
          onCallerPhoneChange={setCallerPhone}
          onSessionChange={(sid) => setSelectedSessionId(sid)}
          onBackToConsole={() => navigateToPatientView(false)}
          isDark={isDark}
          onToggleDark={() => setIsDark((d) => !d)}
          scriptTrigger={scriptTrigger}
          stopScriptSignal={stopScriptSignal}
          onScriptStatusChange={setScriptRunning}
        />
      </div>

      {/* Staff Console SaaS Shell */}
      {!isPatientView && (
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
                      Voice Reception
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
                          active
                            ? 'bg-white text-[#DC2626]'
                            : 'bg-[#DC2626] text-white'
                        }`}
                      >
                        {openEscalationsCount}
                      </span>
                    )}
                    {sidebarCollapsed && isEscalations && openEscalationsCount > 0 && (
                      <span
                        aria-label={`${openEscalationsCount} open escalations`}
                        className="w-2 h-2 rounded-full bg-[#DC2626] absolute right-3"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main Area: Top Bar + Content + Quiet Footer */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Top Bar */}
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

              {/* Right Utilities */}
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                {/* Notification Bell */}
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

                {/* Light / Dark Theme Toggle */}
                <button
                  type="button"
                  onClick={() => setIsDark((d) => !d)}
                  className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={isDark ? 'Light mode' : 'Dark mode'}
                >
                  {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
                </button>

                {/* Editable On-Duty Staff Chip */}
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
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 hidden sm:inline max-w-[140px] truncate">
                      {staffName}
                    </span>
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
                            On-duty staff name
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

                      <div className="mt-3 pt-3 border-t border-[#E5E7EB] dark:border-[#232D3B]">
                        <button
                          type="button"
                          onClick={() => {
                            setStaffMenuOpen(false);
                            setAboutModalOpen(true);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
                        >
                          <Info className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
                          About CarePilot
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Patient Call Button */}
                <button
                  type="button"
                  onClick={() => navigateToPatientView(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white shadow-xs transition-colors whitespace-nowrap"
                >
                  <Phone className="w-4 h-4" />
                  <span>Patient Call</span>
                </button>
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
                  onOpenPatientCall={() => navigateToPatientView(true)}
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
                  onOpenPatientCall={() => navigateToPatientView(true)}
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
                  <p className="text-xs text-slate-500 dark:text-slate-400">Version 1.0</p>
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
              Voice-first hospital receptionist for Aarogya Multi-Specialty Hospital. Handles patient registration, appointment booking, rescheduling, visit preparation questions and instant staff handoff in English, Hindi and Hinglish.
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
        isPatientView={isPatientView}
        onToggleView={() => navigateToPatientView(!isPatientView)}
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
  );
}
