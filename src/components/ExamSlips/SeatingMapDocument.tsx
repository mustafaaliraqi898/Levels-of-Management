import React from 'react';
import { Student } from '../../types';
import {
  DEFAULT_SEATING_NUMBERING,
  DEFAULT_SEATING_TEXT_STYLE,
  SeatingCellValue,
  SeatingDeskGroupMeta,
  SeatingMapMetrics,
  SeatingNumberingSettings,
  SeatingTextBox,
  SeatingTextStyleSettings,
  computeSeatingMapTypography,
  computeSeatingSequences,
  getSeatKey,
  resolveSeatingFontCss,
} from '../../utils/seatingMapUtils';
import { formatNumeralString } from '../../utils/numberFormat';

export interface SeatingMapDocumentProps {
  deskGroups: SeatingDeskGroupMeta[];
  cells: Record<string, SeatingCellValue>;
  studentsById: Map<string, Student>;
  classNameById: Map<string, string>;
  sectionNameById: Map<string, string>;
  metrics: SeatingMapMetrics;
  title?: string;
  /** Independent optional numbering settings (OFF by default) */
  numbering?: SeatingNumberingSettings;
  /** Independent text formatting settings for student boxes */
  textStyle?: SeatingTextStyleSettings;
  /** Free optional text boxes positioned in exact mm relative to paper sheet */
  textBoxes?: SeatingTextBox[];
  /** Currently selected text box ID (preview only) */
  selectedTextBoxId?: string | null;
  /** Interactive drag/resize callbacks (active only when isPreview is true) */
  onTextBoxPointerDown?: (e: React.PointerEvent, box: SeatingTextBox) => void;
  onTextBoxResizePointerDown?: (e: React.PointerEvent, box: SeatingTextBox) => void;
  onSelectTextBox?: (id: string | null) => void;
  /** Preview-only visual scale (printService strips transform before printing/PDF) */
  previewScale?: number;
  previewPageGapPx?: number;
  isPreview?: boolean;
  visiblePageNumber?: number | null;
}

/** Calm academic border accent palette separating desks visually */
const DESK_PRINT_PALETTE = [
  { border: '#6ee7b7', meta: '#065f46' },
  { border: '#93c5fd', meta: '#1e40af' },
  { border: '#fcd34d', meta: '#92400e' },
  { border: '#7dd3fc', meta: '#075985' },
  { border: '#c4b5fd', meta: '#5b21b6' },
  { border: '#cbd5e1', meta: '#334155' },
];

/**
 * Unified rendering component for Classroom Seating Maps (Live Preview, Print Preview, Print, and PDF).
 * Clean layout: starts directly with student boxes (no row-number column, no desk header row, no col header row).
 */
export const SeatingMapDocument = React.forwardRef<HTMLDivElement, SeatingMapDocumentProps>(
  (
    {
      deskGroups,
      cells,
      studentsById,
      classNameById,
      sectionNameById,
      metrics,
      title = '',
      numbering = DEFAULT_SEATING_NUMBERING,
      textStyle = DEFAULT_SEATING_TEXT_STYLE,
      textBoxes = [],
      selectedTextBoxId = null,
      onTextBoxPointerDown,
      onTextBoxResizePointerDown,
      onSelectTextBox,
      previewScale = 1,
      previewPageGapPx = 20,
      isPreview = false,
      visiblePageNumber = null,
    },
    ref
  ) => {
    if (!metrics.valid || metrics.pages.length === 0 || deskGroups.length === 0) {
      return null;
    }

    const fmt = (n: number | string) => formatNumeralString(String(n));
    const typography = computeSeatingMapTypography(metrics.columnWidthMm, metrics.rowHeightMm);
    const trimmedTitle = title.trim();

    const desksFlat = deskGroups.map((g) => ({ id: g.deskId, seatsCount: g.seatsCount }));
    const sequenceMap = computeSeatingSequences(
      desksFlat,
      metrics.rowCount,
      cells,
      studentsById,
      numbering
    );

    const studentFontCss = resolveSeatingFontCss(textStyle.fontFamily);
    const seqFontCss = resolveSeatingFontCss(numbering.fontFamily);
    const metaFontSizeMm =
      Math.round(Math.max(1.5, textStyle.nameFontSizeMm * textStyle.metaScaleRatio) * 100) / 100;
    const alignItemsCss =
      textStyle.textAlign === 'right'
        ? 'flex-start'
        : textStyle.textAlign === 'left'
        ? 'flex-end'
        : 'center';

    const renderedPages =
      isPreview && visiblePageNumber !== null
        ? metrics.pages.filter((p) => p.pageNumber === visiblePageNumber)
        : metrics.pages;

    const getDeskWidthMm = (group: SeatingDeskGroupMeta): number => {
      const seatCount = group.columns.length;
      const intraGap = seatCount === 2 ? metrics.seatGapMm : 0;
      return Math.round((seatCount * metrics.columnWidthMm + intraGap) * 100) / 100;
    };

    const getSeqPositionStyle = (): React.CSSProperties => {
      switch (numbering.position) {
        case 'top-left':
          return { top: '0.8mm', left: '1.1mm' };
        case 'bottom-right':
          return { bottom: '0.7mm', right: '1.1mm' };
        case 'bottom-left':
          return { bottom: '0.7mm', left: '1.1mm' };
        case 'top-right':
        default:
          return { top: '0.8mm', right: '1.1mm' };
      }
    };

    return (
      <div
        ref={ref}
        dir="rtl"
        className="seating-map-print-root"
        data-paper-size={metrics.paperSize}
        data-orientation={metrics.orientation}
        data-paper-width-mm={metrics.paperWidthMm}
        data-paper-height-mm={metrics.paperHeightMm}
        data-desk-count={metrics.deskCount}
        data-column-count={metrics.columnCount}
        data-row-count={metrics.rowCount}
        data-total-pages={metrics.totalPages}
        data-numbering-enabled={numbering.enabled ? 'true' : 'false'}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: isPreview ? `${previewPageGapPx}px` : '0',
          margin: 0,
          padding: 0,
          direction: 'rtl',
          fontFamily: studentFontCss,
          background: 'transparent',
        }}
      >
        {renderedPages.map((page) => (
          <section
            key={`seating-map-page-${page.pageNumber}`}
            className="seating-map-page"
            data-page-number={page.pageNumber}
            data-paper-size={metrics.paperSize}
            data-orientation={metrics.orientation}
            onPointerDown={
              isPreview && onSelectTextBox
                ? (e) => {
                    if (!(e.target as HTMLElement)?.closest?.('[data-seating-textbox-id]')) {
                      onSelectTextBox(null);
                    }
                  }
                : undefined
            }
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              width: `${metrics.paperWidthMm}mm`,
              minWidth: `${metrics.paperWidthMm}mm`,
              maxWidth: `${metrics.paperWidthMm}mm`,
              height: `${metrics.paperHeightMm}mm`,
              minHeight: `${metrics.paperHeightMm}mm`,
              maxHeight: `${metrics.paperHeightMm}mm`,
              paddingTop: `${metrics.marginTopMm}mm`,
              paddingRight: `${metrics.marginRightMm}mm`,
              paddingBottom: `${metrics.marginBottomMm}mm`,
              paddingLeft: `${metrics.marginLeftMm}mm`,
              margin: 0,
              backgroundColor: '#ffffff',
              color: '#0f172a',
              direction: 'rtl',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              justifyContent: 'flex-start',
              boxShadow: isPreview ? '0 10px 30px rgba(15, 23, 42, 0.14)' : 'none',
              border: isPreview ? '1px solid #cbd5e1' : 'none',
              transform: isPreview && previewScale !== 1 ? `scale(${previewScale})` : undefined,
              transformOrigin: isPreview ? 'top center' : undefined,
              pageBreakInside: 'avoid',
              breakInside: 'avoid',
            }}
          >
            {/* Optional title inside usable area (keeps top margin completely blank when empty) */}
            {trimmedTitle && (
              <div
                data-seating-field="title"
                style={{
                  height: `${metrics.titleHeightMm}mm`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: '1.2mm',
                  borderBottom: '0.35mm solid #cbd5e1',
                  marginBottom: '1.5mm',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    fontSize: '3.9mm',
                    fontWeight: 800,
                    color: '#0f172a',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {trimmedTitle}
                </span>
                {metrics.totalPages > 1 && (
                  <span
                    style={{
                      fontSize: '2.6mm',
                      fontWeight: 700,
                      color: '#475569',
                      whiteSpace: 'nowrap',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    صفحة {fmt(page.pageNumber)} من {fmt(metrics.totalPages)}
                  </span>
                )}
              </div>
            )}

            {/* Direct Student Boxes Grid (NO row index col, NO desk header row, NO col/source header row) */}
            <div
              data-seating-grid="direct"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: `${metrics.rowGapMm}mm`,
                width: '100%',
                flexShrink: 0,
              }}
            >
              {page.rowIndices.map((rowIndex) => (
                <div
                  key={`doc-row-${rowIndex}`}
                  data-seating-row={rowIndex + 1}
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'stretch',
                    gap: `${metrics.deskGapMm}mm`,
                    height: `${metrics.rowHeightMm}mm`,
                    width: '100%',
                    breakInside: 'avoid',
                    pageBreakInside: 'avoid',
                  }}
                >
                  {deskGroups.map((group) => {
                    const palette =
                      DESK_PRINT_PALETTE[group.deskIndex % DESK_PRINT_PALETTE.length];
                    return (
                      <div
                        key={`doc-row-${rowIndex}-desk-${group.deskId}`}
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          gap: `${metrics.seatGapMm}mm`,
                          width: `${getDeskWidthMm(group)}mm`,
                          minWidth: `${getDeskWidthMm(group)}mm`,
                        }}
                      >
                        {group.columns.map((col) => {
                          const seatKey = getSeatKey(rowIndex, col.columnIndex);
                          const cellVal = cells[seatKey];

                          if (cellVal?.kind === 'blocked') {
                            return (
                              <div
                                key={`doc-cell-${seatKey}`}
                                className="seating-map-seat-cell"
                                data-seat-key={seatKey}
                                data-seat-state="blocked"
                                style={{
                                  boxSizing: 'border-box',
                                  width: `${metrics.columnWidthMm}mm`,
                                  minWidth: `${metrics.columnWidthMm}mm`,
                                  height: `${metrics.rowHeightMm}mm`,
                                  border: '0.35mm solid #64748b',
                                  borderRadius: '0.8mm',
                                  backgroundImage:
                                    'repeating-linear-gradient(135deg, #f1f5f9 0, #f1f5f9 1.6mm, #e2e8f0 1.6mm, #e2e8f0 3.2mm)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: '#475569',
                                  fontSize: `${typography.xMarkMm}mm`,
                                  fontWeight: 900,
                                  lineHeight: 1,
                                  overflow: 'hidden',
                                }}
                              >
                                ✕
                              </div>
                            );
                          }

                          const student =
                            cellVal?.kind === 'student'
                              ? studentsById.get(cellVal.studentId)
                              : undefined;

                          if (!student) {
                            return (
                              <div
                                key={`doc-cell-${seatKey}`}
                                className="seating-map-seat-cell"
                                data-seat-key={seatKey}
                                data-seat-state="empty"
                                style={{
                                  boxSizing: 'border-box',
                                  width: `${metrics.columnWidthMm}mm`,
                                  minWidth: `${metrics.columnWidthMm}mm`,
                                  height: `${metrics.rowHeightMm}mm`,
                                  border: '0.3mm dashed #94a3b8',
                                  borderRadius: '0.8mm',
                                  backgroundColor: '#ffffff',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: '#cbd5e1',
                                  fontSize: `${Math.max(1.8, metaFontSizeMm)}mm`,
                                  fontWeight: 600,
                                  overflow: 'hidden',
                                }}
                              >
                                {isPreview ? 'فارغ' : ''}
                              </div>
                            );
                          }

                          const stuClassName = classNameById.get(student.classId) || '';
                          const stuSectionName = student.sectionId
                            ? sectionNameById.get(student.sectionId) || ''
                            : '';
                          const stuMeta = stuSectionName
                            ? `${stuClassName} / ${stuSectionName}`
                            : stuClassName;

                          const seqNumber = numbering.enabled ? sequenceMap.get(seatKey) : undefined;

                          return (
                            <div
                              key={`doc-cell-${seatKey}`}
                              className="seating-map-seat-cell"
                              data-seat-key={seatKey}
                              data-seat-state="student"
                              data-student-id={student.id}
                              data-sequence={seqNumber !== undefined ? String(seqNumber) : undefined}
                              style={{
                                position: 'relative',
                                boxSizing: 'border-box',
                                width: `${metrics.columnWidthMm}mm`,
                                minWidth: `${metrics.columnWidthMm}mm`,
                                height: `${metrics.rowHeightMm}mm`,
                                border: `0.35mm solid ${palette.border}`,
                                borderRadius: '0.8mm',
                                backgroundColor: '#ffffff',
                                boxShadow: `inset 0 0.75mm 0 0 ${palette.border}`,
                                padding: `${typography.paddingYmm}mm ${typography.paddingXmm}mm`,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: alignItemsCss,
                                justifyContent: textStyle.verticalAlign,
                                gap: '0.45mm',
                                textAlign: textStyle.textAlign,
                                overflow: 'hidden',
                                fontFamily: studentFontCss,
                              }}
                            >
                              {numbering.enabled && seqNumber !== undefined && (
                                <span
                                  data-seating-field="sequence"
                                  style={{
                                    position: 'absolute',
                                    ...getSeqPositionStyle(),
                                    fontFamily: seqFontCss,
                                    fontSize: `${numbering.fontSizeMm}mm`,
                                    fontWeight: numbering.fontWeight === 'bold' ? 800 : 400,
                                    color: numbering.color,
                                    lineHeight: 1,
                                    fontVariantNumeric: 'tabular-nums',
                                    whiteSpace: 'nowrap',
                                    pointerEvents: 'none',
                                  }}
                                >
                                  {fmt(seqNumber)}
                                </span>
                              )}

                              <div
                                data-seating-field="student-name"
                                style={{
                                  fontFamily: studentFontCss,
                                  fontSize: `${textStyle.nameFontSizeMm}mm`,
                                  lineHeight: 1.2,
                                  fontWeight: textStyle.fontWeight === 'bold' ? 800 : 400,
                                  color: textStyle.nameColor,
                                  width: '100%',
                                  overflow: 'hidden',
                                  display: '-webkit-box',
                                  WebkitLineClamp: typography.isVeryCompact ? 1 : 2,
                                  WebkitBoxOrient: 'vertical',
                                  wordBreak: 'break-word',
                                  textAlign: textStyle.textAlign,
                                }}
                              >
                                {student.name}
                              </div>

                              {stuMeta && (
                                <div
                                  data-seating-field="student-class-section"
                                  style={{
                                    fontFamily: studentFontCss,
                                    fontSize: `${metaFontSizeMm}mm`,
                                    lineHeight: 1.14,
                                    fontWeight: textStyle.fontWeight === 'bold' ? 700 : 400,
                                    color: textStyle.metaColor,
                                    width: '100%',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    textAlign: textStyle.textAlign,
                                  }}
                                >
                                  {stuMeta}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Free Optional Draggable & Resizable Text Boxes (exact mm coordinates relative to paper sheet) */}
            {textBoxes.map((box) => {
              const isSelected = isPreview && selectedTextBoxId === box.id;
              const boxFontCss = resolveSeatingFontCss(box.fontFamily);
              const isInteractive = isPreview && Boolean(onTextBoxPointerDown);
              return (
                <div
                  key={`tb-${box.id}-p${page.pageNumber}`}
                  data-seating-textbox-id={box.id}
                  onPointerDown={
                    isInteractive
                      ? (e) => {
                          onSelectTextBox?.(box.id);
                          onTextBoxPointerDown?.(e, box);
                        }
                      : undefined
                  }
                  style={{
                    position: 'absolute',
                    left: `${box.xMm}mm`,
                    top: `${box.yMm}mm`,
                    width: `${box.widthMm}mm`,
                    height: `${box.heightMm}mm`,
                    boxSizing: 'border-box',
                    backgroundColor: box.backgroundColor || 'transparent',
                    border: box.showBorder
                      ? `0.35mm solid ${box.borderColor || '#cbd5e1'}`
                      : isSelected
                      ? '0.4mm dashed #059669'
                      : isPreview
                      ? '0.25mm dashed rgba(100,116,139,0.35)'
                      : 'none',
                    borderRadius: '0.8mm',
                    padding: '0.8mm 1.6mm',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent:
                      box.textAlign === 'right'
                        ? 'flex-start'
                        : box.textAlign === 'left'
                        ? 'flex-end'
                        : 'center',
                    fontFamily: boxFontCss,
                    fontSize: `${box.fontSizeMm}mm`,
                    fontWeight: box.fontWeight === 'bold' ? 800 : 400,
                    color: box.color || '#0f172a',
                    textAlign: box.textAlign,
                    lineHeight: 1.25,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    overflow: 'hidden',
                    cursor: isInteractive ? 'move' : 'default',
                    userSelect: isInteractive ? 'none' : 'auto',
                    touchAction: isInteractive ? 'none' : 'auto',
                    outline: isSelected ? '0.5mm solid rgba(16,185,129,0.45)' : 'none',
                    zIndex: isSelected ? 30 : 20,
                  }}
                >
                  <span style={{ width: '100%', textAlign: box.textAlign }}>
                    {box.text || (isPreview ? 'مربع نص فارغ' : '')}
                  </span>

                  {/* Interactive Resize Handle (Preview Only — never printed or exported!) */}
                  {isPreview && onTextBoxResizePointerDown && isSelected && (
                    <span
                      role="button"
                      tabIndex={-1}
                      aria-label="تغيير حجم مربع النص"
                      data-textbox-resize-handle={box.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onTextBoxResizePointerDown(e, box);
                      }}
                      style={{
                        position: 'absolute',
                        left: '0',
                        bottom: '0',
                        width: '3.2mm',
                        height: '3.2mm',
                        backgroundColor: '#059669',
                        borderTopRightRadius: '0.8mm',
                        cursor: 'nesw-resize',
                        touchAction: 'none',
                      }}
                    />
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    );
  }
);

SeatingMapDocument.displayName = 'SeatingMapDocument';
