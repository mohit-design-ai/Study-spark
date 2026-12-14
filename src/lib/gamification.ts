import type {
  DailyChallengeRecord,
  FlashcardItem,
  FocusSessionRecord,
  KanbanCard,
  StudyProgress,
  StudyResult,
  TimetableTask,
  UserProfile,
} from '../types/studySpark';

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function scheduleNextFlashcardReview(
  card: FlashcardItem,
  rating: 'review' | 'know'
): FlashcardItem {
  const prevInterval = Math.max(0, Number(card.intervalDays) || 0);
  const prevEase = Math.max(1.3, Number(card.easeFactor) || 2.5);
  const prevCount = Math.max(0, Number(card.reviewCount) || 0);

  let nextInterval = 1;
  let nextEase = prevEase;
  let nextMastery: 'new' | 'know' | 'review' = 'review';

  if (rating === 'know') {
    if (prevCount === 0 || prevInterval === 0) {
      nextInterval = 1;
    } else if (prevInterval === 1) {
      nextInterval = 3;
    } else {
      nextInterval = Math.min(30, Math.round(prevInterval * prevEase));
    }
    nextEase = Math.min(3.0, Number((prevEase + 0.1).toFixed(2)));
    nextMastery = 'know';
  } else {
    nextInterval = 0; // Due again right away / today
    nextEase = Math.max(1.3, Number((prevEase - 0.2).toFixed(2)));
    nextMastery = 'review';
  }

  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + nextInterval);
  const nextReviewAt = nextDate.toISOString().slice(0, 10);

  return {
    ...card,
    mastery: nextMastery,
    intervalDays: nextInterval,
    easeFactor: nextEase,
    nextReviewAt,
    reviewCount: prevCount + 1,
  };
}

export function getDueFlashcardsSummary(studyResults: StudyResult[]): {
  dueCardsCount: number;
  decksWithDueCards: Array<{ result: StudyResult; dueIndices: number[] }>;
} {
  const today = getTodayIsoDate();
  const decksWithDueCards: Array<{ result: StudyResult; dueIndices: number[] }> = [];
  let dueCardsCount = 0;

  for (const res of studyResults) {
    if (res.toolType !== 'flashcards' || res.flashcards.length === 0) continue;
    const dueIndices: number[] = [];
    res.flashcards.forEach((c, idx) => {
      if (c.mastery === 'review') {
        dueIndices.push(idx);
      } else if (c.mastery === 'know' && c.nextReviewAt && c.nextReviewAt <= today) {
        dueIndices.push(idx);
      } else if (!c.mastery || c.mastery === 'new') {
        dueIndices.push(idx);
      }
    });
    if (dueIndices.length > 0) {
      dueCardsCount += dueIndices.length;
      decksWithDueCards.push({ result: res, dueIndices });
    }
  }

  return { dueCardsCount, decksWithDueCards };
}

function toTimestampDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressLabel: string;
}

export interface SubjectBreakdownItem {
  subject: string;
  quizCount: number;
  accuracyPercent: number | null;
  focusMinutes: number;
}

export interface GenuineAnalytics {
  xp: number;
  level: number;
  levelTitle: string;
  xpInLevel: number;
  xpForNextLevel: number;
  todayMinutes: number;
  dailyGoalMinutes: number;
  dailyGoalPercent: number;
  streakDays: number;
  totalStudyMinutes: number;
  quizAveragePercent: number | null;
  completedQuizzesCount: number;
  masteredCardsCount: number;
  totalCardsCount: number;
  completedTasksCount: number;
  totalTasksCount: number;
  weeklyMinutes: Array<{ label: string; isoDate: string; minutes: number }>;
  subjectBreakdown: SubjectBreakdownItem[];
  missedTopicsForAnalysis: Array<{
    title: string;
    subject: string;
    score: number;
    total: number;
    missedTopics: string[];
    missedQuestions: string[];
  }>;
  achievements: AchievementBadge[];
}

const LEVEL_TITLES = [
  'Starter Spark',
  'Focused Learner',
  'Steady Scholar',
  'Concept Builder',
  'Exam Strategist',
  'Mastery Explorer',
];

export function computeGenuineAnalytics(params: {
  profile: UserProfile | null;
  progress: StudyProgress;
  studyResults: StudyResult[];
  focusSessions: FocusSessionRecord[];
  timetableTasks: TimetableTask[];
  kanbanCards: KanbanCard[];
  dailyChallenges: DailyChallengeRecord[];
  kaizenReflectionsCount: number;
}): GenuineAnalytics {
  const {
    profile,
    progress,
    studyResults,
    focusSessions,
    timetableTasks,
    kanbanCards,
    dailyChallenges,
    kaizenReflectionsCount,
  } = params;

  const todayIso = getTodayIsoDate();

  const completedQuizzes = studyResults.filter((r) => r.toolType === 'quiz' && r.quizConfig.completed);
  const totalQuizScore = completedQuizzes.reduce((acc, q) => acc + (q.quizConfig.score || 0), 0);
  const totalQuizQuestions = completedQuizzes.reduce((acc, q) => acc + (q.quizConfig.totalQuestions || 0), 0);
  const quizAveragePercent = totalQuizQuestions > 0 ? Math.round((totalQuizScore / totalQuizQuestions) * 100) : null;

  const decks = studyResults.filter((r) => r.toolType === 'flashcards');
  const totalCardsCount = decks.reduce((acc, d) => acc + d.flashcards.length, 0);
  const masteredCardsCount = decks.reduce((acc, d) => acc + d.flashcards.filter((c) => c.mastery === 'know').length, 0);

  const studyTimetableTasks = timetableTasks.filter((t) => t.kind !== 'break');
  const completedTasks = studyTimetableTasks.filter((t) => t.status === 'completed');

  const completedChallenges = dailyChallenges.filter((c) => c.completed);
  const challengeXp = completedChallenges.reduce((acc, c) => acc + (c.xpReward || 25), 0);

  // Genuine XP calculated solely from real completed actions
  const xp =
    progress.totalFocusMinutes * 2 +
    completedQuizzes.length * 40 +
    totalQuizScore * 8 +
    masteredCardsCount * 6 +
    completedTasks.length * 25 +
    progress.comebacksCompleted * 20 +
    kaizenReflectionsCount * 15 +
    kanbanCards.filter((k) => k.column === 'done').length * 15 +
    challengeXp;

  const xpPerLevel = 250;
  const level = Math.floor(xp / xpPerLevel) + 1;
  const xpInLevel = xp % xpPerLevel;
  const levelTitle = LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, level - 1)];

  // 7-day real activity from FocusSessions + completed Quizzes timestamps
  const days: Array<{ label: string; isoDate: string; minutes: number }> = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { weekday: 'short' });
    days.push({ label, isoDate: iso, minutes: 0 });
  }
  const dayMap = new Map(days.map((d) => [d.isoDate, d]));

  for (const fs of focusSessions) {
    const mins = Math.max(0, Number(fs.actualMinutes) || 0);
    if (mins === 0) continue;
    const d = toTimestampDate(fs.startedAt) || toTimestampDate(fs.updatedAt);
    const iso = d ? d.toISOString().slice(0, 10) : todayIso;
    const bucket = dayMap.get(iso);
    if (bucket) bucket.minutes += mins;
  }

  for (const res of studyResults) {
    const d = toTimestampDate(res.updatedAt) || toTimestampDate(res.createdAt);
    const iso = d ? d.toISOString().slice(0, 10) : '';
    const bucket = iso ? dayMap.get(iso) : undefined;
    if (bucket) {
      const approxMins = res.toolType === 'quiz' ? Math.max(5, Math.round((res.quizConfig.timeSpentSeconds || 300) / 60)) : 8;
      bucket.minutes += approxMins;
    }
  }

  const todayMinutes = dayMap.get(todayIso)?.minutes || 0;
  const dailyGoalMinutes = profile?.dailyGoalMinutes || 120;
  const dailyGoalPercent = Math.min(100, Math.round((todayMinutes / Math.max(15, dailyGoalMinutes)) * 100));

  // Subject breakdown from real quizzes & focus sessions
  const subjSet = new Set<string>(profile?.subjects || []);
  completedQuizzes.forEach((q) => q.subject && subjSet.add(q.subject));
  focusSessions.forEach((f) => f.subject && subjSet.add(f.subject));

  const subjectBreakdown: SubjectBreakdownItem[] = Array.from(subjSet).map((subj) => {
    const qList = completedQuizzes.filter((q) => q.subject.toLowerCase() === subj.toLowerCase());
    const qScore = qList.reduce((a, q) => a + (q.quizConfig.score || 0), 0);
    const qTotal = qList.reduce((a, q) => a + (q.quizConfig.totalQuestions || 0), 0);
    const fMins = focusSessions
      .filter((f) => f.subject.toLowerCase() === subj.toLowerCase())
      .reduce((a, f) => a + (f.actualMinutes || 0), 0);

    return {
      subject: subj,
      quizCount: qList.length,
      accuracyPercent: qTotal > 0 ? Math.round((qScore / qTotal) * 100) : null,
      focusMinutes: fMins,
    };
  });

  const missedTopicsForAnalysis = completedQuizzes.map((q) => {
    const missedItems = q.quizItems.filter((item) => item.lastAnsweredCorrect === false);
    return {
      title: q.title,
      subject: q.subject,
      score: q.quizConfig.score,
      total: q.quizConfig.totalQuestions,
      missedTopics: missedItems
        .map((m) => m.topicTag || '')
        .filter(Boolean)
        .slice(0, 8),
      missedQuestions: missedItems.map((m) => m.question.slice(0, 140)).slice(0, 6),
    };
  });

  const achievements: AchievementBadge[] = [
    {
      id: 'first_focus',
      title: 'Deep Focus Starter',
      description: 'Finish your first Focus Room session.',
      unlocked: progress.completedSessions >= 1,
      progressLabel: `${Math.min(1, progress.completedSessions)}/1 session`,
    },
    {
      id: 'streak_3',
      title: 'Consistent Learner',
      description: 'Maintain a 3-day study streak.',
      unlocked: progress.streakDays >= 3,
      progressLabel: `${Math.min(3, progress.streakDays)}/3 days`,
    },
    {
      id: 'quiz_ace',
      title: 'Quiz Challenger',
      description: 'Complete 3 AI practice quizzes or mock tests.',
      unlocked: completedQuizzes.length >= 3,
      progressLabel: `${Math.min(3, completedQuizzes.length)}/3 quizzes`,
    },
    {
      id: 'memory_builder',
      title: 'Active Recall Builder',
      description: 'Master 10 flashcards using Smart Revision.',
      unlocked: masteredCardsCount >= 10,
      progressLabel: `${Math.min(10, masteredCardsCount)}/10 cards`,
    },
    {
      id: 'comeback_hero',
      title: 'Comeback Mind',
      description: 'Complete 2 gentle 1-minute distraction comebacks.',
      unlocked: progress.comebacksCompleted >= 2,
      progressLabel: `${Math.min(2, progress.comebacksCompleted)}/2 comebacks`,
    },
    {
      id: 'kaizen_reflector',
      title: 'Kaizen Reflector',
      description: 'Save 3 Kaizen improvement reflections.',
      unlocked: kaizenReflectionsCount >= 3,
      progressLabel: `${Math.min(3, kaizenReflectionsCount)}/3 reflections`,
    },
  ];

  return {
    xp,
    level,
    levelTitle,
    xpInLevel,
    xpForNextLevel: xpPerLevel,
    todayMinutes,
    dailyGoalMinutes,
    dailyGoalPercent,
    streakDays: progress.streakDays,
    totalStudyMinutes: progress.totalFocusMinutes,
    quizAveragePercent,
    completedQuizzesCount: completedQuizzes.length,
    masteredCardsCount,
    totalCardsCount,
    completedTasksCount: completedTasks.length,
    totalTasksCount: studyTimetableTasks.length,
    weeklyMinutes: days,
    subjectBreakdown,
    missedTopicsForAnalysis,
    achievements,
  };
}
