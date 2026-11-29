import React from 'react';
import { PaperSize, Student, AppSettings, GradeRecord, StudentComprehensiveEvaluation, Subject } from '../../types';

export interface StudentGradeCardFinalSummary {
  isGeneralExempt: boolean;
  finalStatusText: string;
  finalStatusBadgeClass: string;
}
interface StudentGradeCardProps {
  student: Student; academicYearId: string; academicYearName?: string; classId: string; className?: string;
  sectionId: string; sectionName?: string; subjects: Subject[]; grades: Record<string, GradeRecord>;
  evaluation: StudentComprehensiveEvaluation; finalStatusSummary: StudentGradeCardFinalSummary;
  settings: AppSettings; paperSize?: PaperSize; orientation?: 'portrait' | 'landscape';
}

/** Temporary reset: intentionally renders a completely blank print sheet. */
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({ paperSize = 'A5', orientation = 'portrait' }) => (
  <div
    className="student-grade-card-sheet bg-white w-full h-full"
    style={{ background: '#fff', border: 'none', outline: 'none', boxShadow: 'none', padding: 0, margin: 0, minHeight: '100%', boxSizing: 'border-box' }}
    data-paper-size={paperSize}
    data-orientation={orientation}
  />
);
