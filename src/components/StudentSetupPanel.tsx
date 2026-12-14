import React, { useState } from 'react';
import { Calendar, Check, Edit3, LogOut, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { EducationTrack, IntermediateStream, IntermediateYear, UserProfile } from '../types/studySpark';

const INTERMEDIATE_STREAMS: Record<Exclude<IntermediateStream, '' | 'custom'>, string[]> = {
  MPC: ['Mathematics', 'Physics', 'Chemistry'],
  BiPC: ['Biology', 'Physics', 'Chemistry'],
  CEC: ['Civics', 'Economics', 'Commerce'],
  MEC: ['Mathematics', 'Economics', 'Commerce'],
};

interface Props {
  initialProfile: UserProfile;
  onSaveAndGenerate: (profile: UserProfile) => Promise<void>;
  onCancel?: () => void;
  onSignOut?: () => Promise<void>;
  onOptionalSignIn?: () => Promise<void>;
  isGoogleSignedIn?: boolean;
  saving: boolean;
}

export function StudentSetupPanel({
  initialProfile,
  onSaveAndGenerate,
  onCancel,
  onSignOut,
  onOptionalSignIn,
  isGoogleSignedIn = false,
  saving,
}: Props) {
  const [displayName, setDisplayName] = useState(initialProfile.displayName || 'Student');
  const [track, setTrack] = useState<EducationTrack>(initialProfile.educationTrack || 'intermediate');
  const [year, setYear] = useState<IntermediateYear>(initialProfile.intermediateYear || 'first_year');
  const [stream, setStream] = useState<IntermediateStream>(initialProfile.intermediateStream || 'MPC');

  const [customEducationType, setCustomEducationType] = useState(initialProfile.customEducationType || '');
  const [customLevel, setCustomLevel] = useState(initialProfile.customLevel || '');
  const [customCourseOrExam, setCustomCourseOrExam] = useState(initialProfile.customCourseOrExam || '');

  const [subjects, setSubjects] = useState<string[]>(
    initialProfile.subjects.length > 0 ? initialProfile.subjects : ['Mathematics', 'Physics', 'Chemistry', 'English']
  );
  const [newSubject, setNewSubject] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState('');

  const [difficultSubjects, setDifficultSubjects] = useState<string[]>(initialProfile.difficultSubjects || []);
  const [availableWindows, setAvailableWindows] = useState<string[]>(
    initialProfile.availableWindows.length > 0 ? initialProfile.availableWindows : ['06:30-08:00', '17:30-21:00']
  );
  const [availStart, setAvailStart] = useState('17:30');
  const [availEnd, setAvailEnd] = useState('20:30');

  const [unavailableWindows, setUnavailableWindows] = useState<string[]>(
    initialProfile.unavailableWindows.length > 0 ? initialProfile.unavailableWindows : ['08:30-16:00']
  );
  const [unavailStart, setUnavailStart] = useState('08:30');
  const [unavailEnd, setUnavailEnd] = useState('15:30');

  const [preferredSessionMinutes, setPreferredSessionMinutes] = useState(initialProfile.preferredSessionMinutes || 45);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(initialProfile.dailyGoalMinutes || 150);

  const [examDates, setExamDates] = useState(initialProfile.examDates || []);
  const [examSubj, setExamSubj] = useState('');
  const [examDate, setExamDate] = useState('');
  const [formError, setFormError] = useState('');

  const handleSelectTrack = (nextTrack: EducationTrack) => {
    setTrack(nextTrack);
    setFormError('');
    if (nextTrack === 'intermediate' && subjects.length === 0) {
      setSubjects([...INTERMEDIATE_STREAMS.MPC, 'English']);
    }
  };

  const handleSelectStream = (s: Exclude<IntermediateStream, '' | 'custom'>) => {
    setStream(s);
    const suggested = INTERMEDIATE_STREAMS[s];
    const existingExtras = subjects.filter(
      (item) =>
        item.toLowerCase() === 'english' ||
        item.toLowerCase().includes('language') ||
        item.toLowerCase() === 'sanskrit' ||
        item.toLowerCase() === 'hindi' ||
        item.toLowerCase() === 'telugu'
    );
    const next = Array.from(new Set([...suggested, ...(existingExtras.length ? existingExtras : ['English'])]));
    setSubjects(next);
    setDifficultSubjects((prev) => prev.filter((d) => next.includes(d)));
  };

  const addSubject = (name?: string) => {
    const val = (name ?? newSubject).trim();
    if (!val) return;
    if (subjects.some((s) => s.toLowerCase() === val.toLowerCase())) {
      setNewSubject('');
      return;
    }
    setSubjects((prev) => [...prev, val]);
    if (!name) setNewSubject('');
  };

  const removeSubject = (idx: number) => {
    const target = subjects[idx];
    setSubjects((prev) => prev.filter((_, i) => i !== idx));
    setDifficultSubjects((prev) => prev.filter((d) => d !== target));
  };

  const saveRename = (idx: number) => {
    const trimmed = editingValue.trim();
    if (!trimmed) return;
    const oldName = subjects[idx];
    setSubjects((prev) => prev.map((s, i) => (i === idx ? trimmed : s)));
    setDifficultSubjects((prev) => prev.map((d) => (d === oldName ? trimmed : d)));
    setEditingIdx(null);
    setEditingValue('');
  };

  const toggleDifficult = (subj: string) => {
    setDifficultSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
    );
  };

  const addAvailableWindow = () => {
    if (availEnd <= availStart) {
      setFormError('Available end time must be after start time.');
      return;
    }
    setFormError('');
    const win = `${availStart}-${availEnd}`;
    if (!availableWindows.includes(win)) {
      setAvailableWindows((prev) => [...prev, win]);
    }
  };

  const addUnavailableWindow = () => {
    if (unavailEnd <= unavailStart) {
      setFormError('School or tuition end time must be after start time.');
      return;
    }
    setFormError('');
    const win = `${unavailStart}-${unavailEnd}`;
    if (!unavailableWindows.includes(win)) {
      setUnavailableWindows((prev) => [...prev, win]);
    }
  };

  const addExamDate = () => {
    const subj = (examSubj || subjects[0] || '').trim();
    if (!subj || !examDate) return;
    setExamDates((prev) => [...prev.filter((e) => e.subject !== subj), { subject: subj, date: examDate }]);
    setExamDate('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (subjects.length === 0) {
      setFormError('Please add at least one subject so Study Spark can build your timetable.');
      return;
    }
    if (track === 'custom' && !customEducationType.trim() && !customCourseOrExam.trim()) {
      setFormError('Please enter your education type or course/exam for Other / Custom.');
      return;
    }

    const updated: UserProfile = {
      ...initialProfile,
      displayName: displayName.trim().slice(0, 120) || 'Student',
      educationTrack: track,
      intermediateYear: track === 'intermediate' ? year || 'first_year' : '',
      intermediateStream: track === 'intermediate' ? stream || 'MPC' : '',
      customEducationType: track === 'custom' ? customEducationType.trim() : '',
      customLevel: track === 'custom' ? customLevel.trim() : '',
      customCourseOrExam: track === 'custom' ? customCourseOrExam.trim() : '',
      subjects,
      difficultSubjects,
      availableWindows,
      unavailableWindows,
      preferredSessionMinutes,
      dailyGoalMinutes,
      examDates,
      setupCompleted: true,
    };
    await onSaveAndGenerate(updated);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Deep Royal Navy Header Banner */}
      <div className="surface-hero-navy rounded-3xl p-6 sm:p-7 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#36C5F0]">
            Settings &amp; study profile
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight mt-1">
            Personalize your study track and timetable
          </h2>
          <p className="text-sm text-[#D1DCFA] mt-1 max-w-2xl">
            Manage what you are studying ({initialProfile.displayName || 'Student'}), when you have school or tuition, and which subjects need extra revision.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isGoogleSignedIn && onSignOut ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[40px] px-4 py-2 text-sm font-bold text-rose-200 border border-rose-400/50 bg-rose-950/50 rounded-xl inline-flex items-center gap-1.5 hover:bg-rose-900/60"
            >
              <LogOut className="w-4 h-4" />
              Disconnect Google
            </button>
          ) : onOptionalSignIn ? (
            <button
              type="button"
              onClick={() => void onOptionalSignIn()}
              className="min-h-[40px] px-4 py-2 text-xs font-bold text-[#36C5F0] border border-[#36C5F0]/40 bg-white/10 rounded-xl hover:bg-white/15"
            >
              Optional: Sync with Google
            </button>
          ) : null}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[40px] px-4 py-2 text-sm font-bold text-white border border-white/20 bg-white/12 rounded-xl hover:bg-white/20"
            >
              Back
            </button>
          )}
        </div>
      </div>

      {/* Student Name + Study Track — Light Blue Card */}
      <section className="surface-blue rounded-3xl p-6 space-y-4">
        <div>
          <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1.5" htmlFor="student-display-name">
            Your name
          </label>
          <input
            id="student-display-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={120}
            placeholder="Student"
            className="w-full sm:max-w-sm min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white"
          />
        </div>

        <h3 className="text-base font-bold text-[#101B3D] dark:text-white">1. Choose your study track</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => handleSelectTrack('intermediate')}
            className={`text-left p-5 rounded-2xl border-2 transition-all ${
              track === 'intermediate'
                ? 'border-[#4263EB] bg-[#4263EB]/14 dark:bg-[#4263EB]/25 shadow-xs'
                : 'border-transparent surface-input hover:border-[#4263EB]/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#101B3D] dark:text-white text-base">Intermediate</span>
              {track === 'intermediate' && <Check className="w-5 h-5 text-[#4263EB] dark:text-[#36C5F0]" />}
            </div>
            <p className="text-sm text-[#2B4075] dark:text-[#B9D1FA] mt-1">
              First Year or Second Year with editable MPC, BiPC, CEC, MEC, English, and language subjects.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTrack('custom')}
            className={`text-left p-5 rounded-2xl border-2 transition-all ${
              track === 'custom'
                ? 'border-[#8157F5] bg-[#8157F5]/14 dark:bg-[#8157F5]/25 shadow-xs'
                : 'border-transparent surface-input hover:border-[#8157F5]/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#101B3D] dark:text-white text-base">Other / Custom</span>
              {track === 'custom' && <Check className="w-5 h-5 text-[#8157F5] dark:text-[#C5B3FF]" />}
            </div>
            <p className="text-sm text-[#2B4075] dark:text-[#B9D1FA] mt-1">
              High school, university degree, competitive exam, or self-study with your own custom subjects.
            </p>
          </button>
        </div>

        {track === 'intermediate' ? (
          <div className="grid md:grid-cols-2 gap-6 pt-2">
            <div>
              <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-2">Year</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'first_year', label: 'First Year' },
                  { id: 'second_year', label: 'Second Year' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setYear(opt.id as IntermediateYear)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold border transition-colors ${
                      year === opt.id
                        ? 'bg-[#4263EB] text-white border-transparent shadow-xs'
                        : 'surface-input text-[#3C4B72] dark:text-[#B4C0DE]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-2">Stream suggestion</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['MPC', 'BiPC', 'CEC', 'MEC'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleSelectStream(s)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-sm font-bold border transition-colors ${
                      stream === s
                        ? 'bg-[#8157F5] text-white border-transparent shadow-xs'
                        : 'surface-input text-[#101B3D] dark:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[#2B4075] dark:text-[#B9D1FA] mt-1.5">
                Selecting a stream fills core subjects below; freely edit, add English/languages, or remove any.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1.5" htmlFor="custom-edu-type">
                Education type
              </label>
              <input
                id="custom-edu-type"
                type="text"
                value={customEducationType}
                onChange={(e) => setCustomEducationType(e.target.value)}
                placeholder="e.g. Undergraduate, High School"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1.5" htmlFor="custom-level">
                Class or level
              </label>
              <input
                id="custom-level"
                type="text"
                value={customLevel}
                onChange={(e) => setCustomLevel(e.target.value)}
                placeholder="e.g. Class 10, Semester 3"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-1.5" htmlFor="custom-course">
                Course or exam
              </label>
              <input
                id="custom-course"
                type="text"
                value={customCourseOrExam}
                onChange={(e) => setCustomCourseOrExam(e.target.value)}
                placeholder="e.g. B.Sc Computer Science, NEET"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
              />
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Subjects — Light Lavender Card */}
      <section className="surface-lavender rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#101B3D] dark:text-white">2. Your subjects &amp; difficult topics</h3>
            <p className="text-xs text-[#413970] dark:text-[#C8C2EC]">
              Rename, remove, or add subjects. Mark difficult subjects for extra revision blocks.
            </p>
          </div>
          {track === 'intermediate' && (
            <div className="flex flex-wrap gap-2">
              {['English', 'Second Language', 'Sanskrit'].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => addSubject(quick)}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl surface-input hover:border-[#8157F5] text-[#101B3D] dark:text-white"
                >
                  + {quick}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newSubject}
            onChange={(e) => setNewSubject(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSubject();
              }
            }}
            placeholder="Add a subject (e.g. English, Organic Chemistry, Data Structures)"
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
          />
          <button
            type="button"
            onClick={() => addSubject()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#8157F5] hover:opacity-95 text-white text-sm font-bold inline-flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>

        <div className="space-y-2">
          {subjects.length === 0 ? (
            <div className="p-4 rounded-2xl surface-input text-sm text-[#413970] dark:text-[#C8C2EC]">
              No subjects added yet.
            </div>
          ) : (
            subjects.map((subj, idx) => {
              const isDiff = difficultSubjects.includes(subj);
              return (
                <div
                  key={`${subj}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl surface-input"
                >
                  {editingIdx === idx ? (
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <input
                        type="text"
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-xl surface-input border-[#8157F5] text-sm text-[#101B3D] dark:text-white"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => saveRename(idx)}
                        className="px-3 py-1.5 rounded-lg bg-[#4263EB] text-white text-xs font-bold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingIdx(null)}
                        className="px-2 py-1.5 text-xs text-[#525E82]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <span className="text-sm font-bold text-[#101B3D] dark:text-white">{subj}</span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleDifficult(subj)}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold border transition-colors ${
                        isDiff
                          ? 'bg-[#FFAA55]/35 text-[#7A3E08] dark:text-[#FFE0BD] border-[#FFAA55]'
                          : 'surface-input text-[#3C4B72] dark:text-[#B4C0DE]'
                      }`}
                    >
                      {isDiff ? 'Needs extra revision' : 'Mark difficult'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIdx(idx);
                        setEditingValue(subj);
                      }}
                      aria-label={`Rename ${subj}`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#525E82] hover:text-[#4263EB] dark:hover:text-[#36C5F0]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSubject(idx)}
                      aria-label={`Remove ${subj}`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Step 3: Schedule Windows, Goals & Exam Dates — Emerald Card */}
      <section className="surface-emerald rounded-3xl p-6 space-y-6">
        <h3 className="text-base font-bold text-[#101B3D] dark:text-white">
          3. Study windows, goals &amp; optional exam dates
        </h3>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <label className="block text-sm font-bold text-[#101B3D] dark:text-white">Available study hours</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                value={availStart}
                onChange={(e) => setAvailStart(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white tabular-nums"
              />
              <span className="text-xs font-semibold text-[#0F5741] dark:text-[#A4ECDA]">to</span>
              <input
                type="time"
                value={availEnd}
                onChange={(e) => setAvailEnd(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white tabular-nums"
              />
              <button
                type="button"
                onClick={addAvailableWindow}
                className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#16B887] text-[#101B3D] text-xs font-bold"
              >
                Add window
              </button>
            </div>
            <div className="space-y-1.5">
              {availableWindows.map((win) => (
                <div key={win} className="flex items-center justify-between px-3 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white tabular-nums">
                  <span>{win}</span>
                  <button
                    type="button"
                    onClick={() => setAvailableWindows((p) => p.filter((w) => w !== win))}
                    className="text-xs text-rose-600 dark:text-rose-400 font-bold"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-bold text-[#101B3D] dark:text-white">
              School or tuition hours (unavailable)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                value={unavailStart}
                onChange={(e) => setUnavailStart(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white tabular-nums"
              />
              <span className="text-xs font-semibold text-[#0F5741] dark:text-[#A4ECDA]">to</span>
              <input
                type="time"
                value={unavailEnd}
                onChange={(e) => setUnavailEnd(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white tabular-nums"
              />
              <button
                type="button"
                onClick={addUnavailableWindow}
                className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#4263EB] text-white text-xs font-bold"
              >
                Add busy block
              </button>
            </div>
            <div className="space-y-1.5">
              {unavailableWindows.map((win) => (
                <div key={win} className="flex items-center justify-between px-3 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white tabular-nums">
                  <span>{win}</span>
                  <button
                    type="button"
                    onClick={() => setUnavailableWindows((p) => p.filter((w) => w !== win))}
                    className="text-xs text-rose-600 dark:text-rose-400 font-bold"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-2" htmlFor="session-length-select">
              Preferred session length
            </label>
            <select
              id="session-length-select"
              value={preferredSessionMinutes}
              onChange={(e) => setPreferredSessionMinutes(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white tabular-nums"
            >
              <option value={25}>25 minutes (Pomodoro sprint)</option>
              <option value={40}>40 minutes (Balanced block)</option>
              <option value={45}>45 minutes (Recommended)</option>
              <option value={50}>50 minutes (Deep block)</option>
              <option value={60}>60 minutes (Extended study)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-bold text-[#101B3D] dark:text-white mb-2" htmlFor="daily-goal-select">
              Daily study goal
            </label>
            <select
              id="daily-goal-select"
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white tabular-nums"
            >
              <option value={60}>1 hour / day (60 min)</option>
              <option value={90}>1.5 hours / day (90 min)</option>
              <option value={120}>2 hours / day (120 min)</option>
              <option value={150}>2.5 hours / day (150 min)</option>
              <option value={180}>3 hours / day (180 min)</option>
              <option value={240}>4 hours / day (240 min)</option>
            </select>
          </div>
        </div>

        {/* Exam dates */}
        <div className="space-y-3">
          <label className="block text-sm font-bold text-[#101B3D] dark:text-white">
            Optional exam dates <span className="text-xs font-normal text-[#0F5741] dark:text-[#A4ECDA]">(prioritizes revision blocks)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <select
              value={examSubj || subjects[0] || ''}
              onChange={(e) => setExamSubj(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm font-semibold text-[#101B3D] dark:text-white"
            >
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl surface-input text-sm text-[#101B3D] dark:text-white"
            />
            <button
              type="button"
              onClick={addExamDate}
              className="min-h-[44px] px-4 py-2 rounded-xl surface-orange text-sm font-bold text-[#7A3E08] dark:text-[#FFE0BD] inline-flex items-center gap-1.5"
            >
              <Calendar className="w-4 h-4" />
              Add exam date
            </button>
          </div>
          {examDates.length > 0 && (
            <div className="flex flex-wrap gap-3 text-xs text-[#703C08] dark:text-[#FFD6AA]">
              {examDates.map((ex) => (
                <span key={ex.subject} className="inline-flex items-center gap-2 surface-orange px-3 py-1.5 rounded-xl font-semibold">
                  <strong className="text-[#101B3D] dark:text-white">{ex.subject}</strong> · {ex.date}
                  <button
                    type="button"
                    onClick={() => setExamDates((p) => p.filter((item) => item.subject !== ex.subject))}
                    className="text-rose-600 dark:text-rose-400 hover:underline font-bold"
                  >
                    Remove
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {formError && (
        <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-800 dark:text-rose-200">
          {formError}
        </div>
      )}

      <div className="surface-tinted rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs font-medium text-[#3C4B72] dark:text-[#B4C0DE]">
          Saves to your Study Spark account and builds your editable timetable.
        </p>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#4263EB] to-[#16B887] hover:opacity-95 disabled:opacity-60 text-white font-bold text-sm inline-flex items-center gap-2 transition-all whitespace-nowrap shrink-0 shadow-sm"
        >
          <Sparkles className="w-4 h-4" />
          {saving ? 'Generating timetable...' : 'Save & generate timetable'}
        </button>
      </div>
    </form>
  );
}
