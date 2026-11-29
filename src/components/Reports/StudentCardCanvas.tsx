import React, { useState } from 'react';
import {
  AppSettings,
  PaperSize,
  Student,
  StudentCardDynamicField,
  StudentCardElement,
  StudentCardTemplateConfig,
} from '../../types';
import { buildElementFontFamilyCss } from '../../services/fontService';
import { School } from 'lucide-react';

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
    defaultPrefix: 'اسم الطالب: ',
    defaultZone: 'header',
    defaultWidth: 42,
    defaultHeight: 5.5,
    defaultFontSize: 10,
  },
  {
    field: 'className',
    label: 'الصف',
    defaultPrefix: 'الصف: ',
    defaultZone: 'header',
    defaultWidth: 28,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'sectionName',
    label: 'الشعبة',
    defaultPrefix: 'الشعبة: ',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'classAndSection',
    label: 'الصف والشعبة',
    defaultPrefix: 'الصف والشعبة: ',
    defaultZone: 'header',
    defaultWidth: 38,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'seatNumber',
    label: 'التسلسل',
    defaultPrefix: 'التسلسل: ',
    defaultZone: 'header',
    defaultWidth: 22,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'registrationNumber',
    label: 'رقم القيد',
    defaultPrefix: 'رقم القيد: ',
    defaultZone: 'header',
    defaultWidth: 24,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'academicYear',
    label: 'العام الدراسي',
    defaultPrefix: 'العام الدراسي: ',
    defaultZone: 'header',
    defaultWidth: 34,
    defaultHeight: 5,
    defaultFontSize: 9.5,
  },
  {
    field: 'schoolName',
    label: 'اسم المدرسة',
    defaultPrefix: 'إدارة ',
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
  switch (field) {
    case 'studentName':
      return student?.name?.trim() || '—';
    case 'className':
      return className?.trim() || '—';
    case 'sectionName':
      return sectionName?.trim() || '—';
    case 'classAndSection': {
      const parts = [className?.trim(), sectionName?.trim() ? `(${sectionName.trim()})` : ''].filter(Boolean);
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
      return settings.schoolName?.trim() || '—';
    case 'directorName':
      return settings.directorName?.trim() || '—';
    default:
      return '—';
  }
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
  onInlineTextChange,
}) => {
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const visibleElements = (config.elements || [])
    .filter((el) => el.visible !== false)
    .slice()
    .sort((a, b) => (a.zIndex ?? 1) - (b.zIndex ?? 1));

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
        {/* Editor-only layout guide bands (never rendered in print / preview) */}
        {isEditor && showMiddleGuide && (
          <div
            className="no-print pointer-events-none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: '25%',
              bottom: '20%',
              borderTop: '1px dashed rgba(197, 161, 90, 0.55)',
              borderBottom: '1px dashed rgba(197, 161, 90, 0.55)',
              backgroundColor: 'rgba(248, 250, 252, 0.45)',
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
                border: '1px dashed rgba(148, 163, 184, 0.6)',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                color: '#64748B',
                fontSize: '11px',
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              منطقة جدول الدرجات (ستُبنى في مرحلة لاحقة) — يمكنك التصميم بحرية في الأعلى والأسفل أو أي موضع
            </div>
          </div>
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
                ? el.text || ''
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
            const strokeColor = el.strokeColor || '#C5A15A';
            const strokeWidth = el.strokeWidth ?? 1.5;
            const strokeStyle = el.strokeStyle || 'solid';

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
              innerNode = (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    boxSizing: 'border-box',
                    border: strokeWidth > 0 ? `${strokeWidth}px ${strokeStyle} ${strokeColor}` : 'none',
                    backgroundColor:
                      el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'transparent',
                    borderRadius: `${el.borderRadius ?? 0}px`,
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
