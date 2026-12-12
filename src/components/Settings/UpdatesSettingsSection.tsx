import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  Download,
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  Database,
  History,
  FileCheck2,
  RotateCcw,
  HardDrive,
  Clock,
  FlaskConical,
  ExternalLink,
} from 'lucide-react';
import { UpdaterHistoryPayload, UpdaterState, UpdateChannel } from '../../types';
import { MotionButton } from '../../motion/primitives';
import {
  formatBytesArabic,
  formatDateArabic,
  getHistoryStatusArabic,
  getUpdatePolicyBadgeStyle,
  getUpdateStatusBadgeStyle,
} from '../../utils/updateFormatting';

interface UpdatesSettingsSectionProps {
  externalState?: UpdaterState | null;
  onStateUpdated?: (state: UpdaterState) => void;
}

export const UpdatesSettingsSection: React.FC<UpdatesSettingsSectionProps> = ({
  externalState,
  onStateUpdated,
}) => {
  const isElectron = Boolean(window.electronAPI?.isElectron && window.electronAPI?.updater);
  const [state, setState] = useState<UpdaterState | null>(externalState || null);
  const [historyData, setHistoryData] = useState<UpdaterHistoryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [betaUrlInput, setBetaUrlInput] = useState(externalState?.betaFeedUrl || '');
  const [needsSaveConfirm, setNeedsSaveConfirm] = useState(false);

  useEffect(() => {
    if (externalState) {
      setState(externalState);
      if (externalState.betaFeedUrl && !betaUrlInput) {
        setBetaUrlInput(externalState.betaFeedUrl);
      }
    }
  }, [externalState]);

  const loadAll = async () => {
    if (!isElectron || !window.electronAPI?.updater) return;
    try {
      const [s, h] = await Promise.all([
        window.electronAPI.updater.getState(),
        window.electronAPI.updater.getHistory(),
      ]);
      if (s) {
        setState(s);
        setBetaUrlInput(s.betaFeedUrl || '');
        onStateUpdated?.(s);
      }
      setHistoryData(h);
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'تعذر تحميل معلومات التحديثات.' });
    }
  };

  useEffect(() => {
    void loadAll();
    if (!window.electronAPI?.updater?.onStatusChanged) return;
    return window.electronAPI.updater.onStatusChanged((nextState) => {
      setState(nextState);
      onStateUpdated?.(nextState);
    });
  }, []);

  const handleCheck = async () => {
    if (!window.electronAPI?.updater) return;
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await window.electronAPI.updater.checkForUpdates({ manual: true });
      if (res.state) {
        setState(res.state);
        onStateUpdated?.(res.state);
      }
      if (!res.success && res.error) {
        setActionMessage({ type: 'error', text: res.error });
      }
      await loadAll();
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!window.electronAPI?.updater) return;
    setActionMessage(null);
    setLoading(true);
    try {
      const res = await window.electronAPI.updater.downloadUpdate();
      if (res.state) {
        setState(res.state);
        onStateUpdated?.(res.state);
      }
      if (!res.success && !res.cancelled && res.error) {
        setActionMessage({ type: 'error', text: res.error });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDefer = async () => {
    if (!window.electronAPI?.updater) return;
    const res = await window.electronAPI.updater.deferUpdate();
    if (res.state) {
      setState(res.state);
      onStateUpdated?.(res.state);
    }
  };

  const handleInstall = async (forceBypass = false) => {
    if (!window.electronAPI?.updater) return;
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await window.electronAPI.updater.installUpdate({
        forceBypassUnsavedCheck: forceBypass,
      });
      if (!res.success) {
        if (res.requiresSaveConfirmation) setNeedsSaveConfirm(true);
        setActionMessage({ type: 'error', text: res.error || 'تعذر بدء التثبيت.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchChannel = async (channel: UpdateChannel) => {
    if (!window.electronAPI?.updater) return;
    setActionMessage(null);
    try {
      const updated = await window.electronAPI.updater.setChannel(
        channel,
        channel === 'beta' ? betaUrlInput : undefined
      );
      if (updated) {
        setState(updated);
        onStateUpdated?.(updated);
        setActionMessage({
          type: 'success',
          text:
            channel === 'beta'
              ? 'تم التحويل إلى قناة التجربة المعزولة (Beta). لا تتصل هذه القناة بمستودع التحديثات العام.'
              : 'تم التبديل إلى القناة المستقرة الرسمية (Stable).',
        });
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'تعذر تغيير قناة التحديث.' });
    }
  };

  const handleRollbackBackup = async (backupPath: string) => {
    if (!window.electronAPI?.updater) return;
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await window.electronAPI.updater.rollbackDatabaseBackup(backupPath);
      if (res.success) {
        setActionMessage({
          type: 'success',
          text: res.message || 'تمت استعادة قاعدة البيانات بنجاح. يُنصح بإعادة تحميل البيانات.',
        });
        await loadAll();
      } else {
        setActionMessage({ type: 'error', text: res.error || 'فشل استرداد النسخة الاحتياطية.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClearRecovery = async () => {
    if (!window.electronAPI?.updater) return;
    await window.electronAPI.updater.clearRecoveryBanner();
    await loadAll();
  };

  if (!isElectron) {
    return (
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm app-card-surface">
        <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF] mb-2">تحديثات البرنامج</h3>
        <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] leading-6">
          نظام التحديثات الآمن عبر GitHub Releases متاح داخل نسخة سطح المكتب المثبتة (Electron Windows) لضمان التحقق التشفيري SHA-512 وحماية قاعدة بيانات SQLite.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Recovery Notification Banner if a previous update failed and auto-recovered */}
      {state?.recoveryStatus?.needed && (
        <div className="bg-[#D69B42]/10 dark:bg-[#0D0D0D] border border-[#D69B42]/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-[#B45309] dark:text-[#D69B42] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-black text-sm text-[#92400E] dark:text-[#FCD34D]">
                  {state.recoveryStatus.recovered
                    ? 'تم اكتشاف تعثر في التحديث السابق واسترداد قاعدة البيانات تلقائياً'
                    : 'تنبيه سلامة بعد التحديث'}
                </h4>
                <p className="text-xs text-[#78350F] dark:text-[#FDE68A] mt-1">
                  {state.recoveryStatus.reason}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleClearRecovery()}
              className="px-3 py-1.5 rounded-lg bg-white/80 hover:bg-white border border-[#DCE3ED] text-[#1E293B] dark:bg-[#080808] dark:hover:bg-[#151515] dark:border-[#242424] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer"
            >
              إخفاء التنبيه
            </button>
          </div>
          {state.recoveryStatus.manualRollbackSteps?.length > 0 && (
            <ul className="list-disc pr-5 text-xs text-[#78350F] dark:text-[#FDE68A] space-y-1">
              {state.recoveryStatus.manualRollbackSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {actionMessage && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            actionMessage.type === 'success'
              ? 'bg-[#10B981]/12 dark:bg-[#00D878]/10 border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878]'
              : 'bg-[#E35D6A]/10 border-[#E35D6A]/35 text-[#C83D4B] dark:text-[#E35D6A]'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* Main Current Status & Check Card */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm app-card-surface space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#242424]">
              <RefreshCw className={`w-6 h-6 ${state?.status === 'checking' ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-black text-base text-[#1E293B] dark:text-[#FFFFFF]">
                  حالة تحديثات البرنامج
                </h3>
                {state && (
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getUpdateStatusBadgeStyle(
                      state.status
                    )}`}
                  >
                    {state.statusLabelAr}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
                التحميل اليدوي فقط بموافقتك — لا يتم تحميل أو تثبيت أي تحديث دون إذن المدير
              </p>
            </div>
          </div>

          <MotionButton
            type="button"
            disabled={loading || state?.status === 'checking' || state?.status === 'downloading'}
            onClick={() => void handleCheck()}
            className="px-4 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-55"
          >
            <RefreshCw className={`w-4 h-4 ${state?.status === 'checking' || loading ? 'animate-spin' : ''}`} />
            <span>التحقق من التحديثات</span>
          </MotionButton>
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-xs text-[#64748B] dark:text-[#A3A3A3] mb-1">الإصدار الحالي</span>
            <span dir="ltr" className="font-mono font-black text-sm text-[#1E293B] dark:text-[#FFFFFF]">
              v{state?.currentVersion || '1.0.1'}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-xs text-[#64748B] dark:text-[#A3A3A3] mb-1">آخر فحص ناجح</span>
            <span className="font-bold text-xs text-[#1E293B] dark:text-[#FFFFFF]">
              {formatDateArabic(state?.lastCheckedAt)}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-xs text-[#64748B] dark:text-[#A3A3A3] mb-1">إصدار مخطط قاعدة البيانات</span>
            <span className="font-bold text-xs text-[#1E293B] dark:text-[#FFFFFF]">
              المخطط v{historyData?.schemaVersion ?? 0}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
            <span className="block text-xs text-[#64748B] dark:text-[#A3A3A3] mb-1">موقع قاعدة البيانات</span>
            <span className="font-bold text-xs text-[#059669] dark:text-[#00D878] flex items-center gap-1">
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              {historyData?.dbLocation?.safe !== false ? 'محمية في AppData المستقل' : 'يتطلب مراجعة'}
            </span>
          </div>
        </div>

        {state?.errorMessage && (
          <div className="p-3.5 rounded-xl bg-[#E35D6A]/10 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{state.errorMessage}</span>
          </div>
        )}

        {/* Available Release Card */}
        {state?.updateAvailable && (
          <div className="p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#3156C9]/30 dark:border-[#00D878]/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                  آخر إصدار متاح:{' '}
                  <span dir="ltr" className="font-mono text-[#3156C9] dark:text-[#00D878]">
                    v{state.latestVersion}
                  </span>
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getUpdatePolicyBadgeStyle(
                    state.policy
                  )}`}
                >
                  {state.policyLabelAr}
                </span>
                {state.isOfflineFallback && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-500/15 dark:bg-[#151515] text-slate-600 dark:text-[#A3A3A3]">
                    محفوظ محلياً بدون إنترنت
                  </span>
                )}
              </div>
              <div className="text-xs text-[#64748B] dark:text-[#A3A3A3] flex items-center gap-3">
                <span>التاريخ: {formatDateArabic(state.releaseDate)}</span>
                <span>الحجم: {formatBytesArabic(state.releaseSizeBytes)}</span>
              </div>
            </div>

            {state.mandatory && (
              <div className="p-3 rounded-xl bg-[#D69B42]/12 border border-[#D69B42]/30 text-xs font-bold text-[#92400E] dark:text-[#FCD34D] flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  {state.policy === 'critical'
                    ? 'تحديث حرج لحماية سلامة البيانات.'
                    : state.graceExpired
                    ? 'انتهت مهلة السماح الأمنية (7 أيام). يُوصى بالتحديث فور حفظ عملك.'
                    : `مهلة السماح المتبقية: ${state.remainingGraceDays} يوم (حتى ${formatDateArabic(state.graceDeadline)}).`}
                </span>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-xs whitespace-pre-line leading-6 text-[#334155] dark:text-[#A3A3A3]">
              {state.releaseNotes || 'لا توجد ملاحظات إضافية لهذا الإصدار.'}
            </div>

            {state.status === 'downloading' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#3156C9] dark:text-[#00D878]">جارٍ تحميل التحديث...</span>
                  <span dir="ltr" className="font-mono dark:text-[#FFFFFF]">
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

            {state.status === 'ready_to_install' && state.sha512Verified && (
              <div className="p-3 rounded-xl bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 shrink-0" />
                <span>اكتمل التحميل وتم التحقق من بصمة SHA-512 بنجاح — التحديث جاهز للتثبيت.</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {state.status === 'downloading' && (
                <MotionButton
                  type="button"
                  onClick={() => void handleDefer()}
                  className="px-4 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] border border-[#DCE3ED] text-[#1E293B] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:border-[#242424] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer"
                >
                  إلغاء التحميل (لاحقاً)
                </MotionButton>
              )}

              {state.status !== 'ready_to_install' ? (
                <MotionButton
                  type="button"
                  disabled={state.status === 'downloading' || loading}
                  onClick={() => void handleDownload()}
                  className="px-5 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-55"
                >
                  <Download className="w-4 h-4" />
                  <span>تحميل التحديث</span>
                </MotionButton>
              ) : needsSaveConfirm ? (
                <MotionButton
                  type="button"
                  disabled={loading}
                  onClick={() => void handleInstall(true)}
                  className="px-5 py-2.5 rounded-xl bg-[#D69B42] hover:bg-[#B45309] text-white dark:text-black text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-55"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تأكيد حفظ الدرجات وإعادة التشغيل والتحديث</span>
                </MotionButton>
              ) : (
                <MotionButton
                  type="button"
                  disabled={loading}
                  onClick={() => void handleInstall(false)}
                  className="px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-55"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>إعادة التشغيل والتحديث</span>
                </MotionButton>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Release Channel (Stable vs Isolated Beta for Owner Testing) */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm app-card-surface space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            <div>
              <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">قناة التحديثات ومصدر التنزيل</h4>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                القناة المستقرة مخصصة للمدارس وتجلب الإصدارات المنشورة فقط؛ القناة التجريبية معزولة للاختبار الداخلي فقط.
              </p>
            </div>
          </div>
          {state?.repositoryUrl && (
            <button
              type="button"
              onClick={() => void window.electronAPI?.shell.openExternal(`${state.repositoryUrl}/releases`)}
              className="px-3 py-1.5 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] text-xs font-bold text-[#3156C9] dark:text-[#FFFFFF] flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              <span>صفحة الإصدارات الرسمية</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void handleSwitchChannel('stable')}
            className={`p-4 rounded-xl border text-right transition-all cursor-pointer ${
              state?.channel !== 'beta'
                ? 'border-[#3156C9] bg-[#3156C9]/8 dark:border-[#00D878] dark:bg-[#00D878]/10'
                : 'border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808]'
            }`}
          >
            <div className="font-black text-xs text-[#1E293B] dark:text-[#FFFFFF]">القناة المستقرة (Stable)</div>
            <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1">
              الافتراضية لجميع أجهزة المدارس — تتحقق من الإصدارات المعتمدة والمنشورة فقط.
            </div>
          </button>

          <button
            type="button"
            onClick={() => void handleSwitchChannel('beta')}
            className={`p-4 rounded-xl border text-right transition-all cursor-pointer ${
              state?.channel === 'beta'
                ? 'border-[#D69B42] bg-[#D69B42]/10'
                : 'border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808]'
            }`}
          >
            <div className="font-black text-xs text-[#1E293B] dark:text-[#FFFFFF]">القناة التجريبية (Beta — للاختبار)</div>
            <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1">
              معزولة تماماً عن مستودع التحديثات العام وتُستخدم فقط على أجهزة الاختبار الخاصة بقاعدة بيانات تجريبية.
            </div>
          </button>
        </div>

        {state?.channel === 'beta' && (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              dir="ltr"
              value={betaUrlInput}
              onChange={(e) => setBetaUrlInput(e.target.value)}
              placeholder="https://private-beta-host.example.com/updates"
              className="flex-1 h-10 px-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] dark:focus:border-[#00D878] text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => void handleSwitchChannel('beta')}
              className="px-4 py-2 rounded-xl bg-[#D69B42] text-white dark:text-black text-xs font-bold cursor-pointer"
            >
              حفظ رابط الاختبار
            </button>
          </div>
        )}
      </div>

      {/* Pre-Update Backups (Last 5 Retained Safely) & Update History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-5 shadow-sm app-card-surface space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-[#059669] dark:text-[#00D878]" />
            <div>
              <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                النسخ الاحتياطية الخاصة بالتحديث (آخر 5 نسخ)
              </h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                يتم التحقق منها تلقائياً بـ PRAGMA integrity_check قبل كل تحديث ولا تُحذف إلا بعد نجاح إقلاع النسخة الجديدة.
              </p>
            </div>
          </div>

          {!historyData?.backups || historyData.backups.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] dark:border dark:border-[#242424]">
              لا توجد نسخ ما قبل التحديث مسجلة بعد. تُنشأ تلقائياً قبل أي تثبيت جديد.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {historyData.backups.map((bk) => (
                <div
                  key={bk.fileName}
                  className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] truncate">
                      {bk.fromVersion} ← {bk.toVersion} (مخطط v{bk.schemaVersion})
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                      {formatDateArabic(bk.createdAt)} • {formatBytesArabic(bk.fileSize)} •{' '}
                      {bk.verified ? 'متحققة' : 'بانتظار الفحص'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleRollbackBackup(bk.backupPath)}
                    className="px-3 py-1.5 rounded-lg bg-[#EDF1F7] dark:bg-[#0D0D0D] dark:border dark:border-[#242424] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-5 shadow-sm app-card-surface space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            <div>
              <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">سجل التحديثات والإصدارات السابقة</h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                سجل موثق داخل SQLite لعمليات الترقية والانتقال بين الإصدارات.
              </p>
            </div>
          </div>

          {!historyData?.history || historyData.history.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] dark:border dark:border-[#242424]">
              لم تُسجل عمليات تحديث سابقة بعد على هذا الجهاز.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {historyData.history.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span dir="ltr" className="font-mono font-bold text-xs text-[#1E293B] dark:text-[#FFFFFF]">
                      v{item.fromVersion} → v{item.toVersion}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#3156C9]/10 dark:bg-[#00D878]/10 dark:border dark:border-[#00D878]/30 text-[#3156C9] dark:text-[#00D878]">
                      {getHistoryStatusArabic(item.status)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                    {formatDateArabic(item.completedAt || item.startedAt)}
                  </div>
                  {item.errorMessage && (
                    <div className="text-[11px] text-[#C83D4B] dark:text-[#E35D6A]">{item.errorMessage}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
