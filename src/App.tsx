import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Award,
  BarChart3,
  BookOpenCheck,
  Calendar,
  Camera,
  CheckCircle2,
  Compass,
  FileText,
  Flame,
  Focus,
  HelpCircle,
  Home,
  Kanban,
  Layers,
  LogOut,
  MessageCircle,
  Moon,
  Play,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
} from 'lucide-react';
import { auth, ensureFirestoreOnline, signInWithGoogle, signOutUser, testConnection } from './lib/firebase';
import {
  batchRescheduleTimetableTasks,
  createDailyChallenges,
  createDefaultProfile,
  createFocusSession,
  createKaizenEntry,
  createKanbanCard,
  createOrSaveUserProfile,
  createStudentFeedback,
  createStudyResult,
  createTimetableTask,
  deleteKanbanCard,
  deleteStudyResult,
  deleteTimetableTask,
  getFiveSState,
  getKaizenState,
  getUserProfile,
  listDailyChallenges,
  listFocusSessions,
  listKaizenEntries,
  listKanbanCards,
  listLearningSessions,
  listStudentFeedback,
  listStudyResults,
  listTimetableTasks,
  replaceTimetableTasks,
  saveFiveSState,
  saveFocusSettings,
  saveKaizenState,
  saveLearningSession,
  saveStudyProgress,
  toggleDailyChallengeComplete,
  updateFocusSession,
  updateKanbanCard,
  updateStudyResult,
  updateTimetableTask,
} from './lib/firestoreStore';
import { computeGenuineAnalytics, getDueFlashcardsSummary } from './lib/gamification';
import { generateSuggestedTimetable } from './lib/timetableGenerator';
import type {
  DailyChallengeRecord,
  FiveSState,
  FocusSessionRecord,
  FocusSettings,
  KaizenEntry,
  KaizenState,
  KanbanCard,
  LearningSession,
  SharedLearningMaterial,
  StudentFeedbackRecord,
  StudyProgress,
  StudyResult,
  SupportedLanguage,
  ThemeMode,
  TimetableTask,
  UserProfile,
} from './types/studySpark';
import { AppErrorBoundary, DailyGoalRing, DashboardSkeleton, PipIllustration } from './components/PipBrand';
import { StudentSetupPanel } from './components/StudentSetupPanel';
import { TimetableView } from './components/TimetableView';
import { LearnWithPipView } from './components/LearnWithPipView';
import { StudyToolsView, type StudyToolsTab } from './components/StudyToolsView';
import { StudyMethodsView } from './components/StudyMethodsView';
import { FocusRoomView } from './components/FocusRoomView';
import { ProgressAnalyticsView } from './components/ProgressAnalyticsView';
import { AskPipDrawer } from './components/AskPipDrawer';
import heroConstellationImg from './assets/images/hero_study_constellation_1796836518475.jpg';

type MainView = 'home' | 'planner' | 'progress' | 'ai' | 'focus';

const LANGUAGES: SupportedLanguage[] = ['English', 'Telugu', 'Hindi'];
const HERO_CONSTELLATION_URL = heroConstellationImg;

function StudySparkShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('studySparkTheme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(() => {
    try {
      const saved = localStorage.getItem('studySparkLang');
      if (saved === 'Telugu' || saved === 'Hindi' || saved === 'English') return saved;
      return 'English';
    } catch {
      return 'English';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('studySparkTheme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const handleLanguageChange = (lang: SupportedLanguage) => {
    setPreferredLanguage(lang);
    try {
      localStorage.setItem('studySparkLang', lang);
    } catch {
      // ignore
    }
  };

  const [view, setView] = useState<MainView>('home');
  const [plannerTab, setPlannerTab] = useState<'timetable' | 'kanban'>('timetable');
  const [aiTab, setAiTab] = useState<'tutor' | 'tools'>('tutor');
  const [activeStudyTool, setActiveStudyTool] = useState<StudyToolsTab>('quiz');
  const [editingSetup, setEditingSetup] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);
  const [askPipOpen, setAskPipOpen] = useState(false);

  const [sharedMaterial, setSharedMaterial] = useState<SharedLearningMaterial>({
    subject: 'General',
    topic: '',
    notes: '',
  });

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isNewProfile, setIsNewProfile] = useState(false);
  const [timetableTasks, setTimetableTasks] = useState<TimetableTask[]>([]);
  const [studyResults, setStudyResults] = useState<StudyResult[]>([]);
  const [kaizen, setKaizen] = useState<KaizenState>({
    uid: '',
    todayGoal: '',
    bigTask: '',
    firstTinyStep: '',
    whatWorked: '',
    nextSmallChange: '',
    reflectionsCount: 0,
  });
  const [kaizenEntries, setKaizenEntries] = useState<KaizenEntry[]>([]);
  const [fiveS, setFiveS] = useState<FiveSState>({
    uid: '',
    seiri: false,
    seiton: false,
    seiso: false,
    seiketsu: false,
    shitsuke: false,
    notes: '',
    completedCycles: 0,
  });
  const [kanbanCards, setKanbanCards] = useState<KanbanCard[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSessionRecord[]>([]);
  const [learningSessions, setLearningSessions] = useState<LearningSession[]>([]);
  const [dailyChallenges, setDailyChallenges] = useState<DailyChallengeRecord[]>([]);
  const [studentFeedback, setStudentFeedback] = useState<StudentFeedbackRecord[]>([]);
  const [preselectedFocusTask, setPreselectedFocusTask] = useState<TimetableTask | null>(null);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    void loadAllUserData(user);
  }, [authReady, user?.uid]);

  const loadAllUserData = async (currentUser: User) => {
    setLoadingData(true);
    setDataError('');
    try {
      await ensureFirestoreOnline();
      let existing: UserProfile | null = null;
      try {
        existing = await getUserProfile(currentUser.uid);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('offline') || msg.includes('unavailable')) {
          await ensureFirestoreOnline();
          await new Promise((r) => setTimeout(r, 900));
          existing = await getUserProfile(currentUser.uid);
        } else {
          throw firstErr;
        }
      }
      if (!existing) {
        const fresh = createDefaultProfile(
          currentUser.uid,
          currentUser.displayName || 'Student',
          currentUser.photoURL || ''
        );
        await createOrSaveUserProfile(fresh, true);
        const persisted = (await getUserProfile(currentUser.uid)) || fresh;
        setProfile(persisted);
        setIsNewProfile(false);
        setEditingSetup(true);
        setSharedMaterial({
          subject: persisted.subjects[0] || 'General',
          topic: '',
          notes: '',
        });
        setKaizen({
          uid: currentUser.uid,
          todayGoal: '',
          bigTask: '',
          firstTinyStep: '',
          whatWorked: '',
          nextSmallChange: '',
          reflectionsCount: 0,
        });
        setFiveS({
          uid: currentUser.uid,
          seiri: false,
          seiton: false,
          seiso: false,
          seiketsu: false,
          shitsuke: false,
          notes: '',
          completedCycles: 0,
        });
        setLoadingData(false);
        return;
      }

      setProfile(existing);
      setIsNewProfile(false);
      setEditingSetup(!existing.setupCompleted);
      setSharedMaterial((prev) => ({
        ...prev,
        subject: prev.subject === 'General' && existing?.subjects[0] ? existing.subjects[0] : prev.subject,
      }));

      const [tt, results, kz, kzEntries, fsState, kb, fSessions, lSessions, dChallenges, fbList] =
        await Promise.all([
          listTimetableTasks(currentUser.uid),
          listStudyResults(currentUser.uid),
          getKaizenState(currentUser.uid),
          listKaizenEntries(currentUser.uid),
          getFiveSState(currentUser.uid),
          listKanbanCards(currentUser.uid),
          listFocusSessions(currentUser.uid),
          listLearningSessions(currentUser.uid),
          listDailyChallenges(currentUser.uid),
          listStudentFeedback(currentUser.uid),
        ]);

      setTimetableTasks(tt);
      setStudyResults(results);
      setKaizen(kz);
      setKaizenEntries(kzEntries);
      setFiveS(fsState);
      setKanbanCards(kb);
      setFocusSessions(fSessions);
      setLearningSessions(lSessions);
      setDailyChallenges(dChallenges);
      setStudentFeedback(fbList);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('offline')) {
        setDataError('Could not connect to Cloud Firestore because the browser appears offline. Check your connection and retry.');
      } else {
        setDataError('Could not load your Study Spark data. Please retry.');
      }
    } finally {
      setLoadingData(false);
    }
  };

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setProfile(null);
    setTimetableTasks([]);
    setStudyResults([]);
    setKanbanCards([]);
    setFocusSessions([]);
    setLearningSessions([]);
    setDailyChallenges([]);
    setStudentFeedback([]);
    setSharedMaterial({ subject: 'General', topic: '', notes: '' });
    setEditingSetup(false);
    setView('home');
  };

  const openToolDirectly = (tab: StudyToolsTab) => {
    setEditingSetup(false);
    setActiveStudyTool(tab);
    setAiTab('tools');
    setView('ai');
  };

  const openTutorDirectly = () => {
    setEditingSetup(false);
    setAiTab('tutor');
    setView('ai');
  };

  const awardMilestoneProgress = async () => {
    if (!user || !profile) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const prev = profile.progress;
    const nextProgress: StudyProgress = {
      ...prev,
      waypointsUnlocked: Math.min(6, prev.waypointsUnlocked + 1),
      streakDays: prev.lastStudyDate === todayStr ? Math.max(1, prev.streakDays) : prev.streakDays + 1,
      lastStudyDate: todayStr,
    };
    await saveStudyProgress(user.uid, nextProgress);
    setProfile((curr) => (curr ? { ...curr, progress: nextProgress } : curr));
  };

  const handleSaveSetupAndGenerate = async (nextProfile: UserProfile) => {
    if (!user) return;
    setSavingSetup(true);
    setDataError('');
    try {
      await createOrSaveUserProfile(nextProfile, isNewProfile);
      setProfile(nextProfile);
      setIsNewProfile(false);
      const generated = generateSuggestedTimetable(nextProfile);
      const savedTasks = await replaceTimetableTasks(
        user.uid,
        timetableTasks.map((t) => t.id),
        generated
      );
      setTimetableTasks(savedTasks);
      setEditingSetup(false);
      setPlannerTab('timetable');
      setView('planner');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not save setup and generate timetable.');
    } finally {
      setSavingSetup(false);
    }
  };

  const handleRegenerateTimetable = async () => {
    if (!user || !profile) return;
    setSavingSetup(true);
    setDataError('');
    try {
      const generated = generateSuggestedTimetable(profile);
      const saved = await replaceTimetableTasks(
        user.uid,
        timetableTasks.map((t) => t.id),
        generated
      );
      setTimetableTasks(saved);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not regenerate timetable.');
    } finally {
      setSavingSetup(false);
    }
  };

  const studentLevelLabel = useMemo(() => {
    if (!profile) return 'High School / Intermediate';
    if (profile.educationTrack === 'intermediate') {
      const yr = profile.intermediateYear === 'second_year' ? '2nd Year' : '1st Year';
      return `Intermediate ${yr} ${profile.intermediateStream}`.trim();
    }
    return profile.customCourseOrExam || profile.customEducationType || 'Student';
  }, [profile]);

  const analytics = useMemo(
    () =>
      computeGenuineAnalytics({
        profile,
        progress: profile?.progress || {
          totalFocusMinutes: 0,
          completedSessions: 0,
          comebacksCompleted: 0,
          waypointsUnlocked: 0,
          streakDays: 0,
          lastStudyDate: '',
        },
        studyResults,
        focusSessions,
        timetableTasks,
        kanbanCards,
        dailyChallenges,
        kaizenReflectionsCount: kaizen.reflectionsCount,
      }),
    [profile, studyResults, focusSessions, timetableTasks, kanbanCards, dailyChallenges, kaizen.reflectionsCount]
  );

  const dueSummary = useMemo(() => getDueFlashcardsSummary(studyResults), [studyResults]);

  const weakTopicsHint = useMemo(() => {
    const topics = new Set<string>();
    analytics.missedTopicsForAnalysis.forEach((m) => {
      m.missedTopics.forEach((t) => topics.add(t));
    });
    return Array.from(topics).slice(0, 6);
  }, [analytics.missedTopicsForAnalysis]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F1F3FA] dark:bg-[#0B1228] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4263EB] to-[#8157F5] text-white flex items-center justify-center shadow-lg">
            <Sparkles className="w-6 h-6 text-[#36C5F0]" />
          </div>
          <p className="text-sm font-semibold text-[#314270] dark:text-[#9DB2E6]">Opening Study Spark...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F1F3FA] dark:bg-[#0B1228] text-[#101B3D] dark:text-white flex flex-col justify-between safe-top safe-bottom transition-colors">
        <header className="max-w-7xl w-full mx-auto px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#4263EB] to-[#8157F5] text-white flex items-center justify-center shadow-md">
              <Sparkles className="w-5 h-5 text-[#36C5F0]" />
            </div>
            <span className="font-display text-xl font-extrabold tracking-tight text-[#101B3D] dark:text-white">
              Study Spark
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle color theme"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-2xl surface-lavender text-[#101B3D] dark:text-white hover:scale-[1.03] transition-transform"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#FFAA55]" /> : <Moon className="w-4 h-4 text-[#4263EB]" />}
            </button>
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="min-h-[42px] px-5 py-2 rounded-2xl bg-gradient-to-r from-[#4263EB] to-[#8157F5] hover:opacity-95 text-white text-sm font-bold whitespace-nowrap shrink-0 shadow-md transition-all active:scale-[0.98]"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-6 py-6 sm:py-10 space-y-8">
          {/* Vibrant Deep Royal Navy Hero Banner */}
          <section className="surface-hero-navy rounded-[28px] p-7 sm:p-10 grid lg:grid-cols-12 gap-8 items-center overflow-hidden relative">
            <div className="lg:col-span-7 space-y-5 relative z-10">
              <p className="text-sm font-bold text-[#36C5F0] tracking-wide">
                Learn Smarter. Improve Faster. Achieve More.
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08] text-balance">
                AI study tutor, smart exam prep, and deep focus in one vivid workspace.
              </h1>
              <p className="text-base text-[#E2F1FF]/90 leading-relaxed max-w-xl">
                Built for Intermediate and custom-track learners. Snap any textbook doubt, learn with Pip in English, Telugu, or Hindi, run timed mock exams, adapt your timetable, and keep momentum alive.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="min-h-[50px] px-6 py-3 rounded-2xl bg-[#36C5F0] hover:bg-[#52D0F5] text-[#101B3D] text-sm font-extrabold inline-flex items-center gap-2 shadow-lg transition-all active:scale-[0.98]"
                >
                  <Sparkles className="w-4 h-4" />
                  {signingIn ? 'Connecting your account...' : 'Continue with Google'}
                </button>
                <span className="text-xs font-medium text-[#CBD8FF]">
                  Private Cloud Firestore sync across devices.
                </span>
              </div>
              {authError && (
                <p
                  role="alert"
                  className="text-xs text-rose-100 bg-rose-900/60 border border-rose-400/50 rounded-2xl p-3"
                >
                  {authError}
                </p>
              )}
            </div>

            {/* Right: Light Lavender Showcase + Hero Illustration */}
            <div className="lg:col-span-5 space-y-4 relative z-10">
              {!heroImgFailed && (
                <img
                  src={HERO_CONSTELLATION_URL}
                  alt="Vibrant geometric notebooks and AI study constellation"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-44 object-cover rounded-2xl border border-white/15 shadow-lg"
                />
              )}
              <div className="surface-lavender rounded-2xl p-5 text-[#101B3D] dark:text-white space-y-3">
                <div className="flex items-center gap-4">
                  <PipIllustration size="md" />
                  <div>
                    <p className="text-xs font-bold text-[#8157F5]">Meet Pip, your AI tutor</p>
                    <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Camera, Voice &amp; Notes</h2>
                  </div>
                </div>
                <div className="space-y-1.5 text-xs font-medium text-[#2A3968] dark:text-[#CBD8FF]">
                  <p className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#16B887] shrink-0" />
                    English, Telugu &amp; Hindi explanations + audio playback
                  </p>
                  <p className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#4263EB] shrink-0" />
                    Timed Mock Exams, rubric grading &amp; SM-2 flashcards
                  </p>
                  <p className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#8157F5] shrink-0" />
                    Auto-adjusting Timetable, Kanban, Kaizen &amp; Focus Room
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 4 Visually Distinct Pastel Platform Pillars */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: Camera,
                surface: 'surface-lavender',
                well: 'bg-[#8157F5] text-white',
                title: 'Multimodal AI Learning',
                desc: 'Snap textbook photos, speak doubts aloud, or paste notes for clear step-by-step answers and audio summaries.',
              },
              {
                icon: Target,
                surface: 'surface-pink',
                well: 'bg-[#E14A95] text-white',
                title: 'Exam & Memory System',
                desc: 'Run timed mock exams with rubric checklists, pinpoint weak concepts, and review cards due today.',
              },
              {
                icon: Calendar,
                surface: 'surface-blue',
                well: 'bg-[#4263EB] text-white',
                title: 'Adaptive Study Planner',
                desc: 'Balance Intermediate MPC/BiPC/CEC/MEC or custom tracks with one-click missed task rescheduling.',
              },
              {
                icon: Focus,
                surface: 'surface-emerald',
                well: 'bg-[#16B887] text-white',
                title: 'Calm Focus Sanctuary',
                desc: 'Focus Room timers with optional welcome-back comeback prompts, 5S desk resets, and Kanban workflows.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className={`${item.surface} rounded-[22px] p-5 space-y-3 transition-transform hover:-translate-y-0.5`}>
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-sm ${item.well}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-extrabold text-[#101B3D] dark:text-white">{item.title}</h3>
                  <p className="text-xs text-[#2E3F72] dark:text-[#CBD8FF] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </main>

        <footer className="max-w-7xl w-full mx-auto px-6 py-5 text-xs font-medium text-[#516292] dark:text-[#9DB2E6] border-t border-[#4263EB]/12">
          Study Spark · Learn Smarter. Improve Faster. Achieve More.
        </footer>
      </div>
    );
  }

  const nextPlannedTask = timetableTasks.find((t) => t.kind !== 'break' && t.status !== 'completed') || null;
  const upcomingTasks = timetableTasks
    .filter((t) => t.kind !== 'break' && t.status !== 'completed')
    .slice(0, 3);
  const lastLearningSession = learningSessions[0] || null;
  const maxWeekMins = Math.max(30, analytics.dailyGoalMinutes, ...analytics.weeklyMinutes.map((w) => w.minutes));

  return (
    <div className="min-h-screen bg-[#F1F3FA] dark:bg-[#0B1228] text-[#101B3D] dark:text-white safe-pb-nav transition-colors">
      {/* Top Bar Contract — Chromatic Deep Royal Navy / Glass */}
      <header className="sticky top-0 z-30 bg-[#101B3D] text-white border-b border-white/10 shadow-md safe-top">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setEditingSetup(false);
              setView('home');
            }}
            className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4263EB] to-[#8157F5] text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4 text-[#36C5F0]" />
            </span>
            <span>Study Spark</span>
          </button>

          <nav className="hidden md:flex items-center gap-2 text-sm font-semibold" aria-label="Primary">
            {(
              [
                { id: 'home', label: 'Home', activeColor: 'bg-[#4263EB] text-white' },
                { id: 'planner', label: 'Planner', activeColor: 'bg-[#16B887] text-[#101B3D]' },
                { id: 'progress', label: 'Progress', activeColor: 'bg-[#8157F5] text-white' },
                { id: 'ai', label: 'AI Learn', activeColor: 'bg-[#36C5F0] text-[#101B3D]' },
                { id: 'focus', label: 'Focus', activeColor: 'bg-[#FFAA55] text-[#101B3D]' },
              ] as const
            ).map((item) => {
              const isActive = view === item.id && !editingSetup;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEditingSetup(false);
                    setView(item.id);
                  }}
                  className={`whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl transition-all ${
                    isActive
                      ? `${item.activeColor} shadow-sm`
                      : 'text-[#CBD8FF] hover:text-white hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle color theme"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#FFAA55]" /> : <Moon className="w-4 h-4 text-[#36C5F0]" />}
            </button>
            <button
              type="button"
              onClick={() => setAskPipOpen(true)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#36C5F0] to-[#16B887] hover:opacity-95 text-[#101B3D] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition-all active:scale-[0.98]"
            >
              <MessageCircle className="w-4 h-4" />
              Ask Pip
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {dataError && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-900 dark:text-rose-200"
          >
            <span>{dataError}</span>
            <button
              type="button"
              onClick={() => loadAllUserData(user)}
              className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white text-xs font-semibold"
            >
              Retry loading
            </button>
          </div>
        )}

        {loadingData ? (
          <DashboardSkeleton />
        ) : !profile ? (
          <div className="surface-lavender rounded-3xl p-10 text-center space-y-4">
            <p className="text-sm font-medium text-[#101B3D] dark:text-white">
              We couldn’t load your Study Spark workspace yet.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => loadAllUserData(user)}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#4263EB] text-white text-sm font-semibold"
              >
                Retry connection
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/60 dark:bg-white/10 text-sm font-semibold text-[#101B3D] dark:text-white"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : editingSetup ? (
          <div key="setup" className="animate-page-enter">
            <StudentSetupPanel
              initialProfile={profile}
              onSaveAndGenerate={handleSaveSetupAndGenerate}
              onCancel={profile.setupCompleted ? () => setEditingSetup(false) : undefined}
              onSignOut={handleSignOut}
              saving={savingSetup}
            />
          </div>
        ) : (
          <div key={view} className="animate-page-enter space-y-6">
            {/* 1. HOME DASHBOARD — Visually Diverse Startup Layout */}
            {view === 'home' && (
              <div className="space-y-6">
                {/* Welcome Hero Banner (Deep Royal Navy + Electric Blue & Violet Gradient) */}
                <section className="surface-hero-navy rounded-[24px] p-6 sm:p-8 grid lg:grid-cols-12 gap-6 items-center relative overflow-hidden">
                  <div className="lg:col-span-7 space-y-4 relative z-10">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#CBD8FF]">
                      <span className="font-semibold text-[#36C5F0]">{studentLevelLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>Signed in as {user.displayName || user.email}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setEditingSetup(true)}
                        className="text-white hover:text-[#36C5F0] inline-flex items-center gap-1 underline font-medium"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        Settings &amp; Profile
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="text-[#CBD8FF] hover:text-white inline-flex items-center gap-1 underline"
                      >
                        <LogOut className="w-3 h-3" />
                        Sign out
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-[#36C5F0] tracking-wide">
                        Learn Smarter. Improve Faster. Achieve More.
                      </p>
                      <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight text-balance">
                        Welcome back, {profile.displayName.split(' ')[0] || 'Student'}.
                      </h1>
                    </div>

                    <p className="text-sm sm:text-base text-[#E2F1FF]/90 max-w-2xl leading-relaxed">
                      Ask Pip any doubt by text, voice, or camera photo, challenge yourself with timed mock exams, review due flashcards, or drop into Focus Room.
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={openTutorDirectly}
                        className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#36C5F0] hover:bg-[#52D0F5] text-[#101B3D] text-sm font-extrabold inline-flex items-center gap-2 shadow-md transition-all active:scale-[0.98]"
                      >
                        <Sparkles className="w-4 h-4" />
                        Start AI Learning
                      </button>
                      <button
                        type="button"
                        onClick={() => setView('focus')}
                        className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#16B887] hover:bg-[#19CC96] text-[#101B3D] text-sm font-extrabold inline-flex items-center gap-2 shadow-md transition-all active:scale-[0.98]"
                      >
                        <Focus className="w-4 h-4" />
                        Enter Focus Room
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSetup(true)}
                        className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 text-sm font-semibold text-white transition-colors"
                      >
                        Update subjects &amp; goals
                      </button>
                    </div>
                  </div>

                  {/* Embedded Study Progress Card (Light Blue #E2F1FF) */}
                  <div className="lg:col-span-5 surface-blue rounded-[20px] p-5 flex items-center gap-5 text-[#101B3D] dark:text-white relative z-10">
                    <DailyGoalRing
                      percent={analytics.dailyGoalPercent}
                      todayMinutes={analytics.todayMinutes}
                      goalMinutes={analytics.dailyGoalMinutes}
                      size={108}
                    />
                    <div className="space-y-2.5 flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#4263EB] dark:text-[#36C5F0]">
                        <Award className="w-4 h-4 shrink-0" />
                        <span>
                          Level {analytics.level} · {analytics.levelTitle}
                        </span>
                      </div>
                      <p className="text-base font-extrabold text-[#101B3D] dark:text-white tabular-nums">
                        {analytics.todayMinutes} / {analytics.dailyGoalMinutes} min today
                      </p>
                      <div className="h-2.5 rounded-full bg-[#101B3D]/10 dark:bg-white/15 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#4263EB] via-[#36C5F0] to-[#16B887] transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((analytics.xpInLevel / analytics.xpForNextLevel) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs tabular-nums pt-0.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FFAA55] text-[#101B3D] font-extrabold shadow-xs">
                          <Flame className="w-3.5 h-3.5" />
                          {analytics.streakDays}d streak
                        </span>
                        <span className="font-extrabold text-[#4263EB] dark:text-[#36C5F0]">{analytics.xp} XP</span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Continue Learning (Warm Orange Tint) + Pip AI Assistant (Light Lavender) */}
                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 surface-orange rounded-[22px] p-6 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#B45309] dark:text-[#FFAA55]">
                          Continue Learning
                        </span>
                        <span className="w-9 h-9 rounded-xl bg-[#FFAA55] text-[#101B3D] flex items-center justify-center shadow-xs">
                          <Flame className="w-4 h-4" />
                        </span>
                      </div>
                      {dueSummary.dueCardsCount > 0 ? (
                        <>
                          <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                            {dueSummary.dueCardsCount} flashcards ready for Smart Revision
                          </h2>
                          <p className="text-xs text-[#4A3219] dark:text-[#FED7AA] leading-relaxed">
                            Spaced repetition flagged cards from “{dueSummary.decksWithDueCards[0]?.result.title}” for review today.
                          </p>
                        </>
                      ) : lastLearningSession ? (
                        <>
                          <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                            Resume: {lastLearningSession.topic}
                          </h2>
                          <p className="text-xs text-[#4A3219] dark:text-[#FED7AA]">
                            {lastLearningSession.subject} · {lastLearningSession.messages.length} saved exchanges with Pip
                          </p>
                        </>
                      ) : nextPlannedTask ? (
                        <>
                          <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                            {nextPlannedTask.title}
                          </h2>
                          <p className="text-xs text-[#4A3219] dark:text-[#FED7AA] tabular-nums">
                            {nextPlannedTask.day} at {nextPlannedTask.startTime} · {nextPlannedTask.durationMinutes} min
                          </p>
                        </>
                      ) : (
                        <>
                          <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                            Pick any subject to spark your first study session
                          </h2>
                          <p className="text-xs text-[#4A3219] dark:text-[#FED7AA] leading-relaxed">
                            Start with Pip AI Tutor, upload notes or textbook photos, or generate practice quizzes.
                          </p>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {dueSummary.dueCardsCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => openToolDirectly('flashcards')}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#101B3D] dark:bg-[#FFAA55] text-white dark:text-[#101B3D] text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          Review due cards
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={openTutorDirectly}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#101B3D] dark:bg-[#FFAA55] text-white dark:text-[#101B3D] text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Open AI Learning
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openToolDirectly('challenges')}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/70 dark:bg-white/10 hover:bg-white text-xs font-bold text-[#101B3D] dark:text-white border border-[#FFAA55]/50 transition-colors"
                      >
                        Daily Challenges
                      </button>
                    </div>
                  </div>

                  {/* AI Assistant Showcase Card (Light Lavender #EDE8FF + Purple Accents) */}
                  <div className="lg:col-span-7 surface-lavender rounded-[22px] p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
                    <PipIllustration size="lg" />
                    <div className="flex-1 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#673DE6] dark:text-[#C4B5FD]">
                          Pip AI Study Assistant · Camera &amp; Voice Ready
                        </span>
                        <div className="flex items-center gap-1 bg-white/75 dark:bg-[#101B3D]/70 rounded-xl p-1 border border-[#8157F5]/25">
                          {LANGUAGES.map((lang) => (
                            <button
                              key={lang}
                              type="button"
                              onClick={() => handleLanguageChange(lang)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                preferredLanguage === lang
                                  ? 'bg-[#8157F5] text-white shadow-xs'
                                  : 'text-[#314270] dark:text-[#CBD8FF] hover:text-[#101B3D] dark:hover:text-white'
                              }`}
                            >
                              {lang}
                            </button>
                          ))}
                        </div>
                      </div>

                      <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white leading-snug">
                        “What are you learning today? Type it, show me a textbook photo, or tell me in {preferredLanguage}.”
                      </h2>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={openTutorDirectly}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8157F5] hover:bg-[#6E42EB] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Ask or Snap Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setAskPipOpen(true)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3552CC] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Quick Chat Drawer
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Access · 3 Distinctly Colored Learning Tool Cards */}
                <section className="space-y-4" aria-labelledby="home-study-tools-heading">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 id="home-study-tools-heading" className="text-xl sm:text-2xl font-extrabold text-[#101B3D] dark:text-white tracking-tight">
                        AI Study Tools Studio
                      </h2>
                      <p className="text-xs sm:text-sm text-[#425284] dark:text-[#9DB2E6]">
                        Jump directly into Quizzes, Timed Mock Exams, Spaced Repetition Flashcards, or Summaries.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openToolDirectly('results')}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#101B3D] dark:bg-[#4263EB] hover:opacity-92 text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-xs transition-opacity"
                    >
                      <BookOpenCheck className="w-4 h-4 text-[#36C5F0]" />
                      Saved Results ({studyResults.length})
                    </button>
                  </div>

                  <div className="grid md:grid-cols-3 gap-5">
                    {/* Soft Pink Quiz Card */}
                    <div className="surface-pink rounded-[22px] p-5 sm:p-6 flex flex-col justify-between gap-4 transition-transform hover:-translate-y-0.5">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#9D2663] dark:text-[#F5A1CB]">Practice &amp; Mock Tests</span>
                          <div className="w-10 h-10 rounded-2xl bg-[#E14A95] text-white flex items-center justify-center shadow-xs">
                            <HelpCircle className="w-5 h-5" />
                          </div>
                        </div>
                        <h3 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Quiz &amp; Exam Maker</h3>
                        <p className="text-xs text-[#4F2640] dark:text-[#F8D0E4] leading-relaxed">
                          MCQ, short-answer, or long-answer rubric questions in {preferredLanguage}—plus timed Mock Exam countdown mode.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openToolDirectly('quiz')}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C22D7B] hover:bg-[#A92369] text-white text-xs font-bold self-start shadow-xs transition-colors"
                      >
                        Open Quiz &amp; Exam
                      </button>
                    </div>

                    {/* Light Blue Flashcards Card */}
                    <div className="surface-blue rounded-[22px] p-5 sm:p-6 flex flex-col justify-between gap-4 transition-transform hover:-translate-y-0.5">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#2B48B8] dark:text-[#36C5F0]">Spaced repetition</span>
                          <div className="w-10 h-10 rounded-2xl bg-[#4263EB] text-white flex items-center justify-center shadow-xs">
                            <Layers className="w-5 h-5" />
                          </div>
                        </div>
                        <h3 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Flashcards &amp; Revision</h3>
                        <p className="text-xs text-[#22366E] dark:text-[#CBD8FF] leading-relaxed">
                          Generate flip cards with automatic review intervals ({dueSummary.dueCardsCount} due today · {analytics.masteredCardsCount} mastered).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openToolDirectly('flashcards')}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3352D4] text-white text-xs font-bold self-start shadow-xs transition-colors"
                      >
                        Open Flashcards
                      </button>
                    </div>

                    {/* Emerald Mint Summary Maker Card */}
                    <div className="surface-emerald rounded-[22px] p-5 sm:p-6 flex flex-col justify-between gap-4 transition-transform hover:-translate-y-0.5">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#0E7C5C] dark:text-[#65D6B0]">Fast revision &amp; audio</span>
                          <div className="w-10 h-10 rounded-2xl bg-[#16B887] text-white flex items-center justify-center shadow-xs">
                            <FileText className="w-5 h-5" />
                          </div>
                        </div>
                        <h3 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Summary Maker</h3>
                        <p className="text-xs text-[#154A3A] dark:text-[#B7F2DF] leading-relaxed">
                          Create exam-focused notes, bullet points, or glossaries from any topic or photo—and listen aloud.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openToolDirectly('summary')}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E74] text-white text-xs font-bold self-start shadow-xs transition-colors"
                      >
                        Open Summary Maker
                      </button>
                    </div>
                  </div>
                </section>

                {/* Today's Goal & Upcoming Schedule (Tinted Lavender-Blue) + Weekly Progress Statistics (Light Blue) */}
                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 surface-tinted rounded-[22px] p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                          Today’s Goal &amp; Upcoming Schedule
                        </h3>
                        <p className="text-xs text-[#425284] dark:text-[#9DB2E6]">
                          Kaizen tiny step + next planned blocks from your Smart Timetable
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setView('planner')}
                        className="text-xs font-bold text-[#4263EB] dark:text-[#36C5F0] hover:underline"
                      >
                        Open Planner →
                      </button>
                    </div>

                    <div className="p-4 rounded-2xl surface-lavender flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <span className="text-[11px] font-extrabold text-[#673DE6] dark:text-[#C4B5FD]">
                          Kaizen Tiny Step
                        </span>
                        <p className="text-sm font-bold text-[#101B3D] dark:text-white">
                          {kaizen.firstTinyStep || kaizen.todayGoal || 'Set one 5-minute improvement step in Progress -> Kaizen'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setView('progress')}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#8157F5] hover:bg-[#6E42EB] text-white text-xs font-bold shadow-xs"
                      >
                        Update Kaizen
                      </button>
                    </div>

                    {upcomingTasks.length === 0 ? (
                      <p className="text-xs text-[#425284] dark:text-[#9DB2E6]">
                        All scheduled blocks are done, or open Planner to customize your weekly timetable.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {upcomingTasks.map((tt, idx) => (
                          <div
                            key={tt.id}
                            className={`p-3.5 rounded-2xl flex items-center justify-between gap-3 border ${
                              idx % 2 === 0
                                ? 'bg-[#E2F1FF]/70 dark:bg-[#122347] border-[#4263EB]/18'
                                : 'bg-[#EDE8FF]/70 dark:bg-[#1D1742] border-[#8157F5]/18'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#101B3D] dark:text-white truncate">
                                {tt.title}
                              </p>
                              <p className="text-xs text-[#314270] dark:text-[#CBD8FF] tabular-nums">
                                {tt.day} · {tt.startTime} · {tt.durationMinutes} min · {tt.subject}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setPreselectedFocusTask(tt);
                                setView('focus');
                              }}
                              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#16B887] hover:bg-[#129E74] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 shadow-xs transition-colors"
                            >
                              <Play className="w-3 h-3" />
                              Focus
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Weekly Progress Summary (Light Blue #E2F1FF) */}
                  <div className="lg:col-span-5 surface-blue rounded-[22px] p-6 flex flex-col justify-between gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Study Statistics</h3>
                        <p className="text-xs text-[#22366E] dark:text-[#CBD8FF] tabular-nums">
                          {analytics.completedTasksCount} tasks · {analytics.completedQuizzesCount} quizzes · {analytics.totalStudyMinutes}m total
                        </p>
                      </div>
                      <span className="w-10 h-10 rounded-2xl bg-[#4263EB] text-white flex items-center justify-center shadow-xs">
                        <BarChart3 className="w-5 h-5" />
                      </span>
                    </div>

                    <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
                      {analytics.weeklyMinutes.map((day, idx) => {
                        const heightPct = Math.max(10, Math.round((day.minutes / maxWeekMins) * 100));
                        const isToday = idx === analytics.weeklyMinutes.length - 1;
                        return (
                          <div key={day.isoDate} className="flex flex-col items-center gap-1.5 h-full justify-end">
                            <span className="text-[10px] font-bold text-[#22366E] dark:text-[#CBD8FF] tabular-nums">
                              {day.minutes > 0 ? `${day.minutes}m` : ''}
                            </span>
                            <div
                              className={`w-full rounded-t-xl transition-all ${
                                day.minutes === 0
                                  ? 'bg-[#4263EB]/15 dark:bg-white/12'
                                  : isToday
                                  ? 'bg-gradient-to-t from-[#16B887] to-[#36C5F0]'
                                  : 'bg-gradient-to-t from-[#4263EB] to-[#8157F5]'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                            <span
                              className={`text-[11px] font-bold ${
                                isToday ? 'text-[#0E7C5C] dark:text-[#36C5F0]' : 'text-[#314270] dark:text-[#9DB2E6]'
                              }`}
                            >
                              {day.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setView('progress')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#101B3D] dark:bg-[#36C5F0] text-white dark:text-[#101B3D] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:opacity-92 transition-opacity"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#16B887] dark:text-[#101B3D]" />
                      View Weakness Detector &amp; Analytics
                    </button>
                  </div>
                </div>

                {/* Data & Privacy clarity */}
                <p className="text-xs text-[#425284] dark:text-[#9DB2E6] px-1">
                  Data &amp; privacy: Your timetable, Study Tools results, feedback logs, study methods, and focus sessions are stored privately under your Google account in Cloud Firestore. Only material you explicitly submit is sent to AI.
                </p>
              </div>
            )}

            {/* 2. PLANNER (Timetable + Kanban Board + Profile Setup) */}
            {view === 'planner' && (
              <div className="space-y-6">
                <div className="surface-hero-navy rounded-[22px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-[#36C5F0]">
                      Organize your week &amp; daily tasks
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-0.5">
                      Smart Study Planner
                    </h1>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1 p-1 bg-white/10 border border-white/15 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setPlannerTab('timetable')}
                        className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          plannerTab === 'timetable'
                            ? 'bg-[#36C5F0] text-[#101B3D] shadow-xs'
                            : 'text-[#E2F1FF] hover:text-white'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        Timetable
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlannerTab('kanban')}
                        className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          plannerTab === 'kanban'
                            ? 'bg-[#16B887] text-[#101B3D] shadow-xs'
                            : 'text-[#E2F1FF] hover:text-white'
                        }`}
                      >
                        <Kanban className="w-3.5 h-3.5" />
                        Kanban Board ({kanbanCards.length})
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingSetup(true)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFAA55]" />
                      Study profile
                    </button>
                  </div>
                </div>

                {plannerTab === 'timetable' ? (
                  <TimetableView
                    profile={profile}
                    tasks={timetableTasks}
                    onOpenSetup={() => setEditingSetup(true)}
                    onRegenerate={handleRegenerateTimetable}
                    onCreateTask={async (task) => {
                      const created = await createTimetableTask(user.uid, task);
                      setTimetableTasks((prev) => [...prev, created]);
                    }}
                    onUpdateTask={async (taskId, patch) => {
                      const existingTask = timetableTasks.find((t) => t.id === taskId);
                      await updateTimetableTask(user.uid, taskId, patch);
                      setTimetableTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
                      if (
                        existingTask &&
                        existingTask.status !== 'completed' &&
                        patch.status === 'completed' &&
                        existingTask.kind !== 'break'
                      ) {
                        await awardMilestoneProgress();
                      }
                    }}
                    onBatchReschedule={async (updates) => {
                      await batchRescheduleTimetableTasks(user.uid, updates);
                      const updateMap = new Map(updates.map((u) => [u.id, u]));
                      setTimetableTasks((prev) =>
                        prev.map((t) => {
                          const upd = updateMap.get(t.id);
                          return upd
                            ? { ...t, day: upd.day, startTime: upd.startTime, status: upd.status }
                            : t;
                        })
                      );
                    }}
                    onDeleteTask={async (taskId) => {
                      await deleteTimetableTask(user.uid, taskId);
                      setTimetableTasks((prev) => prev.filter((t) => t.id !== taskId));
                    }}
                    onStartFocusTask={(task) => {
                      setPreselectedFocusTask(task);
                      setView('focus');
                    }}
                    busy={savingSetup}
                  />
                ) : (
                  <StudyMethodsView
                    subjects={profile.subjects}
                    timetableTasks={timetableTasks}
                    kaizen={kaizen}
                    kaizenEntries={kaizenEntries}
                    fiveS={fiveS}
                    kanbanCards={kanbanCards}
                    allowedTabs={['kanban']}
                    initialTab="kanban"
                    onSaveKaizen={async () => {}}
                    onCompleteKaizenStep={async () => {}}
                    onSaveFiveS={async () => {}}
                    onCreateKanban={async (card) => {
                      const created = await createKanbanCard(user.uid, card);
                      setKanbanCards((prev) => [created, ...prev]);
                    }}
                    onUpdateKanban={async (cardId, patch) => {
                      const prevCard = kanbanCards.find((c) => c.id === cardId);
                      await updateKanbanCard(user.uid, cardId, patch);
                      setKanbanCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
                      if (
                        prevCard &&
                        prevCard.column !== 'done' &&
                        patch.column === 'done' &&
                        prevCard.linkedTimetableTaskId
                      ) {
                        const linked = timetableTasks.find((t) => t.id === prevCard.linkedTimetableTaskId);
                        if (linked && linked.status !== 'completed') {
                          await updateTimetableTask(user.uid, linked.id, { status: 'completed' });
                          setTimetableTasks((prev) =>
                            prev.map((t) => (t.id === linked.id ? { ...t, status: 'completed' } : t))
                          );
                          await awardMilestoneProgress();
                        }
                      }
                    }}
                    onDeleteKanban={async (cardId) => {
                      await deleteKanbanCard(user.uid, cardId);
                      setKanbanCards((prev) => prev.filter((c) => c.id !== cardId));
                    }}
                  />
                )}
              </div>
            )}

            {/* 3. PROGRESS (Analytics, AI Weakness Detector, Kaizen, Feedback) */}
            {view === 'progress' && (
              <ProgressAnalyticsView
                analytics={analytics}
                progress={profile.progress}
                subjects={profile.subjects}
                difficultSubjects={profile.difficultSubjects}
                preferredLanguage={preferredLanguage}
                timetableTasks={timetableTasks}
                kaizen={kaizen}
                kaizenEntries={kaizenEntries}
                fiveS={fiveS}
                kanbanCards={kanbanCards}
                feedbackList={studentFeedback}
                onSaveKaizen={async (nextState, addEntry) => {
                  await saveKaizenState(nextState);
                  setKaizen(nextState);
                  if (addEntry) {
                    const created = await createKaizenEntry(user.uid, addEntry);
                    setKaizenEntries((prev) => [created, ...prev]);
                  }
                }}
                onCompleteKaizenStep={async (nextState) => {
                  await saveKaizenState(nextState);
                  setKaizen(nextState);
                  await awardMilestoneProgress();
                }}
                onSaveFiveS={async (nextState) => {
                  await saveFiveSState(nextState);
                  setFiveS(nextState);
                }}
                onCreateKanban={async () => {}}
                onUpdateKanban={async () => {}}
                onDeleteKanban={async () => {}}
                onSubmitFeedback={async (fb) => {
                  const created = await createStudentFeedback(user.uid, fb);
                  setStudentFeedback((prev) => [created, ...prev]);
                }}
                onPracticeWeakTopic={(subj, topic) => {
                  setSharedMaterial({
                    subject: subj || profile.subjects[0] || 'General',
                    topic,
                    notes: '',
                  });
                  openToolDirectly('quiz');
                }}
                onOpenQuizTool={() => openToolDirectly('quiz')}
                onOpenChallenges={() => openToolDirectly('challenges')}
              />
            )}

            {/* 4. AI LEARN (Pip AI Tutor + Quiz/Exam/Flashcards/Summary/Daily Challenges) */}
            {view === 'ai' && (
              <div className="space-y-6">
                <div className="surface-violet-grad rounded-[22px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-[#36C5F0]">
                      Multimodal AI Study Workspace
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-0.5">
                      AI Learning Hub
                    </h1>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-white/12 border border-white/18 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setAiTab('tutor')}
                        className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          aiTab === 'tutor'
                            ? 'bg-[#36C5F0] text-[#101B3D] shadow-xs'
                            : 'text-[#EDE8FF] hover:text-white'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Pip AI Tutor
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiTab('tools')}
                        className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          aiTab === 'tools'
                            ? 'bg-[#16B887] text-[#101B3D] shadow-xs'
                            : 'text-[#EDE8FF] hover:text-white'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Study Tools &amp; Mock Tests
                      </button>
                    </div>
                  </div>
                </div>

                {aiTab === 'tutor' ? (
                  <LearnWithPipView
                    subjects={profile.subjects}
                    studentLevel={studentLevelLabel}
                    preferredLanguage={preferredLanguage}
                    onChangeLanguage={handleLanguageChange}
                    savedSessions={learningSessions}
                    sharedMaterial={sharedMaterial}
                    onUpdateSharedMaterial={setSharedMaterial}
                    onSaveSession={async (session, isNew) => {
                      await saveLearningSession(user.uid, session, isNew);
                      setLearningSessions((prev) => {
                        const exists = prev.some((s) => s.id === session.id);
                        const full: LearningSession = { ...session, uid: user.uid };
                        return exists ? prev.map((s) => (s.id === session.id ? full : s)) : [full, ...prev];
                      });
                    }}
                    onOpenTool={(tool) => openToolDirectly(tool)}
                  />
                ) : (
                  <StudyToolsView
                    subjects={profile.subjects}
                    studentLevel={studentLevelLabel}
                    preferredLanguage={preferredLanguage}
                    onLanguageChange={handleLanguageChange}
                    activeTool={activeStudyTool}
                    onChangeTool={setActiveStudyTool}
                    studyResults={studyResults}
                    dailyChallenges={dailyChallenges}
                    weakTopicsHint={weakTopicsHint}
                    sharedMaterial={sharedMaterial}
                    onUpdateSharedMaterial={setSharedMaterial}
                    onCreateResult={async (res) => {
                      const created = await createStudyResult(user.uid, res);
                      setStudyResults((prev) => [created, ...prev]);
                      return created;
                    }}
                    onUpdateResult={async (resultId, patch) => {
                      await updateStudyResult(user.uid, resultId, patch);
                      setStudyResults((prev) =>
                        prev.map((r) => (r.id === resultId ? { ...r, ...patch } : r))
                      );
                    }}
                    onDeleteResult={async (resultId) => {
                      await deleteStudyResult(user.uid, resultId);
                      setStudyResults((prev) => prev.filter((r) => r.id !== resultId));
                    }}
                    onCreateDailyChallenges={async (items) => {
                      const created = await createDailyChallenges(user.uid, items);
                      setDailyChallenges((prev) => [...created, ...prev]);
                      return created;
                    }}
                    onToggleDailyChallenge={async (challengeId, completed) => {
                      await toggleDailyChallengeComplete(user.uid, challengeId, completed);
                      setDailyChallenges((prev) =>
                        prev.map((c) => (c.id === challengeId ? { ...c, completed } : c))
                      );
                    }}
                    onStudyMilestone={awardMilestoneProgress}
                  />
                )}
              </div>
            )}

            {/* 5. FOCUS (Focus Room + 5S Space Reset) */}
            {view === 'focus' && (
              <FocusRoomView
                subjects={profile.subjects}
                timetableTasks={timetableTasks}
                sharedMaterial={sharedMaterial}
                focusSettings={profile.focusSettings}
                progress={profile.progress}
                preselectedTask={preselectedFocusTask}
                focusSessions={focusSessions}
                fiveS={fiveS}
                kaizen={kaizen}
                kaizenEntries={kaizenEntries}
                kanbanCards={kanbanCards}
                onSaveFiveS={async (nextState) => {
                  await saveFiveSState(nextState);
                  setFiveS(nextState);
                }}
                onSaveSettings={async (settings: FocusSettings) => {
                  await saveFocusSettings(user.uid, settings);
                  setProfile((prev) => (prev ? { ...prev, focusSettings: settings } : prev));
                }}
                onCreateFocusSession={async (session) => {
                  const created = await createFocusSession(user.uid, session);
                  setFocusSessions((prev) => [created, ...prev]);
                  return created;
                }}
                onUpdateFocusSession={async (sessionId, patch) => {
                  await updateFocusSession(user.uid, sessionId, patch);
                  setFocusSessions((prev) =>
                    prev.map((s) => (s.id === sessionId ? { ...s, ...patch } : s))
                  );
                }}
                onRecordProgress={async (nextProgress: StudyProgress) => {
                  await saveStudyProgress(user.uid, nextProgress);
                  setProfile((prev) => (prev ? { ...prev, progress: nextProgress } : prev));
                }}
              />
            )}
          </div>
        )}
      </main>

      {/* Premium Floating Dark Royal Navy Bottom Navigation */}
      <nav
        className="md:hidden fixed safe-bottom-floating left-3 right-3 z-30 h-16 rounded-2xl bg-[#101B3D]/95 backdrop-blur-md border border-white/15 shadow-2xl grid grid-cols-5 items-center px-1.5"
        aria-label="Mobile navigation"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home, activeGlow: 'bg-[#4263EB] text-white' },
            { id: 'planner', label: 'Planner', icon: Calendar, activeGlow: 'bg-[#16B887] text-[#101B3D]' },
            { id: 'progress', label: 'Progress', icon: BarChart3, activeGlow: 'bg-[#8157F5] text-white' },
            { id: 'ai', label: 'AI Learn', icon: Sparkles, activeGlow: 'bg-[#36C5F0] text-[#101B3D]' },
            { id: 'focus', label: 'Focus', icon: Compass, activeGlow: 'bg-[#FFAA55] text-[#101B3D]' },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = view === tab.id && !editingSetup;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setEditingSetup(false);
                setView(tab.id);
              }}
              className="h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all"
            >
              <span
                className={`px-3 py-1 rounded-xl flex items-center justify-center transition-all ${
                  active ? `${tab.activeGlow} shadow-sm scale-105` : 'text-[#9DB2E6]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className={`text-[10px] font-bold ${active ? 'text-white' : 'text-[#9DB2E6]'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Global Ask Pip Drawer */}
      <AskPipDrawer
        open={askPipOpen}
        onClose={() => setAskPipOpen(false)}
        profile={profile}
        timetableTasks={timetableTasks}
        sharedMaterial={sharedMaterial}
        preferredLanguage={preferredLanguage}
        onChangeLanguage={handleLanguageChange}
        onOpenTool={(tool) => openToolDirectly(tool)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StudySparkShell />
    </AppErrorBoundary>
  );
}
