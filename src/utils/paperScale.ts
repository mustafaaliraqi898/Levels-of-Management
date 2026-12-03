export const MM_TO_PX = 96 / 25.4;

export function mmToPx(mm: number): number {
  if (!Number.isFinite(mm) || mm <= 0) return 0;
  return mm * MM_TO_PX;
}

export interface AutoFitScaleInput {
  containerWidthPx: number;
  containerHeightPx: number;
  paperWidthMm: number;
  paperHeightMm: number;
  paddingX?: number;
  paddingY?: number;
  minScale?: number;
  maxScale?: number;
  allowUpscale?: boolean;
}

/**
 * Computes the screen-only scale factor so the full physical paper sheet
 * (all 4 edges) fits inside the available preview viewport while preserving
 * exact physical proportions. Never mutates physical paper dimensions.
 */
export function computeAutoFitScale({
  containerWidthPx,
  containerHeightPx,
  paperWidthMm,
  paperHeightMm,
  paddingX = 32,
  paddingY = 32,
  minScale = 0.25,
  maxScale = 2,
  allowUpscale = false,
}: AutoFitScaleInput): number {
  const paperWidthPx = mmToPx(paperWidthMm);
  const paperHeightPx = mmToPx(paperHeightMm);

  if (paperWidthPx <= 0 || paperHeightPx <= 0) return 1;
  if (containerWidthPx <= 0 || containerHeightPx <= 0) return 1;

  const availW = Math.max(80, containerWidthPx - Math.max(0, paddingX));
  const availH = Math.max(80, containerHeightPx - Math.max(0, paddingY));

  const scaleX = availW / paperWidthPx;
  const scaleY = availH / paperHeightPx;
  const rawFit = Math.min(scaleX, scaleY);

  const upperBound = allowUpscale ? maxScale : Math.min(1, maxScale);
  const clamped = Math.max(minScale, Math.min(upperBound, rawFit));

  // Floor at 3 decimal places to prevent sub-pixel rounding from causing spurious scrollbars
  return Math.max(minScale, Math.floor(clamped * 1000) / 1000);
}

export interface ScaledPaperBoxMetrics {
  unscaledWidthPx: number;
  unscaledHeightPx: number;
  scaledWidthPx: number;
  scaledHeightPx: number;
}

/**
 * Computes exact layout box pixel dimensions for wrapping a CSS-transformed
 * paper sheet without ghost overflow in scrollable or RTL containers.
 */
export function computeScaledPaperBox(
  paperWidthMm: number,
  paperHeightMm: number,
  scale: number,
  measuredContentHeightPx?: number
): ScaledPaperBoxMetrics {
  const unscaledWidthPx = mmToPx(paperWidthMm);
  const baseHeightPx = mmToPx(paperHeightMm);
  const unscaledHeightPx =
    typeof measuredContentHeightPx === 'number' && Number.isFinite(measuredContentHeightPx)
      ? Math.max(baseHeightPx, measuredContentHeightPx)
      : baseHeightPx;

  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;

  return {
    unscaledWidthPx,
    unscaledHeightPx,
    scaledWidthPx: Math.ceil(unscaledWidthPx * safeScale),
    scaledHeightPx: Math.ceil(unscaledHeightPx * safeScale),
  };
}
