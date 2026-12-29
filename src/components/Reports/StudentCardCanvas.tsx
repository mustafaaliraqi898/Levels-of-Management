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
  StudentCardColumnDataSource,
  StudentCardDynamicColumn,
  StudentCardDynamicRow,
  StudentCardRichLine,
} from '../../types';
import { buildElementFontFamilyCss } from '../../services/fontService';
import { buildGradeKey, db, DEFAULT_STUDENT_CARD_COLUMNS } from '../../services/storage';
import { getPaperDimensionsMm } from '../../services/printService';
import { formatDisplayNumber, formatNumeralString, getActiveNumeralStyle, NumeralStyle } from '../../utils/numberFormat';
import {
  resolveRichLinesForDisplay,
  sanitizeRichTextLines,
} from '../../utils/studentCardRichText';
import { formatSubjectWithKashida, mmToPx } from '../../utils/arabicKashida';
import {
  StudentCardRichTextDisplay,
  StudentCardRichTextInlineEditor,
} from './StudentCardRichTextEditor';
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
  columns: StudentCardDynamicColumn[];
  effectiveColumnWidthsMm: Record<string, number>;
  totalRequestedWidthMm: number;
  columnWidthsPercent: Record<string, number>;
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

export interface StudentCardResolvedTableRow {
  id: string;
  rowType: 'subject' | 'custom';
  label: string;
  subject?: Subject;
  subjectId?: string;
  heightMm?: number | null;
  bgColor?: string;
  textColor?: string;
  customCells?: Record<string, string>;
}

export type StudentCardTableRowMetricInput =
  | string
  | { id: string; subjectId?: string; heightMm?: number | null };

export function extractDefaultStudentCardRows(rawSubjects: Subject[]): StudentCardDynamicRow[] {
  return rawSubjects
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((sub) => ({
      id: sub.id,
      rowType: 'subject' as const,
      subjectId: sub.id,
      subjectName: sub.name,
      label: sub.name,
    }));
}

export function sanitizeStudentCardRows(rawRows: unknown): StudentCardDynamicRow[] | undefined {
  if (!Array.isArray(rawRows)) return undefined;
  const result: StudentCardDynamicRow[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    if (!r || typeof r !== 'object') continue;
    const rec = r as Record<string, unknown>;
    const rowType: 'subject' | 'custom' = rec.rowType === 'custom' ? 'custom' : 'subject';
    const id =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim()
        : `card-row-${i + 1}`;
    const subjectId =
      rowType === 'subject' && typeof rec.subjectId === 'string' && rec.subjectId.trim()
        ? rec.subjectId.trim()
        : undefined;
    const subjectName =
      typeof rec.subjectName === 'string' ? rec.subjectName : undefined;
    const label = typeof rec.label === 'string' ? rec.label : subjectName || '';
    const heightMm =
      typeof rec.heightMm === 'number' && Number.isFinite(rec.heightMm)
        ? Math.max(3.5, Math.min(35, Math.round(rec.heightMm * 10) / 10))
        : null;
    const bgColor =
      typeof rec.bgColor === 'string' && rec.bgColor.trim() ? rec.bgColor.trim() : undefined;
    const textColor =
      typeof rec.textColor === 'string' && rec.textColor.trim()
        ? rec.textColor.trim()
        : undefined;
    let customCells: Record<string, string> | undefined;
    if (rec.customCells && typeof rec.customCells === 'object') {
      const cleanCells: Record<string, string> = {};
      for (const [k, v] of Object.entries(rec.customCells as Record<string, unknown>)) {
        if (typeof v === 'string') {
          cleanCells[k] = v;
        }
      }
      if (Object.keys(cleanCells).length > 0) {
        customCells = cleanCells;
      }
    }

    result.push({
      id,
      rowType,
      ...(subjectId ? { subjectId } : {}),
      ...(subjectName !== undefined ? { subjectName } : {}),
      label,
      ...(heightMm !== null ? { heightMm } : {}),
      ...(bgColor ? { bgColor } : {}),
      ...(textColor ? { textColor } : {}),
      ...(customCells ? { customCells } : {}),
    });
  }
  return result;
}

export function resolveStudentCardTableRows(
  config: Partial<StudentCardTemplateConfig> | null | undefined,
  rawSubjects: Subject[] = [],
  currentClassId?: string
): StudentCardResolvedTableRow[] {
  const sortedSubjects = rawSubjects
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const tc = config?.tableConfig;
  const customRows = tc?.rows;

  if (!Array.isArray(customRows)) {
    return sortedSubjects.map((sub) => ({
      id: sub.id,
      rowType: 'subject',
      label: sub.name,
      subject: sub,
      subjectId: sub.id,
    }));
  }

  const subjectById = new Map<string, Subject>();
  const subjectByName = new Map<string, Subject>();
  sortedSubjects.forEach((sub) => {
    subjectById.set(sub.id, sub);
    const trimmed = sub.name?.trim();
    if (trimmed && !subjectByName.has(trimmed)) {
      subjectByName.set(trimmed, sub);
    }
  });

  const scopeMatches =
    !tc?.rowsScopeClassId ||
    (Boolean(currentClassId) && tc.rowsScopeClassId === currentClassId) ||
    customRows.some(
      (r) => r.rowType === 'subject' && r.subjectId && subjectById.has(r.subjectId)
    );

  if (!scopeMatches) {
    const baseSubjectRows: StudentCardResolvedTableRow[] = sortedSubjects.map((sub) => ({
      id: sub.id,
      rowType: 'subject',
      label: sub.name,
      subject: sub,
      subjectId: sub.id,
    }));
    const extraCustomRows: StudentCardResolvedTableRow[] = customRows
      .filter((r) => r.rowType === 'custom')
      .map((r) => ({
        id: r.id,
        rowType: 'custom',
        label: r.label ?? '',
        heightMm: r.heightMm ?? null,
        bgColor: r.bgColor,
        textColor: r.textColor,
        customCells: r.customCells,
      }));
    return [...baseSubjectRows, ...extraCustomRows];
  }

  return customRows.map((r) => {
    if (r.rowType === 'custom') {
      return {
        id: r.id,
        rowType: 'custom',
        label: r.label ?? '',
        heightMm: r.heightMm ?? null,
        bgColor: r.bgColor,
        textColor: r.textColor,
        customCells: r.customCells,
      };
    }

    const matchedSubject =
      (r.subjectId && subjectById.get(r.subjectId)) ||
      (r.subjectName && subjectByName.get(r.subjectName.trim())) ||
      undefined;
    const resolvedLabel =
      typeof r.label === 'string' && r.label.length > 0
        ? r.label
        : matchedSubject?.name || r.subjectName || '';

    return {
      id: r.id,
      rowType: 'subject',
      label: resolvedLabel,
      subject: matchedSubject,
      subjectId: matchedSubject?.id ?? r.subjectId,
      heightMm: r.heightMm ?? null,
      bgColor: r.bgColor,
      textColor: r.textColor,
      customCells: r.customCells,
    };
  });
}

export function resolveStudentCardTableMetrics(
  config: Partial<StudentCardTemplateConfig> | null | undefined,
  paperSize: PaperSize = 'A5',
  orientation: 'portrait' | 'landscape' = 'portrait',
  rowsOrIds: StudentCardTableRowMetricInput[] = []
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
  const columns = Array.isArray(tc?.columns) && tc.columns.length > 0
    ? tc.columns
    : DEFAULT_STUDENT_CARD_COLUMNS;

  let totalRequestedWidthMm = 0;
  columns.forEach((col) => {
    totalRequestedWidthMm += Math.max(5, Number(col.widthMm) || 15);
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

  const subjectSpacingEnabled = tc?.subjectSpacingEnabled === true;
  const subjectSpacingCm = typeof tc?.subjectSpacingCm === 'number' && Number.isFinite(tc.subjectSpacingCm) ? Math.max(0, tc.subjectSpacingCm) : 0;
  const subjectSpacingMm = subjectSpacingEnabled ? subjectSpacingCm * 10 : 0;

  const isWidthOverflowScaled = totalRequestedWidthMm > availableWidthMm + 0.5;
  const columnWidthsPercent: Record<string, number> = {};
  const effectiveColumnWidthsMm: Record<string, number> = {};
  columns.forEach((col) => {
    const w = Math.max(5, Number(col.widthMm) || 15);
    columnWidthsPercent[col.id] =
      totalRequestedWidthMm > 0 ? (w / totalRequestedWidthMm) * 100 : 100 / columns.length;
    let effMm = Math.round(effectiveTableWidthMm * (columnWidthsPercent[col.id] / 100) * 10) / 10;
    if (col.dataSource === 'subject' && subjectSpacingMm > 0) {
      effMm = Math.max(10, effMm - subjectSpacingMm);
    }
    effectiveColumnWidthsMm[col.id] = effMm;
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
  const rowCount = Math.max(1, rowsOrIds.length);
  const bodyMode: 'auto' | 'uniform' = tc?.bodyRowHeightMode === 'uniform' ? 'uniform' : 'auto';
  const uniformMm =
    typeof tc?.uniformRowHeightMm === 'number' && Number.isFinite(tc.uniformRowHeightMm)
      ? Math.max(3.5, Math.min(30, tc.uniformRowHeightMm))
      : Math.round((availableBodyMm / rowCount) * 10) / 10;
  const customMap = tc?.customRowHeightsMm || {};

  const getCustomHeight = (item: StudentCardTableRowMetricInput): number | null => {
    if (typeof item === 'string') {
      const val = customMap[item];
      return typeof val === 'number' && Number.isFinite(val)
        ? Math.max(3.5, Math.min(35, val))
        : null;
    }
    if (typeof item.heightMm === 'number' && Number.isFinite(item.heightMm)) {
      return Math.max(3.5, Math.min(35, item.heightMm));
    }
    const direct = customMap[item.id];
    if (typeof direct === 'number' && Number.isFinite(direct)) {
      return Math.max(3.5, Math.min(35, direct));
    }
    if (item.subjectId) {
      const bySubj = customMap[item.subjectId];
      if (typeof bySubj === 'number' && Number.isFinite(bySubj)) {
        return Math.max(3.5, Math.min(35, bySubj));
      }
    }
    return null;
  };

  let rowHeightsMm: number[] = [];
  let fillsFullMiddleZone = true;
  let isRowHeightOverflowScaled = false;

  if (bodyMode === 'auto') {
    const customHeights = rowsOrIds.map(getCustomHeight);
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
    const desiredRows = (rowsOrIds.length > 0 ? rowsOrIds : ['__empty__']).map(
      (item) => getCustomHeight(item) ?? uniformMm
    );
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
    columns,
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

export interface CardDesignOverflowReport {
  hasOverflow: boolean;
  overflowingElementIds: string[];
  tableWidthOverflow: boolean;
  tableHeightOverflow: boolean;
  reasons: string[];
}

export function detectCardDesignOverflow(
  config: Partial<StudentCardTemplateConfig> | null | undefined,
  paperSize: PaperSize = 'A5',
  orientation: 'portrait' | 'landscape' = 'portrait',
  rowsOrIds: StudentCardTableRowMetricInput[] = []
): CardDesignOverflowReport {
  const visibleElements = (config?.elements || []).filter((el) => el.visible !== false);
  const overflowingElementIds = visibleElements
    .filter(
      (el) =>
        el.x < -0.1 ||
        el.y < -0.1 ||
        el.x + el.width > 100.1 ||
        el.y + el.height > 100.1
    )
    .map((el) => el.id);

  const tableMetrics = resolveStudentCardTableMetrics(
    config,
    paperSize,
    orientation,
    rowsOrIds
  );

  const tableWidthOverflow = tableMetrics.isWidthOverflowScaled;
  const tableHeightOverflow =
    tableMetrics.isHeaderOverflowScaled || tableMetrics.isRowHeightOverflowScaled;

  const reasons: string[] = [];
  if (overflowingElementIds.length > 0) {
    reasons.push(
      `يوجد ${overflowingElementIds.length} ${overflowingElementIds.length === 1 ? 'عنصر يتجاوز' : 'عناصر تتجاوز'} حدود الورقة الحالية`
    );
  }
  if (tableWidthOverflow) {
    reasons.push(
      `مجموع عرض أعمدة الجدول (${tableMetrics.totalRequestedWidthMm} مم) يتجاوز عرض الورقة المتاح (${tableMetrics.availableWidthMm} مم)`
    );
  }
  if (tableHeightOverflow) {
    reasons.push('ارتفاع ترويسة أو صفوف الجدول يتجاوز مساحة المنطقة الوسطى المحددة في الورقة');
  }

  return {
    hasOverflow: overflowingElementIds.length > 0 || tableWidthOverflow || tableHeightOverflow,
    overflowingElementIds,
    tableWidthOverflow,
    tableHeightOverflow,
    reasons,
  };
}

export function resolveColumnCellValue(
  dataSource: StudentCardColumnDataSource,
  subject: Subject,
  grade: GradeRecord | undefined,
  mergedNotesText: string,
  gradesLoaded: boolean,
  numeralStyle?: NumeralStyle
): string {
  switch (dataSource) {
    case 'subject':
      return subject.name || '';
    case 'term1':
      return gradesLoaded ? formatCardScore(grade?.term1Score, numeralStyle) : '';
    case 'midterm':
      return gradesLoaded ? formatCardScore(grade?.midtermScore, numeralStyle) : '';
    case 'term2':
      return gradesLoaded ? formatCardScore(grade?.term2Score, numeralStyle) : '';
    case 'yearly':
      return gradesLoaded ? formatCardScore(grade?.termYearlyScore, numeralStyle) : '';
    case 'finalExam':
      return gradesLoaded ? formatCardScore(grade?.finalExamScore, numeralStyle) : '';
    case 'final':
      return gradesLoaded ? formatCardScore(grade?.finalScore, numeralStyle) : '';
    case 'makeup':
      return gradesLoaded ? formatCardScore(grade?.secondRoundScore, numeralStyle) : '';
    case 'finalAfterMakeup':
      return gradesLoaded ? formatCardScore(grade?.secondRoundFinalScore ?? grade?.finalScore, numeralStyle) : '';
    case 'result':
      if (!gradesLoaded) return '';
      const finalVal = grade?.finalScore;
      if (finalVal !== undefined && finalVal !== null) {
        return finalVal >= 50 ? 'ناجح' : 'راسب';
      }
      return '';
    case 'notes':
      return mergedNotesText;
    default:
      return '';
  }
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
  adminStudentSequence?: number | string | null;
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
    field: 'adminSequence',
    label: 'تسلسل الإدارة',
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
  const { student, academicYearName, className, sectionName, settings, adminStudentSequence } = ctx;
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

  const numeralStyle: NumeralStyle = settings?.numeralStyle ?? getActiveNumeralStyle();

  switch (field) {
    case 'studentName':
      return student?.name?.trim() || '—';
    case 'className':
      return formatNumeralString(className?.trim() || '—', numeralStyle);
    case 'sectionName':
      return formatNumeralString(sectionName?.trim() || '—', numeralStyle);
    case 'classAndSection': {
      const parts = [className?.trim(), sectionName?.trim()].filter(Boolean);
      return formatNumeralString(parts.join(' ') || '—', numeralStyle);
    }
    case 'seatNumber':
    case 'adminSequence':
      // Admin grade cards must show only the configured administrative sequence.
      // Never substitute the student's original seat number when the sequence is missing.
      return adminStudentSequence !== undefined && adminStudentSequence !== null
        ? formatNumeralString(String(adminStudentSequence), numeralStyle)
        : '—';
    case 'registrationNumber':
      return formatNumeralString(student?.registrationNumber?.trim() || '—', numeralStyle);
    case 'academicYear':
      return formatNumeralString(academicYearName?.trim() || '—', numeralStyle);
    case 'schoolName':
      return formatNumeralString(resolvedSchoolName, numeralStyle);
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
  adminsequence: 'adminSequence',
  admin_sequence: 'adminSequence',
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
  classId?: string;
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
  onInlineRichTextChange?: (
    elementId: string,
    text: string,
    richText: StudentCardRichLine[] | undefined
  ) => void;
  enableRichText?: boolean;
  deviceFonts?: string[];
  subjects?: Subject[];
  grades?: Record<string, GradeRecord>;
  evaluation?: StudentComprehensiveEvaluation | null;
  gradesLoaded?: boolean;
  finalStatusSummary?: {
    isGeneralExempt?: boolean;
    finalStatusText?: string;
    finalStatusBadgeClass?: string;
  } | null;
  adminStudentSequence?: number | string | null;
  showResultRows?: boolean;
  enableSubjectKashida?: boolean;
}

function resolveValidFontPt(val: number | null | undefined, min = 5, max = 16): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

function formatCardScore(val: number | null | undefined, numeralStyle?: NumeralStyle): string {
  if (val === null || val === undefined || typeof val !== 'number' || !Number.isFinite(val)) {
    return '';
  }
  return formatDisplayNumber(val, numeralStyle ?? getActiveNumeralStyle(), '');
}

export const StudentCardCanvas: React.FC<StudentCardCanvasProps> = ({
  config,
  student,
  academicYearName,
  classId,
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
  onInlineRichTextChange,
  enableRichText = false,
  deviceFonts = [],
  subjects,
  grades,
  evaluation,
  gradesLoaded = false,
  finalStatusSummary,
  adminStudentSequence,
  showResultRows = false,
  enableSubjectKashida = false,
}) => {
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [fontsReadyTick, setFontsReadyTick] = useState(0);

  React.useEffect(() => {
    if (!enableSubjectKashida) return;
    if (typeof document === 'undefined' || !document.fonts?.ready) return;
    let cancelled = false;
    document.fonts.ready
      .then(() => {
        if (!cancelled) setFontsReadyTick((t) => t + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enableSubjectKashida, config.tableConfig?.tableFontFamily]);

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
    adminStudentSequence,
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
          overflow: isEditor ? 'visible' : 'hidden',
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
          const effectiveClassId = classId ?? student?.classId;
          const rawSubjects =
            subjects !== undefined
              ? subjects
              : effectiveClassId
              ? (db.getState()?.subjects || []).filter((s) => s.classId === effectiveClassId)
              : [];

          const effectiveBaseRows = resolveStudentCardTableRows(
            config,
            rawSubjects,
            effectiveClassId
          );
          const effectiveRows = showResultRows
            ? [
                ...effectiveBaseRows,
                { id: '__admin_result_1st__', rowType: 'result' as const, label: 'نتيجة الدور الأول' },
                { id: '__admin_result_2nd__', rowType: 'result' as const, label: 'نتيجة الدور الثاني' },
              ]
            : effectiveBaseRows;

          const tableMetrics = resolveStudentCardTableMetrics(
            config,
            paperSize,
            orientation,
            effectiveRows
          );

          const headerBgColor = config.tableHeaderBgColor || DEFAULT_TABLE_HEADER_BG_COLOR;
          const headerTextColor = config.tableHeaderTextColor || DEFAULT_TABLE_HEADER_TEXT_COLOR;
          const headerTextWrap = config.tableConfig?.headerTextWrap !== false;
          const globalTextAlign = config.tableConfig?.textAlign || 'center';
          const subjectAlign = config.tableConfig?.subjectTextAlign || 'right';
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
                      {tableMetrics.columns.map((col) => {
                        const isVert = col.isVerticalHeader;
                        const colWidthPct = tableMetrics.columnWidthsPercent[col.id] || (100 / tableMetrics.columns.length);
                        const colAlign = col.align || globalTextAlign;
                        const cellBg = col.bgColor || headerBgColor;
                        const cellText = col.textColor || headerTextColor;

                        return (
                          <th
                            key={col.id}
                            style={{
                              border: '1px solid #0F172A',
                              padding: isVert ? '2px 1px' : '2px 4px',
                              textAlign: colAlign,
                              verticalAlign: 'middle',
                              fontWeight: col.dataSource === 'subject' ? 800 : 700,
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
                                    (col.verticalHeaderDirection ||
                                      config.tableConfig?.verticalHeaderDirection) === 'opposite'
                                      ? 'student-card-vertical-header-opposite'
                                      : 'student-card-vertical-header-normal'
                                  }
                                  style={{
                                    ...verticalHeaderSpanStyle,
                                    transform:
                                      (col.verticalHeaderDirection ||
                                        config.tableConfig?.verticalHeaderDirection) === 'opposite'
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
                    {effectiveRows.length === 0 ? (
                      <tr
                        style={{
                          height: tableMetrics.fillsFullMiddleZone
                            ? `${tableMetrics.rowHeightsPercentOfTable[0] ?? 100}%`
                            : `${tableMetrics.rowHeightsMm[0] ?? 12}mm`,
                        }}
                      >
                        <td
                          colSpan={tableMetrics.columns.length}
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
                          لا توجد صفوف أو مواد دراسية معروضة حالياً في هذا الجدول
                        </td>
                      </tr>
                    ) : (
                      effectiveRows.map((row, idx) => {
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

                        if (row.rowType === 'result') {
                          const isFirstRound = row.id === '__admin_result_1st__';
                          const resultText = gradesLoaded && evaluation ? (isFirstRound ? (evaluation.status1stRound || '') : (evaluation.statusFinal || '')) : '';
                          const resultTypo = isFirstRound ? config.tableConfig?.result1stRoundTypography : config.tableConfig?.result2ndRoundTypography;
                          const resFontFamily = resultTypo?.fontFamily?.trim() || tableFontCss;
                          const resFontSizePt = resolveValidFontPt(resultTypo?.fontSizePt, 5.5, 16) ?? effectiveSubjectPt;
                          const resStyle = resultTypo?.fontStyle || 'bold';
                          const resFontWeight = resStyle === 'bold' || resStyle === 'bold-italic' ? 800 : 600;
                          const resFontStyle = resStyle === 'italic' || resStyle === 'bold-italic' ? 'italic' : 'normal';
                          const cellTextCol = (row as any).textColor || config.tableHeaderTextColor || '#0F172A';
                          const resTextColor = resultTypo?.textColor || cellTextCol;

                          const middleCols = tableMetrics.columns.filter(
                            (c) => c.dataSource !== 'subject' && c.dataSource !== 'notes'
                          );
                          let renderedMiddleMerged = false;

                          return (
                            <tr key={row.id} style={{ height: rowHeightStyle }}>
                              {tableMetrics.columns.map((col) => {
                                const isSubj = col.dataSource === 'subject';
                                const cellBg = (row as any).bgColor || col.bgColor || '#FFFFFF';
                                const cellAlign = isSubj ? subjectAlign : globalTextAlign;

                                if (isSubj) {
                                  return (
                                    <td
                                      key={col.id}
                                      style={{
                                        border: '1px solid #0F172A',
                                        padding: '0 2px',
                                        textAlign: cellAlign as any,
                                        verticalAlign: 'middle',
                                        fontWeight: resFontWeight,
                                        fontStyle: resFontStyle,
                                        fontFamily: resFontFamily,
                                        fontSize: `${resFontSizePt}pt`,
                                        color: resTextColor,
                                        backgroundColor: cellBg,
                                        overflow: 'hidden',
                                      }}
                                    >
                                      <div style={gradeInnerWrapperStyle}>{row.label}</div>
                                    </td>
                                  );
                                }

                                const isMiddle = middleCols.some((c) => c.id === col.id);
                                if (isMiddle) {
                                  if (!renderedMiddleMerged) {
                                    renderedMiddleMerged = true;
                                    return (
                                      <td
                                        key={col.id}
                                        colSpan={Math.max(1, middleCols.length)}
                                        style={{
                                          border: '1px solid #0F172A',
                                          padding: '0 4px',
                                          textAlign: globalTextAlign as any,
                                          verticalAlign: 'middle',
                                          fontWeight: resFontWeight,
                                          fontStyle: resFontStyle,
                                          fontFamily: resFontFamily,
                                          fontSize: `${resFontSizePt}pt`,
                                          color: resTextColor,
                                          backgroundColor: cellBg,
                                          overflow: 'hidden',
                                        }}
                                      >
                                        <div style={gradeInnerWrapperStyle}>{resultText}</div>
                                      </td>
                                    );
                                  }
                                  return null;
                                }

                                return null;
                              })}
                            </tr>
                          );
                        }

                        const sub = row.subject;
                        const gradeKey =
                          gradesLoaded && student && sub
                            ? buildGradeKey(
                                student.academicYearId || '',
                                student.classId || '',
                                student.sectionId || '',
                                sub.id,
                                student.id
                              )
                            : '';
                        const gradeRec =
                          gradesLoaded && student && sub
                            ? grades
                              ? grades[gradeKey]
                              : db.getState()?.grades?.[gradeKey]
                            : undefined;

                        return (
                          <tr key={row.id} style={{ height: rowHeightStyle }}>
                            {tableMetrics.columns.map((col) => {
                              const isSubj = col.dataSource === 'subject';
                              const cellFont = isSubj ? effectiveSubjectPt : effectiveGradePt;
                              const cellAlign = isSubj ? subjectAlign : (col.align || globalTextAlign);
                              const cellBg = row.bgColor || col.bgColor || '#FFFFFF';
                              const cellTextCol = row.textColor || col.textColor || '#0F172A';
                              const isNotesCol = col.dataSource === 'notes';

                              if (isNotesCol && idx === 0) {
                                return (
                                  <td
                                    key={col.id}
                                    rowSpan={effectiveRows.length}
                                    style={{
                                      border: '1px solid #0F172A',
                                      padding: '3px',
                                      textAlign: cellAlign as any,
                                      verticalAlign: 'middle',
                                      fontWeight: 700,
                                      fontFamily: tableFontCss,
                                      fontSize: `${effectiveNotesPt}pt`,
                                      lineHeight: 1.3,
                                      color: col.textColor || '#0F172A',
                                      backgroundColor: col.bgColor || '#FFFFFF',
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
                                );
                              }
                              if (isNotesCol && idx > 0) {
                                return null;
                              }

                              let cellVal = '';
                              const customVal =
                                row.customCells?.[col.id] ?? row.customCells?.[col.dataSource];
                              if (isSubj) {
                                cellVal = row.label;
                              } else if (row.rowType === 'custom') {
                                cellVal = formatNumeralString(
                                  customVal ?? '',
                                  settings?.numeralStyle
                                );
                              } else if (
                                customVal !== undefined &&
                                customVal !== ''
                              ) {
                                cellVal = formatNumeralString(
                                  customVal,
                                  settings?.numeralStyle
                                );
                              } else if (sub) {
                                cellVal = resolveColumnCellValue(
                                  col.dataSource,
                                  sub,
                                  gradeRec,
                                  mergedNotesText,
                                  gradesLoaded,
                                  settings?.numeralStyle
                                );
                              }

                              const useKashidaForCell =
                                enableSubjectKashida && isSubj;
                              const subjectKashida = useKashidaForCell
                                ? formatSubjectWithKashida(cellVal, {
                                    maxWidthPx: Math.max(
                                      24,
                                      mmToPx(tableMetrics.effectiveColumnWidthsMm[col.id] ?? 26) - 6
                                    ),
                                    fontFamilyCss: tableFontCss,
                                    fontSizePt: cellFont,
                                    fontWeight: 800,
                                    skipThresholdRatio: 1.0,
                                    targetFillRatio: 0.96,
                                    maxFillRatio: 0.99,
                                    maxPerSlot: 16,
                                  })
                                : null;
                              const wrapSubjectCell = Boolean(subjectKashida?.shouldWrap);
                              void fontsReadyTick;

                              return (
                                <td
                                  key={col.id}
                                  title={useKashidaForCell ? cellVal : undefined}
                                  aria-label={useKashidaForCell ? cellVal : undefined}
                                  data-original-subject={useKashidaForCell ? cellVal : undefined}
                                  data-kashida-applied={
                                    useKashidaForCell && subjectKashida?.appliedKashida
                                      ? 'true'
                                      : undefined
                                  }
                                  data-subject-wrapped={
                                    useKashidaForCell && wrapSubjectCell
                                      ? 'true'
                                      : undefined
                                  }
                                  style={{
                                    border: '1px solid #0F172A',
                                    padding: '0 2px',
                                    textAlign: useKashidaForCell ? 'center' : (cellAlign as any),
                                    verticalAlign: 'middle',
                                    fontWeight: isSubj ? 800 : 600,
                                    fontFamily: tableFontCss,
                                    fontVariantNumeric: isSubj ? undefined : 'tabular-nums',
                                    fontSize: `${cellFont}pt`,
                                    color: cellTextCol,
                                    backgroundColor: cellBg,
                                    whiteSpace: useKashidaForCell
                                      ? wrapSubjectCell
                                        ? 'normal'
                                        : 'nowrap'
                                      : undefined,
                                    letterSpacing: useKashidaForCell ? '0px' : undefined,
                                    wordSpacing: useKashidaForCell ? '0px' : undefined,
                                    overflow: useKashidaForCell && wrapSubjectCell ? 'visible' : 'hidden',
                                  }}
                                >
                                  {useKashidaForCell && subjectKashida ? (() => {
                                    const spacingEnabled = config.tableConfig?.subjectSpacingEnabled === true;
                                    const spacingMode = config.tableConfig?.subjectSpacingMode || 'after';
                                    const spacingCm = typeof config.tableConfig?.subjectSpacingCm === 'number' && Number.isFinite(config.tableConfig?.subjectSpacingCm) ? Math.max(0, config.tableConfig?.subjectSpacingCm) : 0;
                                    const spacingMm = spacingEnabled ? spacingCm * 10 : 0;
                                    const spacingStyle: React.CSSProperties = spacingMm > 0 ? (spacingMode === 'before' ? { marginRight: `${spacingMm}mm` } : { marginLeft: `${spacingMm}mm` }) : {};

                                    return (
                                      <div
                                        dir="rtl"
                                        className="admin-card-subject-kashida"
                                        style={{
                                          width: '100%',
                                          maxHeight: wrapSubjectCell ? undefined : `${cellBoxMaxMm}mm`,
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent:
                                            cellAlign === 'right'
                                              ? 'flex-end'
                                              : cellAlign === 'left'
                                              ? 'flex-start'
                                              : 'center',
                                          textAlign: cellAlign as any,
                                          whiteSpace: wrapSubjectCell ? 'normal' : 'nowrap',
                                          overflowWrap: wrapSubjectCell ? 'break-word' : 'normal',
                                          wordBreak: 'normal',
                                          overflow: wrapSubjectCell ? 'visible' : 'hidden',
                                          textOverflow: 'clip',
                                          lineHeight: 1.15,
                                          letterSpacing: '0px',
                                          wordSpacing: '0px',
                                          fontVariantLigatures: 'common-ligatures contextual',
                                          fontFeatureSettings: '"liga" 1, "calt" 1, "ccmp" 1, "rlig" 1',
                                          unicodeBidi: 'isolate',
                                          ...spacingStyle,
                                        }}
                                      >
                                        {subjectKashida.displayText}
                                      </div>
                                    );
                                  })() : (
                                    <div
                                      style={
                                        isSubj
                                          ? {
                                              ...gradeInnerWrapperStyle,
                                              justifyContent:
                                                cellAlign === 'right'
                                                  ? 'flex-end'
                                                  : cellAlign === 'left'
                                                  ? 'flex-start'
                                                  : 'center',
                                              textAlign: cellAlign as any,
                                            }
                                          : gradeInnerWrapperStyle
                                      }
                                    >
                                      {cellVal}
                                    </div>
                                  )}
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
            const sanitizedRichLines =
              el.type === 'text' ? sanitizeRichTextLines(el.richText) : undefined;
            const hasRichLines = Boolean(
              sanitizedRichLines && sanitizedRichLines.length > 0
            );

            const resolvedStaticOrDynamic =
              el.type === 'text'
                ? resolveTextWithDynamicTokens(el.text || '', dynamicCtx)
                : `${el.prefixLabel ?? ''}${resolveStudentCardDynamicValue(el.dynamicField, dynamicCtx)}${el.suffixLabel ?? ''}`;
            const rawContent = formatNumeralString(resolvedStaticOrDynamic, settings?.numeralStyle);

            const resolvedRichLines =
              hasRichLines && sanitizedRichLines
                ? resolveRichLinesForDisplay(
                    sanitizedRichLines,
                    (t) => resolveTextWithDynamicTokens(t, dynamicCtx),
                    (t) => formatNumeralString(t, settings?.numeralStyle)
                  )
                : undefined;

            const textStyle: React.CSSProperties = {
              width: '100%',
              height: '100%',
              direction: el.direction || 'rtl',
              textAlign: el.textAlign || 'right',
              fontFamily: buildElementFontFamilyCss(el.fontFamily),
              fontSize: `${el.fontSize ?? 10}pt`,
              fontWeight: resolveNumericFontWeight(el.fontWeight),
              fontStyle: el.fontStyle || undefined,
              textDecoration:
                el.textDecoration && el.textDecoration !== 'none'
                  ? el.textDecoration
                  : undefined,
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
              padding: hasRichLines ? '2px 3px' : '1px 3px',
              boxSizing: 'border-box',
              overflow: hasRichLines || isEditingThisText ? 'visible' : 'hidden',
            };

            if (isEditingThisText && enableRichText) {
              innerNode = (
                <StudentCardRichTextInlineEditor
                  element={el}
                  baseStyle={textStyle}
                  deviceFonts={deviceFonts}
                  onCommitRichText={(id, nextPlain, nextRich) => {
                    if (onInlineRichTextChange) {
                      onInlineRichTextChange(id, nextPlain, nextRich);
                    } else {
                      onInlineTextChange?.(id, nextPlain);
                    }
                  }}
                  onExitEditing={() => setEditingTextId(null)}
                />
              );
            } else if (isEditingThisText) {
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
            } else if (resolvedRichLines) {
              innerNode = (
                <div style={textStyle}>
                  <StudentCardRichTextDisplay
                    lines={resolvedRichLines}
                    element={el}
                    emptyPlaceholder={isEditor ? 'نص فارغ' : ''}
                  />
                </div>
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
                outline: isOverflowingBounds
                  ? '2px dashed #E11D48'
                  : isSelected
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
              {isOverflowingBounds && (
                <div
                  className="no-print pointer-events-none"
                  dir="rtl"
                  style={{
                    position: 'absolute',
                    top: '-16px',
                    right: 0,
                    backgroundColor: '#E11D48',
                    color: '#FFFFFF',
                    fontSize: '9px',
                    fontWeight: 800,
                    padding: '1px 5px',
                    borderRadius: '4px',
                    whiteSpace: 'nowrap',
                    zIndex: 1005,
                  }}
                >
                  خارج حدود الورقة
                </div>
              )}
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
