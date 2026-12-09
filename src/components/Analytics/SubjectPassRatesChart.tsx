import React from 'react';
import { SubjectPassRateRow } from '../../types';
import {
  PASS_RATE_TIER_LABELS,
  formatPassRatePercent,
} from '../../services/passRateAnalytics';
import {
  formatDisplayNumber,
  formatNumeralString,
  getActiveNumeralStyle,
  NumeralStyle,
} from '../../utils/numberFormat';

interface SubjectPassRatesChartProps {
  rows: SubjectPassRateRow[];
  forPrint?: boolean;
  numeralStyle?: NumeralStyle;
}

const TIER_BAR_STYLES: Record<
  SubjectPassRateRow['tier'],
  { bar: string; track: string; text: string }
> = {
  high: {
    bar: 'bg-[#10B981] dark:bg-[#34D399]',
    track: 'bg-[#E6F6EE] dark:bg-[#12251F]',
    text: 'text-[#0D6A4B] dark:text-[#6EE7B7]',
  },
  medium: {
    bar: 'bg-[#D69B42] dark:bg-[#FBBF24]',
    track: 'bg-[#FAF4E4] dark:bg-[#231E14]',
    text: 'text-[#875B0B] dark:text-[#FCD34D]',
  },
  low: {
    bar: 'bg-[#E35D6A] dark:bg-[#FB7185]',
    track: 'bg-[#FCECF1] dark:bg-[#291A22]',
    text: 'text-[#992A4F] dark:text-[#FDA4AF]',
  },
  no_data: {
    bar: 'bg-slate-300 dark:bg-slate-600',
    track: 'bg-slate-100 dark:bg-slate-800/60',
    text: 'text-slate-500 dark:text-slate-400',
  },
};

export const SubjectPassRatesChart: React.FC<SubjectPassRatesChartProps> = ({
  rows,
  forPrint = false,
  numeralStyle,
}) => {
  const effectiveNumeralStyle = numeralStyle ?? getActiveNumeralStyle();
  if (rows.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span
          className={`font-bold ${
            forPrint ? 'text-slate-800' : 'text-[#475569] dark:text-[#CBD5E1]'
          }`}
        >
          {formatNumeralString('توزيع نسب النجاح حسب المواد الدراسية (حد النجاح المرجعي: 50%)', effectiveNumeralStyle)}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981] inline-block" />
            <span className={forPrint ? 'text-slate-700' : 'text-[#64748B] dark:text-[#A8B5C7]'}>
              {formatNumeralString('مرتفعة (75%+)', effectiveNumeralStyle)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D69B42] inline-block" />
            <span className={forPrint ? 'text-slate-700' : 'text-[#64748B] dark:text-[#A8B5C7]'}>
              {formatNumeralString('متوسطة (50% – 74.9%)', effectiveNumeralStyle)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#E35D6A] inline-block" />
            <span className={forPrint ? 'text-slate-700' : 'text-[#64748B] dark:text-[#A8B5C7]'}>
              {formatNumeralString('منخفضة (أقل من 50%)', effectiveNumeralStyle)}
            </span>
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {rows.map((row) => {
          const style = TIER_BAR_STYLES[row.tier];
          const widthPct = row.passRate !== null ? Math.min(100, Math.max(0, row.passRate)) : 0;

          return (
            <div
              key={row.subject.id}
              className={`grid grid-cols-12 items-center gap-2 sm:gap-3 rounded-xl px-3 py-2 border ${
                forPrint
                  ? 'border-slate-300 bg-white'
                  : row.tier === 'low'
                  ? 'border-[#F1CCD9] dark:border-[#472B38] bg-[#FFF8FA] dark:bg-[#23151C]/60'
                  : 'border-[#DCE3ED]/80 dark:border-[#2D3B4D] bg-[#F8FAFC] dark:bg-[#172230]'
              }`}
            >
              {/* Subject Name */}
              <div className="col-span-4 sm:col-span-3 min-w-0">
                <div
                  className={`text-xs font-bold truncate ${
                    forPrint ? 'text-slate-900' : 'text-[#1E293B] dark:text-[#E2E8F0]'
                  }`}
                  title={row.subject.name}
                >
                  {row.subject.name}
                </div>
                <div
                  className={`text-[10px] font-mono tabular-nums ${
                    forPrint ? 'text-slate-600' : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  مكتمل: {formatDisplayNumber(row.completedCount, effectiveNumeralStyle)} / {formatDisplayNumber(row.totalStudents, effectiveNumeralStyle)}
                </div>
              </div>

              {/* Horizontal Bar with 50% threshold marker */}
              <div className="col-span-5 sm:col-span-6">
                <div
                  className={`relative h-4 rounded-md overflow-hidden ${
                    forPrint ? 'bg-slate-100 border border-slate-300' : style.track
                  }`}
                >
                  {row.passRate !== null ? (
                    <div
                      className={`h-full rounded-md transition-all duration-200 ${style.bar}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-[10px] text-slate-400">
                      —
                    </div>
                  )}
                  {/* 50% Reference Line */}
                  <div
                    className={`absolute top-0 bottom-0 w-px border-r border-dashed ${
                      forPrint ? 'border-slate-600' : 'border-slate-500/60 dark:border-slate-300/40'
                    }`}
                    style={{ right: '50%' }}
                    title="خط النجاح المرجعي 50%"
                  />
                </div>
              </div>

              {/* Numeric Rate & Status */}
              <div className="col-span-3 text-left flex items-center justify-end gap-2">
                <span
                  className={`text-xs font-black font-mono tabular-nums ${
                    forPrint ? 'text-slate-900' : style.text
                  }`}
                >
                  {row.passRate !== null ? formatPassRatePercent(row.passRate) : 'غير مكتمل'}
                </span>
                {!forPrint && (
                  <span
                    className={`hidden md:inline text-[10px] font-bold whitespace-nowrap ${style.text}`}
                  >
                    · {row.passRate !== null ? PASS_RATE_TIER_LABELS[row.tier] : 'دون بيانات'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
