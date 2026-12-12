import React, { useState } from 'react';
import {
  Download,
  RefreshCw,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  FileCheck2,
  X,
} from 'lucide-react';
import { UpdaterState } from '../../types';
import { MotionButton, MotionModal } from '../../motion/primitives';
import {
  formatBytesArabic,
  formatDateArabic,
  getUpdatePolicyBadgeStyle,
  getUpdateStatusBadgeStyle,
} from '../../utils/updateFormatting';

interface UpdateNotificationModalProps {
  state: UpdaterState;
  isOpen: boolean;
  isInsideGradeEntry?: boolean;
  onDownload: () => Promise<void>;
  onDefer: () => Promise<void>;
  onInstall: (forceBypassUnsavedCheck?: boolean) => Promise<{
    success: boolean;
    requiresSaveConfirmation?: boolean;
    error?: string;
  }>;
  onCloseModalOnly: () => void;
}

export const UpdateNotificationModal: React.FC<UpdateNotificationModalProps> = ({
  state,
  isOpen,
  isInsideGradeEntry = false,
  onDownload,
  onDefer,
  onInstall,
  onCloseModalOnly,
}) => {
  const [actionBusy, setActionBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [needsSaveConfirm, setNeedsSaveConfirm] = useState(false);

  if (!isOpen || !state.updateAvailable) return null;

  const isDownloading = state.status === 'downloading';
  const isReadyToInstall = state.status === 'ready_to_install';
  const hasIntegrityError = state.status === 'integrity_error';
  const hasDownloadError = state.status === 'download_error';

  const handleStartDownload = async () => {
    setLocalError(null);
    setActionBusy(true);
    try {
      await onDownload();
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeferClick = async () => {
    setLocalError(null);
    setNeedsSaveConfirm(false);
    await onDefer();
    onCloseModalOnly();
  };

  const handleInstallClick = async (forceBypass = false) => {
    setLocalError(null);
    setActionBusy(true);
    try {
      const res = await onInstall(forceBypass);
      if (!res.success) {
        if (res.requiresSaveConfirmation) {
          setNeedsSaveConfirm(true);
        }
        setLocalError(res.error || 'تعذر بدء تثبيت التحديث.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <MotionModal
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 dark:bg-black/85 backdrop-blur-xs"
      panelClassName="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-2xl text-[#1E293B] dark:text-[#FFFFFF] text-right"
      onBackdropClick={() => {
        if (!isDownloading) {
          onCloseModalOnly();
        }
      }}
    >
      <div dir="rtl" className="flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
          <div className="flex items-center gap-3">
            <div
              className={`p-3 rounded-xl border shrink-0 ${
                state.policy === 'critical'
                  ? 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#C83D4B] dark:text-rose-400'
                  : state.policy === 'security'
                  ? 'bg-[#D69B42]/10 border-[#D69B42]/30 text-[#B45309] dark:text-amber-400'
                  : 'bg-[#3156C9]/10 dark:bg-[#080808] border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878]'
              }`}
            >
              {state.policy === 'critical' || state.policy === 'security' ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <Sparkles className="w-6 h-6" />
              )}
            </div>
            <div>
              <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                يتوفر تحديث جديد للبرنامج
              </h3>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getUpdateStatusBadgeStyle(
                    state.status
                  )}`}
                >
                  {state.statusLabelAr}
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getUpdatePolicyBadgeStyle(
                    state.policy
                  )}`}
                >
                  {state.policyLabelAr}
                </span>
              </div>
            </div>
          </div>

          {!isDownloading && (
            <button
              type="button"
              onClick={onCloseModalOnly}
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer"
              aria-label="إغلاق النافذة"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Version & Release Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-[11px] text-[#64748B] dark:text-[#A3A3A3]">الإصدار الحالي</span>
            <span dir="ltr" className="font-mono font-bold text-xs text-[#1E293B] dark:text-[#FFFFFF]">
              v{state.currentVersion}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#3156C9]/6 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#00D878]/35">
            <span className="block text-[11px] text-[#3156C9] dark:text-[#00D878] font-bold">الإصدار الجديد</span>
            <span dir="ltr" className="font-mono font-black text-xs text-[#3156C9] dark:text-[#00D878]">
              v{state.latestVersion}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-[11px] text-[#64748B] dark:text-[#A3A3A3]">تاريخ الإصدار</span>
            <span className="font-bold text-[11px] text-[#1E293B] dark:text-[#FFFFFF]">
              {formatDateArabic(state.releaseDate)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-[11px] text-[#64748B] dark:text-[#A3A3A3]">الحجم التقريبي</span>
            <span className="font-bold text-xs text-[#1E293B] dark:text-[#FFFFFF]">
              {formatBytesArabic(state.releaseSizeBytes)}
            </span>
          </div>
        </div>

        {/* Security / Critical Notice */}
        {state.mandatory && (
          <div
            className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
              state.policy === 'critical' || state.graceExpired
                ? 'bg-[#E35D6A]/10 border-[#E35D6A]/35 text-[#9F1239] dark:text-[#FDA4AF]'
                : 'bg-[#D69B42]/10 border-[#D69B42]/35 text-[#92400E] dark:text-[#FCD34D]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              {state.policy === 'critical' ? (
                <p className="font-bold">
                  تحديث حرج لسلامة بيانات الدرجات والنظام. يُنصح بتثبيته فور حفظ أعمالك الحالية.
                </p>
              ) : state.graceExpired ? (
                <p className="font-bold">
                  انتهت مهلة السماح ({state.graceDays} أيام) لهذا التحديث الأمني. يرجى حفظ عملك ثم تحميل وتثبيت التحديث.
                </p>
              ) : (
                <p className="font-bold">
                  تحديث أمني إلزامي — المتبقي من مهلة التثبيت: {state.remainingGraceDays} يوم (حتى{' '}
                  {formatDateArabic(state.graceDeadline)}).
                </p>
              )}
            </div>
          </div>
        )}

        {/* Active Grade Entry Protection Notice */}
        {isInsideGradeEntry && (
          <div className="p-3 rounded-xl bg-[#3156C9]/8 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-xs text-[#1E3A8A] dark:text-[#A3A3A3] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#3156C9] dark:text-[#00D878]" />
            <span>
              أنت حالياً في شاشة إدخال الدرجات — لن يتم إغلاق البرنامج قسراً، ويمكنك حفظ الدرجات قبل إعادة التشغيل.
            </span>
          </div>
        )}

        {/* Release Notes */}
        <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
          <p className="text-xs font-black text-[#475569] dark:text-[#A3A3A3] mb-1.5">ملاحظات الإصدار:</p>
          <div className="text-xs text-[#1E293B] dark:text-[#FFFFFF] whitespace-pre-line leading-6 max-h-40 overflow-y-auto">
            {state.releaseNotes || 'تحسينات في الأداء واستقرار النظام وحماية قاعدة البيانات.'}
          </div>
        </div>

        {/* Download Progress */}
        {isDownloading && (
          <div className="p-3.5 rounded-xl bg-[#3156C9]/8 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-[#3156C9] dark:text-[#00D878]">جارٍ تحميل التحديث...</span>
              <span dir="ltr" className="font-mono text-[#1E293B] dark:text-[#FFFFFF]">
                {Math.round(state.downloadProgress)}% ({formatBytesArabic(state.bytesTransferred)} /{' '}
                {formatBytesArabic(state.bytesTotal || state.releaseSizeBytes)})
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#DCE3ED] dark:bg-[#151515] overflow-hidden">
              <div
                className="h-full bg-[#3156C9] dark:bg-[#00D878] transition-all duration-200 rounded-full"
                style={{ width: `${Math.min(100, Math.max(2, state.downloadProgress))}%` }}
              />
            </div>
          </div>
        )}

        {/* Ready to Install Confirmation */}
        {isReadyToInstall && state.sha512Verified && (
          <div className="p-3 rounded-xl bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 shrink-0" />
            <span>تم تحميل الملف والتحقق من بصمته التشفيرية SHA-512. سيتم أخذ نسخة احتياطية آمنة لقاعدة البيانات قبل التثبيت.</span>
          </div>
        )}

        {/* Error Messages */}
        {(localError || hasDownloadError || hasIntegrityError || state.errorMessage) && (
          <div className="p-3 rounded-xl bg-[#E35D6A]/10 border border-[#E35D6A]/35 text-[#C83D4B] dark:text-rose-400 text-xs font-bold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{localError || state.errorMessage}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
          <MotionButton
            type="button"
            onClick={handleDeferClick}
            className="px-4 py-2.5 rounded-xl bg-[#EDF1F7] dark:bg-[#080808] dark:border dark:border-[#242424] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer"
          >
            {isDownloading
              ? 'إلغاء وتأجيل (لاحقاً)'
              : state.mandatory && state.graceExpired
              ? 'تأجيل لحفظ العمل'
              : 'لاحقاً'}
          </MotionButton>

          {!isReadyToInstall ? (
            <MotionButton
              type="button"
              disabled={isDownloading || actionBusy}
              onClick={handleStartDownload}
              className="px-5 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-55"
            >
              {isDownloading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>جارٍ التحميل...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>تحميل التحديث</span>
                </>
              )}
            </MotionButton>
          ) : needsSaveConfirm ? (
            <MotionButton
              type="button"
              disabled={actionBusy}
              onClick={() => void handleInstallClick(true)}
              className="px-5 py-2.5 rounded-xl bg-[#D69B42] hover:bg-[#B45309] text-white text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-55"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>تأكيد حفظ الدرجات وإعادة التشغيل</span>
            </MotionButton>
          ) : (
            <MotionButton
              type="button"
              disabled={actionBusy}
              onClick={() => void handleInstallClick(false)}
              className="px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-55"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>إعادة التشغيل والتحديث</span>
            </MotionButton>
          )}
        </div>
      </div>
    </MotionModal>
  );
};
