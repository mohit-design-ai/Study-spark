import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  DailyChallengeRecord,
  FiveSState,
  FocusSessionRecord,
  FocusSettings,
  KaizenEntry,
  KaizenState,
  KanbanCard,
  LearningSession,
  StudentFeedbackRecord,
  StudyProgress,
  StudyResult,
  TimetableTask,
  UserProfile,
} from '../types/studySpark';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createDefaultProfile(uid: string, displayName: string, photoURL?: string): UserProfile {
  return {
    uid,
    displayName: displayName.slice(0, 120) || 'Student',
    photoURL: (photoURL || '').slice(0, 500),
    educationTrack: 'intermediate',
    intermediateYear: 'first_year',
    intermediateStream: 'MPC',
    customEducationType: '',
    customLevel: '',
    customCourseOrExam: '',
    subjects: ['Mathematics', 'Physics', 'Chemistry', 'English'],
    difficultSubjects: ['Physics'],
    availableWindows: ['06:30-08:00', '17:30-21:00'],
    unavailableWindows: ['08:30-16:00'],
    preferredSessionMinutes: 45,
    dailyGoalMinutes: 150,
    examDates: [],
    focusSettings: {
      remindersEnabled: true,
      distractionCategories: ['Short videos', 'Social media'],
      focusMinutes: 25,
      breakMinutes: 5,
      welcomeBackEnabled: true,
    },
    progress: {
      totalFocusMinutes: 0,
      completedSessions: 0,
      comebacksCompleted: 0,
      waypointsUnlocked: 0,
      streakDays: 0,
      lastStudyDate: '',
    },
    setupCompleted: false,
  };
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createOrSaveUserProfile(profile: UserProfile, isNew: boolean): Promise<void> {
  const path = `users/${profile.uid}`;
  try {
    const ref = doc(db, 'users', profile.uid);
    const payload: Record<string, unknown> = {
      uid: profile.uid,
      displayName: (profile.displayName || 'Student').slice(0, 120),
      educationTrack: profile.educationTrack,
      intermediateYear: profile.intermediateYear,
      intermediateStream: profile.intermediateStream,
      customEducationType: (profile.customEducationType || '').slice(0, 100),
      customLevel: (profile.customLevel || '').slice(0, 100),
      customCourseOrExam: (profile.customCourseOrExam || '').slice(0, 120),
      subjects: profile.subjects.slice(0, 20).map((s) => String(s).slice(0, 120)),
      difficultSubjects: profile.difficultSubjects.slice(0, 20).map((s) => String(s).slice(0, 120)),
      availableWindows: profile.availableWindows.slice(0, 10).map((s) => String(s).slice(0, 120)),
      unavailableWindows: profile.unavailableWindows.slice(0, 10).map((s) => String(s).slice(0, 120)),
      preferredSessionMinutes: Math.max(
        10,
        Math.min(180, Number.isFinite(profile.preferredSessionMinutes) ? profile.preferredSessionMinutes : 45)
      ),
      dailyGoalMinutes: Math.max(
        15,
        Math.min(720, Number.isFinite(profile.dailyGoalMinutes) ? profile.dailyGoalMinutes : 150)
      ),
      examDates: profile.examDates.slice(0, 20),
      focusSettings: {
        remindersEnabled: Boolean(profile.focusSettings.remindersEnabled),
        distractionCategories: profile.focusSettings.distractionCategories
          .slice(0, 10)
          .map((c) => String(c).slice(0, 120)),
        focusMinutes: Math.max(
          1,
          Math.min(180, Number.isFinite(profile.focusSettings.focusMinutes) ? profile.focusSettings.focusMinutes : 25)
        ),
        breakMinutes: Math.max(
          1,
          Math.min(60, Number.isFinite(profile.focusSettings.breakMinutes) ? profile.focusSettings.breakMinutes : 5)
        ),
        welcomeBackEnabled: Boolean(profile.focusSettings.welcomeBackEnabled),
      },
      setupCompleted: Boolean(profile.setupCompleted),
      updatedAt: serverTimestamp(),
    };
    if (profile.photoURL) {
      payload.photoURL = profile.photoURL.slice(0, 500);
    }

    if (isNew) {
      payload.progress = profile.progress;
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function saveFocusSettings(uid: string, focusSettings: FocusSettings): Promise<void> {
  const path = `users/${uid}`;
  try {
    const safeFocus = Number.isFinite(focusSettings.focusMinutes) ? focusSettings.focusMinutes : 25;
    const safeBreak = Number.isFinite(focusSettings.breakMinutes) ? focusSettings.breakMinutes : 5;
    await updateDoc(doc(db, 'users', uid), {
      focusSettings: {
        remindersEnabled: Boolean(focusSettings.remindersEnabled),
        distractionCategories: focusSettings.distractionCategories
          .slice(0, 10)
          .map((c) => String(c).slice(0, 120)),
        focusMinutes: Math.max(1, Math.min(180, safeFocus)),
        breakMinutes: Math.max(1, Math.min(60, safeBreak)),
        welcomeBackEnabled: Boolean(focusSettings.welcomeBackEnabled),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveStudyProgress(uid: string, progress: StudyProgress): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      progress: {
        totalFocusMinutes: Math.max(0, Number(progress.totalFocusMinutes) || 0),
        completedSessions: Math.max(0, Number(progress.completedSessions) || 0),
        comebacksCompleted: Math.max(0, Number(progress.comebacksCompleted) || 0),
        waypointsUnlocked: Math.max(0, Number(progress.waypointsUnlocked) || 0),
        streakDays: Math.max(0, Number(progress.streakDays) || 0),
        lastStudyDate: String(progress.lastStudyDate || '').slice(0, 30),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Timetable Tasks
export async function listTimetableTasks(uid: string): Promise<TimetableTask[]> {
  const path = `users/${uid}/timetableTasks`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TimetableTask, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function replaceTimetableTasks(
  uid: string,
  existingIds: string[],
  tasks: Array<Omit<TimetableTask, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<TimetableTask[]> {
  const path = `users/${uid}/timetableTasks`;
  try {
    const batch = writeBatch(db);
    for (const id of existingIds) {
      batch.delete(doc(db, path, id));
    }
    const created: TimetableTask[] = [];
    for (const task of tasks.slice(0, 80)) {
      const id = makeId('tt');
      batch.set(doc(db, path, id), {
        ...task,
        uid,
        title: task.title.slice(0, 160),
        subject: task.subject.slice(0, 80),
        notes: task.notes.slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ ...task, id });
    }
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createTimetableTask(
  uid: string,
  task: Omit<TimetableTask, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<TimetableTask> {
  const id = makeId('tt');
  const path = `users/${uid}/timetableTasks/${id}`;
  try {
    const docData = {
      ...task,
      uid,
      title: task.title.slice(0, 160),
      subject: task.subject.slice(0, 80),
      notes: task.notes.slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'timetableTasks', id), docData);
    return { ...task, id, uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTimetableTask(
  uid: string,
  taskId: string,
  patch: Partial<Pick<TimetableTask, 'title' | 'subject' | 'day' | 'startTime' | 'durationMinutes' | 'kind' | 'status' | 'isDifficultFocus' | 'notes'>>
): Promise<void> {
  const path = `users/${uid}/timetableTasks/${taskId}`;
  try {
    const cleanPatch: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
    if (typeof cleanPatch.title === 'string') cleanPatch.title = cleanPatch.title.slice(0, 160);
    if (typeof cleanPatch.subject === 'string') cleanPatch.subject = cleanPatch.subject.slice(0, 80);
    if (typeof cleanPatch.notes === 'string') cleanPatch.notes = cleanPatch.notes.slice(0, 500);
    await updateDoc(doc(db, 'users', uid, 'timetableTasks', taskId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTimetableTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/timetableTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'timetableTasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function batchRescheduleTimetableTasks(
  uid: string,
  updates: Array<{ id: string; day: TimetableTask['day']; startTime: string; status: 'rescheduled' }>
): Promise<void> {
  const path = `users/${uid}/timetableTasks`;
  if (updates.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const u of updates.slice(0, 50)) {
      batch.update(doc(db, path, u.id), {
        day: u.day,
        startTime: u.startTime,
        status: u.status,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// Recent Study Results (Quizzes, Flashcard Decks, Summaries)
export async function listStudyResults(uid: string): Promise<StudyResult[]> {
  const path = `users/${uid}/studyResults`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), orderBy('updatedAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyResult, 'id'>) }));
  } catch {
    try {
      const q2 = query(collection(db, path), where('uid', '==', uid), limit(60));
      const snap2 = await getDocs(q2);
      return snap2.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyResult, 'id'>) }));
    } catch (err2) {
      handleFirestoreError(err2, OperationType.LIST, path);
    }
  }
}

export async function createStudyResult(
  uid: string,
  result: Omit<StudyResult, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<StudyResult> {
  const id = makeId('sr');
  const path = `users/${uid}/studyResults/${id}`;
  try {
    const cleanPayload = {
      uid,
      toolType: result.toolType,
      title: (result.title || 'Study Result').slice(0, 180),
      subject: (result.subject || 'General').slice(0, 80),
      basis: result.basis,
      sourceSummary: (result.sourceSummary || '').slice(0, 240),
      summaryFormat: (result.summaryFormat || '') as StudyResult['summaryFormat'],
      bodyText: (result.bodyText || '').slice(0, 58000),
      keyTerms: (result.keyTerms || []).slice(0, 40),
      quizConfig: {
        difficulty: (result.quizConfig?.difficulty || '') as StudyResult['quizConfig']['difficulty'],
        questionType: (result.quizConfig?.questionType || '') as StudyResult['quizConfig']['questionType'],
        totalQuestions: Math.max(0, Math.min(30, Number(result.quizConfig?.totalQuestions) || 0)),
        score: Math.max(0, Math.min(30, Number(result.quizConfig?.score) || 0)),
        completed: Boolean(result.quizConfig?.completed),
        ...(typeof result.quizConfig?.examMode === 'boolean' ? { examMode: result.quizConfig.examMode } : {}),
        ...(typeof result.quizConfig?.timeLimitMinutes === 'number'
          ? { timeLimitMinutes: Math.max(0, Math.min(180, result.quizConfig.timeLimitMinutes)) }
          : {}),
        ...(typeof result.quizConfig?.timeSpentSeconds === 'number'
          ? { timeSpentSeconds: Math.max(0, Math.min(14400, result.quizConfig.timeSpentSeconds)) }
          : {}),
      },
      quizItems: (result.quizItems || []).slice(0, 30),
      flashcards: (result.flashcards || []).slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'studyResults', id), cleanPayload);
    return {
      ...result,
      id,
      uid,
      title: cleanPayload.title,
      subject: cleanPayload.subject,
      sourceSummary: cleanPayload.sourceSummary,
      summaryFormat: cleanPayload.summaryFormat,
      bodyText: cleanPayload.bodyText,
      keyTerms: cleanPayload.keyTerms,
      quizConfig: cleanPayload.quizConfig,
      quizItems: cleanPayload.quizItems,
      flashcards: cleanPayload.flashcards,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStudyResult(
  uid: string,
  resultId: string,
  patch: Partial<Pick<StudyResult, 'flashcards' | 'quizConfig' | 'quizItems' | 'title' | 'bodyText' | 'keyTerms' | 'summaryFormat' | 'basis' | 'sourceSummary'>>
): Promise<void> {
  const path = `users/${uid}/studyResults/${resultId}`;
  try {
    const cleanPatch: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
    if (typeof cleanPatch.title === 'string') cleanPatch.title = cleanPatch.title.slice(0, 180);
    if (typeof cleanPatch.bodyText === 'string') cleanPatch.bodyText = cleanPatch.bodyText.slice(0, 58000);
    if (typeof cleanPatch.sourceSummary === 'string') cleanPatch.sourceSummary = cleanPatch.sourceSummary.slice(0, 240);
    if (Array.isArray(cleanPatch.flashcards)) cleanPatch.flashcards = cleanPatch.flashcards.slice(0, 60);
    if (Array.isArray(cleanPatch.quizItems)) cleanPatch.quizItems = cleanPatch.quizItems.slice(0, 30);
    if (Array.isArray(cleanPatch.keyTerms)) cleanPatch.keyTerms = cleanPatch.keyTerms.slice(0, 40);
    await updateDoc(doc(db, 'users', uid, 'studyResults', resultId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudyResult(uid: string, resultId: string): Promise<void> {
  const path = `users/${uid}/studyResults/${resultId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyResults', resultId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Kaizen & 5S
export async function getKaizenState(uid: string): Promise<KaizenState> {
  const path = `users/${uid}/methods/kaizen`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'methods', 'kaizen'));
    if (!snap.exists()) {
      return {
        uid,
        todayGoal: '',
        bigTask: '',
        firstTinyStep: '',
        whatWorked: '',
        nextSmallChange: '',
        reflectionsCount: 0,
      };
    }
    return snap.data() as KaizenState;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveKaizenState(state: KaizenState): Promise<void> {
  const path = `users/${state.uid}/methods/kaizen`;
  try {
    await setDoc(doc(db, 'users', state.uid, 'methods', 'kaizen'), {
      uid: state.uid,
      todayGoal: state.todayGoal.slice(0, 240),
      bigTask: state.bigTask.slice(0, 240),
      firstTinyStep: state.firstTinyStep.slice(0, 240),
      whatWorked: state.whatWorked.slice(0, 1000),
      nextSmallChange: state.nextSmallChange.slice(0, 1000),
      reflectionsCount: state.reflectionsCount,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listKaizenEntries(uid: string): Promise<KaizenEntry[]> {
  const path = `users/${uid}/kaizenEntries`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<KaizenEntry, 'id'>) }));
  } catch {
    try {
      const q2 = query(collection(db, path), where('uid', '==', uid), limit(25));
      const snap2 = await getDocs(q2);
      return snap2.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<KaizenEntry, 'id'>) }));
    } catch (err2) {
      handleFirestoreError(err2, OperationType.LIST, path);
    }
  }
}

export async function createKaizenEntry(
  uid: string,
  entry: Omit<KaizenEntry, 'id' | 'uid' | 'createdAt'>
): Promise<KaizenEntry> {
  const id = makeId('kz');
  const path = `users/${uid}/kaizenEntries/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'kaizenEntries', id), {
      uid,
      todayGoal: entry.todayGoal.slice(0, 240),
      firstTinyStep: entry.firstTinyStep.slice(0, 240),
      whatWorked: entry.whatWorked.slice(0, 1000),
      nextSmallChange: entry.nextSmallChange.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    return { ...entry, id, uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getFiveSState(uid: string): Promise<FiveSState> {
  const path = `users/${uid}/methods/fiveS`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'methods', 'fiveS'));
    if (!snap.exists()) {
      return {
        uid,
        seiri: false,
        seiton: false,
        seiso: false,
        seiketsu: false,
        shitsuke: false,
        notes: '',
        completedCycles: 0,
      };
    }
    return snap.data() as FiveSState;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveFiveSState(state: FiveSState): Promise<void> {
  const path = `users/${state.uid}/methods/fiveS`;
  try {
    await setDoc(doc(db, 'users', state.uid, 'methods', 'fiveS'), {
      uid: state.uid,
      seiri: state.seiri,
      seiton: state.seiton,
      seiso: state.seiso,
      seiketsu: state.seiketsu,
      shitsuke: state.shitsuke,
      notes: state.notes.slice(0, 600),
      completedCycles: state.completedCycles,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// Kanban
export async function listKanbanCards(uid: string): Promise<KanbanCard[]> {
  const path = `users/${uid}/kanbanTasks`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<KanbanCard, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createKanbanCard(
  uid: string,
  card: Omit<KanbanCard, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<KanbanCard> {
  const id = makeId('kb');
  const path = `users/${uid}/kanbanTasks/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'kanbanTasks', id), {
      uid,
      title: card.title.slice(0, 180),
      subject: card.subject.slice(0, 80),
      dueDate: card.dueDate.slice(0, 20),
      column: card.column,
      linkedTimetableTaskId: card.linkedTimetableTaskId.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...card, id, uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateKanbanCard(
  uid: string,
  cardId: string,
  patch: Partial<Pick<KanbanCard, 'title' | 'subject' | 'dueDate' | 'column' | 'linkedTimetableTaskId'>>
): Promise<void> {
  const path = `users/${uid}/kanbanTasks/${cardId}`;
  try {
    const cleanPatch: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
    if (typeof cleanPatch.title === 'string') cleanPatch.title = cleanPatch.title.slice(0, 180);
    if (typeof cleanPatch.subject === 'string') cleanPatch.subject = cleanPatch.subject.slice(0, 80);
    await updateDoc(doc(db, 'users', uid, 'kanbanTasks', cardId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteKanbanCard(uid: string, cardId: string): Promise<void> {
  const path = `users/${uid}/kanbanTasks/${cardId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'kanbanTasks', cardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Focus Sessions
export async function listFocusSessions(uid: string): Promise<FocusSessionRecord[]> {
  const path = `users/${uid}/focusSessions`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FocusSessionRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createFocusSession(
  uid: string,
  session: Omit<FocusSessionRecord, 'id' | 'uid' | 'startedAt' | 'updatedAt'>
): Promise<FocusSessionRecord> {
  const id = makeId('fs');
  const path = `users/${uid}/focusSessions/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'focusSessions', id), {
      uid,
      taskTitle: session.taskTitle.slice(0, 180),
      subject: session.subject.slice(0, 80),
      plannedMinutes: session.plannedMinutes,
      actualMinutes: session.actualMinutes,
      breakMinutes: session.breakMinutes,
      status: session.status,
      returnReminderCount: session.returnReminderCount,
      comebackCompleted: session.comebackCompleted,
      comebackNote: session.comebackNote.slice(0, 400),
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...session, id, uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateFocusSession(
  uid: string,
  sessionId: string,
  patch: Partial<Pick<FocusSessionRecord, 'status' | 'actualMinutes' | 'breakMinutes' | 'returnReminderCount' | 'comebackCompleted' | 'comebackNote'>>
): Promise<void> {
  const path = `users/${uid}/focusSessions/${sessionId}`;
  try {
    const cleanPatch: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
    if (typeof cleanPatch.comebackNote === 'string') {
      cleanPatch.comebackNote = cleanPatch.comebackNote.slice(0, 400);
    }
    await updateDoc(doc(db, 'users', uid, 'focusSessions', sessionId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Learning Sessions
export async function listLearningSessions(uid: string): Promise<LearningSession[]> {
  const path = `users/${uid}/learningSessions`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LearningSession, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveLearningSession(
  uid: string,
  session: Omit<LearningSession, 'uid' | 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}/learningSessions/${session.id}`;
  try {
    const ref = doc(db, 'users', uid, 'learningSessions', session.id);
    if (isNew) {
      await setDoc(ref, {
        uid,
        topic: session.topic.slice(0, 200),
        subject: session.subject.slice(0, 80),
        inputMode: session.inputMode,
        messages: session.messages.slice(-40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        topic: session.topic.slice(0, 200),
        messages: session.messages.slice(-40),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

// Daily AI Learning Challenges
export async function listDailyChallenges(uid: string): Promise<DailyChallengeRecord[]> {
  const path = `users/${uid}/dailyChallenges`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyChallengeRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDailyChallenges(
  uid: string,
  items: Array<Omit<DailyChallengeRecord, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<DailyChallengeRecord[]> {
  const path = `users/${uid}/dailyChallenges`;
  try {
    const batch = writeBatch(db);
    const created: DailyChallengeRecord[] = [];
    for (const item of items.slice(0, 6)) {
      const id = makeId('dc');
      const payload = {
        uid,
        dateKey: String(item.dateKey || '').slice(0, 20),
        title: String(item.title || 'Daily challenge').slice(0, 160),
        subject: String(item.subject || 'General').slice(0, 80),
        topic: String(item.topic || '').slice(0, 120),
        description: String(item.description || '').slice(0, 400),
        kind: item.kind,
        xpReward: Math.max(5, Math.min(100, Number(item.xpReward) || 25)),
        completed: Boolean(item.completed),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, path, id), payload);
      created.push({
        id,
        uid,
        dateKey: payload.dateKey,
        title: payload.title,
        subject: payload.subject,
        topic: payload.topic,
        description: payload.description,
        kind: item.kind,
        xpReward: payload.xpReward,
        completed: payload.completed,
      });
    }
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function toggleDailyChallengeComplete(
  uid: string,
  challengeId: string,
  completed: boolean
): Promise<void> {
  const path = `users/${uid}/dailyChallenges/${challengeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'dailyChallenges', challengeId), {
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Student Feedback & User Testing Workflow
export async function listStudentFeedback(uid: string): Promise<StudentFeedbackRecord[]> {
  const path = `users/${uid}/feedback`;
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentFeedbackRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStudentFeedback(
  uid: string,
  feedback: Omit<StudentFeedbackRecord, 'id' | 'uid' | 'createdAt'>
): Promise<StudentFeedbackRecord> {
  const id = makeId('fb');
  const path = `users/${uid}/feedback/${id}`;
  try {
    const payload = {
      uid,
      rating: Math.max(1, Math.min(5, Number(feedback.rating) || 5)),
      easeOfUse: Math.max(1, Math.min(5, Number(feedback.easeOfUse) || 5)),
      helpfulness: Math.max(1, Math.min(5, Number(feedback.helpfulness) || 5)),
      testedFeatures: (feedback.testedFeatures || []).slice(0, 12).map((f) => String(f).slice(0, 120)),
      whatWorked: String(feedback.whatWorked || '').slice(0, 800),
      suggestions: String(feedback.suggestions || '').slice(0, 800),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'feedback', id), payload);
    return {
      id,
      uid,
      rating: payload.rating,
      easeOfUse: payload.easeOfUse,
      helpfulness: payload.helpfulness,
      testedFeatures: payload.testedFeatures,
      whatWorked: payload.whatWorked,
      suggestions: payload.suggestions,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

