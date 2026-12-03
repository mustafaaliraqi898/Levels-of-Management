import { useCallback, useEffect, useMemo, useState } from 'react';
import { computeAutoFitScale } from '../utils/paperScale';

export type PaperFitMode = 'auto' | 'manual';

export interface UsePaperAutoFitOptions {
  paperWidthMm: number;
  paperHeightMm: number;
  extraPaddingX?: number;
  extraPaddingY?: number;
  minScale?: number;
  maxScale?: number;
  allowUpscale?: boolean;
  resetKey?: string | number | boolean;
}

export function usePaperAutoFit({
  paperWidthMm,
  paperHeightMm,
  extraPaddingX = 16,
  extraPaddingY = 16,
  minScale = 0.25,
  maxScale = 2,
  allowUpscale = false,
  resetKey,
}: UsePaperAutoFitOptions) {
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const [viewportMetrics, setViewportMetrics] = useState<{
    width: number;
    height: number;
    padX: number;
    padY: number;
  }>({ width: 0, height: 0, padX: 32, padY: 32 });

  const [fitMode, setFitMode] = useState<PaperFitMode>('auto');
  const [manualZoom, setManualZoom] = useState<number>(1);

  // Automatically re-enter Auto Fit when paper dimensions, orientation, or modal session change
  useEffect(() => {
    setFitMode('auto');
  }, [paperWidthMm, paperHeightMm, resetKey]);

  useEffect(() => {
    if (!viewportEl || typeof window === 'undefined') return;

    const measure = () => {
      const style = window.getComputedStyle(viewportEl);
      const padLeft = parseFloat(style.paddingLeft) || 0;
      const padRight = parseFloat(style.paddingRight) || 0;
      const padTop = parseFloat(style.paddingTop) || 0;
      const padBottom = parseFloat(style.paddingBottom) || 0;

      const width = viewportEl.clientWidth;
      const height = viewportEl.clientHeight;
      const padX = padLeft + padRight + extraPaddingX;
      const padY = padTop + padBottom + extraPaddingY;

      setViewportMetrics((prev) => {
        if (
          prev.width === width &&
          prev.height === height &&
          prev.padX === padX &&
          prev.padY === padY
        ) {
          return prev;
        }
        return { width, height, padX, padY };
      });
    };

    measure();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measure());
      observer.observe(viewportEl);
    }

    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [viewportEl, extraPaddingX, extraPaddingY]);

  const fitScale = useMemo(
    () =>
      computeAutoFitScale({
        containerWidthPx: viewportMetrics.width,
        containerHeightPx: viewportMetrics.height,
        paperWidthMm,
        paperHeightMm,
        paddingX: viewportMetrics.padX,
        paddingY: viewportMetrics.padY,
        minScale,
        maxScale,
        allowUpscale,
      }),
    [
      viewportMetrics.width,
      viewportMetrics.height,
      viewportMetrics.padX,
      viewportMetrics.padY,
      paperWidthMm,
      paperHeightMm,
      minScale,
      maxScale,
      allowUpscale,
    ]
  );

  const activeScale = fitMode === 'auto' ? fitScale : manualZoom;

  const zoomIn = useCallback(() => {
    const base = fitMode === 'auto' ? fitScale : manualZoom;
    const next = Math.min(maxScale, Math.round((base + 0.1) * 100) / 100);
    setManualZoom(next);
    setFitMode('manual');
  }, [fitMode, fitScale, manualZoom, maxScale]);

  const zoomOut = useCallback(() => {
    const base = fitMode === 'auto' ? fitScale : manualZoom;
    const next = Math.max(minScale, Math.round((base - 0.1) * 100) / 100);
    setManualZoom(next);
    setFitMode('manual');
  }, [fitMode, fitScale, manualZoom, minScale]);

  const fitToScreen = useCallback(() => {
    setFitMode('auto');
  }, []);

  const setManualScale = useCallback(
    (scale: number) => {
      const clamped = Math.max(minScale, Math.min(maxScale, Math.round(scale * 100) / 100));
      setManualZoom(clamped);
      setFitMode('manual');
    },
    [minScale, maxScale]
  );

  return {
    viewportRef: setViewportEl,
    viewportSize: { width: viewportMetrics.width, height: viewportMetrics.height },
    fitMode,
    fitScale,
    activeScale,
    zoomPercent: Math.round(activeScale * 100),
    zoomIn,
    zoomOut,
    fitToScreen,
    setManualScale,
  };
}
