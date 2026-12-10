import { UpdatePolicy, UpdateStatusCode } from '../types';

export function formatBytesArabic(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'غير محدد';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} م.ب`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} ك.ب`;
}

export function formatDateArabic(iso?: string | null): string {
  if (!iso) return 'لم يتم الفحص بعد';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'غير محدد';
  try {
    return new Date(ms).toLocaleString('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

export function getUpdateStatusBadgeStyle(status: UpdateStatusCode): string {
  switch (status) {
    case 'up_to_date':
    case 'downloaded':
    case 'ready_to_install':
      return 'bg-[#10B981]/12 dark:bg-[#00D878]/15 border-[#10B981]/30 dark:border-[#00D878]/35 text-[#059669] dark:text-[#00D878]';
    case 'checking':
    case 'downloading':
      return 'bg-[#3156C9]/12 dark:bg-[#00D878]/15 border-[#3156C9]/30 dark:border-[#00D878]/35 text-[#3156C9] dark:text-[#00D878]';
    case 'update_available':
    case 'awaiting_confirmation':
      return 'bg-[#D69B42]/12 dark:bg-amber-500/15 border-[#D69B42]/30 dark:border-amber-500/35 text-[#B45309] dark:text-amber-400';
    case 'connection_error':
    case 'download_error':
    case 'integrity_error':
      return 'bg-[#E35D6A]/12 dark:bg-rose-500/15 border-[#E35D6A]/30 dark:border-rose-500/35 text-[#C83D4B] dark:text-rose-400';
    default:
      return 'bg-slate-500/10 dark:bg-[#151515] border-slate-500/25 dark:border-[#242424] text-slate-600 dark:text-[#A3A3A3]';
  }
}

export function getUpdatePolicyBadgeStyle(policy: UpdatePolicy): string {
  switch (policy) {
    case 'critical':
      return 'bg-[#E35D6A]/12 dark:bg-rose-500/15 border-[#E35D6A]/35 text-[#C83D4B] dark:text-rose-400';
    case 'security':
      return 'bg-[#D69B42]/12 dark:bg-amber-500/15 border-[#D69B42]/35 text-[#B45309] dark:text-amber-400';
    default:
      return 'bg-[#3156C9]/10 dark:bg-[#00D878]/15 border-[#3156C9]/25 dark:border-[#00D878]/35 text-[#3156C9] dark:text-[#00D878]';
  }
}

export function getHistoryStatusArabic(status: string): string {
  switch (status) {
    case 'succeeded':
      return 'مكتمل بنجاح';
    case 'installing':
      return 'قيد التثبيت';
    case 'rolled_back':
      return 'تم التراجع وحماية البيانات';
    case 'recovery_failed':
      return 'فشل الاسترداد التلقائي';
    case 'integrity_error':
      return 'فشل التحقق SHA-512';
    case 'install_failed':
      return 'فشل تشغيل المثبت';
    case 'manual_db_rollback':
      return 'استعادة يدوية من نسخة ما قبل التحديث';
    case 'cancelled_or_unchanged':
      return 'تم الإلغاء أو عدم التغيير';
    default:
      return status;
  }
}
