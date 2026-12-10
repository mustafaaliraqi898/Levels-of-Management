import React, { useState, useEffect } from 'react';
import { AcademicYear, AcademicYearDecisionSettings } from '../../types';
import { db } from '../../services/storage';
import { Award, CheckCircle2, AlertCircle, Info, Calendar } from 'lucide-react';

interface AdminDecisionSettingsSectionProps {
  currentAcademicYearId?: string;
}

export const AdminDecisionSettingsSection: React.FC<AdminDecisionSettingsSectionProps> = ({
  currentAcademicYearId,
}) => {
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [decisionSettings, setDecisionSettings] = useState<AcademicYearDecisionSettings | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadData = () => {
    const state = db.getState();
    setAcademicYears(state.academicYears);
    const initialYearId =
      selectedYearId ||
      currentAcademicYearId ||
      state.academicYears.find((y) => y.isCurrent)?.id ||
      state.academicYears[0]?.id ||
      '';
    setSelectedYearId(initialYearId);
    if (initialYearId) {
      setDecisionSettings(db.getDecisionSettings(initialYearId));
    }
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      const state = db.getState();
      setAcademicYears(state.academicYears);
    });
    return () => { unsub(); };
  }, []);

  const handleYearChange = (yearId: string) => {
    setSelectedYearId(yearId);
    setDecisionSettings(db.getDecisionSettings(yearId));
    setSaveSuccess(null);
    setErrorMessage(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYearId || !decisionSettings) return;

    if (decisionSettings.maxFailedSubjectsAllowed < 1) {
      setErrorMessage('حد دروس الرسوب يجب أن يكون 1 على الأقل.');
      return;
    }
    if (decisionSettings.primaryAssistanceMarks < 0) {
      setErrorMessage('درجات المساعدة الوزارية الرئيسية لا يمكن أن تكون سالبة.');
      return;
    }
    if (decisionSettings.secondRoundAdditionalAssistanceMarks < 0) {
      setErrorMessage('درجات المساعدة الإضافية للدور الثاني لا يمكن أن تكون سالبة.');
      return;
    }

    setErrorMessage(null);
    db.saveDecisionSettings({
      ...decisionSettings,
      academicYearId: selectedYearId,
    });

    const yearObj = academicYears.find((y) => y.id === selectedYearId);
    setSaveSuccess(`تم حفظ إعدادات القرار الوزاري للعام الدراسي «${yearObj?.name || ''}» بنجاح.`);
    setTimeout(() => setSaveSuccess(null), 3500);
  };

  if (!decisionSettings || academicYears.length === 0) {
    return null;
  }

  const selectedYear = academicYears.find((y) => y.id === selectedYearId);

  return (
    <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-6 shadow-xs app-card-surface">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[10px] bg-[#3156C9]/10 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">
              إعدادات الإدارة — المساعدة الوزارية وضوابط الرسوب والإكمال
            </h3>
            
          </div>
        </div>

        {/* Academic Year Selector */}
        <div className="flex items-center gap-2 bg-[#F8FAFC] dark:bg-[#080808] px-3 py-1.5 rounded-[8px] border border-[#DCE3ED] dark:border-[#242424] shrink-0">
          <Calendar className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
          <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">العام الدراسي:</span>
          <select
            value={selectedYearId}
            onChange={(e) => handleYearChange(e.target.value)}
            className="bg-transparent text-xs font-bold text-[#3156C9] dark:text-[#00D878] focus:outline-hidden cursor-pointer"
          >
            {academicYears.map((year) => (
              <option key={year.id} value={year.id} className="bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]">
                {year.name} {year.isCurrent ? '(الحالي)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {saveSuccess && (
        <div className="mb-5 p-3 rounded-[10px] bg-[#10B981]/12 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mb-5 p-3 rounded-[10px] bg-[#E35D6A]/10 dark:bg-[#E35D6A]/10 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* 1. Max Failed Subjects */}
          <div className="bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-[12px] border border-[#DCE3ED] dark:border-[#242424] flex flex-col justify-between">
            <div>
              <label className="block text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] mb-1">
                عدد دروس الرسوب المسموح بها (حد الرسوب)
              </label>
              
            </div>
            <div>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="20"
                  step="1"
                  value={decisionSettings.maxFailedSubjectsAllowed}
                  onChange={(e) =>
                    setDecisionSettings({
                      ...decisionSettings,
                      maxFailedSubjectsAllowed: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                  className="w-full h-11 px-3 text-sm font-bold font-mono tabular-nums bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[8px] text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
                <span className="absolute left-3 top-3 text-xs text-[#64748B] dark:text-[#A3A3A3] pointer-events-none">
                  مواد / دروس
                </span>
              </div>
              
            </div>
          </div>

          {/* 2. Primary Ministerial Assistance */}
          <div className="bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-[12px] border border-[#DCE3ED] dark:border-[#242424] flex flex-col justify-between">
            <div>
              <label className="block text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] mb-1">
                درجات المساعدة الوزارية الرئيسية (الدور الأول)
              </label>
              
            </div>
            <div>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={decisionSettings.primaryAssistanceMarks}
                  onChange={(e) =>
                    setDecisionSettings({
                      ...decisionSettings,
                      primaryAssistanceMarks: Math.max(0, parseInt(e.target.value) || 0),
                    })
                  }
                  className="w-full h-11 px-3 text-sm font-bold font-mono tabular-nums bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[8px] text-[#3156C9] dark:text-[#00D878] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
                <span className="absolute left-3 top-3 text-xs text-[#64748B] dark:text-[#A3A3A3] pointer-events-none">
                  درجات
                </span>
              </div>
              
            </div>
          </div>

          {/* 3. Additional Ministerial Assistance After 2nd Round */}
          <div className="bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-[12px] border border-[#DCE3ED] dark:border-[#242424] flex flex-col justify-between">
            <div>
              <label className="block text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] mb-1">
                درجات المساعدة الإضافية بعد الدور الثاني
              </label>
              
            </div>
            <div>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={decisionSettings.secondRoundAdditionalAssistanceMarks}
                  onChange={(e) =>
                    setDecisionSettings({
                      ...decisionSettings,
                      secondRoundAdditionalAssistanceMarks: Math.max(0, parseInt(e.target.value) || 0),
                    })
                  }
                  className="w-full h-11 px-3 text-sm font-bold font-mono tabular-nums bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[8px] text-[#3156C9] dark:text-[#00D878] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
                <span className="absolute left-3 top-3 text-xs text-[#64748B] dark:text-[#A3A3A3] pointer-events-none">
                  درجات إضافية
                </span>
              </div>
              
            </div>
          </div>
        </div>{/* Submit */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="px-6 py-2.5 rounded-[8px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-black text-xs flex items-center gap-2 shadow-xs cursor-pointer transition-all"
          >
            <span>حفظ إعدادات القرار لعام {selectedYear?.name}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
