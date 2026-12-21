import React, { useState } from 'react';
import { ShieldCheck, User, Mail, Lock, AlertCircle, Loader2 } from 'lucide-react';
import { authService } from '../../services/auth';
import { validateAdminEmail } from '../../utils/adminEmail';
import { motion } from 'motion/react';
import { MotionButton } from '../../motion/primitives';
import { EASE_OUT_EXPO } from '../../motion/tokens';

export const SetupWizard: React.FC = () => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailError(null);

    if (!username.trim()) {
      setError('يرجى إدخال اسم المستخدم للمدير');
      return;
    }

    const emailCheck = validateAdminEmail(email);
    if (!emailCheck.valid) {
      setEmailError(emailCheck.error || 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }

    if (!password || !confirmPassword) {
      setError('يرجى ملء جميع الحقول المطلوبة');
      return;
    }

    if (password.length < 6) {
      setError('يجب أن تكون كلمة المرور 6 خانات على الأقل');
      return;
    }

    if (password !== confirmPassword) {
      setError('كلمة المرور وتأكيدها غير متطابقين');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.setupFirstAdmin({
        username: username.trim(),
        email: emailCheck.email,
        password,
      });
      if (!res.success) {
        setError(res.error || 'فشل إعداد حساب المدير');
      }
      // Success will automatically update auth state via saveSession
    } catch (err: any) {
      setError(err.message || 'حدث خطأ غير متوقع أثناء الإعداد');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#000000] text-[#1E293B] dark:text-[#FFFFFF] flex items-center justify-center p-4 transition-colors duration-200" dir="rtl">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="max-w-md w-full bg-white dark:bg-[#0D0D0D] rounded-2xl border border-[#DCE3ED] dark:border-[#242424] shadow-2xl overflow-hidden"
      >
        <div className="p-8">
          <div className="flex justify-center mb-6">
            <div className="bg-[#3156C9]/10 dark:bg-[#080808] p-4 rounded-2xl border border-[#3156C9]/25 dark:border-[#242424]">
              <ShieldCheck className="w-12 h-12 text-[#3156C9] dark:text-[#00D878]" />
            </div>
          </div>

          <h1 className="text-2xl font-bold text-[#1E293B] dark:text-[#FFFFFF] text-center mb-2">إعداد النظام لأول مرة</h1>
          <p className="text-[#64748B] dark:text-[#A3A3A3] text-center mb-8">يرجى إنشاء حساب المدير الرئيسي للبدء في استخدام التطبيق.</p>

          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-[#1E293B] dark:text-[#FFFFFF] mb-2">اسم المستخدم للمدير</label>
              <div className="relative">
                <User className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#64748B] dark:text-[#A3A3A3]" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] py-3 pr-11 pl-4 text-[#1E293B] dark:text-[#FFFFFF] focus:ring-2 focus:ring-[#2785F5]/25 focus:border-[#2785F5] dark:focus:ring-[#00D878]/25 dark:focus:border-[#00D878] outline-none transition-all"
                  placeholder="مثال: admin"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#1E293B] dark:text-[#FFFFFF] mb-2">البريد الإلكتروني</label>
              <div className="relative">
                <Mail className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#64748B] dark:text-[#A3A3A3]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  aria-invalid={Boolean(emailError)}
                  dir="ltr"
                  className={`w-full bg-[#EDF1F7] dark:bg-[#080808] border ${
                    emailError
                      ? 'border-[#E35D6A] focus:ring-[#E35D6A]/25 focus:border-[#E35D6A]'
                      : 'border-[#DCE3ED] dark:border-[#242424] focus:ring-[#2785F5]/25 focus:border-[#2785F5] dark:focus:ring-[#00D878]/25 dark:focus:border-[#00D878]'
                  } rounded-[10px] py-3 pr-11 pl-4 text-left font-mono text-[#1E293B] dark:text-[#FFFFFF] focus:ring-2 outline-none transition-all`}
                  placeholder="admin@school.edu.iq"
                  required
                />
              </div>
              {emailError && (
                <p className="mt-2 text-xs font-medium text-[#C83D4B] dark:text-rose-400 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{emailError}</span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-[#1E293B] dark:text-[#FFFFFF] mb-2">كلمة المرور</label>
              <div className="relative">
                <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#64748B] dark:text-[#A3A3A3]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] py-3 pr-11 pl-4 text-[#1E293B] dark:text-[#FFFFFF] focus:ring-2 focus:ring-[#2785F5]/25 focus:border-[#2785F5] dark:focus:ring-[#00D878]/25 dark:focus:border-[#00D878] outline-none transition-all"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#1E293B] dark:text-[#FFFFFF] mb-2">تأكيد كلمة المرور</label>
              <div className="relative">
                <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#64748B] dark:text-[#A3A3A3]" />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] py-3 pr-11 pl-4 text-[#1E293B] dark:text-[#FFFFFF] focus:ring-2 focus:ring-[#2785F5]/25 focus:border-[#2785F5] dark:focus:ring-[#00D878]/25 dark:focus:border-[#00D878] outline-none transition-all"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="bg-[#E35D6A]/10 border border-[#E35D6A]/35 rounded-xl p-4 flex items-start gap-3 text-[#C83D4B] dark:text-rose-400 text-sm animate-shake">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            <MotionButton
              type="submit"
              disabled={loading}
              className="w-full bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black disabled:opacity-50 font-bold py-3.5 rounded-[10px] shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                'إنشاء الحساب والبدء'
              )}
            </MotionButton>
          </form>
        </div>

        <div className="bg-[#F4F6FA] dark:bg-[#080808] p-6 border-t border-[#DCE3ED] dark:border-[#242424]">
          <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] leading-relaxed text-center">
            ملاحظة: هذا الحساب يمتلك كامل الصلاحيات لإدارة النظام، يرجى حفظ بيانات الدخول في مكان آمن.
          </p>
        </div>
      </motion.div>
    </div>
  );
};
