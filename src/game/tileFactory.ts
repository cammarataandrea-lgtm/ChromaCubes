import { choosePattern } from './layout';
import type { ColorKey, LevelDefinition, TileModel, TilePattern } from './types';

let tileCounter = 0;
let segmentCounter = 0;

interface RandomTileOptions {
  forcedColors?: ColorKey[];
  preferredColors?: ColorKey[];
}

export function createRandomTile(row: number, col: number, level: LevelDefinition, options: RandomTileOptions = {}): TileModel {
  const forcedColors = uniqueColors(options.forcedColors ?? []).filter((color) => level.palette.includes(color));
  const segmentCount = Math.max(pickSegmentCount(level.maxSegments), Math.min(forcedColors.length, level.maxSegments));
  const preferredColors = options.preferredColors ?? level.goals.map((goal) => goal.color);
  const colors = pickColors(level.palette, segmentCount, preferredColors, forcedColors);
  const pattern = pickPattern(segmentCount);

  return {
    id: `tile-${tileCounter++}`,
    row,
    col,
    kind: 'color',
    pattern,
    segments: colors.map((color) => ({ id: `segment-${segmentCounter++}`, color })),
  };
}

export function createMetalTile(row: number, col: number): TileModel {
  return {
    id: `tile-${tileCounter++}`,
    row,
    col,
    kind: 'metal',
    pattern: 'single',
    segments: [],
    screws: 2,
    metalHits: 0,
  };
}

function pickSegmentCount(maxSegments: LevelDefinition['maxSegments']): number {
  const roll = Math.random();
  if (maxSegments === 1) return 1;
  if (maxSegments === 2) return roll < 0.54 ? 1 : 2;
  if (maxSegments === 3) {
    if (roll < 0.34) return 1;
    if (roll < 0.78) return 2;
    return 3;
  }
  if (roll < 0.24) return 1;
  if (roll < 0.58) return 2;
  if (roll < 0.86) return 3;
  return 4;
}

function pickColors(palette: ColorKey[], count: number, goalColors: ColorKey[], forcedColors: ColorKey[]): ColorKey[] {
  const weighted = [...palette, ...goalColors, ...goalColors, ...goalColors.slice(0, 2)];
  const colors: ColorKey[] = forcedColors.slice(0, count);

  while (colors.length < count) {
    const available = weighted.filter((color) => !colors.includes(color));
    const fallback = palette.filter((color) => !colors.includes(color));
    const pool = available.length > 0 ? available : fallback;
    if (pool.length === 0) break;

    const index = Math.floor(Math.random() * pool.length);
    colors.push(pool[index]);
  }

  return colors;
}

function uniqueColors(colors: ColorKey[]): ColorKey[] {
  return colors.filter((color, index) => colors.indexOf(color) === index);
}

function pickPattern(segmentCount: number): TilePattern {
  if (segmentCount === 1) return 'single';
  if (segmentCount === 2) return Math.random() > 0.5 ? 'splitV' : 'splitH';
  if (segmentCount === 3) return Math.random() > 0.5 ? 'triV' : 'triH';
  return choosePattern(4);
}
