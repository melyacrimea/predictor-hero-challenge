/**
 * Geometry taken from the Figma frame "Hero challenge" (node 5125:9100),
 * a 1080 × 1920 portrait artboard. All values are artboard pixels; the stage
 * is scaled uniformly to fit the screen.
 */
export const STAGE = { width: 1080, height: 1920 } as const;

export const LAYOUT = {
  header: { left: 140, top: 110, width: 800 },
  timer: { left: 376, top: 310, width: 328, height: 111 },
  /** Price-chart area (Figma background "Rectangle" sits at y 403–1230). */
  chart: { top: 403, bottom: 1230 },
  /**
   * Mascot box. Figma places its character render at x -30 / y 590 with the
   * visible silhouette spanning x 30–1032, top 622. The local mascot-hold.png
   * (2357 × 2966) is fitted to that silhouette.
   */
  mascot: { left: -8.5, top: 588, width: 1132, height: 1424.5 },
  /** Bottom darkening ("Image Mask" in Figma): y 938–1938, gradient 9.94°. */
  mascotShade: { top: 938, height: 1000 },
  button: { left: 140, top: 1555, width: 800, height: 156 },
  /** Decorative 3D cursor: 175.34 px square rotated -14.49°, centred at (872.8, 1739.8). */
  cursor: { left: 785.1, top: 1652.1, size: 175.34, rotate: -14.49 },
} as const;

/**
 * mascot-like.png has a different canvas (2414 × 2937) and framing. Measured by
 * aligning the head region (scale 1.006, offset 106 / -22 px), the like image
 * is placed inside the hold box at these percentages so the head does not jump
 * on the pose change.
 */
export const LIKE_IN_HOLD_BOX = {
  left: -4.476,
  top: 0.741,
  width: 101.82,
  height: 98.43,
} as const;
