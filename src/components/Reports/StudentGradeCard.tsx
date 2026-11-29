import React from 'react';
import {
  AppSettings,
  GradeRecord,
  PaperSize,
  Student,
  StudentComprehensiveEvaluation,
  Subject,
} from '../../types';
import { buildGradeKey } from '../../services/storage';
import { getSubjectReportDisplay } from '../../utils/exemptionUtils';
import { SchoolLogo } from '../Common/SchoolLogo';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';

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
  grades: Record<string, GradeRecord>;
  evaluation: StudentComprehensiveEvaluation;
  finalStatusSummary: StudentGradeCardFinalSummary;
  settings: AppSettings;
  paperSize?: PaperSize;
  orientation?: 'portrait' | 'landscape';
}

export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({
  student,
  academicYearId,
  academicYearName,
  classId,
  className,
  sectionId,
  sectionName,
  subjects,
  grades,
  evaluation,
  finalStatusSummary,
  settings,
  paperSize = 'A5',
  orientation = 'portrait',
}) => {
  const isCompactPaper = paperSize === 'A5';
  const isLandscape = orientation === 'landscape';
  const isDense = isCompactPaper && isLandscape;

  const subjectEvaluations = Object.values(evaluation.subjects);

  const makeUpSubjectNames = subjectEvaluations
    .filter((s) => !s.passedFinal && !s.isExempt)
    .map((s) => s.subject.name);

  const individualExemptSubjectNames = subjectEvaluations
    .filter((s) => !s.isGeneralExempt && s.isIndividualExempt)
    .map((s) => s.subject.name);

  const formatScoreOrBlank = (val: number | null | undefined): string => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
      return '';
    }
    return String(val);
  };

  const hasDeterminedFinalStatus =
    Boolean(finalStatusSummary.finalStatusText) &&
    finalStatusSummary.finalStatusText !== 'غير مكتمل';

  const rowCount = Math.max(subjects.length, 1);

  // Distribute table row heights proportionally to utilize A5 (148x210mm) and A4 (210x297mm) paper height
  const targetBodyHeightPx = isCompactPaper ? (isLandscape ? 245 : 520) : (isLandscape ? 390 : 760);
  const minRowHeightPx = isCompactPaper ? (isLandscape ? 20 : 30) : isLandscape ? 26 : 34;
  const maxRowHeightPx = isCompactPaper ? (isLandscape ? 32 : 64) : isLandscape ? 42 : 72;
  const rowHeightPx = Math.max(
    minRowHeightPx,
    Math.min(maxRowHeightPx, Math.floor(targetBodyHeightPx / rowCount))
  );

  const verticalHeaderStyle: React.CSSProperties = {
    display: 'inline-block',
    writingMode: 'vertical-rl',
    textOrientation: 'mixed',
    whiteSpace: 'nowrap',
    lineHeight: 1.25,
  };

  const verticalCellClass = `border border-[#334c4a] text-center align-middle ${
    isCompactPaper ? (isDense ? 'h-[68px] w-[8%]' : 'h-[86px] w-[8.5%]') : 'h-[112px] w-[8.5%]'
  }`;

  const verticalTextClass = isCompactPaper ? 'text-[10px]' : 'text-[12px]';

  return (
    <div className="student-grade-card-sheet bg-white text-black font-sans w-full flex-1 flex flex-col" dir="rtl"
      style={{ backgroundColor: '#fff', backgroundImage: 'none', padding: isCompactPaper ? '3mm' : '5mm' }}>
      {/* Header reconstructed from the supplied Word card */}
      <div className="grid grid-cols-12 items-start gap-1 mb-2">
        <div className="col-span-5 text-right text-black font-bold leading-relaxed" style={{fontSize:isCompactPaper?'11px':'14px'}}>
          <div><span>اسم الطالب:</span> {student.name}</div>
          <div><span>الصف والشعبة:</span></div>
          <div className="font-black">{className || '—'} {sectionName ? `( ${sectionName} )` : ''}</div>
          <div><span>التسلسل:</span> ( {student.seatNumber} )</div>
          <div><span>رقم القيد:</span> {student.registrationNumber || '—'}</div>
        </div>
        <div className="col-span-3 flex items-center justify-center pt-2">
          {settings.schoolLogo ? <SchoolLogo logoUrl={settings.schoolLogo} schoolName={settings.schoolName} size="custom"
            className={isCompactPaper?'w-16 h-16 max-h-16 max-w-16':'w-24 h-24 max-h-24 max-w-24'} /> : null}
        </div>
        <div className="col-span-4 text-right font-bold text-black leading-snug" style={{fontSize:isCompactPaper?'11px':'14px'}}>
          <div className="font-black">{'بطاقات الدرجات'}</div>
          <div>{'للمدارس المتوسطة والثانوية'}</div>
          <div className="mt-1 font-black">للعام الدراسي <span>{academicYearName || '—'}</span></div>
          <div>إدارة: {settings.schoolName || 'اعدادية داقوق'}</div>
          <div>للبنين</div>
        </div>
      </div>
      {/* Original Word layout: subject header separated above the blank grade grid */}
      <div className="flex justify-end mb-0">
        <div className="border border-black bg-[#dceff8] text-center font-bold flex items-center justify-center"
          style={{width:'19%',minHeight:isCompactPaper?'82px':'105px',fontSize:isCompactPaper?'15px':'18px'}}>
          المادة
        </div>
      </div>
      <table className="w-full border-collapse border border-black table-fixed text-black" style={{fontSize:isCompactPaper?'11px':'13px'}}>
        <tbody>
          {subjects.length===0 ? <tr><td colSpan={8} className="border border-black p-3 text-center">لا توجد مواد دراسية مسجلة لهذا الصف</td></tr> :
            subjects.map((sub,idx)=>(
              <tr key={sub.id} style={{height:isCompactPaper?'39px':'51px'}}>
                <td className="border border-black text-right font-bold px-1 leading-tight" style={{width:'19%'}}>{sub.name}</td>
                {Array.from({length:6},(_,i)=><td key={i} className="border border-black" style={{width:'10.1%'}} />)}
                {idx===0 && <td rowSpan={subjects.length} className="border border-black" style={{width:'20.4%'}} />}
              </tr>
            ))
          }
        </tbody>
      </table>
    </div>
  );
};
