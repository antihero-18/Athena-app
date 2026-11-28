import React, { useMemo } from 'react';
import { useAcademic } from '../../context/AcademicContext';

const DAYS: ('Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri')[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const DAY_FULL: Record<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri', string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
};

export function StudentSchedule() {
  const { currentUser, courses, enrollments, users } = useAcademic();

  const enrolledCourses = useMemo(() => {
    if (!currentUser) return [];
    const courseIds = new Set(
      enrollments.filter((e) => e.studentId === currentUser.id).map((e) => e.courseId)
    );
    return courses.filter((c) => courseIds.has(c.id));
  }, [currentUser, courses, enrollments]);

  const scheduleByDay = useMemo(() => {
    return DAYS.map((day) => {
      const slots = enrolledCourses
        .flatMap((c) =>
          c.schedule
            .filter((s) => s.day === day)
            .map((s) => ({
              courseCode: c.code,
              courseTitle: c.title,
              lecturer: users.find((u) => u.id === c.lecturerId)?.name ?? 'Faculty',
              ...s,
            }))
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      return { day, full: DAY_FULL[day], slots };
    });
  }, [enrolledCourses, users]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Weekly Schedule
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Monday through Friday timetable · Room assignments and lecture times
        </p>
      </div>

      {/* 5-Column Swiss Grid Timetable */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        {scheduleByDay.map((col) => (
          <div
            key={col.day}
            className="flex flex-col rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]"
          >
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-4 py-3 dark:border-[#262626]">
              <span className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {col.full}
              </span>
              <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                {col.slots.length}
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-3 p-3">
              {col.slots.length === 0 ? (
                <div className="flex flex-1 items-center justify-center py-8 text-xs text-[#737373] dark:text-[#737373]">
                  No lectures
                </div>
              ) : (
                col.slots.map((slot, idx) => (
                  <div
                    key={`${slot.courseCode}-${slot.startTime}-${idx}`}
                    className="rounded-lg border border-[#E5E5E5] bg-white p-3.5 dark:border-[#262626] dark:bg-[#0A0A0A]"
                  >
                    <div className="font-mono-tabular text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {slot.startTime} – {slot.endTime}
                    </div>
                    <div className="mt-2 font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                      {slot.courseCode}
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {slot.courseTitle}
                    </div>
                    <div className="mt-3 flex flex-col gap-0.5 border-t border-[#E5E5E5] pt-2 text-xs text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                      <span>{slot.room}</span>
                      <span className="truncate">{slot.lecturer}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
