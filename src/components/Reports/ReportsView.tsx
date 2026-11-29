import React, { useState, useMemo } from 'react';
import {
  AcademicYear,
  SchoolClass,
  Section,
  Subject,
  Student,
  GradeRecord,
  AppSettings,
  PaperSize,
  StudentCardTemplateConfig,
} from '../../types';
import { buildGradeKey, db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { evaluateStudentAcademicYearDecisions } from '../../services/calculations';
import { getStudentReportFinalStatus, getSubjectReportDisplay } from '../../utils/exemptionUtils';
import { getPaperDimensionsMm, PAPER_SIZE_SPECS } from '../../services/printService';
import {
  Printer,
  FileText,
  UserCheck,
  Award,
  ChevronDown,
  School,
  Eye,
  PenTool,
} from 'lucide-react';
import { SchoolLogo } from '../Common/SchoolLogo';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { StudentGradeCard } from './StudentGradeCard';
import { StudentCardDesigner } from './StudentCardDesigner';

interface ReportsViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

type ReportType = 'master_sheet' | 'student_card' | 'honor_roll' | 'missing_audit';

export const ReportsView: React.FC<ReportsViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');

  React.useEffect(() => {
    if (availableClasses.length > 0) {
      if (!availableClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(availableClasses[0].id);
      }
    } else if (selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [availableClasses, selectedClassId]);

  const [masterGradeType, setMasterGradeType] = useState<'termYearlyScore' | 'finalScore'>('finalScore');

  const availableSections = useMemo(
    () => sections.filter((s) => s.classId === selectedClassId),
    [sections, selectedClassId]
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    availableSections[0]?.id || ''
  );

  React.useEffect(() => {
    if (availableSections.length === 0) {
      if (selectedSectionId !== '') setSelectedSectionId('');
    } else if (availableSections.length === 1) {
      setSelectedSectionId(availableSections[0].id);
    } else {
      if (!availableSections.some((s) => s.id === selectedSectionId)) {
        setSelectedSectionId(availableSections[0].id);
      }
    }
  }, [availableSections, selectedSectionId]);

  const classSubjects = useMemo(
    () =>
      subjects
        .filter((sub) => sub.classId === selectedClassId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [subjects, selectedClassId]
  );

  const sectionStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          s.classId === selectedClassId &&
          s.sectionId === selectedSectionId &&
          s.academicYearId === selectedYearId
      )
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [students, selectedClassId, selectedSectionId, selectedYearId]);

  const [activeReport, setActiveReport] = useState<ReportType>('master_sheet');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    sectionStudents[0]?.id || ''
  );

  React.useEffect(() => {
    if (sectionStudents.length > 0 && !sectionStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(sectionStudents[0].id);
    }
  }, [sectionStudents, selectedStudentId]);

  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);
  const activeYear = academicYears.find((y) => y.id === selectedYearId);
  const targetStudent = sectionStudents.find((s) => s.id === selectedStudentId);

  const decisionSettings = useMemo(() => {
    return db.getDecisionSettings(selectedYearId);
  }, [selectedYearId]);

  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [studentCardPaperSize, setStudentCardPaperSize] = useState<PaperSize>('A5');
  const [studentCardOrientation, setStudentCardOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [studentCardMode, setStudentCardMode] = useState<'preview' | 'designer'>('preview');
  const [studentCardTemplate, setStudentCardTemplate] = useState<StudentCardTemplateConfig>(() =>
    db.getStudentCardTemplate()
  );
  const [liveDesignerConfig, setLiveDesignerConfig] = useState<StudentCardTemplateConfig>(() =>
    db.getStudentCardTemplate()
  );

  React.useEffect(() => {
    const sync = () => {
      const latest = db.getStudentCardTemplate();
      setStudentCardTemplate(latest);
    };
    sync();
    const unsub = db.subscribe(sync);
    return () => {
      unsub();
    };
  }, []);

  const exemptionSettings = useMemo(() => {
    return db.getExemptionSettings(selectedYearId);
  }, [selectedYearId]);

  const studentCardEvaluationData = useMemo(() => {
    if (activeReport !== 'student_card' || !targetStudent) return null;
    const targetStudentGradesBySubject: Record<string, GradeRecord | undefined> = {};
    classSubjects.forEach((s) => {
      const k = buildGradeKey(selectedYearId, selectedClassId, selectedSectionId, s.id, targetStudent.id);
      targetStudentGradesBySubject[s.id] = grades[k];
    });
    const evaluation = evaluateStudentAcademicYearDecisions(
      targetStudent,
      classSubjects,
      targetStudentGradesBySubject,
      decisionSettings,
      settings.roundingRule,
      db.getDecisionGrants(),
      exemptionSettings
    );
    const finalStatusSummary = getStudentReportFinalStatus(targetStudent, evaluation);
    return { evaluation, finalStatusSummary };
  }, [
    activeReport,
    targetStudent,
    classSubjects,
    selectedYearId,
    selectedClassId,
    selectedSectionId,
    grades,
    decisionSettings,
    settings.roundingRule,
    exemptionSettings,
  ]);

  const reportTitle = useMemo(() => {
    if (activeReport === 'master_sheet') return 'شيت الدرجات الرسمي العام';
    if (activeReport === 'student_card') return `بطاقة الدرجات - ${targetStudent?.name || ''}`;
    if (activeReport === 'honor_roll') return `لوحة الشرف والتفوق الدراسي - ${activeClass?.name || ''}`;
    return 'التقرير المدرسي الرسمي';
  }, [activeReport, targetStudent, activeClass]);

  const handlePrint = () => {
    setShowPrintPreview(true);
  };

  const renderPrintableReportDocument = () => {
    if (activeReport === 'student_card') {
      if (!targetStudent || !studentCardEvaluationData) {
        return (
          <div className="py-12 text-center text-sm font-bold text-slate-500">
            يرجى اختيار صف وشعبة تحتوي على طلاب لعرض بطاقة الدرجات.
          </div>
        );
      }

      return (
        <StudentGradeCard
          student={targetStudent}
          academicYearId={selectedYearId}
          academicYearName={activeYear?.name}
          classId={selectedClassId}
          className={activeClass?.name}
          sectionId={selectedSectionId}
          sectionName={activeSection?.name}
          subjects={classSubjects}
          grades={grades}
          evaluation={studentCardEvaluationData.evaluation}
          finalStatusSummary={studentCardEvaluationData.finalStatusSummary}
          settings={settings}
          paperSize={studentCardPaperSize}
          orientation={studentCardOrientation}
          templateConfig={studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate}
        />
      );
    }

    return (
      <>
        {/* Official Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex items-center justify-between text-center">
          {/* Right: Management & School Name (Exact 2 lines) */}
          <div className="text-right text-xs">
            <p className="font-bold text-slate-900 text-sm">إدارة</p>
            <p className="font-bold text-slate-900 text-sm">{settings.schoolName}</p>
          </div>

          {/* Center: School Logo */}
          <div className="flex flex-col items-center">
            {settings.schoolLogo ? (
              <div className="mb-1.5 flex items-center justify-center">
                <SchoolLogo
                  logoUrl={settings.schoolLogo}
                  schoolName={settings.schoolName}
                  size="lg"
                  className="max-h-16 max-w-[120px]"
                />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-full border-2 border-slate-900 flex items-center justify-center font-black text-lg mb-1">
                <School className="w-6 h-6 text-slate-900" />
              </div>
            )}
            <h2 className="font-black text-base text-slate-900">
              {settings.schoolName}
            </h2>
          </div>

          {/* Left: Class Data */}
          <div className="text-left font-mono text-xs text-slate-800">
            <div className="flex flex-col gap-0.5 text-right font-sans font-bold">
              <p>الصف: {activeClass?.name}</p>
              <p>الشعبة: {activeSection?.name ? `شعبة ${activeSection.name}` : '—'}</p>
            </div>
          </div>
        </div>

        <div className="text-center mt-3 pt-2 border-t border-slate-300">
          <h1 className="text-lg font-black text-slate-900">
            {activeReport === 'master_sheet' && 'شيت الدرجات الرسمي العام'}
            {activeReport === 'honor_roll' && `لوحة الشرف والتفوق الدراسي — الصف: ${activeClass?.name}`}
          </h1>
          {activeReport === 'master_sheet' && (
            <p className="text-xs font-bold text-slate-700 mt-1">
              الصف: {activeClass?.name} | الشعبة: ({activeSection?.name}) | العام الدراسي: {activeYear?.name}
            </p>
          )}
        </div>
      </div>

      {/* Master Sheet Report Content */}
      {activeReport === 'master_sheet' && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-800 text-xs">
            <thead>
              <tr className="bg-slate-200 border-b border-slate-800 font-bold">
                <th className="border border-slate-800 p-2 text-center w-8">ت</th>
                <th className="border border-slate-800 p-2 text-right">اسم الطالب الثلاثي واللقب</th>
                {classSubjects.map((sub) => (
                  <th key={sub.id} className="border border-slate-800 p-1.5 text-center">
                    <div className="font-black">{sub.name}</div>
                    <div className="text-[10px] font-normal text-slate-600">
                      {masterGradeType === 'termYearlyScore' ? 'السعي السنوي' : 'النهائية'} ({sub.maxScore})
                    </div>
                  </th>
                ))}
                <th className="border border-slate-800 p-2 text-center w-14">المجموع</th>
                <th className="border border-slate-800 p-2 text-center w-14">المعدل</th>
                <th className="border border-slate-800 p-2 text-center w-20">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {sectionStudents.map((stu, sIdx) => {
                const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
                classSubjects.forEach((sub) => {
                  const key = buildGradeKey(
                    selectedYearId,
                    selectedClassId,
                    selectedSectionId,
                    sub.id,
                    stu.id
                  );
                  studentGradesBySubject[sub.id] = grades[key];
                });

                const evaluation = evaluateStudentAcademicYearDecisions(
                  stu,
                  classSubjects,
                  studentGradesBySubject,
                  decisionSettings,
                  settings.roundingRule,
                  db.getDecisionGrants(),
                  exemptionSettings
                );

                const finalStatusSummary = getStudentReportFinalStatus(stu, evaluation);
                const isGeneralExempt = finalStatusSummary.isGeneralExempt;

                let totalScore = 0;
                let counted = 0;

                return (
                  <tr
                    key={stu.id}
                    className={`border-b border-slate-400 ${isGeneralExempt ? 'bg-emerald-50' : ''}`}
                    style={isGeneralExempt ? { backgroundColor: '#ecfdf5' } : undefined}
                  >
                    <td className="border border-slate-700 p-1.5 text-center font-mono">
                      {sIdx + 1}
                    </td>
                    <td className="border border-slate-700 p-1.5 font-bold">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span>{stu.name}</span>
                          <StudentStatusBadge status={stu.status} />
                        </div>
                        {isGeneralExempt && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                            إعفاء عام
                          </span>
                        )}
                      </div>
                    </td>

                    {classSubjects.map((sub) => {
                      const rec = studentGradesBySubject[sub.id];
                      const subEval = evaluation.subjects[sub.id];
                      const subDisplay = getSubjectReportDisplay(stu, sub, rec, subEval, masterGradeType);

                      let cellVal: number | null = null;
                      let rawVal: number | null = null;
                      let primaryAssistance = 0;

                      if (masterGradeType === 'termYearlyScore') {
                        cellVal = rec?.termYearlyScore ?? null;
                        rawVal = cellVal;
                        if (cellVal !== null && cellVal !== undefined && !isNaN(cellVal)) {
                          totalScore += Number(cellVal);
                          counted++;
                        }
                      } else {
                        // masterGradeType === 'finalScore'
                        if (subDisplay.isExempt) {
                          cellVal = null;
                          rawVal = null;
                        } else {
                          cellVal = subEval ? subEval.effectiveFinalScore : (rec?.finalScore ?? null);
                          primaryAssistance = subEval?.primaryAssistanceApplied || 0;
                          rawVal = primaryAssistance > 0 ? subEval?.rawFinalScore : null;
                          if (cellVal !== null && cellVal !== undefined && !isNaN(cellVal)) {
                            totalScore += Number(cellVal);
                            counted++;
                          }
                        }
                      }

                      return (
                        <td
                          key={sub.id}
                          style={{
                            position: 'relative',
                            ...(subDisplay.isIndividualExempt ? { backgroundColor: '#eff6ff' } : subDisplay.isGeneralExempt ? { backgroundColor: '#ecfdf5' } : {}),
                          }}
                          className={`relative border border-slate-700 p-1 text-center font-mono text-[11px] h-10 ${
                            subDisplay.isIndividualExempt ? 'bg-blue-50 text-blue-900 font-bold' : subDisplay.isGeneralExempt ? 'bg-emerald-50 text-emerald-900 font-bold' : ''
                          }`}
                        >
                          <div
                            className="relative w-full h-full flex items-center justify-center min-h-[32px]"
                            style={{ position: 'relative' }}
                          >
                            {masterGradeType === 'finalScore' && subDisplay.isExempt ? (
                              <span className="font-bold text-emerald-800 text-xs">
                                {subDisplay.gradeDisplayText}
                              </span>
                            ) : primaryAssistance > 0 && rawVal !== null && rawVal !== cellVal ? (
                              <>
                                <span className="font-extrabold text-slate-900">{cellVal}</span>
                                <span
                                  className="absolute text-[9px] text-red-600 font-mono font-bold leading-none select-none bg-white px-0.5 rounded"
                                  style={{ position: 'absolute', right: '5px', bottom: '3px' }}
                                  title={`الدرجة الأصلية قبل القرار: ${rawVal}`}
                                >
                                  {rawVal}
                                </span>
                              </>
                            ) : (
                              <span className="font-bold">{subDisplay.gradeDisplayText}</span>
                            )}
                          </div>
                          {masterGradeType === 'termYearlyScore' && (
                            subEval.isGeneralExempt ? (
                              <span className="text-[8px] text-emerald-700 font-sans block leading-none text-center">إعفاء عام</span>
                            ) : subEval.isIndividualExempt ? (
                              <span className="text-[8px] text-blue-700 font-sans block leading-none text-center">معفى</span>
                            ) : null
                          )}
                        </td>
                      );
                    })}

                    <td className="border border-slate-700 p-1.5 text-center font-mono font-bold">
                      {isGeneralExempt && masterGradeType === 'finalScore'
                        ? 'إعفاء عام'
                        : counted > 0
                        ? totalScore
                        : '—'}
                    </td>
                    <td className="border border-slate-700 p-1.5 text-center font-mono font-black">
                      {isGeneralExempt && masterGradeType === 'finalScore'
                        ? 'إعفاء عام'
                        : counted === classSubjects.length && classSubjects.length > 0
                        ? `${Math.round((totalScore / counted) * 10) / 10}%`
                        : counted > 0
                        ? `${Math.round((totalScore / counted) * 10) / 10}%*`
                        : '—'}
                    </td>
                    <td className="border border-slate-700 p-1.5 text-center font-bold text-[11px]">
                      <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black ${finalStatusSummary.finalStatusBadgeClass}`}>
                        {isGeneralExempt ? 'معفى عام' : finalStatusSummary.finalStatusText}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Student Individual Grade Card handled via dedicated StudentGradeCard component */}

      {/* Honor Roll Content */}
      {activeReport === 'honor_roll' && (
        <div className="py-4">
          <p className="text-center text-sm font-semibold text-slate-700 mb-6">
            تعلن إدارة {settings.schoolName} عن أسماء الطلبة المتفوقين تقديراً لجهودهم ومثابرتهم العلمية المتميزة
          </p>

          <div className="grid grid-cols-2 gap-4">
            {sectionStudents.slice(0, 10).map((stu, idx) => (
              <div key={stu.id} className="border-2 border-slate-800 p-3 rounded-lg flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-slate-900 text-white font-black text-sm flex items-center justify-center font-mono">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-sm text-slate-900">{stu.name}</h4>
                      <StudentStatusBadge status={stu.status} />
                    </div>
                    <span className="text-xs text-slate-500">#{stu.seatNumber}</span>
                  </div>
                </div>
                <span className="text-xs font-bold px-2 py-1 bg-amber-100 border border-amber-300 rounded text-amber-900">
                  طالب متفوق
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Official Signature Section (Left Side Only) */}
      <div className="mt-12 pt-6 border-t border-slate-800 flex justify-end text-right text-xs font-bold text-slate-800">
        <div className="flex flex-col items-center text-center">
          <p className="text-slate-900 font-black">مدير المدرسة والختم الرسمي</p>
          <p className="font-black text-sm text-slate-950 mt-2">{settings.directorName || ''}</p>
          <div className="mt-8 border-b border-dotted border-black w-36" />
        </div>
      </div>
    </>
    );
  };

  const activeStudentCardDims = getPaperDimensionsMm(
    studentCardPaperSize,
    studentCardOrientation === 'landscape'
  );

  return (
    <div className="flex flex-col gap-6 pb-16">
      {/* Configuration & Actions Bar (Hidden during print) */}
      <div className="no-print bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] p-5 rounded-[14px] shadow-xs flex flex-col gap-4 app-card-surface">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1E293B] dark:text-[#E2E8F0] flex items-center gap-2">
              <Printer className="w-6 h-6 text-[#3156C9] dark:text-[#60A5FA]" />
              التقارير المدرسية والطباعة الرسمية
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A8B5C7] mt-1">
              إعداد وطباعة سجلات الدرجات، بطاقات الدرجات الفردية (A5 / A4)، وقوائم الشرف بجودة طباعة رسمية
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowPrintPreview(true)}
              className="px-4 py-2.5 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5]/60 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
              title="فتح نافذة المعاينة التفاعلية والطباعة"
            >
              <Eye className="w-4 h-4 text-[#3156C9] dark:text-[#60A5FA]" />
              <span>معاينة للطباعة</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-5 py-2.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#3156C9] dark:hover:bg-[#3979E6] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة التقرير الحالي</span>
            </button>
          </div>
        </div>

        {/* Report Selector Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE3ED] dark:border-[#2D3B4D]">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveReport('master_sheet')}
              className={`px-4 py-2 rounded-[10px] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeReport === 'master_sheet'
                  ? 'bg-[#3156C9] text-white shadow-xs'
                  : 'bg-[#EDF1F7] dark:bg-[#26364B] text-[#475569] dark:text-[#A8B5C7] hover:bg-[#E2E8F0] dark:hover:bg-[#2D3B4D] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>شيت الدرجات الرسمي العام</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveReport('student_card')}
              className={`px-4 py-2 rounded-[10px] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeReport === 'student_card'
                  ? 'bg-[#3156C9] text-white shadow-xs'
                  : 'bg-[#EDF1F7] dark:bg-[#26364B] text-[#475569] dark:text-[#A8B5C7] hover:bg-[#E2E8F0] dark:hover:bg-[#2D3B4D] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>بطاقة درجات الطالب الفردية</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveReport('honor_roll')}
              className={`px-4 py-2 rounded-[10px] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeReport === 'honor_roll'
                  ? 'bg-[#3156C9] text-white shadow-xs'
                  : 'bg-[#EDF1F7] dark:bg-[#26364B] text-[#475569] dark:text-[#A8B5C7] hover:bg-[#E2E8F0] dark:hover:bg-[#2D3B4D] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>لوحة المتفوقين (الأوائل)</span>
            </button>
          </div>

          {activeReport === 'student_card' && (
            <div className="flex items-center gap-1.5 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
              <button
                type="button"
                onClick={() => setStudentCardMode('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  studentCardMode === 'preview'
                    ? 'bg-[#3156C9] text-white shadow-xs'
                    : 'text-[#475569] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>معاينة البطاقة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLiveDesignerConfig(studentCardTemplate);
                  setStudentCardMode('designer');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  studentCardMode === 'designer'
                    ? 'bg-[#C5A15A] text-white shadow-xs'
                    : 'text-[#8C6B2D] dark:text-[#E5C784] hover:bg-[#C5A15A]/12'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>محرر تصميم البطاقة</span>
              </button>
            </div>
          )}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">العام الدراسي</label>
            <div className="relative">
              <select
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">الصف</label>
            <div className="relative">
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer"
              >
                {availableClasses.length === 0 ? (
                  <option value="">(لا توجد صفوف مسجلة لهذا العام)</option>
                ) : (
                  availableClasses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">الشعبة</label>
            <div className="relative">
              <select
                value={selectedSectionId}
                disabled={availableSections.length === 0}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                className={`w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer ${
                  availableSections.length === 0 ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                {availableSections.length === 0 ? (
                  <option value="">(الصف لا يحتوي على شُعب)</option>
                ) : (
                  availableSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      الشعبة {s.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          {activeReport === 'student_card' && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">اختر الطالب</label>
                <div className="relative">
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer"
                  >
                    {sectionStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        #{s.seatNumber} - {s.name}{s.status === 'affiliated' ? ' (انتساب)' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#3156C9] dark:text-[#60A5FA] mb-1">
                  حجم ورق البطاقة
                </label>
                <div className="flex items-center gap-1.5 h-9 bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
                  {(['A5', 'A4'] as PaperSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setStudentCardPaperSize(size)}
                      className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        studentCardPaperSize === size
                          ? 'bg-[#3156C9] text-white shadow-xs'
                          : 'text-[#64748B] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
                      }`}
                      title={PAPER_SIZE_SPECS[size].label}
                    >
                      {size === 'A5' ? 'A5 (افتراضي)' : 'A4'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeReport === 'master_sheet' && (
            <div>
              <label className="block text-[11px] font-bold text-[#3156C9] dark:text-[#60A5FA] mb-1">نوع الدرجة للشيت العام</label>
              <div className="relative">
                <select
                  value={masterGradeType}
                  onChange={(e) => setMasterGradeType(e.target.value as 'termYearlyScore' | 'finalScore')}
                  className="w-full h-9 px-3 text-xs bg-[#3156C9]/8 dark:bg-[#2785F5]/15 border border-[#3156C9]/35 dark:border-[#2785F5]/40 rounded-[10px] text-[#3156C9] dark:text-[#60A5FA] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer"
                >
                  <option value="finalScore">الدرجة النهائية</option>
                  <option value="termYearlyScore">السعي السنوي فقط</option>
                </select>
                <ChevronDown className="w-4 h-4 text-[#3156C9] dark:text-[#60A5FA] absolute left-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Printable Paper Canvas Area OR Free-Form Student Card Designer */}
      {activeReport === 'student_card' ? (
        studentCardMode === 'designer' ? (
          <StudentCardDesigner
            initialConfig={studentCardTemplate}
            student={targetStudent}
            academicYearName={activeYear?.name}
            className={activeClass?.name}
            sectionName={activeSection?.name}
            settings={settings}
            paperSize={studentCardPaperSize}
            orientation={studentCardOrientation}
            onSaved={(saved) => {
              setStudentCardTemplate(saved);
              setLiveDesignerConfig(saved);
            }}
            onLiveConfigChange={setLiveDesignerConfig}
            onOpenPrintPreview={() => setShowPrintPreview(true)}
            onExitEditor={() => setStudentCardMode('preview')}
          />
        ) : (
          <div className="flex flex-col items-center gap-3 w-full">
            <div className="no-print text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] flex flex-wrap items-center justify-center gap-3">
              <span>
                حجم المعاينة الحالي: {activeStudentCardDims.spec.label} — {studentCardOrientation === 'landscape' ? 'أفقي' : 'عمودي'}
              </span>
              {studentCardTemplate.elements.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLiveDesignerConfig(studentCardTemplate);
                    setStudentCardMode('designer');
                  }}
                  className="px-3 py-1 rounded-lg bg-[#C5A15A]/15 hover:bg-[#C5A15A]/25 text-[#8C6B2D] dark:text-[#E5C784] border border-[#C5A15A]/40 font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>الورقة فارغة — افتح محرر تصميم البطاقة للبدء</span>
                </button>
              )}
            </div>
            <div
              style={{
                width: '100%',
                maxWidth: `${activeStudentCardDims.widthMm}mm`,
                minHeight: `${activeStudentCardDims.heightMm}mm`,
                padding: `${activeStudentCardDims.previewPaddingMm}mm`,
              }}
              className="bg-white text-slate-950 rounded-sm shadow-lg border border-slate-300 dark:border-slate-700 print:border-none print:shadow-none print:p-0 mx-auto font-sans flex flex-col transition-all"
              dir="rtl"
            >
              {renderPrintableReportDocument()}
            </div>
          </div>
        )
      ) : (
        <div className="bg-white text-slate-950 p-8 md:p-12 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 max-w-6xl mx-auto w-full printable-card font-sans" dir="rtl">
          {renderPrintableReportDocument()}
        </div>
      )}

      {/* Interactive Print Preview Modal */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={reportTitle}
        subtitle={`الصف: ${activeClass?.name || '—'} • الشعبة: ${activeSection?.name || '—'} • العام الدراسي: ${activeYear?.name || '—'}`}
        defaultOrientation={activeReport === 'master_sheet' ? 'landscape' : 'portrait'}
        orientation={activeReport === 'student_card' ? studentCardOrientation : undefined}
        onOrientationChange={activeReport === 'student_card' ? setStudentCardOrientation : undefined}
        defaultPageSize={activeReport === 'student_card' ? 'A5' : 'A4'}
        pageSize={activeReport === 'student_card' ? studentCardPaperSize : undefined}
        onPageSizeChange={activeReport === 'student_card' ? setStudentCardPaperSize : undefined}
        availablePageSizes={activeReport === 'student_card' ? ['A5', 'A4'] : ['A4', 'A5']}
        showPageSizeSelector={activeReport === 'student_card'}
        suggestedFileName={
          activeReport === 'student_card'
            ? `بطاقة_درجات_${targetStudent?.name || 'طالب'}_${activeClass?.name || ''}`
            : `تقرير_${activeClass?.name || 'الصف'}_شعبة_${activeSection?.name || 'الشعبة'}`
        }
      >
        {activeReport === 'student_card' ? (
          <div className="bg-white text-slate-950 font-sans w-full flex-1 flex flex-col" dir="rtl">
            {renderPrintableReportDocument()}
          </div>
        ) : (
          <div className="bg-white text-slate-950 p-6 md:p-8 rounded-lg font-sans w-full" dir="rtl">
            {renderPrintableReportDocument()}
          </div>
        )}
      </PrintPreviewModal>
    </div>
  );
};
