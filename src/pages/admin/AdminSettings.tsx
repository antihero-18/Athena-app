import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, Plus, RotateCcw } from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { AcademicTerm, TermStatus } from '../../types/academic';

export function AdminSettings() {
  const {
    thresholds,
    terms,
    updateThresholds,
    resetThresholds,
    createTerm,
    updateTerm,
  } = useAcademic();

  const [newTermOpen, setNewTermOpen] = useState(false);
  const [editingTerm, setEditingTerm] = useState<AcademicTerm | null>(null);
  const [termBanner, setTermBanner] = useState<string | null>(null);

  // New term form state
  const [code, setCode] = useState('2027-SP');
  const [name, setName] = useState('Spring Semester 2027');
  const [status, setStatus] = useState<TermStatus>('upcoming');
  const [startDate, setStartDate] = useState('2027-01-18');
  const [endDate, setEndDate] = useState('2027-05-14');
  const [registrationOpen, setRegistrationOpen] = useState('2026-12-01');
  const [addDropDeadline, setAddDropDeadline] = useState('2027-02-01');
  const [withdrawDeadline, setWithdrawDeadline] = useState('2027-04-02');
  const [gradeLockDeadline, setGradeLockDeadline] = useState('2027-05-21');

  const handleCreateTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createTerm({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      status,
      startDate,
      endDate,
      registrationOpen,
      addDropDeadline,
      withdrawDeadline,
      gradeLockDeadline,
    });
    if (res.ok) {
      setTermBanner(res.message ?? 'Academic term created.');
      setNewTermOpen(false);
    }
  };

  const handleSaveTermEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTerm) return;
    const res = await updateTerm(editingTerm);
    if (res.ok) {
      setTermBanner(res.message ?? 'Academic term updated.');
      setEditingTerm(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Thresholds & Academic Calendar Settings
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Configure institutional grading thresholds and manage SIS term registration & lock windows
          </p>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          transition={SWISS_TAP_TRANSITION}
          onClick={resetThresholds}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Defaults</span>
        </motion.button>
      </div>

      {/* Live Semantic Spectrum Preview */}
      <section className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Live Grade Color Spectrum (0–100)
          </h2>
          <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
            Pass: {thresholds.passGrade} · Honors: {thresholds.goodGrade}
          </span>
        </div>

        <div className="flex h-3 w-full overflow-hidden rounded-full">
          <div
            className="h-full bg-[#DC2626] transition-all duration-300"
            style={{ width: `${thresholds.passGrade}%` }}
            title={`Below Average: 0–${thresholds.passGrade - 1}`}
          />
          <div
            className="h-full bg-[#737373] transition-all duration-300"
            style={{ width: `${Math.max(0, thresholds.goodGrade - thresholds.passGrade)}%` }}
            title={`Average: ${thresholds.passGrade}–${thresholds.goodGrade - 1}`}
          />
          <div
            className="h-full bg-[#16A34A] dark:bg-[#254117] transition-all duration-300"
            style={{ width: `${Math.max(0, 100 - thresholds.goodGrade)}%` }}
            title={`Above Average: ${thresholds.goodGrade}–100`}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-xs">
          <span className="font-mono-tabular font-medium text-[#DC2626]">
            Below Average: 0 – {thresholds.passGrade - 1}
          </span>
          <span className="font-mono-tabular font-medium text-[#737373]">
            Average: {thresholds.passGrade} – {thresholds.goodGrade - 1}
          </span>
          <span className="font-mono-tabular font-medium text-[#16A34A] dark:text-[#3B6824]">
            Above Average: {thresholds.goodGrade} – 100
          </span>
        </div>
      </section>

      {/* Threshold Controls Grid */}
      <SwissGrid className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SwissItem className="space-y-6 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Academic Grade Thresholds
            </h2>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Controls gradebook colors, student standing, and at-risk flags
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="good-grade-slider"
                className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Good Grade Threshold
              </label>
              <span className="rounded-full bg-[#16A34A] dark:bg-[#254117] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-white">
                ≥ {thresholds.goodGrade}
              </span>
            </div>
            <input
              id="good-grade-slider"
              type="range"
              min={65}
              max={95}
              value={thresholds.goodGrade}
              onChange={(e) =>
                updateThresholds({ goodGrade: Number(e.target.value) })
              }
              className="swiss-slider mt-3 w-full"
            />
          </div>

          <div className="border-t border-[#E5E5E5] pt-5 dark:border-[#262626]">
            <div className="flex items-center justify-between">
              <label
                htmlFor="pass-grade-slider"
                className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Pass / Average Threshold
              </label>
              <span className="rounded-full bg-[#737373] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-white">
                ≥ {thresholds.passGrade}
              </span>
            </div>
            <input
              id="pass-grade-slider"
              type="range"
              min={40}
              max={75}
              value={thresholds.passGrade}
              onChange={(e) =>
                updateThresholds({ passGrade: Number(e.target.value) })
              }
              className="swiss-slider mt-3 w-full"
            />
          </div>
        </SwissItem>

        <SwissItem className="space-y-6 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
          <div className="border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Attendance Policy Thresholds
            </h2>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Controls attendance bar tips and faculty roll-call warnings
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="good-att-slider"
                className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Good Attendance Threshold
              </label>
              <span className="rounded-full bg-[#16A34A] dark:bg-[#254117] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-white">
                ≥ {thresholds.goodAttendance}%
              </span>
            </div>
            <input
              id="good-att-slider"
              type="range"
              min={75}
              max={95}
              value={thresholds.goodAttendance}
              onChange={(e) =>
                updateThresholds({ goodAttendance: Number(e.target.value) })
              }
              className="swiss-slider mt-3 w-full"
            />
          </div>

          <div className="border-t border-[#E5E5E5] pt-5 dark:border-[#262626]">
            <div className="flex items-center justify-between">
              <label
                htmlFor="pass-att-slider"
                className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Minimum Attendance Threshold
              </label>
              <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-white">
                &lt; {thresholds.passAttendance}% Warning
              </span>
            </div>
            <input
              id="pass-att-slider"
              type="range"
              min={50}
              max={85}
              value={thresholds.passAttendance}
              onChange={(e) =>
                updateThresholds({ passAttendance: Number(e.target.value) })
              }
              className="swiss-slider mt-3 w-full"
            />
          </div>
        </SwissItem>
      </SwissGrid>

      {/* Academic Term Lifecycle Manager */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-3 dark:border-[#262626]">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#0A0A0A] dark:text-[#FAFAFA]" />
            <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Academic Term Lifecycle & Deadlines
            </h2>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setNewTermOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Academic Term</span>
          </motion.button>
        </div>

        {termBanner && (
          <div
            role="status"
            className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-4 py-2.5 text-xs font-medium text-[#16A34A]"
          >
            {termBanner}
          </div>
        )}

        <SwissGrid className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {terms.map((t) => (
            <SwissItem
              key={t.id}
              className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-medium text-[#737373]">
                      {t.code}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        t.status === 'active'
                          ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                          : t.status === 'upcoming'
                          ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                          : 'bg-[#737373] text-white'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {t.name}
                  </h3>
                  <p className="mt-0.5 font-mono-tabular text-xs text-[#737373]">
                    {t.startDate} → {t.endDate}
                  </p>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => setEditingTerm({ ...t })}
                  className="min-h-[32px] rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                >
                  Edit Deadlines
                </motion.button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#E5E5E5] pt-3 font-mono-tabular text-xs dark:border-[#262626]">
                <div>
                  <span className="block text-[10px] text-[#737373]">Reg Opens</span>
                  <span>{t.registrationOpen}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#737373]">Add/Drop Cutoff</span>
                  <span>{t.addDropDeadline}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#737373]">Withdraw Cutoff</span>
                  <span>{t.withdrawDeadline}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#737373]">Grade Lock</span>
                  <span>{t.gradeLockDeadline}</span>
                </div>
              </div>
            </SwissItem>
          ))}
        </SwissGrid>
      </section>

      {/* New Academic Term Modal */}
      <ModalDialog
        open={newTermOpen}
        onClose={() => setNewTermOpen(false)}
        title="Create Academic Term"
        subtitle="Define semester dates, add/drop cutoffs, and grade submission lock"
      >
        <form onSubmit={handleCreateTerm} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="nt-code" className="mb-1 block text-xs font-medium">
                Term Code
              </label>
              <input
                id="nt-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="nt-name" className="mb-1 block text-xs font-medium">
                Term Name
              </label>
              <input
                id="nt-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="nt-status" className="mb-1 block text-xs font-medium">
                Status
              </label>
              <select
                id="nt-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TermStatus)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
              >
                <option value="upcoming">Upcoming</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label htmlFor="nt-start" className="mb-1 block text-xs font-medium">
                Start Date
              </label>
              <input
                id="nt-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="nt-end" className="mb-1 block text-xs font-medium">
                End Date
              </label>
              <input
                id="nt-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="nt-reg" className="mb-1 block text-xs font-medium">
                Registration Opens
              </label>
              <input
                id="nt-reg"
                type="date"
                value={registrationOpen}
                onChange={(e) => setRegistrationOpen(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="nt-adddrop" className="mb-1 block text-xs font-medium">
                Add/Drop Cutoff
              </label>
              <input
                id="nt-adddrop"
                type="date"
                value={addDropDeadline}
                onChange={(e) => setAddDropDeadline(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="nt-withdraw" className="mb-1 block text-xs font-medium">
                Withdraw Cutoff
              </label>
              <input
                id="nt-withdraw"
                type="date"
                value={withdrawDeadline}
                onChange={(e) => setWithdrawDeadline(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
            <div>
              <label htmlFor="nt-lock" className="mb-1 block text-xs font-medium">
                Grade Lock Deadline
              </label>
              <input
                id="nt-lock"
                type="date"
                value={gradeLockDeadline}
                onChange={(e) => setGradeLockDeadline(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setNewTermOpen(false)}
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
              Create Term
            </motion.button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Existing Term Modal */}
      <ModalDialog
        open={editingTerm !== null}
        onClose={() => setEditingTerm(null)}
        title={editingTerm ? `Edit ${editingTerm.name}` : 'Edit Term'}
        subtitle="Update term lifecycle status and official registrar cutoff dates"
      >
        {editingTerm && (
          <form onSubmit={handleSaveTermEdit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="et-status" className="mb-1 block text-xs font-medium">
                  Lifecycle Status
                </label>
                <select
                  id="et-status"
                  value={editingTerm.status}
                  onChange={(e) =>
                    setEditingTerm({ ...editingTerm, status: e.target.value as TermStatus })
                  }
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 text-sm dark:border-[#262626] dark:bg-[#0A0A0A]"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label htmlFor="et-reg" className="mb-1 block text-xs font-medium">
                  Registration Opens
                </label>
                <input
                  id="et-reg"
                  type="date"
                  value={editingTerm.registrationOpen}
                  onChange={(e) =>
                    setEditingTerm({ ...editingTerm, registrationOpen: e.target.value })
                  }
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="et-adddrop" className="mb-1 block text-xs font-medium">
                  Add/Drop Cutoff
                </label>
                <input
                  id="et-adddrop"
                  type="date"
                  value={editingTerm.addDropDeadline}
                  onChange={(e) =>
                    setEditingTerm({ ...editingTerm, addDropDeadline: e.target.value })
                  }
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="et-withdraw" className="mb-1 block text-xs font-medium">
                  Withdraw Cutoff
                </label>
                <input
                  id="et-withdraw"
                  type="date"
                  value={editingTerm.withdrawDeadline}
                  onChange={(e) =>
                    setEditingTerm({ ...editingTerm, withdrawDeadline: e.target.value })
                  }
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="et-lock" className="mb-1 block text-xs font-medium">
                  Grade Lock
                </label>
                <input
                  id="et-lock"
                  type="date"
                  value={editingTerm.gradeLockDeadline}
                  onChange={(e) =>
                    setEditingTerm({ ...editingTerm, gradeLockDeadline: e.target.value })
                  }
                  className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2 font-mono-tabular text-xs dark:border-[#262626] dark:bg-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                transition={SWISS_TAP_TRANSITION}
                onClick={() => setEditingTerm(null)}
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
                Save Term Settings
              </motion.button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
