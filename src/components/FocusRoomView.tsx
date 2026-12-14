import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Coffee,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Timer,
} from 'lucide-react';
import { callComebackQuestion } from '../lib/aiClient';
import type {
  FiveSState,
  FocusSessionRecord,
  FocusSettings,
  KaizenEntry,
  KaizenState,
  KanbanCard,
  SharedLearningMaterial,
  StudyProgress,
  TimetableTask,
} from '../types/studySpark';
import { FlightPathVisual, PipIllustration } from './PipBrand';
import { StudyMethodsView } from './StudyMethodsView';
import sanctuaryCosmosImg from '../assets/images/focus_sanctuary_cosmos_1796836519440.jpg';

const SANCTUARY_IMG = sanctuaryCosmosImg;
const DISTRACTION_OPTIONS = ['Scrolling', 'Short videos', 'Social media', 'Games', 'Messaging notifications'];

interface Props {
  subjects: string[];
  timetableTasks: TimetableTask[];
  sharedMaterial?: SharedLearningMaterial;
  focusSettings: FocusSettings;
  progress: StudyProgress;
  preselectedTask: TimetableTask | null;
  focusSessions: FocusSessionRecord[];
  fiveS?: FiveSState;
  kaizen?: KaizenState;
  kaizenEntries?: KaizenEntry[];
  kanbanCards?: KanbanCard[];
  onSaveFiveS?: (next: FiveSState) => Promise<void>;
  onSaveSettings: (settings: FocusSettings) => Promise<void>;
  onCreateFocusSession: (
    session: Omit<FocusSessionRecord, 'id' | 'uid' | 'startedAt' | 'updatedAt'>
  ) => Promise<FocusSessionRecord>;
  onUpdateFocusSession: (
    sessionId: string,
    patch: Partial<
      Pick<
        FocusSessionRecord,
        'status' | 'actualMinutes' | 'breakMinutes' | 'returnReminderCount' | 'comebackCompleted' | 'comebackNote'
      >
    >
  ) => Promise<void>;
  onRecordProgress: (nextProgress: StudyProgress) => Promise<void>;
}

export function FocusRoomView({
  subjects,
  timetableTasks,
  sharedMaterial,
  focusSettings,
  progress,
  preselectedTask,
  focusSessions,
  fiveS,
  kaizen,
  kaizenEntries = [],
  kanbanCards = [],
  onSaveFiveS,
  onSaveSettings,
  onCreateFocusSession,
  onUpdateFocusSession,
  onRecordProgress,
}: Props) {
  const [focusViewTab, setFocusViewTab] = useState<'timer' | 'fives'>('timer');

  // Preferences state
  const [showSettings, setShowSettings] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(focusSettings.remindersEnabled);
  const [welcomeBackEnabled, setWelcomeBackEnabled] = useState(focusSettings.welcomeBackEnabled);
  const [categories, setCategories] = useState<string[]>(focusSettings.distractionCategories || []);
  const [focusMins, setFocusMins] = useState(focusSettings.focusMinutes || 25);
  const [breakMins, setBreakMins] = useState(focusSettings.breakMinutes || 5);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [settingsErrorMsg, setSettingsErrorMsg] = useState('');

  // Focus Room Session State
  const [taskTitle, setTaskTitle] = useState(
    preselectedTask?.title ||
      timetableTasks.find((t) => t.kind !== 'break' && t.status !== 'completed')?.title ||
      'Focused study session'
  );
  const [subject, setSubject] = useState(preselectedTask?.subject || subjects[0] || 'General');
  const [phase, setPhase] = useState<'idle' | 'focus' | 'paused' | 'break'>('idle');
  const [secondsLeft, setSecondsLeft] = useState((focusSettings.focusMinutes || 25) * 60);
  const [elapsedFocusSeconds, setElapsedFocusSeconds] = useState(0);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isRoomOpen, setIsRoomOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sanctuaryImgFailed, setSanctuaryImgFailed] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');
  const [sessionError, setSessionError] = useState('');

  // Friendly Return Reminder + Comeback Challenge
  const [showReturnReminder, setShowReturnReminder] = useState(false);
  const [isSimulatedReminder, setIsSimulatedReminder] = useState(false);
  const [reminderCount, setReminderCount] = useState(0);
  const [comebackChallenge, setComebackChallenge] = useState<{
    fromNotes: boolean;
    question: string;
    hint: string;
    answer: string;
  } | null>(null);
  const [comebackInput, setComebackInput] = useState('');
  const [loadingComeback, setLoadingComeback] = useState(false);
  const [showComebackAnswer, setShowComebackAnswer] = useState(false);

  const roomRef = useRef<HTMLDivElement | null>(null);
  const lastHiddenAtRef = useRef<number | null>(null);
  const lastReminderShownAtRef = useRef<number>(0);

  useEffect(() => {
    setRemindersEnabled(focusSettings.remindersEnabled);
    setWelcomeBackEnabled(focusSettings.welcomeBackEnabled);
    setCategories(focusSettings.distractionCategories || []);
    setFocusMins(focusSettings.focusMinutes || 25);
    setBreakMins(focusSettings.breakMinutes || 5);
    if (phase === 'idle') {
      setSecondsLeft((focusSettings.focusMinutes || 25) * 60);
    }
  }, [focusSettings]);

  useEffect(() => {
    if (preselectedTask) {
      setTaskTitle(preselectedTask.title);
      setSubject(preselectedTask.subject);
    }
  }, [preselectedTask]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (phase !== 'focus' && phase !== 'break') return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
      if (phase === 'focus') {
        setElapsedFocusSeconds((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (secondsLeft > 0) return;
    if (phase === 'focus') {
      void handleCompleteSession();
    } else if (phase === 'break') {
      setPhase('idle');
      setSessionNotice('Break finished! Start another focus block whenever you feel ready.');
    }
  }, [secondsLeft, phase]);

  useEffect(() => {
    if (!welcomeBackEnabled || !remindersEnabled) return;
    const onVisibility = () => {
      if (phase !== 'focus') return;
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible' && lastHiddenAtRef.current) {
        const awayMs = Date.now() - lastHiddenAtRef.current;
        lastHiddenAtRef.current = null;
        const cooldownOk = Date.now() - lastReminderShownAtRef.current > 45_000;
        if (awayMs >= 2000 && cooldownOk) {
          triggerReturnReminder(false);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [welcomeBackEnabled, remindersEnabled, phase, activeSessionId, reminderCount]);

  const triggerReturnReminder = (simulated: boolean) => {
    lastReminderShownAtRef.current = Date.now();
    setIsSimulatedReminder(simulated);
    setShowReturnReminder(true);
    const nextCount = reminderCount + 1;
    setReminderCount(nextCount);
    if (activeSessionId) {
      void onUpdateFocusSession(activeSessionId, { returnReminderCount: nextCount }).catch(() => {});
    }
  };

  const applyPreset = (f: number, b: number) => {
    setFocusMins(f);
    setBreakMins(b);
    if (phase === 'idle') {
      setSecondsLeft(f * 60);
    }
  };

  const toggleCategory = (cat: string) => {
    setCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]));
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg('');
    setSettingsErrorMsg('');
    const safeFocus = Math.max(1, Math.min(180, Number.isFinite(focusMins) ? focusMins : 25));
    const safeBreak = Math.max(1, Math.min(60, Number.isFinite(breakMins) ? breakMins : 5));
    try {
      await onSaveSettings({
        remindersEnabled,
        distractionCategories: categories,
        focusMinutes: safeFocus,
        breakMinutes: safeBreak,
        welcomeBackEnabled,
      });
      if (phase === 'idle') {
        setSecondsLeft(safeFocus * 60);
      }
      setSettingsSavedMsg('Focus preferences saved.');
    } catch (err) {
      setSettingsErrorMsg(
        err instanceof Error ? err.message : 'Unable to save focus preferences right now.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const startSession = async (enterFullscreen: boolean) => {
    setSessionNotice('');
    setSessionError('');
    setComebackChallenge(null);
    setShowReturnReminder(false);
    setIsRoomOpen(true);
    setSecondsLeft(focusMins * 60);
    setElapsedFocusSeconds(0);
    setReminderCount(0);
    setPhase('focus');

    if (enterFullscreen && roomRef.current?.requestFullscreen) {
      try {
        await roomRef.current.requestFullscreen();
      } catch {
        // Optional fullscreen
      }
    }

    try {
      const created = await onCreateFocusSession({
        taskTitle: taskTitle.trim() || 'Focused study session',
        subject,
        plannedMinutes: focusMins,
        actualMinutes: 0,
        breakMinutes: breakMins,
        status: 'active',
        returnReminderCount: 0,
        comebackCompleted: false,
        comebackNote: '',
      });
      setActiveSessionId(created.id);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Timer started, though saving session history failed.');
    }
  };

  const pauseSession = async () => {
    setPhase('paused');
    if (activeSessionId) {
      try {
        await onUpdateFocusSession(activeSessionId, {
          status: 'paused',
          actualMinutes: Math.max(0, Math.round(elapsedFocusSeconds / 60)),
        });
      } catch (err) {
        setSessionError(err instanceof Error ? err.message : 'Could not update session status.');
      }
    }
  };

  const resumeSession = async () => {
    setPhase('focus');
    if (activeSessionId) {
      try {
        await onUpdateFocusSession(activeSessionId, {
          status: 'active',
          actualMinutes: Math.max(0, Math.round(elapsedFocusSeconds / 60)),
        });
      } catch (err) {
        setSessionError(err instanceof Error ? err.message : 'Could not update session status.');
      }
    }
  };

  const startBreak = async () => {
    setShowReturnReminder(false);
    setComebackChallenge(null);
    setPhase('break');
    setSecondsLeft(Math.max(1, breakMins) * 60);
    if (activeSessionId) {
      try {
        await onUpdateFocusSession(activeSessionId, {
          status: 'break',
          actualMinutes: Math.max(0, Math.round(elapsedFocusSeconds / 60)),
        });
      } catch (err) {
        setSessionError(err instanceof Error ? err.message : 'Could not save break state.');
      }
    }
  };

  const takeFiveMinuteBreakFromReminder = async () => {
    setShowReturnReminder(false);
    setComebackChallenge(null);
    setPhase('break');
    setSecondsLeft(5 * 60);
    if (activeSessionId) {
      try {
        await onUpdateFocusSession(activeSessionId, {
          status: 'break',
          breakMinutes: 5,
          actualMinutes: Math.max(0, Math.round(elapsedFocusSeconds / 60)),
        });
      } catch (err) {
        setSessionError(err instanceof Error ? err.message : 'Could not save 5-minute break.');
      }
    }
  };

  const handleCompleteSession = async () => {
    setSessionError('');
    const loggedMins = Math.max(1, Math.round(elapsedFocusSeconds / 60) || focusMins);
    setPhase('idle');
    setIsRoomOpen(false);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
    try {
      if (activeSessionId) {
        await onUpdateFocusSession(activeSessionId, {
          status: 'completed',
          actualMinutes: loggedMins,
        });
        setActiveSessionId(null);
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const nextProgress: StudyProgress = {
        totalFocusMinutes: progress.totalFocusMinutes + loggedMins,
        completedSessions: progress.completedSessions + 1,
        comebacksCompleted: progress.comebacksCompleted,
        waypointsUnlocked: Math.min(6, progress.waypointsUnlocked + 1),
        streakDays: progress.lastStudyDate === todayStr ? Math.max(1, progress.streakDays) : progress.streakDays + 1,
        lastStudyDate: todayStr,
      };
      await onRecordProgress(nextProgress);
      setSessionNotice(`Session finished! Added ${loggedMins} focus minutes and updated your Flight Path.`);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Could not save finished session progress.');
    }
  };

  const exitFocusSession = async () => {
    setSessionError('');
    const loggedMins = Math.max(0, Math.round(elapsedFocusSeconds / 60));
    setPhase('idle');
    setIsRoomOpen(false);
    setShowReturnReminder(false);
    setComebackChallenge(null);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
    try {
      if (activeSessionId) {
        await onUpdateFocusSession(activeSessionId, {
          status: 'ended_early',
          actualMinutes: loggedMins,
        });
        setActiveSessionId(null);
      }
      if (loggedMins > 0) {
        await onRecordProgress({
          ...progress,
          totalFocusMinutes: progress.totalFocusMinutes + loggedMins,
        });
      }
      setSessionNotice('Exited focus session cleanly.');
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Exited Focus Room, though saving session history failed.');
    }
  };

  const handleReturnToTask = async () => {
    setShowReturnReminder(false);
    setLoadingComeback(true);
    setShowComebackAnswer(false);
    setComebackInput('');
    try {
      const challenge = await callComebackQuestion({
        subject,
        taskTitle,
        currentTopic: sharedMaterial?.topic || undefined,
        currentNotes: sharedMaterial?.notes || undefined,
      });
      setComebackChallenge(challenge);
    } catch {
      setComebackChallenge({
        fromNotes: false,
        question: `Write one small formula, term, or next step for "${taskTitle}".`,
        hint: 'Just one line gets you moving again.',
        answer: 'Great—momentum restored!',
      });
    } finally {
      setLoadingComeback(false);
    }
  };

  const completeComeback = async () => {
    setSessionError('');
    try {
      if (activeSessionId) {
        await onUpdateFocusSession(activeSessionId, {
          comebackCompleted: true,
          comebackNote: comebackInput.trim() || 'Completed tiny comeback step',
          status: 'active',
          actualMinutes: Math.max(0, Math.round(elapsedFocusSeconds / 60)),
        });
      }
      const todayStr = new Date().toISOString().slice(0, 10);
      await onRecordProgress({
        ...progress,
        comebacksCompleted: progress.comebacksCompleted + 1,
        waypointsUnlocked: Math.min(6, progress.waypointsUnlocked + 1),
        streakDays: progress.lastStudyDate === todayStr ? Math.max(1, progress.streakDays) : progress.streakDays + 1,
        lastStudyDate: todayStr,
      });
      setComebackChallenge(null);
      setPhase('focus');
      setSessionNotice('Tiny comeback completed! Your Flight Path and Progress have updated.');
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Could not save comeback completion.');
    }
  };

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');
  const totalPhaseSeconds = Math.max(60, (phase === 'break' ? breakMins : focusMins) * 60);
  const timerProgressFraction = Math.max(0, Math.min(1, 1 - secondsLeft / totalPhaseSeconds));
  const ringCircumference = 2 * Math.PI * 82;

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs + Settings toggle — Deep Royal Navy & Cyan */}
      <div className="surface-focus-navy rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-[#36C5F0]">
              Focus Room &amp; 5S study space reset
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Focus Room
            </h1>
            <p className="text-sm text-[#D1DCFA]">
              A serene study sanctuary inside Study Spark. Optional browser tab visibility check-ins offer gentle welcome-back comebacks without tracking other apps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fiveS && onSaveFiveS && (
              <div className="flex items-center gap-1 p-1 bg-white/10 border border-white/15 rounded-xl">
                <button
                  type="button"
                  onClick={() => setFocusViewTab('timer')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    focusViewTab === 'timer'
                      ? 'bg-[#36C5F0] text-[#101B3D]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Timer className="w-3.5 h-3.5" />
                  Focus Timer
                </button>
                <button
                  type="button"
                  onClick={() => setFocusViewTab('fives')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    focusViewTab === 'fives'
                      ? 'bg-[#16B887] text-[#101B3D]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  5S Space Reset
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-white/20 bg-white/12 hover:bg-white/20 text-sm font-bold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Sliders className="w-4 h-4 text-[#36C5F0]" />
              {showSettings ? 'Hide preferences' : 'Timer preferences'}
            </button>
          </div>
        </div>

        {showSettings && (
          <form onSubmit={handleSavePrefs} className="bg-[#0B1228]/75 border border-white/12 rounded-2xl p-5 space-y-5">
            <div className="grid sm:grid-cols-2 gap-5">
              <div className="space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remindersEnabled}
                    onChange={(e) => setRemindersEnabled(e.target.checked)}
                    className="mt-1 w-4 h-4 accent-[#36C5F0]"
                  />
                  <div>
                    <span className="text-sm font-bold text-white">Turn focus reminders on</span>
                    <p className="text-xs text-[#B7C4E6]">
                      Personalises gentle check-ins during your sessions.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={welcomeBackEnabled}
                    onChange={(e) => setWelcomeBackEnabled(e.target.checked)}
                    className="mt-1 w-4 h-4 accent-[#36C5F0]"
                  />
                  <div>
                    <span className="text-sm font-bold text-white">
                      Use welcome-back reminder
                    </span>
                    <p className="text-xs text-[#B7C4E6]">
                      Uses browser tab visibility (<code className="text-[11px] text-[#36C5F0]">visibilitychange</code>) to notice only when Study Spark becomes hidden and returns.
                    </p>
                  </div>
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-bold text-white">
                  Which distractions do you want personal support with?
                </p>
                <p className="text-xs text-[#B7C4E6]">
                  Preference only—tailors Pip’s reminders. Study Spark does not detect or block these activities.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {DISTRACTION_OPTIONS.map((opt) => {
                    const active = categories.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleCategory(opt)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-[#36C5F0] text-[#101B3D] border-transparent'
                            : 'bg-white/10 text-white/85 border-white/15 hover:bg-white/18'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-[#B7C4E6] mb-1">
                  Timer preset
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset(25, 5)}
                    className={`flex-1 min-h-[40px] rounded-xl border text-xs font-bold ${
                      focusMins === 25 && breakMins === 5
                        ? 'bg-[#36C5F0] text-[#101B3D] border-transparent'
                        : 'bg-white/10 text-white border-white/15'
                    }`}
                  >
                    25 / 5
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(50, 10)}
                    className={`flex-1 min-h-[40px] rounded-xl border text-xs font-bold ${
                      focusMins === 50 && breakMins === 10
                        ? 'bg-[#36C5F0] text-[#101B3D] border-transparent'
                        : 'bg-white/10 text-white border-white/15'
                    }`}
                  >
                    50 / 10
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#B7C4E6] mb-1">
                  Custom focus (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={focusMins}
                  onChange={(e) => setFocusMins(Math.max(1, Math.min(180, Number(e.target.value) || 1)))}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-white/15 bg-white/10 text-sm text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#B7C4E6] mb-1">
                  Custom break (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={breakMins}
                  onChange={(e) => setBreakMins(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-white/15 bg-white/10 text-sm text-white tabular-nums"
                />
              </div>
            </div>

            {settingsErrorMsg && (
              <p
                role="alert"
                className="text-xs text-rose-200 bg-rose-950/60 border border-rose-700 rounded-xl p-2.5"
              >
                {settingsErrorMsg}
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#65E5BD] font-bold">{settingsSavedMsg}</span>
              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E73] text-[#101B3D] text-sm font-bold"
              >
                {savingSettings ? 'Saving...' : 'Save preferences'}
              </button>
            </div>
          </form>
        )}
      </div>

      {focusViewTab === 'fives' && fiveS && onSaveFiveS && kaizen ? (
        <StudyMethodsView
          subjects={subjects}
          timetableTasks={timetableTasks}
          kaizen={kaizen}
          kaizenEntries={kaizenEntries}
          fiveS={fiveS}
          kanbanCards={kanbanCards}
          allowedTabs={['fives']}
          initialTab="fives"
          onSaveKaizen={async () => {}}
          onCompleteKaizenStep={async () => {}}
          onSaveFiveS={onSaveFiveS}
          onCreateKanban={async () => {}}
          onUpdateKanban={async () => {}}
          onDeleteKanban={async () => {}}
        />
      ) : (
        <>
          {sessionError && (
            <div
              role="alert"
              className="flex items-center justify-between px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-900 dark:text-rose-200"
            >
              <span>{sessionError}</span>
              <button type="button" onClick={() => setSessionError('')} className="text-xs font-semibold underline">
                Dismiss
              </button>
            </div>
          )}

          {sessionNotice && (
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl surface-emerald text-sm font-medium text-[#0B6247] dark:text-[#96F3D8]">
              <span>{sessionNotice}</span>
              <button type="button" onClick={() => setSessionNotice('')} className="text-xs font-bold underline">
                Dismiss
              </button>
            </div>
          )}

          {/* Focus Room Active Sanctuary / Light Blue + Cyan Launcher */}
          <div
            ref={roomRef}
            className={`rounded-3xl overflow-hidden transition-colors ${
              isRoomOpen
                ? 'surface-focus-navy p-6 sm:p-10'
                : 'surface-blue text-[#101B3D] dark:text-white p-6'
            }`}
          >
            {!isRoomOpen ? (
              <div className="grid lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-5">
                  {!sanctuaryImgFailed ? (
                    <img
                      src={SANCTUARY_IMG}
                      alt="Deep royal navy cosmos desk sanctuary with cyan lamp glow"
                      referrerPolicy="no-referrer"
                      onError={() => setSanctuaryImgFailed(true)}
                      className="w-full h-56 object-cover rounded-2xl border-2 border-[#36C5F0]/45 shadow-md"
                    />
                  ) : (
                    <div className="w-full h-56 rounded-2xl bg-[#101B3D] flex items-center justify-center text-[#36C5F0] text-sm font-bold">
                      Calm Study Sanctuary
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#2B4075] dark:text-[#B9D1FA] mb-1">
                        Current study task
                      </label>
                      <input
                        type="text"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#2B4075] dark:text-[#B9D1FA] mb-1">
                        Subject
                      </label>
                      <select
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white"
                      >
                        {subjects.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                        <option value="General">General</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5 p-1 surface-input rounded-xl">
                      <button
                        type="button"
                        onClick={() => applyPreset(25, 5)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          focusMins === 25
                            ? 'bg-[#4263EB] text-white'
                            : 'text-[#3C4B72] dark:text-[#A8B4D4] hover:text-[#101B3D] dark:hover:text-white'
                        }`}
                      >
                        25 / 5 min
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset(50, 10)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          focusMins === 50
                            ? 'bg-[#4263EB] text-white'
                            : 'text-[#3C4B72] dark:text-[#A8B4D4] hover:text-[#101B3D] dark:hover:text-white'
                        }`}
                      >
                        50 / 10 min
                      </button>
                    </div>
                    <span className="text-sm font-bold text-[#101B3D] dark:text-white tabular-nums">
                      {focusMins}m focus · {breakMins}m break
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => startSession(true)}
                      className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#36C5F0] hover:bg-[#22B3DF] text-[#101B3D] text-sm font-bold inline-flex items-center gap-2 shadow-sm active:scale-[0.98]"
                    >
                      <Maximize2 className="w-4 h-4" />
                      Enter Focus Room
                    </button>
                    <button
                      type="button"
                      onClick={() => startSession(false)}
                      className="min-h-[48px] px-5 py-2.5 rounded-xl surface-lavender hover:opacity-90 text-[#4E2BC4] dark:text-[#D5C7FF] text-sm font-bold inline-flex items-center gap-2"
                    >
                      <Play className="w-4 h-4" />
                      Start here without fullscreen
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* INSIDE CALM DEEP ROYAL NAVY SANCTUARY */
              <div className="max-w-2xl mx-auto space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <PipIllustration size="sm" animate={false} />
                    <div>
                      <p className="text-xs font-bold text-[#36C5F0]">{subject}</p>
                      <h3 className="text-lg font-bold text-white">{taskTitle}</h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isFullscreen && (
                      <button
                        type="button"
                        onClick={() => document.exitFullscreen().catch(() => {})}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-white/20 text-white/90 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        Exit fullscreen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={exitFocusSession}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
                    >
                      Exit focus session
                    </button>
                  </div>
                </div>

                {/* Circular Visual Timer Display */}
                <div className="text-center py-8 space-y-6 bg-[#091026]/85 border border-[#36C5F0]/25 rounded-3xl px-6">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#36C5F0]">
                    {phase === 'break'
                      ? 'Recharge break'
                      : phase === 'paused'
                      ? 'Paused gently'
                      : 'Deep focus in progress'}
                  </p>

                  <div className="relative inline-flex items-center justify-center w-52 h-52 mx-auto">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 184 184" aria-hidden="true">
                      <circle cx="92" cy="92" r="82" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="9" />
                      <circle
                        cx="92"
                        cy="92"
                        r="82"
                        fill="none"
                        stroke={phase === 'break' ? '#FFAA55' : '#36C5F0'}
                        strokeWidth="9"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringCircumference * (1 - timerProgressFraction)}
                        className="transition-all duration-700"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-5xl font-extrabold tracking-tight font-mono tabular-nums text-white">
                        {minsDisplay}:{secsDisplay}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {phase === 'focus' ? (
                      <button
                        type="button"
                        onClick={pauseSession}
                        className="min-h-[44px] px-5 py-2 rounded-xl bg-white text-[#101B3D] text-sm font-bold inline-flex items-center gap-2"
                      >
                        <Pause className="w-4 h-4" />
                        Pause
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={resumeSession}
                        className="min-h-[44px] px-5 py-2 rounded-xl bg-[#8157F5] hover:opacity-95 text-white text-sm font-bold inline-flex items-center gap-2"
                      >
                        <Play className="w-4 h-4" />
                        Resume
                      </button>
                    )}

                    {phase !== 'break' && (
                      <button
                        type="button"
                        onClick={startBreak}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-[#FFAA55]/50 bg-[#FFAA55]/15 text-[#FFE0BD] hover:bg-[#FFAA55]/25 text-sm font-bold inline-flex items-center gap-2"
                      >
                        <Coffee className="w-4 h-4 text-[#FFAA55]" />
                        Take a break
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCompleteSession}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E73] text-[#101B3D] text-sm font-bold inline-flex items-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Finish
                    </button>
                  </div>
                </div>

                {/* Demo button + Return Reminder */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/15">
                  <p className="text-xs text-[#C6D2F0] max-w-md">
                    {welcomeBackEnabled && remindersEnabled
                      ? 'Optional welcome-back reminder is active if you switch tabs and come back.'
                      : 'Welcome-back reminders are paused in your preferences.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => triggerReturnReminder(true)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#FFAA55]/60 bg-[#FFAA55]/20 hover:bg-[#FFAA55]/30 text-[#FFE0BD] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Demo: simulate a distraction
                  </button>
                </div>

                {/* Friendly Return Reminder — Warm Orange Card */}
                {showReturnReminder && (
                  <div className="surface-orange text-[#101B3D] dark:text-white rounded-3xl p-5 space-y-4">
                    <div className="flex items-start gap-3">
                      <PipIllustration size="sm" />
                      <div className="space-y-1">
                        {isSimulatedReminder && (
                          <p className="text-[11px] font-bold text-[#9A4E0B] dark:text-[#FFAA55]">
                            Simulation · Welcome-back reminder preview
                          </p>
                        )}
                        <h4 className="text-base font-bold text-[#101B3D] dark:text-white">
                          “Welcome back! Ready to return to your next step?”
                        </h4>
                        {categories.length > 0 && (
                          <p className="text-xs text-[#703C08] dark:text-[#FFD6AA]">
                            Focus preference reminder ({categories.slice(0, 2).join(', ')}) — no pressure, just one tiny step back in.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleReturnToTask}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4263EB] text-white text-xs font-bold"
                      >
                        Return to my task
                      </button>
                      <button
                        type="button"
                        onClick={takeFiveMinuteBreakFromReminder}
                        className="min-h-[42px] px-4 py-2 rounded-xl surface-input text-[#101B3D] dark:text-white text-xs font-bold"
                      >
                        Take a 5-minute break
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReturnReminder(false)}
                        className="min-h-[42px] px-4 py-2 rounded-xl text-[#703C08] dark:text-[#FFD6AA] text-xs font-semibold hover:underline"
                      >
                        Not now
                      </button>
                    </div>
                  </div>
                )}

                {/* One-Minute Comeback Step — Light Lavender Card */}
                {(loadingComeback || comebackChallenge) && (
                  <div className="surface-lavender text-[#101B3D] dark:text-white rounded-3xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#8157F5]" />
                        1-minute comeback step
                      </h4>
                      {comebackChallenge?.fromNotes && (
                        <span className="text-xs font-semibold text-[#5D33D1] dark:text-[#C5B3FF]">
                          From your current study notes
                        </span>
                      )}
                    </div>

                    {loadingComeback ? (
                      <p className="text-xs text-[#413970] dark:text-[#C8C2EC]">
                        Preparing a gentle 1-minute restart prompt...
                      </p>
                    ) : (
                      comebackChallenge && (
                        <>
                          <p className="text-sm font-semibold text-[#101B3D] dark:text-white">
                            {comebackChallenge.question}
                          </p>
                          <p className="text-xs text-[#413970] dark:text-[#C8C2EC]">Hint: {comebackChallenge.hint}</p>
                          <input
                            type="text"
                            value={comebackInput}
                            onChange={(e) => setComebackInput(e.target.value)}
                            placeholder="Type your quick answer or takeaway..."
                            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
                          />
                          {showComebackAnswer && (
                            <p className="text-xs text-[#0B6247] dark:text-[#96F3D8] surface-emerald rounded-xl p-2.5 font-medium">
                              {comebackChallenge.answer}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setShowComebackAnswer((v) => !v)}
                              className="text-xs font-bold text-[#5D33D1] dark:text-[#C5B3FF] underline"
                            >
                              {showComebackAnswer ? 'Hide answer' : 'Peek answer'}
                            </button>
                            <button
                              type="button"
                              onClick={completeComeback}
                              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E73] text-[#101B3D] text-xs font-bold"
                            >
                              Complete comeback &amp; resume
                            </button>
                          </div>
                        </>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      <FlightPathVisual progress={progress} />

      {focusSessions.length > 0 && (
        <div className="surface-tinted rounded-3xl p-6 space-y-3">
          <h3 className="text-base font-bold text-[#101B3D] dark:text-white">Recent Focus Room sessions</h3>
          <div className="space-y-2">
            {focusSessions.slice(0, 6).map((fs) => (
              <div
                key={fs.id}
                className="p-3.5 rounded-2xl surface-input flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div>
                  <span className="font-bold text-[#101B3D] dark:text-white">{fs.taskTitle}</span>
                  <span className="text-xs font-semibold text-[#4263EB] dark:text-[#36C5F0] ml-2">· {fs.subject}</span>
                </div>
                <div className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] tabular-nums flex items-center gap-3">
                  <span className="font-semibold">{fs.actualMinutes} / {fs.plannedMinutes} min</span>
                  {fs.comebackCompleted && (
                    <span className="text-[#0B6B4D] dark:text-[#16B887] font-bold">Comeback completed</span>
                  )}
                  <span className="capitalize font-semibold text-[#5D33D1] dark:text-[#C5B3FF]">
                    {fs.status.replace('_', ' ')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
