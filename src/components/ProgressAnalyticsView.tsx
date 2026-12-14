import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Brain,
  CheckCircle2,
  Flame,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { callWeaknessAnalysis } from '../lib/aiClient';
import type { GenuineAnalytics } from '../lib/gamification';
import type {
  FiveSState,
  KaizenEntry,
  KaizenState,
  KanbanCard,
  StudentFeedbackRecord,
  StudyProgress,
  SupportedLanguage,
  TimetableTask,
  WeaknessInsight,
} from '../types/studySpark';
import { FlightPathVisual } from './PipBrand';
import { StudyMethodsView } from './StudyMethodsView';

interface Props {
  analytics: GenuineAnalytics;
  progress: StudyProgress;
  subjects: string[];
  difficultSubjects?: string[];
  preferredLanguage: SupportedLanguage;
  timetableTasks: TimetableTask[];
  kaizen: KaizenState;
  kaizenEntries: KaizenEntry[];
  fiveS: FiveSState;
  kanbanCards: KanbanCard[];
  feedbackList: StudentFeedbackRecord[];
  onSaveKaizen: (next: KaizenState, addEntry?: Omit<KaizenEntry, 'id' | 'uid' | 'createdAt'>) => Promise<void>;
  onCompleteKaizenStep: (next: KaizenState) => Promise<void>;
  onSaveFiveS: (next: FiveSState) => Promise<void>;
  onCreateKanban: (card: Omit<KanbanCard, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateKanban: (
    cardId: string,
    patch: Partial<Pick<KanbanCard, 'title' | 'subject' | 'dueDate' | 'column' | 'linkedTimetableTaskId'>>
  ) => Promise<void>;
  onDeleteKanban: (cardId: string) => Promise<void>;
  onSubmitFeedback: (
    feedback: Omit<StudentFeedbackRecord, 'id' | 'uid' | 'createdAt'>
  ) => Promise<void>;
  onPracticeWeakTopic: (subject: string, topic: string) => void;
  onOpenQuizTool: () => void;
  onOpenChallenges: () => void;
}

const TESTED_FEATURE_OPTIONS = [
  'Pip AI Assistant',
  'Quiz & Mock Exam',
  'Flashcards & Spaced Review',
  'Camera Doubt Solver',
  'Smart Timetable',
  'Focus Room',
  'Kaizen & Kanban',
];

const UNLOCKED_GRADIENTS = [
  'bg-gradient-to-br from-[#4263EB] to-[#8157F5] text-white',
  'bg-gradient-to-br from-[#16B887] to-[#36C5F0] text-[#101B3D]',
  'bg-gradient-to-br from-[#8157F5] to-[#F5A1CB] text-white',
];

export function ProgressAnalyticsView({
  analytics,
  progress,
  subjects,
  difficultSubjects = [],
  preferredLanguage,
  timetableTasks,
  kaizen,
  kaizenEntries,
  fiveS,
  kanbanCards,
  feedbackList,
  onSaveKaizen,
  onCompleteKaizenStep,
  onSaveFiveS,
  onCreateKanban,
  onUpdateKanban,
  onDeleteKanban,
  onSubmitFeedback,
  onPracticeWeakTopic,
  onOpenQuizTool,
  onOpenChallenges,
}: Props) {
  const [activeSubTab, setActiveSubTab] = useState<'analytics' | 'kaizen' | 'feedback'>('analytics');

  const [weaknessInsight, setWeaknessInsight] = useState<WeaknessInsight | null>(null);
  const [loadingWeakness, setLoadingWeakness] = useState(false);
  const [weaknessError, setWeaknessError] = useState('');

  const [rating, setRating] = useState(5);
  const [easeOfUse, setEaseOfUse] = useState(5);
  const [helpfulness, setHelpfulness] = useState(5);
  const [testedFeatures, setTestedFeatures] = useState<string[]>(['Pip AI Assistant', 'Quiz & Mock Exam']);
  const [whatWorked, setWhatWorked] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState('');
  const [feedbackError, setFeedbackError] = useState('');

  const maxWeeklyMinutes = useMemo(
    () => Math.max(30, analytics.dailyGoalMinutes, ...analytics.weeklyMinutes.map((d) => d.minutes)),
    [analytics.weeklyMinutes, analytics.dailyGoalMinutes]
  );

  const xpPercent = Math.min(100, Math.round((analytics.xpInLevel / analytics.xpForNextLevel) * 100));
  const unlockedCount = analytics.achievements.filter((a) => a.unlocked).length;

  const runWeaknessAnalysis = async () => {
    setWeaknessError('');
    setLoadingWeakness(true);
    try {
      const result = await callWeaknessAnalysis({
        subjects,
        difficultSubjects,
        quizSummaries: analytics.missedTopicsForAnalysis,
        preferredLanguage,
      });
      setWeaknessInsight(result);
    } catch (err) {
      setWeaknessError(err instanceof Error ? err.message : 'Could not analyze quiz results right now.');
    } finally {
      setLoadingWeakness(false);
    }
  };

  const toggleTestedFeature = (feat: string) => {
    setTestedFeatures((prev) => (prev.includes(feat) ? prev.filter((f) => f !== feat) : [...prev, feat]));
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError('');
    setFeedbackNotice('');
    if (!whatWorked.trim() && !suggestions.trim()) {
      setFeedbackError('Please write a short note on what worked or what could be improved.');
      return;
    }
    setSubmittingFeedback(true);
    try {
      await onSubmitFeedback({
        rating,
        easeOfUse,
        helpfulness,
        testedFeatures,
        whatWorked: whatWorked.trim(),
        suggestions: suggestions.trim(),
      });
      setWhatWorked('');
      setSuggestions('');
      setFeedbackNotice('Thank you! Your testing feedback has been saved to your Study Spark record.');
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Could not save feedback right now.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner — Vibrant Violet Gradient */}
      <div className="surface-violet-grad rounded-[22px] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-[#36C5F0]">
            Progress, insights &amp; continuous improvement
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-0.5">
            Your Learning Growth
          </h1>
          <p className="text-sm text-[#EDE8FF] mt-1">
            Level {analytics.level} · {analytics.levelTitle} · {analytics.xp} XP earned from real completed study sessions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-white/12 border border-white/20 rounded-xl">
          {[
            { id: 'analytics' as const, label: 'Analytics & AI Insights', icon: BarChart3, activeCls: 'bg-[#36C5F0] text-[#101B3D]' },
            { id: 'kaizen' as const, label: 'Kaizen Improvement', icon: Sparkles, activeCls: 'bg-[#FFAA55] text-[#101B3D]' },
            { id: 'feedback' as const, label: `Student Feedback (${feedbackList.length})`, icon: MessageSquarePlus, activeCls: 'bg-[#16B887] text-[#101B3D]' },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? `${tab.activeCls} shadow-xs`
                    : 'text-white/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeSubTab === 'analytics' && (
        <div className="space-y-6">
          {/* 4 Distinct Chromatic KPI Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-blue rounded-[22px] p-5">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#2B48B8] dark:text-[#36C5F0]">
                <span>Total Focus Time</span>
                <span className="w-9 h-9 rounded-xl bg-[#4263EB] text-white flex items-center justify-center shadow-xs">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#101B3D] dark:text-white tabular-nums mt-2">
                {analytics.totalStudyMinutes} min
              </p>
              <p className="text-xs font-medium text-[#22366E] dark:text-[#CBD8FF] tabular-nums mt-1">
                {analytics.todayMinutes} / {analytics.dailyGoalMinutes} min today
              </p>
            </div>

            <div className="surface-orange rounded-[22px] p-5">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#B45309] dark:text-[#FFAA55]">
                <span>Study Streak</span>
                <span className="w-9 h-9 rounded-xl bg-[#FFAA55] text-[#101B3D] flex items-center justify-center shadow-xs">
                  <Flame className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#101B3D] dark:text-white tabular-nums mt-2">
                {analytics.streakDays} {analytics.streakDays === 1 ? 'day' : 'days'}
              </p>
              <p className="text-xs font-medium text-[#4A3219] dark:text-[#FED7AA] tabular-nums mt-1">
                {progress.completedSessions} focus · {progress.comebacksCompleted} comebacks
              </p>
            </div>

            <div className="surface-pink rounded-[22px] p-5">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#9D2663] dark:text-[#F5A1CB]">
                <span>Quiz Accuracy</span>
                <span className="w-9 h-9 rounded-xl bg-[#E14A95] text-white flex items-center justify-center shadow-xs">
                  <Target className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#101B3D] dark:text-white tabular-nums mt-2">
                {analytics.quizAveragePercent !== null ? `${analytics.quizAveragePercent}%` : '—'}
              </p>
              <p className="text-xs font-medium text-[#4F2640] dark:text-[#F8D0E4] tabular-nums mt-1">
                {analytics.completedQuizzesCount} completed quizzes
              </p>
            </div>

            <div className="surface-lavender rounded-[22px] p-5">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#673DE6] dark:text-[#C4B5FD]">
                <span>Level {analytics.level} · {analytics.levelTitle}</span>
                <span className="w-9 h-9 rounded-xl bg-[#8157F5] text-white flex items-center justify-center shadow-xs">
                  <Award className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#101B3D] dark:text-white tabular-nums mt-2">
                {analytics.xp} XP
              </p>
              <div className="mt-2.5 h-2.5 w-full rounded-full bg-[#101B3D]/10 dark:bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#4263EB] via-[#8157F5] to-[#36C5F0] transition-all duration-500"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
              <p className="text-[11px] font-semibold text-[#314270] dark:text-[#CBD8FF] tabular-nums mt-1.5">
                {analytics.xpInLevel}/{analytics.xpForNextLevel} XP to Level {analytics.level + 1}
              </p>
            </div>
          </div>

          {/* 7-Day Chart (Light Blue) + Subject Mastery (Light Lavender) */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 surface-blue rounded-[22px] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Weekly Study Minutes</h2>
                  <p className="text-xs text-[#22366E] dark:text-[#CBD8FF]">
                    Measured from your completed Focus sessions &amp; AI Study Tools activity
                  </p>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-[#4263EB] text-white tabular-nums">
                  Goal: {analytics.dailyGoalMinutes}m/day
                </span>
              </div>

              <div className="pt-2">
                <svg
                  viewBox="0 0 560 180"
                  className="w-full h-44 overflow-visible"
                  role="img"
                  aria-label="Weekly study minutes bar chart"
                >
                  {(() => {
                    const goalY = 140 - Math.round((analytics.dailyGoalMinutes / maxWeeklyMinutes) * 116);
                    return (
                      <line
                        x1="12"
                        y1={goalY}
                        x2="548"
                        y2={goalY}
                        stroke="currentColor"
                        strokeDasharray="4 4"
                        className="text-[#4263EB]/45 dark:text-[#36C5F0]/50"
                        strokeWidth="1.5"
                      />
                    );
                  })()}

                  {analytics.weeklyMinutes.map((day, idx) => {
                    const colWidth = 540 / analytics.weeklyMinutes.length;
                    const barWidth = 34;
                    const x = 12 + idx * colWidth + (colWidth - barWidth) / 2;
                    const barHeight = Math.max(4, Math.round((day.minutes / maxWeeklyMinutes) * 116));
                    const y = 140 - barHeight;
                    const isToday = idx === analytics.weeklyMinutes.length - 1;

                    return (
                      <g key={day.isoDate}>
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx="8"
                          fill={day.minutes === 0 ? 'currentColor' : isToday ? '#16B887' : '#4263EB'}
                          className={day.minutes === 0 ? 'text-[#4263EB]/15 dark:text-white/12' : ''}
                        />
                        <text
                          x={x + barWidth / 2}
                          y={y - 6}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="700"
                          fill="currentColor"
                          className="text-[#101B3D] dark:text-white tabular-nums"
                        >
                          {day.minutes > 0 ? `${day.minutes}m` : ''}
                        </text>
                        <text
                          x={x + barWidth / 2}
                          y="162"
                          textAnchor="middle"
                          fontSize="12"
                          fontWeight={isToday ? '800' : '600'}
                          fill="currentColor"
                          className={
                            isToday ? 'text-[#0E7C5C] dark:text-[#36C5F0]' : 'text-[#22366E] dark:text-[#CBD8FF]'
                          }
                        >
                          {day.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="lg:col-span-5 surface-lavender rounded-[22px] p-6 space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">Subject Mastery</h2>
                <p className="text-xs text-[#2A3968] dark:text-[#CBD8FF]">
                  Real quiz scores and focus time across your subjects
                </p>
              </div>

              {analytics.subjectBreakdown.length === 0 ? (
                <p className="text-sm text-[#2A3968] dark:text-[#CBD8FF] py-8 text-center">
                  Complete a Focus session or Quiz to see subject-level breakdowns.
                </p>
              ) : (
                <div className="space-y-3.5 max-h-60 overflow-y-auto pr-1">
                  {analytics.subjectBreakdown.map((item) => {
                    const pct = item.accuracyPercent ?? 0;
                    return (
                      <div key={item.subject} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#101B3D] dark:text-white">{item.subject}</span>
                          <span className="text-[#2A3968] dark:text-[#CBD8FF] font-semibold tabular-nums">
                            {item.accuracyPercent !== null ? `${item.accuracyPercent}% quiz` : 'No quiz yet'} ·{' '}
                            {item.focusMinutes}m focus
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-[#101B3D]/10 dark:bg-white/15 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              item.accuracyPercent === null
                                ? 'bg-[#8157F5]/35'
                                : pct >= 75
                                ? 'bg-[#16B887]'
                                : pct >= 50
                                ? 'bg-[#4263EB]'
                                : 'bg-[#FFAA55]'
                            }`}
                            style={{ width: `${item.accuracyPercent !== null ? Math.max(8, pct) : 6}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* AI Weakness Detector (Soft Pink Surface) */}
          <section className="surface-pink rounded-[22px] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <p className="text-xs font-extrabold text-[#9D2663] dark:text-[#F5A1CB]">
                  Personalized diagnostics
                </p>
                <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-[#E14A95] text-white flex items-center justify-center shadow-xs">
                    <Brain className="w-4 h-4" />
                  </span>
                  AI Weakness Detector
                </h2>
                <p className="text-sm text-[#4F2640] dark:text-[#F8D0E4]">
                  Reviews your real completed quizzes and missed questions to pinpoint weak concepts and suggest targeted practice.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {analytics.completedQuizzesCount === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenQuizTool}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C22D7B] hover:bg-[#A92369] text-white text-sm font-bold whitespace-nowrap shadow-xs"
                  >
                    Take your first quiz
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={runWeaknessAnalysis}
                    disabled={loadingWeakness}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8157F5] hover:bg-[#6E42EB] text-white text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60 shadow-xs"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingWeakness ? 'animate-spin' : ''}`} />
                    {loadingWeakness ? 'Analyzing results...' : weaknessInsight ? 'Refresh AI analysis' : 'Analyze weak topics'}
                  </button>
                )}
              </div>
            </div>

            {weaknessError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-900 text-xs text-rose-900 dark:text-rose-200"
              >
                {weaknessError}
              </div>
            )}

            {analytics.completedQuizzesCount === 0 && !weaknessInsight && (
              <div className="p-4 rounded-2xl surface-input text-sm text-[#4F2640] dark:text-[#F8D0E4]">
                No completed quizzes recorded yet. Once you finish a practice quiz or timed mock test in AI Learn, Study Spark will identify specific weak topics without guessing.
              </div>
            )}

            {weaknessInsight && (
              <div className="space-y-4 pt-1">
                <p className="text-sm font-medium text-[#101B3D] dark:text-white surface-input rounded-2xl p-4">
                  {weaknessInsight.summary}
                </p>

                {weaknessInsight.weakTopics.length > 0 && (
                  <div className="grid md:grid-cols-2 gap-4">
                    {weaknessInsight.weakTopics.map((wt, idx) => (
                      <div
                        key={`${wt.topic}-${idx}`}
                        className="p-4 rounded-2xl surface-input flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-extrabold text-[#C22D7B] dark:text-[#F5A1CB]">{wt.subject}</span>
                            <span className="font-extrabold text-[#101B3D] dark:text-[#FFAA55] tabular-nums">
                              {wt.accuracyPercent}% accuracy
                            </span>
                          </div>
                          <h3 className="text-sm font-extrabold text-[#101B3D] dark:text-white">{wt.topic}</h3>
                          <p className="text-xs text-[#4F2640] dark:text-[#F8D0E4]">{wt.reason}</p>
                          <p className="text-xs text-[#101B3D] dark:text-white font-semibold">
                            Action: {wt.recommendedAction}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onPracticeWeakTopic(wt.subject, wt.topic)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#4263EB] text-white text-xs font-bold self-start shadow-xs"
                        >
                          Practice weak topic
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {weaknessInsight.nextSteps.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[#9D2663] dark:text-[#F5A1CB]">Recommended next steps</p>
                    <ul className="space-y-1 text-xs text-[#4F2640] dark:text-[#F8D0E4]">
                      {weaknessInsight.nextSteps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#16B887] shrink-0 mt-0.5" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Flight Path Journey (Cosmic Deep Royal Navy) */}
          <FlightPathVisual progress={progress} />

          {/* Achievement Cards — Vibrant Multi-Gradient Unlocked + Soft Lavender Locked */}
          <section className="surface-tinted rounded-[22px] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                  Achievements ({unlockedCount} of {analytics.achievements.length} unlocked)
                </h2>
                <p className="text-xs text-[#425284] dark:text-[#9DB2E6]">
                  Unlocked automatically as you complete sessions, quizzes, flashcards, comebacks, and Kaizen steps
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenChallenges}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#FFAA55] text-[#101B3D] text-xs font-extrabold shadow-xs"
              >
                Open Daily Challenges
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {analytics.achievements.map((ach, idx) => {
                const gradCls = UNLOCKED_GRADIENTS[idx % UNLOCKED_GRADIENTS.length];
                return (
                  <div
                    key={ach.id}
                    className={`p-5 rounded-2xl transition-transform ${
                      ach.unlocked
                        ? `${gradCls} shadow-md hover:-translate-y-0.5`
                        : 'surface-lavender opacity-85'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {ach.unlocked ? (
                          <Award className="w-5 h-5 shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-[#8157F5] shrink-0" />
                        )}
                        <h3 className={`text-sm font-extrabold ${ach.unlocked ? '' : 'text-[#101B3D] dark:text-white'}`}>
                          {ach.title}
                        </h3>
                      </div>
                      <span
                        className={`text-[11px] font-bold tabular-nums shrink-0 ${
                          ach.unlocked ? 'opacity-90' : 'text-[#425284] dark:text-[#9DB2E6]'
                        }`}
                      >
                        {ach.progressLabel}
                      </span>
                    </div>
                    <p
                      className={`text-xs mt-1.5 leading-relaxed ${
                        ach.unlocked ? 'opacity-90' : 'text-[#2A3968] dark:text-[#CBD8FF]'
                      }`}
                    >
                      {ach.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {activeSubTab === 'kaizen' && (
        <StudyMethodsView
          subjects={subjects}
          timetableTasks={timetableTasks}
          kaizen={kaizen}
          kaizenEntries={kaizenEntries}
          fiveS={fiveS}
          kanbanCards={kanbanCards}
          allowedTabs={['kaizen']}
          initialTab="kaizen"
          onSaveKaizen={onSaveKaizen}
          onCompleteKaizenStep={onCompleteKaizenStep}
          onSaveFiveS={onSaveFiveS}
          onCreateKanban={onCreateKanban}
          onUpdateKanban={onUpdateKanban}
          onDeleteKanban={onDeleteKanban}
        />
      )}

      {activeSubTab === 'feedback' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleFeedbackSubmit} className="lg:col-span-7 surface-blue rounded-[22px] p-6 space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-[#101B3D] dark:text-white">
                Student Feedback &amp; Testing Log
              </h2>
              <p className="text-sm text-[#22366E] dark:text-[#CBD8FF] mt-0.5">
                Share genuine usability feedback from testing Study Spark. Entries are saved privately under your account in Cloud Firestore.
              </p>
            </div>

            {feedbackError && (
              <p
                role="alert"
                className="text-xs text-rose-900 dark:text-rose-200 bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-900 rounded-xl p-3"
              >
                {feedbackError}
              </p>
            )}
            {feedbackNotice && (
              <p className="text-xs text-[#101B3D] dark:text-[#D1FAE5] surface-emerald rounded-xl p-3 font-semibold">
                {feedbackNotice}
              </p>
            )}

            <div className="grid sm:grid-cols-3 gap-4">
              {[
                { label: 'Overall Rating', val: rating, set: setRating },
                { label: 'Ease of Use', val: easeOfUse, set: setEaseOfUse },
                { label: 'Study Helpfulness', val: helpfulness, set: setHelpfulness },
              ].map((metric) => (
                <div key={metric.label} className="space-y-1.5">
                  <span className="block text-xs font-bold text-[#22366E] dark:text-[#CBD8FF]">
                    {metric.label}
                  </span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => metric.set(num)}
                        className={`flex-1 min-h-[38px] rounded-xl text-xs font-bold transition-colors ${
                          metric.val === num
                            ? 'bg-[#4263EB] text-white shadow-xs'
                            : 'surface-input text-[#22366E] dark:text-[#CBD8FF]'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold text-[#22366E] dark:text-[#CBD8FF]">
                Features tested in this session
              </span>
              <div className="flex flex-wrap gap-2">
                {TESTED_FEATURE_OPTIONS.map((feat) => {
                  const active = testedFeatures.includes(feat);
                  return (
                    <button
                      key={feat}
                      type="button"
                      onClick={() => toggleTestedFeature(feat)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                        active
                          ? 'bg-[#8157F5] text-white shadow-xs'
                          : 'surface-input text-[#22366E] dark:text-[#CBD8FF]'
                      }`}
                    >
                      {feat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="fb-worked" className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1">
                What worked well?
              </label>
              <textarea
                id="fb-worked"
                rows={3}
                value={whatWorked}
                onChange={(e) => setWhatWorked(e.target.value)}
                placeholder="e.g. Uploading a textbook photo to generate Telugu flashcards was fast and accurate."
                className="w-full px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="fb-suggestions" className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1">
                What could be improved?
              </label>
              <textarea
                id="fb-suggestions"
                rows={3}
                value={suggestions}
                onChange={(e) => setSuggestions(e.target.value)}
                placeholder="e.g. Add more 8-mark long-answer physics questions."
                className="w-full px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submittingFeedback}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3352D4] text-white text-sm font-bold disabled:opacity-60 shadow-xs"
            >
              {submittingFeedback ? 'Submitting...' : 'Save testing feedback'}
            </button>
          </form>

          <div className="lg:col-span-5 surface-lavender rounded-[22px] p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#101B3D] dark:text-white">Saved Feedback History</h3>
            {feedbackList.length === 0 ? (
              <p className="text-sm text-[#2A3968] dark:text-[#CBD8FF]">
                No feedback entries submitted yet. Use the form to log real student usability testing notes.
              </p>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {feedbackList.map((fb) => (
                  <div key={fb.id} className="p-4 rounded-2xl surface-input space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#101B3D] dark:text-white tabular-nums">
                      <span>Rating {fb.rating}/5</span>
                      <span className="text-[#4263EB] dark:text-[#36C5F0]">
                        Ease {fb.easeOfUse}/5 · Helpful {fb.helpfulness}/5
                      </span>
                    </div>
                    {fb.testedFeatures.length > 0 && (
                      <p className="text-[#673DE6] dark:text-[#C4B5FD] font-semibold">
                        Tested: {fb.testedFeatures.join(', ')}
                      </p>
                    )}
                    {fb.whatWorked && <p className="text-[#2A3968] dark:text-[#CBD8FF]">Worked: {fb.whatWorked}</p>}
                    {fb.suggestions && <p className="text-[#516292] dark:text-[#9DB2E6]">Improve: {fb.suggestions}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
