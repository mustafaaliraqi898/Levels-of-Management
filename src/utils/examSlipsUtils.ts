import {
  AdminCardSequenceOrderConfig,
  ExemptionSettings,
  GradeRecord,
  RoundingRule,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../types';
import { filterClassesByAcademicYear } from './academicYearUtils';
import {
  compareStudentsWithinSection,
  getSectionStudentKey,
  resolveAdminSequenceGroups,
} from './adminSequenceUtils';
import { evaluateStudentExemption } from '../services/calculations';
import { getPaperDimensionsMm } from '../services/printService';
import { buildGradeKey } from '../services/storage';

export type ExamSlipNumberingMode = 'global' | 'per_class' | 'per_section';
export type ExamSlipPaperSize = 'A4' | 'A3' | 'Letter';
export type ExamSlipOrientation = 'portrait' | 'landscape';

export const EXAM_SLIP_PAPER_SIZE_OPTIONS: Array<{
  id: ExamSlipPaperSize;
  label: string;
  dimensionsLabel: string;
}> = [
  { id: 'A4', label: 'A4', dimensionsLabel: '210 × 297 مم' },
  { id: 'A3', label: 'A3', dimensionsLabel: '297 × 420 مم' },
  { id: 'Letter', label: 'Letter', dimensionsLabel: '215.9 × 279.4 مم' },
];

export const EXAM_SLIP_NUMBERING_LABELS: Record<ExamSlipNumberingMode, string> = {
  global: 'التسلسل العام',
  per_class: 'التسلسل حسب الصف',
  per_section: 'التسلسل حسب الشعبة',
};

export interface ExamSlipLayoutSettings {
  paperSize: ExamSlipPaperSize;
  orientation: ExamSlipOrientation;
  cols: number;
  rows: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
}

export const DEFAULT_EXAM_SLIP_LAYOUT: ExamSlipLayoutSettings = {
  paperSize: 'A4',
  orientation: 'portrait',
  cols: 2,
  rows: 8,
  marginTopMm: 6,
  marginRightMm: 6,
  marginBottomMm: 6,
  marginLeftMm: 6,
  gapXMm: 3,
  gapYMm: 3,
};

export const MIN_EXAM_SLIP_WIDTH_MM = 24;
export const MIN_EXAM_SLIP_HEIGHT_MM = 12;

export interface ExamSlipLayoutMetrics {
  valid: boolean;
  errors: string[];
  paperSize: ExamSlipPaperSize;
  orientation: ExamSlipOrientation;
  paperWidthMm: number;
  paperHeightMm: number;
  cols: number;
  rows: number;
  slipsPerPage: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  slipWidthMm: number;
  slipHeightMm: number;
  totalUsedWidthMm: number;
  totalUsedHeightMm: number;
}

export interface ExamSlipOrderedSection {
  key: string;
  classId: string;
  sectionId: string;
  className: string;
  sectionName: string;
  classOrder: number;
  classType: 'non_final' | 'final';
  studentCount: number;
  generalExemptCount: number;
}

export interface ExamSlipEntry {
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  sequence: number;
}

export interface ExamSlipPage {
  pageNumber: number;
  slips: ExamSlipEntry[];
}

export interface ExamSlipTypography {
  nameFontMm: number;
  metaFontMm: number;
  labelFontMm: number;
  seqFontMm: number;
  seqBoxMinWidthMm: number;
  paddingXmm: number;
  paddingYmm: number;
  gapMm: number;
  isCompact: boolean;
  isVeryCompact: boolean;
}

export interface ExamSlipsCustomOrderConfig {
  classOrder: string[];
  sectionOrderByClass: Record<string, string[]>;
}

export const EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY = 'school_grades_exam_slips_custom_order_v1';

export interface GenerateExamSlipsParams {
  academicYearId: string;
  defaultYearId?: string;
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  exemptionSettings?: ExemptionSettings;
  roundingRule: RoundingRule;
  savedOrder?: AdminCardSequenceOrderConfig | null;
  /** Independent custom Drag & Drop order exclusively for Exam Slips */
  customOrder?: ExamSlipsCustomOrderConfig | null;
  selectedSectionKeys: Iterable<string>;
  excludeGeneralExempt: boolean;
  numberingMode: ExamSlipNumberingMode;
  globalStartKey?: string;
  layout: ExamSlipLayoutSettings;
}

export interface ExamSlipsGenerationResult {
  orderedAllSections: ExamSlipOrderedSection[];
  selectedOrderedSections: ExamSlipOrderedSection[];
  effectiveSections: ExamSlipOrderedSection[];
  effectiveGlobalStartKey: string;
  entries: ExamSlipEntry[];
  pages: ExamSlipPage[];
  layout: ExamSlipLayoutMetrics;
  totalSelectedStudents: number;
  excludedGeneralExemptCount: number;
  excludedBeforeStartPointCount: number;
  includedStudentCount: number;
  totalPages: number;
  numberingMode: ExamSlipNumberingMode;
}

function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Validates and computes exact slip dimensions inside the chosen sheet.
 * Strictly prevents any overflow outside the paper boundaries.
 */
export function calculateExamSlipLayout(
  settings: ExamSlipLayoutSettings
): ExamSlipLayoutMetrics {
  const paperSize: ExamSlipPaperSize =
    settings.paperSize === 'A3' || settings.paperSize === 'Letter'
      ? settings.paperSize
      : 'A4';
  const orientation: ExamSlipOrientation =
    settings.orientation === 'landscape' ? 'landscape' : 'portrait';
  const { widthMm: paperWidthMm, heightMm: paperHeightMm } = getPaperDimensionsMm(
    paperSize,
    orientation === 'landscape'
  );

  const cols = Number(settings.cols);
  const rows = Number(settings.rows);
  const marginTopMm = Number(settings.marginTopMm);
  const marginRightMm = Number(settings.marginRightMm);
  const marginBottomMm = Number(settings.marginBottomMm);
  const marginLeftMm = Number(settings.marginLeftMm);
  const gapXMm = Number(settings.gapXMm);
  const gapYMm = Number(settings.gapYMm);

  const errors: string[] = [];

  if (!Number.isInteger(cols) || cols < 1) {
    errors.push('عدد القصاصات أفقياً (الأعمدة) يجب أن يكون عدداً صحيحاً موجباً (1 على الأقل).');
  }
  if (!Number.isInteger(rows) || rows < 1) {
    errors.push('عدد القصاصات عمودياً (الصفوف) يجب أن يكون عدداً صحيحاً موجباً (1 على الأقل).');
  }

  const numericChecks: Array<{ value: number; label: string }> = [
    { value: marginTopMm, label: 'الهامش العلوي' },
    { value: marginRightMm, label: 'الهامش الأيمن' },
    { value: marginBottomMm, label: 'الهامش السفلي' },
    { value: marginLeftMm, label: 'الهامش الأيسر' },
    { value: gapXMm, label: 'المسافة الأفقية بين القصاصات' },
    { value: gapYMm, label: 'المسافة العمودية بين القصاصات' },
  ];

  numericChecks.forEach(({ value, label }) => {
    if (!Number.isFinite(value) || value < 0) {
      errors.push(`${label} يجب أن يكون رقماً صالحاً (0 مم أو أكثر).`);
    }
  });

  const safeCols = Number.isInteger(cols) && cols >= 1 ? cols : 1;
  const safeRows = Number.isInteger(rows) && rows >= 1 ? rows : 1;
  const safeTop = Number.isFinite(marginTopMm) && marginTopMm >= 0 ? marginTopMm : 0;
  const safeRight = Number.isFinite(marginRightMm) && marginRightMm >= 0 ? marginRightMm : 0;
  const safeBottom = Number.isFinite(marginBottomMm) && marginBottomMm >= 0 ? marginBottomMm : 0;
  const safeLeft = Number.isFinite(marginLeftMm) && marginLeftMm >= 0 ? marginLeftMm : 0;
  const safeGapX = Number.isFinite(gapXMm) && gapXMm >= 0 ? gapXMm : 0;
  const safeGapY = Number.isFinite(gapYMm) && gapYMm >= 0 ? gapYMm : 0;

  const horizontalOverhead = safeLeft + safeRight + (safeCols - 1) * safeGapX;
  const verticalOverhead = safeTop + safeBottom + (safeRows - 1) * safeGapY;

  const rawUsableWidth = paperWidthMm - horizontalOverhead;
  const rawUsableHeight = paperHeightMm - verticalOverhead;

  const rawSlipWidth = rawUsableWidth / safeCols;
  const rawSlipHeight = rawUsableHeight / safeRows;

  // Floor to 2 decimal places so accumulated widths/heights NEVER exceed paper bounds due to rounding
  const slipWidthMm = rawSlipWidth > 0 ? Math.floor(rawSlipWidth * 100) / 100 : 0;
  const slipHeightMm = rawSlipHeight > 0 ? Math.floor(rawSlipHeight * 100) / 100 : 0;

  if (rawUsableWidth <= 0) {
    errors.push(
      `مجموع الهوامش الأفقية والمسافات (${roundMm(horizontalOverhead)} مم) يتجاوز عرض الورقة (${paperWidthMm} مم).`
    );
  } else if (slipWidthMm < MIN_EXAM_SLIP_WIDTH_MM) {
    errors.push(
      `عرض القصاصة المحسوب (${slipWidthMm} مم) أصغر من الحد الأدنى المقروء (${MIN_EXAM_SLIP_WIDTH_MM} مم). قلّل عدد الأعمدة أو الهوامش أو المسافة الأفقية.`
    );
  }

  if (rawUsableHeight <= 0) {
    errors.push(
      `مجموع الهوامش العمودية والمسافات (${roundMm(verticalOverhead)} مم) يتجاوز ارتفاع الورقة (${paperHeightMm} مم).`
    );
  } else if (slipHeightMm < MIN_EXAM_SLIP_HEIGHT_MM) {
    errors.push(
      `ارتفاع القصاصة المحسوب (${slipHeightMm} مم) أصغر من الحد الأدنى المقروء (${MIN_EXAM_SLIP_HEIGHT_MM} مم). قلّل عدد الصفوف أو الهوامش أو المسافة العمودية.`
    );
  }

  const totalUsedWidthMm = roundMm(horizontalOverhead + safeCols * slipWidthMm);
  const totalUsedHeightMm = roundMm(verticalOverhead + safeRows * slipHeightMm);

  if (errors.length === 0) {
    if (totalUsedWidthMm > paperWidthMm + 0.001) {
      errors.push('إجمالي عرض القصاصات والهوامش والمسافات يتجاوز عرض الورقة.');
    }
    if (totalUsedHeightMm > paperHeightMm + 0.001) {
      errors.push('إجمالي ارتفاع القصاصات والهوامش والمسافات يتجاوز ارتفاع الورقة.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    paperSize,
    orientation,
    paperWidthMm,
    paperHeightMm,
    cols: safeCols,
    rows: safeRows,
    slipsPerPage: safeCols * safeRows,
    marginTopMm: safeTop,
    marginRightMm: safeRight,
    marginBottomMm: safeBottom,
    marginLeftMm: safeLeft,
    gapXMm: safeGapX,
    gapYMm: safeGapY,
    usableWidthMm: roundMm(Math.max(0, rawUsableWidth)),
    usableHeightMm: roundMm(Math.max(0, rawUsableHeight)),
    slipWidthMm,
    slipHeightMm,
    totalUsedWidthMm,
    totalUsedHeightMm,
  };
}

/**
 * Calculates balanced, legible font sizes and padding directly from slip mm dimensions.
 */
export function computeExamSlipTypography(
  slipWidthMm: number,
  slipHeightMm: number
): ExamSlipTypography {
  const isCompact = slipHeightMm < 24 || slipWidthMm < 65;
  const isVeryCompact = slipHeightMm < 18 || slipWidthMm < 44;

  const clamp = (val: number, min: number, max: number) =>
    roundMm(Math.max(min, Math.min(max, val)));

  const nameFontMm = isVeryCompact
    ? clamp(Math.min(slipHeightMm * 0.21, slipWidthMm * 0.075), 2.3, 3.2)
    : isCompact
    ? clamp(Math.min(slipHeightMm * 0.17, slipWidthMm * 0.062), 2.8, 3.9)
    : clamp(Math.min(slipHeightMm * 0.135, slipWidthMm * 0.048), 3.4, 5.2);

  const metaFontMm = clamp(nameFontMm * 0.78, 2.0, 3.8);
  const labelFontMm = clamp(metaFontMm * 0.85, 1.8, 3.1);
  const seqFontMm = clamp(nameFontMm * 1.18, 2.8, 6.2);

  const paddingXmm = clamp(slipWidthMm * 0.045, 1.5, 4.5);
  const paddingYmm = clamp(slipHeightMm * 0.08, 1.0, 3.2);
  const gapMm = clamp(Math.min(slipWidthMm, slipHeightMm) * 0.05, 0.8, 2.4);
  const seqBoxMinWidthMm = clamp(
    Math.min(slipWidthMm * 0.22, Math.max(10, slipHeightMm * 0.52)),
    8,
    24
  );

  return {
    nameFontMm,
    metaFontMm,
    labelFontMm,
    seqFontMm,
    seqBoxMinWidthMm,
    paddingXmm,
    paddingYmm,
    gapMm,
    isCompact,
    isVeryCompact,
  };
}

/**
 * Resolves whether a student holds actual General Exemption in the system
 * without modifying exemption logic or excluding individual-only exemptions.
 */
export function isStudentActuallyGeneralExempt(
  student: Student,
  classSubjects: Subject[],
  grades: Record<string, GradeRecord>,
  academicYearId: string,
  exemptionSettings?: ExemptionSettings,
  roundingRule: RoundingRule = 'standard'
): boolean {
  if (exemptionSettings && classSubjects.length > 0) {
    const stuYearId = student.academicYearId || academicYearId;
    const studentGrades: Record<string, GradeRecord | undefined> = {};
    classSubjects.forEach((sub) => {
      const key = buildGradeKey(
        stuYearId,
        student.classId,
        student.sectionId || '',
        sub.id,
        student.id
      );
      studentGrades[sub.id] = grades[key];
    });

    const evalRes = evaluateStudentExemption(
      student,
      classSubjects,
      studentGrades,
      exemptionSettings,
      roundingRule
    );

    if (evalRes.isComplete) {
      return evalRes.status === 'معفى عام';
    }
  }

  // Fallback when grades are incomplete or no subjects/settings are configured:
  // honor an explicit general exemption flag stored directly on the student record.
  return student.isGeneralExempt === true;
}

/**
 * Returns students belonging to the given academic year (preserving defaultYearId fallback).
 */
export function getStudentsForAcademicYear(
  students: Student[],
  academicYearId: string,
  defaultYearId?: string
): Student[] {
  if (!academicYearId) return [];
  return students.filter(
    (s) =>
      s.academicYearId === academicYearId ||
      (!s.academicYearId && Boolean(defaultYearId && academicYearId === defaultYearId))
  );
}

/**
 * Builds the ordered list of all classes and sections for an academic year
 * following the system's existing administrative ordering (`resolveAdminSequenceGroups`).
 */
export function getOrderedSectionsForExamSlips(
  classes: SchoolClass[],
  sections: Section[],
  subjects: Subject[],
  students: Student[],
  grades: Record<string, GradeRecord>,
  academicYearId: string,
  savedOrder?: AdminCardSequenceOrderConfig | null,
  exemptionSettings?: ExemptionSettings,
  roundingRule: RoundingRule = 'standard',
  defaultYearId?: string
): {
  orderedSections: ExamSlipOrderedSection[];
  studentsBySectionKey: Map<string, Student[]>;
  generalExemptIds: Set<string>;
} {
  const studentsBySectionKey = new Map<string, Student[]>();
  const generalExemptIds = new Set<string>();

  if (!academicYearId) {
    return { orderedSections: [], studentsBySectionKey, generalExemptIds };
  }

  const yearStudents = getStudentsForAcademicYear(students, academicYearId, defaultYearId);
  const subjectsByClass = new Map<string, Subject[]>();
  subjects.forEach((sub) => {
    const list = subjectsByClass.get(sub.classId);
    if (list) list.push(sub);
    else subjectsByClass.set(sub.classId, [sub]);
  });

  yearStudents.forEach((stu) => {
    const key = getSectionStudentKey(stu.classId || '', stu.sectionId || '');
    const list = studentsBySectionKey.get(key);
    if (list) list.push(stu);
    else studentsBySectionKey.set(key, [stu]);

    const classSubjects = subjectsByClass.get(stu.classId) || [];
    if (
      isStudentActuallyGeneralExempt(
        stu,
        classSubjects,
        grades,
        academicYearId,
        exemptionSettings,
        roundingRule
      )
    ) {
      generalExemptIds.add(stu.id);
    }
  });

  // Sort every section strictly using the system's administrative student ordering
  studentsBySectionKey.forEach((list) => {
    list.sort(compareStudentsWithinSection);
  });

  const { nonFinalSections, finalSections } = resolveAdminSequenceGroups(
    classes,
    sections,
    academicYearId,
    savedOrder,
    defaultYearId
  );

  const orderedSections: ExamSlipOrderedSection[] = [];
  const seenKeys = new Set<string>();

  const pushEntry = (schoolClass: SchoolClass, section: Section) => {
    const key = getSectionStudentKey(schoolClass.id, section.id);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const list = studentsBySectionKey.get(key) || [];
    const exemptCount = list.reduce(
      (acc, stu) => acc + (generalExemptIds.has(stu.id) ? 1 : 0),
      0
    );

    orderedSections.push({
      key,
      classId: schoolClass.id,
      sectionId: section.id,
      className: schoolClass.name,
      sectionName: section.name,
      classOrder:
        typeof schoolClass.order === 'number' && Number.isFinite(schoolClass.order)
          ? schoolClass.order
          : 9999,
      classType: schoolClass.classType === 'final' ? 'final' : 'non_final',
      studentCount: list.length,
      generalExemptCount: exemptCount,
    });
  };

  [...nonFinalSections, ...finalSections].forEach(({ schoolClass, section }) => {
    pushEntry(schoolClass, section);
  });

  // Safety fallback for students in the academic year whose class/section pair wasn't in sections list
  const yearClasses = filterClassesByAcademicYear(
    classes,
    academicYearId,
    defaultYearId || academicYearId
  );
  const classMap = new Map<string, SchoolClass>();
  yearClasses.forEach((c) => classMap.set(c.id, c));

  const extraPairs: Array<{ cls: SchoolClass; sectionId: string; key: string }> = [];
  studentsBySectionKey.forEach((_, key) => {
    if (seenKeys.has(key)) return;
    const sepIdx = key.indexOf('__');
    const classId = sepIdx >= 0 ? key.slice(0, sepIdx) : key;
    const sectionId = sepIdx >= 0 ? key.slice(sepIdx + 2) : '';
    const cls = classMap.get(classId);
    if (cls) {
      extraPairs.push({ cls, sectionId, key });
    }
  });

  extraPairs.sort((a, b) => {
    const orderDiff = (a.cls.order ?? 9999) - (b.cls.order ?? 9999);
    if (orderDiff !== 0) return orderDiff;
    return (a.cls.name || '').localeCompare(b.cls.name || '', 'ar');
  });

  extraPairs.forEach(({ cls, sectionId }) => {
    pushEntry(cls, {
      id: sectionId,
      classId: cls.id,
      name: sectionId ? sectionId : 'بدون شعبة',
    });
  });

  return { orderedSections, studentsBySectionKey, generalExemptIds };
}

/**
 * Loads the independent custom Drag & Drop order saved exclusively for Exam Slips
 * for a specific academic year. Never touches the original administrative order.
 */
export function loadExamSlipsCustomOrder(
  academicYearId: string
): ExamSlipsCustomOrderConfig | null {
  if (!academicYearId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const entry = parsed && typeof parsed === 'object' ? parsed[academicYearId] : null;
    if (!entry || typeof entry !== 'object') return null;
    const classOrder = Array.isArray(entry.classOrder)
      ? entry.classOrder.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      : [];
    const sectionOrderByClass: Record<string, string[]> = {};
    if (entry.sectionOrderByClass && typeof entry.sectionOrderByClass === 'object') {
      Object.entries(entry.sectionOrderByClass).forEach(([clsId, list]) => {
        if (Array.isArray(list)) {
          sectionOrderByClass[clsId] = list.filter(
            (key: unknown): key is string => typeof key === 'string' && key.length > 0
          );
        }
      });
    }
    return { classOrder, sectionOrderByClass };
  } catch {
    return null;
  }
}

/**
 * Persists the independent custom Drag & Drop order exclusively for Exam Slips
 * for a specific academic year in localStorage (zero DB/admin-order mutation).
 */
export function saveExamSlipsCustomOrder(
  academicYearId: string,
  config: ExamSlipsCustomOrderConfig
): void {
  if (!academicYearId || typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY);
    const store = raw ? JSON.parse(raw) : {};
    const nextStore = store && typeof store === 'object' ? { ...store } : {};
    nextStore[academicYearId] = {
      classOrder: Array.isArray(config.classOrder) ? [...config.classOrder] : [],
      sectionOrderByClass: config.sectionOrderByClass
        ? Object.fromEntries(
            Object.entries(config.sectionOrderByClass).map(([k, v]) => [k, [...v]])
          )
        : {},
    };
    localStorage.setItem(EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY, JSON.stringify(nextStore));
  } catch {
    // Ignore storage quota / disabled errors cleanly
  }
}

/**
 * Reconciles a base administrative section list with an optional independent custom
 * Exam Slips order:
 * - Preserves custom class order while keeping all sections grouped inside their own class.
 * - Preserves custom section order strictly inside each class (cross-class keys ignored).
 * - Automatically appends newly added classes/sections in their administrative order.
 */
export function applyCustomOrderToExamSlipSections(
  baseOrderedSections: ExamSlipOrderedSection[],
  customOrder?: ExamSlipsCustomOrderConfig | null
): ExamSlipOrderedSection[] {
  if (!customOrder || baseOrderedSections.length === 0) {
    return baseOrderedSections.slice();
  }

  const baseClassOrder: string[] = [];
  const sectionsByClass = new Map<string, ExamSlipOrderedSection[]>();

  baseOrderedSections.forEach((sec) => {
    let list = sectionsByClass.get(sec.classId);
    if (!list) {
      list = [];
      sectionsByClass.set(sec.classId, list);
      baseClassOrder.push(sec.classId);
    }
    list.push(sec);
  });

  // Reconcile class order
  const orderedClassIds: string[] = [];
  const seenClasses = new Set<string>();

  if (Array.isArray(customOrder.classOrder)) {
    for (const cid of customOrder.classOrder) {
      if (sectionsByClass.has(cid) && !seenClasses.has(cid)) {
        orderedClassIds.push(cid);
        seenClasses.add(cid);
      }
    }
  }
  for (const cid of baseClassOrder) {
    if (!seenClasses.has(cid)) {
      orderedClassIds.push(cid);
      seenClasses.add(cid);
    }
  }

  // Flatten sections while reconciling section order strictly within each class
  const result: ExamSlipOrderedSection[] = [];
  for (const cid of orderedClassIds) {
    const classSections = sectionsByClass.get(cid) || [];
    const savedKeys = customOrder.sectionOrderByClass?.[cid];

    if (!Array.isArray(savedKeys) || savedKeys.length === 0) {
      result.push(...classSections);
      continue;
    }

    const byKey = new Map<string, ExamSlipOrderedSection>();
    classSections.forEach((s) => byKey.set(s.key, s));

    const seenKeys = new Set<string>();
    for (const k of savedKeys) {
      // Strictly ignore keys that do not belong to this class
      const match = byKey.get(k);
      if (match && !seenKeys.has(k)) {
        result.push(match);
        seenKeys.add(k);
      }
    }
    for (const s of classSections) {
      if (!seenKeys.has(s.key)) {
        result.push(s);
        seenKeys.add(s.key);
      }
    }
  }

  return result;
}

function moveItemRelative(
  items: string[],
  draggedItem: string,
  targetItem: string,
  position: 'before' | 'after'
): string[] {
  if (!draggedItem || !targetItem || draggedItem === targetItem) {
    return items.slice();
  }
  const fromIdx = items.indexOf(draggedItem);
  const targetIdx = items.indexOf(targetItem);
  if (fromIdx === -1 || targetIdx === -1) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(fromIdx, 1);
  let insertIdx = next.indexOf(targetItem);
  if (position === 'after') {
    insertIdx += 1;
  }
  next.splice(insertIdx, 0, moved);
  return next;
}

/**
 * Returns a complete normalized ExamSlipsCustomOrderConfig snapshot from the current
 * reconciled section list so edits always start from the live displayed order.
 */
function snapshotOrderConfig(
  sections: ExamSlipOrderedSection[]
): ExamSlipsCustomOrderConfig {
  const classOrder: string[] = [];
  const sectionOrderByClass: Record<string, string[]> = {};
  sections.forEach((sec) => {
    if (!sectionOrderByClass[sec.classId]) {
      classOrder.push(sec.classId);
      sectionOrderByClass[sec.classId] = [];
    }
    sectionOrderByClass[sec.classId].push(sec.key);
  });
  return { classOrder, sectionOrderByClass };
}

/**
 * Reorders classes relative to each other while keeping every class's sections grouped intact.
 */
export function buildReorderedClassConfig(
  baseOrderedSections: ExamSlipOrderedSection[],
  currentConfig: ExamSlipsCustomOrderConfig | null | undefined,
  draggedClassId: string,
  targetClassId: string,
  position: 'before' | 'after'
): ExamSlipsCustomOrderConfig {
  const liveSections = applyCustomOrderToExamSlipSections(baseOrderedSections, currentConfig);
  const snapshot = snapshotOrderConfig(liveSections);
  return {
    classOrder: moveItemRelative(snapshot.classOrder, draggedClassId, targetClassId, position),
    sectionOrderByClass: snapshot.sectionOrderByClass,
  };
}

/**
 * Reorders sections strictly within a single class. Cross-class moves are rejected cleanly.
 */
export function reorderExamSlipSectionsInClass(
  baseOrderedSections: ExamSlipOrderedSection[],
  currentConfig: ExamSlipsCustomOrderConfig | null | undefined,
  classId: string,
  draggedSectionKey: string,
  targetSectionKey: string,
  position: 'before' | 'after'
): ExamSlipsCustomOrderConfig {
  const liveSections = applyCustomOrderToExamSlipSections(baseOrderedSections, currentConfig);
  const snapshot = snapshotOrderConfig(liveSections);
  const classKeys = snapshot.sectionOrderByClass[classId] || [];

  // Strictly forbid moving a section into another class
  if (!classKeys.includes(draggedSectionKey) || !classKeys.includes(targetSectionKey)) {
    return snapshot;
  }

  return {
    classOrder: snapshot.classOrder,
    sectionOrderByClass: {
      ...snapshot.sectionOrderByClass,
      [classId]: moveItemRelative(classKeys, draggedSectionKey, targetSectionKey, position),
    },
  };
}

/**
 * Single source of truth for generating exam slip entries and pages.
 * Preview, Print, and PDF Export all consume this exact result so counts,
 * ordering, sequences, dimensions, and page breaks are always 100% identical.
 */
export function generateExamSlips(params: GenerateExamSlipsParams): ExamSlipsGenerationResult {
  const {
    academicYearId,
    defaultYearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule,
    savedOrder,
    customOrder,
    selectedSectionKeys,
    excludeGeneralExempt,
    numberingMode,
    globalStartKey,
    layout: layoutSettings,
  } = params;

  const layout = calculateExamSlipLayout(layoutSettings);

  const { orderedSections: baseOrderedSections, studentsBySectionKey, generalExemptIds } =
    getOrderedSectionsForExamSlips(
      classes,
      sections,
      subjects,
      students,
      grades,
      academicYearId,
      savedOrder,
      exemptionSettings,
      roundingRule,
      defaultYearId
    );

  const orderedSections = applyCustomOrderToExamSlipSections(baseOrderedSections, customOrder);

  const selectedSet = new Set(selectedSectionKeys);
  const selectedOrderedSections = orderedSections.filter((sec) => selectedSet.has(sec.key));

  // Global start point slicing: strictly exclude all classes/sections BEFORE the chosen start point
  let effectiveSections = selectedOrderedSections;
  let effectiveGlobalStartKey = '';
  let excludedBeforeStartPointCount = 0;

  if (numberingMode === 'global' && selectedOrderedSections.length > 0) {
    const startIdx = globalStartKey
      ? selectedOrderedSections.findIndex((sec) => sec.key === globalStartKey)
      : 0;
    if (startIdx >= 0) {
      effectiveGlobalStartKey = selectedOrderedSections[startIdx].key;
      if (startIdx > 0) {
        for (let i = 0; i < startIdx; i++) {
          excludedBeforeStartPointCount += selectedOrderedSections[i].studentCount;
        }
        effectiveSections = selectedOrderedSections.slice(startIdx);
      }
    } else {
      effectiveGlobalStartKey = selectedOrderedSections[0].key;
    }
  }

  const totalSelectedStudents = selectedOrderedSections.reduce(
    (sum, sec) => sum + sec.studentCount,
    0
  );

  // Assign sequence numbers AFTER administrative ordering & general-exemption exclusion
  const entries: ExamSlipEntry[] = [];
  let excludedGeneralExemptCount = 0;

  let globalCounter = 1;
  let classCounter = 1;
  let previousClassId: string | null = null;

  effectiveSections.forEach((sec) => {
    const rawStudents = studentsBySectionKey.get(sec.key) || [];

    if (sec.classId !== previousClassId) {
      classCounter = 1;
      previousClassId = sec.classId;
    }

    let sectionCounter = 1;

    rawStudents.forEach((stu) => {
      if (excludeGeneralExempt && generalExemptIds.has(stu.id)) {
        excludedGeneralExemptCount++;
        return;
      }

      let sequence: number;
      if (numberingMode === 'global') {
        sequence = globalCounter++;
      } else if (numberingMode === 'per_class') {
        sequence = classCounter++;
      } else {
        sequence = sectionCounter++;
      }

      entries.push({
        studentId: stu.id,
        studentName: stu.name,
        classId: sec.classId,
        className: sec.className,
        sectionId: sec.sectionId,
        sectionName: sec.sectionName,
        sequence,
      });
    });
  });

  // Paginate strictly without dummy/blank placeholder slips on the last page
  const pages: ExamSlipPage[] = [];
  if (layout.valid && layout.slipsPerPage > 0 && entries.length > 0) {
    for (let i = 0; i < entries.length; i += layout.slipsPerPage) {
      pages.push({
        pageNumber: pages.length + 1,
        slips: entries.slice(i, i + layout.slipsPerPage),
      });
    }
  }

  return {
    orderedAllSections: orderedSections,
    selectedOrderedSections,
    effectiveSections,
    effectiveGlobalStartKey,
    entries,
    pages,
    layout,
    totalSelectedStudents,
    excludedGeneralExemptCount,
    excludedBeforeStartPointCount,
    includedStudentCount: entries.length,
    totalPages: pages.length,
    numberingMode,
  };
}

// ---------------------------------------------------------------------------
// Independent Text Formatting Settings (ALL 8 visible elements on Exam Slips)
// Strictly scoped to Exam Slips — zero coupling between any elements or groups.
// ---------------------------------------------------------------------------

export type ExamSlipFontFamily =
  | 'Zahra Arabic'
  | 'Almarai'
  | 'Cairo'
  | 'Tajawal'
  | 'Amiri';

export type ExamSlipFontWeight = 'normal' | 'bold';
export type ExamSlipTextAlign = 'right' | 'center' | 'left';
export type ExamSlipVerticalAlign = 'flex-start' | 'center' | 'flex-end';

export const EXAM_SLIP_FONT_OPTIONS: Array<{
  id: ExamSlipFontFamily;
  label: string;
  cssFamily: string;
}> = [
  {
    id: 'Zahra Arabic',
    label: 'Zahra Arabic (الخط الرسمي المدمج)',
    cssFamily: "'Zahra Arabic', 'Almarai', 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Almarai',
    label: 'Almarai (واضح وعصري)',
    cssFamily: "'Almarai', 'Zahra Arabic', 'Cairo', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Cairo',
    label: 'Cairo (متوازن ومقروء)',
    cssFamily: "'Cairo', 'Almarai', 'Zahra Arabic', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Tajawal',
    label: 'Tajawal (هندسي أنيق)',
    cssFamily: "'Tajawal', 'Almarai', 'Zahra Arabic', Tahoma, Arial, sans-serif",
  },
  {
    id: 'Amiri',
    label: 'Amiri (نسخ كلاسيكي)',
    cssFamily: "'Amiri', 'Zahra Arabic', 'Times New Roman', serif",
  },
];

export function resolveExamSlipFontCss(fontFamily: ExamSlipFontFamily): string {
  const match = EXAM_SLIP_FONT_OPTIONS.find((f) => f.id === fontFamily);
  return match ? match.cssFamily : EXAM_SLIP_FONT_OPTIONS[0].cssFamily;
}

/** Shared independent style shape for any single text element */
export interface ExamSlipElementTextStyle {
  fontFamily: ExamSlipFontFamily;
  /** Explicit font size in mm; null means automatic calculation from slip dimensions */
  fontSizeMm: number | null;
  fontWeight: ExamSlipFontWeight;
  color: string;
  textAlign: ExamSlipTextAlign;
}

/** Independent formatting configuration strictly for Student Name inside Exam Slips */
export interface ExamSlipStudentNameStyle extends ExamSlipElementTextStyle {
  verticalAlign: ExamSlipVerticalAlign;
  /** Horizontal nudge in mm inside the name zone (-15..15) */
  offsetXMm: number;
  /** Vertical nudge in mm inside the name zone (-10..10) */
  offsetYMm: number;
  /** Spacing around student name (mm) */
  marginTopMm: number;
  marginBottomMm: number;
  paddingXMm: number;
}

/** Layout/spacing/position configuration strictly for the Class & Section row container */
export interface ExamSlipClassSectionStyle {
  fontFamily: ExamSlipFontFamily;
  /** Legacy fallback retained only for migrating older saved configs */
  fontSizeMm: number | null;
  fontWeight: ExamSlipFontWeight;
  color: string;
  textAlign: ExamSlipTextAlign;
  verticalAlign: ExamSlipVerticalAlign;
  /** Horizontal nudge in mm inside the class/section zone (-15..15) */
  offsetXMm: number;
  /** Vertical nudge in mm inside the class/section zone (-10..10) */
  offsetYMm: number;
  /** Horizontal gap between Class and Section items (mm); null means automatic */
  itemGapXMm: number | null;
  /** Vertical gap when Class and Section wrap into two lines (mm) */
  itemGapYMm: number;
  /** Top padding/spacing inside the Class & Section zone (mm); null means automatic */
  paddingTopMm: number | null;
}

/** Independent formatting for the 3 static field labels (NOT student data!) */
export interface ExamSlipFieldLabelsConfig {
  nameLabel: ExamSlipElementTextStyle;
  classLabel: ExamSlipElementTextStyle;
  sectionLabel: ExamSlipElementTextStyle;
}

/** Independent formatting for the Sequence Number inside the sequence space */
export interface ExamSlipSequenceNumberStyle extends ExamSlipElementTextStyle {
  verticalAlign: ExamSlipVerticalAlign;
  /** Horizontal nudge in mm inside the sequence space (-10..10) */
  offsetXMm: number;
  /** Vertical nudge in mm inside the sequence space (-10..10) */
  offsetYMm: number;
}

/** Independent formatting for Sequence label vs Sequence number */
export interface ExamSlipSequenceStylesConfig {
  label: ExamSlipElementTextStyle;
  number: ExamSlipSequenceNumberStyle;
}

export interface ExamSlipsTextStylesConfig {
  studentName: ExamSlipStudentNameStyle;
  classSection: ExamSlipClassSectionStyle;
  className: ExamSlipElementTextStyle;
  sectionName: ExamSlipElementTextStyle;
  fieldLabels: ExamSlipFieldLabelsConfig;
  sequence: ExamSlipSequenceStylesConfig;
}

export const DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE: ExamSlipStudentNameStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#0f172a',
  textAlign: 'right',
  verticalAlign: 'flex-start',
  offsetXMm: 0,
  offsetYMm: 0,
  marginTopMm: 0,
  marginBottomMm: 0,
  paddingXMm: 0,
};

export const DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE: ExamSlipClassSectionStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#0f172a',
  textAlign: 'right',
  verticalAlign: 'flex-end',
  offsetXMm: 0,
  offsetYMm: 0,
  itemGapXMm: null,
  itemGapYMm: 0.4,
  paddingTopMm: null,
};

export const DEFAULT_EXAM_SLIP_CLASS_NAME_STYLE: ExamSlipElementTextStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#0f172a',
  textAlign: 'right',
};

export const DEFAULT_EXAM_SLIP_SECTION_NAME_STYLE: ExamSlipElementTextStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#0f172a',
  textAlign: 'right',
};

export const DEFAULT_EXAM_SLIP_NAME_LABEL_STYLE: ExamSlipElementTextStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#475569',
  textAlign: 'right',
};

export const DEFAULT_EXAM_SLIP_CLASS_LABEL_STYLE: ExamSlipElementTextStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#475569',
  textAlign: 'right',
};

export const DEFAULT_EXAM_SLIP_SECTION_LABEL_STYLE: ExamSlipElementTextStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#475569',
  textAlign: 'right',
};

export const DEFAULT_EXAM_SLIP_FIELD_LABELS_STYLE: ExamSlipFieldLabelsConfig = {
  nameLabel: { ...DEFAULT_EXAM_SLIP_NAME_LABEL_STYLE },
  classLabel: { ...DEFAULT_EXAM_SLIP_CLASS_LABEL_STYLE },
  sectionLabel: { ...DEFAULT_EXAM_SLIP_SECTION_LABEL_STYLE },
};

export const DEFAULT_EXAM_SLIP_SEQUENCE_LABEL_STYLE: ExamSlipElementTextStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#475569',
  textAlign: 'center',
};

export const DEFAULT_EXAM_SLIP_SEQUENCE_NUMBER_STYLE: ExamSlipSequenceNumberStyle = {
  fontFamily: 'Zahra Arabic',
  fontSizeMm: null,
  fontWeight: 'bold',
  color: '#0f172a',
  textAlign: 'center',
  verticalAlign: 'center',
  offsetXMm: 0,
  offsetYMm: 0,
};

export const DEFAULT_EXAM_SLIP_SEQUENCE_STYLE: ExamSlipSequenceStylesConfig = {
  label: { ...DEFAULT_EXAM_SLIP_SEQUENCE_LABEL_STYLE },
  number: { ...DEFAULT_EXAM_SLIP_SEQUENCE_NUMBER_STYLE },
};

export function createDefaultExamSlipsTextStyles(): ExamSlipsTextStylesConfig {
  return {
    studentName: { ...DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE },
    classSection: { ...DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE },
    className: { ...DEFAULT_EXAM_SLIP_CLASS_NAME_STYLE },
    sectionName: { ...DEFAULT_EXAM_SLIP_SECTION_NAME_STYLE },
    fieldLabels: {
      nameLabel: { ...DEFAULT_EXAM_SLIP_NAME_LABEL_STYLE },
      classLabel: { ...DEFAULT_EXAM_SLIP_CLASS_LABEL_STYLE },
      sectionLabel: { ...DEFAULT_EXAM_SLIP_SECTION_LABEL_STYLE },
    },
    sequence: {
      label: { ...DEFAULT_EXAM_SLIP_SEQUENCE_LABEL_STYLE },
      number: { ...DEFAULT_EXAM_SLIP_SEQUENCE_NUMBER_STYLE },
    },
  };
}

export const DEFAULT_EXAM_SLIPS_TEXT_STYLES: ExamSlipsTextStylesConfig =
  createDefaultExamSlipsTextStyles();

export const EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY = 'school_grades_exam_slips_text_styles_v1';

const VALID_FONT_IDS = new Set<ExamSlipFontFamily>(
  EXAM_SLIP_FONT_OPTIONS.map((f) => f.id)
);
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return roundMm(Math.max(min, Math.min(max, value)));
}

function clampNullableNum(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return roundMm(Math.max(min, Math.min(max, value)));
}

function sanitizeFontFamily(value: unknown, fallback: ExamSlipFontFamily): ExamSlipFontFamily {
  return typeof value === 'string' && VALID_FONT_IDS.has(value as ExamSlipFontFamily)
    ? (value as ExamSlipFontFamily)
    : fallback;
}

function sanitizeFontWeight(value: unknown, fallback: ExamSlipFontWeight): ExamSlipFontWeight {
  return value === 'normal' || value === 'bold' ? value : fallback;
}

function sanitizeTextAlign(value: unknown, fallback: ExamSlipTextAlign): ExamSlipTextAlign {
  return value === 'right' || value === 'center' || value === 'left' ? value : fallback;
}

function sanitizeVerticalAlign(
  value: unknown,
  fallback: ExamSlipVerticalAlign
): ExamSlipVerticalAlign {
  return value === 'flex-start' || value === 'center' || value === 'flex-end' ? value : fallback;
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

export function sanitizeExamSlipElementTextStyle(
  raw: unknown,
  fallback: ExamSlipElementTextStyle,
  minSizeMm = 1.4,
  maxSizeMm = 12
): ExamSlipElementTextStyle {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    fontFamily: sanitizeFontFamily(src.fontFamily, fallback.fontFamily),
    fontSizeMm: clampNullableNum(src.fontSizeMm, minSizeMm, maxSizeMm),
    fontWeight: sanitizeFontWeight(src.fontWeight, fallback.fontWeight),
    color: sanitizeHexColor(src.color, fallback.color),
    textAlign: sanitizeTextAlign(src.textAlign, fallback.textAlign),
  };
}

export function sanitizeExamSlipStudentNameStyle(raw: unknown): ExamSlipStudentNameStyle {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE;
  return {
    ...sanitizeExamSlipElementTextStyle(src, d, 1.8, 12),
    verticalAlign: sanitizeVerticalAlign(src.verticalAlign, d.verticalAlign),
    offsetXMm: clampNum(src.offsetXMm, d.offsetXMm, -15, 15),
    offsetYMm: clampNum(src.offsetYMm, d.offsetYMm, -10, 10),
    marginTopMm: clampNum(src.marginTopMm, d.marginTopMm, 0, 10),
    marginBottomMm: clampNum(src.marginBottomMm, d.marginBottomMm, 0, 10),
    paddingXMm: clampNum(src.paddingXMm, d.paddingXMm, 0, 10),
  };
}

export function sanitizeExamSlipClassSectionStyle(raw: unknown): ExamSlipClassSectionStyle {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE;
  return {
    ...sanitizeExamSlipElementTextStyle(src, d, 1.6, 10),
    verticalAlign: sanitizeVerticalAlign(src.verticalAlign, d.verticalAlign),
    offsetXMm: clampNum(src.offsetXMm, d.offsetXMm, -15, 15),
    offsetYMm: clampNum(src.offsetYMm, d.offsetYMm, -10, 10),
    itemGapXMm: clampNullableNum(src.itemGapXMm, 0, 15),
    itemGapYMm: clampNum(src.itemGapYMm, d.itemGapYMm, 0, 8),
    paddingTopMm: clampNullableNum(src.paddingTopMm, 0, 8),
  };
}

export function sanitizeExamSlipFieldLabelsConfig(raw: unknown): ExamSlipFieldLabelsConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    nameLabel: sanitizeExamSlipElementTextStyle(
      src.nameLabel,
      DEFAULT_EXAM_SLIP_NAME_LABEL_STYLE,
      1.4,
      8
    ),
    classLabel: sanitizeExamSlipElementTextStyle(
      src.classLabel,
      DEFAULT_EXAM_SLIP_CLASS_LABEL_STYLE,
      1.4,
      8
    ),
    sectionLabel: sanitizeExamSlipElementTextStyle(
      src.sectionLabel,
      DEFAULT_EXAM_SLIP_SECTION_LABEL_STYLE,
      1.4,
      8
    ),
  };
}

export function sanitizeExamSlipSequenceStylesConfig(raw: unknown): ExamSlipSequenceStylesConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const numSrc =
    src.number && typeof src.number === 'object' ? (src.number as Record<string, unknown>) : {};
  const dNum = DEFAULT_EXAM_SLIP_SEQUENCE_NUMBER_STYLE;
  return {
    label: sanitizeExamSlipElementTextStyle(
      src.label,
      DEFAULT_EXAM_SLIP_SEQUENCE_LABEL_STYLE,
      1.4,
      8
    ),
    number: {
      ...sanitizeExamSlipElementTextStyle(numSrc, dNum, 2.0, 14),
      verticalAlign: sanitizeVerticalAlign(numSrc.verticalAlign, dNum.verticalAlign),
      offsetXMm: clampNum(numSrc.offsetXMm, dNum.offsetXMm, -10, 10),
      offsetYMm: clampNum(numSrc.offsetYMm, dNum.offsetYMm, -10, 10),
    },
  };
}

export function sanitizeExamSlipsTextStyles(raw: unknown): ExamSlipsTextStylesConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const classSection = sanitizeExamSlipClassSectionStyle(src.classSection);

  // Backward-compatible migration: if className/sectionName weren't saved yet in v1,
  // initialize them from legacy classSection so previously saved user styles are never lost.
  const legacySeed: ExamSlipElementTextStyle = {
    fontFamily: classSection.fontFamily,
    fontSizeMm: classSection.fontSizeMm,
    fontWeight: classSection.fontWeight,
    color: classSection.color,
    textAlign: classSection.textAlign,
  };

  return {
    studentName: sanitizeExamSlipStudentNameStyle(src.studentName),
    classSection,
    className:
      src.className !== undefined
        ? sanitizeExamSlipElementTextStyle(src.className, DEFAULT_EXAM_SLIP_CLASS_NAME_STYLE, 1.6, 10)
        : { ...legacySeed },
    sectionName:
      src.sectionName !== undefined
        ? sanitizeExamSlipElementTextStyle(
            src.sectionName,
            DEFAULT_EXAM_SLIP_SECTION_NAME_STYLE,
            1.6,
            10
          )
        : { ...legacySeed },
    fieldLabels: sanitizeExamSlipFieldLabelsConfig(src.fieldLabels),
    sequence: sanitizeExamSlipSequenceStylesConfig(src.sequence),
  };
}

/**
 * Loads persisted independent text formatting settings for Exam Slips.
 */
export function loadExamSlipsTextStyles(): ExamSlipsTextStylesConfig {
  if (typeof localStorage === 'undefined') {
    return createDefaultExamSlipsTextStyles();
  }
  try {
    const raw = localStorage.getItem(EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY);
    if (!raw) {
      return createDefaultExamSlipsTextStyles();
    }
    return sanitizeExamSlipsTextStyles(JSON.parse(raw));
  } catch {
    return createDefaultExamSlipsTextStyles();
  }
}

/**
 * Saves independent text formatting settings for Exam Slips in localStorage
 * without touching ordering, numbering, seating map, or database records.
 */
export function saveExamSlipsTextStyles(config: ExamSlipsTextStylesConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const sanitized = sanitizeExamSlipsTextStyles(config);
    localStorage.setItem(EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota / disabled errors cleanly
  }
}

export interface ExamSlipTextFitReport {
  hasWarning: boolean;
  nameOverflow: boolean;
  classSectionOverflow: boolean;
  sequenceOverflow: boolean;
  warnings: string[];
}

/**
 * Estimates whether any element's configured font size, spacing, or offset may exceed
 * its available space inside a slip for the currently included students.
 * Provides clear non-blocking alerts without distorting the slip grid or print layout.
 */
export function checkExamSlipTextFit(
  layout: ExamSlipLayoutMetrics,
  entries: ExamSlipEntry[],
  textStyles: ExamSlipsTextStylesConfig
): ExamSlipTextFitReport {
  if (!layout.valid) {
    return {
      hasWarning: false,
      nameOverflow: false,
      classSectionOverflow: false,
      sequenceOverflow: false,
      warnings: [],
    };
  }

  const typo = computeExamSlipTypography(layout.slipWidthMm, layout.slipHeightMm);
  const nameFontMm = textStyles.studentName.fontSizeMm ?? typo.nameFontMm;
  const nameLabelFontMm = textStyles.fieldLabels.nameLabel.fontSizeMm ?? typo.labelFontMm;
  const classFontMm = textStyles.className.fontSizeMm ?? typo.metaFontMm;
  const classLabelFontMm = textStyles.fieldLabels.classLabel.fontSizeMm ?? typo.labelFontMm;
  const sectionFontMm = textStyles.sectionName.fontSizeMm ?? typo.metaFontMm;
  const sectionLabelFontMm = textStyles.fieldLabels.sectionLabel.fontSizeMm ?? typo.labelFontMm;
  const seqLabelFontMm = textStyles.sequence.label.fontSizeMm ?? typo.labelFontMm;
  const seqNumFontMm = textStyles.sequence.number.fontSizeMm ?? typo.seqFontMm;

  // Inner primary column dimensions (excluding slip padding & sequence box)
  const seqInnerWidthMm = typo.seqBoxMinWidthMm;
  const seqReservedWidthMm =
    seqInnerWidthMm + Math.max(1.2, typo.paddingXmm * 0.7) + typo.gapMm + 1.5;
  const primaryWidthMm = Math.max(
    10,
    layout.slipWidthMm - typo.paddingXmm * 2 - seqReservedWidthMm
  );
  const primaryHeightMm = Math.max(6, layout.slipHeightMm - typo.paddingYmm * 2);

  // Zone heights reflect the clean two-zone flex ratio (1.3 : 1)
  const interZoneGapMm = Math.max(0.5, typo.gapMm * 0.55);
  const availableForZonesMm = Math.max(4, primaryHeightMm - interZoneGapMm);
  const nameZoneHeightMm = availableForZonesMm * (1.3 / 2.3);
  const metaZoneHeightMm = availableForZonesMm * (1.0 / 2.3);

  const warnings: string[] = [];
  let nameOverflow = false;
  let classSectionOverflow = false;
  let sequenceOverflow = false;

  // 1. Estimate Student Name + Name Label height
  const nameLabelHeightMm = typo.isVeryCompact ? 0 : nameLabelFontMm * 1.15 + 0.25;
  const nameUsableWidthMm = Math.max(6, primaryWidthMm - textStyles.studentName.paddingXMm * 2);
  const nameCharWidthMm = nameFontMm * (textStyles.studentName.fontWeight === 'bold' ? 0.56 : 0.51);
  const longestName = entries.reduce(
    (longest, e) => (e.studentName.length > longest.length ? e.studentName : longest),
    'اسم الطالب الكامل'
  );
  const estNameLines = Math.min(
    typo.isVeryCompact ? 1 : 2,
    Math.max(1, Math.ceil((longestName.length * nameCharWidthMm) / nameUsableWidthMm))
  );
  const rawNameLines = Math.ceil((longestName.length * nameCharWidthMm) / nameUsableWidthMm);
  const estNameTotalHeightMm =
    nameLabelHeightMm +
    estNameLines * nameFontMm * 1.22 +
    textStyles.studentName.marginTopMm +
    textStyles.studentName.marginBottomMm +
    Math.abs(textStyles.studentName.offsetYMm);

  if (
    estNameTotalHeightMm > nameZoneHeightMm + 0.8 ||
    (rawNameLines > (typo.isVeryCompact ? 1 : 2) && nameFontMm >= typo.nameFontMm * 1.05) ||
    Math.abs(textStyles.studentName.offsetXMm) > primaryWidthMm * 0.45
  ) {
    nameOverflow = true;
    warnings.push(
      'حجم خط «اسم الطالب» أو عنوانه أو مسافاته قد تتجاوز المساحة المتاحة داخل القصاصة؛ سيتم قص النص الزائد للحفاظ على أبعاد المربع.'
    );
  }

  // 2. Estimate Class & Section (labels + independent values) height & wrap width
  const itemGapXMm =
    textStyles.classSection.itemGapXMm !== null
      ? textStyles.classSection.itemGapXMm
      : Math.max(1.2, typo.gapMm * 1.1);
  const metaPaddingTopMm =
    textStyles.classSection.paddingTopMm !== null
      ? textStyles.classSection.paddingTopMm
      : Math.max(0.5, typo.paddingYmm * 0.45);
  const longestMetaPair = entries.reduce(
    (best, e) => {
      const len = e.className.length + e.sectionName.length + 12;
      return len > best.len ? { len, cls: e.className, sec: e.sectionName } : best;
    },
    { len: 22, cls: 'الرابع العلمي', sec: 'أ' }
  );
  const classCharW = classFontMm * (textStyles.className.fontWeight === 'bold' ? 0.56 : 0.51);
  const secCharW = sectionFontMm * (textStyles.sectionName.fontWeight === 'bold' ? 0.56 : 0.51);
  const estClassItemWidthMm =
    'الصف: '.length * classLabelFontMm * 0.5 + longestMetaPair.cls.length * classCharW;
  const estSecItemWidthMm =
    'الشعبة: '.length * sectionLabelFontMm * 0.5 + longestMetaPair.sec.length * secCharW;
  const wrapsTwoLines = estClassItemWidthMm + itemGapXMm + estSecItemWidthMm > primaryWidthMm;
  const estMetaLineHeightMm =
    Math.max(classFontMm, classLabelFontMm, sectionFontMm, sectionLabelFontMm) * 1.2;
  const estMetaTotalHeightMm =
    metaPaddingTopMm +
    0.25 +
    (wrapsTwoLines
      ? estMetaLineHeightMm * 2 + textStyles.classSection.itemGapYMm
      : estMetaLineHeightMm) +
    Math.abs(textStyles.classSection.offsetYMm);

  if (
    estMetaTotalHeightMm > metaZoneHeightMm + 0.8 ||
    estClassItemWidthMm > primaryWidthMm + 1 ||
    estSecItemWidthMm > primaryWidthMm + 1 ||
    Math.abs(textStyles.classSection.offsetXMm) > primaryWidthMm * 0.45
  ) {
    classSectionOverflow = true;
    warnings.push(
      'حجم خط «الصف والشعبة» أو عناوينهما أو المسافات قد تتجاوز المساحة المتاحة داخل القصاصة؛ يُفضّل تقليل الحجم أو زيادة أبعاد القصاصة.'
    );
  }

  // 3. Estimate Sequence Box (label + number + offset)
  const maxSeqDigits = entries.reduce(
    (max, e) => Math.max(max, String(e.sequence).length),
    3
  );
  const estSeqLabelWidthMm = 'التسلسل'.length * seqLabelFontMm * 0.52;
  const estSeqNumWidthMm = maxSeqDigits * seqNumFontMm * 0.62;
  const estSeqTotalHeightMm =
    seqLabelFontMm * 1.15 +
    0.4 +
    seqNumFontMm * 1.1 +
    Math.abs(textStyles.sequence.number.offsetYMm);

  if (
    estSeqTotalHeightMm > primaryHeightMm + 0.8 ||
    estSeqNumWidthMm > seqInnerWidthMm + 1.5 ||
    estSeqLabelWidthMm > seqInnerWidthMm + 1.5 ||
    Math.abs(textStyles.sequence.number.offsetXMm) > seqInnerWidthMm * 0.55
  ) {
    sequenceOverflow = true;
    warnings.push(
      'حجم خط «التسلسل» أو الرقم التسلسلي قد يتجاوز مساحة خانة التسلسل؛ يُفضّل تقليل الحجم أو الإزاحة.'
    );
  }

  return {
    hasWarning: nameOverflow || classSectionOverflow || sequenceOverflow,
    nameOverflow,
    classSectionOverflow,
    sequenceOverflow,
    warnings,
  };
}
