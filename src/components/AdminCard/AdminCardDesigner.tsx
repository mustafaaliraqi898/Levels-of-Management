import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  AppSettings,
  ExportedAdminCardTemplateFile,
  GradeRecord,
  PaperSize,
  Student,
  StudentCardDesignMarginsMm,
  StudentCardDynamicField,
  StudentCardElement,
  StudentCardFillMode,
  StudentCardGradientConfig,
  StudentCardGradientStop,
  StudentCardTableColumnKey,
  StudentCardTableConfig,
  StudentCardTemplateConfig,
  StudentCardZone,
  StudentComprehensiveEvaluation,
  Subject,
  StudentCardColumnDataSource,
  StudentCardDynamicColumn,
  StudentCardDynamicRow,
} from '../../types';
import { db, DEFAULT_ADMIN_CARD_COLUMNS, DEFAULT_ADMIN_CARD_TEMPLATE } from '../../services/storage';
import { getPaperDimensionsMm } from '../../services/printService';
import {
  buildElementFontFamilyCss,
  getAvailableDeviceFonts,
} from '../../services/fontService';
import {
  DEFAULT_FOOTER_HEIGHT_PERCENT,
  DEFAULT_HEADER_HEIGHT_PERCENT,
  DEFAULT_RECT_GRADIENT,
  DEFAULT_TABLE_HEADER_BG_COLOR,
  DEFAULT_TABLE_HEADER_HEIGHT_MM,
  DEFAULT_TABLE_HEADER_TEXT_COLOR,
  DYNAMIC_FIELD_METADATA,
  MIN_FOOTER_HEIGHT_PERCENT,
  MIN_HEADER_HEIGHT_PERCENT,
  MIN_MIDDLE_HEIGHT_PERCENT,
  ResizeHandleDirection,
  STUDENT_CARD_TABLE_COLUMNS,
  StudentCardCanvas,
  buildGradientCss,
  detectCardDesignOverflow,
  getDefaultColumnWidthsForPaper,
  resolveCardZoneHeights,
  resolveStudentCardDesignMargins,
  resolveStudentCardDynamicValue,
  resolveStudentCardTableMetrics,
  resolveStudentCardTableRows,
  resolveTextWithDynamicTokens,
  sanitizeStudentCardRows,
} from '../Reports/StudentCardCanvas';
import { usePaperAutoFit } from '../../hooks/usePaperAutoFit';
import { computeScaledPaperBox } from '../../utils/paperScale';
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
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionDropdown, MotionModal } from '../../motion/primitives';

interface AdminCardDesignerProps {
  initialConfig: StudentCardTemplateConfig;
  student?: Student | null;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  settings: AppSettings;
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
  onPaperSizeChange?: (size: PaperSize) => void;
  onOrientationChange?: (orientation: 'portrait' | 'landscape') => void;
  onSaved?: (config: StudentCardTemplateConfig) => void;
  onLiveConfigChange?: (config: StudentCardTemplateConfig) => void;
  onOpenPrintPreview?: () => void;
  onOpenBatchExport?: () => void;
  onExitEditor?: () => void;
  subjects?: Subject[];
  grades?: Record<string, GradeRecord>;
  evaluation?: StudentComprehensiveEvaluation | null;
  gradesLoaded?: boolean;
  onFetchGrades?: () => void;
  onClearFetchedGrades?: () => void;
  finalStatusSummary?: {
    isGeneralExempt?: boolean;
    finalStatusText?: string;
    finalStatusBadgeClass?: string;
  } | null;
  adminStudentSequence?: number | string | null;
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
    id: 'green-light',
    label: 'أخضر فاتح',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#F0FDF4', position: 0 },
        { color: '#DCFCE7', position: 55 },
        { color: '#BBF7D0', position: 100 },
      ],
    },
  },
  {
    id: 'gray',
    label: 'رمادي',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#475569', position: 0 },
        { color: '#94A3B8', position: 55 },
        { color: '#E2E8F0', position: 100 },
      ],
    },
  },
  {
    id: 'black-gray',
    label: 'أسود مع رمادي',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#0F172A', position: 0 },
        { color: '#334155', position: 55 },
        { color: '#64748B', position: 100 },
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
    id: 'crimson',
    label: 'عنابي رسمي',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { color: '#7F1D1D', position: 0 },
        { color: '#B91C1C', position: 55 },
        { color: '#EF4444', position: 100 },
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

function generateElementId(prefix: string): string {
  return `sc-${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

function adjustElementsForZoneHeights(
  elements: StudentCardElement[],
  oldHeader: number,
  oldFooter: number,
  newHeader: number,
  newFooter: number
): StudentCardElement[] {
  const oldFooterTop = 100 - oldFooter;
  const newFooterTop = 100 - newFooter;

  return elements.map((el) => {
    const inferredZone: StudentCardZone =
      el.zone || (el.y >= oldFooterTop - 0.5 ? 'footer' : 'header');

    // Keep frame elements and full-sheet decorative shapes intact without squishing
    const isFullSheetSpan =
      el.type === 'shape' &&
      (el.shapeKind === 'frame' || el.height > Math.max(oldHeader, oldFooter) + 15);
    if (isFullSheetSpan) {
      return el;
    }

    if (inferredZone === 'header') {
      if (el.y + el.height <= newHeader) {
        return el;
      }
      if (el.height <= newHeader) {
        const nextY = Math.max(0, Math.round((newHeader - el.height) * 10) / 10);
        return { ...el, zone: 'header', y: nextY };
      }
      return {
        ...el,
        zone: 'header',
        y: 0,
        height: Math.max(1.5, Math.round(newHeader * 10) / 10),
      };
    }

    // Footer zone
    let nextY = el.y;
    let nextHeight = el.height;
    if (nextHeight > newFooter) {
      nextHeight = Math.max(1.5, Math.round(newFooter * 10) / 10);
      nextY = Math.round(newFooterTop * 10) / 10;
    } else {
      if (nextY < newFooterTop) {
        nextY = Math.round(newFooterTop * 10) / 10;
      }
      if (nextY + nextHeight > 100) {
        nextY = Math.max(
          Math.round(newFooterTop * 10) / 10,
          Math.round((100 - nextHeight) * 10) / 10
        );
      }
    }

    if (nextY === el.y && nextHeight === el.height && el.zone === 'footer') {
      return el;
    }
    return { ...el, zone: 'footer', y: nextY, height: nextHeight };
  });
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
    if (el.shapeKind === 'frame') {
      return 'إطار حر';
    }
    return 'مستطيل / شكل';
  }
  return 'عنصر';
}

const VALID_CARD_ELEMENT_TYPES = new Set(['text', 'dynamic', 'logo', 'shape']);

async function resolveExportLogoDataUrl(src?: string): Promise<string | undefined> {
  if (!src || typeof src !== 'string') return undefined;
  const trimmed = src.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:image/')) return trimmed;
  try {
    const response = await fetch(trimmed);
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

function collectTemplateFonts(cfg: StudentCardTemplateConfig): string[] {
  const seen = new Set<string>();
  const fonts: string[] = [];
  for (const el of cfg.elements || []) {
    if ((el.type === 'text' || el.type === 'dynamic') && el.fontFamily) {
      const name = el.fontFamily.trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        fonts.push(name);
      }
    }
  }
  const tableFont = cfg.tableConfig?.tableFontFamily?.trim();
  if (tableFont && !seen.has(tableFont.toLowerCase())) {
    seen.add(tableFont.toLowerCase());
    fonts.push(tableFont);
  }
  return fonts;
}

function pickArabicFallbackFont(installedFonts: string[]): string {
  const preferred = ['Cairo', 'Tajawal', 'Amiri', 'Noto Sans Arabic', 'Arial', 'Tahoma', 'Segoe UI'];
  const lowerMap = new Map(installedFonts.map((f) => [f.toLowerCase(), f]));
  for (const candidate of preferred) {
    const match = lowerMap.get(candidate.toLowerCase());
    if (match) return match;
  }
  return installedFonts[0] || 'Cairo';
}

function parseAndValidateTemplateFile(
  rawText: string
): { ok: true; file: ExportedAdminCardTemplateFile } | { ok: false; error: string } {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'ملف القالب غير صالح أو تالف (تعذر قراءة صيغة JSON).',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'بنية الملف غير صالحة ولا تمثل قالب بطاقة درجات.',
    };
  }

  if (parsed.appType !== 'school-grades-manager-admin-card-template') {
    return {
      ok: false,
      error: 'هذا الملف ليس ملف تصميم بطاقة درجات الإدارة مُصدّراً من هذا القسم.',
    };
  }

  if (typeof parsed.formatVersion !== 'number' || parsed.formatVersion > 1) {
    return {
      ok: false,
      error: 'إصدار ملف التصميم غير مدعوم في هذه النسخة من البرنامج.',
    };
  }

  const tc = parsed.templateConfig;
  if (!tc || typeof tc !== 'object' || !Array.isArray(tc.elements)) {
    return {
      ok: false,
      error: 'ملف القالب غير مكتمل: قائمة عناصر التصميم مفقودة أو غير صالحة.',
    };
  }

  const sanitizedElements: StudentCardElement[] = [];
  for (let i = 0; i < tc.elements.length; i++) {
    const el = tc.elements[i];
    if (
      !el ||
      typeof el !== 'object' ||
      typeof el.id !== 'string' ||
      !VALID_CARD_ELEMENT_TYPES.has(el.type) ||
      typeof el.x !== 'number' ||
      !Number.isFinite(el.x) ||
      typeof el.y !== 'number' ||
      !Number.isFinite(el.y) ||
      typeof el.width !== 'number' ||
      !Number.isFinite(el.width) ||
      typeof el.height !== 'number' ||
      !Number.isFinite(el.height)
    ) {
      return {
        ok: false,
        error: `العنصر رقم ${i + 1} داخل ملف التصميم تالف أو يحتوي على قيم غير صالحة.`,
      };
    }
    const cleanEl: StudentCardElement = {
      ...JSON.parse(JSON.stringify(el)),
      zIndex: typeof el.zIndex === 'number' && Number.isFinite(el.zIndex) ? el.zIndex : i + 1,
    };
    sanitizedElements.push(cleanEl);
  }

  const resolvedZones = resolveCardZoneHeights({
    headerHeightPercent: tc.headerHeightPercent,
    footerHeightPercent: tc.footerHeightPercent,
  });

  const rawTable = tc.tableConfig && typeof tc.tableConfig === 'object' ? tc.tableConfig : {};
  const cleanColWidths: Partial<Record<StudentCardTableColumnKey, number>> = {};
  if (rawTable.columnWidthsMm && typeof rawTable.columnWidthsMm === 'object') {
    for (const col of STUDENT_CARD_TABLE_COLUMNS) {
      const val = rawTable.columnWidthsMm[col.key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        cleanColWidths[col.key] = Math.max(col.minMm, Math.min(col.maxMm, Math.round(val * 10) / 10));
      }
    }
  }

  const cleanCustomRows: Record<string, number> = {};
  if (rawTable.customRowHeightsMm && typeof rawTable.customRowHeightsMm === 'object') {
    for (const [k, v] of Object.entries(rawTable.customRowHeightsMm)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        cleanCustomRows[k] = Math.max(3.5, Math.min(35, Math.round(v * 10) / 10));
      }
    }
  }

  const rawMargins =
    tc.designMarginsMm && typeof tc.designMarginsMm === 'object' ? tc.designMarginsMm : {};
  const clampImportedMargin = (val: unknown) =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
      : 0;

    const cleanImportedCols: StudentCardDynamicColumn[] | undefined = Array.isArray(rawTable.columns)
      ? rawTable.columns
          .filter((c: unknown): c is StudentCardDynamicColumn => Boolean(c && typeof c === 'object'))
          .map((c: StudentCardDynamicColumn, idx: number) => ({
            ...c,
            id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `col-${idx + 1}`,
            label: typeof c.label === 'string' ? c.label : '',
            widthMm:
              typeof c.widthMm === 'number' && Number.isFinite(c.widthMm)
                ? Math.max(5, Math.min(70, Math.round(c.widthMm * 10) / 10))
                : 14,
          }))
      : undefined;
    const cleanImportedRows = sanitizeStudentCardRows(rawTable.rows);
    const cleanRowsScopeClassId =
      typeof rawTable.rowsScopeClassId === 'string' && rawTable.rowsScopeClassId.trim()
        ? rawTable.rowsScopeClassId.trim()
        : undefined;

    const sanitizedConfig: StudentCardTemplateConfig = {
    elements: sanitizedElements,
    designMarginsMm: {
      top: clampImportedMargin(rawMargins.top),
      right: clampImportedMargin(rawMargins.right),
      bottom: clampImportedMargin(rawMargins.bottom),
      left: clampImportedMargin(rawMargins.left),
    },
    headerHeightPercent: resolvedZones.headerHeightPercent,
    footerHeightPercent: resolvedZones.footerHeightPercent,
    tableHeaderBgColor:
      typeof tc.tableHeaderBgColor === 'string' && tc.tableHeaderBgColor.trim()
        ? tc.tableHeaderBgColor.trim()
        : DEFAULT_TABLE_HEADER_BG_COLOR,
    tableHeaderTextColor:
      typeof tc.tableHeaderTextColor === 'string' && tc.tableHeaderTextColor.trim()
        ? tc.tableHeaderTextColor.trim()
        : DEFAULT_TABLE_HEADER_TEXT_COLOR,
    tableConfig: {
      ...(cleanImportedCols && cleanImportedCols.length > 0 ? { columns: cleanImportedCols } : {}),
      ...(cleanImportedRows !== undefined ? { rows: cleanImportedRows } : {}),
      ...(cleanRowsScopeClassId ? { rowsScopeClassId: cleanRowsScopeClassId } : {}),
      columnWidthsMm: cleanColWidths,
      tableWidthPercent:
        typeof rawTable.tableWidthPercent === 'number' && Number.isFinite(rawTable.tableWidthPercent)
          ? Math.max(40, Math.min(100, Math.round(rawTable.tableWidthPercent * 10) / 10))
          : 100,
      tableHorizontalAlign:
        rawTable.tableHorizontalAlign === 'right' || rawTable.tableHorizontalAlign === 'left'
          ? rawTable.tableHorizontalAlign
          : 'center',
      // Preserve the independent alignment of subject names when importing a template.
      subjectTextAlign:
        rawTable.subjectTextAlign === 'right' ||
        rawTable.subjectTextAlign === 'center' ||
        rawTable.subjectTextAlign === 'left'
          ? rawTable.subjectTextAlign
          : 'right',
      headerRowHeightMm:
        typeof rawTable.headerRowHeightMm === 'number' && Number.isFinite(rawTable.headerRowHeightMm)
          ? Math.max(8, Math.min(55, Math.round(rawTable.headerRowHeightMm * 10) / 10))
          : DEFAULT_TABLE_HEADER_HEIGHT_MM,
      headerTextWrap: typeof rawTable.headerTextWrap === 'boolean' ? rawTable.headerTextWrap : true,
      verticalHeaderDirection:
        rawTable.verticalHeaderDirection === 'opposite' ? 'opposite' : 'normal',
      tableFontFamily:
        typeof rawTable.tableFontFamily === 'string' && rawTable.tableFontFamily.trim()
          ? rawTable.tableFontFamily.trim()
          : null,
      tableBaseFontSizePt:
        typeof rawTable.tableBaseFontSizePt === 'number' &&
        Number.isFinite(rawTable.tableBaseFontSizePt)
          ? Math.max(5.5, Math.min(14, Math.round(rawTable.tableBaseFontSizePt * 10) / 10))
          : null,
      headerFontSizePt:
        typeof rawTable.headerFontSizePt === 'number' && Number.isFinite(rawTable.headerFontSizePt)
          ? Math.max(5.5, Math.min(14, Math.round(rawTable.headerFontSizePt * 10) / 10))
          : null,
      subjectFontSizePt:
        typeof rawTable.subjectFontSizePt === 'number' && Number.isFinite(rawTable.subjectFontSizePt)
          ? Math.max(5.5, Math.min(16, Math.round(rawTable.subjectFontSizePt * 10) / 10))
          : null,
      gradeFontSizePt:
        typeof rawTable.gradeFontSizePt === 'number' && Number.isFinite(rawTable.gradeFontSizePt)
          ? Math.max(5.5, Math.min(16, Math.round(rawTable.gradeFontSizePt * 10) / 10))
          : null,
      notesFontSizePt:
        typeof rawTable.notesFontSizePt === 'number' && Number.isFinite(rawTable.notesFontSizePt)
          ? Math.max(5.5, Math.min(16, Math.round(rawTable.notesFontSizePt * 10) / 10))
          : null,
      bodyRowHeightMode: rawTable.bodyRowHeightMode === 'uniform' ? 'uniform' : 'auto',
      uniformRowHeightMm:
        typeof rawTable.uniformRowHeightMm === 'number' && Number.isFinite(rawTable.uniformRowHeightMm)
          ? Math.max(3.5, Math.min(30, Math.round(rawTable.uniformRowHeightMm * 10) / 10))
          : null,
      customRowHeightsMm: cleanCustomRows,
    },
    version: 1,
    lastUpdated: new Date().toISOString(),
  };

  const embeddedSchoolLogo =
    typeof parsed.embeddedSchoolLogo === 'string' && parsed.embeddedSchoolLogo.startsWith('data:image/')
      ? parsed.embeddedSchoolLogo
      : undefined;

  const requiredFonts = Array.isArray(parsed.requiredFonts)
    ? parsed.requiredFonts.filter((f: unknown): f is string => typeof f === 'string' && f.trim().length > 0)
    : collectTemplateFonts(sanitizedConfig);

  return {
    ok: true,
    file: {
      appType: 'school-grades-manager-admin-card-template',
      formatVersion: 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      paperHint:
        parsed.paperHint && typeof parsed.paperHint === 'object' ? parsed.paperHint : undefined,
      requiredFonts,
      embeddedSchoolLogo,
      templateConfig: sanitizedConfig,
    },
  };
}

export const AdminCardDesigner: React.FC<AdminCardDesignerProps> = ({
  initialConfig,
  student,
  academicYearName,
  className,
  sectionName,
  settings,
  paperSize,
  orientation,
  onPaperSizeChange,
  onOrientationChange,
  onSaved,
  onLiveConfigChange,
  onOpenPrintPreview,
  onOpenBatchExport,
  onExitEditor,
  subjects,
  grades,
  evaluation,
  gradesLoaded,
  onFetchGrades,
  onClearFetchedGrades,
  finalStatusSummary,
  adminStudentSequence,
}) => {
  const [config, setConfig] = useState<StudentCardTemplateConfig>(() => {
    const base = JSON.parse(
      JSON.stringify(
        initialConfig || {
          elements: [],
          headerHeightPercent: DEFAULT_HEADER_HEIGHT_PERCENT,
          footerHeightPercent: DEFAULT_FOOTER_HEIGHT_PERCENT,
          version: 1,
        }
      )
    );
    const resolved = resolveCardZoneHeights(base);
    const resolvedMargins = resolveStudentCardDesignMargins(base);
    return {
      ...base,
      designMarginsMm: resolvedMargins,
      headerHeightPercent: resolved.headerHeightPercent,
      footerHeightPercent: resolved.footerHeightPercent,
    };
  });
  const [equalFrameMarginMm, setEqualFrameMarginMm] = useState<string>('4');
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialConfig?.elements?.[0]?.id || null
  );
  const [insertionZone, setInsertionZone] = useState<StudentCardZone>('header');
  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');
  const {
    viewportRef: paperViewportRef,
    fitMode,
    activeScale,
    zoomPercent,
    zoomIn,
    zoomOut,
    fitToScreen,
  } = usePaperAutoFit({
    paperWidthMm: dims.widthMm,
    paperHeightMm: dims.heightMm,
    extraPaddingX: 20,
    extraPaddingY: 20,
    minScale: 0.25,
    maxScale: 2,
    allowUpscale: false,
  });
  const scaledPaperBox = useMemo(
    () => computeScaledPaperBox(dims.widthMm, dims.heightMm, activeScale),
    [dims.widthMm, dims.heightMm, activeScale]
  );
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

  // Export / Import state
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [pendingImport, setPendingImport] = useState<{
    file: ExportedAdminCardTemplateFile;
    fileName: string;
    missingFonts: string[];
    fallbackFont: string;
    embeddedLogo?: string;
    applyEmbeddedLogoToSettings: boolean;
  } | null>(null);

  // Real installed device fonts
  const [deviceFonts, setDeviceFonts] = useState<string[]>([]);
  const [isLoadingFonts, setIsLoadingFonts] = useState<boolean>(true);
  const [fontSourceLabel, setFontSourceLabel] = useState<string>('');
  const [fontDropdownOpen, setFontDropdownOpen] = useState<boolean>(false);
  const [fontSearchQuery, setFontSearchQuery] = useState<string>('');
  const fontPickerRef = useRef<HTMLDivElement>(null);
  const textEditorRef = useRef<HTMLTextAreaElement>(null);

  // Table typography & explicit grade fetch fallback
  const [tableTypographySectionOpen, setTableTypographySectionOpen] = useState<boolean>(true);
  const [tableFontDropdownOpen, setTableFontDropdownOpen] = useState<boolean>(false);
  const [tableFontSearchQuery, setTableFontSearchQuery] = useState<string>('');
  const tableFontPickerRef = useRef<HTMLDivElement>(null);
  const [standaloneGradesLoaded, setStandaloneGradesLoaded] = useState<boolean>(false);
  const effectiveGradesLoaded =
    gradesLoaded !== undefined ? gradesLoaded : standaloneGradesLoaded;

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

  // Close font picker popovers on outside click
  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      if (fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) {
        setFontDropdownOpen(false);
      }
      if (tableFontPickerRef.current && !tableFontPickerRef.current.contains(e.target as Node)) {
        setTableFontDropdownOpen(false);
      }
    };
    if (fontDropdownOpen || tableFontDropdownOpen) {
      document.addEventListener('mousedown', handleDocClick);
    }
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [fontDropdownOpen, tableFontDropdownOpen]);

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

  const selectedElement = useMemo(
    () => (config.elements || []).find((el) => el.id === selectedId) || null,
    [config.elements, selectedId]
  );

  const zoneHeights = useMemo(() => resolveCardZoneHeights(config), [config]);
  const [headerHeightDraft, setHeaderHeightDraft] = useState<string>(() =>
    String(zoneHeights.headerHeightPercent)
  );
  const [footerHeightDraft, setFooterHeightDraft] = useState<string>(() =>
    String(zoneHeights.footerHeightPercent)
  );

  useEffect(() => {
    setHeaderHeightDraft(String(zoneHeights.headerHeightPercent));
  }, [zoneHeights.headerHeightPercent]);

  useEffect(() => {
    setFooterHeightDraft(String(zoneHeights.footerHeightPercent));
  }, [zoneHeights.footerHeightPercent]);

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

  // Table dimensions panel state & metrics
  const [tablePanelOpen, setTablePanelOpen] = useState<boolean>(false);
  const [tableColsSectionOpen, setTableColsSectionOpen] = useState<boolean>(true);
  const [tableManageRowsSectionOpen, setTableManageRowsSectionOpen] = useState<boolean>(false);
  const [tableHeaderSectionOpen, setTableHeaderSectionOpen] = useState<boolean>(true);
  const [tableRowsSectionOpen, setTableRowsSectionOpen] = useState<boolean>(true);
  const [tableAdvancedRowsOpen, setTableAdvancedRowsOpen] = useState<boolean>(false);

  const effectiveDesignerSubjects = useMemo(() => {
    const raw =
      subjects !== undefined
        ? subjects
        : student?.classId
        ? (db.getState()?.subjects || []).filter((s) => s.classId === student.classId)
        : [];
    return raw.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [subjects, student?.classId]);

  const effectiveDesignerClassId =
    student?.classId || effectiveDesignerSubjects[0]?.classId || '';

  const effectiveDesignerRows = useMemo(
    () =>
      resolveStudentCardTableRows(
        config,
        effectiveDesignerSubjects,
        effectiveDesignerClassId
      ),
    [config, effectiveDesignerSubjects, effectiveDesignerClassId]
  );

  const [selectedCustomRowSubjectId, setSelectedCustomRowSubjectId] = useState<string>('');
  useEffect(() => {
    if (
      effectiveDesignerRows.length > 0 &&
      !effectiveDesignerRows.some((r) => r.id === selectedCustomRowSubjectId)
    ) {
      setSelectedCustomRowSubjectId(effectiveDesignerRows[0].id);
    } else if (effectiveDesignerRows.length === 0 && selectedCustomRowSubjectId !== '') {
      setSelectedCustomRowSubjectId('');
    }
  }, [effectiveDesignerRows, selectedCustomRowSubjectId]);

  const tableMetrics = useMemo(
    () =>
      resolveStudentCardTableMetrics(
        config,
        paperSize,
        orientation,
        effectiveDesignerRows
      ),
    [config, paperSize, orientation, effectiveDesignerRows]
  );

  const tableSliderSnapshotRef = useRef<StudentCardTemplateConfig | null>(null);
  const beginTableSliderDrag = useCallback(() => {
    if (!tableSliderSnapshotRef.current) {
      tableSliderSnapshotRef.current = JSON.parse(JSON.stringify(config));
    }
  }, [config]);
  const endTableSliderDrag = useCallback(() => {
    const snap = tableSliderSnapshotRef.current;
    tableSliderSnapshotRef.current = null;
    if (!snap) return;
    if (JSON.stringify(snap) !== JSON.stringify(config)) {
      setUndoStack((stack) => [...stack.slice(-39), snap]);
      setRedoStack([]);
    }
  }, [config]);

  const updateTableConfig = useCallback(
    (updater: (prevTable: StudentCardTableConfig) => StudentCardTableConfig, recordUndo = true) => {
      const apply = (prev: StudentCardTemplateConfig): StudentCardTemplateConfig => ({
        ...prev,
        tableConfig: updater(prev.tableConfig || { bodyRowHeightMode: 'auto' }),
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
    [commitConfigChange]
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

  const handleUpdateZoneHeights = useCallback(
    (nextHeaderInput?: number, nextFooterInput?: number) => {
      commitConfigChange((prev) => {
        const current = resolveCardZoneHeights(prev);
        let nextHeader = current.headerHeightPercent;
        let nextFooter = current.footerHeightPercent;

        if (typeof nextHeaderInput === 'number' && Number.isFinite(nextHeaderInput)) {
          const maxH = 100 - MIN_MIDDLE_HEIGHT_PERCENT - current.footerHeightPercent;
          nextHeader =
            Math.round(Math.max(MIN_HEADER_HEIGHT_PERCENT, Math.min(maxH, nextHeaderInput)) * 10) /
            10;
        }
        if (typeof nextFooterInput === 'number' && Number.isFinite(nextFooterInput)) {
          const maxF = 100 - MIN_MIDDLE_HEIGHT_PERCENT - nextHeader;
          nextFooter =
            Math.round(Math.max(MIN_FOOTER_HEIGHT_PERCENT, Math.min(maxF, nextFooterInput)) * 10) /
            10;
        }

        const nextElements = adjustElementsForZoneHeights(
          prev.elements || [],
          current.headerHeightPercent,
          current.footerHeightPercent,
          nextHeader,
          nextFooter
        );

        return {
          ...prev,
          headerHeightPercent: nextHeader,
          footerHeightPercent: nextFooter,
          elements: nextElements,
        };
      });
    },
    [commitConfigChange]
  );

  const computeDropCoordinates = useCallback(
    (zone: StudentCardZone, elWidth: number, elHeight: number) => {
      const sameZoneCount = (config.elements || []).filter((e) => (e.zone || 'header') === zone).length;
      const offsetStep = (sameZoneCount % 5) * 2.2;
      const baseX = Math.max(3, Math.min(97 - elWidth, 50 - elWidth / 2));
      const baseY =
        zone === 'footer'
          ? Math.max(
              zoneHeights.footerTopPercent + 1,
              Math.min(98 - elHeight, zoneHeights.footerTopPercent + 2 + offsetStep)
            )
          : Math.max(
              1,
              Math.min(Math.max(1, zoneHeights.headerHeightPercent - elHeight - 1), 3 + offsetStep)
            );
      return {
        x: Math.round(baseX * 10) / 10,
        y: Math.round(baseY * 10) / 10,
      };
    },
    [config.elements, zoneHeights.footerTopPercent, zoneHeights.headerHeightPercent]
  );

  const defaultFont = useMemo(() => {
    if (deviceFonts.includes('Cairo')) return 'Cairo';
    if (deviceFonts.includes('Arial')) return 'Arial';
    return deviceFonts[0] || 'Cairo';
  }, [deviceFonts]);

  // Add Free Text (supports multi-line + inline dynamic fields)
  const handleAddText = () => {
    const width = 44;
    const height = 10;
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

  // Insert a dynamic field token at the cursor inside the multi-line text editor
  const handleInsertDynamicTokenIntoText = (field: StudentCardDynamicField) => {
    if (!selectedElement || selectedElement.type !== 'text') return;
    const token = `{{${field}}}`;
    const currentText = selectedElement.text || '';
    const textarea = textEditorRef.current;

    if (textarea) {
      const start = textarea.selectionStart ?? currentText.length;
      const end = textarea.selectionEnd ?? currentText.length;
      const nextText = currentText.slice(0, start) + token + currentText.slice(end);
      updateSelectedElement({ text: nextText });
      const nextCursor = start + token.length;
      requestAnimationFrame(() => {
        if (textEditorRef.current) {
          textEditorRef.current.focus();
          textEditorRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      });
    } else {
      updateSelectedElement({ text: currentText + token });
    }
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

  // Add Shape / Line / Free Frame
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
      strokeOpacity: 1,
      strokeStyle: 'solid',
      fillMode: 'transparent',
      fillColor: 'transparent',
      borderRadius: 0,
    };
    commitConfigChange((prev) => ({ ...prev, elements: [...(prev.elements || []), newEl] }));
    setSelectedId(newEl.id);
  };

  // Add Free Outer / Decorative Frame Element
  const handleAddFrame = () => {
    const existingFrames = (config.elements || []).filter(
      (el) => el.type === 'shape' && el.shapeKind === 'frame'
    ).length;
    const insetPct = existingFrames === 0 ? 0 : Math.min(12, existingFrames * 2);
    const newEl: StudentCardElement = {
      id: generateElementId('frm'),
      type: 'shape',
      zone: 'header',
      shapeKind: 'frame',
      x: insetPct,
      y: insetPct,
      width: Math.max(20, 100 - insetPct * 2),
      height: Math.max(20, 100 - insetPct * 2),
      zIndex: 0,
      visible: true,
      opacity: 1,
      strokeColor: '#C5A15A',
      strokeWidth: 2,
      strokeOpacity: 1,
      strokeStyle: 'solid',
      fillMode: 'transparent',
      fillColor: 'transparent',
      borderRadius: 0,
    };
    commitConfigChange((prev) => ({ ...prev, elements: [...(prev.elements || []), newEl] }));
    setSelectedId(newEl.id);
  };

  const handleUpdateDesignMargins = useCallback(
    (patch: Partial<StudentCardDesignMarginsMm>) => {
      const clampM = (v: number) =>
        Math.max(0, Math.min(25, Math.round((Number.isFinite(v) ? v : 0) * 10) / 10));
      commitConfigChange((prev) => {
        const curr = resolveStudentCardDesignMargins(prev);
        return {
          ...prev,
          designMarginsMm: {
            top: patch.top !== undefined ? clampM(patch.top) : curr.top,
            right: patch.right !== undefined ? clampM(patch.right) : curr.right,
            bottom: patch.bottom !== undefined ? clampM(patch.bottom) : curr.bottom,
            left: patch.left !== undefined ? clampM(patch.left) : curr.left,
          },
        };
      });
    },
    [commitConfigChange]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedElement) return;
    const clonedWidth =
      selectedElement.shapeKind === 'frame' && selectedElement.width > 96
        ? Math.max(20, selectedElement.width - 4)
        : selectedElement.width;
    const clonedHeight =
      selectedElement.shapeKind === 'frame' && selectedElement.height > 96
        ? Math.max(20, selectedElement.height - 4)
        : selectedElement.height;
    const clonedX = Math.max(0, Math.min(100 - clonedWidth, selectedElement.x + 2));
    const clonedY = Math.max(0, Math.min(100 - clonedHeight, selectedElement.y + 2));
    const cloned: StudentCardElement = {
      ...JSON.parse(JSON.stringify(selectedElement)),
      id: generateElementId(selectedElement.shapeKind === 'frame' ? 'frm' : selectedElement.type.slice(0, 3)),
      x: Math.round(clonedX * 10) / 10,
      y: Math.round(clonedY * 10) / 10,
      width: Math.round(clonedWidth * 10) / 10,
      height: Math.round(clonedHeight * 10) / 10,
      zIndex: selectedElement.shapeKind === 'frame' ? 0 : getNextZIndex(),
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
    reordered.forEach((el, i) => {
      // Keep shapes/frames sent to the very bottom at zIndex 0 behind the middle table
      if (i === 0 && (el.type === 'shape' || (mode === 'back' && el.id === item.id))) {
        zMap.set(el.id, 0);
      } else if ((el.zIndex ?? 1) === 0 && mode !== 'front' && !(mode === 'forward' && el.id === item.id)) {
        zMap.set(el.id, 0);
      } else {
        zMap.set(el.id, i + 1);
      }
    });

    commitConfigChange((prev) => ({
      ...prev,
      elements: (prev.elements || []).map((el) => ({
        ...el,
        zIndex: zMap.get(el.id) ?? el.zIndex,
      })),
    }));
  };

  // Dragging, Resizing & Zone-Divider Interaction State
  const interactionRef = useRef<{
    mode: 'drag' | 'resize' | 'zone-header' | 'zone-footer';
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

  const handleZoneDividerMouseDown = useCallback(
    (e: React.MouseEvent, zone: 'header' | 'footer') => {
      const placeholderEl = (config.elements || [])[0] || {
        id: '__zone__',
        type: 'shape',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        zIndex: 0,
      };
      interactionRef.current = {
        mode: zone === 'header' ? 'zone-header' : 'zone-footer',
        elementId: '__zone__',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startEl: placeholderEl,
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

      if (active.mode === 'zone-header' || active.mode === 'zone-footer') {
        const pointerYPct = ((e.clientY - rect.top) / rect.height) * 100;
        const baseZones = resolveCardZoneHeights(active.snapshotBeforeDrag);
        const snapHalf = (val: number) => Math.round(val * 2) / 2;

        if (active.mode === 'zone-header') {
          const maxH = 100 - MIN_MIDDLE_HEIGHT_PERCENT - baseZones.footerHeightPercent;
          const nextHeader = Math.max(
            MIN_HEADER_HEIGHT_PERCENT,
            Math.min(maxH, snapHalf(pointerYPct))
          );
          if (Math.abs(nextHeader - baseZones.headerHeightPercent) >= 0.1) {
            active.moved = true;
          }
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
          const maxF = 100 - MIN_MIDDLE_HEIGHT_PERCENT - baseZones.headerHeightPercent;
          const nextFooter = Math.max(
            MIN_FOOTER_HEIGHT_PERCENT,
            Math.min(maxF, snapHalf(100 - pointerYPct))
          );
          if (Math.abs(nextFooter - baseZones.footerHeightPercent) >= 0.1) {
            active.moved = true;
          }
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

        setConfig((prev) => {
          const z = resolveCardZoneHeights(prev);
          const centerY = roundedY + active.startEl.height / 2;
          const nextZone: StudentCardZone =
            centerY >= z.footerTopPercent
              ? 'footer'
              : centerY <= z.headerHeightPercent
              ? 'header'
              : active.startEl.zone || 'header';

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
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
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
    const res = await db.saveAdminCardTemplate(config);
    if (res.success) {
      setHasUnsavedChanges(false);
      setStatusFeedback({
        type: 'success',
        text: 'تم حفظ تصميم بطاقة درجات الإدارة بنجاح وسيتم تطبيقه في هذا القسم وفي الطباعة والتصدير.',
      });
      onSaved?.(config);
    } else {
      setStatusFeedback({
        type: 'error',
        text: res.error || 'تعذر حفظ تصميم بطاقة درجات الإدارة.',
      });
    }
    setTimeout(() => setStatusFeedback(null), 4000);
  };

  const handleConfirmReset = async () => {
    const prevSnapshot = JSON.parse(JSON.stringify(config));
    const cleared = await db.resetAdminCardTemplate();
    setUndoStack((s) => [...s.slice(-39), prevSnapshot]);
    setRedoStack([]);
    setConfig(cleared);
    setSelectedId(cleared.elements?.[0]?.id || null);
    onPaperSizeChange?.('A4');
    onOrientationChange?.('portrait');
    setConfirmResetOpen(false);
    setHasUnsavedChanges(false);
    setStatusFeedback({
      type: 'info',
      text: 'تمت إعادة ضبط قالب بطاقة درجات الإدارة إلى التصميم الافتراضي بنجاح.',
    });
    onSaved?.(cleared);
    setTimeout(() => setStatusFeedback(null), 3500);
  };

  const handleExportTemplate = async () => {
    setIsExporting(true);
    try {
      const clonedConfig: StudentCardTemplateConfig = JSON.parse(JSON.stringify(config));
      const existingEmbeddedLogo = (clonedConfig.elements || []).find(
        (el) => el.type === 'logo' && el.embeddedLogoDataUrl
      )?.embeddedLogoDataUrl;
      const resolvedSchoolLogo =
        (await resolveExportLogoDataUrl(settings.schoolLogo)) || existingEmbeddedLogo;

      if (resolvedSchoolLogo) {
        clonedConfig.elements = (clonedConfig.elements || []).map((el) =>
          el.type === 'logo' ? { ...el, embeddedLogoDataUrl: resolvedSchoolLogo } : el
        );
      }

      const requiredFonts = collectTemplateFonts(clonedConfig);
      const exportPayload: ExportedAdminCardTemplateFile = {
        appType: 'school-grades-manager-admin-card-template',
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        paperHint: {
          paperSize,
          orientation,
        },
        requiredFonts,
        ...(resolvedSchoolLogo ? { embeddedSchoolLogo: resolvedSchoolLogo } : {}),
        templateConfig: {
          ...clonedConfig,
          version: 1,
          lastUpdated: new Date().toISOString(),
        },
      };

      const jsonString = JSON.stringify(exportPayload, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const dateStamp = new Date().toISOString().slice(0, 10);
      link.download = `admin-grade-card-template-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setStatusFeedback({
        type: 'success',
        text: 'تم تصدير ملف تصميم بطاقة درجات الإدارة بنجاح (يشمل التصميم والأبعاد والخطوط دون أي بيانات طلاب).',
      });
      setTimeout(() => setStatusFeedback(null), 4500);
    } catch {
      setStatusFeedback({
        type: 'error',
        text: 'تعذر تصدير ملف التصميم. يرجى المحاولة مرة أخرى.',
      });
      setTimeout(() => setStatusFeedback(null), 4500);
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportButtonClick = () => {
    if (importFileInputRef.current) {
      importFileInputRef.current.value = '';
      importFileInputRef.current.click();
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const validation = parseAndValidateTemplateFile(text);
      if (!validation.ok) {
        setStatusFeedback({
          type: 'error',
          text: validation.error,
        });
        setTimeout(() => setStatusFeedback(null), 6000);
        return;
      }

      let installedFonts = deviceFonts;
      if (installedFonts.length === 0) {
        const res = await getAvailableDeviceFonts(false);
        installedFonts = res.fonts;
        setDeviceFonts(res.fonts);
      }

      const installedSet = new Set(installedFonts.map((f) => f.trim().toLowerCase()));
      const templateFonts = collectTemplateFonts(validation.file.templateConfig);
      const missingFonts = templateFonts.filter(
        (font) => !installedSet.has(font.trim().toLowerCase())
      );
      const fallbackFont = pickArabicFallbackFont(installedFonts);

      const embeddedLogo =
        validation.file.embeddedSchoolLogo ||
        validation.file.templateConfig.elements.find(
          (el) => el.type === 'logo' && el.embeddedLogoDataUrl
        )?.embeddedLogoDataUrl;

      setPendingImport({
        file: validation.file,
        fileName: file.name,
        missingFonts,
        fallbackFont,
        embeddedLogo,
        applyEmbeddedLogoToSettings: Boolean(embeddedLogo && !settings.schoolLogo),
      });
    } catch {
      setStatusFeedback({
        type: 'error',
        text: 'تعذر قراءة الملف المختار. تأكد من أنه ملف JSON صالح غير تالف.',
      });
      setTimeout(() => setStatusFeedback(null), 5000);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    const {
      file,
      missingFonts,
      fallbackFont,
      embeddedLogo,
      applyEmbeddedLogoToSettings,
    } = pendingImport;

    const missingSet = new Set(missingFonts.map((f) => f.trim().toLowerCase()));
    const importedTableFont = file.templateConfig.tableConfig?.tableFontFamily;
    const nextTableConfig =
      file.templateConfig.tableConfig &&
      importedTableFont &&
      missingSet.has(importedTableFont.trim().toLowerCase())
        ? { ...file.templateConfig.tableConfig, tableFontFamily: fallbackFont }
        : file.templateConfig.tableConfig;

    const nextConfig: StudentCardTemplateConfig = {
      ...file.templateConfig,
      tableConfig: nextTableConfig,
      elements: (file.templateConfig.elements || []).map((el) => {
        let updated = { ...el };
        if (
          (updated.type === 'text' || updated.type === 'dynamic') &&
          updated.fontFamily &&
          missingSet.has(updated.fontFamily.trim().toLowerCase())
        ) {
          updated = { ...updated, fontFamily: fallbackFont };
        }
        if (updated.type === 'logo' && embeddedLogo && !updated.embeddedLogoDataUrl) {
          updated = { ...updated, embeddedLogoDataUrl: embeddedLogo };
        }
        return updated;
      }),
      lastUpdated: new Date().toISOString(),
    };

    const prevSnapshot = JSON.parse(JSON.stringify(config));
    setUndoStack((s) => [...s.slice(-39), prevSnapshot]);
    setRedoStack([]);
    setConfig(nextConfig);
    setSelectedId(nextConfig.elements?.[0]?.id || null);

    if (
      (file.paperHint?.paperSize === 'A4' || file.paperHint?.paperSize === 'A5') &&
      onPaperSizeChange
    ) {
      onPaperSizeChange(file.paperHint.paperSize);
    }
    if (
      (file.paperHint?.orientation === 'portrait' || file.paperHint?.orientation === 'landscape') &&
      onOrientationChange
    ) {
      onOrientationChange(file.paperHint.orientation);
    }

    if (applyEmbeddedLogoToSettings && embeddedLogo) {
      await db.updateSettings({ schoolLogo: embeddedLogo });
    }

    const saveRes = await db.saveAdminCardTemplate(nextConfig);
    setPendingImport(null);
    setHasUnsavedChanges(!saveRes.success);
    onSaved?.(nextConfig);

    if (missingFonts.length > 0) {
      setStatusFeedback({
        type: 'info',
        text: `تم استيراد وحفظ التصميم بنجاح. تنبيه: لم يُعثر على الخطوط (${missingFonts.join('، ')}) على هذا الجهاز وتم استبدالها مؤقتاً بالخط "${fallbackFont}".`,
      });
    } else {
      setStatusFeedback({
        type: 'success',
        text: 'تم استيراد التصميم وتطبيقه وحفظه بنجاح على البطاقة.',
      });
    }
    setTimeout(() => setStatusFeedback(null), 6500);
  };

  const designMargins = useMemo(() => resolveStudentCardDesignMargins(config), [config]);
  const designAreaWidthMm = Math.max(20, dims.widthMm - designMargins.left - designMargins.right);
  const designAreaHeightMm = Math.max(20, dims.heightMm - designMargins.top - designMargins.bottom);
  const designOverflowReport = useMemo(
    () =>
      detectCardDesignOverflow(
        config,
        paperSize,
        orientation,
        effectiveDesignerRows
      ),
    [config, paperSize, orientation, effectiveDesignerRows]
  );

  return (
    <div className="no-print flex flex-col gap-4 w-full" dir="rtl">
      {/* 1. Designer Action Header */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onExitEditor && (
            <button
              type="button"
              onClick={onExitEditor}
              className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للمعاينة</span>
            </button>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                محرر تصميم بطاقة درجات الإدارة الحر
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#C5A15A]/15 dark:bg-[#D69B42]/10 text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/40 dark:border-[#D69B42]/30 text-[11px] font-bold">
                {dims.spec.label} — {orientation === 'landscape' ? 'أفقي' : 'عمودي'}
              </span>
              {onPaperSizeChange && (
                <div className="flex items-center gap-0.5 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-0.5">
                  {(['A5', 'A4'] as PaperSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => onPaperSizeChange(size)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        paperSize === size
                          ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                          : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              )}
              {onOrientationChange && (
                <div className="flex items-center gap-0.5 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => onOrientationChange('portrait')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                      orientation === 'portrait'
                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                        : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    عمودي
                  </button>
                  <button
                    type="button"
                    onClick={() => onOrientationChange('landscape')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                      orientation === 'landscape'
                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                        : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    أفقي
                  </button>
                </div>
              )}
              {hasUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-md bg-[#D69B42]/15 text-[#B45309] dark:text-[#D69B42] text-[11px] font-bold">
                  تغييرات غير محفوظة
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
              اسحب العناصر وأفلتها بحرية داخل الورقة، غيّر أحجامها وخطوطها، واحفظ التصميم لتطبيقه على جميع الطلاب.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Undo / Redo */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-35 cursor-pointer"
              title="تراجع (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-35 cursor-pointer"
              title="إعادة (Ctrl+Y)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Zoom & Auto-Fit Controls */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
            <button
              type="button"
              onClick={zoomOut}
              disabled={activeScale <= 0.25}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-35 cursor-pointer"
              title="تصغير معاينة الورقة"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span
              className="px-2 text-[11px] font-mono tabular-nums font-bold text-[#1E293B] dark:text-[#FFFFFF] min-w-[44px] text-center"
              title={fitMode === 'auto' ? 'مقياس الملاءمة التلقائية' : 'مقياس عرض يدوي'}
            >
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={activeScale >= 2}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-35 cursor-pointer"
              title="تكبير معاينة الورقة"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={fitToScreen}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                fitMode === 'auto'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'bg-white dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/30 dark:border-[#242424] hover:bg-[#3156C9]/10 dark:hover:bg-[#242424]'
              }`}
              title="ضبط الورقة تلقائياً لتظهر كاملة داخل مساحة المعاينة"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>ملاءمة الورقة</span>
            </button>
          </div>

          {/* Guide toggle */}
          <button
            type="button"
            onClick={() => setShowMiddleGuide((v) => !v)}
            className={`px-3 py-2 rounded-[10px] text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
              showMiddleGuide
                ? 'bg-[#3156C9]/10 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878] border-[#3156C9]/30 dark:border-[#00D878]/30'
                : 'bg-[#EDF1F7] dark:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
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
              className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#475569] dark:text-[#A3A3A3] text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط القالب</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-[#E35D6A]/10 border border-[#E35D6A]/35 rounded-[10px] px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-[#BE3240] dark:text-[#E35D6A]">
                استعادة القالب الافتراضي؟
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
                className="px-2 py-1 rounded-md bg-white dark:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] text-[11px] font-bold cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
              >
                إلغاء
              </button>
            </div>
          )}

          {/* Export & Import Template */}
          <input
            ref={importFileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExportTemplate}
            disabled={isExporting}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-[#DCE3ED] dark:border-[#242424] disabled:opacity-50"
            title="تصدير ملف التصميم (القالب والأبعاد والخطوط فقط بدون بيانات الطلاب)"
          >
            <Download className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>تصدير التصميم</span>
          </button>
          <button
            type="button"
            onClick={handleImportButtonClick}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
            title="استيراد ملف تصميم بطاقة درجات محفوظ مسبقاً"
          >
            <Upload className="w-3.5 h-3.5 text-[#059669] dark:text-[#00D878]" />
            <span>استيراد التصميم</span>
          </button>

          {/* Explicit User Grade Fetch Button */}
          <button
            type="button"
            disabled={!student}
            onClick={() => {
              if (onFetchGrades) {
                onFetchGrades();
              } else {
                setStandaloneGradesLoaded(true);
              }
              setStatusFeedback({
                type: 'success',
                text: effectiveGradesLoaded
                  ? 'تم تحديث وجلب أحدث درجات الطالب الفعلية من النظام (عرض فقط دون تعديل البيانات الأصلية).'
                  : 'تم جلب درجات الطالب الفعلية من النظام لعرضها في الجدول (الخلايا غير المسجلة تبقى فارغة).',
              });
              setTimeout(() => setStatusFeedback(null), 4000);
            }}
            className={`px-3.5 py-2 rounded-[10px] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all disabled:opacity-45 ${
              effectiveGradesLoaded
                ? 'bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#151515] dark:hover:bg-[#242424] text-white dark:text-[#00D878] dark:border dark:border-[#00D878]/40'
                : 'bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black'
            }`}
            title="جلب درجات الطالب الفعلية من النظام لعرضها داخل جدول البطاقة (قراءة فقط)"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>{effectiveGradesLoaded ? 'تحديد الدرجات (تحديث)' : 'تحديد الدرجات'}</span>
          </button>
          {effectiveGradesLoaded && (onClearFetchedGrades || gradesLoaded === undefined) && (
            <button
              type="button"
              onClick={() => {
                if (onClearFetchedGrades) {
                  onClearFetchedGrades();
                } else {
                  setStandaloneGradesLoaded(false);
                }
              }}
              className="px-2.5 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#475569] dark:text-[#A3A3A3] text-xs font-bold cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
              title="إفراغ خلايا الدرجات في البطاقة دون تعديل درجات النظام"
            >
              إفراغ الدرجات
            </button>
          )}

          {/* Save */}
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-[10px] bg-[#10B981] hover:bg-[#059669] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
          >
            <Save className="w-4 h-4" />
            <span>حفظ التصميم</span>
          </button>

          {/* Batch Export All Students Cards */}
          {onOpenBatchExport && (
            <button
              type="button"
              onClick={onOpenBatchExport}
              className="px-3.5 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
              title="تصدير وطباعة بطاقات جميع الطلاب دفعة واحدة"
            >
              <Users className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
              <span>تصدير بطاقات جميع الطلاب</span>
            </button>
          )}

          {/* Print Preview */}
          {onOpenPrintPreview && (
            <button
              type="button"
              onClick={onOpenPrintPreview}
              className="px-4 py-2 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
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
              ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 border-[#10B981]/30 dark:border-[#00D878]/30 text-[#047857] dark:text-[#00D878]'
              : statusFeedback.type === 'error'
              ? 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#BE3240] dark:text-[#E35D6A]'
              : 'bg-[#3156C9]/10 dark:bg-[#00D878]/10 border-[#3156C9]/30 dark:border-[#00D878]/30 text-[#3156C9] dark:text-[#00D878]'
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
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#DCE3ED] dark:border-[#242424]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
              إضافة عناصر إلى الورقة:
            </span>
            <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
              اختر موضع الإدراج المبدئي ثم انقر على أي عنصر لإضافته فوراً
            </span>
          </div>

          <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setInsertionZone('header')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                insertionZone === 'header'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                  : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              الجزء العلوي (الرأس)
            </button>
            <button
              type="button"
              onClick={() => setInsertionZone('footer')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                insertionZone === 'footer'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                  : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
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
            className="px-3 py-2 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Type className="w-3.5 h-3.5" />
            <span>إضافة نص</span>
          </button>

          <button
            type="button"
            onClick={handleAddLogo}
            className="px-3 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            title={
              settings.schoolLogo
                ? 'إدراج شعار المدرسة المحفوظ من الإعدادات'
                : 'ملاحظة: لم يتم رفع شعار المدرسة في الإعدادات بعد'
            }
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>إضافة شعار المدرسة</span>
          </button>

          <span className="h-6 w-px bg-[#DCE3ED] dark:bg-[#242424] mx-1 hidden sm:inline-block" />

          {/* Dynamic Student & School Fields */}
          {DYNAMIC_FIELD_METADATA.map((item) => (
            <button
              key={item.field}
              type="button"
              onClick={() => handleAddDynamicField(item.field)}
              className="px-2.5 py-1.5 rounded-[9px] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5]/60 dark:hover:border-[#00D878]/60 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3 h-3 text-[#3156C9] dark:text-[#00D878]" />
              <span>{item.label}</span>
            </button>
          ))}

          <span className="h-6 w-px bg-[#DCE3ED] dark:bg-[#242424] mx-1 hidden sm:inline-block" />

          {/* Lines & Shapes */}
          <button
            type="button"
            onClick={() => handleAddShape('hline')}
            className="px-2.5 py-1.5 rounded-[9px] bg-[#C5A15A]/12 hover:bg-[#C5A15A]/20 dark:bg-[#D69B42]/10 dark:hover:bg-[#D69B42]/20 text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/35 dark:border-[#D69B42]/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>خط أفقي</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddShape('vline')}
            className="px-2.5 py-1.5 rounded-[9px] bg-[#C5A15A]/12 hover:bg-[#C5A15A]/20 dark:bg-[#D69B42]/10 dark:hover:bg-[#D69B42]/20 text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/35 dark:border-[#D69B42]/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <span className="inline-block w-0.5 h-3.5 bg-current mx-0.5" />
            <span>خط عمودي</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddShape('rect')}
            className="px-2.5 py-1.5 rounded-[9px] bg-[#C5A15A]/12 hover:bg-[#C5A15A]/20 dark:bg-[#D69B42]/10 dark:hover:bg-[#D69B42]/20 text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/35 dark:border-[#D69B42]/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            <span>مستطيل / شكل</span>
          </button>

          <button
            type="button"
            onClick={handleAddFrame}
            className="px-3 py-1.5 rounded-[9px] bg-[#C5A15A] hover:bg-[#B08D46] dark:bg-[#D69B42] dark:hover:bg-[#C28A33] text-white dark:text-black text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="إضافة إطار حر قابل للتحريك والتخصيص والتمديد حتى حواف الورقة"
          >
            <Frame className="w-3.5 h-3.5" />
            <span>إضافة إطار</span>
          </button>
        </div>
      </div>

      {/* 3. Main Designer Workspace: Properties Sidebar + Live Paper Sheet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Sidebar: Zone Heights, Element Properties & Layers (5 cols on xl) */}
        <div className="xl:col-span-5 flex flex-col gap-4">
          {/* Sheet Design Margins Card (Edge-to-Edge Control) */}
          <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-3.5 shadow-xs flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  هوامش مساحة التصميم على الورقة (مم)
                </h3>
                <p className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                  اضبط الهوامش على 0 مم للسماح للإطار والعناصر بالوصول إلى حواف الورقة بالكامل
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateDesignMargins({ top: 0, right: 0, bottom: 0, left: 0 })
                  }
                  className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                    designMargins.top === 0 &&
                    designMargins.right === 0 &&
                    designMargins.bottom === 0 &&
                    designMargins.left === 0
                      ? 'bg-[#C5A15A] dark:bg-[#D69B42] text-white dark:text-black border-[#C5A15A] dark:border-[#D69B42]'
                      : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  صفرية (0 مم)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateDesignMargins({ top: 4, right: 4, bottom: 4, left: 4 })
                  }
                  className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                    designMargins.top === 4 &&
                    designMargins.right === 4 &&
                    designMargins.bottom === 4 &&
                    designMargins.left === 4
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                      : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  4 مم
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[
                { key: 'top' as const, label: 'أعلى (مم)' },
                { key: 'right' as const, label: 'يمين (مم)' },
                { key: 'left' as const, label: 'يسار (مم)' },
                { key: 'bottom' as const, label: 'أسفل (مم)' },
              ].map((side) => (
                <div key={side.key}>
                  <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                    {side.label}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step={0.5}
                    value={designMargins[side.key]}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isFinite(val)) return;
                      handleUpdateDesignMargins({ [side.key]: val });
                    }}
                    className="w-full h-7 px-1.5 text-xs bg-[#F8FAFC] dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Card Zone Heights Control Panel */}
          <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div>
                <h3 className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  التحكم بارتفاع مناطق البطاقة (%)
                </h3>
                <p className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                  اسحب الفواصل على الورقة أو اضبط النسب هنا — منطقة الوسط تأخذ المتبقي تلقائياً
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleUpdateZoneHeights(
                    DEFAULT_ADMIN_CARD_TEMPLATE.headerHeightPercent ?? DEFAULT_HEADER_HEIGHT_PERCENT,
                    DEFAULT_ADMIN_CARD_TEMPLATE.footerHeightPercent ?? DEFAULT_FOOTER_HEIGHT_PERCENT
                  )
                }
                className="px-2 py-1 rounded-md bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:bg-[#151515] dark:hover:bg-[#242424] border border-[#DCE3ED] dark:border-[#242424] text-[10px] font-bold text-[#475569] dark:text-[#A3A3A3] cursor-pointer shrink-0"
                title="إعادة نسب المناطق إلى الافتراضي (11.5% علوي / 78.5% وسط / 10% سفلي)"
              >
                افتراضي
              </button>
            </div>

            {/* Visual Distribution Bar */}
            <div className="w-full h-5 rounded-lg overflow-hidden border border-[#DCE3ED] dark:border-[#242424] flex text-[9px] font-black select-none">
              <div
                style={{ width: `${zoneHeights.headerHeightPercent}%` }}
                className="bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black flex items-center justify-center truncate px-1 transition-all"
                title={`الجزء العلوي: ${zoneHeights.headerHeightPercent}%`}
              >
                علوي {zoneHeights.headerHeightPercent}%
              </div>
              <div
                style={{ width: `${zoneHeights.middleHeightPercent}%` }}
                className="bg-[#EDF1F7] dark:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] flex items-center justify-center truncate px-1 transition-all border-x border-[#CBD5E1] dark:border-[#242424]"
                title={`منطقة الوسط (جدول الدرجات): ${zoneHeights.middleHeightPercent}%`}
              >
                وسط {zoneHeights.middleHeightPercent}%
              </div>
              <div
                style={{ width: `${zoneHeights.footerHeightPercent}%` }}
                className="bg-[#059669] dark:bg-[#D69B42] text-white dark:text-black flex items-center justify-center truncate px-1 transition-all"
                title={`الجزء السفلي: ${zoneHeights.footerHeightPercent}%`}
              >
                سفلي {zoneHeights.footerHeightPercent}%
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Top Zone Height */}
              <div className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#3156C9] dark:text-[#00D878]">
                    ارتفاع الجزء العلوي
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={MIN_HEADER_HEIGHT_PERCENT}
                      max={100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.footerHeightPercent}
                      step={1}
                      value={headerHeightDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setHeaderHeightDraft(raw);
                        const parsed = parseFloat(raw);
                        const maxH = 100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.footerHeightPercent;
                        if (Number.isFinite(parsed) && parsed >= MIN_HEADER_HEIGHT_PERCENT && parsed <= maxH) {
                          handleUpdateZoneHeights(parsed, undefined);
                        }
                      }}
                      onBlur={() => {
                        const parsed = parseFloat(headerHeightDraft);
                        if (Number.isFinite(parsed)) {
                          handleUpdateZoneHeights(parsed, undefined);
                        } else {
                          setHeaderHeightDraft(String(zoneHeights.headerHeightPercent));
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const parsed = parseFloat(headerHeightDraft);
                          if (Number.isFinite(parsed)) {
                            handleUpdateZoneHeights(parsed, undefined);
                          }
                        }
                      }}
                      className="w-14 h-7 px-1.5 text-xs bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center"
                    />
                    <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={MIN_HEADER_HEIGHT_PERCENT}
                  max={100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.footerHeightPercent}
                  step={0.5}
                  value={zoneHeights.headerHeightPercent}
                  onChange={(e) =>
                    handleUpdateZoneHeights(parseFloat(e.target.value), undefined)
                  }
                  className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer"
                />
                <div className="flex items-center gap-1">
                  {[25, 30, 35, 40].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={pct > 100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.footerHeightPercent}
                      onClick={() => handleUpdateZoneHeights(pct, undefined)}
                      className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer disabled:opacity-35 ${
                        zoneHeights.headerHeightPercent === pct
                          ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                          : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Bottom Zone Height */}
              <div className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#059669] dark:text-[#D69B42]">
                    ارتفاع الجزء السفلي
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={MIN_FOOTER_HEIGHT_PERCENT}
                      max={100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.headerHeightPercent}
                      step={1}
                      value={footerHeightDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setFooterHeightDraft(raw);
                        const parsed = parseFloat(raw);
                        const maxF = 100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.headerHeightPercent;
                        if (Number.isFinite(parsed) && parsed >= MIN_FOOTER_HEIGHT_PERCENT && parsed <= maxF) {
                          handleUpdateZoneHeights(undefined, parsed);
                        }
                      }}
                      onBlur={() => {
                        const parsed = parseFloat(footerHeightDraft);
                        if (Number.isFinite(parsed)) {
                          handleUpdateZoneHeights(undefined, parsed);
                        } else {
                          setFooterHeightDraft(String(zoneHeights.footerHeightPercent));
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const parsed = parseFloat(footerHeightDraft);
                          if (Number.isFinite(parsed)) {
                            handleUpdateZoneHeights(undefined, parsed);
                          }
                        }
                      }}
                      className="w-14 h-7 px-1.5 text-xs bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center"
                    />
                    <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={MIN_FOOTER_HEIGHT_PERCENT}
                  max={100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.headerHeightPercent}
                  step={0.5}
                  value={zoneHeights.footerHeightPercent}
                  onChange={(e) =>
                    handleUpdateZoneHeights(undefined, parseFloat(e.target.value))
                  }
                  className="w-full accent-[#059669] dark:accent-[#D69B42] cursor-pointer"
                />
                <div className="flex items-center gap-1">
                  {[15, 20, 25, 30].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={pct > 100 - MIN_MIDDLE_HEIGHT_PERCENT - zoneHeights.headerHeightPercent}
                      onClick={() => handleUpdateZoneHeights(undefined, pct)}
                      className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer disabled:opacity-35 ${
                        zoneHeights.footerHeightPercent === pct
                          ? 'bg-[#059669] dark:bg-[#D69B42] text-white dark:text-black border-[#059669] dark:border-[#D69B42]'
                          : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
              <span className="font-bold text-[#64748B] dark:text-[#A3A3A3]">
                المساحة المتبقية لمنطقة الوسط (جدول الدرجات):
              </span>
              <span className="font-mono font-black text-[#1E293B] dark:text-[#FFFFFF]">
                {zoneHeights.middleHeightPercent}%
              </span>
            </div>

            {/* Table Header Color + Text Color Controls */}
            <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2.5">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                  لون صف عناوين جدول الدرجات
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.tableHeaderBgColor || DEFAULT_TABLE_HEADER_BG_COLOR}
                    onMouseDown={beginTableSliderDrag}
                    onBlur={endTableSliderDrag}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({ ...prev, tableHeaderBgColor: val }));
                      setHasUnsavedChanges(true);
                    }}
                    className="w-10 h-8 rounded border border-slate-300 dark:border-[#242424] cursor-pointer p-0 bg-transparent"
                  />
                  <input
                    type="text"
                    value={config.tableHeaderBgColor || DEFAULT_TABLE_HEADER_BG_COLOR}
                    onChange={(e) => {
                      const val = e.target.value;
                      commitConfigChange((prev) => ({ ...prev, tableHeaderBgColor: val }));
                    }}
                    className="flex-1 h-8 px-2 text-xs font-mono bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      commitConfigChange((prev) => ({
                        ...prev,
                        tableHeaderBgColor: DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor || '#ffffff',
                      }))
                    }
                    className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                  >
                    افتراضي
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                <label className="text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                  لون نص العناوين (اختياري)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.tableHeaderTextColor || DEFAULT_TABLE_HEADER_TEXT_COLOR}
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
                    value={config.tableHeaderTextColor || DEFAULT_TABLE_HEADER_TEXT_COLOR}
                    onChange={(e) => {
                      const val = e.target.value;
                      commitConfigChange((prev) => ({ ...prev, tableHeaderTextColor: val }));
                    }}
                    className="flex-1 h-7 px-2 text-xs font-mono bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      commitConfigChange((prev) => ({
                        ...prev,
                        tableHeaderTextColor: DEFAULT_TABLE_HEADER_TEXT_COLOR,
                      }))
                    }
                    className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                  >
                    افتراضي
                  </button>
                </div>
              </div>
            </div>

            {/* Collapsible Table Dimensions Settings Panel */}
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
                      إعدادات أبعاد جدول الدرجات
                    </span>
                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] block">
                      عرض الأعمدة، ارتفاع العناوين، صفوف المواد، والخطوط
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#0F766E]/10 dark:bg-[#00D878]/15 text-[#0F766E] dark:text-[#00D878] font-mono">
                    {tableMetrics.tableWidthPercent}%
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#3156C9]/10 dark:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF]">
                    {tableMetrics.bodyMode === 'auto' ? 'صفوف تلقائية' : 'صفوف يدوية'}
                  </span>
                  {tablePanelOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3]" />
                  )}
                </div>
              </button>

              {tablePanelOpen && (
                <div className="p-3 border-t border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-3 bg-white dark:bg-[#0D0D0D] rounded-b-xl">
                  {/* Section 0: عرض الجدول الكلي والمحاذاة الأفقية */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-[#F8FAFC] dark:bg-[#080808] flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] block">
                          عرض الجدول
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
                            const clamped = Math.max(40, Math.min(100, Math.round(parsed * 10) / 10));
                            updateTableConfig((prev) => ({
                              ...prev,
                              tableWidthPercent: clamped,
                            }));
                          }}
                          className="w-14 h-7 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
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
                          className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                          title="إعادة عرض الجدول إلى 100% وتوسيطه"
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
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        updateTableConfig(
                          (prev) => ({
                            ...prev,
                            tableWidthPercent: parsed,
                          }),
                          false
                        );
                      }}
                      className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                    />

                      <div className="flex flex-col gap-2 pt-3 border-t border-[#DCE3ED]/70 dark:border-[#242424]">
                        <span className="text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                          محاذاة نصوص أسماء المواد داخل الخلايا
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          {[
                            { id: 'right' as const, label: 'يمين' },
                            { id: 'center' as const, label: 'وسط' },
                            { id: 'left' as const, label: 'يسار' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateTableConfig((prev) => ({
                                  ...prev,
                                  subjectTextAlign: opt.id,
                                }))
                              }
                              className={`py-1.5 px-1 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                                (config.tableConfig?.subjectTextAlign || 'right') === opt.id
                                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                  : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 pt-3 border-t border-[#DCE3ED]/70 dark:border-[#242424]">
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                            ترك مسافة إضافية حول النص (عمود المادة)
                          </span>
                          <input
                            type="checkbox"
                            checked={config.tableConfig?.subjectSpacingEnabled === true}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateTableConfig((prev) => ({
                                ...prev,
                                subjectSpacingEnabled: checked,
                                subjectSpacingMode: prev.subjectSpacingMode || 'after',
                                subjectSpacingCm: typeof prev.subjectSpacingCm === 'number' ? prev.subjectSpacingCm : 0.2,
                              }));
                            }}
                            className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878] rounded cursor-pointer"
                          />
                        </label>

                        {config.tableConfig?.subjectSpacingEnabled === true && (
                          <div className="flex flex-col gap-2.5 pt-1.5 pl-2 border-r-2 border-[#3156C9]/40 dark:border-[#00D878]/40">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                موضع المسافة الإضافية:
                              </span>
                              <div className="grid grid-cols-2 gap-1 w-36">
                                {[
                                  { id: 'before' as const, label: 'قبل النص' },
                                  { id: 'after' as const, label: 'بعد النص' },
                                ].map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() =>
                                      updateTableConfig((prev) => ({
                                        ...prev,
                                        subjectSpacingMode: m.id,
                                      }))
                                    }
                                    className={`py-1 px-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                                      (config.tableConfig?.subjectSpacingMode || 'after') === m.id
                                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                        : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                                    }`}
                                  >
                                    {m.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                مقدار المسافة (سم):
                              </span>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0.05}
                                  max={2.0}
                                  step={0.1}
                                  value={config.tableConfig?.subjectSpacingCm ?? 0.2}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    if (!Number.isFinite(parsed)) return;
                                    const clamped = Math.max(0.05, Math.min(2.0, Math.round(parsed * 100) / 100));
                                    updateTableConfig((prev) => ({
                                      ...prev,
                                      subjectSpacingCm: clamped,
                                    }));
                                  }}
                                  className="w-16 h-6 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                />
                                <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">سم</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                  {/* Section 1: محرر أعمدة الجدول الديناميكي */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableColsSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>إدارة أعمدة الجدول الديناميكي ({tableMetrics.columns.length})</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono font-bold text-[#64748B] dark:text-[#A3A3A3]">
                          {tableMetrics.totalRequestedWidthMm} / {tableMetrics.availableWidthMm} مم
                        </span>
                        {tableColsSectionOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        )}
                      </div>
                    </button>

                    {tableColsSectionOpen && (
                      <div className="p-2.5 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-[#DCE3ED] dark:border-[#242424]">
                          <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                            أضف أعمدة، خصص العناوين، الأبعاد، واتجاه العناوين
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                updateTableConfig((prev) => ({
                                  ...prev,
                                  columns: JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_COLUMNS)),
                                }));
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#A3A3A3] dark:border dark:border-[#242424] cursor-pointer"
                            >
                              إعادة تعيين الافتراضي
                            </button>
                          </div>
                        </div>

                        {tableMetrics.isWidthOverflowScaled && (
                          <div className="px-2 py-1.5 rounded-md bg-amber-50 dark:bg-[#D69B42]/10 border border-amber-300 dark:border-[#D69B42]/30 text-[10px] font-bold text-amber-800 dark:text-[#D69B42]">
                            مجموع عروض الأعمدة ({tableMetrics.totalRequestedWidthMm} مم) يتجاوز العرض المتاح ({tableMetrics.availableWidthMm} مم) — يتم التناسب تلقائياً.
                          </div>
                        )}

                        <div className="flex flex-col gap-2.5">
                          {tableMetrics.columns.map((col, index) => {
                            return (
                              <div
                                key={col.id}
                                className="p-2 rounded-md border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] flex flex-col gap-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 flex-1">
                                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#151515] text-slate-700 dark:text-[#A3A3A3]">
                                      #{index + 1}
                                    </span>
                                    <input
                                      type="text"
                                      value={col.label}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const nextCols = [...tableMetrics.columns];
                                        nextCols[index] = { ...col, label: val };
                                        updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                      }}
                                      className="flex-1 h-7 px-2 text-xs font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                      placeholder="عنوان العمود"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={index === 0}
                                      onClick={() => {
                                        if (index === 0) return;
                                        const nextCols = [...tableMetrics.columns];
                                        const temp = nextCols[index];
                                        nextCols[index] = nextCols[index - 1];
                                        nextCols[index - 1] = temp;
                                        updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                      }}
                                      className="w-6 h-6 flex items-center justify-center rounded bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] disabled:opacity-40 cursor-pointer"
                                      title="تحريك للأعلى"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={index === tableMetrics.columns.length - 1}
                                      onClick={() => {
                                        if (index === tableMetrics.columns.length - 1) return;
                                        const nextCols = [...tableMetrics.columns];
                                        const temp = nextCols[index];
                                        nextCols[index] = nextCols[index + 1];
                                        nextCols[index + 1] = temp;
                                        updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                      }}
                                      className="w-6 h-6 flex items-center justify-center rounded bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] disabled:opacity-40 cursor-pointer"
                                      title="تحريك للأسفل"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={tableMetrics.columns.length <= 1}
                                      onClick={() => {
                                        if (tableMetrics.columns.length <= 1) return;
                                        const nextCols = tableMetrics.columns.filter((_, i) => i !== index);
                                        updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                      }}
                                      className="w-6 h-6 flex items-center justify-center rounded bg-rose-100 hover:bg-rose-200 dark:bg-[#E35D6A]/10 dark:hover:bg-[#E35D6A]/20 text-rose-700 dark:text-[#E35D6A] disabled:opacity-40 cursor-pointer"
                                      title="حذف العمود"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424] text-[11px]">
                                  <div className="flex flex-col gap-1">
                                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">مصدر البيانات</span>
                                    <select
                                      value={col.dataSource}
                                      onChange={(e) => {
                                        const ds = e.target.value as StudentCardColumnDataSource;
                                        const nextCols = [...tableMetrics.columns];
                                        nextCols[index] = { ...col, dataSource: ds };
                                        updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                      }}
                                      className="h-7 px-1.5 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                    >
                                      <option value="subject">المواد الدراسية</option>
                                      <option value="term1">معدل الفصل الأول</option>
                                      <option value="midterm">درجة نصف السنة</option>
                                      <option value="term2">معدل الفصل الثاني</option>
                                      <option value="yearly">معدل السعي السنوي</option>
                                      <option value="finalExam">درجة الامتحان النهائي</option>
                                      <option value="final">الدرجة النهائية</option>
                                      <option value="makeup">درجة الإكمال</option>
                                      <option value="finalAfterMakeup">النهائية بعد الإكمال</option>
                                      <option value="result">النتيجة النهائية</option>
                                      <option value="notes">الملاحظات</option>
                                    </select>
                                  </div>

                                  <div className="flex flex-col gap-1">
                                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">العرض (مم): {col.widthMm} مم</span>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="range"
                                        min={6}
                                        max={70}
                                        step={0.5}
                                        value={col.widthMm}
                                        onChange={(e) => {
                                          const parsed = parseFloat(e.target.value);
                                          if (!Number.isFinite(parsed)) return;
                                          const nextCols = [...tableMetrics.columns];
                                          nextCols[index] = { ...col, widthMm: parsed };
                                          updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                        }}
                                        className="flex-1 accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                                      />
                                      <input
                                        type="number"
                                        min={6}
                                        max={70}
                                        step={0.5}
                                        value={col.widthMm}
                                        onChange={(e) => {
                                          const parsed = parseFloat(e.target.value);
                                          if (!Number.isFinite(parsed)) return;
                                          const nextCols = [...tableMetrics.columns];
                                          nextCols[index] = { ...col, widthMm: Math.max(6, Math.min(70, parsed)) };
                                          updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                        }}
                                        className="w-12 h-7 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex flex-col gap-2 col-span-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424]">
                                    <div className="flex items-center justify-between">
                                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[#475569] dark:text-[#FFFFFF]">
                                        <input
                                          type="checkbox"
                                          checked={col.isVerticalHeader === true}
                                          onChange={(e) => {
                                            const checked = e.target.checked;
                                            const nextCols = [...tableMetrics.columns];
                                            nextCols[index] = {
                                              ...col,
                                              isVerticalHeader: checked,
                                              verticalHeaderDirection: checked
                                                ? (col.verticalHeaderDirection || config.tableConfig?.verticalHeaderDirection || 'normal')
                                                : undefined,
                                            };
                                            updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                          }}
                                          className="w-3.5 h-3.5 accent-[#3156C9] dark:accent-[#00D878]"
                                        />
                                        <span>عنوان عمودي (مائل)</span>
                                      </label>

                                      <div className="flex items-center gap-1">
                                        <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">المحاذاة:</span>
                                        <select
                                          value={col.align || 'center'}
                                          onChange={(e) => {
                                            const alg = e.target.value as 'right' | 'center' | 'left';
                                            const nextCols = [...tableMetrics.columns];
                                            nextCols[index] = { ...col, align: alg };
                                            updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                          }}
                                          className="h-6 px-1 text-[10px] font-bold bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] rounded"
                                        >
                                          <option value="right">يمين</option>
                                          <option value="center">وسط</option>
                                          <option value="left">يسار</option>
                                        </select>
                                      </div>
                                    </div>

                                    {col.isVerticalHeader && (
                                      <div className="flex items-center gap-2 p-2 bg-[#F1F5F9] dark:bg-[#0D0D0D] rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
                                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">اتجاه الميل:</span>
                                        <div className="flex items-center gap-3">
                                          <label className="flex items-center gap-1 cursor-pointer text-[10px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                            <input
                                              type="radio"
                                              name={`admin-col-dir-${col.id}`}
                                              checked={(col.verticalHeaderDirection || config.tableConfig?.verticalHeaderDirection || 'normal') === 'normal'}
                                              onChange={() => {
                                                const nextCols = [...tableMetrics.columns];
                                                nextCols[index] = { ...col, verticalHeaderDirection: 'normal' };
                                                updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                              }}
                                              className="accent-[#3156C9] dark:accent-[#00D878]"
                                            />
                                            <span>الاتجاه الأول (افتراضي)</span>
                                          </label>
                                          <label className="flex items-center gap-1 cursor-pointer text-[10px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                            <input
                                              type="radio"
                                              name={`admin-col-dir-${col.id}`}
                                              checked={(col.verticalHeaderDirection || config.tableConfig?.verticalHeaderDirection || 'normal') === 'opposite'}
                                              onChange={() => {
                                                const nextCols = [...tableMetrics.columns];
                                                nextCols[index] = { ...col, verticalHeaderDirection: 'opposite' };
                                                updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                                              }}
                                              className="accent-[#3156C9] dark:accent-[#00D878]"
                                            />
                                            <span>الاتجاه الثاني (المعاكس)</span>
                                          </label>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}

                          {/* Add Column Button */}
                          <button
                            type="button"
                            onClick={() => {
                              const newCol: StudentCardDynamicColumn = {
                                id: `col-${Date.now()}`,
                                dataSource: 'term1',
                                label: 'عمود جديد',
                                widthMm: 14,
                                isVerticalHeader: true,
                                align: 'center',
                              };
                              const nextCols = [...tableMetrics.columns, newCol];
                              updateTableConfig((prev) => ({ ...prev, columns: nextCols }));
                            }}
                            className="w-full py-2 px-3 rounded-lg border-2 border-dashed border-[#3156C9]/40 hover:border-[#3156C9] dark:border-[#00D878]/40 dark:hover:border-[#00D878] bg-[#3156C9]/5 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                            <span>إضافة عمود جديد للجدول</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 1B: إدارة صفوف الجدول الأفقية (إضافة / تعديل / حذف / ترتيب / ارتفاع) */}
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
                            تحكم بصفوف المواد والصفوف المخصصة داخل البطاقة دون المساس ببيانات المواد الأصلية
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              updateTableConfig((prev) => ({
                                ...prev,
                                rows: undefined,
                                rowsScopeClassId: undefined,
                                customRowHeightsMm: undefined,
                              }));
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] border border-transparent dark:border-[#242424] cursor-pointer"
                          >
                            إعادة تعيين الافتراضي
                          </button>
                        </div>

                        {(() => {
                          const buildEditableRows = (
                            prevTable: StudentCardTableConfig
                          ): StudentCardDynamicRow[] => {
                            if (Array.isArray(prevTable.rows)) {
                              const subjectIds = new Set(effectiveDesignerSubjects.map((s) => s.id));
                              const scopeMatches =
                                !prevTable.rowsScopeClassId ||
                                !effectiveDesignerClassId ||
                                prevTable.rowsScopeClassId === effectiveDesignerClassId ||
                                prevTable.rows.some(
                                  (r) => r.rowType === 'subject' && r.subjectId && subjectIds.has(r.subjectId)
                                );
                              if (scopeMatches) {
                                return prevTable.rows.map((r) => ({ ...r }));
                              }
                            }
                            return effectiveDesignerRows.map((r) => ({
                              id: r.id,
                              rowType: r.rowType,
                              ...(r.subjectId ? { subjectId: r.subjectId } : {}),
                              ...(r.subject?.name ? { subjectName: r.subject.name } : {}),
                              label: r.label,
                              ...(r.heightMm !== undefined && r.heightMm !== null
                                ? { heightMm: r.heightMm }
                                : {}),
                              ...(r.bgColor ? { bgColor: r.bgColor } : {}),
                              ...(r.textColor ? { textColor: r.textColor } : {}),
                              ...(r.customCells ? { customCells: { ...r.customCells } } : {}),
                            }));
                          };

                          const mutateRows = (
                            mutator: (
                              rows: StudentCardDynamicRow[],
                              prevTable: StudentCardTableConfig
                            ) => {
                              rows: StudentCardDynamicRow[];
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
                                rowsScopeClassId:
                                  effectiveDesignerClassId || prevTable.rowsScopeClassId,
                                ...(result.customRowHeightsMm !== undefined
                                  ? { customRowHeightsMm: result.customRowHeightsMm }
                                  : {}),
                              };
                            }, recordUndo);
                          };

                          return (
                            <div className="flex flex-col gap-2.5">
                              {effectiveDesignerRows.length === 0 ? (
                                <div className="p-3 rounded-md border border-dashed border-[#CBD5E1] dark:border-[#242424] text-center text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                  لا توجد صفوف في الجدول حالياً. يمكنك إضافة صف جديد أو إعادة تعيين الافتراضي.
                                </div>
                              ) : (
                                effectiveDesignerRows.map((row, index) => {
                                  const effectiveHeightMm =
                                    Math.round((tableMetrics.rowHeightsMm[index] ?? 7) * 10) / 10;
                                  const hasCustomHeight =
                                    (typeof row.heightMm === 'number' && Number.isFinite(row.heightMm)) ||
                                    typeof config.tableConfig?.customRowHeightsMm?.[row.id] === 'number';
                                  const displayedHeightMm =
                                    typeof row.heightMm === 'number' && Number.isFinite(row.heightMm)
                                      ? row.heightMm
                                      : typeof config.tableConfig?.customRowHeightsMm?.[row.id] === 'number'
                                      ? config.tableConfig.customRowHeightsMm[row.id]
                                      : effectiveHeightMm;

                                  return (
                                    <div
                                      key={row.id}
                                      className="p-2 rounded-md border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] flex flex-col gap-2"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#151515] text-slate-700 dark:text-[#A3A3A3] shrink-0">
                                            #{index + 1}
                                          </span>
                                          <input
                                            type="text"
                                            value={row.label}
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
                                            placeholder="اسم الصف الظاهر في البطاقة"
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
                                            className="w-6 h-6 flex items-center justify-center rounded bg-rose-100 hover:bg-rose-200 dark:bg-[#E35D6A]/10 dark:hover:bg-[#E35D6A]/20 text-rose-700 dark:text-[#E35D6A] cursor-pointer"
                                            title="حذف الصف من الجدول"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424] text-[11px]">
                                        <div className="flex flex-col gap-1">
                                          <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">نوع الصف</span>
                                          <select
                                            value={row.rowType}
                                            onChange={(e) => {
                                              const nextType = e.target.value as 'subject' | 'custom';
                                              mutateRows((nextRows) => {
                                                const cur = nextRows[index];
                                                if (!cur) return { rows: nextRows };
                                                if (nextType === 'subject') {
                                                  const fallbackSubj =
                                                    effectiveDesignerSubjects.find(
                                                      (s) => s.id === cur.subjectId
                                                    ) || effectiveDesignerSubjects[0];
                                                  nextRows[index] = {
                                                    ...cur,
                                                    rowType: 'subject',
                                                    subjectId: fallbackSubj?.id,
                                                    subjectName: fallbackSubj?.name,
                                                    label:
                                                      cur.label && cur.label !== 'صف مخصص'
                                                        ? cur.label
                                                        : fallbackSubj?.name || cur.label,
                                                  };
                                                } else {
                                                  nextRows[index] = {
                                                    ...cur,
                                                    rowType: 'custom',
                                                    subjectId: undefined,
                                                    subjectName: undefined,
                                                  };
                                                }
                                                return { rows: nextRows };
                                              });
                                            }}
                                            className="h-7 px-1.5 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                          >
                                            <option value="subject">مادة دراسية (مرتبط بالدرجات)</option>
                                            <option value="custom">صف مخصص / فارغ</option>
                                          </select>
                                        </div>

                                        {row.rowType === 'subject' ? (
                                          <div className="flex flex-col gap-1">
                                            <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">المادة المرتبطة</span>
                                            <select
                                              value={row.subjectId || ''}
                                              onChange={(e) => {
                                                const nextSubjId = e.target.value;
                                                const subj = effectiveDesignerSubjects.find(
                                                  (s) => s.id === nextSubjId
                                                );
                                                mutateRows((nextRows) => {
                                                  const cur = nextRows[index];
                                                  if (!cur) return { rows: nextRows };
                                                  const oldSubj = effectiveDesignerSubjects.find(
                                                    (s) => s.id === cur.subjectId
                                                  );
                                                  const shouldUpdateLabel =
                                                    !cur.label ||
                                                    cur.label === oldSubj?.name ||
                                                    cur.label === cur.subjectName;
                                                  nextRows[index] = {
                                                    ...cur,
                                                    subjectId: nextSubjId || undefined,
                                                    subjectName: subj?.name,
                                                    label:
                                                      shouldUpdateLabel && subj
                                                        ? subj.name
                                                        : cur.label,
                                                  };
                                                  return { rows: nextRows };
                                                });
                                              }}
                                              className="h-7 px-1.5 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                            >
                                              {effectiveDesignerSubjects.length === 0 ? (
                                                <option value="">(لا توجد مواد)</option>
                                              ) : (
                                                effectiveDesignerSubjects.map((s) => (
                                                  <option key={s.id} value={s.id}>
                                                    {s.name}
                                                  </option>
                                                ))
                                              )}
                                            </select>
                                          </div>
                                        ) : (
                                          <div className="flex flex-col gap-1">
                                            <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">وضع البيانات</span>
                                            <div className="h-7 px-2 flex items-center text-[10px] font-bold rounded bg-slate-100 dark:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3]">
                                              نصوص / خلايا يدوية
                                            </div>
                                          </div>
                                        )}

                                        <div className="flex flex-col gap-1 col-span-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424]">
                                          <div className="flex items-center justify-between text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                                            <span>
                                              ارتفاع الصف (مم): {displayedHeightMm} مم{' '}
                                              {hasCustomHeight ? '(مخصص)' : '(تلقائي)'}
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
                                                    delete nextCustom[row.id];
                                                    if (row.subjectId) {
                                                      delete nextCustom[row.subjectId];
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
                                              min={3.5}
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
                                                  Math.max(3.5, Math.min(35, Math.round(parsed * 10) / 10));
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
                                                        [row.id]: rounded,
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
                                              min={3.5}
                                              max={35}
                                              step={0.5}
                                              value={displayedHeightMm}
                                              onChange={(e) => {
                                                const parsed = parseFloat(e.target.value);
                                                if (!Number.isFinite(parsed)) return;
                                                const clamped =
                                                  Math.max(3.5, Math.min(35, Math.round(parsed * 10) / 10));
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
                                                      [row.id]: clamped,
                                                    },
                                                  };
                                                });
                                              }}
                                              className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                            />
                                          </div>
                                        </div>

                                        {/* Custom cells editor for custom rows */}
                                        {row.rowType === 'custom' &&
                                          tableMetrics.columns.some(
                                            (c) => c.dataSource !== 'subject' && c.dataSource !== 'notes'
                                          ) && (
                                            <div className="col-span-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424] flex flex-col gap-1.5">
                                              <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                                قيم خلايا الصف المخصص:
                                              </span>
                                              <div className="grid grid-cols-2 gap-1.5">
                                                {tableMetrics.columns
                                                  .filter(
                                                    (c) =>
                                                      c.dataSource !== 'subject' &&
                                                      c.dataSource !== 'notes'
                                                  )
                                                  .map((colItem) => (
                                                    <div key={colItem.id} className="flex flex-col gap-0.5">
                                                      <span className="text-[9px] text-[#64748B] dark:text-[#A3A3A3] truncate">
                                                        {colItem.label}
                                                      </span>
                                                      <input
                                                        type="text"
                                                        value={
                                                          row.customCells?.[colItem.id] ??
                                                          row.customCells?.[colItem.dataSource] ??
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
                                                                [colItem.id]: cellText,
                                                              },
                                                            };
                                                            return { rows: nextRows };
                                                          });
                                                        }}
                                                        className="h-6 px-1.5 text-[10px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                                        placeholder="قيمة..."
                                                      />
                                                    </div>
                                                  ))}
                                              </div>
                                            </div>
                                          )}

                                        {/* Row background & text color */}
                                        <div className="col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-[#DCE3ED]/60 dark:border-[#242424]">
                                          <label className="flex items-center gap-1.5 text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                                            <span>الخلفية:</span>
                                            <input
                                              type="color"
                                              value={row.bgColor || '#FFFFFF'}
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
                                              value={row.textColor || '#0F172A'}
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
                                          {(row.bgColor || row.textColor) && (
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
                                      const usedSubjectIds = new Set(
                                        nextRows
                                          .filter((r) => r.rowType === 'subject' && r.subjectId)
                                          .map((r) => r.subjectId!)
                                      );
                                      const nextSubj =
                                        effectiveDesignerSubjects.find(
                                          (s) => !usedSubjectIds.has(s.id)
                                        ) || effectiveDesignerSubjects[0];
                                      const newRow: StudentCardDynamicRow = nextSubj
                                        ? {
                                            id: `row-subj-${nextSubj.id}-${Date.now()}`,
                                            rowType: 'subject',
                                            subjectId: nextSubj.id,
                                            subjectName: nextSubj.name,
                                            label: nextSubj.name,
                                          }
                                        : {
                                            id: `row-custom-${Date.now()}`,
                                            rowType: 'custom',
                                            label: 'صف جديد',
                                          };
                                      return { rows: [...nextRows, newRow] };
                                    });
                                  }}
                                  className="py-2 px-2 rounded-lg border-2 border-dashed border-[#3156C9]/40 hover:border-[#3156C9] dark:border-[#00D878]/40 dark:hover:border-[#00D878] bg-[#3156C9]/5 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>إضافة صف مادة</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    mutateRows((nextRows) => ({
                                      rows: [
                                        ...nextRows,
                                        {
                                          id: `row-custom-${Date.now()}`,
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

                  {/* Section 2: ارتفاع صف العناوين */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableHeaderSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>ارتفاع صف العناوين</span>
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
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                            الارتفاع المطلوب
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={8}
                              max={55}
                              step={0.5}
                              value={tableMetrics.desiredHeaderMm}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value);
                                if (!Number.isFinite(parsed)) return;
                                const clamped = Math.max(8, Math.min(55, parsed));
                                updateTableConfig((prev) => ({
                                  ...prev,
                                  headerRowHeightMm: Math.round(clamped * 10) / 10,
                                }));
                              }}
                              className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                            />
                            <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">مم</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateTableConfig((prev) => ({
                                  ...prev,
                                  headerRowHeightMm:
                                    DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig?.headerRowHeightMm ??
                                    DEFAULT_TABLE_HEADER_HEIGHT_MM,
                                }))
                              }
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] border border-transparent dark:border-[#242424] cursor-pointer"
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
                          onTouchStart={beginTableSliderDrag}
                          onTouchEnd={endTableSliderDrag}
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value);
                            updateTableConfig(
                              (prev) => ({
                                ...prev,
                                headerRowHeightMm: parsed,
                              }),
                              false
                            );
                          }}
                          className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                        />
                        {tableMetrics.isHeaderOverflowScaled && (
                          <p className="text-[10px] font-bold text-amber-700 dark:text-[#D69B42]">
                            تم تقييد ارتفاع العناوين إلى {tableMetrics.effectiveHeaderMm} مم للحفاظ على مساحة صفوف المواد.
                          </p>
                        )}

                        {/* Header Text Wrapping & Independent Font Size */}
                        <div className="pt-2 border-t border-[#DCE3ED]/70 dark:border-[#242424] flex flex-col gap-2">
                          <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                            <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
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

                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                حجم خط العناوين (مستقل)
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={5.5}
                                  max={12}
                                  step={0.5}
                                  value={config.tableConfig?.headerFontSizePt ?? 8}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    if (!Number.isFinite(parsed)) return;
                                    const clamped = Math.max(5.5, Math.min(12, parsed));
                                    updateTableConfig((prev) => ({
                                      ...prev,
                                      headerFontSizePt: Math.round(clamped * 10) / 10,
                                    }));
                                  }}
                                  className="w-12 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                />
                                <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">pt</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTableConfig((prev) => ({
                                      ...prev,
                                      headerFontSizePt: null,
                                    }))
                                  }
                                  className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] border border-transparent dark:border-[#242424] cursor-pointer"
                                >
                                  افتراضي
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={5.5}
                              max={12}
                              step={0.5}
                              value={config.tableConfig?.headerFontSizePt ?? 8}
                              onMouseDown={beginTableSliderDrag}
                              onMouseUp={endTableSliderDrag}
                              onTouchStart={beginTableSliderDrag}
                              onTouchEnd={endTableSliderDrag}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value);
                                updateTableConfig(
                                  (prev) => ({
                                    ...prev,
                                    headerFontSizePt: parsed,
                                  }),
                                  false
                                );
                              }}
                              className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                            />
                          </div>
                        </div>

                        <div className="pt-2 border-t border-[#DCE3ED]/70 dark:border-[#242424] flex flex-col gap-1.5">
                          <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                            الاتجاه الافتراضي لعناوين الأعمدة المائلة
                          </span>
                          <div className="flex items-center gap-4 text-[11px]">
                            <label className="flex items-center gap-1.5 cursor-pointer text-[#334155] dark:text-[#A3A3A3]">
                              <input
                                type="radio"
                                name="admin-table-vertical-direction"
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
                            <label className="flex items-center gap-1.5 cursor-pointer text-[#334155] dark:text-[#A3A3A3]">
                              <input
                                type="radio"
                                name="admin-table-vertical-direction"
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

                  {/* Section 3: ارتفاع صفوف المواد */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableRowsSectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>ارتفاع صفوف المواد</span>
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
                              updateTableConfig((prev) => ({
                                ...prev,
                                bodyRowHeightMode: 'auto',
                              }))
                            }
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                              tableMetrics.bodyMode === 'auto'
                                ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                            }`}
                          >
                            تلقائي (ملء المساحة)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const currentAvg =
                                tableMetrics.rowHeightsMm.length > 0
                                  ? Math.round(
                                      (tableMetrics.rowHeightsMm.reduce((a, b) => a + b, 0) /
                                        tableMetrics.rowHeightsMm.length) *
                                        10
                                    ) / 10
                                  : 7;
                              updateTableConfig((prev) => ({
                                ...prev,
                                bodyRowHeightMode: 'uniform',
                                uniformRowHeightMm: prev.uniformRowHeightMm ?? currentAvg,
                              }));
                            }}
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
                            يتم توزيع المساحة الوسطى المتبقية ({tableMetrics.middleZoneHeightMm} مم) تلقائياً وبشكل متوازن على جميع الصفوف ({effectiveDesignerRows.length} صف).
                          </p>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                ارتفاع الصف الموحّد
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={3.5}
                                  max={30}
                                  step={0.5}
                                  value={
                                    config.tableConfig?.uniformRowHeightMm ??
                                    Math.round((tableMetrics.rowHeightsMm[0] ?? 7) * 10) / 10
                                  }
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    if (!Number.isFinite(parsed)) return;
                                    const clamped = Math.max(3.5, Math.min(30, parsed));
                                    updateTableConfig((prev) => ({
                                      ...prev,
                                      bodyRowHeightMode: 'uniform',
                                      uniformRowHeightMm: Math.round(clamped * 10) / 10,
                                    }));
                                  }}
                                  className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                />
                                <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">مم</span>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={3.5}
                              max={30}
                              step={0.5}
                              value={
                                config.tableConfig?.uniformRowHeightMm ??
                                Math.round((tableMetrics.rowHeightsMm[0] ?? 7) * 10) / 10
                              }
                              onMouseDown={beginTableSliderDrag}
                              onMouseUp={endTableSliderDrag}
                              onTouchStart={beginTableSliderDrag}
                              onTouchEnd={endTableSliderDrag}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value);
                                updateTableConfig(
                                  (prev) => ({
                                    ...prev,
                                    bodyRowHeightMode: 'uniform',
                                    uniformRowHeightMm: parsed,
                                  }),
                                  false
                                );
                              }}
                              className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                            />
                          </div>
                        )}

                        {tableMetrics.isRowHeightOverflowScaled && (
                          <div className="px-2 py-1.5 rounded-md bg-amber-50 dark:bg-[#D69B42]/10 border border-amber-300 dark:border-[#D69B42]/30 text-[10px] font-bold text-amber-800 dark:text-[#D69B42]">
                            تمت موازنة ارتفاعات الصفوف تلقائياً حتى لا يتجاوز الجدول حدود المنطقة الوسطى.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section 4: إعدادات متقدمة للصفوف (تحكم فردي اختياري) */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTableAdvancedRowsOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                    >
                      <span>إعدادات متقدمة للصفوف (فردي)</span>
                      <div className="flex items-center gap-1.5">
                        {Object.keys(config.tableConfig?.customRowHeightsMm || {}).length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#3156C9]/15 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878] text-[9px] font-black">
                            {Object.keys(config.tableConfig?.customRowHeightsMm || {}).length} مخصص
                          </span>
                        )}
                        {tableAdvancedRowsOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        )}
                      </div>
                    </button>

                    {tableAdvancedRowsOpen && (
                      <div className="p-2.5 flex flex-col gap-2">
                        {effectiveDesignerRows.length === 0 ? (
                          <p className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                            لا توجد صفوف في الجدول حالياً.
                          </p>
                        ) : (
                          <>
                            <div className="flex flex-col gap-1">
                              <label className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                اختر الصف لتخصيص ارتفاعه:
                              </label>
                              <select
                                value={selectedCustomRowSubjectId}
                                onChange={(e) => setSelectedCustomRowSubjectId(e.target.value)}
                                className="w-full h-8 px-2 text-xs font-bold bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF]"
                              >
                                {effectiveDesignerRows.map((rowItem, i) => {
                                  const hasCustom =
                                    typeof rowItem.heightMm === 'number' ||
                                    typeof config.tableConfig?.customRowHeightsMm?.[rowItem.id] ===
                                      'number';
                                  return (
                                    <option key={rowItem.id} value={rowItem.id}>
                                      {i + 1}. {rowItem.label} {hasCustom ? '(مخصص)' : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            {selectedCustomRowSubjectId && (
                              <div className="flex flex-col gap-1.5">
                                {(() => {
                                  const rowIdx = effectiveDesignerRows.findIndex(
                                    (r) => r.id === selectedCustomRowSubjectId
                                  );
                                  const selectedRowObj =
                                    rowIdx >= 0 ? effectiveDesignerRows[rowIdx] : undefined;
                                  const currentRowMm =
                                    selectedRowObj?.heightMm ??
                                    config.tableConfig?.customRowHeightsMm?.[
                                      selectedCustomRowSubjectId
                                    ] ??
                                    Math.round((tableMetrics.rowHeightsMm[rowIdx] ?? 7) * 10) / 10;
                                  const isOverridden =
                                    typeof selectedRowObj?.heightMm === 'number' ||
                                    typeof config.tableConfig?.customRowHeightsMm?.[
                                      selectedCustomRowSubjectId
                                    ] === 'number';
                                  const syncRowHeight = (heightVal: number | null, recordUndo: boolean) => {
                                    updateTableConfig(
                                      (prev) => {
                                        const nextCustom = {
                                          ...(prev.customRowHeightsMm || {}),
                                        };
                                        if (heightVal === null) {
                                          delete nextCustom[selectedCustomRowSubjectId];
                                          if (selectedRowObj?.subjectId) {
                                            delete nextCustom[selectedRowObj.subjectId];
                                          }
                                        } else {
                                          nextCustom[selectedCustomRowSubjectId] = heightVal;
                                        }
                                        const nextRows = Array.isArray(prev.rows)
                                          ? prev.rows.map((r) => {
                                              if (r.id !== selectedCustomRowSubjectId) return r;
                                              if (heightVal === null) {
                                                const copy = { ...r };
                                                delete copy.heightMm;
                                                return copy;
                                              }
                                              return { ...r, heightMm: heightVal };
                                            })
                                          : prev.rows;
                                        return {
                                          ...prev,
                                          rows: nextRows,
                                          customRowHeightsMm:
                                            Object.keys(nextCustom).length > 0
                                              ? nextCustom
                                              : undefined,
                                        };
                                      },
                                      recordUndo
                                    );
                                  };
                                  return (
                                    <>
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                          ارتفاع الصف المختار
                                        </span>
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="number"
                                            min={3.5}
                                            max={35}
                                            step={0.5}
                                            value={currentRowMm}
                                            onChange={(e) => {
                                              const parsed = parseFloat(e.target.value);
                                              if (!Number.isFinite(parsed)) return;
                                              const clamped = Math.max(3.5, Math.min(35, parsed));
                                              syncRowHeight(Math.round(clamped * 10) / 10, true);
                                            }}
                                            className="w-14 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                          />
                                          <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">مم</span>
                                        </div>
                                      </div>
                                      <input
                                        type="range"
                                        min={3.5}
                                        max={35}
                                        step={0.5}
                                        value={currentRowMm}
                                        onMouseDown={beginTableSliderDrag}
                                        onMouseUp={endTableSliderDrag}
                                        onTouchStart={beginTableSliderDrag}
                                        onTouchEnd={endTableSliderDrag}
                                        onChange={(e) => {
                                          const parsed = parseFloat(e.target.value);
                                          if (!Number.isFinite(parsed)) return;
                                          syncRowHeight(parsed, false);
                                        }}
                                        className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                                      />
                                      <div className="flex items-center justify-between gap-2 pt-1">
                                        {isOverridden && (
                                          <button
                                            type="button"
                                            onClick={() => syncRowHeight(null, true)}
                                            className="px-2 py-1 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] border border-transparent dark:border-[#242424] cursor-pointer"
                                          >
                                            إلغاء تخصيص هذا الصف
                                          </button>
                                        )}
                                        {(Object.keys(config.tableConfig?.customRowHeightsMm || {})
                                          .length > 0 ||
                                          effectiveDesignerRows.some(
                                            (r) => typeof r.heightMm === 'number'
                                          )) && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateTableConfig((prev) => ({
                                                ...prev,
                                                rows: Array.isArray(prev.rows)
                                                  ? prev.rows.map((r) => {
                                                      const copy = { ...r };
                                                      delete copy.heightMm;
                                                      return copy;
                                                    })
                                                  : prev.rows,
                                                customRowHeightsMm: undefined,
                                              }))
                                            }
                                            className="px-2 py-1 rounded text-[10px] font-bold bg-rose-100 dark:bg-[#E35D6A]/10 dark:hover:bg-[#E35D6A]/20 text-rose-700 dark:text-[#E35D6A] cursor-pointer mr-auto"
                                          >
                                            إعادة جميع الصفوف للوضع الموحّد
                                          </button>
                                        )}
                                      </div>
                                    </>
                                  );
                                })()}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section 5: الخطوط وحجم النص داخل الجدول */}
                  <div className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] overflow-visible">
                    <button
                      type="button"
                      onClick={() => setTableTypographySectionOpen((v) => !v)}
                      className="w-full px-2.5 py-2 bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-between text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer rounded-t-lg"
                    >
                      <span>الخطوط وحجم النص داخل الجدول</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] max-w-[110px] truncate">
                          {config.tableConfig?.tableFontFamily || 'خط النظام الافتراضي'}
                        </span>
                        {tableTypographySectionOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
                        )}
                      </div>
                    </button>

                    {tableTypographySectionOpen && (
                      <div className="p-2.5 flex flex-col gap-3">
                        {/* Table Installed Device Font Picker */}
                        <div ref={tableFontPickerRef} className="relative">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                              نوع خط الجدول ({deviceFonts.length} خط مثبت)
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
                                  className="text-[10px] font-bold text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer"
                                >
                                  افتراضي
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => loadFonts(true)}
                                disabled={isLoadingFonts}
                                className="text-[10px] font-bold text-[#3156C9] dark:text-[#00D878] hover:underline flex items-center gap-1 cursor-pointer"
                                title="إعادة فحص الخطوط المثبتة على الجهاز"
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
                            className="w-full h-8 px-2.5 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg flex items-center justify-between text-xs text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer hover:border-[#2785F5] dark:hover:border-[#00D878]"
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
                            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] shrink-0" />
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
                                  placeholder="ابحث في خطوط الجهاز المثبتة..."
                                  className="w-full h-8 pr-8 pl-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878]"
                                />
                              </div>
                              <div className="max-h-52 overflow-y-auto flex flex-col gap-0.5">
                                {isLoadingFonts ? (
                                  <div className="py-3 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
                                    جاري فحص خطوط الجهاز...
                                  </div>
                                ) : filteredTableFonts.length === 0 ? (
                                  <div className="py-3 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
                                    لا توجد نتائج مطابقة
                                  </div>
                                ) : (
                                  filteredTableFonts.map((fontName) => {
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
                                        className={`w-full px-2.5 py-1.5 rounded-lg text-right flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                                          active
                                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                                            : 'hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF]'
                                        }`}
                                      >
                                        <span
                                          className="truncate text-xs"
                                          style={{
                                            fontFamily: buildElementFontFamilyCss(fontName),
                                          }}
                                        >
                                          {fontName}
                                        </span>
                                        <span
                                          className={`text-[11px] shrink-0 ${
                                            active
                                              ? 'text-white/90 dark:text-black/80'
                                              : 'text-[#64748B] dark:text-[#A3A3A3]'
                                          }`}
                                          style={{
                                            fontFamily: buildElementFontFamilyCss(fontName),
                                          }}
                                        >
                                          أبجد ١٢٣
                                        </span>
                                      </button>
                                    );
                                  })
                                )}
                              </div>
                            </MotionDropdown>
                          )}
                          </AnimatePresence>
                        </div>

                        {/* General Table Font Size Control */}
                        <div className="p-2 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-[#1E293B] dark:text-[#FFFFFF]">
                              الحجم العام لنص الجدول
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={5.5}
                                max={14}
                                step={0.5}
                                value={config.tableConfig?.tableBaseFontSizePt ?? 8}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  if (!Number.isFinite(parsed)) return;
                                  const clamped = Math.max(5.5, Math.min(14, Math.round(parsed * 10) / 10));
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    tableBaseFontSizePt: clamped,
                                    headerFontSizePt: null,
                                    subjectFontSizePt: null,
                                    gradeFontSizePt: null,
                                    notesFontSizePt: null,
                                  }));
                                }}
                                className="w-12 h-6 px-1 text-[11px] font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                              />
                              <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">pt</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateTableConfig((prev) => ({
                                    ...prev,
                                    tableBaseFontSizePt: null,
                                    headerFontSizePt: null,
                                    subjectFontSizePt: null,
                                    gradeFontSizePt: null,
                                    notesFontSizePt: null,
                                  }))
                                }
                                className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] border border-transparent dark:border-[#242424] cursor-pointer"
                              >
                                افتراضي
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={5.5}
                            max={14}
                            step={0.5}
                            value={config.tableConfig?.tableBaseFontSizePt ?? 8}
                            onMouseDown={beginTableSliderDrag}
                            onMouseUp={endTableSliderDrag}
                            onTouchStart={beginTableSliderDrag}
                            onTouchEnd={endTableSliderDrag}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              updateTableConfig(
                                (prev) => ({
                                  ...prev,
                                  tableBaseFontSizePt: parsed,
                                  headerFontSizePt: null,
                                  subjectFontSizePt: null,
                                  gradeFontSizePt: null,
                                  notesFontSizePt: null,
                                }),
                                false
                              );
                            }}
                            className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                          />
                        </div>

                        {/* Per-section Independent Font Size Controls */}
                        <div className="flex flex-col gap-2 pt-1">
                          <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                            تخصيص حجم كل قسم بشكل مستقل (pt):
                          </span>

                          {(
                            [
                              {
                                key: 'subjectFontSizePt' as const,
                                label: 'حجم خط أسماء المواد',
                                min: 5.5,
                                max: 16,
                                fallbackVal: config.tableConfig?.tableBaseFontSizePt ?? 8,
                              },
                              {
                                key: 'gradeFontSizePt' as const,
                                label: 'حجم خط الدرجات داخل الخلايا',
                                min: 5.5,
                                max: 16,
                                fallbackVal: config.tableConfig?.tableBaseFontSizePt ?? 8,
                              },
                              {
                                key: 'notesFontSizePt' as const,
                                label: 'حجم خط الملاحظات',
                                min: 5.5,
                                max: 16,
                                fallbackVal: config.tableConfig?.tableBaseFontSizePt ?? 8,
                              },
                              {
                                key: 'headerFontSizePt' as const,
                                label: 'حجم خط صف العناوين',
                                min: 5.5,
                                max: 14,
                                fallbackVal: config.tableConfig?.tableBaseFontSizePt ?? 8,
                              },
                            ] as const
                          ).map((item) => {
                            const explicitVal = config.tableConfig?.[item.key];
                            const effectiveVal = explicitVal ?? item.fallbackVal;
                            const isCustom = typeof explicitVal === 'number' && Number.isFinite(explicitVal);
                            return (
                              <div key={item.key} className="flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#334155] dark:text-[#FFFFFF]">
                                    {item.label}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={item.min}
                                      max={item.max}
                                      step={0.5}
                                      value={effectiveVal}
                                      onChange={(e) => {
                                        const parsed = parseFloat(e.target.value);
                                        if (!Number.isFinite(parsed)) return;
                                        const clamped = Math.max(
                                          item.min,
                                          Math.min(item.max, Math.round(parsed * 10) / 10)
                                        );
                                        updateTableConfig((prev) => ({
                                          ...prev,
                                          [item.key]: clamped,
                                        }));
                                      }}
                                      className="w-12 h-6 px-1 text-[11px] font-mono font-bold text-center bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                    />
                                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">pt</span>
                                    {isCustom && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateTableConfig((prev) => ({
                                            ...prev,
                                            [item.key]: null,
                                          }))
                                        }
                                        className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 dark:bg-[#151515] dark:hover:bg-[#242424] text-slate-700 dark:text-[#FFFFFF] border border-transparent dark:border-[#242424] cursor-pointer"
                                        title="العودة للحجم العام"
                                      >
                                        عام
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <input
                                  type="range"
                                  min={item.min}
                                  max={item.max}
                                  step={0.5}
                                  value={effectiveVal}
                                  onMouseDown={beginTableSliderDrag}
                                  onMouseUp={endTableSliderDrag}
                                  onTouchStart={beginTableSliderDrag}
                                  onTouchEnd={endTableSliderDrag}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    updateTableConfig(
                                      (prev) => ({
                                        ...prev,
                                        [item.key]: parsed,
                                      }),
                                      false
                                    );
                                  }}
                                  className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer h-1.5"
                                />
                              </div>
                            );
                          })}
                        </div>

                        {/* Result Rows Independent Formatting Controls (1st & 2nd Round) */}
                        <div className="flex flex-col gap-3 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
                          <span className="text-[11px] font-black text-[#1E293B] dark:text-[#FFFFFF]">
                            تنسيق صفوف النتائج (الدور الأول والثاني):
                          </span>

                          {(
                            [
                              {
                                key: 'result1stRoundTypography' as const,
                                title: 'نتيجة الدور الأول',
                              },
                              {
                                key: 'result2ndRoundTypography' as const,
                                title: 'نتيجة الدور الثاني',
                              },
                            ] as const
                          ).map((resItem) => {
                            const typo = config.tableConfig?.[resItem.key] || {};
                            const fontFam = typo.fontFamily || '';
                            const fontSz = typeof typo.fontSizePt === 'number' && Number.isFinite(typo.fontSizePt) ? typo.fontSizePt : (config.tableConfig?.tableBaseFontSizePt ?? 12);
                            const fontSt = typo.fontStyle || 'bold';
                            const fontCol = typo.textColor || '#0F172A';

                            return (
                              <div key={resItem.key} className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-black text-[#334155] dark:text-[#FFFFFF]">
                                    {resItem.title}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateTableConfig((prev) => ({
                                        ...prev,
                                        [resItem.key]: {
                                          fontFamily: null,
                                          fontSizePt: null,
                                          fontStyle: 'bold',
                                          textColor: '#0F172A',
                                        },
                                      }));
                                    }}
                                    className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 dark:bg-[#151515] text-slate-700 dark:text-[#FFFFFF] cursor-pointer"
                                  >
                                    إعادة ضبط
                                  </button>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {/* Font Family selector */}
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                                      نوع الخط
                                    </label>
                                    <select
                                      value={fontFam}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        updateTableConfig((prev) => ({
                                          ...prev,
                                          [resItem.key]: {
                                            ...(prev[resItem.key] || {}),
                                            fontFamily: val || null,
                                          },
                                        }));
                                      }}
                                      className="w-full h-7 px-2 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                    >
                                      <option value="">(الافتراضي للجدول)</option>
                                      {deviceFonts.map((f) => (
                                        <option key={f} value={f}>{f}</option>
                                      ))}
                                    </select>
                                  </div>

                                  {/* Font Size pt */}
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                                      الحجم (pt)
                                    </label>
                                    <input
                                      type="number"
                                      min={6}
                                      max={16}
                                      step={0.5}
                                      value={fontSz}
                                      onChange={(e) => {
                                        const parsed = parseFloat(e.target.value);
                                        if (!Number.isFinite(parsed)) return;
                                        updateTableConfig((prev) => ({
                                          ...prev,
                                          [resItem.key]: {
                                            ...(prev[resItem.key] || {}),
                                            fontSizePt: parsed,
                                          },
                                        }));
                                      }}
                                      className="w-full h-7 px-2 text-[11px] font-mono font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF] text-center"
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {/* Font Style */}
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                                      النمط
                                    </label>
                                    <select
                                      value={fontSt}
                                      onChange={(e) => {
                                        const val = e.target.value as any;
                                        updateTableConfig((prev) => ({
                                          ...prev,
                                          [resItem.key]: {
                                            ...(prev[resItem.key] || {}),
                                            fontStyle: val,
                                          },
                                        }));
                                      }}
                                      className="w-full h-7 px-2 text-[11px] font-bold bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                                    >
                                      <option value="normal">عادي</option>
                                      <option value="bold">عريض</option>
                                      <option value="italic">مائل</option>
                                      <option value="bold-italic">عريض ومائل</option>
                                    </select>
                                  </div>

                                  {/* Text Color */}
                                  <div>
                                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                                      لون الخط
                                    </label>
                                    <div className="flex items-center gap-1.5 h-7">
                                      <input
                                        type="color"
                                        value={fontCol}
                                        onChange={(e) => {
                                          const colorVal = e.target.value;
                                          updateTableConfig((prev) => ({
                                            ...prev,
                                            [resItem.key]: {
                                              ...(prev[resItem.key] || {}),
                                              textColor: colorVal,
                                            },
                                          }));
                                        }}
                                        className="w-8 h-7 rounded border border-slate-300 dark:border-[#242424] cursor-pointer p-0 bg-transparent"
                                      />
                                      <span className="text-[10px] font-mono font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                        {fontCol}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {selectedElement ? (
            <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-4">
              {/* Element Header & Quick Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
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
                    className="p-2 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#151515] dark:hover:bg-[#242424] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer"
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
                  <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] ml-1">
                    الترتيب:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('front')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#151515] dark:hover:bg-[#242424] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] text-[#475569] dark:text-[#A3A3A3] cursor-pointer"
                    title="إحضار إلى المقدمة"
                  >
                    <ChevronsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('forward')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#151515] dark:hover:bg-[#242424] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] text-[#475569] dark:text-[#A3A3A3] cursor-pointer"
                    title="تقديم طبقة للأمام"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('backward')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#151515] dark:hover:bg-[#242424] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] text-[#475569] dark:text-[#A3A3A3] cursor-pointer"
                    title="تأخير طبقة للخلف"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeLayer('back')}
                    className="p-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#151515] dark:hover:bg-[#242424] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] text-[#475569] dark:text-[#A3A3A3] cursor-pointer"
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

              {/* Content Section */}
              {selectedElement.type === 'text' && (
                <div className="flex flex-col gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                      محرر النص المركب (متعدد الأسطر)
                    </label>
                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                      استخدم Enter لسطر جديد
                    </span>
                  </div>

                  <textarea
                    ref={textEditorRef}
                    rows={4}
                    dir={selectedElement.direction || 'rtl'}
                    value={selectedElement.text || ''}
                    placeholder="اكتب النص هنا، واضغط على أي متغير بالأسفل لإدراجه في موضع المؤشر..."
                    onChange={(e) => updateSelectedElement({ text: e.target.value })}
                    className="w-full p-2.5 text-xs leading-relaxed bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878]"
                  />

                  {/* Dynamic Inline Variable Insert Buttons */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                      إدراج بيان ديناميكي داخل النص (عند موضع المؤشر):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {DYNAMIC_FIELD_METADATA.map((item) => (
                        <button
                          key={item.field}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleInsertDynamicTokenIntoText(item.field)}
                          className="px-2 py-1 rounded-md bg-white hover:bg-[#3156C9] dark:bg-[#151515] dark:hover:bg-[#00D878] text-[#1E293B] hover:text-white dark:text-[#FFFFFF] dark:hover:text-black border border-[#DCE3ED] dark:border-[#242424] hover:border-[#3156C9] dark:hover:border-[#00D878] text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title={`إدراج {{${item.field}}} داخل النص`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Multi-line Resolved Preview */}
                  <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-2.5">
                    <span className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                      المعاينة الفعلية للنص بعد ربط البيانات:
                    </span>
                    <div
                      dir={selectedElement.direction || 'rtl'}
                      style={{
                        whiteSpace: 'pre-wrap',
                        textAlign: selectedElement.textAlign || 'right',
                      }}
                      className="text-xs font-bold text-[#3156C9] dark:text-[#00D878] leading-relaxed"
                    >
                      {resolveTextWithDynamicTokens(selectedElement.text || '', {
                        student,
                        academicYearName,
                        className,
                        sectionName,
                        settings,
                        adminStudentSequence: adminStudentSequence ?? 1,
                      }) || '—'}
                    </div>
                  </div>
                </div>
              )}

              {selectedElement.type === 'dynamic' && (
                <div className="flex flex-col gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <div>
                    <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                      الحقل المرتبط ببيانات الطالب / المدرسة
                    </label>
                    <select
                      value={selectedElement.dynamicField || 'studentName'}
                      onChange={(e) =>
                        updateSelectedElement({
                          dynamicField: e.target.value as StudentCardDynamicField,
                        })
                      }
                      className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] font-bold"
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
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        نص قبل القيمة (اختياري)
                      </label>
                      <input
                        type="text"
                        value={selectedElement.prefixLabel ?? ''}
                        placeholder="اختياري..."
                        onChange={(e) => updateSelectedElement({ prefixLabel: e.target.value })}
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        نص بعد القيمة (اختياري)
                      </label>
                      <input
                        type="text"
                        value={selectedElement.suffixLabel ?? ''}
                        placeholder="اختياري..."
                        onChange={(e) => updateSelectedElement({ suffixLabel: e.target.value })}
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </div>
                  </div>

                  <div className="text-[11px] text-[#475569] dark:text-[#A3A3A3] bg-white dark:bg-[#0D0D0D] px-2.5 py-1.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
                    <span className="font-bold">المعاينة الحالية: </span>
                    <span className="font-bold text-[#3156C9] dark:text-[#00D878]">
                      {`${selectedElement.prefixLabel ?? ''}${resolveStudentCardDynamicValue(
                        selectedElement.dynamicField,
                        {
                          student,
                          academicYearName,
                          className,
                          sectionName,
                          settings,
                          adminStudentSequence: adminStudentSequence ?? 1,
                        }
                      )}${selectedElement.suffixLabel ?? ''}`}
                    </span>
                  </div>
                </div>
              )}

              {selectedElement.type === 'logo' && (
                <div className="flex flex-col gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedElement.preserveAspectRatio !== false}
                      onChange={(e) =>
                        updateSelectedElement({ preserveAspectRatio: e.target.checked })
                      }
                      className="rounded accent-[#3156C9] dark:accent-[#00D878]"
                    />
                    <span>الحفاظ على نسبة أبعاد الشعار عند تغيير الحجم من الزوايا</span>
                  </label>

                  {settings.schoolLogo ? (
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#059669] dark:text-[#00D878]">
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
                <div className="flex flex-col gap-3 p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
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
                        className="w-full h-8 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        نمط الخط
                      </label>
                      <select
                        value={selectedElement.strokeStyle || 'solid'}
                        onChange={(e) =>
                          updateSelectedElement({
                            strokeStyle: e.target.value as 'solid' | 'dashed' | 'dotted',
                          })
                        }
                        className="w-full h-8 px-1.5 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF]"
                      >
                        <option value="solid">متصل</option>
                        <option value="dashed">متقطع</option>
                        <option value="dotted">منقط</option>
                      </select>
                    </div>
                    {(selectedElement.shapeKind === 'rect' || selectedElement.shapeKind === 'frame') && (
                      <div className="flex flex-col gap-1.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424] col-span-3">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                            استدارة الزوايا (Corner Radius): {selectedElement.borderRadius ?? 0}px
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={selectedElement.borderRadius ?? 0}
                            onChange={(e) =>
                              updateSelectedElement({
                                borderRadius: Math.max(0, Math.min(60, parseInt(e.target.value, 10) || 0)),
                              })
                            }
                            className="w-14 h-6 px-1 text-[11px] bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded font-mono text-center font-bold text-[#1E293B] dark:text-[#FFFFFF]"
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={60}
                          step={1}
                          value={selectedElement.borderRadius ?? 0}
                          onChange={(e) =>
                            updateSelectedElement({
                              borderRadius: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-full accent-[#3156C9] dark:accent-[#00D878] cursor-pointer"
                        />
                        <div className="flex items-center gap-1.5">
                          {[0, 4, 8, 12, 18, 25, 40].map((rad) => (
                            <button
                              key={rad}
                              type="button"
                              onClick={() => updateSelectedElement({ borderRadius: rad })}
                              className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                                (selectedElement.borderRadius ?? 0) === rad
                                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                  : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                              }`}
                            >
                              {rad === 0 ? 'حادة (0)' : `${rad}px`}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Independent Border / Stroke Settings */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                        لون الخط / الإطار وشفافيته (مستقل عن الخلفية)
                      </label>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">شفافية الإطار:</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round((selectedElement.strokeOpacity ?? 1) * 100)}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            const opacity = Number.isFinite(val) ? Math.max(0, Math.min(100, val)) / 100 : 1;
                            updateSelectedElement({ strokeOpacity: opacity });
                          }}
                          className="w-12 h-6 px-1 text-[10px] bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded font-mono text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                        <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">%</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={selectedElement.strokeColor || '#C5A15A'}
                        onChange={(e) => updateSelectedElement({ strokeColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
                      />
                      {['#C5A15A', '#000000', '#334155', '#1E3A8A', '#065F46', '#991B1B'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateSelectedElement({ strokeColor: c })}
                          className={`w-5 h-5 rounded border cursor-pointer ${
                            selectedElement.strokeColor === c
                              ? 'ring-2 ring-[#2785F5] border-white'
                              : 'border-[#DCE3ED] dark:border-[#242424]'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ strokeOpacity: 0 })}
                        className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                          (selectedElement.strokeOpacity ?? 1) === 0
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                            : 'bg-white dark:bg-[#0D0D0D] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                        }`}
                        title="جعل الإطار شفاف بالكامل (اخفاء الإطار)"
                      >
                        إطار شفاف
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round((selectedElement.strokeOpacity ?? 1) * 100)}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        const opacity = Number.isFinite(val) ? Math.max(0, Math.min(100, val)) / 100 : 1;
                        updateSelectedElement({ strokeOpacity: opacity });
                      }}
                      className="w-full accent-[#C5A15A] dark:accent-[#D69B42] cursor-pointer mt-1"
                      title="تحكم بنسبة شفافة الإطار (0% ظاهر بالكامل - 100% شفاف مخفي)"
                    />
                  </div>

                  {/* Background Fill Settings for Rectangles & Frames (Transparent / Solid / Gradient) */}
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

                    const updateGradient = (updates: Partial<StudentCardGradientConfig>) => {
                      updateSelectedElement({
                        fillMode: 'gradient',
                        fillGradient: {
                          ...activeGradient,
                          ...updates,
                        },
                      });
                    };

                    const updateStop = (index: number, patch: Partial<StudentCardGradientStop>) => {
                      const nextStops = activeGradient.stops.map((s, idx) =>
                        idx === index ? { ...s, ...patch } : s
                      );
                      updateGradient({ stops: nextStops });
                    };

                    const addGradientStop = () => {
                      if (activeGradient.stops.length >= 6) return;
                      const sorted = activeGradient.stops
                        .slice()
                        .sort((a, b) => a.position - b.position);
                      const lastColor = sorted[sorted.length - 1]?.color || '#C5A15A';
                      const nextStops = [
                        ...activeGradient.stops,
                        { color: lastColor, position: 50 },
                      ];
                      updateGradient({ stops: nextStops });
                    };

                    const removeGradientStop = (index: number) => {
                      if (activeGradient.stops.length <= 2) return;
                      const nextStops = activeGradient.stops.filter((_, idx) => idx !== index);
                      updateGradient({ stops: nextStops });
                    };

                    return (
                      <div className="flex flex-col gap-3 pt-2.5 border-t border-[#DCE3ED] dark:border-[#242424]">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                            خلفية المستطيل / الإطار
                          </label>
                          <div className="flex items-center gap-1 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedElement({
                                  fillMode: 'transparent',
                                  fillColor: 'transparent',
                                })
                              }
                              className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                effectiveFillMode === 'transparent'
                                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                                  : 'text-[#64748B] dark:text-[#A3A3A3]'
                              }`}
                            >
                              شفاف
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedElement({
                                  fillMode: 'solid',
                                  fillColor:
                                    selectedElement.fillColor &&
                                    selectedElement.fillColor !== 'transparent'
                                      ? selectedElement.fillColor
                                      : '#FAF7EF',
                                })
                              }
                              className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                effectiveFillMode === 'solid'
                                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                                  : 'text-[#64748B] dark:text-[#A3A3A3]'
                              }`}
                            >
                              لون واحد
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedElement({
                                  fillMode: 'gradient',
                                  fillGradient: activeGradient,
                                })
                              }
                              className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                effectiveFillMode === 'gradient'
                                  ? 'bg-[#C5A15A] dark:bg-[#D69B42] text-white dark:text-black'
                                  : 'text-[#64748B] dark:text-[#A3A3A3]'
                              }`}
                            >
                              تدرج لوني
                            </button>
                          </div>
                        </div>

                        {/* Solid Color Picker */}
                        {effectiveFillMode === 'solid' && (
                          <div className="flex items-center gap-2 bg-white dark:bg-[#0D0D0D] p-2 rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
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
                              className="w-7 h-7 rounded cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
                            />
                            <div className="flex items-center gap-1 flex-wrap">
                              {[
                                '#FFFFFF',
                                '#FAF7EF',
                                '#F1F5F9',
                                '#EFF6FF',
                                '#ECFDF5',
                                '#FEF2F2',
                                '#C5A15A',
                                '#1E3A8A',
                              ].map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() =>
                                    updateSelectedElement({
                                      fillMode: 'solid',
                                      fillColor: c,
                                    })
                                  }
                                  className={`w-5 h-5 rounded border cursor-pointer ${
                                    selectedElement.fillColor === c
                                      ? 'ring-2 ring-[#2785F5] border-white'
                                      : 'border-[#DCE3ED] dark:border-[#242424]'
                                  }`}
                                  style={{ backgroundColor: c }}
                                  title={c}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Linear Gradient Editor & Presets */}
                        {effectiveFillMode === 'gradient' && (
                          <div className="flex flex-col gap-3 bg-white dark:bg-[#0D0D0D] p-2.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
                            {/* Live Gradient Preview */}
                            <div>
                              <div className="flex items-center justify-between text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                                <span>معاينة التدرج الخطي</span>
                                <span className="font-mono">{activeGradient.angle}°</span>
                              </div>
                              <div
                                style={{
                                  height: '28px',
                                  width: '100%',
                                  borderRadius: `${Math.min(12, selectedElement.borderRadius ?? 4)}px`,
                                  backgroundImage: buildGradientCss(activeGradient),
                                  border: '1px solid rgba(148,163,184,0.4)',
                                }}
                              />
                            </div>

                            {/* Preset Gradients */}
                            <div>
                              <span className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1.5">
                                تدرجات لونية جاهزة (اختياري):
                              </span>
                              <div className="grid grid-cols-4 gap-1.5">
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
                                    className="flex flex-col items-center gap-1 p-1 rounded-md border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] dark:hover:border-[#00D878] bg-[#F8FAFC] dark:bg-[#080808] cursor-pointer transition-colors"
                                    title={preset.label}
                                  >
                                    <span
                                      className="w-full h-3.5 rounded-xs border border-black/10"
                                      style={{ backgroundImage: buildGradientCss(preset.gradient) }}
                                    />
                                    <span className="text-[9px] font-bold text-[#334155] dark:text-[#FFFFFF] truncate w-full text-center">
                                      {preset.label}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Gradient Angle / Direction */}
                            <div className="flex flex-col gap-1.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                  اتجاه التدرج الخطي (الزاوية):
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={360}
                                  value={activeGradient.angle}
                                  onChange={(e) =>
                                    updateGradient({
                                      angle: Math.max(
                                        0,
                                        Math.min(360, parseInt(e.target.value, 10) || 0)
                                      ),
                                    })
                                  }
                                  className="w-16 h-6 px-1.5 text-[11px] bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded font-mono text-center text-[#1E293B] dark:text-[#FFFFFF]"
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={360}
                                step={5}
                                value={activeGradient.angle}
                                onChange={(e) =>
                                  updateGradient({ angle: parseInt(e.target.value, 10) || 0 })
                                }
                                className="w-full accent-[#C5A15A] dark:accent-[#D69B42] cursor-pointer"
                              />
                              <div className="grid grid-cols-6 gap-1">
                                {[
                                  { deg: 90, label: 'يمين →' },
                                  { deg: 270, label: '← يسار' },
                                  { deg: 180, label: 'أسفل ↓' },
                                  { deg: 0, label: 'أعلى ↑' },
                                  { deg: 135, label: 'قطري ↘' },
                                  { deg: 45, label: 'قطري ↗' },
                                ].map((dir) => (
                                  <button
                                    key={dir.deg}
                                    type="button"
                                    onClick={() => updateGradient({ angle: dir.deg })}
                                    className={`py-1 rounded text-[9px] font-bold border cursor-pointer ${
                                      activeGradient.angle === dir.deg
                                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                                        : 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                                    }`}
                                  >
                                    {dir.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Custom Color Stops + Positions */}
                            <div className="flex flex-col gap-2 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                  ألوان التدرج ومواقعها ({activeGradient.stops.length}/6):
                                </span>
                                {activeGradient.stops.length < 6 && (
                                  <button
                                    type="button"
                                    onClick={addGradientStop}
                                    className="px-2 py-0.5 rounded bg-[#3156C9]/10 hover:bg-[#3156C9] dark:bg-[#00D878]/10 dark:hover:bg-[#00D878] text-[#3156C9] hover:text-white dark:text-[#00D878] dark:hover:text-black text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>إضافة لون</span>
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-col gap-1.5">
                                {activeGradient.stops.map((stop, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center gap-2 bg-[#F8FAFC] dark:bg-[#080808] p-1.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424]"
                                  >
                                    <span className="text-[10px] font-mono font-bold text-[#64748B] dark:text-[#A3A3A3] w-4 text-center">
                                      {idx + 1}
                                    </span>
                                    <input
                                      type="color"
                                      value={stop.color || '#FFFFFF'}
                                      onChange={(e) => updateStop(idx, { color: e.target.value })}
                                      className="w-6 h-6 rounded cursor-pointer border border-[#DCE3ED] dark:border-[#242424] shrink-0"
                                      title={`لون النقطة ${idx + 1}`}
                                    />
                                    <input
                                      type="range"
                                      min={0}
                                      max={100}
                                      step={1}
                                      value={stop.position}
                                      onChange={(e) =>
                                        updateStop(idx, {
                                          position: parseInt(e.target.value, 10) || 0,
                                        })
                                      }
                                      className="flex-1 accent-[#3156C9] dark:accent-[#00D878] cursor-pointer"
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={stop.position}
                                      onChange={(e) =>
                                        updateStop(idx, {
                                          position: Math.max(
                                            0,
                                            Math.min(100, parseInt(e.target.value, 10) || 0)
                                          ),
                                        })
                                      }
                                      className="w-12 h-6 px-1 text-[10px] bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded font-mono text-center text-[#1E293B] dark:text-[#FFFFFF]"
                                    />
                                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">%</span>
                                    <button
                                      type="button"
                                      disabled={activeGradient.stops.length <= 2}
                                      onClick={() => removeGradientStop(idx)}
                                      className="p-1 rounded text-[#C83D4B] dark:text-[#E35D6A] disabled:opacity-30 cursor-pointer hover:bg-[#E35D6A]/10"
                                      title="حذف هذا اللون"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Typography Controls (Text & Dynamic Elements) */}
              {(selectedElement.type === 'text' || selectedElement.type === 'dynamic') && (
                <div className="flex flex-col gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                  {/* Real Installed Device Font Selector */}
                  <div ref={fontPickerRef} className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                        الخط ({fontSourceLabel || 'جاري الفحص...'} — {deviceFonts.length})
                      </label>
                      <button
                        type="button"
                        onClick={() => loadFonts(true)}
                        disabled={isLoadingFonts}
                        className="text-[10px] font-bold text-[#3156C9] dark:text-[#00D878] hover:underline flex items-center gap-1 cursor-pointer"
                        title="إعادة فحص الخطوط المثبتة على الجهاز"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingFonts ? 'animate-spin' : ''}`} />
                        <span>تحديث الخطوط</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFontDropdownOpen((o) => !o)}
                      className="w-full h-9 px-3 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] flex items-center justify-between text-xs text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer hover:border-[#2785F5] dark:hover:border-[#00D878]"
                    >
                      <span
                        className="truncate font-bold"
                        style={{ fontFamily: buildElementFontFamilyCss(selectedElement.fontFamily) }}
                      >
                        {selectedElement.fontFamily || defaultFont}
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] shrink-0" />
                    </button>

                    <AnimatePresence>
                    {fontDropdownOpen && (
                      <MotionDropdown className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[12px] shadow-xl p-2 flex flex-col gap-2 origin-top">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] absolute right-2.5 top-2.5" />
                          <input
                            type="text"
                            autoFocus
                            value={fontSearchQuery}
                            onChange={(e) => setFontSearchQuery(e.target.value)}
                            placeholder="ابحث عن اسم الخط..."
                            className="w-full h-8 pr-8 pl-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878]"
                          />
                        </div>

                        <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
                          {isLoadingFonts ? (
                            <div className="py-4 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
                              جاري قراءة الخطوط المثبتة على جهازك...
                            </div>
                          ) : filteredFonts.length === 0 ? (
                            <div className="py-4 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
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
                                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                                      : 'hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF]'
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
                                      active ? 'text-white/90 dark:text-black/80' : 'text-[#64748B] dark:text-[#A3A3A3]'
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
                      </MotionDropdown>
                    )}
                    </AnimatePresence>
                  </div>

                  {/* Font Size, Weight, LineHeight, LetterSpacing */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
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
                        className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                        الوزن
                      </label>
                      <select
                        value={String(selectedElement.fontWeight || '600')}
                        onChange={(e) =>
                          updateSelectedElement({
                            fontWeight: e.target.value as StudentCardElement['fontWeight'],
                          })
                        }
                        className="w-full h-8 px-1.5 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF]"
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
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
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
                        className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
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
                        className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                        title="القيمة 0 تحافظ على تشابك الحروف العربية"
                      />
                    </div>
                  </div>

                  {/* Alignment, Direction & Color */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'right' })}
                        className={`p-1.5 rounded cursor-pointer ${
                          (selectedElement.textAlign || 'right') === 'right'
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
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
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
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
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
                        }`}
                        title="محاذاة لليسار"
                      >
                        <AlignLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ verticalAlign: 'top' })}
                        className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          selectedElement.verticalAlign === 'top'
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
                        }`}
                        title="محاذاة عمودية للأعلى"
                      >
                        أعلى
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ verticalAlign: 'middle' })}
                        className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          (selectedElement.verticalAlign || 'middle') === 'middle'
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
                        }`}
                        title="توسيط عمودي"
                      >
                        وسط
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ verticalAlign: 'bottom' })}
                        className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          selectedElement.verticalAlign === 'bottom'
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
                        }`}
                        title="محاذاة عمودية للأسفل"
                      >
                        أسفل
                      </button>
                    </div>

                    <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ direction: 'rtl' })}
                        className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          (selectedElement.direction || 'rtl') === 'rtl'
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
                        }`}
                      >
                        RTL
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ direction: 'ltr' })}
                        className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          selectedElement.direction === 'ltr'
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'text-[#64748B] dark:text-[#A3A3A3]'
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
                        className="w-7 h-7 rounded cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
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
                                : 'border-[#DCE3ED] dark:border-[#242424]'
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

              {/* Frame Independent Dimensions & Edge Margins in mm */}
              {selectedElement.type === 'shape' && selectedElement.shapeKind === 'frame' && (() => {
                const leftMm = Math.round(((selectedElement.x / 100) * designAreaWidthMm) * 10) / 10;
                const rightMm =
                  Math.round(
                    (((100 - selectedElement.x - selectedElement.width) / 100) *
                      designAreaWidthMm) *
                      10
                  ) / 10;
                const topMm = Math.round(((selectedElement.y / 100) * designAreaHeightMm) * 10) / 10;
                const bottomMm =
                  Math.round(
                    (((100 - selectedElement.y - selectedElement.height) / 100) *
                      designAreaHeightMm) *
                      10
                  ) / 10;
                const frameWidthMm =
                  Math.round(((selectedElement.width / 100) * designAreaWidthMm) * 10) / 10;
                const frameHeightMm =
                  Math.round(((selectedElement.height / 100) * designAreaHeightMm) * 10) / 10;

                const applyUniformInnerMargin = (mmVal: number) => {
                  const safeMm = Math.max(0, Math.min(Math.min(designAreaWidthMm, designAreaHeightMm) * 0.45, mmVal));
                  const xPct = (safeMm / designAreaWidthMm) * 100;
                  const yPct = (safeMm / designAreaHeightMm) * 100;
                  updateSelectedElement({
                    x: Math.round(xPct * 10) / 10,
                    y: Math.round(yPct * 10) / 10,
                    width: Math.max(2, Math.round((100 - 2 * xPct) * 10) / 10),
                    height: Math.max(1.5, Math.round((100 - 2 * yPct) * 10) / 10),
                  });
                };

                return (
                  <div className="flex flex-col gap-3 p-3 rounded-[10px] bg-[#FAF7EF] dark:bg-[#080808] border border-[#C5A15A]/45 dark:border-[#D69B42]/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#8C6B2D] dark:text-[#D69B42]">
                        أبعاد الإطار وهوامشه من حواف الورقة (مم)
                      </span>
                      <span className="text-[10px] font-mono text-[#64748B] dark:text-[#A3A3A3]">
                        {designAreaWidthMm} × {designAreaHeightMm} مم
                      </span>
                    </div>

                    {/* Full-sheet 0mm button */}
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedElement({ x: 0, y: 0, width: 100, height: 100 })
                      }
                      className={`w-full py-2 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        selectedElement.x === 0 &&
                        selectedElement.y === 0 &&
                        selectedElement.width === 100 &&
                        selectedElement.height === 100
                          ? 'bg-[#C5A15A] dark:bg-[#D69B42] text-white dark:text-black border-[#C5A15A] dark:border-[#D69B42]'
                          : 'bg-white dark:bg-[#0D0D0D] text-[#8C6B2D] dark:text-[#D69B42] border-[#C5A15A]/50 dark:border-[#D69B42]/40 hover:bg-[#C5A15A]/15'
                      }`}
                    >
                      ملتصق بحواف الورقة الأربعة (0 مم)
                    </button>

                    {/* Equal inner margin presets + custom mm */}
                    <div className="flex flex-col gap-1.5 pt-1 border-t border-[#C5A15A]/25 dark:border-[#D69B42]/20">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                          إطار داخلي بهوامش متساوية:
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={40}
                            step={0.5}
                            value={equalFrameMarginMm}
                            onChange={(e) => setEqualFrameMarginMm(e.target.value)}
                            className="w-14 h-7 px-1 text-xs font-mono font-bold text-center bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded text-[#1E293B] dark:text-[#FFFFFF]"
                          />
                          <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">مم</span>
                          <button
                            type="button"
                            onClick={() => {
                              const parsed = parseFloat(equalFrameMarginMm);
                              if (Number.isFinite(parsed)) {
                                applyUniformInnerMargin(parsed);
                              }
                            }}
                            className="px-2 py-1 rounded bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-[10px] font-bold cursor-pointer"
                          >
                            تطبيق
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {[2, 4, 6, 8].map((mm) => (
                          <button
                            key={mm}
                            type="button"
                            onClick={() => {
                              setEqualFrameMarginMm(String(mm));
                              applyUniformInnerMargin(mm);
                            }}
                            className="py-1 rounded text-[10px] font-bold bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#C5A15A] dark:hover:border-[#D69B42] cursor-pointer"
                          >
                            هامش {mm} مم
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Direct Width & Height in mm */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#C5A15A]/25 dark:border-[#D69B42]/20">
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                          عرض الإطار (مم)
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={designAreaWidthMm}
                          step={0.5}
                          value={frameWidthMm}
                          onChange={(e) => {
                            const valMm = parseFloat(e.target.value);
                            if (!Number.isFinite(valMm)) return;
                            const maxW = 100 - selectedElement.x;
                            const nextW = Math.max(
                              2,
                              Math.min(maxW, (valMm / designAreaWidthMm) * 100)
                            );
                            updateSelectedElement({ width: Math.round(nextW * 10) / 10 });
                          }}
                          className="w-full h-7 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                          ارتفاع الإطار (مم)
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={designAreaHeightMm}
                          step={0.5}
                          value={frameHeightMm}
                          onChange={(e) => {
                            const valMm = parseFloat(e.target.value);
                            if (!Number.isFinite(valMm)) return;
                            const maxH = 100 - selectedElement.y;
                            const nextH = Math.max(
                              1.5,
                              Math.min(maxH, (valMm / designAreaHeightMm) * 100)
                            );
                            updateSelectedElement({ height: Math.round(nextH * 10) / 10 });
                          }}
                          className="w-full h-7 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                      </div>
                    </div>

                    {/* Independent 4-Edge Margins in mm */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#C5A15A]/25 dark:border-[#D69B42]/20">
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                          المسافة من الحافة اليمنى (مم)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={designAreaWidthMm}
                          step={0.5}
                          value={rightMm}
                          onChange={(e) => {
                            const valMm = parseFloat(e.target.value);
                            if (!Number.isFinite(valMm)) return;
                            const rightPct = Math.max(0, (valMm / designAreaWidthMm) * 100);
                            const nextWidth = Math.max(
                              2,
                              Math.min(100 - selectedElement.x, 100 - selectedElement.x - rightPct)
                            );
                            updateSelectedElement({ width: Math.round(nextWidth * 10) / 10 });
                          }}
                          className="w-full h-7 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                          المسافة من الحافة اليسرى (مم)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={designAreaWidthMm}
                          step={0.5}
                          value={leftMm}
                          onChange={(e) => {
                            const valMm = parseFloat(e.target.value);
                            if (!Number.isFinite(valMm)) return;
                            const rightEdge = selectedElement.x + selectedElement.width;
                            const nextX = Math.max(
                              0,
                              Math.min(rightEdge - 2, (valMm / designAreaWidthMm) * 100)
                            );
                            const nextWidth = Math.max(2, rightEdge - nextX);
                            updateSelectedElement({
                              x: Math.round(nextX * 10) / 10,
                              width: Math.round(nextWidth * 10) / 10,
                            });
                          }}
                          className="w-full h-7 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                          المسافة من الحافة العليا (مم)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={designAreaHeightMm}
                          step={0.5}
                          value={topMm}
                          onChange={(e) => {
                            const valMm = parseFloat(e.target.value);
                            if (!Number.isFinite(valMm)) return;
                            const bottomEdge = selectedElement.y + selectedElement.height;
                            const nextY = Math.max(
                              0,
                              Math.min(bottomEdge - 1.5, (valMm / designAreaHeightMm) * 100)
                            );
                            const nextHeight = Math.max(1.5, bottomEdge - nextY);
                            updateSelectedElement({
                              y: Math.round(nextY * 10) / 10,
                              height: Math.round(nextHeight * 10) / 10,
                            });
                          }}
                          className="w-full h-7 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                          المسافة من الحافة السفلى (مم)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={designAreaHeightMm}
                          step={0.5}
                          value={bottomMm}
                          onChange={(e) => {
                            const valMm = parseFloat(e.target.value);
                            if (!Number.isFinite(valMm)) return;
                            const bottomPct = Math.max(0, (valMm / designAreaHeightMm) * 100);
                            const nextHeight = Math.max(
                              1.5,
                              Math.min(100 - selectedElement.y, 100 - selectedElement.y - bottomPct)
                            );
                            updateSelectedElement({ height: Math.round(nextHeight * 10) / 10 });
                          }}
                          className="w-full h-7 px-2 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-md font-mono font-bold text-center text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Position & Dimensions (%) */}
              <div className="flex flex-col gap-2.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                    الموقع والأبعاد (% من مساحة الورقة)
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedElement({
                          x: Math.max(0, Math.round((100 - selectedElement.width) * 10) / 10),
                        })
                      }
                      className="text-[#3156C9] dark:text-[#00D878] hover:underline font-bold cursor-pointer"
                    >
                      يمين الورقة
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedElement({
                          x: Math.max(
                            0,
                            Math.round((50 - selectedElement.width / 2) * 10) / 10
                          ),
                        })
                      }
                      className="text-[#3156C9] dark:text-[#00D878] hover:underline font-bold cursor-pointer"
                    >
                      توسيط أفقي
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => updateSelectedElement({ x: 0 })}
                      className="text-[#3156C9] dark:text-[#00D878] hover:underline font-bold cursor-pointer"
                    >
                      يسار الورقة
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                      X %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={selectedElement.x}
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        updateSelectedElement({
                          x: Math.max(
                            0,
                            Math.min(100 - selectedElement.width, Math.round(parsed * 10) / 10)
                          ),
                        });
                      }}
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                      Y %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={selectedElement.y}
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        updateSelectedElement({
                          y: Math.max(
                            0,
                            Math.min(100 - selectedElement.height, Math.round(parsed * 10) / 10)
                          ),
                        });
                      }}
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                      العرض %
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={100}
                      step={0.5}
                      value={selectedElement.width}
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        const clampedW = Math.max(2, Math.min(100, Math.round(parsed * 10) / 10));
                        const adjustedX = Math.min(selectedElement.x, 100 - clampedW);
                        updateSelectedElement({
                          x: Math.max(0, Math.round(adjustedX * 10) / 10),
                          width: clampedW,
                        });
                      }}
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-0.5">
                      الارتفاع %
                    </label>
                    <input
                      type="number"
                      min={1.5}
                      max={100}
                      step={0.5}
                      value={selectedElement.height}
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        const clampedH = Math.max(1.5, Math.min(100, Math.round(parsed * 10) / 10));
                        const adjustedY = Math.min(selectedElement.y, 100 - clampedH);
                        updateSelectedElement({
                          y: Math.max(0, Math.round(adjustedY * 10) / 10),
                          height: clampedH,
                        });
                      }}
                      className="w-full h-8 px-2 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg font-mono text-[#1E293B] dark:text-[#FFFFFF]"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-5 shadow-xs text-center flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-[#EDF1F7] dark:bg-[#151515] flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3]">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                لم يتم تحديد أي عنصر بعد
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-xs leading-relaxed">
                استخدم شريط الإضافة أعلاه لإضافة النصوص، شعار المدرسة، حقول بيانات الطالب، أو الخطوط والأشكال، ثم انقر على أي عنصر في الورقة لتعديل خصائصه.
              </p>
            </div>
          )}

          {/* Elements Layer List */}
          <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                <span>عناصر البطاقة ({(config.elements || []).length})</span>
              </h4>
              <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                انقر للاختيار والتعديل
              </span>
            </div>

            {(config.elements || []).length === 0 ? (
              <div className="py-4 text-center text-xs text-[#64748B] dark:text-[#A3A3A3] bg-[#F8FAFC] dark:bg-[#080808] rounded-lg border border-dashed border-[#DCE3ED] dark:border-[#242424]">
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
                            ? 'bg-[#3156C9]/10 dark:bg-[#00D878]/15 border-[#3156C9] dark:border-[#00D878] text-[#1E293B] dark:text-[#FFFFFF]'
                            : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:border-[#2785F5]/50 dark:hover:border-[#00D878]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF]">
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
                            className="p-1 rounded hover:bg-white/60 dark:hover:bg-[#151515]"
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
        <div className="xl:col-span-7 xl:sticky xl:top-3 bg-[#E2E8F0] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] flex flex-col overflow-hidden h-[72dvh] min-h-[440px] max-h-[820px] xl:h-[calc(100dvh-140px)] xl:min-h-[480px] xl:max-h-[920px]">
          {/* Paper Dimensions & Scale Status Strip */}
          <div className="shrink-0 px-3.5 py-2 bg-white/90 dark:bg-[#0D0D0D] border-b border-[#DCE3ED] dark:border-[#242424] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2 font-bold text-[#475569] dark:text-[#A3A3A3]">
              <span className="text-[#1E293B] dark:text-[#FFFFFF]">
                مقاس الطباعة الحقيقي: {dims.spec.shortLabel} ({dims.widthMm} × {dims.heightMm} مم — {orientation === 'landscape' ? 'أفقي' : 'عمودي'})
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#3156C9]/10 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878] font-mono tabular-nums">
                {fitMode === 'auto' ? `ملاءمة تلقائية: ${zoomPercent}%` : `عرض يدوي: ${zoomPercent}%`}
              </span>
            </div>
            {fitMode === 'manual' && (
              <button
                type="button"
                onClick={fitToScreen}
                className="px-2 py-0.5 rounded-md bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold flex items-center gap-1 cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>ملاءمة الورقة</span>
              </button>
            )}
          </div>

          {/* Boundary Overflow Alert Banner (never alters paper size) */}
          {designOverflowReport.hasOverflow && (
            <div className="shrink-0 px-3.5 py-2 bg-rose-50 dark:bg-[#E35D6A]/10 border-b border-rose-200 dark:border-[#E35D6A]/30 text-[11px] font-bold text-rose-800 dark:text-[#E35D6A] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-[#E35D6A] shrink-0 mt-0.5" />
              <span>
                تنبيه تجاوز حدود الورقة (يبقى المقاس الحقيقي {dims.widthMm} × {dims.heightMm} مم ثابتاً):{' '}
                {designOverflowReport.reasons.join(' • ')}
              </span>
            </div>
          )}

          {/* Auto-Fit Centered Scrollable Paper Viewport */}
          <div
            ref={paperViewportRef}
            className="flex-1 min-h-0 w-full overflow-auto p-4 sm:p-6 flex"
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
                  transform: `scale(${activeScale})`,
                  transformOrigin: 'top left',
                  transition: 'transform 0.15s ease-out',
                }}
                className="bg-white text-slate-950 rounded-xs shadow-[0_18px_45px_rgba(15,23,42,0.18)] border border-slate-300 flex flex-col box-border"
                dir="rtl"
              >
                <StudentCardCanvas
                  config={config}
                  student={student}
                  academicYearName={academicYearName}
                  classId={effectiveDesignerClassId}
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
                  onZoneDividerMouseDown={handleZoneDividerMouseDown}
                  onInlineTextChange={(elId, newText) => {
                    setConfig((prev) => ({
                      ...prev,
                      elements: (prev.elements || []).map((el) =>
                        el.id === elId ? { ...el, text: newText } : el
                      ),
                    }));
                    setHasUnsavedChanges(true);
                  }}
                  subjects={subjects}
                  grades={grades}
                  evaluation={evaluation}
                  gradesLoaded={effectiveGradesLoaded}
                  finalStatusSummary={finalStatusSummary}
                  adminStudentSequence={adminStudentSequence ?? 1}
                  enableSubjectKashida={true}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Import Template Confirmation Modal */}
      <AnimatePresence>
      {pendingImport && (
        <MotionModal
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/75 backdrop-blur-xs p-4"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden"
          onBackdropClick={() => setPendingImport(null)}
        >
            <div className="px-5 py-4 border-b border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between bg-[#F8FAFC] dark:bg-[#080808] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 dark:bg-[#D69B42]/15 border border-amber-500/30 dark:border-[#D69B42]/30 flex items-center justify-center text-amber-600 dark:text-[#D69B42]">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    تأكيد استيراد تصميم بطاقة الدرجات
                  </h3>
                  <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] truncate max-w-[300px]">
                    الملف: {pendingImport.fileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3.5 text-xs overflow-y-auto flex-1 min-h-0">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#D69B42]/10 border border-amber-200 dark:border-[#D69B42]/30 text-amber-900 dark:text-[#D69B42] font-bold leading-relaxed">
                سيؤدي استيراد هذا القالب إلى استبدال التصميم الحالي لبطاقة الدرجات (العناصر والأبعاد وتنسيق الجدول) بالتصميم الموجود في الملف. يمكنك دائماً التراجع عبر زر التراجع بعد الاستيراد.
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-center">
                  <div className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">عدد العناصر</div>
                  <div className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] mt-0.5">
                    {pendingImport.file.templateConfig.elements.length}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-center">
                  <div className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">أعلى / أسفل</div>
                  <div className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] mt-0.5">
                    {pendingImport.file.templateConfig.headerHeightPercent}% /{' '}
                    {pendingImport.file.templateConfig.footerHeightPercent}%
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-center">
                  <div className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">شعار المدرسة</div>
                  <div className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] mt-0.5">
                    {pendingImport.embeddedLogo ? 'مضمّن' : 'غير مضمّن'}
                  </div>
                </div>
              </div>

              {pendingImport.missingFonts.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-[#E35D6A]/10 border border-rose-200 dark:border-[#E35D6A]/30 text-rose-800 dark:text-[#E35D6A] flex flex-col gap-1">
                  <span className="font-black">تنبيه توافق الخطوط:</span>
                  <span className="leading-relaxed">
                    الخطوط التالية غير مثبّتة على هذا الجهاز:{' '}
                    <strong>{pendingImport.missingFonts.join('، ')}</strong>. سيتم استبدالها تلقائياً بالخط البديل المتوفر{' '}
                    <strong>({pendingImport.fallbackFont})</strong> للحفاظ على سلامة عرض النص العربي.
                  </span>
                </div>
              )}

              {pendingImport.embeddedLogo && (
                <label className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pendingImport.applyEmbeddedLogoToSettings}
                    onChange={(e) =>
                      setPendingImport((prev) =>
                        prev ? { ...prev, applyEmbeddedLogoToSettings: e.target.checked } : prev
                      )
                    }
                    className="w-4 h-4 accent-[#3156C9] dark:accent-[#00D878] rounded cursor-pointer shrink-0"
                  />
                  <img
                    src={pendingImport.embeddedLogo}
                    alt="الشعار المدمج"
                    className="w-10 h-10 object-contain rounded border border-[#DCE3ED] dark:border-[#242424] bg-white p-0.5 shrink-0"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                      تطبيق الشعار المدمج كشعار للمدرسة في الإعدادات
                    </span>
                    <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                      إذا لم تُحدد هذا الخيار سيبقى شعار مدرستك الحالي في الإعدادات كما هو.
                    </span>
                  </div>
                </label>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] flex items-center justify-end gap-2">
              <MotionButton
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-4 py-2 rounded-[10px] bg-white dark:bg-[#151515] dark:hover:bg-[#242424] border border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer hover:bg-[#EDF1F7]"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-[10px] bg-[#10B981] hover:bg-[#059669] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>تأكيد استيراد وتطبيق التصميم</span>
              </MotionButton>
            </div>
        </MotionModal>
      )}
      </AnimatePresence>
    </div>
  );
};
