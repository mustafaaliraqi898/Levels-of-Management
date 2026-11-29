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
  const compact = paperSize === 'A5';
  const subjectEvaluations = Object.values(evaluation.subjects);
  const makeUpSubjectNames = subjectEvaluations.filter(s => !s.passedFinal && !s.isExempt).map(s => s.subject.name);
  const individualExemptSubjectNames = subjectEvaluations.filter(s => !s.isGeneralExempt && s.isIndividualExempt).map(s => s.subject.name);
  const fmt = (v: number | null | undefined) => v == null || Number.isNaN(Number(v)) ? '' : String(v);
  const determined = Boolean(finalStatusSummary.finalStatusText) && finalStatusSummary.finalStatusText !== 'غير مكتمل';
  const head = 'border border-[#174b38] text-center align-middle font-black';
  const headerHeight = compact ? 'h-[43px] text-[7px] leading-tight' : 'h-[65px] text-[11px]';
  const cellHeight = compact ? 'h-[22px] text-[9px] px-0.5' : 'h-[34px] text-[12px] px-1';
  const notesWidth = compact ? 'w-[16%]' : 'w-[18%]';
  const subjectWidth = compact ? 'w-[22%]' : 'w-[20%]';
  const titleStyle: React.CSSProperties = { background: 'linear-gradient(115deg,#064e37,#0c7050,#064e37)', border:'1px solid #c89b35' };
  const n = Math.max(subjects.length,1);
  return <div className="student-grade-card-sheet bg-white text-[#123c2d] font-sans w-full h-full flex flex-col justify-between" dir="rtl"
    style={{backgroundColor:'#fff',backgroundImage:'none',padding:compact?'3mm':'5mm',boxSizing:'border-box',border:'2px solid #07543a',borderRadius:'9px'}}>
    <div className="flex flex-col" style={{gap:compact?'2mm':'4mm'}}>
      <div className="flex justify-center -mt-1">
        <div className="rounded-b-xl px-5 py-1.5 text-white font-black text-center" style={{...titleStyle,fontSize:compact?'15px':'22px',borderRadius:'0 0 15px 15px',minWidth:'48%'}}>بطاقات الدرجات</div>
      </div>
      <div className="grid grid-cols-12 items-center gap-1">
        <div className="col-span-5 text-right font-bold leading-snug border border-[#497a60] rounded-lg p-1.5" style={{fontSize:compact?'9px':'12px'}}>
          <div className="flex flex-wrap items-center gap-1"><span>اسم الطالب:</span><span className="font-black">{student.name}</span><StudentStatusBadge status={student.status}/></div>
          <div className="mt-1">الصف والشعبة: <span className="font-black">{className || '—'} {sectionName ? '( ' + sectionName + ' )' : ''}</span></div>
          <div className="mt-1">التسلسل: <span className="font-mono">( {student.seatNumber} )</span></div>
          <div className="mt-1">رقم القيد: <span className="font-mono font-black">{student.registrationNumber || '—'}</span></div>
        </div>
        <div className="col-span-3 flex items-center justify-center">
          {settings.schoolLogo ? <SchoolLogo logoUrl={settings.schoolLogo} schoolName={settings.schoolName} size="custom" className={compact?'w-16 h-16 max-h-16 max-w-16':'w-24 h-24 max-h-24 max-w-24'} /> : null}
        </div>
        <div className="col-span-4 text-center font-bold leading-tight border border-[#497a60] rounded-lg p-1.5" style={{fontSize:compact?'9px':'12px'}}>
          <div className="font-black">للمدارس المتوسطة والثانوية</div>
          <div className="rounded-full px-1.5 py-1 mt-1 font-black" style={{background:'linear-gradient(135deg,#e6f3e5,#d4ead4)'}}>العام الدراسي: {academicYearName || '—'}</div>
          <div className="mt-1">إدارة: <span className="font-black">{settings.schoolName || 'اعدادية داقوق للبنين'}</span></div>
        </div>
      </div>
      <table className="w-full border-collapse border border-[#174b38] table-fixed text-[#102f23]" style={{fontSize:compact?'9px':'12px'}}>
        <thead><tr style={{backgroundColor:'#07543a',color:'#fff'}}>
          <th className={head+' '+subjectWidth+' '+headerHeight}>اسم المادة</th>
          <th className={head+' '+headerHeight}>معدل الفصل الأول</th>
          <th className={head+' '+headerHeight}>درجة نصف السنة</th>
          <th className={head+' '+headerHeight}>معدل الفصل الثاني</th>
          <th className={head+' '+headerHeight}>السعي السنوي</th>
          <th className={head+' '+headerHeight}>درجة الامتحان النهائي</th>
          <th className={head+' '+headerHeight}>الدرجة النهائية</th>
          <th className={head+' '+notesWidth+' '+headerHeight}>الملاحظات</th>
        </tr></thead>
        <tbody>
          {subjects.length===0 ? <tr><td colSpan={8} className="border border-[#174b38] p-3 text-center">لا توجد مواد دراسية مسجلة لهذا الصف</td></tr> : subjects.map((sub,idx)=>{
            const key=buildGradeKey(academicYearId,classId,sectionId,sub.id,student.id);
            const rec=grades[key], subEval=evaluation.subjects[sub.id];
            const display=getSubjectReportDisplay(student,sub,rec,subEval,'finalScore');
            const assistance=subEval?.primaryAssistanceApplied||0;
            const raw=assistance>0?subEval?.rawFinalScore:null;
            const hasFinal=display.gradeDisplayText!=='' && display.gradeDisplayText!=='—';
            const failed=!display.isExempt && subEval && !subEval.passed1stRound && hasFinal;
            return <tr key={sub.id} style={{height:compact?'22px':'34px'}}>
              <td className={'border border-[#174b38] text-center font-bold '+cellHeight} style={{whiteSpace:'normal',overflowWrap:'anywhere'}}>{sub.name}</td>
              <td className={'border border-[#174b38] text-center font-mono font-bold '+cellHeight}>{fmt(rec?.term1Score)}</td>
              <td className={'border border-[#174b38] text-center font-mono font-bold '+cellHeight}>{fmt(rec?.midtermScore)}</td>
              <td className={'border border-[#174b38] text-center font-mono font-bold '+cellHeight}>{fmt(rec?.term2Score)}</td>
              <td className={'border border-[#174b38] text-center font-mono font-bold '+cellHeight}>{fmt(rec?.termYearlyScore)}</td>
              <td className={'border border-[#174b38] text-center font-mono font-bold '+cellHeight}>{display.isExempt?'':fmt(rec?.finalExamScore)}</td>
              <td className={'border border-[#174b38] text-center font-mono font-black '+cellHeight+' '+(display.isExempt?'text-emerald-800':failed?'text-rose-700':'text-black')}>
                {display.isExempt ? display.gradeDisplayText : !hasFinal ? '' : assistance>0 && raw!=null && String(raw)!==display.gradeDisplayText ? <span className="relative">{display.gradeDisplayText}<span className="absolute text-[7px] text-red-600 bg-white px-0.5" style={{right:0,bottom:0}}>{raw}</span></span>:display.gradeDisplayText}
              </td>
              {idx===0 && <td rowSpan={n} className="border border-[#174b38] align-top text-center p-1">
                <div className="flex flex-col items-center gap-1.5 pt-1">
                  <div className="w-[90%] rounded-md font-black text-center py-1" style={{backgroundColor:'#4469b0',color:'#fff',fontSize:compact?'9px':'12px'}}>النتيجة</div>
                  {determined && <span className="font-black text-[9px] border rounded px-1">{finalStatusSummary.finalStatusText}</span>}
                  {determined && finalStatusSummary.finalStatusText==='مكمّل' && makeUpSubjectNames.length>0 && <div className="text-[8px] font-bold text-rose-800">مواد الإكمال: {makeUpSubjectNames.join('، ')}</div>}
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
    <div className="mt-1 text-[#123c2d] font-bold text-center" style={{fontSize:compact?'8px':'11px'}}>
      <div className="grid grid-cols-12 items-end gap-1 border border-[#497a60] rounded-lg p-1.5">
        <div className="col-span-3 leading-snug"><div className="font-black">{settings.directorName || 'اسم المدير'}</div><div className="text-[#07543a]">مدير المدرسة</div></div>
        {[1,2,3].map(i=><div key={i} className="col-span-3 flex flex-col gap-1"><div>توقيع ولي أمر الطالب</div><div className="border-b border-dotted border-[#536b60] h-4"/></div>)}
      </div>
    </div>
  </div>;
};
