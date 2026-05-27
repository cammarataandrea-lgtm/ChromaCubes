export const GRID_SIZE = 4;

export const COLOR_KEYS = ['blue', 'green', 'yellow', 'red', 'pink', 'violet'] as const;

export type ColorKey = (typeof COLOR_KEYS)[number];

export type Direction = 'left' | 'right' | 'up' | 'down';

export type TilePattern = 'single' | 'splitV' | 'splitH' | 'triV' | 'triH' | 'quad';

export type GameStatus = 'ready' | 'playing' | 'paused' | 'won' | 'lost';

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface TileSegment {
  id: string;
  color: ColorKey;
}

export interface TileModel {
  id: string;
  row: number;
  col: number;
  pattern: TilePattern;
  segments: TileSegment[];
  kind?: 'color' | 'metal';
  screws?: number;
  metalHits?: number;
}

export interface Position {
  row: number;
  col: number;
}

export interface SpawnLane {
  side: Side;
  index: number;
}

export interface MovePlan {
  tile: TileModel;
  from: Position;
  to: Position;
}

export interface SegmentRect {
  segment: TileSegment;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EdgeSegment {
  tile: TileModel;
  segment: TileSegment;
  side: Side;
  start: number;
  end: number;
  midpoint: number;
}

export interface Goal {
  color: ColorKey;
  target: number;
}

export interface GoalProgress extends Goal {
  matched: number;
}

export interface LevelDefinition {
  id: number;
  name: string;
  moves: number;
  goals: Goal[];
  startingTiles: number;
  maxSegments: 1 | 2 | 3 | 4;
  palette: ColorKey[];
  metalTiles?: Position[];
  queuedMetalChance?: number;
}

export interface GameSnapshot {
  level: LevelDefinition;
  movesLeft: number;
  goals: GoalProgress[];
  upcomingTile: TileModel | null;
  status: GameStatus;
  stars: number;
}

export interface MatchedSegment {
  tileId: string;
  segmentId: string;
  color: ColorKey;
  row: number;
  col: number;
  side: Side;
  gridX: number;
  gridY: number;
}

export interface HelicopterTarget {
  tileId: string;
  segmentId: string;
  color: ColorKey;
  row: number;
  col: number;
  gridX: number;
  gridY: number;
}

export interface MatchResolution {
  segments: MatchedSegment[];
  byColor: Partial<Record<ColorKey, number>>;
}

export interface ReformResult {
  changedTiles: TileModel[];
  removedTiles: TileModel[];
}
