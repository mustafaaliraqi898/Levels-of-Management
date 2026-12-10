import React, { useState } from 'react';
import {
  Student,
  Subject,
  GradeRecord,
  MinisterialEligibilitySettings,
  MinisterialAssistanceGrant,
  RoundingRule,
} from '../../types';
import {
  evaluateStudentMinisterialEligibility,
  MINISTERIAL_PASS_SCORE,
} from '../../services/ministerialEligibility';
import {
  formatDisplayNumber,
  formatNumeralString,
  getActiveNumeralStyle,
} from '../../utils/numberFormat';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface StudentEligibilityDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  subjects: Subject[];
  grades: Record<string, GradeRecord>;
  settings: MinisterialEligibilitySettings;
  grants: Record<string, MinisterialAssistanceGrant>;
  academicYearId: string;
  classId: string;
  roundingRule?: RoundingRule;
  onApplyAssistance: (params: {
    academicYearId: string;
    classId: string;
    sectionId: string;
    studentId: string;
    subjectId: string;
    assistanceId: string;
  }) => { success: boolean; error?: string };
  onRevokeAssistance: (grantId: string) => { success: boolean; error?: string };
}

export const StudentEligibilityDetailModal: React.FC<StudentEligibilityDetailModalProps> = ({
  isOpen,
  onClose,
  student,
  subjects,
  grades,
  settings,
  grants,
  academicYearId,
  classId,
  roundingRule = 'standard',
  onApplyAssistance,
  onRevokeAssistance,
}) => {
  const [actionError, setActionError] = useState<string | null>(null);
  const numeralStyle = getActiveNumeralStyle();

  if (!isOpen) return null;

  const evaluation = evaluateStudentMinisterialEligibility({
    student,
    subjects,
    grades,
    settings,
    grants,
    academicYearId,
    classId,
    roundingRule,
  });

  const handleApply = (subjectId: string, assistanceId: string) => {
    setActionError(null);
    const res = onApplyAssistance({
      academicYearId,
      classId,
      sectionId: student.sectionId || '',
      studentId: student.id,
      subjectId,
      assistanceId,
    });
    if (!res.success && res.error) {
      setActionError(res.error);
    }
  };

  const handleRevoke = (grantId: string) => {
    setActionError(null);
    const res = onRevokeAssistance(grantId);
    if (!res.success && res.error) {
      setActionError(res.error);
    }
  };

  return (
    <MotionModal
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[#111C2A]/70 dark:bg-black/80 backdrop-blur-xs p-4 select-none"
      panelClassName="relative w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] shadow-2xl overflow-hidden"
      onBackdropClick={onClose}
    >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] px-5 py-4 shrink-0">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black font-black text-sm shadow-sm">
              {formatDisplayNumber(student.seatNumber, numeralStyle)}
            </span>
            <div>
              <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                تفاصيل درجات وأهلية الطالب: {student.name}
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                {student.registrationNumber
                  ? `رقم القيد: ${formatNumeralString(student.registrationNumber, numeralStyle)}`
                  : `الرقم الامتحاني: #${formatDisplayNumber(student.seatNumber, numeralStyle)}`}
                {' · '}
                {formatNumeralString('درجة النجاح المعتمدة: 50', numeralStyle)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#080808] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-5 flex-1 min-h-0 overflow-y-auto">
          {actionError && (
            <div className="rounded-xl bg-[#E35D6A]/10 border border-[#E35D6A]/30 p-3 text-xs font-bold text-[#C83D4B] dark:text-[#E35D6A]">
              {actionError}
            </div>
          )}

          {/* Status Banner */}
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 dark:bg-[#080808] ${
              evaluation.statusCategory === 'eligible_clean'
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#059669] dark:border-[#00D878]/40 dark:text-[#00D878]'
                : evaluation.statusCategory === 'eligible_with_makeup'
                ? 'bg-[#FEF6E0] border-[#FCD34D]/40 text-[#B45309] dark:border-[#D69B42]/40 dark:text-[#D69B42]'
                : 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#C83D4B] dark:border-[#E35D6A]/40 dark:text-[#E35D6A]'
            }`}
          >
            <div className="flex items-center gap-3">
              {evaluation.statusCategory === 'eligible_clean' ? (
                <CheckCircle2 className="w-6 h-6 shrink-0" />
              ) : evaluation.statusCategory === 'eligible_with_makeup' ? (
                <AlertTriangle className="w-6 h-6 shrink-0" />
              ) : (
                <XCircle className="w-6 h-6 shrink-0" />
              )}
              <div>
                <h4 className="text-sm font-black">
                  الحالة النهائية: {evaluation.statusLabel}
                </h4>
                <p className="text-xs font-semibold mt-0.5 opacity-90">
                  {evaluation.eligibilityReason}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="px-3 py-1.5 rounded-xl text-xs font-bold font-mono bg-white/80 dark:bg-[#0D0D0D] border border-current/20">
                الإكمال الأصلي: {formatDisplayNumber(evaluation.makeupCountOriginal, numeralStyle)}
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-bold font-mono bg-white/80 dark:bg-[#0D0D0D] border border-current/20">
                الإكمال المعدل: {formatDisplayNumber(evaluation.makeupCountAdjusted, numeralStyle)}
              </span>
            </div>
          </div>

          {/* Active Assistance Pools */}
          {evaluation.assistanceBalances.length > 0 ? (
            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  رصيد درجات المساعدة المتاحة للطالب (تطبيق يدوي صريح لكل مادة)
                </h4>
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                  المجموع المطبق: +{formatDisplayNumber(evaluation.totalAssistanceApplied, numeralStyle)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {evaluation.assistanceBalances.map((bal) => (
                  <div
                    key={bal.config.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424]"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                        {bal.config.name}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                        {bal.config.applyToGradeEntry
                          ? 'ينعكس في إدخال الدرجات عند التطبيق'
                          : 'لأغراض الأهلية فقط'}
                      </p>
                    </div>
                    <div className="text-left font-mono text-xs">
                      <span className="font-black text-[#3156C9] dark:text-[#00D878]">
                        المتبقي {formatDisplayNumber(bal.remainingMarks, numeralStyle)}
                      </span>
                      <span className="text-[#64748B] dark:text-[#A3A3A3] mx-1">/</span>
                      <span className="text-[#64748B] dark:text-[#A3A3A3]">{formatDisplayNumber(bal.totalMarks, numeralStyle)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCE3ED] dark:border-[#242424] p-3 text-xs text-center text-[#64748B] dark:text-[#A3A3A3]">
              لا توجد درجات مساعدة مفعلة حالياً في إعدادات شروط الدخول لهذا الصف.
            </div>
          )}

          {/* Subjects Table */}
          <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-black border-b border-[#DCE3ED] dark:border-[#242424]">
                  <th className="p-3 text-center w-12">ت</th>
                  <th className="p-3">المادة الدراسية</th>
                  <th className="p-3 text-center">السعي الأصلي</th>
                  <th className="p-3 text-center">المساعدة المطبقة</th>
                  <th className="p-3 text-center">السعي المعدل</th>
                  <th className="p-3 text-center">الحالة</th>
                  <th className="p-3 text-center">إدارة المساعدة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] bg-white dark:bg-[#0D0D0D]">
                {evaluation.subjects.map((ev, idx) => {
                  const orig = ev.originalScore;
                  const asst = ev.appliedAssistanceMarks;
                  const adj = ev.adjustedScore;
                  const appliedIds = new Set(ev.appliedGrants.map((g) => g.assistanceId));
                  const remainingDeficit =
                    adj !== null && adj < MINISTERIAL_PASS_SCORE
                      ? MINISTERIAL_PASS_SCORE - adj
                      : 0;

                  const availableChoices = evaluation.assistanceBalances.filter(
                    (b) => b.remainingMarks > 0 && !appliedIds.has(b.config.id)
                  );

                  return (
                    <tr
                      key={ev.subject.id}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515] transition-colors"
                    >
                      <td className="p-3 text-center font-mono font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                        {formatDisplayNumber(idx + 1, numeralStyle)}
                      </td>
                      <td className="p-3 font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                        {ev.subject.name}
                      </td>
                      <td className="p-3 text-center font-mono font-bold">
                        {orig !== null ? (
                          <span
                            className={
                              orig < MINISTERIAL_PASS_SCORE
                                ? 'text-[#C83D4B] dark:text-[#E35D6A]'
                                : 'text-[#1E293B] dark:text-[#FFFFFF]'
                            }
                          >
                            {formatDisplayNumber(orig, numeralStyle)}
                          </span>
                        ) : (
                          <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                        )}
                      </td>
                      <td className="p-3 text-center font-mono font-bold text-[#3156C9] dark:text-[#00D878]">
                        {asst > 0 ? `+${formatDisplayNumber(asst, numeralStyle)}` : <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>}
                      </td>
                      <td className="p-3 text-center font-mono font-bold">
                        {adj !== null ? (
                          <span
                            className={
                              adj < MINISTERIAL_PASS_SCORE
                                ? 'text-[#C83D4B] dark:text-[#E35D6A]'
                                : asst > 0
                                ? 'text-[#059669] dark:text-[#00D878]'
                                : 'text-[#1E293B] dark:text-[#FFFFFF]'
                            }
                          >
                            {formatDisplayNumber(adj, numeralStyle)}
                          </span>
                        ) : (
                          <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        {adj === null ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#64748B]/10 text-[#64748B] dark:bg-[#080808] dark:text-[#A3A3A3]">
                            غير مكتمل
                          </span>
                        ) : ev.isFailingAdjusted ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#E35D6A]/15 text-[#C83D4B] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A] border border-[#E35D6A]/30">
                            مادة إكمال
                          </span>
                        ) : asst > 0 ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#10B981]/15 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
                            ناجح بالمساعدة
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#10B981]/15 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
                            ناجح
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {/* Revoke applied grants */}
                          {ev.appliedGrants.map((g) => (
                            <button
                              key={g.grantId}
                              type="button"
                              onClick={() => handleRevoke(g.grantId)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#E35D6A] border border-[#E35D6A]/30 text-[11px] font-bold transition-colors cursor-pointer"
                              title={`إلغاء "${g.assistanceName}" (+${formatDisplayNumber(g.marksApplied, numeralStyle)})`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>إلغاء (+{formatDisplayNumber(g.marksApplied, numeralStyle)})</span>
                            </button>
                          ))}

                          {/* Explicit apply buttons when subject is still failing and active pool remains */}
                          {ev.isFailingOriginal && remainingDeficit > 0 && availableChoices.length > 0 && (
                            availableChoices.map((bal) => {
                              const willApply = Math.min(remainingDeficit, bal.remainingMarks);
                              return (
                                <button
                                  key={bal.config.id}
                                  type="button"
                                  onClick={() => handleApply(ev.subject.id, bal.config.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3156C9] hover:bg-[#274DBB] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-[11px] font-bold transition-colors cursor-pointer"
                                  title={`تطبيق ${bal.config.name} (+${formatDisplayNumber(willApply, numeralStyle)} درجات)`}
                                >
                                  <Sparkles className="w-3 h-3" />
                                  <span>تطبيق {bal.config.name} (+{formatDisplayNumber(willApply, numeralStyle)})</span>
                                </button>
                              );
                            })
                          )}

                          {!ev.isFailingOriginal && ev.appliedGrants.length === 0 && (
                            <span className="text-[11px] text-[#94A3B8] dark:text-[#A3A3A3]">—</span>
                          )}
                          {ev.isFailingOriginal &&
                            ev.appliedGrants.length === 0 &&
                            remainingDeficit > 0 &&
                            availableChoices.length === 0 && (
                              <span className="text-[11px] text-[#94A3B8] dark:text-[#A3A3A3]">لا يوجد رصيد متاح</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] px-5 py-3.5 shrink-0">
          <MotionButton
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[#3156C9] text-xs font-bold text-white shadow-sm hover:bg-[#274DBB] dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black transition-colors cursor-pointer"
          >
            إغلاق
          </MotionButton>
        </div>
    </MotionModal>
  );
};
