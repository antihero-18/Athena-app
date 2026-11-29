# ATHENA Academic Firestore Security Specification

## 1. Data Invariants
1. **Database-Backed Role Source of Truth (`users/{uid}` + `linkedId`)**: Every authenticated session resolves its role and pre-provisioned institutional roster ID (`linkedId`) via `get(/databases/$(database)/documents/users/$(request.auth.uid)).data`. Verified users matching an admin-created `pending_claims/{claimKey}` document automatically bind `linkedId`, `role`, `academicId`, and `department` on initial creation.
2. **Self-Elevation Prevention**: Standard registrations may only claim `'student'` (or `'lecturer'` for `@lecturer` emails unless backed by a verified `pending_claims` record). Only `isAdmin()` can promote roles, update `/admins/{uid}`, or list all `/users` documents.
3. **Scoped Academic Records & Grade Lock Integrity**: `isStudent()` reads only `grades`, `attendance`, `enrollments`, `submissions`, `attendance_receipts`, `excused_requests`, `financial_invoices`, and `holds` belonging to their UID or `linkedId`. Students cannot alter `scores` or bypass `gradesLocked`. Once a course/enrollment is locked (`gradesLocked == true`), `isLecturer()` edits are blocked and only `isAdmin()` may write an official `grade_overrides` record.
4. **Single-Use Attendance Check-Ins**: Attendance QR check-ins require an existing `'open'` document in `attendance_sessions/{sessionId}` and atomically create a deterministic `attendance_receipts/{receiptId}` (using `!exists(...)` to prevent replay across sessions or reloads).
5. **Immutable Governance Audit Trail**: `audit_logs/{logId}` is strictly append-only (`update, delete: if false`) capturing every role change, grade lock, grade override, hold placement/removal, enrollment provisioning, and admissions advancement.
6. **Path, Field Allowlist & Temporal Integrity**: Every document ID matches `^[a-zA-Z0-9_-]+$` (`<= 128` chars), every collection enforces `keys().hasOnly(...)` + `affectedKeys().hasOnly(...)`, and `updatedAt`/`createdAt` timestamps equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Read**: Read `/courses/crs-1`, `/academic_terms/term-2026-fa`, or `/settings/thresholds` with `auth == null`.
2. **Self-Role Escalation on Registration**: Standard user creates `/users/{auth.uid}` with `{ role: 'admin' }` without a matching verified `pending_claims` entry.
3. **Self-Role Promotion on Update**: Student updates `/users/{auth.uid}` attempting to change `role: 'lecturer'` or `linkedId`.
4. **Unauthorized Directory or Audit Enumeration**: Non-admin user executes `list` on `/users`, `/admissions`, or `/audit_logs`.
5. **Cross-Student Record & Financial Scrape**: Student A executes `get` or `list` on Student B's `/grades`, `/holds`, `/financial_invoices`, or `/enrollments`.
6. **Replay QR Check-In**: Student creates a duplicate `/attendance_receipts/{receiptId}` for an already-checked-in session or closed session.
7. **Unauthorized Lecturer Grade Tampering**: Lecturer A updates `/grades` or `/courses` assigned to Lecturer B (`lecturerUid` mismatch).
8. **Locked Grade Modification**: Lecturer modifies `scores` on a `/grades` or `/enrollments` document after `gradesLocked == true`.
9. **Student Self-Grading or Enrollment Inflation**: Student writes `scores` on `/enrollments` or submits a `/submissions` update after `status == 'Reviewed'`.
10. **Unauthorized Hold or Override Write**: Student or lecturer clears an active `/holds` record or writes `/grade_overrides`.
11. **Audit Log Tampering**: Any user (including admin) executes `update` or `delete` on `/audit_logs/{logId}`.
12. **Ghost Field Injection or Forged Timestamp**: Any client sends extra keys or backdated `updatedAt != request.time`.
