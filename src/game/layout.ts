import type { EdgeSegment, SegmentRect, Side, TileModel, TilePattern } from './types';

const EPSILON = 0.001;

export function choosePattern(segmentCount: number, current?: TilePattern): TilePattern {
  if (segmentCount <= 1) return 'single';
  if (segmentCount === 2) {
    return current === 'splitH' || current === 'triH' ? 'splitH' : 'splitV';
  }
  if (segmentCount === 3) {
    return current === 'splitH' || current === 'triH' ? 'triH' : 'triV';
  }
  return 'quad';
}

export function getSegmentRects(tile: TileModel): SegmentRect[] {
  if (tile.segments.length === 0) return [];

  const [a, b, c, d] = tile.segments;

  if (tile.segments.length === 1 || tile.pattern === 'single') {
    return [{ segment: a, x: 0, y: 0, width: 1, height: 1 }];
  }

  if (tile.segments.length === 2) {
    if (tile.pattern === 'splitH') {
      return [
        { segment: a, x: 0, y: 0, width: 1, height: 0.5 },
        { segment: b, x: 0, y: 0.5, width: 1, height: 0.5 },
      ];
    }

    return [
      { segment: a, x: 0, y: 0, width: 0.5, height: 1 },
      { segment: b, x: 0.5, y: 0, width: 0.5, height: 1 },
    ];
  }

  if (tile.segments.length === 3) {
    if (tile.pattern === 'triH') {
      return [
        { segment: a, x: 0, y: 0, width: 1, height: 0.5 },
        { segment: b, x: 0, y: 0.5, width: 0.5, height: 0.5 },
        { segment: c, x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
      ];
    }

    return [
      { segment: a, x: 0, y: 0, width: 0.5, height: 1 },
      { segment: b, x: 0.5, y: 0, width: 0.5, height: 0.5 },
      { segment: c, x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
    ];
  }

  return [
    { segment: a, x: 0, y: 0, width: 0.5, height: 0.5 },
    { segment: b, x: 0.5, y: 0, width: 0.5, height: 0.5 },
    { segment: c, x: 0, y: 0.5, width: 0.5, height: 0.5 },
    { segment: d, x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
  ];
}

export function getEdgeSegments(tile: TileModel, side: Side): EdgeSegment[] {
  return getSegmentRects(tile)
    .filter((rect) => touchesSide(rect, side))
    .map((rect) => {
      const horizontal = side === 'left' || side === 'right';
      const start = horizontal ? rect.y : rect.x;
      const end = horizontal ? rect.y + rect.height : rect.x + rect.width;
      return {
        tile,
        segment: rect.segment,
        side,
        start,
        end,
        midpoint: start + (end - start) / 2,
      };
    });
}

export function getOppositeSide(side: Side): Side {
  if (side === 'left') return 'right';
  if (side === 'right') return 'left';
  if (side === 'top') return 'bottom';
  return 'top';
}

export function getOverlap(a: EdgeSegment, b: EdgeSegment): number {
  return Math.min(a.end, b.end) - Math.max(a.start, b.start);
}

function touchesSide(rect: SegmentRect, side: Side): boolean {
  if (side === 'left') return rect.x <= EPSILON;
  if (side === 'right') return rect.x + rect.width >= 1 - EPSILON;
  if (side === 'top') return rect.y <= EPSILON;
  return rect.y + rect.height >= 1 - EPSILON;
}
