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
  Hash,
  RotateCcw,
  Tag,
  Type,
} from 'lucide-react';
import {
  DEFAULT_EXAM_SLIP_CLASS_NAME_STYLE,
  DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE,
  DEFAULT_EXAM_SLIP_FIELD_LABELS_STYLE,
  DEFAULT_EXAM_SLIP_SECTION_NAME_STYLE,
  DEFAULT_EXAM_SLIP_SEQUENCE_LABEL_STYLE,
  DEFAULT_EXAM_SLIP_SEQUENCE_NUMBER_STYLE,
  DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE,
  EXAM_SLIP_FONT_OPTIONS,
  ExamSlipClassSectionStyle,
  ExamSlipElementTextStyle,
  ExamSlipEntry,
  ExamSlipFieldLabelsConfig,
  ExamSlipFontFamily,
  ExamSlipFontWeight,
  ExamSlipLayoutMetrics,
  ExamSlipSequenceStylesConfig,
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
  onChangeClassSectionGroup: (patch: {
    classSection?: ExamSlipClassSectionStyle;
    className?: ExamSlipElementTextStyle;
    sectionName?: ExamSlipElementTextStyle;
  }) => void;
  onChangeFieldLabelsStyle: (next: ExamSlipFieldLabelsConfig) => void;
  onChangeSequenceStyle: (next: ExamSlipSequenceStylesConfig) => void;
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

type AccentKey = 'emerald' | 'sky' | 'amber' | 'violet';

const ACCENT_CLASSES: Record<
  AccentKey,
  { activeBtn: string; autoLink: string; ring: string }
> = {
  emerald: {
    activeBtn:
      'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-100',
    autoLink: 'text-emerald-700 dark:text-emerald-300',
    ring: 'focus:ring-emerald-500/30',
  },
  sky: {
    activeBtn:
      'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-500/60 dark:bg-sky-500/20 dark:text-sky-100',
    autoLink: 'text-sky-700 dark:text-sky-300',
    ring: 'focus:ring-sky-500/30',
  },
  amber: {
    activeBtn:
      'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/20 dark:text-amber-100',
    autoLink: 'text-amber-700 dark:text-amber-300',
    ring: 'focus:ring-amber-500/30',
  },
  violet: {
    activeBtn:
      'border-violet-500 bg-violet-50 text-violet-900 dark:border-violet-500/60 dark:bg-violet-500/20 dark:text-violet-100',
    autoLink: 'text-violet-700 dark:text-violet-300',
    ring: 'focus:ring-violet-500/30',
  },
};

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

interface ElementStyleFieldsProps {
  prefix: string;
  title?: string;
  styleValue: ExamSlipElementTextStyle;
  autoFontSizeMm: number;
  minSizeMm: number;
  maxSizeMm: number;
  accent: AccentKey;
  onChange: (patch: Partial<ExamSlipElementTextStyle>) => void;
}

const ElementStyleFields: React.FC<ElementStyleFieldsProps> = ({
  prefix,
  title,
  styleValue,
  autoFontSizeMm,
  minSizeMm,
  maxSizeMm,
  accent,
  onChange,
}) => {
  const cls = ACCENT_CLASSES[accent];
  return (
    <div className="space-y-2.5">
      {title && (
        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{title}</div>
      )}

      {/* Font Family */}
      <label className="block space-y-1">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          نوع الخط
        </span>
        <select
          data-testid={`${prefix}-font-family`}
          value={styleValue.fontFamily}
          onChange={(e) => onChange({ fontFamily: e.target.value as ExamSlipFontFamily })}
          className={`w-full h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 ${cls.ring}`}
        >
          {EXAM_SLIP_FONT_OPTIONS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>

      {/* Size, Weight & Color */}
      <div className="grid grid-cols-12 gap-2 items-end">
        <label className="col-span-4 block space-y-1">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
            <span>الحجم (مم)</span>
            {styleValue.fontSizeMm !== null && (
              <button
                type="button"
                onClick={() => onChange({ fontSizeMm: null })}
                className={`text-[10px] font-bold hover:underline ${cls.autoLink}`}
              >
                تلقائي
              </button>
            )}
          </span>
          <input
            type="number"
            min={minSizeMm}
            max={maxSizeMm}
            step={0.1}
            data-testid={`${prefix}-font-size`}
            value={styleValue.fontSizeMm !== null ? styleValue.fontSizeMm : autoFontSizeMm}
            onChange={(e) =>
              onChange({ fontSizeMm: parseOptionalMm(e.target.value, minSizeMm, maxSizeMm) })
            }
            className={`w-full h-8 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 ${cls.ring}`}
          />
        </label>

        <div className="col-span-5 space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            السماكة
          </span>
          <div className="grid grid-cols-2 gap-1">
            {WEIGHT_OPTIONS.map((w) => {
              const active = styleValue.fontWeight === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  data-testid={`${prefix}-weight-${w.id}`}
                  onClick={() => onChange({ fontWeight: w.id })}
                  className={`h-8 rounded-lg border text-[11px] font-semibold transition-colors ${
                    active
                      ? cls.activeBtn
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="col-span-3 block space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            اللون
          </span>
          <input
            type="color"
            data-testid={`${prefix}-color`}
            value={styleValue.color}
            onChange={(e) => onChange({ color: e.target.value })}
            className="w-full h-8 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
          />
        </label>
      </div>

      {/* Horizontal Alignment */}
      <div className="space-y-1">
        <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          المحاذاة
        </span>
        <div className="grid grid-cols-3 gap-1">
          {ALIGN_OPTIONS.map(({ id, label, Icon }) => {
            const active = styleValue.textAlign === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={`${title || prefix} محاذاة ${label}`}
                data-testid={`${prefix}-align-${id}`}
                onClick={() => onChange({ textAlign: id })}
                className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? cls.activeBtn
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const ExamSlipsTextStylePanels: React.FC<ExamSlipsTextStylePanelsProps> = ({
  textStyles,
  layout,
  sampleEntry,
  fitReport,
  onChangeStudentNameStyle,
  onChangeClassSectionGroup,
  onChangeFieldLabelsStyle,
  onChangeSequenceStyle,
}) => {
  const fmt = (n: number | string) => formatNumeralString(String(n));
  const typo = computeExamSlipTypography(
    layout.valid ? layout.slipWidthMm : 97.5,
    layout.valid ? layout.slipHeightMm : 33
  );

  const nameStyle = textStyles.studentName;
  const metaZoneStyle = textStyles.classSection;
  const classValStyle = textStyles.className;
  const sectionValStyle = textStyles.sectionName;
  const fieldLabels = textStyles.fieldLabels;
  const seqStyles = textStyles.sequence;

  const autoMetaGapX = Math.round(Math.max(1.2, typo.gapMm * 1.1) * 100) / 100;
  const autoMetaPadTop = Math.round(Math.max(0.5, typo.paddingYmm * 0.45) * 100) / 100;

  const previewSlipWidthPx = (layout.valid ? layout.slipWidthMm : 97.5) * 3.7795;
  const sampleScale =
    previewSlipWidthPx > 0 ? Math.min(1.05, Math.max(0.55, 320 / previewSlipWidthPx)) : 1;

  const updateName = (patch: Partial<ExamSlipStudentNameStyle>) => {
    onChangeStudentNameStyle({ ...nameStyle, ...patch });
  };

  const updateMetaZone = (patch: Partial<ExamSlipClassSectionStyle>) => {
    onChangeClassSectionGroup({ classSection: { ...metaZoneStyle, ...patch } });
  };

  const updateClassVal = (patch: Partial<ExamSlipElementTextStyle>) => {
    onChangeClassSectionGroup({ className: { ...classValStyle, ...patch } });
  };

  const updateSectionVal = (patch: Partial<ExamSlipElementTextStyle>) => {
    onChangeClassSectionGroup({ sectionName: { ...sectionValStyle, ...patch } });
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

      {/* Panel 1: Student Name Formatting */}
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

        <ElementStyleFields
          prefix="name-style"
          styleValue={nameStyle}
          autoFontSizeMm={typo.nameFontMm}
          minSizeMm={1.8}
          maxSizeMm={12}
          accent="emerald"
          onChange={updateName}
        />

        {/* Vertical Alignment */}
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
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
                      ? ACCENT_CLASSES.emerald.activeBtn
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Position Nudges */}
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
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Panel 2: Independent Class Name & Section Name + Row Layout */}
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
            onClick={() =>
              onChangeClassSectionGroup({
                classSection: { ...DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE },
                className: { ...DEFAULT_EXAM_SLIP_CLASS_NAME_STYLE },
                sectionName: { ...DEFAULT_EXAM_SLIP_SECTION_NAME_STYLE },
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>الافتراضي</span>
          </button>
        </div>

        {/* Independent Class Name Card */}
        <div className="rounded-xl border border-sky-200/70 dark:border-sky-500/25 bg-sky-50/40 dark:bg-sky-500/5 p-3">
          <ElementStyleFields
            prefix="class-value-style"
            title="اسم الصف"
            styleValue={classValStyle}
            autoFontSizeMm={typo.metaFontMm}
            minSizeMm={1.6}
            maxSizeMm={10}
            accent="sky"
            onChange={updateClassVal}
          />
        </div>

        {/* Independent Section Name Card */}
        <div className="rounded-xl border border-sky-200/70 dark:border-sky-500/25 bg-sky-50/40 dark:bg-sky-500/5 p-3">
          <ElementStyleFields
            prefix="section-value-style"
            title="اسم الشعبة"
            styleValue={sectionValStyle}
            autoFontSizeMm={typo.metaFontMm}
            minSizeMm={1.6}
            maxSizeMm={10}
            accent="sky"
            onChange={updateSectionVal}
          />
        </div>

        {/* Row Position & Spacing */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/60 dark:bg-slate-800/30 p-3 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
            موقع ومسافات سطر الصف والشعبة
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                المحاذاة الأفقية
              </span>
              <div className="grid grid-cols-3 gap-1">
                {ALIGN_OPTIONS.map(({ id, label, Icon }) => {
                  const active = metaZoneStyle.textAlign === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={`محاذاة الصف والشعبة ${label}`}
                      data-testid={`meta-style-align-${id}`}
                      onClick={() => updateMetaZone({ textAlign: id })}
                      className={`h-8 rounded-lg border flex items-center justify-center transition-colors ${
                        active
                          ? ACCENT_CLASSES.sky.activeBtn
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                المحاذاة العمودية
              </span>
              <div className="grid grid-cols-3 gap-1">
                {VALIGN_OPTIONS.map(({ id, label, Icon }) => {
                  const active = metaZoneStyle.verticalAlign === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={`محاذاة الصف والشعبة عمودياً ${label}`}
                      data-testid={`meta-style-valign-${id}`}
                      onClick={() => updateMetaZone({ verticalAlign: id })}
                      className={`h-8 rounded-lg border flex items-center justify-center transition-colors ${
                        active
                          ? ACCENT_CLASSES.sky.activeBtn
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                موقع أفقي (مم)
              </span>
              <input
                type="number"
                min={-15}
                max={15}
                step={0.5}
                data-testid="meta-style-offset-x"
                value={metaZoneStyle.offsetXMm}
                onChange={(e) =>
                  updateMetaZone({ offsetXMm: parseMm(e.target.value, 0, -15, 15) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                موقع عمودي (مم)
              </span>
              <input
                type="number"
                min={-10}
                max={10}
                step={0.5}
                data-testid="meta-style-offset-y"
                value={metaZoneStyle.offsetYMm}
                onChange={(e) =>
                  updateMetaZone({ offsetYMm: parseMm(e.target.value, 0, -10, 10) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                أفقية بينهما
              </span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                data-testid="meta-style-gap-x"
                value={metaZoneStyle.itemGapXMm !== null ? metaZoneStyle.itemGapXMm : autoMetaGapX}
                onChange={(e) =>
                  updateMetaZone({ itemGapXMm: parseOptionalMm(e.target.value, 0, 15) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                عمودية (سطرين)
              </span>
              <input
                type="number"
                min={0}
                max={8}
                step={0.2}
                data-testid="meta-style-gap-y"
                value={metaZoneStyle.itemGapYMm}
                onChange={(e) =>
                  updateMetaZone({ itemGapYMm: parseMm(e.target.value, 0.4, 0, 8) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                مسافة علوية
              </span>
              <input
                type="number"
                min={0}
                max={8}
                step={0.5}
                data-testid="meta-style-padding-top"
                value={
                  metaZoneStyle.paddingTopMm !== null ? metaZoneStyle.paddingTopMm : autoMetaPadTop
                }
                onChange={(e) =>
                  updateMetaZone({ paddingTopMm: parseOptionalMm(e.target.value, 0, 8) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Panel 3: Static Field Labels (100% independent from student data!) */}
      <section
        aria-label="تنسيق عناوين الحقول"
        data-testid="panel-field-labels-style"
        className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200/70 dark:border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-300">
              <Tag className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تنسيق عناوين الحقول
            </h2>
          </div>

          <button
            type="button"
            data-testid="reset-field-labels-style"
            onClick={() =>
              onChangeFieldLabelsStyle({
                nameLabel: { ...DEFAULT_EXAM_SLIP_FIELD_LABELS_STYLE.nameLabel },
                classLabel: { ...DEFAULT_EXAM_SLIP_FIELD_LABELS_STYLE.classLabel },
                sectionLabel: { ...DEFAULT_EXAM_SLIP_FIELD_LABELS_STYLE.sectionLabel },
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>الافتراضي</span>
          </button>
        </div>

        <div className="rounded-xl border border-amber-200/70 dark:border-amber-500/25 bg-amber-50/40 dark:bg-amber-500/5 p-3">
          <ElementStyleFields
            prefix="label-name-style"
            title="عبارة «اسم الطالب»"
            styleValue={fieldLabels.nameLabel}
            autoFontSizeMm={typo.labelFontMm}
            minSizeMm={1.4}
            maxSizeMm={8}
            accent="amber"
            onChange={(patch) =>
              onChangeFieldLabelsStyle({
                ...fieldLabels,
                nameLabel: { ...fieldLabels.nameLabel, ...patch },
              })
            }
          />
        </div>

        <div className="rounded-xl border border-amber-200/70 dark:border-amber-500/25 bg-amber-50/40 dark:bg-amber-500/5 p-3">
          <ElementStyleFields
            prefix="label-class-style"
            title="عبارة «الصف»"
            styleValue={fieldLabels.classLabel}
            autoFontSizeMm={typo.labelFontMm}
            minSizeMm={1.4}
            maxSizeMm={8}
            accent="amber"
            onChange={(patch) =>
              onChangeFieldLabelsStyle({
                ...fieldLabels,
                classLabel: { ...fieldLabels.classLabel, ...patch },
              })
            }
          />
        </div>

        <div className="rounded-xl border border-amber-200/70 dark:border-amber-500/25 bg-amber-50/40 dark:bg-amber-500/5 p-3">
          <ElementStyleFields
            prefix="label-section-style"
            title="عبارة «الشعبة»"
            styleValue={fieldLabels.sectionLabel}
            autoFontSizeMm={typo.labelFontMm}
            minSizeMm={1.4}
            maxSizeMm={8}
            accent="amber"
            onChange={(patch) =>
              onChangeFieldLabelsStyle({
                ...fieldLabels,
                sectionLabel: { ...fieldLabels.sectionLabel, ...patch },
              })
            }
          />
        </div>
      </section>

      {/* Panel 4: Sequence Formatting (Label vs Number strictly independent) */}
      <section
        aria-label="تنسيق التسلسل"
        data-testid="panel-sequence-style"
        className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-violet-50 dark:bg-violet-500/15 border border-violet-200/70 dark:border-violet-500/30 flex items-center justify-center text-violet-700 dark:text-violet-300">
              <Hash className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              تنسيق التسلسل
            </h2>
          </div>

          <button
            type="button"
            data-testid="reset-sequence-style"
            onClick={() =>
              onChangeSequenceStyle({
                label: { ...DEFAULT_EXAM_SLIP_SEQUENCE_LABEL_STYLE },
                number: { ...DEFAULT_EXAM_SLIP_SEQUENCE_NUMBER_STYLE },
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>الافتراضي</span>
          </button>
        </div>

        {/* Sequence Label */}
        <div className="rounded-xl border border-violet-200/70 dark:border-violet-500/25 bg-violet-50/40 dark:bg-violet-500/5 p-3">
          <ElementStyleFields
            prefix="seq-label-style"
            title="عنوان «التسلسل»"
            styleValue={seqStyles.label}
            autoFontSizeMm={typo.labelFontMm}
            minSizeMm={1.4}
            maxSizeMm={8}
            accent="violet"
            onChange={(patch) =>
              onChangeSequenceStyle({
                ...seqStyles,
                label: { ...seqStyles.label, ...patch },
              })
            }
          />
        </div>

        {/* Sequence Number + Position inside Sequence Space */}
        <div className="rounded-xl border border-violet-200/70 dark:border-violet-500/25 bg-violet-50/40 dark:bg-violet-500/5 p-3 space-y-2.5">
          <ElementStyleFields
            prefix="seq-number-style"
            title="الرقم التسلسلي"
            styleValue={seqStyles.number}
            autoFontSizeMm={typo.seqFontMm}
            minSizeMm={2.0}
            maxSizeMm={14}
            accent="violet"
            onChange={(patch) =>
              onChangeSequenceStyle({
                ...seqStyles,
                number: { ...seqStyles.number, ...patch },
              })
            }
          />

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              الموقع العمودي داخل خانة التسلسل
            </span>
            <div className="grid grid-cols-3 gap-1">
              {VALIGN_OPTIONS.map(({ id, label, Icon }) => {
                const active = seqStyles.number.verticalAlign === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`موقع الرقم التسلسلي عمودياً ${label}`}
                    data-testid={`seq-number-valign-${id}`}
                    onClick={() =>
                      onChangeSequenceStyle({
                        ...seqStyles,
                        number: { ...seqStyles.number, verticalAlign: id },
                      })
                    }
                    className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? ACCENT_CLASSES.violet.activeBtn
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                إزاحة أفقية (مم)
              </span>
              <input
                type="number"
                min={-10}
                max={10}
                step={0.5}
                data-testid="seq-number-offset-x"
                value={seqStyles.number.offsetXMm}
                onChange={(e) =>
                  onChangeSequenceStyle({
                    ...seqStyles,
                    number: {
                      ...seqStyles.number,
                      offsetXMm: parseMm(e.target.value, 0, -10, 10),
                    },
                  })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                إزاحة عمودية (مم)
              </span>
              <input
                type="number"
                min={-10}
                max={10}
                step={0.5}
                data-testid="seq-number-offset-y"
                value={seqStyles.number.offsetYMm}
                onChange={(e) =>
                  onChangeSequenceStyle({
                    ...seqStyles,
                    number: {
                      ...seqStyles.number,
                      offsetYMm: parseMm(e.target.value, 0, -10, 10),
                    },
                  })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-500/30"
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
