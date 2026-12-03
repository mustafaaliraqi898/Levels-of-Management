import React, { useState } from 'react';
import { ResultGradeType, TermComparisonRow } from '../../types';
import {
  GRADE_PERIOD_META,
  formatPassRatePercent,
} from '../../services/passRateAnalytics';

interface TermComparisonChartProps {
  rows: TermComparisonRow[];
  selectedPeriods: ResultGradeType[];
  forPrint?: boolean;
  compact?: boolean;
}

export const TermComparisonChart: React.FC<TermComparisonChartProps> = ({
  rows,
  selectedPeriods,
  forPrint = false,
  compact = false,
}) => {
  const [hoveredInfo, setHoveredInfo] = useState<{
    subjectName: string;
    periodLabel: string;
    passRate: number | null;
    passed: number;
    completed: number;
  } | null>(null);

  if (rows.length === 0 || selectedPeriods.length === 0) {
    return null;
  }

  // Geometry computed cleanly for crisp RTL-friendly SVG rendering
  const barWidth = selectedPeriods.length <= 3 ? (compact ? 18 : 20) : selectedPeriods.length <= 5 ? 14 : 11;
  const barGap = compact ? 4 : 5;
  const groupWidth = selectedPeriods.length * barWidth + (selectedPeriods.length - 1) * barGap;
  const groupGap = compact ? 24 : 34;
  const padLeft = 40;
  const padRight = 20;
  const padTop = compact ? 28 : 32;
  const padBottom = compact ? 54 : 62;
  const plotHeight = compact ? 185 : 220;

  const contentWidth = Math.max(
    compact ? 460 : 640,
    padLeft + padRight + rows.length * (groupWidth + groupGap)
  );
  const svgHeight = padTop + plotHeight + padBottom;
  const yTicks = [0, 25, 50, 75, 100];

  const yPos = (pct: number) => padTop + plotHeight - (pct / 100) * plotHeight;

  return (
    <div className="space-y-3" dir="rtl">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          {selectedPeriods.map((period) => {
            const meta = GRADE_PERIOD_META[period];
            return (
              <div key={period} className="inline-flex items-center gap-2 font-bold">
                <span
                  className="w-3 h-3 rounded-xs shrink-0 inline-block"
                  style={{ backgroundColor: meta.color }}
                />
                <span
                  className={
                    forPrint ? 'text-slate-900' : 'text-[#1E293B] dark:text-[#E2E8F0]'
                  }
                >
                  {meta.label}
                </span>
              </div>
            );
          })}
        </div>

        {!forPrint && hoveredInfo && (
          <div className="text-xs font-bold text-[#3156C9] dark:text-[#60A5FA] font-mono tabular-nums">
            {hoveredInfo.subjectName} · {hoveredInfo.periodLabel}:{' '}
            {hoveredInfo.passRate !== null
              ? `${formatPassRatePercent(hoveredInfo.passRate)} (${hoveredInfo.passed}/${hoveredInfo.completed})`
              : 'لا توجد بيانات مكتملة'}
          </div>
        )}
      </div>

      {/* Responsive SVG Container */}
      <div
        className={`w-full overflow-x-auto rounded-xl border ${
          forPrint
            ? 'border-slate-300 bg-white p-2'
            : 'border-[#DCE3ED] dark:border-[#2D3B4D] bg-[#F8FAFC] dark:bg-[#16202D] p-3'
        }`}
      >
        <svg
          viewBox={`0 0 ${contentWidth} ${svgHeight}`}
          className={`w-full h-auto ${
            compact
              ? rows.length > 7
                ? 'min-w-[540px]'
                : ''
              : 'min-w-[600px]'
          }`}
          role="img"
          aria-label="مخطط أعمدة مقارنة نسب النجاح بين الفصول الدراسية"
        >
          {/* Horizontal Gridlines & Y-Axis Labels */}
          {yTicks.map((tick) => {
            const y = yPos(tick);
            const isPassThreshold = tick === 50;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={contentWidth - padRight}
                  y2={y}
                  stroke={
                    isPassThreshold
                      ? forPrint
                        ? '#64748B'
                        : '#94A3B8'
                      : forPrint
                      ? '#E2E8F0'
                      : 'rgba(148, 163, 184, 0.25)'
                  }
                  strokeWidth={isPassThreshold ? 1.25 : 1}
                  strokeDasharray={isPassThreshold ? '4 4' : undefined}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fontWeight={isPassThreshold ? '700' : '600'}
                  fill={forPrint ? '#334155' : '#64748B'}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Baseline */}
          <line
            x1={padLeft}
            y1={padTop + plotHeight}
            x2={contentWidth - padRight}
            y2={padTop + plotHeight}
            stroke={forPrint ? '#475569' : '#94A3B8'}
            strokeWidth={1.25}
          />

          {/* Subject Groups (rendered RTL-visually from right to left across X axis) */}
          {rows.map((row, rowIdx) => {
            const rtlIndex = rows.length - 1 - rowIdx;
            const totalGroupsSpan =
              rows.length * groupWidth + (rows.length - 1) * groupGap;
            const availableW = contentWidth - padLeft - padRight;
            const startOffset =
              padLeft + Math.max(0, (availableW - totalGroupsSpan) / 2);
            const groupX = startOffset + rtlIndex * (groupWidth + groupGap);
            const groupCenterX = groupX + groupWidth / 2;

            const shortSubject =
              row.subject.name.length > 15
                ? `${row.subject.name.slice(0, 14)}…`
                : row.subject.name;

            return (
              <g key={row.subject.id}>
                {/* Subtle alternating column backdrop */}
                {rowIdx % 2 === 0 && (
                  <rect
                    x={groupX - 8}
                    y={padTop}
                    width={groupWidth + 16}
                    height={plotHeight}
                    rx={6}
                    fill={
                      forPrint
                        ? 'rgba(241, 245, 249, 0.55)'
                        : 'rgba(148, 163, 184, 0.06)'
                    }
                  />
                )}

                {selectedPeriods.map((period, pIdx) => {
                  const cell = row.cells[period];
                  const meta = GRADE_PERIOD_META[period];
                  // In RTL visual order, place the first period on the right of the group
                  const barIndexRtl = selectedPeriods.length - 1 - pIdx;
                  const bx = groupX + barIndexRtl * (barWidth + barGap);
                  const rate = cell?.passRate ?? null;

                  if (rate === null) {
                    return (
                      <g
                        key={period}
                        onMouseEnter={() =>
                          setHoveredInfo({
                            subjectName: row.subject.name,
                            periodLabel: meta.label,
                            passRate: null,
                            passed: 0,
                            completed: 0,
                          })
                        }
                        onMouseLeave={() => setHoveredInfo(null)}
                      >
                        <rect
                          x={bx}
                          y={padTop + plotHeight - 16}
                          width={barWidth}
                          height={16}
                          rx={3}
                          fill="transparent"
                          stroke={forPrint ? '#94A3B8' : '#64748B'}
                          strokeDasharray="2 2"
                          strokeWidth={1}
                        />
                        <text
                          x={bx + barWidth / 2}
                          y={padTop + plotHeight - 4}
                          textAnchor="middle"
                          fontSize="9"
                          fill={forPrint ? '#64748B' : '#94A3B8'}
                        >
                          —
                        </text>
                      </g>
                    );
                  }

                  const clamped = Math.max(0, Math.min(100, rate));
                  const barHeight = Math.max(3, (clamped / 100) * plotHeight);
                  const by = padTop + plotHeight - barHeight;
                  const labelStr = Number.isInteger(rate)
                    ? `${rate}%`
                    : `${rate.toFixed(1)}%`;

                  return (
                    <g
                      key={period}
                      className="cursor-pointer"
                      onMouseEnter={() =>
                        setHoveredInfo({
                          subjectName: row.subject.name,
                          periodLabel: meta.label,
                          passRate: rate,
                          passed: cell.passedCount,
                          completed: cell.completedCount,
                        })
                      }
                      onMouseLeave={() => setHoveredInfo(null)}
                    >
                      <rect
                        x={bx}
                        y={by}
                        width={barWidth}
                        height={barHeight}
                        rx={4}
                        fill={meta.color}
                      />
                      <text
                        x={bx + barWidth / 2}
                        y={Math.max(12, by - 5)}
                        textAnchor="middle"
                        fontSize={selectedPeriods.length <= 3 ? '10' : '9'}
                        fontWeight="700"
                        className={forPrint ? undefined : 'fill-[#334155] dark:fill-[#CBD5E1]'}
                        fill={forPrint ? '#0F172A' : undefined}
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {labelStr}
                      </text>
                    </g>
                  );
                })}

                {/* Subject Axis Label */}
                <text
                  x={groupCenterX}
                  y={padTop + plotHeight + 22}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="700"
                  className={forPrint ? undefined : 'fill-[#1E293B] dark:fill-[#E2E8F0]'}
                  fill={forPrint ? '#0F172A' : undefined}
                >
                  {shortSubject}
                </text>
                {row.changePoints !== null && (
                  <text
                    x={groupCenterX}
                    y={padTop + plotHeight + 40}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={
                      row.changePoints > 0
                        ? '#059669'
                        : row.changePoints < 0
                        ? '#E11D48'
                        : '#64748B'
                    }
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {row.changePoints > 0
                      ? `+${row.changePoints}`
                      : row.changePoints < 0
                      ? `${row.changePoints}`
                      : '0'}{' '}
                    نقطة
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
