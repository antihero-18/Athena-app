import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { motion } from 'framer-motion';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { AssessmentScores, ThresholdConfig } from '../types/academic';
import { getMetricColor, getMetricTextClass, getMetricTier, getTierLabel, scoreToGpaPoints } from '../utils/metrics';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from './SwissMotion';

export interface CourseTrendEntry {
  courseId: string;
  code: string;
  title: string;
  credits: number;
  scores: AssessmentScores;
  avg: number;
}

interface GradeTrendTrackerProps {
  entries: CourseTrendEntry[];
  thresholds: ThresholdConfig;
  darkMode: boolean;
}

interface MilestonePoint {
  key: keyof AssessmentScores;
  label: string;
  week: string;
  score: number;
  delta: number | null;
}

const MILESTONES: { key: keyof AssessmentScores; label: string; week: string }[] = [
  { key: 'midterm', label: 'Midterm', week: 'WK 04' },
  { key: 'lab', label: 'Lab', week: 'WK 08' },
  { key: 'project', label: 'Project', week: 'WK 12' },
  { key: 'final', label: 'Final', week: 'WK 16' },
];

export function GradeTrendTracker({
  entries,
  thresholds,
  darkMode,
}: GradeTrendTrackerProps) {
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(640);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastAnimatedKeyRef = useRef<string>('');

  // Keep selected course valid if enrollments change (e.g. drop course)
  useEffect(() => {
    if (selectedCourseId !== 'all' && !entries.some((e) => e.courseId === selectedCourseId)) {
      setSelectedCourseId('all');
    }
  }, [entries, selectedCourseId]);

  // Responsive container measurement
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) setContainerWidth(next);
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((items) => {
      for (const item of items) {
        const w = Math.floor(item.contentRect.width);
        if (w > 0) setContainerWidth(w);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeSeries: MilestonePoint[] = useMemo(() => {
    if (entries.length === 0) return [];

    const selectedEntry =
      selectedCourseId === 'all'
        ? null
        : entries.find((e) => e.courseId === selectedCourseId) ?? null;

    return MILESTONES.map((m, idx) => {
      let score = 0;
      if (selectedEntry) {
        score = selectedEntry.scores[m.key];
      } else {
        const totalCredits = entries.reduce((sum, e) => sum + e.credits, 0);
        if (totalCredits > 0) {
          const weighted = entries.reduce(
            (sum, e) => sum + e.scores[m.key] * e.credits,
            0
          );
          score = Math.round(weighted / totalCredits);
        } else {
          score = Math.round(
            entries.reduce((sum, e) => sum + e.scores[m.key], 0) / entries.length
          );
        }
      }

      const prevMilestone = idx > 0 ? MILESTONES[idx - 1] : null;
      let prevScore: number | null = null;
      if (prevMilestone) {
        if (selectedEntry) {
          prevScore = selectedEntry.scores[prevMilestone.key];
        } else {
          const totalCredits = entries.reduce((sum, e) => sum + e.credits, 0);
          prevScore =
            totalCredits > 0
              ? Math.round(
                  entries.reduce(
                    (sum, e) => sum + e.scores[prevMilestone.key] * e.credits,
                    0
                  ) / totalCredits
                )
              : Math.round(
                  entries.reduce((sum, e) => sum + e.scores[prevMilestone.key], 0) /
                    entries.length
                );
        }
      }

      return {
        key: m.key,
        label: m.label,
        week: m.week,
        score,
        delta: prevScore !== null ? score - prevScore : null,
      };
    });
  }, [entries, selectedCourseId]);

  const netDelta = useMemo(() => {
    if (activeSeries.length < 2) return 0;
    return activeSeries[activeSeries.length - 1].score - activeSeries[0].score;
  }, [activeSeries]);

  const peakScore = useMemo(() => {
    if (activeSeries.length === 0) return 0;
    return Math.max(...activeSeries.map((p) => p.score));
  }, [activeSeries]);

  const latestPoint =
    hoveredIdx !== null && activeSeries[hoveredIdx]
      ? activeSeries[hoveredIdx]
      : activeSeries[activeSeries.length - 1] ?? null;

  // Render D3 SVG chart
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || activeSeries.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const isCompact = containerWidth < 500;
    const width = Math.max(260, containerWidth);
    const height = isCompact ? 210 : 240;
    const margin = {
      top: 24,
      right: isCompact ? 18 : 26,
      bottom: 36,
      left: 36,
    };
    const innerWidth = Math.max(120, width - margin.left - margin.right);
    const innerHeight = Math.max(100, height - margin.top - margin.bottom);

    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height);

    const borderColor = darkMode ? '#262626' : '#E5E5E5';
    const textMuted = darkMode ? '#A3A3A3' : '#737373';
    const primaryInk = darkMode ? '#FAFAFA' : '#0A0A0A';
    const cardSurface = darkMode ? '#141414' : '#FAFAFA';
    const goodColor = getMetricColor(thresholds.goodGrade, 'grade', thresholds, darkMode, 'text');
    const badColor = '#DC2626';

    const latestScore = activeSeries[activeSeries.length - 1]?.score ?? 0;
    const lineColor = getMetricColor(latestScore, 'grade', thresholds, darkMode, 'text');

    const allScores = [
      ...activeSeries.map((p) => p.score),
      thresholds.passGrade,
      thresholds.goodGrade,
    ];
    if (selectedCourseId === 'all') {
      for (const e of entries) {
        allScores.push(e.scores.midterm, e.scores.lab, e.scores.project, e.scores.final);
      }
    }
    const minScore = Math.min(...allScores);
    const yMin = Math.max(0, Math.floor((Math.min(minScore, 50) - 8) / 10) * 10);

    const xScale = d3
      .scalePoint<string>()
      .domain(activeSeries.map((d) => d.label))
      .range([0, innerWidth])
      .padding(0.18);

    const yScale = d3.scaleLinear().domain([yMin, 100]).range([innerHeight, 0]);

    const defs = svg.append('defs');
    const gradId = `grade-area-${darkMode ? 'dark' : 'light'}`;
    const gradient = defs
      .append('linearGradient')
      .attr('id', gradId)
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    gradient
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', lineColor)
      .attr('stop-opacity', darkMode ? 0.22 : 0.14);
    gradient
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', lineColor)
      .attr('stop-opacity', 0);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    // Y-axis gridlines & labels
    const yTicks = yScale.ticks(4).filter((t) => t <= 100);
    g.selectAll('line.y-grid')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('class', 'y-grid')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', borderColor)
      .attr('stroke-width', 1);

    g.selectAll('text.y-label')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('class', 'y-label font-mono-tabular')
      .attr('x', -10)
      .attr('y', (d) => yScale(d))
      .attr('dy', '0.32em')
      .attr('text-anchor', 'end')
      .attr('fill', textMuted)
      .attr('font-size', '10px')
      .text((d) => `${d}`);

    // Threshold reference lines (Good & Pass)
    const refLines = [
      { value: thresholds.goodGrade, label: `Target ${thresholds.goodGrade}`, color: goodColor },
      { value: thresholds.passGrade, label: `Pass ${thresholds.passGrade}`, color: badColor },
    ];

    for (const ref of refLines) {
      if (ref.value < yMin || ref.value > 100) continue;
      const yPos = yScale(ref.value);
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', yPos)
        .attr('y2', yPos)
        .attr('stroke', ref.color)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '3 3')
        .attr('stroke-opacity', 0.45);

      g.append('text')
        .attr('class', 'font-mono-tabular')
        .attr('x', innerWidth)
        .attr('y', yPos - 4)
        .attr('text-anchor', 'end')
        .attr('fill', ref.color)
        .attr('fill-opacity', 0.78)
        .attr('font-size', '9px')
        .text(ref.label);
    }

    // X-axis milestone labels
    g.selectAll('text.x-label')
      .data(activeSeries)
      .enter()
      .append('text')
      .attr('class', 'x-label')
      .attr('x', (d) => xScale(d.label) ?? 0)
      .attr('y', innerHeight + 18)
      .attr('text-anchor', 'middle')
      .attr('fill', primaryInk)
      .attr('font-size', '11px')
      .attr('font-weight', '500')
      .text((d) => d.label);

    g.selectAll('text.x-sublabel')
      .data(activeSeries)
      .enter()
      .append('text')
      .attr('class', 'x-sublabel font-mono-tabular')
      .attr('x', (d) => xScale(d.label) ?? 0)
      .attr('y', innerHeight + 31)
      .attr('text-anchor', 'middle')
      .attr('fill', textMuted)
      .attr('font-size', '9px')
      .text((d) => d.week);

    // Line & Area generators
    const lineGen = d3
      .line<MilestonePoint>()
      .x((d) => xScale(d.label) ?? 0)
      .y((d) => yScale(d.score))
      .curve(d3.curveMonotoneX);

    const areaGen = d3
      .area<MilestonePoint>()
      .x((d) => xScale(d.label) ?? 0)
      .y0(innerHeight)
      .y1((d) => yScale(d.score))
      .curve(d3.curveMonotoneX);

    // Subtle per-course background lines when viewing aggregate
    if (selectedCourseId === 'all' && entries.length > 1) {
      const courseLineGen = d3
        .line<{ label: string; score: number }>()
        .x((d) => xScale(d.label) ?? 0)
        .y((d) => yScale(d.score))
        .curve(d3.curveMonotoneX);

      for (const entry of entries) {
        const pts = MILESTONES.map((m) => ({
          label: m.label,
          score: entry.scores[m.key],
        }));
        g.append('path')
          .datum(pts)
          .attr('fill', 'none')
          .attr('stroke', textMuted)
          .attr('stroke-width', 1.25)
          .attr('stroke-opacity', 0.25)
          .attr('d', courseLineGen);
      }
    }

    // Area fill
    g.append('path')
      .datum(activeSeries)
      .attr('fill', `url(#${gradId})`)
      .attr('d', areaGen);

    // Primary trajectory line with fast D3 stroke-dashoffset entrance animation
    const mainPath = g
      .append('path')
      .datum(activeSeries)
      .attr('fill', 'none')
      .attr('stroke', lineColor)
      .attr('stroke-width', 2.25)
      .attr('stroke-linecap', 'round')
      .attr('d', lineGen);

    const animKey = `${selectedCourseId}:${activeSeries.map((p) => p.score).join(',')}`;
    const pathNode = mainPath.node();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (pathNode && lastAnimatedKeyRef.current !== animKey) {
      lastAnimatedKeyRef.current = animKey;
      const totalLength =
        typeof pathNode.getTotalLength === 'function' ? pathNode.getTotalLength() : 0;
      if (!prefersReducedMotion && totalLength > 0 && typeof pathNode.animate === 'function') {
        mainPath
          .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
          .attr('stroke-dashoffset', totalLength);
        const anim = pathNode.animate(
          [{ strokeDashoffset: totalLength }, { strokeDashoffset: 0 }],
          { duration: 480, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' }
        );
        anim.onfinish = () => {
          if (pathNode.isConnected) {
            mainPath.attr('stroke-dasharray', null).attr('stroke-dashoffset', null);
          }
        };
      }
    }

    // Interactive crosshair when hovering/scrubbing
    if (hoveredIdx !== null && activeSeries[hoveredIdx]) {
      const target = activeSeries[hoveredIdx];
      const cx = xScale(target.label) ?? 0;
      g.append('line')
        .attr('x1', cx)
        .attr('x2', cx)
        .attr('y1', 0)
        .attr('y2', innerHeight)
        .attr('stroke', primaryInk)
        .attr('stroke-opacity', 0.25)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '2 2');
    }

    // Milestone nodes & tabular score labels
    const nodes = g
      .selectAll('g.milestone-node')
      .data(activeSeries)
      .enter()
      .append('g')
      .attr('class', 'milestone-node')
      .attr('transform', (d) => `translate(${xScale(d.label) ?? 0},${yScale(d.score)})`);

    nodes
      .append('circle')
      .attr('r', (_d, idx) => (hoveredIdx === idx ? 6.5 : 4.5))
      .attr('fill', (d, idx) =>
        hoveredIdx === idx
          ? getMetricColor(d.score, 'grade', thresholds, darkMode, 'text')
          : cardSurface
      )
      .attr('stroke', (d) => getMetricColor(d.score, 'grade', thresholds, darkMode, 'text'))
      .attr('stroke-width', 2.25);

    nodes
      .append('text')
      .attr('class', 'font-mono-tabular')
      .attr('y', -11)
      .attr('text-anchor', 'middle')
      .attr('fill', (d) => getMetricColor(d.score, 'grade', thresholds, darkMode, 'text'))
      .attr('font-size', '11px')
      .attr('font-weight', '600')
      .text((d) => `${d.score}`);

    // Invisible pointer overlay for smooth hover & touch scrubbing
    const xPositions = activeSeries.map((d) => xScale(d.label) ?? 0);
    const updateNearest = (pointerX: number) => {
      let nearest = 0;
      let bestDist = Infinity;
      xPositions.forEach((pos, idx) => {
        const dist = Math.abs(pointerX - pos);
        if (dist < bestDist) {
          bestDist = dist;
          nearest = idx;
        }
      });
      setHoveredIdx(nearest);
    };

    g.append('rect')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('pointermove', function (event: PointerEvent) {
        const [px] = d3.pointer(event, this);
        updateNearest(px);
      })
      .on('pointerdown', function (event: PointerEvent) {
        const [px] = d3.pointer(event, this);
        updateNearest(px);
      })
      .on('pointerleave', () => {
        setHoveredIdx(null);
      });
  }, [activeSeries, entries, thresholds, darkMode, containerWidth, selectedCourseId, hoveredIdx]);

  if (entries.length === 0) return null;

  const latestTier = latestPoint
    ? getMetricTier(latestPoint.score, 'grade', thresholds)
    : 'average';

  return (
    <section className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 dark:border-[#262626] dark:bg-[#141414]">
      {/* Header & Course Filter Tabs */}
      <div className="flex flex-col gap-4 border-b border-[#E5E5E5] pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#262626]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Historical Grade Trajectory
          </h2>
          <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
            Term milestone progression across Midterm, Lab, Project &amp; Final assessments
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white p-1 dark:border-[#262626] dark:bg-[#0A0A0A]">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setSelectedCourseId('all')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedCourseId === 'all'
                ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
            }`}
          >
            All Courses
          </motion.button>
          {entries.map((entry) => (
            <motion.button
              key={entry.courseId}
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setSelectedCourseId(entry.courseId)}
              className={`rounded-md px-2.5 py-1 font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedCourseId === entry.courseId
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {entry.code}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Live Inspector & Progression Summary Strip */}
      <SwissGrid className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-white px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
          <span className="text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3]">
            {hoveredIdx !== null && latestPoint
              ? `${latestPoint.label} (${latestPoint.week})`
              : 'Latest Milestone (Final)'}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`font-mono-tabular text-2xl font-semibold ${
                latestPoint
                  ? getMetricTextClass(latestPoint.score, 'grade', thresholds)
                  : 'text-[#0A0A0A] dark:text-[#FAFAFA]'
              }`}
            >
              {latestPoint?.score ?? 0}
            </span>
            <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
              / 100 · {latestPoint ? scoreToGpaPoints(latestPoint.score).toFixed(2) : '0.00'} GPA
            </span>
          </div>
        </SwissItem>

        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-white px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
          <span className="text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3]">
            Term Progression (Midterm → Final)
          </span>
          <div className="mt-1 flex items-center gap-1.5">
            {netDelta > 0 ? (
              <TrendingUp className="h-4 w-4 text-[#16A34A] dark:text-[#3B6824]" />
            ) : netDelta < 0 ? (
              <TrendingDown className="h-4 w-4 text-[#DC2626]" />
            ) : (
              <Minus className="h-4 w-4 text-[#737373]" />
            )}
            <span
              className={`font-mono-tabular text-2xl font-semibold ${
                netDelta > 0
                  ? 'text-[#16A34A] dark:text-[#3B6824]'
                  : netDelta < 0
                  ? 'text-[#DC2626]'
                  : 'text-[#737373]'
              }`}
            >
              {netDelta > 0 ? `+${netDelta}` : netDelta} pts
            </span>
          </div>
        </SwissItem>

        <SwissItem className="rounded-lg border border-[#E5E5E5] bg-white px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
          <span className="text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3]">
            {hoveredIdx !== null && latestPoint?.delta !== null
              ? 'Step Delta vs Prior'
              : 'Peak Milestone & Standing'}
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            {hoveredIdx !== null && latestPoint && latestPoint.delta !== null ? (
              <span
                className={`font-mono-tabular text-2xl font-semibold ${
                  latestPoint.delta > 0
                    ? 'text-[#16A34A] dark:text-[#3B6824]'
                    : latestPoint.delta < 0
                    ? 'text-[#DC2626]'
                    : 'text-[#737373]'
                }`}
              >
                {latestPoint.delta > 0 ? `+${latestPoint.delta}` : latestPoint.delta} pts
              </span>
            ) : (
              <span
                className={`font-mono-tabular text-2xl font-semibold ${getMetricTextClass(
                  peakScore,
                  'grade',
                  thresholds
                )}`}
              >
                {peakScore}
              </span>
            )}
            <span
              className={`text-xs font-medium ${
                latestPoint
                  ? getMetricTextClass(latestPoint.score, 'grade', thresholds)
                  : 'text-[#737373]'
              }`}
            >
              {getTierLabel(latestTier, 'grade')}
            </span>
          </div>
        </SwissItem>
      </SwissGrid>

      {/* Responsive D3 Chart Canvas */}
      <div ref={containerRef} className="mt-5 w-full overflow-hidden">
        <svg
          ref={svgRef}
          role="img"
          aria-label="D3 historical grade trend progress chart"
          className="block w-full select-none"
        />
      </div>

      {/* Keyboard-Accessible Milestone Inspector */}
      <div
        aria-live="polite"
        className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3 dark:border-[#262626]"
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Inspect milestone score">
          {activeSeries.map((pt, idx) => (
            <motion.button
              key={pt.key}
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setHoveredIdx((prev) => (prev === idx ? null : idx))}
              onFocus={() => setHoveredIdx(idx)}
              className={`rounded-md border px-2.5 py-1 font-mono-tabular text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA] ${
                hoveredIdx === idx
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'border-[#E5E5E5] bg-white text-[#737373] hover:text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {pt.label}: {pt.score}
            </motion.button>
          ))}
        </div>
        {latestPoint && (
          <span className="text-[11px] text-[#737373] dark:text-[#A3A3A3]">
            Showing {latestPoint.label} ({latestPoint.week}): {latestPoint.score}/100
          </span>
        )}
      </div>
    </section>
  );
}
