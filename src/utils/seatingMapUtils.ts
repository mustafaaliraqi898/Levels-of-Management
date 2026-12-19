import { SchoolClass, Section, Student } from '../types';
import { filterClassesByAcademicYear } from './academicYearUtils';
import { compareStudentsWithinSection, getSectionStudentKey } from './adminSequenceUtils';
import {
  EXAM_SLIP_NUMBERING_LABELS,
  ExamSlipNumberingMode,
  getStudentsForAcademicYear,
} from './examSlipsUtils';
import { getPaperDimensionsMm } from '../services/printService';

export type SeatingPaperSize = 'A4' | 'A3' | 'Letter';
export type SeatingOrientation = 'portrait' | 'landscape';
export type SeatingTextAlign = 'right' | 'center' | 'left';
export type SeatingVerticalAlign = 'flex-start' | 'center' | 'flex-end';
export type SeatingSeqPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export type SeatingFontFamily = 'Zahra Arabic' | 'Almarai' | 'Cairo' | 'Tajawal' | 'Amiri';

export { EXAM_SLIP_NUMBERING_LABELS };
export type { ExamSlipNumberingMode };

export const SEATING_MAP_STORAGE_KEY = 'school_grades_seating_map_v1';

export const SEATING_FONT_OPTIONS: Array<{
  id: SeatingFontFamily;
  label: string;
  cssFamily: string;
}> = [
  {
    id: 'Zahra Arabic',
    label: 'زهرة عربي (مدمج)',
    cssFamily: "'Zahra Arabic', 'Almarai', 'Cairo', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Almarai',
    label: 'المراعي (Almarai)',
    cssFamily: "'Almarai', 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Cairo',
    label: 'القاهرة (Cairo)',
    cssFamily: "'Cairo', 'Almarai', 'Tajawal', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Tajawal',
    label: 'تجول (Tajawal)',
    cssFamily: "'Tajawal', 'Almarai', 'Cairo', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Amiri',
    label: 'أميري (Amiri)',
    cssFamily: "'Amiri', 'Zahra Arabic', 'Cairo', Georgia, serif",
  },
];

export function resolveSeatingFontCss(fontFamily: SeatingFontFamily | string | undefined): string {
  const match = SEATING_FONT_OPTIONS.find((f) => f.id === fontFamily);
  return match ? match.cssFamily : SEATING_FONT_OPTIONS[0].cssFamily;
}

export const SEATING_PAPER_SIZE_OPTIONS: Array<{
  id: SeatingPaperSize;
  label: string;
  dimensionsLabel: string;
}> = [
  { id: 'A4', label: 'A4', dimensionsLabel: '210 × 297 مم' },
  { id: 'A3', label: 'A3', dimensionsLabel: '297 × 420 مم' },
  { id: 'Letter', label: 'Letter', dimensionsLabel: '215.9 × 279.4 مم' },
];

export const MIN_SEATING_COL_WIDTH_MM = 28;
export const MIN_SEATING_ROW_HEIGHT_MM = 15;
export const DEFAULT_MIN_PAGINATED_ROW_HEIGHT_MM = 18;
// Clean sheet design: starts immediately with student boxes (no row-index col, no desk header row, no col header row)
export const SEATING_HEADER_DESK_HEIGHT_MM = 0;
export const SEATING_HEADER_COL_HEIGHT_MM = 0;
export const SEATING_ROW_INDEX_WIDTH_MM = 0;

export interface SeatingDeskConfig {
  id: string;
  /** Independent student count per desk: 1 or 2 */
  seatsCount: 1 | 2;
}

export interface SeatingColumnSource {
  classId: string;
  sectionId: string;
}

export type SeatingCellValue =
  | { kind: 'blocked' }
  | { kind: 'student'; studentId: string };

export interface SeatingMapLayoutSettings {
  paperSize: SeatingPaperSize;
  orientation: SeatingOrientation;
  /** Dedicated top margin in mm (blank space at the top of the sheet) */
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  /** Visual separation gap between adjacent desks in mm */
  deskGapMm: number;
  /** Subtle gap between seats inside the same desk in mm */
  seatGapMm: number;
  /** Vertical gap between rows in mm */
  rowGapMm: number;
  /** Optional short title rendered inside the usable sheet header */
  title: string;
}

export interface SeatingNumberingSettings {
  /** Strictly OFF (false) by default for new & legacy saved maps */
  enabled: boolean;
  /** Reuses Exam Slips numbering modes: global | per_class | per_section */
  mode: ExamSlipNumberingMode;
  /** Starting sequence number (minimum 1) */
  startNumber: number;
  /** Independent styling for the sequence number */
  fontSizeMm: number;
  fontFamily: SeatingFontFamily;
  fontWeight: 'normal' | 'bold';
  color: string;
  position: SeatingSeqPosition;
}

export interface SeatingTextStyleSettings {
  fontFamily: SeatingFontFamily;
  /** Student name font size in mm */
  nameFontSizeMm: number;
  /** Class/section font size ratio relative to student name (0.45 - 1.1) */
  metaScaleRatio: number;
  fontWeight: 'normal' | 'bold';
  textAlign: SeatingTextAlign;
  verticalAlign: SeatingVerticalAlign;
  nameColor: string;
  metaColor: string;
}

export interface SeatingTextBox {
  id: string;
  text: string;
  /** Coordinates & dimensions in millimeters relative to the full paper sheet */
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  fontFamily: SeatingFontFamily;
  fontSizeMm: number;
  fontWeight: 'normal' | 'bold';
  textAlign: SeatingTextAlign;
  color: string;
  backgroundColor: string;
  borderColor: string;
  showBorder: boolean;
}

export interface SeatingMapState {
  layout: SeatingMapLayoutSettings;
  desks: SeatingDeskConfig[];
  rowCount: number;
  /** Independent class/section source per column index ('0', '1', ...) */
  columnSources: Record<string, SeatingColumnSource>;
  /** Sparse map keyed by `${rowIndex}:${colIndex}` */
  cells: Record<string, SeatingCellValue>;
  /** Independent optional numbering (OFF by default) */
  numbering: SeatingNumberingSettings;
  /** Independent text styling inside student boxes */
  textStyle: SeatingTextStyleSettings;
  /** Free draggable/resizable optional text boxes positioned directly on the sheet */
  textBoxes: SeatingTextBox[];
}

export interface SeatingColumnMeta {
  columnIndex: number;
  columnNumber: number;
  deskId: string;
  deskIndex: number;
  deskNumber: number;
  seatInDesk: 1 | 2;
  deskSeatsCount: 1 | 2;
  source: SeatingColumnSource | null;
  sourceClassName: string;
  sourceSectionName: string;
}

export interface SeatingDeskGroupMeta {
  deskId: string;
  deskIndex: number;
  deskNumber: number;
  seatsCount: 1 | 2;
  columns: SeatingColumnMeta[];
}

export interface SeatingMapPage {
  pageNumber: number;
  rowIndices: number[];
}

export interface SeatingMapMetrics {
  valid: boolean;
  errors: string[];
  warnings: string[];
  paperSize: SeatingPaperSize;
  orientation: SeatingOrientation;
  paperWidthMm: number;
  paperHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  deskGapMm: number;
  seatGapMm: number;
  rowGapMm: number;
  titleHeightMm: number;
  headerHeightMm: number;
  rowIndexWidthMm: number;
  deskCount: number;
  columnCount: number;
  rowCount: number;
  usableWidthMm: number;
  usableHeightMm: number;
  bodyHeightMm: number;
  columnWidthMm: number;
  rowHeightMm: number;
  rowsPerPage: number;
  totalPages: number;
  totalUsedWidthMm: number;
  totalUsedHeightMm: number;
  isMultiPage: boolean;
  isTightWidth: boolean;
  isTightHeight: boolean;
  pages: SeatingMapPage[];
}

export interface SeatingMapTypography {
  deskTitleMm: number;
  colTitleMm: number;
  colMetaMm: number;
  studentNameMm: number;
  studentMetaMm: number;
  rowNumMm: number;
  xMarkMm: number;
  paddingXmm: number;
  paddingYmm: number;
  isCompact: boolean;
  isVeryCompact: boolean;
}

export const DEFAULT_SEATING_MAP_LAYOUT: SeatingMapLayoutSettings = {
  paperSize: 'A4',
  orientation: 'landscape',
  marginTopMm: 22,
  marginRightMm: 8,
  marginBottomMm: 8,
  marginLeftMm: 8,
  deskGapMm: 4,
  seatGapMm: 1,
  rowGapMm: 1.5,
  title: '',
};

export const DEFAULT_SEATING_NUMBERING: SeatingNumberingSettings = {
  enabled: false,
  mode: 'global',
  startNumber: 1,
  fontSizeMm: 2.8,
  fontFamily: 'Zahra Arabic',
  fontWeight: 'bold',
  color: '#0f766e',
  position: 'top-right',
};

export const DEFAULT_SEATING_TEXT_STYLE: SeatingTextStyleSettings = {
  fontFamily: 'Zahra Arabic',
  nameFontSizeMm: 3.4,
  metaScaleRatio: 0.72,
  fontWeight: 'bold',
  textAlign: 'center',
  verticalAlign: 'center',
  nameColor: '#0f172a',
  metaColor: '#475569',
};

export function createSeatingTextBox(
  initialText: string = 'نص جديد',
  paperWidthMm: number = 297,
  existingCount: number = 0
): SeatingTextBox {
  const widthMm = Math.min(90, Math.max(40, paperWidthMm * 0.3));
  const xMm = roundMm(Math.max(6, (paperWidthMm - widthMm) / 2));
  const yMm = roundMm(Math.min(18, 4 + existingCount * 6));
  return {
    id: `tb-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    text: initialText,
    xMm,
    yMm,
    widthMm: roundMm(widthMm),
    heightMm: 12,
    fontFamily: 'Zahra Arabic',
    fontSizeMm: 4.2,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#0f172a',
    backgroundColor: 'transparent',
    borderColor: '#cbd5e1',
    showBorder: false,
  };
}

function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampNum(val: number, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (trimmed === 'transparent') return 'transparent';
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return fallback;
}

function safeFontFamily(val: unknown, fallback: SeatingFontFamily = 'Zahra Arabic'): SeatingFontFamily {
  return SEATING_FONT_OPTIONS.some((f) => f.id === val) ? (val as SeatingFontFamily) : fallback;
}

export function getSeatKey(rowIndex: number, columnIndex: number): string {
  return `${rowIndex}:${columnIndex}`;
}

export function parseSeatKey(key: string): { rowIndex: number; columnIndex: number } | null {
  const sep = key.indexOf(':');
  if (sep <= 0) return null;
  const r = Number(key.slice(0, sep));
  const c = Number(key.slice(sep + 1));
  if (!Number.isInteger(r) || r < 0 || !Number.isInteger(c) || c < 0) return null;
  return { rowIndex: r, columnIndex: c };
}

export function createDeskId(index: number): string {
  return `desk-${index + 1}`;
}

export function createDefaultSeatingMapState(): SeatingMapState {
  return {
    layout: { ...DEFAULT_SEATING_MAP_LAYOUT },
    desks: [
      { id: createDeskId(0), seatsCount: 2 },
      { id: createDeskId(1), seatsCount: 2 },
      { id: createDeskId(2), seatsCount: 2 },
    ],
    rowCount: 5,
    columnSources: {},
    cells: {},
    numbering: { ...DEFAULT_SEATING_NUMBERING },
    textStyle: { ...DEFAULT_SEATING_TEXT_STYLE },
    textBoxes: [],
  };
}

export function getTotalSeatingColumns(desks: SeatingDeskConfig[]): number {
  return desks.reduce((sum, desk) => sum + (desk.seatsCount === 1 ? 1 : 2), 0);
}

/**
 * Updates desk count while preserving each existing desk's seat configuration.
 */
export function setDeskCount(
  desks: SeatingDeskConfig[],
  nextCount: number
): SeatingDeskConfig[] {
  const safeCount = clampInt(nextCount, 1, 12);
  if (safeCount === desks.length) return desks.slice();
  if (safeCount < desks.length) {
    return desks.slice(0, safeCount);
  }
  const result = desks.slice();
  for (let i = desks.length; i < safeCount; i++) {
    let suffix = i;
    let candidate = createDeskId(suffix);
    while (result.some((d) => d.id === candidate)) {
      suffix++;
      candidate = createDeskId(suffix);
    }
    result.push({ id: candidate, seatsCount: 2 });
  }
  return result;
}

/**
 * Sets student count (1 or 2) independently for a single desk without affecting other desks.
 */
export function setDeskSeatsCount(
  desks: SeatingDeskConfig[],
  deskIndex: number,
  seatsCount: 1 | 2
): SeatingDeskConfig[] {
  if (deskIndex < 0 || deskIndex >= desks.length) return desks.slice();
  return desks.map((d, i) => (i === deskIndex ? { ...d, seatsCount } : d));
}

/**
 * Derives flat column metadata with explicit desk ownership, seat-in-desk index,
 * and resolved source class/section labels.
 */
export function deriveSeatingColumns(
  desks: SeatingDeskConfig[],
  columnSources: Record<string, SeatingColumnSource>,
  classes: SchoolClass[],
  sections: Section[]
): SeatingColumnMeta[] {
  const classMap = new Map<string, SchoolClass>();
  classes.forEach((c) => classMap.set(c.id, c));
  const sectionMap = new Map<string, Section>();
  sections.forEach((s) => sectionMap.set(s.id, s));

  const cols: SeatingColumnMeta[] = [];
  let columnIndex = 0;

  desks.forEach((desk, deskIndex) => {
    const count: 1 | 2 = desk.seatsCount === 1 ? 1 : 2;
    for (let s = 1; s <= count; s++) {
      const rawSource = columnSources[String(columnIndex)];
      const hasValidSource = Boolean(rawSource && rawSource.classId);
      const cls = hasValidSource ? classMap.get(rawSource!.classId) : undefined;
      const sec =
        hasValidSource && rawSource!.sectionId
          ? sectionMap.get(rawSource!.sectionId)
          : undefined;

      cols.push({
        columnIndex,
        columnNumber: columnIndex + 1,
        deskId: desk.id,
        deskIndex,
        deskNumber: deskIndex + 1,
        seatInDesk: s as 1 | 2,
        deskSeatsCount: count,
        source: hasValidSource
          ? { classId: rawSource!.classId, sectionId: rawSource!.sectionId || '' }
          : null,
        sourceClassName: cls?.name || '',
        sourceSectionName: sec?.name || (hasValidSource && rawSource!.sectionId === '' ? 'الكل' : ''),
      });
      columnIndex++;
    }
  });

  return cols;
}

export function groupColumnsByDesk(
  desks: SeatingDeskConfig[],
  columns: SeatingColumnMeta[]
): SeatingDeskGroupMeta[] {
  const groups: SeatingDeskGroupMeta[] = [];
  desks.forEach((desk, deskIndex) => {
    const deskCols = columns.filter((c) => c.deskIndex === deskIndex);
    groups.push({
      deskId: desk.id,
      deskIndex,
      deskNumber: deskIndex + 1,
      seatsCount: desk.seatsCount === 1 ? 1 : 2,
      columns: deskCols,
    });
  });
  return groups;
}

/**
 * Computes optional sequence numbers strictly matching the actual column/student order on the map.
 * Uses the exact same 3 numbering modes as Exam Slips (global, per_class, per_section)
 * without mutating Exam Slips logic. Returns an empty Map whenever numbering.enabled is false.
 */
export function computeSeatingSequences(
  desks: SeatingDeskConfig[],
  rowCount: number,
  cells: Record<string, SeatingCellValue>,
  studentsById: Map<string, Student>,
  numbering: SeatingNumberingSettings
): Map<string, number> {
  const sequences = new Map<string, number>();
  if (!numbering || numbering.enabled !== true) {
    return sequences;
  }

  const startNum = clampInt(Number(numbering.startNumber ?? 1), 1, 99999);
  const columnCount = getTotalSeatingColumns(desks);
  const safeRowCount = clampInt(rowCount, 1, 60);

  let globalCounter = startNum;
  const classCounters = new Map<string, number>();
  const sectionCounters = new Map<string, number>();

  // Walk in actual map column order, top-to-bottom within each column
  for (let colIdx = 0; colIdx < columnCount; colIdx++) {
    for (let rowIdx = 0; rowIdx < safeRowCount; rowIdx++) {
      const seatKey = getSeatKey(rowIdx, colIdx);
      const cellVal = cells[seatKey];
      if (!cellVal || cellVal.kind !== 'student') continue;
      const student = studentsById.get(cellVal.studentId);
      if (!student) continue;

      if (numbering.mode === 'per_class') {
        const clsKey = student.classId || '';
        const current = classCounters.has(clsKey) ? classCounters.get(clsKey)! : startNum;
        sequences.set(seatKey, current);
        classCounters.set(clsKey, current + 1);
      } else if (numbering.mode === 'per_section') {
        const secKey = getSectionStudentKey(student.classId || '', student.sectionId || '');
        const current = sectionCounters.has(secKey) ? sectionCounters.get(secKey)! : startNum;
        sequences.set(seatKey, current);
        sectionCounters.set(secKey, current + 1);
      } else {
        sequences.set(seatKey, globalCounter++);
      }
    }
  }

  return sequences;
}

/**
 * Exact mm layout and automatic pagination engine for Seating Maps.
 * The sheet starts directly with student boxes (no desk header row, no col header row, no row-index column).
 */
export function calculateSeatingMapMetrics(
  layout: SeatingMapLayoutSettings,
  desks: SeatingDeskConfig[],
  rowCount: number
): SeatingMapMetrics {
  const paperSize: SeatingPaperSize =
    layout.paperSize === 'A3' || layout.paperSize === 'Letter' ? layout.paperSize : 'A4';
  const orientation: SeatingOrientation =
    layout.orientation === 'portrait' ? 'portrait' : 'landscape';

  const { widthMm: paperWidthMm, heightMm: paperHeightMm } = getPaperDimensionsMm(
    paperSize,
    orientation === 'landscape'
  );

  const safeDesks = desks.length > 0 ? desks : [{ id: createDeskId(0), seatsCount: 2 as const }];
  const deskCount = safeDesks.length;
  const columnCount = getTotalSeatingColumns(safeDesks);
  const safeRowCount = clampInt(rowCount, 1, 60);

  const safeTop = Number.isFinite(Number(layout.marginTopMm)) && Number(layout.marginTopMm) >= 0 ? Number(layout.marginTopMm) : 0;
  const safeRight = Number.isFinite(Number(layout.marginRightMm)) && Number(layout.marginRightMm) >= 0 ? Number(layout.marginRightMm) : 0;
  const safeBottom = Number.isFinite(Number(layout.marginBottomMm)) && Number(layout.marginBottomMm) >= 0 ? Number(layout.marginBottomMm) : 0;
  const safeLeft = Number.isFinite(Number(layout.marginLeftMm)) && Number(layout.marginLeftMm) >= 0 ? Number(layout.marginLeftMm) : 0;
  const safeDeskGap = Number.isFinite(Number(layout.deskGapMm)) && Number(layout.deskGapMm) >= 0 ? Number(layout.deskGapMm) : 0;
  const safeSeatGap = Number.isFinite(Number(layout.seatGapMm)) && Number(layout.seatGapMm) >= 0 ? Number(layout.seatGapMm) : 0;
  const safeRowGap = Number.isFinite(Number(layout.rowGapMm)) && Number(layout.rowGapMm) >= 0 ? Number(layout.rowGapMm) : 0;

  const hasTitle = Boolean(layout.title && layout.title.trim().length > 0);
  const titleHeightMm = hasTitle ? 8 : 0;
  const titleGapMm = hasTitle ? 1.5 : 0;
  const headerHeightMm = 0;
  const rowIndexWidthMm = 0;

  const errors: string[] = [];
  const warnings: string[] = [];

  const totalIntraDeskGaps = safeDesks.reduce(
    (sum, d) => sum + (d.seatsCount === 2 ? safeSeatGap : 0),
    0
  );
  const totalDeskGaps = Math.max(0, deskCount - 1) * safeDeskGap;

  const usableWidthMm = roundMm(Math.max(0, paperWidthMm - safeLeft - safeRight));
  const usableHeightMm = roundMm(Math.max(0, paperHeightMm - safeTop - safeBottom));

  const gridAvailableWidth =
    paperWidthMm - safeLeft - safeRight - totalDeskGaps - totalIntraDeskGaps;
  const rawColumnWidth = columnCount > 0 ? gridAvailableWidth / columnCount : 0;
  const columnWidthMm = rawColumnWidth > 0 ? Math.floor(rawColumnWidth * 100) / 100 : 0;

  const bodyHeightMm = roundMm(Math.max(0, usableHeightMm - titleHeightMm - titleGapMm));

  if (gridAvailableWidth <= 0 || usableWidthMm <= 0) {
    errors.push(
      `مجموع الهوامش الأفقية والفواصل بين الرحلات يتجاوز عرض الورقة (${paperWidthMm} مم).`
    );
  }
  if (usableHeightMm <= titleHeightMm + titleGapMm + 4) {
    errors.push(
      `مجموع الهامش العلوي والسفلي يتجاوز الارتفاع المتاح للخريطة (${paperHeightMm} مم).`
    );
  }

  let rowsPerPage = safeRowCount;
  let rowHeightMm = 0;

  if (errors.length === 0) {
    const singlePageRowHeight =
      (bodyHeightMm - Math.max(0, safeRowCount - 1) * safeRowGap) / safeRowCount;

    if (singlePageRowHeight >= DEFAULT_MIN_PAGINATED_ROW_HEIGHT_MM) {
      rowsPerPage = safeRowCount;
      rowHeightMm = Math.floor(singlePageRowHeight * 100) / 100;
    } else {
      const maxReadableRowsPerPage = Math.max(
        1,
        Math.floor(
          (bodyHeightMm + safeRowGap) / (DEFAULT_MIN_PAGINATED_ROW_HEIGHT_MM + safeRowGap)
        )
      );
      rowsPerPage = Math.min(safeRowCount, maxReadableRowsPerPage);
      const paginatedRowHeight =
        (bodyHeightMm - Math.max(0, rowsPerPage - 1) * safeRowGap) / rowsPerPage;
      rowHeightMm = paginatedRowHeight > 0 ? Math.floor(paginatedRowHeight * 100) / 100 : 0;
    }
  }

  const pages: SeatingMapPage[] = [];
  if (errors.length === 0 && rowsPerPage > 0) {
    for (let start = 0; start < safeRowCount; start += rowsPerPage) {
      const end = Math.min(safeRowCount, start + rowsPerPage);
      const rowIndices: number[] = [];
      for (let r = start; r < end; r++) rowIndices.push(r);
      pages.push({ pageNumber: pages.length + 1, rowIndices });
    }
  }

  const isTightWidth = errors.length === 0 && columnWidthMm < MIN_SEATING_COL_WIDTH_MM;
  const isTightHeight = errors.length === 0 && rowHeightMm < MIN_SEATING_ROW_HEIGHT_MM;
  const isMultiPage = pages.length > 1;

  if (isTightWidth) {
    warnings.push(
      `عرض العمود المحسوب (${columnWidthMm} مم) ضيّق وقد يصعّب قراءة أسماء الطلاب. يُنصح بالاتجاه الأفقي أو ورق A3 أو تقليل الهوامش.`
    );
  }
  if (isTightHeight) {
    warnings.push(
      `ارتفاع الصف (${rowHeightMm} مم) محدود جداً. قلّل الهامش العلوي/السفلي أو استخدم ورقاً أكبر.`
    );
  }
  if (isMultiPage) {
    warnings.push(
      `تم تقسيم الصفوف تلقائياً إلى ${pages.length} صفحات (${rowsPerPage} صفوف كحد أقصى في الصفحة) للحفاظ على وضوح الأسماء ومنع قص الصفوف.`
    );
  }

  const maxRowsOnPage = pages.length > 0 ? pages[0].rowIndices.length : safeRowCount;
  const totalUsedWidthMm = roundMm(
    safeLeft + safeRight + totalDeskGaps + totalIntraDeskGaps + columnCount * columnWidthMm
  );
  const totalUsedHeightMm = roundMm(
    safeTop +
      safeBottom +
      titleHeightMm +
      titleGapMm +
      maxRowsOnPage * rowHeightMm +
      Math.max(0, maxRowsOnPage - 1) * safeRowGap
  );

  return {
    valid: errors.length === 0 && columnWidthMm > 0 && rowHeightMm > 0,
    errors,
    warnings,
    paperSize,
    orientation,
    paperWidthMm,
    paperHeightMm,
    marginTopMm: safeTop,
    marginRightMm: safeRight,
    marginBottomMm: safeBottom,
    marginLeftMm: safeLeft,
    deskGapMm: safeDeskGap,
    seatGapMm: safeSeatGap,
    rowGapMm: safeRowGap,
    titleHeightMm,
    headerHeightMm,
    rowIndexWidthMm,
    deskCount,
    columnCount,
    rowCount: safeRowCount,
    usableWidthMm,
    usableHeightMm,
    bodyHeightMm,
    columnWidthMm,
    rowHeightMm,
    rowsPerPage,
    totalPages: pages.length,
    totalUsedWidthMm,
    totalUsedHeightMm,
    isMultiPage,
    isTightWidth,
    isTightHeight,
    pages,
  };
}

/**
 * Scales typography proportionally from mm cell size so names remain readable across sheet sizes.
 */
export function computeSeatingMapTypography(
  columnWidthMm: number,
  rowHeightMm: number
): SeatingMapTypography {
  const isCompact = columnWidthMm < 36 || rowHeightMm < 24;
  const isVeryCompact = columnWidthMm < 27 || rowHeightMm < 18;
  const clamp = (val: number, min: number, max: number) =>
    roundMm(Math.max(min, Math.min(max, val)));

  const studentNameMm = isVeryCompact
    ? clamp(Math.min(columnWidthMm * 0.088, rowHeightMm * 0.17), 2.1, 2.8)
    : isCompact
    ? clamp(Math.min(columnWidthMm * 0.08, rowHeightMm * 0.155), 2.4, 3.3)
    : clamp(Math.min(columnWidthMm * 0.072, rowHeightMm * 0.145), 2.8, 4.2);

  return {
    deskTitleMm: clamp(Math.min(columnWidthMm * 0.072, 3.4), 2.2, 3.4),
    colTitleMm: clamp(Math.min(columnWidthMm * 0.062, 2.8), 1.9, 2.8),
    colMetaMm: clamp(Math.min(columnWidthMm * 0.052, 2.35), 1.65, 2.35),
    studentNameMm,
    studentMetaMm: clamp(studentNameMm * 0.74, 1.75, 3.0),
    rowNumMm: clamp(Math.min(rowHeightMm * 0.14, 3.1), 2.1, 3.1),
    xMarkMm: clamp(Math.min(columnWidthMm * 0.24, rowHeightMm * 0.42), 4.2, 9.5),
    paddingXmm: clamp(columnWidthMm * 0.045, 0.9, 2.6),
    paddingYmm: clamp(rowHeightMm * 0.065, 0.8, 2.4),
    isCompact,
    isVeryCompact,
  };
}

/**
 * Returns the set of student IDs currently assigned anywhere on the map.
 */
export function getAssignedStudentIds(cells: Record<string, SeatingCellValue>): Set<string> {
  const ids = new Set<string>();
  Object.values(cells).forEach((val) => {
    if (val && val.kind === 'student' && val.studentId) {
      ids.add(val.studentId);
    }
  });
  return ids;
}

/**
 * Finds the seat key where a student is currently placed, or null if unassigned.
 */
export function findStudentSeatKey(
  cells: Record<string, SeatingCellValue>,
  studentId: string
): string | null {
  for (const [key, val] of Object.entries(cells)) {
    if (val && val.kind === 'student' && val.studentId === studentId) {
      return key;
    }
  }
  return null;
}

/**
 * Assigns a student to a specific seat:
 * - Rejects blocked (X) seats cleanly.
 * - Guarantees zero duplicates.
 * - Replaces any previous occupant cleanly.
 * - Preserves all other seats untouched.
 */
export function assignStudentToSeat(
  cells: Record<string, SeatingCellValue>,
  rowIndex: number,
  columnIndex: number,
  studentId: string
): Record<string, SeatingCellValue> {
  if (!studentId || rowIndex < 0 || columnIndex < 0) return cells;
  const targetKey = getSeatKey(rowIndex, columnIndex);
  if (cells[targetKey]?.kind === 'blocked') {
    return cells;
  }

  const next: Record<string, SeatingCellValue> = { ...cells };
  for (const [key, val] of Object.entries(next)) {
    if (val && val.kind === 'student' && val.studentId === studentId && key !== targetKey) {
      delete next[key];
    }
  }
  next[targetKey] = { kind: 'student', studentId };
  return next;
}

/**
 * Moves a student from one seat to another (same or different column), swapping if occupied.
 */
export function moveOrSwapSeat(
  cells: Record<string, SeatingCellValue>,
  fromKey: string,
  toKey: string
): Record<string, SeatingCellValue> {
  if (!fromKey || !toKey || fromKey === toKey) return cells;
  const fromCell = cells[fromKey];
  if (!fromCell || fromCell.kind !== 'student') return cells;

  const toCell = cells[toKey];
  if (toCell?.kind === 'blocked') {
    return cells;
  }

  const next: Record<string, SeatingCellValue> = { ...cells };
  if (toCell?.kind === 'student') {
    next[toKey] = fromCell;
    next[fromKey] = toCell;
  } else {
    next[toKey] = fromCell;
    delete next[fromKey];
  }
  return next;
}

export function clearStudentFromSeat(
  cells: Record<string, SeatingCellValue>,
  rowIndex: number,
  columnIndex: number
): Record<string, SeatingCellValue> {
  const key = getSeatKey(rowIndex, columnIndex);
  const existing = cells[key];
  if (!existing || existing.kind !== 'student') return cells;
  const next = { ...cells };
  delete next[key];
  return next;
}

export function toggleSeatBlocked(
  cells: Record<string, SeatingCellValue>,
  rowIndex: number,
  columnIndex: number
): Record<string, SeatingCellValue> {
  const key = getSeatKey(rowIndex, columnIndex);
  const next = { ...cells };
  if (next[key]?.kind === 'blocked') {
    delete next[key];
  } else {
    next[key] = { kind: 'blocked' };
  }
  return next;
}

export function clearAllStudents(
  cells: Record<string, SeatingCellValue>,
  keepBlocked: boolean = true
): Record<string, SeatingCellValue> {
  if (!keepBlocked) return {};
  const next: Record<string, SeatingCellValue> = {};
  for (const [key, val] of Object.entries(cells)) {
    if (val?.kind === 'blocked') {
      next[key] = val;
    }
  }
  return next;
}

export function getOrderedStudentsBySectionForSeating(
  students: Student[],
  academicYearId: string,
  defaultYearId?: string
): Map<string, Student[]> {
  const map = new Map<string, Student[]>();
  const yearStudents = getStudentsForAcademicYear(students, academicYearId, defaultYearId);
  yearStudents.forEach((stu) => {
    const exactKey = getSectionStudentKey(stu.classId || '', stu.sectionId || '');
    const list = map.get(exactKey);
    if (list) list.push(stu);
    else map.set(exactKey, [stu]);
  });
  map.forEach((list) => list.sort(compareStudentsWithinSection));
  return map;
}

export function getStudentsForColumnSource(
  source: SeatingColumnSource | null,
  yearStudents: Student[]
): Student[] {
  if (!source || !source.classId) return [];
  const filtered = yearStudents.filter(
    (s) =>
      s.classId === source.classId &&
      (!source.sectionId || (s.sectionId || '') === source.sectionId)
  );
  return filtered.slice().sort(compareStudentsWithinSection);
}

export function autoFillColumnFromSource(
  cells: Record<string, SeatingCellValue>,
  columnIndex: number,
  rowCount: number,
  sourceStudents: Student[],
  replaceExistingInColumn: boolean = false
): Record<string, SeatingCellValue> {
  const next: Record<string, SeatingCellValue> = { ...cells };
  if (replaceExistingInColumn) {
    for (let r = 0; r < rowCount; r++) {
      const k = getSeatKey(r, columnIndex);
      if (next[k]?.kind === 'student') {
        delete next[k];
      }
    }
  }

  const assigned = getAssignedStudentIds(next);
  const available = sourceStudents.filter((s) => !assigned.has(s.id));
  let ptr = 0;

  for (let r = 0; r < rowCount && ptr < available.length; r++) {
    const k = getSeatKey(r, columnIndex);
    if (next[k]?.kind === 'blocked' || next[k]?.kind === 'student') {
      continue;
    }
    const stu = available[ptr++];
    next[k] = { kind: 'student', studentId: stu.id };
    assigned.add(stu.id);
  }

  return next;
}

export function autoFillAllColumnsFromSources(
  state: SeatingMapState,
  yearStudents: Student[]
): Record<string, SeatingCellValue> {
  const columnCount = getTotalSeatingColumns(state.desks);
  let nextCells: Record<string, SeatingCellValue> = { ...state.cells };
  for (let colIdx = 0; colIdx < columnCount; colIdx++) {
    const source = state.columnSources[String(colIdx)] || null;
    if (!source || !source.classId) continue;
    const colStudents = getStudentsForColumnSource(source, yearStudents);
    nextCells = autoFillColumnFromSource(nextCells, colIdx, state.rowCount, colStudents, false);
  }
  return nextCells;
}

/**
 * Normalizes and validates a raw persisted SeatingMapState from localStorage.
 * IMPORTANT: numbering.enabled STRICTLY stays false unless explicitly persisted as `true`.
 */
export function sanitizeSeatingMapState(raw: unknown): SeatingMapState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, any>;
  const defaults = createDefaultSeatingMapState();

  const rawLayout = obj.layout && typeof obj.layout === 'object' ? obj.layout : {};
  const paperSize: SeatingPaperSize =
    rawLayout.paperSize === 'A3' || rawLayout.paperSize === 'Letter'
      ? rawLayout.paperSize
      : 'A4';
  const orientation: SeatingOrientation =
    rawLayout.orientation === 'portrait' ? 'portrait' : 'landscape';

  const safeNonNeg = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  const layout: SeatingMapLayoutSettings = {
    paperSize,
    orientation,
    marginTopMm: safeNonNeg(rawLayout.marginTopMm, defaults.layout.marginTopMm),
    marginRightMm: safeNonNeg(rawLayout.marginRightMm, defaults.layout.marginRightMm),
    marginBottomMm: safeNonNeg(rawLayout.marginBottomMm, defaults.layout.marginBottomMm),
    marginLeftMm: safeNonNeg(rawLayout.marginLeftMm, defaults.layout.marginLeftMm),
    deskGapMm: safeNonNeg(rawLayout.deskGapMm, defaults.layout.deskGapMm),
    seatGapMm: safeNonNeg(rawLayout.seatGapMm, defaults.layout.seatGapMm),
    rowGapMm: safeNonNeg(rawLayout.rowGapMm, defaults.layout.rowGapMm),
    title: typeof rawLayout.title === 'string' ? rawLayout.title : '',
  };

  let desks: SeatingDeskConfig[] = defaults.desks;
  if (Array.isArray(obj.desks) && obj.desks.length > 0) {
    desks = obj.desks.slice(0, 12).map((d: any, idx: number) => ({
      id: typeof d?.id === 'string' && d.id.length > 0 ? d.id : createDeskId(idx),
      seatsCount: d?.seatsCount === 1 ? 1 : 2,
    }));
  }

  const rowCount = clampInt(Number(obj.rowCount ?? defaults.rowCount), 1, 60);

  const columnSources: Record<string, SeatingColumnSource> = {};
  if (obj.columnSources && typeof obj.columnSources === 'object') {
    Object.entries(obj.columnSources).forEach(([k, v]: [string, any]) => {
      if (v && typeof v === 'object' && typeof v.classId === 'string' && v.classId.length > 0) {
        columnSources[k] = {
          classId: v.classId,
          sectionId: typeof v.sectionId === 'string' ? v.sectionId : '',
        };
      }
    });
  }

  const cells: Record<string, SeatingCellValue> = {};
  const seenStudents = new Set<string>();
  if (obj.cells && typeof obj.cells === 'object') {
    Object.entries(obj.cells).forEach(([k, v]: [string, any]) => {
      if (!parseSeatKey(k) || !v || typeof v !== 'object') return;
      if (v.kind === 'blocked') {
        cells[k] = { kind: 'blocked' };
      } else if (
        v.kind === 'student' &&
        typeof v.studentId === 'string' &&
        v.studentId.length > 0 &&
        !seenStudents.has(v.studentId)
      ) {
        cells[k] = { kind: 'student', studentId: v.studentId };
        seenStudents.add(v.studentId);
      }
    });
  }

  const rawNum = obj.numbering && typeof obj.numbering === 'object' ? obj.numbering : {};
  const numMode: ExamSlipNumberingMode =
    rawNum.mode === 'per_class' || rawNum.mode === 'per_section' ? rawNum.mode : 'global';
  const seqPos: SeatingSeqPosition =
    rawNum.position === 'top-left' ||
    rawNum.position === 'bottom-right' ||
    rawNum.position === 'bottom-left'
      ? rawNum.position
      : 'top-right';
  const numbering: SeatingNumberingSettings = {
    enabled: rawNum.enabled === true,
    mode: numMode,
    startNumber: clampInt(Number(rawNum.startNumber ?? 1), 1, 99999),
    fontSizeMm: clampNum(rawNum.fontSizeMm, 1.5, 10, DEFAULT_SEATING_NUMBERING.fontSizeMm),
    fontFamily: safeFontFamily(rawNum.fontFamily, DEFAULT_SEATING_NUMBERING.fontFamily),
    fontWeight: rawNum.fontWeight === 'normal' ? 'normal' : 'bold',
    color: safeHexColor(rawNum.color, DEFAULT_SEATING_NUMBERING.color),
    position: seqPos,
  };

  const rawText = obj.textStyle && typeof obj.textStyle === 'object' ? obj.textStyle : {};
  const textAlign: SeatingTextAlign =
    rawText.textAlign === 'right' || rawText.textAlign === 'left' ? rawText.textAlign : 'center';
  const verticalAlign: SeatingVerticalAlign =
    rawText.verticalAlign === 'flex-start' || rawText.verticalAlign === 'flex-end'
      ? rawText.verticalAlign
      : 'center';
  const textStyle: SeatingTextStyleSettings = {
    fontFamily: safeFontFamily(rawText.fontFamily, DEFAULT_SEATING_TEXT_STYLE.fontFamily),
    nameFontSizeMm: clampNum(rawText.nameFontSizeMm, 1.8, 10, DEFAULT_SEATING_TEXT_STYLE.nameFontSizeMm),
    metaScaleRatio: clampNum(rawText.metaScaleRatio, 0.45, 1.15, DEFAULT_SEATING_TEXT_STYLE.metaScaleRatio),
    fontWeight: rawText.fontWeight === 'normal' ? 'normal' : 'bold',
    textAlign,
    verticalAlign,
    nameColor: safeHexColor(rawText.nameColor, DEFAULT_SEATING_TEXT_STYLE.nameColor),
    metaColor: safeHexColor(rawText.metaColor, DEFAULT_SEATING_TEXT_STYLE.metaColor),
  };

  const textBoxes: SeatingTextBox[] = [];
  if (Array.isArray(obj.textBoxes)) {
    obj.textBoxes.slice(0, 30).forEach((tb: any, idx: number) => {
      if (!tb || typeof tb !== 'object') return;
      const tbAlign: SeatingTextAlign =
        tb.textAlign === 'right' || tb.textAlign === 'left' ? tb.textAlign : 'center';
      textBoxes.push({
        id: typeof tb.id === 'string' && tb.id.length > 0 ? tb.id : `tb-${idx + 1}`,
        text: typeof tb.text === 'string' ? tb.text : '',
        xMm: clampNum(tb.xMm, 0, 420, 20),
        yMm: clampNum(tb.yMm, 0, 420, 6),
        widthMm: clampNum(tb.widthMm, 16, 400, 80),
        heightMm: clampNum(tb.heightMm, 6, 200, 12),
        fontFamily: safeFontFamily(tb.fontFamily, 'Zahra Arabic'),
        fontSizeMm: clampNum(tb.fontSizeMm, 2, 16, 4.2),
        fontWeight: tb.fontWeight === 'normal' ? 'normal' : 'bold',
        textAlign: tbAlign,
        color: safeHexColor(tb.color, '#0f172a'),
        backgroundColor: safeHexColor(tb.backgroundColor, 'transparent'),
        borderColor: safeHexColor(tb.borderColor, '#cbd5e1'),
        showBorder: tb.showBorder === true,
      });
    });
  }

  return { layout, desks, rowCount, columnSources, cells, numbering, textStyle, textBoxes };
}

export function loadSeatingMapState(academicYearId: string): SeatingMapState {
  if (!academicYearId || typeof localStorage === 'undefined') {
    return createDefaultSeatingMapState();
  }
  try {
    const raw = localStorage.getItem(SEATING_MAP_STORAGE_KEY);
    if (!raw) return createDefaultSeatingMapState();
    const parsed = JSON.parse(raw);
    const entry = parsed && typeof parsed === 'object' ? parsed[academicYearId] : null;
    return sanitizeSeatingMapState(entry) || createDefaultSeatingMapState();
  } catch {
    return createDefaultSeatingMapState();
  }
}

export function saveSeatingMapState(academicYearId: string, state: SeatingMapState): void {
  if (!academicYearId || typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(SEATING_MAP_STORAGE_KEY);
    const store = raw ? JSON.parse(raw) : {};
    const nextStore = store && typeof store === 'object' ? { ...store } : {};
    nextStore[academicYearId] = state;
    localStorage.setItem(SEATING_MAP_STORAGE_KEY, JSON.stringify(nextStore));
  } catch {
    // Ignore storage quota or disabled localStorage errors cleanly
  }
}

export function getClassesForSeatingYear(
  classes: SchoolClass[],
  academicYearId: string,
  defaultYearId?: string
): SchoolClass[] {
  if (!academicYearId) return [];
  return filterClassesByAcademicYear(classes, academicYearId, defaultYearId || academicYearId)
    .slice()
    .sort((a, b) => {
      const diff = (a.order ?? 9999) - (b.order ?? 9999);
      if (diff !== 0) return diff;
      return (a.name || '').localeCompare(b.name || '', 'ar');
    });
}
