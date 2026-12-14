# Study Spark Security Specification

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and belongs strictly to `request.auth.uid == userId`.
2. Write operations require an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
3. Every subcollection document (`timetableTasks`, `studyResults`, `kaizenEntries`, `kanbanTasks`, `focusSessions`, `learningSessions`, `dailyChallenges`, `feedback`, `methods/*`) requires the parent `/users/{userId}` document to exist (except initial profile creation).
4. `studyResults` stores Quiz Maker / Exam Prep (`multiple_choice`, `short_answer`, `long_answer`, `mixed`), Flashcard Maker (with spaced repetition intervals), and Summary Maker outputs strictly owned by `{userId}` with bounded arrays and explicit `quizConfig` / `basis` / `summaryFormat` validation.
5. `dailyChallenges` stores personalized daily micro-challenges owned by `{userId}` with bounded strings and XP reward caps (`<= 100`).
6. `feedback` stores genuine user-testing feedback submitted by `{userId}` with integer/number rating bounds (`1..5`) and immutable `createdAt`.
7. No PII (`email`, `phone`, `address`) is stored in `/users/{userId}` documents; account identity comes from Firebase Auth token claims.
8. All `createdAt` / `startedAt` fields are validated against `request.time` on create and immutable on update; `updatedAt` must equal `request.time` on create and update.
9. All document IDs (`userId`, `taskId`, `resultId`, `entryId`, `cardId`, `sessionId`, `challengeId`, `feedbackId`) must match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/{uid}` -> Denied by `isSignedIn()`.
2. Cross-user read/list on `/users/{otherUid}/studyResults` or `/users/{otherUid}/feedback` -> Denied by `request.auth.uid == userId`.
3. Spoofed `uid` field in payload (`uid: "victimUid"`) on create -> Denied by `incoming().uid == userId`.
4. Unverified email account attempting create/update -> Denied by `request.auth.token.email_verified == true`.
5. Shadow field injection (`isAdmin: true`, `extraField: 1`) on create -> Denied by `keys().hasOnly([...])`.
6. Shadow field injection on update -> Denied by `affectedKeys().hasOnly([...])`.
7. Oversized `userId`, `challengeId`, or `feedbackId` (`> 128` chars or containing `/` / `.`) -> Denied by `isValidId()`.
8. Oversized string (`title` > 180 chars or `bodyText` > 60000 chars or `whatWorked` > 800 chars) -> Denied by `.size()` bounds.
9. Client-backdated `createdAt` timestamp on create -> Denied by `incoming().createdAt == request.time`.
10. Mutating immutable `uid` or `createdAt` on update -> Denied by `incoming().uid == existing().uid && incoming().createdAt == existing().createdAt`.
11. Orphaned subcollection doc created when parent `/users/{userId}` profile does not exist -> Denied by `userExists(userId)`.
12. Invalid enum or out-of-range rating (`rating: 99`, `kind: "hacked"`, `xpReward: 9999`) -> Denied by range/enum allowlists.
