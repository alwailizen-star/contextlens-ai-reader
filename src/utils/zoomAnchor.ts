export interface PageBox {
  pageNum: number;
  top: number;
  height: number;
}

export interface ScrollAnchor {
  pageNum: number;
  fraction: number;
}

/**
 * Finds the page intersecting (or closest to) the viewport focal line and records
 * the normalized vertical position inside that page so zoom changes keep the
 * exact same page and reading line anchored on screen.
 */
export function computeScrollAnchor(
  pages: PageBox[],
  viewportTop: number,
  viewportHeight: number,
  focalRatio = 0.3,
): ScrollAnchor | null {
  if (!pages.length) return null;
  const focalY = viewportTop + viewportHeight * focalRatio;

  for (const p of pages) {
    const bottom = p.top + p.height;
    if (focalY >= p.top && focalY <= bottom) {
      const frac = p.height > 0 ? (focalY - p.top) / p.height : 0;
      return { pageNum: p.pageNum, fraction: Math.min(Math.max(0, frac), 1) };
    }
  }

  let best = pages[0];
  let bestDist = Infinity;
  for (const p of pages) {
    const center = p.top + p.height / 2;
    const dist = Math.abs(center - focalY);
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  const rawFrac = best.height > 0 ? (focalY - best.top) / best.height : 0;
  return { pageNum: best.pageNum, fraction: Math.min(Math.max(0, rawFrac), 1) };
}

/**
 * Computes the scrollTop adjustment needed to bring the anchored page fraction
 * back onto the viewport focal line after page sizes change from zooming.
 */
export function computeScrollDelta(
  targetBox: PageBox,
  anchorFraction: number,
  viewportTop: number,
  viewportHeight: number,
  focalRatio = 0.3,
): number {
  const focalY = viewportTop + viewportHeight * focalRatio;
  const anchorY = targetBox.top + targetBox.height * Math.min(Math.max(0, anchorFraction), 1);
  return anchorY - focalY;
}
