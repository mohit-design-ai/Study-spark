import { auth, getOrCreateGuestWorkspaceId } from './firebase';
import type {
  FlashcardItem,
  KeyTermItem,
  MaterialBasis,
  QuizDifficulty,
  QuizItem,
  QuizQuestionType,
  SummaryFormat,
  SupportedLanguage,
  WeaknessInsight,
} from '../types/studySpark';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function postAi<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  } else {
    headers['X-Workspace-Id'] = getOrCreateGuestWorkspaceId();
  }
  const url = API_BASE ? `${API_BASE}${endpoint}` : endpoint;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((payload as { error?: string }).error || `Request failed (${res.status}).`);
  }
  return payload as T;
}

export async function callLearnWithPip(params: {
  subject: string;
  topic: string;
  pastedNotes?: string;
  inputMode: 'text' | 'notes' | 'photo' | 'voice';
  useProvidedMaterial?: boolean;
  imageBase64?: string;
  imageMimeType?: string;
  history: Array<{ role: 'student' | 'pip'; text: string }>;
  action: 'explain' | 'another_way' | 'hint' | 'followup';
  preferredLanguage?: SupportedLanguage;
  studentLevel?: string;
}) {
  return postAi<{
    mode: 'message';
    basis: MaterialBasis;
    basisLabel: string;
    text: string;
  }>('/api/ai/learn', params);
}

export async function callQuizMaker(params: {
  subject: string;
  topic: string;
  notes?: string;
  imageBase64?: string;
  imageMimeType?: string;
  useProvidedMaterial: boolean;
  questionCount: number;
  difficulty: QuizDifficulty;
  questionType: QuizQuestionType;
  preferredLanguage?: SupportedLanguage;
  examMode?: boolean;
}) {
  return postAi<
    | { unreadable: true; reason: string }
    | { unreadable: false; basis: MaterialBasis; title: string; quizItems: QuizItem[] }
  >('/api/ai/study-tool', { ...params, tool: 'quiz' });
}

export async function callFlashcardMaker(params: {
  subject: string;
  topic: string;
  notes?: string;
  imageBase64?: string;
  imageMimeType?: string;
  useProvidedMaterial: boolean;
  cardCount: number;
  preferredLanguage?: SupportedLanguage;
}) {
  return postAi<
    | { unreadable: true; reason: string }
    | { unreadable: false; basis: MaterialBasis; title: string; flashcards: FlashcardItem[] }
  >('/api/ai/study-tool', { ...params, tool: 'flashcards' });
}

export async function callSummaryMaker(params: {
  subject: string;
  topic: string;
  notes?: string;
  imageBase64?: string;
  imageMimeType?: string;
  useProvidedMaterial: boolean;
  summaryFormat: SummaryFormat;
  preferredLanguage?: SupportedLanguage;
}) {
  return postAi<
    | { unreadable: true; reason: string }
    | {
        unreadable: false;
        basis: MaterialBasis;
        title: string;
        bodyText: string;
        keyTerms: KeyTermItem[];
      }
  >('/api/ai/study-tool', { ...params, tool: 'summary' });
}

export async function callAskPipAssistant(params: {
  intent: 'explain' | 'quiz_idea' | 'flashcards_idea' | 'summary_idea' | 'plan' | 'restart' | 'chat';
  message: string;
  history: Array<{ role: 'student' | 'pip'; text: string }>;
  preferredLanguage?: SupportedLanguage;
  context: {
    subject?: string;
    educationLabel?: string;
    timetableSummary?: string;
    currentTopic?: string;
    currentNotes?: string;
    imageBase64?: string;
    imageMimeType?: string;
  };
}) {
  return postAi<{ text: string }>('/api/ai/assistant', params);
}

export async function callComebackQuestion(params: {
  subject: string;
  taskTitle: string;
  currentTopic?: string;
  currentNotes?: string;
}) {
  return postAi<{
    fromNotes: boolean;
    question: string;
    hint: string;
    answer: string;
  }>('/api/ai/comeback-question', params);
}

export async function callWeaknessAnalysis(params: {
  subjects: string[];
  difficultSubjects: string[];
  quizSummaries: Array<{
    title: string;
    subject: string;
    score: number;
    total: number;
    missedTopics: string[];
    missedQuestions: string[];
  }>;
  preferredLanguage?: SupportedLanguage;
}) {
  return postAi<WeaknessInsight>('/api/ai/weakness-analysis', params);
}

export async function callDailyChallengesGenerator(params: {
  subjects: string[];
  weakTopics: string[];
  studentLevel?: string;
  preferredLanguage?: SupportedLanguage;
}) {
  return postAi<{
    challenges: Array<{
      title: string;
      subject: string;
      topic: string;
      description: string;
      kind: 'quiz' | 'recall' | 'concept';
      xpReward: number;
    }>;
  }>('/api/ai/daily-challenge', params);
}
