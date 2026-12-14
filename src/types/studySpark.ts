export type EducationTrack = 'intermediate' | 'custom';
export type IntermediateYear = 'first_year' | 'second_year' | '';
export type IntermediateStream = 'MPC' | 'BiPC' | 'CEC' | 'MEC' | 'custom' | '';
export type SupportedLanguage = 'English' | 'Telugu' | 'Hindi';
export type ThemeMode = 'light' | 'dark';

export interface ExamDateEntry {
  subject: string;
  date: string;
}

export interface FocusSettings {
  remindersEnabled: boolean;
  distractionCategories: string[];
  focusMinutes: number;
  breakMinutes: number;
  welcomeBackEnabled: boolean;
}

export interface StudyProgress {
  totalFocusMinutes: number;
  completedSessions: number;
  comebacksCompleted: number;
  waypointsUnlocked: number;
  streakDays: number;
  lastStudyDate: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  educationTrack: EducationTrack;
  intermediateYear: IntermediateYear;
  intermediateStream: IntermediateStream;
  customEducationType: string;
  customLevel: string;
  customCourseOrExam: string;
  subjects: string[];
  difficultSubjects: string[];
  availableWindows: string[];
  unavailableWindows: string[];
  preferredSessionMinutes: number;
  dailyGoalMinutes: number;
  examDates: ExamDateEntry[];
  focusSettings: FocusSettings;
  progress: StudyProgress;
  setupCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface TimetableTask {
  id: string;
  uid: string;
  title: string;
  subject: string;
  day: Weekday;
  startTime: string;
  durationMinutes: number;
  kind: 'study' | 'break' | 'revision';
  status: 'planned' | 'completed' | 'missed' | 'rescheduled';
  isDifficultFocus: boolean;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StudyToolType = 'quiz' | 'flashcards' | 'summary';
export type MaterialBasis = 'provided_material' | 'general_topic';
export type QuizDifficulty = 'easy' | 'medium' | 'hard';
export type QuizQuestionType = 'multiple_choice' | 'short_answer' | 'long_answer' | 'mixed';
export type SummaryFormat = 'short' | 'detailed' | 'bullets' | 'simple' | 'exam' | 'key_terms';

export interface QuizItem {
  id?: string;
  questionType?: 'multiple_choice' | 'short_answer' | 'long_answer';
  topicTag?: string;
  question: string;
  options: string[];
  correctIndex: number;
  correctAnswer?: string;
  acceptableKeywords?: string[];
  rubricPoints?: string[];
  explanation: string;
  lastAnsweredCorrect?: boolean;
}

export interface FlashcardItem {
  front: string;
  back: string;
  mastery?: 'new' | 'know' | 'review';
  intervalDays?: number;
  easeFactor?: number;
  nextReviewAt?: string; // ISO date string YYYY-MM-DD
  reviewCount?: number;
}

export interface KeyTermItem {
  term: string;
  definition: string;
}

export interface QuizConfigMeta {
  difficulty: QuizDifficulty | '';
  questionType: QuizQuestionType | '';
  totalQuestions: number;
  score: number;
  completed: boolean;
  examMode?: boolean;
  timeLimitMinutes?: number;
  timeSpentSeconds?: number;
}

export interface StudyResult {
  id: string;
  uid: string;
  toolType: StudyToolType;
  title: string;
  subject: string;
  basis: MaterialBasis;
  sourceSummary: string;
  summaryFormat: SummaryFormat | '';
  bodyText: string;
  keyTerms: KeyTermItem[];
  quizConfig: QuizConfigMeta;
  quizItems: QuizItem[];
  flashcards: FlashcardItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SharedLearningMaterial {
  subject: string;
  topic: string;
  notes: string;
  imagePreview?: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface KaizenState {
  uid: string;
  todayGoal: string;
  bigTask: string;
  firstTinyStep: string;
  whatWorked: string;
  nextSmallChange: string;
  reflectionsCount: number;
  updatedAt?: unknown;
}

export interface KaizenEntry {
  id: string;
  uid: string;
  todayGoal: string;
  firstTinyStep: string;
  whatWorked: string;
  nextSmallChange: string;
  createdAt?: unknown;
}

export interface FiveSState {
  uid: string;
  seiri: boolean;
  seiton: boolean;
  seiso: boolean;
  seiketsu: boolean;
  shitsuke: boolean;
  notes: string;
  completedCycles: number;
  updatedAt?: unknown;
}

export interface KanbanCard {
  id: string;
  uid: string;
  title: string;
  subject: string;
  dueDate: string;
  column: 'todo' | 'doing' | 'done';
  linkedTimetableTaskId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FocusSessionRecord {
  id: string;
  uid: string;
  taskTitle: string;
  subject: string;
  plannedMinutes: number;
  actualMinutes: number;
  breakMinutes: number;
  status: 'active' | 'paused' | 'break' | 'completed' | 'ended_early';
  returnReminderCount: number;
  comebackCompleted: boolean;
  comebackNote: string;
  startedAt?: unknown;
  updatedAt?: unknown;
}

export interface LearningMessage {
  role: 'student' | 'pip';
  text: string;
  timestamp: string;
  basisLabel?: string;
}

export interface LearningSession {
  id: string;
  uid: string;
  topic: string;
  subject: string;
  inputMode: 'text' | 'notes' | 'photo' | 'voice';
  messages: LearningMessage[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyChallengeRecord {
  id: string;
  uid: string;
  dateKey: string;
  title: string;
  subject: string;
  topic: string;
  description: string;
  kind: 'quiz' | 'recall' | 'concept';
  xpReward: number;
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentFeedbackRecord {
  id: string;
  uid: string;
  rating: number;
  easeOfUse: number;
  helpfulness: number;
  testedFeatures: string[];
  whatWorked: string;
  suggestions: string;
  createdAt?: unknown;
}

export interface WeaknessInsight {
  hasEnoughData: boolean;
  summary: string;
  weakTopics: Array<{
    subject: string;
    topic: string;
    accuracyPercent: number;
    reason: string;
    recommendedAction: string;
  }>;
  nextSteps: string[];
}
