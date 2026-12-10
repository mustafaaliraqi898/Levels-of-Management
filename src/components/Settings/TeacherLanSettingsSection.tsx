import React, { useCallback, useEffect, useState } from 'react';
import { Wifi, RefreshCw, Copy, ExternalLink, Radio, Cable, Smartphone, AlertTriangle } from 'lucide-react';

type LanAddress = {
  interfaceName: string;
  kind: 'hotspot' | 'wifi' | 'ethernet' | 'network';
  label: string;
  address: string;
  url: string;
  qrDataUrl: string;
};

type LanStatus = { enabled: boolean; port: number | null; addresses: LanAddress[] };

export const TeacherLanSettingsSection: React.FC = () => {
  const [status, setStatus] = useState<LanStatus | null>(null);
  const [selectedUrl, setSelectedUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const api = (window as any).electronAPI?.teacher;
    if (!api?.getLanStatus) {
      setError('إعدادات الشبكة متاحة داخل نسخة Windows من البرنامج.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await api.getLanStatus() as LanStatus;
      setStatus(result);
      setSelectedUrl((current) => result.addresses.some((item) => item.url === current)
        ? current : (result.addresses[0]?.url || ''));
      if (!result.enabled) setError('خادم بوابة المدرسين غير مشغّل. أغلق البرنامج وافتحه مجدداً، وإذا استمرت المشكلة راجع سجل التشغيل.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر جلب حالة الشبكة.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const selected = status?.addresses.find((item) => item.url === selectedUrl) || status?.addresses[0];

  const copyUrl = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.url);
    } catch {
      setError('تعذر نسخ الرابط تلقائياً. يمكنك تحديد الرابط ونسخه يدوياً.');
    }
  };

  const openHotspot = async () => {
    try {
      const result = await (window as any).electronAPI?.teacher?.openHotspotSettings?.();
      if (!result?.success) setError(result?.error || 'تعذر فتح إعدادات نقطة الاتصال.');
    } catch {
      setError('تعذر فتح إعدادات نقطة الاتصال.');
    }
  };

  return (
    <section className="mb-6 rounded-2xl border border-[#DCE3ED] bg-[#F8FAFC] p-5 dark:border-[#242424] dark:bg-[#080808]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#3156C9]/10 dark:bg-[#0D0D0D] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878]"><Wifi size={20} /></div>
          <div><h4 className="font-black text-[#1E293B] dark:text-[#FFFFFF]">اتصال المدرّسين عبر الشبكة المحلية</h4>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">امسح رمز QR من هاتف المدرّس المتصل بنفس شبكة الحاسوب</p></div>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="flex items-center gap-2 rounded-xl border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#3156C9] disabled:opacity-50 dark:border-[#242424] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> تحديث الشبكات
        </button>
      </div>

      {status?.enabled && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-700 dark:bg-[#00D878]/10 dark:border dark:border-[#00D878]/30 dark:text-[#00D878]">الخادم يعمل</span>
          <span className="text-[#64748B] dark:text-[#A3A3A3]">المنفذ المحلي: {status.port}</span>
        </div>
      )}

      {status?.addresses?.length ? (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="space-y-3">
            <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">اختر واجهة الاتصال</label>
            <div className="grid gap-2 sm:grid-cols-2">
              {status.addresses.map((item) => {
                const active = item.url === (selected?.url || '');
                const Icon = item.kind === 'hotspot' ? Smartphone : item.kind === 'wifi' ? Wifi : item.kind === 'ethernet' ? Cable : Radio;
                return <button key={item.url} type="button" onClick={() => setSelectedUrl(item.url)} className={`rounded-xl border p-3 text-right transition ${active ? 'border-[#3156C9] bg-[#3156C9]/8 ring-2 ring-[#3156C9]/15 dark:border-[#00D878] dark:bg-[#00D878]/10 dark:ring-[#00D878]/20' : 'border-[#DCE3ED] bg-white hover:border-[#9AAFD6] dark:border-[#242424] dark:bg-[#0D0D0D] dark:hover:border-[#3A3A3A]'}`}>
                  <span className="flex items-center gap-2 text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]"><Icon size={16} className={active ? 'dark:text-[#00D878]' : ''} />{item.label}</span>
                  <span className={`mt-2 block break-all font-mono text-xs text-[#3156C9] ${active ? 'dark:text-[#00D878]' : 'dark:text-[#A3A3A3]'}`}>{item.address}</span>
                </button>;
              })}
            </div>
            {selected && <div className="rounded-xl border border-[#DCE3ED] bg-white p-3 dark:border-[#242424] dark:bg-[#0D0D0D]">
              <p className="mb-1 text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">رابط بوابة المدرّس</p>
              <p dir="ltr" className="break-all font-mono text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">{selected.url}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyUrl()} className="flex items-center gap-2 rounded-lg bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-3 py-2 text-xs font-bold text-white dark:text-black cursor-pointer"><Copy size={14} /> نسخ الرابط</button>
                <button type="button" onClick={() => void window.electronAPI?.shell?.openExternal(selected.url)} className="flex items-center gap-2 rounded-lg border border-[#DCE3ED] px-3 py-2 text-xs font-bold text-[#475569] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer"><ExternalLink size={14} /> فتح على الحاسوب</button>
              </div>
            </div>}
          </div>
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#DCE3ED] bg-white p-4 dark:border-[#242424] dark:bg-[#0D0D0D]">
            {selected?.qrDataUrl ? <img src={selected.qrDataUrl} alt="رمز QR لبوابة المدرس" className="h-44 w-44 object-contain dark:bg-white dark:p-2 dark:rounded-lg" /> : <div className="grid h-44 w-44 place-items-center text-xs text-[#64748B] dark:text-[#A3A3A3]">رمز QR غير متاح</div>}
            <p className="mt-2 text-center text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">امسح الرمز لفتح البوابة</p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] p-4 text-center text-xs text-[#64748B] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]">لم يتم العثور على عنوان IPv4 خاص صالح. تأكد من اتصال الحاسوب بشبكة Wi-Fi أو نقطة اتصال Windows ثم اضغط تحديث الشبكات.</div>
      )}

      {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-6 text-amber-800 dark:border-[#D69B42]/40 dark:bg-[#D69B42]/10 dark:text-[#FCD34D]"><AlertTriangle size={16} className="mt-1 shrink-0" />{error}</div>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[11px] leading-5 text-[#64748B] dark:text-[#A3A3A3]">يجب أن يكون الهاتف والحاسوب على الشبكة نفسها. إذا تعذر الاتصال رغم صحة الرابط، تحقق من سماح Windows Firewall بالاتصالات الواردة على TCP {status?.port || 4177}.</p>
        <button type="button" onClick={() => void openHotspot()} className="rounded-xl border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#475569] dark:border-[#242424] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer">إعداد نقطة اتصال Windows</button>
      </div>
    </section>
  );
};
