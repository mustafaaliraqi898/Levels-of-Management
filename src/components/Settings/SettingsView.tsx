import React, { useState, useRef, useEffect } from 'react';
import { AppSettings, LicenseStatus, RoundingRule, SettingsNavigationRequest, UserRole } from '../../types';
import { db } from '../../services/storage';
import { ROUNDING_RULE_LABELS } from '../../services/calculations';
import {
  Settings,
  Save,
  CheckCircle2,
  Calculator,
  School,
  ShieldAlert,
  Monitor,
  Image as ImageIcon,
  Upload,
  Trash2,
  RefreshCw,
  AlertCircle,
  Sparkles,
  KeyRound,
  Lock,
  Users,
  Mail,
  Award,
  ArrowRight,
  Copy,
  CloudDownload,
  Palette,
} from 'lucide-react';
import { UserManagementSection } from './UserManagementSection';
import { AdminDecisionSettingsSection } from './AdminDecisionSettingsSection';
import { UpdatesSettingsSection } from './UpdatesSettingsSection';
import { UpdaterState } from '../../types';
import { processLogoFile } from '../../utils/imageUtils';
import { SchoolLogo } from '../Common/SchoolLogo';
import { AnimatePresence, motion } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';
import { EASE_OUT_EXPO, staggerContainerVariants, staggerItemVariants } from '../../motion/tokens';
import { formatDisplayNumber, normalizeNumeralStyle, NumeralStyle } from '../../utils/numberFormat';
import { mergeSettingsPreservingUnsavedEdits } from '../../utils/settingsMerge';
import {
  SCHOOL_ABSENCE_KPI_GRADIENTS,
  THEME_APPEARANCE_OPTIONS,
  ThemeAppearanceOption,
  ThemeMode,
  ThemeStyle,
} from '../../theme/themeTokens';

export { mergeSettingsPreservingUnsavedEdits };

interface SettingsViewProps {
  settings: AppSettings;
  currentUserId?: string;
  userRole?: UserRole;
  currentAcademicYearId?: string;
  updaterState?: UpdaterState | null;
  onUpdaterStateChange?: (state: UpdaterState) => void;
  theme: ThemeMode;
  themeStyle: ThemeStyle;
  onSelectAppearance: (theme: ThemeMode, style: ThemeStyle) => void;
  navigationRequest?: SettingsNavigationRequest | null;
  onNavigationRequestHandled?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  currentUserId,
  userRole = 'admin',
  currentAcademicYearId,
  updaterState,
  onUpdaterStateChange,
  theme,
  themeStyle,
  onSelectAppearance,
  navigationRequest,
  onNavigationRequestHandled,
}) => {
  const [activeSection, setActiveSection] = useState<'home' | 'school' | 'grades' | 'ministerial' | 'users' | 'security' | 'email' | 'license' | 'updates'>(
    navigationRequest?.section === 'users' && userRole === 'admin' ? 'users' : 'home'
  );
  const [pendingUserEdit, setPendingUserEdit] = useState<{
    userId: string;
    focusField?: 'email';
    nonce: number;
  } | null>(
    navigationRequest?.section === 'users' && navigationRequest.editUserId && userRole === 'admin'
      ? {
          userId: navigationRequest.editUserId,
          focusField: navigationRequest.focusField,
          nonce: navigationRequest.nonce,
        }
      : null
  );
  const handledNavNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!navigationRequest || userRole !== 'admin') return;
    if (handledNavNonceRef.current === navigationRequest.nonce) return;
    handledNavNonceRef.current = navigationRequest.nonce;

    setActiveSection(navigationRequest.section);
    if (navigationRequest.editUserId) {
      setPendingUserEdit({
        userId: navigationRequest.editUserId,
        focusField: navigationRequest.focusField,
        nonce: navigationRequest.nonce,
      });
    }
    onNavigationRequestHandled?.();
  }, [navigationRequest, userRole, onNavigationRequestHandled]);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [licenseLoading, setLicenseLoading] = useState(false);
  const [licenseMessage, setLicenseMessage] = useState('');
  const [formData, setFormData] = useState<AppSettings>(() => ({
    ...settings,
    numeralStyle: normalizeNumeralStyle(settings.numeralStyle),
  }));
  const prevSettingsRef = useRef<AppSettings>(settings);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    const prevSettings = prevSettingsRef.current;
    prevSettingsRef.current = settings;
    setFormData((current) =>
      mergeSettingsPreservingUnsavedEdits(current, prevSettings, settings)
    );
  }, [settings]);

  const loadLicenseStatus = async () => {
    setLicenseLoading(true);
    setLicenseMessage('');
    try {
      if (!window.electronAPI?.license?.getStatus) throw new Error('معلومات الترخيص متاحة داخل نسخة سطح المكتب فقط.');
      setLicenseStatus(await window.electronAPI.license.getStatus());
    } catch (error: any) {
      setLicenseMessage(error?.message || 'تعذر قراءة معلومات الترخيص.');
    } finally { setLicenseLoading(false); }
  };

  useEffect(() => {
    if (activeSection === 'license' && userRole === 'admin') void loadLicenseStatus();
  }, [activeSection, userRole]);
  const [logoProcessing, setLogoProcessing] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoSuccess, setLogoSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Independent state & ref for Kufic Logo
  const [kuficProcessing, setKuficProcessing] = useState(false);
  const [kuficError, setKuficError] = useState<string | null>(null);
  const [kuficSuccess, setKuficSuccess] = useState<string | null>(null);
  const kuficFileInputRef = useRef<HTMLInputElement>(null);

  // Access Code State
  const [isAccessCodeModalOpen, setIsAccessCodeModalOpen] = useState(false);
  const [newAccessCode, setNewAccessCode] = useState('');
  const [confirmNewAccessCode, setConfirmNewAccessCode] = useState('');
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [accessCodeError, setAccessCodeError] = useState<string | null>(null);
  const [accessCodeSuccess, setAccessCodeSuccess] = useState<string | null>(null);
  const [isAccessCodeLoading, setIsAccessCodeLoading] = useState(false);

  const handleUpdateAccessCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccessCodeError(null);
    const clean = newAccessCode.trim();
    if (clean.length < 4) {
      setAccessCodeError('يجب ألا يقل رمز الدخول عن 4 خانات أو أرقام.');
      return;
    }
    if (clean !== confirmNewAccessCode.trim()) {
      setAccessCodeError('رمز الدخول وتأكيد الرمز غير متطابقين.');
      return;
    }
    setIsAccessCodeLoading(true);
    try {
      const res = await db.saveAccessCode(clean);
      if (res.success) {
        setAccessCodeSuccess('تم تحديث وحفظ رمز الدخول بنجاح في قاعدة SQLite.');
        setFormData((prev) => ({ ...prev, isAccessCodeConfigured: true }));
        setTimeout(() => {
          setIsAccessCodeModalOpen(false);
          setAccessCodeSuccess(null);
          setNewAccessCode('');
          setConfirmNewAccessCode('');
        }, 1500);
      } else {
        setAccessCodeError(res.error || 'تعذر حفظ رمز الدخول');
      }
    } catch (err: any) {
      setAccessCodeError(err.message || 'حدث خطأ أثناء حفظ الرمز');
    } finally {
      setIsAccessCodeLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeSection === 'school') {
      db.updateSettings({
        schoolName: formData.schoolName,
        city: formData.city,
        directorName: formData.directorName,
      });
    } else if (activeSection === 'grades') {
      db.updateSettings({
        roundingRule: formData.roundingRule,
        numeralStyle: normalizeNumeralStyle(formData.numeralStyle),
        confirmPreviousTermEdits: formData.confirmPreviousTermEdits,
      });
    } else {
      db.updateSettings(formData);
    }
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLogoProcessing(true);
    setLogoError(null);
    setLogoSuccess(null);

    try {
      const result = await processLogoFile(file);
      setFormData((prev) => ({
        ...prev,
        schoolLogo: result.dataUrl,
      }));
      // Persist permanently immediately to system settings without touching other fields
      db.updateSettings({ schoolLogo: result.dataUrl });
      setLogoSuccess(
        `تم حفظ شعار المدرسة بنجاح بصيغة ${result.format} وبحجم محسن (${result.sizeKb} ك.ب).`
      );
      setTimeout(() => setLogoSuccess(null), 3500);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'تعذر معالجة ملف الصورة، يرجى المحاولة بصيغة أخرى.';
      setLogoError(message);
    } finally {
      setLogoProcessing(false);
      // Reset input value so selecting the same file again triggers change event
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveLogo = () => {
    setLogoError(null);
    setFormData((prev) => ({
      ...prev,
      schoolLogo: undefined,
    }));
    // Persist permanently immediately without touching other fields
    db.updateSettings({ schoolLogo: undefined });
    setLogoSuccess('تم حذف شعار المدرسة من النظام بنجاح.');
    setTimeout(() => setLogoSuccess(null), 3000);
  };

  const handleKuficFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setKuficProcessing(true);
    setKuficError(null);
    setKuficSuccess(null);

    try {
      const result = await processLogoFile(file);
      setFormData((prev) => ({
        ...prev,
        kuficLogo: result.dataUrl,
      }));
      // Persist permanently immediately to system settings without touching other fields
      db.updateSettings({ kuficLogo: result.dataUrl });
      setKuficSuccess(
        `تم حفظ شعار المدرسة بالخط الكوفي بنجاح بصيغة ${result.format} وبحجم محسن (${result.sizeKb} ك.ب).`
      );
      setTimeout(() => setKuficSuccess(null), 3500);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'تعذر معالجة ملف الصورة، يرجى المحاولة بصيغة أخرى.';
      setKuficError(message);
    } finally {
      setKuficProcessing(false);
      // Reset input value so selecting the same file again triggers change event
      if (kuficFileInputRef.current) {
        kuficFileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveKuficLogo = () => {
    setKuficError(null);
    setFormData((prev) => ({
      ...prev,
      kuficLogo: undefined,
    }));
    // Persist permanently immediately without touching other fields
    db.updateSettings({ kuficLogo: undefined });
    setKuficSuccess('تم حذف الشعار الكوفي من النظام بنجاح.');
    setTimeout(() => setKuficSuccess(null), 3000);
  };

  const roundingRules: RoundingRule[] = [
    'standard',
    'ceil',
    'floor',
    'one_decimal',
    'two_decimals',
  ];

  return (
    <div className="flex flex-col gap-6 pb-16">
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] p-5 rounded-2xl shadow-sm dark:shadow-xl flex flex-wrap items-center justify-between gap-3 app-card-surface">
        <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
          <Settings className="w-6 h-6 text-[#3156C9] dark:text-[#00D878] shrink-0" />
          <span>{activeSection === 'home' ? 'إعدادات النظام' : ({ school: 'بيانات المدرسة والهوية', grades: 'إعدادات الدرجات والتقريب', ministerial: 'الضوابط الوزارية والإكمال', users: 'إدارة المستخدمين والصلاحيات', security: 'الأمان ورمز الدخول', email: 'البريد الإلكتروني والاستعادة', license: 'إدارة الترخيص', updates: 'التحديثات' } as const)[activeSection]}</span>
        </h1>
        {activeSection !== 'home' && (
          <button type="button" onClick={() => setActiveSection('home')} className="px-4 py-2 rounded-xl bg-[#EDF1F7] dark:bg-[#080808] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#3156C9] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-2 shrink-0 cursor-pointer">
            <ArrowRight className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" /> العودة إلى الإعدادات
          </button>
        )}
      </div>

      {activeSection === 'home' && (
        <motion.div
          variants={staggerContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
        >
          {[
            { id: 'school' as const, title: 'بيانات المدرسة والهوية', description: 'اسم المدرسة والشعارات والترويسة الرسمية', Icon: School, tone: 'text-[#3156C9] dark:text-[#00D878]', bg: 'bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424]' },
            { id: 'grades' as const, title: 'إعدادات الدرجات', description: 'قواعد التقريب وطريقة عرض الأرقام وحماية الدرجات السابقة', Icon: Calculator, tone: 'text-[#059669] dark:text-[#00D878]', bg: 'bg-[#10B981]/10 dark:bg-[#080808] dark:border dark:border-[#242424]' },
            { id: 'ministerial' as const, title: 'الضوابط الوزارية والإكمال', description: 'درجات المساعدة وحدود الرسوب لكل عام', Icon: Award, tone: 'text-[#8B5CF6] dark:text-[#00D878]', bg: 'bg-[#8B5CF6]/10 dark:bg-[#080808] dark:border dark:border-[#242424]' },
            { id: 'users' as const, title: 'المستخدمون والصلاحيات', description: 'إدارة الحسابات والأدوار وحالة المستخدم', Icon: Users, tone: 'text-[#D69B42] dark:text-[#D69B42]', bg: 'bg-[#D69B42]/10 dark:bg-[#080808] dark:border dark:border-[#242424]', adminOnly: true },
            { id: 'security' as const, title: 'الأمان ورمز الدخول', description: 'تحديث رمز الدخول وحماية النظام', Icon: Lock, tone: 'text-[#0D9488] dark:text-[#00D878]', bg: 'bg-[#0D9488]/10 dark:bg-[#080808] dark:border dark:border-[#242424]', adminOnly: true },
            { id: 'email' as const, title: 'البريد الإلكتروني والاستعادة', description: 'إعداد Gmail لإرسال رموز استعادة كلمة المرور', Icon: Mail, tone: 'text-[#DB2777] dark:text-[#00D878]', bg: 'bg-[#DB2777]/10 dark:bg-[#080808] dark:border dark:border-[#242424]', adminOnly: true },
            { id: 'license' as const, title: 'إدارة الترخيص', description: 'حالة التفعيل ورمز الجهاز ومعلومات النسخة المرخّصة', Icon: KeyRound, tone: 'text-[#7C3AED] dark:text-[#00D878]', bg: 'bg-[#7C3AED]/10 dark:bg-[#080808] dark:border dark:border-[#242424]', adminOnly: true },
            { id: 'updates' as const, title: 'التحديثات', description: 'الإصدار الحالي، التحقق من التحديثات وسجل النسخ الاحتياطية', Icon: CloudDownload, tone: 'text-[#0284C7] dark:text-[#00D878]', bg: 'bg-[#0284C7]/10 dark:bg-[#080808] dark:border dark:border-[#242424]', adminOnly: true },
          ].filter((item) => !item.adminOnly || userRole === 'admin').map(({ id, title, description, Icon, tone, bg }) => (
            <motion.button
              key={id}
              type="button"
              variants={staggerItemVariants}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
              onClick={() => setActiveSection(id)}
              className="group text-right bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-[#3156C9]/50 dark:hover:border-[#00D878] transition-colors cursor-pointer app-card-surface"
            >
              <div className="flex items-center gap-3">
                <span className={`w-12 h-12 rounded-xl ${bg} ${tone} flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105`}><Icon className="w-6 h-6" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">{title}</span>
                  <span className="block text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1 leading-relaxed">{description}</span>
                </span>
                <ArrowRight className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors" />
              </div>
            </motion.button>
          ))}
        </motion.div>
      )}

      {activeSection === 'home' && (
        <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 sm:p-6 shadow-sm app-card-surface">
          <div className="flex items-start gap-3 mb-5">
            <div className="w-11 h-11 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] border border-[#3156C9]/20 dark:border-[#283250] flex items-center justify-center text-[#3156C9] dark:text-[#9BB5FD] shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#1E293B] dark:text-white">مظهر الواجهة</h2>
              <p className="text-xs text-[#64748B] dark:text-[#A8B7D4] mt-1 leading-relaxed">
                اختر الوضع النهاري (4 مظاهر) أو الوضع الليلي (3 مظاهر)، ويُطبّق الاختيار فوراً على جميع شاشات النظام ويُحفظ تلقائياً.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-5">
            {([
              { mode: 'light' as const, heading: 'الوضع النهاري (4 مظاهر)', gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' },
              { mode: 'dark' as const, heading: 'الوضع الليلي (3 مظاهر)', gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' },
            ]).map((group) => {
              const groupOptions: ThemeAppearanceOption[] = THEME_APPEARANCE_OPTIONS.filter(
                (opt) => opt.mode === group.mode
              );
              return (
                <div key={group.mode} className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-[#475569] dark:text-[#A3A3A3]">
                      {group.heading}
                    </h3>
                  </div>
                  <div className={`grid ${group.gridClass} gap-3`}>
                    {groupOptions.map((option) => {
                      const selected = theme === option.mode && themeStyle === option.style;
                      const { tokens } = option;
                      const isSchoolAbsence = option.key === 'light:school-absence';
                      return (
                        <button
                          key={option.key}
                          type="button"
                          onClick={() => onSelectAppearance(option.mode, option.style)}
                          aria-pressed={selected}
                          data-theme-option={option.key}
                          className={`text-right rounded-xl border-2 p-3 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315BFF] ${
                            selected ? 'shadow-md' : 'hover:opacity-95'
                          }`}
                          style={{
                            backgroundColor: tokens.bg,
                            borderColor: selected ? tokens.primary : tokens.border,
                            boxShadow: selected ? `0 0 0 1px ${tokens.primary}` : undefined,
                          }}
                        >
                          {/* Mini App UI Preview */}
                          <div
                            className="h-16 rounded-lg border flex flex-col gap-1.5 p-2 mb-3"
                            style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
                          >
                            {/* Mini Topbar */}
                            <div
                              className="h-2.5 rounded flex items-center justify-between px-1.5"
                              style={{ backgroundColor: tokens.inner, border: `1px solid ${tokens.border}` }}
                            >
                              <span className="h-1 w-8 rounded-full" style={{ backgroundColor: tokens.textMuted }} />
                              <span className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: tokens.secondaryAccent }} />
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: tokens.primary }} />
                              </span>
                            </div>
                            {/* Mini Body: Sidebar + Card */}
                            <div className="flex-1 flex items-center gap-1.5 min-h-0">
                              <span
                                className="w-1/4 h-full rounded-md flex flex-col justify-center gap-1 px-1"
                                style={{ backgroundColor: tokens.bg, border: `1px solid ${tokens.border}` }}
                              >
                                <span className="h-1 w-full rounded-full" style={{ backgroundColor: tokens.primary }} />
                                <span className="h-1 w-3/4 rounded-full" style={{ backgroundColor: tokens.borderStrong }} />
                              </span>
                              {isSchoolAbsence ? (
                                <span className="flex-1 h-full flex flex-col justify-between gap-1">
                                  <span className="grid grid-cols-5 gap-1 flex-1">
                                    {SCHOOL_ABSENCE_KPI_GRADIENTS.map((grad) => (
                                      <span
                                        key={grad.id}
                                        className="rounded-sm h-full w-full"
                                        style={{ backgroundImage: grad.cssGradient }}
                                      />
                                    ))}
                                  </span>
                                  <span className="h-1.5 w-full rounded-full" style={{ backgroundColor: tokens.border }} />
                                </span>
                              ) : (
                                <>
                                  <span className="flex-1 flex flex-col gap-1">
                                    <span className="h-1.5 w-3/4 rounded-full" style={{ backgroundColor: tokens.primary }} />
                                    <span className="h-1.5 w-full rounded-full" style={{ backgroundColor: tokens.border }} />
                                  </span>
                                  <span
                                    className="w-5 h-5 rounded-md shrink-0 flex items-center justify-center"
                                    style={{ backgroundColor: tokens.primary }}
                                  >
                                    <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: tokens.onPrimary }} />
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="block text-xs font-black" style={{ color: tokens.text }}>
                              {option.title}
                            </span>
                            <span
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded border shrink-0"
                              style={{
                                backgroundColor: tokens.inner,
                                borderColor: tokens.border,
                                color: tokens.secondaryAccent,
                              }}
                            >
                              {option.subtitle}
                            </span>
                          </div>
                          <span className="block text-[10px] mt-1 leading-relaxed" style={{ color: tokens.textMuted }}>
                            {option.description}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 mt-2 text-[10px] font-black" style={{ color: tokens.primary }}>
                              <CheckCircle2 className="w-3.5 h-3.5" /> التصميم الحالي
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {savedSuccess && (
        <div className="p-4 rounded-xl bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-sm font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 text-[#059669] dark:text-[#00D878]" />
          <span>تم حفظ الإعدادات وإعادة احتساب درجات السعي والدرجات النهائية تلقائياً لجميع الطلاب!</span>
        </div>
      )}

      {(activeSection === 'school' || activeSection === 'grades') && (
      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {activeSection === 'school' && <>
        {/* 1. School Official Information */}
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface">
          <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF] mb-4 flex items-center gap-2">
            <School className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            بيانات المدرسة والترويسة الرسمية للتقارير
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">اسم المدرسة الرسمي</label>
              <input
                type="text"
                value={formData.schoolName}
                onChange={(e) => setFormData((prev) => ({ ...prev, schoolName: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden font-bold"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">المدينة والمديرية العامة</label>
              <input
                type="text"
                value={formData.city}
                onChange={(e) => setFormData((prev) => ({ ...prev, city: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">اسم مدير المدرسة</label>
              <input
                type="text"
                value={formData.directorName}
                onChange={(e) => setFormData((prev) => ({ ...prev, directorName: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                required
              />
            </div>
          </div>
        </div>

        {/* 2. School Logo Section */}
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
              <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">شعار المدرسة</h3>
            </div>
            <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
              يُعتمد الشعار تلقائياً في جميع التقارير، كشوف الدرجات، والشهادات الرسمية القابلة للطباعة
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp"
            onChange={handleFileSelect}
            className="hidden"
          />

          {logoSuccess && (
            <div className="mb-4 p-3 rounded-xl bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{logoSuccess}</span>
            </div>
          )}

          {logoError && (
            <div className="mb-4 p-3 rounded-xl bg-[#E35D6A]/10 dark:bg-[#E35D6A]/10 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{logoError}</span>
            </div>
          )}

          {formData.schoolLogo ? (
            <div className="flex flex-col md:flex-row items-center gap-6 p-5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
              <div className="relative group shrink-0">
                <div className="w-32 h-32 rounded-2xl p-2.5 bg-white border-2 border-[#DCE3ED] dark:border-[#242424] shadow-sm flex items-center justify-center overflow-hidden">
                  <SchoolLogo
                    logoUrl={formData.schoolLogo}
                    schoolName={formData.schoolName}
                    size="custom"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="absolute -bottom-2 -left-2 px-2 py-0.5 rounded-md bg-[#059669] dark:bg-[#00D878] text-white dark:text-black text-[10px] font-black shadow-xs">
                  معتمد
                </div>
              </div>

              <div className="flex-1 flex flex-col gap-2 text-center md:text-right">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                  <span className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                    تم ضبط وتثبيت شعار المدرسة بنجاح
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#10B981]/12 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
                    دقة طباعة عالية A4
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 mt-2">
                  <button
                    type="button"
                    disabled={logoProcessing}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D0D0D] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors border border-[#DCE3ED] dark:border-[#242424] disabled:opacity-50"
                  >
                    {logoProcessing ? (
                      <div className="w-3.5 h-3.5 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                    )}
                    <span>تغيير الشعار</span>
                  </button>

                  <button
                    type="button"
                    disabled={logoProcessing}
                    onClick={handleRemoveLogo}
                    className="px-4 py-2 rounded-xl bg-[#E35D6A]/10 dark:bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors border border-[#E35D6A]/30 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف الشعار</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="border-2 border-dashed border-[#CBD5E1] dark:border-[#242424] hover:border-[#3156C9] dark:hover:border-[#00D878] rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center transition-colors bg-[#F8FAFC] dark:bg-[#080808]">
              <div className="w-14 h-14 rounded-2xl bg-[#3156C9]/10 dark:bg-[#0D0D0D] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center mb-3 shadow-xs">
                {logoProcessing ? (
                  <div className="w-6 h-6 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Upload className="w-6 h-6" />
                )}
              </div>

              <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF] mb-1">
                رفع شعار المدرسة للمطبوعات والتقارير الرسمية
              </h4>
              

              <button
                type="button"
                disabled={logoProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-sm disabled:opacity-50"
              >
                {logoProcessing ? (
                  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>اختيار صورة من الجهاز</span>
              </button>

              
            </div>
          )}
        </div>

        {/* 3. Kufic Geometric School Logo Section */}
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
              <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">شعار المدرسة بالخط الكوفي</h3>
            </div>
            
          </div>

          <input
            ref={kuficFileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp"
            onChange={handleKuficFileSelect}
            className="hidden"
          />

          {kuficSuccess && (
            <div className="mb-4 p-3 rounded-xl bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{kuficSuccess}</span>
            </div>
          )}

          {kuficError && (
            <div className="mb-4 p-3 rounded-xl bg-[#E35D6A]/10 dark:bg-[#E35D6A]/10 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{kuficError}</span>
            </div>
          )}

          {formData.kuficLogo ? (
            <div className="flex flex-col md:flex-row items-center gap-6 p-5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
              <div className="relative group shrink-0">
                <div className="w-32 h-32 rounded-2xl p-2.5 bg-white border-2 border-[#DCE3ED] dark:border-[#242424] shadow-sm flex items-center justify-center overflow-hidden">
                  <img
                    src={formData.kuficLogo}
                    alt="شعار المدرسة بالخط الكوفي"
                    className="w-full h-full object-contain pointer-events-none select-none"
                  />
                </div>
                <div className="absolute -bottom-2 -left-2 px-2 py-0.5 rounded-md bg-[#059669] dark:bg-[#00D878] text-white dark:text-black text-[10px] font-black shadow-xs">
                  كوفي معتمد
                </div>
              </div>

              <div className="flex-1 flex flex-col gap-2 text-center md:text-right">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                  <span className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                    تم ضبط وتثبيت شعار المدرسة بالخط الكوفي بنجاح
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#3156C9]/8 dark:bg-[#080808] text-[#3156C9] dark:text-[#A3A3A3] border border-[#3156C9]/25 dark:border-[#242424] font-medium">
                    مستقل عن الشعار الرسمي العام
                  </span>
                </div>
                

                <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 mt-2">
                  <button
                    type="button"
                    disabled={kuficProcessing}
                    onClick={() => kuficFileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D0D0D] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors border border-[#DCE3ED] dark:border-[#242424] disabled:opacity-50"
                  >
                    {kuficProcessing ? (
                      <div className="w-3.5 h-3.5 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                    )}
                    <span>تغيير الشعار الكوفي</span>
                  </button>

                  <button
                    type="button"
                    disabled={kuficProcessing}
                    onClick={handleRemoveKuficLogo}
                    className="px-4 py-2 rounded-xl bg-[#E35D6A]/10 dark:bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors border border-[#E35D6A]/30 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف الشعار الكوفي</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="border-2 border-dashed border-[#CBD5E1] dark:border-[#242424] hover:border-[#3156C9] dark:hover:border-[#00D878] rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center transition-colors bg-[#F8FAFC] dark:bg-[#080808]">
              <div className="w-14 h-14 rounded-2xl bg-[#3156C9]/10 dark:bg-[#0D0D0D] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center mb-3 shadow-xs">
                {kuficProcessing ? (
                  <div className="w-6 h-6 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Upload className="w-6 h-6" />
                )}
              </div>

              <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF] mb-1">
                رفع شعار المدرسة بالخط الكوفي
              </h4>
              

              <button
                type="button"
                disabled={kuficProcessing}
                onClick={() => kuficFileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-sm disabled:opacity-50"
              >
                {kuficProcessing ? (
                  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>اختيار صورة الشعار الكوفي من الجهاز</span>
              </button>

              
            </div>
          )}
        </div>

        </>}
        {activeSection === 'grades' && <>
        {/* 4. Rounding Rules */}
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface">
          <div className="flex items-center gap-2 mb-2">
            <Calculator className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">
              قاعدة تقريب الكسور وحساب المعدلات
            </h3>
          </div>
          

          <div className="flex flex-col gap-3">
            {roundingRules.map((rule) => {
              const info = ROUNDING_RULE_LABELS[rule];
              const isSelected = formData.roundingRule === rule;

              return (
                <label
                  key={rule}
                  className={`p-4 rounded-xl border flex items-start gap-3.5 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#3156C9]/8 dark:bg-[#00D878]/10 border-[#3156C9] dark:border-[#00D878] shadow-xs ring-1 ring-[#2785F5]/30 dark:ring-[#00D878]/30'
                      : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] hover:border-[#CBD5E1] dark:hover:border-[#333333]'
                  }`}
                >
                  <input
                    type="radio"
                    name="roundingRule"
                    value={rule}
                    checked={isSelected}
                    onChange={() => setFormData({ ...formData, roundingRule: rule })}
                    className="mt-1 w-4 h-4 accent-[#3156C9] dark:accent-[#00D878]"
                  />
                  <div className="flex flex-col">
                    <span className={`font-bold text-sm ${isSelected ? 'text-[#3156C9] dark:text-[#00D878]' : 'text-[#1E293B] dark:text-[#FFFFFF]'}`}>
                      {info.title}
                    </span>
                    <span className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1 leading-relaxed">
                      {info.desc}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* 4.5 Numeral Display Setting */}
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Monitor className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
              <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                طريقة عرض الأرقام
              </h3>
            </div>
            <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
              يُطبّق على العرض دون تغيير القيم أو الحسابات المخزنة
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'western' as NumeralStyle,
                  title: 'الأرقام الإنكليزية',
                  sample: '123',
                  desc: 'عرض الأرقام والدرجات والإحصائيات بالصيغة الإنكليزية (0 - 9).',
                },
                {
                  id: 'arabic' as NumeralStyle,
                  title: 'الأرقام العربية',
                  sample: '١٢٣',
                  desc: 'عرض الأرقام والدرجات والإحصائيات بالصيغة العربية المشرقية (٠ - ٩).',
                },
              ] as const
            ).map((option) => {
              const isSelected = normalizeNumeralStyle(formData.numeralStyle) === option.id;
              return (
                <label
                  key={option.id}
                  className={`p-4 rounded-xl border flex items-start justify-between gap-3 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#3156C9]/8 dark:bg-[#00D878]/10 border-[#3156C9] dark:border-[#00D878] shadow-xs ring-1 ring-[#2785F5]/30 dark:ring-[#00D878]/30'
                      : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] hover:border-[#CBD5E1] dark:hover:border-[#333333]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="numeralStyle"
                      value={option.id}
                      checked={isSelected}
                      onChange={() => setFormData({ ...formData, numeralStyle: option.id })}
                      className="mt-1 w-4 h-4 accent-[#3156C9] dark:accent-[#00D878]"
                    />
                    <div className="flex flex-col">
                      <span
                        className={`font-bold text-sm ${
                          isSelected
                            ? 'text-[#3156C9] dark:text-[#00D878]'
                            : 'text-[#1E293B] dark:text-[#FFFFFF]'
                        }`}
                      >
                        {option.title}
                      </span>
                      <span className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1 leading-relaxed">
                        {option.desc}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-lg border text-sm font-black tabular-nums shrink-0 ${
                      isSelected
                        ? 'bg-white dark:bg-[#0D0D0D] border-[#3156C9]/40 dark:border-[#00D878]/40 text-[#3156C9] dark:text-[#00D878]'
                        : 'bg-white/70 dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3]'
                    }`}
                  >
                    {option.sample}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* 5. Security & Confirmation Preferences */}
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">
              ضوابط الأمان وحماية الدرجات السابقة
            </h3>
          </div>

          <div className="flex items-center justify-between gap-4 p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl">
            <div>
              <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                طلب تأكيد صريح قبل تعديل أي درجة سابقة
              </h4>
              
            </div>

            <input
              type="checkbox"
              checked={formData.confirmPreviousTermEdits}
              onChange={(e) => setFormData({ ...formData, confirmPreviousTermEdits: e.target.checked })}
              className="w-5 h-5 rounded accent-[#3156C9] dark:accent-[#00D878] cursor-pointer shrink-0"
            />
          </div>
        </div>

        </>}
        {/* Submit Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            className="px-6 py-3 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-black text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <Save className="w-5 h-5" />
            <span>حفظ جميع الإعدادات وتطبيقها فوراً</span>
          </button>
        </div>
      </form>
      )}


      {/* License Management - nested inside System Settings */}
      {activeSection === 'license' && userRole === 'admin' && (
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm dark:shadow-lg app-card-surface space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-[#7C3AED]/10 dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#7C3AED] dark:text-[#00D878]"><KeyRound className="w-6 h-6" /></div>
              <div><h3 className="font-black text-base text-[#1E293B] dark:text-[#FFFFFF]">معلومات ترخيص البرنامج</h3><p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">حالة الترخيص المرتبط بهذا الجهاز</p></div>
            </div>
            <button type="button" onClick={() => void loadLicenseStatus()} disabled={licenseLoading} className="px-4 py-2 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"><RefreshCw className={licenseLoading ? 'w-4 h-4 animate-spin text-[#3156C9] dark:text-[#00D878]' : 'w-4 h-4 text-[#3156C9] dark:text-[#00D878]'} /> تحديث الحالة</button>
          </div>
          {licenseLoading && <p className="text-sm text-[#64748B] dark:text-[#A3A3A3]">جارٍ قراءة معلومات الترخيص...</p>}
          {licenseMessage && <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-[#D69B42] text-sm">{licenseMessage}</div>}
          {licenseStatus && (() => {
            const isTrial = licenseStatus.licenseType === 'trial' || licenseStatus.edition === 'trial';
            const isPermanent = !isTrial && (licenseStatus.licenseType === 'permanent' || licenseStatus.edition === 'perpetual' || licenseStatus.activated);
            const isExpired = Boolean(licenseStatus.expired);
            const statusBadgeClass = licenseStatus.activated
              ? 'px-3 py-1 rounded-full text-xs font-black bg-emerald-500/10 text-emerald-600 dark:text-[#00D878] border border-emerald-500/30 dark:border-[#00D878]/30'
              : isExpired
              ? 'px-3 py-1 rounded-full text-xs font-black bg-rose-500/10 text-rose-600 dark:text-[#E35D6A] border border-rose-500/30 dark:border-[#E35D6A]/30'
              : 'px-3 py-1 rounded-full text-xs font-black bg-amber-500/10 text-amber-700 dark:text-[#D69B42] border border-amber-500/30 dark:border-[#D69B42]/30';
            const statusBadgeLabel = licenseStatus.activated
              ? 'نشط'
              : isExpired
              ? 'منتهٍ'
              : 'غير مفعّل';
            const statusSubtitle = isTrial
              ? licenseStatus.activated
                ? `فترة تجريبية نشطة (يتبقى ${formatDisplayNumber(licenseStatus.remainingDays ?? 0, settings.numeralStyle, '0')} يوم)`
                : isExpired
                ? 'انتهت الفترة التجريبية لهذا الجهاز'
                : 'ترخيص تجريبي غير نشط'
              : isPermanent
              ? 'ترخيص دائم لهذا الجهاز'
              : 'يحتاج إلى إصدار ترخيص';

            return <>
              <div className="flex items-center gap-2">
                <span className={statusBadgeClass}>{statusBadgeLabel}</span>
                <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">{statusSubtitle}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">اسم المدرسة</p>
                  <p className="font-bold text-sm">{formData.schoolName || 'غير محدد'}</p>
                </div>
                <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">نوع الترخيص</p>
                  <p className="font-bold text-sm">
                    {isTrial
                      ? `تجريبي${licenseStatus.durationDays ? ` (${formatDisplayNumber(licenseStatus.durationDays, settings.numeralStyle)} يوم)` : ''}`
                      : isPermanent
                      ? 'دائم'
                      : 'لا يوجد ترخيص'}
                  </p>
                </div>
                <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">حالة الترخيص</p>
                  <p className="font-bold text-sm">{statusBadgeLabel}</p>
                </div>
                {isTrial && (
                  <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                    <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">عدد الأيام المتبقية</p>
                    <p className={`font-black text-sm ${isExpired ? 'text-rose-600 dark:text-[#E35D6A]' : 'text-[#3156C9] dark:text-[#00D878]'}`}>
                      {isExpired
                        ? `${formatDisplayNumber(0, settings.numeralStyle, '0')} يوم (منتهٍ)`
                        : `${formatDisplayNumber(licenseStatus.remainingDays ?? 0, settings.numeralStyle, '0')} يوم`}
                    </p>
                  </div>
                )}
                {isTrial && (
                  <>
                    <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                      <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">تاريخ بدء التجربة</p>
                      <p className="font-bold text-sm">{licenseStatus.trialStartedAt ? new Date(licenseStatus.trialStartedAt).toLocaleString('ar-IQ') : 'غير متاح'}</p>
                    </div>
                    <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                      <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">تاريخ انتهاء التجربة</p>
                      <p className="font-bold text-sm">{licenseStatus.expiresAt ? new Date(licenseStatus.expiresAt).toLocaleString('ar-IQ') : 'غير متاح'}</p>
                    </div>
                  </>
                )}
                <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] sm:col-span-2">
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">رمز الجهاز</p>
                  <div className="flex items-center gap-2">
                    <code dir="ltr" className="flex-1 text-left break-all font-mono font-bold text-sm">{licenseStatus.deviceCode || 'غير متاح'}</code>
                    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(licenseStatus.deviceCode); setLicenseMessage('تم نسخ رمز الجهاز.'); } catch { setLicenseMessage('تعذر نسخ الرمز؛ يمكنك تحديده ونسخه يدوياً.'); } }} className="p-2 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white hover:bg-[#EDF1F7] text-[#334155] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer" title="نسخ رمز الجهاز"><Copy className="w-4 h-4" /></button>
                  </div>
                </div>
                {(licenseStatus.activated || isTrial) && (
                  <>
                    <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                      <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">رقم الترخيص</p>
                      <code dir="ltr" className="text-xs break-all">{licenseStatus.licenseId || 'غير متاح'}</code>
                    </div>
                    <div className="rounded-xl p-4 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                      <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-2">تاريخ الإصدار</p>
                      <p className="font-bold text-sm">{licenseStatus.issuedAt ? new Date(licenseStatus.issuedAt).toLocaleString('ar-IQ') : 'غير متاح'}</p>
                    </div>
                  </>
                )}
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] leading-6">السيريال الكامل لا يُعرض في هذه الصفحة حالياً؛ هذه الصفحة مخصصة لمراجعة حالة الترخيص وبيانات الجهاز. تبقى عملية التفعيل من شاشة التفعيل عند بدء التشغيل.</p>
            </>;
          })()}
        </div>
      )}

      {/* Administrative Decision Settings */}
      {activeSection === 'ministerial' && <AdminDecisionSettingsSection currentAcademicYearId={currentAcademicYearId} />}

      {/* 6. System Access Code & Security Section */}
      {activeSection === 'security' && userRole === 'admin' && (
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-6 shadow-sm app-card-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878]">
                <KeyRound className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF] flex flex-wrap items-center gap-2">
                  <span>رمز الدخول والأمان للنظام</span>
                  {db.isAccessCodeConfigured() ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878]">
                      مفعّل ومحفوظ في قاعدة SQLite
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#D69B42]/10 dark:bg-[#D69B42]/10 border border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42]">
                      بانتظار الإعداد
                    </span>
                  )}
                </h3>
                
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setAccessCodeError(null);
                setAccessCodeSuccess(null);
                setNewAccessCode('');
                setConfirmNewAccessCode('');
                setIsAccessCodeModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#EDF1F7] dark:bg-[#080808] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <KeyRound className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
              <span>تحديث رمز الدخول</span>
            </button>
          </div>
        </div>
      )}

      {/* Access Code Update Modal */}
      <AnimatePresence>
      {isAccessCodeModalOpen && (
        <MotionModal
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs"
          panelClassName="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] p-6 shadow-2xl text-[#1E293B] dark:text-[#FFFFFF]"
          onBackdropClick={() => setIsAccessCodeModalOpen(false)}
        >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#242424]">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">تحديث رمز الدخول للنظام</h4>
                  
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAccessCodeModalOpen(false)}
                className="text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {accessCodeSuccess && (
              <div className="mb-4 p-3 rounded-xl bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{accessCodeSuccess}</span>
              </div>
            )}

            {accessCodeError && (
              <div className="mb-4 p-3 rounded-xl bg-[#E35D6A]/10 dark:bg-[#E35D6A]/10 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{accessCodeError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateAccessCode} className="flex flex-col gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1">
                  رمز الدخول الجديد (4 خانات على الأقل)
                </label>
                <input
                  type={showAccessCode ? 'text' : 'password'}
                  required
                  value={newAccessCode}
                  onChange={(e) => setNewAccessCode(e.target.value)}
                  placeholder="أدخل رمز الدخول الجديد"
                  className="w-full h-10 px-3 text-xs font-mono font-bold tracking-widest rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1">
                  تأكيد رمز الدخول الجديد
                </label>
                <input
                  type={showAccessCode ? 'text' : 'password'}
                  required
                  value={confirmNewAccessCode}
                  onChange={(e) => setConfirmNewAccessCode(e.target.value)}
                  placeholder="أعد إدخال الرمز للتأكيد"
                  className="w-full h-10 px-3 text-xs font-mono font-bold tracking-widest rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="showCodeCheck"
                  checked={showAccessCode}
                  onChange={(e) => setShowAccessCode(e.target.checked)}
                  className="rounded accent-[#3156C9] dark:accent-[#00D878]"
                />
                <label htmlFor="showCodeCheck" className="text-xs text-[#475569] dark:text-[#A3A3A3] select-none cursor-pointer">
                  إظهار الرمز أثناء الكتابة
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 mt-2 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
                <MotionButton
                  type="button"
                  onClick={() => setIsAccessCodeModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] cursor-pointer"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  disabled={isAccessCodeLoading}
                  className="px-5 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isAccessCodeLoading ? (
                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>حفظ الرمز في SQLite</span>
                    </>
                  )}
                </MotionButton>
              </div>
            </form>
        </MotionModal>
      )}
      </AnimatePresence>

      {/* 7. User Accounts & Access Control (Admin-Only Section) */}
      {activeSection === 'users' && userRole === 'admin' && (
        <UserManagementSection
          currentUserId={currentUserId || ''}
          section="users"
          autoEditRequest={pendingUserEdit}
          onAutoEditHandled={() => setPendingUserEdit(null)}
        />
      )}
      {activeSection === 'email' && userRole === 'admin' && (
        <UserManagementSection currentUserId={currentUserId || ''} section="email" />
      )}
      {activeSection === 'updates' && userRole === 'admin' && (
        <UpdatesSettingsSection
          externalState={updaterState}
          onStateUpdated={onUpdaterStateChange}
        />
      )}
    </div>
  );
};
