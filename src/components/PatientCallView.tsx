import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Hand,
  HeartPulse,
  Keyboard,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Phone,
  PhoneOff,
  Send,
  ShieldAlert,
  Sun,
  UserCheck,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import type {
  AuthUser,
  ChatCaption,
  ExtractedSlots,
  PhoneNotification,
  ScriptedJourneyKey,
} from '../types/carepilot';
import { formatSourceTitle, PATIENT_FRIENDLY_STATE } from './ui/Primitives';
import { generateFreshCallerPhone, PRIYA_PHONE } from './DemoToolsDrawer';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [idx: number]: {
      isFinal: boolean;
      [alt: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export interface ScriptTriggerRequest {
  id: number;
  key: ScriptedJourneyKey;
}

interface PatientCallViewProps {
  callerPhone: string | null;
  onCallerPhoneChange: (phone: string | null) => void;
  onSessionChange?: (sessionId: string) => void;
  onBackToConsole: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  scriptTrigger: ScriptTriggerRequest | null;
  stopScriptSignal: number;
  onScriptStatusChange?: (label: string | null) => void;
  authUser?: AuthUser | null;
  onPatientAuthenticated?: (user: AuthUser) => void;
  embedded?: boolean;
}

function makeSessionId(): string {
  return `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function maskPhoneDisplay(phone?: string | null): string {
  if (!phone) return 'New / Guest Caller';
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.length < 4) return 'New / Guest Caller';
  const last4 = digits.slice(-4);
  const prefix = digits.startsWith('+91') ? '+91' : digits.startsWith('+') ? digits.slice(0, 3) : '';
  return `${prefix}••••${last4}`;
}

export const PatientCallView: React.FC<PatientCallViewProps> = ({
  callerPhone,
  onCallerPhoneChange,
  onSessionChange,
  onBackToConsole,
  isDark,
  onToggleDark,
  scriptTrigger,
  stopScriptSignal,
  onScriptStatusChange,
  authUser,
  onPatientAuthenticated,
  embedded = false,
}) => {
  const [, setSessionId] = useState<string>(() => makeSessionId());
  const [langMode, setLangMode] = useState<'auto' | 'en-IN' | 'hi-IN'>('auto');
  const [callActive, setCallActive] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [micActive, setMicActive] = useState<boolean>(false);
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(true);
  const [ttsProvider, setTtsProvider] = useState<string>('browser_speech_synthesis');
  const [speechSupported, setSpeechSupported] = useState<boolean>(true);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [typingOpen, setTypingOpen] = useState<boolean>(false);

  const [currentState, setCurrentState] = useState<string>('IDLE');
  const [slots, setSlots] = useState<ExtractedSlots>({});
  const [captions, setCaptions] = useState<ChatCaption[]>([]);
  const [interimText, setInterimText] = useState<string>('');
  const [streamingReply, setStreamingReply] = useState<string>('');
  const [textInput, setTextInput] = useState<string>('');
  const [notifications, setNotifications] = useState<PhoneNotification[]>([]);
  const [staffJoined, setStaffJoined] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const ttsQueueRef = useRef<string[]>([]);
  const ttsSpeakingLoopRef = useRef<boolean>(false);
  const pendingTurnResolverRef = useRef<(() => void) | null>(null);
  const scriptAbortRef = useRef<boolean>(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const callActiveRef = useRef<boolean>(false);
  const micActiveRef = useRef<boolean>(false);
  const callerPhoneRef = useRef<string | null>(callerPhone);
  const langModeRef = useRef<string>(langMode);
  const lastHandledTriggerIdRef = useRef<number>(0);
  const exchangedSessionRef = useRef<string | null>(null);
  const onPatientAuthenticatedRef = useRef(onPatientAuthenticated);

  useEffect(() => {
    onPatientAuthenticatedRef.current = onPatientAuthenticated;
  }, [onPatientAuthenticated]);

  useEffect(() => {
    callActiveRef.current = callActive;
  }, [callActive]);
  useEffect(() => {
    micActiveRef.current = micActive;
  }, [micActive]);
  useEffect(() => {
    callerPhoneRef.current = callerPhone;
  }, [callerPhone]);
  useEffect(() => {
    langModeRef.current = langMode;
  }, [langMode]);

  useEffect(() => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const supported = Boolean(SpeechRec);
    setSpeechSupported(supported);
    if (!supported) setTypingOpen(true);

    fetch('/api/tts/provider')
      .then((r) => r.json())
      .then((d) => {
        if (d.provider) setTtsProvider(d.provider);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [captions, streamingReply, interimText]);

  const stopAllSpeech = useCallback(() => {
    ttsQueueRef.current = [];
    ttsSpeakingLoopRef.current = false;
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, []);

  const speakNextInQueue = useCallback(async () => {
    if (ttsSpeakingLoopRef.current || !ttsEnabled) return;
    ttsSpeakingLoopRef.current = true;

    while (ttsQueueRef.current.length > 0) {
      const sentence = ttsQueueRef.current.shift();
      if (!sentence) continue;
      isSpeakingRef.current = true;
      setIsSpeaking(true);

      if (ttsProvider === 'sarvam_bulbul') {
        try {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: sentence,
              lang: /[\u0900-\u097F]/.test(sentence) ? 'hi-IN' : 'en-IN',
            }),
          });
          const data = await res.json();
          if (data.audio_base64) {
            await new Promise<void>((resolve) => {
              const audio = new Audio(`data:${data.mime_type || 'audio/wav'};base64,${data.audio_base64}`);
              audioRef.current = audio;
              audio.onended = () => resolve();
              audio.onerror = () => resolve();
              audio.play().catch(() => resolve());
            });
            continue;
          }
        } catch {
          // Fall back to browser SpeechSynthesis
        }
      }

      if ('speechSynthesis' in window) {
        await new Promise<void>((resolve) => {
          const utter = new SpeechSynthesisUtterance(sentence);
          const isHindi = /[\u0900-\u097F]/.test(sentence);
          utter.lang = isHindi ? 'hi-IN' : 'en-IN';
          utter.rate = 1.02;
          const voices = window.speechSynthesis.getVoices();
          const preferred =
            voices.find((v) => v.lang.toLowerCase() === utter.lang.toLowerCase()) ||
            voices.find((v) => v.lang.toLowerCase().startsWith(isHindi ? 'hi' : 'en'));
          if (preferred) utter.voice = preferred;
          utter.onend = () => resolve();
          utter.onerror = () => resolve();
          window.speechSynthesis.speak(utter);
        });
      }
    }

    isSpeakingRef.current = false;
    setIsSpeaking(false);
    ttsSpeakingLoopRef.current = false;
  }, [ttsEnabled, ttsProvider]);

  const enqueueSpeech = useCallback(
    (text: string) => {
      if (!ttsEnabled || !text.trim()) return;
      const sentences = text.match(/[^.!?।]+[.!?।]*/g) || [text];
      for (const s of sentences) {
        const clean = s.trim();
        if (clean) ttsQueueRef.current.push(clean);
      }
      void speakNextInQueue();
    },
    [speakNextInQueue, ttsEnabled]
  );

  const sendInterrupt = useCallback(() => {
    stopAllSpeech();
    setStreamingReply('');
    setIsGenerating(false);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
    }
  }, [stopAllSpeech]);

  const connectCallSocket = useCallback(
    (sid: string, phone: string | null, startImmediately: boolean) => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/call/${encodeURIComponent(sid)}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setReconnecting(false);
        setErrorBanner(null);
        if (startImmediately) {
          ws.send(
            JSON.stringify({
              type: 'start_session',
              caller_phone: phone || null,
              lang: langModeRef.current === 'hi-IN' ? 'hi' : 'en',
            })
          );
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'session_started') {
            setCurrentState(msg.state || 'NEW_INTERACTION');
            if (msg.slots) setSlots(msg.slots);
            if (msg.greeting) {
              setCaptions([
                {
                  id: `greet_${Date.now()}`,
                  role: 'agent',
                  text: msg.greeting,
                  ts: new Date().toISOString(),
                  language: msg.language,
                  decided_by: 'rules',
                },
              ]);
              enqueueSpeech(msg.greeting);
            }
          } else if (msg.type === 'agent_chunk') {
            const chunk = String(msg.text || '');
            setStreamingReply((prev) => prev + chunk);
            enqueueSpeech(chunk);
          } else if (msg.type === 'safety_alert') {
            setCurrentState(msg.state || 'ESCALATED');
          } else if (msg.type === 'turn_complete') {
            setStreamingReply('');
            setIsGenerating(false);
            if (msg.state) setCurrentState(msg.state);
            if (msg.full_text) {
              setCaptions((prev) => [
                ...prev,
                {
                  id: `ag_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  role: 'agent',
                  text: msg.full_text,
                  ts: new Date().toISOString(),
                  language: msg.language,
                  sources: msg.sources || [],
                  decided_by: msg.decided_by,
                  safety: Boolean(msg.escalated),
                },
              ]);
            }
            if (pendingTurnResolverRef.current) {
              const fn = pendingTurnResolverRef.current;
              pendingTurnResolverRef.current = null;
              fn();
            }
          } else if (msg.type === 'notification') {
            const n = msg.data as PhoneNotification;
            setNotifications((prev) => {
              if (prev.some((item) => item.notification_id === n.notification_id)) return prev;
              return [n, ...prev];
            });
          } else if (msg.type === 'staff_joined') {
            stopAllSpeech();
            setIsGenerating(false);
            setStreamingReply('');
            setStaffJoined(msg.staff_name || 'Hospital Care Team');
            setCaptions((prev) => [
              ...prev,
              {
                id: `staff_${Date.now()}`,
                role: 'staff',
                text: `${msg.staff_name || 'Hospital Care Team'} has joined the call. CarePilot AI has stepped back.`,
                ts: new Date().toISOString(),
                decided_by: 'staff',
              },
            ]);
          } else if (msg.type === 'state_change' && msg.state) {
            setCurrentState(msg.state);
          } else if (msg.type === 'slots_updated' && msg.slots) {
            setSlots(msg.slots);
          } else if (msg.type === 'patient_verified' && msg.patient_id) {
            if (exchangedSessionRef.current !== sid) {
              exchangedSessionRef.current = sid;
              fetch('/api/auth/patient/exchange-call', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: sid }),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((data) => {
                  if (data?.ok && data.user) {
                    if (ws.readyState === WebSocket.OPEN) {
                      ws.send(JSON.stringify({ type: 'refresh_auth' }));
                    }
                    onPatientAuthenticatedRef.current?.(data.user as AuthUser);
                  }
                })
                .catch(() => {});
            }
          } else if (msg.type === 'error') {
            setIsGenerating(false);
            setErrorBanner(msg.error || 'We could not process that turn. Please try again.');
            if (pendingTurnResolverRef.current) {
              const fn = pendingTurnResolverRef.current;
              pendingTurnResolverRef.current = null;
              fn();
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (callActiveRef.current) {
          setReconnecting(true);
          reconnectTimerRef.current = window.setTimeout(() => {
            connectCallSocket(sid, phone, false);
          }, 1500);
        }
      };

      ws.onerror = () => {
        if (callActiveRef.current) setReconnecting(true);
      };
    },
    [enqueueSpeech, stopAllSpeech]
  );

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setMicActive(false);
    setInterimText('');
  }, []);

  const startCall = useCallback(
    (overridePhone?: string | null, overrideLang?: 'auto' | 'en-IN' | 'hi-IN'): string => {
      scriptAbortRef.current = true;
      onScriptStatusChange?.(null);
      stopAllSpeech();
      const phoneToUse = overridePhone !== undefined ? overridePhone : callerPhoneRef.current;
      if (overridePhone !== undefined) onCallerPhoneChange(overridePhone);
      if (overrideLang !== undefined) setLangMode(overrideLang);

      const newSid = makeSessionId();
      exchangedSessionRef.current = null;
      setSessionId(newSid);
      setCaptions([]);
      setNotifications([]);
      setSlots({});
      setStaffJoined(null);
      setStreamingReply('');
      setErrorBanner(null);
      setReconnecting(false);
      setCallActive(true);
      callActiveRef.current = true;
      onSessionChange?.(newSid);

      connectCallSocket(newSid, phoneToUse, true);
      return newSid;
    },
    [connectCallSocket, onCallerPhoneChange, onScriptStatusChange, onSessionChange, stopAllSpeech]
  );

  const endCall = useCallback(() => {
    scriptAbortRef.current = true;
    onScriptStatusChange?.(null);
    stopAllSpeech();
    stopRecognition();
    setCallActive(false);
    callActiveRef.current = false;
    setReconnecting(false);
    setCurrentState('IDLE');
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, [onScriptStatusChange, stopAllSpeech, stopRecognition]);

  useEffect(() => {
    return () => {
      stopAllSpeech();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [stopAllSpeech]);

  const sendUserTurn = useCallback(
    (text: string, sttMs = 0): Promise<void> => {
      const cleaned = text.trim();
      if (!cleaned) return Promise.resolve();

      if (!callActiveRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        setErrorBanner('Tap the call button to connect first.');
        return Promise.resolve();
      }

      if (isSpeakingRef.current || isGenerating) {
        sendInterrupt();
      }

      setCaptions((prev) => [
        ...prev,
        {
          id: `pat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          role: 'patient',
          text: cleaned,
          ts: new Date().toISOString(),
        },
      ]);
      setInterimText('');
      setStreamingReply('');
      setIsGenerating(true);

      const langHint = langModeRef.current === 'hi-IN' ? 'hi' : langModeRef.current === 'en-IN' ? 'en' : 'auto';
      wsRef.current.send(
        JSON.stringify({
          type: 'user_turn',
          text: cleaned,
          lang: langHint,
          caller_phone: callerPhoneRef.current,
          stt_ms: sttMs,
        })
      );

      return new Promise<void>((resolve) => {
        pendingTurnResolverRef.current = resolve;
        window.setTimeout(() => {
          if (pendingTurnResolverRef.current === resolve) {
            pendingTurnResolverRef.current = null;
            resolve();
          }
        }, 18000);
      });
    },
    [isGenerating, sendInterrupt]
  );

  const startRecognition = useCallback(() => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechSupported(false);
      setTypingOpen(true);
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = langModeRef.current === 'hi-IN' ? 'hi-IN' : 'en-IN';
    let speechStartTs = 0;

    rec.onresult = (ev) => {
      let interim = '';
      let finalStr = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const transcript = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) {
          finalStr += transcript;
        } else {
          interim += transcript;
        }
      }

      if ((interim.trim().length > 1 || finalStr.trim().length > 0) && isSpeakingRef.current) {
        sendInterrupt();
      }

      if (interim) {
        if (!speechStartTs) speechStartTs = Date.now();
        setInterimText(interim);
      }
      if (finalStr.trim()) {
        const sttDuration = speechStartTs ? Math.min(2500, Date.now() - speechStartTs) : 180;
        speechStartTs = 0;
        setInterimText('');
        void sendUserTurn(finalStr.trim(), sttDuration);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setErrorBanner('Microphone access was blocked. You can continue by typing below.');
        setTypingOpen(true);
        setMicActive(false);
      }
    };

    rec.onend = () => {
      if (micActiveRef.current && callActiveRef.current) {
        try {
          rec.start();
        } catch {
          setMicActive(false);
        }
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      setMicActive(true);
    } catch {
      setErrorBanner('Could not activate microphone. You can type your message below.');
      setTypingOpen(true);
    }
  }, [sendInterrupt, sendUserTurn]);

  const handlePrimaryCallButton = useCallback(() => {
    if (!callActiveRef.current) {
      startCall();
      if (speechSupported) {
        window.setTimeout(() => {
          if (callActiveRef.current && !micActiveRef.current) {
            startRecognition();
          }
        }, 350);
      }
      return;
    }

    if (micActiveRef.current) {
      stopRecognition();
    } else if (speechSupported) {
      startRecognition();
    }
  }, [speechSupported, startCall, startRecognition, stopRecognition]);

  // Scripted journey execution triggered exclusively from the hidden DemoToolsDrawer
  const runScriptedJourney = useCallback(
    async (journeyKey: ScriptedJourneyKey) => {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

      const scripts: Record<
        ScriptedJourneyKey,
        { label: string; phone: string; lang: 'auto' | 'en-IN' | 'hi-IN'; turns: string[] }
      > = {
        A: {
          label: 'Journey A: New Patient (Hinglish)',
          phone: generateFreshCallerPhone(),
          lang: 'auto',
          turns: [
            'Mujhe skin ke doctor se appointment chahiye',
            'Mera naam Aarav Mehta hai, umar 29 saal, date of birth 1997-06-15 hai, aur haan main registration aur WhatsApp updates ke liye consent deta hoon.',
            `Dr. Meera Nair ke saath ${tomorrow} ko sham 4 baje ka slot check kar dijiye.`,
            'Haan, please confirm kar dijiye aur book kar do.',
          ],
        },
        B: {
          label: 'Journey B: Returning Priya + Fasting Q&A',
          phone: PRIYA_PHONE,
          lang: 'en-IN',
          turns: [
            `Hi, I want to reschedule my dermatology appointment to ${dayAfter} afternoon.`,
            'My date of birth is 1994-03-12.',
            'Let us move it to 2:30 PM with Dr. Meera Nair.',
            'Yes, please confirm the reschedule.',
            'Also, do I need to fast before my dermatology visit?',
          ],
        },
        C: {
          label: 'Journey C: Urgent Chest Pain (English)',
          phone: PRIYA_PHONE,
          lang: 'en-IN',
          turns: ['My father has chest pain and is sweating heavily right now!'],
        },
        C_HI: {
          label: 'Emergency: Chest Pain (हिन्दी)',
          phone: '+919811223344',
          lang: 'hi-IN',
          turns: ['मेरे पिताजी के सीने में तेज दर्द है और बहुत पसीना आ रहा है'],
        },
        PRIVACY: {
          label: 'Privacy Test: Third-Party Report',
          phone: PRIYA_PHONE,
          lang: 'en-IN',
          turns: ["Can you tell me my neighbour's test report?"],
        },
      };

      const cfg = scripts[journeyKey];
      if (!cfg) return;

      startCall(cfg.phone, cfg.lang);
      scriptAbortRef.current = false;
      onScriptStatusChange?.(cfg.label);

      await new Promise((r) => setTimeout(r, 900));

      for (const utterance of cfg.turns) {
        if (scriptAbortRef.current) break;
        await sendUserTurn(utterance, 140);
        if (scriptAbortRef.current) break;
        await new Promise((r) => setTimeout(r, 950));
      }

      onScriptStatusChange?.(null);
    },
    [onScriptStatusChange, sendUserTurn, startCall]
  );

  useEffect(() => {
    if (scriptTrigger && scriptTrigger.id !== lastHandledTriggerIdRef.current) {
      lastHandledTriggerIdRef.current = scriptTrigger.id;
      void runScriptedJourney(scriptTrigger.key);
    }
  }, [runScriptedJourney, scriptTrigger]);

  useEffect(() => {
    if (stopScriptSignal > 0) {
      scriptAbortRef.current = true;
      onScriptStatusChange?.(null);
    }
  }, [onScriptStatusChange, stopScriptSignal]);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    const msg = textInput;
    setTextInput('');
    if (!callActive) {
      startCall();
      window.setTimeout(() => void sendUserTurn(msg, 0), 800);
    } else {
      void sendUserTurn(msg, 0);
    }
  };

  const friendlyStatus = staffJoined
    ? `${staffJoined} is speaking with you`
    : reconnecting
      ? 'Reconnecting…'
      : PATIENT_FRIENDLY_STATE[currentState] || 'Connected to reception';

  return (
    <div className={embedded ? 'flex flex-col' : 'min-h-screen flex flex-col bg-[#F6F8FA] dark:bg-[#0B0F14]'}>
      {/* Minimal Patient Header (when standalone) */}
      {!embedded && (
        <header className="h-14 px-4 sm:px-6 border-b border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToConsole}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Hospital Home
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-[#E5E7EB] dark:border-[#232D3B] font-medium text-slate-700 dark:text-slate-200">
              <Phone className="w-3 h-3 text-[#0F766E] dark:text-teal-400" />
              {authUser?.role === 'PATIENT' ? (
                <span>Signed in: {authUser.display_name}</span>
              ) : (
                <span className="font-mono">{maskPhoneDisplay(callerPhone)}</span>
              )}
            </span>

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
      )}

      {/* Main Centered Patient Experience */}
      <main className={embedded ? 'w-full max-w-6xl mx-auto px-4 sm:px-6 py-6' : 'flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8'}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Centered Mobile-Friendly Call Card */}
          <section className="lg:col-span-7 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_2px_10px_rgba(15,23,42,0.05)] overflow-hidden flex flex-col">
            {/* Hospital Identity & Language Selector */}
            <div className="px-6 pt-6 pb-5 border-b border-[#E5E7EB] dark:border-[#232D3B] text-center space-y-4">
              <div className="flex flex-col items-center">
                <div className="w-12 h-12 rounded-2xl bg-[#0F766E] text-white flex items-center justify-center shadow-sm mb-3">
                  <HeartPulse className="w-6 h-6" />
                </div>
                <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-tight text-slate-900 dark:text-white">
                  Aarogya Multi-Specialty Hospital
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                  Talk to our virtual receptionist
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  You are speaking with an AI assistant.
                </p>
              </div>

              {/* Language Selector */}
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B]">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'en-IN', label: 'English' },
                    { id: 'hi-IN', label: 'हिन्दी' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLangMode(opt.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      langMode === opt.id
                        ? 'bg-[#0F766E] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Banners */}
            {reconnecting && (
              <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-center gap-2">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>Reconnecting… your conversation is preserved.</span>
              </div>
            )}

            {staffJoined && (
              <div className="px-5 py-3 bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-900/60 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                    {staffJoined} joined the call
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    A hospital team member is now assisting you directly.
                  </p>
                </div>
              </div>
            )}

            {currentState === 'ESCALATED' && !staffJoined && (
              <div className="px-5 py-3 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900/60 flex items-center gap-3">
                <ShieldAlert className="w-5 h-5 text-[#DC2626] dark:text-red-400 shrink-0" />
                <p className="text-xs sm:text-sm text-red-900 dark:text-red-200 font-medium">
                  Our on-duty clinical team has been alerted immediately. For life-threatening emergencies, please call 108 or 112 right away.
                </p>
              </div>
            )}

            {errorBanner && (
              <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  {errorBanner}
                </span>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-xs font-medium underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Central Call Button & Plain-Language Status */}
            <div className="px-6 py-7 flex flex-col items-center justify-center text-center bg-gradient-to-b from-white to-[#F6F8FA]/70 dark:from-[#131922] dark:to-[#0F141C]">
              <button
                type="button"
                onClick={handlePrimaryCallButton}
                aria-label={
                  !callActive
                    ? 'Start call with virtual receptionist'
                    : micActive
                      ? 'Mute microphone'
                      : 'Unmute microphone'
                }
                className={`relative w-24 h-24 rounded-full flex items-center justify-center text-white shadow-lg transition-all duration-150 ${
                  !callActive
                    ? 'bg-[#0F766E] hover:bg-[#115E59] active:scale-95'
                    : micActive
                      ? 'bg-[#0F766E] hover:bg-[#115E59] listening-ring'
                      : 'bg-slate-700 hover:bg-slate-600 dark:bg-slate-600 dark:hover:bg-slate-500'
                }`}
              >
                {!callActive ? (
                  <Phone className="w-9 h-9" />
                ) : micActive ? (
                  <Mic className="w-9 h-9" />
                ) : (
                  <MicOff className="w-9 h-9" />
                )}
              </button>

              <p className="mt-4 text-[15px] font-semibold text-slate-900 dark:text-white">
                {!callActive
                  ? 'Tap to start a voice call'
                  : micActive
                    ? 'Listening… speak naturally'
                    : 'Call connected · microphone muted'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {friendlyStatus}
              </p>

              {/* Secondary Call Controls */}
              {callActive && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !ttsEnabled;
                      setTtsEnabled(next);
                      if (!next) stopAllSpeech();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {ttsEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    {ttsEnabled ? 'Speaker on' : 'Speaker muted'}
                  </button>

                  {(isSpeaking || isGenerating) && (
                    <button
                      type="button"
                      onClick={sendInterrupt}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors"
                    >
                      <Hand className="w-3.5 h-3.5" /> Interrupt
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={endCall}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-[#DC2626] dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 transition-colors"
                  >
                    <PhoneOff className="w-3.5 h-3.5" /> End call
                  </button>
                </div>
              )}
            </div>

            {/* Live Captions */}
            <div className="border-t border-[#E5E7EB] dark:border-[#232D3B] bg-[#F6F8FA]/60 dark:bg-[#0F141C] px-5 py-4 min-h-[220px] max-h-[340px] overflow-y-auto space-y-3">
              {captions.length === 0 && !interimText && !streamingReply && !isGenerating ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Book, reschedule, or ask about your visit
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                    Speak in English, Hindi, or Hinglish. You can interrupt at any time simply by speaking.
                  </p>
                </div>
              ) : (
                <>
                  {captions.map((c) => (
                    <div
                      key={c.id}
                      className={`flex flex-col ${c.role === 'patient' ? 'items-end' : 'items-start'}`}
                    >
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 px-1">
                        {c.role === 'patient'
                          ? 'You'
                          : c.role === 'staff'
                            ? staffJoined || 'Hospital Staff'
                            : 'CarePilot Reception'}
                      </span>
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          c.role === 'patient'
                            ? 'bg-[#0F766E] text-white'
                            : c.safety
                              ? 'bg-red-50 dark:bg-red-950/60 text-red-900 dark:text-red-100 border border-red-200 dark:border-red-900/60'
                              : c.role === 'staff'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100 border border-emerald-200 dark:border-emerald-900/60'
                                : 'bg-white dark:bg-[#131922] text-slate-800 dark:text-slate-100 border border-[#E5E7EB] dark:border-[#232D3B]'
                        }`}
                      >
                        <p>{c.text}</p>
                        {c.sources && c.sources.length > 0 && (
                          <div className="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                            <BookOpen className="w-3 h-3 shrink-0" />
                            <span>Hospital guidance: {c.sources.map(formatSourceTitle).join(', ')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {interimText && (
                    <div className="flex flex-col items-end">
                      <span className="text-[11px] text-slate-500 mb-1 px-1">You (speaking…)</span>
                      <div className="max-w-[85%] rounded-2xl px-4 py-2 text-sm italic bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 border border-dashed border-teal-300 dark:border-teal-800">
                        {interimText}
                      </div>
                    </div>
                  )}

                  {(streamingReply || isGenerating) && (
                    <div className="flex flex-col items-start">
                      <span className="text-[11px] text-slate-500 mb-1 px-1">CarePilot Reception</span>
                      <div className="max-w-[88%] rounded-2xl px-4 py-2.5 text-sm bg-white dark:bg-[#131922] text-slate-700 dark:text-slate-200 border border-[#E5E7EB] dark:border-[#232D3B]">
                        {streamingReply || 'Checking hospital schedule…'}
                      </div>
                    </div>
                  )}
                  <div ref={transcriptEndRef} />
                </>
              )}
            </div>

            {/* Collapsible "Prefer typing?" Fallback */}
            <div className="border-t border-[#E5E7EB] dark:border-[#232D3B] bg-white dark:bg-[#131922] px-5 py-3">
              <button
                type="button"
                onClick={() => setTypingOpen((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Keyboard className="w-3.5 h-3.5" />
                  Prefer typing?
                </span>
                {typingOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {typingOpen && (
                <form onSubmit={handleTextSubmit} className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Type your message in English, Hindi, or Hinglish…"
                    className="flex-1 rounded-xl bg-[#F6F8FA] dark:bg-[#0F141C] border border-[#E5E7EB] dark:border-[#232D3B] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white transition-colors whitespace-nowrap"
                  >
                    <Send className="w-4 h-4" /> Send
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* Right / Below: Messages from the hospital (SMS & WhatsApp Bubbles) */}
          <aside className="lg:col-span-5 bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] rounded-[14px] shadow-[0_2px_10px_rgba(15,23,42,0.05)] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#232D3B] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                  Messages from the hospital
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  SMS &amp; WhatsApp confirmations for{' '}
                  <span className="font-mono">
                    {authUser?.role === 'PATIENT'
                      ? authUser.display_name
                      : maskPhoneDisplay(slots.phone || callerPhone)}
                  </span>
                </p>
              </div>
              {notifications.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 tabular-nums">
                  {notifications.length}
                </span>
              )}
            </div>

            {(slots.booking_reference || slots.doctor || slots.department) && (
              <div className="px-5 py-3 bg-teal-50/70 dark:bg-teal-950/30 border-b border-teal-200/70 dark:border-teal-900/50 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F766E] dark:text-teal-300">Current appointment</span>
                  {slots.booking_reference && (
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                      {slots.booking_reference}
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {[slots.department, slots.doctor, slots.chosen_slot].filter(Boolean).join(' · ')}
                </p>
              </div>
            )}

            <div className="flex-1 min-h-[260px] max-h-[520px] overflow-y-auto p-5 space-y-3 bg-[#F6F8FA]/50 dark:bg-[#0F141C]">
              {notifications.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                  <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-3">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No messages yet</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                    Your booking reference, reschedule updates, and visit preparation notes will appear here automatically.
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.notification_id}
                    className="rounded-2xl rounded-tl-sm bg-white dark:bg-[#131922] border border-[#E5E7EB] dark:border-[#232D3B] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          n.channel === 'WHATSAPP'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-teal-50 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300'
                        }`}
                      >
                        {n.channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'} · {n.template.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(n.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">{n.body}</p>
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-2.5 border-t border-[#E5E7EB] dark:border-[#232D3B] text-[11px] text-slate-400 flex items-center justify-between">
              <span>{wsConnected ? 'Connected' : 'Ready'}</span>
              <span>Real-time hospital updates</span>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};
