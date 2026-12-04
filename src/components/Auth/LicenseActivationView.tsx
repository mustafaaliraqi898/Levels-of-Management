import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, ShieldCheck, ShieldAlert } from 'lucide-react';

type LicenseStatus = {
  activated: boolean;
  deviceCode: string;
  licenseId?: string;
  issuedAt?: string;
  edition?: string;
  error?: string;
};

interface LicenseActivationViewProps {
  onActivated: () => void;
}

export function LicenseActivationView({ onActivated }: LicenseActivationViewProps) {
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  const [serial, setSerial] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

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
        setError(result.error || 'تعذر تفعيل البرنامج بهذا السيريال.');
        return;
      }
      onActivated();
    } catch (activationError: any) {
      setError(activationError?.message || 'فشل التفعيل. تحقق من السيريال وحاول مجدداً.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-dvh flex items-center justify-center p-5 bg-[#F4F6FA] dark:bg-[#111C2A] text-[#1E293B] dark:text-[#E2E8F0]">
      <div className="w-full max-w-xl rounded-3xl border border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939] p-6 sm:p-8 shadow-2xl">
        <div className="text-center mb-7">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#3156C9]/10 dark:bg-[#60A5FA]/15 text-[#3156C9] dark:text-[#60A5FA]">
            <ShieldCheck className="h-9 w-9" />
          </div>
          <h1 className="text-2xl font-black mb-2">تفعيل نظام إدارة الدرجات</h1>
          <p className="text-sm text-[#64748B] dark:text-[#A8B5C7]">هذه النسخة تحتاج إلى ترخيص دائم مخصص لهذا الجهاز</p>
        </div>

        {!status ? (
          <div className="py-8 text-center text-sm text-[#64748B]">جارٍ تجهيز بيانات التفعيل...</div>
        ) : (
          <>
            <div className="rounded-2xl border border-[#DCE3ED] dark:border-[#2D3B4D] bg-[#F4F6FA] dark:bg-[#202E40] p-4 mb-5">
              <div className="flex items-center gap-2 mb-2 font-bold text-sm">
                <KeyRound className="h-4 w-4 text-[#3156C9] dark:text-[#60A5FA]" />
                رمز هذا الجهاز
              </div>
              <div className="flex items-center gap-2">
                <code dir="ltr" className="flex-1 text-center text-lg sm:text-xl tracking-wider font-black select-all break-all">{status.deviceCode}</code>
                <button type="button" onClick={copyDeviceCode} className="shrink-0 rounded-xl p-3 border border-[#DCE3ED] dark:border-[#40516A] hover:bg-white dark:hover:bg-[#26364B]" title="نسخ رمز الجهاز">
                  {copied ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <Copy className="h-5 w-5" />}
                </button>
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#A8B5C7] mt-3 leading-6">أرسل رمز الجهاز إلى مسؤول التراخيص ليصدر لك سيريالاً خاصاً بهذه الحاسبة. لا يحتاج هذا الإجراء إلى اتصال بالإنترنت.</p>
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
                className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#40516A] bg-[#F8FAFC] dark:bg-[#202E40] p-3 text-xs sm:text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-[#3156C9]/30"
              />
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-300">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {status.error && !error && (
                <p className="text-xs text-amber-600 dark:text-amber-300">{status.error}</p>
              )}
              <button type="submit" disabled={busy || !status.deviceCode} className="w-full h-12 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] text-white font-black disabled:opacity-50">
                {busy ? 'جارٍ التحقق من السيريال...' : 'تفعيل البرنامج'}
              </button>
            </form>
          </>
        )}
        <div className="mt-6 text-center text-xs text-[#64748B] dark:text-[#8493A8]">
          ترخيص دائم • جهاز واحد • لا يتطلب اتصالاً بالإنترنت
        </div>
      </div>
    </div>
  );
}
