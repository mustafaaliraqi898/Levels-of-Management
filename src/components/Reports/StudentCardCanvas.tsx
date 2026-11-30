import React, { useState } from 'react';
import {
  AppSettings,
  GradeRecord,
  PaperSize,
  Student,
  StudentCardDesignMarginsMm,
  StudentCardDynamicField,
  StudentCardElement,
  StudentCardGradientConfig,
  StudentCardTableColumnKey,
  StudentCardTemplateConfig,
  StudentComprehensiveEvaluation,
  Subject,
} from '../../types';
import { buildElementFontFamilyCss } from '../../services/fontService';
import { buildGradeKey, db } from '../../services/storage';
import { getPaperDimensionsMm } from '../../services/printService';
import { School } from 'lucide-react';

export const DEFAULT_HEADER_HEIGHT_PERCENT = 25;
export const DEFAULT_FOOTER_HEIGHT_PERCENT = 20;
export const MIN_HEADER_HEIGHT_PERCENT = 10;
export const MIN_FOOTER_HEIGHT_PERCENT = 8;
export const MIN_MIDDLE_HEIGHT_PERCENT = 15;

export const DEFAULT_TABLE_HEADER_BG_COLOR = '#E1F2F7';
export const DEFAULT_TABLE_HEADER_TEXT_COLOR = '#0F172A';
export const DEFAULT_TABLE_HEADER_HEIGHT_MM = 24;

export interface StudentCardTableColumnMeta {
  key: StudentCardTableColumnKey;
  label: string;
  defaultMm: number;
  minMm: number;
  maxMm: number;
  vertical: boolean;
}

// Strict Right-to-Left order matching the reference grades table image
export const STUDENT_CARD_TABLE_COLUMNS: StudentCardTableColumnMeta[] = [
  { key: 'subject', label: 'المادة', defaultMm: 28, minMm: 16, maxMm: 65, vertical: false },
  { key: 'term1', label: 'معدل الفصل الأول', defaultMm: 13.5, minMm: 8, maxMm: 30, vertical: true },
  { key: 'midterm', label: 'درجة نصف السنة', defaultMm: 13.5, minMm: 8, maxMm: 30, vertical: true },
  { key: 'term2', label: 'معدل الفصل الثاني', defaultMm: 14, minMm: 8, maxMm: 30, vertical: true },
  { key: 'yearly', label: 'معدل السعي السنوي', defaultMm: 14, minMm: 8, maxMm: 30, vertical: true },
  { key: 'finalExam', label: 'درجة الامتحان النهائي', defaultMm: 14, minMm: 8, maxMm: 30, vertical: true },
  { key: 'final', label: 'الدرجة النهائية', defaultMm: 13, minMm: 8, maxMm: 30, vertical: true },
  { key: 'notes', label: 'الملاحظات', defaultMm: 28, minMm: 12, maxMm: 70, vertical: false },
];

export function resolveStudentCardDesignMargins(
  config?: Partial<StudentCardTemplateConfig> | null
): StudentCardDesignMarginsMm {
  const clamp = (val: unknown) =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
      : 0;
  return {
    top: clamp(config?.designMarginsMm?.top),
    right: clamp(config?.designMarginsMm?.right),
    bottom: clamp(config?.designMarginsMm?.bottom),
    left: clamp(config?.designMarginsMm?.left),
  };
}

export function getDefaultColumnWidthsForPaper(
  paperSize: PaperSize = 'A5',
  orientation: 'portrait' | 'landscape' = 'portrait',
  config?: Partial<StudentCardTemplateConfig> | null
): Record<StudentCardTableColumnKey, number> {
  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');
  const designMargins = resolveStudentCardDesignMargins(config);
  const availableWidthMm = Math.max(
    80,
    dims.widthMm - designMargins.left - designMargins.right - 2
  );
  const baseTotal = STUDENT_CARD_TABLE_COLUMNS.reduce((sum, c) => sum + c.defaultMm, 0);
  const scale = availableWidthMm / baseTotal;
  const result = {} as Record<StudentCardTableColumnKey, number>;
  STUDENT_CARD_TABLE_COLUMNS.forEach((col) => {
    result[col.key] = Math.round(col.defaultMm * scale * 10) / 10;
  });
  return result;
}

export interface ResolvedStudentCardTableMetrics {
  availableWidthMm: number;
  tableWidthPercent: number;
  effectiveTableWidthMm: number;
  tableHorizontalAlign: 'center' | 'right' | 'left';
  middleZoneHeightMm: number;
  requestedColumnWidthsMm: Record<StudentCardTableColumnKey, number>;
  effectiveColumnWidthsMm: Record<StudentCardTableColumnKey, number>;
  totalRequestedWidthMm: number;
  columnWidthsPercent: Record<StudentCardTableColumnKey, number>;
  isWidthOverflowScaled: boolean;
  desiredHeaderMm: number;
  effectiveHeaderMm: number;
  isHeaderOverflowScaled: boolean;
  bodyMode: 'auto' | 'uniform';
  rowHeightsMm: number[];
  headerHeightPercentOfTable: number;
  rowHeightsPercentOfTable: number[];
  fillsFullMiddleZone: boolean;
  isRowHeightOverflowScaled: boolean;
  totalTableHeightMm: number;
}

export function resolveStudentCardTableMetrics(
  config: Partial<StudentCardTemplateConfig> | null | undefined,
  paperSize: PaperSize = 'A5',
  orientation: 'portrait' | 'landscape' = 'portrait',
  subjectIds: string[] = []
): ResolvedStudentCardTableMetrics {
  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');
  const designMargins = resolveStudentCardDesignMargins(config);
  const availableWidthMm =
    Math.round(
      Math.max(80, dims.widthMm - designMargins.left - designMargins.right - 2) * 10
    ) / 10;
  const innerSheetHeightMm = Math.max(
    40,
    dims.heightMm - designMargins.top - designMargins.bottom - 1.5
  );
  const { middleHeightPercent } = resolveCardZoneHeights(config);
  const middleZoneHeightMm =
    Math.round(Math.max(20, innerSheetHeightMm * (middleHeightPercent / 100)) * 10) / 10;

  const tc = config?.tableConfig;
  const baseDefaults = getDefaultColumnWidthsForPaper(paperSize, orientation, config);
  const requestedColumnWidthsMm = {} as Record<StudentCardTableColumnKey, number>;
  let totalRequestedWidthMm = 0;

  STUDENT_CARD_TABLE_COLUMNS.forEach((col) => {
    const raw = tc?.columnWidthsMm?.[col.key];
    const val =
      typeof raw === 'number' && Number.isFinite(raw)
        ? Math.max(col.minMm, Math.min(col.maxMm, raw))
        : baseDefaults[col.key];
    requestedColumnWidthsMm[col.key] = Math.round(val * 10) / 10;
    totalRequestedWidthMm += requestedColumnWidthsMm[col.key];
  });
  totalRequestedWidthMm = Math.round(totalRequestedWidthMm * 10) / 10;

  const rawTableWidthPercent = tc?.tableWidthPercent;
  const tableWidthPercent =
    typeof rawTableWidthPercent === 'number' && Number.isFinite(rawTableWidthPercent)
      ? Math.max(40, Math.min(100, Math.round(rawTableWidthPercent * 10) / 10))
      : 100;
  const tableHorizontalAlign: 'center' | 'right' | 'left' =
    tc?.tableHorizontalAlign === 'right' || tc?.tableHorizontalAlign === 'left'
      ? tc.tableHorizontalAlign
      : 'center';
  const effectiveTableWidthMm =
    Math.round(availableWidthMm * (tableWidthPercent / 100) * 10) / 10;

  const isWidthOverflowScaled = totalRequestedWidthMm > availableWidthMm + 0.5;
  const columnWidthsPercent = {} as Record<StudentCardTableColumnKey, number>;
  const effectiveColumnWidthsMm = {} as Record<StudentCardTableColumnKey, number>;
  STUDENT_CARD_TABLE_COLUMNS.forEach((col) => {
    columnWidthsPercent[col.key] =
      totalRequestedWidthMm > 0
        ? (requestedColumnWidthsMm[col.key] / totalRequestedWidthMm) * 100
        : 100 / STUDENT_CARD_TABLE_COLUMNS.length;
    effectiveColumnWidthsMm[col.key] =
      Math.round(effectiveTableWidthMm * (columnWidthsPercent[col.key] / 100) * 10) / 10;
  });

  const rawHeaderMm = tc?.headerRowHeightMm;
  const desiredHeaderMm =
    typeof rawHeaderMm === 'number' && Number.isFinite(rawHeaderMm)
      ? Math.max(8, Math.min(55, Math.round(rawHeaderMm * 10) / 10))
      : DEFAULT_TABLE_HEADER_HEIGHT_MM;
  const maxHeaderMm = Math.max(8, middleZoneHeightMm * 0.55);
  const effectiveHeaderMm = Math.round(Math.min(desiredHeaderMm, maxHeaderMm) * 10) / 10;
  const isHeaderOverflowScaled = desiredHeaderMm > maxHeaderMm + 0.2;

  const availableBodyMm = Math.max(6, middleZoneHeightMm - effectiveHeaderMm);
  const rowCount = Math.max(1, subjectIds.length);
  const bodyMode: 'auto' | 'uniform' = tc?.bodyRowHeightMode === 'uniform' ? 'uniform' : 'auto';
  const uniformMm =
    typeof tc?.uniformRowHeightMm === 'number' && Number.isFinite(tc.uniformRowHeightMm)
      ? Math.max(3.5, Math.min(30, tc.uniformRowHeightMm))
      : Math.round((availableBodyMm / rowCount) * 10) / 10;
  const customMap = tc?.customRowHeightsMm || {};

  let rowHeightsMm: number[] = [];
  let fillsFullMiddleZone = true;
  let isRowHeightOverflowScaled = false;

  if (bodyMode === 'auto') {
    const customHeights = subjectIds.map((id) => {
      const val = customMap[id];
      return typeof val === 'number' && Number.isFinite(val) ? Math.max(3.5, Math.min(35, val)) : null;
    });
    const customSum = customHeights.reduce<number>((sum, h) => sum + (h ?? 0), 0);
    const autoCount = customHeights.filter((h) => h === null).length;

    if (autoCount > 0 && customSum <= availableBodyMm - autoCount * 3.5) {
      const autoRowMm = (availableBodyMm - customSum) / autoCount;
      rowHeightsMm = customHeights.map((h) => (h !== null ? h : autoRowMm));
    } else if (customSum > 0) {
      const desiredRows = customHeights.map((h) => (h !== null ? h : 6));
      const desiredTotal = desiredRows.reduce((a, b) => a + b, 0);
      const scale = availableBodyMm / desiredTotal;
      rowHeightsMm = desiredRows.map((h) => h * scale);
      isRowHeightOverflowScaled = desiredTotal > availableBodyMm + 0.3;
    } else {
      rowHeightsMm = Array(rowCount).fill(availableBodyMm / rowCount);
    }
    fillsFullMiddleZone = true;
  } else {
    const desiredRows = (subjectIds.length > 0 ? subjectIds : ['__empty__']).map((id) => {
      const custom = customMap[id];
      return typeof custom === 'number' && Number.isFinite(custom)
        ? Math.max(3.5, Math.min(35, custom))
        : uniformMm;
    });
    const totalDesiredBodyMm = desiredRows.reduce((sum, h) => sum + h, 0);
    if (totalDesiredBodyMm > availableBodyMm + 0.2) {
      const scale = availableBodyMm / totalDesiredBodyMm;
      rowHeightsMm = desiredRows.map((h) => h * scale);
      fillsFullMiddleZone = true;
      isRowHeightOverflowScaled = true;
    } else {
      rowHeightsMm = desiredRows;
      fillsFullMiddleZone = Math.abs(availableBodyMm - totalDesiredBodyMm) < 0.3;
      isRowHeightOverflowScaled = false;
    }
  }

  const totalBodyMm = rowHeightsMm.reduce((a, b) => a + b, 0);
  const totalTableHeightMm = Math.round((effectiveHeaderMm + totalBodyMm) * 10) / 10;
  const denominatorMm = fillsFullMiddleZone ? middleZoneHeightMm : Math.max(1, totalTableHeightMm);

  const headerHeightPercentOfTable = (effectiveHeaderMm / denominatorMm) * 100;
  const rowHeightsPercentOfTable = rowHeightsMm.map((h) => (h / denominatorMm) * 100);

  return {
    availableWidthMm,
    tableWidthPercent,
    effectiveTableWidthMm,
    tableHorizontalAlign,
    middleZoneHeightMm,
    requestedColumnWidthsMm,
    effectiveColumnWidthsMm,
    totalRequestedWidthMm,
    columnWidthsPercent,
    isWidthOverflowScaled,
    desiredHeaderMm,
    effectiveHeaderMm,
    isHeaderOverflowScaled,
    bodyMode,
    rowHeightsMm,
    headerHeightPercentOfTable,
    rowHeightsPercentOfTable,
    fillsFullMiddleZone,
    isRowHeightOverflowScaled,
    totalTableHeightMm,
  };
}

export function resolveCardZoneHeights(config?: Partial<StudentCardTemplateConfig> | null): {
  headerHeightPercent: number;
  footerHeightPercent: number;
  middleHeightPercent: number;
  footerTopPercent: number;
} {
  const rawHeader =
    typeof config?.headerHeightPercent === 'number' && Number.isFinite(config.headerHeightPercent)
      ? config.headerHeightPercent
      : DEFAULT_HEADER_HEIGHT_PERCENT;
  const rawFooter =
    typeof config?.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
      ? config.footerHeightPercent
      : DEFAULT_FOOTER_HEIGHT_PERCENT;

  const maxHeader = 100 - MIN_MIDDLE_HEIGHT_PERCENT - MIN_FOOTER_HEIGHT_PERCENT;
  const headerHeightPercent =
    Math.round(Math.max(MIN_HEADER_HEIGHT_PERCENT, Math.min(maxHeader, rawHeader)) * 10) / 10;

  const maxFooter = 100 - MIN_MIDDLE_HEIGHT_PERCENT - headerHeightPercent;
  const footerHeightPercent =
    Math.round(Math.max(MIN_FOOTER_HEIGHT_PERCENT, Math.min(maxFooter, rawFooter)) * 10) / 10;

  const middleHeightPercent =
    Math.round((100 - headerHeightPercent - footerHeightPercent) * 10) / 10;
  const footerTopPercent = Math.round((100 - footerHeightPercent) * 10) / 10;

  return {
    headerHeightPercent,
    footerHeightPercent,
    middleHeightPercent,
    footerTopPercent,
  };
}

export type ResizeHandleDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface StudentCardDynamicContext {
  student?: Student | null;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  settings: AppSettings;
}

export const DYNAMIC_FIELD_METADATA: Array<{
  field: StudentCardDynamicField;
  label: string;
  defaultPrefix: string;
  defaultZone: 'header' | 'footer';
  defaultWidth: number;
  defaultHeight: number;
  defaultFontSize: number;
}> = [
  {
    field: 'studentName',
    label: 'اسم الطالب',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 42,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'className',
    label: 'الصف',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 28,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'sectionName',
    label: 'الشعبة',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'classAndSection',
    label: 'الصف والشعبة',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 38,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'seatNumber',
    label: 'التسلسل',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'registrationNumber',
    label: 'رقم القيد',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 24,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'academicYear',
    label: 'العام الدراسي',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 34,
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
];

export function resolveStudentCardDynamicValue(
  field: StudentCardDynamicField | undefined,
  ctx: StudentCardDynamicContext
): string {
  const { student, academicYearName, className, sectionName, settings } = ctx;
  const storeSettings = db.getState()?.settings;
  const resolvedSchoolName =
    settings?.schoolName?.trim() ||
    storeSettings?.schoolName?.trim() ||
    (settings as unknown as Record<string, string | undefined>)?.school_name?.trim() ||
    (storeSettings as unknown as Record<string, string | undefined>)?.school_name?.trim() ||
    '';
  const resolvedDirectorName =
    settings?.directorName?.trim() ||
    storeSettings?.directorName?.trim() ||
    (settings as unknown as Record<string, string | undefined>)?.director_name?.trim() ||
    (storeSettings as unknown as Record<string, string | undefined>)?.director_name?.trim() ||
    '';

  switch (field) {
    case 'studentName':
      return student?.name?.trim() || '—';
    case 'className':
      return className?.trim() || '—';
    case 'sectionName':
      return sectionName?.trim() || '—';
    case 'classAndSection': {
      const parts = [className?.trim(), sectionName?.trim()].filter(Boolean);
      return parts.join(' ') || '—';
    }
    case 'seatNumber':
      return student?.seatNumber !== undefined && student?.seatNumber !== null
        ? String(student.seatNumber)
        : '—';
    case 'registrationNumber':
      return student?.registrationNumber?.trim() || '—';
    case 'academicYear':
      return academicYearName?.trim() || '—';
    case 'schoolName':
      return resolvedSchoolName;
    case 'directorName':
      return resolvedDirectorName;
    default:
      return '';
  }
}

const TOKEN_ALIAS_MAP: Record<string, StudentCardDynamicField> = {
  studentname: 'studentName',
  student_name: 'studentName',
  classname: 'className',
  class_name: 'className',
  sectionname: 'sectionName',
  section_name: 'sectionName',
  classandsection: 'classAndSection',
  class_and_section: 'classAndSection',
  seatnumber: 'seatNumber',
  seat_number: 'seatNumber',
  registrationnumber: 'registrationNumber',
  registration_number: 'registrationNumber',
  academicyear: 'academicYear',
  academic_year: 'academicYear',
  schoolname: 'schoolName',
  school_name: 'schoolName',
  directorname: 'directorName',
  director_name: 'directorName',
};

export function resolveTextWithDynamicTokens(
  templateText: string,
  ctx: StudentCardDynamicContext
): string {
  if (!templateText) return '';
  return templateText.replace(/\{\{([^}]+)\}\}/g, (fullMatch, rawToken) => {
    const cleaned = String(rawToken)
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\s]/g, '')
      .toLowerCase();
    const mappedField = TOKEN_ALIAS_MAP[cleaned];
    if (mappedField) {
      return resolveStudentCardDynamicValue(mappedField, ctx);
    }
    return fullMatch;
  });
}

export const DEFAULT_RECT_GRADIENT: StudentCardGradientConfig = {
  type: 'linear',
  angle: 135,
  stops: [
    { color: '#C5A15A', position: 0 },
    { color: '#E8D29B', position: 50 },
    { color: '#A37E37', position: 100 },
  ],
};

export function buildGradientCss(gradient?: StudentCardGradientConfig): string {
  const cfg = gradient && Array.isArray(gradient.stops) && gradient.stops.length >= 2
    ? gradient
    : DEFAULT_RECT_GRADIENT;
  const angle = Number.isFinite(cfg.angle) ? cfg.angle : 135;
  const sortedStops = cfg.stops
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((s) => `${s.color || '#FFFFFF'} ${Math.max(0, Math.min(100, Number(s.position) || 0))}%`);
  return `linear-gradient(${angle}deg, ${sortedStops.join(', ')})`;
}

function resolveNumericFontWeight(weight?: StudentCardElement['fontWeight']): number {
  if (!weight) return 500;
  if (weight === 'normal') return 400;
  if (weight === 'bold') return 700;
  if (weight === 'black') return 900;
  const num = Number(weight);
  return Number.isFinite(num) ? num : 500;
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

interface StudentCardCanvasProps {
  config: StudentCardTemplateConfig;
  student?: Student | null;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  settings: AppSettings;
  paperSize?: PaperSize;
  orientation?: 'portrait' | 'landscape';
  isEditor?: boolean;
  selectedElementId?: string | null;
  showMiddleGuide?: boolean;
  showCenterSnapX?: boolean;
  canvasRef?: React.Ref<HTMLDivElement>;
  onCanvasBackgroundClick?: () => void;
  onElementMouseDown?: (e: React.MouseEvent, elementId: string) => void;
  onResizeMouseDown?: (e: React.MouseEvent, elementId: string, handle: ResizeHandleDirection) => void;
  onZoneDividerMouseDown?: (e: React.MouseEvent, zone: 'header' | 'footer') => void;
  onInlineTextChange?: (elementId: string, text: string) => void;
  subjects?: Subject[];
  grades?: Record<string, GradeRecord>;
  evaluation?: StudentComprehensiveEvaluation | null;
  gradesLoaded?: boolean;
  finalStatusSummary?: {
    isGeneralExempt?: boolean;
    finalStatusText?: string;
    finalStatusBadgeClass?: string;
  } | null;
}

function resolveValidFontPt(val: number | null | undefined, min = 5, max = 16): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

function formatCardScore(val: number | null | undefined): string {
  if (val === null || val === undefined || typeof val !== 'number' || !Number.isFinite(val)) {
    return '';
  }
  return String(val);
}

export const StudentCardCanvas: React.FC<StudentCardCanvasProps> = ({
  config,
  student,
  academicYearName,
  className,
  sectionName,
  settings,
  paperSize = 'A5',
  orientation = 'portrait',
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
  subjects,
  grades,
  evaluation,
  gradesLoaded = false,
  finalStatusSummary,
}) => {
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const visibleElements = (config.elements || [])
    .filter((el) => el.visible !== false)
    .slice()
    .sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));

  const {
    headerHeightPercent,
    footerHeightPercent,
    middleHeightPercent,
    footerTopPercent,
  } = resolveCardZoneHeights(config);

  const dynamicCtx: StudentCardDynamicContext = {
    student,
    academicYearName,
    className,
    sectionName,
    settings,
  };

  const designMargins = resolveStudentCardDesignMargins(config);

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
      {/* Coordinate design surface (no hardcoded outer border) */}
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
          overflow: 'hidden',
          userSelect: isEditor ? 'none' : 'text',
        }}
      >
        {/* Editor-only layout guide bands & draggable zone dividers (never rendered in print / preview) */}
        {isEditor && showMiddleGuide && (
          <>
            {/* Top Zone Visual Boundary */}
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

            {/* Middle Zone Visual Boundary (Editor Guide Only) */}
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

            {/* Bottom Zone Visual Boundary */}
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

            {/* Draggable Header / Middle Divider */}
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

            {/* Draggable Middle / Footer Divider */}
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

        {/* Fixed Middle Zone - Reference-Matching Grades Table (Always rendered in Designer, Preview, and Print/PDF) */}
        {(() => {
          const rawSubjects =
            subjects !== undefined
              ? subjects
              : student?.classId
              ? (db.getState()?.subjects || []).filter((s) => s.classId === student.classId)
              : [];

          const effectiveSubjects = rawSubjects
            .slice()
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

          const tableMetrics = resolveStudentCardTableMetrics(
            config,
            paperSize,
            orientation,
            effectiveSubjects.map((s) => s.id)
          );

          const headerBgColor = config.tableHeaderBgColor || DEFAULT_TABLE_HEADER_BG_COLOR;
          const headerTextColor = config.tableHeaderTextColor || DEFAULT_TABLE_HEADER_TEXT_COLOR;
          const headerTextWrap = config.tableConfig?.headerTextWrap !== false;
          const tableFontCss = buildElementFontFamilyCss(
            config.tableConfig?.tableFontFamily || undefined
          );
          const baseTableFontPt = resolveValidFontPt(config.tableConfig?.tableBaseFontSizePt, 5.5, 14);
          const headerFontSizePt =
            resolveValidFontPt(config.tableConfig?.headerFontSizePt, 5.5, 14) ??
            baseTableFontPt ??
            8;
          const horizontalHeaderFontSizePt = Math.min(
            15.5,
            Math.round((headerFontSizePt + 1.5) * 10) / 10
          );
          const minVerticalColWidthMm = Math.min(
            tableMetrics.effectiveColumnWidthsMm.term1,
            tableMetrics.effectiveColumnWidthsMm.midterm,
            tableMetrics.effectiveColumnWidthsMm.term2,
            tableMetrics.effectiveColumnWidthsMm.yearly,
            tableMetrics.effectiveColumnWidthsMm.finalExam,
            tableMetrics.effectiveColumnWidthsMm.final
          );
          const effectiveVerticalHeaderFontPt =
            minVerticalColWidthMm < 7.5
              ? Math.min(headerFontSizePt, Math.max(5.5, Math.round(minVerticalColWidthMm * 1.15 * 10) / 10))
              : headerFontSizePt;
          const notesFontSizePt =
            resolveValidFontPt(config.tableConfig?.notesFontSizePt, 5.5, 16) ??
            baseTableFontPt ??
            8;
          const totalBodyHeightMm = tableMetrics.rowHeightsMm.reduce((acc, h) => acc + h, 0);
          const effectiveNotesPt = Math.min(
            notesFontSizePt,
            Math.max(5.5, Math.round(Math.max(8, totalBodyHeightMm * 0.9) * 10) / 10)
          );

          const mergedNotesParts = gradesLoaded
            ? [
                finalStatusSummary?.finalStatusText &&
                finalStatusSummary.finalStatusText !== 'غير مكتمل'
                  ? finalStatusSummary.finalStatusText
                  : '',
                student?.notes?.trim() || '',
              ].filter(Boolean)
            : [];
          const mergedNotesText = mergedNotesParts.join('\n');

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

          const tableAlignMarginRight =
            tableMetrics.tableHorizontalAlign === 'right' ? 0 : 'auto';
          const tableAlignMarginLeft =
            tableMetrics.tableHorizontalAlign === 'left' ? 0 : 'auto';

          return (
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
                padding: '0 3px',
                overflow: 'hidden',
                pointerEvents: isEditor ? 'none' : 'auto',
              }}
            >
              <div
                className="student-card-table-frame"
                dir="rtl"
                style={{
                  width: `${tableMetrics.tableWidthPercent}%`,
                  maxWidth: '100%',
                  height: tableMetrics.fillsFullMiddleZone
                    ? '100%'
                    : `${tableMetrics.totalTableHeightMm}mm`,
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
                  <thead>
                    <tr
                      style={{
                        backgroundColor: headerBgColor,
                        color: headerTextColor,
                        height: tableMetrics.fillsFullMiddleZone
                          ? `${tableMetrics.headerHeightPercentOfTable}%`
                          : `${tableMetrics.effectiveHeaderMm}mm`,
                      }}
                    >
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 4px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 800,
                          fontSize: `${horizontalHeaderFontSizePt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.subject}%`,
                          ...horizontalHeaderStyle,
                        }}
                      >
                        المادة
                      </th>
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 1px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 700,
                          fontSize: `${effectiveVerticalHeaderFontPt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.term1}%`,
                        }}
                      >
                        <div style={verticalHeaderWrapperStyle}>
                          <span style={verticalHeaderSpanStyle}>معدل الفصل الأول</span>
                        </div>
                      </th>
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 1px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 700,
                          fontSize: `${effectiveVerticalHeaderFontPt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.midterm}%`,
                        }}
                      >
                        <div style={verticalHeaderWrapperStyle}>
                          <span style={verticalHeaderSpanStyle}>درجة نصف السنة</span>
                        </div>
                      </th>
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 1px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 700,
                          fontSize: `${effectiveVerticalHeaderFontPt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.term2}%`,
                        }}
                      >
                        <div style={verticalHeaderWrapperStyle}>
                          <span style={verticalHeaderSpanStyle}>معدل الفصل الثاني</span>
                        </div>
                      </th>
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 1px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 700,
                          fontSize: `${effectiveVerticalHeaderFontPt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.yearly}%`,
                        }}
                      >
                        <div style={verticalHeaderWrapperStyle}>
                          <span style={verticalHeaderSpanStyle}>معدل السعي السنوي</span>
                        </div>
                      </th>
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 1px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 700,
                          fontSize: `${effectiveVerticalHeaderFontPt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.finalExam}%`,
                        }}
                      >
                        <div style={verticalHeaderWrapperStyle}>
                          <span style={verticalHeaderSpanStyle}>درجة الامتحان النهائي</span>
                        </div>
                      </th>
                      <th
                        style={{
                          border: '1px solid #0F172A',
                          padding: '2px 1px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontWeight: 700,
                          fontSize: `${effectiveVerticalHeaderFontPt}pt`,
                          color: headerTextColor,
                          width: `${tableMetrics.columnWidthsPercent.final}%`,
                        }}
                      >
                        <div style={verticalHeaderWrapperStyle}>
                          <span style={verticalHeaderSpanStyle}>الدرجة النهائية</span>
                        </div>
                      </th>
                    <th
                      style={{
                        border: '1px solid #0F172A',
                        padding: '2px 4px',
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        fontWeight: 800,
                        fontSize: `${horizontalHeaderFontSizePt}pt`,
                        color: headerTextColor,
                        width: `${tableMetrics.columnWidthsPercent.notes}%`,
                        ...horizontalHeaderStyle,
                      }}
                    >
                      الملاحظات
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {effectiveSubjects.length === 0 ? (
                    <tr
                      style={{
                        height: tableMetrics.fillsFullMiddleZone
                          ? `${tableMetrics.rowHeightsPercentOfTable[0] ?? 100}%`
                          : `${tableMetrics.rowHeightsMm[0] ?? 12}mm`,
                      }}
                    >
                      <td
                        colSpan={8}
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
                        لا توجد مواد دراسية مسجلة لهذا الصف في قسم إدارة المواد الدراسية
                      </td>
                    </tr>
                  ) : (
                    effectiveSubjects.map((sub, idx) => {
                      const gradeKey =
                        gradesLoaded && student
                          ? buildGradeKey(
                              student.academicYearId || '',
                              student.classId || '',
                              student.sectionId || '',
                              sub.id,
                              student.id
                            )
                          : '';
                      const gradeRec =
                        gradesLoaded && student
                          ? grades
                            ? grades[gradeKey]
                            : db.getState()?.grades?.[gradeKey]
                          : undefined;
                      const subEval = gradesLoaded ? evaluation?.subjects?.[sub.id] : undefined;

                      const rowMm = tableMetrics.rowHeightsMm[idx] ?? 7;
                      const defaultBodyPt = rowMm < 5 ? 6.8 : rowMm < 6.2 ? 7.5 : 8.2;
                      const maxRowSafePt = Math.max(
                        5.5,
                        Math.min(16, Math.round(rowMm * 2.1 * 10) / 10)
                      );
                      const desiredSubjectPt =
                        resolveValidFontPt(config.tableConfig?.subjectFontSizePt, 5.5, 16) ??
                        baseTableFontPt ??
                        defaultBodyPt;
                      const desiredGradePt =
                        resolveValidFontPt(config.tableConfig?.gradeFontSizePt, 5.5, 16) ??
                        baseTableFontPt ??
                        defaultBodyPt;
                      const effectiveSubjectPt = Math.min(desiredSubjectPt, maxRowSafePt);
                      const effectiveGradePt = Math.min(desiredGradePt, maxRowSafePt);
                      const effectiveExemptPt = Math.max(5.5, Math.round((effectiveGradePt - 0.8) * 10) / 10);

                      const term1 = gradesLoaded ? formatCardScore(gradeRec?.term1Score) : '';
                      const midterm = gradesLoaded ? formatCardScore(gradeRec?.midtermScore) : '';
                      const term2 = gradesLoaded ? formatCardScore(gradeRec?.term2Score) : '';
                      const yearly = gradesLoaded
                        ? formatCardScore(subEval?.termYearlyScore ?? gradeRec?.termYearlyScore)
                        : '';
                      const finalExam = !gradesLoaded
                        ? ''
                        : subEval?.isGeneralExempt
                        ? 'إعفاء عام'
                        : subEval?.isIndividualExempt
                        ? 'معفى'
                        : formatCardScore(gradeRec?.finalExamScore);
                      const finalDisplay = !gradesLoaded
                        ? ''
                        : subEval?.isGeneralExempt
                        ? 'إعفاء عام'
                        : subEval?.isIndividualExempt
                        ? 'معفى'
                        : formatCardScore(subEval?.effectiveFinalScore ?? gradeRec?.finalScore);

                      const rowHeightStyle = tableMetrics.fillsFullMiddleZone
                        ? `${tableMetrics.rowHeightsPercentOfTable[idx]}%`
                        : `${rowMm}mm`;

                      const cellBoxMaxMm = Math.max(3, Math.round((rowMm - 0.4) * 10) / 10);
                      const gradeInnerWrapperStyle: React.CSSProperties = {
                        width: '100%',
                        maxHeight: `${cellBoxMaxMm}mm`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                        lineHeight: 1.15,
                      };

                      return (
                        <tr key={sub.id} style={{ height: rowHeightStyle }}>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 3px',
                              textAlign: 'right',
                              verticalAlign: 'middle',
                              fontWeight: 800,
                              color: '#0F172A',
                              fontSize: `${effectiveSubjectPt}pt`,
                              fontFamily: tableFontCss,
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                width: '100%',
                                maxHeight: `${cellBoxMaxMm}mm`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'flex-start',
                                overflow: 'hidden',
                                whiteSpace: 'normal',
                                overflowWrap: 'anywhere',
                                wordBreak: 'break-word',
                                lineHeight: 1.15,
                              }}
                            >
                              {sub.name}
                            </div>
                          </td>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 2px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: 600,
                              fontFamily: tableFontCss,
                              fontVariantNumeric: 'tabular-nums',
                              fontSize: `${effectiveGradePt}pt`,
                              color: '#0F172A',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={gradeInnerWrapperStyle}>{term1}</div>
                          </td>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 2px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: 600,
                              fontFamily: tableFontCss,
                              fontVariantNumeric: 'tabular-nums',
                              fontSize: `${effectiveGradePt}pt`,
                              color: '#0F172A',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={gradeInnerWrapperStyle}>{midterm}</div>
                          </td>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 2px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: 600,
                              fontFamily: tableFontCss,
                              fontVariantNumeric: 'tabular-nums',
                              fontSize: `${effectiveGradePt}pt`,
                              color: '#0F172A',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={gradeInnerWrapperStyle}>{term2}</div>
                          </td>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 2px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: 600,
                              fontFamily: tableFontCss,
                              fontVariantNumeric: 'tabular-nums',
                              fontSize: `${effectiveGradePt}pt`,
                              color: '#0F172A',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={gradeInnerWrapperStyle}>{yearly}</div>
                          </td>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 2px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: subEval?.isExempt ? 700 : 600,
                              fontFamily: tableFontCss,
                              fontVariantNumeric: subEval?.isExempt ? undefined : 'tabular-nums',
                              fontSize: subEval?.isExempt ? `${effectiveExemptPt}pt` : `${effectiveGradePt}pt`,
                              color: subEval?.isExempt ? '#065F46' : '#0F172A',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={gradeInnerWrapperStyle}>{finalExam}</div>
                          </td>
                          <td
                            style={{
                              border: '1px solid #0F172A',
                              padding: '0 2px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: 800,
                              fontFamily: tableFontCss,
                              fontVariantNumeric: subEval?.isExempt ? undefined : 'tabular-nums',
                              fontSize: subEval?.isExempt ? `${effectiveExemptPt}pt` : `${effectiveGradePt}pt`,
                              color: subEval?.isExempt ? '#065F46' : '#0F172A',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={gradeInnerWrapperStyle}>{finalDisplay}</div>
                          </td>
                          {idx === 0 && (
                            <td
                              rowSpan={effectiveSubjects.length}
                              style={{
                                border: '1px solid #0F172A',
                                padding: '3px',
                                textAlign: 'center',
                                verticalAlign: 'middle',
                                fontWeight: 700,
                                fontFamily: tableFontCss,
                                fontSize: `${effectiveNotesPt}pt`,
                                lineHeight: 1.3,
                                color: '#0F172A',
                                backgroundColor: '#FFFFFF',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: '100%',
                                  maxHeight: `${Math.max(8, totalBodyHeightMm - 1)}mm`,
                                  overflow: 'hidden',
                                  whiteSpace: 'pre-wrap',
                                  overflowWrap: 'anywhere',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {mergedNotesText}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              </div>
            </div>
          );
        })()}

        {/* Editor-only center alignment snap guide */}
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

        {/* Render user-authored elements using strict DOMPurify-safe tags (div/span/img) */}
        {visibleElements.map((el) => {
          const isSelected = isEditor && selectedElementId === el.id;
          const isEditingThisText = isEditor && editingTextId === el.id && el.type === 'text';

          let innerNode: React.ReactNode = null;

          if (el.type === 'text' || el.type === 'dynamic') {
            const rawContent =
              el.type === 'text'
                ? resolveTextWithDynamicTokens(el.text || '', dynamicCtx)
                : `${el.prefixLabel ?? ''}${resolveStudentCardDynamicValue(el.dynamicField, dynamicCtx)}${el.suffixLabel ?? ''}`;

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
              letterSpacing: el.letterSpacing && el.letterSpacing > 0 ? `${el.letterSpacing}px` : undefined,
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
                  <span style={{ display: 'block', width: '100%' }}>{rawContent || (isEditor ? 'نص فارغ' : '')}</span>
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
                  <span style={{ fontSize: '8px', opacity: 0.8 }}>(من الإعدادات)</span>
                </div>
              );
            } else {
              return null;
            }
          } else if (el.type === 'shape') {
            const rawStrokeColor = el.strokeColor || '#C5A15A';
            const strokeWidth = el.strokeWidth ?? 1.5;
            const strokeOpacity = el.strokeOpacity !== undefined ? Math.max(0, Math.min(1, el.strokeOpacity)) : 1;
            const strokeStyle = el.strokeStyle || 'solid';

            // Helper to convert hex to rgba
            const hexToRgba = (hex: string, alpha: number) => {
              let cleanHex = hex.replace('#', '');
              if (cleanHex.length === 3) {
                cleanHex = cleanHex.split('').map(c => c + c).join('');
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
                        el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : '#FFFFFF',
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
                    border: strokeWidth > 0 && strokeOpacity > 0 ? `${strokeWidth}px ${strokeStyle} ${strokeColor}` : 'none',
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
                if (!isEditor || el.type !== 'text') return;
                e.stopPropagation();
                setEditingTextId(el.id);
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
                pointerEvents: isTransparentFrameInEditor ? 'none' : undefined,
                cursor: isTransparentFrameInEditor
                  ? 'default'
                  : isEditor
                  ? isEditingThisText
                    ? 'text'
                    : 'move'
                  : 'default',
                outline: isSelected
                  ? '1.5px solid #2785F5'
                  : isEditor && !isTransparentFrameInEditor
                  ? '1px dashed rgba(148, 163, 184, 0.35)'
                  : isTransparentFrameInEditor &&
                    ((el.strokeWidth ?? 1.5) <= 0 || (el.strokeOpacity ?? 1) <= 0)
                  ? '1px dashed rgba(148, 163, 184, 0.45)'
                  : 'none',
                outlineOffset: isTransparentFrameInEditor ? '0px' : '1px',
              }}
            >
              {innerNode}

              {/* Slim border edge hit-strips for transparent frames so interior clicks pass through */}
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

              {/* Resize handles (Editor mode only, selected element only) */}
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
