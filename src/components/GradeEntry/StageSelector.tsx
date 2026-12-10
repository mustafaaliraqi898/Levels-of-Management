import React from 'react';
import { motion } from 'motion/react';
import { GradeStage } from '../../types';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../../motion/tokens';
import { CalendarDays, Award, BookOpenCheck, GraduationCap, RotateCcw, Check } from 'lucide-react';

interface StageSelectorProps {
  currentStage: GradeStage;
  onChangeStage: (stage: GradeStage) => void;
}

type StageConfig = {
  id: GradeStage;
  title: string;
  order: number;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  selectedTone: string;
  iconTone: string;
};

export const STAGES_CONFIG: StageConfig[] = [
  {
    id: 'term1',
    title: 'الفصل الأول',
    order: 1,
    icon: CalendarDays,
    tone: 'border-[#C9D8FF] bg-[#F0F4FF] text-[#3156B8] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white',
    selectedTone: 'border-[#315BD2] bg-[#315BD2] text-white shadow-[0_6px_18px_rgba(49,91,210,0.22)] dark:border-[#00D878] dark:bg-[#00D878] dark:text-black dark:shadow-none',
    iconTone: 'bg-white/75 text-[#315BD2] dark:bg-[#151515] dark:text-[#A3A3A3]',
  },
  {
    id: 'midterm',
    title: 'نصف السنة',
    order: 2,
    icon: BookOpenCheck,
    tone: 'border-[#BCE7E2] bg-[#ECF9F7] text-[#087E78] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white',
    selectedTone: 'border-[#0D9488] bg-[#0D9488] text-white shadow-[0_6px_18px_rgba(13,148,136,0.20)] dark:border-[#00D878] dark:bg-[#00D878] dark:text-black dark:shadow-none',
    iconTone: 'bg-white/75 text-[#0D9488] dark:bg-[#151515] dark:text-[#A3A3A3]',
  },
  {
    id: 'term2',
    title: 'الفصل الثاني',
    order: 3,
    icon: Award,
    tone: 'border-[#DCCBF7] bg-[#F5F0FD] text-[#7045B5] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white',
    selectedTone: 'border-[#8056C7] bg-[#8056C7] text-white shadow-[0_6px_18px_rgba(128,86,199,0.20)] dark:border-[#00D878] dark:bg-[#00D878] dark:text-black dark:shadow-none',
    iconTone: 'bg-white/75 text-[#8056C7] dark:bg-[#151515] dark:text-[#A3A3A3]',
  },
  {
    id: 'final',
    title: 'الامتحان النهائي',
    order: 4,
    icon: GraduationCap,
    tone: 'border-[#F0D7A5] bg-[#FFF7E8] text-[#A66A12] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white',
    selectedTone: 'border-[#D18A27] bg-[#C27B17] text-white shadow-[0_6px_18px_rgba(193,123,23,0.20)] dark:border-[#00D878] dark:bg-[#00D878] dark:text-black dark:shadow-none',
    iconTone: 'bg-white/75 text-[#B7791F] dark:bg-[#151515] dark:text-[#A3A3A3]',
  },
  {
    id: 'second_round',
    title: 'الدور الثاني',
    order: 5,
    icon: RotateCcw,
    tone: 'border-[#D7DFE9] bg-[#F1F4F8] text-[#53657D] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white',
    selectedTone: 'border-[#647A98] bg-[#53657D] text-white shadow-[0_6px_18px_rgba(83,101,125,0.18)] dark:border-[#00D878] dark:bg-[#00D878] dark:text-black dark:shadow-none',
    iconTone: 'bg-white/75 text-[#64748B] dark:bg-[#151515] dark:text-[#A3A3A3]',
  },
];

export const StageSelector: React.FC<StageSelectorProps> = ({
  currentStage,
  onChangeStage,
}) => {
  return (
    <section className="relative isolate overflow-hidden rounded-[22px] border border-[#B9D1E8] bg-gradient-to-br from-[#FFFFFF] via-[#F1F7FF] to-[#E8F1FC] p-3.5 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#0D0D0D] dark:shadow-none sm:p-4">
      <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full border border-[#3156C9]/15 dark:hidden" />
      <div aria-hidden="true" className="pointer-events-none absolute -left-4 -top-10 h-44 w-44 rounded-full border border-[#3156C9]/15 dark:hidden" />
      <div className="relative z-10 mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-[#1E3356] dark:text-[#FFFFFF]">المرحلة الدراسية</h2>
          <p className="mt-0.5 text-[10px] font-medium text-[#71819A] dark:text-[#A3A3A3]">اختر المرحلة المطلوبة لإدخال وتدقيق الدرجات</p>
        </div>
        <span className="hidden rounded-lg bg-[#F1F5FB] px-2.5 py-1 text-[10px] font-bold text-[#58709A] dark:border dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] sm:inline-flex">
          تتغير أعمدة الجدول حسب المرحلة
        </span>
      </div>

      <div className="relative z-10 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {STAGES_CONFIG.map((stage) => {
          const isSelected = currentStage === stage.id;
          const Icon = stage.icon;

          return (
            <motion.button
              key={stage.id}
              type="button"
              onClick={() => onChangeStage(stage.id)}
              aria-pressed={isSelected}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.975 }}
              transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
              className={`group relative flex min-h-[66px] items-center justify-between gap-2 overflow-hidden rounded-xl border px-3 py-2.5 text-right transition-[background-color,border-color,color,box-shadow] duration-150 focus:outline-none focus:ring-2 focus:ring-[#315BD2]/25 dark:focus:ring-[#00D878]/30 cursor-pointer ${isSelected ? stage.selectedTone : stage.tone}`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 group-hover:scale-105 ${isSelected ? 'bg-white/15 text-white dark:bg-black/15 dark:text-black' : stage.iconTone}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="mb-0.5 block text-[9px] font-bold opacity-75">المرحلة {stage.order}</span>
                  <span className="block truncate text-xs font-black sm:text-sm">{stage.title}</span>
                </span>
              </span>
              {isSelected && (
                <motion.span
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={SPRING_SNAPPY}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/20 dark:bg-black/15 dark:text-black"
                >
                  <Check className="h-3.5 w-3.5" />
                </motion.span>
              )}
            </motion.button>
          );
        })}
      </div>
    </section>
  );
};
