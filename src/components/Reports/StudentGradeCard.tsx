import React from 'react';
import { AppSettings, GradeRecord, PaperSize, Student, StudentComprehensiveEvaluation, Subject } from '../../types';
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
  student: Student; academicYearId: string; academicYearName?: string; classId: string; className?: string;
  sectionId: string; sectionName?: string; subjects: Subject[]; grades: Record<string, GradeRecord>;
  evaluation: StudentComprehensiveEvaluation; finalStatusSummary: StudentGradeCardFinalSummary;
  settings: AppSettings; paperSize?: PaperSize; orientation?: 'portrait' | 'landscape';
}
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({
  student, academicYearId, academicYearName, classId, className, sectionId, sectionName, subjects,
  grades, evaluation, finalStatusSummary, settings, paperSize = 'A5', orientation = 'portrait',
}) => {
  const isCompactPaper = paperSize === 'A5';
  const isDense = isCompactPaper && orientation === 'landscape';
  const subjectEvaluations = Object.values(evaluation.subjects);
  const makeUpSubjectNames = subjectEvaluations.filter(s => !s.passedFinal && !s.isExempt).map(s => s.subject.name);
  const individualExemptSubjectNames = subjectEvaluations.filter(s => !s.isGeneralExempt && s.isIndividualExempt).map(s => s.subject.name);
  const formatScoreOrBlank = (val: number | null | undefined): string => val == null || Number.isNaN(Number(val)) ? '' : String(val);
  const hasDeterminedFinalStatus = Boolean(finalStatusSummary.finalStatusText) && finalStatusSummary.finalStatusText !== 'غير مكتمل';
  const rowCount = Math.max(subjects.length, 1);
  const verticalHeaderStyle: React.CSSProperties = { writingMode: 'vertical-rl', textOrientation: 'mixed', whiteSpace: 'nowrap', lineHeight: 1.2, display: 'inline-block' };
  const headCell = 'border border-black text-center align-middle font-black';
  const verticalCell = `${headCell} ${isCompactPaper ? (isDense ? 'h-[60px]' : 'h-[72px]') : 'h-[90px]'}`;
  const vText = isCompactPaper ? 'text-[9px]' : 'text-[11px]';
  const cellPad = isCompactPaper ? 'px-0.5 py-0' : 'px-1 py-1';
  const rowHeight = isCompactPaper ? (isDense ? 25 : 31) : 42;
  return (
    <div className="student-grade-card-sheet bg-white text-black font-sans w-full h-full flex flex-col justify-between" dir="rtl"
      style={{backgroundColor:'#fff',backgroundImage:'none',padding:isCompactPaper?'3mm':'5mm'}}>
      <div className="flex flex-col gap-1">
        <div className="grid grid-cols-12 items-center gap-1">
          <div className="col-span-5 text-right font-bold leading-snug border border-black rounded-sm p-1" style={{fontSize:isCompactPaper?'10px':'13px'}}>
            <div className="flex flex-wrap items-center"><span>اسم الطالب: </span><span className="font-black">{student.name}</span><StudentStatusBadge status={student.status}/></div>
            <div>الصف والشعبة: <span className="font-black">{className || '—'} {sectionName ? `( ${sectionName} )` : ''}</span></div>
            <div>التسلسل: <span className="font-mono">( {student.seatNumber} )</span></div>
            <div>رقم القيد: <span className="font-mono font-black">{student.registrationNumber || '—'}</span></div>
          </div>
          <div className="col-span-3 flex items-center justify-center">
            {settings.schoolLogo ? <SchoolLogo logoUrl={settings.schoolLogo} schoolName={settings.schoolName} size="custom" className={isCompactPaper?'w-14 h-14 max-h-14 max-w-14':'w-20 h-20 max-h-20 max-w-20'} /> : <div/>}
          </div>
          <div className="col-span-4 text-center font-bold leading-tight" style={{fontSize:isCompactPaper?'10px':'13px'}}>
            <div className="font-black">بطاقة الدرجات</div>
            <div className="rounded-full border border-slate-200 px-2 py-1 mt-1" style={{background:'linear-gradient(135deg,#e8f3f1,#d1e5df)'}}>إدارة<br/><span className="font-black">{settings.schoolName || 'اعدادية داقوق للبنين'}</span></div>
            <div className="rounded-full px-2 py-1 mt-1 font-black" style={{background:'linear-gradient(135deg,#f7edcf,#e4c978)'}}>للعام الدراسي {academicYearName || '—'}</div>
          </div>
        </div>
        <table className="w-full border-collapse border border-black table-fixed text-black" style={{fontSize:isCompactPaper?'10px':'13px'}}>
          <thead><tr style={{backgroundColor:'#8fc5e8'}}>
            <th className={`${headCell} ${isCompactPaper?'w-[19%]':'w-[20%]'} px-1 py-1`}>المادة<br/>الدراسية</th>
            <th className={verticalCell}><div className={vText} style={verticalHeaderStyle}>معدل الفصل<br/>الأول</div></th>
            <th className={verticalCell}><div className={vText} style={verticalHeaderStyle}>درجة نصف<br/>السنة</div></th>
            <th className={verticalCell}><div className={vText} style={verticalHeaderStyle}>معدل الفصل<br/>الثاني</div></th>
            <th className={verticalCell}><div className={vText} style={verticalHeaderStyle}>معدل السعي<br/>السنوي</div></th>
            <th className={verticalCell}><div className={vText} style={verticalHeaderStyle}>درجة الامتحان<br/>النهائي</div></th>
            <th className={verticalCell}><div className={vText} style={verticalHeaderStyle}>الدرجة النهائية</div></th>
            <th className={`${headCell} ${isCompactPaper?'w-[19%]':'w-[20%]'} px-1 py-1`}>الملاحظات</th>
          </tr></thead>
          <tbody>
          {subjects.length===0 ? <tr><td colSpan={8} className="border border-black p-3 text-center">لا توجد مواد دراسية مسجلة لهذا الصف</td></tr> : subjects.map((sub,idx)=>{
            const key=buildGradeKey(academicYearId,classId,sectionId,sub.id,student.id);
            const rec=grades[key]; const subEval=evaluation.subjects[sub.id];
            const display=getSubjectReportDisplay(student,sub,rec,subEval,'finalScore');
            const primaryAssistance=subEval?.primaryAssistanceApplied||0;
            const rawFinal=primaryAssistance>0?subEval?.rawFinalScore:null;
            const hasFinal=display.gradeDisplayText!=='' && display.gradeDisplayText!=='—';
            const isFailed=!display.isExempt && subEval && !subEval.passed1stRound && hasFinal;
            return <tr key={sub.id} style={{height:rowHeight}}>
              <td className={`border border-black text-center font-bold ${cellPad}`}>{sub.name}</td>
              <td className={`border border-black text-center font-mono font-bold ${cellPad}`}>{formatScoreOrBlank(rec?.term1Score)}</td>
              <td className={`border border-black text-center font-mono font-bold ${cellPad}`}>{formatScoreOrBlank(rec?.midtermScore)}</td>
              <td className={`border border-black text-center font-mono font-bold ${cellPad}`}>{formatScoreOrBlank(rec?.term2Score)}</td>
              <td className={`border border-black text-center font-mono font-bold ${cellPad}`}>{formatScoreOrBlank(rec?.termYearlyScore)}</td>
              <td className={`border border-black text-center font-mono font-bold ${cellPad}`}>{display.isExempt?'':formatScoreOrBlank(rec?.finalExamScore)}</td>
              <td className={`border border-black text-center font-mono font-black ${cellPad} ${display.isExempt?'text-emerald-800':isFailed?'text-rose-700':'text-black'}`}>
                {display.isExempt ? display.gradeDisplayText : !hasFinal ? '' : primaryAssistance>0 && rawFinal!=null && String(rawFinal)!==display.gradeDisplayText ?
                  <div className="relative">{display.gradeDisplayText}<span className="absolute text-[7px] text-red-600 bg-white px-0.5" style={{right:0,bottom:0}}>{rawFinal}</span></div>:display.gradeDisplayText}
              </td>
              {idx===0 && <td rowSpan={rowCount} className="border border-black align-top text-center p-1">
                <div className="flex flex-col items-center gap-2 pt-2">
                  <div className="w-[90%] rounded-md font-black text-center py-1" style={{backgroundColor:'#4469b0',color:'#fff',fontSize:isCompactPaper?'10px':'13px'}}>النتيجة</div>
                  {hasDeterminedFinalStatus && <span className="font-black text-[10px] border rounded px-1">{finalStatusSummary.finalStatusText}</span>}
                  {hasDeterminedFinalStatus && finalStatusSummary.finalStatusText==='مكمّل' && makeUpSubjectNames.length>0 && <div className="text-[8px] font-bold text-rose-800">مواد الإكمال: {makeUpSubjectNames.join('، ')}</div>}
                  {!finalStatusSummary.isGeneralExempt && individualExemptSubjectNames.length>0 && <div className="text-[8px] font-bold text-blue-900 border-t pt-1">إعفاء فردي: {individualExemptSubjectNames.join('، ')}</div>}
                  {evaluation.primaryAssistanceUsed>0 && <div className="text-[8px]">مساعدة القرار: {evaluation.primaryAssistanceUsed} درجة</div>}
                  {student.notes && <div className="text-[8px] border-t pt-1">{student.notes}</div>}
                </div>
              </td>}
            </tr>;
          })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-col gap-1 text-black font-bold text-center" style={{fontSize:isCompactPaper?'9px':'12px'}}>
        <div className="grid grid-cols-12 items-end gap-1">
          <div className="col-span-3 leading-snug"><div className="font-black">{settings.directorName || 'هدايات ملك محمد'}</div><div>مدير المدرسة</div></div>
          {[1,2,3].map(i=><div key={i} className="col-span-3 flex flex-col gap-2"><div>توقيع ولي أمر الطالب</div><div className="border-b border-dotted border-slate-500 h-4"/></div>)}
        </div>
        <div className="relative mt-1 border-t-2 border-dotted border-red-500 pt-1 flex justify-center">
          <span className="bg-red-600 text-white rounded-full px-2 py-0.5 font-bold" style={{fontSize:isCompactPaper?'7px':'9px'}}>✽ لا تعتبر هذه البطاقة وثيقة رسمية</span>
        </div>
      </div>
    </div>
  );
};
