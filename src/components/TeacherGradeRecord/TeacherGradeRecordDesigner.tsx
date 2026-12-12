import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  AppSettings,
  ExportedTeacherGradeRecordTemplateFile,
  PaperSize,
  StudentCardDynamicField,
  StudentCardElement,
  StudentCardFillMode,
  StudentCardGradientConfig,
  StudentCardGradientStop,
  StudentCardZone,
  TeacherGradeRecordColumnConfig,
  TeacherGradeRecordColumnKey,
  TeacherGradeRecordGradeColumnKey,
  TeacherGradeRecordRowConfig,
  TeacherGradeRecordTableConfig,
  TeacherGradeRecordTemplateConfig,
} from '../../types';
import { db } from '../../services/storage';
import { getPaperDimensionsMm } from '../../services/printService';
import {
  buildElementFontFamilyCss,
  getAvailableDeviceFonts,
} from '../../services/fontService';
import { usePaperAutoFit } from '../../hooks/usePaperAutoFit';
import { computeScaledPaperBox } from '../../utils/paperScale';
import {
  applyUnifiedTeacherGradeRecordColumnWidth,
  clampTeacherGradeRecordColumnWidthMm,
  DEFAULT_TEACHER_GRADE_RECORD_COLUMNS,
  DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR,
  DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR,
  DEFAULT_TEACHER_RECORD_TABLE_HEADER_HEIGHT_MM,
  DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
  detectTeacherGradeRecordOverflow,
  isLockedTeacherGradeRecordColumn,
  isTeacherGradeRecordGradeWidthControlledColumn,
  normalizeTeacherGradeRecordDesignMargins,
  normalizeTeacherGradeRecordTemplate,
  paginateTeacherGradeRecordRows,
  resetUnifiedTeacherGradeRecordColumnWidths,
  resolveTeacherGradeRecordEffectiveRows,
  resolveTeacherGradeRecordTableMetrics,
  resolveTeacherGradeRecordZoneHeights,
  setIndependentTeacherGradeRecordColumnWidth,
  setTeacherGradeRecordColumnVisibility,
  showAllTeacherGradeRecordColumns,
  TeacherGradeRecordRowData,
} from '../../utils/teacherGradeRecordUtils';
import {
  buildGradientCss,
  DEFAULT_RECT_GRADIENT,
  ResizeHandleDirection,
} from '../Reports/StudentCardCanvas';
import {
  resolveTeacherRecordDynamicValue,
  resolveTeacherRecordTextWithTokens,
  TEACHER_RECORD_DYNAMIC_FIELD_METADATA,
  TeacherGradeRecordCanvas,
} from './TeacherGradeRecordCanvas';
import {
  Save,
  RotateCcw,
  Undo2,
  Redo2,
  Type,
  Image as ImageIcon,
  Plus,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  AlignRight,
  AlignCenter,
  AlignLeft,
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Printer,
  Minus,
  Square,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
  Layers,
  Grid,
  ArrowRight,
  SlidersHorizontal,
  Download,
  Upload,
  AlertTriangle,
  X,
  ClipboardCheck,
  Users,
  Frame,
  Maximize2,
  Lock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionDropdown, MotionModal } from '../../motion/primitives';

interface TeacherGradeRecordDesignerProps {
  initialConfig: TeacherGradeRecordTemplateConfig;
  rows: TeacherGradeRecordRowData[];
  rowsScopeKey?: string;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  subjectName?: string;
  maxScore: number;
  settings: AppSettings;
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
  onPaperSizeChange?: (size: PaperSize) => void;
  onOrientationChange?: (orientation: 'portrait' | 'landscape') => void;
  gradesLoaded: boolean;
  onToggleGradesLoaded: (loaded: boolean) => void;
  onSaved?: (config: TeacherGradeRecordTemplateConfig) => void;
  onLiveConfigChange?: (config: TeacherGradeRecordTemplateConfig) => void;
  onOpenPrintPreview?: () => void;
  onOpenBatchExport?: () => void;
  onExitEditor?: () => void;
}

const COLOR_SWATCHES = [
  '#000000',
  '#0F172A',
  '#334155',
  '#C5A15A',
  '#8C6B2D',
  '#1E3A8A',
  '#065F46',
  '#991B1B',
];

const GRADIENT_PRESETS: Array<{
  id: string;
  label: string;
  gradient: StudentCardGradientConfig;
}> = [
  {
    id: 'gold',
    label: 'ذهبي',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#A67C2E', position: 0 },
        { color: '#E8D08B', position: 50 },
        { color: '#8C6420', position: 100 },
      ],
    },
  },
  {
    id: 'gold-light',
    label: 'ذهبي فاتح',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#FFFDF7', position: 0 },
        { color: '#F8EBCB', position: 55 },
        { color: '#EBD29B', position: 100 },
      ],
    },
  },
  {
    id: 'blue',
    label: 'أزرق',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#1E3A8A', position: 0 },
        { color: '#2563EB', position: 50 },
        { color: '#60A5FA', position: 100 },
      ],
    },
  },
  {
    id: 'blue-light',
    label: 'أزرق فاتح',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#F0F7FF', position: 0 },
        { color: '#DBEAFE', position: 55 },
        { color: '#BFDBFE', position: 100 },
      ],
    },
  },
  {
    id: 'green',
    label: 'أخضر',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#065F46', position: 0 },
        { color: '#10B981', position: 55 },
        { color: '#6EE7B7', position: 100 },
      ],
    },
  },
  {
    id: 'ivory',
    label: 'عاجي رسمي',
    gradient: {
      type: 'linear',
      angle: 180,
      stops: [
        { color: '#FFFFFF', position: 0 },
        { color: '#FAF7EF', position: 55 },
        { color: '#EFE4C9', position: 100 },
      ],
    },
  },
  {
    id: 'teal',
    label: 'تركوازي',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#0F766E', position: 0 },
        { color: '#14B8A6', position: 55 },
        { color: '#99F6E4', position: 100 },
      ],
    },
  },
  {
    id: 'silver',
    label: 'فضي ناعم',
    gradient: {
      type: 'linear',
      angle: 180,
      stops: [
        { color: '#F8FAFC', position: 0 },
        { color: '#E2E8F0', position: 55 },
        { color: '#CBD5E1', position: 100 },
      ],
    },
  },
];

function adjustElementsForZoneHeights(
  elements: StudentCardElement[],
  oldHeaderPct: number,
  oldFooterPct: number,
  newHeaderPct: number,
  newFooterPct: number
): StudentCardElement[] {
  const oldFooterTop = 100 - oldFooterPct;
  const newFooterTop = 100 - newFooterPct;

  return elements.map((el) => {
    const zone: StudentCardZone =
      el.zone ||
      (el.y + el.height / 2 >= oldFooterTop ? 'footer' : 'header');

    if (zone === 'header') {
      const scaledY = oldHeaderPct > 0 ? (el.y / oldHeaderPct) * newHeaderPct : el.y;
      const scaledH = oldHeaderPct > 0 ? (el.height / oldHeaderPct) * newHeaderPct : el.height;
      return {
        ...el,
        zone: 'header',
        y: Math.round(Math.max(0, Math.min(Math.max(0.5, newHeaderPct - 1), scaledY)) * 10) / 10,
        height: Math.round(Math.max(1.5, Math.min(newHeaderPct, scaledH)) * 10) / 10,
      };
    }

    const relTop = el.y - oldFooterTop;
    const scaledRelTop = oldFooterPct > 0 ? (relTop / oldFooterPct) * newFooterPct : relTop;
    const scaledH = oldFooterPct > 0 ? (el.height / oldFooterPct) * newFooterPct : el.height;
    const nextY = newFooterTop + scaledRelTop;

    return {
      ...el,
      zone: 'footer',
      y: Math.round(Math.max(newFooterTop, Math.min(99, nextY)) * 10) / 10,
      height: Math.round(Math.max(1.5, Math.min(newFooterPct, scaledH)) * 10) / 10,
    };
  });
}

function getElementSummaryLabel(el: StudentCardElement): string {
  if (el.type === 'text') {
    const clean = (el.text || '').replace(/\s+/g, ' ').trim();
    return clean ? `نص: ${clean.slice(0, 22)}${clean.length > 22 ? '…' : ''}` : 'نص حر';
  }
  if (el.type === 'dynamic') {
    const meta = TEACHER_RECORD_DYNAMIC_FIELD_METADATA.find((m) => m.field === el.dynamicField);
    return `بيان: ${meta?.label || el.dynamicField || 'ديناميكي'}`;
  }
  if (el.type === 'logo') return 'شعار المدرسة';
  if (el.shapeKind === 'frame') return 'إطار / حدود';
  if (el.shapeKind === 'rect') return 'مربع / مستطيل';
  if (el.shapeKind === 'line') {
    return el.lineOrientation === 'vertical' ? 'خط عمودي' : 'خط أفقي';
  }
  return 'عنصر تصميم';
}

function collectUsedFontFamilies(config: TeacherGradeRecordTemplateConfig): string[] {
  const set = new Set<string>();
  (config.elements || []).forEach((el) => {
    const f = el.fontFamily?.trim();
    if (f) set.add(f);
  });
  const tableFont = config.tableConfig?.tableFontFamily?.trim();
  if (tableFont) set.add(tableFont);
  return Array.from(set);
}

function getFallbackFontForMissing(installedFonts: string[]): string {
  const preferred = ['Cairo', 'Tajawal', 'Amiri', 'Arial', 'Tahoma', 'Segoe UI'];
  for (const p of preferred) {
    const found = installedFonts.find((f) => f.toLowerCase() === p.toLowerCase());
    if (found) return found;
  }
  return installedFonts[0] || 'Cairo';
}

interface PendingImportSummary {
  file: ExportedTeacherGradeRecordTemplateFile;
  missingFonts: string[];
  fallbackFont: string;
  embeddedLogo?: string;
  applyEmbeddedLogoToSettings: boolean;
}

export const TeacherGradeRecordDesigner: React.FC<TeacherGradeRecordDesignerProps> = ({
  initialConfig,
  rows,
  rowsScopeKey,
  academicYearName,
  className,
  sectionName,
  subjectName,
  maxScore,
  settings,
  paperSize,
  orientation,
  onPaperSizeChange,
  onOrientationChange,
  gradesLoaded,
  onToggleGradesLoaded,
  onSaved,
  onLiveConfigChange,
  onOpenPrintPreview,
  onOpenBatchExport,
  onExitEditor,
}) => {
  const [config, setConfig] = useState<TeacherGradeRecordTemplateConfig>(() =>
    normalizeTeacherGradeRecordTemplate(initialConfig)
  );
  const [undoStack, setUndoStack] = useState<TeacherGradeRecordTemplateConfig[]>([]);
  const [redoStack, setRedoStack] = useState<TeacherGradeRecordTemplateConfig[]>([]);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [showMiddleGuide, setShowMiddleGuide] = useState(true);
  const [showCenterSnapX, setShowCenterSnapX] = useState(false);
  const [activeDesignerPageIdx, setActiveDesignerPageIdx] = useState(0);

  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');
  const {
    viewportRef: designerViewportRef,
    fitMode,
    activeScale: zoom,
    zoomPercent,
    zoomIn,
    zoomOut,
    fitToScreen,
  } = usePaperAutoFit({
    paperWidthMm: dims.widthMm,
    paperHeightMm: dims.heightMm,
    extraPaddingX: 28,
    extraPaddingY: 28,
    minScale: 0.25,
    maxScale: 2,
    allowUpscale: false,
    resetKey: `${paperSize}-${orientation}`,
  });

  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [selectedDynamicField, setSelectedDynamicField] =
    useState<StudentCardDynamicField>('subjectName');
  const [deviceFonts, setDeviceFonts] = useState<string[]>([]);
  const [isLoadingFonts, setIsLoadingFonts] = useState(false);
  const [fontDropdownOpen, setFontDropdownOpen] = useState(false);
  const [fontSearchQuery, setFontSearchQuery] = useState('');
  const [tableFontDropdownOpen, setTableFontDropdownOpen] = useState(false);
  const [tableFontSearchQuery, setTableFontSearchQuery] = useState('');
  const [pendingImport, setPendingImport] = useState<PendingImportSummary | null>(null);

  const [marginsPanelOpen, setMarginsPanelOpen] = useState(false);
  const [zonesPanelOpen, setZonesPanelOpen] = useState(false);
  const [tablePanelOpen, setTablePanelOpen] = useState(true);
  const [tableColsSectionOpen, setTableColsSectionOpen] = useState(true);
  const [tableManageRowsSectionOpen, setTableManageRowsSectionOpen] = useState(false);
  const [tableHeaderSectionOpen, setTableHeaderSectionOpen] = useState(true);
  const [tableRowsSectionOpen, setTableRowsSectionOpen] = useState(true);
  const [tableAdvancedRowsOpen, setTableAdvancedRowsOpen] = useState(false);
  const [tableTypographySectionOpen, setTableTypographySectionOpen] = useState(false);
  const [selectedCustomRowStudentId, setSelectedCustomRowStudentId] = useState<string>('');
  const [uniformWidthInput, setUniformWidthInput] = useState<string>(() =>
    String(
      initialConfig?.tableConfig?.uniformGradeColumnWidthMm ??
        DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM
    )
  );

  const canvasRef = useRef<HTMLDivElement>(null);
  const fontPickerRef = useRef<HTMLDivElement>(null);
  const tableFontPickerRef = useRef<HTMLDivElement>(null);
  const textEditorRef = useRef<HTMLTextAreaElement>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const tableSliderSnapshotRef = useRef<TeacherGradeRecordTemplateConfig | null>(null);
  const configRef = useRef<TeacherGradeRecordTemplateConfig>(config);
  configRef.current = config;

  const interactionRef = useRef<{
    mode: 'drag' | 'resize' | 'zone-header' | 'zone-footer';
    elementId?: string;
    handle?: ResizeHandleDirection;
    startClientX: number;
    startClientY: number;
    startEl?: StudentCardElement;
    snapshotBeforeDrag: TeacherGradeRecordTemplateConfig;
    moved: boolean;
  } | null>(null);

  const loadFonts = useCallback(async (forceRefresh = false) => {
    setIsLoadingFonts(true);
    try {
      const res = await getAvailableDeviceFonts(forceRefresh);
      setDeviceFonts(res.fonts);
    } finally {
      setIsLoadingFonts(false);
    }
  }, []);

  useEffect(() => {
    loadFonts(false);
  }, [loadFonts]);

  useEffect(() => {
    onLiveConfigChange?.(config);
  }, [config, onLiveConfigChange]);

  const effectiveDesignerRows = useMemo(
    () => resolveTeacherGradeRecordEffectiveRows(rows, config, rowsScopeKey),
    [rows, config, rowsScopeKey]
  );

  useEffect(() => {
    if (
      effectiveDesignerRows.length > 0 &&
      !effectiveDesignerRows.some((r) => (r._rowId || r.student.id) === selectedCustomRowStudentId)
    ) {
      setSelectedCustomRowStudentId(
        effectiveDesignerRows[0]._rowId || effectiveDesignerRows[0].student.id
      );
    } else if (effectiveDesignerRows.length === 0 && selectedCustomRowStudentId !== '') {
      setSelectedCustomRowStudentId('');
    }
  }, [effectiveDesignerRows, selectedCustomRowStudentId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) {
        setFontDropdownOpen(false);
      }
      if (tableFontPickerRef.current && !tableFontPickerRef.current.contains(e.target as Node)) {
        setTableFontDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const commitConfigChange = useCallback(
    (
      updater: (prev: TeacherGradeRecordTemplateConfig) => TeacherGradeRecordTemplateConfig,
      pushHistory = true
    ) => {
      setConfig((prev) => {
        const next = normalizeTeacherGradeRecordTemplate(updater(prev));
        if (pushHistory) {
          setUndoStack((stack) => [...stack.slice(-39), prev]);
          setRedoStack([]);
        }
        return next;
      });
      setHasUnsavedChanges(true);
    },
    []
  );

  const updateTableConfig = useCallback(
    (
      updater: (prevTable: TeacherGradeRecordTableConfig) => TeacherGradeRecordTableConfig,
      pushHistory = true
    ) => {
      commitConfigChange((prev) => {
        const currentTable = normalizeTeacherGradeRecordTemplate(prev).tableConfig!;
        return {
          ...prev,
          tableConfig: updater(currentTable),
        };
      }, pushHistory);
    },
    [commitConfigChange]
  );

  const beginTableSliderDrag = useCallback(() => {
    if (!tableSliderSnapshotRef.current) {
      tableSliderSnapshotRef.current = JSON.parse(JSON.stringify(configRef.current));
    }
  }, []);

  const endTableSliderDrag = useCallback(() => {
    const snap = tableSliderSnapshotRef.current;
    tableSliderSnapshotRef.current = null;
    if (!snap) return;
    if (JSON.stringify(snap) !== JSON.stringify(configRef.current)) {
      setUndoStack((stack) => [...stack.slice(-39), snap]);
      setRedoStack([]);
    }
  }, []);

  const handleUpdateZoneHeights = useCallback(
    (nextHeader?: number, nextFooter?: number, pushHistory = true) => {
      commitConfigChange((prev) => {
        const curZones = resolveTeacherGradeRecordZoneHeights(prev);
        const minH = 8;
        const minF = 6;
        const minM = 20;
        const targetH =
          nextHeader !== undefined
            ? Math.round(
                Math.max(
                  minH,
                  Math.min(100 - minM - curZones.footerHeightPercent, nextHeader)
                ) * 10
              ) / 10
            : curZones.headerHeightPercent;
        const targetF =
          nextFooter !== undefined
            ? Math.round(
                Math.max(minF, Math.min(100 - minM - targetH, nextFooter)) * 10
              ) / 10
            : curZones.footerHeightPercent;

        const adjustedElements = adjustElementsForZoneHeights(
          prev.elements || [],
          curZones.headerHeightPercent,
          curZones.footerHeightPercent,
          targetH,
          targetF
        );

        return {
          ...prev,
          headerHeightPercent: targetH,
          footerHeightPercent: targetF,
          elements: adjustedElements,
        };
      }, pushHistory);
    },
    [commitConfigChange]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setRedoStack((r) => [...r, configRef.current]);
      setConfig(normalizeTeacherGradeRecordTemplate(previous));
      setHasUnsavedChanges(true);
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((u) => [...u, configRef.current]);
      setConfig(normalizeTeacherGradeRecordTemplate(next));
      setHasUnsavedChanges(true);
      return stack.slice(0, -1);
    });
  }, []);

  const selectedElement = useMemo(
    () => (config.elements || []).find((el) => el.id === selectedElementId) || null,
    [config.elements, selectedElementId]
  );

  const updateSelectedElement = useCallback(
    (patch: Partial<StudentCardElement>, pushHistory = true) => {
      if (!selectedElementId) return;
      commitConfigChange(
        (prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) =>
            el.id === selectedElementId ? { ...el, ...patch } : el
          ),
        }),
        pushHistory
      );
    },
    [commitConfigChange, selectedElementId]
  );

  const getMaxZIndex = (elements: StudentCardElement[]) =>
    elements.reduce((max, el) => Math.max(max, el.zIndex ?? 1), 1);

  const handleAddTextElement = () => {
    const id = `tgr-text-${Date.now()}`;
    const newEl: StudentCardElement = {
      id,
      type: 'text',
      zone: 'header',
      x: 30,
      y: 6,
      width: 40,
      height: 7,
      zIndex: getMaxZIndex(config.elements || []) + 1,
      visible: true,
      text: 'نص جديد — {{subjectName}}',
      fontFamily: 'Cairo',
      fontSize: 10.5,
      fontWeight: 'bold',
      fontColor: '#0F172A',
      textAlign: 'center',
      verticalAlign: 'middle',
      direction: 'rtl',
      lineHeight: 1.4,
      letterSpacing: 0,
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), newEl],
    }));
    setSelectedElementId(id);
  };

  const handleAddDynamicElement = (field: StudentCardDynamicField) => {
    const meta = TEACHER_RECORD_DYNAMIC_FIELD_METADATA.find((m) => m.field === field);
    if (!meta) return;
    const zones = resolveTeacherGradeRecordZoneHeights(config);
    const id = `tgr-dyn-${field}-${Date.now()}`;
    const isFooter = meta.defaultZone === 'footer';
    const targetY = isFooter
      ? Math.min(94, zones.footerTopPercent + 2.5)
      : Math.min(Math.max(1, zones.headerHeightPercent - meta.defaultHeight - 2), 8);

    const newEl: StudentCardElement = {
      id,
      type: 'dynamic',
      zone: meta.defaultZone,
      dynamicField: field,
      prefixLabel: meta.defaultPrefix,
      suffixLabel: '',
      x: 32,
      y: Math.round(targetY * 10) / 10,
      width: meta.defaultWidth,
      height: meta.defaultHeight,
      zIndex: getMaxZIndex(config.elements || []) + 1,
      visible: true,
      fontFamily: 'Cairo',
      fontSize: meta.defaultFontSize,
      fontWeight: 'bold',
      fontColor: '#0F172A',
      textAlign: 'right',
      verticalAlign: 'middle',
      direction: 'rtl',
      lineHeight: 1.35,
      letterSpacing: 0,
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), newEl],
    }));
    setSelectedElementId(id);
  };

  const handleAddLogoElement = () => {
    const id = `tgr-logo-${Date.now()}`;
    const newEl: StudentCardElement = {
      id,
      type: 'logo',
      zone: 'header',
      x: 45,
      y: 2,
      width: 10,
      height: 10,
      zIndex: getMaxZIndex(config.elements || []) + 1,
      visible: true,
      preserveAspectRatio: true,
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), newEl],
    }));
    setSelectedElementId(id);
  };

  const handleAddLineElement = (lineOrientation: 'horizontal' | 'vertical' = 'horizontal') => {
    const zones = resolveTeacherGradeRecordZoneHeights(config);
    const id = `tgr-line-${Date.now()}`;
    const isVert = lineOrientation === 'vertical';
    const newEl: StudentCardElement = {
      id,
      type: 'shape',
      shapeKind: 'line',
      lineOrientation,
      zone: 'header',
      x: isVert ? 50 : 6,
      y: isVert ? 2 : Math.max(2, zones.headerHeightPercent - 2.5),
      width: isVert ? 2 : 88,
      height: isVert ? Math.max(8, zones.headerHeightPercent - 4) : 1.5,
      zIndex: getMaxZIndex(config.elements || []) + 1,
      visible: true,
      strokeColor: '#0F172A',
      strokeWidth: 1.5,
      strokeOpacity: 1,
      strokeStyle: 'solid',
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), newEl],
    }));
    setSelectedElementId(id);
  };

  const handleAddRectElement = () => {
    const id = `tgr-rect-${Date.now()}`;
    const newEl: StudentCardElement = {
      id,
      type: 'shape',
      shapeKind: 'rect',
      zone: 'header',
      x: 15,
      y: 2,
      width: 30,
      height: 10,
      zIndex: 1,
      visible: true,
      strokeColor: '#CBD5E1',
      strokeWidth: 1,
      strokeOpacity: 1,
      strokeStyle: 'solid',
      fillMode: 'solid',
      fillColor: '#F8FAFC',
      fillGradient: JSON.parse(JSON.stringify(DEFAULT_RECT_GRADIENT)),
      borderRadius: 4,
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), newEl],
    }));
    setSelectedElementId(id);
  };

  const handleAddFrameElement = () => {
    const id = `tgr-frame-${Date.now()}`;
    const newEl: StudentCardElement = {
      id,
      type: 'shape',
      shapeKind: 'frame',
      zone: 'header',
      x: 1,
      y: 1,
      width: 98,
      height: 98,
      zIndex: 0,
      visible: true,
      strokeColor: '#C5A15A',
      strokeWidth: 2,
      strokeOpacity: 1,
      strokeStyle: 'solid',
      fillMode: 'transparent',
      fillColor: 'transparent',
      fillGradient: JSON.parse(JSON.stringify(DEFAULT_RECT_GRADIENT)),
      borderRadius: 4,
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), newEl],
    }));
    setSelectedElementId(id);
  };

  const handleInsertDynamicTokenIntoText = (field: StudentCardDynamicField | 'pageNumber' | 'totalPages') => {
    if (!selectedElement || selectedElement.type !== 'text') return;
    const token = `{{${field}}}`;
    const textarea = textEditorRef.current;
    const currentText = selectedElement.text || '';

    if (textarea && typeof textarea.selectionStart === 'number') {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd ?? start;
      const nextText = `${currentText.slice(0, start)}${token}${currentText.slice(end)}`;
      updateSelectedElement({ text: nextText });
      requestAnimationFrame(() => {
        if (textEditorRef.current) {
          textEditorRef.current.focus();
          const cursorPos = start + token.length;
          textEditorRef.current.setSelectionRange(cursorPos, cursorPos);
        }
      });
    } else {
      updateSelectedElement({ text: `${currentText}${currentText ? ' ' : ''}${token}` });
    }
  };

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedElement) return;
    const copyId = `tgr-el-${Date.now()}`;
    const copy: StudentCardElement = {
      ...JSON.parse(JSON.stringify(selectedElement)),
      id: copyId,
      x: Math.min(90, selectedElement.x + 2.5),
      y: Math.min(90, selectedElement.y + 2.5),
      zIndex: getMaxZIndex(configRef.current.elements || []) + 1,
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), copy],
    }));
    setSelectedElementId(copyId);
  }, [selectedElement, commitConfigChange]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedElementId) return;
    commitConfigChange((prev) => ({
      ...prev,
      elements: (prev.elements || []).filter((el) => el.id !== selectedElementId),
    }));
    setSelectedElementId(null);
  }, [selectedElementId, commitConfigChange]);

  const handleChangeLayer = (direction: 'front' | 'back' | 'forward' | 'backward') => {
    if (!selectedElement) return;
    const elements = (config.elements || []).slice().sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));
    const curZ = selectedElement.zIndex ?? 1;
    const maxZ = getMaxZIndex(elements);
    const minZ = elements.reduce((m, el) => Math.min(m, el.zIndex ?? 1), 1);

    let nextZ = curZ;
    if (direction === 'front') nextZ = maxZ + 1;
    else if (direction === 'back') nextZ = Math.max(0, minZ - 1);
    else if (direction === 'forward') nextZ = curZ + 1;
    else if (direction === 'backward') nextZ = Math.max(0, curZ - 1);

    updateSelectedElement({ zIndex: nextZ });
  };

  const handleElementMouseDown = (e: React.MouseEvent, elementId: string) => {
    const el = (config.elements || []).find((item) => item.id === elementId);
    if (!el) return;
    setSelectedElementId(elementId);
    interactionRef.current = {
      mode: 'drag',
      elementId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startEl: { ...el },
      snapshotBeforeDrag: JSON.parse(JSON.stringify(config)),
      moved: false,
    };
  };

  const handleResizeMouseDown = (
    e: React.MouseEvent,
    elementId: string,
    handle: ResizeHandleDirection
  ) => {
    const el = (config.elements || []).find((item) => item.id === elementId);
    if (!el) return;
    setSelectedElementId(elementId);
    interactionRef.current = {
      mode: 'resize',
      elementId,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startEl: { ...el },
      snapshotBeforeDrag: JSON.parse(JSON.stringify(config)),
      moved: false,
    };
  };

  const handleZoneDividerMouseDown = (e: React.MouseEvent, zone: 'header' | 'footer') => {
    interactionRef.current = {
      mode: zone === 'header' ? 'zone-header' : 'zone-footer',
      startClientX: e.clientX,
      startClientY: e.clientY,
      snapshotBeforeDrag: JSON.parse(JSON.stringify(config)),
      moved: false,
    };
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const active = interactionRef.current;
      const canvasEl = canvasRef.current;
      if (!active || !canvasEl) return;

      const rect = canvasEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (active.mode === 'zone-header' || active.mode === 'zone-footer') {
        const pointerYPct = Math.max(
          0,
          Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
        );
        const snapHalf = (v: number) => Math.round(v * 2) / 2;
        const baseZones = resolveTeacherGradeRecordZoneHeights(active.snapshotBeforeDrag);

        if (active.mode === 'zone-header') {
          const maxH = 100 - 20 - baseZones.footerHeightPercent;
          const nextHeader = Math.max(8, Math.min(maxH, snapHalf(pointerYPct)));
          if (Math.abs(nextHeader - baseZones.headerHeightPercent) >= 0.1) active.moved = true;
          const adjustedElements = adjustElementsForZoneHeights(
            active.snapshotBeforeDrag.elements || [],
            baseZones.headerHeightPercent,
            baseZones.footerHeightPercent,
            nextHeader,
            baseZones.footerHeightPercent
          );
          setConfig((prev) => ({
            ...prev,
            headerHeightPercent: nextHeader,
            footerHeightPercent: baseZones.footerHeightPercent,
            elements: adjustedElements,
          }));
          setHasUnsavedChanges(true);
        } else {
          const maxF = 100 - 20 - baseZones.headerHeightPercent;
          const nextFooter = Math.max(6, Math.min(maxF, snapHalf(100 - pointerYPct)));
          if (Math.abs(nextFooter - baseZones.footerHeightPercent) >= 0.1) active.moved = true;
          const adjustedElements = adjustElementsForZoneHeights(
            active.snapshotBeforeDrag.elements || [],
            baseZones.headerHeightPercent,
            baseZones.footerHeightPercent,
            baseZones.headerHeightPercent,
            nextFooter
          );
          setConfig((prev) => ({
            ...prev,
            headerHeightPercent: baseZones.headerHeightPercent,
            footerHeightPercent: nextFooter,
            elements: adjustedElements,
          }));
          setHasUnsavedChanges(true);
        }
        return;
      }

      if (!active.startEl || !active.elementId) return;
      const dxPct = ((e.clientX - active.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - active.startClientY) / rect.height) * 100;
      if (Math.abs(dxPct) > 0.05 || Math.abs(dyPct) > 0.05) active.moved = true;

      if (active.mode === 'drag') {
        let nextX = Math.max(0, Math.min(100 - active.startEl.width, active.startEl.x + dxPct));
        const nextY = Math.max(0, Math.min(100 - active.startEl.height, active.startEl.y + dyPct));

        const centerX = nextX + active.startEl.width / 2;
        if (Math.abs(centerX - 50) < 1.1) {
          nextX = 50 - active.startEl.width / 2;
          setShowCenterSnapX(true);
        } else {
          setShowCenterSnapX(false);
        }

        const roundedX = Math.round(nextX * 10) / 10;
        const roundedY = Math.round(nextY * 10) / 10;

        setConfig((prev) => {
          const z = resolveTeacherGradeRecordZoneHeights(prev);
          const centerY = roundedY + active.startEl!.height / 2;
          const nextZone: StudentCardZone =
            centerY >= z.footerTopPercent
              ? 'footer'
              : centerY <= z.headerHeightPercent
              ? 'header'
              : active.startEl!.zone || 'header';

          return {
            ...prev,
            elements: (prev.elements || []).map((el) =>
              el.id === active.elementId
                ? { ...el, x: roundedX, y: roundedY, zone: nextZone }
                : el
            ),
          };
        });
        setHasUnsavedChanges(true);
      } else if (active.mode === 'resize' && active.handle) {
        const minW = 2;
        const minH = 1.5;
        let { x, y, width, height } = active.startEl;
        const h = active.handle;

        if (h.includes('e')) {
          width = Math.max(minW, Math.min(100 - x, active.startEl.width + dxPct));
        }
        if (h.includes('s')) {
          height = Math.max(minH, Math.min(100 - y, active.startEl.height + dyPct));
        }
        if (h.includes('w')) {
          const maxLeftDelta = active.startEl.width - minW;
          const clampedDelta = Math.max(-active.startEl.x, Math.min(maxLeftDelta, dxPct));
          x = active.startEl.x + clampedDelta;
          width = active.startEl.width - clampedDelta;
        }
        if (h.includes('n')) {
          const maxTopDelta = active.startEl.height - minH;
          const clampedDelta = Math.max(-active.startEl.y, Math.min(maxTopDelta, dyPct));
          y = active.startEl.y + clampedDelta;
          height = active.startEl.height - clampedDelta;
        }

        if (
          active.startEl.type === 'logo' &&
          active.startEl.preserveAspectRatio !== false &&
          (h === 'nw' || h === 'ne' || h === 'se' || h === 'sw')
        ) {
          const ratio = active.startEl.height / Math.max(0.1, active.startEl.width);
          const targetHeight = width * ratio;
          if (y + targetHeight <= 100 && targetHeight >= minH) {
            height = targetHeight;
          }
        }

        setConfig((prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) =>
            el.id === active.elementId
              ? {
                  ...el,
                  x: Math.round(x * 10) / 10,
                  y: Math.round(y * 10) / 10,
                  width: Math.round(width * 10) / 10,
                  height: Math.round(height * 10) / 10,
                }
              : el
          ),
        }));
        setHasUnsavedChanges(true);
      }
    };

    const onMouseUp = () => {
      const active = interactionRef.current;
      if (!active) return;
      setShowCenterSnapX(false);
      if (active.moved) {
        setUndoStack((stack) => [...stack.slice(-39), active.snapshotBeforeDrag]);
        setRedoStack([]);
      }
      interactionRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (!isTyping) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (!isTyping) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (!isTyping && selectedElement) {
          e.preventDefault();
          handleDuplicateSelected();
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isTyping && selectedElementId) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (
        !isTyping &&
        selectedElement &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        let dx = 0;
        let dy = 0;
        if (e.key === 'ArrowLeft') dx = -step;
        if (e.key === 'ArrowRight') dx = step;
        if (e.key === 'ArrowUp') dy = -step;
        if (e.key === 'ArrowDown') dy = step;
        updateSelectedElement({
          x: Math.round(Math.max(0, Math.min(100 - selectedElement.width, selectedElement.x + dx)) * 10) / 10,
          y: Math.round(Math.max(0, Math.min(100 - selectedElement.height, selectedElement.y + dy)) * 10) / 10,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    selectedElement,
    selectedElementId,
    updateSelectedElement,
  ]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await db.saveTeacherGradeRecordTemplate(config);
      if (res.success) {
        setHasUnsavedChanges(false);
        const saved = db.getTeacherGradeRecordTemplate();
        setConfig(saved);
        onSaved?.(saved);
        showToast('success', 'تم حفظ تصميم وإعدادات سجل درجات المدرسين بنجاح.');
      } else {
        showToast('error', res.error || 'تعذر حفظ التصميم.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'حدث خطأ أثناء الحفظ.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    const resetCfg = await db.resetTeacherGradeRecordTemplate();
    setUndoStack((stack) => [...stack.slice(-39), config]);
    setRedoStack([]);
    setConfig(resetCfg);
    setUniformWidthInput(
      String(
        resetCfg.tableConfig?.uniformGradeColumnWidthMm ??
          DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM
      )
    );
    setSelectedElementId(null);
    setHasUnsavedChanges(false);
    onPaperSizeChange?.('A4');
    onOrientationChange?.('portrait');
    onSaved?.(resetCfg);
    showToast('success', 'تمت استعادة التصميم الافتراضي لسجل درجات المدرسين.');
  };

  const handleExportTemplate = () => {
    const payload: ExportedTeacherGradeRecordTemplateFile = {
      appType: 'school-grades-manager-teacher-grade-record-template',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      paperHint: { paperSize, orientation },
      requiredFonts: collectUsedFontFamilies(config),
      embeddedSchoolLogo: settings.schoolLogo || undefined,
      templateConfig: normalizeTeacherGradeRecordTemplate(config),
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `قالب_سجل_درجات_المدرسين_${paperSize}_${orientation}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('success', 'تم تصدير قالب سجل درجات المدرسين بصيغة JSON.');
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        !parsed ||
        parsed.appType !== 'school-grades-manager-teacher-grade-record-template' ||
        !parsed.templateConfig ||
        !Array.isArray(parsed.templateConfig.elements)
      ) {
        showToast(
          'error',
          'الملف غير صالح أو لا يخص قالب سجل درجات المدرسين (appType غير متطابق).'
        );
        return;
      }

      const installed =
        deviceFonts.length > 0 ? deviceFonts : (await getAvailableDeviceFonts(false)).fonts;
      const installedSet = new Set(installed.map((f) => f.toLowerCase()));
      const required: string[] = Array.isArray(parsed.requiredFonts)
        ? parsed.requiredFonts
        : collectUsedFontFamilies(parsed.templateConfig);
      const missingFonts = required.filter((f) => f && !installedSet.has(f.toLowerCase()));
      const fallbackFont = getFallbackFontForMissing(installed);

      setPendingImport({
        file: parsed as ExportedTeacherGradeRecordTemplateFile,
        missingFonts,
        fallbackFont,
        embeddedLogo: parsed.embeddedSchoolLogo,
        applyEmbeddedLogoToSettings: false,
      });
    } catch {
      showToast('error', 'تعذر قراءة ملف JSON المحدد.');
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    const missingSet = new Set(pendingImport.missingFonts.map((f) => f.toLowerCase()));
    const fallback = pendingImport.fallbackFont;

    const rawCfg = normalizeTeacherGradeRecordTemplate(pendingImport.file.templateConfig);
    const nextCfg: TeacherGradeRecordTemplateConfig = {
      ...rawCfg,
      elements: (rawCfg.elements || []).map((el) => {
        const fontLower = el.fontFamily?.toLowerCase();
        const nextFont = fontLower && missingSet.has(fontLower) ? fallback : el.fontFamily;
        return {
          ...el,
          fontFamily: nextFont,
          embeddedLogoDataUrl:
            el.type === 'logo' && !el.embeddedLogoDataUrl && pendingImport.embeddedLogo
              ? pendingImport.embeddedLogo
              : el.embeddedLogoDataUrl,
        };
      }),
      tableConfig: {
        ...rawCfg.tableConfig!,
        tableFontFamily:
          rawCfg.tableConfig?.tableFontFamily &&
          missingSet.has(rawCfg.tableConfig.tableFontFamily.toLowerCase())
            ? fallback
            : rawCfg.tableConfig?.tableFontFamily,
      },
    };

    if (pendingImport.applyEmbeddedLogoToSettings && pendingImport.embeddedLogo) {
      db.updateSettings({ schoolLogo: pendingImport.embeddedLogo });
    }

    if (pendingImport.file.paperHint?.paperSize && onPaperSizeChange) {
      onPaperSizeChange(pendingImport.file.paperHint.paperSize);
    }
    if (pendingImport.file.paperHint?.orientation && onOrientationChange) {
      onOrientationChange(pendingImport.file.paperHint.orientation);
    }

    setUndoStack((stack) => [...stack.slice(-39), config]);
    setRedoStack([]);
    setConfig(nextCfg);
    const saveRes = await db.saveTeacherGradeRecordTemplate(nextCfg);
    if (saveRes.success) {
      setHasUnsavedChanges(false);
      onSaved?.(nextCfg);
    } else {
      setHasUnsavedChanges(true);
    }
    setPendingImport(null);
    showToast('success', 'تم استيراد قالب سجل درجات المدرسين وتطبيقه بنجاح.');
  };

  const zoneHeights = resolveTeacherGradeRecordZoneHeights(config);
  const designMargins = normalizeTeacherGradeRecordDesignMargins(config.designMarginsMm);
  const tableMetrics = useMemo(
    () => resolveTeacherGradeRecordTableMetrics(config, paperSize, orientation),
    [config, paperSize, orientation]
  );
  const resolvedUniformGradeWidthMm =
    tableMetrics.uniformGradeColumnWidthMm ?? DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM;

  useEffect(() => {
    setUniformWidthInput(String(resolvedUniformGradeWidthMm));
  }, [resolvedUniformGradeWidthMm]);
  const pages = useMemo(
    () => paginateTeacherGradeRecordRows(effectiveDesignerRows, config, tableMetrics),
    [effectiveDesignerRows, config, tableMetrics]
  );
  const safePageIdx = Math.max(0, Math.min(pages.length - 1, activeDesignerPageIdx));
  const activePageSlice = pages[safePageIdx] || pages[0];
  const overflowReport = useMemo(
    () => detectTeacherGradeRecordOverflow(config, paperSize, orientation),
    [config, paperSize, orientation]
  );
  const scaledPaperBox = useMemo(
    () => computeScaledPaperBox(dims.widthMm, dims.heightMm, zoom),
    [dims.widthMm, dims.heightMm, zoom]
  );

  const filteredFonts = useMemo(() => {
    const q = fontSearchQuery.trim().toLowerCase();
    if (!q) return deviceFonts;
    return deviceFonts.filter((f) => f.toLowerCase().includes(q));
  }, [deviceFonts, fontSearchQuery]);

  const filteredTableFonts = useMemo(() => {
    const q = tableFontSearchQuery.trim().toLowerCase();
    if (!q) return deviceFonts;
    return deviceFonts.filter((f) => f.toLowerCase().includes(q));
  }, [deviceFonts, tableFontSearchQuery]);

  const sortedLayers = useMemo(
    () => (config.elements || []).slice().sort((a, b) => (b.zIndex ?? 1) - (a.zIndex ?? 1)),
    [config.elements]
  );

  const visibleGradeCount = Object.values(config.tableConfig?.visibleGradeColumns || {}).filter(
    Boolean
  ).length;

  return (
    <div className="no-print flex flex-col gap-4" dir="rtl">
      <input
        ref={importFileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportFileSelected}
      />

      {/* Top Designer Action Header */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onExitEditor && (
            <button
              type="button"
              onClick={onExitEditor}
              className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع لمعاينة السجل</span>
            </button>
          )}
          <div>
            <h2 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
              <span>محرر وتخصيص سجل درجات المدرسين</span>
              {hasUnsavedChanges && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#D69B42]/15 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30">
                  تعديلات غير محفوظة
                </span>
              )}
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
              تخصيص الترويسة والتذييل والجدول وأعمدة الدرجات (المقاس الحقيقي: {dims.widthMm} ×{' '}
              {dims.heightMm} مم — {orientation === 'landscape' ? 'أفقي' : 'عمودي'})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportTemplate}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>تصدير القالب</span>
          </button>

          <button
            type="button"
            onClick={() => importFileInputRef.current?.click()}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#10B981] dark:text-[#00D878]" />
            <span>استيراد قالب</span>
          </button>

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="p-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] disabled:opacity-40 text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
            title="تراجع (Ctrl+Z)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="p-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] disabled:opacity-40 text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
            title="إعادة (Ctrl+Y)"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowMiddleGuide((v) => !v)}
            className={`px-3 py-2 rounded-[10px] text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
              showMiddleGuide
                ? 'bg-[#3156C9]/10 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878] border-[#3156C9]/30 dark:border-[#00D878]/40'
                : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>دليل المناطق</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleGradesLoaded(!gradesLoaded)}
            className={`px-3 py-2 rounded-[10px] text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
              gradesLoaded
                ? 'bg-[#0F766E]/10 dark:bg-[#00D878]/10 border-[#0F766E]/35 dark:border-[#00D878]/35 text-[#0F766E] dark:text-[#00D878]'
                : 'bg-[#EDF1F7] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3]'
            }`}
            title="تبديل إظهار الدرجات أو طباعة جدول فارغ لتسجيل الدرجات يدوياً"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>{gradesLoaded ? 'إفراغ الدرجات مؤقتاً' : 'إظهار الدرجات'}</span>
          </button>

          {onOpenBatchExport && (
            <button
              type="button"
              onClick={onOpenBatchExport}
              className="px-3.5 py-2 rounded-[10px] bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#00D878]/15 dark:hover:bg-[#00D878]/25 text-white dark:text-[#00D878] dark:border dark:border-[#00D878]/35 text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>تصدير شُعب ومواد متعددة</span>
            </button>
          )}

          {onOpenPrintPreview && (
            <button
              type="button"
              onClick={onOpenPrintPreview}
              className="px-3.5 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              <span>معاينة للطباعة</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="px-4 py-2 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] disabled:opacity-50 text-white dark:text-black text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'جاري الحفظ...' : 'حفظ التصميم'}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878]'
              : 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A]'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Element Insertion Toolbar */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] ml-1">
            إضافة عناصر إلى السجل:
          </span>

          <button
            type="button"
            onClick={handleAddTextElement}
            className="px-3 py-1.5 rounded-lg bg-[#3156C9]/10 hover:bg-[#3156C9]/20 dark:bg-[#00D878]/10 dark:hover:bg-[#00D878]/20 text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#00D878]/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Type className="w-3.5 h-3.5" />
            <span>إضافة نص</span>
          </button>

          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1">
            <select
              value={selectedDynamicField}
              onChange={(e) => setSelectedDynamicField(e.target.value as StudentCardDynamicField)}
              className="h-7 px-2 text-xs bg-transparent text-[#1E293B] dark:text-[#FFFFFF] font-bold outline-none cursor-pointer"
            >
              {TEACHER_RECORD_DYNAMIC_FIELD_METADATA.map((item) => (
                <option key={item.field} value={item.field} className="bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]">
                  {item.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleAddDynamicElement(selectedDynamicField)}
              className="px-2.5 py-1 rounded-md bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إدراج حقل</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleAddLogoElement}
            className="px-3 py-1.5 rounded-lg bg-[#10B981]/10 hover:bg-[#10B981]/20 dark:bg-[#00D878]/10 dark:hover:bg-[#00D878]/20 text-[#059669] dark:text-[#00D878] border border-[#10B981]/25 dark:border-[#00D878]/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>شعار المدرسة</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddLineElement('horizontal')}
            className="px-3 py-1.5 rounded-lg bg-[#D69B42]/12 hover:bg-[#D69B42]/20 text-[#926114] dark:text-[#D69B42] border border-[#D69B42]/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>خط أفقي</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddLineElement('vertical')}
            className="px-3 py-1.5 rounded-lg bg-[#D69B42]/12 hover:bg-[#D69B42]/20 text-[#926114] dark:text-[#D69B42] border border-[#D69B42]/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5 rotate-90" />
            <span>خط عمودي</span>
          </button>

          <button
            type="button"
            onClick={handleAddRectElement}
            className="px-3 py-1.5 rounded-lg bg-[#8B5CF6]/12 hover:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#C4B5FD] border border-[#8B5CF6]/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span>مربع / مستطيل</span>
          </button>

          <button
            type="button"
            onClick={handleAddFrameElement}
            className="px-3 py-1.5 rounded-lg bg-[#0F766E]/12 hover:bg-[#0F766E]/20 dark:bg-[#00D878]/12 dark:hover:bg-[#00D878]/20 text-[#0F766E] dark:text-[#00D878] border border-[#0F766E]/30 dark:border-[#00D878]/35 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Frame className="w-3.5 h-3.5" />
            <span>إطار حر</span>
          </button>
        </div>

        {/* Paper Size, Orientation & Zoom */}
        <div className="flex flex-wrap items-center gap-2">
          {onPaperSizeChange && (
            <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1 text-xs font-bold">
              {(['A5', 'A4'] as PaperSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onPaperSizeChange(sz)}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    paperSize === sz
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                      : 'text-[#64748B] dark:text-[#A3A3A3]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}

          {onOrientationChange && (
            <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => onOrientationChange('landscape')}
                className={`px-2 py-1 rounded-md cursor-pointer ${
                  orientation === 'landscape'
                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                    : 'text-[#64748B] dark:text-[#A3A3A3]'
                }`}
              >
                أفقي
              </button>
              <button
                type="button"
                onClick={() => onOrientationChange('portrait')}
                className={`px-2 py-1 rounded-md cursor-pointer ${
                  orientation === 'portrait'
                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                    : 'text-[#64748B] dark:text-[#A3A3A3]'
                }`}
              >
                عمودي
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1">
            <button
              type="button"
              onClick={zoomOut}
              disabled={zoom <= 0.25}
              className="p-1.5 rounded-md hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] disabled:opacity-40 cursor-pointer"
              title="تصغير الورقة"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono font-bold text-[#1E293B] dark:text-[#FFFFFF] min-w-[44px] text-center">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={zoom >= 2}
              className="p-1.5 rounded-md hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] disabled:opacity-40 cursor-pointer"
              title="تكبير الورقة"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={fitToScreen}
              className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                fitMode === 'auto'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'bg-white dark:bg-[#0D0D0D] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/30 dark:border-[#00D878]/35'
              }`}
              title="ملاءمة الورقة مع مساحة العرض"
            >
              <Maximize2 className="w-3 h-3" />
              <span>ملاءمة الورقة</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Right Control & Property Inspector Column */}
        <div className="xl:col-span-4 flex flex-col gap-4 max-h-[82dvh] overflow-y-auto pl-1">
          {/* Card 1: Table, Columns Visibility, Zones & Margins Settings */}
          <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-3">
            {/* Design Margins (Collapsible) */}
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
              <button
                type="button"
                onClick={() => setMarginsPanelOpen((v) => !v)}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#EDF1F7]/70 dark:hover:bg-[#151515] transition cursor-pointer"
              >
                <div>
                  <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] block">
                    هوامش الورقة الخارجية (مم)
                  </span>
                  <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono">
                    أعلى {designMargins.top} • يمين {designMargins.right} • أسفل {designMargins.bottom} • يسار {designMargins.left} مم
                  </span>
                </div>
                {marginsPanelOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                )}
              </button>

              {marginsPanelOpen && (
                <div className="p-3 border-t border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: 'صفرية (0 مم)', val: 0 },
                      { label: 'ضيقة (4 مم)', val: 4 },
                      { label: 'قياسية (6 مم)', val: 6 },
                      { label: 'رسمية (10 مم)', val: 10 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() =>
                          commitConfigChange((prev) => ({
                            ...prev,
                            designMarginsMm: {
                              top: preset.val,
                              right: preset.val,
                              bottom: preset.val,
                              left: preset.val,
                            },
                          }))
                        }
                        className="px-2 py-1 rounded-md text-[10px] font-bold bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { side: 'top' as const, label: 'الهامش العلوي (مم)' },
                        { side: 'bottom' as const, label: 'الهامش السفلي (مم)' },
                        { side: 'right' as const, label: 'الهامش الأيمن (مم)' },
                        { side: 'left' as const, label: 'الهامش الأيسر (مم)' },
                      ] as const
                    ).map((m) => (
                      <div key={m.side}>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                          {m.label}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          step={0.5}
                          value={designMargins[m.side]}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(25, parseFloat(e.target.value) || 0)
                            );
                            commitConfigChange((prev) => ({
                              ...prev,
                              designMarginsMm: {
                                ...normalizeTeacherGradeRecordDesignMargins(prev.designMarginsMm),
                                [m.side]: val,
                              },
                            }));
                          }}
                          className="w-full h-8 px-2 text-xs font-mono font-bold bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Zone Heights (Collapsible) */}
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
              <button
                type="button"
                onClick={() => setZonesPanelOpen((v) => !v)}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#EDF1F7]/70 dark:hover:bg-[#151515] transition cursor-pointer"
              >
                <div>
                  <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] block">
                    ارتفاع المناطق (العلوي / الجدول / السفلي)
                  </span>
                  <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono">
                    علوي {zoneHeights.headerHeightPercent}% • وسط {zoneHeights.middleHeightPercent}% • سفلي {zoneHeights.footerHeightPercent}%
                  </span>
                </div>
                {zonesPanelOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                )}
              </button>

              {zonesPanelOpen && (
                <div className="p-3 border-t border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="dark:text-[#FFFFFF]">ارتفاع الترويسة العلوية</span>
                      <span className="font-mono text-[#3156C9] dark:text-[#00D878]">{zoneHeights.headerHeightPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={100 - 20 - zoneHeights.footerHeightPercent}
                      step={0.5}
                      value={zoneHeights.headerHeightPercent}
                      onChange={(e) => handleUpdateZoneHeights(parseFloat(e.target.value), undefined)}
                      className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer"
                    />
                    <div className="flex items-center gap-1">
                      {[15, 20, 22, 25, 30].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handleUpdateZoneHeights(pct, undefined)}
                          className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            zoneHeights.headerHeightPercent === pct
                              ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                              : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="dark:text-[#FFFFFF]">ارتفاع التذييل والتواقيع السفلية</span>
                      <span className="font-mono text-[#059669] dark:text-[#00D878]">{zoneHeights.footerHeightPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={100 - 20 - zoneHeights.headerHeightPercent}
                      step={0.5}
                      value={zoneHeights.footerHeightPercent}
                      onChange={(e) => handleUpdateZoneHeights(undefined, parseFloat(e.target.value))}
                      className="w-full accent-[#059669] dark:accent-[#00D878] cursor-pointer"
                    />
                    <div className="flex items-center gap-1">
                      {[10, 14, 18, 22].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handleUpdateZoneHeights(undefined, pct)}
                          className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            zoneHeights.footerHeightPercent === pct
                              ? 'bg-[#059669] dark:bg-[#00D878] text-white dark:text-black border-[#059669] dark:border-[#00D878]'
                              : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Table Header Colors & Status Shading */}
            <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2.5">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                  لون خلفية صف عناوين الجدول
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.tableHeaderBgColor || DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR}
                    onMouseDown={beginTableSliderDrag}
                    onBlur={endTableSliderDrag}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({ ...prev, tableHeaderBgColor: val }));
                      setHasUnsavedChanges(true);
                    }}
                    className="w-9 h-8 rounded border border-slate-300 dark:border-[#242424] cursor-pointer p-0 bg-transparent"
                  />
                  <input
                    type="text"
                    value={config.tableHeaderBgColor || DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR}
                    onChange={(e) =>
                      commitConfigChange((prev) => ({ ...prev, tableHeaderBgColor: e.target.value }))
                    }
                    className="flex-1 h-8 px-2 text-xs font-mono bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      commitConfigChange((prev) => ({
                        ...prev,
                        tableHeaderBgColor: DEFAULT_TEACHER_RECORD_HEADER_BG_COLOR,
                      }))
                    }
                    className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                  >
                    افتراضي
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                <label className="text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                  لون نص العناوين
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.tableHeaderTextColor || DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR}
                    onMouseDown={beginTableSliderDrag}
                    onBlur={endTableSliderDrag}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({ ...prev, tableHeaderTextColor: val }));
                      setHasUnsavedChanges(true);
                    }}
                    className="w-9 h-7 rounded border border-slate-300 dark:border-[#242424] cursor-pointer p-0 bg-transparent"
                  />
                  <input
                    type="text"
                    value={config.tableHeaderTextColor || DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR}
                    onChange={(e) =>
                      commitConfigChange((prev) => ({
                        ...prev,
                        tableHeaderTextColor: e.target.value,
                      }))
                    }
                    className="flex-1 h-7 px-2 text-xs font-mono bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      commitConfigChange((prev) => ({
                        ...prev,
                        tableHeaderTextColor: DEFAULT_TEACHER_RECORD_HEADER_TEXT_COLOR,
                      }))
                    }
                    className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                  >
                    افتراضي
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 pt-2 border-t border-[#DCE3ED] dark:border-[#242424] cursor-pointer select-none">
                <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                  تظليل خلايا الرسوب والإعفاء بالألوان في الطباعة
                </span>
                <input
                  type="checkbox"
                  checked={config.tableConfig?.showStatusTones === true}
                  onChange={(e) =>
                    updateTableConfig((prev) => ({
                      ...prev,
                      showStatusTones: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878] rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Full Collapsible Table Customization & Column Visibility Panel */}
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] overflow-visible">
              <button
                type="button"
                onClick={() => setTablePanelOpen((v) => !v)}
                className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#EDF1F7]/70 dark:hover:bg-[#151515] transition cursor-pointer ${
                  tablePanelOpen ? 'rounded-t-xl' : 'rounded-xl'
                }`}
              >
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878] shrink-0" />
                  <div>
                    <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] block">
                      تخصيص جدول الدرجات والأعمدة
                    </span>
                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] block">
                      إظهار/إخفاء الأعمدة ({visibleGradeCount}/
                      {Math.max(
                        6,
                        tableMetrics.allColumns.filter(
                          (c) => !isLockedTeacherGradeRecordColumn(c.key)
                        ).length
                      )}
                      )، العرض، الصفوف، والخطوط
                    </span>
                  </div>
                </div>
                {tablePanelOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                )}
              </button>

              {tablePanelOpen && (
                <div className="p-3 border-t border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-3 bg-white dark:bg-[#0D0D0D] rounded-b-xl">
                  {/* Top Standalone Control: Unified Grade Columns Width (8 grade columns only) */}
                  <div
                    data-testid="unified-grade-column-width-panel"
                    className="rounded-lg border border-[#3156C9]/25 dark:border-[#00D878]/30 p-2.5 bg-[#3156C9]/[0.04] dark:bg-[#00D878]/[0.06] flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
                            التحكم الموحد بعرض أعمدة الدرجات
                          </span>
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#3156C9]/12 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878]">
                            {tableMetrics.uniformGradeColumnWidthMm !== null
                              ? `مفعّل: ${tableMetrics.uniformGradeColumnWidthMm} مم`
                              : `افتراضي: ${DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM} مم`}
                          </span>
                        </div>
                        <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] block mt-0.5 leading-snug">
                          يطبّق نفس العرض على أعمدة الدرجات الثمانية (الفصل الأول، نصف السنة، الفصل الثاني، السعي، النهائي، النهائية، الإكمال، بعد الإكمال) دون تغيير التسلسل أو الاسم أو الملاحظات.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          aria-label="العرض الموحد لأعمدة الدرجات (مم)"
                          min={6}
                          max={90}
                          step={0.5}
                          value={uniformWidthInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setUniformWidthInput(raw);
                            const parsed = parseFloat(raw);
                            if (Number.isFinite(parsed) && parsed >= 6 && parsed <= 90) {
                              commitConfigChange((prev) =>
                                applyUnifiedTeacherGradeRecordColumnWidth(prev, parsed)
                              );
                            }
                          }}
                          onBlur={() => {
                            const parsed = parseFloat(uniformWidthInput);
                            if (Number.isFinite(parsed)) {
                              const clamped = clampTeacherGradeRecordColumnWidthMm(parsed);
                              setUniformWidthInput(String(clamped));
                              if (clamped !== tableMetrics.uniformGradeColumnWidthMm) {
                                commitConfigChange((prev) =>
                                  applyUnifiedTeacherGradeRecordColumnWidth(prev, clamped)
                                );
                              }
                            } else {
                              setUniformWidthInput(String(resolvedUniformGradeWidthMm));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className="w-16 h-7 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                        />
                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                          مم
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            commitConfigChange((prev) =>
                              applyUnifiedTeacherGradeRecordColumnWidth(
                                prev,
                                resolvedUniformGradeWidthMm
                              )
                            )
                          }
                          className="px-2 py-1 rounded text-[10px] font-bold bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black cursor-pointer"
                          title="إعادة تطبيق العرض الموحد على جميع أعمدة الدرجات الآن"
                        >
                          تطبيق على الكل
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            commitConfigChange((prev) =>
                              resetUnifiedTeacherGradeRecordColumnWidths(prev)
                            )
                          }
                          className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                        >
                          افتراضي
                        </button>
                      </div>
                    </div>

                    <input
                      type="range"
                      aria-label="منزلق العرض الموحد لأعمدة الدرجات"
                      min={6}
                      max={90}
                      step={0.5}
                      value={resolvedUniformGradeWidthMm}
                      onMouseDown={beginTableSliderDrag}
                      onMouseUp={endTableSliderDrag}
                      onTouchStart={beginTableSliderDrag}
                      onTouchEnd={endTableSliderDrag}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setUniformWidthInput(String(val));
                        commitConfigChange(
                          (prev) => applyUnifiedTeacherGradeRecordColumnWidth(prev, val),
                          false
                        );
                      }}
                      className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                    />
                  </div>

                  {/* Section 0: Table Width % & Horizontal Align */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-[#F8FAFC] dark:bg-[#080808] flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] block">
                          عرض الجدول الكلي
                        </span>
                        <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono">
                          {tableMetrics.effectiveTableWidthMm} / {tableMetrics.availableWidthMm} مم
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={40}
                          max={100}
                          step={1}
                          value={tableMetrics.tableWidthPercent}
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value);
                            if (!Number.isFinite(parsed)) return;
                            updateTableConfig((prev) => ({
                              ...prev,
                              tableWidthPercent: Math.max(40, Math.min(100, Math.round(parsed))),
                            }));
                          }}
                          className="w-14 h-7 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                        />
                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">%</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateTableConfig((prev) => ({
                              ...prev,
                              tableWidthPercent: 100,
                              tableHorizontalAlign: 'center',
                            }))
                          }
                          className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                        >
                          افتراضي
                        </button>
                      </div>
                    </div>

                    <input
                      type="range"
                      min={40}
                      max={100}
                      step={1}
                      value={tableMetrics.tableWidthPercent}
                      onMouseDown={beginTableSliderDrag}
                      onMouseUp={endTableSliderDrag}
                      onTouchStart={beginTableSliderDrag}
                      onTouchEnd={endTableSliderDrag}
                      onChange={(e) =>
                        updateTableConfig(
                          (prev) => ({ ...prev, tableWidthPercent: parseFloat(e.target.value) }),
                          false
                        )
                      }
                      className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                    />

                    <div className="grid grid-cols-3 gap-1 pt-1 border-t border-[#DCE3ED]/70 dark:border-[#242424]">
                      {[
                        { id: 'right' as const, label: 'محاذاة لليمين' },
                        { id: 'center' as const, label: 'توسيط الجدول' },
                        { id: 'left' as const, label: 'محاذاة لليسار' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateTableConfig((prev) => ({
                              ...prev,
                              tableHorizontalAlign: opt.id,
                            }))
                          }
                          className={`py-1.5 px-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                            tableMetrics.tableHorizontalAlign === opt.id
                              ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                              : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Section 1: Columns Visibility + Widths + Titles + Vertical Header */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableColsSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>
                        أعمدة الجدول وإظهار/إخفاء الدرجات ({tableMetrics.visibleColumns.length}/11)
                      </span>
                      {tableColsSectionOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                      )}
                    </button>

                    {tableColsSectionOpen && (
                      <div className="p-2.5 flex flex-col gap-2.5">
                        <div className="p-2 rounded-md bg-[#3156C9]/6 dark:bg-[#00D878]/10 border border-[#3156C9]/20 dark:border-[#00D878]/30 text-[10px] font-semibold text-[#1E293B] dark:text-[#FFFFFF] leading-relaxed">
                          عمودا <strong>«ت»</strong> و<strong>«اسم الطالب»</strong> أساسيان ولا يمكن إخفاؤهما. إخفاء أي عمود درجة يغيّر العرض والطباعة فقط مع إعادة توزيع العرض تلقائياً دون مساس بالدرجات المحفوظة.
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {([
                            { key: 'makeup', label: 'درجة الإكمال', widthMm: 20 },
                            { key: 'finalAfterMakeup', label: 'الدرجة النهائية بعد الإكمال', widthMm: 24 },
                            { key: 'notes', label: 'الملاحظات', widthMm: 24 },
                          ] as const)
                            .filter((option) => !tableMetrics.allColumns.some((col) => col.key === option.key))
                            .map((option) => (
                              <button
                                key={option.key}
                                type="button"
                                onClick={() =>
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    columns: [
                                      ...(prev.columns || []),
                                      {
                                        id: `tgr-col-${option.key}-${Date.now()}`,
                                        key: option.key,
                                        label: option.label,
                                        widthMm:
                                          isTeacherGradeRecordGradeWidthControlledColumn(option.key) &&
                                          typeof prev.uniformGradeColumnWidthMm === 'number'
                                            ? prev.uniformGradeColumnWidthMm
                                            : option.widthMm,
                                        isVerticalHeader: false,
                                        align: 'center',
                                        visible: true,
                                        locked: false,
                                      },
                                    ],
                                    visibleGradeColumns: {
                                      ...prev.visibleGradeColumns,
                                      [option.key]: true,
                                    },
                                  }))
                                }
                                className="px-2 py-1 rounded text-[10px] font-bold bg-[#3156C9]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#00D878]/30 cursor-pointer"
                              >
                                + إضافة {option.label}
                              </button>
                            ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              commitConfigChange((prev) => showAllTeacherGradeRecordColumns(prev))
                            }
                            className="px-2 py-1 rounded text-[10px] font-bold bg-[#10B981]/12 dark:bg-[#00D878]/15 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/35 cursor-pointer"
                          >
                            إظهار جميع الأعمدة
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTableConfig((prev) => ({
                                ...prev,
                                uniformGradeColumnWidthMm:
                                  DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
                                columns: JSON.parse(
                                  JSON.stringify(DEFAULT_TEACHER_GRADE_RECORD_COLUMNS)
                                ),
                              }))
                            }
                            className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                          >
                            استعادة أبعاد الأعمدة الافتراضية
                          </button>
                        </div>

                        <div className="flex flex-col gap-2">
                          {tableMetrics.allColumns.map((col, idx) => {
                            const locked = isLockedTeacherGradeRecordColumn(col.key);
                            const isVisible = locked || col.visible !== false;
                            const effectiveWidthMm =
                              tableMetrics.effectiveColumnWidthsMm[col.key] || 0;

                            return (
                              <div
                                key={col.key}
                                className={`p-2 rounded-md border flex flex-col gap-2 transition-colors ${
                                  isVisible
                                    ? 'border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808]'
                                    : 'border-dashed border-[#CBD5E1] dark:border-[#242424] bg-[#F1F5F9]/60 dark:bg-[#080808] opacity-75'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                    {locked ? (
                                      <span
                                        className="w-6 h-6 rounded flex items-center justify-center bg-[#3156C9]/12 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878] shrink-0"
                                        title="عمود أساسي مقفل (لا يمكن إخفاؤه)"
                                      >
                                        <Lock className="w-3.5 h-3.5" />
                                      </span>
                                    ) : (
                                      <input
                                        type="checkbox"
                                        checked={isVisible}
                                        onChange={(e) => {
                                          const checked = e.target.checked;
                                          commitConfigChange((prev) =>
                                            setTeacherGradeRecordColumnVisibility(
                                              prev,
                                              col.key,
                                              checked
                                            )
                                          );
                                        }}
                                        className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878] rounded cursor-pointer shrink-0"
                                        title={isVisible ? 'إخفاء العمود' : 'إظهار العمود'}
                                      />
                                    )}
                                    <input
                                      type="text"
                                      value={col.label}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const nextCols: TeacherGradeRecordColumnConfig[] =
                                          tableMetrics.allColumns.map((item, i) =>
                                            i === idx ? { ...item, label: val } : item
                                          );
                                        updateTableConfig((prev) => ({
                                          ...prev,
                                          columns: nextCols,
                                        }));
                                      }}
                                      className="flex-1 h-7 px-2 text-xs font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF] min-w-0"
                                    />
                                    {(['makeup', 'finalAfterMakeup', 'notes'] as string[]).includes(col.key) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateTableConfig((prev) => ({
                                            ...prev,
                                            columns: (prev.columns || []).filter((item) => item.key !== col.key),
                                            visibleGradeColumns: {
                                              ...prev.visibleGradeColumns,
                                              [col.key as TeacherGradeRecordGradeColumnKey]: false,
                                            },
                                          }))
                                        }
                                        className="w-7 h-7 rounded border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 font-black shrink-0"
                                        title="حذف العمود المضاف"
                                      >
                                        ×
                                      </button>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#151515] text-slate-700 dark:text-[#A3A3A3] shrink-0">
                                    {isVisible ? `${effectiveWidthMm} مم` : 'مخفي'}
                                  </span>
                                </div>

                                {isVisible && (
                                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424] text-[11px]">
                                    <div className="flex flex-col gap-1 col-span-2">
                                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                                        <span className="flex items-center gap-1 flex-wrap">
                                          <span>عرض العمود المستقل (مم): {col.widthMm} مم</span>
                                          {!isTeacherGradeRecordGradeWidthControlledColumn(col.key) ? (
                                            <span className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-[#151515] text-[9px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                                              مستقل دائم
                                            </span>
                                          ) : tableMetrics.uniformGradeColumnWidthMm !== null &&
                                            Math.abs(
                                              col.widthMm - tableMetrics.uniformGradeColumnWidthMm
                                            ) >= 0.05 ? (
                                            <span className="px-1 py-0.5 rounded bg-[#D69B42]/15 text-[9px] font-bold text-[#926114] dark:text-[#D69B42]">
                                              معدل مستقل
                                            </span>
                                          ) : null}
                                        </span>
                                        <span className="font-mono shrink-0">
                                          {Math.round((tableMetrics.columnWidthsPercent[col.key] || 0) * 10) / 10}%
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="range"
                                          min={6}
                                          max={90}
                                          step={0.5}
                                          value={col.widthMm}
                                          onMouseDown={beginTableSliderDrag}
                                          onMouseUp={endTableSliderDrag}
                                          onTouchStart={beginTableSliderDrag}
                                          onTouchEnd={endTableSliderDrag}
                                          onChange={(e) => {
                                            const parsed = parseFloat(e.target.value);
                                            commitConfigChange(
                                              (prev) =>
                                                setIndependentTeacherGradeRecordColumnWidth(
                                                  prev,
                                                  col.key,
                                                  parsed
                                                ),
                                              false
                                            );
                                          }}
                                          className="flex-1 accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                                        />
                                        <input
                                          type="number"
                                          min={6}
                                          max={90}
                                          step={0.5}
                                          value={col.widthMm}
                                          onChange={(e) => {
                                            const parsed = parseFloat(e.target.value);
                                            if (!Number.isFinite(parsed)) return;
                                            commitConfigChange((prev) =>
                                              setIndependentTeacherGradeRecordColumnWidth(
                                                prev,
                                                col.key,
                                                parsed
                                              )
                                            );
                                          }}
                                          className="w-12 h-6 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                                        />
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424]">
                                      <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-[#475569] dark:text-[#FFFFFF]">
                                        <input
                                          type="checkbox"
                                          checked={col.isVerticalHeader === true}
                                          onChange={(e) => {
                                            const checked = e.target.checked;
                                            const nextCols = tableMetrics.allColumns.map((item, i) =>
                                              i === idx
                                                ? {
                                                    ...item,
                                                    isVerticalHeader: checked,
                                                    verticalHeaderDirection: checked
                                                      ? (item.verticalHeaderDirection || config.tableConfig?.verticalHeaderDirection || 'normal')
                                                      : undefined,
                                                  }
                                                : item
                                            );
                                            updateTableConfig((prev) => ({
                                              ...prev,
                                              columns: nextCols,
                                            }));
                                          }}
                                          className="w-3.5 h-3.5 accent-[#3156C9] dark:accent-[#00D878]"
                                        />
                                        <span>عنوان عمودي (مائل)</span>
                                      </label>

                                      <div className="flex items-center justify-end gap-1">
                                        <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">المحاذاة:</span>
                                        <select
                                          value={col.align || 'center'}
                                          onChange={(e) => {
                                            const alg = e.target.value as 'right' | 'center' | 'left';
                                            const nextCols = tableMetrics.allColumns.map((item, i) =>
                                              i === idx ? { ...item, align: alg } : item
                                            );
                                            updateTableConfig((prev) => ({
                                              ...prev,
                                              columns: nextCols,
                                            }));
                                          }}
                                          className="h-6 px-1 text-[10px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                                        >
                                          <option value="right">يمين</option>
                                          <option value="center">وسط</option>
                                          <option value="left">يسار</option>
                                        </select>
                                      </div>
                                    </div>

                                    {col.isVerticalHeader && (
                                      <div className="flex items-center gap-2 p-1.5 bg-[#F1F5F9] dark:bg-[#0D0D0D] rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
                                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">اتجاه الميل:</span>
                                        <div className="flex items-center gap-3">
                                          <label className="flex items-center gap-1 cursor-pointer text-[10px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                            <input
                                              type="radio"
                                              name={`tgr-col-dir-${col.key}`}
                                              checked={(col.verticalHeaderDirection || config.tableConfig?.verticalHeaderDirection || 'normal') === 'normal'}
                                              onChange={() => {
                                                const nextCols = tableMetrics.allColumns.map((item, i) =>
                                                  i === idx ? { ...item, verticalHeaderDirection: 'normal' as const } : item
                                                );
                                                updateTableConfig((prev) => ({
                                                  ...prev,
                                                  columns: nextCols,
                                                }));
                                              }}
                                              className="accent-[#3156C9] dark:accent-[#00D878]"
                                            />
                                            <span>الاتجاه الأول (افتراضي)</span>
                                          </label>
                                          <label className="flex items-center gap-1 cursor-pointer text-[10px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                            <input
                                              type="radio"
                                              name={`tgr-col-dir-${col.key}`}
                                              checked={(col.verticalHeaderDirection || config.tableConfig?.verticalHeaderDirection || 'normal') === 'opposite'}
                                              onChange={() => {
                                                const nextCols = tableMetrics.allColumns.map((item, i) =>
                                                  i === idx ? { ...item, verticalHeaderDirection: 'opposite' as const } : item
                                                );
                                                updateTableConfig((prev) => ({
                                                  ...prev,
                                                  columns: nextCols,
                                                }));
                                              }}
                                              className="accent-[#3156C9] dark:accent-[#00D878]"
                                            />
                                            <span>الاتجاه الثاني (المعاكس)</span>
                                          </label>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 1B: Horizontal Row Management (Add / Edit / Delete / Reorder / Height / Color) */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableManageRowsSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>إدارة صفوف الجدول ({effectiveDesignerRows.length})</span>
                      <div className="flex items-center gap-1.5">
                        {Array.isArray(config.tableConfig?.rows) && (
                          <span className="px-1.5 py-0.5 rounded bg-[#3156C9]/15 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878] text-[9px] font-black">
                            مخصص
                          </span>
                        )}
                        {tableManageRowsSectionOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        )}
                      </div>
                    </button>

                    {tableManageRowsSectionOpen && (
                      <div className="p-2.5 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-[#DCE3ED] dark:border-[#242424]">
                          <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                            تحكم بصفوف الطلبة والصفوف المخصصة داخل السجل دون المساس ببيانات الطلبة أو الدرجات الأصلية
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              updateTableConfig((prev) => ({
                                ...prev,
                                rows: undefined,
                                rowsScopeKey: undefined,
                                customRowHeightsMm: undefined,
                              }));
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                          >
                            إعادة تعيين الافتراضي
                          </button>
                        </div>

                        {(() => {
                          const buildEditableRows = (
                            prevTable: TeacherGradeRecordTableConfig
                          ): TeacherGradeRecordRowConfig[] => {
                            if (Array.isArray(prevTable.rows)) {
                              const studentIds = new Set(rows.map((r) => r.student.id));
                              const scopeMatches =
                                !prevTable.rowsScopeKey ||
                                !rowsScopeKey ||
                                prevTable.rowsScopeKey === rowsScopeKey ||
                                prevTable.rows.some(
                                  (rc) => rc.rowType === 'student' && rc.studentId && studentIds.has(rc.studentId)
                                );
                              if (scopeMatches) {
                                return prevTable.rows.map((rc) => ({ ...rc }));
                              }
                            }
                            return effectiveDesignerRows.map((r) => ({
                              id: r._rowId || r.student.id,
                              rowType: r._isCustomRow ? ('custom' as const) : ('student' as const),
                              ...(!r._isCustomRow
                                ? {
                                    studentId: r.student.id,
                                    studentName: r.student.name,
                                  }
                                : {}),
                              label: r._displayName ?? r.student.name,
                              ...(r._customIndex !== undefined ? { customIndex: r._customIndex } : {}),
                              ...(r._heightMm !== undefined && r._heightMm !== null
                                ? { heightMm: r._heightMm }
                                : {}),
                              ...(r._bgColor ? { bgColor: r._bgColor } : {}),
                              ...(r._textColor ? { textColor: r._textColor } : {}),
                              ...(r._customCells ? { customCells: { ...r._customCells } } : {}),
                            }));
                          };

                          const mutateRows = (
                            mutator: (
                              nextRows: TeacherGradeRecordRowConfig[],
                              prevTable: TeacherGradeRecordTableConfig
                            ) => {
                              rows: TeacherGradeRecordRowConfig[];
                              customRowHeightsMm?: Record<string, number>;
                            },
                            recordUndo = true
                          ) => {
                            updateTableConfig((prevTable) => {
                              const currentRows = buildEditableRows(prevTable);
                              const result = mutator(currentRows, prevTable);
                              return {
                                ...prevTable,
                                rows: result.rows,
                                rowsScopeKey: rowsScopeKey || prevTable.rowsScopeKey,
                                ...(result.customRowHeightsMm !== undefined
                                  ? { customRowHeightsMm: result.customRowHeightsMm }
                                  : {}),
                              };
                            }, recordUndo);
                          };

                          const editableGradeColumns = tableMetrics.visibleColumns.filter(
                            (c) => c.key !== 'index' && c.key !== 'studentName'
                          );

                          return (
                            <div className="flex flex-col gap-2.5">
                              {effectiveDesignerRows.length === 0 ? (
                                <div className="p-3 rounded-md border border-dashed border-[#CBD5E1] dark:border-[#242424] text-center text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                  لا توجد صفوف في الجدول حالياً. يمكنك إضافة صف طالب أو صف مخصص أو إعادة تعيين الافتراضي.
                                </div>
                              ) : (
                                effectiveDesignerRows.map((row, index) => {
                                  const rowId = row._rowId || row.student.id;
                                  const rowType: 'student' | 'custom' = row._isCustomRow
                                    ? 'custom'
                                    : 'student';
                                  const rowLabel = row._displayName ?? row.student.name;
                                  const hasCustomHeight =
                                    (typeof row._heightMm === 'number' && Number.isFinite(row._heightMm)) ||
                                    typeof config.tableConfig?.customRowHeightsMm?.[rowId] === 'number';
                                  const displayedHeightMm =
                                    typeof row._heightMm === 'number' && Number.isFinite(row._heightMm)
                                      ? row._heightMm
                                      : typeof config.tableConfig?.customRowHeightsMm?.[rowId] === 'number'
                                      ? config.tableConfig.customRowHeightsMm[rowId]
                                      : tableMetrics.uniformRowHeightMm;

                                  return (
                                    <div
                                      key={rowId}
                                      className="p-2 rounded-md border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] flex flex-col gap-2"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#151515] text-slate-700 dark:text-[#A3A3A3] shrink-0">
                                            #{index + 1}
                                          </span>
                                          <input
                                            type="text"
                                            value={rowLabel}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              mutateRows((nextRows) => {
                                                if (nextRows[index]) {
                                                  nextRows[index] = {
                                                    ...nextRows[index],
                                                    label: val,
                                                  };
                                                }
                                                return { rows: nextRows };
                                              });
                                            }}
                                            className="flex-1 h-7 px-2 text-xs font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF] min-w-0"
                                            placeholder="الاسم الظاهر في السجل"
                                          />
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            disabled={index === 0}
                                            onClick={() => {
                                              if (index === 0) return;
                                              mutateRows((nextRows) => {
                                                const tmp = nextRows[index];
                                                nextRows[index] = nextRows[index - 1];
                                                nextRows[index - 1] = tmp;
                                                return { rows: nextRows };
                                              });
                                            }}
                                            className="w-6 h-6 flex items-center justify-center rounded bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] disabled:opacity-40 cursor-pointer"
                                            title="تحريك للأعلى"
                                          >
                                            <ArrowUp className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={index === effectiveDesignerRows.length - 1}
                                            onClick={() => {
                                              if (index === effectiveDesignerRows.length - 1) return;
                                              mutateRows((nextRows) => {
                                                const tmp = nextRows[index];
                                                nextRows[index] = nextRows[index + 1];
                                                nextRows[index + 1] = tmp;
                                                return { rows: nextRows };
                                              });
                                            }}
                                            className="w-6 h-6 flex items-center justify-center rounded bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] disabled:opacity-40 cursor-pointer"
                                            title="تحريك للأسفل"
                                          >
                                            <ArrowDown className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              mutateRows((nextRows, prevTable) => {
                                                const removed = nextRows[index];
                                                const filtered = nextRows.filter((_, i) => i !== index);
                                                const nextCustom = {
                                                  ...(prevTable.customRowHeightsMm || {}),
                                                };
                                                if (removed) {
                                                  delete nextCustom[removed.id];
                                                }
                                                return {
                                                  rows: filtered,
                                                  customRowHeightsMm:
                                                    Object.keys(nextCustom).length > 0
                                                      ? nextCustom
                                                      : undefined,
                                                };
                                              });
                                            }}
                                            className="w-6 h-6 flex items-center justify-center rounded bg-rose-100 hover:bg-rose-200 dark:bg-[#E35D6A]/15 dark:hover:bg-[#E35D6A]/25 text-rose-700 dark:text-[#E35D6A] cursor-pointer"
                                            title="حذف الصف من السجل"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424] text-[11px]">
                                        <div className="flex flex-col gap-1">
                                          <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">نوع الصف</span>
                                          <select
                                            value={rowType}
                                            onChange={(e) => {
                                              const nextType = e.target.value as 'student' | 'custom';
                                              mutateRows((nextRows) => {
                                                const cur = nextRows[index];
                                                if (!cur) return { rows: nextRows };
                                                if (nextType === 'student') {
                                                  const fallbackRow =
                                                    rows.find((r) => r.student.id === cur.studentId) ||
                                                    rows[0];
                                                  nextRows[index] = {
                                                    ...cur,
                                                    rowType: 'student',
                                                    studentId: fallbackRow?.student.id,
                                                    studentName: fallbackRow?.student.name,
                                                    label:
                                                      cur.label && cur.label !== 'صف مخصص'
                                                        ? cur.label
                                                        : fallbackRow?.student.name || cur.label,
                                                  };
                                                } else {
                                                  nextRows[index] = {
                                                    ...cur,
                                                    rowType: 'custom',
                                                    studentId: undefined,
                                                    studentName: undefined,
                                                  };
                                                }
                                                return { rows: nextRows };
                                              });
                                            }}
                                            className="h-7 px-1.5 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                          >
                                            <option value="student">طالب (مرتبط بالدرجات)</option>
                                            <option value="custom">صف مخصص / فارغ</option>
                                          </select>
                                        </div>

                                        {rowType === 'student' ? (
                                          <div className="flex flex-col gap-1">
                                            <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">الطالب المرتبط</span>
                                            <select
                                              value={row.student.id || ''}
                                              onChange={(e) => {
                                                const nextStuId = e.target.value;
                                                const matched = rows.find((r) => r.student.id === nextStuId);
                                                mutateRows((nextRows) => {
                                                  const cur = nextRows[index];
                                                  if (!cur) return { rows: nextRows };
                                                  const oldStu = rows.find(
                                                    (r) => r.student.id === cur.studentId
                                                  );
                                                  const shouldUpdateLabel =
                                                    !cur.label ||
                                                    cur.label === oldStu?.student.name ||
                                                    cur.label === cur.studentName;
                                                  nextRows[index] = {
                                                    ...cur,
                                                    studentId: nextStuId || undefined,
                                                    studentName: matched?.student.name,
                                                    label:
                                                      shouldUpdateLabel && matched
                                                        ? matched.student.name
                                                        : cur.label,
                                                  };
                                                  return { rows: nextRows };
                                                });
                                              }}
                                              className="h-7 px-1.5 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                            >
                                              {rows.length === 0 ? (
                                                <option value="">(لا يوجد طلبة)</option>
                                              ) : (
                                                rows.map((r) => (
                                                  <option key={r.student.id} value={r.student.id}>
                                                    {r.student.name}
                                                  </option>
                                                ))
                                              )}
                                            </select>
                                          </div>
                                        ) : (
                                          <div className="flex flex-col gap-1">
                                            <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">وضع البيانات</span>
                                            <div className="h-7 px-2 flex items-center text-[10px] font-bold rounded bg-slate-100 dark:bg-[#0D0D0D] border border-transparent dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3]">
                                              نصوص / خلايا يدوية
                                            </div>
                                          </div>
                                        )}

                                        <div className="col-span-2 flex items-center justify-between gap-2">
                                          <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] shrink-0">
                                            التسلسل الظاهر (ت):
                                          </span>
                                          <input
                                            type="text"
                                            value={row._customIndex ?? ''}
                                            onChange={(e) => {
                                              const nextIdxText = e.target.value;
                                              mutateRows((nextRows) => {
                                                if (nextRows[index]) {
                                                  nextRows[index] = {
                                                    ...nextRows[index],
                                                    customIndex:
                                                      nextIdxText.length > 0 ? nextIdxText : undefined,
                                                  };
                                                }
                                                return { rows: nextRows };
                                              });
                                            }}
                                            className="w-28 h-6 px-2 text-[10px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                                            placeholder={`تلقائي (${index + 1})`}
                                          />
                                        </div>

                                        <div className="flex flex-col gap-1 col-span-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424]">
                                          <div className="flex items-center justify-between text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                                            <span>
                                              ارتفاع الصف (مم): {displayedHeightMm} مم{' '}
                                              {hasCustomHeight ? '(مخصص)' : '(افتراضي)'}
                                            </span>
                                            {hasCustomHeight && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  mutateRows((nextRows, prevTable) => {
                                                    if (nextRows[index]) {
                                                      const updated = { ...nextRows[index] };
                                                      delete updated.heightMm;
                                                      nextRows[index] = updated;
                                                    }
                                                    const nextCustom = {
                                                      ...(prevTable.customRowHeightsMm || {}),
                                                    };
                                                    delete nextCustom[rowId];
                                                    if (row.student.id && row.student.id !== rowId) {
                                                      delete nextCustom[row.student.id];
                                                    }
                                                    return {
                                                      rows: nextRows,
                                                      customRowHeightsMm:
                                                        Object.keys(nextCustom).length > 0
                                                          ? nextCustom
                                                          : undefined,
                                                    };
                                                  });
                                                }}
                                                className="text-[10px] font-bold text-[#3156C9] dark:text-[#00D878] cursor-pointer"
                                              >
                                                تلقائي
                                              </button>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <input
                                              type="range"
                                              min={4}
                                              max={35}
                                              step={0.5}
                                              value={displayedHeightMm}
                                              onMouseDown={beginTableSliderDrag}
                                              onMouseUp={endTableSliderDrag}
                                              onTouchStart={beginTableSliderDrag}
                                              onTouchEnd={endTableSliderDrag}
                                              onChange={(e) => {
                                                const parsed = parseFloat(e.target.value);
                                                if (!Number.isFinite(parsed)) return;
                                                const rounded =
                                                  Math.max(4, Math.min(35, Math.round(parsed * 10) / 10));
                                                mutateRows(
                                                  (nextRows, prevTable) => {
                                                    if (nextRows[index]) {
                                                      nextRows[index] = {
                                                        ...nextRows[index],
                                                        heightMm: rounded,
                                                      };
                                                    }
                                                    return {
                                                      rows: nextRows,
                                                      customRowHeightsMm: {
                                                        ...(prevTable.customRowHeightsMm || {}),
                                                        [rowId]: rounded,
                                                      },
                                                    };
                                                  },
                                                  false
                                                );
                                              }}
                                              className="flex-1 accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                                            />
                                            <input
                                              type="number"
                                              min={4}
                                              max={35}
                                              step={0.5}
                                              value={displayedHeightMm}
                                              onChange={(e) => {
                                                const parsed = parseFloat(e.target.value);
                                                if (!Number.isFinite(parsed)) return;
                                                const clamped =
                                                  Math.max(4, Math.min(35, Math.round(parsed * 10) / 10));
                                                mutateRows((nextRows, prevTable) => {
                                                  if (nextRows[index]) {
                                                    nextRows[index] = {
                                                      ...nextRows[index],
                                                      heightMm: clamped,
                                                    };
                                                  }
                                                  return {
                                                    rows: nextRows,
                                                    customRowHeightsMm: {
                                                      ...(prevTable.customRowHeightsMm || {}),
                                                      [rowId]: clamped,
                                                    },
                                                  };
                                                });
                                              }}
                                              className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                                            />
                                          </div>
                                        </div>

                                        {rowType === 'custom' && editableGradeColumns.length > 0 && (
                                          <div className="col-span-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424] flex flex-col gap-1.5">
                                            <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                              قيم خلايا الصف المخصص:
                                            </span>
                                            <div className="grid grid-cols-2 gap-1.5">
                                              {editableGradeColumns.map((colItem) => (
                                                <div key={colItem.key} className="flex flex-col gap-0.5">
                                                  <span className="text-[9px] text-[#64748B] dark:text-[#A3A3A3] truncate">
                                                    {colItem.label}
                                                  </span>
                                                  <input
                                                    type="text"
                                                    value={
                                                      row._customCells?.[colItem.key as TeacherGradeRecordColumnKey] ??
                                                      ''
                                                    }
                                                    onChange={(e) => {
                                                      const cellText = e.target.value;
                                                      mutateRows((nextRows) => {
                                                        const cur = nextRows[index];
                                                        if (!cur) return { rows: nextRows };
                                                        nextRows[index] = {
                                                          ...cur,
                                                          customCells: {
                                                            ...(cur.customCells || {}),
                                                            [colItem.key]: cellText,
                                                          },
                                                        };
                                                        return { rows: nextRows };
                                                      });
                                                    }}
                                                    className="h-6 px-1.5 text-[10px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] dark:text-[#FFFFFF] rounded"
                                                    placeholder="قيمة..."
                                                  />
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}

                                        <div className="col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424]">
                                          <label className="flex items-center gap-1.5 text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                                            <span>الخلفية:</span>
                                            <input
                                              type="color"
                                              value={row._bgColor || '#FFFFFF'}
                                              onChange={(e) => {
                                                const colorVal = e.target.value;
                                                mutateRows((nextRows) => {
                                                  if (nextRows[index]) {
                                                    nextRows[index] = {
                                                      ...nextRows[index],
                                                      bgColor: colorVal,
                                                    };
                                                  }
                                                  return { rows: nextRows };
                                                });
                                              }}
                                              className="w-6 h-5 rounded border border-slate-300 dark:border-[#242424] cursor-pointer p-0 bg-transparent"
                                            />
                                          </label>
                                          <label className="flex items-center gap-1.5 text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                                            <span>النص:</span>
                                            <input
                                              type="color"
                                              value={row._textColor || '#0F172A'}
                                              onChange={(e) => {
                                                const colorVal = e.target.value;
                                                mutateRows((nextRows) => {
                                                  if (nextRows[index]) {
                                                    nextRows[index] = {
                                                      ...nextRows[index],
                                                      textColor: colorVal,
                                                    };
                                                  }
                                                  return { rows: nextRows };
                                                });
                                              }}
                                              className="w-6 h-5 rounded border border-slate-300 dark:border-[#242424] cursor-pointer p-0 bg-transparent"
                                            />
                                          </label>
                                          {(row._bgColor || row._textColor) && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                mutateRows((nextRows) => {
                                                  if (nextRows[index]) {
                                                    const updated = { ...nextRows[index] };
                                                    delete updated.bgColor;
                                                    delete updated.textColor;
                                                    nextRows[index] = updated;
                                                  }
                                                  return { rows: nextRows };
                                                });
                                              }}
                                              className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 dark:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer"
                                            >
                                              مسح الألوان
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })
                              )}

                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    mutateRows((nextRows) => {
                                      const usedStudentIds = new Set(
                                        nextRows
                                          .filter((rc) => rc.rowType === 'student' && rc.studentId)
                                          .map((rc) => rc.studentId!)
                                      );
                                      const nextStuRow =
                                        rows.find((r) => !usedStudentIds.has(r.student.id)) || rows[0];
                                      const newRow: TeacherGradeRecordRowConfig = nextStuRow
                                        ? {
                                            id: `tgr-row-stu-${nextStuRow.student.id}-${Date.now()}`,
                                            rowType: 'student',
                                            studentId: nextStuRow.student.id,
                                            studentName: nextStuRow.student.name,
                                            label: nextStuRow.student.name,
                                          }
                                        : {
                                            id: `tgr-row-custom-${Date.now()}`,
                                            rowType: 'custom',
                                            label: 'صف جديد',
                                            customCells: {},
                                          };
                                      return { rows: [...nextRows, newRow] };
                                    });
                                  }}
                                  className="py-2 px-2 rounded-lg border-2 border-dashed border-[#3156C9]/40 hover:border-[#3156C9] dark:border-[#00D878]/40 dark:hover:border-[#00D878] bg-[#3156C9]/5 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>إضافة صف طالب</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    mutateRows((nextRows) => ({
                                      rows: [
                                        ...nextRows,
                                        {
                                          id: `tgr-row-custom-${Date.now()}`,
                                          rowType: 'custom',
                                          label: 'صف مخصص',
                                          customCells: {},
                                        },
                                      ],
                                    }));
                                  }}
                                  className="py-2 px-2 rounded-lg border-2 border-dashed border-[#10B981]/40 hover:border-[#10B981] dark:border-[#00D878]/40 dark:hover:border-[#00D878] bg-[#10B981]/5 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>إضافة صف مخصص</span>
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {/* Section 2: Header Height & Wrapping */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableHeaderSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>ارتفاع صف العناوين (مستقل عن صفوف الأسماء)</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono font-bold text-[#64748B] dark:text-[#A3A3A3]">
                          {tableMetrics.effectiveHeaderMm} مم
                        </span>
                        {tableHeaderSectionOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        )}
                      </div>
                    </button>

                    {tableHeaderSectionOpen && (
                      <div className="p-2.5 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                            ارتفاع العناوين (مم)
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={8}
                              max={55}
                              step={0.5}
                              value={tableMetrics.desiredHeaderMm}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value);
                                if (!Number.isFinite(parsed)) return;
                                updateTableConfig((prev) => ({
                                  ...prev,
                                  headerRowHeightMm: Math.max(8, Math.min(55, parsed)),
                                }));
                              }}
                              className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateTableConfig((prev) => ({
                                  ...prev,
                                  headerRowHeightMm: DEFAULT_TEACHER_RECORD_TABLE_HEADER_HEIGHT_MM,
                                }))
                              }
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] text-slate-700 dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                            >
                              افتراضي
                            </button>
                          </div>
                        </div>

                        <input
                          type="range"
                          min={8}
                          max={55}
                          step={0.5}
                          value={tableMetrics.desiredHeaderMm}
                          onMouseDown={beginTableSliderDrag}
                          onMouseUp={endTableSliderDrag}
                          onChange={(e) =>
                            updateTableConfig(
                              (prev) => ({
                                ...prev,
                                headerRowHeightMm: parseFloat(e.target.value),
                              }),
                              false
                            )
                          }
                          className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                        />

                        <label className="flex items-center justify-between gap-2 cursor-pointer select-none pt-1 border-t border-[#DCE3ED]/70 dark:border-[#242424]">
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                            التفاف النص في عناوين الأعمدة
                          </span>
                          <input
                            type="checkbox"
                            checked={config.tableConfig?.headerTextWrap !== false}
                            onChange={(e) =>
                              updateTableConfig((prev) => ({
                                ...prev,
                                headerTextWrap: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878] rounded cursor-pointer"
                          />
                        </label>

                        <div className="pt-2 border-t border-[#DCE3ED]/70 dark:border-[#242424] flex flex-col gap-1.5">
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                            الاتجاه الافتراضي لعناوين الأعمدة المائلة
                          </span>
                          <div className="flex items-center gap-4 text-[11px]">
                            <label className="flex items-center gap-1.5 cursor-pointer text-[#334155] dark:text-[#FFFFFF]">
                              <input
                                type="radio"
                                name="tgr-table-vertical-direction"
                                value="normal"
                                checked={(config.tableConfig?.verticalHeaderDirection || 'normal') === 'normal'}
                                onChange={() =>
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    verticalHeaderDirection: 'normal',
                                  }))
                                }
                                className="accent-[#3156C9] dark:accent-[#00D878]"
                              />
                              <span>الاتجاه الأول (افتراضي)</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer text-[#334155] dark:text-[#FFFFFF]">
                              <input
                                type="radio"
                                name="tgr-table-vertical-direction"
                                value="opposite"
                                checked={config.tableConfig?.verticalHeaderDirection === 'opposite'}
                                onChange={() =>
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    verticalHeaderDirection: 'opposite',
                                  }))
                                }
                                className="accent-[#3156C9] dark:accent-[#00D878]"
                              />
                              <span>الاتجاه الثاني (المعاكس)</span>
                            </label>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 3: Student Rows Height Mode & Uniform mm */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableRowsSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>ارتفاع جميع صفوف الأسماء (باستثناء العناوين)</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                          {tableMetrics.bodyMode === 'auto' ? 'تلقائي متوازن' : 'موحد يدوي'}
                        </span>
                        {tableRowsSectionOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        )}
                      </div>
                    </button>

                    {tableRowsSectionOpen && (
                      <div className="p-2.5 flex flex-col gap-2.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateTableConfig((prev) => ({ ...prev, bodyRowHeightMode: 'auto' }))
                            }
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                              tableMetrics.bodyMode === 'auto'
                                ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                            }`}
                          >
                            تلقائي متوازن
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTableConfig((prev) => ({
                                ...prev,
                                bodyRowHeightMode: 'uniform',
                                uniformRowHeightMm: prev.uniformRowHeightMm ?? 6.5,
                              }))
                            }
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                              tableMetrics.bodyMode === 'uniform'
                                ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                            }`}
                          >
                            يدوي موحّد (مم)
                          </button>
                        </div>

                        {tableMetrics.bodyMode === 'auto' ? (
                          <p className="text-[10px] font-semibold text-[#64748B] dark:text-[#A3A3A3] leading-relaxed">
                            يوزع البرنامج صفوف الأسماء تلقائياً داخل المنطقة الوسطى ({tableMetrics.middleZoneHeightMm} مم) ويقسّم الطلبة على {pages.length} {pages.length === 1 ? 'صفحة' : 'صفحات'} بشكل متناسق.
                          </p>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                                ارتفاع جميع صفوف الأسماء (مم)
                              </span>
                              <input
                                type="number"
                                min={4}
                                max={30}
                                step={0.5}
                                value={tableMetrics.uniformRowHeightMm}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  if (!Number.isFinite(parsed)) return;
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    bodyRowHeightMode: 'uniform',
                                    uniformRowHeightMm: Math.max(4, Math.min(30, parsed)),
                                  }));
                                }}
                                className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                              />
                            </div>
                            <input
                              type="range"
                              min={4}
                              max={30}
                              step={0.5}
                              value={tableMetrics.uniformRowHeightMm}
                              onMouseDown={beginTableSliderDrag}
                              onMouseUp={endTableSliderDrag}
                              onChange={(e) =>
                                updateTableConfig(
                                  (prev) => ({
                                    ...prev,
                                    bodyRowHeightMode: 'uniform',
                                    uniformRowHeightMm: parseFloat(e.target.value),
                                  }),
                                  false
                                )
                              }
                              className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section 4: Advanced Per-Student Individual Row Height */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableAdvancedRowsOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>إعدادات متقدمة للصفوف (طالب محدد)</span>
                      {tableAdvancedRowsOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                      )}
                    </button>

                    {tableAdvancedRowsOpen && (
                      <div className="p-2.5 flex flex-col gap-2">
                        {effectiveDesignerRows.length === 0 ? (
                          <p className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                            لا توجد صفوف في السجل حالياً.
                          </p>
                        ) : (
                          <>
                            <select
                              value={selectedCustomRowStudentId}
                              onChange={(e) => setSelectedCustomRowStudentId(e.target.value)}
                              className="w-full h-8 px-2 text-xs font-bold bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                            >
                              {effectiveDesignerRows.map((r, i) => {
                                const rId = r._rowId || r.student.id;
                                const rName = r._displayName ?? r.student.name;
                                const hasCustom =
                                  typeof r._heightMm === 'number' ||
                                  typeof config.tableConfig?.customRowHeightsMm?.[rId] === 'number';
                                return (
                                  <option key={rId} value={rId}>
                                    {i + 1}. {rName} {hasCustom ? '(مخصص)' : ''}
                                  </option>
                                );
                              })}
                            </select>
                            {selectedCustomRowStudentId && (() => {
                              const selectedRowObj = effectiveDesignerRows.find(
                                (r) => (r._rowId || r.student.id) === selectedCustomRowStudentId
                              );
                              const currentVal =
                                selectedRowObj?._heightMm ??
                                config.tableConfig?.customRowHeightsMm?.[selectedCustomRowStudentId] ??
                                tableMetrics.uniformRowHeightMm;
                              const isOverridden =
                                typeof selectedRowObj?._heightMm === 'number' ||
                                config.tableConfig?.customRowHeightsMm?.[
                                  selectedCustomRowStudentId
                                ] !== undefined;

                              const syncRowHeight = (heightVal: number | null, pushHistory: boolean) => {
                                updateTableConfig(
                                  (prev) => {
                                    const copy = { ...(prev.customRowHeightsMm || {}) };
                                    if (heightVal === null) {
                                      delete copy[selectedCustomRowStudentId];
                                      if (selectedRowObj?.student.id) {
                                        delete copy[selectedRowObj.student.id];
                                      }
                                    } else {
                                      copy[selectedCustomRowStudentId] = heightVal;
                                    }
                                    const nextRows = Array.isArray(prev.rows)
                                      ? prev.rows.map((rc) => {
                                          if (rc.id !== selectedCustomRowStudentId) return rc;
                                          if (heightVal === null) {
                                            const cleaned = { ...rc };
                                            delete cleaned.heightMm;
                                            return cleaned;
                                          }
                                          return { ...rc, heightMm: heightVal };
                                        })
                                      : prev.rows;
                                    return {
                                      ...prev,
                                      rows: nextRows,
                                      customRowHeightsMm:
                                        Object.keys(copy).length > 0 ? copy : undefined,
                                    };
                                  },
                                  pushHistory
                                );
                              };

                              return (
                                <div className="flex flex-col gap-1.5">
                                  <div className="flex items-center justify-between text-[11px] font-bold">
                                    <span>ارتفاع الصف المختار (مم)</span>
                                    <span className="font-mono">{currentVal} مم</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={4}
                                    max={35}
                                    step={0.5}
                                    value={currentVal}
                                    onMouseDown={beginTableSliderDrag}
                                    onMouseUp={endTableSliderDrag}
                                    onChange={(e) => {
                                      const parsed = parseFloat(e.target.value);
                                      if (!Number.isFinite(parsed)) return;
                                      syncRowHeight(parsed, false);
                                    }}
                                    className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                                  />
                                  <div className="flex items-center justify-between gap-2">
                                    {isOverridden && (
                                      <button
                                        type="button"
                                        onClick={() => syncRowHeight(null, true)}
                                        className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                                      >
                                        إلغاء التخصيص
                                      </button>
                                    )}
                                    {Object.keys(config.tableConfig?.customRowHeightsMm || {})
                                      .length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateTableConfig((prev) => ({
                                            ...prev,
                                            rows: Array.isArray(prev.rows)
                                              ? prev.rows.map((rc) => {
                                                  const cleaned = { ...rc };
                                                  delete cleaned.heightMm;
                                                  return cleaned;
                                                })
                                              : prev.rows,
                                            customRowHeightsMm: undefined,
                                          }))
                                        }
                                        className="px-2 py-1 rounded text-[10px] font-bold bg-rose-100 dark:bg-[#E35D6A]/15 text-rose-700 dark:text-[#E35D6A] dark:border dark:border-[#E35D6A]/30 cursor-pointer mr-auto"
                                      >
                                        إعادة تعيين جميع الصفوف
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section 5: Table Typography (Installed Fonts + General & Independent Sizes) */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-visible">
                    <button
                      type="button"
                      onClick={() => setTableTypographySectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer rounded-t-lg"
                    >
                      <span>الخطوط وحجم النص داخل الجدول</span>
                      <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] max-w-[115px] truncate">
                        {config.tableConfig?.tableFontFamily || 'Cairo (الافتراضي)'}
                      </span>
                    </button>

                    {tableTypographySectionOpen && (
                      <div className="p-2.5 flex flex-col gap-3">
                        <div ref={tableFontPickerRef} className="relative">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                              نوع خط الجدول ({deviceFonts.length} خط)
                            </span>
                            <div className="flex items-center gap-2">
                              {config.tableConfig?.tableFontFamily && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTableConfig((prev) => ({
                                      ...prev,
                                      tableFontFamily: null,
                                    }))
                                  }
                                  className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] cursor-pointer"
                                >
                                  افتراضي
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => loadFonts(true)}
                                disabled={isLoadingFonts}
                                className="text-[10px] font-bold text-[#3156C9] dark:text-[#00D878] flex items-center gap-1 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${isLoadingFonts ? 'animate-spin' : ''}`}
                                />
                                <span>تحديث</span>
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setTableFontDropdownOpen((o) => !o)}
                            className="w-full h-8 px-2.5 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg flex items-center justify-between text-xs text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                          >
                            <span
                              className="truncate font-bold"
                              style={{
                                fontFamily: buildElementFontFamilyCss(
                                  config.tableConfig?.tableFontFamily || undefined
                                ),
                              }}
                            >
                              {config.tableConfig?.tableFontFamily || 'Cairo (الخط العربي الافتراضي)'}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                          </button>

                          <AnimatePresence>
                            {tableFontDropdownOpen && (
                              <MotionDropdown className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[12px] shadow-xl p-2 flex flex-col gap-2 origin-top">
                                <div className="relative">
                                  <Search className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] absolute right-2.5 top-2.5" />
                                  <input
                                    type="text"
                                    autoFocus
                                    value={tableFontSearchQuery}
                                    onChange={(e) => setTableFontSearchQuery(e.target.value)}
                                    placeholder="ابحث في خطوط الجهاز..."
                                    className="w-full h-8 pr-8 pl-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                                  />
                                </div>
                                <div className="max-h-48 overflow-y-auto flex flex-col gap-0.5">
                                  {filteredTableFonts.map((fontName) => {
                                    const active =
                                      (config.tableConfig?.tableFontFamily || '').toLowerCase() ===
                                      fontName.toLowerCase();
                                    return (
                                      <button
                                        key={fontName}
                                        type="button"
                                        onClick={() => {
                                          updateTableConfig((prev) => ({
                                            ...prev,
                                            tableFontFamily: fontName,
                                          }));
                                          setTableFontDropdownOpen(false);
                                        }}
                                        className={`w-full px-2.5 py-1.5 rounded-lg text-right flex items-center justify-between gap-2 text-xs cursor-pointer ${
                                          active
                                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black font-bold'
                                            : 'hover:bg-[#EDF1F7] dark:hover:bg-[#151515]'
                                        }`}
                                      >
                                        <span
                                          className="truncate"
                                          style={{ fontFamily: buildElementFontFamilyCss(fontName) }}
                                        >
                                          {fontName}
                                        </span>
                                        <span
                                          className="text-[11px] opacity-80 shrink-0"
                                          style={{ fontFamily: buildElementFontFamilyCss(fontName) }}
                                        >
                                          أبجد ١٢٣
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </MotionDropdown>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* General Table Font Size */}
                        <div className="p-2 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-[#1E293B] dark:text-[#FFFFFF]">
                              الحجم العام لنص الجدول
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={5.5}
                                max={16}
                                step={0.5}
                                value={config.tableConfig?.tableBaseFontSizePt ?? 8.5}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  if (!Number.isFinite(parsed)) return;
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    tableBaseFontSizePt: Math.max(5.5, Math.min(16, parsed)),
                                  }));
                                }}
                                className="w-12 h-6 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                              />
                              <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">pt</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    tableBaseFontSizePt: null,
                                    headerFontSizePt: null,
                                    indexFontSizePt: null,
                                    studentNameFontSizePt: null,
                                    gradeFontSizePt: null,
                                  }))
                                }
                                className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                              >
                                افتراضي
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={5.5}
                            max={16}
                            step={0.5}
                            value={config.tableConfig?.tableBaseFontSizePt ?? 8.5}
                            onMouseDown={beginTableSliderDrag}
                            onMouseUp={endTableSliderDrag}
                            onChange={(e) =>
                              updateTableConfig(
                                (prev) => ({
                                  ...prev,
                                  tableBaseFontSizePt: parseFloat(e.target.value),
                                }),
                                false
                              )
                            }
                            className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                          />
                        </div>

                        {/* Independent Section Font Sizes */}
                        {(
                          [
                            { key: 'headerFontSizePt' as const, label: 'حجم خط صف العناوين' },
                            { key: 'studentNameFontSizePt' as const, label: 'حجم خط أسماء الطلبة' },
                            { key: 'gradeFontSizePt' as const, label: 'حجم خط الدرجات' },
                            { key: 'indexFontSizePt' as const, label: 'حجم خط عمود التسلسل (ت)' },
                          ] as const
                        ).map((item) => {
                          const val =
                            config.tableConfig?.[item.key] ??
                            config.tableConfig?.tableBaseFontSizePt ??
                            8.5;
                          return (
                            <div key={item.key} className="flex flex-col gap-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-[#334155] dark:text-[#A3A3A3]">
                                  {item.label}
                                </span>
                                <span className="font-mono text-[#64748B] dark:text-[#A3A3A3]">{val} pt</span>
                              </div>
                              <input
                                type="range"
                                min={5.5}
                                max={16}
                                step={0.5}
                                value={val}
                                onMouseDown={beginTableSliderDrag}
                                onMouseUp={endTableSliderDrag}
                                onChange={(e) =>
                                  updateTableConfig(
                                    (prev) => ({
                                      ...prev,
                                      [item.key]: parseFloat(e.target.value),
                                    }),
                                    false
                                  )
                                }
                                className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                              />
                            </div>
                          );
                        })}
                        <label className="flex items-center justify-between gap-2 pt-2 border-t border-[#DCE3ED]/70 dark:border-[#242424] cursor-pointer select-none">
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                            ملاءمة حجم اسم الطالب تلقائياً داخل العمود
                          </span>
                          <input
                            type="checkbox"
                            checked={config.tableConfig?.autoFitStudentName !== false}
                            onChange={(e) =>
                              updateTableConfig((prev) => ({
                                ...prev,
                                autoFitStudentName: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878] rounded cursor-pointer"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Selected Element Inspector */}
          {selectedElement ? (
            <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
                <div>
                  <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] block">
                    العنصر المحدد
                  </span>
                  <h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    {getElementSummaryLabel(selectedElement)}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="p-2 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                    title="نسخ (Ctrl+D)"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="p-2 rounded-lg bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#E35D6A] border border-[#E35D6A]/30 cursor-pointer"
                    title="حذف (Delete)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Z-Order & Visibility */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('front')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                    title="إحضار للمقدمة"
                  >
                    <ChevronsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('forward')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                    title="تقديم طبقة"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('backward')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                    title="تأخير طبقة"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('back')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                    title="إرسال للخلف"
                  >
                    <ChevronsDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateSelectedElement({ visible: selectedElement.visible === false })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
                    selectedElement.visible !== false
                      ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border-[#10B981]/30 dark:border-[#00D878]/30'
                      : 'bg-[#EDF1F7] dark:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  {selectedElement.visible !== false ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>ظاهر</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>مخفي</span>
                    </>
                  )}
                </button>
              </div>

              {/* Text Element Content & Dynamic Tokens */}
              {selectedElement.type === 'text' && (
                <div className="flex flex-col gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <textarea
                    ref={textEditorRef}
                    rows={3}
                    dir={selectedElement.direction || 'rtl'}
                    value={selectedElement.text || ''}
                    onChange={(e) => updateSelectedElement({ text: e.target.value })}
                    className="w-full p-2 text-xs bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                  />
                  <div className="flex flex-wrap gap-1">
                    {TEACHER_RECORD_DYNAMIC_FIELD_METADATA.map((item) => (
                      <button
                        key={item.field}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleInsertDynamicTokenIntoText(item.field)}
                        className="px-2 py-0.5 rounded bg-white hover:bg-[#3156C9] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#00D878] dark:text-[#FFFFFF] dark:hover:text-black hover:text-white border border-[#DCE3ED] dark:border-[#242424] text-[10px] font-bold cursor-pointer"
                      >
                        + {item.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertDynamicTokenIntoText('pageNumber')}
                      className="px-2 py-0.5 rounded bg-white hover:bg-[#3156C9] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#00D878] dark:text-[#FFFFFF] dark:hover:text-black hover:text-white border border-[#DCE3ED] dark:border-[#242424] text-[10px] font-bold cursor-pointer"
                    >
                      + رقم الصفحة
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertDynamicTokenIntoText('totalPages')}
                      className="px-2 py-0.5 rounded bg-white hover:bg-[#3156C9] text-[#334155] dark:bg-[#151515] dark:hover:bg-[#00D878] dark:text-[#FFFFFF] dark:hover:text-black hover:text-white border border-[#DCE3ED] dark:border-[#242424] text-[10px] font-bold cursor-pointer"
                    >
                      + إجمالي الصفحات
                    </button>
                  </div>
                  <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-2 text-xs font-bold text-[#3156C9] dark:text-[#00D878] whitespace-pre-wrap">
                    {resolveTeacherRecordTextWithTokens(selectedElement.text || '', {
                      academicYearName,
                      className,
                      sectionName,
                      subjectName,
                      studentCount: rows.length,
                      maxScore,
                      pageNumber: safePageIdx + 1,
                      totalPages: pages.length,
                      settings,
                    }) || '—'}
                  </div>
                </div>
              )}

              {/* Dynamic Element Content */}
              {selectedElement.type === 'dynamic' && (
                <div className="flex flex-col gap-2 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <select
                    value={selectedElement.dynamicField || 'subjectName'}
                    onChange={(e) =>
                      updateSelectedElement({
                        dynamicField: e.target.value as StudentCardDynamicField,
                      })
                    }
                    className="w-full h-8 px-2 text-xs font-bold bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                  >
                    {TEACHER_RECORD_DYNAMIC_FIELD_METADATA.map((m) => (
                      <option key={m.field} value={m.field}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={selectedElement.prefixLabel ?? ''}
                      placeholder="نص قبل..."
                      onChange={(e) => updateSelectedElement({ prefixLabel: e.target.value })}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                    />
                    <input
                      type="text"
                      value={selectedElement.suffixLabel ?? ''}
                      placeholder="نص بعد..."
                      onChange={(e) => updateSelectedElement({ suffixLabel: e.target.value })}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                    />
                  </div>
                  <div className="text-xs font-bold text-[#3156C9] dark:text-[#00D878]">
                    {`${selectedElement.prefixLabel ?? ''}${resolveTeacherRecordDynamicValue(
                      selectedElement.dynamicField,
                      {
                        academicYearName,
                        className,
                        sectionName,
                        subjectName,
                        studentCount: rows.length,
                        maxScore,
                        settings,
                      }
                    )}${selectedElement.suffixLabel ?? ''}`}
                  </div>
                </div>
              )}

              {/* Typography Controls (Text & Dynamic) */}
              {(selectedElement.type === 'text' || selectedElement.type === 'dynamic') && (
                <div className="flex flex-col gap-3 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <div ref={fontPickerRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setFontDropdownOpen((o) => !o)}
                      className="w-full h-8 px-2.5 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg flex items-center justify-between text-xs font-bold cursor-pointer"
                    >
                      <span className="truncate">{selectedElement.fontFamily || 'Cairo'}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                    </button>
                    {fontDropdownOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl shadow-xl p-2 flex flex-col gap-1.5">
                        <input
                          type="text"
                          value={fontSearchQuery}
                          onChange={(e) => setFontSearchQuery(e.target.value)}
                          placeholder="بحث في الخطوط..."
                          className="w-full h-7 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                        />
                        <div className="max-h-40 overflow-y-auto flex flex-col gap-0.5">
                          {filteredFonts.map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => {
                                updateSelectedElement({ fontFamily: f });
                                setFontDropdownOpen(false);
                              }}
                              className="w-full px-2 py-1 rounded text-right text-xs hover:bg-[#EDF1F7] dark:hover:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer"
                              style={{ fontFamily: buildElementFontFamilyCss(f) }}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        الحجم (pt)
                      </label>
                      <input
                        type="number"
                        min={6}
                        max={40}
                        step={0.5}
                        value={selectedElement.fontSize ?? 10}
                        onChange={(e) =>
                          updateSelectedElement({ fontSize: parseFloat(e.target.value) || 10 })
                        }
                        className="w-full h-8 px-2 text-xs font-mono bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        السُمك
                      </label>
                      <select
                        value={String(selectedElement.fontWeight || 'bold')}
                        onChange={(e) =>
                          updateSelectedElement({ fontWeight: e.target.value as any })
                        }
                        className="w-full h-8 px-2 text-xs font-bold bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                      >
                        <option value="400">عادي (400)</option>
                        <option value="600">متوسط (600)</option>
                        <option value="700">عريض (700)</option>
                        <option value="900">ثقيل جداً (900)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'right' as const, icon: AlignRight },
                          { id: 'center' as const, icon: AlignCenter },
                          { id: 'left' as const, icon: AlignLeft },
                        ] as const
                      ).map((al) => {
                        const Icon = al.icon;
                        return (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() => updateSelectedElement({ textAlign: al.id })}
                            className={`p-1.5 rounded border cursor-pointer ${
                              (selectedElement.textAlign || 'right') === al.id
                                ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                : 'bg-white dark:bg-[#0D0D0D] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1">
                      <input
                        type="color"
                        value={selectedElement.fontColor || '#0F172A'}
                        onChange={(e) => updateSelectedElement({ fontColor: e.target.value })}
                        className="w-7 h-7 rounded border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                      />
                      {COLOR_SWATCHES.slice(0, 5).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateSelectedElement({ fontColor: c })}
                          className="w-4 h-4 rounded border border-black/15 cursor-pointer"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Shape / Line / Frame Controls */}
              {selectedElement.type === 'shape' && (
                <div className="flex flex-col gap-3 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        سماكة الخط (px)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={8}
                        step={0.5}
                        value={selectedElement.strokeWidth ?? 1.5}
                        onChange={(e) =>
                          updateSelectedElement({ strokeWidth: parseFloat(e.target.value) || 0 })
                        }
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        نمط الخط
                      </label>
                      <select
                        value={selectedElement.strokeStyle || 'solid'}
                        onChange={(e) =>
                          updateSelectedElement({
                            strokeStyle: e.target.value as 'solid' | 'dashed' | 'dotted',
                          })
                        }
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-lg"
                      >
                        <option value="solid">متصل</option>
                        <option value="dashed">متقطع</option>
                        <option value="dotted">منقط</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selectedElement.strokeColor || '#0F172A'}
                      onChange={(e) => updateSelectedElement({ strokeColor: e.target.value })}
                      className="w-7 h-7 rounded border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
                    />
                    <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">شفافية الإطار:</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round((selectedElement.strokeOpacity ?? 1) * 100)}
                      onChange={(e) =>
                        updateSelectedElement({
                          strokeOpacity: (parseInt(e.target.value, 10) || 0) / 100,
                        })
                      }
                      className="flex-1 accent-[#C5A15A] dark:accent-[#D69B42] cursor-pointer"
                    />
                  </div>

                  {(selectedElement.shapeKind === 'rect' || selectedElement.shapeKind === 'frame') && (() => {
                    const effectiveFillMode: StudentCardFillMode =
                      selectedElement.fillMode ??
                      (selectedElement.fillColor && selectedElement.fillColor !== 'transparent'
                        ? 'solid'
                        : 'transparent');
                    const activeGradient: StudentCardGradientConfig =
                      selectedElement.fillGradient &&
                      Array.isArray(selectedElement.fillGradient.stops) &&
                      selectedElement.fillGradient.stops.length >= 2
                        ? selectedElement.fillGradient
                        : DEFAULT_RECT_GRADIENT;

                    return (
                      <div className="flex flex-col gap-2 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold">التعبئة</span>
                          <div className="flex items-center gap-1">
                            {(
                              [
                                { id: 'transparent' as const, label: 'شفاف' },
                                { id: 'solid' as const, label: 'لون واحد' },
                                { id: 'gradient' as const, label: 'تدرج' },
                              ] as const
                            ).map((fm) => (
                              <button
                                key={fm.id}
                                type="button"
                                onClick={() =>
                                  updateSelectedElement({
                                    fillMode: fm.id,
                                    fillColor:
                                      fm.id === 'transparent'
                                        ? 'transparent'
                                        : selectedElement.fillColor &&
                                          selectedElement.fillColor !== 'transparent'
                                        ? selectedElement.fillColor
                                        : '#FAF7EF',
                                    fillGradient: fm.id === 'gradient' ? activeGradient : selectedElement.fillGradient,
                                  })
                                }
                                className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                  effectiveFillMode === fm.id
                                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                                    : 'bg-white dark:bg-[#0D0D0D] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]'
                                }`}
                              >
                                {fm.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {effectiveFillMode === 'solid' && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={
                                selectedElement.fillColor &&
                                selectedElement.fillColor !== 'transparent'
                                  ? selectedElement.fillColor
                                  : '#FFFFFF'
                              }
                              onChange={(e) =>
                                updateSelectedElement({
                                  fillMode: 'solid',
                                  fillColor: e.target.value,
                                })
                              }
                              className="w-7 h-7 rounded border dark:border-[#242424] cursor-pointer"
                            />
                            {['#FFFFFF', '#FAF7EF', '#F1F5F9', '#EFF6FF', '#ECFDF5'].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() =>
                                  updateSelectedElement({ fillMode: 'solid', fillColor: c })
                                }
                                className="w-5 h-5 rounded border border-black/15 cursor-pointer"
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        )}

                        {effectiveFillMode === 'gradient' && (
                          <div className="grid grid-cols-4 gap-1">
                            {GRADIENT_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  updateSelectedElement({
                                    fillMode: 'gradient',
                                    fillGradient: JSON.parse(JSON.stringify(preset.gradient)),
                                  })
                                }
                                className="p-1 rounded border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] text-[9px] font-bold flex flex-col items-center gap-1 cursor-pointer"
                              >
                                <span
                                  className="w-full h-3 rounded-xs"
                                  style={{ backgroundImage: buildGradientCss(preset.gradient) }}
                                />
                                <span>{preset.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Coordinates X/Y/W/H */}
              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                {(
                  [
                    { prop: 'x' as const, label: 'أفقي %' },
                    { prop: 'y' as const, label: 'عمودي %' },
                    { prop: 'width' as const, label: 'العرض %' },
                    { prop: 'height' as const, label: 'الارتفاع %' },
                  ] as const
                ).map((coord) => (
                  <div key={coord.prop}>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                      {coord.label}
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      value={selectedElement[coord.prop]}
                      onChange={(e) =>
                        updateSelectedElement({
                          [coord.prop]: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full h-7 px-1.5 text-[11px] font-mono font-bold bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs text-center text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
              انقر على أي عنصر في الترويسة أو التذييل لتعديل خصائصه، أو اسحب الحدود الزرقاء/الخضراء لتغيير ارتفاع مناطق الورقة.
            </div>
          )}

          {/* Card 3: Layers List */}
          <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-3 shadow-xs flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                <span>طبقات التصميم ({sortedLayers.length})</span>
              </span>
            </div>
            <div className="max-h-40 overflow-y-auto flex flex-col gap-1">
              {sortedLayers.map((el) => (
                <div
                  key={el.id}
                  onClick={() => setSelectedElementId(el.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                    selectedElementId === el.id
                      ? 'bg-[#3156C9]/10 dark:bg-[#00D878]/10 border-[#3156C9] dark:border-[#00D878] text-[#3156C9] dark:text-[#00D878] font-bold'
                      : 'bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  <span className="truncate">{getElementSummaryLabel(el)}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      commitConfigChange((prev) => ({
                        ...prev,
                        elements: (prev.elements || []).map((item) =>
                          item.id === el.id ? { ...item, visible: item.visible === false } : item
                        ),
                      }));
                    }}
                    className="p-1 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                  >
                    {el.visible !== false ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Left Main Paper Canvas Viewport */}
        <div className="xl:col-span-8 flex flex-col gap-2">
          {overflowReport.hasOverflow && (
            <div className="px-4 py-2 rounded-xl bg-rose-50 dark:bg-[#E35D6A]/10 border border-rose-200 dark:border-[#E35D6A]/30 text-[11px] font-bold text-rose-800 dark:text-[#E35D6A] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-[#E35D6A] shrink-0 mt-0.5" />
              <span>{overflowReport.reasons.join(' • ')}</span>
            </div>
          )}

          {pages.length > 1 && (
            <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-bold dark:text-[#FFFFFF]">
              <span>
                معاينة تقسيم الصفوف التلقائي: صفحة {safePageIdx + 1} من {pages.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePageIdx <= 0}
                  onClick={() => setActiveDesignerPageIdx((p) => Math.max(0, p - 1))}
                  className="p-1 rounded border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safePageIdx >= pages.length - 1}
                  onClick={() => setActiveDesignerPageIdx((p) => Math.min(pages.length - 1, p + 1))}
                  className="p-1 rounded border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#151515] dark:hover:bg-[#242424] dark:text-[#FFFFFF] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div
            ref={designerViewportRef}
            className="w-full h-[76dvh] min-h-[500px] overflow-auto rounded-[16px] bg-[#E2E8F0] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] p-5 flex"
            dir="ltr"
          >
            <div
              style={{
                width: `${scaledPaperBox.scaledWidthPx}px`,
                height: `${scaledPaperBox.scaledHeightPx}px`,
                margin: 'auto',
                position: 'relative',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: `${dims.widthMm}mm`,
                  height: `${dims.heightMm}mm`,
                  padding: `${designMargins.top}mm ${designMargins.right}mm ${designMargins.bottom}mm ${designMargins.left}mm`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                className="bg-white text-slate-950 rounded-xs shadow-xl border border-slate-300 flex flex-col box-border"
                dir="rtl"
              >
                <TeacherGradeRecordCanvas
                  config={config}
                  pageSlice={activePageSlice}
                  tableMetrics={tableMetrics}
                  academicYearName={academicYearName}
                  className={className}
                  sectionName={sectionName}
                  subjectName={subjectName}
                  totalStudentCount={effectiveDesignerRows.length}
                  maxScore={maxScore}
                  settings={settings}
                  paperSize={paperSize}
                  orientation={orientation}
                  gradesLoaded={gradesLoaded}
                  isEditor={true}
                  selectedElementId={selectedElementId}
                  showMiddleGuide={showMiddleGuide}
                  showCenterSnapX={showCenterSnapX}
                  canvasRef={canvasRef}
                  onCanvasBackgroundClick={() => setSelectedElementId(null)}
                  onElementMouseDown={handleElementMouseDown}
                  onResizeMouseDown={handleResizeMouseDown}
                  onZoneDividerMouseDown={handleZoneDividerMouseDown}
                  onInlineTextChange={(elId, nextText) =>
                    commitConfigChange((prev) => ({
                      ...prev,
                      elements: (prev.elements || []).map((el) =>
                        el.id === elId ? { ...el, text: nextText } : el
                      ),
                    }))
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Import Confirmation Modal */}
      <AnimatePresence>
        {pendingImport && (
          <MotionModal
            backdropClassName="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
            panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
            onBackdropClick={() => setPendingImport(null)}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between">
              <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                تأكيد استيراد قالب سجل درجات المدرسين
              </h3>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="p-1.5 rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] text-[#475569] hover:text-[#1E293B] dark:bg-[#080808] dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3 text-xs">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#D69B42]/10 border border-amber-200 dark:border-[#D69B42]/30 text-amber-900 dark:text-[#D69B42] font-bold">
                سيتم استبدال تصميم وإعدادات سجل درجات المدرسين الحالية فقط، دون التأثير على بطاقات الإدارة أو بيانات الدرجات.
              </div>
              {pendingImport.missingFonts.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-[#E35D6A]/10 border border-rose-200 dark:border-[#E35D6A]/30 text-rose-800 dark:text-[#E35D6A] font-bold">
                  الخطوط التالية غير مثبتة: {pendingImport.missingFonts.join('، ')} — سيتم استبدالها بـ{' '}
                  {pendingImport.fallbackFont}.
                </div>
              )}
              {pendingImport.embeddedLogo && (
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={pendingImport.applyEmbeddedLogoToSettings}
                    onChange={(e) =>
                      setPendingImport((prev) =>
                        prev ? { ...prev, applyEmbeddedLogoToSettings: e.target.checked } : prev
                      )
                    }
                    className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878]"
                  />
                  <span>تطبيق الشعار المضمّن كشعار المدرسة في الإعدادات</span>
                </label>
              )}
            </div>
            <div className="px-5 py-3 bg-[#F8FAFC] dark:bg-[#151515] border-t border-[#DCE3ED] dark:border-[#242424] flex items-center justify-end gap-2">
              <MotionButton
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-4 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] text-[#475569] dark:bg-[#080808] dark:text-[#A3A3A3] dark:border dark:border-[#242424] text-xs font-bold cursor-pointer"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold cursor-pointer"
              >
                تأكيد الاستيراد والتطبيق
              </MotionButton>
            </div>
          </MotionModal>
        )}
      </AnimatePresence>
    </div>
  );
};
