export type Role = 'student' | 'lecturer' | 'admin';

export type Department = 'Computer Science' | 'Economics' | 'Engineering' | 'Design';

export interface User {
  id: string;
  uid?: string;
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

export interface ScheduleSlot {
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';
  startTime: string;
  endTime: string;
  room: string;
}

export interface CourseDeadline {
  id: string;
  title: string;
  dueDate: string;
  type: 'Assignment' | 'Exam' | 'Lab Report' | 'Studio Review';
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
  syllabusCompletion: number;
  schedule: ScheduleSlot[];
  deadlines: CourseDeadline[];
}

export interface Enrollment {
  id: string;
  studentId: string;
  studentUid?: string;
  courseId: string;
  lecturerUid?: string;
  scores: AssessmentScores;
  sessionsAttended: number;
  totalSessions: number;
  submissionStatus: Record<string, 'Submitted' | 'Pending'>;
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
  submittedAt?: string;
  reviewedAt?: string;
}

export type AnnouncementScope = 'all' | 'department' | 'course';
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
