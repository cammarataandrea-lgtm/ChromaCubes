import { getEdgeSegments, getOppositeSide, getOverlap } from './layout';
import type { GridSystem } from './GridSystem';
import { COLOR_KEYS, GRID_SIZE, type ColorKey, type MatchResolution, type MatchedSegment, type Side } from './types';

const SIDE_DELTAS: Array<{ side: Side; row: number; col: number }> = [
  { side: 'right', row: 0, col: 1 },
  { side: 'bottom', row: 1, col: 0 },
];

export class MatchResolver {
  findMatches(grid: GridSystem): MatchResolution {
    const matched = new Map<string, MatchedSegment>();
    const byColor: Partial<Record<ColorKey, number>> = {};

    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        const tile = grid.getTileAt(row, col);
        if (!tile) continue;

        for (const delta of SIDE_DELTAS) {
          const neighbor = grid.getTileAt(row + delta.row, col + delta.col);
          if (!neighbor) continue;

          const edge = getEdgeSegments(tile, delta.side);
          const neighborEdge = getEdgeSegments(neighbor, getOppositeSide(delta.side));

          for (const a of edge) {
            for (const b of neighborEdge) {
              if (a.segment.color !== b.segment.color || getOverlap(a, b) <= 0.01) continue;

              addMatchedSegment(matched, {
                tileId: tile.id,
                segmentId: a.segment.id,
                color: a.segment.color,
                row: tile.row,
                col: tile.col,
                side: delta.side,
                gridX: tile.col + (delta.side === 'right' ? 1 : a.midpoint),
                gridY: tile.row + (delta.side === 'bottom' ? 1 : a.midpoint),
              });

              addMatchedSegment(matched, {
                tileId: neighbor.id,
                segmentId: b.segment.id,
                color: b.segment.color,
                row: neighbor.row,
                col: neighbor.col,
                side: getOppositeSide(delta.side),
                gridX: neighbor.col + (delta.side === 'right' ? 0 : b.midpoint),
                gridY: neighbor.row + (delta.side === 'bottom' ? 0 : b.midpoint),
              });
            }
          }
        }
      }
    }

    for (const segment of matched.values()) {
      byColor[segment.color] = (byColor[segment.color] ?? 0) + 1;
    }

    for (const color of COLOR_KEYS) {
      if (byColor[color] === 0) delete byColor[color];
    }

    return { segments: [...matched.values()], byColor };
  }

  hasAnyMatch(grid: GridSystem): boolean {
    return this.findMatches(grid).segments.length > 0;
  }
}

function addMatchedSegment(matched: Map<string, MatchedSegment>, segment: MatchedSegment) {
  matched.set(`${segment.tileId}:${segment.segmentId}`, segment);
}
