import { choosePattern } from './layout';
import type { GridSystem } from './GridSystem';
import type { MatchResolution, ReformResult } from './types';

export class TileReformer {
  apply(grid: GridSystem, resolution: MatchResolution): ReformResult {
    const byTile = new Map<string, Set<string>>();

    for (const segment of resolution.segments) {
      if (!byTile.has(segment.tileId)) byTile.set(segment.tileId, new Set());
      byTile.get(segment.tileId)!.add(segment.segmentId);
    }

    const removedTiles = [];
    const changedTiles = [];

    for (const tile of grid.getTiles()) {
      const removedSegmentIds = byTile.get(tile.id);
      if (!removedSegmentIds) continue;

      tile.segments = tile.segments.filter((segment) => !removedSegmentIds.has(segment.id));

      if (tile.segments.length === 0) {
        grid.removeTile(tile);
        removedTiles.push(tile);
      } else {
        tile.pattern = choosePattern(tile.segments.length, tile.pattern);
        changedTiles.push(tile);
      }
    }

    return { changedTiles, removedTiles };
  }
}
