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

/** Blank student card page with a simple gold border only. */
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({ paperSize = 'A5', orientation = 'portrait' }) => (
  <div className="student-grade-card-sheet bg-white w-full h-full relative" dir="rtl"
    style={{ background:'#fff', padding:0, margin:0, width:'100%', height:'100%', minHeight:'100%', boxSizing:'border-box', boxShadow:'none', position:'relative' }}
    data-paper-size={paperSize} data-orientation={orientation}>
    <div aria-hidden="true" style={{position:'absolute',top:'5mm',right:'5mm',bottom:'5mm',left:'5mm',border:'2px solid #c5a15a',pointerEvents:'none',boxSizing:'border-box'}} />
  </div>
);
