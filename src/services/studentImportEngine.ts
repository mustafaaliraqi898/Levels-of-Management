import {
  AcademicYear,
  SchoolClass,
  Section,
  Student,
  StudentStatus,
} from '../types';
import { isValidBirthDate, parseExcelDateValue } from '../utils/dateUtils';
import { filterClassesByAcademicYear } from '../utils/academicYearUtils';

export type MatchStatus =
  | 'new'
  | 'existing_same_class_section'
  | 'existing_other_class_section'
  | 'previous_academic_year'
  | 'potential_match';

export type MatchConfidence = 'none' | 'confirmed' | 'high' | 'possible';

export type IdentityResolution = 'none' | 'pending' | 'same_person' | 'different_people';

export type ImportRowAction =
  | 'create_new'
  | 'enroll_new_year'
  | 'update_existing'
  | 'skip';

export type SelectiveUpdateFieldKey =
  | 'name'
  | 'registrationNumber'
  | 'fatherPhone'
  | 'birthDate';

export type SelectiveUpdateSelection = Record<SelectiveUpdateFieldKey, boolean>;

export interface DbStudentMatchSummary {
  student: Student;
  academicYearId: string;
  academicYearName: string;
  className: string;
  sectionName: string;
  similarityScore: number;
  matchReason: string;
  isSameAcademicYear: boolean;
}

export interface IntraExcelDuplicateInfo {
  kind: 'duplicate_reg' | 'duplicate_identity' | 'same_name_diff_reg' | 'similar_name';
  peerRowIds: string[];
  peerRowNumbers: number[];
  message: string;
  resolvedAsDifferent: boolean;
}

export interface ImportPreviewRow {
  rowId: string;
  rowNumber: number;
  name: string;
  className: string;
  sectionName: string;
  birthDate: string;
  registrationNumber: string;
  fatherPhone: string;
  resolvedClassId?: string;
  resolvedSectionId?: string;
  resolvedClassName?: string;
  resolvedSectionName?: string;
  errors: string[];
  warnings: string[];
  isValid: boolean;
  isEditedSinceValidation: boolean;
  matchStatus: MatchStatus;
  matchConfidence: MatchConfidence;
  matchedStudent?: DbStudentMatchSummary;
  candidateMatches: DbStudentMatchSummary[];
  identityResolution: IdentityResolution;
  resolvedCandidateId?: string;
  intraDuplicate?: IntraExcelDuplicateInfo;
  importAction: ImportRowAction;
  newYearEnrollmentConfirmed: boolean;
  selectedUpdateFields: SelectiveUpdateSelection;
  updateConfirmed: boolean;
}

export interface StudentFieldDiffItem {
  field: SelectiveUpdateFieldKey;
  label: string;
  oldValue: string;
  newValue: string;
  hasChanged: boolean;
  canSelect: boolean;
  disabledReason?: string;
}

export interface ImportBatchSummary {
  totalActiveRows: number;
  validRowsCount: number;
  errorRowsCount: number;
  removedRowsCount: number;
  newStudentsCount: number;
  existingSameClassCount: number;
  existingOtherClassCount: number;
  previousYearCount: number;
  potentialMatchCount: number;
  pendingReviewCount: number;
  intraExcelDuplicateCount: number;
  readyToAddCount: number;
  readyToEnrollCount: number;
  readyToUpdateCount: number;
  skippedCount: number;
}

export interface StudentSelectiveUpdatePayload {
  studentId: string;
  studentName: string;
  className: string;
  sectionName: string;
  academicYearId: string;
  fields: Partial<Pick<Student, SelectiveUpdateFieldKey>>;
  changes: Array<{
    field: SelectiveUpdateFieldKey;
    label: string;
    oldValue: string;
    newValue: string;
  }>;
}

export interface ImportClassSectionDistribution {
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  addedCount: number;
}

export interface ImportCommitReport {
  success: boolean;
  rolledBack: boolean;
  errorMessage?: string;
  academicYearId: string;
  academicYearName: string;
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  removedCount: number;
  distribution: ImportClassSectionDistribution[];
  updatedDetails: Array<{
    studentId: string;
    studentName: string;
    className: string;
    sectionName: string;
    changes: Array<{
      field: SelectiveUpdateFieldKey;
      label: string;
      oldValue: string;
      newValue: string;
    }>;
  }>;
}

export interface IndexedDbStudent {
  student: Student;
  normalizedName: string;
  compactName: string;
  tokens: string[];
  regNormalized: string;
  yearName: string;
  className: string;
  sectionName: string;
}

export interface StudentDbIndex {
  targetYearId: string;
  classMap: Map<string, SchoolClass>;
  sectionMap: Map<string, Section>;
  yearMap: Map<string, AcademicYear>;
  targetYearClassesByLabel: Map<string, SchoolClass[]>;
  sectionsByClassId: Map<string, Section[]>;
  byId: Map<string, IndexedDbStudent>;
  byRegInTargetYear: Map<string, IndexedDbStudent[]>;
  byRegOtherYears: Map<string, IndexedDbStudent[]>;
  bySourceStudentIdInTargetYear: Map<string, IndexedDbStudent>;
  byExactNormName: Map<string, IndexedDbStudent[]>;
  byFirstToken: Map<string, IndexedDbStudent[]>;
  bySecondToken: Map<string, IndexedDbStudent[]>;
  byFirstPrefix: Map<string, IndexedDbStudent[]>;
}

const ARABIC_INDIC_DIGITS = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC_DIGITS = /[\u06F0-\u06F9]/g;

export function normalizeDigits(value: string): string {
  return String(value ?? '')
    .replace(ARABIC_INDIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeRegistrationNumber(value?: string | null): string {
  return normalizeDigits(String(value ?? '')).trim();
}

export function normalizePhoneNumber(value?: string | null): string {
  return normalizeDigits(String(value ?? '')).trim();
}

/**
 * Normalizes Arabic text for comparison while never mutating original display values.
 * Handles diacritics, tatweel, Alef variants, Taa Marbuta / Haa, Alef Maksura / Yaa,
 * and Hamza carriers.
 */
export function normalizeArabicText(value: string): string {
  return normalizeDigits(String(value ?? ''))
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ؤئ]/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

/**
 * Canonical compact representation collapsing common Arabic compound spacing
 * (e.g., "عبد الله" <-> "عبدالله", "ابو بكر" <-> "ابوبكر").
 */
export function compactArabicName(normalized: string): string {
  return normalized
    .replace(/(^|\s)عبد\s+/g, '$1عبد')
    .replace(/(^|\s)ابو\s+/g, '$1ابو')
    .replace(/(^|\s)ام\s+/g, '$1ام');
}

export function normalizeSchoolLabel(value: string): string {
  return normalizeArabicText(value);
}

function boundedLevenshteinDistance(a: string, b: string, maxDist = 16): number {
  const la = a.length;
  const lb = b.length;
  if (a === b) return 0;
  if (Math.abs(la - lb) > maxDist) return Math.abs(la - lb);
  if (la === 0) return lb;
  if (lb === 0) return la;

  const prev = new Int32Array(lb + 1);
  const curr = new Int32Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return rowMin;
    prev.set(curr);
  }
  return prev[lb];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  const dist = boundedLevenshteinDistance(a, b, Math.ceil(maxLen * 0.6));
  return Math.max(0, 1 - dist / maxLen);
}

export function scoreCompactedArabicNames(
  compactA: string,
  tokensA: string[],
  compactB: string,
  tokensB: string[]
): number {
  if (!compactA || !compactB) return 0;
  if (compactA === compactB) return 0.98;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  // Quick early exits before running full-string Levenshtein
  const firstSim =
    tokensA[0] === tokensB[0] ? 1 : stringSimilarity(tokensA[0], tokensB[0]);
  if (firstSim < 0.65) {
    return 0.72;
  }

  let fatherSim = 1;
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    fatherSim =
      tokensA[1] === tokensB[1] ? 1 : stringSimilarity(tokensA[1], tokensB[1]);
    if (fatherSim < 0.55) {
      return 0.74;
    }
  }

  const minCount = Math.min(tokensA.length, tokensB.length);
  const maxCount = Math.max(tokensA.length, tokensB.length);

  let sumSim = firstSim + (minCount >= 2 ? fatherSim : 0);
  for (let i = 2; i < minCount; i++) {
    sumSim += tokensA[i] === tokensB[i] ? 1 : stringSimilarity(tokensA[i], tokensB[i]);
  }
  const orderedTokenSim = sumSim / maxCount;
  const fullSim = stringSimilarity(compactA, compactB);

  const combined = orderedTokenSim * 0.6 + fullSim * 0.4;
  return Math.round(combined * 1000) / 1000;
}

export function computeArabicNameSimilarity(nameA: string, nameB: string): number {
  const normA = normalizeArabicText(nameA);
  const normB = normalizeArabicText(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const compactA = compactArabicName(normA);
  const compactB = compactArabicName(normB);
  if (compactA === compactB) return 0.98;

  const tokensA = compactA.split(' ').filter(Boolean);
  const tokensB = compactB.split(' ').filter(Boolean);
  return scoreCompactedArabicNames(compactA, tokensA, compactB, tokensB);
}

export function extractSourceStudentLinkId(notes?: string): string | null {
  if (!notes) return null;
  const match = notes.match(/\[src:([^\]]+)\]/);
  return match ? match[1].trim() : null;
}

export function defaultUpdateSelection(): SelectiveUpdateSelection {
  return {
    name: false,
    registrationNumber: false,
    fatherPhone: false,
    birthDate: false,
  };
}

export function buildStudentDbIndex(
  students: Student[],
  classes: SchoolClass[],
  sections: Section[],
  academicYears: AcademicYear[],
  targetYearId: string
): StudentDbIndex {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const classMap = new Map<string, SchoolClass>();
  for (const c of classes) classMap.set(c.id, c);

  const sectionMap = new Map<string, Section>();
  const sectionsByClassId = new Map<string, Section[]>();
  for (const s of sections) {
    sectionMap.set(s.id, s);
    let list = sectionsByClassId.get(s.classId);
    if (!list) {
      list = [];
      sectionsByClassId.set(s.classId, list);
    }
    list.push(s);
  }

  const yearMap = new Map<string, AcademicYear>();
  for (const y of academicYears) yearMap.set(y.id, y);

  const targetClasses = filterClassesByAcademicYear(classes, targetYearId, currentYear?.id);
  const targetYearClassesByLabel = new Map<string, SchoolClass[]>();
  for (const c of targetClasses) {
    const label = normalizeSchoolLabel(c.name);
    let list = targetYearClassesByLabel.get(label);
    if (!list) {
      list = [];
      targetYearClassesByLabel.set(label, list);
    }
    list.push(c);
  }

  const byId = new Map<string, IndexedDbStudent>();
  const byRegInTargetYear = new Map<string, IndexedDbStudent[]>();
  const byRegOtherYears = new Map<string, IndexedDbStudent[]>();
  const bySourceStudentIdInTargetYear = new Map<string, IndexedDbStudent>();
  const byExactNormName = new Map<string, IndexedDbStudent[]>();
  const byFirstToken = new Map<string, IndexedDbStudent[]>();
  const bySecondToken = new Map<string, IndexedDbStudent[]>();
  const byFirstPrefix = new Map<string, IndexedDbStudent[]>();

  const pushToBucket = (map: Map<string, IndexedDbStudent[]>, key: string, item: IndexedDbStudent) => {
    if (!key) return;
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(item);
  };

  for (const stu of students) {
    const normalizedName = normalizeArabicText(stu.name);
    const compactName = compactArabicName(normalizedName);
    const tokens = compactName.split(' ').filter(Boolean);
    const regNormalized = normalizeRegistrationNumber(stu.registrationNumber);

    const indexed: IndexedDbStudent = {
      student: stu,
      normalizedName,
      compactName,
      tokens,
      regNormalized,
      yearName: yearMap.get(stu.academicYearId)?.name || stu.academicYearId || 'غير محدد',
      className: classMap.get(stu.classId)?.name || 'غير محدد',
      sectionName: stu.sectionId ? (sectionMap.get(stu.sectionId)?.name || stu.sectionId) : 'بدون شعبة',
    };

    byId.set(stu.id, indexed);

    if (stu.academicYearId === targetYearId) {
      if (regNormalized) pushToBucket(byRegInTargetYear, regNormalized, indexed);
      const srcId = extractSourceStudentLinkId(stu.notes);
      if (srcId && !bySourceStudentIdInTargetYear.has(srcId)) {
        bySourceStudentIdInTargetYear.set(srcId, indexed);
      }
    } else {
      if (regNormalized) pushToBucket(byRegOtherYears, regNormalized, indexed);
    }

    pushToBucket(byExactNormName, compactName, indexed);
    if (tokens[0]) {
      pushToBucket(byFirstToken, tokens[0], indexed);
      if (tokens[0].length >= 2) {
        pushToBucket(byFirstPrefix, tokens[0].slice(0, 2), indexed);
      }
    }
    if (tokens[1]) {
      pushToBucket(bySecondToken, tokens[1], indexed);
    }
  }

  return {
    targetYearId,
    classMap,
    sectionMap,
    yearMap,
    targetYearClassesByLabel,
    sectionsByClassId,
    byId,
    byRegInTargetYear,
    byRegOtherYears,
    bySourceStudentIdInTargetYear,
    byExactNormName,
    byFirstToken,
    bySecondToken,
    byFirstPrefix,
  };
}

function toMatchSummary(
  indexed: IndexedDbStudent,
  targetYearId: string,
  similarityScore: number,
  matchReason: string
): DbStudentMatchSummary {
  return {
    student: indexed.student,
    academicYearId: indexed.student.academicYearId,
    academicYearName: indexed.yearName,
    className: indexed.className,
    sectionName: indexed.sectionName,
    similarityScore,
    matchReason,
    isSameAcademicYear: indexed.student.academicYearId === targetYearId,
  };
}

export function createInitialPreviewRow(raw: {
  rowNumber: number;
  name: string;
  className: string;
  sectionName: string;
  birthDate?: string;
  registrationNumber: string;
  fatherPhone: string;
}): ImportPreviewRow {
  return {
    rowId: `imp-row-${raw.rowNumber}-${Math.random().toString(36).slice(2, 7)}`,
    rowNumber: raw.rowNumber,
    name: raw.name ?? '',
    className: raw.className ?? '',
    sectionName: raw.sectionName ?? '',
    birthDate: raw.birthDate ?? '',
    registrationNumber: raw.registrationNumber ?? '',
    fatherPhone: raw.fatherPhone ?? '',
    errors: [],
    warnings: [],
    isValid: false,
    isEditedSinceValidation: false,
    matchStatus: 'new',
    matchConfidence: 'none',
    candidateMatches: [],
    identityResolution: 'none',
    importAction: 'create_new',
    newYearEnrollmentConfirmed: false,
    selectedUpdateFields: defaultUpdateSelection(),
    updateConfirmed: false,
  };
}

const UPDATE_FIELD_LABELS: Record<SelectiveUpdateFieldKey, string> = {
  name: 'اسم الطالب',
  registrationNumber: 'رقم القيد',
  fatherPhone: 'رقم هاتف الأب',
  birthDate: 'تاريخ التولد',
};

export function computeStudentFieldDiffs(
  row: ImportPreviewRow,
  existingStudent: Student,
  dbIndex?: StudentDbIndex,
  activeExcelRegCounts?: Map<string, number>
): StudentFieldDiffItem[] {
  const fields: SelectiveUpdateFieldKey[] = [
    'name',
    'registrationNumber',
    'fatherPhone',
    'birthDate',
  ];

  const cleanBirthExcel = row.birthDate.trim() ? parseExcelDateValue(row.birthDate.trim()) : '';

  return fields.map((field) => {
    const oldValue = String(existingStudent[field] ?? '').trim();
    const rawNew =
      field === 'birthDate'
        ? cleanBirthExcel
        : field === 'registrationNumber'
        ? normalizeRegistrationNumber(row.registrationNumber)
        : field === 'fatherPhone'
        ? normalizePhoneNumber(row.fatherPhone)
        : row.name.trim();

    if (!rawNew) {
      return {
        field,
        label: UPDATE_FIELD_LABELS[field],
        oldValue,
        newValue: '',
        hasChanged: false,
        canSelect: false,
        disabledReason: 'قيمة Excel فارغة — القيمة الحالية محمية ولن تُمسح',
      };
    }

    const hasChanged = rawNew !== oldValue;
    if (!hasChanged) {
      return {
        field,
        label: UPDATE_FIELD_LABELS[field],
        oldValue,
        newValue: rawNew,
        hasChanged: false,
        canSelect: false,
        disabledReason: 'القيمة مطابقة للسجل الحالي',
      };
    }

    if (field === 'birthDate' && !isValidBirthDate(rawNew)) {
      return {
        field,
        label: UPDATE_FIELD_LABELS[field],
        oldValue,
        newValue: rawNew,
        hasChanged: true,
        canSelect: false,
        disabledReason: 'تاريخ التولد في Excel غير صالح',
      };
    }

    if (field === 'name' && rawNew.length < 3) {
      return {
        field,
        label: UPDATE_FIELD_LABELS[field],
        oldValue,
        newValue: rawNew,
        hasChanged: true,
        canSelect: false,
        disabledReason: 'اسم الطالب قصير جداً (أقل من 3 أحرف)',
      };
    }

    if (field === 'registrationNumber' && dbIndex) {
      const takenInDb = (dbIndex.byRegInTargetYear.get(rawNew) || []).some(
        (item) => item.student.id !== existingStudent.id
      );
      if (takenInDb) {
        return {
          field,
          label: UPDATE_FIELD_LABELS[field],
          oldValue,
          newValue: rawNew,
          hasChanged: true,
          canSelect: false,
          disabledReason: `رقم القيد «${rawNew}» مسجل لطالب آخر في نفس العام الدراسي`,
        };
      }
      if (activeExcelRegCounts && (activeExcelRegCounts.get(rawNew) || 0) > 1) {
        return {
          field,
          label: UPDATE_FIELD_LABELS[field],
          oldValue,
          newValue: rawNew,
          hasChanged: true,
          canSelect: false,
          disabledReason: `رقم القيد «${rawNew}» مكرر داخل ملف Excel`,
        };
      }
    }

    return {
      field,
      label: UPDATE_FIELD_LABELS[field],
      oldValue,
      newValue: rawNew,
      hasChanged: true,
      canSelect: true,
    };
  });
}

export function validateAndClassifyImportRows(
  rows: ImportPreviewRow[],
  dbIndex: StudentDbIndex
): ImportPreviewRow[] {
  const targetYearId = dbIndex.targetYearId;

  // Step 1: Precompute normalized text & intra-Excel index ONCE per row (O(N))
  const excelByReg = new Map<string, ImportPreviewRow[]>();
  const excelByCompactName = new Map<string, ImportPreviewRow[]>();
  const excelByFirstToken = new Map<string, ImportPreviewRow[]>();
  const precomputedByRowId = new Map<
    string,
    {
      cleanName: string;
      cleanClassName: string;
      cleanSectionName: string;
      cleanReg: string;
      cleanPhone: string;
      rawBirth: string;
      normalizedBirth: string;
      compact: string;
      tokens: string[];
    }
  >();

  for (const row of rows) {
    const cleanName = row.name.trim();
    const cleanClassName = row.className.trim();
    const cleanSectionName = row.sectionName.trim();
    const cleanReg = normalizeRegistrationNumber(row.registrationNumber);
    const cleanPhone = normalizePhoneNumber(row.fatherPhone);
    const rawBirth = row.birthDate.trim();
    const normalizedBirth = rawBirth ? parseExcelDateValue(rawBirth) : '';

    if (cleanReg) {
      let arr = excelByReg.get(cleanReg);
      if (!arr) {
        arr = [];
        excelByReg.set(cleanReg, arr);
      }
      arr.push(row);
    }

    const norm = normalizeArabicText(cleanName);
    const compact = compactArabicName(norm);
    const tokens = compact ? compact.split(' ').filter(Boolean) : [];

    precomputedByRowId.set(row.rowId, {
      cleanName,
      cleanClassName,
      cleanSectionName,
      cleanReg,
      cleanPhone,
      rawBirth,
      normalizedBirth,
      compact,
      tokens,
    });

    if (compact) {
      let arr = excelByCompactName.get(compact);
      if (!arr) {
        arr = [];
        excelByCompactName.set(compact, arr);
      }
      arr.push(row);

      const firstTok = tokens[0];
      if (firstTok) {
        let tokArr = excelByFirstToken.get(firstTok);
        if (!tokArr) {
          tokArr = [];
          excelByFirstToken.set(firstTok, tokArr);
        }
        tokArr.push(row);
      }
    }
  }

  return rows.map((row) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const pre = precomputedByRowId.get(row.rowId)!;
    const {
      cleanName,
      cleanClassName,
      cleanSectionName,
      cleanReg,
      cleanPhone,
      rawBirth,
      normalizedBirth,
      compact,
      tokens,
    } = pre;

    // Basic field checks
    if (!cleanName) {
      errors.push('اسم الطالب فارغ');
    } else if (cleanName.length < 3) {
      errors.push('اسم الطالب قصير جداً (أقل من 3 أحرف)');
    }

    if (!cleanClassName) {
      errors.push('اسم الصف فارغ');
    }

    if (rawBirth && !normalizedBirth) {
      errors.push('تاريخ التولد غير صالح');
    } else if (normalizedBirth && !isValidBirthDate(normalizedBirth)) {
      errors.push('تاريخ التولد غير صالح أو في المستقبل');
    }

    // Class & section resolution in target academic year
    let resolvedClass: SchoolClass | undefined;
    let resolvedClassId = '';
    let resolvedSectionId = '';
    let resolvedSectionName = '';

    if (cleanClassName) {
      const matchingClasses =
        dbIndex.targetYearClassesByLabel.get(normalizeSchoolLabel(cleanClassName)) || [];
      if (matchingClasses.length === 0) {
        errors.push(`الصف «${cleanClassName}» غير موجود في العام الدراسي المحدد.`);
      } else if (matchingClasses.length > 1) {
        errors.push(`اسم الصف «${cleanClassName}» مكرر ضمن العام الدراسي المحدد.`);
      } else {
        resolvedClass = matchingClasses[0];
        resolvedClassId = resolvedClass.id;
      }
    }

    if (resolvedClass) {
      const classSections = dbIndex.sectionsByClassId.get(resolvedClass.id) || [];
      if (cleanSectionName) {
        if (classSections.length === 0) {
          errors.push(`الصف «${resolvedClass.name}» لا يحتوي على شعب؛ اترك حقل الشعبة فارغاً.`);
        } else {
          const cleanSecLabel = normalizeSchoolLabel(cleanSectionName);
          const matchingSections = classSections.filter(
            (s) => normalizeSchoolLabel(s.name) === cleanSecLabel
          );
          if (matchingSections.length === 0) {
            errors.push(`الشعبة «${cleanSectionName}» غير موجودة ضمن الصف «${resolvedClass.name}».`);
          } else if (matchingSections.length > 1) {
            errors.push(`اسم الشعبة «${cleanSectionName}» غير فريد ضمن الصف «${resolvedClass.name}».`);
          } else {
            resolvedSectionId = matchingSections[0].id;
            resolvedSectionName = matchingSections[0].name;
          }
        }
      } else if (classSections.length === 1) {
        resolvedSectionId = classSections[0].id;
        resolvedSectionName = classSections[0].name;
      } else if (classSections.length > 1) {
        errors.push(`حقل الشعبة فارغ، والصف «${resolvedClass.name}» يحتوي على عدة شعب؛ يرجى تحديد الشعبة.`);
      }
    }

    // Intra-Excel duplicate inspection
    let intraDuplicate: IntraExcelDuplicateInfo | undefined;
    const prevIntraResolved = Boolean(row.intraDuplicate?.resolvedAsDifferent);

    if (cleanReg) {
      const sameRegRows = (excelByReg.get(cleanReg) || []).filter((r) => r.rowId !== row.rowId);
      if (sameRegRows.length > 0) {
        const peerRowNumbers = sameRegRows.map((r) => r.rowNumber);
        intraDuplicate = {
          kind: 'duplicate_reg',
          peerRowIds: sameRegRows.map((r) => r.rowId),
          peerRowNumbers,
          message: `رقم القيد «${cleanReg}» مكرر داخل ملف Excel في الصفوف: ${peerRowNumbers.join('، ')}`,
          resolvedAsDifferent: false,
        };
        errors.push(intraDuplicate.message);
      }
    }

    if (!intraDuplicate && cleanName) {
      const compact = compactArabicName(normalizeArabicText(cleanName));
      const sameNameRows = (excelByCompactName.get(compact) || []).filter(
        (r) => r.rowId !== row.rowId
      );
      if (sameNameRows.length > 0) {
        const peerNums = sameNameRows.map((r) => r.rowNumber);
        const allHaveDistinctRegs =
          Boolean(cleanReg) &&
          sameNameRows.every((p) => {
            const pr = precomputedByRowId.get(p.rowId)?.cleanReg || '';
            return Boolean(pr) && pr !== cleanReg;
          });

        if (allHaveDistinctRegs) {
          intraDuplicate = {
            kind: 'same_name_diff_reg',
            peerRowIds: sameNameRows.map((r) => r.rowId),
            peerRowNumbers: peerNums,
            message: `الاسم متطابق مع الصفوف (${peerNums.join('، ')}) داخل الملف مع اختلاف أرقام القيد — يرجى المراجعة`,
            resolvedAsDifferent: prevIntraResolved,
          };
          if (!prevIntraResolved) {
            warnings.push(intraDuplicate.message);
          }
        } else {
          intraDuplicate = {
            kind: 'duplicate_identity',
            peerRowIds: sameNameRows.map((r) => r.rowId),
            peerRowNumbers: peerNums,
            message: `طالب مكرر بالاسم داخل ملف Excel (صفوف: ${peerNums.join('، ')}) دون رقم قيد مميّز`,
            resolvedAsDifferent: prevIntraResolved,
          };
          if (!prevIntraResolved) {
            errors.push(intraDuplicate.message);
          }
        }
      } else {
        // Near-duplicate check inside Excel using precomputed tokens (O(1) precomputed text)
        const firstTok = tokens[0];
        const bucket = (firstTok ? excelByFirstToken.get(firstTok) : undefined) || [];
        const nearPeers = bucket.filter((p) => {
          if (p.rowId === row.rowId) return false;
          const pPre = precomputedByRowId.get(p.rowId)!;
          const bothHaveDistinctRegs =
            Boolean(cleanReg) && Boolean(pPre.cleanReg) && cleanReg !== pPre.cleanReg;
          const threshold = bothHaveDistinctRegs ? 0.92 : 0.85;
          const sim = scoreCompactedArabicNames(compact, tokens, pPre.compact, pPre.tokens);
          return sim >= threshold;
        });
        if (nearPeers.length > 0) {
          const peerNums = nearPeers.map((r) => r.rowNumber);
          intraDuplicate = {
            kind: 'similar_name',
            peerRowIds: nearPeers.map((r) => r.rowId),
            peerRowNumbers: peerNums,
            message: `تشابه قوي في الاسم داخل الملف مع الصفوف (${peerNums.join('، ')})`,
            resolvedAsDifferent: prevIntraResolved,
          };
          if (!prevIntraResolved) {
            warnings.push(intraDuplicate.message);
          }
        }
      }
    }

    // DB Existing Student Matching & Classification
    let matchStatus: MatchStatus = 'new';
    let matchConfidence: MatchConfidence = 'none';
    let matchedStudent: DbStudentMatchSummary | undefined;
    let candidateMatches: DbStudentMatchSummary[] = [];
    let identityResolution: IdentityResolution = row.identityResolution;
    let resolvedCandidateId = row.resolvedCandidateId;

    const regInTarget = cleanReg ? dbIndex.byRegInTargetYear.get(cleanReg) || [] : [];
    const regInOtherYears = cleanReg ? dbIndex.byRegOtherYears.get(cleanReg) || [] : [];

    // Helper to classify a known DB student relative to targetYearId + resolvedClassId/SectionId
    const classifyKnownStudent = (
      indexed: IndexedDbStudent,
      score: number,
      reason: string
    ): { status: MatchStatus; summary: DbStudentMatchSummary } => {
      if (indexed.student.academicYearId === targetYearId) {
        const sameClass = resolvedClassId && indexed.student.classId === resolvedClassId;
        const sameSection = (indexed.student.sectionId || '') === (resolvedSectionId || '');
        return {
          status:
            sameClass && sameSection
              ? 'existing_same_class_section'
              : 'existing_other_class_section',
          summary: toMatchSummary(indexed, targetYearId, score, reason),
        };
      }
      // Check if this previous-year student is ALREADY enrolled in targetYearId via [src:id]
      const alreadyLinked = dbIndex.bySourceStudentIdInTargetYear.get(indexed.student.id);
      if (alreadyLinked) {
        const sameClass = resolvedClassId && alreadyLinked.student.classId === resolvedClassId;
        const sameSection = (alreadyLinked.student.sectionId || '') === (resolvedSectionId || '');
        return {
          status:
            sameClass && sameSection
              ? 'existing_same_class_section'
              : 'existing_other_class_section',
          summary: toMatchSummary(
            alreadyLinked,
            targetYearId,
            score,
            'الطالب مسجل مسبقاً في العام المستهدف عبر ربط الهوية'
          ),
        };
      }
      return {
        status: 'previous_academic_year',
        summary: toMatchSummary(indexed, targetYearId, score, reason),
      };
    };

    if (regInTarget.length > 0) {
      const targetMatch = regInTarget[0];
      const nameSim = cleanName ? computeArabicNameSimilarity(cleanName, targetMatch.student.name) : 1;
      matchConfidence = 'confirmed';
      identityResolution = 'same_person';
      resolvedCandidateId = targetMatch.student.id;
      const classified = classifyKnownStudent(
        targetMatch,
        nameSim,
        `تطابق رقم القيد (${cleanReg}) في العام الدراسي المستهدف`
      );
      matchStatus = classified.status;
      matchedStudent = classified.summary;
      if (cleanName && nameSim < 0.45) {
        errors.push(
          `رقم القيد «${cleanReg}» مسجل في العام المستهدف لطالب آخر باسم مختلف («${targetMatch.student.name}»)`
        );
      } else if (classified.status === 'existing_other_class_section') {
        warnings.push(
          `الطالب موجود في العام نفسه ضمن «${classified.summary.className} - ${classified.summary.sectionName}»`
        );
      } else {
        warnings.push('الطالب مسجل مسبقاً في نفس الصف والشعبة (سيتم تخطيه ما لم تختر تحديث بياناته)');
      }
    } else if (regInOtherYears.length > 0) {
      // Pick most relevant match from previous academic years (prefer exact/high name similarity)
      const sortedOther = [...regInOtherYears].sort((a, b) => {
        const sa = cleanName ? computeArabicNameSimilarity(cleanName, a.student.name) : 0;
        const sb = cleanName ? computeArabicNameSimilarity(cleanName, b.student.name) : 0;
        return sb - sa;
      });
      const prevMatch = sortedOther[0];
      const nameSim = cleanName ? computeArabicNameSimilarity(cleanName, prevMatch.student.name) : 1;
      matchConfidence = 'confirmed';
      identityResolution = 'same_person';
      resolvedCandidateId = prevMatch.student.id;
      const classified = classifyKnownStudent(
        prevMatch,
        nameSim,
        `تطابق رقم القيد (${cleanReg}) مع سجل من سنة دراسية سابقة (${prevMatch.yearName})`
      );
      matchStatus = classified.status;
      matchedStudent = classified.summary;
      if (classified.status === 'previous_academic_year') {
        warnings.push(
          `طالب من سنة دراسية سابقة (${prevMatch.yearName} · ${prevMatch.className}) — بانتظار اعتماد التسجيل للسنة الجديدة`
        );
      }
    } else if (cleanName.length >= 3) {
      // Candidate similarity search using indexed blocking buckets (never O(N*M))
      const candidatesSet = new Set<IndexedDbStudent>();

      for (const item of dbIndex.byExactNormName.get(compact) || []) candidatesSet.add(item);
      if (tokens[0]) {
        for (const item of dbIndex.byFirstToken.get(tokens[0]) || []) candidatesSet.add(item);
        if (tokens[0].length >= 2) {
          for (const item of dbIndex.byFirstPrefix.get(tokens[0].slice(0, 2)) || []) {
            candidatesSet.add(item);
          }
        }
      }
      if (tokens[1]) {
        for (const item of dbIndex.bySecondToken.get(tokens[1]) || []) candidatesSet.add(item);
      }

      const scored: DbStudentMatchSummary[] = [];
      for (const cand of candidatesSet) {
        const rawScore =
          compact === cand.compactName
            ? 1
            : scoreCompactedArabicNames(compact, tokens, cand.compactName, cand.tokens);
        if (rawScore >= 0.76) {
          const sameYear = cand.student.academicYearId === targetYearId;
          const bothHaveDiffRegs =
            Boolean(cleanReg) && Boolean(cand.regNormalized) && cleanReg !== cand.regNormalized;
          const reason =
            rawScore >= 0.99
              ? bothHaveDiffRegs
                ? `اسم مطابق هجائياً مع اختلاف رقم القيد (${cand.regNormalized})`
                : sameYear
                ? 'تطابق تام في الاسم العربي ضمن العام الحالي'
                : `تطابق تام في الاسم العربي (${cand.yearName})`
              : rawScore >= 0.88
              ? `تشابه قوي في الاسم العربي (${Math.round(rawScore * 100)}%)`
              : `تشابه محتمل في الاسم العربي (${Math.round(rawScore * 100)}%)`;

          scored.push(toMatchSummary(cand, targetYearId, rawScore, reason));
        }
      }

      scored.sort((a, b) => {
        if (Math.abs(b.similarityScore - a.similarityScore) > 0.02) {
          return b.similarityScore - a.similarityScore;
        }
        if (a.isSameAcademicYear !== b.isSameAcademicYear) {
          return a.isSameAcademicYear ? -1 : 1;
        }
        return a.student.name.localeCompare(b.student.name, 'ar');
      });

      candidateMatches = scored.slice(0, 5);

      if (identityResolution === 'different_people') {
        matchStatus = 'new';
        matchConfidence = 'none';
        matchedStudent = undefined;
        resolvedCandidateId = undefined;
      } else if (identityResolution === 'same_person') {
        const picked =
          candidateMatches.find((c) => c.student.id === resolvedCandidateId) ||
          candidateMatches[0];
        if (picked) {
          const indexedPicked = dbIndex.byId.get(picked.student.id);
          if (indexedPicked) {
            matchConfidence = picked.similarityScore >= 0.88 ? 'high' : 'possible';
            resolvedCandidateId = picked.student.id;
            const classified = classifyKnownStudent(
              indexedPicked,
              picked.similarityScore,
              picked.matchReason
            );
            matchStatus = classified.status;
            matchedStudent = classified.summary;
          }
        } else {
          identityResolution = 'none';
          resolvedCandidateId = undefined;
        }
      } else if (candidateMatches.length > 0) {
        const top = candidateMatches[0];
        matchStatus = 'potential_match';
        matchConfidence = top.similarityScore >= 0.88 ? 'high' : 'possible';
        matchedStudent = top;
        identityResolution = 'pending';
        warnings.push(
          `تطابق محتمل مع «${top.student.name}» (${top.academicYearName} · ${top.className}) — حدد «نفس الشخص» أو «شخصان مختلفان»`
        );
      } else {
        identityResolution = 'none';
        resolvedCandidateId = undefined;
      }
    }

    // Reconcile importAction safely (no auto-update or auto-merge!)
    let importAction: ImportRowAction = row.importAction;
    let newYearEnrollmentConfirmed = row.newYearEnrollmentConfirmed;
    let updateConfirmed = row.updateConfirmed;
    let selectedUpdateFields = { ...row.selectedUpdateFields };

    if (matchStatus === 'new') {
      importAction = 'create_new';
      newYearEnrollmentConfirmed = false;
      updateConfirmed = false;
      selectedUpdateFields = defaultUpdateSelection();
    } else if (matchStatus === 'potential_match') {
      importAction = 'skip';
      newYearEnrollmentConfirmed = false;
      updateConfirmed = false;
    } else if (matchStatus === 'previous_academic_year') {
      if (importAction !== 'skip' && importAction !== 'enroll_new_year') {
        importAction = 'enroll_new_year';
      }
      updateConfirmed = false;
    } else {
      // existing_same_class_section or existing_other_class_section
      if (importAction !== 'update_existing' && importAction !== 'skip') {
        importAction = 'skip';
      }
      newYearEnrollmentConfirmed = false;
    }

    // Re-evaluate selective update validity if chosen
    if (importAction === 'update_existing' && matchedStudent) {
      const diffs = computeStudentFieldDiffs(
        {
          ...row,
          name: cleanName,
          registrationNumber: cleanReg,
          fatherPhone: cleanPhone,
          birthDate: normalizedBirth,
        },
        matchedStudent.student,
        dbIndex
      );
      const anySelected = diffs.some((d) => d.canSelect && selectedUpdateFields[d.field]);
      if (!anySelected) {
        warnings.push('تم اختيار التحديث دون تحديد حقول صالحة للتعديل.');
        updateConfirmed = false;
      }
    }

    return {
      ...row,
      birthDate: normalizedBirth || rawBirth,
      resolvedClassId: resolvedClassId || undefined,
      resolvedSectionId: resolvedSectionId || undefined,
      resolvedClassName: resolvedClass?.name,
      resolvedSectionName: resolvedSectionName || undefined,
      errors: [...new Set(errors)],
      warnings: [...new Set(warnings)],
      isValid: errors.length === 0,
      isEditedSinceValidation: false,
      matchStatus,
      matchConfidence,
      matchedStudent,
      candidateMatches,
      identityResolution,
      resolvedCandidateId,
      intraDuplicate,
      importAction,
      newYearEnrollmentConfirmed,
      selectedUpdateFields,
      updateConfirmed,
    };
  });
}

export function summarizeImportRows(
  rows: ImportPreviewRow[],
  removedRowsCount: number
): ImportBatchSummary {
  let validRowsCount = 0;
  let errorRowsCount = 0;
  let newStudentsCount = 0;
  let existingSameClassCount = 0;
  let existingOtherClassCount = 0;
  let previousYearCount = 0;
  let potentialMatchCount = 0;
  let pendingReviewCount = 0;
  let intraExcelDuplicateCount = 0;
  let readyToAddCount = 0;
  let readyToEnrollCount = 0;
  let readyToUpdateCount = 0;
  let skippedCount = 0;

  for (const r of rows) {
    if (r.isValid) validRowsCount++;
    else errorRowsCount++;

    if (r.matchStatus === 'new') newStudentsCount++;
    else if (r.matchStatus === 'existing_same_class_section') existingSameClassCount++;
    else if (r.matchStatus === 'existing_other_class_section') existingOtherClassCount++;
    else if (r.matchStatus === 'previous_academic_year') previousYearCount++;
    else if (r.matchStatus === 'potential_match') potentialMatchCount++;

    const hasUnresolvedPotential =
      r.matchStatus === 'potential_match' && r.identityResolution === 'pending';
    const hasUnresolvedIntraWarning =
      Boolean(r.intraDuplicate) && !r.intraDuplicate!.resolvedAsDifferent;
    const hasUnconfirmedPrevYear =
      r.matchStatus === 'previous_academic_year' &&
      r.importAction === 'enroll_new_year' &&
      !r.newYearEnrollmentConfirmed;
    const hasUnconfirmedUpdate =
      r.importAction === 'update_existing' && !r.updateConfirmed;

    if (
      hasUnresolvedPotential ||
      hasUnresolvedIntraWarning ||
      hasUnconfirmedPrevYear ||
      hasUnconfirmedUpdate
    ) {
      pendingReviewCount++;
    }

    if (r.intraDuplicate) intraExcelDuplicateCount++;

    if (r.isValid) {
      if (r.importAction === 'create_new') readyToAddCount++;
      else if (r.importAction === 'enroll_new_year' && r.newYearEnrollmentConfirmed) {
        readyToEnrollCount++;
      } else if (r.importAction === 'update_existing' && r.updateConfirmed) {
        readyToUpdateCount++;
      } else if (r.importAction === 'skip') {
        skippedCount++;
      }
    }
  }

  return {
    totalActiveRows: rows.length,
    validRowsCount,
    errorRowsCount,
    removedRowsCount,
    newStudentsCount,
    existingSameClassCount,
    existingOtherClassCount,
    previousYearCount,
    potentialMatchCount,
    pendingReviewCount,
    intraExcelDuplicateCount,
    readyToAddCount,
    readyToEnrollCount,
    readyToUpdateCount,
    skippedCount,
  };
}

export interface PreparedImportTransaction {
  ok: boolean;
  blockingErrors: string[];
  newStudents: Student[];
  updates: StudentSelectiveUpdatePayload[];
  skippedCount: number;
  distribution: ImportClassSectionDistribution[];
}

/**
 * Re-verifies every row right before final commit against the live database index
 * so concurrent DB modifications during preview never cause duplicate/corrupt writes.
 */
export function prepareImportTransaction(
  rows: ImportPreviewRow[],
  liveDbIndex: StudentDbIndex,
  existingStudentsCount: number
): PreparedImportTransaction {
  const blockingErrors: string[] = [];

  if (rows.length === 0) {
    return {
      ok: false,
      blockingErrors: ['لا توجد صفوف صالحة في دفعة الاستيراد.'],
      newStudents: [],
      updates: [],
      skippedCount: 0,
      distribution: [],
    };
  }

  // Track active Excel registration numbers to detect conflicts during selective updates too
  const activeExcelRegCounts = new Map<string, number>();
  for (const r of rows) {
    const reg = normalizeRegistrationNumber(r.registrationNumber);
    if (reg) activeExcelRegCounts.set(reg, (activeExcelRegCounts.get(reg) || 0) + 1);
  }

  const newStudents: Student[] = [];
  const updates: StudentSelectiveUpdatePayload[] = [];
  const seenBatchRegs = new Set<string>();
  const seenUpdatedIds = new Set<string>();
  const distMap = new Map<string, ImportClassSectionDistribution>();
  let skippedCount = 0;
  const now = Date.now();

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];

    if (row.isEditedSinceValidation) {
      blockingErrors.push(`الصف ${row.rowNumber}: تم تعديل البيانات دون الضغط على «إعادة الفحص».`);
      continue;
    }

    if (!row.isValid || row.errors.length > 0) {
      blockingErrors.push(`الصف ${row.rowNumber} (${row.name || 'بدون اسم'}): ${row.errors[0] || 'يحتوي على أخطاء'}`);
      continue;
    }

    if (row.matchStatus === 'potential_match' && row.identityResolution === 'pending') {
      blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): تطابق اسم محتمل بانتظار تحديد «نفس الشخص» أو «شخصان مختلفان».`);
      continue;
    }

    if (row.intraDuplicate && !row.intraDuplicate.resolvedAsDifferent) {
      blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): تكرار/تشابه داخل ملف Excel بانتظار المراجعة.`);
      continue;
    }

    if (row.importAction === 'skip') {
      skippedCount++;
      continue;
    }

    if (row.importAction === 'enroll_new_year') {
      if (!row.newYearEnrollmentConfirmed) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): طالب من سنة سابقة بانتظار تأكيد تسجيله في السنة الجديدة.`);
        continue;
      }
      if (!row.matchedStudent) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): تعذر العثور على السجل السابق المرتبط.`);
        continue;
      }
      // Concurrent guard: ensure this previous-year student wasn't enrolled while modal was open
      if (liveDbIndex.bySourceStudentIdInTargetYear.has(row.matchedStudent.student.id)) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): تم تسجيل هذا الطالب في العام المستهدف مسبقاً أثناء المعاينة.`);
        continue;
      }
    }

    if (row.importAction === 'create_new' || row.importAction === 'enroll_new_year') {
      if (!row.resolvedClassId) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): لم يتم تحديد الصف الدراسي في النظام.`);
        continue;
      }

      const cleanReg = normalizeRegistrationNumber(row.registrationNumber);
      if (cleanReg) {
        if (seenBatchRegs.has(cleanReg)) {
          blockingErrors.push(`الصف ${row.rowNumber}: رقم القيد «${cleanReg}» مكرر داخل الدفعة.`);
          continue;
        }
        if (liveDbIndex.byRegInTargetYear.has(cleanReg)) {
          blockingErrors.push(`الصف ${row.rowNumber}: رقم القيد «${cleanReg}» أصبح مسجلاً في العام المستهدف لطالب آخر.`);
          continue;
        }
        seenBatchRegs.add(cleanReg);
      }

      const cleanBirth = row.birthDate.trim() ? parseExcelDateValue(row.birthDate.trim()) : '';
      const cleanPhone = normalizePhoneNumber(row.fatherPhone);
      const prevStudent = row.matchedStudent?.student;
      const srcMarker =
        row.importAction === 'enroll_new_year' && prevStudent
          ? `[src:${prevStudent.id}]`
          : undefined;
      const inheritedStatus: StudentStatus =
        prevStudent?.status === 'affiliated' ? 'affiliated' : 'regular';

      const newStudent: Student = {
        id: `stu-${now}-${idx}-${Math.floor(Math.random() * 10000)}`,
        name: row.name.trim(),
        registrationNumber: cleanReg || prevStudent?.registrationNumber || undefined,
        fatherPhone: cleanPhone || prevStudent?.fatherPhone || undefined,
        birthDate: cleanBirth || prevStudent?.birthDate || undefined,
        seatNumber: existingStudentsCount + newStudents.length + 1,
        academicYearId: liveDbIndex.targetYearId,
        classId: row.resolvedClassId,
        sectionId: row.resolvedSectionId || '',
        gender: prevStudent?.gender === 'female' ? 'female' : 'male',
        status: inheritedStatus,
        notes: srcMarker,
        isGeneralExempt: false,
        individualExemptions: [],
      };
      newStudents.push(newStudent);

      const distKey = `${row.resolvedClassId}::${row.resolvedSectionId || ''}`;
      const existingDist = distMap.get(distKey);
      if (existingDist) {
        existingDist.addedCount++;
      } else {
        distMap.set(distKey, {
          classId: row.resolvedClassId,
          className: row.resolvedClassName || liveDbIndex.classMap.get(row.resolvedClassId)?.name || 'غير محدد',
          sectionId: row.resolvedSectionId || '',
          sectionName: row.resolvedSectionName || 'بدون شعبة',
          addedCount: 1,
        });
      }
      continue;
    }

    if (row.importAction === 'update_existing') {
      if (!row.matchedStudent) {
        blockingErrors.push(`الصف ${row.rowNumber}: لم يتم تحديد الطالب المستهدف للتحديث.`);
        continue;
      }
      if (!row.updateConfirmed) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): لم يتم تأكيد اختيار الحقول للتحديث.`);
        continue;
      }

      const liveMatched = liveDbIndex.byId.get(row.matchedStudent.student.id)?.student;
      if (!liveMatched) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): الطالب المستهدف لم يعد موجوداً في قاعدة البيانات.`);
        continue;
      }

      if (seenUpdatedIds.has(liveMatched.id)) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): لا يمكن تحديث الطالب نفسه في أكثر من صف داخل نفس الدفعة.`);
        continue;
      }
      seenUpdatedIds.add(liveMatched.id);

      const diffs = computeStudentFieldDiffs(row, liveMatched, liveDbIndex, activeExcelRegCounts);
      const chosen = diffs.filter((d) => d.canSelect && row.selectedUpdateFields[d.field]);

      if (chosen.length === 0) {
        blockingErrors.push(`الصف ${row.rowNumber} (${row.name}): لم يتم تحديد أي حقل صالح للتحديث.`);
        continue;
      }

      const fields: Partial<Pick<Student, SelectiveUpdateFieldKey>> = {};
      const changes: StudentSelectiveUpdatePayload['changes'] = [];

      for (const item of chosen) {
        // Strict rule: never overwrite non-empty existing field with empty Excel value
        if (!item.newValue) continue;
        if (item.field === 'registrationNumber') {
          if (seenBatchRegs.has(item.newValue)) {
            blockingErrors.push(`الصف ${row.rowNumber}: رقم القيد المحدث «${item.newValue}» مكرر داخل الدفعة.`);
            continue;
          }
          seenBatchRegs.add(item.newValue);
        }
        fields[item.field] = item.newValue;
        changes.push({
          field: item.field,
          label: item.label,
          oldValue: item.oldValue || 'غير مسجل',
          newValue: item.newValue,
        });
      }

      if (changes.length > 0) {
        updates.push({
          studentId: liveMatched.id,
          studentName: liveMatched.name,
          className: row.matchedStudent.className,
          sectionName: row.matchedStudent.sectionName,
          academicYearId: liveMatched.academicYearId,
          fields,
          changes,
        });
      }
    }
  }

  const distribution = Array.from(distMap.values()).sort((a, b) => {
    const classCmp = a.className.localeCompare(b.className, 'ar');
    if (classCmp !== 0) return classCmp;
    return a.sectionName.localeCompare(b.sectionName, 'ar');
  });

  if (blockingErrors.length === 0 && newStudents.length === 0 && updates.length === 0) {
    blockingErrors.push('جميع الصفوف محددة كـ «تخطي»؛ لا توجد عمليات إضافة أو تحديث لتنفيذها.');
  }

  return {
    ok: blockingErrors.length === 0,
    blockingErrors,
    newStudents,
    updates,
    skippedCount,
    distribution,
  };
}
