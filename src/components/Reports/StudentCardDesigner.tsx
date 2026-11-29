import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  AppSettings,
  PaperSize,
  Student,
  StudentCardDynamicField,
  StudentCardElement,
  StudentCardTemplateConfig,
  StudentCardZone,
} from '../../types';
import { db } from '../../services/storage';
import { getPaperDimensionsMm } from '../../services/printService';
import {
  buildElementFontFamilyCss,
  getAvailableDeviceFonts,
} from '../../services/fontService';
import {
  DYNAMIC_FIELD_METADATA,
  ResizeHandleDirection,
  StudentCardCanvas,
  resolveStudentCardDynamicValue,
} from './StudentCardCanvas';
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
  Layers,
  Grid,
  ArrowRight,
} from 'lucide-react';

interface StudentCardDesignerProps {
  initialConfig: StudentCardTemplateConfig;
  student?: Student | null;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  settings: AppSettings;
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
  onSaved?: (config: StudentCardTemplateConfig) => void;
  onLiveConfigChange?: (config: StudentCardTemplateConfig) => void;
  onOpenPrintPreview?: () => void;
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

function generateElementId(prefix: string): string {
  return `sc-${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

function getElementSummaryLabel(el: StudentCardElement): string {
  if (el.type === 'text') {
    const t = (el.text || '').trim();
    return t ? (t.length > 26 ? `${t.slice(0, 26)}…` : t) : 'نص حر';
  }
  if (el.type === 'dynamic') {
    const meta = DYNAMIC_FIELD_METADATA.find((m) => m.field === el.dynamicField);
    return meta ? `حقل: ${meta.label}` : 'حقل بيانات';
  }
  if (el.type === 'logo') {
    return 'شعار المدرسة';
  }
  if (el.type === 'shape') {
    if (el.shapeKind === 'line') {
      return el.lineOrientation === 'vertical' ? 'خط عمودي' : 'خط أفقي';
    }
    return 'مستطيل / إطار';
  }
  return 'عنصر';
}

export const StudentCardDesigner: React.FC<StudentCardDesignerProps> = ({
  initialConfig,
  student,
  academicYearName,
  className,
  sectionName,
  settings,
  paperSize,
  orientation,
  onSaved,
  onLiveConfigChange,
  onOpenPrintPreview,
  onExitEditor,
}) => {
  const [config, setConfig] = useState<StudentCardTemplateConfig>(() =>
    JSON.parse(JSON.stringify(initialConfig || { elements: [], version: 1 }))
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialConfig?.elements?.[0]?.id || null
  );
  const [insertionZone, setInsertionZone] = useState<StudentCardZone>('header');
  const [zoom, setZoom] = useState<number>(1);
  const [showMiddleGuide, setShowMiddleGuide] = useState<boolean>(true);
  const [showCenterSnapX, setShowCenterSnapX] = useState<boolean>(false);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<StudentCardTemplateConfig[]>([]);
  const [redoStack, setRedoStack] = useState<StudentCardTemplateConfig[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Status / Confirmations
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);

  // Real installed device fonts
  const [deviceFonts, setDeviceFonts] = useState<string[]>([]);
  const [isLoadingFonts, setIsLoadingFonts] = useState<boolean>(true);
  const [fontSourceLabel, setFontSourceLabel] = useState<string>('');
  const [fontDropdownOpen, setFontDropdownOpen] = useState<boolean>(false);
  const [fontSearchQuery, setFontSearchQuery] = useState<string>('');
  const fontPickerRef = useRef<HTMLDivElement>(null);

  const canvasRef = useRef<HTMLDivElement>(null);

  // Keep parent live preview synced
  useEffect(() => {
    onLiveConfigChange?.(config);
  }, [config, onLiveConfigChange]);

  // Load real device fonts
  const loadFonts = useCallback(async (forceRefresh = false) => {
    setIsLoadingFonts(true);
    try {
      const res = await getAvailableDeviceFonts(forceRefresh);
      setDeviceFonts(res.fonts);
      if (res.source === 'electron-os') {
        setFontSourceLabel('خطوط النظام المثبتة');
      } else if (res.source === 'local-font-access') {
        setFontSourceLabel('خطوط الجهاز المحلية');
      } else {
        setFontSourceLabel('الخطوط المتوفرة على الجهاز');
      }
    } finally {
      setIsLoadingFonts(false);
    }
  }, []);

  useEffect(() => {
    loadFonts(false);
  }, [loadFonts]);

  // Close font picker popover on outside click
  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      if (fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) {
        setFontDropdownOpen(false);
      }
    };
    if (fontDropdownOpen) {
      document.addEventListener('mousedown', handleDocClick);
    }
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [fontDropdownOpen]);

  const filteredFonts = useMemo(() => {
    const q = fontSearchQuery.trim().toLowerCase();
    if (!q) return deviceFonts;
    return deviceFonts.filter((f) => f.toLowerCase().includes(q));
  }, [deviceFonts, fontSearchQuery]);

  const selectedElement = useMemo(
    () => (config.elements || []).find((el) => el.id === selectedId) || null,
    [config.elements, selectedId]
  );

  // Commit helper with Undo history
  const commitConfigChange = useCallback(
    (updater: (prev: StudentCardTemplateConfig) => StudentCardTemplateConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        setUndoStack((stack) => [...stack.slice(-39), JSON.parse(JSON.stringify(prev))]);
        setRedoStack([]);
        setHasUnsavedChanges(true);
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setConfig((curr) => {
        setRedoStack((r) => [...r.slice(-39), JSON.parse(JSON.stringify(curr))]);
        return previous;
      });
      setHasUnsavedChanges(true);
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setConfig((curr) => {
        setUndoStack((u) => [...u.slice(-39), JSON.parse(JSON.stringify(curr))]);
        return next;
      });
      setHasUnsavedChanges(true);
      return stack.slice(0, -1);
    });
  }, []);

  const updateSelectedElement = useCallback(
    (updates: Partial<StudentCardElement>, recordUndo = true) => {
      if (!selectedId) return;
      const apply = (prev: StudentCardTemplateConfig): StudentCardTemplateConfig => ({
        ...prev,
        elements: (prev.elements || []).map((el) =>
          el.id === selectedId ? { ...el, ...updates } : el
        ),
      });
      if (recordUndo) {
        commitConfigChange(apply);
      } else {
        setConfig((prev) => {
          setHasUnsavedChanges(true);
          return apply(prev);
        });
      }
    },
    [selectedId, commitConfigChange]
  );

  const getNextZIndex = useCallback(() => {
    const list = config.elements || [];
    if (list.length === 0) return 1;
    return Math.max(...list.map((e) => e.zIndex ?? 1)) + 1;
  }, [config.elements]);

  const computeDropCoordinates = useCallback(
    (zone: StudentCardZone, elWidth: number, elHeight: number) => {
      const sameZoneCount = (config.elements || []).filter((e) => (e.zone || 'header') === zone).length;
      const offsetStep = (sameZoneCount % 5) * 2.5;
      const baseX = Math.max(3, Math.min(97 - elWidth, 50 - elWidth / 2));
      const baseY =
        zone === 'footer'
          ? Math.min(96 - elHeight, 83 + offsetStep)
          : Math.min(96 - elHeight, 4 + offsetStep);
      return {
        x: Math.round(baseX * 10) / 10,
        y: Math.round(baseY * 10) / 10,
      };
    },
    [config.elements]
  );

  const defaultFont = useMemo(() => {
    if (deviceFonts.includes('Cairo')) return 'Cairo';
    if (deviceFonts.includes('Arial')) return 'Arial';
    return deviceFonts[0] || 'Cairo';
  }, [deviceFonts]);

  // Add Free Text
  const handleAddText = () => {
    const width = 36;
    const height = 6;
    const pos = computeDropCoordinates(insertionZone, width, height);
    const newEl: StudentCardElement = {
      id: generateElementId('txt'),
      type: 'text',
      zone: insertionZone,
      x: pos.x,
      y: pos.y,
      width,
      height,
      zIndex: getNextZIndex(),
      visible: true,
      opacity: 1,
      text: insertionZone === 'footer' ? 'توقيع مدير المدرسة' : 'نص جديد',
      fontFamily: defaultFont,
      fontSize: 10,
      fontWeight: '700',
      fontColor: '#000000',
      textAlign: 'center',
      verticalAlign: 'middle',
      direction: 'rtl',
      lineHeight: 1.35,
      letterSpacing: 0,
    };
    commitConfigChange((prev) => ({ ...prev, elements: [...(prev.elements || []), newEl] }));
    setSelectedId(newEl.id);
  };

  // Add School Logo
  const handleAddLogo = () => {
    const width = 18;
    const height = 14;
    const pos = computeDropCoordinates(insertionZone, width, height);
    const newEl: StudentCardElement = {
      id: generateElementId('logo'),
      type: 'logo',
      zone: insertionZone,
      x: pos.x,
      y: pos.y,
      width,
      height,
      zIndex: getNextZIndex(),
      visible: true,
      opacity: 1,
      preserveAspectRatio: true,
    };
    commitConfigChange((prev) => ({ ...prev, elements: [...(prev.elements || []), newEl] }));
    setSelectedId(newEl.id);
  };

  // Add Dynamic Student/School Field
  const handleAddDynamicField = (field: StudentCardDynamicField) => {
    const meta = DYNAMIC_FIELD_METADATA.find((m) => m.field === field);
    const width = meta?.defaultWidth || 34;
    const height = meta?.defaultHeight || 5.5;
    const pos = computeDropCoordinates(insertionZone, width, height);
    const newEl: StudentCardElement = {
      id: generateElementId('dyn'),
      type: 'dynamic',
      zone: insertionZone,
      dynamicField: field,
      prefixLabel: meta?.defaultPrefix ?? '',
      suffixLabel: '',
      x: pos.x,
      y: pos.y,
      width,
      height,
      zIndex: getNextZIndex(),
      visible: true,
      opacity: 1,
      fontFamily: defaultFont,
      fontSize: meta?.defaultFontSize || 9.5,
      fontWeight: '600',
      fontColor: '#000000',
      textAlign: 'right',
      verticalAlign: 'middle',
      direction: 'rtl',
      lineHeight: 1.35,
      letterSpacing: 0,
    };
    commitConfigChange((prev) => ({ ...prev, elements: [...(prev.elements || []), newEl] }));
    setSelectedId(newEl.id);
  };

  // Add Shape / Line
  const handleAddShape = (kind: 'hline' | 'vline' | 'rect') => {
    const isHLine = kind === 'hline';
    const isVLine = kind === 'vline';
    const width = isHLine ? 86 : isVLine ? 2.5 : 30;
    const height = isHLine ? 2.5 : isVLine ? 14 : 10;
    const pos = computeDropCoordinates(insertionZone, width, height);
    const newEl: StudentCardElement = {
      id: generateElementId('shp'),
      type: 'shape',
      zone: insertionZone,
      shapeKind: isHLine || isVLine ? 'line' : 'rect',
      lineOrientation: isVLine ? 'vertical' : 'horizontal',
      x: pos.x,
      y: pos.y,
      width,
      height,
      zIndex: getNextZIndex(),
      visible: true,
      opacity: 1,
      strokeColor: '#C5A15A',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      fillColor: 'transparent',
      borderRadius: 0,
    };
    commitConfigChange((prev) => ({ ...prev, elements: [...(prev.elements || []), newEl] }));
    setSelectedId(newEl.id);
  };

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedElement) return;
    const cloned: StudentCardElement = {
      ...JSON.parse(JSON.stringify(selectedElement)),
      id: generateElementId(selectedElement.type.slice(0, 3)),
      x: Math.min(95 - selectedElement.width, selectedElement.x + 2.5),
      y: Math.min(95 - selectedElement.height, selectedElement.y + 2.5),
      zIndex: getNextZIndex(),
    };
    commitConfigChange((prev) => ({
      ...prev,
      elements: [...(prev.elements || []), cloned],
    }));
    setSelectedId(cloned.id);
  }, [selectedElement, getNextZIndex, commitConfigChange]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitConfigChange((prev) => ({
      ...prev,
      elements: (prev.elements || []).filter((el) => el.id !== selectedId),
    }));
    setSelectedId(null);
  }, [selectedId, commitConfigChange]);

  const handleDeleteById = useCallback(
    (id: string) => {
      commitConfigChange((prev) => ({
        ...prev,
        elements: (prev.elements || []).filter((el) => el.id !== id),
      }));
      if (selectedId === id) setSelectedId(null);
    },
    [selectedId, commitConfigChange]
  );

  // Layer ordering helpers
  const handleChangeLayer = (mode: 'front' | 'forward' | 'backward' | 'back') => {
    if (!selectedElement) return;
    const sorted = (config.elements || [])
      .slice()
      .sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));
    const idx = sorted.findIndex((e) => e.id === selectedElement.id);
    if (idx === -1) return;

    const reordered = sorted.slice();
    const [item] = reordered.splice(idx, 1);
    if (mode === 'front') reordered.push(item);
    else if (mode === 'back') reordered.unshift(item);
    else if (mode === 'forward') reordered.splice(Math.min(reordered.length, idx + 1), 0, item);
    else reordered.splice(Math.max(0, idx - 1), 0, item);

    const zMap = new Map<string, number>();
    reordered.forEach((el, i) => zMap.set(el.id, i + 1));

    commitConfigChange((prev) => ({
      ...prev,
      elements: (prev.elements || []).map((el) => ({
        ...el,
        zIndex: zMap.get(el.id) ?? el.zIndex,
      })),
    }));
  };

  // Dragging & Resizing Interaction State
  const interactionRef = useRef<{
    mode: 'drag' | 'resize';
    elementId: string;
    handle?: ResizeHandleDirection;
    startClientX: number;
    startClientY: number;
    startEl: StudentCardElement;
    snapshotBeforeDrag: StudentCardTemplateConfig;
    moved: boolean;
  } | null>(null);

  const handleElementMouseDown = useCallback(
    (e: React.MouseEvent, elementId: string) => {
      const targetEl = (config.elements || []).find((el) => el.id === elementId);
      if (!targetEl) return;
      setSelectedId(elementId);
      interactionRef.current = {
        mode: 'drag',
        elementId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startEl: { ...targetEl },
        snapshotBeforeDrag: JSON.parse(JSON.stringify(config)),
        moved: false,
      };
    },
    [config]
  );

  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent, elementId: string, handle: ResizeHandleDirection) => {
      const targetEl = (config.elements || []).find((el) => el.id === elementId);
      if (!targetEl) return;
      setSelectedId(elementId);
      interactionRef.current = {
        mode: 'resize',
        elementId,
        handle,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startEl: { ...targetEl },
        snapshotBeforeDrag: JSON.parse(JSON.stringify(config)),
        moved: false,
      };
    },
    [config]
  );

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const active = interactionRef.current;
      if (!active || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dxPct = ((e.clientX - active.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - active.startClientY) / rect.height) * 100;

      if (Math.abs(dxPct) > 0.05 || Math.abs(dyPct) > 0.05) {
        active.moved = true;
      }

      if (active.mode === 'drag') {
        let nextX = active.startEl.x + dxPct;
        let nextY = active.startEl.y + dyPct;

        nextX = Math.max(0, Math.min(100 - active.startEl.width, nextX));
        nextY = Math.max(0, Math.min(100 - active.startEl.height, nextY));

        // Snap center of element horizontally to center of sheet (50%)
        const centerX = nextX + active.startEl.width / 2;
        if (Math.abs(centerX - 50) < 1.1) {
          nextX = 50 - active.startEl.width / 2;
          setShowCenterSnapX(true);
        } else {
          setShowCenterSnapX(false);
        }

        const roundedX = Math.round(nextX * 10) / 10;
        const roundedY = Math.round(nextY * 10) / 10;

        setConfig((prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) =>
            el.id === active.elementId ? { ...el, x: roundedX, y: roundedY } : el
          ),
        }));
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

        // Preserve logo aspect ratio cleanly on corner handle drag if enabled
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

        const rx = Math.round(x * 10) / 10;
        const ry = Math.round(y * 10) / 10;
        const rw = Math.round(width * 10) / 10;
        const rh = Math.round(height * 10) / 10;

        setConfig((prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) =>
            el.id === active.elementId ? { ...el, x: rx, y: ry, width: rw, height: rh } : el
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

  // Keyboard shortcuts (Undo, Redo, Duplicate, Delete, Arrow Nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (!isTyping) {
          e.preventDefault();
          handleUndo();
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
      if (isTyping || !selectedElement) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      const step = e.shiftKey ? 2 : 0.5;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateSelectedElement({
          x: Math.max(0, Math.round((selectedElement.x - step) * 10) / 10),
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        updateSelectedElement({
          x: Math.min(100 - selectedElement.width, Math.round((selectedElement.x + step) * 10) / 10),
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateSelectedElement({
          y: Math.max(0, Math.round((selectedElement.y - step) * 10) / 10),
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateSelectedElement({
          y: Math.min(100 - selectedElement.height, Math.round((selectedElement.y + step) * 10) / 10),
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedElement,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    updateSelectedElement,
  ]);

  const handleSave = async () => {
    const res = await db.saveStudentCardTemplate(config);
    if (res.success) {
      setHasUnsavedChanges(false);
      setStatusFeedback({
        type: 'success',
        text: 'تم حفظ تصميم بطاقة الدرجات بنجاح وسيتم تطبيقه على جميع الطلاب وفي الطباعة والتصدير.',
      });
      onSaved?.(config);
    } else {
      setStatusFeedback({
        type: 'error',
        text: res.error || 'تعذر حفظ تصميم البطاقة.',
      });
    }
    setTimeout(() => setStatusFeedback(null), 4000);
  };

  const handleConfirmReset = async () => {
    const prevSnapshot = JSON.parse(JSON.stringify(config));
    const cleared = await db.resetStudentCardTemplate();
    setUndoStack((s) => [...s.slice(-39), prevSnapshot]);
    setRedoStack([]);
    setConfig(cleared);
    setSelectedId(null);
    setConfirmResetOpen(false);
    setHasUnsavedChanges(false);
    setStatusFeedback({
      type: 'info',
      text: 'تم تفريغ جميع العناصر من ورقة التصميم مع الحفاظ على الإطار الذهبي.',
    });
    onSaved?.(cleared);
    setTimeout(() => setStatusFeedback(null), 3500);
  };

  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');

  return (
    <div className="no-print flex flex-col gap-4 w-full" dir="rtl">
      {/* 1. Designer Action Header */}
      <div className="bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[14px] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onExitEditor && (
            <button
              type="button"
              onClick={onExitEditor}
              className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-[#DCE3ED] dark:border-[#2D3B4D]"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للمعاينة</span>
            </button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black text-[#1E293B] dark:text-[#E2E8F0]">
                محرر تصميم بطاقة الدرجات الحر
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#C5A15A]/15 text-[#8C6B2D] dark:text-[#E5C784] border border-[#C5A15A]/40 text-[11px] font-bold">
                {dims.spec.label} — {orientation === 'landscape' ? 'أفقي' : 'عمودي'}
              </span>
              {hasUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-md bg-[#D69B42]/15 text-[#B45309] dark:text-[#FBBF24] text-[11px] font-bold">
                  تغييرات غير محفوظة
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#A8B5C7] mt-0.5">
              اسحب العناصر وأفلتها بحرية داخل الورقة، غيّر أحجامها وخطوطها، واحفظ التصميم لتطبيقه على جميع الطلاب.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Undo / Redo */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A8B5C7] hover:bg-[#EDF1F7] dark:hover:bg-[#26364B] disabled:opacity-35 cursor-pointer"
              title="تراجع (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A8B5C7] hover:bg-[#EDF1F7] dark:hover:bg-[#26364B] disabled:opacity-35 cursor-pointer"
              title="إعادة (Ctrl+Y)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A8B5C7] hover:bg-[#EDF1F7] dark:hover:bg-[#26364B] cursor-pointer"
              title="تصغير مساحة التصميم"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2 text-[11px] font-mono font-bold text-[#1E293B] dark:text-[#E2E8F0] cursor-pointer"
              title="إعادة الحجم إلى 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 10) / 10))}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A8B5C7] hover:bg-[#EDF1F7] dark:hover:bg-[#26364B] cursor-pointer"
              title="تكبير مساحة التصميم"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          {/* Guide toggle */}
          <button
            type="button"
            onClick={() => setShowMiddleGuide((v) => !v)}
            className={`px-3 py-2 rounded-[10px] text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
              showMiddleGuide
                ? 'bg-[#3156C9]/10 dark:bg-[#2785F5]/15 text-[#3156C9] dark:text-[#60A5FA] border-[#3156C9]/30'
                : 'bg-[#EDF1F7] dark:bg-[#26364B] text-[#64748B] dark:text-[#A8B5C7] border-[#DCE3ED] dark:border-[#2D3B4D]'
            }`}
            title="إظهار أو إخفاء خطوط الإرشاد لمنطقة جدول الدرجات (لا تظهر في الطباعة)"
          >
            <Grid className="w-3.5 h-3.5" />
            <span>دليل الجدول</span>
          </button>

          {/* Reset sheet */}
          {!confirmResetOpen ? (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] text-[#475569] dark:text-[#A8B5C7] text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-[#DCE3ED] dark:border-[#2D3B4D]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تصفير التصميم</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-[#E35D6A]/10 border border-[#E35D6A]/35 rounded-[10px] px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-[#BE3240] dark:text-[#FCA5A5]">
                مسح كل العناصر؟
              </span>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-2 py-1 rounded-md bg-[#E35D6A] text-white text-[11px] font-bold cursor-pointer"
              >
                نعم
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-2 py-1 rounded-md bg-white dark:bg-[#1C2939] text-[#475569] dark:text-[#A8B5C7] text-[11px] font-bold cursor-pointer border border-[#DCE3ED] dark:border-[#2D3B4D]"
              >
                إلغاء
              </button>
            </div>
          )}

          {/* Save */}
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-[10px] bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
          >
            <Save className="w-4 h-4" />
            <span>حفظ التصميم</span>
          </button>

          {/* Print Preview */}
          {onOpenPrintPreview && (
            <button
              type="button"
              onClick={onOpenPrintPreview}
              className="px-4 py-2 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
            >
              <Printer className="w-4 h-4" />
              <span>معاينة للطباعة</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Notice */}
      {statusFeedback && (
        <div
          className={`p-3 rounded-[12px] border text-xs font-bold flex items-center gap-2 ${
            statusFeedback.type === 'success'
              ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#047857] dark:text-[#10B981]'
              : statusFeedback.type === 'error'
              ? 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#BE3240] dark:text-[#E35D6A]'
              : 'bg-[#3156C9]/10 border-[#3156C9]/30 text-[#3156C9] dark:text-[#60A5FA]'
          }`}
        >
          {statusFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusFeedback.text}</span>
        </div>
      )}

      {/* 2. Insertion Toolbar (Add Text, Logo, Student Fields, Footer/Header Shapes) */}
      <div className="bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[14px] p-4 shadow-xs flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#DCE3ED] dark:border-[#2D3B4D]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-[#1E293B] dark:text-[#E2E8F0]">
              إضافة عناصر إلى الورقة:
            </span>
            <span className="text-[11px] text-[#64748B] dark:text-[#A8B5C7]">
              اختر موضع الإدراج المبدئي ثم انقر على أي عنصر لإضافته فوراً
            </span>
          </div>

          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setInsertionZone('header')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                insertionZone === 'header'
                  ? 'bg-[#3156C9] text-white'
                  : 'text-[#64748B] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
              }`}
            >
              الجزء العلوي (الرأس)
            </button>
            <button
              type="button"
              onClick={() => setInsertionZone('footer')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                insertionZone === 'footer'
                  ? 'bg-[#3156C9] text-white'
                  : 'text-[#64748B] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
              }`}
            >
              الجزء السفلي (التذييل)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Free Text & Logo */}
          <button
            type="button"
            onClick={handleAddText}
            className="px-3 py-2 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Type className="w-3.5 h-3.5" />
            <span>إضافة نص</span>
          </button>

          <button
            type="button"
            onClick={handleAddLogo}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] border border-[#DCE3ED] dark:border-[#2D3B4D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            title={
              settings.schoolLogo
                ? 'إدراج شعار المدرسة المحفوظ من الإعدادات'
                : 'ملاحظة: لم يتم رفع شعار المدرسة في الإعدادات بعد'
            }
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#60A5FA]" />
            <span>إضافة شعار المدرسة</span>
          </button>

          <span className="h-6 w-px bg-[#DCE3ED] dark:bg-[#2D3B4D] mx-1 hidden sm:inline-block" />

          {/* Dynamic Student & School Fields */}
          {DYNAMIC_FIELD_METADATA.map((item) => (
            <button
              key={item.field}
              type="button"
              onClick={() => handleAddDynamicField(item.field)}
              className="px-2.5 py-1.5 rounded-[9px] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:bg-[#202E40] dark:hover:bg-[#26364B] text-[#1E293B] dark:text-[#E2E8F0] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5]/60 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3 h-3 text-[#3156C9] dark:text-[#60A5FA]" />
              <span>{item.label}</span>
            </button>
          ))}

          <span className="h-6 w-px bg-[#DCE3ED] dark:bg-[#2D3B4D] mx-1 hidden sm:inline-block" />

          {/* Lines & Shapes */}
          <button
            type="button"
            onClick={() => handleAddShape('hline')}
            className="px-2.5 py-1.5 rounded-[9px] bg-[#C5A15A]/12 hover:bg-[#C5A15A]/20 text-[#8C6B2D] dark:text-[#E5C784] border border-[#C5A15A]/35 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>خط أفقي</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddShape('vline')}
            className="px-2.5 py-1.5 rounded-[9px] bg-[#C5A15A]/12 hover:bg-[#C5A15A]/20 text-[#8C6B2D] dark:text-[#E5C784] border border-[#C5A15A]/35 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <span className="inline-block w-0.5 h-3.5 bg-current mx-0.5" />
            <span>خط عمودي</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddShape('rect')}
            className="px-2.5 py-1.5 rounded-[9px] bg-[#C5A15A]/12 hover:bg-[#C5A15A]/20 text-[#8C6B2D] dark:text-[#E5C784] border border-[#C5A15A]/35 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            <span>مستطيل / إطار</span>
          </button>
        </div>
      </div>

      {/* 3. Main Designer Workspace: Properties Sidebar + Live Paper Sheet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Sidebar: Element Properties & Layers (5 cols on xl) */}
        <div className="xl:col-span-5 flex flex-col gap-4">
          {selectedElement ? (
            <div className="bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[14px] p-4 shadow-xs flex flex-col gap-4">
              {/* Element Header & Quick Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE3ED] dark:border-[#2D3B4D]">
                <div>
                  <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] block">
                    العنصر المحدد
                  </span>
                  <h3 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                    {getElementSummaryLabel(selectedElement)}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="p-2 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] border border-[#DCE3ED] dark:border-[#2D3B4D] cursor-pointer"
                    title="نسخ العنصر (Ctrl+D)"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="p-2 rounded-lg bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#E35D6A] border border-[#E35D6A]/30 cursor-pointer"
                    title="حذف العنصر (Delete)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Layer Z-Order & Visibility */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] ml-1">
                    الترتيب:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('front')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5] text-[#475569] dark:text-[#A8B5C7] cursor-pointer"
                    title="إحضار إلى المقدمة"
                  >
                    <ChevronsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('forward')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5] text-[#475569] dark:text-[#A8B5C7] cursor-pointer"
                    title="تقديم طبقة للأمام"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('backward')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5] text-[#475569] dark:text-[#A8B5C7] cursor-pointer"
                    title="تأخير طبقة للخلف"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('back')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5] text-[#475569] dark:text-[#A8B5C7] cursor-pointer"
                    title="إرسال إلى الخلف"
                  >
                    <ChevronsDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateSelectedElement({ visible: selectedElement.visible === false ? true : false })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
                    selectedElement.visible !== false
                      ? 'bg-[#10B981]/10 text-[#059669] dark:text-[#10B981] border-[#10B981]/30'
                      : 'bg-[#EDF1F7] dark:bg-[#26364B] text-[#64748B] border-[#DCE3ED] dark:border-[#2D3B4D]'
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

              {/* Content Section */}
              {selectedElement.type === 'text' && (
                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A8B5C7] mb-1">
                    محتوى النص (يمكن النقر المزدوج على النص في الورقة للتحرير السريع)
                  </label>
                  <textarea
                    rows={2}
                    dir={selectedElement.direction || 'rtl'}
                    value={selectedElement.text || ''}
                    onChange={(e) => updateSelectedElement({ text: e.target.value })}
                    className="w-full p-2.5 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] focus:outline-hidden focus:border-[#2785F5]"
                  />
                </div>
              )}

              {selectedElement.type === 'dynamic' && (
                <div className="flex flex-col gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D]">
                  <div>
                    <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                      الحقل المرتبط ببيانات الطالب / المدرسة
                    </label>
                    <select
                      value={selectedElement.dynamicField || 'studentName'}
                      onChange={(e) =>
                        updateSelectedElement({
                          dynamicField: e.target.value as StudentCardDynamicField,
                        })
                      }
                      className="w-full h-8 px-2 text-xs bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg text-[#1E293B] dark:text-[#E2E8F0] font-bold"
                    >
                      {DYNAMIC_FIELD_METADATA.map((m) => (
                        <option key={m.field} value={m.field}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        نص قبل القيمة (اختياري)
                      </label>
                      <input
                        type="text"
                        value={selectedElement.prefixLabel ?? ''}
                        placeholder="مثلاً: اسم الطالب: "
                        onChange={(e) => updateSelectedElement({ prefixLabel: e.target.value })}
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg text-[#1E293B] dark:text-[#E2E8F0]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        نص بعد القيمة (اختياري)
                      </label>
                      <input
                        type="text"
                        value={selectedElement.suffixLabel ?? ''}
                        onChange={(e) => updateSelectedElement({ suffixLabel: e.target.value })}
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg text-[#1E293B] dark:text-[#E2E8F0]"
                      />
                    </div>
                  </div>

                  <div className="text-[11px] text-[#475569] dark:text-[#A8B5C7] bg-white dark:bg-[#1C2939] px-2.5 py-1.5 rounded-lg border border-[#DCE3ED] dark:border-[#2D3B4D]">
                    <span className="font-bold">المعاينة الحالية: </span>
                    <span className="font-bold text-[#3156C9] dark:text-[#60A5FA]">
                      {`${selectedElement.prefixLabel ?? ''}${resolveStudentCardDynamicValue(
                        selectedElement.dynamicField,
                        { student, academicYearName, className, sectionName, settings }
                      )}${selectedElement.suffixLabel ?? ''}`}
                    </span>
                  </div>
                </div>
              )}

              {selectedElement.type === 'logo' && (
                <div className="flex flex-col gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D]">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#1E293B] dark:text-[#E2E8F0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedElement.preserveAspectRatio !== false}
                      onChange={(e) =>
                        updateSelectedElement({ preserveAspectRatio: e.target.checked })
                      }
                      className="rounded accent-[#3156C9]"
                    />
                    <span>الحفاظ على نسبة أبعاد الشعار عند تغيير الحجم من الزوايا</span>
                  </label>

                  {settings.schoolLogo ? (
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#059669] dark:text-[#10B981]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>شعار المدرسة محمّل من الإعدادات العامة وجاهز للطباعة.</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#B45309] dark:text-[#D69B42]">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>لم يتم رفع شعار للمدرسة في الإعدادات العامة بعد (لن يظهر شعار وهمي في الطباعة).</span>
                    </div>
                  )}
                </div>
              )}

              {selectedElement.type === 'shape' && (
                <div className="flex flex-col gap-3 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D]">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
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
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        نمط الخط
                      </label>
                      <select
                        value={selectedElement.strokeStyle || 'solid'}
                        onChange={(e) =>
                          updateSelectedElement({
                            strokeStyle: e.target.value as 'solid' | 'dashed' | 'dotted',
                          })
                        }
                        className="w-full h-8 px-1.5 text-xs bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg"
                      >
                        <option value="solid">متصل</option>
                        <option value="dashed">متقطع</option>
                        <option value="dotted">منقط</option>
                      </select>
                    </div>
                    {selectedElement.shapeKind === 'rect' && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                          تدوير الحواف
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={selectedElement.borderRadius ?? 0}
                          onChange={(e) =>
                            updateSelectedElement({ borderRadius: parseInt(e.target.value, 10) || 0 })
                          }
                          className="w-full h-8 px-2 text-xs bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        لون الخط / الإطار
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={selectedElement.strokeColor || '#C5A15A'}
                          onChange={(e) => updateSelectedElement({ strokeColor: e.target.value })}
                          className="w-7 h-7 rounded cursor-pointer border border-[#DCE3ED]"
                        />
                        {['#C5A15A', '#000000', '#334155', '#1E3A8A'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => updateSelectedElement({ strokeColor: c })}
                            className="w-5 h-5 rounded border border-[#DCE3ED] cursor-pointer"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>

                    {selectedElement.shapeKind === 'rect' && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                          تعبئة الخلفية
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateSelectedElement({ fillColor: 'transparent' })}
                            className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                              !selectedElement.fillColor ||
                              selectedElement.fillColor === 'transparent'
                                ? 'bg-[#3156C9] text-white border-[#3156C9]'
                                : 'bg-white dark:bg-[#1C2939] border-[#DCE3ED] dark:border-[#2D3B4D]'
                            }`}
                          >
                            شفاف
                          </button>
                          <input
                            type="color"
                            value={
                              selectedElement.fillColor && selectedElement.fillColor !== 'transparent'
                                ? selectedElement.fillColor
                                : '#FFFFFF'
                            }
                            onChange={(e) => updateSelectedElement({ fillColor: e.target.value })}
                            className="w-7 h-7 rounded cursor-pointer border border-[#DCE3ED]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Typography Controls (Text & Dynamic Elements) */}
              {(selectedElement.type === 'text' || selectedElement.type === 'dynamic') && (
                <div className="flex flex-col gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#2D3B4D]">
                  {/* Real Installed Device Font Selector */}
                  <div ref={fontPickerRef} className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7]">
                        الخط ({fontSourceLabel || 'جاري الفحص...'} — {deviceFonts.length})
                      </label>
                      <button
                        type="button"
                        onClick={() => loadFonts(true)}
                        disabled={isLoadingFonts}
                        className="text-[10px] font-bold text-[#3156C9] dark:text-[#60A5FA] hover:underline flex items-center gap-1 cursor-pointer"
                        title="إعادة فحص الخطوط المثبتة على الجهاز"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingFonts ? 'animate-spin' : ''}`} />
                        <span>تحديث الخطوط</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFontDropdownOpen((o) => !o)}
                      className="w-full h-9 px-3 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] flex items-center justify-between text-xs text-[#1E293B] dark:text-[#E2E8F0] cursor-pointer hover:border-[#2785F5]"
                    >
                      <span
                        className="truncate font-bold"
                        style={{ fontFamily: buildElementFontFamilyCss(selectedElement.fontFamily) }}
                      >
                        {selectedElement.fontFamily || defaultFont}
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
                    </button>

                    {fontDropdownOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[12px] shadow-xl p-2 flex flex-col gap-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#64748B] absolute right-2.5 top-2.5" />
                          <input
                            type="text"
                            autoFocus
                            value={fontSearchQuery}
                            onChange={(e) => setFontSearchQuery(e.target.value)}
                            placeholder="ابحث عن اسم الخط..."
                            className="w-full h-8 pr-8 pl-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg text-[#1E293B] dark:text-[#E2E8F0] focus:outline-hidden focus:border-[#2785F5]"
                          />
                        </div>

                        <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
                          {isLoadingFonts ? (
                            <div className="py-4 text-center text-xs text-[#64748B]">
                              جاري قراءة الخطوط المثبتة على جهازك...
                            </div>
                          ) : filteredFonts.length === 0 ? (
                            <div className="py-4 text-center text-xs text-[#64748B]">
                              لا توجد نتائج مطابقة
                            </div>
                          ) : (
                            filteredFonts.map((fontName) => {
                              const active =
                                (selectedElement.fontFamily || '').toLowerCase() ===
                                fontName.toLowerCase();
                              return (
                                <button
                                  key={fontName}
                                  type="button"
                                  onClick={() => {
                                    updateSelectedElement({ fontFamily: fontName });
                                    setFontDropdownOpen(false);
                                  }}
                                  className={`w-full px-2.5 py-2 rounded-lg text-right flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                                    active
                                      ? 'bg-[#3156C9] text-white'
                                      : 'hover:bg-[#EDF1F7] dark:hover:bg-[#26364B] text-[#1E293B] dark:text-[#E2E8F0]'
                                  }`}
                                >
                                  <span
                                    className="truncate text-sm"
                                    style={{ fontFamily: buildElementFontFamilyCss(fontName) }}
                                  >
                                    {fontName}
                                  </span>
                                  <span
                                    className={`text-[11px] shrink-0 ${
                                      active ? 'text-white/90' : 'text-[#64748B] dark:text-[#8493A8]'
                                    }`}
                                    style={{ fontFamily: buildElementFontFamilyCss(fontName) }}
                                  >
                                    أبجد
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Font Size, Weight, LineHeight, LetterSpacing */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        الحجم (pt)
                      </label>
                      <input
                        type="number"
                        min={6}
                        max={48}
                        step={0.5}
                        value={selectedElement.fontSize ?? 10}
                        onChange={(e) =>
                          updateSelectedElement({
                            fontSize: Math.max(6, Math.min(48, parseFloat(e.target.value) || 10)),
                          })
                        }
                        className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        الوزن
                      </label>
                      <select
                        value={String(selectedElement.fontWeight || '600')}
                        onChange={(e) =>
                          updateSelectedElement({
                            fontWeight: e.target.value as StudentCardElement['fontWeight'],
                          })
                        }
                        className="w-full h-8 px-1.5 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg"
                      >
                        <option value="300">خفيف (300)</option>
                        <option value="400">عادي (400)</option>
                        <option value="500">متوسط (500)</option>
                        <option value="600">نصف عريض (600)</option>
                        <option value="700">عريض (700)</option>
                        <option value="800">ثقيل (800)</option>
                        <option value="900">أسود (900)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        تباعد الأسطر
                      </label>
                      <input
                        type="number"
                        min={0.9}
                        max={2.6}
                        step={0.05}
                        value={selectedElement.lineHeight ?? 1.4}
                        onChange={(e) =>
                          updateSelectedElement({
                            lineHeight: Math.max(0.9, Math.min(2.6, parseFloat(e.target.value) || 1.4)),
                          })
                        }
                        className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
                        تباعد الحروف
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={selectedElement.letterSpacing ?? 0}
                        onChange={(e) =>
                          updateSelectedElement({
                            letterSpacing: Math.max(0, Math.min(10, parseFloat(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                        title="القيمة 0 تحافظ على تشابك الحروف العربية"
                      />
                    </div>
                  </div>

                  {/* Alignment, Direction & Color */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'right' })}
                        className={`p-1.5 rounded cursor-pointer ${
                          (selectedElement.textAlign || 'right') === 'right'
                            ? 'bg-[#3156C9] text-white'
                            : 'text-[#64748B] dark:text-[#A8B5C7]'
                        }`}
                        title="محاذاة لليمين"
                      >
                        <AlignRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'center' })}
                        className={`p-1.5 rounded cursor-pointer ${
                          selectedElement.textAlign === 'center'
                            ? 'bg-[#3156C9] text-white'
                            : 'text-[#64748B] dark:text-[#A8B5C7]'
                        }`}
                        title="توسيط النص"
                      >
                        <AlignCenter className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'left' })}
                        className={`p-1.5 rounded cursor-pointer ${
                          selectedElement.textAlign === 'left'
                            ? 'bg-[#3156C9] text-white'
                            : 'text-[#64748B] dark:text-[#A8B5C7]'
                        }`}
                        title="محاذاة لليسار"
                      >
                        <AlignLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ direction: 'rtl' })}
                        className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          (selectedElement.direction || 'rtl') === 'rtl'
                            ? 'bg-[#3156C9] text-white'
                            : 'text-[#64748B] dark:text-[#A8B5C7]'
                        }`}
                      >
                        RTL
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ direction: 'ltr' })}
                        className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          selectedElement.direction === 'ltr'
                            ? 'bg-[#3156C9] text-white'
                            : 'text-[#64748B] dark:text-[#A8B5C7]'
                        }`}
                      >
                        LTR
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={selectedElement.fontColor || '#000000'}
                        onChange={(e) => updateSelectedElement({ fontColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-[#DCE3ED]"
                        title="اختيار لون مخصص"
                      />
                      <div className="flex items-center gap-1">
                        {COLOR_SWATCHES.slice(0, 6).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => updateSelectedElement({ fontColor: c })}
                            className={`w-5 h-5 rounded border cursor-pointer ${
                              selectedElement.fontColor === c
                                ? 'ring-2 ring-[#2785F5] border-white'
                                : 'border-[#DCE3ED] dark:border-[#2D3B4D]'
                            }`}
                            style={{ backgroundColor: c }}
                            title={c}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Position & Dimensions (%) */}
              <div className="flex flex-col gap-2.5 pt-2 border-t border-[#DCE3ED] dark:border-[#2D3B4D]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7]">
                    الموقع والأبعاد (% من مساحة الورقة)
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedElement({ x: Math.max(2, 98 - selectedElement.width) })
                      }
                      className="text-[#3156C9] dark:text-[#60A5FA] hover:underline font-bold cursor-pointer"
                    >
                      يمين الورقة
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedElement({
                          x: Math.round((50 - selectedElement.width / 2) * 10) / 10,
                        })
                      }
                      className="text-[#3156C9] dark:text-[#60A5FA] hover:underline font-bold cursor-pointer"
                    >
                      توسيط أفقي
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => updateSelectedElement({ x: 2 })}
                      className="text-[#3156C9] dark:text-[#60A5FA] hover:underline font-bold cursor-pointer"
                    >
                      يسار الورقة
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#8493A8] mb-0.5">
                      X %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={98}
                      step={0.5}
                      value={selectedElement.x}
                      onChange={(e) =>
                        updateSelectedElement({
                          x: Math.max(0, Math.min(98, parseFloat(e.target.value) || 0)),
                        })
                      }
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#8493A8] mb-0.5">
                      Y %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={98}
                      step={0.5}
                      value={selectedElement.y}
                      onChange={(e) =>
                        updateSelectedElement({
                          y: Math.max(0, Math.min(98, parseFloat(e.target.value) || 0)),
                        })
                      }
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#8493A8] mb-0.5">
                      العرض %
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={100}
                      step={0.5}
                      value={selectedElement.width}
                      onChange={(e) =>
                        updateSelectedElement({
                          width: Math.max(2, Math.min(100, parseFloat(e.target.value) || 10)),
                        })
                      }
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#8493A8] mb-0.5">
                      الارتفاع %
                    </label>
                    <input
                      type="number"
                      min={1.5}
                      max={100}
                      step={0.5}
                      value={selectedElement.height}
                      onChange={(e) =>
                        updateSelectedElement({
                          height: Math.max(1.5, Math.min(100, parseFloat(e.target.value) || 5)),
                        })
                      }
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[14px] p-5 shadow-xs text-center flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-[#EDF1F7] dark:bg-[#26364B] flex items-center justify-center text-[#64748B] dark:text-[#A8B5C7]">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                لم يتم تحديد أي عنصر بعد
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A8B5C7] max-w-xs leading-relaxed">
                استخدم شريط الإضافة أعلاه لإضافة النصوص، شعار المدرسة، حقول بيانات الطالب، أو الخطوط والأشكال، ثم انقر على أي عنصر في الورقة لتعديل خصائصه.
              </p>
            </div>
          )}

          {/* Elements Layer List */}
          <div className="bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[14px] p-4 shadow-xs flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-[#1E293B] dark:text-[#E2E8F0] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#60A5FA]" />
                <span>عناصر البطاقة ({(config.elements || []).length})</span>
              </h4>
              <span className="text-[10px] text-[#64748B] dark:text-[#8493A8]">
                انقر للاختيار والتعديل
              </span>
            </div>

            {(config.elements || []).length === 0 ? (
              <div className="py-4 text-center text-xs text-[#64748B] dark:text-[#8493A8] bg-[#F8FAFC] dark:bg-[#202E40] rounded-lg border border-dashed border-[#DCE3ED] dark:border-[#2D3B4D]">
                الورقة فارغة حالياً — أضف أول عنصر من الشريط العلوي.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto flex flex-col gap-1">
                {(config.elements || [])
                  .slice()
                  .sort((a, b) => (b.zIndex ?? 1) - (a.zIndex ?? 1))
                  .map((el) => {
                    const active = el.id === selectedId;
                    return (
                      <div
                        key={el.id}
                        onClick={() => setSelectedId(el.id)}
                        className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#3156C9]/10 dark:bg-[#2785F5]/15 border-[#3156C9] text-[#1E293B] dark:text-[#E2E8F0]'
                            : 'bg-[#F8FAFC] dark:bg-[#202E40] border-[#DCE3ED] dark:border-[#2D3B4D] text-[#475569] dark:text-[#A8B5C7] hover:border-[#2785F5]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D]">
                            #{el.zIndex}
                          </span>
                          <span className="text-xs font-bold truncate">
                            {getElementSummaryLabel(el)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitConfigChange((prev) => ({
                                ...prev,
                                elements: (prev.elements || []).map((item) =>
                                  item.id === el.id
                                    ? { ...item, visible: item.visible === false ? true : false }
                                    : item
                                ),
                              }));
                            }}
                            className="p-1 rounded hover:bg-white/60 dark:hover:bg-[#1C2939]"
                            title={el.visible === false ? 'إظهار' : 'إخفاء'}
                          >
                            {el.visible === false ? (
                              <EyeOff className="w-3.5 h-3.5 opacity-50" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteById(el.id);
                            }}
                            className="p-1 rounded text-[#C83D4B] dark:text-[#E35D6A] hover:bg-[#E35D6A]/15"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {/* Interactive Paper Sheet Canvas (7 cols on xl) */}
        <div className="xl:col-span-7 bg-[#E2E8F0] dark:bg-[#111C2A] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[16px] p-4 sm:p-6 overflow-auto flex flex-col items-center">
          <div
            style={{
              minHeight: `calc(${dims.heightMm}mm * ${zoom} + 16px)`,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-start',
              width: '100%',
            }}
          >
            <div
              style={{
                width: `${dims.widthMm}mm`,
                height: `${dims.heightMm}mm`,
                padding: `${dims.previewPaddingMm}mm`,
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
                transition: 'transform 0.15s ease-out',
                flexShrink: 0,
              }}
              className="bg-white text-slate-950 rounded-xs shadow-[0_18px_45px_rgba(15,23,42,0.18)] border border-slate-300 flex flex-col"
              dir="rtl"
            >
              <StudentCardCanvas
                config={config}
                student={student}
                academicYearName={academicYearName}
                className={className}
                sectionName={sectionName}
                settings={settings}
                paperSize={paperSize}
                orientation={orientation}
                isEditor={true}
                selectedElementId={selectedId}
                showMiddleGuide={showMiddleGuide}
                showCenterSnapX={showCenterSnapX}
                canvasRef={canvasRef}
                onCanvasBackgroundClick={() => setSelectedId(null)}
                onElementMouseDown={handleElementMouseDown}
                onResizeMouseDown={handleResizeMouseDown}
                onInlineTextChange={(elId, newText) => {
                  setConfig((prev) => ({
                    ...prev,
                    elements: (prev.elements || []).map((el) =>
                      el.id === elId ? { ...el, text: newText } : el
                    ),
                  }));
                  setHasUnsavedChanges(true);
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
