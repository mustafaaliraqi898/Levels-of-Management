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

/** Blank grade card page with a subtle green border and restrained gold accents. */
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({ paperSize = 'A5', orientation = 'portrait' }) => (
  <div className="student-grade-card-sheet bg-white w-full h-full relative" dir="rtl"
    style={{ background:'#fff', padding:0, margin:0, width:'100%', height:'100%', minHeight:'100%', boxSizing:'border-box', boxShadow:'none' }}
    data-paper-size={paperSize} data-orientation={orientation}>
    <div aria-hidden="true" style={{position:'absolute',inset:'0mm',border:'1.5px solid #175c42',pointerEvents:'none',boxSizing:'border-box'}} />
    <div aria-hidden="true" style={{position:'absolute',inset:'1.5mm',border:'0.6px solid #c5a15a',pointerEvents:'none',boxSizing:'border-box'}} />
    <div aria-hidden="true" style={{position:'absolute',top:'0mm',right:'0mm',width:'7mm',height:'7mm',borderTop:'2px solid #c5a15a',borderRight:'2px solid #c5a15a'}} />
    <div aria-hidden="true" style={{position:'absolute',top:'0mm',left:'0mm',width:'7mm',height:'7mm',borderTop:'2px solid #c5a15a',borderLeft:'2px solid #c5a15a'}} />
    <div aria-hidden="true" style={{position:'absolute',bottom:'0mm',right:'0mm',width:'7mm',height:'7mm',borderBottom:'2px solid #c5a15a',borderRight:'2px solid #c5a15a'}} />
    <div aria-hidden="true" style={{position:'absolute',bottom:'0mm',left:'0mm',width:'7mm',height:'7mm',borderBottom:'2px solid #c5a15a',borderLeft:'2px solid #c5a15a'}} />
  </div>
);
