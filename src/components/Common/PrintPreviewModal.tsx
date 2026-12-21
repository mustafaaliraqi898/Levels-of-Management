import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_EXIT, EASE_OUT_EXPO } from '../../motion/tokens';
import {
  Printer,
  FileDown,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Monitor,
  FileSpreadsheet,
  Image as ImageIcon
} from 'lucide-react';
import { PaperSize, PrinterDevice } from '../../types';
import {
  getInstalledPrinters,
  executePrint,
  exportToPdf,
  exportToImages,
  isElectron,
  PAPER_SIZE_SPECS,
  getPaperDimensionsMm,
  PrintProgress
} from '../../services/printService';
import { usePaperAutoFit } from '../../hooks/usePaperAutoFit';
import { computeScaledPaperBox } from '../../utils/paperScale';

interface PrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  defaultOrientation?: 'landscape' | 'portrait';
  orientation?: 'landscape' | 'portrait';
  onOrientationChange?: (orientation: 'landscape' | 'portrait') => void;
  defaultPageSize?: PaperSize;
  pageSize?: PaperSize;
  onPageSizeChange?: (pageSize: PaperSize) => void;
  availablePageSizes?: PaperSize[];
  showPageSizeSelector?: boolean;
  showOrientationSelector?: boolean;
  suggestedFileName?: string;
  isBatchMultiPage?: boolean;
  customPaddingMm?: { top: number; right: number; bottom: number; left: number };
  children: React.ReactNode;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  defaultOrientation = 'landscape',
  orientation: controlledOrientation,
  onOrientationChange,
  defaultPageSize = 'A4',
  pageSize: controlledPageSize,
  onPageSizeChange,
  availablePageSizes = ['A5', 'A4'],
  showPageSizeSelector = true,
  showOrientationSelector = true,
  suggestedFileName,
  isBatchMultiPage = false,
  customPaddingMm,
  children,
}) => {
  const [internalOrientation, setInternalOrientation] = useState<'landscape' | 'portrait'>(defaultOrientation);
  const [internalPageSize, setInternalPageSize] = useState<PaperSize>(defaultPageSize);
  const [printers, setPrinters] = useState<PrinterDevice[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');
  const [isLoadingPrinters, setIsLoadingPrinters] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingImages, setIsExportingImages] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [exportProgress, setExportProgress] = useState<PrintProgress | null>(null);
  const [measuredPaperHeightPx, setMeasuredPaperHeightPx] = useState<number>(0);

  const orientation = controlledOrientation ?? internalOrientation;
  const activePageSize = controlledPageSize ?? internalPageSize;
  const paperDims = getPaperDimensionsMm(activePageSize, orientation === 'landscape');

  const {
    viewportRef: previewViewportRef,
    fitMode,
    activeScale,
    zoomPercent,
    zoomIn,
    zoomOut,
    fitToScreen,
  } = usePaperAutoFit({
    paperWidthMm: paperDims.widthMm,
    paperHeightMm: paperDims.heightMm,
    extraPaddingX: 24,
    extraPaddingY: 24,
    minScale: 0.25,
    maxScale: 2,
    allowUpscale: false,
    resetKey: isOpen ? `${activePageSize}-${orientation}` : 'closed',
  });

  const handleSetOrientation = (next: 'landscape' | 'portrait') => {
    setInternalOrientation(next);
    onOrientationChange?.(next);
  };

  const handleSetPageSize = (next: PaperSize) => {
    setInternalPageSize(next);
    onPageSizeChange?.(next);
  };

  const paperRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef<boolean>(false);
  const exportAbortControllerRef = useRef<AbortController | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDesktop = isElectron();

  const clearStatusTimer = () => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
  };

  const scheduleClearStatus = (delayMs: number) => {
    clearStatusTimer();
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage(null);
      statusTimerRef.current = null;
    }, delayMs);
  };

  const handleCancelExport = () => {
    exportAbortControllerRef.current?.abort();
  };

  useEffect(() => {
    if (!isOpen && exportAbortControllerRef.current) {
      exportAbortControllerRef.current.abort();
      exportAbortControllerRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      exportAbortControllerRef.current?.abort();
      clearStatusTimer();
    };
  }, []);

  // Sync defaults & load printers only when modal transitions to open
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (!controlledOrientation) setInternalOrientation(defaultOrientation);
      if (!controlledPageSize) setInternalPageSize(defaultPageSize);
      fitToScreen();
      loadPrinters();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, defaultOrientation, defaultPageSize, controlledOrientation, controlledPageSize, fitToScreen]);

  // Track rendered paper sheet height (supports multi-page & batch exports cleanly)
  useEffect(() => {
    if (!isOpen || !paperRef.current) return;
    const el = paperRef.current;
    const updateHeight = () => {
      const next = el.scrollHeight || el.offsetHeight || 0;
      setMeasuredPaperHeightPx((prev) => (Math.abs(prev - next) >= 1 ? next : prev));
    };
    updateHeight();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateHeight);
      observer.observe(el);
    }
    return () => observer?.disconnect();
  }, [isOpen, activePageSize, orientation, isBatchMultiPage, children]);

  const scaledPaperBox = useMemo(
    () =>
      computeScaledPaperBox(
        paperDims.widthMm,
        paperDims.heightMm,
        activeScale,
        measuredPaperHeightPx > 0 ? measuredPaperHeightPx : undefined
      ),
    [paperDims.widthMm, paperDims.heightMm, activeScale, measuredPaperHeightPx]
  );

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const loadPrinters = async () => {
    if (!isDesktop) return;
    setIsLoadingPrinters(true);
    try {
      const list = await getInstalledPrinters();
      setPrinters(list);
      if (list.length > 0) {
        const defaultP = list.find((p) => p.isDefault) || list[0];
        setSelectedPrinter(defaultP.name);
      }
    } catch (err) {
      console.warn('Could not load printers list', err);
    } finally {
      setIsLoadingPrinters(false);
    }
  };

  const handleDirectPrint = async (silent: boolean = true) => {
    clearStatusTimer();
    setIsPrinting(true);
    setStatusMessage({ type: 'info', text: 'جاري تجهيز المستند والتأكد من اكتمال تحميل الخطوط والصور...' });

    try {
      const res = await executePrint({
        landscape: orientation === 'landscape',
        pageSize: activePageSize,
        silent: isDesktop ? silent : false,
        deviceName: selectedPrinter || undefined,
        element: paperRef.current,
      });

      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: isDesktop
            ? 'تم إرسال المستند إلى الطابعة بنجاح وبأعلى جودة.'
            : 'تم فتح نافذة الطباعة بنجاح.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'تعذر إتمام عملية الطباعة. يرجى التحقق من اتصال الطابعة.',
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ غير متوقع أثناء الطباعة.',
      });
    } finally {
      setIsPrinting(false);
      scheduleClearStatus(5000);
    }
  };

  const handleExportPdf = async () => {
    clearStatusTimer();
    exportAbortControllerRef.current?.abort();
    const controller = new AbortController();
    exportAbortControllerRef.current = controller;

    setIsExportingPdf(true);
    setExportProgress(null);
    setStatusMessage({ type: 'info', text: 'جاري توليد ملف PDF عالي الدقة...' });

    const safeTitle = suggestedFileName || title || 'تقرير_مدرسي';

    try {
      const res = await exportToPdf({
        title: safeTitle,
        landscape: orientation === 'landscape',
        pageSize: activePageSize,
        element: paperRef.current,
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) {
            setExportProgress(progress);
          }
        },
      });

      if (res.canceled) {
        setStatusMessage(
          controller.signal.aborted
            ? { type: 'info', text: 'تم إلغاء تصدير ملف PDF.' }
            : null
        );
      } else if (res.success) {
        setStatusMessage({
          type: 'success',
          text: res.filePath
            ? `تم حفظ ملف PDF بنجاح في: ${res.filePath}`
            : 'تم إنشاء المستند بنجاح. يرجى اختيار مكان الحفظ.',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'فشل تصدير ملف PDF.',
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء تصدير ملف PDF.',
      });
    } finally {
      if (exportAbortControllerRef.current === controller) {
        exportAbortControllerRef.current = null;
      }
      setExportProgress(null);
      setIsExportingPdf(false);
      scheduleClearStatus(6000);
    }
  };

  const handleExportImages = async () => {
    clearStatusTimer();
    exportAbortControllerRef.current?.abort();
    const controller = new AbortController();
    exportAbortControllerRef.current = controller;

    setIsExportingImages(true);
    setExportProgress(null);
    setStatusMessage({ type: 'info', text: 'جاري تصدير صفحات المعاينة كصور PNG...' });
    try {
      const res = await exportToImages({
        title: suggestedFileName || title || 'فهرست_الطلبة',
        landscape: orientation === 'landscape',
        pageSize: activePageSize,
        element: paperRef.current,
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) {
            setExportProgress(progress);
          }
        },
      });
      if (res.canceled) {
        setStatusMessage(
          controller.signal.aborted
            ? { type: 'info', text: 'تم إلغاء تصدير الصور.' }
            : null
        );
      } else if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `تم حفظ ${res.files?.length || 0} صورة PNG داخل المجلد المحدد.`,
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'فشل تصدير الصور.' });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'حدث خطأ أثناء تصدير الصور.' });
    } finally {
      if (exportAbortControllerRef.current === controller) {
        exportAbortControllerRef.current = null;
      }
      setExportProgress(null);
      setIsExportingImages(false);
      scheduleClearStatus(6000);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="print-preview-modal-root"
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: EASE_OUT_EXPO } }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.14, ease: EASE_EXIT } }}
          className="print-preview-modal-root fixed inset-0 z-[9999] flex flex-col bg-[#111C2A]/80 dark:bg-black/90 backdrop-blur-md text-[#1E293B] dark:text-[#FFFFFF] select-none print:static print:bg-white print:text-black print:p-0 print:m-0 print:overflow-visible print:block print:transform-none! print:opacity-100!"
          dir="rtl"
        >
      {/* Top Application Bar */}
      <div className="no-print bg-white dark:bg-[#0D0D0D] border-b border-[#DCE3ED] dark:border-[#242424] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm shrink-0">
        {/* Title & Document Badge */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#3156C9]/10 dark:bg-[#00D878]/12 border border-[#3156C9]/25 dark:border-[#00D878]/30 text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">{title}</h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#3156C9]/10 dark:bg-[#00D878]/12 text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#00D878]/30">
                معاينة الطباعة الرسمية
              </span>
            </div>
            {subtitle && <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">{subtitle}</p>}
          </div>
        </div>

        {/* Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Paper Size Selector */}
          {showPageSizeSelector && availablePageSizes.length > 1 && (
            <div
              className="flex items-center bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-1 text-xs"
              title="اختيار حجم الورق للطباعة والمعاينة"
            >
              <span className="hidden lg:inline-flex items-center gap-1 px-2 text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                الورق:
              </span>
              {availablePageSizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => handleSetPageSize(size)}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                    activePageSize === size
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-sm'
                      : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                  }`}
                  title={PAPER_SIZE_SPECS[size]?.label || size}
                >
                  {PAPER_SIZE_SPECS[size]?.shortLabel || size}
                </button>
              ))}
            </div>
          )}

          {/* Orientation Toggle */}
          {showOrientationSelector && (
            <div className="flex items-center bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-1 text-xs">
              <button
                type="button"
                onClick={() => handleSetOrientation('landscape')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  orientation === 'landscape'
                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-sm'
                    : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                }`}
                title={`تنسيق ورقة ${activePageSize} بالعرض (Landscape)`}
              >
                <span>أفقي (عرضي)</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetOrientation('portrait')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  orientation === 'portrait'
                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-sm'
                    : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                }`}
                title={`تنسيق ورقة ${activePageSize} بالطول (Portrait)`}
              >
                <span>عمودي (طولي)</span>
              </button>
            </div>
          )}

          {/* Zoom & Auto-Fit Controls */}
          <div className="flex items-center bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-1 text-xs text-[#1E293B] dark:text-[#FFFFFF]">
            <button
              type="button"
              onClick={zoomOut}
              disabled={activeScale <= 0.25}
              className="p-1.5 rounded-md hover:bg-[#DCE3ED] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] disabled:opacity-35 transition-colors cursor-pointer"
              title="تصغير المعاينة"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span
              className="px-2 font-mono tabular-nums text-[11px] font-bold min-w-[44px] text-center"
              title={fitMode === 'auto' ? 'ملاءمة تلقائية للورقة' : 'مقياس عرض يدوي'}
            >
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={activeScale >= 2}
              className="p-1.5 rounded-md hover:bg-[#DCE3ED] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] disabled:opacity-35 transition-colors cursor-pointer"
              title="تكبير المعاينة"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={fitToScreen}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer mr-0.5 ${
                fitMode === 'auto'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'bg-white dark:bg-[#0D0D0D] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/30 dark:border-[#00D878]/35 hover:bg-[#3156C9]/10 dark:hover:bg-[#00D878]/12'
              }`}
              title="ضبط الورقة تلقائياً لتظهر كاملة داخل مساحة المعاينة"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>ملاءمة الورقة</span>
            </button>
          </div>

          {/* Printer Selector (Electron Desktop) */}
          {isDesktop && printers.length > 0 && (
            <div className="flex items-center gap-1.5 bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-2 py-1">
              <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] font-bold hidden md:inline">الطابعة:</span>
              <select
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                className="bg-transparent text-xs text-[#1E293B] dark:text-[#FFFFFF] font-bold outline-none cursor-pointer max-w-[150px] sm:max-w-[200px] truncate"
              >
                {printers.map((p) => (
                  <option key={p.name} value={p.name} className="bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]">
                    {p.name} {p.isDefault ? '(الافتراضية)' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={loadPrinters}
                disabled={isLoadingPrinters}
                className="p-1 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer"
                title="تحديث قائمة الطابعات"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingPrinters ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}

          {/* Action: Export to PDF */}
          <button
            type="button"
            disabled={isExportingPdf || isPrinting || isExportingImages}
            onClick={handleExportPdf}
            className="px-3.5 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
            title="تصدير المستند كملف PDF عالي الدقة"
          >
            {isExportingPdf ? (
              <div className="w-3.5 h-3.5 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            )}
            <span>حفظ كملف PDF</span>
          </button>

          {/* Action: Export the same preview pages as PNG images */}
          {isDesktop && (
            <button
              type="button"
              disabled={isExportingImages || isExportingPdf || isPrinting}
              onClick={handleExportImages}
              className="px-3 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
              title="حفظ كل صفحة من المعاينة كصورة PNG مستقلة"
            >
              {isExportingImages ? (
                <div className="w-3.5 h-3.5 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              )}
              <span>تصدير كصور</span>
            </button>
          )}

          {/* Action: Direct Print / Print Now */}
          <button
            type="button"
            disabled={isPrinting || isExportingPdf}
            onClick={() => handleDirectPrint(true)}
            className="px-4 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00BF6A] text-white dark:text-black font-bold text-xs flex items-center gap-2 cursor-pointer shadow-sm transition-all disabled:opacity-50"
            title="إرسال أمر الطباعة مباشرة إلى الطابعة المحددة"
          >
            {isPrinting ? (
              <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>طباعة المستند</span>
          </button>

          {/* Action: System Dialog Print option */}
          {isDesktop && (
            <button
              type="button"
              disabled={isPrinting || isExportingPdf}
              onClick={() => handleDirectPrint(false)}
              className="p-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] transition-colors cursor-pointer"
              title="طباعة عبر نافذة إعدادات Windows المتقدمة"
            >
              <Monitor className="w-4 h-4" />
            </button>
          )}

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] transition-colors cursor-pointer ml-1"
            title="إغلاق المعاينة (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Floating Status / Feedback Alert */}
      {statusMessage && (
        <div className="no-print px-4 py-2.5 bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] flex flex-wrap items-center justify-center gap-2 text-xs font-bold animate-in slide-in-from-top-2 duration-150">
          {statusMessage.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#10B981] dark:text-[#00D878]" />}
          {statusMessage.type === 'error' && <AlertCircle className="w-4 h-4 text-[#E35D6A]" />}
          {statusMessage.type === 'info' && (
            <div className="w-3.5 h-3.5 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
          )}
          <span
            className={
              statusMessage.type === 'success'
                ? 'text-[#059669] dark:text-[#00D878]'
                : statusMessage.type === 'error'
                ? 'text-[#C83D4B] dark:text-[#F87171]'
                : 'text-[#3156C9] dark:text-[#00D878]'
            }
          >
            {statusMessage.text}
          </span>
          {(isExportingPdf || isExportingImages) && exportProgress && exportProgress.total > 0 && (
            <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-md bg-[#3156C9]/10 dark:bg-[#00D878]/12 text-[#3156C9] dark:text-[#00D878]">
              {exportProgress.percent}%
              {exportProgress.total > 1 ? ` (${exportProgress.completed}/${exportProgress.total})` : ''}
            </span>
          )}
          {(isExportingPdf || isExportingImages) && (
            <button
              type="button"
              onClick={handleCancelExport}
              className="px-2.5 py-1 rounded-lg bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#C83D4B] dark:text-[#F87171] border border-[#E35D6A]/30 text-[11px] font-bold cursor-pointer transition-colors"
            >
              إلغاء التصدير
            </button>
          )}
        </div>
      )}

      {/* Interactive Paper Canvas Viewport */}
      <div
        ref={previewViewportRef}
        className="print-preview-viewport flex-1 min-h-0 overflow-auto p-4 sm:p-6 flex bg-[#E2E8F0] dark:bg-[#000000] print:bg-transparent print:p-0 print:m-0 print:overflow-visible print:block"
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
          className="print:static print:w-full print:h-auto print:m-0"
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${paperDims.widthMm}mm`,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
              transition: 'transform 0.15s ease-out',
            }}
            className="print:static print:transform-none print:w-full"
          >
            <div
              ref={paperRef}
              style={{
                width: `${paperDims.widthMm}mm`,
                minHeight: isBatchMultiPage ? 'auto' : `${paperDims.heightMm}mm`,
                padding: isBatchMultiPage
                  ? 0
                  : customPaddingMm
                  ? `${customPaddingMm.top}mm ${customPaddingMm.right}mm ${customPaddingMm.bottom}mm ${customPaddingMm.left}mm`
                  : `${paperDims.previewPaddingMm}mm`,
              }}
              className={
                isBatchMultiPage
                  ? 'printable-paper-sheet bg-transparent text-slate-950 font-sans select-text transition-all print:transform-none print:shadow-none print:border-none print:m-0 print:p-0 print:w-full flex flex-col'
                  : 'printable-paper-sheet bg-white text-slate-950 rounded-xs shadow-[0_20px_50px_rgba(15,23,42,0.18)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.65)] font-sans select-text border border-slate-300 transition-all print:transform-none print:shadow-none print:border-none print:m-0 print:p-0 print:w-full print:rounded-none flex flex-col box-border'
              }
              data-sa-print-paper="true"
              dir="rtl"
            >
              {children}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Info & Keyboard Hints */}
      <div className="no-print bg-white dark:bg-[#0D0D0D] border-t border-[#DCE3ED] dark:border-[#242424] px-4 py-2 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#A3A3A3] shrink-0">
        <div className="flex items-center gap-4">
          <span>
            ورق الطباعة:{' '}
            <strong className="text-[#1E293B] dark:text-[#FFFFFF]">
              {paperDims.spec.shortLabel} ({paperDims.widthMm} × {paperDims.heightMm} مم {orientation === 'landscape' ? 'أفقي' : 'عمودي'})
            </strong>
          </span>
          <span className="hidden md:inline">
            الألوان والخلفيات: <strong className="text-[#059669] dark:text-[#00D878]">محفوظة بالكامل (Exact Colors)</strong>
          </span>
          {isDesktop && (
            <span className="hidden sm:inline">
              البيئة: <strong className="text-[#1E293B] dark:text-[#FFFFFF]">تطبيق Electron المكتبي</strong>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span>اضغط <kbd className="px-1.5 py-0.5 rounded bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] font-mono text-[10px] text-[#1E293B] dark:text-[#FFFFFF]">Esc</kbd> للخروج</span>
        </div>
      </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
