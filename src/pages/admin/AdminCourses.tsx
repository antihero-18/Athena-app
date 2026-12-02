import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Edit3, FileSpreadsheet, Plus, Search, Upload } from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { Course, Department, ScheduleSlot } from '../../types/academic';
import { ParsedCourseRow, ParsedCsvResult, parseCoursesCsv } from '../../utils/imports';
import { buildApiUrl } from '../../utils/rollingQr';

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

const SAMPLE_COURSES_CSV = `code,title,department,credits,maxSeats,lecturerEmail
CS-402,Distributed Consensus Systems,Computer Science,4,30,m.patel@lecturer.edu
DES-310,Swiss Grid Typography,Design,3,24,e.thorne@lecturer.edu`;

export function AdminCourses() {
  const {
    firebaseUser,
    courses,
    terms,
    enrollments,
    users,
    addCourse,
    editCourse,
    bulkImportCourses,
  } = useAcademic();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'All' | Department>('All');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  const lecturers = useMemo(
    () => users.filter((u) => u.role === 'lecturer'),
    [users]
  );

  const activeTerm = useMemo(
    () => terms.find((t) => t.status === 'active') ?? terms[0],
    [terms]
  );

  // Create Course modal state
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState<Department>('Computer Science');
  const [termId, setTermId] = useState(() => activeTerm?.id ?? 'term-2026-fa');
  const [sectionCode, setSectionCode] = useState('01');
  const [credits, setCredits] = useState(4);
  const [maxSeats, setMaxSeats] = useState(30);
  const [lecturerId, setLecturerId] = useState(() => lecturers[0]?.id ?? 'lec-1');
  const [day, setDay] = useState<ScheduleSlot['day']>('Mon');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:30');
  const [room, setRoom] = useState('Hall B-204');
  const [prereqsRaw, setPrereqsRaw] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Edit Course modal state
  const [editTitle, setEditTitle] = useState('');
  const [editDept, setEditDept] = useState<Department>('Computer Science');
  const [editCredits, setEditCredits] = useState(4);
  const [editSeats, setEditSeats] = useState(30);
  const [editLecturerId, setEditLecturerId] = useState('');
  const [editSectionCode, setEditSectionCode] = useState('01');
  const [editArchived, setEditArchived] = useState(false);
  const [editDay, setEditDay] = useState<ScheduleSlot['day']>('Mon');
  const [editStart, setEditStart] = useState('10:00');
  const [editEnd, setEditEnd] = useState('11:30');
  const [editRoom, setEditRoom] = useState('Hall B-204');
  const [editError, setEditError] = useState<string | null>(null);

  // Bulk CSV Course Import state
  const [csvText, setCsvText] = useState(SAMPLE_COURSES_CSV);
  const [parsedResult, setParsedResult] = useState<ParsedCsvResult<ParsedCourseRow> | null>(null);
  const [importing, setImporting] = useState(false);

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
    setTermId(activeTerm?.id ?? terms[0]?.id ?? 'term-2026-fa');
    setIsModalOpen(true);
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const prerequisites = prereqsRaw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const res = await addCourse({
      code,
      title,
      department,
      termId,
      sectionCode: sectionCode.trim() || '01',
      credits,
      maxSeats,
      lecturerId,
      prerequisites,
      schedule: [{ day, startTime, endTime, room: room.trim() || 'TBA' }],
      deadlines: [
        {
          id: `dl-${Date.now()}`,
          title: 'Course Term Project Proposal',
          dueDate: '2026-12-10',
          type: 'Assignment',
          category: 'project',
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
    setPrereqsRaw('');
    setCredits(4);
    setMaxSeats(30);
    setFormError(null);
    setIsModalOpen(false);
  };

  const handleOpenEdit = (course: Course) => {
    setEditError(null);
    setEditingCourse(course);
    setEditTitle(course.title);
    setEditDept(course.department);
    setEditCredits(course.credits);
    setEditSeats(course.maxSeats);
    setEditLecturerId(course.lecturerId);
    setEditSectionCode(course.sectionCode ?? '01');
    setEditArchived(Boolean(course.archived));
    const slot = course.schedule[0];
    setEditDay(slot?.day ?? 'Mon');
    setEditStart(slot?.startTime ?? '10:00');
    setEditEnd(slot?.endTime ?? '11:30');
    setEditRoom(slot?.room ?? 'Hall B-204');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse) return;
    const res = await editCourse({
      courseId: editingCourse.id,
      title: editTitle,
      department: editDept,
      credits: editCredits,
      maxSeats: editSeats,
      lecturerId: editLecturerId,
      sectionCode: editSectionCode,
      archived: editArchived,
      schedule: [{ day: editDay, startTime: editStart, endTime: editEnd, room: editRoom }],
    });
    if (!res.ok) {
      setEditError(res.error ?? 'Could not update course.');
      return;
    }
    setStatusBanner(res.message ?? 'Course updated.');
    setEditingCourse(null);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(content);
      setParsedResult(null);
    };
    reader.readAsText(file);
  };

  const handleValidateCsv = async () => {
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetch(buildApiUrl('/api/imports/validate'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ kind: 'courses', csvText }),
        });
        if (resp.ok) {
          const json = (await resp.json()) as ParsedCsvResult<ParsedCourseRow>;
          setParsedResult(json);
          return;
        }
      } catch {
        // Local validation fallback
      }
    }
    setParsedResult(parseCoursesCsv(csvText));
  };

  const handleConfirmBulkImport = async () => {
    if (!parsedResult || parsedResult.validRows.length === 0 || importing) return;
    setImporting(true);
    const summary = await bulkImportCourses(parsedResult.validRows);
    setImporting(false);
    setStatusBanner(
      summary.ok
        ? summary.message ?? `Imported ${summary.importedCount} courses.`
        : summary.error ?? 'Bulk import failed.'
    );
    if (summary.ok) {
      setIsBulkOpen(false);
      setParsedResult(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Institutional Course Catalog
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Schedule sections with conflict detection, edit seats, and run CSV catalog imports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => {
              setParsedResult(null);
              setIsBulkOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Bulk CSV Import</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={handleOpenModal}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Add Course</span>
          </motion.button>
        </div>
      </div>

      {statusBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-4 py-3 text-xs font-medium text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]"
        >
          <span>{statusBanner}</span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setStatusBanner(null)}
            className="ml-4 min-h-[28px] px-2 underline"
          >
            Dismiss
          </motion.button>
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
            <motion.button
              key={dept}
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setDeptFilter(dept)}
              className={`min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                deptFilter === dept
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {dept === 'Computer Science' ? 'CS' : dept}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Mobile Cards (< 768px) */}
      <SwissGrid className="space-y-3 md:hidden">
        {filteredCourses.map((course) => {
          const lecturer = users.find((u) => u.id === course.lecturerId);
          const enrolledCount = enrollments.filter(
            (e) => e.courseId === course.id && e.status === 'enrolled'
          ).length;
          const waitlistedCount = enrollments.filter(
            (e) => e.courseId === course.id && e.status === 'waitlisted'
          ).length;
          return (
            <SwissItem
              key={course.id}
              className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                    {course.code} {course.sectionCode ? `(${course.sectionCode})` : ''} ·{' '}
                    {course.department}
                  </span>
                  <h2 className="mt-1 font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                    {lecturer?.name ?? 'Unassigned'}
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => handleOpenEdit(course)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </motion.button>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#E5E5E5] pt-3 text-xs dark:border-[#262626]">
                <div>
                  <span className="block text-[11px] text-[#737373]">Seats</span>
                  <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {enrolledCount}/{course.maxSeats}
                    {waitlistedCount > 0 ? ` (+${waitlistedCount}w)` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#737373]">Credits</span>
                  <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.credits} cr
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#737373]">Schedule</span>
                  <span className="font-mono-tabular text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {course.schedule.map((s) => `${s.day} ${s.startTime}`).join(', ')}
                  </span>
                </div>
              </div>
            </SwissItem>
          );
        })}
      </SwissGrid>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
        {filteredCourses.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#737373]">
            No courses match the current filter.
          </div>
        ) : (
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                <th className="px-6 py-3.5">Course & Section</th>
                <th className="px-4 py-3.5">Department</th>
                <th className="px-4 py-3.5">Faculty</th>
                <th className="px-4 py-3.5 text-right">Credits</th>
                <th className="px-4 py-3.5 text-right">Seat Utilization</th>
                <th className="px-4 py-3.5 text-right">Status</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
              {filteredCourses.map((course) => {
                const lecturer = users.find((u) => u.id === course.lecturerId);
                const enrolledCount = enrollments.filter(
                  (e) => e.courseId === course.id && e.status === 'enrolled'
                ).length;
                const waitlistedCount = enrollments.filter(
                  (e) => e.courseId === course.id && e.status === 'waitlisted'
                ).length;
                const isNearFull = enrolledCount >= course.maxSeats;

                return (
                  <tr
                    key={course.id}
                    className="transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-6 py-4">
                      <div className="font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                        {course.code} {course.sectionCode ? `· Sec ${course.sectionCode}` : ''}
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
                      {waitlistedCount > 0 ? ` (+${waitlistedCount}w)` : ''}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          course.archived
                            ? 'bg-[#737373] text-white'
                            : course.gradesLocked
                            ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                            : 'border border-[#E5E5E5] text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]'
                        }`}
                      >
                        {course.archived
                          ? 'Archived'
                          : course.gradesLocked
                          ? 'Locked'
                          : 'Active'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        transition={SWISS_TAP_TRANSITION}
                        onClick={() => handleOpenEdit(course)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </motion.button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Course Modal */}
      <ModalDialog
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Add Catalog Course"
        subtitle="Creates a scheduled section with automatic instructor/room conflict checks"
      >
        <form onSubmit={handleCreateCourse} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="crs-code" className="mb-1.5 block text-xs font-medium">
                Course Code
              </label>
              <input
                id="crs-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CS-402"
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="crs-title" className="mb-1.5 block text-xs font-medium">
                Course Title
              </label>
              <input
                id="crs-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Distributed Systems Architecture"
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="crs-term" className="mb-1.5 block text-xs font-medium">
                Academic Term
              </label>
              <select
                id="crs-term"
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              >
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="crs-dept" className="mb-1.5 block text-xs font-medium">
                Department
              </label>
              <select
                id="crs-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="crs-lecturer" className="mb-1.5 block text-xs font-medium">
                Assigned Lecturer
              </label>
              <select
                id="crs-lecturer"
                value={lecturerId}
                onChange={(e) => setLecturerId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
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
              <label htmlFor="crs-sec" className="mb-1.5 block text-xs font-medium">
                Section
              </label>
              <input
                id="crs-sec"
                type="text"
                value={sectionCode}
                onChange={(e) => setSectionCode(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="crs-credits" className="mb-1.5 block text-xs font-medium">
                Credits
              </label>
              <input
                id="crs-credits"
                type="number"
                min={1}
                max={12}
                value={credits}
                onChange={(e) => setCredits(Number(e.target.value))}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="crs-seats" className="mb-1.5 block text-xs font-medium">
                Max Seats
              </label>
              <input
                id="crs-seats"
                type="number"
                min={1}
                max={300}
                value={maxSeats}
                onChange={(e) => setMaxSeats(Number(e.target.value))}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="crs-day" className="mb-1.5 block text-xs font-medium">
                Day
              </label>
              <select
                id="crs-day"
                value={day}
                onChange={(e) => setDay(e.target.value as ScheduleSlot['day'])}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              >
                {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="crs-room" className="mb-1.5 block text-xs font-medium">
                Room
              </label>
              <input
                id="crs-room"
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="crs-start" className="mb-1.5 block text-xs font-medium">
                Start Time
              </label>
              <input
                id="crs-start"
                type="text"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="crs-end" className="mb-1.5 block text-xs font-medium">
                End Time
              </label>
              <input
                id="crs-end"
                type="text"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="crs-prereq" className="mb-1.5 block text-xs font-medium">
              Prerequisite Codes (comma-separated, optional)
            </label>
            <input
              id="crs-prereq"
              type="text"
              value={prereqsRaw}
              onChange={(e) => setPrereqsRaw(e.target.value)}
              placeholder="e.g. CS-201, CS-301"
              className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
            />
          </div>

          {formError && (
            <p className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs font-medium text-[#DC2626]">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setIsModalOpen(false)}
              className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium dark:border-[#262626]"
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              Create Course
            </motion.button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit / Archive Course Modal */}
      <ModalDialog
        open={editingCourse !== null}
        onClose={() => setEditingCourse(null)}
        title={editingCourse ? `Edit ${editingCourse.code}` : 'Edit Course'}
        subtitle="Update schedule, capacity, assigned faculty, or archive section"
      >
        {editingCourse && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label htmlFor="edit-crs-title" className="mb-1 block text-xs font-medium">
                Course Title
              </label>
              <input
                id="edit-crs-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-crs-dept" className="mb-1 block text-xs font-medium">
                  Department
                </label>
                <select
                  id="edit-crs-dept"
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value as Department)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-crs-lec" className="mb-1 block text-xs font-medium">
                  Lecturer
                </label>
                <select
                  id="edit-crs-lec"
                  value={editLecturerId}
                  onChange={(e) => setEditLecturerId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  {lecturers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="edit-crs-sec" className="mb-1 block text-xs font-medium">
                  Section
                </label>
                <input
                  id="edit-crs-sec"
                  type="text"
                  value={editSectionCode}
                  onChange={(e) => setEditSectionCode(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="edit-crs-credits" className="mb-1 block text-xs font-medium">
                  Credits
                </label>
                <input
                  id="edit-crs-credits"
                  type="number"
                  min={1}
                  max={12}
                  value={editCredits}
                  onChange={(e) => setEditCredits(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="edit-crs-seats" className="mb-1 block text-xs font-medium">
                  Max Seats
                </label>
                <input
                  id="edit-crs-seats"
                  type="number"
                  min={1}
                  max={500}
                  value={editSeats}
                  onChange={(e) => setEditSeats(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label htmlFor="edit-crs-day" className="mb-1 block text-xs font-medium">
                  Day
                </label>
                <select
                  id="edit-crs-day"
                  value={editDay}
                  onChange={(e) => setEditDay(e.target.value as ScheduleSlot['day'])}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-crs-start" className="mb-1 block text-xs font-medium">
                  Start
                </label>
                <input
                  id="edit-crs-start"
                  type="text"
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="edit-crs-end" className="mb-1 block text-xs font-medium">
                  End
                </label>
                <input
                  id="edit-crs-end"
                  type="text"
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="edit-crs-room" className="mb-1 block text-xs font-medium">
                  Room
                </label>
                <input
                  id="edit-crs-room"
                  type="text"
                  value={editRoom}
                  onChange={(e) => setEditRoom(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
              <input
                type="checkbox"
                checked={editArchived}
                onChange={(e) => setEditArchived(e.target.checked)}
                className="h-4 w-4 accent-[#0A0A0A]"
              />
              <span>Archive course section (removes from active student registration)</span>
            </label>

            {editError && (
              <p className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs font-medium text-[#DC2626]">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                transition={SWISS_TAP_TRANSITION}
                onClick={() => setEditingCourse(null)}
                className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium dark:border-[#262626]"
              >
                Cancel
              </motion.button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                transition={SWISS_TAP_TRANSITION}
                className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
              >
                Save Changes
              </motion.button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Bulk CSV Course Import Modal */}
      <ModalDialog
        open={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        title="Bulk CSV Catalog Import"
        subtitle="Validate columns (code, title, department, credits, maxSeats, lecturerEmail) with row-level errors"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
            <div className="flex items-center gap-2 text-xs text-[#737373]">
              <FileSpreadsheet className="h-4 w-4" />
              <span>Upload CSV file or paste rows below</span>
            </div>
            <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]">
              <Upload className="h-3.5 w-3.5" />
              <span>Choose .csv</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <label htmlFor="bulk-courses-csv" className="mb-1.5 block text-xs font-medium">
              CSV Content
            </label>
            <textarea
              id="bulk-courses-csv"
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setParsedResult(null);
              }}
              className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
            />
          </div>

          {parsedResult && (
            <div className="space-y-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                <span className="text-[#16A34A] dark:text-[#3B6824]">
                  {parsedResult.validRows.length} valid course row
                  {parsedResult.validRows.length === 1 ? '' : 's'}
                </span>
                <span
                  className={
                    parsedResult.errors.length > 0 ? 'text-[#DC2626]' : 'text-[#737373]'
                  }
                >
                  {parsedResult.errors.length} validation error
                  {parsedResult.errors.length === 1 ? '' : 's'}
                </span>
              </div>

              {parsedResult.errors.length > 0 && (
                <ul className="max-h-36 space-y-1.5 overflow-y-auto border-t border-[#E5E5E5] pt-2 text-xs text-[#DC2626] dark:border-[#262626]">
                  {parsedResult.errors.map((err, idx) => (
                    <li key={`${err.rowNumber}-${idx}`} className="font-mono-tabular">
                      Row {err.rowNumber}: {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => void handleValidateCsv()}
              className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium dark:border-[#262626]"
            >
              Validate CSV
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              disabled={!parsedResult || parsedResult.validRows.length === 0 || importing}
              onClick={() => void handleConfirmBulkImport()}
              className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              {importing
                ? 'Importing...'
                : `Import ${parsedResult?.validRows.length ?? 0} Valid Courses`}
            </motion.button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
