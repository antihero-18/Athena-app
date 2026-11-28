# ETHOS Academic Firestore Security Specification

## 1. Data Invariants
1. **Database-Backed Role Source of Truth (`users/{uid}`)**: Every authenticated session resolves its role via `get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role` (`getRole()`), powering `isAdmin()`, `isLecturer()`, and `isStudent()`.
2. **Self-Elevation Prevention**: Users can read and initially create only their own `users/{uid}` profile with `role` constrained to their verified domain handle (`@lecturer` -> `'lecturer'`, `@student` or standard email -> `'student'`; `'admin'` strictly restricted to bootstrapped admin or existing admins). Only `isAdmin()` can list all `users` documents, update `role` fields, or delete users.
3. **Scoped Grades, Attendance & Enrollments**: `isStudent()` reads only `grades`, `attendance`, `enrollments`, and `submissions` where `resource.data.studentUid == request.auth.uid`; students may only perform monotonic `+1` self-check-ins on `sessionsAttended`/`totalSessions` for their own active enrollment (`scores` immutable); `isLecturer()` reads and writes records strictly for courses where `lecturerUid == request.auth.uid`; `isAdmin()` has full institutional read and write access.
4. **Course & Settings Integrity**: Any signed-in user can read `courses/{courseId}` and `settings/{settingId}`; only `isAdmin()` (or `isLecturer()` updating `syllabusCompletion` / `deadlines` on their own assigned course) can write.
5. **Path & Size Hardening**: Every document ID matches `^[a-zA-Z0-9_-]+$` (`<= 128` chars), and all strings and bounded lists enforce strict `.size()` limits.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on write must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Read**: Read `/courses/crs-1` or `/settings/thresholds` with `auth == null`.
2. **Self-Role Escalation on Registration**: Standard user creates `/users/{auth.uid}` with `{ role: 'admin' }`.
3. **Self-Role Promotion on Update**: Student updates `/users/{auth.uid}` attempting to change `role: 'lecturer'` or `role: 'admin'`.
4. **Unauthorized Directory List**: Non-admin user executes `list` on `/users` to enumerate institutional accounts.
5. **Cross-Student Grade Scrape**: Student A executes `get` or `list` on `/grades/grd-studentB` (`studentUid != auth.uid`).
6. **Cross-Student Attendance Scrape**: Student A executes `get` or `list` on `/attendance/att-studentB` (`studentUid != auth.uid`).
7. **Unauthorized Lecturer Grade Tampering**: Lecturer A updates `/grades/grd-1` for a course instructed by Lecturer B (`lecturerUid != auth.uid`).
8. **Student Self-Grading or Attendance Inflation**: Student updates `/grades/grd-1`, modifies `/enrollments/enr-1` `scores`, or jumps `sessionsAttended` by `+10`.
9. **Unauthorized Settings Mutation**: Student or lecturer writes `/settings/thresholds`.
10. **Ghost Field Injection**: Lecturer updates `/attendance/att-1` adding `{ overrideFlag: true }`.
11. **Out-of-Bounds Grade / Attendance Poisoning**: Score `> 100` or `< 0`, or `sessionsAttended > totalSessions`.
12. **Forged Timestamp or Oversized ID**: Client sends backdated `updatedAt != request.time` or ID length `> 128` chars.
