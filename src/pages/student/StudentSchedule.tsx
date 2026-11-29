import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Download } from 'lucide-react';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';

const DAYS: ('Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri')[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const DAY_FULL: Record<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri', string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
};
const ICS_DAY_MAP: Record<'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri', string> = {
  Mon: 'MO',
  Tue: 'TU',
  Wed: 'WE',
  Thu: 'TH',
  Fri: 'FR',
};

export function StudentSchedule() {
  const { currentUser, terms, courses, enrollments, users } = useAcademic();
  const [selectedTermId, setSelectedTermId] = useState<string>(
    () => terms.find((t) => t.status === 'active')?.id ?? terms[0]?.id ?? 'term-2026-fa'
  );

  const enrolledCourses = useMemo(() => {
    if (!currentUser) return [];
    const courseIds = new Set(
      enrollments
        .filter(
          (e) =>
            e.studentId === currentUser.id &&
            e.status === 'enrolled' &&
            (e.termId ?? 'term-2026-fa') === selectedTermId
        )
        .map((e) => e.courseId)
    );
    return courses.filter((c) => courseIds.has(c.id));
  }, [currentUser, courses, enrollments, selectedTermId]);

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

  const handleDownloadIcs = () => {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ATHENA Academic//Student Timetable//EN',
    ];
    const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const dayDateSeed: Record<string, string> = {
      Mon: '20260907',
      Tue: '20260908',
      Wed: '20260909',
      Thu: '20260910',
      Fri: '20260911',
    };

    for (const c of enrolledCourses) {
      c.schedule.forEach((slot, idx) => {
        const startHHMM = slot.startTime.replace(':', '') + '00';
        const endHHMM = slot.endTime.replace(':', '') + '00';
        const baseDay = dayDateSeed[slot.day] ?? '20260907';
        lines.push(
          'BEGIN:VEVENT',
          `UID:${c.id}-${slot.day}-${idx}@athena.edu`,
          `DTSTAMP:${nowStamp}`,
          `DTSTART:${baseDay}T${startHHMM}`,
          `DTEND:${baseDay}T${endHHMM}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAY_MAP[slot.day]};COUNT=15`,
          `SUMMARY:${c.code} - ${c.title}`,
          `LOCATION:${slot.room}`,
          'END:VEVENT'
        );
      });
    }
    lines.push('END:VCALENDAR');

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `athena-schedule-${selectedTermId}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Weekly Schedule
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Monday through Friday conflict-free timetable · Room assignments and lecture times
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select term timetable"
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            className="h-10 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            disabled={enrolledCourses.length === 0}
            onClick={handleDownloadIcs}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] disabled:opacity-40 dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .ICS</span>
          </motion.button>
        </div>
      </div>

      {enrolledCourses.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-10 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
          No active enrolled classes scheduled for this term.
        </div>
      ) : (
        <SwissGrid className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          {scheduleByDay.map((col) => (
            <SwissItem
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
                  <div className="flex flex-1 items-center justify-center py-8 text-xs text-[#737373]">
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
            </SwissItem>
          ))}
        </SwissGrid>
      )}
    </div>
  );
}
