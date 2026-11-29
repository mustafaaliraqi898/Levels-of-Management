import React, { useState } from 'react';
import {
  AppSettings,
  PaperSize,
  Student,
  StudentCardDynamicField,
  StudentCardElement,
  StudentCardGradientConfig,
  StudentCardTemplateConfig,
} from '../../types';
import { buildElementFontFamilyCss } from '../../services/fontService';
import { db } from '../../services/storage';
import { School } from 'lucide-react';

export const DEFAULT_HEADER_HEIGHT_PERCENT = 25;
export const DEFAULT_FOOTER_HEIGHT_PERCENT = 20;
export const MIN_HEADER_HEIGHT_PERCENT = 10;
export const MIN_FOOTER_HEIGHT_PERCENT = 8;
export const MIN_MIDDLE_HEIGHT_PERCENT = 15;

export function resolveCardZoneHeights(config?: Partial<StudentCardTemplateConfig> | null): {
  headerHeightPercent: number;
  footerHeightPercent: number;
  middleHeightPercent: number;
  footerTopPercent: number;
} {
  const rawHeader =
    typeof config?.headerHeightPercent === 'number' && Number.isFinite(config.headerHeightPercent)
      ? config.headerHeightPercent
      : DEFAULT_HEADER_HEIGHT_PERCENT;
  const rawFooter =
    typeof config?.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
      ? config.footerHeightPercent
      : DEFAULT_FOOTER_HEIGHT_PERCENT;

  const maxHeader = 100 - MIN_MIDDLE_HEIGHT_PERCENT - MIN_FOOTER_HEIGHT_PERCENT;
  const headerHeightPercent =
    Math.round(Math.max(MIN_HEADER_HEIGHT_PERCENT, Math.min(maxHeader, rawHeader)) * 10) / 10;

  const maxFooter = 100 - MIN_MIDDLE_HEIGHT_PERCENT - headerHeightPercent;
  const footerHeightPercent =
    Math.round(Math.max(MIN_FOOTER_HEIGHT_PERCENT, Math.min(maxFooter, rawFooter)) * 10) / 10;

  const middleHeightPercent =
    Math.round((100 - headerHeightPercent - footerHeightPercent) * 10) / 10;
  const footerTopPercent = Math.round((100 - footerHeightPercent) * 10) / 10;

  return {
    headerHeightPercent,
    footerHeightPercent,
    middleHeightPercent,
    footerTopPercent,
  };
}

export type ResizeHandleDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface StudentCardDynamicContext {
  student?: Student | null;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  settings: AppSettings;
}

export const DYNAMIC_FIELD_METADATA: Array<{
  field: StudentCardDynamicField;
  label: string;
  defaultPrefix: string;
  defaultZone: 'header' | 'footer';
  defaultWidth: number;
  defaultHeight: number;
  defaultFontSize: number;
}> = [
  {
    field: 'studentName',
    label: 'اسم الطالب',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 42,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'className',
    label: 'الصف',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 28,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'sectionName',
    label: 'الشعبة',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'classAndSection',
    label: 'الصف والشعبة',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 38,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'seatNumber',
    label: 'التسلسل',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'registrationNumber',
    label: 'رقم القيد',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 24,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'academicYear',
    label: 'العام الدراسي',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 34,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'schoolName',
    label: 'اسم المدرسة',
    defaultPrefix: '',
    defaultZone: 'header',
    defaultWidth: 36,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'directorName',
    label: 'مدير المدرسة',
    defaultPrefix: '',
    defaultZone: 'footer',
    defaultWidth: 32,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
];

export function resolveStudentCardDynamicValue(
  field: StudentCardDynamicField | undefined,
  ctx: StudentCardDynamicContext
): string {
  const { student, academicYearName, className, sectionName, settings } = ctx;
  const storeSettings = db.getState()?.settings;
  const resolvedSchoolName =
    settings?.schoolName?.trim() ||
    storeSettings?.schoolName?.trim() ||
    (settings as unknown as Record<string, string | undefined>)?.school_name?.trim() ||
    (storeSettings as unknown as Record<string, string | undefined>)?.school_name?.trim() ||
    '';
  const resolvedDirectorName =
    settings?.directorName?.trim() ||
    storeSettings?.directorName?.trim() ||
    (settings as unknown as Record<string, string | undefined>)?.director_name?.trim() ||
    (storeSettings as unknown as Record<string, string | undefined>)?.director_name?.trim() ||
    '';

  switch (field) {
    case 'studentName':
      return student?.name?.trim() || '—';
    case 'className':
      return className?.trim() || '—';
    case 'sectionName':
      return sectionName?.trim() || '—';
    case 'classAndSection': {
      const parts = [className?.trim(), sectionName?.trim()].filter(Boolean);
      return parts.join(' ') || '—';
    }
    case 'seatNumber':
      return student?.seatNumber !== undefined && student?.seatNumber !== null
        ? String(student.seatNumber)
        : '—';
    case 'registrationNumber':
      return student?.registrationNumber?.trim() || '—';
    case 'academicYear':
      return academicYearName?.trim() || '—';
    case 'schoolName':
      return resolvedSchoolName;
    case 'directorName':
      return resolvedDirectorName;
    default:
      return '';
  }
}

const TOKEN_ALIAS_MAP: Record<string, StudentCardDynamicField> = {
  studentname: 'studentName',
  student_name: 'studentName',
  classname: 'className',
  class_name: 'className',
  sectionname: 'sectionName',
  section_name: 'sectionName',
  classandsection: 'classAndSection',
  class_and_section: 'classAndSection',
  seatnumber: 'seatNumber',
  seat_number: 'seatNumber',
  registrationnumber: 'registrationNumber',
  registration_number: 'registrationNumber',
  academicyear: 'academicYear',
  academic_year: 'academicYear',
  schoolname: 'schoolName',
  school_name: 'schoolName',
  directorname: 'directorName',
  director_name: 'directorName',
};

export function resolveTextWithDynamicTokens(
  templateText: string,
  ctx: StudentCardDynamicContext
): string {
  if (!templateText) return '';
  return templateText.replace(/\{\{([^}]+)\}\}/g, (fullMatch, rawToken) => {
    const cleaned = String(rawToken)
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\s]/g, '')
      .toLowerCase();
    const mappedField = TOKEN_ALIAS_MAP[cleaned];
    if (mappedField) {
      return resolveStudentCardDynamicValue(mappedField, ctx);
    }
    return fullMatch;
  });
}

export const DEFAULT_RECT_GRADIENT: StudentCardGradientConfig = {
  type: 'linear',
  angle: 135,
  stops: [
    { color: '#C5A15A', position: 0 },
    { color: '#E8D29B', position: 50 },
    { color: '#A37E37', position: 100 },
  ],
};

export function buildGradientCss(gradient?: StudentCardGradientConfig): string {
  const cfg = gradient && Array.isArray(gradient.stops) && gradient.stops.length >= 2
    ? gradient
    : DEFAULT_RECT_GRADIENT;
  const angle = Number.isFinite(cfg.angle) ? cfg.angle : 135;
  const sortedStops = cfg.stops
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((s) => `${s.color || '#FFFFFF'} ${Math.max(0, Math.min(100, Number(s.position) || 0))}%`);
  return `linear-gradient(${angle}deg, ${sortedStops.join(', ')})`;
}

function resolveNumericFontWeight(weight?: StudentCardElement['fontWeight']): number {
  if (!weight) return 500;
  if (weight === 'normal') return 400;
  if (weight === 'bold') return 700;
  if (weight === 'black') return 900;
  const num = Number(weight);
  return Number.isFinite(num) ? num : 500;
}

const RESIZE_HANDLES: Array<{
  dir: ResizeHandleDirection;
  style: React.CSSProperties;
  cursor: string;
}> = [
  { dir: 'nw', style: { top: -4, left: -4 }, cursor: 'nwse-resize' },
  { dir: 'n', style: { top: -4, left: '50%', marginLeft: -4 }, cursor: 'ns-resize' },
  { dir: 'ne', style: { top: -4, right: -4 }, cursor: 'nesw-resize' },
  { dir: 'e', style: { top: '50%', right: -4, marginTop: -4 }, cursor: 'ew-resize' },
  { dir: 'se', style: { bottom: -4, right: -4 }, cursor: 'nwse-resize' },
  { dir: 's', style: { bottom: -4, left: '50%', marginLeft: -4 }, cursor: 'ns-resize' },
  { dir: 'sw', style: { bottom: -4, left: -4 }, cursor: 'nesw-resize' },
  { dir: 'w', style: { top: '50%', left: -4, marginTop: -4 }, cursor: 'ew-resize' },
];

interface StudentCardCanvasProps {
  config: StudentCardTemplateConfig;
  student?: Student | null;
  academicYearName?: string;
  className?: string;
  sectionName?: string;
  settings: AppSettings;
  paperSize?: PaperSize;
  orientation?: 'portrait' | 'landscape';
  isEditor?: boolean;
  selectedElementId?: string | null;
  showMiddleGuide?: boolean;
  showCenterSnapX?: boolean;
  canvasRef?: React.Ref<HTMLDivElement>;
  onCanvasBackgroundClick?: () => void;
  onElementMouseDown?: (e: React.MouseEvent, elementId: string) => void;
  onResizeMouseDown?: (e: React.MouseEvent, elementId: string, handle: ResizeHandleDirection) => void;
  onZoneDividerMouseDown?: (e: React.MouseEvent, zone: 'header' | 'footer') => void;
  onInlineTextChange?: (elementId: string, text: string) => void;
}

export const StudentCardCanvas: React.FC<StudentCardCanvasProps> = ({
  config,
  student,
  academicYearName,
  className,
  sectionName,
  settings,
  paperSize = 'A5',
  orientation = 'portrait',
  isEditor = false,
  selectedElementId = null,
  showMiddleGuide = true,
  showCenterSnapX = false,
  canvasRef,
  onCanvasBackgroundClick,
  onElementMouseDown,
  onResizeMouseDown,
  onZoneDividerMouseDown,
  onInlineTextChange,
}) => {
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const visibleElements = (config.elements || [])
    .filter((el) => el.visible !== false)
    .slice()
    .sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));

  const {
    headerHeightPercent,
    footerHeightPercent,
    middleHeightPercent,
    footerTopPercent,
  } = resolveCardZoneHeights(config);

  const dynamicCtx: StudentCardDynamicContext = {
    student,
    academicYearName,
    className,
    sectionName,
    settings,
  };

  return (
    <div
      className="student-grade-card-sheet bg-white w-full flex-1 flex flex-col"
      dir="rtl"
      style={{
        backgroundColor: '#FFFFFF',
        border: '2px solid #C5A15A',
        borderRadius: 0,
        boxSizing: 'border-box',
        boxShadow: 'none',
        margin: 0,
        padding: 0,
        width: '100%',
        minHeight: 0,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 0%',
      }}
      data-paper-size={paperSize}
      data-orientation={orientation}
    >
      {/* Coordinate design surface inside the gold frame */}
      <div
        ref={canvasRef}
        onMouseDown={(e) => {
          if (!isEditor) return;
          if (e.target === e.currentTarget) {
            setEditingTextId(null);
            onCanvasBackgroundClick?.();
          }
        }}
        style={{
          position: 'relative',
          width: '100%',
          flex: '1 1 0%',
          minHeight: 0,
          direction: 'ltr',
          overflow: 'hidden',
          userSelect: isEditor ? 'none' : 'text',
        }}
      >
        {/* Editor-only layout guide bands & draggable zone dividers (never rendered in print / preview) */}
        {isEditor && showMiddleGuide && (
          <>
            {/* Top Zone Visual Boundary */}
            <div
              className="no-print pointer-events-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 0,
                height: `${headerHeightPercent}%`,
                backgroundColor: 'rgba(49, 86, 201, 0.025)',
                zIndex: 0,
              }}
            >
              <div
                dir="rtl"
                style={{
                  position: 'absolute',
                  top: '4px',
                  right: '6px',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(49, 86, 201, 0.1)',
                  color: '#3156C9',
                  fontSize: '9px',
                  fontWeight: 700,
                }}
              >
                الجزء العلوي ({headerHeightPercent}%)
              </div>
            </div>

            {/* Middle Zone (Grades Table Area) */}
            <div
              className="no-print pointer-events-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${headerHeightPercent}%`,
                height: `${middleHeightPercent}%`,
                backgroundColor: 'rgba(248, 250, 252, 0.52)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 0,
              }}
            >
              <div
                dir="rtl"
                style={{
                  padding: '6px 14px',
                  borderRadius: '8px',
                  border: '1px dashed rgba(148, 163, 184, 0.65)',
                  backgroundColor: 'rgba(255, 255, 255, 0.88)',
                  color: '#64748B',
                  fontSize: '11px',
                  fontWeight: 700,
                  textAlign: 'center',
                }}
              >
                منطقة الوسط — جدول الدرجات ({middleHeightPercent}%) — تُحتسب تلقائياً
              </div>
            </div>

            {/* Bottom Zone Visual Boundary */}
            <div
              className="no-print pointer-events-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${footerTopPercent}%`,
                height: `${footerHeightPercent}%`,
                backgroundColor: 'rgba(16, 185, 129, 0.025)',
                zIndex: 0,
              }}
            >
              <div
                dir="rtl"
                style={{
                  position: 'absolute',
                  bottom: '4px',
                  right: '6px',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(5, 150, 105, 0.1)',
                  color: '#059669',
                  fontSize: '9px',
                  fontWeight: 700,
                }}
              >
                الجزء السفلي ({footerHeightPercent}%)
              </div>
            </div>

            {/* Draggable Header / Middle Divider */}
            <div
              className="no-print"
              onMouseDown={(e) => {
                e.stopPropagation();
                onZoneDividerMouseDown?.(e, 'header');
              }}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${headerHeightPercent}%`,
                height: '12px',
                marginTop: '-6px',
                cursor: 'ns-resize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 985,
              }}
              title="اسحب للأعلى أو للأسفل لتغيير ارتفاع الجزء العلوي"
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  height: 0,
                  borderTop: '1.5px dashed #3156C9',
                }}
              />
              <div
                dir="rtl"
                style={{
                  position: 'relative',
                  padding: '1px 8px',
                  borderRadius: '999px',
                  backgroundColor: '#3156C9',
                  color: '#FFFFFF',
                  fontSize: '9px',
                  fontWeight: 800,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.18)',
                  userSelect: 'none',
                }}
              >
                ↕ حد العلوي ({headerHeightPercent}%)
              </div>
            </div>

            {/* Draggable Middle / Footer Divider */}
            <div
              className="no-print"
              onMouseDown={(e) => {
                e.stopPropagation();
                onZoneDividerMouseDown?.(e, 'footer');
              }}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${footerTopPercent}%`,
                height: '12px',
                marginTop: '-6px',
                cursor: 'ns-resize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 985,
              }}
              title="اسحب للأعلى أو للأسفل لتغيير ارتفاع الجزء السفلي"
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  height: 0,
                  borderTop: '1.5px dashed #059669',
                }}
              />
              <div
                dir="rtl"
                style={{
                  position: 'relative',
                  padding: '1px 8px',
                  borderRadius: '999px',
                  backgroundColor: '#059669',
                  color: '#FFFFFF',
                  fontSize: '9px',
                  fontWeight: 800,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.18)',
                  userSelect: 'none',
                }}
              >
                ↕ حد السفلي ({footerHeightPercent}%)
              </div>
            </div>
          </>
        )}

        {/* Editor-only center alignment snap guide */}
        {isEditor && showCenterSnapX && (
          <div
            className="no-print pointer-events-none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '50%',
              width: '1px',
              borderLeft: '1px dashed #2785F5',
              zIndex: 999,
            }}
          />
        )}

        {/* Render user-authored elements using strict DOMPurify-safe tags (div/span/img) */}
        {visibleElements.map((el) => {
          const isSelected = isEditor && selectedElementId === el.id;
          const isEditingThisText = isEditor && editingTextId === el.id && el.type === 'text';

          let innerNode: React.ReactNode = null;

          if (el.type === 'text' || el.type === 'dynamic') {
            const rawContent =
              el.type === 'text'
                ? resolveTextWithDynamicTokens(el.text || '', dynamicCtx)
                : `${el.prefixLabel ?? ''}${resolveStudentCardDynamicValue(el.dynamicField, dynamicCtx)}${el.suffixLabel ?? ''}`;

            const textStyle: React.CSSProperties = {
              width: '100%',
              height: '100%',
              direction: el.direction || 'rtl',
              textAlign: el.textAlign || 'right',
              fontFamily: buildElementFontFamilyCss(el.fontFamily),
              fontSize: `${el.fontSize ?? 10}pt`,
              fontWeight: resolveNumericFontWeight(el.fontWeight),
              color: el.fontColor || '#000000',
              lineHeight: el.lineHeight ?? 1.4,
              letterSpacing: el.letterSpacing && el.letterSpacing > 0 ? `${el.letterSpacing}px` : undefined,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'break-word',
              display: 'flex',
              flexDirection: 'column',
              justifyContent:
                el.verticalAlign === 'top'
                  ? 'flex-start'
                  : el.verticalAlign === 'bottom'
                  ? 'flex-end'
                  : 'center',
              padding: '1px 3px',
              boxSizing: 'border-box',
              overflow: 'hidden',
            };

            if (isEditingThisText) {
              innerNode = (
                <textarea
                  autoFocus
                  value={el.text || ''}
                  dir={el.direction || 'rtl'}
                  onChange={(e) => onInlineTextChange?.(el.id, e.target.value)}
                  onBlur={() => setEditingTextId(null)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setEditingTextId(null);
                    }
                  }}
                  style={{
                    ...textStyle,
                    display: 'block',
                    resize: 'none',
                    border: 'none',
                    outline: 'none',
                    backgroundColor: 'rgba(255,255,255,0.92)',
                  }}
                />
              );
            } else {
              innerNode = (
                <div style={textStyle}>
                  <span style={{ display: 'block', width: '100%' }}>{rawContent || (isEditor ? 'نص فارغ' : '')}</span>
                </div>
              );
            }
          } else if (el.type === 'logo') {
            if (settings.schoolLogo) {
              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <img
                    src={settings.schoolLogo}
                    alt={settings.schoolName || 'شعار المدرسة'}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              );
            } else if (isEditor) {
              innerNode = (
                <div
                  dir="rtl"
                  style={{
                    width: '100%',
                    height: '100%',
                    border: '1.5px dashed #3156C9',
                    backgroundColor: 'rgba(49, 86, 201, 0.06)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px',
                    textAlign: 'center',
                    color: '#3156C9',
                    fontSize: '9px',
                    fontWeight: 700,
                    boxSizing: 'border-box',
                  }}
                >
                  <School className="w-5 h-5 mb-0.5" />
                  <span>شعار المدرسة</span>
                  <span style={{ fontSize: '8px', opacity: 0.8 }}>(من الإعدادات)</span>
                </div>
              );
            } else {
              return null;
            }
          } else if (el.type === 'shape') {
            const rawStrokeColor = el.strokeColor || '#C5A15A';
            const strokeWidth = el.strokeWidth ?? 1.5;
            const strokeOpacity = el.strokeOpacity !== undefined ? Math.max(0, Math.min(1, el.strokeOpacity)) : 1;
            const strokeStyle = el.strokeStyle || 'solid';

            // Helper to convert hex to rgba
            const hexToRgba = (hex: string, alpha: number) => {
              let cleanHex = hex.replace('#', '');
              if (cleanHex.length === 3) {
                cleanHex = cleanHex.split('').map(c => c + c).join('');
              }
              const num = parseInt(cleanHex, 16);
              if (isNaN(num)) return `rgba(197, 161, 90, ${alpha})`;
              const r = (num >> 16) & 255;
              const g = (num >> 8) & 255;
              const b = num & 255;
              return `rgba(${r}, ${g}, ${b}, ${alpha})`;
            };

            const strokeColor = hexToRgba(rawStrokeColor, strokeOpacity);

            if (el.shapeKind === 'line') {
              const isVertical = el.lineOrientation === 'vertical';
              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    style={
                      isVertical
                        ? {
                            width: 0,
                            height: '100%',
                            borderLeft: `${strokeWidth}px ${strokeStyle} ${strokeColor}`,
                          }
                        : {
                            width: '100%',
                            height: 0,
                            borderTop: `${strokeWidth}px ${strokeStyle} ${strokeColor}`,
                          }
                    }
                  />
                </div>
              );
            } else {
              const effectiveFillMode =
                el.fillMode ??
                (el.fillColor && el.fillColor !== 'transparent' ? 'solid' : 'transparent');

              const rectFillStyle: React.CSSProperties =
                effectiveFillMode === 'gradient'
                  ? {
                      backgroundColor: 'transparent',
                      backgroundImage: buildGradientCss(el.fillGradient),
                    }
                  : effectiveFillMode === 'solid'
                  ? {
                      backgroundColor:
                        el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : '#FFFFFF',
                    }
                  : {
                      backgroundColor: 'transparent',
                    };

              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    boxSizing: 'border-box',
                    border: strokeWidth > 0 && strokeOpacity > 0 ? `${strokeWidth}px ${strokeStyle} ${strokeColor}` : 'none',
                    borderRadius: `${el.borderRadius ?? 0}px`,
                    ...rectFillStyle,
                  }}
                />
              );
            }
          }

          return (
            <div
              key={el.id}
              onMouseDown={(e) => {
                if (!isEditor) return;
                e.stopPropagation();
                onElementMouseDown?.(e, el.id);
              }}
              onDoubleClick={(e) => {
                if (!isEditor || el.type !== 'text') return;
                e.stopPropagation();
                setEditingTextId(el.id);
              }}
              style={{
                position: 'absolute',
                left: `${el.x}%`,
                top: `${el.y}%`,
                width: `${el.width}%`,
                height: `${el.height}%`,
                zIndex: el.zIndex ?? 1,
                opacity: el.opacity ?? 1,
                boxSizing: 'border-box',
                cursor: isEditor ? (isEditingThisText ? 'text' : 'move') : 'default',
                outline: isSelected
                  ? '1.5px solid #2785F5'
                  : isEditor
                  ? '1px dashed rgba(148, 163, 184, 0.35)'
                  : 'none',
                outlineOffset: '1px',
              }}
            >
              {innerNode}

              {/* Resize handles (Editor mode only, selected element only) */}
              {isSelected && !isEditingThisText && (
                <>
                  {RESIZE_HANDLES.map((h) => (
                    <div
                      key={h.dir}
                      className="no-print"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        onResizeMouseDown?.(e, el.id, h.dir);
                      }}
                      style={{
                        position: 'absolute',
                        width: '8px',
                        height: '8px',
                        backgroundColor: '#FFFFFF',
                        border: '1.5px solid #2785F5',
                        borderRadius: '2px',
                        cursor: h.cursor,
                        zIndex: 1000,
                        boxSizing: 'border-box',
                        ...h.style,
                      }}
                    />
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
