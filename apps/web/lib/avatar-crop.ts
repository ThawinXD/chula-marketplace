export interface CropGeometryInput {
  imgWidth: number;
  imgHeight: number;
  viewportSize: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface CropLayout {
  baseScale: number;
  scale: number;
  drawnWidth: number;
  drawnHeight: number;
  maxOffsetX: number;
  maxOffsetY: number;
  clampedOffsetX: number;
  clampedOffsetY: number;
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes image draw dimensions and clamped pan bounds so the cropped circle
 * always remains 100% covered by the source photo across any zoom >= 1.
 */
export function computeCropLayout(input: CropGeometryInput): CropLayout {
  const safeWidth = Math.max(1, input.imgWidth);
  const safeHeight = Math.max(1, input.imgHeight);
  const safeViewport = Math.max(1, input.viewportSize);
  const safeZoom = Math.min(3, Math.max(1, input.zoom));

  const baseScale = Math.max(safeViewport / safeWidth, safeViewport / safeHeight);
  const scale = baseScale * safeZoom;
  const drawnWidth = safeWidth * scale;
  const drawnHeight = safeHeight * scale;

  const maxOffsetX = Math.max(0, (drawnWidth - safeViewport) / 2);
  const maxOffsetY = Math.max(0, (drawnHeight - safeViewport) / 2);

  const clampedOffsetX = Math.min(maxOffsetX, Math.max(-maxOffsetX, input.offsetX));
  const clampedOffsetY = Math.min(maxOffsetY, Math.max(-maxOffsetY, input.offsetY));

  return {
    baseScale,
    scale,
    drawnWidth,
    drawnHeight,
    maxOffsetX,
    maxOffsetY,
    clampedOffsetX,
    clampedOffsetY,
  };
}

/**
 * Maps the centered viewport cutout back into clamped pixel coordinates on the source bitmap.
 */
export function computeSourceCropRect(input: CropGeometryInput): SourceCropRect {
  const layout = computeCropLayout(input);
  const sw = Math.min(input.imgWidth, input.viewportSize / layout.scale);
  const sh = Math.min(input.imgHeight, input.viewportSize / layout.scale);

  const rawSx = (layout.drawnWidth / 2 - input.viewportSize / 2 - layout.clampedOffsetX) / layout.scale;
  const rawSy =
    (layout.drawnHeight / 2 - input.viewportSize / 2 - layout.clampedOffsetY) / layout.scale;

  const sx = Math.min(Math.max(0, rawSx), Math.max(0, input.imgWidth - sw));
  const sy = Math.min(Math.max(0, rawSy), Math.max(0, input.imgHeight - sh));

  return { sx, sy, sw, sh };
}
