import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  HelpCircle,
  Layers,
  Lightbulb,
  RefreshCw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { callLearnWithPip } from '../lib/aiClient';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../lib/speechHelper';
import type {
  LearningMessage,
  LearningSession,
  SharedLearningMaterial,
  StudyToolType,
  SupportedLanguage,
} from '../types/studySpark';
import { LearningInputPanel, type InputTab } from './LearningInputPanel';
import { PipIllustration } from './PipBrand';

interface Props {
  subjects: string[];
  studentLevel?: string;
  preferredLanguage: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  savedSessions: LearningSession[];
  sharedMaterial: SharedLearningMaterial;
  onUpdateSharedMaterial: (next: SharedLearningMaterial) => void;
  onSaveSession: (
    session: Omit<LearningSession, 'uid' | 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => Promise<void>;
  onOpenTool: (tool: StudyToolType) => void;
}

export function LearnWithPipView({
  subjects,
  studentLevel,
  preferredLanguage,
  onChangeLanguage,
  savedSessions,
  sharedMaterial,
  onUpdateSharedMaterial,
  onSaveSession,
  onOpenTool,
}: Props) {
  const [inputMode, setInputMode] = useState<InputTab>('text');
  const [subject, setSubject] = useState(sharedMaterial.subject || subjects[0] || 'General');
  const [topicInput, setTopicInput] = useState(sharedMaterial.topic || '');
  const [notesInput, setNotesInput] = useState(sharedMaterial.notes || '');
  const [imagePreview, setImagePreview] = useState(sharedMaterial.imagePreview || '');
  const [imageBase64, setImageBase64] = useState(sharedMaterial.imageBase64 || '');
  const [imageMimeType, setImageMimeType] = useState(sharedMaterial.imageMimeType || '');
  const [useProvidedMaterial, setUseProvidedMaterial] = useState(true);
  const [followupInput, setFollowupInput] = useState('');

  // Conversation state
  const [sessionId, setSessionId] = useState(() => `learn_${Date.now().toString(36)}`);
  const [isNewSession, setIsNewSession] = useState(true);
  const [activeTopic, setActiveTopic] = useState('');
  const [latestBasisLabel, setLatestBasisLabel] = useState('');
  const [messages, setMessages] = useState<LearningMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [lastActionPayload, setLastActionPayload] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (subjects.length > 0 && subject === 'General') {
      setSubject(subjects[0]);
    }
  }, [subjects]);

  const syncShared = (
    nextSubject = subject,
    nextTopic = activeTopic || topicInput,
    nextNotes = notesInput,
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

  const applySharedFromTools = () => {
    setSubject(sharedMaterial.subject || subjects[0] || 'General');
    setTopicInput(sharedMaterial.topic || '');
    setNotesInput(sharedMaterial.notes || '');
    setImagePreview(sharedMaterial.imagePreview || '');
    setImageBase64(sharedMaterial.imageBase64 || '');
    setImageMimeType(sharedMaterial.imageMimeType || '');
    if (sharedMaterial.notes.trim()) setInputMode('notes');
    else if (sharedMaterial.imageBase64) setInputMode('photo');
    else setInputMode('text');
  };

  const runLessonCall = async (
    action: 'explain' | 'another_way' | 'hint' | 'followup',
    customStudentMsg?: string
  ) => {
    const cleanTopic =
      activeTopic ||
      topicInput.trim() ||
      (notesInput.trim() ? 'Pasted study notes' : imageBase64 ? 'Photo doubt solver question' : '');

    if (!cleanTopic && !notesInput.trim() && !imageBase64) {
      setErrorMsg(
        'Please enter a topic or doubt, paste notes, snap/upload a textbook photo, or use voice first.'
      );
      return;
    }

    setErrorMsg('');
    setLoading(true);
    setLastActionPayload(() => () => runLessonCall(action, customStudentMsg));
    syncShared(subject, cleanTopic, notesInput, imagePreview, imageBase64, imageMimeType);

    const nextMessages = [...messages];
    if (customStudentMsg) {
      nextMessages.push({
        role: 'student',
        text: customStudentMsg,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      setMessages(nextMessages);
    } else if (messages.length === 0) {
      const openingParts: string[] = [];
      if (topicInput.trim()) openingParts.push(topicInput.trim());
      if (notesInput.trim()) {
        openingParts.push(`[Pasted notes: ${notesInput.trim().slice(0, 140)}${notesInput.trim().length > 140 ? '…' : ''}]`);
      }
      if (imageBase64) openingParts.push('[Photo of problem / textbook page attached]');
      nextMessages.push({
        role: 'student',
        text: openingParts.join('\n') || cleanTopic,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      setMessages(nextMessages);
      setActiveTopic(cleanTopic);
    }

    try {
      const res = await callLearnWithPip({
        subject,
        topic: cleanTopic,
        pastedNotes: notesInput.trim() || undefined,
        inputMode,
        useProvidedMaterial,
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
        history: nextMessages.map((m) => ({ role: m.role, text: m.text })),
        action,
        preferredLanguage,
        studentLevel,
      });

      setLatestBasisLabel(res.basisLabel);
      const updatedMsgs: LearningMessage[] = [
        ...nextMessages,
        {
          role: 'pip',
          text: res.text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ];
      setMessages(updatedMsgs);
      await onSaveSession(
        { id: sessionId, topic: cleanTopic, subject, inputMode, messages: updatedMsgs },
        isNewSession
      );
      setIsNewSession(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pip ran into an error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartNewLesson = () => {
    stopSpeaking();
    setSpeakingIdx(null);
    setSessionId(`learn_${Date.now().toString(36)}`);
    setIsNewSession(true);
    setActiveTopic('');
    setLatestBasisLabel('');
    setMessages([]);
    setTopicInput('');
    setNotesInput('');
    setImagePreview('');
    setImageBase64('');
    setImageMimeType('');
    setErrorMsg('');
  };

  const handleHandoffToTool = (tool: StudyToolType) => {
    syncShared(
      subject,
      activeTopic || topicInput.trim(),
      notesInput,
      imagePreview,
      imageBase64,
      imageMimeType
    );
    onOpenTool(tool);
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

  const canLaunchSubmit = Boolean(topicInput.trim() || notesInput.trim() || imageBase64);

  return (
    <div className="space-y-6">
      {/* Pip AI Companion Header Card — Light Lavender with purple & cyan highlights */}
      <div className="surface-lavender rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4">
          <PipIllustration size="md" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#5D33D1] dark:text-[#C5B3FF]">
              Pip AI Study Companion · Camera Doubt Solver · {preferredLanguage}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[#101B3D] dark:text-white tracking-tight mt-0.5 text-balance">
              “What are you learning today? You can type it, show me a photo, or tell me.”
            </h2>
            <p className="text-xs sm:text-sm text-[#413970] dark:text-[#C8C2EC] mt-1 max-w-2xl">
              Snap a textbook problem or paste notes for clear step-by-step explanations in English, Telugu, or Hindi with audio playback.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setInputMode('photo')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#36C5F0] hover:bg-[#22B3DF] text-[#101B3D] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs active:scale-[0.98]"
          >
            <Camera className="w-4 h-4" />
            Camera Doubt Solver
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleStartNewLesson}
              className="min-h-[42px] px-4 py-2 rounded-xl surface-input hover:border-[#8157F5] text-[#101B3D] dark:text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              New topic
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Light Blue Input Builder & Light Lavender Saved Lessons */}
        <div className="lg:col-span-5 space-y-5">
          <div className="surface-blue rounded-3xl p-5 sm:p-6 space-y-4">
            <LearningInputPanel
              subjects={subjects}
              subject={subject}
              onSubjectChange={setSubject}
              topic={topicInput}
              onTopicChange={setTopicInput}
              notes={notesInput}
              onNotesChange={setNotesInput}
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
              onLanguageChange={onChangeLanguage}
              sharedMaterial={sharedMaterial}
              onApplySharedMaterial={applySharedFromTools}
            />

            <button
              type="button"
              disabled={loading || !canLaunchSubmit}
              onClick={() => runLessonCall('explain')}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#4263EB] to-[#8157F5] hover:opacity-95 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
            >
              <Send className="w-4 h-4" />
              {loading ? `Pip is thinking (${preferredLanguage})...` : `Solve & explain in ${preferredLanguage}`}
            </button>

            <div className="pt-2 border-t border-[#4263EB]/15 dark:border-white/10 space-y-2">
              <p className="text-xs font-bold text-[#3C4B72] dark:text-[#A8B4D4]">
                Or turn this topic directly into practice:
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleHandoffToTool('quiz')}
                  className="min-h-[38px] px-2 py-1.5 rounded-xl border border-[#F5A1CB]/70 bg-[#FCE9F3] dark:bg-[#2B1527] hover:opacity-90 text-xs font-bold text-[#9B1E5C] dark:text-[#FAC4E1] inline-flex items-center justify-center gap-1"
                >
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  Quiz
                </button>
                <button
                  type="button"
                  onClick={() => handleHandoffToTool('flashcards')}
                  className="min-h-[38px] px-2 py-1.5 rounded-xl border border-[#8157F5]/35 bg-[#EDE8FF] dark:bg-[#1D1742] hover:opacity-90 text-xs font-bold text-[#4E2BC4] dark:text-[#D5C7FF] inline-flex items-center justify-center gap-1"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  Cards
                </button>
                <button
                  type="button"
                  onClick={() => handleHandoffToTool('summary')}
                  className="min-h-[38px] px-2 py-1.5 rounded-xl border border-[#16B887]/40 bg-[#E2FAF1] dark:bg-[#0E2B25] hover:opacity-90 text-xs font-bold text-[#0D6C4F] dark:text-[#86EED0] inline-flex items-center justify-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  Summary
                </button>
              </div>
            </div>
          </div>

          {/* Recent lessons */}
          {savedSessions.length > 0 && (
            <div className="surface-lavender rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#101B3D] dark:text-white">Saved Pip lessons</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {savedSessions.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      stopSpeaking();
                      setSpeakingIdx(null);
                      setSessionId(s.id);
                      setIsNewSession(false);
                      setActiveTopic(s.topic);
                      setTopicInput(s.topic);
                      setSubject(s.subject);
                      setMessages(s.messages);
                      setLatestBasisLabel('');
                    }}
                    className="w-full text-left p-3 rounded-2xl surface-input hover:border-[#8157F5] transition-colors"
                  >
                    <p className="text-xs font-bold text-[#101B3D] dark:text-white truncate">{s.topic}</p>
                    <p className="text-[11px] text-[#525E82] dark:text-[#A4B0D0] mt-0.5 tabular-nums">
                      {s.subject} · {s.messages.length} messages
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Tinted Conversation Canvas with Electric Blue student bubbles & Light Lavender Pip replies */}
        <div className="lg:col-span-7 surface-tinted rounded-3xl p-6 space-y-5 min-h-[460px] flex flex-col justify-between">
          {messages.length === 0 ? (
            <div className="my-auto py-10 px-6 text-center max-w-md mx-auto space-y-3 surface-lavender rounded-3xl">
              <PipIllustration size="lg" className="mx-auto" />
              <h3 className="text-lg font-bold text-[#101B3D] dark:text-white">Ready to solve any doubt</h3>
              <p className="text-sm text-[#413970] dark:text-[#C8C2EC] leading-relaxed">
                Type a question, paste notes, snap a textbook problem with the Camera Doubt Solver, or speak in English, Telugu, or Hindi. Pip breaks it down step by step.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#4263EB]/15 dark:border-white/10 pb-3">
                  <div>
                    <span className="text-xs font-semibold text-[#5D33D1] dark:text-[#C5B3FF]">
                      {subject}
                      {latestBasisLabel ? ` · ${latestBasisLabel}` : ''}
                      {` · ${preferredLanguage}`}
                    </span>
                    <h3 className="text-base font-bold text-[#101B3D] dark:text-white">{activeTopic || 'Current lesson'}</h3>
                  </div>
                </div>

                {/* Messages */}
                <div className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
                  {messages.map((msg, i) => (
                    <div
                      key={i}
                      className={`flex gap-3 ${msg.role === 'student' ? 'justify-end' : 'justify-start'}`}
                    >
                      {msg.role === 'pip' && <PipIllustration size="sm" />}
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          msg.role === 'student'
                            ? 'bg-gradient-to-r from-[#4263EB] to-[#6348EB] text-white shadow-sm'
                            : 'surface-lavender text-[#101B3D] dark:text-[#F1F3FA]'
                        }`}
                      >
                        <p>{msg.text}</p>
                        {msg.role === 'pip' && isSpeechSynthesisSupported() && (
                          <button
                            type="button"
                            onClick={() => handleToggleSpeech(i, msg.text)}
                            className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#4263EB] dark:text-[#36C5F0] hover:underline"
                          >
                            {speakingIdx === i ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            {speakingIdx === i ? 'Stop listening' : `Listen in ${preferredLanguage}`}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Quick tutoring follow-ups + color-coded tool handoffs */}
                <div className="flex flex-wrap gap-2 pt-3 border-t border-[#4263EB]/15 dark:border-white/10">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => runLessonCall('another_way', 'Can you explain that another way?')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl surface-blue hover:opacity-90 text-xs font-bold text-[#1A357A] dark:text-[#C9E2FF] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#4263EB] dark:text-[#36C5F0]" />
                    Explain simpler
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => runLessonCall('hint', 'Give me a small hint for the next step.')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl surface-orange hover:opacity-90 text-xs font-bold text-[#7A3E08] dark:text-[#FFE0BD] inline-flex items-center gap-1.5"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-[#C96B16] dark:text-[#FFAA55]" />
                    Give me a hint
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHandoffToTool('quiz')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl surface-pink hover:opacity-90 text-xs font-bold text-[#9B1E5C] dark:text-[#FAC4E1] inline-flex items-center gap-1.5"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Practice Quiz
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHandoffToTool('flashcards')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl surface-lavender hover:opacity-90 text-xs font-bold text-[#4E2BC4] dark:text-[#D5C7FF] inline-flex items-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Make Flashcards
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHandoffToTool('summary')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl surface-emerald hover:opacity-90 text-xs font-bold text-[#0D6C4F] dark:text-[#86EED0] inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Make Summary
                  </button>
                </div>
              </div>

              {/* Follow-up input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const txt = followupInput.trim();
                  if (!txt || loading) return;
                  setFollowupInput('');
                  void runLessonCall('followup', txt);
                }}
                className="flex gap-2 pt-3 border-t border-[#4263EB]/15 dark:border-white/10"
              >
                <input
                  type="text"
                  value={followupInput}
                  onChange={(e) => setFollowupInput(e.target.value)}
                  placeholder={`Ask a follow-up question in ${preferredLanguage}...`}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white placeholder:text-[#6B779A] dark:placeholder:text-[#8E9BBF] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                />
                <button
                  type="submit"
                  disabled={loading || !followupInput.trim()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#4263EB] to-[#8157F5] hover:opacity-95 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center gap-1.5 shrink-0 shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Send
                </button>
              </form>
            </>
          )}

          {errorMsg && (
            <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-rose-800 dark:text-rose-200">{errorMsg}</p>
              {lastActionPayload && (
                <button
                  type="button"
                  onClick={() => lastActionPayload()}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
