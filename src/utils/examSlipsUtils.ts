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
    selectedSectionKeys,
    excludeGeneralExempt,
    numberingMode,
    globalStartKey,
    layout: layoutSettings,
  } = params;

  const layout = calculateExamSlipLayout(layoutSettings);

  const { orderedSections, studentsBySectionKey, generalExemptIds } =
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
