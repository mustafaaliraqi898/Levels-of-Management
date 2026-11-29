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

const CornerOrnament: React.FC<{ position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' }> = ({ position }) => {
  const rotation = position === 'top-right' ? 0 : position === 'top-left' ? 90 : position === 'bottom-left' ? 180 : 270;
  const style: React.CSSProperties = {
    position:'absolute', width:'11mm', height:'11mm',
    top:position.startsWith('top')?'2mm':undefined,
    bottom:position.startsWith('bottom')?'2mm':undefined,
    right:position.endsWith('right')?'2mm':undefined,
    left:position.endsWith('left')?'2mm':undefined,
    transform:'rotate('+rotation+'deg)', transformOrigin:'center', pointerEvents:'none'
  };
  return <svg aria-hidden="true" viewBox="0 0 100 100" style={style}>
    <path d="M8 92 L8 48 Q8 8 48 8 L92 8" fill="none" stroke="#175c42" strokeWidth="8" strokeLinecap="square"/>
    <path d="M18 92 L18 48 Q18 18 48 18 L92 18" fill="none" stroke="#c5a15a" strokeWidth="3"/>
    <g fill="#c5a15a">
      <ellipse cx="34" cy="34" rx="11" ry="23" transform="rotate(-42 34 34)"/>
      <ellipse cx="51" cy="29" rx="10" ry="20" transform="rotate(8 51 29)"/>
      <ellipse cx="29" cy="51" rx="10" ry="20" transform="rotate(-82 29 51)"/>
    </g>
  </svg>;
};

/** Blank grade card page with a full-page green and gold ornamental border. */
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({ paperSize = 'A5', orientation = 'portrait' }) => (
  <div className="student-grade-card-sheet bg-white w-full h-full relative" dir="rtl"
    style={{ background:'#fff', padding:0, margin:0, width:'100%', height:'100%', minHeight:'100%', boxSizing:'border-box', boxShadow:'none', overflow:'hidden', position:'relative' }}
    data-paper-size={paperSize} data-orientation={orientation}>
    <div aria-hidden="true" style={{position:'absolute',inset:'2mm',border:'2.2px solid #175c42',pointerEvents:'none',boxSizing:'border-box'}} />
    <div aria-hidden="true" style={{position:'absolute',inset:'4mm',border:'1px solid #c5a15a',pointerEvents:'none',boxSizing:'border-box'}} />
    <CornerOrnament position="top-right" />
    <CornerOrnament position="top-left" />
    <CornerOrnament position="bottom-right" />
    <CornerOrnament position="bottom-left" />
  </div>
);
