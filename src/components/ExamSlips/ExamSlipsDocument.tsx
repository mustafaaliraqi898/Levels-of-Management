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

  // 1. Student Data Elements (100% independent)
  const nameStyle = textStyles.studentName;
  const classValStyle = textStyles.className;
  const sectionValStyle = textStyles.sectionName;
  // Row container layout/spacing/position for Class & Section zone
  const metaZoneStyle = textStyles.classSection;

  // 2. Fixed Field Labels (100% independent from student data!)
  const nameLabelStyle = textStyles.fieldLabels.nameLabel;
  const classLabelStyle = textStyles.fieldLabels.classLabel;
  const sectionLabelStyle = textStyles.fieldLabels.sectionLabel;

  // 3. Sequence Elements (label & number 100% independent!)
  const seqLabelStyle = textStyles.sequence.label;
  const seqNumStyle = textStyles.sequence.number;

  // Computed styles — Student Name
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

  // Computed styles — Fixed Name Label (NO coupling to nameStyle!)
  const nameLabelFontCss = resolveExamSlipFontCss(nameLabelStyle.fontFamily);
  const nameLabelFontMm = nameLabelStyle.fontSizeMm ?? typography.labelFontMm;
  const nameLabelWeightNum = nameLabelStyle.fontWeight === 'bold' ? 700 : 400;

  // Computed styles — Class & Section Zone layout
  const metaJustifyContent =
    metaZoneStyle.textAlign === 'right'
      ? 'flex-start'
      : metaZoneStyle.textAlign === 'left'
      ? 'flex-end'
      : 'center';
  const metaColumnGapMm =
    metaZoneStyle.itemGapXMm !== null
      ? metaZoneStyle.itemGapXMm
      : Math.max(1.2, typography.gapMm * 1.1);
  const metaPaddingTopMm =
    metaZoneStyle.paddingTopMm !== null
      ? metaZoneStyle.paddingTopMm
      : Math.max(0.5, typography.paddingYmm * 0.45);
  const metaTransform =
    metaZoneStyle.offsetXMm !== 0 || metaZoneStyle.offsetYMm !== 0
      ? `translate(${metaZoneStyle.offsetXMm}mm, ${metaZoneStyle.offsetYMm}mm)`
      : undefined;

  // Computed styles — Fixed Class Label (independent!)
  const classLabelFontCss = resolveExamSlipFontCss(classLabelStyle.fontFamily);
  const classLabelFontMm = classLabelStyle.fontSizeMm ?? typography.labelFontMm;
  const classLabelWeightNum = classLabelStyle.fontWeight === 'bold' ? 700 : 400;

  // Computed styles — Class Name Value (independent!)
  const classValFontCss = resolveExamSlipFontCss(classValStyle.fontFamily);
  const classValFontMm = classValStyle.fontSizeMm ?? typography.metaFontMm;
  const classValWeightNum = classValStyle.fontWeight === 'bold' ? 700 : 400;

  // Computed styles — Fixed Section Label (independent!)
  const sectionLabelFontCss = resolveExamSlipFontCss(sectionLabelStyle.fontFamily);
  const sectionLabelFontMm = sectionLabelStyle.fontSizeMm ?? typography.labelFontMm;
  const sectionLabelWeightNum = sectionLabelStyle.fontWeight === 'bold' ? 700 : 400;

  // Computed styles — Section Name Value (independent!)
  const sectionValFontCss = resolveExamSlipFontCss(sectionValStyle.fontFamily);
  const sectionValFontMm = sectionValStyle.fontSizeMm ?? typography.metaFontMm;
  const sectionValWeightNum = sectionValStyle.fontWeight === 'bold' ? 700 : 400;

  // Computed styles — Sequence Label (independent!)
  const seqLabelFontCss = resolveExamSlipFontCss(seqLabelStyle.fontFamily);
  const seqLabelFontMm = seqLabelStyle.fontSizeMm ?? typography.labelFontMm;
  const seqLabelWeightNum = seqLabelStyle.fontWeight === 'bold' ? 700 : 400;

  // Computed styles — Sequence Number (independent!)
  const seqNumFontCss = resolveExamSlipFontCss(seqNumStyle.fontFamily);
  const seqNumFontMm = seqNumStyle.fontSizeMm ?? typography.seqFontMm;
  const seqNumWeightNum = seqNumStyle.fontWeight === 'bold' ? 800 : 400;
  const seqNumAlignItems =
    seqNumStyle.textAlign === 'right'
      ? 'flex-start'
      : seqNumStyle.textAlign === 'left'
      ? 'flex-end'
      : 'center';
  const seqNumTransform =
    seqNumStyle.offsetXMm !== 0 || seqNumStyle.offsetYMm !== 0
      ? `translate(${seqNumStyle.offsetXMm}mm, ${seqNumStyle.offsetYMm}mm)`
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
        {/* Zone 1: Name Label (independent) + Student Name (independent) */}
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
                  fontFamily: nameLabelFontCss,
                  fontSize: `${nameLabelFontMm}mm`,
                  lineHeight: 1.1,
                  color: nameLabelStyle.color,
                  fontWeight: nameLabelWeightNum,
                  width: '100%',
                  textAlign: nameLabelStyle.textAlign,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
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

        {/* Zone 2: Independent Class Label/Value + Independent Section Label/Value */}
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
            justifyContent: metaZoneStyle.verticalAlign,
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
              rowGap: `${metaZoneStyle.itemGapYMm}mm`,
              width: '100%',
              minWidth: 0,
              textAlign: metaZoneStyle.textAlign,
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
                  fontFamily: classLabelFontCss,
                  fontSize: `${classLabelFontMm}mm`,
                  color: classLabelStyle.color,
                  fontWeight: classLabelWeightNum,
                  textAlign: classLabelStyle.textAlign,
                  whiteSpace: 'nowrap',
                }}
              >
                الصف:
              </span>
              <span
                data-slip-field="class"
                style={{
                  fontFamily: classValFontCss,
                  fontSize: `${classValFontMm}mm`,
                  color: classValStyle.color,
                  fontWeight: classValWeightNum,
                  textAlign: classValStyle.textAlign,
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
                  fontFamily: sectionLabelFontCss,
                  fontSize: `${sectionLabelFontMm}mm`,
                  color: sectionLabelStyle.color,
                  fontWeight: sectionLabelWeightNum,
                  textAlign: sectionLabelStyle.textAlign,
                  whiteSpace: 'nowrap',
                }}
              >
                الشعبة:
              </span>
              <span
                data-slip-field="section"
                style={{
                  fontFamily: sectionValFontCss,
                  fontSize: `${sectionValFontMm}mm`,
                  color: sectionValStyle.color,
                  fontWeight: sectionValWeightNum,
                  textAlign: sectionValStyle.textAlign,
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

      {/* Zone 3: Sequence Label (independent) + Sequence Number (independent & repositionable) */}
      <div
        data-slip-zone="sequence"
        style={{
          flex: '0 0 auto',
          minWidth: `${typography.seqBoxMinWidthMm}mm`,
          maxWidth: '40%',
          borderRight: '0.25mm solid #cbd5e1',
          paddingRight: `${Math.max(1.2, typography.paddingXmm * 0.7)}mm`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          gap: '0.4mm',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        <span
          data-slip-label="sequence"
          style={{
            fontFamily: seqLabelFontCss,
            fontSize: `${seqLabelFontMm}mm`,
            lineHeight: 1.1,
            color: seqLabelStyle.color,
            fontWeight: seqLabelWeightNum,
            textAlign: seqLabelStyle.textAlign,
            width: '100%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flexShrink: 0,
          }}
        >
          التسلسل
        </span>
        <div
          style={{
            flex: '1 1 0%',
            minHeight: 0,
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: seqNumAlignItems,
            justifyContent: seqNumStyle.verticalAlign,
            overflow: 'hidden',
          }}
        >
          <span
            data-slip-field="sequence"
            style={{
              fontFamily: seqNumFontCss,
              fontSize: `${seqNumFontMm}mm`,
              lineHeight: 1.05,
              fontWeight: seqNumWeightNum,
              color: seqNumStyle.color,
              textAlign: seqNumStyle.textAlign,
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
              width: '100%',
              transform: seqNumTransform,
            }}
          >
            {displaySeq}
          </span>
        </div>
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
