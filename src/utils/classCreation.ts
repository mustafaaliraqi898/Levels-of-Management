import { SchoolClass, SchoolClassType, Section } from '../types';
import { db } from '../services/storage';

export const PRESET_SECTIONS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
export const STAGE_OPTIONS = ['ابتدائي', 'متوسطة', 'ثانوي', 'إعدادي'];
export const CLASS_TYPE_OPTIONS: { value: SchoolClassType; label: string; description: string }[] = [
  {
    value: 'non_final',
    label: 'صف غير منتهي',
    description: 'صف دراسي انتقالي ضمن المرحلة',
  },
  {
    value: 'final',
    label: 'صف منتهي',
    description: 'صف نهاية مرحلة دراسية',
  },
];

export function getClassTypeLabel(classType?: SchoolClassType): string {
  if (classType === 'non_final') return 'صف غير منتهي';
  if (classType === 'final') return 'صف منتهي';
  return 'غير محدد';
}

export function autoDetectStage(className: string): string {
  const clean = className.trim().toLowerCase();
  if (!clean) return '';

  if (clean.includes('متوسط') || clean.includes('المتوسط')) {
    return 'متوسطة';
  }
  if (clean.includes('ابتدائي') || clean.includes('الابتدائي') || clean.includes('ابتدائية')) {
    return 'ابتدائي';
  }
  if (
    clean.includes('علمي') ||
    clean.includes('أدبي') ||
    clean.includes('ادبي') ||
    clean.includes('إعدادي') ||
    clean.includes('اعدادي') ||
    clean.includes('تطبيقي') ||
    clean.includes('إحيائي') ||
    clean.includes('احيائي') ||
    clean.includes('رابع') ||
    clean.includes('خامس') ||
    clean.includes('سادس')
  ) {
    if (clean.includes('ابتدائي') || clean.includes('ابتدائية')) return 'ابتدائي';
    return 'إعدادي';
  }
  if (clean.includes('ثانوي') || clean.includes('الثانوي')) {
    return 'ثانوي';
  }
  return '';
}

export function parseSectionsToCreate(
  presetSections: Record<string, boolean>,
  manualSectionsInput: string
): string[] {
  const presetChosen = PRESET_SECTIONS.filter((sec) => Boolean(presetSections[sec]));
  const manualClean = manualSectionsInput.trim();
  const manualChosen = manualClean
    ? manualClean
        .split(/[,،;]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    : [];

  return Array.from(new Set([...presetChosen, ...manualChosen]));
}

export interface CreateClassWithSectionsInput {
  name: string;
  stage: string;
  classType: SchoolClassType | '';
  presetSections: Record<string, boolean>;
  manualSectionsInput: string;
  academicYearId: string;
  existingClassesCountForYear: number;
}

export type CreateClassWithSectionsResult =
  | {
      success: true;
      schoolClass: SchoolClass;
      sections: Section[];
      message: string;
    }
  | {
      success: false;
      error: string;
    };

/**
 * Shared class + sections creation pipeline reused across Classes Management,
 * Admin Grade Card, and Individual Student Card views.
 */
export function createClassWithSections(
  input: CreateClassWithSectionsInput
): CreateClassWithSectionsResult {
  const cleanName = input.name.trim();
  if (!cleanName) {
    return { success: false, error: 'يرجى إدخال اسم الصف الدراسي.' };
  }

  if (!input.stage) {
    return { success: false, error: 'يرجى تحديد المرحلة الدراسية.' };
  }

  if (input.classType !== 'non_final' && input.classType !== 'final') {
    return {
      success: false,
      error: 'يرجى تحديد نوع الصف الدراسي (صف غير منتهي أو صف منتهي) قبل الحفظ.',
    };
  }

  if (!input.academicYearId) {
    return { success: false, error: 'يرجى تحديد العام الدراسي قبل إضافة الصف.' };
  }

  if (db.isClassNameTaken(cleanName, undefined, input.academicYearId)) {
    return {
      success: false,
      error: `اسم الصف «${cleanName}» مسجل مسبقاً في هذا العام الدراسي.`,
    };
  }

  const combinedSections = parseSectionsToCreate(
    input.presetSections,
    input.manualSectionsInput
  );

  const newClass = db.addClass({
    name: cleanName,
    stage: input.stage,
    classType: input.classType,
    order: input.existingClassesCountForYear + 1,
    academicYearId: input.academicYearId,
  });

  if (!newClass || !newClass.id) {
    return {
      success: false,
      error: (newClass as any)?.error || 'تعذر إضافة الصف الدراسي لعدم توفر الصلاحية.',
    };
  }

  const createdSections: Section[] = [];
  for (const secName of combinedSections) {
    if (!db.isSectionNameTaken(newClass.id, secName)) {
      const createdSection = db.addSection({
        classId: newClass.id,
        name: secName,
      });
      if (createdSection && createdSection.id) {
        createdSections.push(createdSection);
      }
    }
  }

  return {
    success: true,
    schoolClass: newClass,
    sections: createdSections,
    message: `تمت إضافة الصف الدراسي «${cleanName}» (${input.stage} - ${getClassTypeLabel(input.classType)}) مع ${createdSections.length} شعبة بنجاح.`,
  };
}
