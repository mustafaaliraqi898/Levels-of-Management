import React from 'react';
import {
  DEFAULT_EXAM_SLIPS_TEXT_STYLES,
  ExamSlipEntry,
  ExamSlipLayoutMetrics,
  ExamSlipPage,
  ExamSlipTypography,
  ExamSlipsTextStylesConfig,
  computeExamSlipTypography,
  resolveExamSlipFontCss,
} from '../../utils/examSlipsUtils';
import { formatNumeralString } from '../../utils/numberFormat';

export interface ExamSlipCardProps {
  slip: ExamSlipEntry;
  layout: ExamSlipLayoutMetrics;
  typography: ExamSlipTypography;
  textStyles?: ExamSlipsTextStylesConfig;
}

/**
 * Single exam slip card rendered identically across:
 * - Mini live formatting preview
 * - Full page live preview
 * - Print output
 * - PDF export
 * Strictly displays ONLY the 4 authorized fields with zero cross-coupling
 * between Student Name styling and Class & Section styling.
 */
export const ExamSlipCard: React.FC<ExamSlipCardProps> = ({
  slip,
  layout,
  typography,
  textStyles = DEFAULT_EXAM_SLIPS_TEXT_STYLES,
}) => {
  const displaySeq = formatNumeralString(String(slip.sequence));
  const nameStyle = textStyles.studentName;
  const metaStyle = textStyles.classSection;

  const nameFontCss = resolveExamSlipFontCss(nameStyle.fontFamily);
  const nameFontMm = nameStyle.fontSizeMm ?? typography.nameFontMm;
  const nameWeightNum = nameStyle.fontWeight === 'bold' ? 700 : 400;
  const nameAlignItems =
    nameStyle.textAlign === 'right'
      ? 'flex-start'
      : nameStyle.textAlign === 'left'
      ? 'flex-end'
      : 'center';
  const nameTransform =
    nameStyle.offsetXMm !== 0 || nameStyle.offsetYMm !== 0
      ? `translate(${nameStyle.offsetXMm}mm, ${nameStyle.offsetYMm}mm)`
      : undefined;

  const metaFontCss = resolveExamSlipFontCss(metaStyle.fontFamily);
  const metaFontMm = metaStyle.fontSizeMm ?? typography.metaFontMm;
  const metaLabelFontMm = Math.min(
    typography.labelFontMm,
    Math.round(Math.max(1.5, metaFontMm * 0.92) * 100) / 100
  );
  const metaWeightNum = metaStyle.fontWeight === 'bold' ? 700 : 400;
  const metaJustifyContent =
    metaStyle.textAlign === 'right'
      ? 'flex-start'
      : metaStyle.textAlign === 'left'
      ? 'flex-end'
      : 'center';
  const metaColumnGapMm =
    metaStyle.itemGapXMm !== null
      ? metaStyle.itemGapXMm
      : Math.max(1.2, typography.gapMm * 1.1);
  const metaPaddingTopMm =
    metaStyle.paddingTopMm !== null
      ? metaStyle.paddingTopMm
      : Math.max(0.5, typography.paddingYmm * 0.45);
  const metaTransform =
    metaStyle.offsetXMm !== 0 || metaStyle.offsetYMm !== 0
      ? `translate(${metaStyle.offsetXMm}mm, ${metaStyle.offsetYMm}mm)`
      : undefined;

  return (
    <article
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
      {/* Primary Column: Two isolated flex zones (Student Name vs Class & Section) */}
      <div
        style={{
          flex: '1 1 0%',
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: `${Math.max(0.5, typography.gapMm * 0.55)}mm`,
          overflow: 'hidden',
        }}
      >
        {/* Zone 1: Student Name (100% independent styling & position) */}
        <div
          data-slip-zone="name"
          style={{
            flex: '1.3 1 0%',
            minWidth: 0,
            minHeight: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: nameAlignItems,
            justifyContent: nameStyle.verticalAlign,
            paddingTop: nameStyle.marginTopMm > 0 ? `${nameStyle.marginTopMm}mm` : undefined,
            paddingBottom:
              nameStyle.marginBottomMm > 0 ? `${nameStyle.marginBottomMm}mm` : undefined,
            paddingLeft: nameStyle.paddingXMm > 0 ? `${nameStyle.paddingXMm}mm` : undefined,
            paddingRight: nameStyle.paddingXMm > 0 ? `${nameStyle.paddingXMm}mm` : undefined,
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: nameAlignItems,
              gap: '0.25mm',
              width: '100%',
              minWidth: 0,
              textAlign: nameStyle.textAlign,
              transform: nameTransform,
            }}
          >
            {!typography.isVeryCompact && (
              <span
                data-slip-label="name"
                style={{
                  fontFamily: nameFontCss,
                  fontSize: `${typography.labelFontMm}mm`,
                  lineHeight: 1.1,
                  color: '#475569',
                  fontWeight: 700,
                  width: '100%',
                  textAlign: nameStyle.textAlign,
                }}
              >
                اسم الطالب
              </span>
            )}
            <div
              data-slip-field="name"
              style={{
                fontFamily: nameFontCss,
                fontSize: `${nameFontMm}mm`,
                lineHeight: 1.22,
                fontWeight: nameWeightNum,
                color: nameStyle.color,
                textAlign: nameStyle.textAlign,
                width: '100%',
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
        </div>

        {/* Zone 2: Class & Section (100% independent styling & position) */}
        <div
          data-slip-zone="class-section"
          style={{
            flex: '1 1 0%',
            minWidth: 0,
            minHeight: 0,
            overflow: 'hidden',
            borderTop: '0.25mm solid #e2e8f0',
            paddingTop: `${metaPaddingTopMm}mm`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: metaStyle.verticalAlign,
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              justifyContent: metaJustifyContent,
              columnGap: `${metaColumnGapMm}mm`,
              rowGap: `${metaStyle.itemGapYMm}mm`,
              width: '100%',
              minWidth: 0,
              fontFamily: metaFontCss,
              textAlign: metaStyle.textAlign,
              transform: metaTransform,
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
                data-slip-label="class"
                style={{
                  fontFamily: metaFontCss,
                  fontSize: `${metaLabelFontMm}mm`,
                  color: metaStyle.color,
                  opacity: 0.78,
                  fontWeight: metaWeightNum,
                  whiteSpace: 'nowrap',
                }}
              >
                الصف:
              </span>
              <span
                data-slip-field="class"
                style={{
                  fontFamily: metaFontCss,
                  fontSize: `${metaFontMm}mm`,
                  color: metaStyle.color,
                  fontWeight: metaWeightNum,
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
                data-slip-label="section"
                style={{
                  fontFamily: metaFontCss,
                  fontSize: `${metaLabelFontMm}mm`,
                  color: metaStyle.color,
                  opacity: 0.78,
                  fontWeight: metaWeightNum,
                  whiteSpace: 'nowrap',
                }}
              >
                الشعبة:
              </span>
              <span
                data-slip-field="section"
                style={{
                  fontFamily: metaFontCss,
                  fontSize: `${metaFontMm}mm`,
                  color: metaStyle.color,
                  fontWeight: metaWeightNum,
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
      </div>

      {/* Field 4: Sequence Number (Strictly untouched) */}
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
};

export interface ExamSlipsDocumentProps {
  pages: ExamSlipPage[];
  layout: ExamSlipLayoutMetrics;
  /** Independent text formatting settings for Student Name and Class & Section */
  textStyles?: ExamSlipsTextStylesConfig;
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
      textStyles = DEFAULT_EXAM_SLIPS_TEXT_STYLES,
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
            {page.slips.map((slip) => (
              <ExamSlipCard
                key={`slip-${slip.studentId}-${slip.classId}-${slip.sectionId}-${slip.sequence}`}
                slip={slip}
                layout={layout}
                typography={typography}
                textStyles={textStyles}
              />
            ))}
          </section>
        ))}
      </div>
    );
  }
);

ExamSlipsDocument.displayName = 'ExamSlipsDocument';
