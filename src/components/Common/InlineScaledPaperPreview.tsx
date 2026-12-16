import React, { useMemo } from 'react';
import { AlertTriangle, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { PaperSize, StudentCardDesignMarginsMm } from '../../types';
import { getPaperDimensionsMm } from '../../services/printService';
import { usePaperAutoFit } from '../../hooks/usePaperAutoFit';
import { computeScaledPaperBox } from '../../utils/paperScale';
import { CardDesignOverflowReport } from '../Reports/StudentCardCanvas';

interface InlineScaledPaperPreviewProps {
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
  designMargins: StudentCardDesignMarginsMm;
  overflowReport?: CardDesignOverflowReport | null;
  children: React.ReactNode;
}

export const InlineScaledPaperPreview: React.FC<InlineScaledPaperPreviewProps> = ({
  paperSize,
  orientation,
  designMargins,
  overflowReport,
  children,
}) => {
  const dims = getPaperDimensionsMm(paperSize, orientation === 'landscape');
  const {
    viewportRef,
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

  const scaledBox = useMemo(
    () => computeScaledPaperBox(dims.widthMm, dims.heightMm, activeScale),
    [dims.widthMm, dims.heightMm, activeScale]
  );

  return (
    <div className="w-full max-w-6xl bg-[#E2E8F0] dark:bg-[#000000] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] flex flex-col overflow-hidden h-[70dvh] min-h-[440px] max-h-[880px] print:bg-transparent print:border-none print:rounded-none print:h-auto print:min-h-0 print:max-h-none print:overflow-visible">
      {/* Preview Zoom & Fit Toolbar */}
      <div className="no-print shrink-0 px-4 py-2 bg-white/95 dark:bg-[#0D0D0D]/95 border-b border-[#DCE3ED] dark:border-[#242424] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 font-bold text-[#475569] dark:text-[#A3A3A3]">
          <span className="text-[#1E293B] dark:text-[#FFFFFF]">
            مقاس الورقة الحقيقي: {dims.spec.shortLabel} ({dims.widthMm} × {dims.heightMm} مم —{' '}
            {orientation === 'landscape' ? 'أفقي' : 'عمودي'})
          </span>
          <span className="px-2 py-0.5 rounded-md bg-[#3156C9]/10 dark:bg-[#00D878]/12 text-[#3156C9] dark:text-[#00D878] font-mono tabular-nums">
            {fitMode === 'auto' ? `ملاءمة تلقائية: ${zoomPercent}%` : `عرض يدوي: ${zoomPercent}%`}
          </span>
        </div>

        <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
          <button
            type="button"
            onClick={zoomOut}
            disabled={activeScale <= 0.25}
            className="p-1 rounded-md text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-35 cursor-pointer"
            title="تصغير المعاينة"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 font-mono tabular-nums font-bold text-[#1E293B] dark:text-[#FFFFFF] min-w-[42px] text-center">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            disabled={activeScale >= 2}
            className="p-1 rounded-md text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-35 cursor-pointer"
            title="تكبير المعاينة"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              fitMode === 'auto'
                ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                : 'bg-white dark:bg-[#0D0D0D] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/30 dark:border-[#00D878]/35 hover:bg-[#3156C9]/10 dark:hover:bg-[#00D878]/12'
            }`}
            title="ضبط الورقة تلقائياً لتظهر كاملة داخل مساحة المعاينة"
          >
            <Maximize2 className="w-3 h-3" />
            <span>ملاءمة الورقة</span>
          </button>
        </div>
      </div>

      {/* Overflow Alert Banner */}
      {overflowReport?.hasOverflow && (
        <div className="no-print shrink-0 px-4 py-2 bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-800/70 text-[11px] font-bold text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <span>
            تنبيه تجاوز حدود الورقة (يبقى المقاس الحقيقي {dims.widthMm} × {dims.heightMm} مم ثابتاً):{' '}
            {overflowReport.reasons.join(' • ')}
          </span>
        </div>
      )}

      {/* Centered Auto-Fit Scroll Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 min-h-0 w-full overflow-auto p-4 sm:p-6 flex print:block print:overflow-visible print:p-0"
        dir="ltr"
      >
        <div
          style={{
            width: `${scaledBox.scaledWidthPx}px`,
            height: `${scaledBox.scaledHeightPx}px`,
            margin: 'auto',
            position: 'relative',
            flexShrink: 0,
          }}
          className="print:static print:w-full print:h-auto print:m-0"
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
            className="bg-white text-slate-950 rounded-xs shadow-lg border border-slate-300 dark:border-slate-700 font-sans flex flex-col box-border print:static print:transform-none print:border-none print:shadow-none print:p-0 print:w-full print:h-auto"
            data-sa-print-paper="true"
            dir="rtl"
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
