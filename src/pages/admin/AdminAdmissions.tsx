import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { AdmissionsApplication, AdmissionStatus } from '../../types/academic';

const STAGES: AdmissionStatus[] = ['Applied', 'Verified', 'Admitted', 'Enrolled', 'Declined'];

export function AdminAdmissions() {
  const { admissions, advanceApplication } = useAcademic();
  const [stageFilter, setStageFilter] = useState<AdmissionStatus | 'all'>('all');
  const [selectedApp, setSelectedApp] = useState<AdmissionsApplication | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stageCounts = useMemo(() => {
    const counts: Record<AdmissionStatus, number> = {
      Applied: 0,
      Verified: 0,
      Admitted: 0,
      Enrolled: 0,
      Declined: 0,
    };
    for (const app of admissions) {
      counts[app.status] = (counts[app.status] ?? 0) + 1;
    }
    return counts;
  }, [admissions]);

  const filtered = useMemo(() => {
    if (stageFilter === 'all') return admissions;
    return admissions.filter((a) => a.status === stageFilter);
  }, [admissions, stageFilter]);

  const handleTransition = async (
    app: AdmissionsApplication,
    nextStatus: AdmissionStatus,
    notes?: string
  ) => {
    setSaving(true);
    setBanner(null);
    const res = await advanceApplication(app.id, nextStatus, notes);
    setSaving(false);
    if (res.ok) {
      setBanner({ type: 'ok', text: res.message ?? `Updated ${app.applicantName} to ${nextStatus}.` });
      setSelectedApp(null);
    } else {
      setBanner({ type: 'err', text: res.error ?? 'Failed to advance application.' });
    }
  };

  const openInspect = (app: AdmissionsApplication) => {
    setSelectedApp(app);
    setNotesDraft(app.notes ?? '');
  };

  const nextRecommendedStage = (status: AdmissionStatus): AdmissionStatus | null => {
    if (status === 'Applied') return 'Verified';
    if (status === 'Verified') return 'Admitted';
    if (status === 'Admitted') return 'Enrolled';
    return null;
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E5E5E5] pb-5 dark:border-[#262626]">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Admissions &amp; Student Onboarding
        </h1>
        <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
          Review applicant document verification, transition stage pipelines, and provision enrolled institutional IDs.
        </p>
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

      {/* Stage Filter Strip */}
      <SwissGrid className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <SwissItem>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setStageFilter('all')}
            className={`min-h-[44px] w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA] ${
              stageFilter === 'all'
                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]'
            }`}
          >
            <span className="block text-[11px] opacity-75">All Applicants</span>
            <span className="mt-1 block font-mono-tabular text-lg font-semibold">
              {admissions.length}
            </span>
          </motion.button>
        </SwissItem>
        {STAGES.map((stage) => (
          <SwissItem key={stage}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setStageFilter(stage)}
              className={`min-h-[44px] w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA] ${
                stageFilter === stage
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]'
              }`}
            >
              <span className="block text-[11px] opacity-75">{stage}</span>
              <span className="mt-1 block font-mono-tabular text-lg font-semibold">
                {stageCounts[stage]}
              </span>
            </motion.button>
          </SwissItem>
        ))}
      </SwissGrid>

      {/* Queue List */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-8 text-center text-sm text-[#737373] dark:border-[#262626] dark:bg-[#141414]">
          No admissions records match the selected stage.
        </div>
      ) : (
        <SwissGrid className="space-y-3">
          {filtered.map((app) => {
            const nextStage = nextRecommendedStage(app.status);
            const docsDone = [
              app.documentsVerified.transcript,
              app.documentsVerified.idVerified,
              app.documentsVerified.statement,
            ].filter(Boolean).length;

            return (
              <SwissItem
                key={app.id}
                className="flex flex-col gap-4 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#262626] dark:bg-[#141414]"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {app.applicantName}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                        app.status === 'Enrolled' || app.status === 'Admitted'
                          ? 'border-[#16A34A]/40 text-[#16A34A] dark:text-[#3B6824]'
                          : app.status === 'Declined'
                          ? 'border-[#DC2626]/40 text-[#DC2626]'
                          : 'border-[#E5E5E5] text-[#737373] dark:border-[#262626]'
                      }`}
                    >
                      {app.status === 'Enrolled' && <UserCheck className="h-3 w-3" />}
                      {app.status === 'Declined' && <XCircle className="h-3 w-3" />}
                      {app.status}
                    </span>
                    {app.provisionedUserId && (
                      <span className="rounded border border-[#16A34A]/30 bg-[#16A34A]/10 px-2 py-0.5 font-mono-tabular text-[11px] text-[#16A34A] dark:text-[#3B6824]">
                        Provisioned: {app.provisionedUserId}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                    {app.email} · {app.department} · {app.program}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[#737373]">
                    <span className="inline-flex items-center gap-1">
                      <FileCheck className="h-3.5 w-3.5" />
                      Documents verified: {docsDone}/3
                    </span>
                    <span>
                      Transcript: {app.documentsVerified.transcript ? 'Yes' : 'Pending'}
                    </span>
                    <span>ID: {app.documentsVerified.idVerified ? 'Yes' : 'Pending'}</span>
                    <span>Statement: {app.documentsVerified.statement ? 'Yes' : 'Pending'}</span>
                  </div>
                  {app.notes && (
                    <p className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                      Note: {app.notes}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={() => openInspect(app)}
                    className="min-h-[36px] rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                  >
                    Review Notes
                  </motion.button>
                  {nextStage && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SWISS_TAP_TRANSITION}
                      disabled={saving}
                      onClick={() => void handleTransition(app, nextStage)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                    >
                      <span>
                        {nextStage === 'Enrolled' ? 'Enroll & Provision ID' : `Move to ${nextStage}`}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </motion.button>
                  )}
                </div>
              </SwissItem>
            );
          })}
        </SwissGrid>
      )}

      <ModalDialog
        open={selectedApp !== null}
        onClose={() => setSelectedApp(null)}
        title={selectedApp ? `Review Application · ${selectedApp.applicantName}` : 'Review Application'}
        subtitle={selectedApp ? `${selectedApp.program} · ${selectedApp.department}` : undefined}
      >
        {selectedApp && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-xs dark:border-[#262626] dark:bg-[#0A0A0A]">
              <div>
                <span className="text-[#737373]">Transcript</span>
                <p className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {selectedApp.documentsVerified.transcript ? 'Verified' : 'Missing'}
                </p>
              </div>
              <div>
                <span className="text-[#737373]">Gov. ID</span>
                <p className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {selectedApp.documentsVerified.idVerified ? 'Verified' : 'Missing'}
                </p>
              </div>
              <div>
                <span className="text-[#737373]">Statement</span>
                <p className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {selectedApp.documentsVerified.statement ? 'Verified' : 'Missing'}
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="admissions-notes"
                className="block text-xs font-medium text-[#737373]"
              >
                Admissions Committee Notes
              </label>
              <textarea
                id="admissions-notes"
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                placeholder="Document verification findings or decision rationale..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {selectedApp.status !== 'Declined' && selectedApp.status !== 'Enrolled' && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  disabled={saving}
                  onClick={() => void handleTransition(selectedApp, 'Declined', notesDraft)}
                  className="min-h-[36px] rounded-lg border border-[#DC2626]/40 px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#DC2626]/10 disabled:opacity-50"
                >
                  Decline Application
                </motion.button>
              )}
              {nextRecommendedStage(selectedApp.status) && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  disabled={saving}
                  onClick={() =>
                    void handleTransition(
                      selectedApp,
                      nextRecommendedStage(selectedApp.status)!,
                      notesDraft
                    )
                  }
                  className="min-h-[36px] rounded-lg bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  {saving ? 'Saving…' : `Advance to ${nextRecommendedStage(selectedApp.status)}`}
                </motion.button>
              )}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
