import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { TimetableTask, UserProfile, Weekday } from '../types/studySpark';
import { autoAdjustUnfinishedTasks, findNextRescheduleSlot } from '../lib/timetableGenerator';

const WEEKDAYS: Weekday[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Props {
  profile: UserProfile;
  tasks: TimetableTask[];
  onOpenSetup: () => void;
  onRegenerate: () => Promise<void>;
  onCreateTask: (task: Omit<TimetableTask, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateTask: (
    taskId: string,
    patch: Partial<Pick<TimetableTask, 'title' | 'subject' | 'day' | 'startTime' | 'durationMinutes' | 'kind' | 'status' | 'isDifficultFocus' | 'notes'>>
  ) => Promise<void>;
  onBatchReschedule: (
    updates: Array<{ id: string; day: Weekday; startTime: string; status: 'rescheduled' }>
  ) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onStartFocusTask: (task: TimetableTask) => void;
  busy: boolean;
}

export function TimetableView({
  profile,
  tasks,
  onOpenSetup,
  onRegenerate,
  onCreateTask,
  onUpdateTask,
  onBatchReschedule,
  onDeleteTask,
  onStartFocusTask,
  busy,
}: Props) {
  const todayIdx = (new Date().getDay() + 6) % 7;
  const [selectedDay, setSelectedDay] = useState<Weekday>(WEEKDAYS[todayIdx]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const [formTitle, setFormTitle] = useState('');
  const [formSubject, setFormSubject] = useState(profile.subjects[0] || 'Study');
  const [formDay, setFormDay] = useState<Weekday>(selectedDay);
  const [formStart, setFormStart] = useState('17:30');
  const [formDuration, setFormDuration] = useState(45);
  const [formKind, setFormKind] = useState<'study' | 'break' | 'revision'>('study');
  const [formNotes, setFormNotes] = useState('');

  const dayTasks = useMemo(() => {
    return tasks
      .filter((t) => t.day === selectedDay)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [tasks, selectedDay]);

  const missedTasks = useMemo(() => tasks.filter((t) => t.status === 'missed'), [tasks]);

  const openAdd = () => {
    setEditingTaskId(null);
    setFormTitle('');
    setFormSubject(profile.subjects[0] || 'Study');
    setFormDay(selectedDay);
    setFormStart('18:00');
    setFormDuration(profile.preferredSessionMinutes || 45);
    setFormKind('study');
    setFormNotes('');
    setShowAddForm(true);
  };

  const openEdit = (task: TimetableTask) => {
    setEditingTaskId(task.id);
    setFormTitle(task.title);
    setFormSubject(task.subject);
    setFormDay(task.day);
    setFormStart(task.startTime);
    setFormDuration(task.durationMinutes);
    setFormKind(task.kind);
    setFormNotes(task.notes);
    setShowAddForm(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!formTitle.trim()) return;
    try {
      if (editingTaskId) {
        await onUpdateTask(editingTaskId, {
          title: formTitle.trim(),
          subject: formSubject.trim() || 'Study',
          day: formDay,
          startTime: formStart,
          durationMinutes: Math.max(5, Math.min(240, Number(formDuration) || 45)),
          kind: formKind,
          notes: formNotes.trim(),
        });
        setNotice('Task updated.');
      } else {
        await onCreateTask({
          title: formTitle.trim(),
          subject: formSubject.trim() || 'Study',
          day: formDay,
          startTime: formStart,
          durationMinutes: Math.max(5, Math.min(240, Number(formDuration) || 45)),
          kind: formKind,
          status: 'planned',
          isDifficultFocus: profile.difficultSubjects.includes(formSubject),
          notes: formNotes.trim(),
        });
        setNotice('Task added to your timetable.');
      }
      setShowAddForm(false);
      setEditingTaskId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save timetable task.');
    }
  };

  const handleReschedule = async (task: TimetableTask) => {
    setErrorMsg('');
    try {
      const slot = findNextRescheduleSlot(task, tasks, profile);
      await onUpdateTask(task.id, {
        day: slot.day,
        startTime: slot.startTime,
        status: 'rescheduled',
      });
      setSelectedDay(slot.day);
      setNotice(`Moved "${task.title}" smoothly to ${slot.day} at ${slot.startTime}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reschedule task.');
    }
  };

  const handleAutoAdjustAll = async () => {
    setErrorMsg('');
    const updates = autoAdjustUnfinishedTasks(tasks, profile);
    if (updates.length === 0) {
      setNotice('All missed tasks are already caught up.');
      return;
    }
    setAdjusting(true);
    try {
      await onBatchReschedule(updates);
      setNotice(`Smart Planner automatically rescheduled ${updates.length} missed task${updates.length > 1 ? 's' : ''} into your next open slots.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not auto-adjust tasks.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleMoveNextDay = async (task: TimetableTask) => {
    setErrorMsg('');
    try {
      const nextIdx = (WEEKDAYS.indexOf(task.day) + 1) % WEEKDAYS.length;
      const nextDay = WEEKDAYS[nextIdx];
      await onUpdateTask(task.id, { day: nextDay, status: 'rescheduled' });
      setNotice(`Moved "${task.title}" to ${nextDay}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not move task.');
    }
  };

  const trackLabel =
    profile.educationTrack === 'intermediate'
      ? `Intermediate · ${profile.intermediateYear === 'second_year' ? 'Second Year' : 'First Year'} · ${profile.intermediateStream || 'Custom'}`
      : [profile.customEducationType, profile.customLevel, profile.customCourseOrExam].filter(Boolean).join(' · ') || 'Custom Study Plan';

  return (
    <div className="space-y-6">
      {/* Light Blue Timetable Header Card */}
      <div className="surface-blue rounded-[22px] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold text-[#4263EB] dark:text-[#36C5F0]">{trackLabel}</p>
          <h2 className="text-2xl font-extrabold text-[#101B3D] dark:text-white tracking-tight mt-0.5">
            Smart Study Timetable
          </h2>
          <p className="text-sm text-[#22366E] dark:text-[#CBD8FF] mt-1">
            Tailored around your busy hours, exam dates, and difficult subjects—with one-click rescheduling when life shifts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSetup}
            className="min-h-[42px] px-4 py-2 rounded-xl surface-input text-sm font-bold text-[#101B3D] dark:text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 hover:bg-white transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#4263EB]" />
            Edit profile
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busy}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8157F5] hover:bg-[#6E42EB] text-sm font-bold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60 shadow-xs transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Regenerate
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4263EB] hover:bg-[#3352D4] text-white text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            Add task
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-sm text-rose-900 dark:text-rose-200">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="text-xs font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl surface-emerald text-sm text-[#101B3D] dark:text-[#D1FAE5] font-medium">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-xs font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Auto-adjust unfinished / missed tasks Warm Orange Banner */}
      {missedTasks.length > 0 && (
        <div className="surface-orange rounded-[22px] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#101B3D] dark:text-white">
                {missedTasks.length} unfinished task{missedTasks.length > 1 ? 's' : ''} ready to rebalance
              </h3>
              <p className="text-xs text-[#4A3219] dark:text-[#FED7AA]">
                Let Smart Planner automatically shift missed sessions into your next free study windows.
              </p>
            </div>
            <button
              type="button"
              disabled={adjusting}
              onClick={handleAutoAdjustAll}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#101B3D] dark:bg-[#FFAA55] text-white dark:text-[#101B3D] text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {adjusting ? 'Adjusting...' : `Auto-adjust all (${missedTasks.length})`}
            </button>
          </div>
          <div className="space-y-2">
            {missedTasks.map((mt) => (
              <div key={mt.id} className="flex flex-wrap items-center justify-between gap-3 surface-input rounded-2xl px-4 py-3">
                <div className="text-sm">
                  <span className="font-bold text-[#101B3D] dark:text-white">{mt.title}</span>
                  <span className="text-xs text-[#4A3219] dark:text-[#FED7AA] ml-2 tabular-nums">
                    {mt.day} · {mt.startTime} · {mt.durationMinutes} min
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleReschedule(mt)}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#4263EB] text-white text-xs font-bold hover:opacity-90"
                >
                  Move to next slot
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit modal form inline (Light Lavender) */}
      {showAddForm && (
        <form onSubmit={submitForm} className="surface-lavender rounded-[22px] p-6 space-y-4">
          <h3 className="text-base font-extrabold text-[#101B3D] dark:text-white">
            {editingTaskId ? 'Edit timetable task' : 'Add timetable task'}
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Task title</label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Integration practice set"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Subject</label>
              <input
                type="text"
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                list="timetable-subjects-list"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
              <datalist id="timetable-subjects-list">
                {profile.subjects.map((s) => (
                  <option key={s} value={s} />
                ))}
                <option value="Break" />
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Type</label>
              <select
                value={formKind}
                onChange={(e) => setFormKind(e.target.value as 'study' | 'break' | 'revision')}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              >
                <option value="study">Study block</option>
                <option value="revision">Extra revision</option>
                <option value="break">Break</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Day</label>
              <select
                value={formDay}
                onChange={(e) => setFormDay(e.target.value as Weekday)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Start time</label>
              <input
                type="time"
                value={formStart}
                onChange={(e) => setFormStart(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Duration (minutes)</label>
              <input
                type="number"
                min={5}
                max={240}
                value={formDuration}
                onChange={(e) => setFormDuration(Math.max(5, Math.min(240, Number(e.target.value) || 5)))}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#2A3968] dark:text-[#CBD8FF] mb-1">Notes (optional)</label>
            <input
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Chapters, page range, or goal"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setEditingTaskId(null);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl surface-input text-sm font-semibold text-[#314270] dark:text-[#CBD8FF]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#8157F5] hover:bg-[#6E42EB] text-white text-sm font-bold shadow-xs"
            >
              {editingTaskId ? 'Save changes' : 'Add to timetable'}
            </button>
          </div>
        </form>
      )}

      {/* Day tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {WEEKDAYS.map((day) => {
          const count = tasks.filter((t) => t.day === day && t.kind !== 'break').length;
          const active = selectedDay === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-sm font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-2 active:scale-[0.98] ${
                active
                  ? 'bg-[#4263EB] text-white shadow-md'
                  : 'surface-blue text-[#101B3D] dark:text-white hover:border-[#4263EB]'
              }`}
            >
              <span>{day}</span>
              <span
                className={`text-xs px-1.5 py-0.5 rounded-lg tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-[#4263EB]/12 text-[#2B48B8] dark:text-[#36C5F0]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Day Task List — Alternating Light Blue & Light Lavender Blocks */}
      <div className="space-y-3">
        {dayTasks.length === 0 ? (
          <div className="surface-lavender rounded-[22px] p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[#2A3968] dark:text-[#CBD8FF]">No study blocks scheduled for {selectedDay} yet.</p>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#4263EB] text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Add block for {selectedDay}
            </button>
          </div>
        ) : (
          dayTasks.map((task, idx) => {
            const isBreak = task.kind === 'break';
            const isCompleted = task.status === 'completed';
            const isMissed = task.status === 'missed';

            const rowSurface = isCompleted
              ? 'surface-emerald'
              : isBreak
              ? 'surface-orange'
              : idx % 2 === 0
              ? 'surface-blue'
              : 'surface-lavender';

            return (
              <div
                key={task.id}
                className={`${rowSurface} rounded-[20px] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-transform hover:-translate-y-0.5`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#314270] dark:text-[#CBD8FF] tabular-nums">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-[#101B3D] dark:text-white bg-white/70 dark:bg-[#101B3D]/60 px-2.5 py-0.5 rounded-lg">
                      <Clock className="w-3.5 h-3.5 text-[#4263EB] dark:text-[#36C5F0]" />
                      {task.startTime}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold">{task.durationMinutes} min</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold">{task.subject}</span>
                    {task.isDifficultFocus && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#FFAA55] text-[#101B3D] font-bold">Priority revision</span>
                      </>
                    )}
                    {task.status !== 'planned' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-extrabold ${
                            isCompleted
                              ? 'text-[#0E7C5C] dark:text-[#16B887]'
                              : isMissed
                              ? 'text-[#B45309] dark:text-[#FFAA55]'
                              : 'text-[#673DE6] dark:text-[#A78BFA]'
                          }`}
                        >
                          {isCompleted ? 'Completed' : isMissed ? 'Missed' : 'Rescheduled'}
                        </span>
                      </>
                    )}
                  </div>
                  <h4
                    className={`text-base font-extrabold ${
                      isCompleted ? 'line-through text-[#516292] dark:text-[#9DB2E6]' : 'text-[#101B3D] dark:text-white'
                    }`}
                  >
                    {task.title}
                  </h4>
                  {task.notes && <p className="text-xs text-[#314270] dark:text-[#CBD8FF]">{task.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isBreak && !isCompleted && (
                    <button
                      type="button"
                      onClick={() => onStartFocusTask(task)}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#16B887] hover:bg-[#129E74] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors active:scale-[0.98]"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Focus
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      setErrorMsg('');
                      try {
                        await onUpdateTask(task.id, { status: isCompleted ? 'planned' : 'completed' });
                        if (!isCompleted && task.kind !== 'break') {
                          setNotice(`Completed "${task.title}"—Flight Path & XP updated.`);
                        }
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Could not update task status.');
                      }
                    }}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                      isCompleted
                        ? 'bg-[#16B887] text-white shadow-xs'
                        : 'surface-input text-[#101B3D] dark:text-white hover:bg-white'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isCompleted ? 'Done' : 'Complete'}
                  </button>

                  {!isCompleted && !isMissed && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        void onUpdateTask(task.id, { status: 'missed' }).catch((err) =>
                          setErrorMsg(err instanceof Error ? err.message : 'Could not update task status.')
                        );
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl surface-input text-xs font-semibold text-[#314270] dark:text-[#CBD8FF] hover:text-[#101B3D] dark:hover:text-white"
                    >
                      Mark missed
                    </button>
                  )}

                  {isMissed ? (
                    <button
                      type="button"
                      onClick={() => handleReschedule(task)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#8157F5] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      Auto-slot
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleMoveNextDay(task)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl surface-input text-xs font-semibold text-[#314270] dark:text-[#CBD8FF] hover:text-[#101B3D] dark:hover:text-white"
                    >
                      Move day
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    aria-label={`Edit ${task.title}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl surface-input text-[#314270] dark:text-[#CBD8FF] hover:text-[#101B3D] dark:hover:text-white"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      void onDeleteTask(task.id).catch((err) =>
                        setErrorMsg(err instanceof Error ? err.message : 'Could not delete task.')
                      );
                    }}
                    aria-label={`Delete ${task.title}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl surface-input text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
