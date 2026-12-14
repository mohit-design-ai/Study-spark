import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Flame,
  HelpCircle,
  Layers,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  callDailyChallengesGenerator,
  callFlashcardMaker,
  callQuizMaker,
  callSummaryMaker,
} from '../lib/aiClient';
import {
  getDueFlashcardsSummary,
  getTodayIsoDate,
  scheduleNextFlashcardReview,
} from '../lib/gamification';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../lib/speechHelper';
import type {
  DailyChallengeRecord,
  FlashcardItem,
  KeyTermItem,
  MaterialBasis,
  QuizDifficulty,
  QuizItem,
  QuizQuestionType,
  SharedLearningMaterial,
  StudyResult,
  StudyToolType,
  SummaryFormat,
  SupportedLanguage,
} from '../types/studySpark';
import { LearningInputPanel, type InputTab } from './LearningInputPanel';

export type StudyToolsTab = StudyToolType | 'challenges' | 'results';

interface Props {
  subjects: string[];
  studentLevel?: string;
  preferredLanguage: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  activeTool: StudyToolsTab;
  onChangeTool: (tab: StudyToolsTab) => void;
  studyResults: StudyResult[];
  dailyChallenges: DailyChallengeRecord[];
  weakTopicsHint?: string[];
  sharedMaterial: SharedLearningMaterial;
  onUpdateSharedMaterial: (next: SharedLearningMaterial) => void;
  onCreateResult: (
    result: Omit<StudyResult, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
  ) => Promise<StudyResult>;
  onUpdateResult: (
    resultId: string,
    patch: Partial<
      Pick<
        StudyResult,
        'flashcards' | 'quizConfig' | 'quizItems' | 'title' | 'bodyText' | 'keyTerms' | 'summaryFormat' | 'basis' | 'sourceSummary'
      >
    >
  ) => Promise<void>;
  onDeleteResult: (resultId: string) => Promise<void>;
  onCreateDailyChallenges: (
    items: Array<Omit<DailyChallengeRecord, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
  ) => Promise<DailyChallengeRecord[]>;
  onToggleDailyChallenge: (challengeId: string, completed: boolean) => Promise<void>;
  onStudyMilestone: () => Promise<void>;
}

const SUMMARY_FORMAT_OPTIONS: Array<{ id: SummaryFormat; label: string; hint: string }> = [
  { id: 'short', label: 'Short summary', hint: 'Crisp 2–3 paragraph overview' },
  { id: 'detailed', label: 'Detailed summary', hint: 'Structured sections & examples' },
  { id: 'bullets', label: 'Bullet-point notes', hint: 'Fast mobile scan bullets' },
  { id: 'simple', label: 'Simple explanation', hint: 'Plain language & analogies' },
  { id: 'exam', label: 'Exam revision', hint: 'High-yield points & common traps' },
  { id: 'key_terms', label: 'Key terms glossary', hint: 'Essential vocabulary list' },
];

function evaluateShortAnswer(studentInput: string, item: QuizItem): boolean {
  const clean = studentInput.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  if (clean.length < 2) return false;
  const expected = (item.correctAnswer || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (expected && (clean.includes(expected) || expected.includes(clean))) {
    return true;
  }
  const keywords = (item.acceptableKeywords || []).map((k) => k.toLowerCase().trim()).filter(Boolean);
  if (keywords.length > 0) {
    const matched = keywords.filter((kw) => clean.includes(kw));
    if (matched.length >= Math.max(1, Math.ceil(keywords.length * 0.45))) {
      return true;
    }
  }
  const expWords = expected.split(' ').filter((w) => w.length > 3);
  if (expWords.length > 0) {
    const overlap = expWords.filter((w) => clean.includes(w));
    return overlap.length >= Math.max(1, Math.ceil(expWords.length * 0.5));
  }
  return false;
}

function summarizeSourceOrigin(notes: string, hasPhoto: boolean, topic: string, usedMaterial: boolean): string {
  if (usedMaterial) {
    if (notes.trim() && hasPhoto) return 'Pasted notes & uploaded photo';
    if (hasPhoto) return 'Uploaded or captured photo';
    return 'Pasted study notes';
  }
  return topic.trim() ? `Topic: ${topic.trim().slice(0, 140)}` : 'General study topic';
}

export function StudyToolsView({
  subjects,
  studentLevel,
  preferredLanguage,
  onLanguageChange,
  activeTool,
  onChangeTool,
  studyResults,
  dailyChallenges,
  weakTopicsHint = [],
  sharedMaterial,
  onUpdateSharedMaterial,
  onCreateResult,
  onUpdateResult,
  onDeleteResult,
  onCreateDailyChallenges,
  onToggleDailyChallenge,
  onStudyMilestone,
}: Props) {
  const [inputMode, setInputMode] = useState<InputTab>('text');
  const [subject, setSubject] = useState(sharedMaterial.subject || subjects[0] || 'General');
  const [topic, setTopic] = useState(sharedMaterial.topic || '');
  const [notes, setNotes] = useState(sharedMaterial.notes || '');
  const [imagePreview, setImagePreview] = useState(sharedMaterial.imagePreview || '');
  const [imageBase64, setImageBase64] = useState(sharedMaterial.imageBase64 || '');
  const [imageMimeType, setImageMimeType] = useState(sharedMaterial.imageMimeType || '');
  const [useProvidedMaterial, setUseProvidedMaterial] = useState(true);

  const [resultsFilter, setResultsFilter] = useState<'all' | StudyToolType>('all');
  const [globalNotice, setGlobalNotice] = useState('');

  // Quiz & Exam Prep state
  const [questionCount, setQuestionCount] = useState(5);
  const [quizDifficulty, setQuizDifficulty] = useState<QuizDifficulty>('medium');
  const [quizQuestionType, setQuizQuestionType] = useState<QuizQuestionType>('mixed');
  const [examMode, setExamMode] = useState(false);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(10);
  const [examSecondsRemaining, setExamSecondsRemaining] = useState(0);
  const [quizStartedAtMs, setQuizStartedAtMs] = useState<number | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [quizTitle, setQuizTitle] = useState('');
  const [quizBasis, setQuizBasis] = useState<MaterialBasis>('general_topic');
  const [quizItems, setQuizItems] = useState<QuizItem[]>([]);
  const [quizSavedId, setQuizSavedId] = useState<string | null>(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedMcqOpt, setSelectedMcqOpt] = useState<number | null>(null);
  const [shortAnswerDraft, setShortAnswerDraft] = useState('');
  const [rubricChecked, setRubricChecked] = useState<boolean[]>([]);
  const [questionSubmitted, setQuestionSubmitted] = useState(false);
  const [quizHistory, setQuizHistory] = useState<
    Array<{
      item: QuizItem;
      studentAnswer: string;
      isCorrect: boolean;
    }>
  >([]);
  const [quizCompleted, setQuizCompleted] = useState(false);

  // Flashcards & Smart Revision state
  const [cardCount, setCardCount] = useState(8);
  const [cardsLoading, setCardsLoading] = useState(false);
  const [cardsError, setCardsError] = useState('');
  const [deckTitle, setDeckTitle] = useState('');
  const [deckBasis, setDeckBasis] = useState<MaterialBasis>('general_topic');
  const [deckCards, setDeckCards] = useState<FlashcardItem[]>([]);
  const [deckQueue, setDeckQueue] = useState<number[]>([]);
  const [deckFlipped, setDeckFlipped] = useState(false);
  const [deckSavedId, setDeckSavedId] = useState<string | null>(null);
  const [deckMilestoneAwarded, setDeckMilestoneAwarded] = useState(false);

  // Summary Maker state
  const [summaryFormat, setSummaryFormat] = useState<SummaryFormat>('short');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [summaryTitle, setSummaryTitle] = useState('');
  const [summaryBasis, setSummaryBasis] = useState<MaterialBasis>('general_topic');
  const [summarySourceDesc, setSummarySourceDesc] = useState('');
  const [summaryBody, setSummaryBody] = useState('');
  const [summaryTerms, setSummaryTerms] = useState<KeyTermItem[]>([]);
  const [summarySavedId, setSummarySavedId] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [speakingSummary, setSpeakingSummary] = useState(false);

  // Daily Challenges state
  const [challengesLoading, setChallengesLoading] = useState(false);
  const [challengesError, setChallengesError] = useState('');

  useEffect(() => {
    if (subjects.length > 0 && subject === 'General') {
      setSubject(subjects[0]);
    }
  }, [subjects]);

  useEffect(() => {
    if (sharedMaterial.topic) setTopic(sharedMaterial.topic);
    if (sharedMaterial.subject) setSubject(sharedMaterial.subject);
  }, [sharedMaterial.topic, sharedMaterial.subject]);

  useEffect(() => {
    if (!examMode || quizItems.length === 0 || quizCompleted) return;
    const id = window.setInterval(() => {
      setExamSecondsRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [examMode, quizItems.length, quizCompleted]);

  useEffect(() => {
    if (examMode && quizItems.length > 0 && !quizCompleted && examSecondsRemaining === 0) {
      void finishQuizSession(quizHistory, quizItems);
    }
  }, [examSecondsRemaining, examMode, quizItems.length, quizCompleted]);

  const dueSummary = useMemo(() => getDueFlashcardsSummary(studyResults), [studyResults]);

  const todayChallenges = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const todayOnes = dailyChallenges.filter((c) => c.dateKey === todayIso);
    return todayOnes.length > 0 ? todayOnes : dailyChallenges.slice(0, 6);
  }, [dailyChallenges]);

  const syncShared = (
    nextSubject = subject,
    nextTopic = topic,
    nextNotes = notes,
    nextPreview = imagePreview,
    nextBase64 = imageBase64,
    nextMime = imageMimeType
  ) => {
    onUpdateSharedMaterial({
      subject: nextSubject,
      topic: nextTopic,
      notes: nextNotes,
      imagePreview: nextPreview,
      imageBase64: nextBase64,
      imageMimeType: nextMime,
    });
  };

  const applySharedFromOtherScreen = () => {
    setSubject(sharedMaterial.subject || subjects[0] || 'General');
    setTopic(sharedMaterial.topic || '');
    setNotes(sharedMaterial.notes || '');
    setImagePreview(sharedMaterial.imagePreview || '');
    setImageBase64(sharedMaterial.imageBase64 || '');
    setImageMimeType(sharedMaterial.imageMimeType || '');
    if (sharedMaterial.notes.trim()) setInputMode('notes');
    else if (sharedMaterial.imageBase64) setInputMode('photo');
    else setInputMode('text');
  };

  const startQuizRound = (
    items: QuizItem[],
    title: string,
    basis: MaterialBasis,
    savedId: string | null,
    isTimedMock = examMode
  ) => {
    setQuizTitle(title);
    setQuizBasis(basis);
    setQuizItems(items);
    setQuizSavedId(savedId);
    setQuizIndex(0);
    setSelectedMcqOpt(null);
    setShortAnswerDraft('');
    setRubricChecked([]);
    setQuestionSubmitted(false);
    setQuizHistory([]);
    setQuizCompleted(false);
    setQuizStartedAtMs(Date.now());
    if (isTimedMock) {
      setExamSecondsRemaining(Math.max(1, timeLimitMinutes) * 60);
    }
  };

  const handleGenerateQuiz = async () => {
    setQuizError('');
    setGlobalNotice('');
    setQuizLoading(true);
    syncShared();
    try {
      const res = await callQuizMaker({
        subject,
        topic,
        notes,
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
        useProvidedMaterial,
        questionCount,
        difficulty: quizDifficulty,
        questionType: quizQuestionType,
        preferredLanguage,
        examMode,
      });
      if (res.unreadable) {
        setQuizError(res.reason);
        return;
      }
      startQuizRound(res.quizItems, res.title, res.basis, null, examMode);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Could not generate quiz. Please try again.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSubmitQuizAnswer = () => {
    const current = quizItems[quizIndex];
    if (!current || questionSubmitted) return;

    const isLong = current.questionType === 'long_answer';
    const isShort = current.questionType === 'short_answer' || current.options.length < 2;

    let studentAns = '';
    let isCorrect = false;
    if (isLong || isShort) {
      if (!shortAnswerDraft.trim()) return;
      studentAns = shortAnswerDraft.trim();
      isCorrect = evaluateShortAnswer(studentAns, current);
      if (isLong) {
        setRubricChecked(new Array((current.rubricPoints || []).length).fill(false));
      }
    } else {
      if (selectedMcqOpt === null) return;
      studentAns = current.options[selectedMcqOpt] || '';
      isCorrect = selectedMcqOpt === current.correctIndex;
    }

    const updatedItems = quizItems.map((q, idx) =>
      idx === quizIndex ? { ...q, lastAnsweredCorrect: isCorrect } : q
    );
    setQuizItems(updatedItems);
    setQuizHistory((prev) => [...prev, { item: { ...current, lastAnsweredCorrect: isCorrect }, studentAnswer: studentAns, isCorrect }]);
    setQuestionSubmitted(true);
  };

  const handleOverrideShortAnswerCorrect = (nextCorrect = true) => {
    setQuizHistory((prev) =>
      prev.map((entry, idx) => (idx === prev.length - 1 ? { ...entry, isCorrect: nextCorrect } : entry))
    );
    setQuizItems((prev) =>
      prev.map((item, idx) => (idx === quizIndex ? { ...item, lastAnsweredCorrect: nextCorrect } : item))
    );
  };

  const finishQuizSession = async (
    historyToSave: typeof quizHistory,
    itemsToSave: QuizItem[]
  ) => {
    setQuizCompleted(true);
    const finalScore = historyToSave.filter((h) => h.isCorrect).length;
    const total = itemsToSave.length;
    const spentSec = quizStartedAtMs ? Math.max(1, Math.round((Date.now() - quizStartedAtMs) / 1000)) : 60;
    const srcSummary = summarizeSourceOrigin(
      notes,
      Boolean(imageBase64),
      topic,
      quizBasis === 'provided_material'
    );

    try {
      if (quizSavedId) {
        await onUpdateResult(quizSavedId, {
          quizConfig: {
            difficulty: quizDifficulty,
            questionType: quizQuestionType,
            totalQuestions: total,
            score: finalScore,
            completed: true,
            examMode,
            timeLimitMinutes: examMode ? timeLimitMinutes : 0,
            timeSpentSeconds: spentSec,
          },
          quizItems: itemsToSave,
        });
      } else {
        const saved = await onCreateResult({
          toolType: 'quiz',
          title: quizTitle || `${subject} ${examMode ? 'Mock Exam' : 'Quiz'}`,
          subject,
          basis: quizBasis,
          sourceSummary: srcSummary,
          summaryFormat: '',
          bodyText: '',
          keyTerms: [],
          quizConfig: {
            difficulty: quizDifficulty,
            questionType: quizQuestionType,
            totalQuestions: total,
            score: finalScore,
            completed: true,
            examMode,
            timeLimitMinutes: examMode ? timeLimitMinutes : 0,
            timeSpentSeconds: spentSec,
          },
          quizItems: itemsToSave,
          flashcards: [],
        });
        setQuizSavedId(saved.id);
      }
      setGlobalNotice(`${examMode ? 'Timed mock exam' : 'Quiz'} saved! Your Progress & Weakness Detector updated.`);
      await onStudyMilestone();
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Quiz finished, though saving to Recent Study Results failed.');
    }
  };

  const handleAdvanceQuiz = async () => {
    if (quizIndex + 1 < quizItems.length) {
      setQuizIndex((i) => i + 1);
      setSelectedMcqOpt(null);
      setShortAnswerDraft('');
      setRubricChecked([]);
      setQuestionSubmitted(false);
      return;
    }
    await finishQuizSession(quizHistory, quizItems);
  };

  const handleRetryMissed = () => {
    const missed = quizHistory.filter((h) => !h.isCorrect).map((h) => h.item);
    if (missed.length === 0) return;
    startQuizRound(missed, `${quizTitle} (Missed review)`, quizBasis, null, false);
  };

  const handleGenerateFlashcards = async () => {
    setCardsError('');
    setGlobalNotice('');
    setCardsLoading(true);
    syncShared();
    try {
      const res = await callFlashcardMaker({
        subject,
        topic,
        notes,
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
        useProvidedMaterial,
        cardCount,
        preferredLanguage,
      });
      if (res.unreadable) {
        setCardsError(res.reason);
        return;
      }

      const todayIso = getTodayIsoDate();
      const freshCards: FlashcardItem[] = res.flashcards.map((c) => ({
        ...c,
        mastery: 'new',
        intervalDays: 0,
        easeFactor: 2.5,
        nextReviewAt: todayIso,
        reviewCount: 0,
      }));
      setDeckTitle(res.title);
      setDeckBasis(res.basis);
      setDeckCards(freshCards);
      setDeckQueue(freshCards.map((_, i) => i));
      setDeckFlipped(false);
      setDeckMilestoneAwarded(false);

      const saved = await onCreateResult({
        toolType: 'flashcards',
        title: res.title,
        subject,
        basis: res.basis,
        sourceSummary: summarizeSourceOrigin(
          notes,
          Boolean(imageBase64),
          topic,
          res.basis === 'provided_material'
        ),
        summaryFormat: '',
        bodyText: '',
        keyTerms: [],
        quizConfig: {
          difficulty: '',
          questionType: '',
          totalQuestions: 0,
          score: 0,
          completed: false,
        },
        quizItems: [],
        flashcards: freshCards,
      });
      setDeckSavedId(saved.id);
      setGlobalNotice('Smart Revision flashcard deck saved!');
    } catch (err) {
      setCardsError(err instanceof Error ? err.message : 'Could not create flashcards. Please try again.');
    } finally {
      setCardsLoading(false);
    }
  };

  const handleCardDecision = async (status: 'know' | 'review') => {
    if (deckQueue.length === 0) return;
    const currentIdx = deckQueue[0];
    const updatedCards = deckCards.map((c, idx) =>
      idx === currentIdx ? scheduleNextFlashcardReview(c, status) : c
    );
    setDeckCards(updatedCards);
    setDeckFlipped(false);

    const rest = deckQueue.slice(1);
    const nextQueue = status === 'review' ? [...rest, currentIdx] : rest;
    setDeckQueue(nextQueue);

    if (deckSavedId) {
      void onUpdateResult(deckSavedId, { flashcards: updatedCards }).catch(() => {});
    }

    if (nextQueue.length === 0 && !deckMilestoneAwarded) {
      setDeckMilestoneAwarded(true);
      await onStudyMilestone().catch(() => {});
    }
  };

  const handleShuffleDeck = () => {
    setDeckFlipped(false);
    setDeckQueue((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  };

  const handleRestartDeck = async () => {
    const todayIso = getTodayIsoDate();
    const resetCards: FlashcardItem[] = deckCards.map((c) => ({
      ...c,
      mastery: 'new',
      nextReviewAt: todayIso,
    }));
    setDeckCards(resetCards);
    setDeckQueue(resetCards.map((_, i) => i));
    setDeckFlipped(false);
    setDeckMilestoneAwarded(false);
    if (deckSavedId) {
      void onUpdateResult(deckSavedId, { flashcards: resetCards }).catch(() => {});
    }
  };

  const openDueDeck = (res: StudyResult, dueIndices: number[]) => {
    setSubject(res.subject);
    setDeckTitle(res.title);
    setDeckBasis(res.basis);
    setDeckCards(res.flashcards);
    setDeckQueue(dueIndices.length > 0 ? dueIndices : res.flashcards.map((_, i) => i));
    setDeckFlipped(false);
    setDeckSavedId(res.id);
    setDeckMilestoneAwarded(false);
  };

  const handleGenerateSummary = async (overrideFormat?: SummaryFormat) => {
    const fmt = overrideFormat || summaryFormat;
    setSummaryError('');
    setGlobalNotice('');
    setCopiedSummary(false);
    stopSpeaking();
    setSpeakingSummary(false);
    setSummaryLoading(true);
    syncShared();
    try {
      const res = await callSummaryMaker({
        subject,
        topic,
        notes,
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
        useProvidedMaterial,
        summaryFormat: fmt,
        preferredLanguage,
      });
      if (res.unreadable) {
        setSummaryError(res.reason);
        return;
      }
      setSummaryTitle(res.title);
      setSummaryBasis(res.basis);
      setSummarySourceDesc(
        summarizeSourceOrigin(notes, Boolean(imageBase64), topic, res.basis === 'provided_material')
      );
      setSummaryBody(res.bodyText);
      setSummaryTerms(res.keyTerms || []);
      setSummarySavedId(null);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Could not generate summary. Please try again.');
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleCopySummary = async () => {
    const termsText =
      summaryTerms.length > 0
        ? `\n\nKey Terms:\n${summaryTerms.map((t) => `• ${t.term}: ${t.definition}`).join('\n')}`
        : '';
    const fullText = `${summaryTitle}\n${summaryBody}${termsText}`.trim();
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setSummaryError('Clipboard access was blocked by the browser. Select the text below to copy.');
    }
  };

  const handleSaveSummary = async () => {
    setSummaryError('');
    try {
      const saved = await onCreateResult({
        toolType: 'summary',
        title: summaryTitle || `${subject} Summary`,
        subject,
        basis: summaryBasis,
        sourceSummary: summarySourceDesc,
        summaryFormat,
        bodyText: summaryBody,
        keyTerms: summaryTerms,
        quizConfig: {
          difficulty: '',
          questionType: '',
          totalQuestions: 0,
          score: 0,
          completed: false,
        },
        quizItems: [],
        flashcards: [],
      });
      setSummarySavedId(saved.id);
      setGlobalNotice('Summary saved to Saved Results!');
      await onStudyMilestone();
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Could not save summary.');
    }
  };

  const handleToggleSummarySpeech = () => {
    if (speakingSummary) {
      stopSpeaking();
      setSpeakingSummary(false);
      return;
    }
    const text = `${summaryTitle}. ${summaryBody}`;
    speakText(
      text,
      preferredLanguage,
      () => setSpeakingSummary(true),
      () => setSpeakingSummary(false)
    );
  };

  const handleGenerateChallenges = async () => {
    setChallengesError('');
    setChallengesLoading(true);
    try {
      const res = await callDailyChallengesGenerator({
        subjects,
        weakTopics: weakTopicsHint,
        studentLevel,
        preferredLanguage,
      });
      const dateKey = getTodayIsoDate();
      await onCreateDailyChallenges(
        res.challenges.map((c) => ({
          dateKey,
          title: c.title,
          subject: c.subject,
          topic: c.topic,
          description: c.description,
          kind: c.kind,
          xpReward: c.xpReward,
          completed: false,
        }))
      );
      setGlobalNotice('Fresh personalized AI Daily Challenges created!');
    } catch (err) {
      setChallengesError(err instanceof Error ? err.message : 'Could not generate daily challenges.');
    } finally {
      setChallengesLoading(false);
    }
  };

  const reopenStudyResult = (res: StudyResult) => {
    setSubject(res.subject);
    if (res.toolType === 'quiz') {
      startQuizRound(res.quizItems, res.title, res.basis, res.id, Boolean(res.quizConfig.examMode));
      onChangeTool('quiz');
    } else if (res.toolType === 'flashcards') {
      setDeckTitle(res.title);
      setDeckBasis(res.basis);
      setDeckCards(res.flashcards);
      const remaining = res.flashcards
        .map((c, idx) => (c.mastery !== 'know' ? idx : -1))
        .filter((idx) => idx !== -1);
      setDeckQueue(remaining.length > 0 ? remaining : res.flashcards.map((_, i) => i));
      setDeckFlipped(false);
      setDeckSavedId(res.id);
      onChangeTool('flashcards');
    } else {
      setSummaryTitle(res.title);
      setSummaryBasis(res.basis);
      setSummarySourceDesc(res.sourceSummary);
      if (res.summaryFormat) setSummaryFormat(res.summaryFormat);
      setSummaryBody(res.bodyText);
      setSummaryTerms(res.keyTerms || []);
      setSummarySavedId(res.id);
      onChangeTool('summary');
    }
  };

  const filteredResults =
    resultsFilter === 'all' ? studyResults : studyResults.filter((r) => r.toolType === resultsFilter);

  const currentQuestion = quizItems[quizIndex];
  const latestSubmission = questionSubmitted ? quizHistory[quizHistory.length - 1] : null;
  const knownCardsCount = deckCards.filter((c) => c.mastery === 'know').length;
  const reviewAgainCount = deckCards.filter((c) => c.mastery === 'review').length;
  const currentCardIdx = deckQueue[0];
  const currentCard = currentCardIdx !== undefined ? deckCards[currentCardIdx] : undefined;

  const examMins = String(Math.floor(examSecondsRemaining / 60)).padStart(2, '0');
  const examSecs = String(examSecondsRemaining % 60).padStart(2, '0');

  const toolTabMeta = [
    { id: 'quiz' as const, label: 'Quiz & Exam Prep', icon: HelpCircle, activeCls: 'bg-[#F5A1CB] text-[#101B3D] shadow-sm' },
    { id: 'flashcards' as const, label: 'Flashcards', icon: Layers, activeCls: 'bg-[#36C5F0] text-[#101B3D] shadow-sm' },
    { id: 'summary' as const, label: 'Summary', icon: FileText, activeCls: 'bg-[#16B887] text-[#101B3D] shadow-sm' },
    { id: 'challenges' as const, label: 'Daily Challenges', icon: Flame, activeCls: 'bg-[#FFAA55] text-[#101B3D] shadow-sm' },
    { id: 'results' as const, label: `Saved (${studyResults.length})`, icon: BookOpenCheck, activeCls: 'bg-[#8157F5] text-white shadow-sm' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Color-Coded Tool Switcher */}
      <div className="surface-hero-navy rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#36C5F0]">
            AI Learning Tools · {preferredLanguage}
            {dueSummary.dueCardsCount > 0 ? ` · ${dueSummary.dueCardsCount} cards due for Smart Revision` : ''}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5">
            Practice, memorize, and test yourself
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#0B1228]/65 border border-white/15 rounded-xl self-start">
          {toolTabMeta.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTool(t.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  active ? t.activeCls : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {globalNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl surface-emerald text-sm font-medium text-[#0B6247] dark:text-[#96F3D8]">
          <span>{globalNotice}</span>
          <button type="button" onClick={() => setGlobalNotice('')} className="text-xs font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TOOL 1: QUIZ & EXAM PREPARATION — Soft Pink Theme */}
      {activeTool === 'quiz' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 surface-pink rounded-3xl p-6 space-y-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#AD2068] dark:text-[#F5A1CB]">
                Soft Pink Practice Studio
              </p>
              <h3 className="text-lg font-bold text-[#101B3D] dark:text-white mt-0.5">AI Exam Prep &amp; Quiz Maker</h3>
              <p className="text-xs text-[#5E2849] dark:text-[#E5B8D2] mt-0.5">
                Practice MCQs, short answers, or long-answer exam questions with optional Timed Mock Test mode.
              </p>
            </div>

            <LearningInputPanel
              subjects={subjects}
              subject={subject}
              onSubjectChange={setSubject}
              topic={topic}
              onTopicChange={setTopic}
              notes={notes}
              onNotesChange={setNotes}
              imagePreview={imagePreview}
              imageBase64={imageBase64}
              imageMimeType={imageMimeType}
              onImageChange={(p, b, m) => {
                setImagePreview(p);
                setImageBase64(b);
                setImageMimeType(m);
              }}
              useProvidedMaterial={useProvidedMaterial}
              onUseProvidedMaterialChange={setUseProvidedMaterial}
              inputMode={inputMode}
              onInputModeChange={setInputMode}
              preferredLanguage={preferredLanguage}
              onLanguageChange={onLanguageChange}
              sharedMaterial={sharedMaterial}
              onApplySharedMaterial={applySharedFromOtherScreen}
              compact
            />

            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#D64B93]/20 dark:border-white/10">
              <div>
                <label className="block text-xs font-semibold text-[#5E2849] dark:text-[#E5B8D2] mb-1" htmlFor="quiz-count">
                  Questions
                </label>
                <select
                  id="quiz-count"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white tabular-nums"
                >
                  {[3, 5, 8, 10, 15].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5E2849] dark:text-[#E5B8D2] mb-1" htmlFor="quiz-diff">
                  Difficulty
                </label>
                <select
                  id="quiz-diff"
                  value={quizDifficulty}
                  onChange={(e) => setQuizDifficulty(e.target.value as QuizDifficulty)}
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5E2849] dark:text-[#E5B8D2] mb-1" htmlFor="quiz-type">
                  Format
                </label>
                <select
                  id="quiz-type"
                  value={quizQuestionType}
                  onChange={(e) => setQuizQuestionType(e.target.value as QuizQuestionType)}
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white"
                >
                  <option value="multiple_choice">MCQ</option>
                  <option value="short_answer">Short answer</option>
                  <option value="long_answer">Long answer</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>
            </div>

            {/* Timed Mock Test Toggle — Warm Orange Callout */}
            <div className="p-3.5 rounded-2xl surface-orange flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-[#7A3E08] dark:text-[#FFE0BD]">
                <input
                  type="checkbox"
                  checked={examMode}
                  onChange={(e) => setExamMode(e.target.checked)}
                  className="w-4 h-4 accent-[#8157F5]"
                />
                <span>Timed Mock Exam mode</span>
              </label>
              {examMode && (
                <select
                  aria-label="Mock exam time limit"
                  value={timeLimitMinutes}
                  onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                  className="min-h-[34px] px-2.5 py-1 rounded-xl surface-input text-xs font-bold text-[#101B3D] dark:text-white tabular-nums"
                >
                  {[5, 10, 15, 25, 45].map((m) => (
                    <option key={m} value={m}>
                      {m} min timer
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              disabled={quizLoading}
              onClick={handleGenerateQuiz}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8157F5] to-[#D9468F] hover:opacity-95 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4" />
              {quizLoading ? 'Building questions...' : examMode ? 'Start Timed Mock Exam' : 'Generate quiz'}
            </button>

            {quizError && (
              <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 space-y-2">
                <div className="flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{quizError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateQuiz}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 surface-pink rounded-3xl p-6 min-h-[420px] flex flex-col justify-between">
            {quizItems.length === 0 ? (
              <div className="my-auto py-10 text-center max-w-md mx-auto space-y-3">
                <span className="w-12 h-12 rounded-2xl bg-[#F5A1CB]/55 text-[#8A1450] dark:text-[#FCE9F3] inline-flex items-center justify-center">
                  <HelpCircle className="w-6 h-6" />
                </span>
                <h4 className="text-lg font-bold text-[#101B3D] dark:text-white">Exam-ready practice</h4>
                <p className="text-sm text-[#5E2849] dark:text-[#E5B8D2]">
                  Test yourself with MCQs, short answers, or rubric-checked long answers. Missed topics automatically feed your AI Weakness Detector.
                </p>
              </div>
            ) : quizCompleted ? (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#D64B93]/20 dark:border-white/10 pb-4">
                  <div>
                    <p className="text-xs font-bold text-[#AD2068] dark:text-[#F5A1CB]">
                      {examMode ? 'Timed Mock Exam' : 'Practice Quiz'} · {subject}
                    </p>
                    <h4 className="text-xl font-bold text-[#101B3D] dark:text-white mt-0.5">{quizTitle}</h4>
                  </div>
                  <div className="text-right px-4 py-2 rounded-2xl surface-input">
                    <p className="text-[11px] font-semibold text-[#5E2849] dark:text-[#E5B8D2]">Final score</p>
                    <p className="text-2xl font-extrabold text-[#4263EB] dark:text-[#36C5F0] tabular-nums">
                      {quizHistory.filter((h) => h.isCorrect).length} / {quizItems.length}
                    </p>
                  </div>
                </div>

                {quizHistory.filter((h) => !h.isCorrect).length === 0 ? (
                  <div className="p-5 rounded-2xl surface-emerald text-sm text-[#0B6247] dark:text-[#96F3D8] font-bold">
                    Every answered question was accurate! Saved to your Progress analytics.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h5 className="text-sm font-bold text-[#101B3D] dark:text-white">
                      Review mistakes ({quizHistory.filter((h) => !h.isCorrect).length})
                    </h5>
                    <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                      {quizHistory
                        .filter((h) => !h.isCorrect)
                        .map((miss, idx) => (
                          <div key={idx} className="p-4 rounded-2xl surface-input space-y-1.5 text-sm">
                            {miss.item.topicTag && (
                              <p className="text-[11px] font-bold text-[#8157F5] dark:text-[#C5B3FF]">
                                Topic: {miss.item.topicTag}
                              </p>
                            )}
                            <p className="font-bold text-[#101B3D] dark:text-white">{miss.item.question}</p>
                            <p className="text-xs text-rose-700 dark:text-rose-400">Your answer: {miss.studentAnswer}</p>
                            <p className="text-xs text-[#0B6B4D] dark:text-[#16B887] font-semibold">
                              Model answer: {miss.item.correctAnswer || miss.item.options[miss.item.correctIndex]}
                            </p>
                            <p className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] pt-1">{miss.item.explanation}</p>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#D64B93]/20 dark:border-white/10">
                  {quizHistory.some((h) => !h.isCorrect) && (
                    <button
                      type="button"
                      onClick={handleRetryMissed}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3454DB] text-white text-sm font-bold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Retry missed questions
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setQuizItems([]);
                      setQuizCompleted(false);
                      setQuizHistory([]);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl surface-input text-[#101B3D] dark:text-white text-sm font-bold"
                  >
                    New quiz
                  </button>
                </div>
              </div>
            ) : currentQuestion ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D64B93]/20 dark:border-white/10 pb-3">
                  <div>
                    <p className="text-xs font-semibold text-[#8A1450] dark:text-[#F5A1CB]">
                      {currentQuestion.topicTag ? `${currentQuestion.topicTag} · ` : ''}
                      {quizTitle}
                    </p>
                    <h4 className="text-sm font-bold text-[#101B3D] dark:text-white tabular-nums mt-0.5">
                      Question {quizIndex + 1} of {quizItems.length}
                    </h4>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                    {examMode && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${
                          examSecondsRemaining < 60
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                            : 'bg-[#FFAA55]/35 text-[#7A3E08] dark:text-[#FFE0BD]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {examMins}:{examSecs}
                      </span>
                    )}
                    <span className="px-2.5 py-1 rounded-lg surface-input text-[#101B3D] dark:text-white">
                      Score: {quizHistory.filter((h) => h.isCorrect).length}/{quizHistory.length}
                    </span>
                  </div>
                </div>

                <p className="text-base sm:text-lg font-bold text-[#101B3D] dark:text-white leading-snug">
                  {currentQuestion.question}
                </p>

                {currentQuestion.questionType === 'long_answer' ||
                currentQuestion.questionType === 'short_answer' ||
                currentQuestion.options.length < 2 ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#5E2849] dark:text-[#E5B8D2]">
                      {currentQuestion.questionType === 'long_answer'
                        ? 'Write your structured exam response'
                        : 'Your short answer'}
                    </label>
                    <textarea
                      rows={currentQuestion.questionType === 'long_answer' ? 5 : 3}
                      disabled={questionSubmitted}
                      value={shortAnswerDraft}
                      onChange={(e) => setShortAnswerDraft(e.target.value)}
                      placeholder={
                        currentQuestion.questionType === 'long_answer'
                          ? 'Include definitions, steps, equations, or key examples...'
                          : 'Type your answer before checking...'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white disabled:opacity-80"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {currentQuestion.options.map((opt, oIdx) => {
                      const isSelected = selectedMcqOpt === oIdx;
                      const isCorrectOpt = oIdx === currentQuestion.correctIndex;
                      let cls =
                        'surface-input text-[#101B3D] dark:text-white hover:border-[#8157F5]';
                      if (!questionSubmitted && isSelected) {
                        cls = 'border-[#8157F5] bg-[#8157F5]/18 dark:bg-[#8157F5]/30 text-[#101B3D] dark:text-white font-bold shadow-xs';
                      } else if (questionSubmitted) {
                        if (isCorrectOpt) cls = 'surface-emerald border-[#16B887] text-[#0B6247] dark:text-[#96F3D8] font-bold';
                        else if (isSelected) cls = 'border-rose-400 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200';
                      }
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={questionSubmitted}
                          onClick={() => setSelectedMcqOpt(oIdx)}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-sm transition-colors ${cls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}

                {questionSubmitted && latestSubmission && (
                  <div
                    className={`p-4 rounded-2xl border space-y-2.5 ${
                      latestSubmission.isCorrect
                        ? 'surface-emerald text-[#0B6247] dark:text-[#96F3D8]'
                        : 'surface-orange text-[#703C08] dark:text-[#FFE0BD]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        {latestSubmission.isCorrect ? 'Accurate answer' : 'Review model points'}
                      </span>
                      {!latestSubmission.isCorrect &&
                        (currentQuestion.questionType === 'short_answer' ||
                          currentQuestion.questionType === 'long_answer' ||
                          currentQuestion.options.length < 2) && (
                          <button
                            type="button"
                            onClick={() => handleOverrideShortAnswerCorrect(true)}
                            className="text-xs font-bold text-[#4263EB] dark:text-[#36C5F0] underline"
                          >
                            My points matched — count as accurate
                          </button>
                        )}
                    </div>

                    {currentQuestion.rubricPoints && currentQuestion.rubricPoints.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-xs font-semibold">Marking rubric checklist:</p>
                        {currentQuestion.rubricPoints.map((pt, rIdx) => (
                          <label key={rIdx} className="flex items-start gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(rubricChecked[rIdx])}
                              onChange={() => {
                                const next = [...rubricChecked];
                                next[rIdx] = !next[rIdx];
                                setRubricChecked(next);
                                const hits = next.filter(Boolean).length;
                                if (hits >= Math.ceil(currentQuestion.rubricPoints!.length * 0.6)) {
                                  handleOverrideShortAnswerCorrect(true);
                                }
                              }}
                              className="mt-0.5 accent-[#16B887]"
                            />
                            <span>{pt}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {!latestSubmission.isCorrect && (
                      <p className="text-xs font-bold">
                        Model answer: {currentQuestion.correctAnswer || currentQuestion.options[currentQuestion.correctIndex]}
                      </p>
                    )}
                    <p className="text-xs opacity-95 leading-relaxed">{currentQuestion.explanation}</p>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  {!questionSubmitted ? (
                    <button
                      type="button"
                      disabled={
                        currentQuestion.questionType === 'short_answer' ||
                        currentQuestion.questionType === 'long_answer' ||
                        currentQuestion.options.length < 2
                          ? !shortAnswerDraft.trim()
                          : selectedMcqOpt === null
                      }
                      onClick={handleSubmitQuizAnswer}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3454DB] disabled:opacity-45 text-white text-sm font-bold shadow-xs"
                    >
                      Submit answer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleAdvanceQuiz}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E73] text-white text-sm font-bold shadow-xs"
                    >
                      {quizIndex + 1 < quizItems.length ? 'Next question' : 'Finish & view score'}
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* TOOL 2: FLASHCARDS & SMART REVISION — Light Blue + Lavender/Emerald Flip */}
      {activeTool === 'flashcards' && (
        <div className="space-y-6">
          {dueSummary.dueCardsCount > 0 && (
            <div className="surface-lavender rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#101B3D] dark:text-white">
                  Smart Revision Queue · {dueSummary.dueCardsCount} cards due today
                </h3>
                <p className="text-xs text-[#413970] dark:text-[#C8C2EC] mt-0.5">
                  Spaced repetition prioritizes cards marked Review again and cards whose scheduled interval arrives today.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {dueSummary.decksWithDueCards.slice(0, 3).map(({ result, dueIndices }) => (
                  <button
                    key={result.id}
                    type="button"
                    onClick={() => openDueDeck(result, dueIndices)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#4263EB] hover:bg-[#3454DB] text-white text-xs font-bold tabular-nums"
                  >
                    Revise {result.title.slice(0, 24)} ({dueIndices.length})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 surface-blue rounded-3xl p-6 space-y-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2648CC] dark:text-[#36C5F0]">
                  Light Blue Recall Deck
                </p>
                <h3 className="text-lg font-bold text-[#101B3D] dark:text-white mt-0.5">Flashcards &amp; Smart Revision</h3>
                <p className="text-xs text-[#2B4075] dark:text-[#B9D1FA] mt-0.5">
                  Cards schedule their next review automatically based on how confidently you recall them.
                </p>
              </div>

              <LearningInputPanel
                subjects={subjects}
                subject={subject}
                onSubjectChange={setSubject}
                topic={topic}
                onTopicChange={setTopic}
                notes={notes}
                onNotesChange={setNotes}
                imagePreview={imagePreview}
                imageBase64={imageBase64}
                imageMimeType={imageMimeType}
                onImageChange={(p, b, m) => {
                  setImagePreview(p);
                  setImageBase64(b);
                  setImageMimeType(m);
                }}
                useProvidedMaterial={useProvidedMaterial}
                onUseProvidedMaterialChange={setUseProvidedMaterial}
                inputMode={inputMode}
                onInputModeChange={setInputMode}
                preferredLanguage={preferredLanguage}
                onLanguageChange={onLanguageChange}
                sharedMaterial={sharedMaterial}
                onApplySharedMaterial={applySharedFromOtherScreen}
                compact
              />

              <div className="pt-2 border-t border-[#4263EB]/15 dark:border-white/10 flex items-center justify-between gap-4">
                <label className="text-xs font-semibold text-[#2B4075] dark:text-[#B9D1FA]" htmlFor="flashcard-count">
                  Number of cards
                </label>
                <select
                  id="flashcard-count"
                  value={cardCount}
                  onChange={(e) => setCardCount(Number(e.target.value))}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white tabular-nums"
                >
                  {[4, 6, 8, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} cards
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={cardsLoading}
                onClick={handleGenerateFlashcards}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#4263EB] hover:bg-[#3454DB] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <Layers className="w-4 h-4" />
                {cardsLoading ? 'Creating flashcard deck...' : 'Generate flashcards'}
              </button>

              {cardsError && (
                <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{cardsError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateFlashcards}
                    className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 surface-blue rounded-3xl p-6 min-h-[420px] flex flex-col justify-between">
              {deckCards.length === 0 ? (
                <div className="my-auto py-10 text-center max-w-md mx-auto space-y-3">
                  <span className="w-12 h-12 rounded-2xl bg-[#36C5F0]/30 text-[#0B5E82] dark:text-[#36C5F0] inline-flex items-center justify-center">
                    <Layers className="w-6 h-6" />
                  </span>
                  <h4 className="text-lg font-bold text-[#101B3D] dark:text-white">Active recall &amp; spaced repetition</h4>
                  <p className="text-sm text-[#2B4075] dark:text-[#B9D1FA]">
                    Tap a card to flip it. Marking <strong>Know it</strong> schedules future spaced intervals (1d, 3d, 7d+); marking <strong>Review again</strong> keeps it in your immediate queue.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#4263EB]/15 dark:border-white/10 pb-3">
                    <div>
                      <p className="text-xs font-bold text-[#2648CC] dark:text-[#36C5F0]">
                        {deckBasis === 'provided_material' ? 'Based on your material' : 'General topic deck'} · {subject}
                      </p>
                      <h4 className="text-base font-bold text-[#101B3D] dark:text-white mt-0.5">{deckTitle}</h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleShuffleDeck}
                        disabled={deckQueue.length < 2}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl surface-input text-xs font-bold text-[#101B3D] dark:text-white inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        Shuffle
                      </button>
                      <button
                        type="button"
                        onClick={handleRestartDeck}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl surface-input text-xs font-bold text-[#101B3D] dark:text-white inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restart
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#2B4075] dark:text-[#B9D1FA] tabular-nums">
                    <span>Remaining: {deckQueue.length} of {deckCards.length}</span>
                    <span>Mastered: {knownCardsCount} · Review queue: {reviewAgainCount}</span>
                  </div>

                  {currentCard ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setDeckFlipped((f) => !f)}
                        className={`w-full min-h-[230px] p-6 sm:p-8 rounded-3xl border-2 text-center flex flex-col items-center justify-center gap-3 transition-all active:scale-[0.99] ${
                          deckFlipped
                            ? 'surface-emerald border-[#16B887]/70'
                            : 'surface-lavender border-[#8157F5]/45 hover:border-[#8157F5]'
                        }`}
                      >
                        <span className="text-xs font-bold text-[#4E2BC4] dark:text-[#C5B3FF]">
                          {deckFlipped ? 'Answer (tap to flip back)' : 'Prompt (tap card to reveal answer)'}
                          {currentCard.intervalDays ? ` · Next interval: ${currentCard.intervalDays}d` : ''}
                        </span>
                        <p className="text-base sm:text-lg font-bold text-[#101B3D] dark:text-white max-w-lg leading-relaxed">
                          {deckFlipped ? currentCard.back : currentCard.front}
                        </p>
                        <span className="text-xs text-[#4263EB] dark:text-[#36C5F0] font-bold inline-flex items-center gap-1 pt-2">
                          <RotateCw className="w-3.5 h-3.5" />
                          Flip card
                        </span>
                      </button>

                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleCardDecision('review')}
                          className="min-h-[46px] px-4 py-2 rounded-xl border border-[#FFAA55] bg-[#FFAA55]/30 hover:bg-[#FFAA55]/45 text-[#7A3E08] dark:text-[#FFE0BD] text-sm font-bold transition-colors"
                        >
                          Review again (Today)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCardDecision('know')}
                          className="min-h-[46px] px-4 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E73] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                        >
                          <Check className="w-4 h-4" />
                          Know it (Schedule next)
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="py-10 px-6 rounded-3xl surface-emerald text-center space-y-4">
                      <h5 className="text-lg font-bold text-[#101B3D] dark:text-white">Revision queue complete!</h5>
                      <p className="text-sm text-[#0B6247] dark:text-[#96F3D8]">
                        You reviewed all due cards in this deck and updated their spaced repetition intervals.
                      </p>
                      <button
                        type="button"
                        onClick={handleRestartDeck}
                        className="min-h-[42px] px-5 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3454DB] text-white text-sm font-bold inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Review full deck again
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOOL 3: SUMMARY MAKER — Emerald Theme */}
      {activeTool === 'summary' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 surface-emerald rounded-3xl p-6 space-y-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B6E50] dark:text-[#65E5BD]">
                Emerald Revision Notes
              </p>
              <h3 className="text-lg font-bold text-[#101B3D] dark:text-white mt-0.5">Summary Maker</h3>
              <p className="text-xs text-[#0F5741] dark:text-[#A4ECDA] mt-0.5">
                Create crisp revision notes, exam takeaways, or key terms in English, Telugu, or Hindi.
              </p>
            </div>

            <LearningInputPanel
              subjects={subjects}
              subject={subject}
              onSubjectChange={setSubject}
              topic={topic}
              onTopicChange={setTopic}
              notes={notes}
              onNotesChange={setNotes}
              imagePreview={imagePreview}
              imageBase64={imageBase64}
              imageMimeType={imageMimeType}
              onImageChange={(p, b, m) => {
                setImagePreview(p);
                setImageBase64(b);
                setImageMimeType(m);
              }}
              useProvidedMaterial={useProvidedMaterial}
              onUseProvidedMaterialChange={setUseProvidedMaterial}
              inputMode={inputMode}
              onInputModeChange={setInputMode}
              preferredLanguage={preferredLanguage}
              onLanguageChange={onLanguageChange}
              sharedMaterial={sharedMaterial}
              onApplySharedMaterial={applySharedFromOtherScreen}
              compact
            />

            <div className="space-y-2 pt-2 border-t border-[#16B887]/25 dark:border-white/10">
              <label className="block text-xs font-semibold text-[#0F5741] dark:text-[#A4ECDA]">Summary style</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SUMMARY_FORMAT_OPTIONS.map((opt) => {
                  const active = summaryFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSummaryFormat(opt.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-[#16B887] text-[#101B3D] border-transparent font-bold shadow-xs'
                          : 'surface-input text-[#101B3D] dark:text-white hover:border-[#16B887]'
                      }`}
                    >
                      <span className="block text-xs font-bold">{opt.label}</span>
                      <span className={`block text-[11px] ${active ? 'text-[#0A3B2B]' : 'text-[#525E82] dark:text-[#A4B0D0]'}`}>
                        {opt.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={summaryLoading}
              onClick={() => handleGenerateSummary()}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#16B887] hover:bg-[#129E73] disabled:opacity-60 text-[#101B3D] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <FileText className="w-4 h-4" />
              {summaryLoading ? `Writing summary (${preferredLanguage})...` : 'Generate summary'}
            </button>

            {summaryError && (
              <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 space-y-2">
                <div className="flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{summaryError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateSummary()}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 surface-emerald rounded-3xl p-6 min-h-[420px] flex flex-col justify-between">
            {!summaryBody && summaryTerms.length === 0 ? (
              <div className="my-auto py-10 text-center max-w-md mx-auto space-y-3">
                <span className="w-12 h-12 rounded-2xl bg-[#16B887]/28 text-[#0A5740] dark:text-[#65E5BD] inline-flex items-center justify-center">
                  <FileText className="w-6 h-6" />
                </span>
                <h4 className="text-lg font-bold text-[#101B3D] dark:text-white">Clean, listenable study summaries</h4>
                <p className="text-sm text-[#0F5741] dark:text-[#A4ECDA]">
                  Generate short summaries, bullet notes, or key-term glossaries, listen with audio playback, or save them to review before exams.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#16B887]/25 dark:border-white/10 pb-4">
                  <div>
                    <p className="text-xs font-bold text-[#0B6E50] dark:text-[#65E5BD]">
                      {summaryBasis === 'provided_material' ? 'Based on your provided material' : 'General explanation'}
                      <span className="text-[#3C4B72] dark:text-[#A8B4D4] font-normal"> · {subject} · {preferredLanguage}</span>
                    </p>
                    <h4 className="text-xl font-bold text-[#101B3D] dark:text-white mt-0.5">{summaryTitle}</h4>
                    {summarySourceDesc && (
                      <p className="text-xs text-[#3C4B72] dark:text-[#A8B4D4] mt-0.5">{summarySourceDesc}</p>
                    )}
                  </div>
                  {isSpeechSynthesisSupported() && (
                    <button
                      type="button"
                      onClick={handleToggleSummarySpeech}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl surface-input text-xs font-bold text-[#0B6E50] dark:text-[#65E5BD] inline-flex items-center gap-1.5"
                    >
                      {speakingSummary ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      {speakingSummary ? 'Stop audio' : 'Listen'}
                    </button>
                  )}
                </div>

                {summaryBody && (
                  <div className="p-4 rounded-2xl surface-input text-sm sm:text-[15px] text-[#101B3D] dark:text-[#F1F3FA] leading-relaxed whitespace-pre-wrap">
                    {summaryBody}
                  </div>
                )}

                {summaryTerms.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <h5 className="text-sm font-bold text-[#101B3D] dark:text-white">Key terms &amp; definitions</h5>
                    <div className="space-y-2">
                      {summaryTerms.map((item, idx) => (
                        <div key={idx} className="p-3.5 rounded-2xl surface-input">
                          <p className="text-sm font-bold text-[#101B3D] dark:text-white">{item.term}</p>
                          <p className="text-xs sm:text-sm text-[#3C4B72] dark:text-[#B4C0DE] mt-0.5 leading-relaxed">
                            {item.definition}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#16B887]/25 dark:border-white/10">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="min-h-[40px] px-4 py-2 rounded-xl surface-input text-xs sm:text-sm font-bold text-[#101B3D] dark:text-white inline-flex items-center gap-1.5"
                  >
                    {copiedSummary ? <Check className="w-4 h-4 text-[#16B887]" /> : <Copy className="w-4 h-4" />}
                    {copiedSummary ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(summarySavedId)}
                    onClick={handleSaveSummary}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 ${
                      summarySavedId
                        ? 'bg-[#16B887]/30 border border-[#16B887] text-[#0B6247] dark:text-[#96F3D8]'
                        : 'bg-[#16B887] hover:bg-[#129E73] text-[#101B3D]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {summarySavedId ? 'Saved' : 'Save summary'}
                  </button>
                  <button
                    type="button"
                    disabled={summaryLoading}
                    onClick={() => {
                      const nextIdx =
                        (SUMMARY_FORMAT_OPTIONS.findIndex((o) => o.id === summaryFormat) + 1) %
                        SUMMARY_FORMAT_OPTIONS.length;
                      const nextFmt = SUMMARY_FORMAT_OPTIONS[nextIdx].id;
                      setSummaryFormat(nextFmt);
                      void handleGenerateSummary(nextFmt);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl surface-lavender text-[#4E2BC4] dark:text-[#D5C7FF] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Try another style
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOOL 4: AI DAILY CHALLENGES — Warm Orange Theme */}
      {activeTool === 'challenges' && (
        <div className="surface-orange rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#9A4E0B] dark:text-[#FFAA55]">
                Personalized micro-goals · Earn XP
              </p>
              <h3 className="text-lg font-bold text-[#101B3D] dark:text-white mt-0.5">AI Learning Challenges</h3>
              <p className="text-xs text-[#703C08] dark:text-[#FFD6AA] mt-0.5">
                Bite-sized daily challenges tailored to your subjects and weak topics. Completing each challenge adds real XP to your Level.
              </p>
            </div>
            <button
              type="button"
              disabled={challengesLoading}
              onClick={handleGenerateChallenges}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#FFAA55] to-[#FF8042] hover:opacity-95 disabled:opacity-60 text-[#101B3D] text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-xs"
            >
              <Sparkles className="w-4 h-4" />
              {challengesLoading ? 'Generating...' : 'Generate today’s challenges'}
            </button>
          </div>

          {challengesError && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
              {challengesError}
            </div>
          )}

          {todayChallenges.length === 0 ? (
            <div className="py-10 text-center space-y-3 border border-dashed border-[#FFAA55]/70 rounded-2xl surface-input">
              <Flame className="w-10 h-10 text-[#E07A18] dark:text-[#FFAA55] mx-auto" />
              <p className="text-sm text-[#703C08] dark:text-[#FFE0BD] max-w-md mx-auto">
                No AI learning challenges generated yet. Click <strong>Generate today’s challenges</strong> for 3 targeted 5-minute tasks.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-4">
              {todayChallenges.map((ch) => (
                <div
                  key={ch.id}
                  className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-colors ${
                    ch.completed
                      ? 'surface-emerald border-[#16B887]/60'
                      : 'surface-input'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-bold text-[#8157F5] dark:text-[#C5B3FF]">{ch.subject}</span>
                      <span className="font-bold text-[#9A4E0B] dark:text-[#FFAA55]">+{ch.xpReward} XP</span>
                    </div>
                    <h4 className={`text-base font-bold ${ch.completed ? 'line-through text-[#6B779A]' : 'text-[#101B3D] dark:text-white'}`}>
                      {ch.title}
                    </h4>
                    <p className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] leading-relaxed">{ch.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#101B3D]/8 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => onToggleDailyChallenge(ch.id, !ch.completed)}
                      className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                        ch.completed
                          ? 'bg-[#16B887] text-white'
                          : 'bg-[#4263EB] hover:bg-[#3454DB] text-white'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {ch.completed ? 'Completed' : 'Mark complete'}
                    </button>
                    {!ch.completed && (
                      <button
                        type="button"
                        onClick={() => {
                          setSubject(ch.subject);
                          setTopic(ch.topic || ch.title);
                          syncShared(ch.subject, ch.topic || ch.title);
                          onChangeTool(ch.kind === 'recall' ? 'flashcards' : 'quiz');
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl surface-lavender text-xs font-bold text-[#4E2BC4] dark:text-[#D5C7FF]"
                      >
                        Practice
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SAVED RESULTS — Color-Coded by Result Type */}
      {activeTool === 'results' && (
        <div className="surface-tinted rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#101B3D] dark:text-white">Saved Study Results</h3>
              <p className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] mt-0.5">
                Your saved quizzes, mock exams, flashcard decks, and summaries.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 p-1 surface-lavender rounded-xl">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'quiz', label: 'Quizzes' },
                  { id: 'flashcards', label: 'Flashcards' },
                  { id: 'summary', label: 'Summaries' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setResultsFilter(f.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                    resultsFilter === f.id
                      ? 'bg-[#8157F5] text-white shadow-xs'
                      : 'text-[#4E2BC4] dark:text-[#D5C7FF] hover:text-[#101B3D] dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredResults.length === 0 ? (
            <div className="py-10 text-center space-y-3 border border-dashed border-[#4263EB]/25 rounded-2xl surface-lavender">
              <p className="text-sm text-[#413970] dark:text-[#C8C2EC]">
                No saved study results yet. Complete a quiz, create flashcards, or save a summary to see it here.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {filteredResults.map((res) => {
                const knownCount = res.flashcards.filter((f) => f.mastery === 'know').length;
                const cardCls =
                  res.toolType === 'quiz'
                    ? 'surface-pink'
                    : res.toolType === 'flashcards'
                    ? 'surface-blue'
                    : 'surface-emerald';
                const btnCls =
                  res.toolType === 'quiz'
                    ? 'bg-[#C22D7B] text-white'
                    : res.toolType === 'flashcards'
                    ? 'bg-[#4263EB] text-white'
                    : 'bg-[#16B887] text-[#101B3D]';
                return (
                  <div
                    key={res.id}
                    className={`p-4 rounded-2xl ${cardCls} flex flex-col justify-between gap-3`}
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[#3C4B72] dark:text-[#B4C0DE] tabular-nums">
                        {res.toolType === 'quiz'
                          ? res.quizConfig.examMode
                            ? 'Timed Mock Exam'
                            : 'Quiz'
                          : res.toolType === 'flashcards'
                          ? 'Flashcards'
                          : 'Summary'}
                        <span aria-hidden="true"> · </span>
                        {res.subject}
                        <span aria-hidden="true"> · </span>
                        {res.basis === 'provided_material' ? 'From your material' : 'General topic'}
                      </p>
                      <h4 className="text-base font-bold text-[#101B3D] dark:text-white">{res.title}</h4>
                      <p className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] tabular-nums">
                        {res.toolType === 'quiz'
                          ? `Score ${res.quizConfig.score}/${res.quizConfig.totalQuestions} · ${res.quizConfig.difficulty || 'medium'}`
                          : res.toolType === 'flashcards'
                          ? `${res.flashcards.length} cards · ${knownCount} mastered`
                          : `${SUMMARY_FORMAT_OPTIONS.find((s) => s.id === res.summaryFormat)?.label || 'Summary'}`}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#101B3D]/10 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => reopenStudyResult(res)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold ${btnCls}`}
                      >
                        {res.toolType === 'quiz' ? 'Retake' : res.toolType === 'flashcards' ? 'Revise deck' : 'Open summary'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${res.title}`}
                        onClick={() => void onDeleteResult(res.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl surface-input text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
