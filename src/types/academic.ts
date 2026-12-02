export type Role = 'student' | 'lecturer' | 'admin';

export type Department = 'Computer Science' | 'Economics' | 'Engineering' | 'Design';

export type EnrollmentStatus =
  | 'enrolled'
  | 'waitlisted'
  | 'dropped'
  | 'withdrawn'
  | 'completed';

export type TermStatus = 'upcoming' | 'active' | 'archived';

export interface AcademicTerm {
  id: string;
  code: string; // e.g. '2026-FA'
  name: string; // e.g. 'Fall Semester 2026'
  status: TermStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  registrationOpen: string; // YYYY-MM-DD
  addDropDeadline: string; // YYYY-MM-DD
  withdrawDeadline: string; // YYYY-MM-DD
  gradeLockDeadline: string; // YYYY-MM-DD
}

export interface User {
  id: string;
  uid?: string;
  linkedId?: string;
  name: string;
  email: string;
  role: Role;
  department: Department;
  academicId: string;
  creditsCompleted?: number;
  phone?: string;
  bio?: string;
  passwordUpdatedAt?: string;
  standingNote?: string;
}

export interface AssessmentScores {
  midterm: number;
  lab: number;
  project: number;
  final: number;
}

export interface AssessmentWeights {
  midterm: number;
  lab: number;
  project: number;
  final: number;
}

export interface ScheduleSlot {
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';
  startTime: string;
  endTime: string;
  room: string;
}

export interface RubricCriterion {
  id: string;
  label: string;
  maxPoints: number;
}

export interface CourseResource {
  id: string;
  label: string;
  url: string;
  kind: 'reading' | 'slides' | 'lab' | 'video';
}

export interface CourseModule {
  id: string;
  title: string;
  weekNumber: number;
  releaseDate: string; // YYYY-MM-DD
  description: string;
  published: boolean;
  completed?: boolean;
  resources: CourseResource[];
}

export interface CourseDeadline {
  id: string;
  title: string;
  dueDate: string;
  type: 'Assignment' | 'Exam' | 'Lab Report' | 'Studio Review' | 'Quiz';
  category?: keyof AssessmentScores;
  maxAttempts?: number;
  latePenaltyPctPerDay?: number;
  moduleId?: string;
  instructions?: string;
  rubricCriteria?: RubricCriterion[];
}

export interface Course {
  id: string;
  code: string;
  title: string;
  department: Department;
  credits: number;
  maxSeats: number;
  lecturerId: string;
  lecturerUid?: string;
  termId?: string;
  sectionCode?: string;
  archived?: boolean;
  prerequisites?: string[];
  weights?: AssessmentWeights;
  dropLowestLab?: boolean;
  syllabusCompletion: number;
  schedule: ScheduleSlot[];
  deadlines: CourseDeadline[];
  modules?: CourseModule[];
  gradesLocked?: boolean;
  gradesSubmittedAt?: string;
}

export interface Enrollment {
  id: string;
  studentId: string;
  studentUid?: string;
  courseId: string;
  lecturerUid?: string;
  termId?: string;
  sectionCode?: string;
  status: EnrollmentStatus;
  scores: AssessmentScores;
  hasScores?: boolean;
  sessionsAttended: number;
  totalSessions: number;
  submissionStatus: Record<string, 'Submitted' | 'Pending'>;
  gradesLocked?: boolean;
  letterGrade?: string;
  waitlistPosition?: number;
  droppedAt?: string;
  overrideReason?: string;
}

export type SubmissionStatus = 'Pending' | 'Submitted' | 'Reviewed';

export interface Submission {
  id: string;
  enrollmentId: string;
  studentId: string;
  studentUid?: string;
  courseId: string;
  lecturerUid?: string;
  deadlineId: string;
  status: SubmissionStatus;
  submissionText: string;
  lecturerFeedback: string;
  attachmentName?: string;
  attachmentUrl?: string;
  attemptCount?: number;
  isLate?: boolean;
  lateDays?: number;
  rubricScores?: Record<string, number>;
  computedScore?: number;
  submittedAt?: string;
  reviewedAt?: string;
}

export interface AttendanceSession {
  id: string;
  courseId: string;
  courseCode?: string;
  termId: string;
  lecturerId?: string;
  lecturerUid: string;
  sessionNumber: number;
  date: string;
  status: 'open' | 'closed';
  tokenNonce: string;
  createdAt: string;
  expiresAt: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type AttendanceMethod = 'qr' | 'rollcall' | 'excused_approval';

export interface AttendanceReceipt {
  id: string;
  sessionId: string;
  courseId: string;
  enrollmentId: string;
  studentId: string;
  studentUid: string;
  lecturerUid: string;
  status: AttendanceStatus;
  method: AttendanceMethod;
  recordedAt: string;
}

export interface LiveAttendanceSession {
  id: string;
  courseId: string;
  courseCode?: string;
  termId: string;
  sessionNumber: number;
  lecturerId: string;
  lecturerUid: string;
  publicVerifyKey?: JsonWebKey;
  codeVerifier?: string;
  startedAt: string;
  endedAt?: string;
  isActive: boolean;
  gracePeriodMinutes: number;
  requireCampusLocation: boolean;
  campusLat?: number;
  campusLng?: number;
  radiusMeters?: number;
}

export type CheckInMethod = 'qr' | 'code' | 'rollcall' | 'excused_approval';

export interface SessionAttendanceRecord {
  id: string;
  sessionId: string;
  enrollmentId: string;
  courseId: string;
  studentId: string;
  studentUid: string;
  lecturerUid: string;
  status: AttendanceStatus;
  method: CheckInMethod;
  checkedInAt: string;
  distanceMeters?: number;
}

export interface ExcusedAbsenceRequest {
  id: string;
  enrollmentId: string;
  courseId: string;
  courseCode: string;
  studentId: string;
  studentUid: string;
  lecturerUid: string;
  sessionDate: string;
  reason: string;
  attachmentName?: string;
  status: 'pending' | 'approved' | 'denied';
  reviewerNote?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface FinancialInvoice {
  id: string;
  studentId: string;
  studentUid?: string;
  termId: string;
  title: string;
  category: 'tuition' | 'lab_fee' | 'scholarship' | 'payment';
  amountCents: number; // positive = charge, negative = scholarship/payment credit
  status: 'paid' | 'due' | 'credited' | 'waived';
  issuedAt: string;
  paidAt?: string;
  receiptNumber?: string;
}

export type HoldType = 'financial' | 'registrar' | 'academic' | 'library';

export interface Hold {
  id: string;
  studentId: string;
  studentUid?: string;
  type: HoldType;
  title: string;
  reason: string;
  blocksRegistration: boolean;
  blocksTranscript: boolean;
  active: boolean;
  placedBy: string;
  placedAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
}

export type AdmissionStatus = 'Applied' | 'Verified' | 'Admitted' | 'Enrolled' | 'Declined';
export type ApplicationStatus = AdmissionStatus;

export interface AdmissionsApplication {
  id: string;
  applicantName: string;
  email: string;
  department: Department;
  program: string;
  status: AdmissionStatus;
  documentsVerified: {
    transcript: boolean;
    idVerified: boolean;
    statement: boolean;
  };
  appliedAt: string;
  reviewedBy?: string;
  provisionedUserId?: string;
  notes?: string;
}

export interface GradeOverride {
  id: string;
  enrollmentId: string;
  studentId: string;
  studentUid: string;
  courseId: string;
  actorId: string;
  actorName: string;
  previousScores: AssessmentScores;
  newScores: AssessmentScores;
  reason: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorUid: string;
  actorName: string;
  targetId: string;
  targetLabel: string;
  action: string;
  previousValue: string;
  newValue: string;
  reason: string;
  createdAt: string;
}

export type AnnouncementScope = 'all' | 'department' | 'course' | 'direct';
export type AnnouncementPriority = 'normal' | 'urgent';

export interface Announcement {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorUid?: string;
  authorName: string;
  authorRole: 'lecturer' | 'admin';
  scope: AnnouncementScope;
  targetId: string;
  priority: AnnouncementPriority;
  createdAt: string;
  readBy?: string[];
}

export interface ThresholdConfig {
  goodGrade: number; // default 80
  passGrade: number; // default 60
  goodAttendance: number; // default 85
  passAttendance: number; // default 75
}

export type MetricType = 'grade' | 'attendance' | 'gpa';

export type MetricTier = 'good' | 'average' | 'bad';
