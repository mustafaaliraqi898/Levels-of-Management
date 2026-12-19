import React from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  GraduationCap,
  RotateCcw,
  Type,
} from 'lucide-react';
import {
  DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE,
  DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE,
  EXAM_SLIP_FONT_OPTIONS,
  ExamSlipClassSectionStyle,
  ExamSlipEntry,
  ExamSlipFontFamily,
  ExamSlipFontWeight,
  ExamSlipLayoutMetrics,
  ExamSlipStudentNameStyle,
  ExamSlipTextAlign,
  ExamSlipTextFitReport,
  ExamSlipVerticalAlign,
  ExamSlipsTextStylesConfig,
  computeExamSlipTypography,
} from '../../utils/examSlipsUtils';
import { formatNumeralString } from '../../utils/numberFormat';
import { ExamSlipCard } from './ExamSlipsDocument';

interface ExamSlipsTextStylePanelsProps {
  textStyles: ExamSlipsTextStylesConfig;
  layout: ExamSlipLayoutMetrics;
  sampleEntry: ExamSlipEntry;
  fitReport: ExamSlipTextFitReport;
  onChangeStudentNameStyle: (next: ExamSlipStudentNameStyle) => void;
  onChangeClassSectionStyle: (next: ExamSlipClassSectionStyle) => void;
}

const ALIGN_OPTIONS: Array<{
  id: ExamSlipTextAlign;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'right', label: 'يمين', Icon: AlignRight },
  { id: 'center', label: 'وسط', Icon: AlignCenter },
  { id: 'left', label: 'يسار', Icon: AlignLeft },
];

const VALIGN_OPTIONS: Array<{
  id: ExamSlipVerticalAlign;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'flex-start', label: 'أعلى', Icon: AlignVerticalJustifyStart },
  { id: 'center', label: 'وسط', Icon: AlignVerticalJustifyCenter },
  { id: 'flex-end', label: 'أسفل', Icon: AlignVerticalJustifyEnd },
];

const WEIGHT_OPTIONS: Array<{ id: ExamSlipFontWeight; label: string }> = [
  { id: 'normal', label: 'عادي' },
  { id: 'bold', label: 'عريض' },
];

function parseOptionalMm(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return Math.round(Math.max(min, Math.min(max, num)) * 100) / 100;
}

function parseMm(raw: string, fallback: number, min: number, max: number): number {
  const trimmed = raw.trim();
  if (trimmed === '') return fallback;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(min, Math.min(max, num)) * 100) / 100;
}

export const ExamSlipsTextStylePanels: React.FC<ExamSlipsTextStylePanelsProps> = ({
  textStyles,
  layout,
  sampleEntry,
  fitReport,
  onChangeStudentNameStyle,
  onChangeClassSectionStyle,
}) => {
  const fmt = (n: number | string) => formatNumeralString(String(n));
  const typo = computeExamSlipTypography(
    layout.valid ? layout.slipWidthMm : 97.5,
    layout.valid ? layout.slipHeightMm : 33
  );

  const nameStyle = textStyles.studentName;
  const metaStyle = textStyles.classSection;

  const autoMetaGapX = Math.round(Math.max(1.2, typo.gapMm * 1.1) * 100) / 100;
  const autoMetaPadTop = Math.round(Math.max(0.5, typo.paddingYmm * 0.45) * 100) / 100;

  // Keep sample preview comfortably scaled inside the settings column
  const previewSlipWidthPx = (layout.valid ? layout.slipWidthMm : 97.5) * 3.7795;
  const sampleScale =
    previewSlipWidthPx > 0 ? Math.min(1.05, Math.max(0.55, 320 / previewSlipWidthPx)) : 1;

  const updateName = (patch: Partial<ExamSlipStudentNameStyle>) => {
    onChangeStudentNameStyle({ ...nameStyle, ...patch });
  };

  const updateMeta = (patch: Partial<ExamSlipClassSectionStyle>) => {
    onChangeClassSectionStyle({ ...metaStyle, ...patch });
  };

  return (
    <div className="space-y-4">
      {/* Live Single-Slip Sample Preview */}
      {layout.valid && (
        <section
          aria-label="معاينة تنسيق القصاصة"
          data-testid="exam-slip-style-live-preview"
          className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              معاينة تنسيق القصاصة
            </h2>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              {fmt(layout.slipWidthMm)} × {fmt(layout.slipHeightMm)} مم
            </span>
          </div>

          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-950/60 p-3 flex items-center justify-center overflow-hidden min-h-[112px]">
            <div
              style={{
                transform: `scale(${sampleScale})`,
                transformOrigin: 'center center',
              }}
            >
              <ExamSlipCard
                slip={sampleEntry}
                layout={layout}
                typography={typo}
                textStyles={textStyles}
              />
            </div>
          </div>

          {fitReport.hasWarning && (
            <div
              role="alert"
              data-testid="text-style-overflow-warning"
              className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200 space-y-1"
            >
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>تنبيه المساحة داخل القصاصة</span>
              </div>
              <ul className="list-disc pr-5 space-y-0.5 text-[11px]">
                {fitReport.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Independent Panel 1: Student Name Formatting */}
      <section
        aria-label="تنسيق اسم الطالب"
        data-testid="panel-student-name-style"
        className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
              <Type className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تنسيق اسم الطالب
            </h2>
          </div>

          <button
            type="button"
            data-testid="reset-student-name-style"
            onClick={() => onChangeStudentNameStyle({ ...DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE })}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>الافتراضي</span>
          </button>
        </div>

        {/* Font Family */}
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            نوع الخط
          </span>
          <select
            data-testid="name-style-font-family"
            value={nameStyle.fontFamily}
            onChange={(e) => updateName({ fontFamily: e.target.value as ExamSlipFontFamily })}
            className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            {EXAM_SLIP_FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>

        {/* Font Size, Weight & Color */}
        <div className="grid grid-cols-12 gap-2.5 items-end">
          <label className="col-span-4 block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
              <span>الحجم (مم)</span>
              {nameStyle.fontSizeMm !== null && (
                <button
                  type="button"
                  onClick={() => updateName({ fontSizeMm: null })}
                  className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                >
                  تلقائي
                </button>
              )}
            </span>
            <input
              type="number"
              min={1.8}
              max={12}
              step={0.1}
              data-testid="name-style-font-size"
              value={nameStyle.fontSizeMm !== null ? nameStyle.fontSizeMm : typo.nameFontMm}
              onChange={(e) => updateName({ fontSizeMm: parseOptionalMm(e.target.value, 1.8, 12) })}
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <div className="col-span-5 space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              نمط الخط
            </span>
            <div className="grid grid-cols-2 gap-1">
              {WEIGHT_OPTIONS.map((w) => {
                const active = nameStyle.fontWeight === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    data-testid={`name-style-weight-${w.id}`}
                    onClick={() => updateName({ fontWeight: w.id })}
                    className={`h-9 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="col-span-3 block space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              اللون
            </span>
            <input
              type="color"
              data-testid="name-style-color"
              value={nameStyle.color}
              onChange={(e) => updateName({ color: e.target.value })}
              className="w-full h-9 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer"
            />
          </label>
        </div>

        {/* Horizontal & Vertical Alignment */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              المحاذاة الأفقية
            </span>
            <div className="grid grid-cols-3 gap-1">
              {ALIGN_OPTIONS.map(({ id, label, Icon }) => {
                const active = nameStyle.textAlign === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`محاذاة الاسم ${label}`}
                    data-testid={`name-style-align-${id}`}
                    onClick={() => updateName({ textAlign: id })}
                    className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              المحاذاة العمودية
            </span>
            <div className="grid grid-cols-3 gap-1">
              {VALIGN_OPTIONS.map(({ id, label, Icon }) => {
                const active = nameStyle.verticalAlign === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`محاذاة الاسم عمودياً ${label}`}
                    data-testid={`name-style-valign-${id}`}
                    onClick={() => updateName({ verticalAlign: id })}
                    className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Position Nudges inside Student Name Zone */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              موقع أفقي (مم)
            </span>
            <input
              type="number"
              min={-15}
              max={15}
              step={0.5}
              data-testid="name-style-offset-x"
              value={nameStyle.offsetXMm}
              onChange={(e) => updateName({ offsetXMm: parseMm(e.target.value, 0, -15, 15) })}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              موقع عمودي (مم)
            </span>
            <input
              type="number"
              min={-10}
              max={10}
              step={0.5}
              data-testid="name-style-offset-y"
              value={nameStyle.offsetYMm}
              onChange={(e) => updateName({ offsetYMm: parseMm(e.target.value, 0, -10, 10) })}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>
        </div>

        {/* Spacing around Student Name */}
        <div>
          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            المسافات حول الاسم (مم)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                أعلى
              </span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                data-testid="name-style-margin-top"
                value={nameStyle.marginTopMm}
                onChange={(e) => updateName({ marginTopMm: parseMm(e.target.value, 0, 0, 10) })}
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                أسفل
              </span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                data-testid="name-style-margin-bottom"
                value={nameStyle.marginBottomMm}
                onChange={(e) =>
                  updateName({ marginBottomMm: parseMm(e.target.value, 0, 0, 10) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                أفقية
              </span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                data-testid="name-style-padding-x"
                value={nameStyle.paddingXMm}
                onChange={(e) => updateName({ paddingXMm: parseMm(e.target.value, 0, 0, 10) })}
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Independent Panel 2: Class & Section Formatting */}
      <section
        aria-label="تنسيق الصف والشعبة"
        data-testid="panel-class-section-style"
        className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-500/15 border border-sky-200/70 dark:border-sky-500/30 flex items-center justify-center text-sky-700 dark:text-sky-300">
              <GraduationCap className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تنسيق الصف والشعبة
            </h2>
          </div>

          <button
            type="button"
            data-testid="reset-class-section-style"
            onClick={() => onChangeClassSectionStyle({ ...DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE })}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>الافتراضي</span>
          </button>
        </div>

        {/* Font Family */}
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            نوع الخط
          </span>
          <select
            data-testid="meta-style-font-family"
            value={metaStyle.fontFamily}
            onChange={(e) => updateMeta({ fontFamily: e.target.value as ExamSlipFontFamily })}
            className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          >
            {EXAM_SLIP_FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>

        {/* Font Size, Weight & Color */}
        <div className="grid grid-cols-12 gap-2.5 items-end">
          <label className="col-span-4 block space-y-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
              <span>الحجم (مم)</span>
              {metaStyle.fontSizeMm !== null && (
                <button
                  type="button"
                  onClick={() => updateMeta({ fontSizeMm: null })}
                  className="text-[10px] font-bold text-sky-700 dark:text-sky-300 hover:underline"
                >
                  تلقائي
                </button>
              )}
            </span>
            <input
              type="number"
              min={1.6}
              max={10}
              step={0.1}
              data-testid="meta-style-font-size"
              value={metaStyle.fontSizeMm !== null ? metaStyle.fontSizeMm : typo.metaFontMm}
              onChange={(e) => updateMeta({ fontSizeMm: parseOptionalMm(e.target.value, 1.6, 10) })}
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </label>

          <div className="col-span-5 space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              نمط الخط
            </span>
            <div className="grid grid-cols-2 gap-1">
              {WEIGHT_OPTIONS.map((w) => {
                const active = metaStyle.fontWeight === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    data-testid={`meta-style-weight-${w.id}`}
                    onClick={() => updateMeta({ fontWeight: w.id })}
                    className={`h-9 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-500/60 dark:bg-sky-500/20 dark:text-sky-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="col-span-3 block space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              اللون
            </span>
            <input
              type="color"
              data-testid="meta-style-color"
              value={metaStyle.color}
              onChange={(e) => updateMeta({ color: e.target.value })}
              className="w-full h-9 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer"
            />
          </label>
        </div>

        {/* Horizontal & Vertical Alignment */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              المحاذاة الأفقية
            </span>
            <div className="grid grid-cols-3 gap-1">
              {ALIGN_OPTIONS.map(({ id, label, Icon }) => {
                const active = metaStyle.textAlign === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`محاذاة الصف والشعبة ${label}`}
                    data-testid={`meta-style-align-${id}`}
                    onClick={() => updateMeta({ textAlign: id })}
                    className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-500/60 dark:bg-sky-500/20 dark:text-sky-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              المحاذاة العمودية
            </span>
            <div className="grid grid-cols-3 gap-1">
              {VALIGN_OPTIONS.map(({ id, label, Icon }) => {
                const active = metaStyle.verticalAlign === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`محاذاة الصف والشعبة عمودياً ${label}`}
                    data-testid={`meta-style-valign-${id}`}
                    onClick={() => updateMeta({ verticalAlign: id })}
                    className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-500/60 dark:bg-sky-500/20 dark:text-sky-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Position Nudges inside Class & Section Zone */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              موقع أفقي (مم)
            </span>
            <input
              type="number"
              min={-15}
              max={15}
              step={0.5}
              data-testid="meta-style-offset-x"
              value={metaStyle.offsetXMm}
              onChange={(e) => updateMeta({ offsetXMm: parseMm(e.target.value, 0, -15, 15) })}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              موقع عمودي (مم)
            </span>
            <input
              type="number"
              min={-10}
              max={10}
              step={0.5}
              data-testid="meta-style-offset-y"
              value={metaStyle.offsetYMm}
              onChange={(e) => updateMeta({ offsetYMm: parseMm(e.target.value, 0, -10, 10) })}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </label>
        </div>

        {/* Spacing between Class & Section */}
        <div>
          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            المسافات بين الصف والشعبة (مم)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                أفقية
              </span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                data-testid="meta-style-gap-x"
                value={metaStyle.itemGapXMm !== null ? metaStyle.itemGapXMm : autoMetaGapX}
                onChange={(e) => updateMeta({ itemGapXMm: parseOptionalMm(e.target.value, 0, 15) })}
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                عمودية
              </span>
              <input
                type="number"
                min={0}
                max={8}
                step={0.2}
                data-testid="meta-style-gap-y"
                value={metaStyle.itemGapYMm}
                onChange={(e) => updateMeta({ itemGapYMm: parseMm(e.target.value, 0.4, 0, 8) })}
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                علوية
              </span>
              <input
                type="number"
                min={0}
                max={8}
                step={0.5}
                data-testid="meta-style-padding-top"
                value={metaStyle.paddingTopMm !== null ? metaStyle.paddingTopMm : autoMetaPadTop}
                onChange={(e) =>
                  updateMeta({ paddingTopMm: parseOptionalMm(e.target.value, 0, 8) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
