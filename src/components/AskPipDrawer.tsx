import React, { useState } from 'react';
import { Calendar, Compass, FileText, Globe, HelpCircle, Layers, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { callAskPipAssistant } from '../lib/aiClient';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../lib/speechHelper';
import type {
  SharedLearningMaterial,
  StudyToolType,
  SupportedLanguage,
  TimetableTask,
  UserProfile,
} from '../types/studySpark';
import { PipIllustration } from './PipBrand';

interface Props {
  open: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  timetableTasks: TimetableTask[];
  sharedMaterial: SharedLearningMaterial;
  preferredLanguage: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onOpenTool: (tool: StudyToolType) => void;
}

type Intent = 'explain' | 'quiz_idea' | 'flashcards_idea' | 'summary_idea' | 'plan' | 'restart' | 'chat';

interface ChatItem {
  role: 'student' | 'pip';
  text: string;
}

const LANGUAGES: SupportedLanguage[] = ['English', 'Telugu', 'Hindi'];

export function AskPipDrawer({
  open,
  onClose,
  profile,
  timetableTasks,
  sharedMaterial,
  preferredLanguage,
  onChangeLanguage,
  onOpenTool,
}: Props) {
  const [intent, setIntent] = useState<Intent>('chat');
  const [input, setInput] = useState('');
  const [includeCurrentMaterial, setIncludeCurrentMaterial] = useState(true);
  const [history, setHistory] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [lastRequest, setLastRequest] = useState<(() => Promise<void>) | null>(null);

  if (!open) return null;

  const hasCurrentMaterial = Boolean(
    sharedMaterial.topic.trim() || sharedMaterial.notes.trim() || sharedMaterial.imageBase64
  );

  const buildRelevantContext = (chosenIntent: Intent) => {
    const ctx: {
      subject?: string;
      educationLabel?: string;
      timetableSummary?: string;
      currentTopic?: string;
      currentNotes?: string;
      imageBase64?: string;
      imageMimeType?: string;
    } = {};

    if (profile?.subjects[0]) {
      ctx.subject = sharedMaterial.subject || profile.subjects[0];
    }
    if (profile) {
      ctx.educationLabel =
        profile.educationTrack === 'intermediate'
          ? `Intermediate ${profile.intermediateYear === 'second_year' ? '2nd Year' : '1st Year'} ${profile.intermediateStream}`
          : profile.customCourseOrExam || profile.customEducationType || 'Student';
    }

    if (chosenIntent === 'plan' || chosenIntent === 'restart') {
      const relevant = timetableTasks
        .filter((t) => t.status !== 'completed' && t.kind !== 'break')
        .slice(0, 6)
        .map((t) => `${t.day} ${t.startTime} (${t.durationMinutes}m): ${t.title} [${t.status}]`)
        .join('\n');
      if (relevant) ctx.timetableSummary = relevant;
    }

    if (includeCurrentMaterial && hasCurrentMaterial) {
      if (sharedMaterial.topic.trim()) ctx.currentTopic = sharedMaterial.topic.trim();
      if (sharedMaterial.notes.trim()) ctx.currentNotes = sharedMaterial.notes.trim();
      if (sharedMaterial.imageBase64) {
        ctx.imageBase64 = sharedMaterial.imageBase64;
        ctx.imageMimeType = sharedMaterial.imageMimeType || 'image/jpeg';
      }
    }

    return ctx;
  };

  const sendMessage = async (msgText: string, chosenIntent: Intent = intent) => {
    if (!msgText.trim() || loading) return;
    const clean = msgText.trim();
    setInput('');
    setErrorMsg('');
    setLoading(true);
    setLastRequest(() => () => sendMessage(clean, chosenIntent));

    const nextHistory: ChatItem[] = [...history, { role: 'student', text: clean }];
    setHistory(nextHistory);

    try {
      const res = await callAskPipAssistant({
        intent: chosenIntent,
        message: clean,
        history: nextHistory,
        preferredLanguage,
        context: buildRelevantContext(chosenIntent),
      });
      setHistory((prev) => [...prev, { role: 'pip', text: res.text }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pip could not reply right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSpeech = (idx: number, text: string) => {
    if (speakingIdx === idx) {
      stopSpeaking();
      setSpeakingIdx(null);
      return;
    }
    speakText(
      text,
      preferredLanguage,
      () => setSpeakingIdx(idx),
      () => setSpeakingIdx(null)
    );
  };

  const quickActions: Array<{
    id: Intent;
    label: string;
    prompt: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'explain',
      label: 'Explain a topic',
      prompt: sharedMaterial.topic.trim()
        ? `Can you explain "${sharedMaterial.topic.trim()}" in clear steps?`
        : `Can you explain a core idea from ${profile?.subjects[0] || 'my subjects'} in clear steps?`,
      icon: Sparkles,
    },
    {
      id: 'quiz_idea',
      label: 'Quick practice Qs',
      prompt: sharedMaterial.topic.trim()
        ? `Give me 2 quick practice questions on "${sharedMaterial.topic.trim()}".`
        : `Give me 2 quick practice questions on ${profile?.subjects[0] || 'what I am studying'}.`,
      icon: HelpCircle,
    },
    {
      id: 'flashcards_idea',
      label: 'Flashcard prompts',
      prompt: 'Suggest 3 strong question-and-answer flashcard prompts for active recall.',
      icon: Layers,
    },
    {
      id: 'summary_idea',
      label: 'Short recap',
      prompt: hasCurrentMaterial
        ? 'Give me a crisp bullet recap of the current topic or notes I shared.'
        : 'What is a simple way to summarise a chapter before an exam?',
      icon: FileText,
    },
    {
      id: 'plan',
      label: 'Plan next session',
      prompt: 'Look at my upcoming timetable blocks and suggest how to tackle my next session.',
      icon: Calendar,
    },
    {
      id: 'restart',
      label: 'Help me restart',
      prompt: 'I feel stuck right now. Help me pick one tiny step to restart calmly.',
      icon: Compass,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#101B3D]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Ask Pip AI Study Assistant"
    >
      <div className="w-full max-w-md bg-[#F1F3FA] dark:bg-[#0B1228] h-full flex flex-col border-l border-[#4263EB]/20 dark:border-white/10 shadow-2xl animate-drawer-in">
        {/* Deep Royal Navy Header */}
        <div className="px-5 py-4 safe-top bg-[#101B3D] text-white border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PipIllustration size="sm" />
            <div>
              <h2 className="text-base font-bold text-white">Ask Pip</h2>
              <p className="text-xs text-[#36C5F0] font-medium">24/7 AI tutor · {preferredLanguage}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-white/10 border border-white/15">
              <Globe className="w-3.5 h-3.5 text-[#36C5F0] ml-1.5" />
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onChangeLanguage(lang)}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all ${
                    preferredLanguage === lang
                      ? 'bg-[#4263EB] text-white shadow-xs'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {lang.slice(0, 2)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onClose();
              }}
              aria-label="Close Ask Pip"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/85 hover:text-white hover:bg-white/20 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Light Lavender Quick Mode Bar & Color-Coded Direct Tool Links */}
        <div className="p-4 surface-lavender border-x-0 border-t-0 rounded-none space-y-3">
          {hasCurrentMaterial && (
            <label className="flex items-center gap-2 text-xs font-medium text-[#3C2F70] dark:text-[#D5C7FF] cursor-pointer">
              <input
                type="checkbox"
                checked={includeCurrentMaterial}
                onChange={(e) => setIncludeCurrentMaterial(e.target.checked)}
                className="w-4 h-4 accent-[#4263EB]"
              />
              <span>
                Include current topic/notes
                {sharedMaterial.topic.trim() ? ` (${sharedMaterial.topic.trim().slice(0, 28)})` : ''}
              </span>
            </label>
          )}

          <div className="flex flex-wrap gap-1.5">
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              const active = intent === qa.id;
              return (
                <button
                  key={qa.id}
                  type="button"
                  onClick={() => {
                    setIntent(qa.id);
                    void sendMessage(qa.prompt, qa.id);
                  }}
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all active:scale-[0.98] ${
                    active
                      ? 'bg-[#4263EB] text-white border-transparent shadow-xs'
                      : 'surface-input text-[#101B3D] dark:text-white hover:border-[#8157F5]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {qa.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#8157F5]/20 text-xs">
            <span className="text-[#4B3F7D] dark:text-[#C5B3FF] font-semibold">Open tool:</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTool('quiz');
              }}
              className="font-bold text-[#AD2068] dark:text-[#F5A1CB] hover:underline"
            >
              Quiz &amp; Mock Exam
            </button>
            <span aria-hidden="true" className="text-[#8157F5]">·</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTool('flashcards');
              }}
              className="font-bold text-[#2F4FD1] dark:text-[#36C5F0] hover:underline"
            >
              Flashcards
            </button>
            <span aria-hidden="true" className="text-[#8157F5]">·</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTool('summary');
              }}
              className="font-bold text-[#0E835F] dark:text-[#16B887] hover:underline"
            >
              Summary
            </button>
          </div>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {history.length === 0 ? (
            <div className="surface-blue rounded-2xl p-5 space-y-2 text-sm text-[#2A3B6A] dark:text-[#DCE8FF]">
              <p className="font-bold text-[#101B3D] dark:text-white">Hi! I’m Pip.</p>
              <p>
                Ask me any doubt in English, Telugu, or Hindi, tap a prompt above, or jump straight into Quiz Maker, Flashcards, or Summary Maker.
              </p>
            </div>
          ) : (
            history.map((item, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                  item.role === 'student'
                    ? 'bg-gradient-to-r from-[#4263EB] to-[#6348EB] text-white ml-8 shadow-sm'
                    : 'surface-lavender text-[#101B3D] dark:text-[#F1F3FA] mr-4'
                }`}
              >
                <p>{item.text}</p>
                {item.role === 'pip' && isSpeechSynthesisSupported() && (
                  <button
                    type="button"
                    onClick={() => handleToggleSpeech(idx, item.text)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#4263EB] dark:text-[#36C5F0] hover:underline"
                  >
                    {speakingIdx === idx ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {speakingIdx === idx ? 'Stop audio' : 'Listen'}
                  </button>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="surface-blue p-3.5 rounded-2xl text-xs font-semibold text-[#1A357A] dark:text-[#C9E2FF] mr-4">
              Pip is thinking in {preferredLanguage}...
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200"
            >
              <span>{errorMsg}</span>
              {lastRequest && (
                <button
                  type="button"
                  onClick={() => lastRequest()}
                  className="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input, intent);
          }}
          className="p-4 safe-bottom surface-lavender border-x-0 border-b-0 rounded-none flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask Pip in ${preferredLanguage}...`}
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white placeholder:text-[#6B779A] dark:placeholder:text-[#8E9BBF] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#4263EB] to-[#8157F5] hover:opacity-95 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center gap-1.5 shrink-0 shadow-xs active:scale-[0.98]"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
