import React, { useState, useEffect } from 'react';
import { ActiveTab, AcademicYear, AuthSession } from './types';
import { db, DatabaseState } from './services/storage';
import { authService } from './services/auth';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { DashboardView } from './components/Dashboard/DashboardView';
import { GradeEntryView } from './components/GradeEntry/GradeEntryView';
import { DecisionMarksView } from './components/Exemption/DecisionMarksView';
import { ResultsView } from './components/Results/ResultsView';
import { ExemptionView } from './components/Exemption/ExemptionView';
import { GeneralExemptionPredictionView } from './components/Exemption/GeneralExemptionPredictionView';
import { ReportsView } from './components/Reports/ReportsView';
import { AdminGradeCardView } from './components/AdminCard/AdminGradeCardView';
import { YearsManagement } from './components/Management/YearsManagement';
import { ClassesManagement } from './components/Management/ClassesManagement';
import { StudentsManagement } from './components/Management/StudentsManagement';
import { SubjectsManagement } from './components/Management/SubjectsManagement';
import { TeachersManagement } from './components/Management/TeachersManagement';
import { BackupRestoreView } from './components/Backup/BackupRestoreView';
import { SettingsView } from './components/Settings/SettingsView';
import { CertificateTemplateView } from './components/CertificateTemplate/CertificateTemplateView';
import { StudentPromotionView } from './components/Management/StudentPromotionView';
import { LoginView } from './components/Auth/LoginView';
import { SetupWizard } from './components/Auth/SetupWizard';
import { ForceChangePasswordModal } from './components/Auth/ForceChangePasswordModal';
import { AccountSettingsModal } from './components/Auth/AccountSettingsModal';
import { MinisterialEligibilityView } from './components/MinisterialEligibility/MinisterialEligibilityView';
import { SystemActivityLogsView } from './components/ActivityLogs/SystemActivityLogsView';
import { SubjectPassRatesView } from './components/Analytics/SubjectPassRatesView';
import { TermComparisonView } from './components/Analytics/TermComparisonView';

export default function App() {
  // Database reactive state
  const [dbState, setDbState] = useState<DatabaseState>(() => db.getState());

  // Setup Required status
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  // Authentication session state
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    authService.getCurrentSession()
  );
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);

  // Active Tab state (defaults to dashboard upon login)
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activityLogsRevision, setActivityLogsRevision] = useState<number>(() => db.getActivityLogsRevision());

  // Sidebar collapse state with localStorage persistence
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('school_app_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('school_app_sidebar_collapsed', String(next));
      } catch (e) {
        console.warn('Failed to save sidebar state to localStorage', e);
      }
      return next;
    });
  };

  // Theme state with localStorage persistence (Default: 'dark')
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('school_app_theme');
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch (e) {
      console.warn('Failed to load theme from localStorage', e);
    }
    return 'dark';
  });

  // Apply theme class to document element and persist
  useEffect(() => {
    try {
      localStorage.setItem('school_app_theme', theme);
      if (theme === 'light') {
        document.documentElement.classList.add('light');
        document.documentElement.classList.remove('dark');
      } else {
        document.documentElement.classList.add('dark');
        document.documentElement.classList.remove('light');
      }
    } catch (e) {
      console.warn(e);
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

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

  // Subscribe to real-time database changes
  useEffect(() => {
    const unsubscribe = db.subscribe(() => {
      const currentState = db.getState();
      setDbState({
        ...currentState,
        grades: { ...currentState.grades },
        students: [...currentState.students],
        classes: [...currentState.classes],
        sections: [...currentState.sections],
        subjects: [...currentState.subjects],
        academicYears: [...currentState.academicYears],
        systemNotifications: [...(currentState.systemNotifications || [])],
      });
      setActivityLogsRevision(db.getActivityLogsRevision());
    });
    return () => { unsubscribe(); };
  }, []);

  // Keep live system notifications synchronized with database changes without creating duplicates
  useEffect(() => {
    if (setupRequired === null) return;
    const timer = setTimeout(() => {
      db.syncSystemNotifications(true);
    }, 200);
    return () => clearTimeout(timer);
  }, [
    setupRequired,
    dbState.academicYears,
    dbState.classes,
    dbState.sections,
    dbState.subjects,
    dbState.students,
    dbState.grades,
    dbState.settings,
    dbState.ministerialEligibilitySettings,
    dbState.ministerialAssistanceGrants,
  ]);

  // Subscribe to auth session changes
  useEffect(() => {
    const unsubAuth = authService.subscribe((sess) => {
      setAuthSession(sess ? { ...sess } : null);
    });
    return () => unsubAuth();
  }, []);

  const handleLoginSuccess = (session: AuthSession) => {
    setAuthSession(session);
    // Explicit requirement: Transition to dashboard (لوحة التحكم), NOT grade_entry!
    setActiveTab('dashboard');
  };

  const handleLogout = () => {
    authService.logout();
    setAuthSession(null);
    setIsAccountModalOpen(false);
  };

  // Database Error View
  if (dbError) {
    return (
      <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#111C2A] text-[#1E293B] dark:text-[#E2E8F0] flex items-center justify-center p-6 text-center transition-colors duration-200" dir="rtl">
        <div className="max-w-md w-full bg-white dark:bg-[#1C2939] border border-[#E35D6A]/40 p-8 rounded-2xl shadow-xl">
          <div className="w-16 h-16 bg-[#E35D6A]/10 border border-[#E35D6A]/30 rounded-full flex items-center justify-center mx-auto mb-6 text-[#E35D6A] text-2xl font-bold">!</div>
          <h1 className="text-xl font-bold text-[#1E293B] dark:text-[#E2E8F0] mb-4">خطأ في تهيئة قاعدة البيانات</h1>
          <p className="text-[#64748B] dark:text-[#A8B5C7] mb-8">{dbError}</p>
          <button 
            onClick={() => window.location.reload()}
            className="w-full bg-[#3156C9] hover:bg-[#2749B0] dark:hover:bg-[#3979E6] text-white font-bold py-3 rounded-xl transition-all cursor-pointer"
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
      <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#111C2A] flex items-center justify-center transition-colors duration-200">
        <div className="w-10 h-10 border-4 border-[#3156C9] dark:border-[#60A5FA] border-t-transparent rounded-full animate-spin"></div>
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

  const currentYear =
    dbState.academicYears.find((y: AcademicYear) => y.isCurrent) ||
    dbState.academicYears[0];

  // Teacher accounts are authenticated now, but the teacher workspace belongs to a later phase.
  // Never render the administrator dashboard or its navigation for a teacher session.
  if (authSession.user.role === 'teacher') {
    return (
      <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#111C2A] text-[#1E293B] dark:text-[#E2E8F0] flex items-center justify-center p-5" dir="rtl">
        {authSession.user.mustChangePassword && (
          <ForceChangePasswordModal
            userId={authSession.user.id}
            username={authSession.user.username}
            theme={theme}
            onPasswordChanged={() => {
              const refreshed = authService.getCurrentSession();
              setAuthSession(refreshed ? { ...refreshed } : null);
            }}
          />
        )}
        <section className="w-full max-w-lg rounded-2xl border border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939] p-7 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#3156C9]/10 text-[#3156C9] dark:text-[#60A5FA]">
            <span className="text-2xl font-black">م</span>
          </div>
          <h1 className="text-xl font-black">مرحباً، {authSession.user.username}</h1>
          <p className="mt-2 text-sm leading-7 text-[#64748B] dark:text-[#A8B5C7]">
            تم تسجيل الدخول إلى حساب المدرس بنجاح. مساحة عمل المدرس وإدخال الدرجات ستُضاف في مرحلة مستقلة.
            لا يمكن لهذا الحساب فتح لوحة تحكم الإدارة أو بيانات المدرسين الآخرين.
          </p>
          <button type="button" onClick={handleLogout} className="mt-6 rounded-xl bg-[#3156C9] px-5 py-2.5 text-sm font-bold text-white">
            تسجيل الخروج
          </button>
        </section>
      </div>
    );
  }

  return (
    <div
      className="min-h-dvh bg-[#F4F6FA] dark:bg-[#111C2A] text-[#1E293B] dark:text-[#E2E8F0] flex flex-row-reverse transition-colors duration-200 print:bg-white print:text-black print:block"
      dir="rtl"
    >
      {/* Forced Password Change Modal for initial admin login */}
      {authSession.user.mustChangePassword && (
        <ForceChangePasswordModal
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

      {/* Account Settings Modal */}
      {isAccountModalOpen && (
        <AccountSettingsModal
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

      {/* Right-aligned Arabic Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        settings={dbState.settings}
        currentYearName={currentYear?.name}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        currentUser={authSession.user}
        onOpenAccountSettings={() => setIsAccountModalOpen(true)}
        onLogout={handleLogout}
        theme={theme}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col transition-all duration-200 ease-in-out ${
          isSidebarCollapsed ? 'md:mr-20' : 'md:mr-72'
        } min-h-dvh overflow-x-hidden print:m-0 print:p-0 print:w-full print:max-w-none print:overflow-visible`}
      >
        <Header
          activeTab={activeTab}
          settings={dbState.settings}
          currentYearName={currentYear?.name}
          onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          onNavigateToBackup={() => setActiveTab('backup')}
          onNavigate={(tab) => setActiveTab(tab)}
          notifications={dbState.systemNotifications || []}
          onMarkNotificationRead={(id) => db.markNotificationAsRead(id)}
          onMarkAllNotificationsRead={() => db.markAllNotificationsAsRead()}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          currentUser={authSession.user}
          onOpenAccountSettings={() => setIsAccountModalOpen(true)}
          onLogout={handleLogout}
        />

        <main className="flex-1 p-4 sm:p-5 md:p-5 lg:p-6 xl:p-8 max-w-7xl w-full mx-auto min-w-0 print:m-0 print:p-0 print:max-w-none print:w-full print:overflow-visible">
          {activeTab === 'dashboard' && (
            <DashboardView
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
              onNavigateToReports={() => setActiveTab('reports')}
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

          {activeTab === 'certificate_template' && (
            <CertificateTemplateView
              settings={dbState.settings}
              academicYears={dbState.academicYears}
              classes={dbState.classes}
              sections={dbState.sections}
              students={dbState.students}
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
              onNavigateToStudents={() => setActiveTab('students')}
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
              onNavigateToClasses={() => setActiveTab('classes')}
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
            />
          )}
        </main>
      </div>
    </div>
  );
}
