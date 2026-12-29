import React, { useEffect, useState } from 'react';
import {
  PaperSize,
  Student,
  AppSettings,
  GradeRecord,
  StudentComprehensiveEvaluation,
  Subject,
  StudentCardTemplateConfig,
} from '../../types';
import { db } from '../../services/storage';
import { StudentCardCanvas } from './StudentCardCanvas';

export interface StudentGradeCardFinalSummary {
  isGeneralExempt: boolean;
  finalStatusText: string;
  finalStatusBadgeClass: string;
}

interface StudentGradeCardProps {
  student: Student;
  academicYearId: string;
  academicYearName?: string;
  classId: string;
  className?: string;
  sectionId: string;
  sectionName?: string;
  subjects: Subject[];
  grades?: Record<string, GradeRecord>;
  evaluation?: StudentComprehensiveEvaluation | null;
  gradesLoaded?: boolean;
  finalStatusSummary?: StudentGradeCardFinalSummary | null;
  settings: AppSettings;
  paperSize?: PaperSize;
  orientation?: 'portrait' | 'landscape';
  templateConfig?: StudentCardTemplateConfig;
  adminStudentSequence?: number | string | null;
  showResultRows?: boolean;
  enableSubjectKashida?: boolean;
}

/**
 * Printable & preview Student Grade Card sheet.
 * Renders the user-authored free-form layout inside the preserved outer gold border.
 */
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({
  student,
  academicYearName,
  classId,
  className,
  sectionName,
  settings,
  paperSize = 'A5',
  orientation = 'portrait',
  templateConfig,
  subjects,
  grades,
  evaluation,
  gradesLoaded = false,
  finalStatusSummary,
  adminStudentSequence,
  showResultRows = false,
  enableSubjectKashida,
}) => {
  const [storedTemplate, setStoredTemplate] = useState<StudentCardTemplateConfig>(() =>
    templateConfig || db.getStudentCardTemplate()
  );

  useEffect(() => {
    if (templateConfig) {
      setStoredTemplate(templateConfig);
      return;
    }
    setStoredTemplate(db.getStudentCardTemplate());
    const unsub = db.subscribe(() => {
      setStoredTemplate(db.getStudentCardTemplate());
    });
    return () => {
      unsub();
    };
  }, [templateConfig]);

  const activeConfig = templateConfig || storedTemplate;
  const resolvedEnableSubjectKashida =
    enableSubjectKashida ?? activeConfig?.tableConfig?.subjectKashidaEnabled === true;

  return (
    <StudentCardCanvas
      config={activeConfig}
      student={student}
      academicYearName={academicYearName}
      classId={classId}
      className={className}
      sectionName={sectionName}
      settings={settings}
      paperSize={paperSize}
      orientation={orientation}
      isEditor={false}
      subjects={subjects}
      grades={grades}
      evaluation={evaluation}
      gradesLoaded={gradesLoaded}
      finalStatusSummary={finalStatusSummary}
      adminStudentSequence={adminStudentSequence}
      showResultRows={showResultRows}
      enableSubjectKashida={resolvedEnableSubjectKashida}
    />
  );
};
