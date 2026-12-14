# Study Spark Security Specification

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and belongs strictly to that workspace (`uid == userId`).
2. Access to `/users/{userId}` and its subcollections is authorized for either:
   - An authenticated, email-verified Firebase user (`request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`), OR
   - An instant no-login device workspace whose `{userId}` matches the high-entropy prefix format `^guest_[a-zA-Z0-9]{16,58}$` (22–64 chars).
3. Top-level `/users` `allow list` queries strictly require an authenticated user (`request.auth != null && resource.data.uid == request.auth.uid`) so unauthenticated clients cannot enumerate or scrape other workspaces.
4. Every subcollection document (`timetableTasks`, `studyResults`, `kaizenEntries`, `kanbanTasks`, `focusSessions`, `learningSessions`, `dailyChallenges`, `feedback`, `methods/*`) requires the parent `/users/{userId}` document to exist (except initial profile creation).
5. `studyResults` stores Quiz Maker / Exam Prep (`multiple_choice`, `short_answer`, `long_answer`, `mixed`), Flashcard Maker (with spaced repetition intervals), and Summary Maker outputs strictly scoped to `{userId}` with bounded arrays and explicit `quizConfig` / `basis` / `summaryFormat` validation.
6. `dailyChallenges` stores personalized daily micro-challenges owned by `{userId}` with bounded strings and XP reward caps (`<= 100`).
7. `feedback` stores genuine user-testing feedback submitted by `{userId}` with number rating bounds (`1..5`) and immutable `createdAt`.
8. No PII (`email`, `phone`, `address`) is stored in `/users/{userId}` documents.
9. All `createdAt` / `startedAt` fields are validated against `request.time` on create and immutable on update; `updatedAt` must equal `request.time` on create and update.
10. All document IDs (`userId`, `taskId`, `resultId`, `entryId`, `cardId`, `sessionId`, `challengeId`, `feedbackId`) must match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on non-guest `/users/{googleUid}` -> Denied by `canReadWorkspace()` / `canWriteWorkspace()`.
2. Unauthenticated `list` query on `/users` collection -> Denied by `isSignedIn() && resource.data.uid == request.auth.uid`.
3. Unauthenticated access with short or predictable guest ID (`guest_123`, `guest_admin`, `test`) -> Denied by `isGuestWorkspaceId()` (`size >= 22` and `^[a-zA-Z0-9]{16,58}$`).
4. Cross-user read/list on `/users/{otherGoogleUid}/studyResults` or `/users/{otherGoogleUid}/feedback` -> Denied by `request.auth.uid == userId`.
5. Spoofed `uid` field in payload (`uid: "victimUid"`) on create -> Denied by `incoming().uid == userId`.
6. Unverified email account attempting create/update on a non-guest user doc -> Denied by `request.auth.token.email_verified == true`.
7. Shadow field injection (`isAdmin: true`, `extraField: 1`) on create -> Denied by `keys().hasOnly([...])`.
8. Shadow field injection on update -> Denied by `affectedKeys().hasOnly([...])`.
9. Oversized `userId`, `challengeId`, or `feedbackId` (`> 128` chars or containing `/` / `.`) -> Denied by `isValidId()`.
10. Oversized string (`title` > 180 chars or `bodyText` > 60000 chars or `whatWorked` > 800 chars) -> Denied by `.size()` bounds.
11. Client-backdated `createdAt` timestamp on create -> Denied by `incoming().createdAt == request.time`.
12. Mutating immutable `uid` or `createdAt` on update or orphaned subcollection doc without `/users/{userId}` -> Denied by `userExists(userId)` and immutability checks.
