import React, { Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ActiveTab, AcademicYear, AuthSession, LicenseStatus, SettingsNavigationRequest, UpdaterState } from './types';
import { pageTransitionVariants } from './motion/tokens';
import { db, DatabaseState } from './services/storage';
import { authService } from './services/auth';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { setActiveNumeralStyle } from './utils/numberFormat';
import { LoginView } from './components/Auth/LoginView';
import { LicenseActivationView } from './components/Auth/LicenseActivationView';
import { SetupWizard } from './components/Auth/SetupWizard';
import { ForceChangePasswordModal } from './components/Auth/ForceChangePasswordModal';
import { MissingAdminEmailModal } from './components/Auth/MissingAdminEmailModal';
import { AccountSettingsModal } from './components/Auth/AccountSettingsModal';
import { shouldPromptMissingAdminEmail } from './utils/adminEmail';
import { UpdateNotificationModal } from './components/Updates/UpdateNotificationModal';
import { shouldShowUpdateNotification } from './utils/updateNotificationVisibility';
import {
  ThemeMode,
  ThemeStyle,
  THEME_STORAGE_KEYS,
  normalizeThemeMode,
  normalizeThemeStyle,
  resolveThemeStyleForMode,
} from './theme/themeTokens';


// Heavy feature screens are loaded only when their route is first opened.
const DashboardView = React.lazy(() => import('./components/Dashboard/DashboardView').then((module) => ({ default: module.DashboardView })));
const GradeEntryView = React.lazy(() => import('./components/GradeEntry/GradeEntryView').then((module) => ({ default: module.GradeEntryView })));
const DecisionMarksView = React.lazy(() => import('./components/Exemption/DecisionMarksView').then((module) => ({ default: module.DecisionMarksView })));
const ResultsView = React.lazy(() => import('./components/Results/ResultsView').then((module) => ({ default: module.ResultsView })));
const ExemptionView = React.lazy(() => import('./components/Exemption/ExemptionView').then((module) => ({ default: module.ExemptionView })));
const GeneralExemptionPredictionView = React.lazy(() => import('./components/Exemption/GeneralExemptionPredictionView').then((module) => ({ default: module.GeneralExemptionPredictionView })));
const ReportsView = React.lazy(() => import('./components/Reports/ReportsView').then((module) => ({ default: module.ReportsView })));
const AdminGradeCardView = React.lazy(() => import('./components/AdminCard/AdminGradeCardView').then((module) => ({ default: module.AdminGradeCardView })));
const TeacherGradeRecordView = React.lazy(() => import('./components/TeacherGradeRecord/TeacherGradeRecordView').then((module) => ({ default: module.TeacherGradeRecordView })));
const YearsManagement = React.lazy(() => import('./components/Management/YearsManagement').then((module) => ({ default: module.YearsManagement })));
const ClassesManagement = React.lazy(() => import('./components/Management/ClassesManagement').then((module) => ({ default: module.ClassesManagement })));
const StudentsManagement = React.lazy(() => import('./components/Management/StudentsManagement').then((module) => ({ default: module.StudentsManagement })));
const SubjectsManagement = React.lazy(() => import('./components/Management/SubjectsManagement').then((module) => ({ default: module.SubjectsManagement })));
const TeachersManagement = React.lazy(() => import('./components/Management/TeachersManagement').then((module) => ({ default: module.TeachersManagement })));
const BackupRestoreView = React.lazy(() => import('./components/Backup/BackupRestoreView').then((module) => ({ default: module.BackupRestoreView })));
const SettingsView = React.lazy(() => import('./components/Settings/SettingsView').then((module) => ({ default: module.SettingsView })));
const CertificateTemplateView = React.lazy(() => import('./components/CertificateTemplate/CertificateTemplateView').then((module) => ({ default: module.CertificateTemplateView })));
const ExamSlipsView = React.lazy(() => import('./components/ExamSlips/ExamSlipsView').then((module) => ({ default: module.ExamSlipsView })));
const StudentPromotionView = React.lazy(() => import('./components/Management/StudentPromotionView').then((module) => ({ default: module.StudentPromotionView })));
const MinisterialEligibilityView = React.lazy(() => import('./components/MinisterialEligibility/MinisterialEligibilityView').then((module) => ({ default: module.MinisterialEligibilityView })));
const SystemActivityLogsView = React.lazy(() => import('./components/ActivityLogs/SystemActivityLogsView').then((module) => ({ default: module.SystemActivityLogsView })));
const SubjectPassRatesView = React.lazy(() => import('./components/Analytics/SubjectPassRatesView').then((module) => ({ default: module.SubjectPassRatesView })));
const TermComparisonView = React.lazy(() => import('./components/Analytics/TermComparisonView').then((module) => ({ default: module.TermComparisonView })));
const TeacherWorkspaceView = React.lazy(() => import('./components/Teacher/TeacherWorkspaceView').then((module) => ({ default: module.TeacherWorkspaceView })));

export default function App() {
  // Database reactive state
  const [dbState, setDbState] = useState<DatabaseState>(() => db.getState());

  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(() =>
    window.electronAPI?.isElectron
      ? null
      : { activated: true, deviceCode: '', licenseType: 'permanent', edition: 'perpetual' }
  );
  const licenseActivated = licenseStatus === null ? null : Boolean(licenseStatus.activated);

  // Setup Required status
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  // Authentication session state
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    authService.getCurrentSession()
  );
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isMissingEmailModalOpen, setIsMissingEmailModalOpen] = useState(false);
  const [settingsNavigationRequest, setSettingsNavigationRequest] = useState<SettingsNavigationRequest | null>(null);
  const checkedMissingEmailSessionKeyRef = useRef<string | null>(null);

  // Active Tab state (defaults to dashboard upon login)
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activityLogsRevision, setActivityLogsRevision] = useState<number>(() => db.getActivityLogsRevision());
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const startupUpdateCheckRef = useRef(false);

  // Sidebar collapse state with localStorage persistence
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('school_app_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('school_app_sidebar_collapsed', String(next));
      } catch (e) {
        console.warn('Failed to save sidebar state to localStorage', e);
      }
      return next;
    });
  }, []);

  // Appearance preferences: preserve the existing Classic theme as the default.
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEYS.mode));
    } catch {
      return 'dark';
    }
  });
  const [themeStyle, setThemeStyle] = useState<ThemeStyle>(() => {
    try {
      const savedMode = normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEYS.mode));
      const savedStyle = normalizeThemeStyle(localStorage.getItem(THEME_STORAGE_KEYS.style));
      return resolveThemeStyleForMode(savedMode, savedStyle);
    } catch {
      return 'classic';
    }
  });

  // Apply appearance globally so login, admin, teacher workspace and dialogs stay in sync.
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEYS.mode, theme);
      localStorage.setItem(THEME_STORAGE_KEYS.style, themeStyle);
    } catch (e) {
      console.warn('Failed to persist appearance preferences', e);
    }
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('blue-trade', themeStyle === 'blue-trade');
    root.classList.toggle('slate-emerald', themeStyle === 'slate-emerald');
    root.classList.toggle('school-absence', theme === 'light' && themeStyle === 'school-absence');
  }, [theme, themeStyle]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      if (next === 'dark' && themeStyle === 'school-absence') {
        setThemeStyle('slate-emerald');
      }
      return next;
    });
  }, [themeStyle]);

  const handleSelectAppearance = useCallback((nextTheme: ThemeMode, nextStyle: ThemeStyle) => {
    setTheme(nextTheme);
    setThemeStyle(resolveThemeStyleForMode(nextTheme, nextStyle));
  }, []);

  // Offline license verification happens before showing authentication or school data.
  useEffect(() => {
    if (!window.electronAPI?.isElectron) return;
    let active = true;

    const refreshLicenseStatus = () => {
      window.electronAPI?.license.getStatus()
        .then((status) => {
          if (!active) return;
          setLicenseStatus(status);
          if (!status.activated) {
            authService.logout();
            setAuthSession(null);
          }
        })
        .catch(() => {
          if (!active) return;
          setLicenseStatus({ activated: false, deviceCode: '', error: 'تعذر التحقق من حالة الترخيص.' });
        });
    };

    refreshLicenseStatus();

    const unsubStatus = window.electronAPI.license.onStatusChanged?.((nextStatus) => {
      if (!active) return;
      setLicenseStatus(nextStatus);
      if (!nextStatus.activated) {
        authService.logout();
        setAuthSession(null);
      }
    });

    const handleFocus = () => refreshLicenseStatus();
    window.addEventListener('focus', handleFocus);

    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      if (typeof unsubStatus === 'function') unsubStatus();
    };
  }, []);

  // Check setup status
  useEffect(() => {
    const checkSetup = async () => {
      await db.whenReady();
      const err = db.getDbError();
      if (err) {
        setDbError(err);
        return;
      }
      const status = await authService.getSetupStatus();
      setSetupRequired(status.setupRequired);
    };
    checkSetup();
  }, [authSession]);

  const lastChannelRevisionsRef = useRef(db.getChannelRevisions());

  // Subscribe to real-time database changes and clone only collections whose channel revision changed
  useEffect(() => {
    const unsubscribe = db.subscribe(() => {
      const prevRevs = lastChannelRevisionsRef.current;
      const nextRevs = db.getChannelRevisions();
      lastChannelRevisionsRef.current = nextRevs;

      const currentState = db.getState();
      setDbState((prevState) => ({
        ...currentState,
        students: nextRevs.students !== prevRevs.students ? [...currentState.students] : prevState.students,
        classes: nextRevs.classes !== prevRevs.classes ? [...currentState.classes] : prevState.classes,
        sections: nextRevs.sections !== prevRevs.sections ? [...currentState.sections] : prevState.sections,
        subjects: nextRevs.subjects !== prevRevs.subjects ? [...currentState.subjects] : prevState.subjects,
        academicYears:
          nextRevs.academicYears !== prevRevs.academicYears
            ? [...currentState.academicYears]
            : prevState.academicYears,
        settings:
          nextRevs.settings !== prevRevs.settings
            ? currentState.settings
            : prevState.settings,
      }));
      const nextLogRev = db.getActivityLogsRevision();
      setActivityLogsRevision((prev) => (prev === nextLogRev ? prev : nextLogRev));
    });
    return () => { unsubscribe(); };
  }, []);

  // Keep global numeral style synchronized with persisted settings
  useEffect(() => {
    setActiveNumeralStyle(dbState.settings.numeralStyle);
  }, [dbState.settings.numeralStyle]);

  // Refresh administrator data immediately when a teacher saves grades through the LAN portal.
  useEffect(() => {
    if (!authSession || authSession.user.role === 'teacher' || !window.electronAPI?.db?.onTeacherGradesUpdated) return;
    return window.electronAPI.db.onTeacherGradesUpdated((change) => {
      void db.applyRemoteGradeUpdate(change).catch((error) => {
        console.error('Failed to refresh grades after a teacher LAN update:', error);
      });
    });
  }, [authSession?.user.id, authSession?.user.role]);

  // Subscribe to auth session changes
  useEffect(() => {
    const unsubAuth = authService.subscribe((sess) => {
      setAuthSession(sess ? { ...sess } : null);
    });
    return () => unsubAuth();
  }, []);

  // Load administrator data only after an authenticated session is established.
  // Teacher sessions are handled by the dedicated, assignment-scoped IPC endpoint.
  useEffect(() => {
    if (!authSession) return;
    if (authSession.user.role === 'teacher') {
      db.clearAdminDataForTeacher();
      return;
    }
    void db.ensureLoadedForSession(authSession.user.id, authSession.user.role).catch((error) => {
      console.error('Failed to refresh authenticated database state:', error);
    });
  }, [authSession?.user.id, authSession?.user.role]);

  // Updater subscription and silent startup check for authenticated administrator sessions
  useEffect(() => {
    if (!window.electronAPI?.isElectron || !window.electronAPI?.updater) return;
    if (!licenseActivated || !authSession || authSession.user.role !== 'admin' || authSession.user.mustChangePassword) return;

    const updaterApi = window.electronAPI.updater;
    const unsub = updaterApi.onStatusChanged((nextState) => {
      setUpdaterState(nextState);
      if (
        nextState.updateAvailable &&
        !nextState.sessionDismissed &&
        !nextState.isOfflineFallback &&
        (nextState.status === 'awaiting_confirmation' || nextState.status === 'ready_to_install')
      ) {
        setIsUpdateModalOpen(true);
      }
    });

    void updaterApi.getState().then((initialState) => {
      if (initialState) {
        setUpdaterState(initialState);
        if (initialState.updateAvailable && !initialState.sessionDismissed && !initialState.isOfflineFallback && initialState.mandatory && initialState.graceExpired) {
          setIsUpdateModalOpen(true);
        }
      }
    }).catch(() => {});

    if (!startupUpdateCheckRef.current) {
      startupUpdateCheckRef.current = true;
      const timer = setTimeout(() => {
        void updaterApi.checkForUpdates({ manual: false }).then((res) => {
          if (res?.state) {
            setUpdaterState(res.state);
            if (
              res.state.updateAvailable &&
              !res.state.sessionDismissed &&
              !res.state.isOfflineFallback &&
              (res.state.status === 'awaiting_confirmation' || res.state.status === 'ready_to_install')
            ) {
              setIsUpdateModalOpen(true);
            }
          }
        }).catch(() => {});
      }, 1200);
      return () => {
        clearTimeout(timer);
        unsub();
      };
    }

    return () => {
      unsub();
    };
  }, [licenseActivated, authSession?.user.id, authSession?.user.role, authSession?.user.mustChangePassword]);

  // Protect active grade-entry work from abrupt automatic restart
  useEffect(() => {
    if (!window.electronAPI?.updater?.setUnsavedEdits || !authSession) return;
    void window.electronAPI.updater
      .setUnsavedEdits(activeTab === 'grade_entry' || activeTab === 'teacher_grade_record')
      .catch(() => {});
  }, [activeTab, authSession?.user.id]);

  // Check once per authenticated admin session whether email is missing on legacy account
  useEffect(() => {
    if (!authSession || authSession.user.role !== 'admin' || authSession.user.mustChangePassword) {
      return;
    }
    const sessionKey = `${authSession.user.id}|${authSession.loginTime || ''}`;
    if (checkedMissingEmailSessionKeyRef.current === sessionKey) {
      return;
    }
    checkedMissingEmailSessionKeyRef.current = sessionKey;
    const latestUser = db.getUserById(authSession.user.id);
    const effectiveEmail =
      latestUser && latestUser.email !== undefined ? latestUser.email : authSession.user.email;
    if (
      shouldPromptMissingAdminEmail({
        role: authSession.user.role,
        email: effectiveEmail,
        mustChangePassword: authSession.user.mustChangePassword,
      })
    ) {
      setIsMissingEmailModalOpen(true);
    }
  }, [authSession?.user.id, authSession?.user.role, authSession?.user.mustChangePassword, authSession?.loginTime]);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
  }, []);

  const handleCloseMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const handleToggleMobileMenu = useCallback(() => {
    setIsMobileMenuOpen((prev) => !prev);
  }, []);

  const handleOpenAccountSettings = useCallback(() => {
    setIsAccountModalOpen(true);
  }, []);

  const handleOpenUpdate = useCallback(() => {
    if (shouldShowUpdateNotification(updaterState)) {
      setIsUpdateModalOpen(true);
    }
  }, [updaterState]);

  const handleNavigateToReports = useCallback(() => {
    setActiveTab('reports');
  }, []);

  const handleNavigateToStudents = useCallback(() => {
    setActiveTab('students');
  }, []);

  const handleNavigateToClasses = useCallback(() => {
    setActiveTab('classes');
  }, []);

  const handleLoginSuccess = useCallback((session: AuthSession) => {
    checkedMissingEmailSessionKeyRef.current = null;
    setIsMissingEmailModalOpen(false);
    setAuthSession(session);
    // Explicit requirement: Transition to dashboard (لوحة التحكم), NOT grade_entry!
    setActiveTab('dashboard');
  }, []);

  const handleLogout = useCallback(() => {
    checkedMissingEmailSessionKeyRef.current = null;
    setIsMissingEmailModalOpen(false);
    setSettingsNavigationRequest(null);
    authService.logout();
    setAuthSession(null);
    setIsAccountModalOpen(false);
  }, []);

  const currentYear = useMemo(
    () =>
      dbState.academicYears.find((y: AcademicYear) => y.isCurrent) ||
      dbState.academicYears[0],
    [dbState.academicYears]
  );

  if (licenseActivated === null) {
    return <div className="min-h-dvh flex items-center justify-center bg-[#F4F6FA] dark:bg-[#000000]"><div className="w-10 h-10 border-4 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" /></div>;
  }

  if (!licenseActivated) {
    return (
      <LicenseActivationView
        initialStatus={licenseStatus}
        onActivated={(activatedStatus) => {
          if (activatedStatus) {
            setLicenseStatus(activatedStatus);
          } else {
            window.electronAPI?.license.getStatus().then((status) => setLicenseStatus(status)).catch(() => {});
          }
        }}
      />
    );
  }

  // Database Error View
  if (dbError) {
    return (
      <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#000000] text-[#1E293B] dark:text-[#FFFFFF] flex items-center justify-center p-6 text-center transition-colors duration-200" dir="rtl">
        <div className="max-w-md w-full bg-white dark:bg-[#0D0D0D] border border-[#E35D6A]/40 p-8 rounded-2xl shadow-xl">
          <div className="w-16 h-16 bg-[#E35D6A]/10 border border-[#E35D6A]/30 rounded-full flex items-center justify-center mx-auto mb-6 text-[#E35D6A] text-2xl font-bold">!</div>
          <h1 className="text-xl font-bold text-[#1E293B] dark:text-[#FFFFFF] mb-4">خطأ في تهيئة قاعدة البيانات</h1>
          <p className="text-[#64748B] dark:text-[#A3A3A3] mb-8">{dbError}</p>
          <button 
            onClick={() => window.location.reload()}
            className="w-full bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00BF6A] text-white dark:text-black font-bold py-3 rounded-xl transition-all cursor-pointer"
          >
            إعادة محاولة التشغيل
          </button>
        </div>
      </div>
    );
  }

  // Loading state
  if (setupRequired === null) {
    return (
      <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#000000] flex items-center justify-center transition-colors duration-200">
        <div className="w-10 h-10 border-4 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  // First-run Setup
  if (setupRequired && !authSession) {
    return <SetupWizard />;
  }

  // 1. If not authenticated, render LoginView directly (first launch & subsequent cold starts)
  if (!authSession) {
    return (
      <LoginView
        onLoginSuccess={handleLoginSuccess}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  // Teachers use a separate workspace and never receive administrator state or navigation.
  if (authSession.user.role === 'teacher') {
    return (
      <Suspense fallback={<div className="min-h-dvh flex items-center justify-center text-sm font-bold text-[var(--app-text-muted)]" dir="rtl">جارٍ تحميل مساحة المدرّس...</div>}>
      <TeacherWorkspaceView
        session={authSession}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={handleLogout}
        onSessionUpdated={(user) => {
          setAuthSession((current) => current
            ? { ...current, user: { ...current.user, ...user } }
            : current);
        }}
      />
      </Suspense>
    );
  }

  return (
    <div
      className="min-h-dvh bg-[#F4F6FA] dark:bg-[#000000] text-[#1E293B] dark:text-[#FFFFFF] flex flex-row-reverse transition-colors duration-200 print:bg-white print:text-black print:block"
      dir="rtl"
    >
      {/* Forced Password Change Modal for initial admin login */}
      <AnimatePresence>
        {authSession.user.mustChangePassword && (
          <ForceChangePasswordModal
            key="force-change-password-modal"
            userId={authSession.user.id}
            username={authSession.user.username}
            theme={theme}
            onPasswordChanged={() => {
              const refreshed = authService.getCurrentSession();
              setAuthSession(refreshed ? { ...refreshed } : null);
              setActiveTab('dashboard');
            }}
          />
        )}
      </AnimatePresence>

      {/* Account Settings Modal */}
      <AnimatePresence>
        {isAccountModalOpen && (
          <AccountSettingsModal
            key="account-settings-modal"
            session={authSession}
            isOpen={isAccountModalOpen}
            onClose={() => setIsAccountModalOpen(false)}
            onUserUpdated={() => {
              const refreshed = authService.getCurrentSession();
              setAuthSession(refreshed ? { ...refreshed } : null);
            }}
            theme={theme}
          />
        )}
      </AnimatePresence>

      {/* Legacy Admin Missing Email Reminder Modal (once per login session) */}
      <AnimatePresence>
        {isMissingEmailModalOpen && authSession.user.role === 'admin' && !authSession.user.mustChangePassword && (
          <MissingAdminEmailModal
            key="missing-admin-email-modal"
            onAddEmail={() => {
              setIsMissingEmailModalOpen(false);
              setSettingsNavigationRequest({
                section: 'users',
                editUserId: authSession.user.id,
                focusField: 'email',
                nonce: Date.now(),
              });
              setActiveTab('settings');
            }}
            onLater={() => {
              setIsMissingEmailModalOpen(false);
            }}
          />
        )}
      </AnimatePresence>

      {/* Auto-Update Notification Modal */}
      <AnimatePresence>
        {isUpdateModalOpen && updaterState && authSession.user.role === 'admin' && (
          <UpdateNotificationModal
            key="update-notification-modal"
            state={updaterState}
            isOpen={isUpdateModalOpen}
            isInsideGradeEntry={activeTab === 'grade_entry'}
            onDownload={async () => {
              if (!window.electronAPI?.updater) return;
              const res = await window.electronAPI.updater.downloadUpdate();
              if (res?.state) setUpdaterState(res.state);
            }}
            onDefer={async () => {
              if (!window.electronAPI?.updater) return;
              const res = await window.electronAPI.updater.deferUpdate();
              if (res?.state) setUpdaterState(res.state);
            }}
            onInstall={async (forceBypass) => {
              if (!window.electronAPI?.updater) {
                return { success: false, error: 'واجهة التحديث غير متاحة.' };
              }
              return window.electronAPI.updater.installUpdate({
                forceBypassUnsavedCheck: Boolean(forceBypass),
              });
            }}
            onCloseModalOnly={() => setIsUpdateModalOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Right-aligned Arabic Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        settings={dbState.settings}
        currentYearName={currentYear?.name}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={handleCloseMobileMenu}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        currentUser={authSession.user}
        theme={theme}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col transition-[margin] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isSidebarCollapsed ? 'md:mr-[6.5rem]' : 'md:mr-[19.5rem]'
        } min-h-dvh min-w-0 overflow-x-clip print:m-0 print:p-0 print:w-full print:max-w-none print:overflow-visible`}
      >
        <div className="app-topbar-sticky-wrap no-print sticky top-0 z-30 pt-3 px-3 sm:px-4 md:pr-0 md:pl-3 lg:pl-4 backdrop-blur-xs">
          <Header
            activeTab={activeTab}
            settings={dbState.settings}
            currentYearName={currentYear?.name}
            onToggleMobileMenu={handleToggleMobileMenu}
            updateAvailable={shouldShowUpdateNotification(updaterState)}
            updateVersion={updaterState?.latestVersion ?? undefined}
            updateMandatory={Boolean(updaterState?.mandatory)}
            onOpenUpdate={handleOpenUpdate}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            currentUser={authSession.user}
            onOpenAccountSettings={handleOpenAccountSettings}
            onLogout={handleLogout}
          />
        </div>

        <main className="flex-1 p-4 sm:p-5 md:p-5 lg:p-6 xl:p-8 max-w-7xl w-full mx-auto min-w-0 print:m-0 print:p-0 print:max-w-none print:w-full print:overflow-visible">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              variants={pageTransitionVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="min-w-0 print:transform-none! print:opacity-100!"
            >
          <Suspense fallback={<div className="min-h-[45vh] flex items-center justify-center" dir="rtl"><div className="flex items-center gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-card)] px-5 py-4 text-sm font-bold text-[var(--app-text-muted)] shadow-sm"><span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" /> جارٍ تحميل القسم...</div></div>}>
          {activeTab === 'dashboard' && (
            <DashboardView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              users={dbState.users || []}
              settings={dbState.settings}
              decisionGrants={dbState.decisionGrants}
              ministerialEligibilitySettings={dbState.ministerialEligibilitySettings}
              ministerialAssistanceGrants={dbState.ministerialAssistanceGrants}
              activityLogsRevision={activityLogsRevision}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'grade_entry' && (
            <GradeEntryView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
              ministerialEligibilitySettings={dbState.ministerialEligibilitySettings}
              ministerialAssistanceGrants={dbState.ministerialAssistanceGrants}
              onNavigateToReports={handleNavigateToReports}
            />
          )}

          {activeTab === 'decision_marks' && (
            <DecisionMarksView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'results' && (
            <ResultsView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'subject_pass_rates' && (
            <SubjectPassRatesView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
              decisionGrants={dbState.decisionGrants}
              ministerialEligibilitySettings={dbState.ministerialEligibilitySettings}
              ministerialAssistanceGrants={dbState.ministerialAssistanceGrants}
            />
          )}

          {activeTab === 'term_comparison' && (
            <TermComparisonView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
              decisionGrants={dbState.decisionGrants}
              ministerialEligibilitySettings={dbState.ministerialEligibilitySettings}
              ministerialAssistanceGrants={dbState.ministerialAssistanceGrants}
            />
          )}

          {activeTab === 'exemption' && (
            <ExemptionView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'exemption_prediction' && (
            <GeneralExemptionPredictionView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'admin_grade_card' && (
            <AdminGradeCardView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'teacher_grade_record' && (
            <TeacherGradeRecordView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'certificate_template' && (
            <CertificateTemplateView
              settings={dbState.settings}
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              students={dbState.students}
            />
          )}

          {activeTab === 'exam_slips' && (
            <ExamSlipsView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
            />
          )}

          {activeTab === 'student_promotion' && (
            <StudentPromotionView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
              onNavigateToStudents={handleNavigateToStudents}
            />
          )}

          {activeTab === 'ministerial_eligibility' && (
            <MinisterialEligibilityView
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              subjects={dbState.subjects}
              students={dbState.students}
              grades={dbState.grades}
              settings={dbState.settings}
              ministerialAssistanceGrants={dbState.ministerialAssistanceGrants || {}}
              onNavigateToClasses={handleNavigateToClasses}
              getMinisterialEligibilitySettings={(ay, cl) => db.getMinisterialEligibilitySettings(ay, cl)}
              saveMinisterialEligibilitySettings={(s) => db.saveMinisterialEligibilitySettings(s)}
              onApplyAssistance={(params) => db.applyMinisterialAssistanceGrant(params)}
              onRevokeAssistance={(grantId) => db.revokeMinisterialAssistanceGrant(grantId)}
            />
          )}

          {activeTab === 'years' && (
            <YearsManagement years={dbState.academicYears} />
          )}

          {activeTab === 'classes' && (
            <ClassesManagement
              classes={dbState.classes}
              sections={dbState.sections}
              students={dbState.students}
              subjects={dbState.subjects}
              grades={dbState.grades}
              academicYears={dbState.academicYears}
            />
          )}

          {activeTab === 'students' && (
            <StudentsManagement
              students={dbState.students}
              classes={dbState.classes}
              sections={dbState.sections}
              academicYears={dbState.academicYears}
              onNavigateToPromotion={() => setActiveTab('student_promotion')}
            />
          )}

          {activeTab === 'teachers_management' && authSession.user.role === 'admin' && (
            <TeachersManagement classes={dbState.classes} sections={dbState.sections} subjects={dbState.subjects} academicYears={dbState.academicYears} users={dbState.users || []} />
          )}

          {activeTab === 'subjects' && (
            <SubjectsManagement
              subjects={dbState.subjects}
              classes={dbState.classes}
              academicYears={dbState.academicYears}
            />
          )}

          {activeTab === 'activity_logs' && (
            <SystemActivityLogsView
              users={dbState.users || []}
              refreshTrigger={activityLogsRevision}
            />
          )}

          {activeTab === 'backup' && <BackupRestoreView />}

          {activeTab === 'settings' && (
            <SettingsView
              settings={dbState.settings}
              currentUserId={authSession.user.id}
              userRole={authSession.user.role}
              currentAcademicYearId={currentYear?.id}
              updaterState={updaterState}
              onUpdaterStateChange={(nextState) => setUpdaterState(nextState)}
              theme={theme}
              themeStyle={themeStyle}
              onSelectAppearance={handleSelectAppearance}
              navigationRequest={settingsNavigationRequest}
              onNavigationRequestHandled={() => setSettingsNavigationRequest(null)}
            />
          )}
          </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
