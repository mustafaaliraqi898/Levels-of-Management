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
  const targetBodyHeightPx = isCompactPaper
    ? isLandscape
      ? 245
      : 455
    : isLandscape
    ? 390
    : 670;
  const minRowHeightPx = isCompactPaper ? (isLandscape ? 20 : 26) : isLandscape ? 26 : 34;
  const maxRowHeightPx = isCompactPaper ? (isLandscape ? 32 : 42) : isLandscape ? 42 : 60;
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

  const verticalCellClass = `border border-black text-center align-middle ${
    isCompactPaper ? (isDense ? 'h-[68px] w-[8%]' : 'h-[86px] w-[8.5%]') : 'h-[112px] w-[8.5%]'
  }`;

  const verticalTextClass = isCompactPaper ? 'text-[10px]' : 'text-[12px]';

  return (
    <div
      className={`student-grade-card-sheet bg-white text-black font-sans w-full flex-1 flex flex-col justify-between ${
        isCompactPaper ? (isDense ? 'gap-1.5' : 'gap-2') : 'gap-3.5'
      }`}
      style={{
        backgroundColor: '#ffffff',
        backgroundImage: 'none',
      }}
      dir="rtl"
    >
      {/* Top Section: Reference Card Header */}
      <div className="flex flex-col">
        {/* Top Centered Title: بطاقة الدرجات */}
        <div className="text-center leading-none">
          <h1
            className={`font-black tracking-tight inline-block ${
              isCompactPaper ? (isDense ? 'text-base' : 'text-xl') : 'text-[26px]'
            }`}
            style={{
              color: '#1e4b8f',
              fontFamily: "'Amiri', 'Cairo', 'Tajawal', serif",
            }}
          >
            بطاقة الدرجات
          </h1>
        </div>

        {/* 3-Column Official Header Row: Right (School + Year) | Center (Logo) | Left (Student Info) */}
        <div
          className={`grid grid-cols-12 items-center ${
            isCompactPaper ? 'gap-1.5 mt-1' : 'gap-3 mt-1.5'
          }`}
        >
          {/* Right Block: School Administration Pill + Academic Year Gold Pill */}
          <div className="col-span-4 flex flex-col items-center gap-1">
            <div
              className={`w-full rounded-full text-center flex flex-col items-center justify-center border border-[#bde3f4] ${
                isCompactPaper ? 'px-2 py-1' : 'px-3 py-1.5'
              }`}
              style={{
                background: 'linear-gradient(180deg, #e0f3fc 0%, #ccebf9 100%)',
              }}
            >
              <span
                className={`font-bold text-slate-900 leading-tight ${
                  isCompactPaper ? 'text-[10.5px]' : 'text-xs'
                }`}
              >
                إدارة
              </span>
              <span
                className={`font-black text-slate-950 leading-tight mt-0.5 ${
                  isCompactPaper ? 'text-[11.5px]' : 'text-sm'
                }`}
              >
                {settings.schoolName || 'المدرسة'}
              </span>
            </div>

            <div
              className={`w-full rounded-full text-center font-black text-slate-950 ${
                isCompactPaper ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'
              }`}
              style={{
                backgroundColor: '#f7ca3e',
              }}
            >
              للعام الدراسي{' '}
              <span className="font-mono tabular-nums">{academicYearName || '—'}</span>
            </div>
          </div>

          {/* Center Block: School Logo Only (No Watermark) */}
          <div className="col-span-3 flex flex-col items-center justify-center">
            {settings.schoolLogo ? (
              <SchoolLogo
                logoUrl={settings.schoolLogo}
                schoolName={settings.schoolName}
                size="custom"
                className={
                  isCompactPaper
                    ? isDense
                      ? 'w-11 h-11 max-h-11 max-w-11'
                      : 'w-16 h-16 max-h-16 max-w-16'
                    : 'w-20 h-20 max-h-20 max-w-20'
                }
              />
            ) : (
              <div
                className={`${
                  isCompactPaper ? 'h-12' : 'h-16'
                } flex items-center justify-center`}
              />
            )}
          </div>

          {/* Left Block: Student Details (Name, Class & Section, Seat & Registration Number) */}
          <div
            className={`col-span-5 flex flex-col justify-center text-right font-bold text-slate-950 ${
              isCompactPaper ? 'text-[11px] gap-0.5' : 'text-[13.5px] gap-1'
            }`}
          >
            <div className="flex items-center gap-1 flex-wrap leading-snug">
              <span className="font-extrabold">اسم الطالب:</span>
              <span className="font-black text-black">{student.name}</span>
              <StudentStatusBadge status={student.status} />
            </div>

            <div className="leading-snug">
              <span className="font-extrabold">الصف والشعبة : </span>
              <span className="font-black text-black">
                {className || '—'} {sectionName ? `( ${sectionName} )` : ''}
              </span>
            </div>

            <div className="flex items-center gap-3 flex-wrap leading-snug">
              <span>
                <span className="font-extrabold">التسلسل:</span>{' '}
                <span className="font-mono font-black">
                  ( {student.seatNumber} )
                </span>
              </span>
              <span>
                <span className="font-extrabold">رقم القيد:</span>{' '}
                <span className="font-mono font-black">
                  {student.registrationNumber || '—'}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Middle Section: Official Grades Table */}
      <div className="flex-1 flex flex-col justify-start">
        <table
          className={`w-full border-collapse border-[1.25px] border-black ${
            isCompactPaper ? (isDense ? 'text-[10px]' : 'text-[11.5px]') : 'text-[13.5px]'
          }`}
        >
          <thead>
            <tr
              className="border-b-[1.25px] border-black font-black text-black"
              style={{ backgroundColor: '#9ac7ee' }}
            >
              {/* Col 1 (Rightmost): المادة الدراسية */}
              <th
                className={`border border-black text-center align-middle leading-snug ${
                  isCompactPaper ? 'w-[25%] px-1 py-1.5 text-[11.5px]' : 'w-[24%] px-2 py-2 text-sm'
                }`}
              >
                <div>المادة</div>
                <div>الدراسية</div>
              </th>

              {/* Col 2: معدل الفصل الأول (Vertical) */}
              <th className={verticalCellClass}>
                <div className={verticalTextClass} style={verticalHeaderStyle}>
                  معدل الفصل
                  <br />
                  الأول
                </div>
              </th>

              {/* Col 3: درجة نصف السنة (Vertical) */}
              <th className={verticalCellClass}>
                <div className={verticalTextClass} style={verticalHeaderStyle}>
                  درجة نصف
                  <br />
                  السنة
                </div>
              </th>

              {/* Col 4: معدل الفصل الثاني (Vertical) */}
              <th className={verticalCellClass}>
                <div className={verticalTextClass} style={verticalHeaderStyle}>
                  معدل الفصل
                  <br />
                  الثاني
                </div>
              </th>

              {/* Col 5: معدل السعي السنوي (Vertical) */}
              <th className={verticalCellClass}>
                <div className={verticalTextClass} style={verticalHeaderStyle}>
                  معدل السعي
                  <br />
                  السنوي
                </div>
              </th>

              {/* Col 6: درجة الامتحان النهائي (Vertical) */}
              <th className={verticalCellClass}>
                <div className={verticalTextClass} style={verticalHeaderStyle}>
                  درجة الامتحان
                  <br />
                  النهائي
                </div>
              </th>

              {/* Col 7: الدرجة النهائية (Vertical) */}
              <th className={verticalCellClass}>
                <div className={verticalTextClass} style={verticalHeaderStyle}>
                  الدرجة النهائية
                </div>
              </th>

              {/* Col 8 (Leftmost): الملاحظات */}
              <th
                className={`border border-black text-center align-middle ${
                  isCompactPaper ? 'w-[24%] px-1 py-1.5 text-[11.5px]' : 'w-[25%] px-2 py-2 text-sm'
                }`}
              >
                الملاحظات
              </th>
            </tr>
          </thead>

          <tbody>
            {subjects.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="border border-black p-4 text-center font-bold text-slate-600"
                >
                  لا توجد مواد دراسية مسجلة لهذا الصف
                </td>
                <td
                  className="border border-black p-2 align-top text-center"
                  rowSpan={1}
                >
                  <div className="flex flex-col items-center gap-2 pt-2">
                    <span
                      className="inline-block px-4 py-1 rounded-md text-white font-black text-xs"
                      style={{ backgroundColor: '#4469b0' }}
                    >
                      النتيجة
                    </span>
                    {hasDeterminedFinalStatus && (
                      <span className="font-black text-slate-800 text-xs">
                        {finalStatusSummary.finalStatusText}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              subjects.map((sub, idx) => {
                const key = buildGradeKey(
                  academicYearId,
                  classId,
                  sectionId,
                  sub.id,
                  student.id
                );
                const rec = grades[key];
                const subEval = evaluation.subjects[sub.id];
                const subDisplay = getSubjectReportDisplay(
                  student,
                  sub,
                  rec,
                  subEval,
                  'finalScore'
                );

                const primaryAssistance = subEval?.primaryAssistanceApplied || 0;
                const rawFinal = primaryAssistance > 0 ? subEval?.rawFinalScore : null;
                const hasFinalScoreValue =
                  subDisplay.gradeDisplayText !== '' && subDisplay.gradeDisplayText !== '—';
                const isFailedFinal =
                  !subDisplay.isExempt &&
                  subEval &&
                  !subEval.passed1stRound &&
                  hasFinalScoreValue;

                const cellPadClass = isCompactPaper ? 'py-0.5 px-1' : 'py-1 px-1.5';

                return (
                  <tr
                    key={sub.id}
                    className="bg-white"
                    style={{ height: `${rowHeightPx}px` }}
                  >
                    {/* Col 1: Subject Name (Centered as in Reference Image) */}
                    <td
                      className={`border border-black text-center font-bold text-black ${cellPadClass}`}
                    >
                      {sub.name}
                    </td>

                    {/* Col 2: معدل الفصل الأول */}
                    <td
                      className={`border border-black text-center font-mono tabular-nums font-bold text-black ${cellPadClass}`}
                    >
                      {formatScoreOrBlank(rec?.term1Score)}
                    </td>

                    {/* Col 3: درجة نصف السنة */}
                    <td
                      className={`border border-black text-center font-mono tabular-nums font-bold text-black ${cellPadClass}`}
                    >
                      {formatScoreOrBlank(rec?.midtermScore)}
                    </td>

                    {/* Col 4: معدل الفصل الثاني */}
                    <td
                      className={`border border-black text-center font-mono tabular-nums font-bold text-black ${cellPadClass}`}
                    >
                      {formatScoreOrBlank(rec?.term2Score)}
                    </td>

                    {/* Col 5: معدل السعي السنوي */}
                    <td
                      className={`border border-black text-center font-mono tabular-nums font-bold text-black ${cellPadClass}`}
                    >
                      {formatScoreOrBlank(rec?.termYearlyScore)}
                    </td>

                    {/* Col 6: درجة الامتحان النهائي */}
                    <td
                      className={`border border-black text-center font-mono tabular-nums font-bold text-black ${cellPadClass}`}
                    >
                      {subDisplay.isExempt ? '' : formatScoreOrBlank(rec?.finalExamScore)}
                    </td>

                    {/* Col 7: الدرجة النهائية */}
                    <td
                      className={`relative border border-black text-center font-mono tabular-nums font-black ${cellPadClass} ${
                        subDisplay.isExempt
                          ? 'text-emerald-900'
                          : isFailedFinal
                          ? 'text-rose-700'
                          : 'text-black'
                      }`}
                      style={{ position: 'relative' }}
                    >
                      <div
                        className="relative w-full h-full flex items-center justify-center"
                        style={{ position: 'relative' }}
                      >
                        {subDisplay.isExempt ? (
                          <span
                            className={`font-bold text-emerald-800 font-sans leading-tight ${
                              isCompactPaper ? 'text-[9px]' : 'text-[11px]'
                            }`}
                          >
                            {subDisplay.gradeDisplayText}
                          </span>
                        ) : !hasFinalScoreValue ? null : primaryAssistance > 0 &&
                          rawFinal !== null &&
                          String(rawFinal) !== subDisplay.gradeDisplayText ? (
                          <>
                            <span className="font-black">{subDisplay.gradeDisplayText}</span>
                            <span
                              className="absolute text-[8px] text-red-600 font-mono font-bold leading-none select-none bg-white px-0.5 rounded-xs border border-red-200"
                              style={{ position: 'absolute', right: '1px', bottom: '0px' }}
                              title={`الدرجة الأصلية قبل القرار: ${rawFinal}`}
                            >
                              {rawFinal}
                            </span>
                          </>
                        ) : (
                          <span>{subDisplay.gradeDisplayText}</span>
                        )}
                      </div>
                    </td>

                    {/* Col 8: الملاحظات (Single merged cell across all subject rows, containing النتيجة pill & final result) */}
                    {idx === 0 && (
                      <td
                        rowSpan={rowCount}
                        className={`border border-black align-top text-center bg-white ${
                          isCompactPaper ? 'p-1.5' : 'p-2.5'
                        }`}
                      >
                        <div
                          className={`flex flex-col items-center justify-start ${
                            isCompactPaper ? 'gap-2 pt-3' : 'gap-3 pt-5'
                          }`}
                        >
                          {/* Blue النتيجة Pill Badge matching reference image */}
                          <div
                            className={`w-[88%] rounded-md text-white font-black text-center shadow-2xs ${
                              isCompactPaper ? 'py-1 text-[11.5px]' : 'py-1.5 text-sm'
                            }`}
                            style={{
                              backgroundColor: '#4469b0',
                              color: '#ffffff',
                            }}
                          >
                            النتيجة
                          </div>

                          {/* Student Final Result Status (Displayed ONLY when determined, never 'غير مكتمل' when unentered) */}
                          <div className="w-full flex flex-col items-center gap-1.5 mt-1">
                            {hasDeterminedFinalStatus && (
                              <span
                                className={`font-black px-2 py-0.5 rounded border ${
                                  isCompactPaper ? 'text-[11.5px]' : 'text-sm'
                                } ${
                                  finalStatusSummary.isGeneralExempt
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                    : finalStatusSummary.finalStatusText === 'ناجح'
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                    : finalStatusSummary.finalStatusText === 'مكمّل'
                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                    : finalStatusSummary.finalStatusText === 'راسب'
                                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                                    : 'bg-slate-100 text-slate-800 border-slate-300'
                                }`}
                              >
                                {finalStatusSummary.finalStatusText}
                              </span>
                            )}

                            {/* Make-up subjects if مكمّل */}
                            {hasDeterminedFinalStatus &&
                              finalStatusSummary.finalStatusText === 'مكمّل' &&
                              makeUpSubjectNames.length > 0 && (
                                <div
                                  className={`w-full text-slate-900 font-bold leading-snug border-t border-slate-200 pt-1.5 ${
                                    isCompactPaper ? 'text-[9px]' : 'text-[11px]'
                                  }`}
                                >
                                  <div className="font-black text-rose-800 mb-0.5">
                                    مواد الإكمال:
                                  </div>
                                  <div>{makeUpSubjectNames.join('، ')}</div>
                                </div>
                              )}

                            {/* Individual Exemptions summary if any */}
                            {!finalStatusSummary.isGeneralExempt &&
                              individualExemptSubjectNames.length > 0 && (
                                <div
                                  className={`w-full text-blue-900 font-bold leading-snug border-t border-slate-200 pt-1 ${
                                    isCompactPaper ? 'text-[8.5px]' : 'text-[11px]'
                                  }`}
                                >
                                  <span className="font-black">إعفاء فردي: </span>
                                  <span>{individualExemptSubjectNames.join('، ')}</span>
                                </div>
                              )}

                            {/* Decision assistance summary if applied */}
                            {evaluation.primaryAssistanceUsed > 0 && (
                              <div
                                className={`w-full text-slate-700 font-bold leading-snug ${
                                  isCompactPaper ? 'text-[8.5px]' : 'text-[10.5px]'
                                }`}
                              >
                                مساعدة القرار: {evaluation.primaryAssistanceUsed} درجة
                              </div>
                            )}

                            {/* Optional student notes */}
                            {student.notes && (
                              <div
                                className={`w-full text-slate-700 font-semibold leading-snug border-t border-slate-200 pt-1 ${
                                  isCompactPaper ? 'text-[8.5px]' : 'text-[10.5px]'
                                }`}
                              >
                                {student.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Section: Signatures Row + Dotted Red Line & Disclaimer Pill */}
      <div
        className={`print-signatures-block flex flex-col ${
          isCompactPaper ? (isDense ? 'gap-1.5 mt-1' : 'gap-2.5 mt-2') : 'gap-4 mt-4'
        }`}
      >
        {/* Signatures Row: Right (Parent) | Center-Right (Student) | Center-Left (Date) | Left (Principal Name & Title + Stamp Space) */}
        <div
          className={`grid grid-cols-12 items-end text-center font-bold text-black ${
            isCompactPaper ? 'text-[10.5px] gap-1' : 'text-[13px] gap-2'
          }`}
        >
          {/* Rightmost: توقيع ولي أمر الطالب */}
          <div className="col-span-3 flex flex-col items-center">
            <div className={isCompactPaper ? 'h-4' : 'h-7'} />
            <p className="font-black text-black">توقيع ولي أمر الطالب</p>
          </div>

          {/* Center-Right: توقيع الطالب */}
          <div className="col-span-3 flex flex-col items-center">
            <div className={isCompactPaper ? 'h-4' : 'h-7'} />
            <p className="font-black text-black">توقيع الطالب</p>
          </div>

          {/* Center-Left: التاريخ */}
          <div className="col-span-3 flex flex-col items-center">
            <div className={isCompactPaper ? 'h-4' : 'h-7'} />
            <p className="font-bold text-slate-900">
              التاريخ: &nbsp;/&nbsp;&nbsp;/&nbsp;202
            </p>
          </div>

          {/* Leftmost: اسم مدير المدرسة + مدير المدرسة (+ مساحة الختم) */}
          <div className="col-span-3 flex flex-col items-center leading-snug">
            <p
              className={`font-black text-black ${
                isCompactPaper ? 'text-[11px]' : 'text-sm'
              }`}
            >
              {settings.directorName || '................'}
            </p>
            <p
              className={`font-black text-black mt-0.5 ${
                isCompactPaper ? 'text-[11px]' : 'text-sm'
              }`}
            >
              مدير المدرسة
            </p>
            <p
              className={`text-slate-500 font-bold mt-0.5 ${
                isCompactPaper ? 'text-[8.5px]' : 'text-[10.5px]'
              }`}
            >
              (الختم)
            </p>
          </div>
        </div>

        {/* Bottom Dotted Red Line + Official Disclaimer Pill (exact match to reference bottom) */}
        <div className="relative flex items-center w-full mt-0.5">
          {/* Right Dot */}
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: '#dc2626' }}
          />
          {/* Disclaimer Red Badge on Right */}
          <span
            className={`relative z-10 rounded-full text-white font-black shrink-0 ${
              isCompactPaper ? 'px-2.5 py-0.5 text-[9.5px]' : 'px-3.5 py-0.5 text-[11px]'
            }`}
            style={{ backgroundColor: '#dc2626', color: '#ffffff' }}
          >
            * لا تعتبر هذه البطاقة وثيقة رسمية
          </span>
          {/* Dotted Red Line spanning the rest */}
          <div
            className="flex-1 mx-1"
            style={{
              borderBottom: '2px dotted #dc2626',
              height: '2px',
            }}
          />
          {/* Left Dot */}
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: '#dc2626' }}
          />
        </div>
      </div>
    </div>
  );
};
