import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ResultGradeType, TermComparisonRow } from '../../types';
import {
  GRADE_PERIOD_META,
  formatPassRatePercent,
} from '../../services/passRateAnalytics';
import {
  formatDisplayNumber,
  getActiveNumeralStyle,
  NumeralStyle,
} from '../../utils/numberFormat';
import {
  Atom,
  BookMarked,
  BookOpen,
  Calculator,
  FileText,
  FlaskConical,
  Globe,
  Languages,
  Microscope,
  Monitor,
} from 'lucide-react';

interface TermComparisonChartProps {
  rows: TermComparisonRow[];
  selectedPeriods: ResultGradeType[];
  forPrint?: boolean;
  compact?: boolean;
  scrollable?: boolean;
  numeralStyle?: NumeralStyle;
}

const PERIOD_BAR_STYLES: Record<
  ResultGradeType,
  { bar: string; printBar: string; dot: string; printDot: string }
> = {
  term1Score: {
    bar: 'bg-[#3B82F6] dark:bg-[#00D878]',
    printBar: 'bg-[#3B82F6]',
    dot: 'bg-[#3B82F6] dark:bg-[#00D878]',
    printDot: 'bg-[#3B82F6]',
  },
  midtermScore: {
    bar: 'bg-[#F59E0B] dark:bg-[#34D399]',
    printBar: 'bg-[#F59E0B]',
    dot: 'bg-[#F59E0B] dark:bg-[#34D399]',
    printDot: 'bg-[#F59E0B]',
  },
  term2Score: {
    bar: 'bg-[#10B981] dark:bg-[#A3A3A3]',
    printBar: 'bg-[#10B981]',
    dot: 'bg-[#10B981] dark:bg-[#A3A3A3]',
    printDot: 'bg-[#10B981]',
  },
  termYearlyScore: {
    bar: 'bg-[#8B5CF6] dark:bg-[#6EE7B7]',
    printBar: 'bg-[#8B5CF6]',
    dot: 'bg-[#8B5CF6] dark:bg-[#6EE7B7]',
    printDot: 'bg-[#8B5CF6]',
  },
  finalExamScore: {
    bar: 'bg-[#EC4899] dark:bg-[#D4D4D4]',
    printBar: 'bg-[#EC4899]',
    dot: 'bg-[#EC4899] dark:bg-[#D4D4D4]',
    printDot: 'bg-[#EC4899]',
  },
  finalScore: {
    bar: 'bg-[#0D9488] dark:bg-[#00D878]',
    printBar: 'bg-[#0D9488]',
    dot: 'bg-[#0D9488] dark:bg-[#00D878]',
    printDot: 'bg-[#0D9488]',
  },
  secondRoundFinalScore: {
    bar: 'bg-[#6366F1] dark:bg-[#525252]',
    printBar: 'bg-[#6366F1]',
    dot: 'bg-[#6366F1] dark:bg-[#525252]',
    printDot: 'bg-[#6366F1]',
  },
};

const SUBJECT_PASTEL_BADGES = [
  'bg-blue-50 text-blue-600 border-blue-100/80 dark:bg-[#151515] dark:text-[#00D878] dark:border-[#242424]',
  'bg-emerald-50 text-emerald-600 border-emerald-100/80 dark:bg-[#151515] dark:text-[#00D878] dark:border-[#242424]',
  'bg-purple-50 text-purple-600 border-purple-100/80 dark:bg-[#151515] dark:text-[#00D878] dark:border-[#242424]',
  'bg-amber-50 text-amber-600 border-amber-100/80 dark:bg-[#151515] dark:text-[#00D878] dark:border-[#242424]',
  'bg-rose-50 text-rose-600 border-rose-100/80 dark:bg-[#151515] dark:text-[#00D878] dark:border-[#242424]',
  'bg-sky-50 text-sky-600 border-sky-100/80 dark:bg-[#151515] dark:text-[#00D878] dark:border-[#242424]',
];

function getSubjectIcon(subjectName: string): React.ComponentType<{ className?: string }> {
  const name = subjectName.trim();
  if (/رياضيات|حساب|هندسة|جبر/.test(name)) return Calculator;
  if (/إنجليز|انكليز|انجليز|فرنس|لغات/.test(name)) return Languages;
  if (/فيزياء|علوم/.test(name)) return Atom;
  if (/كيمياء/.test(name)) return FlaskConical;
  if (/أحياء|احياء|نبات/.test(name)) return Microscope;
  if (/حاسوب|برمجة|حاسب|معلوماتية/.test(name)) return Monitor;
  if (/إسلامية|اسلامية|قرآن|تفسير|فقه|دين/.test(name)) return BookMarked;
  if (/تاريخ|جغراف|اجتماع|وطنية/.test(name)) return Globe;
  if (/عرب|أدب|ادب|قراءة|إملاء|قواعد/.test(name)) return BookOpen;
  return FileText;
}

export const TermComparisonChart: React.FC<TermComparisonChartProps> = ({
  rows,
  selectedPeriods,
  forPrint = false,
  compact = false,
  scrollable = false,
  numeralStyle,
}) => {
  const effectiveNumeralStyle = numeralStyle ?? getActiveNumeralStyle();
  const [hoveredInfo, setHoveredInfo] = useState<{
    subjectName: string;
    periodLabel: string;
    passRate: number | null;
    passed: number;
    completed: number;
  } | null>(null);

  const isScrollableMode = Boolean(scrollable && !forPrint);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const legendRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [snappedHeight, setSnappedHeight] = useState<number | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !isScrollableMode) {
      setHasOverflow(false);
      return;
    }
    setHasOverflow(el.scrollHeight > el.clientHeight + 2);
  }, [isScrollableMode]);

  const recalculateLayout = useCallback(() => {
    if (!isScrollableMode) {
      setSnappedHeight(null);
      setHasOverflow(false);
      return;
    }

    const hostEl = hostRef.current;
    const scrollEl = scrollRef.current;
    if (!hostEl || !scrollEl) return;

    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
    const legendH = legendRef.current?.offsetHeight ?? 24;
    const chromeH = legendH + 22;

    const maxAvailable = isDesktop
      ? Math.max(140, hostEl.clientHeight - chromeH)
      : 300;

    const measuredHeights = rows.map(
      (_, idx) => rowRefs.current[idx]?.offsetHeight ?? 68
    );

    const totalRowsHeight = measuredHeights.reduce((sum, h) => sum + h, 0);

    if (totalRowsHeight <= maxAvailable + 2) {
      setSnappedHeight(null);
    } else {
      let fitSum = 0;
      for (const h of measuredHeights) {
        if (fitSum === 0 || fitSum + h <= maxAvailable) {
          fitSum += h;
        } else {
          break;
        }
      }
      setSnappedHeight(fitSum);
    }

    requestAnimationFrame(updateScrollState);
  }, [isScrollableMode, rows, updateScrollState]);

  useEffect(() => {
    if (!isScrollableMode) {
      setSnappedHeight(null);
      setHasOverflow(false);
      return;
    }

    // Measure after DOM settles so container-query widths and row heights are accurate
    const rafId = requestAnimationFrame(() => recalculateLayout());

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            recalculateLayout();
          })
        : null;

    if (observer && hostRef.current) {
      observer.observe(hostRef.current);
    }

    const onWinResize = () => recalculateLayout();
    window.addEventListener('resize', onWinResize);

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', onWinResize);
    };
  }, [isScrollableMode, recalculateLayout, rows.length, selectedPeriods.length]);

  useEffect(() => {
    if (isScrollableMode) {
      requestAnimationFrame(updateScrollState);
    }
  }, [isScrollableMode, snappedHeight, updateScrollState]);

  if (rows.length === 0 || selectedPeriods.length === 0) {
    return null;
  }

  return (
    <div
      ref={hostRef}
      className={isScrollableMode ? 'flex h-full min-h-0 flex-col justify-center gap-2.5' : 'space-y-3'}
      dir="rtl"
    >
      {/* Legend & Interactive Hover Summary */}
      <div
        ref={legendRef}
        className="flex flex-wrap items-center justify-between gap-2 shrink-0"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          {selectedPeriods.map((period) => {
            const meta = GRADE_PERIOD_META[period];
            const style = PERIOD_BAR_STYLES[period];
            return (
              <div key={period} className="inline-flex items-center gap-1.5 font-bold">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 inline-block ${
                    forPrint ? style.printDot : style.dot
                  }`}
                />
                <span
                  className={
                    forPrint
                      ? 'text-slate-900'
                      : 'text-[var(--app-text)]'
                  }
                >
                  {meta.label}
                </span>
              </div>
            );
          })}
        </div>

        {!forPrint && hoveredInfo && (
          <div className="text-[11px] font-bold text-[var(--app-primary)] dark:text-[var(--app-icon-blue)] font-mono tabular-nums truncate max-w-full">
            {hoveredInfo.subjectName} · {hoveredInfo.periodLabel}:{' '}
            {hoveredInfo.passRate !== null
              ? `${formatPassRatePercent(hoveredInfo.passRate)} (${formatDisplayNumber(hoveredInfo.passed, effectiveNumeralStyle)}/${formatDisplayNumber(hoveredInfo.completed, effectiveNumeralStyle)})`
              : 'لا توجد بيانات مكتملة'}
          </div>
        )}
      </div>

      {/* Responsive Container-Queried Subject Comparison List */}
      <div
        className={`@container w-full min-w-0 rounded-xl border ${
          forPrint
            ? 'border-slate-300 bg-white px-3 py-1'
            : 'border-[var(--app-border)]/75 bg-[var(--app-card-sub)]/65 dark:border-[#242424] dark:bg-[#080808] px-2.5 sm:px-3.5 py-1'
        }`}
      >
        <div
          ref={scrollRef}
          onScroll={isScrollableMode ? updateScrollState : undefined}
          style={
            isScrollableMode && snappedHeight
              ? { maxHeight: `${snappedHeight}px` }
              : undefined
          }
          className={
            isScrollableMode
              ? `overflow-y-auto overflow-x-hidden snap-y snap-proximity scroll-smooth [scrollbar-width:thin] [scrollbar-color:var(--app-border)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--app-border)] hover:[&::-webkit-scrollbar-thumb]:bg-[var(--app-text-muted)]/60 ${
                  hasOverflow ? 'pe-2.5' : ''
                }`
              : ''
          }
          role="list"
          aria-label="مقارنة نسب النجاح لكل مادة بين الفصول الدراسية"
        >
          <div
            className={`divide-y ${
              forPrint
                ? 'divide-slate-200'
                : 'divide-[var(--app-border)]/65'
            }`}
          >
            {rows.map((row, rowIdx) => {
              const SubjectIcon = getSubjectIcon(row.subject.name);
              const badgeClass = forPrint
                ? 'bg-slate-100 text-slate-700 border-slate-200'
                : SUBJECT_PASTEL_BADGES[rowIdx % SUBJECT_PASTEL_BADGES.length];

              return (
                <div
                  key={row.subject.id}
                  ref={(el) => {
                    rowRefs.current[rowIdx] = el;
                  }}
                  role="listitem"
                  className={`flex flex-col gap-2 @[400px]:flex-row @[400px]:items-center @[400px]:gap-3 @[560px]:gap-4 ${
                    isScrollableMode ? 'snap-start' : ''
                  } ${compact ? 'py-2 @[400px]:min-h-[68px]' : 'py-3'}`}
                >
                  {/* Subject Identity (Icon + Name + Optional Delta) */}
                  <div className="flex w-full @[400px]:w-32 @[480px]:w-36 @[580px]:w-44 shrink-0 items-center justify-between @[400px]:justify-start gap-2.5 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`flex shrink-0 items-center justify-center rounded-xl border ${
                          compact ? 'h-8 w-8' : 'h-9 w-9'
                        } ${badgeClass}`}
                      >
                        <SubjectIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-bold leading-snug break-words ${
                            compact ? 'text-xs' : 'text-xs sm:text-[13px]'
                          } ${forPrint ? 'text-slate-900' : 'text-[var(--app-text)]'}`}
                          title={row.subject.name}
                        >
                          {row.subject.name}
                        </div>
                        {row.changePoints !== null && (
                          <div
                            className={`hidden @[400px]:block mt-0.5 text-[10px] font-bold font-mono tabular-nums ${
                              row.changePoints > 0
                                ? forPrint
                                  ? 'text-emerald-700'
                                  : 'text-emerald-600 dark:text-emerald-400'
                                : row.changePoints < 0
                                  ? forPrint
                                    ? 'text-rose-700'
                                    : 'text-rose-600 dark:text-rose-400'
                                  : forPrint
                                    ? 'text-slate-500'
                                    : 'text-[var(--app-text-muted)]'
                            }`}
                          >
                            {row.changePoints > 0
                              ? `+${formatDisplayNumber(row.changePoints, effectiveNumeralStyle)}`
                              : row.changePoints < 0
                                ? formatDisplayNumber(row.changePoints, effectiveNumeralStyle)
                                : formatDisplayNumber(0, effectiveNumeralStyle)}{' '}
                            نقطة
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Compact Delta shown on the left side when stacked on narrow screens */}
                    {row.changePoints !== null && (
                      <div
                        className={`@[400px]:hidden shrink-0 text-[10px] font-bold font-mono tabular-nums ${
                          row.changePoints > 0
                            ? forPrint
                              ? 'text-emerald-700'
                              : 'text-emerald-600 dark:text-emerald-400'
                            : row.changePoints < 0
                              ? forPrint
                                ? 'text-rose-700'
                                : 'text-rose-600 dark:text-rose-400'
                              : forPrint
                                ? 'text-slate-500'
                                : 'text-[var(--app-text-muted)]'
                        }`}
                      >
                        {row.changePoints > 0
                          ? `+${formatDisplayNumber(row.changePoints, effectiveNumeralStyle)}`
                          : row.changePoints < 0
                            ? formatDisplayNumber(row.changePoints, effectiveNumeralStyle)
                            : formatDisplayNumber(0, effectiveNumeralStyle)}{' '}
                        نقطة
                      </div>
                    )}
                  </div>

                  {/* Horizontal Period Bars Stack */}
                  <div className="flex flex-1 min-w-0 flex-col gap-1">
                    {selectedPeriods.map((period) => {
                      const cell = row.cells[period];
                      const meta = GRADE_PERIOD_META[period];
                      const barStyle = PERIOD_BAR_STYLES[period];
                      const rate = cell?.passRate ?? null;
                      const clamped = rate !== null ? Math.max(0, Math.min(100, rate)) : 0;

                      const barTooltip =
                        rate !== null
                          ? `${row.subject.name} · ${meta.label}: ${formatPassRatePercent(rate)} (${cell.passedCount}/${cell.completedCount})`
                          : `${row.subject.name} · ${meta.label}: لا توجد بيانات مكتملة`;

                      return (
                        <div
                          key={period}
                          title={barTooltip}
                          onMouseEnter={() => {
                            if (!forPrint) {
                              setHoveredInfo({
                                subjectName: row.subject.name,
                                periodLabel: meta.label,
                                passRate: rate,
                                passed: cell?.passedCount ?? 0,
                                completed: cell?.completedCount ?? 0,
                              });
                            }
                          }}
                          onMouseLeave={() => {
                            if (!forPrint) setHoveredInfo(null);
                          }}
                          className="flex items-center gap-2.5 min-w-0"
                        >
                          {/* Bar Track */}
                          <div
                            className={`relative flex-1 min-w-0 overflow-hidden rounded-full ${
                              compact ? 'h-2' : 'h-2.5'
                            } ${
                              rate === null
                                ? forPrint
                                  ? 'border border-dashed border-slate-300 bg-slate-50'
                                  : 'border border-dashed border-slate-300/85 bg-slate-100/60 dark:border-[#242424] dark:bg-[#0D0D0D]'
                                : forPrint
                                  ? 'bg-slate-200/80'
                                  : 'bg-[#E9EEF5] dark:bg-[#151515]'
                            }`}
                            aria-label={barTooltip}
                          >
                            {rate !== null && clamped > 0 && (
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  forPrint ? barStyle.printBar : barStyle.bar
                                }`}
                                style={{ width: `${clamped}%` }}
                              />
                            )}
                          </div>

                          {/* Fixed-Width End Column for Percentages / Missing Data */}
                          <div className="w-[72px] @[480px]:w-[78px] shrink-0 text-left whitespace-nowrap leading-none">
                            {rate === null ? (
                              <span
                                className={`text-[10px] font-semibold leading-none ${
                                  forPrint
                                    ? 'text-slate-500'
                                    : 'text-[var(--app-text-muted)]'
                                }`}
                              >
                                لا توجد بيانات
                              </span>
                            ) : (
                              <span
                                dir="ltr"
                                className={`inline-block font-mono tabular-nums font-bold leading-none ${
                                  compact ? 'text-[11px]' : 'text-xs'
                                } ${
                                  rate === 0
                                    ? forPrint
                                      ? 'text-slate-500'
                                      : 'text-[var(--app-text-muted)]'
                                    : forPrint
                                      ? 'text-slate-900'
                                      : 'text-[var(--app-text)]'
                                }`}
                              >
                                {formatPassRatePercent(rate)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
