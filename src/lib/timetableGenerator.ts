import type { TimetableTask, UserProfile, Weekday } from '../types/studySpark';

const WEEKDAYS: Weekday[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function formatMinutes(total: number): string {
  const clamped = ((total % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseWindow(win: string): { start: number; end: number } | null {
  const parts = win.split('-');
  if (parts.length !== 2) return null;
  const start = parseMinutes(parts[0]);
  const end = parseMinutes(parts[1]);
  if (end <= start) return null;
  return { start, end };
}

function subtractUnavailable(
  avail: Array<{ start: number; end: number }>,
  unavail: Array<{ start: number; end: number }>
): Array<{ start: number; end: number }> {
  let slots = [...avail];
  for (const block of unavail) {
    const next: Array<{ start: number; end: number }> = [];
    for (const s of slots) {
      if (block.end <= s.start || block.start >= s.end) {
        next.push(s);
      } else {
        if (block.start > s.start) {
          next.push({ start: s.start, end: block.start });
        }
        if (block.end < s.end) {
          next.push({ start: block.end, end: s.end });
        }
      }
    }
    slots = next;
  }
  return slots.filter((s) => s.end - s.start >= 20);
}

export function generateSuggestedTimetable(profile: UserProfile): Array<Omit<TimetableTask, 'id' | 'createdAt' | 'updatedAt'>> {
  const subjects = profile.subjects.length > 0 ? profile.subjects : ['Core Subject'];
  const difficultSet = new Set(profile.difficultSubjects.map((s) => s.toLowerCase()));
  const examMap = new Map(
    profile.examDates
      .filter((e) => e.subject && e.date)
      .map((e) => [e.subject.toLowerCase(), e.date])
  );

  // Build weighted subject rotation giving extra revision slots to difficult subjects & exam subjects
  const weightedQueue: Array<{ subject: string; isDifficult: boolean; kind: 'study' | 'revision' }> = [];
  for (const subj of subjects) {
    const isDiff = difficultSet.has(subj.toLowerCase());
    const hasExam = examMap.has(subj.toLowerCase());
    weightedQueue.push({ subject: subj, isDifficult: isDiff, kind: 'study' });
    if (isDiff) {
      weightedQueue.push({ subject: subj, isDifficult: true, kind: 'revision' });
    }
    if (hasExam) {
      weightedQueue.push({ subject: subj, isDifficult: isDiff, kind: 'revision' });
    }
  }

  const rawAvail = profile.availableWindows
    .map(parseWindow)
    .filter((w): w is { start: number; end: number } => Boolean(w));
  const rawUnavail = profile.unavailableWindows
    .map(parseWindow)
    .filter((w): w is { start: number; end: number } => Boolean(w));

  const defaultAvail = rawAvail.length > 0 ? rawAvail : [{ start: 17 * 60, end: 20 * 60 }];
  const freeWindows = subtractUnavailable(defaultAvail, rawUnavail);
  const effectiveWindows = freeWindows.length > 0 ? freeWindows : [{ start: 18 * 60, end: 20 * 60 }];

  const sessionLen = Math.max(20, Math.min(90, profile.preferredSessionMinutes || 45));
  const breakLen = Math.max(5, Math.min(20, profile.focusSettings?.breakMinutes || 10));
  const dailyGoal = Math.max(sessionLen, profile.dailyGoalMinutes || 120);

  const tasks: Array<Omit<TimetableTask, 'id' | 'createdAt' | 'updatedAt'>> = [];
  let queueIdx = 0;

  for (let dIdx = 0; dIdx < WEEKDAYS.length; dIdx += 1) {
    const day = WEEKDAYS[dIdx];
    const isWeekend = day === 'Sat' || day === 'Sun';
    let minutesScheduledToday = 0;

    // On weekends, add a gentle morning slot if needed and keep Sunday lighter for catch-up/review
    const dayWindows = isWeekend && effectiveWindows.length === 1
      ? [{ start: 10 * 60, end: 12 * 60 }, ...effectiveWindows]
      : effectiveWindows;
    const filteredDayWindows = subtractUnavailable(dayWindows, rawUnavail);
    const windowsToUse = filteredDayWindows.length > 0 ? filteredDayWindows : effectiveWindows;

    const targetForDay = day === 'Sun' ? Math.max(sessionLen, Math.round(dailyGoal * 0.7)) : dailyGoal;

    for (const win of windowsToUse) {
      let cursor = win.start;
      let blocksInWindow = 0;

      while (cursor + 25 <= win.end && minutesScheduledToday < targetForDay) {
        const remainingGoal = targetForDay - minutesScheduledToday;
        const duration = Math.min(sessionLen, win.end - cursor, Math.max(25, remainingGoal));
        const item = weightedQueue[queueIdx % weightedQueue.length];
        queueIdx += 1;

        const examDate = examMap.get(item.subject.toLowerCase());
        const title =
          item.kind === 'revision'
            ? `${item.subject}: Extra revision & practice`
            : `${item.subject}: Focused concept block`;

        tasks.push({
          uid: profile.uid,
          title,
          subject: item.subject,
          day,
          startTime: formatMinutes(cursor),
          durationMinutes: duration,
          kind: item.kind,
          status: 'planned',
          isDifficultFocus: item.isDifficult,
          notes: examDate
            ? `Targeted prep ahead of ${examDate}`
            : item.isDifficult
            ? 'Extra revision priority'
            : 'Core session',
        });

        cursor += duration;
        minutesScheduledToday += duration;
        blocksInWindow += 1;

        // Add break between consecutive blocks inside a window
        if (
          blocksInWindow >= 1 &&
          cursor + breakLen + 25 <= win.end &&
          minutesScheduledToday < targetForDay
        ) {
          tasks.push({
            uid: profile.uid,
            title: 'Short recharge break',
            subject: 'Break',
            day,
            startTime: formatMinutes(cursor),
            durationMinutes: breakLen,
            kind: 'break',
            status: 'planned',
            isDifficultFocus: false,
            notes: 'Stretch, hydrate, and rest your eyes',
          });
          cursor += breakLen;
        }
      }
    }
  }

  return tasks;
}

export function findNextRescheduleSlot(
  task: TimetableTask,
  allTasks: TimetableTask[],
  profile: UserProfile | null
): { day: Weekday; startTime: string } {
  const currentIdx = WEEKDAYS.indexOf(task.day);
  const nextDay = WEEKDAYS[(currentIdx + 1) % WEEKDAYS.length];

  const unavail = (profile?.unavailableWindows || [])
    .map(parseWindow)
    .filter((w): w is { start: number; end: number } => Boolean(w));
  const avail = (profile?.availableWindows || ['17:00-21:00'])
    .map(parseWindow)
    .filter((w): w is { start: number; end: number } => Boolean(w));
  const free = subtractUnavailable(avail.length ? avail : [{ start: 17 * 60, end: 21 * 60 }], unavail);

  const dayTasks = allTasks.filter((t) => t.day === nextDay && t.id !== task.id);
  const baseWin = free[0] || { start: 18 * 60, end: 21 * 60 };
  let candidate = baseWin.start;

  for (let i = 0; i < 8; i += 1) {
    const conflict = dayTasks.some((t) => {
      const s = parseMinutes(t.startTime);
      const e = s + t.durationMinutes;
      return candidate < e && candidate + task.durationMinutes > s;
    });
    if (!conflict && candidate + task.durationMinutes <= baseWin.end + 60) {
      return { day: nextDay, startTime: formatMinutes(candidate) };
    }
    candidate += 30;
  }

  return { day: nextDay, startTime: formatMinutes(baseWin.start) };
}

export function autoAdjustUnfinishedTasks(
  allTasks: TimetableTask[],
  profile: UserProfile | null
): Array<{ id: string; day: Weekday; startTime: string; status: 'rescheduled' }> {
  const missedOrPending = allTasks.filter(
    (t) => t.kind !== 'break' && t.status === 'missed'
  );
  if (missedOrPending.length === 0) return [];

  const simulatedTasks = allTasks.map((t) => ({ ...t }));
  const updates: Array<{ id: string; day: Weekday; startTime: string; status: 'rescheduled' }> = [];

  for (const task of missedOrPending) {
    const slot = findNextRescheduleSlot(task, simulatedTasks, profile);
    updates.push({
      id: task.id,
      day: slot.day,
      startTime: slot.startTime,
      status: 'rescheduled',
    });
    const idx = simulatedTasks.findIndex((t) => t.id === task.id);
    if (idx !== -1) {
      simulatedTasks[idx] = {
        ...simulatedTasks[idx],
        day: slot.day,
        startTime: slot.startTime,
        status: 'rescheduled',
      };
    }
  }

  return updates;
}

