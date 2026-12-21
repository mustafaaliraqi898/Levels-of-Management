import React, { useState } from 'react';
import {
  AppSettings,
  PaperSize,
  StudentCardDynamicField,
  StudentCardElement,
  TeacherGradeRecordColumnKey,
  TeacherGradeRecordTemplateConfig,
} from '../../types';
import { buildElementFontFamilyCss } from '../../services/fontService';
import { db } from '../../services/storage';
import {
  formatDisplayNumber,
  formatDisplayScore,
  formatNumeralString,
  getActiveNumeralStyle,
  NumeralStyle,
} from '../../utils/numberFormat';
import {
  DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR,
  DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR,
  normalizeTeacherGradeRecordDesignMargins,
  normalizeTeacherGradeRecordTemplate,
  ResolvedTeacherGradeRecordTableMetrics,
  resolveTeacherGradeRecordTableMetrics,
  resolveTeacherGradeRecordZoneHeights,
  TeacherGradeRecordEffectiveRow,
  TeacherGradeRecordPageSlice,
  TeacherGradeRecordRowData,
} from '../../utils/teacherGradeRecordUtils';
import { buildGradientCss, ResizeHandleDirection } from '../Reports/StudentCardCanvas';
import { School } from 'lucide-react';

export interface TeacherGradeRecordDynamicContext {
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  subjectName?: string;
  studentCount?: number;
  maxScore?: number;
  pageNumber?: number;
  totalPages?: number;
  settings: AppSettings;
}

export const TEACHER_RECORD_DYNAMIC_FIELD_METADATA: Array<{
  field: StudentCardDynamicField;
  label: string;
  defaultPrefix: string;
  defaultZone: 'header' | 'footer';
  defaultWidth: number;
  defaultHeight: number;
  defaultFontSize: number;
}> = [
  {
    field: 'subjectName',
    label: 'اسم المادة',
    defaultPrefix: 'المادة: ',
    defaultZone: 'header',
    defaultWidth: 34,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'className',
    label: 'الصف',
    defaultPrefix: 'الصف: ',
    defaultZone: 'header',
    defaultWidth: 28,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'sectionName',
    label: 'الشعبة',
    defaultPrefix: 'الشعبة: ',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'classAndSection',
    label: 'الصف والشعبة',
    defaultPrefix: 'الصف: ',
    defaultZone: 'header',
    defaultWidth: 38,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'academicYear',
    label: 'العام الدراسي',
    defaultPrefix: 'العام الدراسي: ',
    defaultZone: 'header',
    defaultWidth: 34,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'studentCount',
    label: 'عدد الطلبة',
    defaultPrefix: 'عدد الطلبة: ',
    defaultZone: 'header',
    defaultWidth: 24,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'maxScore',
    label: 'الدرجة العظمى',
    defaultPrefix: 'الدرجة العظمى: ',
    defaultZone: 'header',
    defaultWidth: 26,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'schoolName',
    label: 'اسم المدرسة',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 36,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'directorName',
    label: 'مدير المدرسة',
    defaultPrefix: '',
    defaultZone: 'footer',
    defaultWidth: 32,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'examCommitteeHead',
    label: 'رئيس اللجنة الامتحانية',
    defaultPrefix: '',
    defaultZone: 'footer',
    defaultWidth: 34,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
];

export function resolveTeacherRecordDynamicValue(
  field: StudentCardDynamicField | undefined,
  ctx: TeacherGradeRecordDynamicContext
): string {
  const {
    academicYearName,
    className,
    sectionName,
    subjectName,
    studentCount,
    maxScore,
    settings,
  } = ctx;
  const storeSettings = db.getState()?.settings;
  const resolvedSchoolName =
    settings?.schoolName?.trim() ||
    storeSettings?.schoolName?.trim() ||
    '';
  const resolvedDirectorName =
    settings?.directorName?.trim() ||
    storeSettings?.directorName?.trim() ||
    '';
  const resolvedCommitteeHead =
    settings?.examCommitteeHead?.trim() ||
    storeSettings?.examCommitteeHead?.trim() ||
    '';

  const numeralStyle: NumeralStyle = settings?.numeralStyle ?? getActiveNumeralStyle();

  switch (field) {
    case 'subjectName':
      return formatNumeralString(subjectName?.trim() || '—', numeralStyle);
    case 'className':
      return formatNumeralString(className?.trim() || '—', numeralStyle);
    case 'sectionName':
      return formatNumeralString(sectionName?.trim() || '—', numeralStyle);
    case 'classAndSection': {
      const parts = [
        className?.trim(),
        sectionName?.trim() ? `شعبة ${sectionName.trim()}` : '',
      ].filter(Boolean);
      return formatNumeralString(parts.join(' • ') || '—', numeralStyle);
    }
    case 'academicYear':
      return formatNumeralString(academicYearName?.trim() || '—', numeralStyle);
    case 'studentCount':
      return studentCount !== undefined
        ? formatDisplayNumber(studentCount, numeralStyle)
        : '—';
    case 'maxScore':
      return maxScore !== undefined
        ? formatDisplayNumber(maxScore, numeralStyle)
        : '—';
    case 'schoolName':
      return formatNumeralString(resolvedSchoolName || '—', numeralStyle);
    case 'directorName':
      return resolvedDirectorName || '........................';
    case 'examCommitteeHead':
      return resolvedCommitteeHead || '........................';
    default:
      return '';
  }
}

const TEACHER_TOKEN_ALIAS_MAP: Record<
  string,
  StudentCardDynamicField | 'pageNumber' | 'totalPages'
> = {
  subjectname: 'subjectName',
  subject_name: 'subjectName',
  classname: 'className',
  class_name: 'className',
  sectionname: 'sectionName',
  section_name: 'sectionName',
  classandsection: 'classAndSection',
  class_and_section: 'classAndSection',
  academicyear: 'academicYear',
  academic_year: 'academicYear',
  studentcount: 'studentCount',
  student_count: 'studentCount',
  maxscore: 'maxScore',
  max_score: 'maxScore',
  schoolname: 'schoolName',
  school_name: 'schoolName',
  directorname: 'directorName',
  director_name: 'directorName',
  examcommitteehead: 'examCommitteeHead',
  exam_committee_head: 'examCommitteeHead',
  pagenumber: 'pageNumber',
  page_number: 'pageNumber',
  totalpages: 'totalPages',
  total_pages: 'totalPages',
};

export function resolveTeacherRecordTextWithTokens(
  templateText: string,
  ctx: TeacherGradeRecordDynamicContext
): string {
  if (!templateText) return '';
  const numeralStyle: NumeralStyle = ctx.settings?.numeralStyle ?? getActiveNumeralStyle();
  return templateText.replace(/\{\{([^}]+)\}\}/g, (fullMatch, rawToken) => {
    const cleaned = String(rawToken)
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\s]/g, '')
      .toLowerCase();
    const mapped = TEACHER_TOKEN_ALIAS_MAP[cleaned];
    if (mapped === 'pageNumber') {
      return formatDisplayNumber(ctx.pageNumber ?? 1, numeralStyle);
    }
    if (mapped === 'totalPages') {
      return formatDisplayNumber(ctx.totalPages ?? 1, numeralStyle);
    }
    if (mapped) {
      return resolveTeacherRecordDynamicValue(mapped, ctx);
    }
    return fullMatch;
  });
}

function resolveNumericFontWeight(weight?: StudentCardElement['fontWeight']): number {
  if (!weight) return 500;
  if (weight === 'normal') return 400;
  if (weight === 'bold') return 700;
  if (weight === 'black') return 900;
  const num = Number(weight);
  return Number.isFinite(num) ? num : 500;
}

function resolveValidFontPt(val: number | null | undefined, min = 5, max = 16): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

const RESIZE_HANDLES: Array<{
  dir: ResizeHandleDirection;
  style: React.CSSProperties;
  cursor: string;
}> = [
  { dir: 'nw', style: { top: -4, left: -4 }, cursor: 'nwse-resize' },
  { dir: 'n', style: { top: -4, left: '50%', marginLeft: -4 }, cursor: 'ns-resize' },
  { dir: 'ne', style: { top: -4, right: -4 }, cursor: 'nesw-resize' },
  { dir: 'e', style: { top: '50%', right: -4, marginTop: -4 }, cursor: 'ew-resize' },
  { dir: 'se', style: { bottom: -4, right: -4 }, cursor: 'nwse-resize' },
  { dir: 's', style: { bottom: -4, left: '50%', marginLeft: -4 }, cursor: 'ns-resize' },
  { dir: 'sw', style: { bottom: -4, left: -4 }, cursor: 'nesw-resize' },
  { dir: 'w', style: { top: '50%', left: -4, marginTop: -4 }, cursor: 'ew-resize' },
];

interface TeacherGradeRecordCanvasProps {
  config: TeacherGradeRecordTemplateConfig;
  pageSlice: TeacherGradeRecordPageSlice<TeacherGradeRecordRowData>;
  tableMetrics?: ResolvedTeacherGradeRecordTableMetrics;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  subjectName?: string;
  totalStudentCount?: number;
  maxScore?: number;
  settings: AppSettings;
  paperSize?: PaperSize;
  orientation?: 'portrait' | 'landscape';
  gradesLoaded?: boolean;
  isEditor?: boolean;
  selectedElementId?: string | null;
  showMiddleGuide?: boolean;
  showCenterSnapX?: boolean;
  canvasRef?: React.Ref<HTMLDivElement>;
  onCanvasBackgroundClick?: () => void;
  onElementMouseDown?: (e: React.MouseEvent, elementId: string) => void;
  onResizeMouseDown?: (
    e: React.MouseEvent,
    elementId: string,
    handle: ResizeHandleDirection
  ) => void;
  onZoneDividerMouseDown?: (e: React.MouseEvent, zone: 'header' | 'footer') => void;
  onInlineTextChange?: (elementId: string, text: string) => void;
}

export const TeacherGradeRecordCanvas: React.FC<TeacherGradeRecordCanvasProps> = ({
  config,
  pageSlice,
  tableMetrics: providedMetrics,
  academicYearName,
  className,
  sectionName,
  subjectName,
  totalStudentCount,
  maxScore = 100,
  settings,
  paperSize = 'A4',
  orientation = 'portrait',
  gradesLoaded = true,
  isEditor = false,
  selectedElementId = null,
  showMiddleGuide = true,
  showCenterSnapX = false,
  canvasRef,
  onCanvasBackgroundClick,
  onElementMouseDown,
  onResizeMouseDown,
  onZoneDividerMouseDown,
  onInlineTextChange,
}) => {
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const normalized = normalizeTeacherGradeRecordTemplate(config);

  const visibleElements = (normalized.elements || [])
    .filter((el) => el.visible !== false)
    .slice()
    .sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));

  const {
    headerHeightPercent,
    footerHeightPercent,
    middleHeightPercent,
    footerTopPercent,
  } = resolveTeacherGradeRecordZoneHeights(normalized);

  const dynamicCtx: TeacherGradeRecordDynamicContext = {
    academicYearName,
    className,
    sectionName,
    subjectName,
    studentCount: totalStudentCount,
    maxScore,
    pageNumber: pageSlice.pageIndex + 1,
    totalPages: pageSlice.totalPages,
    settings,
  };

  const designMargins = normalizeTeacherGradeRecordDesignMargins(normalized.designMarginsMm);
  const tableMetrics =
    providedMetrics ??
    resolveTeacherGradeRecordTableMetrics(normalized, paperSize, orientation);

  const numeralStyle: NumeralStyle = settings?.numeralStyle ?? getActiveNumeralStyle();
  const headerBgColor =
    normalized.tableHeaderBgColor || DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR;
  const headerTextColor =
    normalized.tableHeaderTextColor || DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR;
  const tc = normalized.tableConfig!;
  const headerTextWrap = tc.headerTextWrap !== false;
  const tableFontCss = buildElementFontFamilyCss(tc.tableFontFamily || undefined);

  const baseTableFontPt = resolveValidFontPt(tc.tableBaseFontSizePt, 5.5, 16);
  const headerFontSizePt =
    resolveValidFontPt(tc.headerFontSizePt, 5.5, 16) ?? baseTableFontPt ?? 8.5;
  const horizontalHeaderFontSizePt = Math.min(16, headerFontSizePt);

  const verticalCols = tableMetrics.visibleColumns.filter((c) => c.isVerticalHeader);
  const minVerticalColWidthMm =
    verticalCols.length > 0
      ? Math.min(...verticalCols.map((c) => tableMetrics.effectiveColumnWidthsMm[c.key] || 15))
      : 15;
  const effectiveVerticalHeaderFontPt =
    minVerticalColWidthMm < 8
      ? Math.min(
          headerFontSizePt,
          Math.max(5.5, Math.round(minVerticalColWidthMm * 1.1 * 10) / 10)
        )
      : headerFontSizePt;

  const verticalHeaderSpanStyle: React.CSSProperties = {
    writingMode: 'vertical-rl',
    textAlign: 'center',
    lineHeight: 1.2,
    display: 'inline-block',
    whiteSpace: headerTextWrap ? 'normal' : 'nowrap',
    overflowWrap: headerTextWrap ? 'anywhere' : 'normal',
    wordBreak: headerTextWrap ? 'break-word' : 'normal',
    maxHeight: `${Math.max(6, tableMetrics.effectiveHeaderMm - 1.5)}mm`,
    maxWidth: '100%',
    overflow: 'hidden',
  };

  const verticalHeaderWrapperStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  };

  const horizontalHeaderStyle: React.CSSProperties = {
    whiteSpace: headerTextWrap ? 'normal' : 'nowrap',
    overflowWrap: headerTextWrap ? 'anywhere' : 'normal',
    wordBreak: headerTextWrap ? 'break-word' : 'normal',
    lineHeight: 1.2,
    overflow: 'hidden',
  };

  const tableAlignMarginRight = tableMetrics.tableHorizontalAlign === 'right' ? 0 : 'auto';
  const tableAlignMarginLeft = tableMetrics.tableHorizontalAlign === 'left' ? 0 : 'auto';

  const renderCellValue = (
    row: TeacherGradeRecordRowData | TeacherGradeRecordEffectiveRow,
    key: TeacherGradeRecordColumnKey
  ): React.ReactNode => {
    const ext = row as TeacherGradeRecordEffectiveRow;
    if (key === 'index') {
      if (ext._customIndex !== undefined && ext._customIndex.trim().length > 0) {
        return formatNumeralString(ext._customIndex, numeralStyle);
      }
      return formatDisplayNumber(row.index, numeralStyle);
    }
    if (key === 'studentName') {
      return ext._displayName !== undefined ? ext._displayName : row.student.name;
    }
    if (key === 'notes') {
      return '';
    }
    if (ext._isCustomRow) {
      return formatNumeralString(ext._customCells?.[key] ?? '', numeralStyle);
    }
    if (ext._customCells && ext._customCells[key] !== undefined && ext._customCells[key] !== '') {
      return formatNumeralString(ext._customCells[key]!, numeralStyle);
    }
    if (!gradesLoaded) {
      return '';
    }
    switch (key) {
      case 'term1':
        return formatDisplayScore(row.term1Score, numeralStyle, '');
      case 'midterm':
        return formatDisplayScore(row.midtermScore, numeralStyle, '');
      case 'term2':
        return formatDisplayScore(row.term2Score, numeralStyle, '');
      case 'yearly':
        return formatDisplayScore(row.termYearlyScore, numeralStyle, '');
      case 'finalExam':
        return row.isGeneralExempt
          ? 'إعفاء عام'
          : row.isIndividualExempt
          ? 'معفى'
          : formatDisplayScore(row.finalExamScore, numeralStyle, '');
      case 'final':
        if (row.isGeneralExempt) return 'إعفاء عام';
        if (row.isIndividualExempt) return 'معفى';
        if (
          row.isDecisionGranted &&
          row.rawFinalScore !== null &&
          row.rawFinalScore !== undefined &&
          row.finalScore !== null
        ) {
          return (
            <span className="inline-flex items-baseline justify-center gap-0.5">
              <span>{formatDisplayNumber(row.finalScore, numeralStyle)}</span>
              <span style={{ fontSize: '0.72em', color: '#B91C1C', fontWeight: 700 }}>
                ({formatDisplayNumber(row.rawFinalScore, numeralStyle)})
              </span>
            </span>
          );
        }
        return formatDisplayScore(row.finalScore, numeralStyle, '');
      case 'makeup':
        return formatDisplayScore(row.secondRoundScore ?? null, numeralStyle, '');
      case 'finalAfterMakeup':
        return formatDisplayScore(row.secondRoundFinalScore ?? null, numeralStyle, '');
      default:
        return '';
    }
  };

  return (
    <div
      className="student-grade-card-sheet bg-white w-full flex-1 flex flex-col"
      dir="rtl"
      style={{
        backgroundColor: '#FFFFFF',
        border: 'none',
        borderRadius: 0,
        boxSizing: 'border-box',
        boxShadow: 'none',
        margin: 0,
        padding: 0,
        width: '100%',
        minHeight: 0,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 0%',
      }}
      data-paper-size={paperSize}
      data-orientation={orientation}
      data-margin-top-mm={designMargins.top}
      data-margin-right-mm={designMargins.right}
      data-margin-bottom-mm={designMargins.bottom}
      data-margin-left-mm={designMargins.left}
    >
      <div
        ref={canvasRef}
        onMouseDown={(e) => {
          if (!isEditor) return;
          if (e.target === e.currentTarget) {
            setEditingTextId(null);
            onCanvasBackgroundClick?.();
          }
        }}
        style={{
          position: 'relative',
          width: '100%',
          flex: '1 1 0%',
          minHeight: 0,
          direction: 'ltr',
          overflow: isEditor ? 'visible' : 'hidden',
          userSelect: isEditor ? 'none' : 'text',
        }}
      >
        {/* Editor-only Zone Guides & Draggable Dividers */}
        {isEditor && showMiddleGuide && (
          <>
            <div
              className="no-print pointer-events-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 0,
                height: `${headerHeightPercent}%`,
                backgroundColor: 'rgba(49, 86, 201, 0.025)',
                zIndex: 0,
              }}
            >
              <div
                dir="rtl"
                style={{
                  position: 'absolute',
                  top: '4px',
                  right: '6px',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(49, 86, 201, 0.1)',
                  color: '#3156C9',
                  fontSize: '9px',
                  fontWeight: 700,
                }}
              >
                الجزء العلوي ({headerHeightPercent}%)
              </div>
            </div>

            <div
              className="no-print pointer-events-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${headerHeightPercent}%`,
                height: `${middleHeightPercent}%`,
                zIndex: 0,
              }}
            />

            <div
              className="no-print pointer-events-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${footerTopPercent}%`,
                height: `${footerHeightPercent}%`,
                backgroundColor: 'rgba(16, 185, 129, 0.025)',
                zIndex: 0,
              }}
            >
              <div
                dir="rtl"
                style={{
                  position: 'absolute',
                  bottom: '4px',
                  right: '6px',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(5, 150, 105, 0.1)',
                  color: '#059669',
                  fontSize: '9px',
                  fontWeight: 700,
                }}
              >
                الجزء السفلي ({footerHeightPercent}%)
              </div>
            </div>

            <div
              className="no-print"
              onMouseDown={(e) => {
                e.stopPropagation();
                onZoneDividerMouseDown?.(e, 'header');
              }}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${headerHeightPercent}%`,
                height: '12px',
                marginTop: '-6px',
                cursor: 'ns-resize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 985,
              }}
              title="اسحب للأعلى أو للأسفل لتغيير ارتفاع الجزء العلوي"
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  height: 0,
                  borderTop: '1.5px dashed #3156C9',
                }}
              />
              <div
                dir="rtl"
                style={{
                  position: 'relative',
                  padding: '1px 8px',
                  borderRadius: '999px',
                  backgroundColor: '#3156C9',
                  color: '#FFFFFF',
                  fontSize: '9px',
                  fontWeight: 800,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.18)',
                  userSelect: 'none',
                }}
              >
                ↕ حد العلوي ({headerHeightPercent}%)
              </div>
            </div>

            <div
              className="no-print"
              onMouseDown={(e) => {
                e.stopPropagation();
                onZoneDividerMouseDown?.(e, 'footer');
              }}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${footerTopPercent}%`,
                height: '12px',
                marginTop: '-6px',
                cursor: 'ns-resize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 985,
              }}
              title="اسحب للأعلى أو للأسفل لتغيير ارتفاع الجزء السفلي"
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  height: 0,
                  borderTop: '1.5px dashed #059669',
                }}
              />
              <div
                dir="rtl"
                style={{
                  position: 'relative',
                  padding: '1px 8px',
                  borderRadius: '999px',
                  backgroundColor: '#059669',
                  color: '#FFFFFF',
                  fontSize: '9px',
                  fontWeight: 800,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.18)',
                  userSelect: 'none',
                }}
              >
                ↕ حد السفلي ({footerHeightPercent}%)
              </div>
            </div>
          </>
        )}

        {/* Fixed Middle Zone - Teacher Grade Record Student Rows Table */}
        <div
          dir="rtl"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: `${headerHeightPercent}%`,
            height: `${middleHeightPercent}%`,
            direction: 'rtl',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-start',
            backgroundColor: 'transparent',
            zIndex: 1,
            padding: '0 2px',
            overflow: 'hidden',
            pointerEvents: isEditor ? 'none' : 'auto',
          }}
        >
          <div
            className="teacher-grade-record-table-frame"
            dir="rtl"
            style={{
              width: `${tableMetrics.tableWidthPercent}%`,
              maxWidth: '100%',
              height: pageSlice.fillsFullMiddleZone
                ? '100%'
                : `${pageSlice.totalTableHeightMm}mm`,
              marginRight: tableAlignMarginRight,
              marginLeft: tableAlignMarginLeft,
              display: 'flex',
              flexDirection: 'column',
              boxSizing: 'border-box',
              minWidth: 0,
            }}
          >
            <table
              dir="rtl"
              style={{
                width: '100%',
                height: '100%',
                direction: 'rtl',
                borderCollapse: 'collapse',
                border: '1.5px solid #0F172A',
                tableLayout: 'fixed',
                backgroundColor: '#FFFFFF',
                fontFamily: tableFontCss,
              }}
            >
              <colgroup>
                {tableMetrics.visibleColumns.map((col) => {
                  const colWidthPct =
                    tableMetrics.columnWidthsPercent[col.key] ||
                    100 / Math.max(1, tableMetrics.visibleColumns.length);
                  return (
                    <col
                      key={`col_${col.key}`}
                      data-column-key={col.key}
                      style={{ width: `${colWidthPct}%` }}
                    />
                  );
                })}
              </colgroup>
              <thead>
                <tr
                  style={{
                    backgroundColor: headerBgColor,
                    color: headerTextColor,
                    height: pageSlice.fillsFullMiddleZone
                      ? `${pageSlice.headerHeightPercentOfTable}%`
                      : `${tableMetrics.effectiveHeaderMm}mm`,
                  }}
                >
                  {tableMetrics.visibleColumns.map((col) => {
                    const isVert = col.isVerticalHeader === true;
                    const colWidthPct =
                      tableMetrics.columnWidthsPercent[col.key] ||
                      100 / tableMetrics.visibleColumns.length;
                    const colAlign = col.align || 'center';
                    const cellBg = col.bgColor || headerBgColor;
                    const cellText = col.textColor || headerTextColor;

                    return (
                      <th
                        key={col.key}
                        data-column-key={col.key}
                        style={{
                          border: '1px solid #0F172A',
                          padding: isVert ? '2px 1px' : '2px 4px',
                          textAlign: colAlign,
                          verticalAlign: 'middle',
                          fontWeight: col.key === 'studentName' ? 800 : 700,
                          fontSize: `${isVert ? effectiveVerticalHeaderFontPt : horizontalHeaderFontSizePt}pt`,
                          backgroundColor: cellBg,
                          color: cellText,
                          width: `${colWidthPct}%`,
                          ...(isVert ? {} : horizontalHeaderStyle),
                        }}
                      >
                        {isVert ? (
                          <div style={verticalHeaderWrapperStyle}>
                            <span
                              className={
                                (col.verticalHeaderDirection || tc.verticalHeaderDirection) === 'opposite'
                                  ? 'student-card-vertical-header-opposite'
                                  : 'student-card-vertical-header-normal'
                              }
                              style={{
                                ...verticalHeaderSpanStyle,
                                transform:
                                  (col.verticalHeaderDirection || tc.verticalHeaderDirection) ===
                                  'opposite'
                                    ? 'rotate(180deg)'
                                    : undefined,
                              }}
                            >
                              {col.label}
                            </span>
                          </div>
                        ) : (
                          col.label
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {pageSlice.rows.length === 0 ? (
                  <tr
                    style={{
                      height: pageSlice.fillsFullMiddleZone
                        ? `${pageSlice.rowHeightsPercentOfTable[0] ?? 100}%`
                        : `${pageSlice.rowHeightsMm[0] ?? 14}mm`,
                    }}
                  >
                    <td
                      colSpan={tableMetrics.visibleColumns.length}
                      style={{
                        border: '1px solid #0F172A',
                        padding: '8px',
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        fontWeight: 700,
                        fontSize: '8.5pt',
                        color: '#64748B',
                      }}
                    >
                      لا يوجد طلاب مسجلون في هذا الصف والشعبة للعام الدراسي المحدد
                    </td>
                  </tr>
                ) : (
                  pageSlice.rows.map((row, idx) => {
                    const rowMm = pageSlice.rowHeightsMm[idx] ?? 6.5;
                    const defaultBodyPt = rowMm < 5 ? 6.8 : rowMm < 6 ? 7.5 : 8.5;
                    const maxRowSafePt = Math.max(
                      5.5,
                      Math.min(16, Math.round(rowMm * 2.0 * 10) / 10)
                    );

                    const desiredIndexPt =
                      resolveValidFontPt(tc.indexFontSizePt, 5.5, 16) ??
                      baseTableFontPt ??
                      defaultBodyPt;
                    const desiredNamePt =
                      resolveValidFontPt(tc.studentNameFontSizePt, 5.5, 16) ??
                      baseTableFontPt ??
                      defaultBodyPt;
                    const desiredGradePt =
                      resolveValidFontPt(tc.gradeFontSizePt, 5.5, 16) ??
                      baseTableFontPt ??
                      defaultBodyPt;

                    const effectiveIndexPt = Math.min(desiredIndexPt, maxRowSafePt);
                    const effectiveNamePt = Math.min(desiredNamePt, maxRowSafePt);
                    const effectiveGradePt = Math.min(desiredGradePt, maxRowSafePt);

                    const rowHeightStyle = pageSlice.fillsFullMiddleZone
                      ? `${pageSlice.rowHeightsPercentOfTable[idx]}%`
                      : `${rowMm}mm`;

                    const cellBoxMaxMm = Math.max(3, Math.round((rowMm - 0.35) * 10) / 10);

                    const extRow = row as TeacherGradeRecordEffectiveRow;
                    const rowKey = extRow._rowId || row.student.id;

                    return (
                      <tr key={rowKey} style={{ height: rowHeightStyle }}>
                        {tableMetrics.visibleColumns.map((col) => {
                          const isIdx = col.key === 'index';
                          const isName = col.key === 'studentName';
                          const cellFont = isIdx
                            ? effectiveIndexPt
                            : isName
                            ? effectiveNamePt
                            : effectiveGradePt;
                          const nameText = isName
                            ? String(extRow._displayName !== undefined ? extRow._displayName : row.student.name)
                            : '';
                          const nameColumnWidthMm = tableMetrics.effectiveColumnWidthsMm.studentName || 30;
                          const autoFitName = isName && tc.autoFitStudentName !== false;
                          const fittedNameFontPt = autoFitName && nameText.length > 0
                            ? Math.max(
                                5.5,
                                Math.min(
                                  cellFont,
                                  ((Math.max(8, nameColumnWidthMm - 2.5) * 2.83465 * 0.9) /
                                    (nameText.length * 0.56))
                                )
                              )
                            : cellFont;
                          const cellAlign = col.align || (isName ? 'right' : 'center');

                          let cellBg = extRow._bgColor || col.bgColor || '#FFFFFF';
                          let cellTextCol = extRow._textColor || col.textColor || '#0F172A';

                          if (!extRow._bgColor && !col.bgColor && (col.key === 'yearly' || col.key === 'final')) {
                            cellBg = '#F8FAFC';
                          }
                          if (tc.showStatusTones && !extRow._isCustomRow && !isIdx && !isName && gradesLoaded) {
                            const numericVal =
                              col.key === 'term1'
                                ? row.term1Score
                                : col.key === 'midterm'
                                ? row.midtermScore
                                : col.key === 'term2'
                                ? row.term2Score
                                : col.key === 'yearly'
                                ? row.termYearlyScore
                                : col.key === 'finalExam'
                                ? row.finalExamScore
                                : col.key === 'makeup'
                                ? row.secondRoundScore
                                : col.key === 'finalAfterMakeup'
                                ? row.secondRoundFinalScore
                                : col.key === 'notes'
                                ? null
                                : row.finalScore;
                            if (row.isGeneralExempt) {
                              cellBg = '#ECFDF5';
                              cellTextCol = '#047857';
                            } else if (row.isIndividualExempt && (col.key === 'finalExam' || col.key === 'final')) {
                              cellBg = '#EFF6FF';
                              cellTextCol = '#1D4ED8';
                            } else if (
                              numericVal !== null &&
                              numericVal !== undefined &&
                              numericVal < (settings.passScoreDefault || 50)
                            ) {
                              cellBg = '#FEF2F2';
                              cellTextCol = '#B91C1C';
                            }
                          }

                          return (
                            <td
                              key={col.key}
                              data-column-key={col.key}
                              style={{
                                border: '1px solid #0F172A',
                                padding: isName ? '0 4px' : '0 2px',
                                textAlign: cellAlign,
                                verticalAlign: 'middle',
                                fontWeight: isName || col.key === 'final' ? 800 : 600,
                                fontFamily: tableFontCss,
                                fontVariantNumeric: isName ? undefined : 'tabular-nums',
                                fontSize: `${isName ? fittedNameFontPt : cellFont}pt`,
                                color: cellTextCol,
                                backgroundColor: cellBg,
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: '100%',
                                  maxHeight: `${cellBoxMaxMm}mm`,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent:
                                    cellAlign === 'right'
                                      ? 'flex-start'
                                      : cellAlign === 'left'
                                      ? 'flex-end'
                                      : 'center',
                                  overflow: 'hidden',
                                  whiteSpace: isName ? 'nowrap' : 'normal',
                                  overflowWrap: isName ? 'normal' : 'anywhere',
                                  wordBreak: isName ? 'normal' : 'break-word',
                                  textOverflow: isName ? 'ellipsis' : undefined,
                                  lineHeight: 1.15,
                                }}
                              >
                                {renderCellValue(row, col.key)}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Center alignment snap guide */}
        {isEditor && showCenterSnapX && (
          <div
            className="no-print pointer-events-none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '50%',
              width: '1px',
              borderLeft: '1px dashed #2785F5',
              zIndex: 999,
            }}
          />
        )}

        {/* Free-form Header & Footer Elements */}
        {visibleElements.map((el) => {
          const isSelected = isEditor && selectedElementId === el.id;
          const isEditingThisText = isEditor && editingTextId === el.id && el.type === 'text';

          let innerNode: React.ReactNode = null;

          if (el.type === 'text' || el.type === 'dynamic') {
            const resolvedStaticOrDynamic =
              el.type === 'text'
                ? resolveTeacherRecordTextWithTokens(el.text || '', dynamicCtx)
                : `${el.prefixLabel ?? ''}${resolveTeacherRecordDynamicValue(
                    el.dynamicField,
                    dynamicCtx
                  )}${el.suffixLabel ?? ''}`;
            const rawContent = formatNumeralString(
              resolvedStaticOrDynamic,
              settings?.numeralStyle
            );

            const textStyle: React.CSSProperties = {
              width: '100%',
              height: '100%',
              direction: el.direction || 'rtl',
              textAlign: el.textAlign || 'right',
              fontFamily: buildElementFontFamilyCss(el.fontFamily),
              fontSize: `${el.fontSize ?? 10}pt`,
              fontWeight: resolveNumericFontWeight(el.fontWeight),
              color: el.fontColor || '#000000',
              lineHeight: el.lineHeight ?? 1.4,
              letterSpacing:
                el.letterSpacing && el.letterSpacing > 0
                  ? `${el.letterSpacing}px`
                  : undefined,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'break-word',
              display: 'flex',
              flexDirection: 'column',
              justifyContent:
                el.verticalAlign === 'top'
                  ? 'flex-start'
                  : el.verticalAlign === 'bottom'
                  ? 'flex-end'
                  : 'center',
              padding: '1px 3px',
              boxSizing: 'border-box',
              overflow: 'hidden',
            };

            if (isEditingThisText) {
              innerNode = (
                <textarea
                  autoFocus
                  value={el.text || ''}
                  dir={el.direction || 'rtl'}
                  onChange={(e) => onInlineTextChange?.(el.id, e.target.value)}
                  onBlur={() => setEditingTextId(null)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setEditingTextId(null);
                    }
                  }}
                  style={{
                    ...textStyle,
                    display: 'block',
                    resize: 'none',
                    border: 'none',
                    outline: 'none',
                    backgroundColor: 'rgba(255,255,255,0.92)',
                  }}
                />
              );
            } else {
              innerNode = (
                <div style={textStyle}>
                  <span style={{ display: 'block', width: '100%' }}>
                    {rawContent || (isEditor ? 'نص فارغ' : '')}
                  </span>
                </div>
              );
            }
          } else if (el.type === 'logo') {
            const logoSrc = settings.schoolLogo || el.embeddedLogoDataUrl;
            if (logoSrc) {
              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <img
                    src={logoSrc}
                    alt={settings.schoolName || 'شعار المدرسة'}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              );
            } else if (isEditor) {
              innerNode = (
                <div
                  dir="rtl"
                  style={{
                    width: '100%',
                    height: '100%',
                    border: '1.5px dashed #3156C9',
                    backgroundColor: 'rgba(49, 86, 201, 0.06)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px',
                    textAlign: 'center',
                    color: '#3156C9',
                    fontSize: '9px',
                    fontWeight: 700,
                    boxSizing: 'border-box',
                  }}
                >
                  <School className="w-5 h-5 mb-0.5" />
                  <span>شعار المدرسة</span>
                </div>
              );
            } else {
              return null;
            }
          } else if (el.type === 'shape') {
            const rawStrokeColor = el.strokeColor || '#C5A15A';
            const strokeWidth = el.strokeWidth ?? 1.5;
            const strokeOpacity =
              el.strokeOpacity !== undefined
                ? Math.max(0, Math.min(1, el.strokeOpacity))
                : 1;
            const strokeStyle = el.strokeStyle || 'solid';

            const hexToRgba = (hex: string, alpha: number) => {
              let cleanHex = hex.replace('#', '');
              if (cleanHex.length === 3) {
                cleanHex = cleanHex
                  .split('')
                  .map((c) => c + c)
                  .join('');
              }
              const num = parseInt(cleanHex, 16);
              if (isNaN(num)) return `rgba(197, 161, 90, ${alpha})`;
              const r = (num >> 16) & 255;
              const g = (num >> 8) & 255;
              const b = num & 255;
              return `rgba(${r}, ${g}, ${b}, ${alpha})`;
            };

            const strokeColor = hexToRgba(rawStrokeColor, strokeOpacity);

            if (el.shapeKind === 'line') {
              const isVertical = el.lineOrientation === 'vertical';
              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    style={
                      isVertical
                        ? {
                            width: 0,
                            height: '100%',
                            borderLeft: `${strokeWidth}px ${strokeStyle} ${strokeColor}`,
                          }
                        : {
                            width: '100%',
                            height: 0,
                            borderTop: `${strokeWidth}px ${strokeStyle} ${strokeColor}`,
                          }
                    }
                  />
                </div>
              );
            } else {
              const effectiveFillMode =
                el.fillMode ??
                (el.fillColor && el.fillColor !== 'transparent' ? 'solid' : 'transparent');

              const rectFillStyle: React.CSSProperties =
                effectiveFillMode === 'gradient'
                  ? {
                      backgroundColor: 'transparent',
                      backgroundImage: buildGradientCss(el.fillGradient),
                    }
                  : effectiveFillMode === 'solid'
                  ? {
                      backgroundColor:
                        el.fillColor && el.fillColor !== 'transparent'
                          ? el.fillColor
                          : '#FFFFFF',
                    }
                  : {
                      backgroundColor: 'transparent',
                    };

              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    boxSizing: 'border-box',
                    border:
                      strokeWidth > 0 && strokeOpacity > 0
                        ? `${strokeWidth}px ${strokeStyle} ${strokeColor}`
                        : 'none',
                    borderRadius: `${el.borderRadius ?? 0}px`,
                    ...rectFillStyle,
                  }}
                />
              );
            }
          }

          const effectiveFrameFillMode =
            el.type === 'shape' && el.shapeKind !== 'line'
              ? el.fillMode ??
                (el.fillColor && el.fillColor !== 'transparent' ? 'solid' : 'transparent')
              : null;
          const isTransparentFrameInEditor =
            isEditor &&
            el.type === 'shape' &&
            el.shapeKind === 'frame' &&
            effectiveFrameFillMode === 'transparent';
          const frameEdgeHitThickness = Math.max(10, (el.strokeWidth ?? 2) + 8);

          const isOverflowingBounds =
            isEditor &&
            (el.x < -0.1 ||
              el.y < -0.1 ||
              el.x + el.width > 100.1 ||
              el.y + el.height > 100.1);

          return (
            <div
              key={el.id}
              onMouseDown={
                isTransparentFrameInEditor
                  ? undefined
                  : (e) => {
                      if (!isEditor) return;
                      e.stopPropagation();
                      onElementMouseDown?.(e, el.id);
                    }
              }
              onDoubleClick={(e) => {
                if (!isEditor) return;
                if (el.type === 'text') {
                  e.stopPropagation();
                  setEditingTextId(el.id);
                }
              }}
              style={{
                position: 'absolute',
                left: `${el.x}%`,
                top: `${el.y}%`,
                width: `${el.width}%`,
                height: `${el.height}%`,
                zIndex: el.zIndex ?? 1,
                opacity: el.opacity ?? 1,
                boxSizing: 'border-box',
                cursor: isEditor
                  ? isTransparentFrameInEditor
                    ? 'default'
                    : isEditingThisText
                    ? 'text'
                    : 'move'
                  : 'default',
                pointerEvents: isEditor
                  ? isTransparentFrameInEditor
                    ? 'none'
                    : 'auto'
                  : 'none',
                outline: isSelected
                  ? '1.5px solid #2785F5'
                  : isOverflowingBounds
                  ? '1.5px dashed #E11D48'
                  : isEditor
                  ? '1px dashed rgba(148, 163, 184, 0.35)'
                  : 'none',
                outlineOffset: '1px',
              }}
            >
              {innerNode}

              {isTransparentFrameInEditor && (
                <>
                  <div
                    className="no-print"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      onElementMouseDown?.(e, el.id);
                    }}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      height: `${frameEdgeHitThickness}px`,
                      cursor: 'move',
                      pointerEvents: 'auto',
                    }}
                  />
                  <div
                    className="no-print"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      onElementMouseDown?.(e, el.id);
                    }}
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      left: 0,
                      right: 0,
                      height: `${frameEdgeHitThickness}px`,
                      cursor: 'move',
                      pointerEvents: 'auto',
                    }}
                  />
                  <div
                    className="no-print"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      onElementMouseDown?.(e, el.id);
                    }}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: 0,
                      width: `${frameEdgeHitThickness}px`,
                      cursor: 'move',
                      pointerEvents: 'auto',
                    }}
                  />
                  <div
                    className="no-print"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      onElementMouseDown?.(e, el.id);
                    }}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      right: 0,
                      width: `${frameEdgeHitThickness}px`,
                      cursor: 'move',
                      pointerEvents: 'auto',
                    }}
                  />
                </>
              )}

              {isSelected && !isEditingThisText && (
                <>
                  {RESIZE_HANDLES.map((h) => (
                    <div
                      key={h.dir}
                      className="no-print"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        onResizeMouseDown?.(e, el.id, h.dir);
                      }}
                      style={{
                        position: 'absolute',
                        width: '8px',
                        height: '8px',
                        backgroundColor: '#FFFFFF',
                        border: '1.5px solid #2785F5',
                        borderRadius: '2px',
                        cursor: h.cursor,
                        zIndex: 1000,
                        boxSizing: 'border-box',
                        pointerEvents: 'auto',
                        ...h.style,
                      }}
                    />
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
