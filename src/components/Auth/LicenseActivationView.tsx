import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, ShieldCheck, ShieldAlert, Clock, AlertTriangle } from 'lucide-react';
import { LicenseStatus } from '../../types';

interface LicenseActivationViewProps {
  initialStatus?: LicenseStatus | null;
  onActivated: (status?: LicenseStatus) => void;
}

function formatArabicDateTime(value?: string | null) {
  if (!value) return 'غير متاح';
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return 'غير متاح';
  return new Date(ms).toLocaleString('ar-IQ');
}

export function LicenseActivationView({ initialStatus = null, onActivated }: LicenseActivationViewProps) {
  const [status, setStatus] = useState<LicenseStatus | null>(initialStatus);
  const [serial, setSerial] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialStatus) setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    window.electronAPI?.license.getStatus()
      .then((result) => setStatus(result))
      .catch(() => setError('تعذر قراءة حالة الترخيص. أعد تشغيل البرنامج وحاول مرة أخرى.'));
  }, []);

  const copyDeviceCode = async () => {
    if (!status?.deviceCode) return;
    try {
      await navigator.clipboard.writeText(status.deviceCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('تعذر نسخ رمز الجهاز. يمكنك تحديده ونسخه يدوياً.');
    }
  };

  const handleActivate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!serial.trim()) {
      setError('أدخل سيريال التفعيل.');
      return;
    }
    setBusy(true);
    try {
      if (!window.electronAPI) throw new Error('خدمة التفعيل غير متاحة في هذه النسخة.');
      const result = await window.electronAPI.license.activate(serial.trim());
      if (!result.activated) {
        setStatus((prev) => ({ ...(prev || { activated: false, deviceCode: result.deviceCode || '' }), ...result }));
        setError(result.error || 'تعذر تفعيل البرنامج بهذا السيريال.');
        return;
      }
      onActivated(result);
    } catch (activationError: any) {
      setError(activationError?.message || 'فشل التفعيل. تحقق من السيريال وحاول مجدداً.');
    } finally {
      setBusy(false);
    }
  };

  const isExpiredTrial = Boolean(status?.expired || status?.errorCode === 'TRIAL_EXPIRED');
  const isClockTampered = Boolean(status?.clockTampered || status?.errorCode === 'CLOCK_TAMPERED');

  return (
    <div dir="rtl" className="min-h-dvh flex items-center justify-center p-5 bg-[#F4F6FA] dark:bg-[#000000] text-[#1E293B] dark:text-[#FFFFFF]">
      <div className="w-full max-w-xl rounded-3xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-6 sm:p-8 shadow-2xl">
        <div className="text-center mb-6">
          <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${
            isExpiredTrial
              ? 'bg-rose-500/12 text-rose-600 dark:bg-[#080808] dark:border dark:border-rose-500/35 dark:text-rose-400'
              : isClockTampered
              ? 'bg-amber-500/12 text-amber-600 dark:bg-[#080808] dark:border dark:border-amber-500/35 dark:text-amber-400'
              : 'bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878]'
          }`}>
            {isExpiredTrial ? (
              <Clock className="h-9 w-9" />
            ) : isClockTampered ? (
              <AlertTriangle className="h-9 w-9" />
            ) : (
              <ShieldCheck className="h-9 w-9" />
            )}
          </div>
          <h1 className="text-2xl font-black mb-2">
            {isExpiredTrial
              ? 'انتهت الفترة التجريبية للبرنامج'
              : isClockTampered
              ? 'تحقق من ساعة وتاريخ الجهاز'
              : 'تفعيل نظام إدارة الدرجات'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A3A3A3]">
            {isExpiredTrial
              ? 'انتهت صلاحية النسخة التجريبية المرتبطة بهذا الجهاز. أدخل سيريالاً جديداً للاستمرار.'
              : isClockTampered
              ? 'تم اكتشاف تغيير في ساعة النظام إلى وقت أقدم من آخر وقت موثوق.'
              : 'هذه النسخة تحتاج إلى ترخيص (دائم أو تجريبي) مخصص لهذا الجهاز'}
          </p>
        </div>

        {!status ? (
          <div className="py-8 text-center text-sm text-[#64748B] dark:text-[#A3A3A3]">جارٍ تجهيز بيانات التفعيل...</div>
        ) : (
          <>
            {isExpiredTrial && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 dark:bg-[#080808] dark:border-rose-500/35 p-4 mb-5 space-y-2 text-xs sm:text-sm">
                <div className="flex items-center gap-2 font-black text-rose-700 dark:text-rose-400">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>انتهت صلاحية الترخيص التجريبي</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#1E293B] dark:text-[#FFFFFF] pt-1">
                  <div>
                    <span className="text-[#64748B] dark:text-[#A3A3A3]">نوع الترخيص: </span>
                    <span className="font-bold">تجريبي {status.durationDays ? `(${status.durationDays} يوم)` : ''}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B] dark:text-[#A3A3A3]">تاريخ الانتهاء: </span>
                    <span className="font-bold">{formatArabicDateTime(status.expiresAt)}</span>
                  </div>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] leading-5 pt-1">
                  قاعدة بيانات المدرسة ودرجات الطلاب والنسخ الاحتياطية محفوظة بأمان ولن تتأثر بانتهاء الترخيص.
                </p>
              </div>
            )}

            {isClockTampered && !isExpiredTrial && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 dark:bg-[#080808] p-4 mb-5 space-y-1.5 text-xs sm:text-sm">
                <div className="flex items-center gap-2 font-black text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>تم رصد إرجاع تاريخ أو ساعة النظام</span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] leading-5">
                  لا يمكن متابعة الفترة التجريبية عند إرجاع ساعة الجهاز. أعد ضبط التاريخ والوقت الصحيحين في Windows أو فعّل البرنامج بترخيص دائم.
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] p-4 mb-5">
              <div className="flex items-center gap-2 mb-2 font-bold text-sm">
                <KeyRound className="h-4 w-4 text-[#3156C9] dark:text-[#00D878]" />
                رمز هذا الجهاز
              </div>
              {status.deviceCode ? (
                <>
                  <div className="flex items-center gap-2">
                    <code dir="ltr" className="flex-1 text-center text-lg sm:text-xl tracking-wider font-black select-all break-all">{status.deviceCode}</code>
                    <button type="button" onClick={copyDeviceCode} className="shrink-0 rounded-xl p-3 border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] hover:bg-white dark:hover:bg-[#151515] cursor-pointer" title="نسخ رمز الجهاز">
                      {copied ? <CheckCircle2 className="h-5 w-5 text-emerald-500 dark:text-[#00D878]" /> : <Copy className="h-5 w-5" />}
                    </button>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-3 leading-6">أرسل رمز الجهاز إلى مسؤول التراخيص ليصدر لك سيريالاً خاصاً بهذه الحاسبة. لا يحتاج هذا الإجراء إلى اتصال بالإنترنت.</p>
                </>
              ) : (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs sm:text-sm text-rose-700 dark:text-rose-400 flex items-start gap-2">
                  <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">تعذر استخراج رمز الجهاز</p>
                    <p className="leading-5">{status.error || 'يرجى التأكد من تفعيل شريحة TPM في BIOS/UEFI وتشغيل البرنامج كمسؤول (Run as Administrator).'}</p>
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleActivate} className="space-y-4">
              <label className="block text-sm font-bold" htmlFor="license-serial">سيريال التفعيل</label>
              <textarea
                id="license-serial"
                value={serial}
                onChange={(event) => setSerial(event.target.value)}
                rows={4}
                dir="ltr"
                spellCheck={false}
                placeholder="SGP1. ..."
                className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3 text-xs sm:text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-[#3156C9]/30 dark:focus:ring-[#00D878]/25 dark:focus:border-[#00D878]"
              />
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {status.error && !error && !isExpiredTrial && !isClockTampered && (
                <p className="text-xs text-amber-600 dark:text-amber-400">{status.error}</p>
              )}
              <button type="submit" disabled={busy || !status.deviceCode} className="w-full h-12 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-black disabled:opacity-50 cursor-pointer transition-colors">
                {busy ? 'جارٍ التحقق من السيريال...' : 'تفعيل البرنامج'}
              </button>
            </form>
          </>
        )}
        <div className="mt-6 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
          ترخيص دائم أو تجريبي • جهاز واحد • لا يتطلب اتصالاً بالإنترنت
        </div>
      </div>
    </div>
  );
}
