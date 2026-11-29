import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, CheckCircle2, ClipboardList, Mail, AlertTriangle } from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { AnnouncementPriority, User } from '../../types/academic';
import {
  computeCourseAverage,
  getAttendancePercentage,
  getMetricBadgeBgClass,
  getMetricTextClass,
  getMetricTier,
} from '../../utils/metrics';

export function LecturerOverview() {
  const {
    currentUser,
    courses,
    enrollments,
    submissions,
    excusedRequests,
    users,
    thresholds,
    isLoadingData,
    navigate,
    openGradebookFor,
    postAnnouncement,
  } = useAcademic();

  // Strict RBAC / zero-IDOR scoping: only courses assigned to the authenticated lecturer
  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter((c) => c.lecturerId === currentUser.id);
  }, [currentUser, courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');

  // 1-to-1 Direct Student Messaging modal state
  const [messageTarget, setMessageTarget] = useState<{
    student: User;
    courseCode: string;
  } | null>(null);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgPriority, setMsgPriority] = useState<AnnouncementPriority>('urgent');
  const [msgStatus, setMsgStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [sendingMsg, setSendingMsg] = useState(false);

  const lecturerCourseIds = useMemo(
    () => new Set(lecturerCourses.map((c) => c.id)),
    [lecturerCourses]
  );

  const scopedEnrollments = useMemo(() => {
    const allowedIds = new Set(
      selectedCourseId === 'all'
        ? lecturerCourses.map((c) => c.id)
        : lecturerCourseIds.has(selectedCourseId)
        ? [selectedCourseId]
        : []
    );

    return enrollments
      .filter(
        (e) =>
          allowedIds.has(e.courseId) &&
          (e.status === 'enrolled' || e.status === 'completed')
      )
      .map((e) => {
        const student = users.find((u) => u.id === e.studentId);
        const course = courses.find((c) => c.id === e.courseId);
        const avg = computeCourseAverage(e.scores, course?.weights, course?.dropLowestLab);
        const attPct = getAttendancePercentage(e.sessionsAttended, e.totalSessions);
        const isGradeRisk = avg < thresholds.passGrade;
        const isAttRisk = attPct < thresholds.passAttendance;
        return {
          enrollment: e,
          student,
          course,
          avg,
          attPct,
          isGradeRisk,
          isAttRisk,
          isAtRisk: isGradeRisk || isAttRisk,
        };
      })
      .filter((item) => item.student && item.course);
  }, [lecturerCourses, lecturerCourseIds, selectedCourseId, enrollments, users, courses, thresholds]);

  const classAverage = useMemo(() => {
    if (scopedEnrollments.length === 0) return 0;
    const total = scopedEnrollments.reduce((s, r) => s + r.avg, 0);
    return Math.round(total / scopedEnrollments.length);
  }, [scopedEnrollments]);

  const classMedian = useMemo(() => {
    if (scopedEnrollments.length === 0) return 0;
    const sorted = [...scopedEnrollments].map((r) => r.avg).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0
      ? sorted[mid]
      : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }, [scopedEnrollments]);

  const passRate = useMemo(() => {
    if (scopedEnrollments.length === 0) return 100;
    const passing = scopedEnrollments.filter((r) => r.avg >= thresholds.passGrade).length;
    return Math.round((passing / scopedEnrollments.length) * 100);
  }, [scopedEnrollments, thresholds.passGrade]);

  const distribution = useMemo(() => {
    const honors = scopedEnrollments.filter((r) => r.avg >= thresholds.goodGrade).length;
    const nominal = scopedEnrollments.filter(
      (r) => r.avg >= thresholds.passGrade && r.avg < thresholds.goodGrade
    ).length;
    const failing = scopedEnrollments.filter((r) => r.avg < thresholds.passGrade).length;
    const total = Math.max(1, scopedEnrollments.length);
    return {
      honors,
      nominal,
      failing,
      honorsPct: Math.round((honors / total) * 100),
      nominalPct: Math.round((nominal / total) * 100),
      failingPct: Math.round((failing / total) * 100),
    };
  }, [scopedEnrollments, thresholds]);

  const atRiskList = useMemo(
    () =>
      scopedEnrollments
        .filter((r) => r.isAtRisk)
        .sort((a, b) => a.avg - b.avg),
    [scopedEnrollments]
  );

  const uniqueAtRiskStudents = useMemo(
    () => new Set(atRiskList.map((r) => r.student!.id)).size,
    [atRiskList]
  );

  // Actionable Faculty "Needs Action" Queue
  const ungradedSubmissions = useMemo(
    () =>
      submissions.filter(
        (s) => s.status === 'Submitted' && lecturerCourseIds.has(s.courseId)
      ),
    [submissions, lecturerCourseIds]
  );

  const pendingExcused = useMemo(
    () =>
      excusedRequests.filter(
        (r) => r.status === 'pending' && lecturerCourseIds.has(r.courseId)
      ),
    [excusedRequests, lecturerCourseIds]
  );

  const handleOpenMessageModal = (student: User, courseCode: string, avg: number, attPct: number) => {
    setMsgStatus(null);
    setMsgTitle(`${courseCode} Academic Check-In`);
    setMsgBody(
      `Hello ${student.name.split(' ')[0]}, please stop by office hours this week to review your ${courseCode} standing (current average: ${avg}%, attendance: ${attPct}%).`
    );
    setMsgPriority('urgent');
    setMessageTarget({ student, courseCode });
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageTarget || sendingMsg) return;
    setSendingMsg(true);
    setMsgStatus(null);
    const res = await postAnnouncement({
      title: msgTitle,
      body: msgBody,
      scope: 'direct',
      targetId: messageTarget.student.id,
      priority: msgPriority,
    });
    setSendingMsg(false);
    if (!res.ok) {
      setMsgStatus({ type: 'error', text: res.error ?? 'Could not send message.' });
      return;
    }
    setMsgStatus({ type: 'ok', text: `Direct notice sent to ${messageTarget.student.name}.` });
  };

  if (isLoadingData && courses.length === 0) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading faculty dashboard">
        <div className="h-8 w-64 animate-pulse rounded bg-[#E5E5E5] dark:bg-[#262626]" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Faculty Overview
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            {currentUser?.name} · {currentUser?.academicId} · {lecturerCourses.length} assigned section
            {lecturerCourses.length === 1 ? '' : 's'}
          </p>
        </div>

        {/* Course Scope Switcher */}
        {lecturerCourses.length > 0 && (
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setSelectedCourseId('all')}
              className={`min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA] ${
                selectedCourseId === 'all'
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              All Courses
            </motion.button>
            {lecturerCourses.map((c) => (
              <motion.button
                key={c.id}
                type="button"
                whileTap={{ scale: 0.98 }}
                transition={SWISS_TAP_TRANSITION}
                onClick={() => setSelectedCourseId(c.id)}
                className={`min-h-[32px] rounded-md px-3 py-1.5 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA] ${
                  selectedCourseId === c.id
                    ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                    : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                }`}
              >
                {c.code}
              </motion.button>
            ))}
          </div>
        )}
      </div>

      {lecturerCourses.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            No Sections Assigned Yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#737373] dark:text-[#A3A3A3]">
            Your faculty account currently has zero assigned sections for this academic term. Contact the Institutional Registrar to assign courses to your schedule.
          </p>
        </div>
      ) : (
        <>
          {/* Needs Action Queue */}
          {(ungradedSubmissions.length > 0 || pendingExcused.length > 0) && (
            <section
              aria-label="Faculty action queue"
              className="rounded-lg border border-[#0A0A0A] bg-[#FAFAFA] p-5 dark:border-[#FAFAFA] dark:bg-[#141414]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-[#0A0A0A] dark:text-[#FAFAFA]" />
                  <h2 className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Needs Action Queue
                  </h2>
                </div>
                <span className="font-mono-tabular text-xs text-[#737373]">
                  {ungradedSubmissions.length + pendingExcused.length} pending item
                  {ungradedSubmissions.length + pendingExcused.length === 1 ? '' : 's'}
                </span>
              </div>

              <SwissGrid className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {ungradedSubmissions.length > 0 && (
                  <SwissItem className="flex items-center justify-between gap-3 rounded-lg border border-[#E5E5E5] bg-white px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
                    <div>
                      <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {ungradedSubmissions.length} Ungraded Deliverable
                        {ungradedSubmissions.length === 1 ? '' : 's'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#737373]">
                        Waiting for rubric scoring & instructor feedback
                      </p>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      onClick={() => navigate('/lecturer/courses')}
                      className="min-h-[36px] rounded-lg bg-[#0A0A0A] px-3 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
                    >
                      Speed Grade
                    </motion.button>
                  </SwissItem>
                )}

                {pendingExcused.length > 0 && (
                  <SwissItem className="flex items-center justify-between gap-3 rounded-lg border border-[#E5E5E5] bg-white px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
                    <div>
                      <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {pendingExcused.length} Excused Absence Request
                        {pendingExcused.length === 1 ? '' : 's'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#737373]">
                        Student attendance petitions awaiting review
                      </p>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      onClick={() => navigate('/lecturer/attendance')}
                      className="min-h-[36px] rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] whitespace-nowrap shrink-0"
                    >
                      Review Requests
                    </motion.button>
                  </SwissItem>
                )}
              </SwissGrid>
            </section>
          )}

          {/* 3 KPI Stat Cards */}
          <SwissGrid className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                  Class Mean / Median
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getMetricBadgeBgClass(
                    classAverage,
                    'grade',
                    thresholds
                  )}`}
                >
                  {getMetricTier(classAverage, 'grade', thresholds) === 'good'
                    ? 'Above Target'
                    : getMetricTier(classAverage, 'grade', thresholds) === 'average'
                    ? 'Nominal'
                    : 'Below Target'}
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <span
                  className={`font-mono-tabular text-4xl font-semibold tracking-tight ${getMetricTextClass(
                    classAverage,
                    'grade',
                    thresholds
                  )}`}
                >
                  {classAverage}
                </span>
                <span className="font-mono-tabular text-sm text-[#737373]">
                  / med {classMedian}
                </span>
              </div>
              <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                Across {scopedEnrollments.length} active enrollment
                {scopedEnrollments.length === 1 ? '' : 's'}
              </p>
            </SwissItem>

            <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                  Pass Rate & Distribution
                </span>
                <span className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                  Threshold ≥{thresholds.passGrade}
                </span>
              </div>
              <div
                className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${
                  passRate >= 80
                    ? 'text-[#16A34A] dark:text-[#3B6824]'
                    : passRate >= 65
                    ? 'text-[#737373]'
                    : 'text-[#DC2626]'
                }`}
              >
                {passRate}%
              </div>
              <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
                <div
                  className="bg-[#16A34A] dark:bg-[#254117]"
                  style={{ width: `${distribution.honorsPct}%` }}
                  title={`Honors: ${distribution.honors}`}
                />
                <div
                  className="bg-[#737373]"
                  style={{ width: `${distribution.nominalPct}%` }}
                  title={`Passing: ${distribution.nominal}`}
                />
                <div
                  className="bg-[#DC2626]"
                  style={{ width: `${distribution.failingPct}%` }}
                  title={`Below threshold: ${distribution.failing}`}
                />
              </div>
              <p className="mt-2 font-mono-tabular text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                Honors {distribution.honors} · Nominal {distribution.nominal} · Below {distribution.failing}
              </p>
            </SwissItem>

            <SwissItem className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                  Students At Risk
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    uniqueAtRiskStudents > 0
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#16A34A] dark:bg-[#254117] text-white'
                  }`}
                >
                  {uniqueAtRiskStudents > 0 ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  <span>{uniqueAtRiskStudents > 0 ? 'Intervention Needed' : 'All Clear'}</span>
                </span>
              </div>
              <div
                className={`mt-4 font-mono-tabular text-4xl font-semibold tracking-tight ${
                  uniqueAtRiskStudents > 0
                    ? 'text-[#DC2626]'
                    : 'text-[#16A34A] dark:text-[#3B6824]'
                }`}
              >
                {uniqueAtRiskStudents}
              </div>
              <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                Grade &lt;{thresholds.passGrade} or attendance &lt;{thresholds.passAttendance}%
              </p>
            </SwissItem>
          </SwissGrid>

          {/* At-Risk Alert List */}
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  At-Risk Student Alerts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/lecturer/gradebook')}
                className="inline-flex min-h-[28px] items-center gap-1 text-xs font-medium text-[#0A0A0A] hover:underline dark:text-[#FAFAFA]"
              >
                <span>Open Gradebook</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
              {atRiskList.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A3A3A3]">
                  No students currently fall below grade ({thresholds.passGrade}) or attendance (
                  {thresholds.passAttendance}%) thresholds.
                </div>
              ) : (
                <SwissGrid className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
                  {atRiskList.map((item) => (
                    <SwissItem
                      key={item.enrollment.id}
                      className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
                          <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                            {item.course!.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.student!.academicId}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.student!.email}</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {item.student!.name}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                        <div className="text-right">
                          <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                            Grade Avg
                          </span>
                          <span
                            className={`font-mono-tabular text-lg font-semibold ${getMetricTextClass(
                              item.avg,
                              'grade',
                              thresholds
                            )}`}
                          >
                            {item.avg}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                            Attendance
                          </span>
                          <span
                            className={`font-mono-tabular text-lg font-semibold ${getMetricTextClass(
                              item.attPct,
                              'attendance',
                              thresholds
                            )}`}
                          >
                            {item.attPct}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            transition={SWISS_TAP_TRANSITION}
                            onClick={() =>
                              handleOpenMessageModal(
                                item.student!,
                                item.course!.code,
                                item.avg,
                                item.attPct
                              )
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>Message</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            transition={SWISS_TAP_TRANSITION}
                            onClick={() => openGradebookFor(item.course!.id, item.student!.id)}
                            className="inline-flex min-h-[36px] items-center rounded-lg bg-[#0A0A0A] px-3 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
                          >
                            Adjust Score
                          </motion.button>
                        </div>
                      </div>
                    </SwissItem>
                  ))}
                </SwissGrid>
              )}
            </div>
          </section>
        </>
      )}

      {/* 1-to-1 Direct Message Modal */}
      <ModalDialog
        open={messageTarget !== null}
        onClose={() => setMessageTarget(null)}
        title="Direct Student Outreach"
        subtitle={
          messageTarget
            ? `To: ${messageTarget.student.name} (${messageTarget.student.academicId}) · ${messageTarget.courseCode}`
            : undefined
        }
      >
        {messageTarget && (
          <form onSubmit={handleSendDirectMessage} className="space-y-4">
            <div>
              <label
                htmlFor="direct-msg-title"
                className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Subject
              </label>
              <input
                id="direct-msg-title"
                type="text"
                required
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
            </div>

            <div>
              <label
                htmlFor="direct-msg-priority"
                className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Priority
              </label>
              <select
                id="direct-msg-priority"
                value={msgPriority}
                onChange={(e) => setMsgPriority(e.target.value as AnnouncementPriority)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                <option value="urgent">Urgent Action Notice</option>
                <option value="normal">Standard Check-In</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="direct-msg-body"
                className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Message
              </label>
              <textarea
                id="direct-msg-body"
                required
                rows={4}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
            </div>

            {msgStatus && (
              <div
                role="status"
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  msgStatus.type === 'ok'
                    ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A]'
                    : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
                }`}
              >
                {msgStatus.text}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMessageTarget(null)}
                className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={sendingMsg}
                className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
              >
                {sendingMsg ? 'Sending...' : 'Send Direct Message'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
