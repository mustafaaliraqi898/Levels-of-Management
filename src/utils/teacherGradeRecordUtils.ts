import {
  AcademicYearDecisionSettings,
  AppSettings,
  DecisionGrantRecord,
  ExemptionSettings,
  GradeRecord,
  PaperSize,
  SchoolClass,
  Student,
  StudentCardDesignMarginsMm,
  StudentCardElement,
  StudentComprehensiveEvaluation,
  Subject,
  TeacherGradeRecordColumnConfig,
  TeacherGradeRecordColumnKey,
  TeacherGradeRecordGradeColumnKey,
  TeacherGradeRecordRowConfig,
  TeacherGradeRecordTableConfig,
  TeacherGradeRecordTemplateConfig,
} from '../types';
import {
  calculateFinalScore,
  calculateTermYearlyScore,
  evaluateStudentAcademicYearDecisions,
} from '../services/calculations';
import { getPaperDimensionsMm } from '../services/printService';
import {
  DEFAULT_TEACHER_GRADE_RECORD_COLUMNS,
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  DEFAULT_TEACHER_GRADE_RECORD_VISIBLE_COLUMNS,
  DEFAULT_TEACHER_RECORD_FOOTER_HEIGHT_PERCENT,
  DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR,
  DEFAULT_TEACHER_RECORD_HEADER_HEIGHT_PERCENT,
  DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR,
  DEFAULT_TEACHER_RECORD_TABLE_HEADER_HEIGHT_MM,
  DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
} from '../constants/defaultTeacherGradeRecordTemplate';

export {
  DEFAULT_TEACHER_GRADE_RECORD_COLUMNS,
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  DEFAULT_TEACHER_GRADE_RECORD_VISIBLE_COLUMNS,
  DEFAULT_TEACHER_RECORD_FOOTER_HEIGHT_PERCENT,
  DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR,
  DEFAULT_TEACHER_RECORD_HEADER_HEIGHT_PERCENT,
  DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR,
  DEFAULT_TEACHER_RECORD_TABLE_HEADER_HEIGHT_MM,
  DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
};

export type TeacherRecordEditableField =
  | 'term1Score'
  | 'midtermScore'
  | 'term2Score'
  | 'finalExamScore';

export const TEACHER_GRADE_RECORD_COLUMNS = [
  { key: 'index', label: 'ت' },
  { key: 'studentName', label: 'اسم الطالب' },
  { key: 'term1Score', label: 'معدل الفصل الأول' },
  { key: 'midtermScore', label: 'درجة نصف السنة' },
  { key: 'term2Score', label: 'معدل الفصل الثاني' },
  { key: 'termYearlyScore', label: 'السعي السنوي' },
  { key: 'finalExamScore', label: 'درجة الامتحان النهائي' },
  { key: 'finalScore', label: 'الدرجة النهائية' },
] as const;

export const TEACHER_GRADE_RECORD_GRADE_COLUMN_KEYS: TeacherGradeRecordGradeColumnKey[] = [
  'term1',
  'midterm',
  'term2',
  'yearly',
  'finalExam',
  'final',
  'makeup',
  'finalAfterMakeup',
  'notes',
];

export const LOCKED_TEACHER_GRADE_RECORD_COLUMN_KEYS: TeacherGradeRecordColumnKey[] = [
  'index',
  'studentName',
];

/**
 * Only the 8 grade columns are controlled by the unified grade column width setting.
 * Explicitly excludes: 'index' (ت), 'studentName' (اسم الطالب/المدرس), and 'notes' (الملاحظات).
 */
export const TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS = [
  'term1',
  'midterm',
  'term2',
  'yearly',
  'finalExam',
  'final',
  'makeup',
  'finalAfterMakeup',
] as const;

export type TeacherGradeRecordUnifiableGradeColumnKey =
  (typeof TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS)[number];

const UNIFIABLE_GRADE_COLUMN_KEY_SET = new Set<TeacherGradeRecordColumnKey>(
  TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS
);

export function isTeacherGradeRecordGradeWidthControlledColumn(
  key: TeacherGradeRecordColumnKey
): boolean {
  return UNIFIABLE_GRADE_COLUMN_KEY_SET.has(key);
}

export function clampTeacherGradeRecordColumnWidthMm(widthMm: number): number {
  if (!Number.isFinite(widthMm)) return DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM;
  return Math.max(6, Math.min(90, Math.round(widthMm * 10) / 10));
}

export function createDefaultTeacherGradeRecordElements(): StudentCardElement[] {
  return JSON.parse(JSON.stringify(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements));
}

export function isLockedTeacherGradeRecordColumn(key: TeacherGradeRecordColumnKey): boolean {
  return key === 'index' || key === 'studentName';
}

export function normalizeTeacherGradeRecordDesignMargins(
  raw?: Partial<StudentCardDesignMarginsMm> | null
): StudentCardDesignMarginsMm {
  const clamp = (val: unknown, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
      : fallback;
  return {
    top: clamp(raw?.top, 2),
    right: clamp(raw?.right, 6),
    bottom: clamp(raw?.bottom, 2),
    left: clamp(raw?.left, 6),
  };
}

export function normalizeTeacherGradeRecordTemplate(
  raw?: Partial<TeacherGradeRecordTemplateConfig> | null
): TeacherGradeRecordTemplateConfig {
  const defaults = DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE;
  const rawTable = raw?.tableConfig;
  const hasExplicitColumns = Array.isArray(rawTable?.columns) && rawTable.columns.length > 0;

  const visibleGradeColumns: Record<TeacherGradeRecordGradeColumnKey, boolean> = {
    ...DEFAULT_TEACHER_GRADE_RECORD_VISIBLE_COLUMNS,
  };
  for (const key of TEACHER_GRADE_RECORD_GRADE_COLUMN_KEYS) {
    if (rawTable?.visibleGradeColumns && typeof rawTable.visibleGradeColumns[key] === 'boolean') {
      visibleGradeColumns[key] = rawTable.visibleGradeColumns[key];
    }
  }

  const rawColsMap = new Map<TeacherGradeRecordColumnKey, TeacherGradeRecordColumnConfig>();
  if (Array.isArray(rawTable?.columns)) {
    for (const c of rawTable.columns) {
      if (c && c.key && !rawColsMap.has(c.key)) {
        rawColsMap.set(c.key, c);
      }
    }
  }

  const coreDefaultColumns = DEFAULT_TEACHER_GRADE_RECORD_COLUMNS.slice(0, 8);
  const optionalDefaultColumns = DEFAULT_TEACHER_GRADE_RECORD_COLUMNS.slice(8);

  // Preserve canonical core 8-column RTL structure, enforcing locked visibility on index & studentName
  const normalizedColumns: TeacherGradeRecordColumnConfig[] = coreDefaultColumns.map(
    (defCol) => {
      const existing = rawColsMap.get(defCol.key);
      const locked = isLockedTeacherGradeRecordColumn(defCol.key);
      const gradeKey = defCol.key as TeacherGradeRecordGradeColumnKey;
      const isVisible = locked
        ? true
        : rawTable?.visibleGradeColumns &&
          typeof rawTable.visibleGradeColumns[gradeKey] === 'boolean'
        ? rawTable.visibleGradeColumns[gradeKey]
        : typeof existing?.visible === 'boolean'
        ? existing.visible
        : true;

      if (!locked) {
        visibleGradeColumns[gradeKey] = isVisible;
      }

      const rawW = existing?.widthMm;
      const widthMm =
        typeof rawW === 'number' && Number.isFinite(rawW)
          ? Math.max(6, Math.min(90, Math.round(rawW * 10) / 10))
          : defCol.widthMm;

      return {
        id: existing?.id || defCol.id,
        key: defCol.key,
        label:
          typeof existing?.label === 'string' && existing.label.trim().length > 0
            ? existing.label
            : defCol.label,
        widthMm,
        isVerticalHeader:
          typeof existing?.isVerticalHeader === 'boolean'
            ? existing.isVerticalHeader
            : existing
            ? false
            : defCol.isVerticalHeader === true,
        verticalHeaderDirection:
          existing?.verticalHeaderDirection === 'opposite'
            ? 'opposite'
            : existing?.verticalHeaderDirection === 'normal'
            ? 'normal'
            : existing
            ? undefined
            : defCol.verticalHeaderDirection,
        align:
          existing?.align === 'right' || existing?.align === 'left' || existing?.align === 'center'
            ? existing.align
            : defCol.align,
        visible: locked ? true : isVisible,
        locked,
        bgColor: existing?.bgColor || undefined,
        textColor: existing?.textColor || undefined,
      };
    }
  );

  // Include all 3 additional columns (makeup, finalAfterMakeup, notes) for new default / missing columns,
  // while preserving legacy 8-column user templates that omitted them unless explicitly present or enabled.
  const optionalColumns = optionalDefaultColumns
    .map((defCol) => {
      const key = defCol.key as 'makeup' | 'finalAfterMakeup' | 'notes';
      const existing = rawColsMap.get(key);
      const explicitlyEnabled = rawTable?.visibleGradeColumns?.[key] === true;
      if (!existing && hasExplicitColumns && !explicitlyEnabled) {
        visibleGradeColumns[key] = false;
        return null;
      }

      const visible =
        typeof rawTable?.visibleGradeColumns?.[key] === 'boolean'
          ? rawTable.visibleGradeColumns[key]
          : existing
          ? existing.visible !== false
          : defCol.visible !== false;
      visibleGradeColumns[key] = visible;

      return {
        id: existing?.id || defCol.id,
        key,
        label:
          typeof existing?.label === 'string' && existing.label.trim()
            ? existing.label
            : defCol.label,
        widthMm:
          typeof existing?.widthMm === 'number' && Number.isFinite(existing.widthMm)
            ? Math.max(6, Math.min(90, Math.round(existing.widthMm * 10) / 10))
            : defCol.widthMm,
        isVerticalHeader:
          typeof existing?.isVerticalHeader === 'boolean'
            ? existing.isVerticalHeader
            : existing
            ? false
            : defCol.isVerticalHeader === true,
        verticalHeaderDirection:
          existing?.verticalHeaderDirection === 'opposite'
            ? ('opposite' as const)
            : existing?.verticalHeaderDirection === 'normal'
            ? ('normal' as const)
            : existing
            ? undefined
            : defCol.verticalHeaderDirection,
        align:
          existing?.align === 'right' || existing?.align === 'left' || existing?.align === 'center'
            ? existing.align
            : defCol.align,
        visible,
        locked: false,
        bgColor: existing?.bgColor || undefined,
        textColor: existing?.textColor || undefined,
      } as TeacherGradeRecordColumnConfig;
    })
    .filter((col): col is TeacherGradeRecordColumnConfig => Boolean(col));

  normalizedColumns.push(...optionalColumns);

  const normalizedRows = sanitizeTeacherGradeRecordRows(rawTable?.rows);
  const rowsScopeKey =
    typeof rawTable?.rowsScopeKey === 'string' && rawTable.rowsScopeKey.trim()
      ? rawTable.rowsScopeKey.trim()
      : undefined;

  const normalizedUniformGradeWidthMm =
    typeof rawTable?.uniformGradeColumnWidthMm === 'number' &&
    Number.isFinite(rawTable.uniformGradeColumnWidthMm)
      ? clampTeacherGradeRecordColumnWidthMm(rawTable.uniformGradeColumnWidthMm)
      : !raw || !rawTable
      ? (defaults.tableConfig?.uniformGradeColumnWidthMm ??
        DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM)
      : null;

  const normalizedTable: TeacherGradeRecordTableConfig = {
    columns: normalizedColumns,
    visibleGradeColumns,
    uniformGradeColumnWidthMm: normalizedUniformGradeWidthMm,
    ...(normalizedRows !== undefined ? { rows: normalizedRows } : {}),
    ...(rowsScopeKey ? { rowsScopeKey } : {}),
    tableWidthPercent:
      typeof rawTable?.tableWidthPercent === 'number' && Number.isFinite(rawTable.tableWidthPercent)
        ? Math.max(40, Math.min(100, Math.round(rawTable.tableWidthPercent * 10) / 10))
        : 100,
    tableHorizontalAlign:
      rawTable?.tableHorizontalAlign === 'right' || rawTable?.tableHorizontalAlign === 'left'
        ? rawTable.tableHorizontalAlign
        : 'center',
    headerRowHeightMm:
      typeof rawTable?.headerRowHeightMm === 'number' && Number.isFinite(rawTable.headerRowHeightMm)
        ? Math.max(8, Math.min(55, Math.round(rawTable.headerRowHeightMm * 10) / 10))
        : DEFAULT_TEACHER_RECORD_TABLE_HEADER_HEIGHT_MM,
    headerTextWrap: rawTable?.headerTextWrap !== false,
    verticalHeaderDirection:
      rawTable?.verticalHeaderDirection === 'opposite'
        ? 'opposite'
        : rawTable?.verticalHeaderDirection === 'normal'
        ? 'normal'
        : rawTable
        ? 'normal'
        : (defaults.tableConfig?.verticalHeaderDirection ?? 'opposite'),
    tableFontFamily: rawTable
      ? rawTable.tableFontFamily || null
      : (defaults.tableConfig?.tableFontFamily ?? 'Times New Roman'),
    tableBaseFontSizePt:
      typeof rawTable?.tableBaseFontSizePt === 'number' &&
      Number.isFinite(rawTable.tableBaseFontSizePt)
        ? Math.max(5.5, Math.min(16, Math.round(rawTable.tableBaseFontSizePt * 10) / 10))
        : rawTable
        ? null
        : (defaults.tableConfig?.tableBaseFontSizePt ?? 14),
    headerFontSizePt:
      typeof rawTable?.headerFontSizePt === 'number' && Number.isFinite(rawTable.headerFontSizePt)
        ? Math.max(5.5, Math.min(16, Math.round(rawTable.headerFontSizePt * 10) / 10))
        : rawTable
        ? null
        : (defaults.tableConfig?.headerFontSizePt ?? 10.5),
    indexFontSizePt:
      typeof rawTable?.indexFontSizePt === 'number' && Number.isFinite(rawTable.indexFontSizePt)
        ? Math.max(5.5, Math.min(16, Math.round(rawTable.indexFontSizePt * 10) / 10))
        : null,
    studentNameFontSizePt:
      typeof rawTable?.studentNameFontSizePt === 'number' &&
      Number.isFinite(rawTable.studentNameFontSizePt)
        ? Math.max(5.5, Math.min(16, Math.round(rawTable.studentNameFontSizePt * 10) / 10))
        : null,
    autoFitStudentName: rawTable?.autoFitStudentName !== false,
    gradeFontSizePt:
      typeof rawTable?.gradeFontSizePt === 'number' && Number.isFinite(rawTable.gradeFontSizePt)
        ? Math.max(5.5, Math.min(16, Math.round(rawTable.gradeFontSizePt * 10) / 10))
        : null,
    bodyRowHeightMode: rawTable?.bodyRowHeightMode === 'uniform' ? 'uniform' : 'auto',
    uniformRowHeightMm:
      typeof rawTable?.uniformRowHeightMm === 'number' && Number.isFinite(rawTable.uniformRowHeightMm)
        ? Math.max(4, Math.min(30, Math.round(rawTable.uniformRowHeightMm * 10) / 10))
        : 6.5,
    customRowHeightsMm:
      rawTable?.customRowHeightsMm && typeof rawTable.customRowHeightsMm === 'object'
        ? { ...rawTable.customRowHeightsMm }
        : undefined,
    showStatusTones: rawTable?.showStatusTones === true,
  };

  return {
    elements: Array.isArray(raw?.elements)
      ? JSON.parse(JSON.stringify(raw.elements))
      : JSON.parse(JSON.stringify(defaults.elements)),
    designMarginsMm: normalizeTeacherGradeRecordDesignMargins(raw?.designMarginsMm),
    headerHeightPercent:
      typeof raw?.headerHeightPercent === 'number' && Number.isFinite(raw.headerHeightPercent)
        ? raw.headerHeightPercent
        : DEFAULT_TEACHER_RECORD_HEADER_HEIGHT_PERCENT,
    footerHeightPercent:
      typeof raw?.footerHeightPercent === 'number' && Number.isFinite(raw.footerHeightPercent)
        ? raw.footerHeightPercent
        : DEFAULT_TEACHER_RECORD_FOOTER_HEIGHT_PERCENT,
    tableHeaderBgColor: raw?.tableHeaderBgColor?.trim() || DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR,
    tableHeaderTextColor:
      raw?.tableHeaderTextColor?.trim() || DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR,
    tableConfig: normalizedTable,
    lastUpdated: raw?.lastUpdated,
    version: raw?.version || 1,
  };
}

export function resolveTeacherGradeRecordVisibleColumns(
  config?: Partial<TeacherGradeRecordTemplateConfig> | null
): TeacherGradeRecordColumnConfig[] {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const cols = normalized.tableConfig!.columns;
  const visMap = normalized.tableConfig!.visibleGradeColumns;

  return cols.filter((col) => {
    if (isLockedTeacherGradeRecordColumn(col.key)) return true;
    const gradeKey = col.key as TeacherGradeRecordGradeColumnKey;
    return visMap[gradeKey] !== false;
  });
}

export function setTeacherGradeRecordColumnVisibility(
  config: TeacherGradeRecordTemplateConfig,
  key: TeacherGradeRecordColumnKey,
  visible: boolean
): TeacherGradeRecordTemplateConfig {
  if (isLockedTeacherGradeRecordColumn(key)) {
    return normalizeTeacherGradeRecordTemplate(config);
  }
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const gradeKey = key as TeacherGradeRecordGradeColumnKey;
  const nextVisibleMap = {
    ...normalized.tableConfig!.visibleGradeColumns,
    [gradeKey]: visible,
  };
  const nextColumns = normalized.tableConfig!.columns.map((col) =>
    col.key === key ? { ...col, visible } : col
  );
  return {
    ...normalized,
    tableConfig: {
      ...normalized.tableConfig!,
      visibleGradeColumns: nextVisibleMap,
      columns: nextColumns,
    },
  };
}

export function showAllTeacherGradeRecordColumns(
  config: TeacherGradeRecordTemplateConfig
): TeacherGradeRecordTemplateConfig {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const nextVisibleMap = {
    ...DEFAULT_TEACHER_GRADE_RECORD_VISIBLE_COLUMNS,
    ...Object.fromEntries(
      normalized.tableConfig!.columns
        .filter((col) => !isLockedTeacherGradeRecordColumn(col.key))
        .map((col) => [col.key, true])
    ),
  } as Record<TeacherGradeRecordGradeColumnKey, boolean>;
  const nextColumns = normalized.tableConfig!.columns.map((col) => ({
    ...col,
    visible: true,
  }));
  return {
    ...normalized,
    tableConfig: {
      ...normalized.tableConfig!,
      visibleGradeColumns: nextVisibleMap,
      columns: nextColumns,
    },
  };
}

/**
 * Applies a unified width (mm) across all 8 grade columns at once, overwriting any prior
 * independent overrides on those columns while leaving index, studentName, and notes untouched.
 */
export function applyUnifiedTeacherGradeRecordColumnWidth(
  config: TeacherGradeRecordTemplateConfig,
  widthMm: number
): TeacherGradeRecordTemplateConfig {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const clampedWidth = clampTeacherGradeRecordColumnWidthMm(widthMm);
  const nextColumns = normalized.tableConfig!.columns.map((col) =>
    isTeacherGradeRecordGradeWidthControlledColumn(col.key)
      ? { ...col, widthMm: clampedWidth }
      : col
  );
  return {
    ...normalized,
    tableConfig: {
      ...normalized.tableConfig!,
      uniformGradeColumnWidthMm: clampedWidth,
      columns: nextColumns,
    },
  };
}

/**
 * Updates a single column's width (mm) independently without modifying any sibling column
 * or the stored uniformGradeColumnWidthMm value.
 */
export function setIndependentTeacherGradeRecordColumnWidth(
  config: TeacherGradeRecordTemplateConfig,
  key: TeacherGradeRecordColumnKey,
  widthMm: number
): TeacherGradeRecordTemplateConfig {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const clampedWidth = clampTeacherGradeRecordColumnWidthMm(widthMm);
  const nextColumns = normalized.tableConfig!.columns.map((col) =>
    col.key === key ? { ...col, widthMm: clampedWidth } : col
  );
  return {
    ...normalized,
    tableConfig: {
      ...normalized.tableConfig!,
      columns: nextColumns,
    },
  };
}

/**
 * Resets the unified grade column width setting and restores default widths for the
 * unifiable grade columns only (preserving index, studentName, and notes widths).
 */
export function resetUnifiedTeacherGradeRecordColumnWidths(
  config: TeacherGradeRecordTemplateConfig
): TeacherGradeRecordTemplateConfig {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const defaultWidthMap: Partial<Record<TeacherGradeRecordColumnKey, number>> = {
    term1: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    midterm: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    term2: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    yearly: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    finalExam: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    final: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    makeup: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
    finalAfterMakeup: DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
  };
  const nextColumns = normalized.tableConfig!.columns.map((col) =>
    isTeacherGradeRecordGradeWidthControlledColumn(col.key)
      ? {
          ...col,
          widthMm:
            defaultWidthMap[col.key] ?? DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
        }
      : col
  );
  return {
    ...normalized,
    tableConfig: {
      ...normalized.tableConfig!,
      uniformGradeColumnWidthMm: null,
      columns: nextColumns,
    },
  };
}

export function resolveTeacherGradeRecordZoneHeights(
  config?: Partial<TeacherGradeRecordTemplateConfig> | null
): {
  headerHeightPercent: number;
  footerHeightPercent: number;
  middleHeightPercent: number;
  footerTopPercent: number;
} {
  const minH = 8;
  const minF = 6;
  const minM = 20;
  const rawHeader =
    typeof config?.headerHeightPercent === 'number' && Number.isFinite(config.headerHeightPercent)
      ? config.headerHeightPercent
      : DEFAULT_TEACHER_RECORD_HEADER_HEIGHT_PERCENT;
  const rawFooter =
    typeof config?.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
      ? config.footerHeightPercent
      : DEFAULT_TEACHER_RECORD_FOOTER_HEIGHT_PERCENT;

  const maxHeader = 100 - minM - minF;
  const headerHeightPercent =
    Math.round(Math.max(minH, Math.min(maxHeader, rawHeader)) * 10) / 10;

  const maxFooter = 100 - minM - headerHeightPercent;
  const footerHeightPercent =
    Math.round(Math.max(minF, Math.min(maxFooter, rawFooter)) * 10) / 10;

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

export interface ResolvedTeacherGradeRecordTableMetrics {
  availableWidthMm: number;
  tableWidthPercent: number;
  effectiveTableWidthMm: number;
  tableHorizontalAlign: 'center' | 'right' | 'left';
  middleZoneHeightMm: number;
  allColumns: TeacherGradeRecordColumnConfig[];
  visibleColumns: TeacherGradeRecordColumnConfig[];
  uniformGradeColumnWidthMm: number | null;
  effectiveColumnWidthsMm: Record<TeacherGradeRecordColumnKey, number>;
  columnWidthsPercent: Record<TeacherGradeRecordColumnKey, number>;
  totalRequestedWidthMm: number;
  isWidthOverflowScaled: boolean;
  desiredHeaderMm: number;
  effectiveHeaderMm: number;
  isHeaderOverflowScaled: boolean;
  availableBodyMm: number;
  bodyMode: 'auto' | 'uniform';
  uniformRowHeightMm: number;
}

export function resolveTeacherGradeRecordTableMetrics(
  config: Partial<TeacherGradeRecordTemplateConfig> | null | undefined,
  paperSize: PaperSize = 'A4',
  orientation: 'portrait' | 'landscape' = 'portrait'
): ResolvedTeacherGradeRecordTableMetrics {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const tc = normalized.tableConfig!;
  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');
  const designMargins = normalizeTeacherGradeRecordDesignMargins(normalized.designMarginsMm);

  const availableWidthMm =
    Math.round(
      Math.max(80, dims.widthMm - designMargins.left - designMargins.right - 2) * 10
    ) / 10;
  const innerSheetHeightMm = Math.max(
    40,
    dims.heightMm - designMargins.top - designMargins.bottom - 1.5
  );
  const { middleHeightPercent } = resolveTeacherGradeRecordZoneHeights(normalized);
  const middleZoneHeightMm =
    Math.round(Math.max(20, innerSheetHeightMm * (middleHeightPercent / 100)) * 10) / 10;

  const allColumns = tc.columns;
  const visibleColumns = resolveTeacherGradeRecordVisibleColumns(normalized);

  let totalRequestedWidthMm = 0;
  visibleColumns.forEach((col) => {
    totalRequestedWidthMm += Math.max(5, Number(col.widthMm) || 15);
  });
  totalRequestedWidthMm = Math.round(totalRequestedWidthMm * 10) / 10;

  const tableWidthPercent = tc.tableWidthPercent ?? 100;
  const tableHorizontalAlign = tc.tableHorizontalAlign ?? 'center';
  const effectiveTableWidthMm =
    Math.round(availableWidthMm * (tableWidthPercent / 100) * 10) / 10;

  const isWidthOverflowScaled = totalRequestedWidthMm > effectiveTableWidthMm + 0.5;

  const columnWidthsPercent = {
    index: 0,
    studentName: 0,
    term1: 0,
    midterm: 0,
    term2: 0,
    yearly: 0,
    finalExam: 0,
    final: 0,
    makeup: 0,
    finalAfterMakeup: 0,
    notes: 0,
  } as Record<TeacherGradeRecordColumnKey, number>;

  const effectiveColumnWidthsMm = {
    index: 0,
    studentName: 0,
    term1: 0,
    midterm: 0,
    term2: 0,
    yearly: 0,
    finalExam: 0,
    final: 0,
    makeup: 0,
    finalAfterMakeup: 0,
    notes: 0,
  } as Record<TeacherGradeRecordColumnKey, number>;

  visibleColumns.forEach((col) => {
    const w = Math.max(5, Number(col.widthMm) || 15);
    const pct =
      totalRequestedWidthMm > 0
        ? (w / totalRequestedWidthMm) * 100
        : 100 / Math.max(1, visibleColumns.length);
    columnWidthsPercent[col.key] = Math.round(pct * 1000) / 1000;
    effectiveColumnWidthsMm[col.key] =
      Math.round(effectiveTableWidthMm * (pct / 100) * 10) / 10;
  });

  const desiredHeaderMm = tc.headerRowHeightMm ?? DEFAULT_TEACHER_RECORD_TABLE_HEADER_HEIGHT_MM;
  const maxHeaderMm = Math.max(8, middleZoneHeightMm * 0.5);
  const effectiveHeaderMm = Math.round(Math.min(desiredHeaderMm, maxHeaderMm) * 10) / 10;
  const isHeaderOverflowScaled = desiredHeaderMm > maxHeaderMm + 0.2;

  const availableBodyMm = Math.max(8, Math.round((middleZoneHeightMm - effectiveHeaderMm) * 10) / 10);
  const bodyMode = tc.bodyRowHeightMode === 'uniform' ? 'uniform' : 'auto';
  const uniformRowHeightMm = tc.uniformRowHeightMm ?? 6.5;

  return {
    availableWidthMm,
    tableWidthPercent,
    effectiveTableWidthMm,
    tableHorizontalAlign,
    middleZoneHeightMm,
    allColumns,
    visibleColumns,
    uniformGradeColumnWidthMm: tc.uniformGradeColumnWidthMm ?? null,
    effectiveColumnWidthsMm,
    columnWidthsPercent,
    totalRequestedWidthMm,
    isWidthOverflowScaled,
    desiredHeaderMm,
    effectiveHeaderMm,
    isHeaderOverflowScaled,
    availableBodyMm,
    bodyMode,
    uniformRowHeightMm,
  };
}

export interface TeacherGradeRecordPageSlice<T = TeacherGradeRecordRowData> {
  pageIndex: number;
  totalPages: number;
  rows: T[];
  rowHeightsMm: number[];
  headerHeightPercentOfTable: number;
  rowHeightsPercentOfTable: number[];
  fillsFullMiddleZone: boolean;
  totalTableHeightMm: number;
}

export function paginateTeacherGradeRecordRows<
  T extends { student: { id: string } } = TeacherGradeRecordRowData,
>(
  rows: T[],
  config: Partial<TeacherGradeRecordTemplateConfig> | null | undefined,
  metrics: ResolvedTeacherGradeRecordTableMetrics
): TeacherGradeRecordPageSlice<T>[] {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const customMap = normalized.tableConfig?.customRowHeightsMm || {};
  const availableBodyMm = Math.max(8, metrics.availableBodyMm);
  const effectiveHeaderMm = metrics.effectiveHeaderMm;
  const middleZoneHeightMm = metrics.middleZoneHeightMm;

  if (rows.length === 0) {
    const emptyBodyMm = Math.min(18, availableBodyMm);
    const totalTableHeightMm = Math.round((effectiveHeaderMm + emptyBodyMm) * 10) / 10;
    const fills = Math.abs(middleZoneHeightMm - totalTableHeightMm) < 0.3;
    const denom = fills ? middleZoneHeightMm : Math.max(1, totalTableHeightMm);
    return [
      {
        pageIndex: 0,
        totalPages: 1,
        rows: [],
        rowHeightsMm: [emptyBodyMm],
        headerHeightPercentOfTable: (effectiveHeaderMm / denom) * 100,
        rowHeightsPercentOfTable: [(emptyBodyMm / denom) * 100],
        fillsFullMiddleZone: fills,
        totalTableHeightMm,
      },
    ];
  }

  const getCustomHeight = (row: T): number | null => {
    const ext = row as T & { _rowId?: string; _heightMm?: number | null };
    if (typeof ext._heightMm === 'number' && Number.isFinite(ext._heightMm)) {
      return Math.max(4, Math.min(35, ext._heightMm));
    }
    const direct = ext._rowId ? customMap[ext._rowId] : undefined;
    if (typeof direct === 'number' && Number.isFinite(direct)) {
      return Math.max(4, Math.min(35, direct));
    }
    const val = customMap[row.student.id];
    return typeof val === 'number' && Number.isFinite(val)
      ? Math.max(4, Math.min(35, val))
      : null;
  };

  const pageChunks: Array<{ rows: T[]; heightsMm: number[]; fillsFull: boolean }> = [];

  if (metrics.bodyMode === 'auto') {
    const minAutoRowMm = 5.6;
    const avgHeightIfSingle = availableBodyMm / rows.length;
    const hasCustom = rows.some((r) => getCustomHeight(r) !== null);

    if (!hasCustom && avgHeightIfSingle >= minAutoRowMm) {
      // Single page fits comfortably and fills middle zone proportionally
      const clampedRowMm = Math.min(13, avgHeightIfSingle);
      const fillsFull = avgHeightIfSingle <= 13.05;
      pageChunks.push({
        rows,
        heightsMm: Array(rows.length).fill(clampedRowMm),
        fillsFull,
      });
    } else {
      // Multi-page auto packing at comfortable readable row height
      const targetRowMm = hasCustom
        ? 6.5
        : Math.max(minAutoRowMm, Math.min(8.5, availableBodyMm / Math.max(1, Math.floor(availableBodyMm / minAutoRowMm))));
      let currentRows: T[] = [];
      let currentHeights: number[] = [];
      let usedMm = 0;

      for (const r of rows) {
        const h = Math.min(availableBodyMm, getCustomHeight(r) ?? targetRowMm);
        if (currentRows.length > 0 && usedMm + h > availableBodyMm + 0.15) {
          pageChunks.push({
            rows: currentRows,
            heightsMm: currentHeights,
            fillsFull: Math.abs(availableBodyMm - usedMm) < 0.35,
          });
          currentRows = [r];
          currentHeights = [h];
          usedMm = h;
        } else {
          currentRows.push(r);
          currentHeights.push(h);
          usedMm += h;
        }
      }
      if (currentRows.length > 0) {
        pageChunks.push({
          rows: currentRows,
          heightsMm: currentHeights,
          fillsFull: Math.abs(availableBodyMm - usedMm) < 0.35,
        });
      }
    }
  } else {
    // Uniform manual mode uses the global height, while explicit per-row overrides take precedence.
    let currentRows: T[] = [];
    let currentHeights: number[] = [];
    let usedMm = 0;

    for (const r of rows) {
      const h = Math.min(availableBodyMm, getCustomHeight(r) ?? metrics.uniformRowHeightMm);
      if (currentRows.length > 0 && usedMm + h > availableBodyMm + 0.15) {
        pageChunks.push({
          rows: currentRows,
          heightsMm: currentHeights,
          fillsFull: Math.abs(availableBodyMm - usedMm) < 0.35,
        });
        currentRows = [r];
        currentHeights = [h];
        usedMm = h;
      } else {
        currentRows.push(r);
        currentHeights.push(h);
        usedMm += h;
      }
    }
    if (currentRows.length > 0) {
      pageChunks.push({
        rows: currentRows,
        heightsMm: currentHeights,
        fillsFull: Math.abs(availableBodyMm - usedMm) < 0.35,
      });
    }
  }

  const totalPages = pageChunks.length;
  return pageChunks.map((chunk, pageIndex) => {
    const bodySum = chunk.heightsMm.reduce((a, b) => a + b, 0);
    const totalTableHeightMm = Math.round((effectiveHeaderMm + bodySum) * 10) / 10;
    const denom = chunk.fillsFull ? middleZoneHeightMm : Math.max(1, totalTableHeightMm);
    return {
      pageIndex,
      totalPages,
      rows: chunk.rows,
      rowHeightsMm: chunk.heightsMm,
      headerHeightPercentOfTable: (effectiveHeaderMm / denom) * 100,
      rowHeightsPercentOfTable: chunk.heightsMm.map((h) => (h / denom) * 100),
      fillsFullMiddleZone: chunk.fillsFull,
      totalTableHeightMm,
    };
  });
}

export interface TeacherGradeRecordOverflowReport {
  hasOverflow: boolean;
  overflowingElementIds: string[];
  tableWidthOverflow: boolean;
  tableHeightOverflow: boolean;
  reasons: string[];
}

export function detectTeacherGradeRecordOverflow(
  config: Partial<TeacherGradeRecordTemplateConfig> | null | undefined,
  paperSize: PaperSize = 'A4',
  orientation: 'portrait' | 'landscape' = 'portrait'
): TeacherGradeRecordOverflowReport {
  const normalized = normalizeTeacherGradeRecordTemplate(config);
  const visibleElements = (normalized.elements || []).filter((el) => el.visible !== false);
  const overflowingElementIds = visibleElements
    .filter(
      (el) =>
        el.x < -0.1 ||
        el.y < -0.1 ||
        el.x + el.width > 100.1 ||
        el.y + el.height > 100.1
    )
    .map((el) => el.id);

  const metrics = resolveTeacherGradeRecordTableMetrics(normalized, paperSize, orientation);
  const tableWidthOverflow = metrics.isWidthOverflowScaled;
  const tableHeightOverflow = metrics.isHeaderOverflowScaled;

  const reasons: string[] = [];
  if (overflowingElementIds.length > 0) {
    reasons.push(
      `يوجد ${overflowingElementIds.length} ${overflowingElementIds.length === 1 ? 'عنصر يتجاوز' : 'عناصر تتجاوز'} حدود الورقة الحالية`
    );
  }
  if (tableWidthOverflow) {
    reasons.push(
      `مجموع عرض الأعمدة الظاهرة (${metrics.totalRequestedWidthMm} مم) يتجاوز عرض الجدول المتاح (${metrics.effectiveTableWidthMm} مم) — يتم التناسب تلقائياً`
    );
  }
  if (tableHeightOverflow) {
    reasons.push('ارتفاع صف العناوين يتجاوز الحد الأقصى للمنطقة الوسطى');
  }

  return {
    hasOverflow: overflowingElementIds.length > 0 || tableWidthOverflow || tableHeightOverflow,
    overflowingElementIds,
    tableWidthOverflow,
    tableHeightOverflow,
    reasons,
  };
}

export interface TeacherGradeRecordRowData {
  student: Student;
  index: number;
  gradeRecord?: GradeRecord;
  term1Score: number | null;
  midtermScore: number | null;
  term2Score: number | null;
  termYearlyScore: number | null;
  finalExamScore: number | null;
  finalScore: number | null;
  secondRoundScore?: number | null;
  secondRoundFinalScore?: number | null;
  rawFinalScore: number | null;
  isGeneralExempt: boolean;
  isIndividualExempt: boolean;
  isDecisionGranted: boolean;
}

export interface TeacherGradeRecordEffectiveRow extends TeacherGradeRecordRowData {
  _rowId: string;
  _isCustomRow?: boolean;
  _displayName?: string;
  _customIndex?: string;
  _heightMm?: number | null;
  _bgColor?: string;
  _textColor?: string;
  _customCells?: Partial<Record<TeacherGradeRecordColumnKey, string>>;
}

const VALID_TGR_COL_KEYS = new Set<TeacherGradeRecordColumnKey>([
  'index',
  'studentName',
  'term1',
  'midterm',
  'term2',
  'yearly',
  'finalExam',
  'final',
]);

export function sanitizeTeacherGradeRecordRows(
  rawRows: unknown
): TeacherGradeRecordRowConfig[] | undefined {
  if (!Array.isArray(rawRows)) return undefined;
  const result: TeacherGradeRecordRowConfig[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const item = rawRows[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rowType: 'student' | 'custom' = rec.rowType === 'custom' ? 'custom' : 'student';
    const id =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim()
        : `tgr-row-${i + 1}`;
    const studentId =
      rowType === 'student' && typeof rec.studentId === 'string' && rec.studentId.trim()
        ? rec.studentId.trim()
        : undefined;
    const studentName = typeof rec.studentName === 'string' ? rec.studentName : undefined;
    const label = typeof rec.label === 'string' ? rec.label : studentName;
    const customIndex = typeof rec.customIndex === 'string' ? rec.customIndex : undefined;
    const heightMm =
      typeof rec.heightMm === 'number' && Number.isFinite(rec.heightMm)
        ? Math.max(4, Math.min(35, Math.round(rec.heightMm * 10) / 10))
        : null;
    const bgColor =
      typeof rec.bgColor === 'string' && rec.bgColor.trim() ? rec.bgColor.trim() : undefined;
    const textColor =
      typeof rec.textColor === 'string' && rec.textColor.trim()
        ? rec.textColor.trim()
        : undefined;

    let customCells: Partial<Record<TeacherGradeRecordColumnKey, string>> | undefined;
    if (rec.customCells && typeof rec.customCells === 'object') {
      const cleanCells: Partial<Record<TeacherGradeRecordColumnKey, string>> = {};
      for (const [k, v] of Object.entries(rec.customCells as Record<string, unknown>)) {
        if (VALID_TGR_COL_KEYS.has(k as TeacherGradeRecordColumnKey) && typeof v === 'string') {
          cleanCells[k as TeacherGradeRecordColumnKey] = v;
        }
      }
      if (Object.keys(cleanCells).length > 0) {
        customCells = cleanCells;
      }
    }

    result.push({
      id,
      rowType,
      ...(studentId ? { studentId } : {}),
      ...(studentName !== undefined ? { studentName } : {}),
      ...(label !== undefined ? { label } : {}),
      ...(customIndex !== undefined ? { customIndex } : {}),
      ...(heightMm !== null ? { heightMm } : {}),
      ...(bgColor ? { bgColor } : {}),
      ...(textColor ? { textColor } : {}),
      ...(customCells ? { customCells } : {}),
    });
  }
  return result;
}

export function extractDefaultTeacherGradeRecordRows(
  baseRows: TeacherGradeRecordRowData[]
): TeacherGradeRecordRowConfig[] {
  return baseRows.map((row) => ({
    id: row.student.id,
    rowType: 'student' as const,
    studentId: row.student.id,
    studentName: row.student.name,
    label: row.student.name,
  }));
}

export function resolveTeacherGradeRecordEffectiveRows(
  baseRows: TeacherGradeRecordRowData[],
  config?: Partial<TeacherGradeRecordTemplateConfig> | null,
  currentScopeKey?: string
): TeacherGradeRecordEffectiveRow[] {
  const tc = config?.tableConfig;
  const customRows = tc?.rows;

  if (!Array.isArray(customRows)) {
    return baseRows.map((r, i) => ({
      ...r,
      index: i + 1,
      _rowId: r.student.id,
      _displayName: r.student.name,
    }));
  }

  const baseById = new Map<string, TeacherGradeRecordRowData>();
  baseRows.forEach((r) => baseById.set(r.student.id, r));

  const scopeMatches =
    !tc?.rowsScopeKey ||
    !currentScopeKey ||
    tc.rowsScopeKey === currentScopeKey ||
    customRows.some((rc) => rc.rowType === 'student' && rc.studentId && baseById.has(rc.studentId));

  if (!scopeMatches) {
    const normalRows: TeacherGradeRecordEffectiveRow[] = baseRows.map((r, i) => ({
      ...r,
      index: i + 1,
      _rowId: r.student.id,
      _displayName: r.student.name,
    }));
    const appendedCustomRows: TeacherGradeRecordEffectiveRow[] = customRows
      .filter((rc) => rc.rowType === 'custom')
      .map((rc, idx) => ({
        student: {
          id: rc.id,
          name: rc.label || '',
          seatNumber: normalRows.length + idx + 1,
          academicYearId: '',
          classId: '',
          sectionId: '',
          status: 'regular',
        },
        index: normalRows.length + idx + 1,
        term1Score: null,
        midtermScore: null,
        term2Score: null,
        termYearlyScore: null,
        finalExamScore: null,
        finalScore: null,
        rawFinalScore: null,
        isGeneralExempt: false,
        isIndividualExempt: false,
        isDecisionGranted: false,
        _rowId: rc.id,
        _isCustomRow: true,
        _displayName: rc.label ?? '',
        _customIndex: rc.customIndex,
        _heightMm: rc.heightMm ?? null,
        _bgColor: rc.bgColor,
        _textColor: rc.textColor,
        _customCells: rc.customCells,
      }));
    return [...normalRows, ...appendedCustomRows];
  }

  return customRows.map((rc, idx) => {
    const matched = rc.rowType === 'student' && rc.studentId ? baseById.get(rc.studentId) : undefined;
    if (matched) {
      return {
        ...matched,
        index: idx + 1,
        _rowId: rc.id,
        _isCustomRow: false,
        _displayName: rc.label !== undefined ? rc.label : matched.student.name,
        _customIndex: rc.customIndex,
        _heightMm: rc.heightMm ?? null,
        _bgColor: rc.bgColor,
        _textColor: rc.textColor,
        _customCells: rc.customCells,
      };
    }

    const fallbackName = rc.label !== undefined ? rc.label : rc.studentName || '';
    return {
      student: {
        id: rc.id,
        name: fallbackName,
        seatNumber: idx + 1,
        academicYearId: '',
        classId: '',
        sectionId: '',
        status: 'regular',
      },
      index: idx + 1,
      term1Score: null,
      midtermScore: null,
      term2Score: null,
      termYearlyScore: null,
      finalExamScore: null,
      finalScore: null,
      rawFinalScore: null,
      isGeneralExempt: false,
      isIndividualExempt: false,
      isDecisionGranted: false,
      _rowId: rc.id,
      _isCustomRow: true,
      _displayName: fallbackName,
      _customIndex: rc.customIndex,
      _heightMm: rc.heightMm ?? null,
      _bgColor: rc.bgColor,
      _textColor: rc.textColor,
      _customCells: rc.customCells,
    };
  });
}

export function buildTeacherGradeRecordEvaluationMap(params: {
  students: Student[];
  academicYearId: string;
  classId: string;
  sectionId: string;
  classSubjects: Subject[];
  grades: Record<string, GradeRecord>;
  decisionSettings: AcademicYearDecisionSettings | null;
  roundingRule: AppSettings['roundingRule'];
  decisionGrants: Record<string, DecisionGrantRecord>;
  exemptionSettings?: ExemptionSettings;
  isFinalClass: boolean;
  buildGradeKeyFn: (
    academicYearId: string,
    classId: string,
    sectionId: string,
    subjectId: string,
    studentId: string
  ) => string;
}): Record<string, StudentComprehensiveEvaluation> {
  const {
    students,
    academicYearId,
    classId,
    sectionId,
    classSubjects,
    grades,
    decisionSettings,
    roundingRule,
    decisionGrants,
    exemptionSettings,
    isFinalClass,
    buildGradeKeyFn,
  } = params;

  if (!academicYearId || !classId || !decisionSettings || classSubjects.length === 0) {
    return {};
  }

  const map: Record<string, StudentComprehensiveEvaluation> = {};
  students.forEach((student) => {
    const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
    classSubjects.forEach((sub) => {
      const key = buildGradeKeyFn(academicYearId, classId, sectionId, sub.id, student.id);
      studentGradesBySubject[sub.id] = grades[key];
    });
    map[student.id] = evaluateStudentAcademicYearDecisions(
      student,
      classSubjects,
      studentGradesBySubject,
      decisionSettings,
      roundingRule,
      decisionGrants,
      exemptionSettings,
      isFinalClass
    );
  });
  return map;
}

export function buildTeacherGradeRecordRow(params: {
  student: Student;
  index: number;
  subjectId: string;
  gradeRecord?: GradeRecord;
  evaluation?: StudentComprehensiveEvaluation;
  roundingRule: AppSettings['roundingRule'];
  isFinalClass: boolean;
  decisionGrant?: DecisionGrantRecord;
  schoolClass?: SchoolClass;
}): TeacherGradeRecordRowData {
  const {
    student,
    index,
    subjectId,
    gradeRecord,
    evaluation,
    roundingRule,
    isFinalClass,
    decisionGrant,
    schoolClass,
  } = params;

  const resolvedFinalClass = schoolClass ? schoolClass.classType === 'final' : isFinalClass;
  const subEval = evaluation?.subjects[subjectId];
  const isGeneralExempt = Boolean(evaluation?.isGeneralExempt || subEval?.isGeneralExempt);
  const isIndividualExempt = Boolean(subEval?.isIndividualExempt);

  const term1Score = gradeRecord?.term1Score ?? null;
  const midtermScore = gradeRecord?.midtermScore ?? null;
  const term2Score = gradeRecord?.term2Score ?? null;
  const termYearlyScore =
    gradeRecord?.termYearlyScore ??
    calculateTermYearlyScore(term1Score, midtermScore, term2Score, roundingRule);
  const finalExamScore = gradeRecord?.finalExamScore ?? null;

  const rawFinalScore =
    isGeneralExempt || isIndividualExempt
      ? null
      : (subEval?.rawFinalScore ??
        gradeRecord?.finalScore ??
        calculateFinalScore(termYearlyScore, finalExamScore, roundingRule, resolvedFinalClass));

  const computedEffectiveFinal =
    isGeneralExempt || isIndividualExempt
      ? null
      : decisionGrant
      ? decisionGrant.finalScoreAfterDecision
      : (subEval?.effectiveFinalScore ?? rawFinalScore);

  const isDecisionGranted = Boolean(
    !isGeneralExempt &&
      !isIndividualExempt &&
      rawFinalScore !== null &&
      computedEffectiveFinal !== null &&
      ((subEval?.primaryAssistanceApplied && subEval.primaryAssistanceApplied > 0) || decisionGrant) &&
      computedEffectiveFinal !== rawFinalScore
  );

  return {
    student,
    index,
    gradeRecord,
    term1Score,
    midtermScore,
    term2Score,
    termYearlyScore,
    finalExamScore,
    finalScore: computedEffectiveFinal,
    secondRoundScore: gradeRecord?.secondRoundScore ?? null,
    secondRoundFinalScore: gradeRecord?.secondRoundFinalScore ?? subEval?.secondRoundFinalScore ?? null,
    rawFinalScore,
    isGeneralExempt,
    isIndividualExempt,
    isDecisionGranted,
  };
}
