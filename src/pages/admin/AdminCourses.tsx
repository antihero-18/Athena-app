import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Search, X } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import { Department, ScheduleSlot } from '../../types/academic';
import { SWISS_EASE } from '../../utils/metrics';

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

export function AdminCourses() {
  const { courses, enrollments, users, addCourse } = useAcademic();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const lecturers = useMemo(
    () => users.filter((u) => u.role === 'lecturer'),
    [users]
  );

  // New Course modal state
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState<Department>('Computer Science');
  const [credits, setCredits] = useState(4);
  const [maxSeats, setMaxSeats] = useState(30);
  const [lecturerId, setLecturerId] = useState(() => lecturers[0]?.id ?? 'lec-1');
  const [day, setDay] = useState<ScheduleSlot['day']>('Mon');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:30');
  const [room, setRoom] = useState('Hall B-204');
  const [formError, setFormError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (deptFilter !== 'All' && c.department !== deptFilter) return false;
      if (!q) return true;
      const lecturer = users.find((u) => u.id === c.lecturerId);
      return (
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        (lecturer?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [courses, users, deptFilter, search]);

  const handleOpenModal = () => {
    setFormError(null);
    setLecturerId(lecturers[0]?.id ?? 'lec-1');
    setIsModalOpen(true);
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await addCourse({
      code,
      title,
      department,
      credits,
      maxSeats,
      lecturerId,
      schedule: [{ day, startTime, endTime, room: room.trim() || 'TBA' }],
      deadlines: [
        {
          id: `dl-${Date.now()}`,
          title: 'Course Term Project Proposal',
          dueDate: '2026-12-10',
          type: 'Assignment',
        },
      ],
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Could not add course.');
      return;
    }
    setStatusBanner(res.message ?? 'Course added to catalog.');
    setCode('');
    setTitle('');
    setCredits(4);
    setMaxSeats(30);
    setFormError(null);
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Institutional Course Catalog
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Manage offered courses, seat capacities, and faculty teaching assignments
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenModal}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Course</span>
        </button>
      </div>

      {statusBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-4 py-3 text-xs font-medium text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]"
        >
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="ml-4 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Department Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search course code, title, or faculty..."
            aria-label="Search course catalog"
            className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] pl-10 pr-3.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
          />
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
          {(['All', ...DEPARTMENTS] as const).map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setDeptFilter(dept)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                deptFilter === dept
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {dept === 'Computer Science' ? 'CS' : dept}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Cards (< 768px) */}
      <div className="space-y-3 md:hidden">
        {filteredCourses.map((course) => {
          const lecturer = users.find((u) => u.id === course.lecturerId);
          const enrolledCount = enrollments.filter((e) => e.courseId === course.id).length;
          return (
            <div
              key={course.id}
              className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                    {course.code} · {course.department}
                  </span>
                  <h2 className="mt-1 font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                    {lecturer?.name ?? 'Unassigned'}
                  </p>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] whitespace-nowrap">
                  {enrolledCount}/{course.maxSeats} seats
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#E5E5E5] pt-3 text-xs dark:border-[#262626]">
                <div>
                  <span className="block text-[11px] text-[#737373]">Credits</span>
                  <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.credits} cr
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#737373]">Syllabus</span>
                  <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.syllabusCompletion}%
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#737373]">Schedule</span>
                  <span className="font-mono-tabular text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.schedule.map((s) => s.day).join('/')}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
        {filteredCourses.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#737373]">
            No courses match the current filter.
          </div>
        ) : (
          <table className="w-full min-w-[740px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                <th className="px-6 py-3.5">Course</th>
                <th className="px-4 py-3.5">Department</th>
                <th className="px-4 py-3.5">Faculty</th>
                <th className="px-4 py-3.5 text-right">Credits</th>
                <th className="px-4 py-3.5 text-right">Seat Utilization</th>
                <th className="px-6 py-3.5 text-right">Syllabus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
              {filteredCourses.map((course) => {
                const lecturer = users.find((u) => u.id === course.lecturerId);
                const enrolledCount = enrollments.filter((e) => e.courseId === course.id).length;
                const isNearFull = enrolledCount >= course.maxSeats;

                return (
                  <tr
                    key={course.id}
                    className="transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-6 py-4">
                      <div className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                        {course.code}
                      </div>
                      <div className="mt-0.5 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {course.title}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {course.department}
                    </td>
                    <td className="px-4 py-4 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {lecturer?.name ?? 'Unassigned'}
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tabular">
                      {course.credits}
                    </td>
                    <td
                      className={`px-4 py-4 text-right font-mono-tabular font-medium ${
                        isNearFull
                          ? 'text-[#DC2626]'
                          : 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                      }`}
                    >
                      {enrolledCount} / {course.maxSeats}
                    </td>
                    <td className="px-6 py-4 text-right font-mono-tabular font-medium">
                      {course.syllabusCompletion}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Course Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: SWISS_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
            onClick={() => setIsModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.42, ease: SWISS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-lg border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4 dark:border-[#262626]">
                <h2 className="font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Add Catalog Course
                </h2>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Close modal"
                  className="rounded-lg p-1.5 text-[#737373] hover:bg-black/5 hover:text-[#0A0A0A] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreateCourse} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="crs-code"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Course Code
                    </label>
                    <input
                      id="crs-code"
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="CS-402"
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="crs-title"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Course Title
                    </label>
                    <input
                      id="crs-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Distributed Systems Architecture"
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="crs-dept"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Department
                    </label>
                    <select
                      id="crs-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value as Department)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="crs-lecturer"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Assigned Lecturer
                    </label>
                    <select
                      id="crs-lecturer"
                      value={lecturerId}
                      onChange={(e) => setLecturerId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      {lecturers.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <label
                      htmlFor="crs-credits"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Credits
                    </label>
                    <input
                      id="crs-credits"
                      type="number"
                      min={1}
                      max={12}
                      value={credits}
                      onChange={(e) => setCredits(Number(e.target.value))}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crs-seats"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Max Seats
                    </label>
                    <input
                      id="crs-seats"
                      type="number"
                      min={1}
                      max={300}
                      value={maxSeats}
                      onChange={(e) => setMaxSeats(Number(e.target.value))}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crs-day"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Day
                    </label>
                    <select
                      id="crs-day"
                      value={day}
                      onChange={(e) => setDay(e.target.value as ScheduleSlot['day'])}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="crs-room"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Room
                    </label>
                    <input
                      id="crs-room"
                      type="text"
                      value={room}
                      onChange={(e) => setRoom(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="crs-start"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Start Time
                    </label>
                    <input
                      id="crs-start"
                      type="text"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="crs-end"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      End Time
                    </label>
                    <input
                      id="crs-end"
                      type="text"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    />
                  </div>
                </div>

                {formError && (
                  <p className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs font-medium text-[#DC2626]">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="h-10 rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    Create Course
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
