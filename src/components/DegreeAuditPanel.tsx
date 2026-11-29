import React from 'react';
import { Award, CheckCircle2, Clock } from 'lucide-react';
import { Department } from '../types/academic';
import { SwissGrid, SwissItem } from './SwissMotion';

interface DegreeAuditPanelProps {
  department: Department;
  earnedCredits: number;
  inProgressCredits: number;
  cumulativeGpa: number;
  requiredCredits?: number;
}

export function DegreeAuditPanel({
  department,
  earnedCredits,
  inProgressCredits,
  cumulativeGpa,
  requiredCredits = 120,
}: DegreeAuditPanelProps) {
  const projectedTotal = Math.min(requiredCredits, earnedCredits + inProgressCredits);
  const completionPct = Math.min(100, Math.round((earnedCredits / requiredCredits) * 100));
  const projectedPct = Math.min(100, Math.round((projectedTotal / requiredCredits) * 100));
  const remainingCredits = Math.max(0, requiredCredits - projectedTotal);

  const standing =
    cumulativeGpa >= 3.7
      ? { label: "Dean's List", tone: 'text-[#16A34A] dark:text-[#3B6824]' }
      : cumulativeGpa >= 2.0
      ? { label: 'Good Standing', tone: 'text-[#16A34A] dark:text-[#3B6824]' }
      : { label: 'Academic Probation', tone: 'text-[#DC2626]' };

  const blocks = [
    {
      name: `${department} Major Core`,
      required: 60,
      completed: Math.min(60, Math.round(earnedCredits * 0.6)),
    },
    {
      name: 'Mathematical & Quantitative Methods',
      required: 30,
      completed: Math.min(30, Math.round(earnedCredits * 0.25)),
    },
    {
      name: 'General & Interdisciplinary Electives',
      required: 30,
      completed: Math.min(30, Math.max(0, earnedCredits - Math.round(earnedCredits * 0.85))),
    },
  ];

  return (
    <section
      aria-label="Degree Audit Progress"
      className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]"
    >
      <div className="flex flex-col gap-3 border-b border-[#E5E5E5] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#262626]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Degree Audit &amp; Standing
          </h2>
          <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
            B.Sc. / B.A. {department} · {requiredCredits}-Credit Graduation Requirement
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 dark:border-[#262626] dark:bg-[#0A0A0A]">
          <Award className={`h-4 w-4 ${standing.tone}`} />
          <span className={`text-xs font-semibold ${standing.tone}`}>{standing.label}</span>
        </div>
      </div>

      {/* Progress Track */}
      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            {earnedCredits} earned · {inProgressCredits} in progress · {remainingCredits} remaining
          </span>
          <span className="font-mono-tabular text-[#737373] dark:text-[#A3A3A3]">
            {completionPct}% earned ({projectedPct}% projected)
          </span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5E5] dark:bg-[#262626]">
          <div className="flex h-full">
            <div
              className="h-full bg-[#16A34A] dark:bg-[#254117] transition-all"
              style={{ width: `${completionPct}%` }}
            />
            <div
              className="h-full bg-[#737373]/45 transition-all"
              style={{ width: `${Math.max(0, projectedPct - completionPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Curriculum Breakdown */}
      <SwissGrid className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        {blocks.map((b) => {
          const done = b.completed >= b.required;
          return (
            <SwissItem
              key={b.name}
              className="rounded-lg border border-[#E5E5E5] bg-white p-3.5 dark:border-[#262626] dark:bg-[#0A0A0A]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {b.name}
                </span>
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A] dark:text-[#3B6824]" />
                ) : (
                  <Clock className="h-4 w-4 shrink-0 text-[#737373]" />
                )}
              </div>
              <div className="mt-2 font-mono-tabular text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {b.completed} / {b.required} cr
              </div>
            </SwissItem>
          );
        })}
      </SwissGrid>
    </section>
  );
}
