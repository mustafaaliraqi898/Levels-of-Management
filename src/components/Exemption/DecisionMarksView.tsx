import React, { useState, useMemo, useEffect } from 'react';
import {
  AcademicYear,
  SchoolClass,
  Section,
  Subject,
  Student,
  GradeRecord,
  AppSettings,
  DecisionGrantRecord,
  StudentComprehensiveEvaluation,
} from '../../types';
import { db, buildGradeKey } from '../../services/storage';
import { AdminDecisionSettingsSection } from '../Settings/AdminDecisionSettingsSection';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  evaluateStudentAcademicYearDecisions,
  formatScore,
} from '../../services/calculations';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import {
  ShieldCheck,
  Award,
  Search,
  Check,
  AlertCircle,
  Lock,
  CheckCircle2,
  XCircle,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Info,
  Calendar,
  Layers,
  Users,
  BookOpen,
  Printer,
  X,
  FileCheck,
  Settings2,
} from 'lucide-react';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface DecisionMarksViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

export const DecisionMarksView: React.FC<DecisionMarksViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
}) => {
  // 1. Filters
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id)
      .filter((schoolClass) => schoolClass.classType === 'non_final');
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');

  useEffect(() => {
    if (availableClasses.length > 0) {
      if (!availableClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(availableClasses[0].id);
      }
    } else if (selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [availableClasses, selectedClassId]);

  // Sections: "all" or specific section ID
  const classSections = useMemo(() => {
    return sections.filter((s) => s.classId === selectedClassId);
  }, [sections, selectedClassId]);

  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');

  useEffect(() => {
    setSelectedSectionId('all');
  }, [selectedClassId]);

  // Round filter: 'round1' or 'round2'
  const [selectedRound, setSelectedRound] = useState<'round1' | 'round2'>('round1');

  // Search query
  const [searchQuery, setSearchQuery] = useState('');

  // Active modal for granting decision
  const [grantModalData, setGrantModalData] = useState<{
    student: Student;
    subject: Subject;
    originalScore: number;
    neededMarks: number;
    passScore: number;
    balanceRemaining: number;
  } | null>(null);

  // Action feedback message
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [studentDisplayFilter, setStudentDisplayFilter] = useState<'eligible' | 'all'>('eligible');
  const [showTieCasesOnly, setShowTieCasesOnly] = useState(false);
  const [autoTiePreference, setAutoTiePreference] = useState<'manual' | 'higherYearly' | 'lowerYearly'>('manual');
  const [expandedStudents, setExpandedStudents] = useState<Set<string>>(new Set());
  const [bulkPreview, setBulkPreview] = useState<{
    preference: 'manual' | 'higherYearly' | 'lowerYearly';
    students: Array<{ student: Student; items: Array<{ subject: Subject; originalScore: number; neededMarks: number; yearlyScore: number | null }> }>;
    tieCases: Array<{ student: Student; subjects: Subject[] }>;
    totalMarks: number;
    balanceBefore: number;
  } | null>(null);
  const [autoGrantPreview, setAutoGrantPreview] = useState<{
    student: Student;
    items: Array<{ subject: Subject; originalScore: number; neededMarks: number; yearlyScore: number | null }>;
    manualTieSubjects: Subject[];
    balanceBefore: number;
    balanceAfter: number;
  } | null>(null);

  const [isDecisionSettingsOpen, setIsDecisionSettingsOpen] = useState(false);

  // Decision settings for this academic year
  const decisionSettings = useMemo(() => {
    return db.getDecisionSettings(selectedYearId);
  }, [selectedYearId]);

  // Class subjects sorted by order
  const classSubjects = useMemo(() => {
    return subjects
      .filter((s) => s.classId === selectedClassId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [subjects, selectedClassId]);

  // Filter students for selected year, class, and section
  const targetStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (s.academicYearId !== selectedYearId || s.classId !== selectedClassId) return false;
        if (selectedSectionId !== 'all' && s.sectionId !== selectedSectionId) return false;
        return true;
      })
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [students, selectedYearId, selectedClassId, selectedSectionId]);

  // Get persisted decision grants
  const decisionGrants = db.getDecisionGrants();

  // Evaluate students and filter those eligible for decision in selected round
  const eligibleStudentsList = useMemo(() => {
    if (!decisionSettings || classSubjects.length === 0) return [];

    const resultList: Array<{
      student: Student;
      evaluation: StudentComprehensiveEvaluation;
      eligibleSubjects: Array<{
        subject: Subject;
        originalScore: number;
        neededMarks: number;
        passScore: number;
        isGranted: boolean;
        grantRecord?: DecisionGrantRecord;
      }>;
      balance: ReturnType<typeof db.getStudentDecisionBalance>;
    }> = [];

    targetStudents.forEach((student) => {
      // Map student grades by subject
      const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
      classSubjects.forEach((sub) => {
        const k = buildGradeKey(selectedYearId, selectedClassId, student.sectionId, sub.id, student.id);
        studentGradesBySubject[sub.id] = grades[k];
      });

      const evaluation = evaluateStudentAcademicYearDecisions(
        student,
        classSubjects,
        studentGradesBySubject,
        decisionSettings,
        settings.roundingRule,
        decisionGrants,
        db.getExemptionSettings(selectedYearId)
      );

      const balance = db.getStudentDecisionBalance(student.id, selectedYearId, selectedRound);
      const eligibleSubjects: Array<{
        subject: Subject;
        originalScore: number;
        neededMarks: number;
        passScore: number;
        isGranted: boolean;
        grantRecord?: DecisionGrantRecord;
      }> = [];

      classSubjects.forEach((sub) => {
        const subEval = evaluation.subjects[sub.id];
        if (!subEval || subEval.isExempt) return;

        const passScore = sub.passScore || 50;

        if (selectedRound === 'round1') {
          // Round 1 eligibility: raw final score < 50 and failing
          const rawFinal = subEval.rawFinalScore;
          if (rawFinal !== null && rawFinal < passScore) {
            const grantKey = `${selectedYearId}_${selectedClassId}_${student.sectionId}_${student.id}_${sub.id}_round1`;
            const grant = decisionGrants[grantKey];
            const needed = passScore - rawFinal;
            
            eligibleSubjects.push({
              subject: sub,
              originalScore: rawFinal,
              neededMarks: needed,
              passScore,
              isGranted: !!grant,
              grantRecord: grant,
            });
          }
        } else {
          // Round 2 eligibility: Student must be mokammal, subject is make up eligible and 2nd round final < 50
          if (subEval.isMakeUpEligible) {
            const r2Final = subEval.secondRoundFinalScore;
            if (r2Final !== null && r2Final < passScore) {
              const grantKey = `${selectedYearId}_${selectedClassId}_${student.sectionId}_${student.id}_${sub.id}_round2`;
              const grant = decisionGrants[grantKey];
              const needed = passScore - r2Final;

              eligibleSubjects.push({
                subject: sub,
                originalScore: r2Final,
                neededMarks: needed,
                passScore,
                isGranted: !!grant,
                grantRecord: grant,
              });
            }
          }
        }
      });

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!student.name.toLowerCase().includes(q)) return;
      }

      resultList.push({
        student,
        evaluation,
        eligibleSubjects,
        balance,
      });
    });

    return resultList;
  }, [targetStudents, classSubjects, selectedYearId, selectedClassId, selectedRound, decisionSettings, settings.roundingRule, decisionGrants, searchQuery]);

  const qualifiedStudentsList = eligibleStudentsList.filter((item) =>
    item.eligibleSubjects.length > 0 || db.getStudentDecisionGrants(item.student.id, selectedYearId, selectedRound).length > 0
  );
  const tieCaseStudents = qualifiedStudentsList.filter(({ eligibleSubjects, evaluation }) => {
    const candidates = eligibleSubjects.filter(item => !item.isGranted);
    return candidates.some(a => candidates.some(b => a.subject.id !== b.subject.id &&
      a.originalScore === b.originalScore && a.neededMarks === b.neededMarks));
  });
  const displayedStudentsList = showTieCasesOnly
    ? tieCaseStudents
    : (studentDisplayFilter === 'all' ? eligibleStudentsList : qualifiedStudentsList);

  // Build a safe automatic distribution preview without granting anything yet.
  const handleBuildAutoGrantPreview = (student: Student, eligibleSubjects: typeof eligibleStudentsList[number]['eligibleSubjects'], balanceRemaining: number, preference: 'manual' | 'higherYearly' | 'lowerYearly' = autoTiePreference) => {
    const candidates = eligibleSubjects.filter((item) => !item.isGranted);
    if (candidates.length === 0) {
      setFeedbackMessage({ type: 'error', text: 'لا توجد مواد جديدة قابلة لمنح القرار لهذا الطالب.' });
      return;
    }

    const yearlyScoreFor = (subjectId: string) =>
      eligibleStudentsList.find((x) => x.student.id === student.id)?.evaluation.subjects[subjectId]?.termYearlyScore ?? null;

    // ترتيب تلقائي: أقل عجز أولاً، ثم الدرجة الحالية الأعلى، ثم تفضيل المدير للسعي.
    // عند تساوي السعي أيضاً نكمل التوزيع بصورة مستقرة دون إجبار المدير على الاختيار.
    const ordered = [...candidates].sort((a, b) => {
      if (a.neededMarks !== b.neededMarks) return a.neededMarks - b.neededMarks;
      if (a.originalScore !== b.originalScore) return b.originalScore - a.originalScore;
      const yearlyA = yearlyScoreFor(a.subject.id);
      const yearlyB = yearlyScoreFor(b.subject.id);
      if (preference === 'manual') return 0;
      if (yearlyA !== null && yearlyB !== null && yearlyA !== yearlyB) {
        return preference === 'higherYearly' ? yearlyB - yearlyA : yearlyA - yearlyB;
      }
      return a.subject.name.localeCompare(b.subject.name, 'ar');
    });

    let remaining = balanceRemaining;
    const items: Array<{ subject: Subject; originalScore: number; neededMarks: number; yearlyScore: number | null }> = [];
    // التعادل الحقيقي يُترك للتحديد اليدوي الاختياري في الصفحة الرئيسية، ولا يوقف التوزيع هنا.
    let manualTieSubjects: Subject[] = [];

    for (let index = 0; index < ordered.length; index++) {
      const current = ordered[index];
      const tied = ordered.filter(x => x.neededMarks === current.neededMarks && x.originalScore === current.originalScore);
      if (preference === 'manual' && tied.length > 1) {
        manualTieSubjects = tied.map(x => x.subject);
        break;
      }
      if (current.neededMarks > remaining) continue;
      const yearlyScore = yearlyScoreFor(current.subject.id);
      items.push({ subject: current.subject, originalScore: current.originalScore, neededMarks: current.neededMarks, yearlyScore });
      remaining -= current.neededMarks;
      if (remaining <= 0) break;
    }

    if (items.length === 0 && manualTieSubjects.length === 0) {
      setFeedbackMessage({ type: 'error', text: 'الرصيد المتبقي لا يكفي لمنح القرار لأي مادة مستحقة.' });
      return;
    }

    setAutoGrantPreview({ student, items, manualTieSubjects, balanceBefore: balanceRemaining, balanceAfter: remaining });
  };

  const handleConfirmAutoGrant = () => {
    if (!autoGrantPreview) return;
    let grantedCount = 0;
    const failed: string[] = [];
    autoGrantPreview.items.forEach((item) => {
      const result = db.grantDecision({
        academicYearId: selectedYearId,
        classId: selectedClassId,
        sectionId: autoGrantPreview.student.sectionId,
        studentId: autoGrantPreview.student.id,
        subjectId: item.subject.id,
        round: selectedRound,
        grantedBy: 'مدير المدرسة',
        notes: 'توزيع تلقائي بعد معاينة المدير',
      });
      if (result.success) grantedCount += 1;
      else failed.push(item.subject.name);
    });
    setFeedbackMessage({
      type: failed.length === 0 ? 'success' : 'error',
      text: failed.length === 0
        ? `تم توزيع القرار على ${grantedCount} مادة للطالب «${autoGrantPreview.student.name}».`
        : `تم منح القرار في ${grantedCount} مادة، وتعذر منح القرار في: ${failed.join('، ')}.`,
    });
    setAutoGrantPreview(null);
  };

  const handleBuildBulkPreview = (preference: 'manual' | 'higherYearly' | 'lowerYearly' = 'higherYearly') => {
    const candidatesList = qualifiedStudentsList.filter(({eligibleSubjects,balance}) =>
      eligibleSubjects.some(x=>!x.isGranted) && balance.remainingMarks > 0
    );
    const students: Array<{ student: Student; items: Array<{ subject: Subject; originalScore: number; neededMarks: number; yearlyScore: number | null }> }> = [];
    const tieCases: Array<{ student: Student; subjects: Subject[] }> = [];
    let totalMarks = 0;
    candidatesList.forEach(({student,eligibleSubjects,balance,evaluation}) => {
      const candidates = eligibleSubjects.filter(x=>!x.isGranted);
      const getYearly=(id:string)=>evaluation.subjects[id]?.termYearlyScore??null;
      const ordered=[...candidates].sort((a,b)=>{
        if(a.neededMarks!==b.neededMarks)return a.neededMarks-b.neededMarks;
        if(a.originalScore!==b.originalScore)return b.originalScore-a.originalScore;
        const ya=getYearly(a.subject.id),yb=getYearly(b.subject.id);
        if(preference==='manual')return 0;
        if(ya!==null&&yb!==null&&ya!==yb)return preference==='higherYearly'?yb-ya:ya-yb;
        return a.subject.name.localeCompare(b.subject.name,'ar');
      });
      let remaining=balance.remainingMarks;
      const items: typeof students[number]['items']=[];
      let pendingTie:Subject[]=[];
      for(let i=0;i<ordered.length;i++){
        const item=ordered[i];
        const tied=ordered.filter(x=>x.neededMarks===item.neededMarks&&x.originalScore===item.originalScore);
        if(preference==='manual'&&tied.length>1){pendingTie=tied.map(x=>x.subject);break;}
        if(item.neededMarks>remaining)continue;
        items.push({subject:item.subject,originalScore:item.originalScore,neededMarks:item.neededMarks,yearlyScore:getYearly(item.subject.id)});
        remaining-=item.neededMarks; totalMarks+=item.neededMarks;
        if(remaining<=0)break;
      }
      if(items.length)students.push({student,items});
      if(pendingTie.length)tieCases.push({student,subjects:pendingTie});
    });
    if(!students.length && !tieCases.length){setFeedbackMessage({type:'error',text:'لا يوجد توزيع تلقائي ممكن ضمن الطلبة المستحقين والتصفية الحالية.'});return;}
    setBulkPreview({preference,students,tieCases,totalMarks,balanceBefore:candidatesList.reduce((sum,x)=>sum+x.balance.remainingMarks,0)});
  };

  const handleConfirmBulkGrant = () => {
    if(!bulkPreview)return;
    let count=0, marks=0;
    const failed:string[]=[];
    bulkPreview.students.forEach(({student,items})=>items.forEach(item=>{
      const res=db.grantDecision({academicYearId:selectedYearId,classId:selectedClassId,sectionId:student.sectionId,studentId:student.id,subjectId:item.subject.id,round:selectedRound,grantedBy:'مدير المدرسة',notes:'توزيع تلقائي جماعي بعد معاينة المدير'});
      if(res.success){count++;marks+=item.neededMarks;}else failed.push(student.name+' - '+item.subject.name);
    }));
    setFeedbackMessage({type:failed.length?'error':'success',text:`تم منح القرار في ${count} مادة وتوزيع ${marks} درجة.${bulkPreview.tieCases.length?' وتم ترك '+bulkPreview.tieCases.length+' حالات تعادل للمراجعة اليدوية.':''}${failed.length?' تعذر: '+failed.join('، '):''}`});
    setBulkPreview(null);
  };

  // Handle opening grant confirmation modal
  const handleOpenGrantModal = (
    student: Student,
    subject: Subject,
    originalScore: number,
    neededMarks: number,
    passScore: number,
    balanceRemaining: number
  ) => {
    if (balanceRemaining < neededMarks) {
      setFeedbackMessage({
        type: 'error',
        text: `رصيد المساعدة المتاح (${balanceRemaining} درجات) غير كافٍ لمنح القرار لهذه المادة (تحتاج ${neededMarks} درجات). لا يُسمح بمنح مساعدة جزئية.`,
      });
      return;
    }

    setGrantModalData({
      student,
      subject,
      originalScore,
      neededMarks,
      passScore,
      balanceRemaining,
    });
  };

  // Confirm and execute grant decision
  const handleConfirmGrant = () => {
    if (!grantModalData) return;
    const { student, subject, neededMarks, balanceRemaining } = grantModalData;

    if (balanceRemaining < neededMarks) {
      setFeedbackMessage({
        type: 'error',
        text: 'رصيد المساعدة غير كافٍ.',
      });
      setGrantModalData(null);
      return;
    }

    const res = db.grantDecision({
      academicYearId: selectedYearId,
      classId: selectedClassId,
      sectionId: student.sectionId,
      studentId: student.id,
      subjectId: subject.id,
      round: selectedRound,
      grantedBy: 'مدير المدرسة',
    });

    if (res.success) {
      setFeedbackMessage({
        type: 'success',
        text: `تم منح القرار بنجاح للطالب «${student.name}» في مادة «${subject.name}» وتحديث الدرجة والرصيد.`,
      });
    } else {
      setFeedbackMessage({
        type: 'error',
        text: res.error || 'حدث خطأ أثناء منح القرار.',
      });
    }

    setGrantModalData(null);
  };

  // Revoke decision
  const handleRevokeDecision = (student: Student, subject: Subject) => {
    const res = db.revokeDecision(
      selectedYearId,
      selectedClassId,
      student.sectionId,
      student.id,
      subject.id,
      selectedRound
    );

    if (res.success) {
      setFeedbackMessage({
        type: 'success',
        text: `تم إلغاء القرار واستعادة الرصيد للطالب «${student.name}» في مادة «${subject.name}».`,
      });
    } else {
      setFeedbackMessage({
        type: 'error',
        text: res.message || 'تعذر إلغاء القرار.',
      });
    }
  };

  const eligibleSubjectCount = qualifiedStudentsList.reduce((total, item) => total + item.eligibleSubjects.length, 0);
  const grantedDecisionCount = qualifiedStudentsList.reduce(
    (total, item) => total + item.eligibleSubjects.filter((subject) => subject.isGranted).length,
    0
  );
  const totalRemainingMarks = qualifiedStudentsList.reduce((total, item) => total + item.balance.remainingMarks, 0);

  return (
    <div className="w-full flex flex-col gap-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl px-5 py-4 shadow-sm flex items-center gap-3 app-card-surface">
        <div className="w-11 h-11 rounded-xl bg-[#3156C9]/10 dark:bg-[#00D878]/12 border border-[#3156C9]/25 dark:border-[#00D878]/30 flex items-center justify-center text-[#3156C9] dark:text-[#00D878] shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h1 className="text-lg sm:text-xl font-black text-[#1E293B] dark:text-[#FFFFFF]">إضافة درجات القرار ومساعدة المدير</h1>
        <button type="button" onClick={() => setIsDecisionSettingsOpen(true)} className="mr-auto inline-flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-4 py-2.5 text-xs font-black text-[#047857] transition-colors hover:bg-[#10B981]/15 dark:border-[#00D878]/30 dark:bg-[#00D878]/10 dark:text-[#00D878] dark:hover:bg-[#00D878]/15">
          <Settings2 className="h-4 w-4" /> إعدادات الإكمال والقرار
        </button>
      </div>

      <AnimatePresence>
        {isDecisionSettingsOpen && (
          <MotionModal
            backdropClassName="fixed inset-0 z-[70] flex items-center justify-center bg-[#111C2A]/70 p-4 backdrop-blur-xs dark:bg-black/80"
            panelClassName="relative max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl dark:border dark:border-[#242424] dark:bg-[#0D0D0D] sm:p-6"
            onBackdropClick={() => setIsDecisionSettingsOpen(false)}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-[#1E293B] dark:text-white">إعدادات الإكمال والقرار</h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">تُحفظ الضوابط بصورة مستقلة لكل عام دراسي.</p>
              </div>
              <button type="button" onClick={() => setIsDecisionSettingsOpen(false)} aria-label="إغلاق إعدادات الإكمال والقرار" className="rounded-lg p-2 text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515]"><X className="h-5 w-5" /></button>
            </div>
            <AdminDecisionSettingsSection currentAcademicYearId={selectedYearId} />
          </MotionModal>
        )}
      </AnimatePresence>

      {/* Summary Statistics */}
      <div className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white/90 dark:bg-[#0D0D0D] p-3 shadow-sm app-card-surface">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {[
            { label: 'الطلاب المستحقون', value: qualifiedStudentsList.length, icon: Users, tone: 'blue' },
            { label: 'المواد المستحقة', value: eligibleSubjectCount, icon: BookOpen, tone: 'amber' },
            { label: 'القرارات الممنوحة', value: grantedDecisionCount, icon: CheckCircle2, tone: 'green' },
            { label: 'الرصيد المتبقي', value: totalRemainingMarks, suffix: 'درجة', icon: Sparkles, tone: 'violet' },
          ].map((item) => {
            const tones: Record<string, string> = {
              blue: 'border-blue-200 dark:border-[#242424] bg-gradient-to-br from-blue-50 to-blue-100/80 dark:from-[#080808] dark:to-[#080808] text-blue-800 dark:text-[#FFFFFF]',
              amber: 'border-amber-200 dark:border-[#242424] bg-gradient-to-br from-amber-50 to-orange-100/70 dark:from-[#080808] dark:to-[#080808] text-amber-800 dark:text-[#D69B42]',
              green: 'border-emerald-200 dark:border-[#242424] bg-gradient-to-br from-emerald-50 to-green-100/80 dark:from-[#080808] dark:to-[#080808] text-emerald-800 dark:text-[#00D878]',
              violet: 'border-violet-200 dark:border-[#242424] bg-gradient-to-br from-violet-50 to-purple-100/80 dark:from-[#080808] dark:to-[#080808] text-violet-800 dark:text-[#FFFFFF]',
            };
            const iconTones: Record<string, string> = {
              blue: 'text-blue-600 dark:text-[#00D878]',
              amber: 'text-amber-600 dark:text-[#D69B42]',
              green: 'text-emerald-600 dark:text-[#00D878]',
              violet: 'text-violet-600 dark:text-[#00D878]',
            };
            const saTones: Record<string, string> = {
              blue: 'blue',
              amber: 'amber',
              green: 'emerald',
              violet: 'sky',
            };
            const Icon = item.icon;
            return (
              <div key={item.label} data-sa-kpi={saTones[item.tone]} className={`min-h-[112px] rounded-2xl border p-4 flex flex-col justify-between shadow-sm ${tones[item.tone]}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold dark:text-[#A3A3A3]">{item.label}</span>
                  <Icon className={`w-8 h-8 shrink-0 ${iconTones[item.tone]}`} strokeWidth={2.1} />
                </div>
                <div className="text-3xl font-black font-mono tabular-nums leading-none">
                  {formatDisplayNumber(item.value, settings.numeralStyle)}{item.suffix ? <span className="mr-1.5 text-sm font-bold dark:text-[#A3A3A3]">{item.suffix}</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 animate-in fade-in ${
            feedbackMessage.type === 'success'
              ? 'bg-[#10B981]/10 dark:bg-[#00D878]/12 border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878]'
              : 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A]'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm font-medium">
            {feedbackMessage.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <span>{feedbackMessage.text}</span>
          </div>
          <button
            onClick={() => setFeedbackMessage(null)}
            className="text-xs opacity-75 hover:opacity-100 cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Controls Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-4 shadow-sm app-card-surface">
        {/* 1. Academic Year */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>العام الدراسي</span>
          </label>
          <select
            value={selectedYearId}
            onChange={(e) => setSelectedYearId(e.target.value)}
            className="w-full h-10 px-3 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] font-bold cursor-pointer"
          >
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {formatNumeralString(y.name, settings.numeralStyle)} {y.isCurrent ? '(الحالي)' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* 2. Class */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>الصف الدراسي</span>
          </label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full h-10 px-3 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] font-bold"
          >
            {availableClasses.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>

        {/* 3. Section */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>الشعبة</span>
          </label>
          <select
            value={selectedSectionId}
            onChange={(e) => setSelectedSectionId(e.target.value)}
            className="w-full h-10 px-3 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] font-bold"
          >
            <option value="all">جميع الشعب</option>
            {classSections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                الشعبة ({sec.name})
              </option>
            ))}
          </select>
        </div>

        {/* 4. Round */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
            <FileCheck className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>الدور</span>
          </label>
          <select
            value={selectedRound}
            onChange={(e) => setSelectedRound(e.target.value as 'round1' | 'round2')}
            className="w-full h-10 px-3 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] font-bold"
          >
            <option value="round1">الدور الأول</option>
            <option value="round2">الدور الثاني (الإكمال)</option>
          </select>
        </div>

        {/* 5. Search Student */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>بحث باسم الطالب</span>
          </label>
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="اكتب للبحث..."
              className="w-full h-10 px-3 pl-9 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#A3A3A3] text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878]"
            />
            <Search className="absolute left-3 top-3 w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
          </div>
        </div>
      </div>

      {/* Main Students List */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={()=>handleBuildBulkPreview('higherYearly')} disabled={!qualifiedStudentsList.some(x=>x.eligibleSubjects.some(s=>!s.isGranted)&&x.balance.remainingMarks>0)} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 dark:from-[#00D878] dark:to-[#00D878] dark:hover:from-[#00C06B] dark:hover:to-[#00C06B] px-4 py-3 text-sm font-black text-white dark:text-black shadow-md disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"><Sparkles className="h-5 w-5"/> توزيع القرار تلقائياً للكل</button></div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={() => { setShowTieCasesOnly(v => !v); }} className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${showTieCasesOnly ? 'bg-amber-500 text-white border-amber-500 dark:bg-[#D69B42] dark:text-black dark:border-[#D69B42]' : 'bg-white dark:bg-[#0D0D0D] text-amber-700 dark:text-[#D69B42] border-amber-200 dark:border-[#242424] dark:hover:bg-[#151515]'}`}>تحديد حالات التعادل ({formatDisplayNumber(tieCaseStudents.length, settings.numeralStyle)})</button>
            <button type="button" onClick={() => { setStudentDisplayFilter('eligible'); setShowTieCasesOnly(false); }} className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${studentDisplayFilter === 'eligible' ? 'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878]' : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424] dark:hover:bg-[#151515]'}`}>المستحقون فقط ({formatDisplayNumber(qualifiedStudentsList.length, settings.numeralStyle)})</button>
            <button type="button" onClick={() => { setStudentDisplayFilter('all'); setShowTieCasesOnly(false); }} className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${studentDisplayFilter === 'all' ? 'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878]' : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424] dark:hover:bg-[#151515]'}`}>جميع الطلبة ({formatDisplayNumber(eligibleStudentsList.length, settings.numeralStyle)})</button>
          </div>
          <h2 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
            <span>{showTieCasesOnly ? 'الطلبة ذوو حالات التعادل' : (studentDisplayFilter === 'eligible' ? 'الطلبة المستحقون والمشمولون بالقرار' : 'جميع طلبة الصف والشعبة')}</span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#3156C9]/10 dark:bg-[#00D878]/12 text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#00D878]/30 font-mono tabular-nums text-xs">
              {formatDisplayNumber(displayedStudentsList.length, settings.numeralStyle)} طالب
            </span>
          </h2>
        </div>

        {displayedStudentsList.length === 0 ? (
          <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-12 text-center flex flex-col items-center justify-center gap-3 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3]">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <p className="text-[#1E293B] dark:text-[#FFFFFF] font-bold text-base">{studentDisplayFilter === 'eligible' ? 'لا يوجد طلبة مستحقون للقرار وفق الفلاتر المحددة.' : 'لا يوجد طلبة ضمن الصف والشعبة المحددين.'}</p>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-md">يمكنك تغيير العام أو الصف أو الشعبة أو الدور لمراجعة نتائج أخرى.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {displayedStudentsList.map(({ student, evaluation, eligibleSubjects, balance }) => {
              const sectionObj = sections.find((s) => s.id === student.sectionId);
              const classObj = classes.find((c) => c.id === student.classId);

              return (
                <div
                  key={student.id}
                  className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-4 shadow-sm flex flex-col gap-3 transition-all hover:border-[#2785F5]/40 dark:hover:border-[#00D878]/40 app-card-surface"
                >
                  {/* Compact student header: RTL order seat, name, materials toggle, count, balance, action */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="w-10 h-10 shrink-0 rounded-xl bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center justify-center font-mono tabular-nums font-bold text-[#3156C9] dark:text-[#00D878] text-sm">#{formatDisplayNumber(student.seatNumber, settings.numeralStyle)}</div>
                    <div className="min-w-[120px] flex-1"><div className="flex items-center gap-2"><h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">{student.name}</h3><StudentStatusBadge status={student.status}/></div><p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">{classObj?.name} · الشعبة ({sectionObj?.name||'—'})</p></div>
                    <button type="button" onClick={()=>setExpandedStudents(prev=>{const next=new Set(prev);if(next.has(student.id))next.delete(student.id);else next.add(student.id);return next;})} className="rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] px-3 py-2 text-xs font-bold text-[#475569] dark:text-[#A3A3A3] cursor-pointer">{expandedStudents.has(student.id)?'إخفاء المواد ▲':'عرض المواد ▼'}</button>
                    <div className="rounded-xl bg-blue-50 dark:bg-[#080808] border border-blue-200 dark:border-[#242424] px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-[#FFFFFF]">المواد {formatDisplayNumber(eligibleSubjects.filter(x=>!x.isGranted).length, settings.numeralStyle)}</div>
                    <div className="rounded-xl bg-emerald-50 dark:bg-[#00D878]/12 border border-emerald-200 dark:border-[#00D878]/30 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-[#00D878]">المتبقي {formatDisplayNumber(balance.remainingMarks, settings.numeralStyle)} درجة</div>
                    {eligibleSubjects.some(x=>!x.isGranted)&&<button type="button" onClick={()=>handleBuildAutoGrantPreview(student,eligibleSubjects,balance.remainingMarks)} className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-3 py-2 text-xs font-bold text-white dark:text-black cursor-pointer"><Sparkles className="h-4 w-4"/> توزيع القرار تلقائياً</button>}
                  </div>
                  {expandedStudents.has(student.id) && (
                  <div className="flex flex-col gap-3 border-t border-[#DCE3ED] dark:border-[#242424] pt-3">
                  {/* Eligible Subjects Table */}
                  {eligibleSubjects.length > 0 ? <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3ED] dark:border-[#242424] text-xs text-[#475569] dark:text-[#A3A3A3] bg-[#EDF1F7] dark:bg-[#151515]">
                          <th className="p-3 font-bold">المادة الدراسية</th>
                          <th className="p-3 font-bold text-center">درجة السعي السنوي</th>
                          <th className="p-3 font-bold text-center">
                            {selectedRound === 'round1' ? 'درجة الامتحان النهائي' : 'درجة الإكمال (الدور الثاني)'}
                          </th>
                          <th className="p-3 font-bold text-center">الدرجة النهائية الحالية</th>
                          <th className="p-3 font-bold text-center">العجز المطلوب للنجاح</th>
                          <th className="p-3 font-bold text-center">حالة القرار</th>
                          <th className="p-3 font-bold text-center">الإجراء</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] font-mono tabular-nums text-sm">
                        {eligibleSubjects.map((item) => {
                          const subEval = evaluation.subjects[item.subject.id];
                          const yearlyScore = subEval?.termYearlyScore ?? '—';
                          const examScore = selectedRound === 'round1' ? subEval?.finalExamScore ?? '—' : subEval?.secondRoundScore ?? '—';

                          return (
                            <tr key={item.subject.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515] transition-colors">
                              <td className="p-3 font-sans font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                                {item.subject.name}
                              </td>
                              <td className="p-3 text-center text-[#475569] dark:text-[#A3A3A3]">{formatScore(yearlyScore === '—' ? null : yearlyScore, settings.numeralStyle)}</td>
                              <td className="p-3 text-center text-[#475569] dark:text-[#A3A3A3]">{formatScore(examScore === '—' ? null : examScore, settings.numeralStyle)}</td>
                              <td className="p-3 text-center">
                                {item.isGranted && item.grantRecord && item.originalScore !== item.grantRecord.finalScoreAfterDecision ? (
                                  <div className="relative w-full h-full flex items-center justify-center min-h-[32px]">
                                    <span className="text-base font-black text-[#059669] dark:text-[#00D878]">
                                      {formatDisplayNumber(item.grantRecord.finalScoreAfterDecision, settings.numeralStyle)}
                                    </span>
                                    <span
                                      className="absolute text-[9px] text-[#C83D4B] dark:text-[#E35D6A] font-mono font-bold leading-none select-none bg-white dark:bg-[#0D0D0D] border border-[#E35D6A]/35 px-0.5 rounded"
                                      style={{ right: '5px', bottom: '3px' }}
                                      title={`الدرجة الأصلية قبل القرار: ${formatDisplayNumber(item.originalScore, settings.numeralStyle)}`}
                                    >
                                      {formatDisplayNumber(item.originalScore, settings.numeralStyle)}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-base font-bold text-[#B45309] dark:text-[#D69B42]">
                                    {formatDisplayNumber(item.originalScore, settings.numeralStyle)}
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-center text-[#C83D4B] dark:text-[#E35D6A] font-bold">
                                {formatDisplayNumber(item.neededMarks, settings.numeralStyle)} درجات
                              </td>
                              <td className="p-3 text-center">
                                {item.isGranted ? (
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-sans font-bold bg-[#10B981]/10 dark:bg-[#00D878]/12 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
                                    ممنوح ({formatDisplayNumber(item.grantRecord?.appliedMarks, settings.numeralStyle)} درجات)
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-sans text-[#64748B] dark:text-[#A3A3A3] bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                                    غير ممنوح
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                {item.isGranted ? (
                                  <button
                                    onClick={() => handleRevokeDecision(student, item.subject)}
                                    className="px-3 py-1.5 rounded-xl bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#E35D6A] border border-[#E35D6A]/30 text-xs font-sans font-bold transition-colors cursor-pointer"
                                  >
                                    إلغاء القرار
                                  </button>
                                ) : (
                                  <button
                                    onClick={() =>
                                      handleOpenGrantModal(
                                        student,
                                        item.subject,
                                        item.originalScore,
                                        item.neededMarks,
                                        item.passScore,
                                        balance.remainingMarks
                                      )
                                    }
                                    disabled={balance.remainingMarks < item.neededMarks}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-sans font-bold transition-colors cursor-pointer ${
                                      balance.remainingMarks >= item.neededMarks
                                        ? 'bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black shadow-sm'
                                        : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] cursor-not-allowed border border-[#DCE3ED] dark:border-[#242424]'
                                    }`}
                                  >
                                    {balance.remainingMarks >= item.neededMarks ? 'منح القرار (موافق)' : 'الرصيد غير كافٍ'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div> : (
                    <div className="rounded-xl border border-dashed border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-5 text-center text-xs font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                      لا توجد مواد مستحقة للقرار لهذا الطالب في الدور المحدد.
                    </div>
                  )}
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bulk automatic distribution preview */}
      <AnimatePresence>
      {bulkPreview && (
        <MotionModal
          backdropClassName="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-xs"
          panelClassName="flex max-h-[92dvh] w-full max-w-4xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-2xl dark:border-[#242424] dark:bg-[#0D0D0D]"
          onBackdropClick={() => setBulkPreview(null)}
        >
            <div className="flex items-center justify-between border-b border-[#DCE3ED] pb-3 dark:border-[#242424]"><div><h3 className="font-black text-[#1E293B] dark:text-[#FFFFFF]">معاينة التوزيع التلقائي للكل</h3><p className="mt-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">راجع توزيع درجات القرار على الطلبة قبل اعتماد التنفيذ</p></div><button type="button" onClick={()=>setBulkPreview(null)} className="rounded-lg p-2 text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515] cursor-pointer"><X className="h-5 w-5"/></button></div>
            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] dark:bg-[#080808] p-3"><p className="text-sm font-bold mb-2 text-[#1E293B] dark:text-[#FFFFFF]">طريقة المفاضلة عند تساوي المواد</p><div className="flex flex-wrap gap-2">
              <button type="button" onClick={()=>handleBuildBulkPreview('manual')} className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${bulkPreview.preference==='manual'?'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878] shadow-sm':'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'}`}>تحديد المادة يدوياً</button>
              <button type="button" onClick={()=>handleBuildBulkPreview('higherYearly')} className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${bulkPreview.preference==='higherYearly'?'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878] shadow-sm':'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'}`}>حسب السعي السنوي الأعلى</button>
              <button type="button" onClick={()=>handleBuildBulkPreview('lowerYearly')} className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer ${bulkPreview.preference==='lowerYearly'?'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878] shadow-sm':'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'}`}>حسب السعي السنوي الأقل</button>
            </div></div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2"><div className="rounded-xl bg-blue-50 dark:bg-[#080808] dark:border dark:border-[#242424] p-3"><p className="text-xs dark:text-[#A3A3A3]">الطلبة</p><p className="text-xl font-black text-blue-700 dark:text-[#FFFFFF]">{formatDisplayNumber(bulkPreview.students.length, settings.numeralStyle)}</p></div><div className="rounded-xl bg-violet-50 dark:bg-[#080808] dark:border dark:border-[#242424] p-3"><p className="text-xs dark:text-[#A3A3A3]">المواد</p><p className="text-xl font-black text-violet-700 dark:text-[#FFFFFF]">{formatDisplayNumber(bulkPreview.students.reduce((s,x)=>s+x.items.length,0), settings.numeralStyle)}</p></div><div className="rounded-xl bg-emerald-50 dark:bg-[#080808] dark:border dark:border-[#242424] p-3"><p className="text-xs dark:text-[#A3A3A3]">الدرجات الموزعة</p><p className="text-xl font-black text-emerald-700 dark:text-[#00D878]">{formatDisplayNumber(bulkPreview.totalMarks, settings.numeralStyle)}</p></div><div className="rounded-xl bg-amber-50 dark:bg-[#080808] dark:border dark:border-[#242424] p-3"><p className="text-xs dark:text-[#A3A3A3]">تعادل يحتاج مراجعة</p><p className="text-xl font-black text-amber-700 dark:text-[#D69B42]">{formatDisplayNumber(bulkPreview.tieCases.length, settings.numeralStyle)}</p></div></div>
            <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424]"><table className="w-full text-right text-sm"><thead className="bg-[#EDF1F7] dark:bg-[#151515] text-xs dark:text-[#A3A3A3]"><tr><th className="p-3">الطالب</th><th className="p-3">المواد التي ستمنح</th><th className="p-3 text-center">مجموع الدرجات</th></tr></thead><tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">{bulkPreview.students.map(({student,items})=><tr key={student.id} className="dark:hover:bg-[#151515]"><td className="p-3 font-bold dark:text-[#FFFFFF]">{student.name}</td><td className="p-3 dark:text-[#A3A3A3]">{items.map(x=>`${x.subject.name} (+${formatDisplayNumber(x.neededMarks, settings.numeralStyle)})`).join('، ')}</td><td className="p-3 text-center font-bold text-emerald-600 dark:text-[#00D878]">{formatDisplayNumber(items.reduce((s,x)=>s+x.neededMarks,0), settings.numeralStyle)}</td></tr>)}</tbody></table></div>
            {bulkPreview.tieCases.length>0&&<div className="rounded-xl border border-amber-300 dark:border-[#D69B42]/40 bg-amber-50 dark:bg-[#080808] p-3 text-sm text-amber-800 dark:text-[#D69B42]"><p className="font-black">حالات التعادل التي لم يتجاوزها التوزيع</p><ul className="mt-2 list-disc pr-5">{bulkPreview.tieCases.map(x=><li key={x.student.id}>{x.student.name}: {x.subjects.map(s=>s.name).join('، ')}</li>)}</ul><p className="mt-2 text-xs">هذه الحالات تُترك دون منح في التوزيع الجماعي، ويمكن مراجعتها واختيار المادة من التوزيع الفردي.</p></div>}
            <div className="flex flex-wrap justify-end gap-2"><MotionButton type="button" onClick={()=>setBulkPreview(null)} className="rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:bg-[#080808] dark:hover:bg-[#151515] px-4 py-2 text-xs font-bold text-[#475569] dark:border-[#242424] dark:text-[#FFFFFF] cursor-pointer">إلغاء</MotionButton><MotionButton type="button" onClick={handleConfirmBulkGrant} disabled={!bulkPreview.students.some(x=>x.items.length)} className="rounded-xl bg-emerald-700 dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-5 py-2 text-xs font-bold text-white dark:text-black disabled:opacity-40 cursor-pointer">اعتماد التوزيع للكل</MotionButton></div>
        </MotionModal>
      )}
      </AnimatePresence>

      {/* Automatic distribution preview */}
      <AnimatePresence>
      {autoGrantPreview && (
        <MotionModal
          backdropClassName="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          panelClassName="flex max-h-[92dvh] w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[#DCE3ED] bg-white p-5 shadow-2xl dark:border-[#242424] dark:bg-[#0D0D0D]"
          onBackdropClick={() => setAutoGrantPreview(null)}
        >
            <div className="flex items-center justify-between border-b border-[#DCE3ED] pb-3 dark:border-[#242424]">
              <div>
                <h3 className="font-black text-[#1E293B] dark:text-[#FFFFFF]">معاينة توزيع القرار تلقائياً</h3>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">{autoGrantPreview.student.name}</p>
              </div>
              <button type="button" onClick={() => setAutoGrantPreview(null)} className="rounded-lg p-2 text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515] cursor-pointer"><X className="h-5 w-5"/></button>
            </div>
            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] dark:bg-[#080808] p-3">
              <p className="text-sm font-bold mb-2 text-[#1E293B] dark:text-[#FFFFFF]">طريقة المفاضلة عند تساوي المواد</p>
              <div className="flex flex-col sm:flex-row flex-wrap gap-2">
                <button type="button" onClick={() => { setAutoTiePreference('manual'); handleBuildAutoGrantPreview(autoGrantPreview.student, eligibleStudentsList.find(x=>x.student.id===autoGrantPreview.student.id)?.eligibleSubjects || [], autoGrantPreview.balanceBefore, 'manual'); }} className={`rounded-xl px-3 py-2 text-xs font-bold border cursor-pointer ${autoTiePreference==='manual'?'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878]':'border-[#DCE3ED] dark:border-[#242424] dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3]'}`}>تحديد المادة يدوياً</button>
                <button type="button" onClick={() => { setAutoTiePreference('higherYearly'); handleBuildAutoGrantPreview(autoGrantPreview.student, eligibleStudentsList.find(x=>x.student.id===autoGrantPreview.student.id)?.eligibleSubjects || [], autoGrantPreview.balanceBefore, 'higherYearly'); }} className={`rounded-xl px-3 py-2 text-xs font-bold border cursor-pointer ${autoTiePreference==='higherYearly'?'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878]':'border-[#DCE3ED] dark:border-[#242424] dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3]'}`}>حسب السعي السنوي الأعلى</button>
                <button type="button" onClick={() => { setAutoTiePreference('lowerYearly'); handleBuildAutoGrantPreview(autoGrantPreview.student, eligibleStudentsList.find(x=>x.student.id===autoGrantPreview.student.id)?.eligibleSubjects || [], autoGrantPreview.balanceBefore, 'lowerYearly'); }} className={`rounded-xl px-3 py-2 text-xs font-bold border cursor-pointer ${autoTiePreference==='lowerYearly'?'bg-[#3156C9] text-white border-[#3156C9] dark:bg-[#00D878] dark:text-black dark:border-[#00D878]':'border-[#DCE3ED] dark:border-[#242424] dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3]'}`}>حسب السعي السنوي الأقل</button>
              </div>
            </div>
            {autoGrantPreview.items.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
                <table className="w-full text-right text-sm">
                  <thead className="bg-[#EDF1F7] text-xs text-[#475569] dark:bg-[#151515] dark:text-[#A3A3A3]">
                    <tr><th className="p-3">المادة</th><th className="p-3 text-center">الدرجة الحالية</th><th className="p-3 text-center">السعي السنوي</th><th className="p-3 text-center">الدرجات الممنوحة</th><th className="p-3 text-center">بعد القرار</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                    {autoGrantPreview.items.map((item) => (
                      <tr key={item.subject.id} className="dark:hover:bg-[#151515]">
                        <td className="p-3 font-bold text-[#1E293B] dark:text-[#FFFFFF]">{item.subject.name}</td>
                        <td className="p-3 text-center dark:text-[#A3A3A3]">{formatDisplayNumber(item.originalScore, settings.numeralStyle)}</td>
                        <td className="p-3 text-center dark:text-[#A3A3A3]">{item.yearlyScore !== null && item.yearlyScore !== undefined ? formatDisplayNumber(item.yearlyScore, settings.numeralStyle) : '—'}</td>
                        <td className="p-3 text-center font-bold text-[#059669] dark:text-[#00D878]">+{formatDisplayNumber(item.neededMarks, settings.numeralStyle)}</td>
                        <td className="p-3 text-center font-black text-[#059669] dark:text-[#00D878]">{formatDisplayNumber(item.subject.passScore || 50, settings.numeralStyle)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {autoGrantPreview.manualTieSubjects.length > 0 && (
              <div className="rounded-xl border border-[#D69B42]/40 bg-[#D69B42]/10 p-3 text-xs text-[#9A6418] dark:text-[#D69B42]">
                <p className="font-black">اختر المادة التي تريد منح القرار إليها من المواد المتساوية:</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {autoGrantPreview.manualTieSubjects.map((subject) => (
                    <button key={subject.id} type="button" onClick={() => {
                      const list = eligibleStudentsList.find(x=>x.student.id===autoGrantPreview.student.id)?.eligibleSubjects || [];
                      const tieIds = new Set(autoGrantPreview.manualTieSubjects.map(x=>x.id));
                      const adjusted = list.filter(x=>!x.isGranted && (!tieIds.has(x.subject.id) || x.subject.id===subject.id));
                      handleBuildAutoGrantPreview(autoGrantPreview.student, adjusted, autoGrantPreview.balanceBefore, 'manual');
                    }} className="rounded-lg border border-[#D69B42]/50 bg-white dark:bg-[#080808] dark:text-[#FFFFFF] px-3 py-2 font-bold cursor-pointer">{subject.name}</button>
                  ))}
                </div>
                <p className="mt-2">اختيار المادة هنا اختياري، ويمكنك العودة وتغيير طريقة المفاضلة.</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F8FAFC] p-3 text-xs dark:bg-[#080808] dark:border dark:border-[#242424]">
              <div><span className="text-[#64748B] dark:text-[#A3A3A3]">الرصيد قبل التوزيع</span><p className="mt-1 font-black dark:text-[#FFFFFF]">{formatDisplayNumber(autoGrantPreview.balanceBefore, settings.numeralStyle)} درجة</p></div>
              <div><span className="text-[#64748B] dark:text-[#A3A3A3]">الرصيد بعد التوزيع</span><p className="mt-1 font-black text-[#059669] dark:text-[#00D878]">{formatDisplayNumber(autoGrantPreview.balanceAfter, settings.numeralStyle)} درجة</p></div>
            </div>
            <div className="flex justify-end gap-2">
              <MotionButton type="button" onClick={() => setAutoGrantPreview(null)} className="rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:bg-[#080808] dark:hover:bg-[#151515] px-4 py-2 text-xs font-bold text-[#475569] dark:border-[#242424] dark:text-[#FFFFFF] cursor-pointer">رجوع</MotionButton>
              <MotionButton type="button" onClick={handleConfirmAutoGrant} disabled={autoGrantPreview.items.length === 0} className="rounded-xl bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-5 py-2 text-xs font-bold text-white dark:text-black disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer">اعتماد التوزيع</MotionButton>
            </div>
        </MotionModal>
      )}
      </AnimatePresence>

      {/* Confirmation Modal */}
      <AnimatePresence>
      {grantModalData && (
        <MotionModal
          backdropClassName="no-print fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto p-6 shadow-2xl flex flex-col gap-5"
          onBackdropClick={() => setGrantModalData(null)}
        >
            <div className="flex items-center justify-between pb-4 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3156C9]/10 dark:bg-[#00D878]/12 border border-[#3156C9]/25 dark:border-[#00D878]/30 flex items-center justify-center text-[#3156C9] dark:text-[#00D878]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">تأكيد منح قرار المساعدة الوزارية</h3>
                    </div>
              </div>
              <button
                onClick={() => setGrantModalData(null)}
                className="text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-xl border border-[#DCE3ED] dark:border-[#242424] font-mono tabular-nums">
              <div className="flex justify-between items-center pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">اسم الطالب:</span>
                <span className="font-bold text-[#1E293B] dark:text-[#FFFFFF] font-sans">{grantModalData.student.name}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">المادة الدراسية:</span>
                <span className="font-bold text-[#3156C9] dark:text-[#00D878] font-sans">{grantModalData.subject.name}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">الدرجة النهائية الأصلية قبل القرار:</span>
                <span className="text-[#C83D4B] dark:text-[#E35D6A] font-bold">{formatDisplayNumber(grantModalData.originalScore, settings.numeralStyle)} من {formatDisplayNumber(grantModalData.passScore, settings.numeralStyle)}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">مقدار المساعدة اللازم للوصول إلى النجاح:</span>
                <span className="text-[#B45309] dark:text-[#D69B42] font-bold">+{formatDisplayNumber(grantModalData.neededMarks, settings.numeralStyle)} درجات</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">رصيد المساعدة المتاح قبل المنح:</span>
                <span className="text-[#1E293B] dark:text-[#FFFFFF] font-bold">{formatDisplayNumber(grantModalData.balanceRemaining, settings.numeralStyle)} درجات</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">الدرجة التي ستظهر بعد القرار:</span>
                <span className="text-[#059669] dark:text-[#00D878] font-black text-base">{formatDisplayNumber(grantModalData.passScore, settings.numeralStyle)} (ناجح)</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[#64748B] dark:text-[#A3A3A3] font-sans">الرصيد المتبقي بعد المنح:</span>
                <span className="text-[#3156C9] dark:text-[#00D878] font-bold">{formatDisplayNumber(grantModalData.balanceRemaining - grantModalData.neededMarks, settings.numeralStyle)} درجات</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#D69B42]/10 border border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42] text-xs flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                سيتم تطبيق القرار على هذه المادة مع الاحتفاظ بالدرجة الأصلية.
              </span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <MotionButton
                type="button"
                onClick={() => setGrantModalData(null)}
                className="px-4 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                onClick={handleConfirmGrant}
                className="px-5 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold transition-colors shadow-sm cursor-pointer"
              >
                موافق (منح القرار)
              </MotionButton>
            </div>
        </MotionModal>
      )}
      </AnimatePresence>
    </div>
  );
};
