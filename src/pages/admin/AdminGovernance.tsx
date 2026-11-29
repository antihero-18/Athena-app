import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Gavel,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { AssessmentScores, HoldType } from '../../types/academic';
import { computeCourseAverage, scoreToLetterGrade } from '../../utils/metrics';

export function AdminGovernance() {
  const {
    users,
    courses,
    enrollments,
    holds,
    auditLogs,
    placeHold,
    resolveHold,
    overrideGrade,
  } = useAcademic();

  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  // Place Hold modal state
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdStudentId, setHoldStudentId] = useState(students[0]?.id ?? '');
  const [holdType, setHoldType] = useState<HoldType>('financial');
  const [holdTitle, setHoldTitle] = useState('');
  const [holdReason, setHoldReason] = useState('');
  const [blocksRegistration, setBlocksRegistration] = useState(true);
  const [blocksTranscript, setBlocksTranscript] = useState(false);

  // Grade Override state
  const activeEnrollments = useMemo(
    () => enrollments.filter((e) => e.status === 'enrolled' || e.status === 'completed'),
    [enrollments]
  );
  const [selectedEnrId, setSelectedEnrId] = useState(activeEnrollments[0]?.id ?? '');
  const selectedEnr = useMemo(
    () => activeEnrollments.find((e) => e.id === selectedEnrId) ?? activeEnrollments[0],
    [activeEnrollments, selectedEnrId]
  );
  const [overrideScores, setOverrideScores] = useState<AssessmentScores>(
    selectedEnr?.scores ?? { midterm: 75, lab: 75, project: 75, final: 75 }
  );
  const [overrideReason, setOverrideReason] = useState('');
  const [submittingOverride, setSubmittingOverride] = useState(false);

  const handleSelectEnrollment = (enrId: string) => {
    setSelectedEnrId(enrId);
    const match = enrollments.find((e) => e.id === enrId);
    if (match) {
      setOverrideScores({ ...match.scores });
    }
  };

  const handlePlaceHold = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const res = await placeHold({
      studentId: holdStudentId || students[0]?.id || '',
      type: holdType,
      title: holdTitle,
      reason: holdReason,
      blocksRegistration,
      blocksTranscript,
    });
    if (res.ok) {
      setBanner({ type: 'ok', text: res.message ?? 'Hold placed.' });
      setHoldModalOpen(false);
      setHoldTitle('');
      setHoldReason('');
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Failed to place hold.' });
    }
  };

  const handleResolveHold = async (holdId: string) => {
    setBanner(null);
    const res = await resolveHold(holdId, 'Cleared by Registrar Office');
    if (res.ok) {
      setBanner({ type: 'ok', text: res.message ?? 'Hold resolved.' });
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Failed to release hold.' });
    }
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEnr) return;
    setSubmittingOverride(true);
    setBanner(null);
    const res = await overrideGrade(selectedEnr.id, overrideScores, overrideReason);
    setSubmittingOverride(false);
    if (res.ok) {
      setBanner({ type: 'ok', text: res.message ?? 'Official grade override saved.' });
      setOverrideReason('');
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Grade override rejected.' });
    }
  };

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.targetLabel.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 border-b border-[#E5E5E5] pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-[#262626]">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Governance, Holds &amp; Audit Log
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Manage student holds, execute official registrar grade overrides, and inspect immutable institutional audit logs.
          </p>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          transition={SWISS_TAP_TRANSITION}
          onClick={() => setHoldModalOpen(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Place New Hold
        </motion.button>
      </div>

      {banner && (
        <div
          role={banner.type === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs ${
            banner.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Holds & Grade Override Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Holds Panel */}
        <section
          aria-label="Institutional Holds Manager"
          className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
        >
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Student Holds ({holds.filter((h) => h.active).length} Active)
            </h2>
            <FileWarning className="h-4 w-4 text-[#737373]" />
          </div>

          {holds.length === 0 ? (
            <p className="mt-4 py-6 text-center text-xs text-[#737373]">No holds on record.</p>
          ) : (
            <SwissGrid className="mt-4 space-y-3">
              {holds.map((hold) => {
                const stu = users.find((u) => u.id === hold.studentId);
                return (
                  <SwissItem
                    key={hold.id}
                    className="rounded-lg border border-[#E5E5E5] bg-white p-4 dark:border-[#262626] dark:bg-[#0A0A0A]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono-tabular text-[11px] text-[#737373]">
                          {stu?.name ?? hold.studentId} ({stu?.academicId ?? 'STU'}) ·{' '}
                          {hold.type.toUpperCase()}
                        </span>
                        <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          {hold.title}
                        </h3>
                      </div>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          hold.active
                            ? 'border-[#DC2626]/40 text-[#DC2626]'
                            : 'border-[#16A34A]/40 text-[#16A34A] dark:text-[#3B6824]'
                        }`}
                      >
                        {hold.active ? 'Active' : 'Resolved'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {hold.reason}
                    </p>
                    <div className="mt-3 flex items-center justify-between text-[11px] text-[#737373]">
                      <span>
                        Blocks:{' '}
                        {[
                          hold.blocksRegistration ? 'Registration' : null,
                          hold.blocksTranscript ? 'Transcript' : null,
                        ]
                          .filter(Boolean)
                          .join(' & ') || 'Advisory Only'}
                      </span>
                      {hold.active && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          transition={SWISS_TAP_TRANSITION}
                          onClick={() => void handleResolveHold(hold.id)}
                          className="min-h-[28px] rounded border border-[#16A34A]/40 px-2.5 py-1 text-xs font-medium text-[#16A34A] hover:bg-[#16A34A]/10 dark:text-[#3B6824]"
                        >
                          Release Hold
                        </motion.button>
                      )}
                    </div>
                  </SwissItem>
                );
              })}
            </SwissGrid>
          )}
        </section>

        {/* Official Registrar Grade Override */}
        <section
          aria-label="Official Grade Override"
          className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
        >
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Official Grade Override
            </h2>
            <Gavel className="h-4 w-4 text-[#737373]" />
          </div>

          <form onSubmit={handleOverrideSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="override-enr" className="block text-xs font-medium text-[#737373]">
                Target Enrollment Record
              </label>
              <select
                id="override-enr"
                value={selectedEnr?.id ?? ''}
                onChange={(e) => handleSelectEnrollment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                {activeEnrollments.map((enr) => {
                  const s = users.find((u) => u.id === enr.studentId);
                  const c = courses.find((item) => item.id === enr.courseId);
                  const avg = computeCourseAverage(enr.scores, c?.weights);
                  return (
                    <option key={enr.id} value={enr.id}>
                      {s?.name ?? enr.studentId} — {c?.code ?? enr.courseId} ({avg}% ·{' '}
                      {enr.letterGrade || scoreToLetterGrade(avg)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(['midterm', 'lab', 'project', 'final'] as const).map((field) => (
                <div key={field}>
                  <label
                    htmlFor={`ov-${field}`}
                    className="block text-[11px] font-medium capitalize text-[#737373]"
                  >
                    {field}
                  </label>
                  <input
                    id={`ov-${field}`}
                    type="number"
                    min={0}
                    max={100}
                    value={overrideScores[field]}
                    onChange={(e) =>
                      setOverrideScores((prev) => ({
                        ...prev,
                        [field]: Number(e.target.value),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5 font-mono-tabular text-sm text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                  />
                </div>
              ))}
            </div>

            <div>
              <label htmlFor="ov-reason" className="block text-xs font-medium text-[#737373]">
                Documented Justification (Required for Audit Log)
              </label>
              <input
                id="ov-reason"
                type="text"
                required
                minLength={5}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g., Grade appeal approved by Academic Standards Committee"
                className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
            </div>

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              disabled={submittingOverride || !selectedEnr}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {submittingOverride ? 'Recording Override…' : 'Commit Audited Grade Override'}
            </motion.button>
          </form>
        </section>
      </div>

      {/* Immutable Audit Log Explorer */}
      <section aria-label="Immutable System Audit Log" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Immutable Institutional Audit Log
            </h2>
            <p className="text-xs text-[#737373]">
              Append-only ledger of role updates, term edits, grade locks/overrides, hold releases, and admissions transitions.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
            <input
              type="search"
              aria-label="Filter audit log entries"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search actor, action, target..."
              className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] py-2 pl-9 pr-3 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
            />
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-8 text-center text-xs text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
            No audit events recorded yet. Actions like role changes, holds, grade locks, and overrides appear here automatically.
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] sm:block dark:border-[#262626] dark:bg-[#141414]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626]">
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-3 py-3">Actor</th>
                    <th className="px-3 py-3">Action</th>
                    <th className="px-3 py-3">Target</th>
                    <th className="px-3 py-3">Transition</th>
                    <th className="px-4 py-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] text-xs dark:divide-[#262626]">
                  {filteredLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 font-mono-tabular text-[#737373]">
                        {log.createdAt.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {log.actorName}
                      </td>
                      <td className="px-3 py-3 font-mono-tabular text-[11px] font-semibold">
                        {log.action}
                      </td>
                      <td className="px-3 py-3 text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {log.targetLabel}
                      </td>
                      <td className="px-3 py-3 font-mono-tabular text-[#737373]">
                        {log.previousValue} → {log.newValue}
                      </td>
                      <td className="px-4 py-3 text-[#737373] dark:text-[#A3A3A3]">
                        {log.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <SwissGrid className="space-y-2 sm:hidden">
              {filteredLogs.map((log) => (
                <SwissItem
                  key={log.id}
                  className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs dark:border-[#262626] dark:bg-[#141414]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular font-semibold">{log.action}</span>
                    <span className="font-mono-tabular text-[11px] text-[#737373]">
                      {log.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <div className="mt-1 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {log.targetLabel}
                  </div>
                  <div className="mt-1 text-[#737373]">
                    {log.actorName} · {log.previousValue} → {log.newValue}
                  </div>
                  <p className="mt-1 text-[#737373] dark:text-[#A3A3A3]">{log.reason}</p>
                </SwissItem>
              ))}
            </SwissGrid>
          </>
        )}
      </section>

      <ModalDialog
        open={holdModalOpen}
        onClose={() => setHoldModalOpen(false)}
        title="Place Institutional Hold"
        subtitle="Restrict registration and/or certified transcript export"
      >
        <form onSubmit={handlePlaceHold} className="space-y-4">
          <div>
            <label htmlFor="hold-student" className="block text-xs font-medium text-[#737373]">
              Student
            </label>
            <select
              id="hold-student"
              value={holdStudentId || students[0]?.id || ''}
              onChange={(e) => setHoldStudentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.academicId})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hold-type" className="block text-xs font-medium text-[#737373]">
              Hold Category
            </label>
            <select
              id="hold-type"
              value={holdType}
              onChange={(e) => setHoldType(e.target.value as HoldType)}
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              <option value="financial">Financial</option>
              <option value="academic">Academic</option>
              <option value="registrar">Registrar</option>
              <option value="library">Library</option>
            </select>
          </div>
          <div>
            <label htmlFor="hold-title" className="block text-xs font-medium text-[#737373]">
              Hold Title
            </label>
            <input
              id="hold-title"
              type="text"
              required
              minLength={2}
              value={holdTitle}
              onChange={(e) => setHoldTitle(e.target.value)}
              placeholder="e.g., Outstanding Lab Equipment Balance"
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="hold-reason" className="block text-xs font-medium text-[#737373]">
              Reason &amp; Resolution Guidance
            </label>
            <textarea
              id="hold-reason"
              rows={2}
              required
              minLength={2}
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            />
          </div>
          <div className="flex flex-col gap-2 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={blocksRegistration}
                onChange={(e) => setBlocksRegistration(e.target.checked)}
              />
              <span>Block course registration &amp; waitlist enrollment</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={blocksTranscript}
                onChange={(e) => setBlocksTranscript(e.target.checked)}
              />
              <span>Block official PDF transcript download</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setHoldModalOpen(false)}
              className="min-h-[36px] rounded-lg border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#737373] dark:border-[#262626]"
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              className="min-h-[36px] rounded-lg bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              Place Hold
            </motion.button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
