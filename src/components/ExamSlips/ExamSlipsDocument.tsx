import React from 'react';
import {
  ExamSlipLayoutMetrics,
  ExamSlipPage,
  computeExamSlipTypography,
} from '../../utils/examSlipsUtils';
import { formatNumeralString } from '../../utils/numberFormat';

export interface ExamSlipsDocumentProps {
  pages: ExamSlipPage[];
  layout: ExamSlipLayoutMetrics;
  /** Preview-only visual scale (printService strips transform before printing/PDF) */
  previewScale?: number;
  /** Preview-only gap between rendered pages on screen */
  previewPageGapPx?: number;
  /** Show subtle outer page shadow & border only in on-screen preview */
  isPreview?: boolean;
  /** Optional single-page filter for zoomed preview navigation */
  visiblePageNumber?: number | null;
}

/**
 * Unified rendering component for Exam Slips (Live Preview, Print, and PDF Export).
 * Each slip strictly displays ONLY the 4 authorized fields:
 * 1. Student Name (اسم الطالب)
 * 2. Class (الصف)
 * 3. Section (الشعبة)
 * 4. Sequence (التسلسل)
 */
export const ExamSlipsDocument = React.forwardRef<HTMLDivElement, ExamSlipsDocumentProps>(
  (
    {
      pages,
      layout,
      previewScale = 1,
      previewPageGapPx = 20,
      isPreview = false,
      visiblePageNumber = null,
    },
    ref
  ) => {
    if (!layout.valid || pages.length === 0) {
      return null;
    }

    const typography = computeExamSlipTypography(layout.slipWidthMm, layout.slipHeightMm);
    const renderedPages =
      isPreview && visiblePageNumber !== null
        ? pages.filter((p) => p.pageNumber === visiblePageNumber)
        : pages;

    const scaledPageHeightOffset =
      isPreview && previewScale < 1 ? `0` : undefined;

    return (
      <div
        ref={ref}
        dir="rtl"
        className="exam-slips-print-root"
        data-paper-size={layout.paperSize}
        data-orientation={layout.orientation}
        data-paper-width-mm={layout.paperWidthMm}
        data-paper-height-mm={layout.paperHeightMm}
        data-cols={layout.cols}
        data-rows={layout.rows}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: isPreview ? `${previewPageGapPx}px` : '0',
          margin: scaledPageHeightOffset,
          padding: 0,
          direction: 'rtl',
          fontFamily: "'Zahra Arabic', 'Almarai', 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif",
          background: 'transparent',
        }}
      >
        {renderedPages.map((page) => (
          <section
            key={`exam-slips-page-${page.pageNumber}`}
            className="exam-slips-page"
            data-page-number={page.pageNumber}
            data-paper-size={layout.paperSize}
            data-orientation={layout.orientation}
            style={{
              boxSizing: 'border-box',
              width: `${layout.paperWidthMm}mm`,
              minWidth: `${layout.paperWidthMm}mm`,
              maxWidth: `${layout.paperWidthMm}mm`,
              height: `${layout.paperHeightMm}mm`,
              minHeight: `${layout.paperHeightMm}mm`,
              maxHeight: `${layout.paperHeightMm}mm`,
              paddingTop: `${layout.marginTopMm}mm`,
              paddingRight: `${layout.marginRightMm}mm`,
              paddingBottom: `${layout.marginBottomMm}mm`,
              paddingLeft: `${layout.marginLeftMm}mm`,
              margin: 0,
              backgroundColor: '#ffffff',
              color: '#0f172a',
              direction: 'rtl',
              overflow: 'hidden',
              display: 'grid',
              gridTemplateColumns: `repeat(${layout.cols}, ${layout.slipWidthMm}mm)`,
              gridTemplateRows: `repeat(${layout.rows}, ${layout.slipHeightMm}mm)`,
              columnGap: `${layout.gapXMm}mm`,
              rowGap: `${layout.gapYMm}mm`,
              justifyContent: 'start',
              alignContent: 'start',
              boxShadow: isPreview ? '0 10px 30px rgba(15, 23, 42, 0.14)' : 'none',
              border: isPreview ? '1px solid #cbd5e1' : 'none',
              transform: isPreview && previewScale !== 1 ? `scale(${previewScale})` : undefined,
              transformOrigin: isPreview ? 'top center' : undefined,
              pageBreakInside: 'avoid',
              breakInside: 'avoid',
            }}
          >
            {page.slips.map((slip) => {
              const displaySeq = formatNumeralString(String(slip.sequence));
              return (
                <article
                  key={`slip-${slip.studentId}-${slip.classId}-${slip.sectionId}-${slip.sequence}`}
                  className="exam-slip-card"
                  data-student-id={slip.studentId}
                  data-sequence={slip.sequence}
                  style={{
                    boxSizing: 'border-box',
                    width: `${layout.slipWidthMm}mm`,
                    height: `${layout.slipHeightMm}mm`,
                    padding: `${typography.paddingYmm}mm ${typography.paddingXmm}mm`,
                    border: '0.35mm dashed #64748b',
                    borderRadius: '0.8mm',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    direction: 'rtl',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'stretch',
                    justifyContent: 'space-between',
                    gap: `${typography.gapMm}mm`,
                    pageBreakInside: 'avoid',
                    breakInside: 'avoid',
                    fontFamily:
                      "'Zahra Arabic', 'Almarai', 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif",
                  }}
                >
                  {/* Primary Column: Student Name, Class, Section */}
                  <div
                    style={{
                      flex: '1 1 0%',
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: `${Math.max(0.5, typography.gapMm * 0.55)}mm`,
                    }}
                  >
                    {/* Field 1: Student Name */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25mm',
                        minWidth: 0,
                      }}
                    >
                      {!typography.isVeryCompact && (
                        <span
                          style={{
                            fontSize: `${typography.labelFontMm}mm`,
                            lineHeight: 1.1,
                            color: '#475569',
                            fontWeight: 700,
                          }}
                        >
                          اسم الطالب
                        </span>
                      )}
                      <div
                        data-slip-field="name"
                        style={{
                          fontSize: `${typography.nameFontMm}mm`,
                          lineHeight: 1.22,
                          fontWeight: 700,
                          color: '#0f172a',
                          overflow: 'hidden',
                          display: '-webkit-box',
                          WebkitLineClamp: typography.isVeryCompact ? 1 : 2,
                          WebkitBoxOrient: 'vertical',
                          wordBreak: 'break-word',
                        }}
                      >
                        {slip.studentName}
                      </div>
                    </div>

                    {/* Fields 2 & 3: Class & Section */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        columnGap: `${Math.max(1.2, typography.gapMm * 1.1)}mm`,
                        rowGap: '0.4mm',
                        borderTop: '0.25mm solid #e2e8f0',
                        paddingTop: `${Math.max(0.5, typography.paddingYmm * 0.45)}mm`,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'baseline',
                          gap: '0.8mm',
                          minWidth: 0,
                          maxWidth: '100%',
                        }}
                      >
                        <span
                          style={{
                            fontSize: `${typography.labelFontMm}mm`,
                            color: '#475569',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          الصف:
                        </span>
                        <span
                          data-slip-field="class"
                          style={{
                            fontSize: `${typography.metaFontMm}mm`,
                            color: '#0f172a',
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {slip.className}
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'baseline',
                          gap: '0.8mm',
                          minWidth: 0,
                          maxWidth: '100%',
                        }}
                      >
                        <span
                          style={{
                            fontSize: `${typography.labelFontMm}mm`,
                            color: '#475569',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          الشعبة:
                        </span>
                        <span
                          data-slip-field="section"
                          style={{
                            fontSize: `${typography.metaFontMm}mm`,
                            color: '#0f172a',
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {slip.sectionName}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Field 4: Sequence Number */}
                  <div
                    style={{
                      flex: '0 0 auto',
                      minWidth: `${typography.seqBoxMinWidthMm}mm`,
                      borderRight: '0.25mm solid #cbd5e1',
                      paddingRight: `${Math.max(1.2, typography.paddingXmm * 0.7)}mm`,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4mm',
                      textAlign: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontSize: `${typography.labelFontMm}mm`,
                        lineHeight: 1.1,
                        color: '#475569',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      التسلسل
                    </span>
                    <span
                      data-slip-field="sequence"
                      style={{
                        fontSize: `${typography.seqFontMm}mm`,
                        lineHeight: 1.05,
                        fontWeight: 800,
                        color: '#0f172a',
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {displaySeq}
                    </span>
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    );
  }
);

ExamSlipsDocument.displayName = 'ExamSlipsDocument';
