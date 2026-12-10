import React, { useEffect } from 'react';
import {
  ActivityActionType,
  SystemActivityLog,
} from '../../types';
import { ACTIVITY_ACTION_LABELS } from '../../services/activityLogger';
import {
  X,
  PlusCircle,
  Edit3,
  Trash2,
  User,
  Clock,
  FolderKanban,
  FileText,
  Lock,
  Hash,
  ArrowLeft,
  Tag,
  Layers,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface ActivityLogDetailModalProps {
  log: SystemActivityLog | null;
  onClose: () => void;
}

const ACTION_BADGE_STYLES: Record<
  ActivityActionType,
  {
    bg: string;
    border: string;
    text: string;
    iconBg: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  create: {
    bg: 'bg-emerald-50 dark:bg-[#00D878]/10',
    border: 'border-emerald-200 dark:border-[#00D878]/30',
    text: 'text-emerald-700 dark:text-[#00D878]',
    iconBg: 'bg-emerald-500/15 dark:bg-[#080808] dark:border dark:border-[#242424] text-emerald-600 dark:text-[#00D878]',
    Icon: PlusCircle,
  },
  update: {
    bg: 'bg-amber-50 dark:bg-[#D69B42]/10',
    border: 'border-amber-200 dark:border-[#D69B42]/30',
    text: 'text-amber-700 dark:text-[#D69B42]',
    iconBg: 'bg-amber-500/15 dark:bg-[#080808] dark:border dark:border-[#242424] text-amber-600 dark:text-[#D69B42]',
    Icon: Edit3,
  },
  delete: {
    bg: 'bg-rose-50 dark:bg-[#E35D6A]/10',
    border: 'border-rose-200 dark:border-[#E35D6A]/30',
    text: 'text-rose-700 dark:text-[#E35D6A]',
    iconBg: 'bg-rose-500/15 dark:bg-[#080808] dark:border dark:border-[#242424] text-rose-600 dark:text-[#E35D6A]',
    Icon: Trash2,
  },
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'مدير النظام',
  user: 'مستخدم',
  system: 'النظام',
};

const ENTITY_TYPE_LABELS: Record<string, string> = {
  student: 'سجل طالب',
  student_batch: 'دفعة طلاب',
  grade: 'سجل درجة',
  school_class: 'صف دراسي',
  class_structure_copy: 'نسخ هيكلية الصفوف',
  section: 'شعبة دراسية',
  subject: 'مادة دراسية',
  subject_order: 'ترتيب المواد الدراسية',
  academic_year: 'عام دراسي',
  decision_settings: 'إعدادات درجات القرار',
  decision_grant: 'منحة درجة قرار',
  ministerial_eligibility_settings: 'إعدادات الأهلية الوزارية',
  ministerial_assistance: 'مساعدة الأهلية الوزارية',
  exemption_settings: 'إعدادات الإعفاء',
  promotion_batch: 'دفعة ترحيل طلاب',
  certificate_template: 'قالب الشهادة التكريمية',
  student_card_template: 'قالب بطاقة درجات الطالب',
  admin_card_template: 'قالب بطاقة درجات الإدارة',
  teacher_grade_record_template: 'قالب سجل درجات المدرسين',
  user: 'حساب مستخدم',
  system_settings: 'إعدادات النظام',
  smtp_config: 'إعدادات البريد (SMTP)',
  access_code: 'رمز الدخول الأمني',
  json_import: 'استيراد نسخة احتياطية JSON',
  sqlite_restore: 'استعادة قاعدة بيانات SQLite',
};

const KNOWN_METADATA_LABELS: Record<string, string> = {
  studentName: 'اسم الطالب',
  subjectName: 'المادة الدراسية',
  gradeFieldLabel: 'حقل الدرجة',
  className: 'الصف الدراسي',
  sectionName: 'الشعبة',
  academicYearName: 'العام الدراسي',
  count: 'عدد السجلات المتأثرة',
  batchCount: 'عدد السجلات المتأثرة',
};

export function formatExactArabicDateTime(isoString: string): {
  dateText: string;
  compactDateText: string;
  timeText: string;
  fullText: string;
} {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return {
      dateText: isoString,
      compactDateText: isoString,
      timeText: '',
      fullText: isoString,
    };
  }
  const dateText = date.toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  const compactDateText = date.toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeText = date.toLocaleTimeString('ar-IQ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return {
    dateText,
    compactDateText,
    timeText,
    fullText: `${dateText} — ${timeText}`,
  };
}

export const ActivityLogDetailModal: React.FC<ActivityLogDetailModalProps> = ({
  log,
  onClose,
}) => {
  useEffect(() => {
    if (!log) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [log, onClose]);

  let modalNode: React.ReactNode = null;
  if (log) {
    const style = ACTION_BADGE_STYLES[log.actionType] || ACTION_BADGE_STYLES.update;
    const ActionIcon = style.Icon;
    const { dateText, timeText } = formatExactArabicDateTime(log.timestamp);

    // Collect all stored metadata fields without losing any key stored in the DB
    const metadataItems: Array<{ label: string; value: string | number }> = [];
    const addedKeys = new Set<string>();

    if (log.metadata) {
      const orderedKeys = [
        'studentName',
        'subjectName',
        'gradeFieldLabel',
        'className',
        'sectionName',
        'academicYearName',
        'count',
        'batchCount',
      ];
      for (const key of orderedKeys) {
        const val = (log.metadata as Record<string, unknown>)[key];
        if (val !== undefined && val !== null && val !== '') {
          if ((key === 'batchCount' && addedKeys.has('count')) || (key === 'count' && addedKeys.has('batchCount'))) {
            continue;
          }
          addedKeys.add(key);
          metadataItems.push({
            label: KNOWN_METADATA_LABELS[key] || key,
            value: typeof val === 'object' ? JSON.stringify(val) : (val as string | number),
          });
        }
      }
      for (const [key, val] of Object.entries(log.metadata)) {
        if (addedKeys.has(key)) continue;
        if (val !== undefined && val !== null && val !== '') {
          metadataItems.push({
            label: KNOWN_METADATA_LABELS[key] || key,
            value: typeof val === 'object' ? JSON.stringify(val) : String(val),
          });
        }
      }
    }

    modalNode = (
      <MotionModal
        key={log.id}
        backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs p-3 sm:p-5"
        panelClassName="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-2xl overflow-hidden"
        onBackdropClick={onClose}
        ariaLabelledBy="activity-detail-title"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515]">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${style.iconBg}`}
            >
              <ActionIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-bold ${style.bg} ${style.border} ${style.text}`}
                >
                  {ACTIVITY_ACTION_LABELS[log.actionType]}
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] px-2.5 py-0.5 text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                  <FolderKanban className="w-3 h-3 text-[#3156C9] dark:text-[#00D878]" />
                  {log.sectionLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#242424] bg-slate-100 dark:bg-[#080808] px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-[#A3A3A3]">
                  <Lock className="w-3 h-3" />
                  للقراءة فقط
                </span>
              </div>
              <h2
                id="activity-detail-title"
                className="text-base sm:text-lg font-black text-[#1E293B] dark:text-[#FFFFFF] break-words"
              >
                {log.entityName}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer shrink-0"
            aria-label="إغلاق النافذة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Core Meta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#3156C9]/10 dark:bg-[#0D0D0D] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                  المستخدم المنفذ
                </div>
                <div className="text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF] flex flex-wrap items-center gap-2">
                  <span>{log.actorUsername}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-[#151515] dark:border dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3]">
                    {ROLE_LABELS[log.actorRole || 'system'] || log.actorRole}
                  </span>
                </div>
                {log.actorId && (
                  <div className="text-[10px] font-mono text-[#64748B] dark:text-[#A3A3A3] mt-0.5 truncate">
                    معرف المستخدم: {log.actorId}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#3156C9]/10 dark:bg-[#0D0D0D] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                  تاريخ ووقت العملية
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                  {dateText}
                </div>
                {timeText && (
                  <div className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                    الساعة {timeText}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-200/70 dark:bg-[#0D0D0D] dark:border dark:border-[#242424] text-slate-600 dark:text-[#A3A3A3] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                  نوع المصدر المتأثر
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                  {ENTITY_TYPE_LABELS[log.entityType] || log.entityType}
                </div>
                <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] truncate">
                  {log.entityName}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-200/70 dark:bg-[#0D0D0D] dark:border dark:border-[#242424] text-slate-600 dark:text-[#A3A3A3] flex items-center justify-center shrink-0">
                <Hash className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                  الرقم المرجعي للعملية
                </div>
                <div className="text-xs font-mono font-bold text-[#334155] dark:text-[#FFFFFF] break-all">
                  {log.id}
                </div>
                {log.entityId && (
                  <div className="text-[11px] font-mono text-[#64748B] dark:text-[#A3A3A3] mt-0.5 break-all">
                    معرّف المصدر: {log.entityId}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full Description */}
          <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
              <FileText className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
              <span>الوصف الكامل للعملية</span>
            </div>
            <p className="text-sm font-medium text-[#1E293B] dark:text-[#FFFFFF] leading-relaxed whitespace-pre-wrap break-words">
              {log.description}
            </p>
          </div>

          {/* Preserved Context Metadata */}
          {metadataItems.length > 0 && (
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-2">
                <Tag className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                <span>المعلومات الإضافية المحفوظة</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {metadataItems.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] px-3 py-2.5"
                  >
                    <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                      {item.label}
                    </div>
                    <div className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] mt-0.5 break-words">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Before / After Comparison Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">
                مقارنة القيم (قبل وبعد التغيير)
              </span>
              {log.changes && log.changes.length > 0 && (
                <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                  {log.changes.length} حقل متأثر
                </span>
              )}
            </div>

            {log.changes && log.changes.length > 0 ? (
              <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold text-[#475569] dark:text-[#FFFFFF]">
                        <th className="py-2.5 px-3.5">الحقل</th>
                        <th className="py-2.5 px-3.5">القيمة السابقة</th>
                        <th className="py-2.5 px-3.5">القيمة الجديدة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] text-xs">
                      {log.changes.map((ch, idx) => (
                        <tr
                          key={`${ch.field}-${idx}`}
                          className="bg-white dark:bg-[#0D0D0D] hover:bg-slate-50/70 dark:hover:bg-[#151515]"
                        >
                          <td className="py-2.5 px-3.5 font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                            {ch.label}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span className="inline-flex items-center rounded-lg bg-rose-50 dark:bg-[#E35D6A]/10 border border-rose-200/70 dark:border-[#E35D6A]/30 px-2 py-0.5 text-rose-700 dark:text-[#E35D6A] font-medium tabular-nums break-all">
                              {ch.oldValue === null || ch.oldValue === undefined || ch.oldValue === ''
                                ? '—'
                                : String(ch.oldValue)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-[#00D878]/10 border border-emerald-200/70 dark:border-[#00D878]/30 px-2 py-0.5 text-emerald-700 dark:text-[#00D878] font-bold tabular-nums break-all">
                              <ArrowLeft className="w-3 h-3 shrink-0 opacity-70" />
                              {ch.newValue === null || ch.newValue === undefined || ch.newValue === ''
                                ? '—'
                                : String(ch.newValue)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-4 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
                لا توجد فروقات حقول فردية إضافية مسجلة لهذه العملية.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00D878]" />
            هذا السجل محفوظ بشكل دائم ومؤمّن ولا يمكن تعديله أو حذفه.
          </span>
          <MotionButton
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold transition-colors cursor-pointer"
          >
            إغلاق
          </MotionButton>
        </div>
      </MotionModal>
    );
  }

  return <AnimatePresence>{modalNode}</AnimatePresence>;
};
