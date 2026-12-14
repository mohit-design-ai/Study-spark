import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  Edit3,
  Kanban,
  Layers,
  Plus,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  FiveSState,
  KaizenEntry,
  KaizenState,
  KanbanCard,
  TimetableTask,
} from '../types/studySpark';

export type StudyMethodTab = 'kaizen' | 'fives' | 'kanban';

interface Props {
  subjects: string[];
  timetableTasks: TimetableTask[];
  kaizen: KaizenState;
  kaizenEntries: KaizenEntry[];
  fiveS: FiveSState;
  kanbanCards: KanbanCard[];
  initialTab?: StudyMethodTab;
  allowedTabs?: StudyMethodTab[];
  onSaveKaizen: (next: KaizenState, addEntry?: Omit<KaizenEntry, 'id' | 'uid' | 'createdAt'>) => Promise<void>;
  onCompleteKaizenStep: (next: KaizenState) => Promise<void>;
  onSaveFiveS: (next: FiveSState) => Promise<void>;
  onCreateKanban: (card: Omit<KanbanCard, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateKanban: (
    cardId: string,
    patch: Partial<Pick<KanbanCard, 'title' | 'subject' | 'dueDate' | 'column' | 'linkedTimetableTaskId'>>
  ) => Promise<void>;
  onDeleteKanban: (cardId: string) => Promise<void>;
}

const FIVE_S_ITEMS: Array<{
  key: keyof Pick<FiveSState, 'seiri' | 'seiton' | 'seiso' | 'seiketsu' | 'shitsuke'>;
  term: string;
  meaning: string;
  detail: string;
}> = [
  { key: 'seiri', term: 'Seiri (Sort)', meaning: 'Remove clutter', detail: 'Sort unnecessary papers, old tabs, or scattered notes out of sight.' },
  { key: 'seiton', term: 'Seiton (Set in Order)', meaning: 'Arrange materials', detail: 'Keep only the textbook, notebook, and pen needed for the next task within reach.' },
  { key: 'seiso', term: 'Seiso (Shine)', meaning: 'Tidy your space', detail: 'Wipe the desk, close unused browser windows, and clear notifications.' },
  { key: 'seiketsu', term: 'Seiketsu (Standardize)', meaning: 'Simple routine', detail: 'Create a 2-minute desk reset routine before opening Study Spark.' },
  { key: 'shitsuke', term: 'Shitsuke (Sustain)', meaning: 'Keep it manageable', detail: 'Practise repeating the light reset daily without perfectionism.' },
];

function splitTopicFromTitle(rawTitle: string): { topic: string; title: string } {
  const match = rawTitle.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (match) {
    return { topic: match[1].trim(), title: match[2].trim() };
  }
  return { topic: '', title: rawTitle };
}

function combineTopicAndTitle(topic: string, title: string): string {
  const cleanTitle = title.trim();
  const cleanTopic = topic.trim().replace(/[\[\]]/g, '');
  return cleanTopic ? `[${cleanTopic}] ${cleanTitle}` : cleanTitle;
}

export function StudyMethodsView({
  subjects,
  timetableTasks,
  kaizen,
  kaizenEntries,
  fiveS,
  kanbanCards,
  initialTab = 'kaizen',
  allowedTabs = ['kaizen', 'fives', 'kanban'],
  onSaveKaizen,
  onCompleteKaizenStep,
  onSaveFiveS,
  onCreateKanban,
  onUpdateKanban,
  onDeleteKanban,
}: Props) {
  const effectiveDefault = allowedTabs.includes(initialTab) ? initialTab : allowedTabs[0] || 'kaizen';
  const [activeTab, setActiveTab] = useState<StudyMethodTab>(effectiveDefault);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Kaizen form state
  const [todayGoal, setTodayGoal] = useState(kaizen.todayGoal);
  const [bigTask, setBigTask] = useState(kaizen.bigTask);
  const [firstTinyStep, setFirstTinyStep] = useState(kaizen.firstTinyStep);
  const [whatWorked, setWhatWorked] = useState(kaizen.whatWorked);
  const [nextSmallChange, setNextSmallChange] = useState(kaizen.nextSmallChange);
  const [stepDoneToday, setStepDoneToday] = useState(false);
  const [savingKaizen, setSavingKaizen] = useState(false);

  // 5S state
  const [fiveSNotes, setFiveSNotes] = useState(fiveS.notes);
  const [savingFiveS, setSavingFiveS] = useState(false);

  // Kanban form state
  const [cardTitle, setCardTitle] = useState('');
  const [cardSubject, setCardSubject] = useState(subjects[0] || 'General');
  const [cardTopic, setCardTopic] = useState('');
  const [cardDueDate, setCardDueDate] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editDueDate, setEditDueDate] = useState('');

  useEffect(() => {
    if (!allowedTabs.includes(activeTab) && allowedTabs[0]) {
      setActiveTab(allowedTabs[0]);
    }
  }, [allowedTabs, activeTab]);

  useEffect(() => {
    setTodayGoal(kaizen.todayGoal);
    setBigTask(kaizen.bigTask);
    setFirstTinyStep(kaizen.firstTinyStep);
    setWhatWorked(kaizen.whatWorked);
    setNextSmallChange(kaizen.nextSmallChange);
  }, [kaizen]);

  useEffect(() => {
    setFiveSNotes(fiveS.notes);
  }, [fiveS.notes]);

  useEffect(() => {
    if (subjects.length > 0 && cardSubject === 'General') {
      setCardSubject(subjects[0]);
    }
  }, [subjects]);

  const handleMarkFirstStepComplete = async () => {
    setErrorMsg('');
    if (!firstTinyStep.trim() && !todayGoal.trim()) {
      setErrorMsg('Enter today’s small improvement or first tiny step before marking it complete.');
      return;
    }
    setSavingKaizen(true);
    try {
      const nextState: KaizenState = {
        uid: kaizen.uid,
        todayGoal: todayGoal.trim(),
        bigTask: bigTask.trim(),
        firstTinyStep: firstTinyStep.trim() || todayGoal.trim(),
        whatWorked: whatWorked.trim(),
        nextSmallChange: nextSmallChange.trim(),
        reflectionsCount: kaizen.reflectionsCount,
      };
      await onCompleteKaizenStep(nextState);
      setStepDoneToday(true);
      setNotice('First tiny step marked complete and added to your Progress. Note what worked below whenever ready.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your Kaizen step.');
    } finally {
      setSavingKaizen(false);
    }
  };

  const handleSaveKaizen = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavingKaizen(true);
    try {
      const hasReflection = whatWorked.trim().length > 0 || nextSmallChange.trim().length > 0;
      const nextState: KaizenState = {
        uid: kaizen.uid,
        todayGoal: todayGoal.trim(),
        bigTask: bigTask.trim(),
        firstTinyStep: firstTinyStep.trim(),
        whatWorked: whatWorked.trim(),
        nextSmallChange: nextSmallChange.trim(),
        reflectionsCount: hasReflection ? kaizen.reflectionsCount + 1 : kaizen.reflectionsCount,
      };
      await onSaveKaizen(
        nextState,
        hasReflection
          ? {
              todayGoal: todayGoal.trim() || 'Daily step',
              firstTinyStep: firstTinyStep.trim() || 'Started small',
              whatWorked: whatWorked.trim(),
              nextSmallChange: nextSmallChange.trim(),
            }
          : undefined
      );
      setNotice(hasReflection ? 'Kaizen step and reflection saved.' : 'Kaizen plan saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your Kaizen reflection.');
    } finally {
      setSavingKaizen(false);
    }
  };

  const toggleFiveSItem = async (
    key: keyof Pick<FiveSState, 'seiri' | 'seiton' | 'seiso' | 'seiketsu' | 'shitsuke'>
  ) => {
    setErrorMsg('');
    try {
      const next: FiveSState = {
        ...fiveS,
        [key]: !fiveS[key],
        notes: fiveSNotes,
      };
      await onSaveFiveS(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update 5S checklist.');
    }
  };

  const completeFiveSCycle = async () => {
    setErrorMsg('');
    setSavingFiveS(true);
    try {
      await onSaveFiveS({
        ...fiveS,
        seiri: true,
        seiton: true,
        seiso: true,
        seiketsu: true,
        shitsuke: true,
        notes: fiveSNotes.trim(),
        completedCycles: fiveS.completedCycles + 1,
      });
      setNotice('5S study-space reset logged.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not complete 5S reset.');
    } finally {
      setSavingFiveS(false);
    }
  };

  const resetFiveSChecklist = async () => {
    setErrorMsg('');
    try {
      await onSaveFiveS({
        ...fiveS,
        seiri: false,
        seiton: false,
        seiso: false,
        seiketsu: false,
        shitsuke: false,
        notes: fiveSNotes.trim(),
      });
      setNotice('5S checklist cleared for your next study reset.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reset 5S checklist.');
    }
  };

  const handleAddKanban = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!cardTitle.trim()) return;
    try {
      await onCreateKanban({
        title: combineTopicAndTitle(cardTopic, cardTitle),
        subject: cardSubject.trim() || 'General',
        dueDate: cardDueDate,
        column: 'todo',
        linkedTimetableTaskId: linkedTaskId,
      });
      setCardTitle('');
      setCardTopic('');
      setCardDueDate('');
      setLinkedTaskId('');
      setNotice('Added task to Kanban board.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add Kanban task.');
    }
  };

  const handleImportFromTimetable = async (tt: TimetableTask) => {
    setErrorMsg('');
    try {
      await onCreateKanban({
        title: tt.title,
        subject: tt.subject,
        dueDate: tt.day,
        column: tt.status === 'completed' ? 'done' : 'todo',
        linkedTimetableTaskId: tt.id,
      });
      setNotice(`Added "${tt.title}" from your timetable.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not import timetable task.');
    }
  };

  const saveCardEdit = async (cardId: string) => {
    setErrorMsg('');
    if (!editTitle.trim()) return;
    try {
      await onUpdateKanban(cardId, {
        title: combineTopicAndTitle(editTopic, editTitle),
        subject: editSubject.trim() || 'General',
        dueDate: editDueDate,
      });
      setEditingCardId(null);
      setNotice('Updated Kanban task.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update Kanban task.');
    }
  };

  const handleMoveCard = async (cardId: string, nextColumn: 'todo' | 'doing' | 'done') => {
    setErrorMsg('');
    try {
      await onUpdateKanban(cardId, { column: nextColumn });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not move Kanban task.');
    }
  };

  const fiveSCheckedCount = FIVE_S_ITEMS.filter((i) => fiveS[i.key]).length;
  const showTabBar = allowedTabs.length > 1;

  const singleHeader =
    activeTab === 'kaizen'
      ? {
          eyebrow: 'Kaizen method',
          title: 'Daily 1% small improvement & reflection',
          subtitle: 'Break heavy topics into one tiny first step, mark it done, and track what worked.',
          cls: 'surface-orange',
        }
      : activeTab === 'fives'
      ? {
          eyebrow: '5S method',
          title: 'Study space & digital desk reset',
          subtitle: 'Run through Sort, Set in Order, Shine, Standardize, and Sustain before deep focus.',
          cls: 'surface-emerald',
        }
      : {
          eyebrow: 'Kanban method',
          title: 'Visual study task board',
          subtitle: 'Organise chapters, homework, and timetable tasks across To do, Doing, and Done.',
          cls: 'surface-lavender',
        };

  return (
    <div className="space-y-6">
      {showTabBar ? (
        <div className="surface-hero-navy rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#36C5F0]">
              Japanese-inspired study methods
            </p>
            <h2 className="text-2xl font-bold text-white tracking-tight mt-0.5">
              Calm habits &amp; visual workflow
            </h2>
            <p className="text-sm text-[#D1DCFA] mt-1 max-w-2xl">
              Practical, interactive tools to make starting easier, keep your study space clear, and move tasks from To do to Done.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1.5 bg-[#0B1228]/65 border border-white/15 rounded-xl">
            {[
              { id: 'kaizen' as const, label: 'Kaizen', icon: Sparkles, activeCls: 'bg-[#FFAA55] text-[#101B3D]' },
              { id: 'fives' as const, label: '5S Space', icon: Layers, activeCls: 'bg-[#16B887] text-[#101B3D]' },
              { id: 'kanban' as const, label: 'Kanban', icon: Kanban, activeCls: 'bg-[#8157F5] text-white' },
            ]
              .filter((tab) => allowedTabs.includes(tab.id))
              .map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      active ? tab.activeCls : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
          </div>
        </div>
      ) : (
        <div className={`${singleHeader.cls} rounded-3xl p-6`}>
          <p className="text-xs font-bold uppercase tracking-wider text-[#4E2BC4] dark:text-[#C5B3FF]">
            {singleHeader.eyebrow}
          </p>
          <h3 className="text-xl font-bold text-[#101B3D] dark:text-white tracking-tight mt-0.5">
            {singleHeader.title}
          </h3>
          <p className="text-sm text-[#3C4B72] dark:text-[#B4C0DE] mt-1">{singleHeader.subtitle}</p>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-900 dark:text-rose-200"
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="text-xs font-semibold underline whitespace-nowrap">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between px-4 py-3 rounded-2xl surface-emerald text-sm font-medium text-[#0B6247] dark:text-[#96F3D8]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-xs font-bold underline whitespace-nowrap">
            Dismiss
          </button>
        </div>
      )}

      {/* KAIZEN — Warm Orange Form + Light Lavender Saved Reflections */}
      {activeTab === 'kaizen' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveKaizen} className="lg:col-span-2 surface-orange rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#101B3D] dark:text-white">
                  Kaizen: one small improvement today
                </h3>
                <p className="text-sm text-[#703C08] dark:text-[#FFD6AA] mt-0.5">
                  Shrink an intimidating task into a small first step, mark it done, and note what worked.
                </p>
              </div>
              {stepDoneToday && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B6247] dark:text-[#65E5BD] surface-emerald px-3 py-1 rounded-xl">
                  <CheckCircle2 className="w-4 h-4" />
                  First step completed
                </span>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1" htmlFor="kaizen-goal">
                  One achievable improvement for today
                </label>
                <input
                  id="kaizen-goal"
                  type="text"
                  value={todayGoal}
                  onChange={(e) => setTodayGoal(e.target.value)}
                  placeholder="e.g. Solve 3 practice problems before checking my phone"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1" htmlFor="kaizen-big">
                    Large task that feels heavy
                  </label>
                  <input
                    id="kaizen-big"
                    type="text"
                    value={bigTask}
                    onChange={(e) => setBigTask(e.target.value)}
                    placeholder="e.g. Revise Thermodynamics Chapter 4"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1" htmlFor="kaizen-first">
                    First tiny step (under 5 minutes)
                  </label>
                  <input
                    id="kaizen-first"
                    type="text"
                    value={firstTinyStep}
                    onChange={(e) => {
                      setFirstTinyStep(e.target.value);
                      if (stepDoneToday) setStepDoneToday(false);
                    }}
                    placeholder="e.g. Write the 3 main equations on paper"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl surface-emerald flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#0F5741] dark:text-[#A4ECDA]">
                  <p className="font-bold text-[#101B3D] dark:text-white">Did you finish your small first step?</p>
                  <p>Marking it complete saves your step and advances your Flight Path progress.</p>
                </div>
                <button
                  type="button"
                  disabled={savingKaizen}
                  onClick={handleMarkFirstStepComplete}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 active:scale-[0.98] ${
                    stepDoneToday
                      ? 'bg-[#16B887] text-white'
                      : 'bg-[#4263EB] hover:bg-[#3454DB] text-white'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {stepDoneToday ? 'Step completed' : 'Mark step complete'}
                </button>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1" htmlFor="kaizen-worked">
                  What worked?
                </label>
                <textarea
                  id="kaizen-worked"
                  rows={3}
                  value={whatWorked}
                  onChange={(e) => setWhatWorked(e.target.value)}
                  placeholder="e.g. Starting with 3 equations removed my hesitation."
                  className="w-full px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1" htmlFor="kaizen-next">
                  What small change will I try next?
                </label>
                <textarea
                  id="kaizen-next"
                  rows={3}
                  value={nextSmallChange}
                  onChange={(e) => setNextSmallChange(e.target.value)}
                  placeholder="e.g. Keep my formula sheet open before starting Focus Room."
                  className="w-full px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs font-bold text-[#703C08] dark:text-[#FFD6AA] tabular-nums">
                Saved reflections: {kaizen.reflectionsCount}
              </span>
              <button
                type="submit"
                disabled={savingKaizen}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#4263EB] to-[#8157F5] text-white text-sm font-bold disabled:opacity-60 shadow-xs"
              >
                {savingKaizen ? 'Saving...' : 'Save Kaizen reflection'}
              </button>
            </div>
          </form>

          <div className="surface-lavender rounded-3xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#101B3D] dark:text-white">Saved reflections</h3>
            {kaizenEntries.length === 0 ? (
              <p className="text-sm text-[#413970] dark:text-[#C8C2EC]">
                Your saved Kaizen reflections will appear here so you can review what worked and what to try next.
              </p>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {kaizenEntries.map((entry) => (
                  <div key={entry.id} className="p-3.5 rounded-2xl surface-input space-y-1.5 text-xs">
                    <p className="font-bold text-[#101B3D] dark:text-white">{entry.todayGoal}</p>
                    <p className="text-[#3C4B72] dark:text-[#B4C0DE]">First step: {entry.firstTinyStep}</p>
                    {entry.whatWorked && (
                      <p className="text-[#0B6B4D] dark:text-[#16B887] font-semibold">What worked: {entry.whatWorked}</p>
                    )}
                    {entry.nextSmallChange && (
                      <p className="text-[#5D33D1] dark:text-[#C5B3FF] font-semibold">Next change: {entry.nextSmallChange}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5S CHECKLIST — Emerald + Blue Interactive Rows */}
      {activeTab === 'fives' && (
        <div className="surface-emerald rounded-3xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-[#101B3D] dark:text-white">
                5S study materials &amp; space checklist
              </h3>
              <p className="text-sm text-[#0F5741] dark:text-[#A4ECDA] mt-0.5">
                Tap each step as you sort, arrange, and tidy your desk and study notebook.
              </p>
            </div>
            <div className="text-sm font-bold text-[#0B6E50] dark:text-[#65E5BD] surface-input px-3.5 py-1.5 rounded-xl tabular-nums">
              {fiveSCheckedCount} of 5 checked · {fiveS.completedCycles} resets saved
            </div>
          </div>

          <div className="space-y-2.5">
            {FIVE_S_ITEMS.map((item) => {
              const checked = fiveS[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleFiveSItem(item.key)}
                  className={`w-full text-left p-4 rounded-2xl border flex items-start gap-4 transition-all ${
                    checked
                      ? 'bg-[#16B887]/24 border-[#16B887]/65 dark:bg-[#16B887]/20'
                      : 'surface-blue hover:border-[#4263EB]'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {checked ? (
                      <CheckSquare className="w-5 h-5 text-[#0B6E50] dark:text-[#16B887]" />
                    ) : (
                      <Square className="w-5 h-5 text-[#4263EB] dark:text-[#36C5F0]" />
                    )}
                  </span>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-bold text-sm ${
                          checked ? 'text-[#0B6247] dark:text-[#65E5BD] line-through' : 'text-[#101B3D] dark:text-white'
                        }`}
                      >
                        {item.term}
                      </span>
                      <span className="text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE]">· {item.meaning}</span>
                    </div>
                    <p className="text-xs text-[#2B4075] dark:text-[#B9D1FA] mt-1">{item.detail}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#101B3D] dark:text-white" htmlFor="fives-notes">
              Routine note (optional)
            </label>
            <input
              id="fives-notes"
              type="text"
              value={fiveSNotes}
              onChange={(e) => setFiveSNotes(e.target.value)}
              onBlur={() => {
                void onSaveFiveS({ ...fiveS, notes: fiveSNotes }).catch((err) =>
                  setErrorMsg(err instanceof Error ? err.message : 'Could not save routine note.')
                );
              }}
              placeholder="e.g. Put phone in backpack across the room before starting"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#16B887]/50"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={resetFiveSChecklist}
              className="min-h-[42px] px-4 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white"
            >
              Reset checklist
            </button>
            <button
              type="button"
              onClick={completeFiveSCycle}
              disabled={savingFiveS}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#16B887] hover:bg-[#129E73] text-[#101B3D] text-sm font-bold inline-flex items-center gap-2 transition-colors shadow-xs"
            >
              <Check className="w-4 h-4" />
              Complete all 5S steps
            </button>
          </div>
        </div>
      )}

      {/* KANBAN — Color-Coded Board Columns (Lavender, Orange, Emerald) */}
      {activeTab === 'kanban' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddKanban}
            className="surface-blue rounded-3xl p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-[#2B4075] dark:text-[#B9D1FA] mb-1">Task title</label>
              <input
                type="text"
                required
                value={cardTitle}
                onChange={(e) => setCardTitle(e.target.value)}
                placeholder="e.g. Finish calculus worksheet 3"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4263EB]/45"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2B4075] dark:text-[#B9D1FA] mb-1">Subject</label>
              <select
                value={cardSubject}
                onChange={(e) => setCardSubject(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              >
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2B4075] dark:text-[#B9D1FA] mb-1">Topic (optional)</label>
              <input
                type="text"
                value={cardTopic}
                onChange={(e) => setCardTopic(e.target.value)}
                placeholder="e.g. Integration"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2B4075] dark:text-[#B9D1FA] mb-1">Due date</label>
              <input
                type="date"
                value={cardDueDate}
                onChange={(e) => setCardDueDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3454DB] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Add task
            </button>
          </form>

          {timetableTasks.filter((t) => t.kind !== 'break').length > 0 && (
            <div className="surface-lavender rounded-2xl p-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#4E2BC4] dark:text-[#D5C7FF] mr-1">
                Pull from timetable:
              </span>
              {timetableTasks
                .filter((t) => t.kind !== 'break')
                .slice(0, 6)
                .map((tt) => (
                  <button
                    key={tt.id}
                    type="button"
                    onClick={() => handleImportFromTimetable(tt)}
                    className="text-xs font-bold px-3 py-1.5 rounded-xl surface-input hover:border-[#8157F5] text-[#101B3D] dark:text-white transition-colors"
                  >
                    + {tt.subject} ({tt.day})
                  </button>
                ))}
            </div>
          )}

          <div className="grid md:grid-cols-3 gap-5">
            {(
              [
                { id: 'todo', title: 'To do', hint: 'Queued study tasks', dot: '#8157F5', colCls: 'surface-lavender' },
                { id: 'doing', title: 'Doing', hint: 'In progress right now', dot: '#FFAA55', colCls: 'surface-orange' },
                { id: 'done', title: 'Done', hint: 'Completed tasks', dot: '#16B887', colCls: 'surface-emerald' },
              ] as const
            ).map((col) => {
              const items = kanbanCards.filter((c) => c.column === col.id);
              return (
                <div key={col.id} className={`${col.colCls} rounded-3xl p-4 space-y-3`}>
                  <div className="flex items-center justify-between border-b border-[#101B3D]/10 dark:border-white/10 pb-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: col.dot }} />
                      <div>
                        <h4 className="font-bold text-sm text-[#101B3D] dark:text-white">{col.title}</h4>
                        <p className="text-xs text-[#3C4B72] dark:text-[#B4C0DE]">{col.hint}</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg surface-input text-[#101B3D] dark:text-white tabular-nums">
                      {items.length}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <p className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] py-6 text-center">
                      No tasks in {col.title}.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {items.map((card) => {
                        const parsed = splitTopicFromTitle(card.title);
                        return (
                          <div key={card.id} className="p-3.5 rounded-2xl surface-input space-y-2.5">
                            {editingCardId === card.id ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  placeholder="Task title"
                                  className="w-full px-2.5 py-1.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
                                />
                                <input
                                  type="text"
                                  value={editTopic}
                                  onChange={(e) => setEditTopic(e.target.value)}
                                  placeholder="Topic (optional)"
                                  className="w-full px-2.5 py-1.5 rounded-xl surface-input text-xs text-[#101B3D] dark:text-white"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={editSubject}
                                    onChange={(e) => setEditSubject(e.target.value)}
                                    placeholder="Subject"
                                    className="px-2.5 py-1.5 rounded-xl surface-input text-xs text-[#101B3D] dark:text-white"
                                  />
                                  <input
                                    type="date"
                                    value={editDueDate}
                                    onChange={(e) => setEditDueDate(e.target.value)}
                                    className="px-2.5 py-1.5 rounded-xl surface-input text-xs text-[#101B3D] dark:text-white"
                                  />
                                </div>
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingCardId(null)}
                                    className="text-xs text-[#525E82]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => saveCardEdit(card.id)}
                                    className="px-3 py-1 rounded-lg bg-[#4263EB] text-white text-xs font-bold"
                                  >
                                    Save
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div>
                                  <div className="text-xs text-[#3C4B72] dark:text-[#B4C0DE] flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-[#101B3D] dark:text-white">{card.subject}</span>
                                    {parsed.topic && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-[#5D33D1] dark:text-[#C5B3FF] font-bold">{parsed.topic}</span>
                                      </>
                                    )}
                                    {card.dueDate && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="tabular-nums">Due {card.dueDate}</span>
                                      </>
                                    )}
                                    {card.linkedTimetableTaskId && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-[#0B6B4D] dark:text-[#16B887] font-bold">Timetable</span>
                                      </>
                                    )}
                                  </div>
                                  <p className="text-sm font-bold text-[#101B3D] dark:text-white mt-0.5">
                                    {parsed.title}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div className="flex items-center gap-1">
                                    {col.id !== 'todo' && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveCard(card.id, col.id === 'done' ? 'doing' : 'todo')}
                                        aria-label="Move left"
                                        className="min-h-[34px] px-2 rounded-lg surface-input text-xs font-semibold text-[#3C4B72] dark:text-[#B4C0DE] hover:text-[#101B3D] dark:hover:text-white inline-flex items-center gap-1"
                                      >
                                        <ArrowLeft className="w-3.5 h-3.5" />
                                        Back
                                      </button>
                                    )}
                                    {col.id !== 'done' && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveCard(card.id, col.id === 'todo' ? 'doing' : 'done')}
                                        aria-label="Move right"
                                        className="min-h-[34px] px-2.5 rounded-lg bg-[#4263EB] text-white text-xs font-bold inline-flex items-center gap-1"
                                      >
                                        {col.id === 'todo' ? 'Doing' : 'Done'}
                                        <ArrowRight className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1">
                                    <select
                                      aria-label={`Move ${parsed.title} to column`}
                                      value={card.column}
                                      onChange={(e) =>
                                        handleMoveCard(card.id, e.target.value as 'todo' | 'doing' | 'done')
                                      }
                                      className="min-h-[34px] px-2 py-1 rounded-lg surface-input text-[11px] font-semibold text-[#101B3D] dark:text-white"
                                    >
                                      <option value="todo">To do</option>
                                      <option value="doing">Doing</option>
                                      <option value="done">Done</option>
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingCardId(card.id);
                                        setEditTitle(parsed.title);
                                        setEditTopic(parsed.topic);
                                        setEditSubject(card.subject);
                                        setEditDueDate(card.dueDate);
                                      }}
                                      aria-label={`Edit ${parsed.title}`}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#525E82] hover:text-[#4263EB] dark:hover:text-[#36C5F0]"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await onDeleteKanban(card.id);
                                        } catch (err) {
                                          setErrorMsg(
                                            err instanceof Error ? err.message : 'Could not delete Kanban task.'
                                          );
                                        }
                                      }}
                                      aria-label={`Delete ${parsed.title}`}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
