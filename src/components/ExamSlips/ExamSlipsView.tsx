import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileDown,
  Grid3X3,
  GripVertical,
  Hash,
  Info,
  Layers,
  Loader2,
  Maximize2,
  Printer,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Square,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AcademicYear,
  AppSettings,
  GradeRecord,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../../types';
import { db } from '../../services/storage';
import { executePrint, exportToPdf } from '../../services/printService';
import {
  DEFAULT_EXAM_SLIP_LAYOUT,
  EXAM_SLIP_NUMBERING_LABELS,
  EXAM_SLIP_PAPER_SIZE_OPTIONS,
  ExamSlipClassSectionStyle,
  ExamSlipElementTextStyle,
  ExamSlipEntry,
  ExamSlipFieldLabelsConfig,
  ExamSlipLayoutSettings,
  ExamSlipNumberingMode,
  ExamSlipOrderedSection,
  ExamSlipOrientation,
  ExamSlipPaperSize,
  ExamSlipSequenceStylesConfig,
  ExamSlipStudentNameStyle,
  ExamSlipsCustomOrderConfig,
  ExamSlipsTextStylesConfig,
  buildReorderedClassConfig,
  checkExamSlipTextFit,
  generateExamSlips,
  loadExamSlipsCustomOrder,
  loadExamSlipsTextStyles,
  reorderExamSlipSectionsInClass,
  saveExamSlipsCustomOrder,
  saveExamSlipsTextStyles,
} from '../../utils/examSlipsUtils';
import { formatNumeralString } from '../../utils/numberFormat';
import { ExamSlipsDocument } from './ExamSlipsDocument';
import { ExamSlipsTextStylePanels } from './ExamSlipsTextStylePanels';
import { SeatingMapSection } from './SeatingMapSection';

interface ExamSlipsViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

const MM_TO_PX_96DPI = 3.7795275591;

export const ExamSlipsView: React.FC<ExamSlipsViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
}) => {
  const defaultYearId = useMemo(() => {
    const active = academicYears.find((y) => y.isCurrent) || academicYears[0];
    return active?.id || '';
  }, [academicYears]);

  const [activeSectionTab, setActiveSectionTab] = useState<'slips' | 'seating_map'>('slips');
  const [selectedYearId, setSelectedYearId] = useState<string>(defaultYearId);

  useEffect(() => {
    if (!selectedYearId && defaultYearId) {
      setSelectedYearId(defaultYearId);
    }
  }, [selectedYearId, defaultYearId]);

  const exemptionSettings = useMemo(() => {
    return selectedYearId ? db.getExemptionSettings(selectedYearId) : undefined;
  }, [selectedYearId]);

  const savedAdminOrder = useMemo(() => {
    return selectedYearId ? db.getAdminCardSequenceOrder(selectedYearId) : null;
  }, [selectedYearId]);

  // Independent custom Drag & Drop order for Exam Slips (never mutates original admin order)
  const [customOrder, setCustomOrder] = useState<ExamSlipsCustomOrderConfig | null>(() =>
    defaultYearId ? loadExamSlipsCustomOrder(defaultYearId) : null
  );

  useEffect(() => {
    setCustomOrder(selectedYearId ? loadExamSlipsCustomOrder(selectedYearId) : null);
  }, [selectedYearId]);

  // Unified Pointer Drag & Drop state (Mouse, Pen, Tablet & Mobile Touch)
  type DragPayload =
    | {
        type: 'class';
        id: string;
        label: string;
      }
    | {
        type: 'section';
        id: string;
        parentClassId: string;
        label: string;
      };

  type ActiveDragState = DragPayload & {
    clientX: number;
    clientY: number;
    targetId: string | null;
    position: 'before' | 'after' | null;
  };

  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLongPressRef = useRef<{
    startX: number;
    startY: number;
    payload: DragPayload;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const classesListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeDragRef.current = activeDrag;
  }, [activeDrag]);

  // Layout, numbering, and exemption state (strictly local read-only — zero DB writes)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [hasInitializedYearSelection, setHasInitializedYearSelection] = useState<string>('');
  const [excludeGeneralExempt, setExcludeGeneralExempt] = useState<boolean>(false);
  const [numberingMode, setNumberingMode] = useState<ExamSlipNumberingMode>('global');
  const [globalStartKey, setGlobalStartKey] = useState<string>('');
  const [layoutSettings, setLayoutSettings] = useState<ExamSlipLayoutSettings>(
    DEFAULT_EXAM_SLIP_LAYOUT
  );

  // Independent persisted text formatting for Student Name vs Class & Section
  const [textStyles, setTextStyles] = useState<ExamSlipsTextStylesConfig>(() =>
    loadExamSlipsTextStyles()
  );

  const handleStudentNameStyleChange = (studentName: ExamSlipStudentNameStyle) => {
    setTextStyles((prev) => {
      const next: ExamSlipsTextStylesConfig = { ...prev, studentName };
      saveExamSlipsTextStyles(next);
      return next;
    });
  };

  const handleClassSectionGroupChange = (patch: {
    classSection?: ExamSlipClassSectionStyle;
    className?: ExamSlipElementTextStyle;
    sectionName?: ExamSlipElementTextStyle;
  }) => {
    setTextStyles((prev) => {
      const next: ExamSlipsTextStylesConfig = {
        ...prev,
        ...(patch.classSection ? { classSection: patch.classSection } : {}),
        ...(patch.className ? { className: patch.className } : {}),
        ...(patch.sectionName ? { sectionName: patch.sectionName } : {}),
      };
      saveExamSlipsTextStyles(next);
      return next;
    });
  };

  const handleFieldLabelsStyleChange = (fieldLabels: ExamSlipFieldLabelsConfig) => {
    setTextStyles((prev) => {
      const next: ExamSlipsTextStylesConfig = { ...prev, fieldLabels };
      saveExamSlipsTextStyles(next);
      return next;
    });
  };

  const handleSequenceStyleChange = (sequence: ExamSlipSequenceStylesConfig) => {
    setTextStyles((prev) => {
      const next: ExamSlipsTextStylesConfig = { ...prev, sequence };
      saveExamSlipsTextStyles(next);
      return next;
    });
  };

  // Preview navigation & zoom state
  const [previewScale, setPreviewScale] = useState<number>(0.78);
  const [previewPageFilter, setPreviewPageFilter] = useState<'all' | number>('all');

  // Action feedback state
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Hidden offscreen clean document ref (unscaled 1:1 mm) used identically by Print & PDF
  const printDocumentRef = useRef<HTMLDivElement>(null);

  // Run the single source-of-truth generator
  const result = useMemo(
    () =>
      generateExamSlips({
        academicYearId: selectedYearId,
        defaultYearId,
        classes,
        sections,
        subjects,
        students,
        grades,
        exemptionSettings,
        roundingRule: settings.roundingRule,
        savedOrder: savedAdminOrder,
        customOrder,
        selectedSectionKeys: selectedKeys,
        excludeGeneralExempt,
        numberingMode,
        globalStartKey,
        layout: layoutSettings,
      }),
    [
      selectedYearId,
      defaultYearId,
      classes,
      sections,
      subjects,
      students,
      grades,
      exemptionSettings,
      settings.roundingRule,
      savedAdminOrder,
      customOrder,
      selectedKeys,
      excludeGeneralExempt,
      numberingMode,
      globalStartKey,
      layoutSettings,
    ]
  );

  const orderedAllSectionsRef = useRef<ExamSlipOrderedSection[]>(result.orderedAllSections);
  useEffect(() => {
    orderedAllSectionsRef.current = result.orderedAllSections;
  }, [result.orderedAllSections]);

  // Keep latest selectedYearId in ref for window pointer listeners
  const selectedYearIdRef = useRef<string>(selectedYearId);
  useEffect(() => {
    selectedYearIdRef.current = selectedYearId;
  }, [selectedYearId]);

  // Pointer & touch Drag & Drop helpers (works cleanly on Desktop, Electron, Tablet & Phone)
  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pendingLongPressRef.current = null;
  };

  const detectDropTarget = (
    drag: ActiveDragState,
    clientX: number,
    clientY: number
  ): { targetId: string | null; position: 'before' | 'after' | null } => {
    if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
      return { targetId: null, position: null };
    }
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    if (!hit) return { targetId: null, position: null };

    if (drag.type === 'class') {
      const classEl = hit.closest('[data-dnd-class-id]') as HTMLElement | null;
      if (!classEl) return { targetId: null, position: null };
      const targetId = classEl.getAttribute('data-dnd-class-id');
      if (!targetId || targetId === drag.id) return { targetId: null, position: null };
      const rect = classEl.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      return { targetId, position: clientY < midY ? 'before' : 'after' };
    }

    // Section drag: strictly disallow dropping into a different class
    const secEl = hit.closest('[data-dnd-section-key]') as HTMLElement | null;
    if (!secEl) return { targetId: null, position: null };
    const targetParentClassId = secEl.getAttribute('data-dnd-parent-class-id');
    if (targetParentClassId !== drag.parentClassId) {
      return { targetId: null, position: null };
    }
    const targetId = secEl.getAttribute('data-dnd-section-key');
    if (!targetId || targetId === drag.id) return { targetId: null, position: null };
    const rect = secEl.getBoundingClientRect();
    const midX = rect.left + rect.width / 2;
    // RTL horizontal layout: right side of target = 'before', left side = 'after'
    return { targetId, position: clientX > midX ? 'before' : 'after' };
  };

  const commitDragOrder = (drag: ActiveDragState) => {
    if (!drag.targetId || !drag.position || drag.targetId === drag.id) return;
    const liveSections = orderedAllSectionsRef.current;
    const nextConfig =
      drag.type === 'class'
        ? buildReorderedClassConfig(liveSections, null, drag.id, drag.targetId, drag.position)
        : reorderExamSlipSectionsInClass(
            liveSections,
            null,
            drag.parentClassId,
            drag.id,
            drag.targetId,
            drag.position
          );
    setCustomOrder(nextConfig);
    saveExamSlipsCustomOrder(selectedYearIdRef.current, nextConfig);
    setStatusMessage(null);
  };

  const startActiveDrag = (
    payload: DragPayload,
    clientX: number,
    clientY: number
  ) => {
    clearLongPress();
    const baseState = {
      ...payload,
      clientX,
      clientY,
      targetId: null,
      position: null,
    } as ActiveDragState;
    const drop = detectDropTarget(baseState, clientX, clientY);
    const nextState: ActiveDragState = { ...baseState, ...drop };
    activeDragRef.current = nextState;
    setActiveDrag(nextState);
    if (typeof document !== 'undefined') {
      document.body.style.userSelect = 'none';
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore vibrate restrictions
      }
    }
  };

  const handleGripPointerDown = (
    e: React.PointerEvent,
    payload: DragPayload
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    startActiveDrag(payload, e.clientX, e.clientY);
  };

  const handleLabelPointerDown = (
    e: React.PointerEvent,
    payload: DragPayload
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    clearLongPress();
    const startX = e.clientX;
    const startY = e.clientY;
    pendingLongPressRef.current = { startX, startY, payload };
    // Long-press avoids conflicting with normal vertical scrolling on touch devices
    longPressTimerRef.current = setTimeout(() => {
      const pending = pendingLongPressRef.current;
      if (!pending) return;
      suppressClickRef.current = true;
      startActiveDrag(pending.payload, pending.startX, pending.startY);
    }, 220);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      // Cancel pending long-press if user starts scrolling vertically/horizontally
      const pending = pendingLongPressRef.current;
      if (pending && !activeDragRef.current) {
        const dx = Math.abs(e.clientX - pending.startX);
        const dy = Math.abs(e.clientY - pending.startY);
        if (dx > 8 || dy > 8) {
          clearLongPress();
        }
        return;
      }

      const drag = activeDragRef.current;
      if (!drag) return;

      e.preventDefault();

      // Auto-scroll the class list container when dragging close to its vertical edges
      const listEl = classesListRef.current;
      if (listEl) {
        const listRect = listEl.getBoundingClientRect();
        const edge = 36;
        if (e.clientY < listRect.top + edge) {
          listEl.scrollTop -= 8;
        } else if (e.clientY > listRect.bottom - edge) {
          listEl.scrollTop += 8;
        }
      }

      const drop = detectDropTarget(drag, e.clientX, e.clientY);
      const nextDrag: ActiveDragState = {
        ...drag,
        clientX: e.clientX,
        clientY: e.clientY,
        targetId: drop.targetId,
        position: drop.position,
      };
      activeDragRef.current = nextDrag;
      setActiveDrag(nextDrag);
    };

    const handleWindowPointerEnd = () => {
      clearLongPress();
      const drag = activeDragRef.current;
      if (drag) {
        commitDragOrder(drag);
        activeDragRef.current = null;
        setActiveDrag(null);
        if (typeof document !== 'undefined') {
          document.body.style.userSelect = '';
        }
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    return () => {
      clearLongPress();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = '';
      }
    };
  }, []);

  // Auto-select all sections once per academic year so the user sees immediate results
  useEffect(() => {
    if (!selectedYearId || hasInitializedYearSelection === selectedYearId) return;
    if (result.orderedAllSections.length > 0) {
      setSelectedKeys(result.orderedAllSections.map((s) => s.key));
      setGlobalStartKey(result.orderedAllSections[0].key);
      setHasInitializedYearSelection(selectedYearId);
    } else {
      setSelectedKeys([]);
      setGlobalStartKey('');
      setHasInitializedYearSelection(selectedYearId);
    }
  }, [selectedYearId, hasInitializedYearSelection, result.orderedAllSections]);

  // Keep globalStartKey valid when selected classes/sections change
  useEffect(() => {
    if (result.selectedOrderedSections.length === 0) {
      if (globalStartKey !== '') setGlobalStartKey('');
      return;
    }
    const stillExists = result.selectedOrderedSections.some((s) => s.key === globalStartKey);
    if (!stillExists) {
      setGlobalStartKey(result.selectedOrderedSections[0].key);
    }
  }, [result.selectedOrderedSections, globalStartKey]);

  // Keep previewPageFilter within bounds when totalPages changes
  useEffect(() => {
    if (previewPageFilter !== 'all') {
      if (result.totalPages === 0 || previewPageFilter > result.totalPages) {
        setPreviewPageFilter(result.totalPages > 0 ? 1 : 'all');
      }
    }
  }, [result.totalPages, previewPageFilter]);

  // Group ordered sections by class while strictly preserving administrative order
  const groupedClasses = useMemo(() => {
    const groups: Array<{
      classId: string;
      className: string;
      classType: 'non_final' | 'final';
      sections: ExamSlipOrderedSection[];
      totalStudents: number;
      totalGeneralExempt: number;
    }> = [];
    const byClassId = new Map<string, (typeof groups)[number]>();

    result.orderedAllSections.forEach((sec) => {
      let group = byClassId.get(sec.classId);
      if (!group) {
        group = {
          classId: sec.classId,
          className: sec.className,
          classType: sec.classType,
          sections: [],
          totalStudents: 0,
          totalGeneralExempt: 0,
        };
        byClassId.set(sec.classId, group);
        groups.push(group);
      }
      group.sections.push(sec);
      group.totalStudents += sec.studentCount;
      group.totalGeneralExempt += sec.generalExemptCount;
    });

    return groups;
  }, [result.orderedAllSections]);

  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const allSectionKeys = useMemo(
    () => result.orderedAllSections.map((s) => s.key),
    [result.orderedAllSections]
  );
  const allSelected =
    allSectionKeys.length > 0 && allSectionKeys.every((k) => selectedKeySet.has(k));

  const toggleSelectAll = () => {
    setStatusMessage(null);
    if (allSelected) {
      setSelectedKeys([]);
    } else {
      setSelectedKeys([...allSectionKeys]);
    }
  };

  const clearSelection = () => {
    setStatusMessage(null);
    setSelectedKeys([]);
  };

  const toggleSection = (key: string) => {
    setStatusMessage(null);
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleClass = (classSections: ExamSlipOrderedSection[]) => {
    setStatusMessage(null);
    const keys = classSections.map((s) => s.key);
    const isEverySelected = keys.every((k) => selectedKeySet.has(k));
    if (isEverySelected) {
      setSelectedKeys((prev) => prev.filter((k) => !keys.includes(k)));
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        keys.forEach((k) => next.add(k));
        return Array.from(next);
      });
    }
  };

  const updateLayoutNumber = (field: keyof ExamSlipLayoutSettings, raw: string) => {
    setStatusMessage(null);
    const parsed = raw.trim() === '' ? NaN : Number(raw);
    setLayoutSettings((prev) => ({
      ...prev,
      [field]: parsed,
    }));
  };

  const resetLayoutDefaults = () => {
    setStatusMessage(null);
    setLayoutSettings({ ...DEFAULT_EXAM_SLIP_LAYOUT });
  };

  const canOutput = result.layout.valid && result.includedStudentCount > 0 && result.totalPages > 0;

  const sampleEntry: ExamSlipEntry = useMemo(() => {
    if (result.entries.length > 0) return result.entries[0];
    return {
      studentId: 'sample',
      studentName: 'محمد أحمد علي حسين',
      classId: 'sample-class',
      className: 'الرابع العلمي',
      sectionId: 'sample-section',
      sectionName: 'أ',
      sequence: 1,
    };
  }, [result.entries]);

  const fitReport = useMemo(
    () => checkExamSlipTextFit(result.layout, result.entries, textStyles),
    [result.layout, result.entries, textStyles]
  );

  const selectedYearName = useMemo(() => {
    return academicYears.find((y) => y.id === selectedYearId)?.name || '';
  }, [academicYears, selectedYearId]);

  const handlePrint = async () => {
    if (!canOutput || !printDocumentRef.current) return;
    setIsPrinting(true);
    setStatusMessage(null);
    try {
      const res = await executePrint({
        element: printDocumentRef.current,
        pageSize: result.layout.paperSize,
        landscape: result.layout.orientation === 'landscape',
      });
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: 'تم إرسال القصاصات الامتحانية للطباعة بنجاح.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'تعذر تنفيذ أمر الطباعة.',
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ غير متوقع أثناء الطباعة.',
      });
    } finally {
      setIsPrinting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!canOutput || !printDocumentRef.current) return;
    setIsExportingPdf(true);
    setStatusMessage(null);
    try {
      const titleSuffix = selectedYearName ? `_${selectedYearName}` : '';
      const res = await exportToPdf({
        title: `القصاصات_الامتحانية${titleSuffix}`,
        element: printDocumentRef.current,
        pageSize: result.layout.paperSize,
        landscape: result.layout.orientation === 'landscape',
      });
      if (res.canceled) {
        return;
      }
      if (res.success) {
        setStatusMessage({
          type: res.error ? 'info' : 'success',
          text: res.error || 'تم تصدير القصاصات الامتحانية إلى ملف PDF بنجاح.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'تعذر تصدير ملف PDF.',
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ غير متوقع أثناء التصدير إلى PDF.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const fmt = (n: number | string) => formatNumeralString(String(n));

  // Compute scaled container dimensions so CSS transform doesn't leave huge blank scroll space
  const previewPagesCount = previewPageFilter === 'all' ? result.totalPages : 1;
  const rawPageWidthPx = result.layout.paperWidthMm * MM_TO_PX_96DPI;
  const rawPageHeightPx = result.layout.paperHeightMm * MM_TO_PX_96DPI;
  const scaledPageWidthPx = Math.round(rawPageWidthPx * previewScale);
  const scaledPageHeightPx = Math.round(rawPageHeightPx * previewScale);
  const previewGapPx = 20;
  const scaledContainerHeightPx =
    previewPagesCount > 0
      ? previewPagesCount * scaledPageHeightPx + (previewPagesCount - 1) * previewGapPx
      : 0;

  return (
    <div className="space-y-4 sm:space-y-5 pb-8" dir="rtl">
      {/* Independent Section Switcher (Exam Slips vs Seating Maps) */}
      <div
        role="tablist"
        aria-label="أقسام القصاصات الامتحانية"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSectionTab === 'slips'}
          data-testid="tab-exam-slips"
          onClick={() => setActiveSectionTab('slips')}
          className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
            activeSectionTab === 'slips'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <Scissors className="w-4 h-4" />
          <span>القصاصات الامتحانية</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSectionTab === 'seating_map'}
          data-testid="tab-seating-map"
          onClick={() => setActiveSectionTab('seating_map')}
          className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
            activeSectionTab === 'seating_map'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <Grid3X3 className="w-4 h-4" />
          <span>ترتيب خرائط الشعب</span>
        </button>
      </div>

      {/* Existing Exam Slips Section (100% preserved & isolated) */}
      <div className={activeSectionTab === 'slips' ? 'space-y-4 sm:space-y-5' : 'hidden'}>
      {/* Header Hero Card */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-300">
              <Scissors className="w-5 h-5" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              القصاصات الامتحانية
            </h1>
          </div>

          {/* Primary Actions: Print & Export PDF */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!canOutput || isExportingPdf || isPrinting}
              data-testid="exam-slips-export-pdf"
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 transition-colors"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span>تصدير القصاصات إلى PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={!canOutput || isPrinting || isExportingPdf}
              data-testid="exam-slips-print"
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors"
            >
              {isPrinting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>طباعة القصاصات</span>
            </button>
          </div>
        </div>

        {/* Inline action status feedback */}
        {statusMessage && (
          <div
            role="status"
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm flex items-center gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
                : statusMessage.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200'
                : 'bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-500/10 dark:border-sky-500/30 dark:text-sky-200'
            }`}
          >
            {statusMessage.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}
      </div>

      {/* Vibrant Gradient KPI Summary Cards (School Absence Reference Identity) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {/* 1. Included Students — Emerald Gradient */}
        <div
          data-exam-slip-kpi="emerald"
          className="group relative flex min-h-[126px] min-w-0 flex-col justify-between overflow-hidden rounded-[16px] border border-white/15 bg-[linear-gradient(135deg,#059669_0%,#0D9488_50%,#0E7490_100%)] p-4 text-right text-white shadow-[0_2px_10px_rgba(15,23,42,0.12)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:brightness-[1.03] hover:shadow-[0_10px_24px_rgba(5,150,105,0.28)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-white/[0.12]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 right-6 h-24 w-24 rounded-full bg-white/[0.06]"
          />
          <div className="relative z-10 flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/95">إجمالي الطلاب المشمولين</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/[0.18] text-white backdrop-blur-[2px] transition-transform duration-150 group-hover:scale-105">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div
            data-testid="metric-included-students"
            className="relative z-10 my-1 text-2xl sm:text-3xl font-black tabular-nums tracking-tight text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.18)]"
          >
            {fmt(result.includedStudentCount)}
          </div>
          <span className="relative z-10 text-[11px] font-semibold text-white/90 truncate">
            {result.excludedGeneralExemptCount > 0
              ? `مستبعد ${fmt(result.excludedGeneralExemptCount)} إعفاء عام`
              : 'طالب مشمول'}
          </span>
        </div>

        {/* 2. Slips Per Page — Blue/Indigo/Violet Gradient */}
        <div
          data-exam-slip-kpi="blue"
          className="group relative flex min-h-[126px] min-w-0 flex-col justify-between overflow-hidden rounded-[16px] border border-white/15 bg-[linear-gradient(135deg,#2563EB_0%,#4F46E5_50%,#6D28D9_100%)] p-4 text-right text-white shadow-[0_2px_10px_rgba(15,23,42,0.12)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:brightness-[1.03] hover:shadow-[0_10px_24px_rgba(79,70,229,0.28)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-white/[0.12]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 right-6 h-24 w-24 rounded-full bg-white/[0.06]"
          />
          <div className="relative z-10 flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/95">القصاصات في الصفحة</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/[0.18] text-white backdrop-blur-[2px] transition-transform duration-150 group-hover:scale-105">
              <Grid3X3 className="w-4 h-4" />
            </span>
          </div>
          <div
            data-testid="metric-slips-per-page"
            className="relative z-10 my-1 text-2xl sm:text-3xl font-black tabular-nums tracking-tight text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.18)]"
          >
            {fmt(result.layout.slipsPerPage)}
          </div>
          <span className="relative z-10 text-[11px] font-semibold text-white/90 tabular-nums">
            {fmt(result.layout.cols)} × {fmt(result.layout.rows)}
          </span>
        </div>

        {/* 3. Total Print Pages — Amber/Orange/Rose Gradient */}
        <div
          data-exam-slip-kpi="amber"
          className="group relative flex min-h-[126px] min-w-0 flex-col justify-between overflow-hidden rounded-[16px] border border-white/15 bg-[linear-gradient(135deg,#F59E0B_0%,#EA580C_50%,#E11D48_100%)] p-4 text-right text-white shadow-[0_2px_10px_rgba(15,23,42,0.12)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:brightness-[1.03] hover:shadow-[0_10px_24px_rgba(234,88,12,0.28)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-white/[0.12]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 right-6 h-24 w-24 rounded-full bg-white/[0.06]"
          />
          <div className="relative z-10 flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/95">إجمالي صفحات الطباعة</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/[0.18] text-white backdrop-blur-[2px] transition-transform duration-150 group-hover:scale-105">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div
            data-testid="metric-total-pages"
            className="relative z-10 my-1 text-2xl sm:text-3xl font-black tabular-nums tracking-tight text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.18)]"
          >
            {fmt(result.totalPages)}
          </div>
          <span className="relative z-10 text-[11px] font-semibold text-white/90">
            {result.layout.paperSize} •{' '}
            {result.layout.orientation === 'portrait' ? 'عمودي' : 'أفقي'}
          </span>
        </div>

        {/* 4. Slip Dimensions — Sky/Cyan/Teal Gradient */}
        <div
          data-exam-slip-kpi="sky"
          className="group relative flex min-h-[126px] min-w-0 flex-col justify-between overflow-hidden rounded-[16px] border border-white/15 bg-[linear-gradient(135deg,#0284C7_0%,#0891B2_50%,#0F766E_100%)] p-4 text-right text-white shadow-[0_2px_10px_rgba(15,23,42,0.12)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:brightness-[1.03] hover:shadow-[0_10px_24px_rgba(8,145,178,0.28)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-white/[0.12]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 right-6 h-24 w-24 rounded-full bg-white/[0.06]"
          />
          <div className="relative z-10 flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/95">أبعاد القصاصة</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/[0.18] text-white backdrop-blur-[2px] transition-transform duration-150 group-hover:scale-105">
              <Maximize2 className="w-4 h-4" />
            </span>
          </div>
          <div
            data-testid="metric-slip-dimensions"
            className="relative z-10 my-1 text-xl sm:text-2xl font-black tabular-nums tracking-tight text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.18)]"
          >
            {result.layout.valid
              ? `${fmt(result.layout.slipWidthMm)} × ${fmt(result.layout.slipHeightMm)}`
              : 'غير صالحة'}
          </div>
          <span className="relative z-10 text-[11px] font-semibold text-white/90">
            {result.layout.valid ? 'مم (عرض × ارتفاع)' : 'تجاوز حدود الورقة'}
          </span>
        </div>

        {/* 5. Numbering Mode — Rose/Pink/Fuchsia Gradient */}
        <div
          data-exam-slip-kpi="rose"
          className="group relative flex min-h-[126px] min-w-0 flex-col justify-between overflow-hidden rounded-[16px] border border-white/15 bg-[linear-gradient(135deg,#E11D48_0%,#DB2777_50%,#A21CAF_100%)] p-4 text-right text-white shadow-[0_2px_10px_rgba(15,23,42,0.12)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:brightness-[1.03] hover:shadow-[0_10px_24px_rgba(219,39,119,0.28)] sm:col-span-2 lg:col-span-2 xl:col-span-1"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-white/[0.12]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 right-6 h-24 w-24 rounded-full bg-white/[0.06]"
          />
          <div className="relative z-10 flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/95">نمط الترقيم</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/[0.18] text-white backdrop-blur-[2px] transition-transform duration-150 group-hover:scale-105">
              <Hash className="w-4 h-4" />
            </span>
          </div>
          <div
            data-testid="metric-numbering-mode"
            className="relative z-10 my-1 text-lg sm:text-xl font-black tracking-tight text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.18)] truncate"
          >
            {EXAM_SLIP_NUMBERING_LABELS[numberingMode]}
          </div>
          <span className="relative z-10 text-[11px] font-semibold text-white/90 truncate">
            {excludeGeneralExempt ? 'بدون الإعفاء العام' : 'شامل جميع الطلبة'}
          </span>
        </div>
      </div>

      {/* Main Split Workspace: Controls (Right in RTL) + Live Preview (Left in RTL) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Settings Column (5 cols on xl) */}
        <div className="xl:col-span-5 space-y-4">
          {/* 1. Class & Section Selection */}
          <section
            aria-label="اختيار الصفوف والشعب"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    الصفوف والشعب
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {fmt(result.selectedOrderedSections.length)} شعبة •{' '}
                    {fmt(result.totalSelectedStudents)} طالب
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25 transition-colors"
                >
                  {allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  disabled={selectedKeys.length === 0}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
                >
                  مسح
                </button>
              </div>
            </div>

            {/* Academic Year Picker */}
            {academicYears.length > 0 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="exam-slips-year"
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 shrink-0"
                >
                  <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  العام الدراسي:
                </label>
                <select
                  id="exam-slips-year"
                  value={selectedYearId}
                  onChange={(e) => {
                    setSelectedYearId(e.target.value);
                    setHasInitializedYearSelection('');
                    setStatusMessage(null);
                  }}
                  className="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.isCurrent ? '(الحالي)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Grouped Class/Section Checkboxes with Drag & Drop Reordering Only */}
            {groupedClasses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد صفوف أو شعب.
              </div>
            ) : (
              <div
                ref={classesListRef}
                data-dnd-list="classes"
                className="space-y-2 max-h-64 overflow-y-auto pl-1"
              >
                {groupedClasses.map((group) => {
                  const selectedInClass = group.sections.filter((s) =>
                    selectedKeySet.has(s.key)
                  ).length;
                  const allClassSelected =
                    group.sections.length > 0 && selectedInClass === group.sections.length;
                  const someClassSelected =
                    selectedInClass > 0 && selectedInClass < group.sections.length;

                  const isClassDragged =
                    activeDrag?.type === 'class' && activeDrag.id === group.classId;
                  const classDropPos =
                    activeDrag?.type === 'class' && activeDrag.targetId === group.classId
                      ? activeDrag.position
                      : null;

                  return (
                    <div
                      key={group.classId}
                      data-dnd-class-id={group.classId}
                      data-drop-position={classDropPos || undefined}
                      className={`relative rounded-xl border p-2.5 space-y-2 transition-[opacity,transform,border-color,box-shadow] duration-150 ${
                        isClassDragged
                          ? 'opacity-45 scale-[0.99] border-emerald-400 bg-emerald-50/40 dark:border-emerald-500/50 dark:bg-emerald-500/10'
                          : 'border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/40'
                      } ${
                        classDropPos === 'before'
                          ? 'border-t-[3px] border-t-emerald-500 shadow-[0_-4px_10px_rgba(16,185,129,0.22)]'
                          : classDropPos === 'after'
                          ? 'border-b-[3px] border-b-emerald-500 shadow-[0_4px_10px_rgba(16,185,129,0.22)]'
                          : ''
                      }`}
                    >
                      <div className="w-full flex items-center justify-between gap-2 text-right">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {/* Class Drag Handle (touch-none for immediate drag with zero scroll conflict) */}
                          <span
                            role="button"
                            tabIndex={-1}
                            aria-label={`سحب لإعادة ترتيب ${group.className}`}
                            data-testid={`class-drag-handle-${group.classId}`}
                            onPointerDown={(e) =>
                              handleGripPointerDown(e, {
                                type: 'class',
                                id: group.classId,
                                label: group.className,
                              })
                            }
                            className="touch-none select-none cursor-grab active:cursor-grabbing p-1 -mr-1 rounded-md text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:text-slate-500 dark:hover:text-emerald-300 dark:hover:bg-emerald-500/15 shrink-0 transition-colors"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>

                          {/* Independent Class Checkbox Button */}
                          <button
                            type="button"
                            aria-label={`تحديد ${group.className}`}
                            data-testid={`class-toggle-${group.classId}`}
                            onClick={() => toggleClass(group.sections)}
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                              allClassSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : someClassSelected
                                ? 'bg-emerald-100 border-emerald-500 text-emerald-700 dark:bg-emerald-500/25 dark:border-emerald-400 dark:text-emerald-200'
                                : 'bg-white border-slate-300 dark:bg-slate-900 dark:border-slate-600'
                            }`}
                          >
                            {allClassSelected ? (
                              <Check className="w-3 h-3" />
                            ) : someClassSelected ? (
                              <span className="w-2 h-0.5 rounded bg-current" />
                            ) : null}
                          </button>

                          {/* Class Name: Long-press drags, quick tap toggles selection */}
                          <span
                            onPointerDown={(e) =>
                              handleLabelPointerDown(e, {
                                type: 'class',
                                id: group.classId,
                                label: group.className,
                              })
                            }
                            onClick={() => {
                              if (suppressClickRef.current) return;
                              toggleClass(group.sections);
                            }}
                            className="select-none cursor-grab active:cursor-grabbing text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate flex-1"
                          >
                            {group.className}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                          {fmt(group.totalStudents)} طالب
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pr-6">
                        {group.sections.map((sec) => {
                          const isChecked = selectedKeySet.has(sec.key);
                          const isSecDragged =
                            activeDrag?.type === 'section' && activeDrag.id === sec.key;
                          const secDropPos =
                            activeDrag?.type === 'section' &&
                            activeDrag.parentClassId === group.classId &&
                            activeDrag.targetId === sec.key
                              ? activeDrag.position
                              : null;

                          return (
                            <div
                              key={sec.key}
                              data-dnd-section-key={sec.key}
                              data-dnd-parent-class-id={group.classId}
                              data-drop-position={secDropPos || undefined}
                              className={`inline-flex items-center gap-1 pr-1 pl-2 py-1 rounded-lg text-xs font-medium border transition-[opacity,transform,border-color,box-shadow] duration-150 ${
                                isSecDragged
                                  ? 'opacity-45 scale-[0.97] border-emerald-400 bg-emerald-50/70 dark:border-emerald-500/60 dark:bg-emerald-500/20'
                                  : isChecked
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-200'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                              } ${
                                secDropPos === 'before'
                                  ? 'border-r-[3px] border-r-emerald-500 shadow-[3px_0_8px_rgba(16,185,129,0.28)]'
                                  : secDropPos === 'after'
                                  ? 'border-l-[3px] border-l-emerald-500 shadow-[-3px_0_8px_rgba(16,185,129,0.28)]'
                                  : ''
                              }`}
                            >
                              {/* Section Drag Handle */}
                              <span
                                role="button"
                                tabIndex={-1}
                                aria-label={`سحب لإعادة ترتيب شعبة ${sec.sectionName}`}
                                data-testid={`section-drag-handle-${sec.key}`}
                                onPointerDown={(e) =>
                                  handleGripPointerDown(e, {
                                    type: 'section',
                                    id: sec.key,
                                    parentClassId: group.classId,
                                    label: `${group.className} — ${sec.sectionName}`,
                                  })
                                }
                                className="touch-none select-none cursor-grab active:cursor-grabbing p-0.5 rounded text-slate-400 hover:text-emerald-600 dark:text-slate-500 dark:hover:text-emerald-300 shrink-0"
                              >
                                <GripVertical className="w-3 h-3" />
                              </span>

                              {/* Independent Section Checkbox Toggle */}
                              <button
                                type="button"
                                onClick={() => toggleSection(sec.key)}
                                data-testid={`section-toggle-${sec.key}`}
                                aria-label={`تحديد شعبة ${sec.sectionName}`}
                                className="shrink-0 flex items-center justify-center"
                              >
                                {isChecked ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                )}
                              </button>

                              {/* Section Name: Long-press drags within same class, quick tap toggles */}
                              <span
                                onPointerDown={(e) =>
                                  handleLabelPointerDown(e, {
                                    type: 'section',
                                    id: sec.key,
                                    parentClassId: group.classId,
                                    label: `${group.className} — ${sec.sectionName}`,
                                  })
                                }
                                onClick={() => {
                                  if (suppressClickRef.current) return;
                                  toggleSection(sec.key);
                                }}
                                className="select-none cursor-grab active:cursor-grabbing inline-flex items-center gap-1"
                              >
                                <span>{sec.sectionName}</span>
                                <span className="text-[10px] opacity-75 tabular-nums">
                                  ({fmt(sec.studentCount)})
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Floating Drag Ghost Indicator */}
            {activeDrag && (
              <div
                aria-hidden="true"
                className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-400 bg-white/95 dark:bg-slate-900/95 text-emerald-800 dark:text-emerald-200 text-xs font-bold shadow-lg backdrop-blur-sm"
                style={{
                  left: `${activeDrag.clientX}px`,
                  top: `${activeDrag.clientY - 18}px`,
                }}
              >
                <GripVertical className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{activeDrag.label}</span>
              </div>
            )}
          </section>

          {/* 2. General Exemption Settings */}
          <section
            aria-label="إعدادات الإعفاء العام"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    استثناء طلبة الإعفاء العام
                  </h2>
                  {excludeGeneralExempt && (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
                      مستبعد: {fmt(result.excludedGeneralExemptCount)}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={excludeGeneralExempt}
                data-testid="toggle-exclude-general-exempt"
                onClick={() => {
                  setExcludeGeneralExempt((prev) => !prev);
                  setStatusMessage(null);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
                  excludeGeneralExempt
                    ? 'bg-emerald-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    excludeGeneralExempt ? '-translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* 3. Numbering Settings */}
          <section
            aria-label="إعدادات الترقيم"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                <Hash className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                الترقيم
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {(
                [
                  { id: 'global' as const, title: 'التسلسل العام' },
                  { id: 'per_class' as const, title: 'التسلسل حسب الصف' },
                  { id: 'per_section' as const, title: 'التسلسل حسب الشعبة' },
                ]
              ).map((opt) => {
                const active = numberingMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`numbering-mode-${opt.id}`}
                    onClick={() => {
                      setNumberingMode(opt.id);
                      setStatusMessage(null);
                    }}
                    className={`w-full text-right rounded-xl border px-3 py-2.5 transition-colors flex items-center gap-2.5 ${
                      active
                        ? 'border-emerald-400 bg-emerald-50/80 dark:border-emerald-500/50 dark:bg-emerald-500/15'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        active
                          ? 'border-emerald-600 dark:border-emerald-400'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {active && (
                        <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                      )}
                    </span>
                    <span
                      className={`text-xs sm:text-sm font-bold ${
                        active
                          ? 'text-emerald-900 dark:text-emerald-200'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {opt.title}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Global Start Point Selector (only for Global mode) */}
            {numberingMode === 'global' && (
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="exam-slips-global-start"
                    className="text-xs font-bold text-emerald-900 dark:text-emerald-200"
                  >
                    نقطة بداية التسلسل العام
                  </label>
                  {result.excludedBeforeStartPointCount > 0 && (
                    <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
                      متجاوز: {fmt(result.excludedBeforeStartPointCount)}
                    </span>
                  )}
                </div>
                <select
                  id="exam-slips-global-start"
                  data-testid="global-start-select"
                  value={result.effectiveGlobalStartKey}
                  disabled={result.selectedOrderedSections.length === 0}
                  onChange={(e) => {
                    setGlobalStartKey(e.target.value);
                    setStatusMessage(null);
                  }}
                  className="w-full h-9 px-3 rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  {result.selectedOrderedSections.length === 0 ? (
                    <option value="">اختر صفاً وشعبة</option>
                  ) : (
                    result.selectedOrderedSections.map((sec) => (
                      <option key={sec.key} value={sec.key}>
                        {sec.className} — {sec.sectionName} ({fmt(sec.studentCount)})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </section>

          {/* 4. Paper Settings */}
          <section
            aria-label="إعدادات الورقة"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                <Maximize2 className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                الورقة
              </h2>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  حجم الورقة
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {EXAM_SLIP_PAPER_SIZE_OPTIONS.map((opt) => {
                    const active = layoutSettings.paperSize === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`paper-size-${opt.id}`}
                        onClick={() => {
                          setLayoutSettings((prev) => ({
                            ...prev,
                            paperSize: opt.id as ExamSlipPaperSize,
                          }));
                          setStatusMessage(null);
                        }}
                        className={`rounded-xl border px-2 py-2 text-center transition-colors ${
                          active
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-100'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs sm:text-sm font-bold">{opt.label}</div>
                        <div className="text-[10px] opacity-75 tabular-nums">
                          {opt.dimensionsLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  اتجاه الورقة
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'portrait' as const, label: 'عمودي' },
                      { id: 'landscape' as const, label: 'أفقي' },
                    ] as Array<{ id: ExamSlipOrientation; label: string }>
                  ).map((opt) => {
                    const active = layoutSettings.orientation === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`orientation-${opt.id}`}
                        onClick={() => {
                          setLayoutSettings((prev) => ({ ...prev, orientation: opt.id }));
                          setStatusMessage(null);
                        }}
                        className={`h-9 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                          active
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-100'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 5. Grid Distribution, Margins & Gaps */}
          <section
            aria-label="إعدادات توزيع القصاصات"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                  <Grid3X3 className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  التوزيع والهوامش
                </h2>
              </div>

              <button
                type="button"
                onClick={resetLayoutDefaults}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>الافتراضي (٢×٨)</span>
              </button>
            </div>

            {/* Columns & Rows */}
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  أفقياً (الأعمدة)
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  data-testid="input-cols"
                  value={Number.isNaN(layoutSettings.cols) ? '' : layoutSettings.cols}
                  onChange={(e) => updateLayoutNumber('cols', e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  عمودياً (الصفوف)
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  data-testid="input-rows"
                  value={Number.isNaN(layoutSettings.rows) ? '' : layoutSettings.rows}
                  onChange={(e) => updateLayoutNumber('rows', e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </label>
            </div>

            {/* 4 Margins */}
            <div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                هوامش الصفحة (مم)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { field: 'marginTopMm', label: 'أعلى' },
                    { field: 'marginRightMm', label: 'يمين' },
                    { field: 'marginBottomMm', label: 'أسفل' },
                    { field: 'marginLeftMm', label: 'يسار' },
                  ] as const
                ).map(({ field, label }) => (
                  <label key={field} className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      data-testid={`input-${field}`}
                      value={Number.isNaN(layoutSettings[field]) ? '' : layoutSettings[field]}
                      onChange={(e) => updateLayoutNumber(field, e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Gaps */}
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  المسافة الأفقية (مم)
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  data-testid="input-gapXMm"
                  value={Number.isNaN(layoutSettings.gapXMm) ? '' : layoutSettings.gapXMm}
                  onChange={(e) => updateLayoutNumber('gapXMm', e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  المسافة العمودية (مم)
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  data-testid="input-gapYMm"
                  value={Number.isNaN(layoutSettings.gapYMm) ? '' : layoutSettings.gapYMm}
                  onChange={(e) => updateLayoutNumber('gapYMm', e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </label>
            </div>

            {/* Overflow / Validation Warning Banner */}
            {!result.layout.valid && (
              <div
                role="alert"
                data-testid="layout-validation-error"
                className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1"
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>التوزيع غير صالح للطباعة</span>
                </div>
                <ul className="list-disc pr-5 space-y-0.5">
                  {result.layout.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 5b. Independent Text Formatting Panels (All 8 visible slip elements) */}
          <ExamSlipsTextStylePanels
            textStyles={textStyles}
            layout={result.layout}
            sampleEntry={sampleEntry}
            fitReport={fitReport}
            onChangeStudentNameStyle={handleStudentNameStyleChange}
            onChangeClassSectionGroup={handleClassSectionGroupChange}
            onChangeFieldLabelsStyle={handleFieldLabelsStyleChange}
            onChangeSequenceStyle={handleSequenceStyleChange}
          />
        </div>

        {/* 6. Live Preview Column (7 cols on xl) */}
        <section
          aria-label="المعاينة الحية"
          className="xl:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col"
        >
          {/* Preview Toolbar */}
          <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                <Eye className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                المعاينة
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Page Selector */}
              {result.totalPages > 1 && (
                <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 h-8">
                  <button
                    type="button"
                    aria-label="الصفحة السابقة"
                    onClick={() =>
                      setPreviewPageFilter((prev) =>
                        prev === 'all' ? 1 : Math.max(1, prev - 1)
                      )
                    }
                    className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPageFilter('all')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                      previewPageFilter === 'all'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {previewPageFilter === 'all'
                      ? `كل الصفحات (${fmt(result.totalPages)})`
                      : `صفحة ${fmt(previewPageFilter)} / ${fmt(result.totalPages)}`}
                  </button>
                  <button
                    type="button"
                    aria-label="الصفحة التالية"
                    onClick={() =>
                      setPreviewPageFilter((prev) =>
                        prev === 'all'
                          ? 1
                          : Math.min(result.totalPages, prev + 1)
                      )
                    }
                    className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Zoom Controls */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 h-8">
                <button
                  type="button"
                  aria-label="تصغير المعاينة"
                  onClick={() =>
                    setPreviewScale((s) => Math.max(0.35, Math.round((s - 0.1) * 100) / 100))
                  }
                  className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 min-w-[38px] text-center tabular-nums">
                  {fmt(Math.round(previewScale * 100))}%
                </span>
                <button
                  type="button"
                  aria-label="تكبير المعاينة"
                  onClick={() =>
                    setPreviewScale((s) => Math.min(1.25, Math.round((s + 0.1) * 100) / 100))
                  }
                  className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Non-blocking overflow warning inside preview (never printed) */}
          {fitReport.hasWarning && result.layout.valid && result.includedStudentCount > 0 && (
            <div
              role="alert"
              className="px-4 py-2 border-b border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{fitReport.warnings[0]}</span>
            </div>
          )}

          {/* Preview Canvas */}
          <div className="p-4 sm:p-6 bg-slate-100/90 dark:bg-slate-950/60 overflow-auto min-h-[540px] max-h-[820px] flex justify-center">
            {!result.layout.valid ? (
              <div className="my-auto max-w-sm rounded-2xl border border-rose-200 bg-white dark:border-rose-500/40 dark:bg-slate-900 p-6 text-center space-y-2 shadow-sm">
                <AlertTriangle className="w-8 h-8 mx-auto text-rose-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  التوزيع يتجاوز حدود الورقة
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  عدّل الأعمدة أو الصفوف أو الهوامش أو المسافات.
                </p>
              </div>
            ) : result.includedStudentCount === 0 ? (
              <div className="my-auto max-w-sm rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 p-6 text-center space-y-2 shadow-sm">
                <Scissors className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  لا توجد قصاصات للمعاينة
                </h3>
              </div>
            ) : (
              <div
                style={{
                  width: `${scaledPageWidthPx}px`,
                  minWidth: `${scaledPageWidthPx}px`,
                  height: `${scaledContainerHeightPx}px`,
                  overflow: 'visible',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    width: `${rawPageWidthPx}px`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                  }}
                >
                  {previewPageFilter === 'all' ? (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: `${previewGapPx}px`,
                        alignItems: 'center',
                      }}
                    >
                      {result.pages.map((p) => (
                        <div
                          key={`preview-wrap-${p.pageNumber}`}
                          style={{
                            width: `${scaledPageWidthPx}px`,
                            height: `${scaledPageHeightPx}px`,
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'flex-start',
                            overflow: 'visible',
                          }}
                        >
                          <ExamSlipsDocument
                            pages={[p]}
                            layout={result.layout}
                            textStyles={textStyles}
                            previewScale={previewScale}
                            previewPageGapPx={0}
                            isPreview
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <ExamSlipsDocument
                      pages={result.pages}
                      layout={result.layout}
                      textStyles={textStyles}
                      previewScale={previewScale}
                      previewPageGapPx={0}
                      isPreview
                      visiblePageNumber={previewPageFilter}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Offscreen 1:1 unscaled document used directly by BOTH Print and PDF export */}
      {canOutput && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-99999px',
            top: 0,
            pointerEvents: 'none',
            opacity: 0,
            zIndex: -1,
          }}
        >
          <ExamSlipsDocument
            ref={printDocumentRef}
            pages={result.pages}
            layout={result.layout}
            textStyles={textStyles}
            isPreview={false}
          />
        </div>
      )}
      </div>

      {/* Independent Seating Map Section */}
      {activeSectionTab === 'seating_map' && (
        <SeatingMapSection
          academicYears={academicYears}
          classes={classes}
          sections={sections}
          students={students}
        />
      )}
    </div>
  );
};
