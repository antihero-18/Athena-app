import React from 'react';
import { RotateCcw } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';

export function AdminSettings() {
  const { thresholds, updateThresholds, resetThresholds } = useAcademic();

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Thresholds & System Settings
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Adjusting institutional thresholds dynamically updates semantic indicators across all portals
          </p>
        </div>

        <button
          type="button"
          onClick={resetThresholds}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Defaults</span>
        </button>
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
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Grade Thresholds Card */}
        <div className="space-y-6 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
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
            <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Default: 80. Scores at or above this threshold render in Emerald Green (Light) / Forest Green (Dark).
            </p>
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
            <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Default: 60. Scores below this threshold render in Crimson Red and trigger At-Risk alerts.
            </p>
          </div>
        </div>

        {/* Attendance Thresholds Card */}
        <div className="space-y-6 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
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
            <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Default: 85%. Attendance at or above this percentage is marked Good Standing.
            </p>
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
            <p className="mt-2 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Default: 75%. Attendance below this threshold renders in Crimson Red.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
