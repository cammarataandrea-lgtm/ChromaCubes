import { Application } from 'pixi.js';
import { AnimationManager } from './AnimationManager';
import { GridSystem } from './GridSystem';
import { InputSystem } from './InputSystem';
import { MatchResolver } from './MatchResolver';
import { PixiBoardRenderer, loadGameArtTextures } from './PixiBoardRenderer';
import { TileReformer } from './TileReformer';
import { createMetalTile, createRandomTile } from './tileFactory';
import {
  COLOR_KEYS,
  type ColorKey,
  type Direction,
  type GameSnapshot,
  type GameStatus,
  type GoalProgress,
  type HelicopterTarget,
  type LevelDefinition,
  type MatchResolution,
  type ReformResult,
  type SpawnLane,
  type TileModel,
} from './types';

const MAX_METAL_TILES_ON_BOARD = 4;
const MAX_GOAL_PACING_LEVEL = 5;
const FINAL_GOAL_SUPPLY_MOVES_LEFT = 3;

interface GameEngineOptions {
  host: HTMLElement;
  level: LevelDefinition;
  onSnapshot: (snapshot: GameSnapshot) => void;
}

interface SpawnResult {
  tile: TileModel;
  lane: SpawnLane;
  plans: ReturnType<GridSystem['insertTileFromLane']>;
}

export class GameEngine {
  private readonly host: HTMLElement;
  private readonly level: LevelDefinition;
  private readonly onSnapshot: (snapshot: GameSnapshot) => void;
  private readonly app = new Application();
  private readonly grid = new GridSystem();
  private readonly resolver = new MatchResolver();
  private readonly reformer = new TileReformer();
  private readonly animation = new AnimationManager();
  private renderer?: PixiBoardRenderer;
  private input?: InputSystem;
  private resizeObserver?: ResizeObserver;
  private goals: GoalProgress[];
  private movesLeft = 0;
  private status: GameStatus = 'ready';
  private upcomingTile: TileModel | null = null;
  private animating = false;
  private destroyed = false;
  private initialized = false;
  private goalSupply: Partial<Record<ColorKey, number>> = {};
  private spawnLane: SpawnLane | null = null;

  constructor({ host, level, onSnapshot }: GameEngineOptions) {
    this.host = host;
    this.level = level;
    this.onSnapshot = onSnapshot;
    this.goals = this.level.goals.map((goal) => ({ ...goal, matched: 0 }));
  }

  async init() {
    await this.app.init({
      width: Math.max(320, this.host.clientWidth),
      height: Math.max(320, this.host.clientHeight),
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: 'high-performance',
    });
    this.initialized = true;

    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }

    const art = await loadGameArtTextures();

    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }

    this.app.canvas.className = 'pixi-canvas';
    this.host.appendChild(this.app.canvas);
    this.renderer = new PixiBoardRenderer(this.app, art);
    this.input = new InputSystem(this.app.canvas, (direction) => {
      void this.handleMove(direction);
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.host);

    this.startLevel();
  }

  restart() {
    this.startLevel();
  }

  setPaused(paused: boolean) {
    if (this.status !== 'playing' && this.status !== 'paused') return;
    this.status = paused ? 'paused' : 'playing';
    this.input?.setEnabled(!paused);
    this.emitSnapshot();
  }

  destroy() {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.input?.destroy();
    this.renderer?.destroy();
    if (this.initialized) {
      this.app.destroy(true);
    }
  }

  private startLevel() {
    this.grid.reset();
    this.goals = this.level.goals.map((goal) => ({ ...goal, matched: 0 }));
    this.goalSupply = {};
    this.movesLeft = this.level.moves;
    this.status = 'playing';
    this.upcomingTile = null;
    this.spawnLane = null;
    this.animating = false;
    this.input?.setEnabled(true);

    for (const position of this.level.metalTiles ?? []) {
      this.grid.placeTile(createMetalTile(position.row, position.col));
    }

    for (let i = 0; i < this.level.startingTiles; i += 1) {
      this.spawnInitialTile();
    }
    this.upcomingTile = this.createQueuedTile();
    this.spawnLane = this.pickSpawnLane();

    this.resize();
    this.renderer?.syncTiles(this.grid.getTiles(), true);
    this.renderer?.showSpawnLane(this.spawnLane);
    this.emitSnapshot();
  }

  private async handleMove(direction: Direction) {
    if (this.animating || this.status !== 'playing') return;
    this.animating = true;
    this.input?.setEnabled(false);
    this.movesLeft = Math.max(0, this.movesLeft - 1);
    this.emitSnapshot();

    const plans = this.grid.planMove(direction);
    await this.renderer?.animateMoves(plans, direction);

    const matched = await this.resolveMatchChain();
    const won = this.hasWon();

    if (won) {
      this.status = 'won';
      this.input?.setEnabled(false);
      this.renderer?.showSpawnLane(null);
      this.renderer?.celebrate();
      this.emitSnapshot();
      this.animating = false;
      return;
    }

    if (this.grid.emptyCells().length > 0) {
      const spawned = this.spawnTile();
      this.renderer?.syncTiles(this.grid.getTiles(), false);
      if (spawned) await this.renderer?.animateLaneSpawn(spawned.tile, spawned.lane, spawned.plans ?? []);
      this.refreshSpawnLane();
      await this.animation.wait(0.1);
    }

    if (this.shouldLose()) {
      this.status = 'lost';
      this.input?.setEnabled(false);
      this.renderer?.showSpawnLane(null);
      this.renderer?.defeat();
    }

    this.emitSnapshot();
    this.animating = false;
    if (this.status === 'playing') this.input?.setEnabled(true);
  }

  private async resolveMatchChain(): Promise<boolean> {
    let matchedAnything = false;

    for (let pass = 0; pass < 8; pass += 1) {
      const resolution = this.resolver.findMatches(this.grid);
      if (resolution.segments.length === 0) break;

      matchedAnything = true;
      this.applyMatchProgress(resolution);
      this.emitSnapshot();

      await this.renderer?.animateMatches(resolution);
      const metalHitColors = this.getMatchColors(resolution, 2);
      const tripleColors = this.getTripleMatchColors(resolution);
      const reform = this.reformer.apply(this.grid, resolution);
      await this.renderer?.animateReform(reform);
      this.renderer?.syncTiles(this.grid.getTiles(), false);

      if (metalHitColors.length > 0) {
        await this.resolveMetalHits(resolution, metalHitColors);
      }

      if (tripleColors.length > 0) {
        await this.resolveHelicopters(tripleColors, resolution, reform);
      }

      await this.animation.wait(0.05);
    }

    return matchedAnything;
  }

  private applyMatchProgress(resolution: MatchResolution) {
    for (const color of COLOR_KEYS) {
      const amount = resolution.byColor[color] ?? 0;
      if (!amount) continue;
      this.incrementGoal(color, amount);
    }
  }

  private incrementGoal(color: ColorKey, amount: number) {
    const goal = this.goals.find((item) => item.color === color);
    if (!goal) return;
    goal.matched = Math.min(goal.target, goal.matched + amount);
  }

  private getTripleMatchColors(resolution: MatchResolution): ColorKey[] {
    return this.getMatchColors(resolution, 3);
  }

  private getMatchColors(resolution: MatchResolution, minimumSegments: number): ColorKey[] {
    return COLOR_KEYS.filter((color) => (resolution.byColor[color] ?? 0) >= minimumSegments);
  }

  private async resolveMetalHits(resolution: MatchResolution, metalHitColors: ColorKey[]) {
    const hitMetalIds = new Set<string>();

    for (const segment of resolution.segments) {
      if (!metalHitColors.includes(segment.color)) continue;

      for (const metal of this.getAdjacentMetalTiles(segment.row, segment.col)) {
        hitMetalIds.add(metal.id);
      }
    }

    const screwHits: Array<{ metal: TileModel; previousScrews: number }> = [];
    const explodingMetals: TileModel[] = [];

    for (const metalId of hitMetalIds) {
      const metal = this.grid.getTiles().find((tile) => tile.id === metalId);
      if (!metal || metal.kind !== 'metal') continue;

      metal.metalHits = (metal.metalHits ?? 0) + 1;
      if ((metal.screws ?? 0) > 0) {
        const previousScrews = metal.screws ?? 0;
        metal.screws = Math.max(0, (metal.screws ?? 0) - 1);
        screwHits.push({ metal, previousScrews });
      } else {
        explodingMetals.push(metal);
      }
    }

    if (screwHits.length > 0) {
      this.renderer?.syncTiles(this.grid.getTiles(), false);
      for (const hit of screwHits) {
        this.renderer?.animateMetalHit(hit.metal, false, hit.previousScrews);
      }
    }

    for (const metal of explodingMetals) {
      this.renderer?.animateMetalHit(metal, true);
      this.grid.removeTile(metal);
    }

    if (hitMetalIds.size > 0) {
      await this.animation.wait(0.28);
      this.renderer?.syncTiles(this.grid.getTiles(), false);
    }
  }

  private async resolveHelicopters(colors: ColorKey[], resolution: MatchResolution, reform: ReformResult) {
    for (const color of colors) {
      const target = this.pickHelicopterTarget();
      if (!target) return;

      const origin = this.pickHelicopterOrigin(color, resolution, reform);
      await this.renderer?.animateHelicopter(target, color, origin);
      await this.clearHelicopterTarget(target);
      this.renderer?.syncTiles(this.grid.getTiles(), false);
      await this.animation.wait(0.05);
    }
  }

  private pickHelicopterOrigin(color: ColorKey, resolution: MatchResolution, reform: ReformResult) {
    const matchedTileIds = new Set(resolution.segments.filter((segment) => segment.color === color).map((segment) => segment.tileId));
    const emptiedMatchCells = reform.removedTiles.filter((tile) => matchedTileIds.has(tile.id));
    const emptiedCell = emptiedMatchCells[Math.floor(Math.random() * emptiedMatchCells.length)];

    if (emptiedCell) {
      return { gridX: emptiedCell.col + 0.5, gridY: emptiedCell.row + 0.5 };
    }

    const matchedCells = resolution.segments.filter((segment) => segment.color === color);
    const matchedCell = matchedCells[Math.floor(Math.random() * matchedCells.length)];

    if (matchedCell) {
      return { gridX: matchedCell.col + 0.5, gridY: matchedCell.row + 0.5 };
    }

    return { gridX: 2, gridY: 2 };
  }

  private pickHelicopterTarget(): HelicopterTarget | null {
    const candidates: HelicopterTarget[] = [];

    for (const tile of this.grid.getTiles()) {
      if (tile.kind === 'metal') continue;
      tile.segments.forEach((segment, index) => {
        candidates.push({
          tileId: tile.id,
          segmentId: segment.id,
          color: segment.color,
          row: tile.row,
          col: tile.col,
          gridX: tile.col + 0.5 + ((index % 2) - 0.5) * 0.18,
          gridY: tile.row + 0.5 + (Math.floor(index / 2) - 0.5) * 0.18,
        });
      });
    }

    if (candidates.length === 0) return null;

    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private async clearHelicopterTarget(target: HelicopterTarget) {
    const tile = this.grid.getTileAt(target.row, target.col);
    if (!tile || tile.id !== target.tileId) return;

    this.incrementGoal(target.color, 1);
    const reform = this.reformer.apply(this.grid, {
      byColor: { [target.color]: 1 },
      segments: [
        {
          tileId: target.tileId,
          segmentId: target.segmentId,
          color: target.color,
          row: target.row,
          col: target.col,
          side: 'top',
          gridX: target.gridX,
          gridY: target.gridY,
        },
      ],
    });
    await this.renderer?.animateReform(reform);
  }

  private getAdjacentMetalTiles(row: number, col: number): TileModel[] {
    return [
      this.grid.getTileAt(row - 1, col),
      this.grid.getTileAt(row + 1, col),
      this.grid.getTileAt(row, col - 1),
      this.grid.getTileAt(row, col + 1),
    ].filter((tile): tile is TileModel => tile?.kind === 'metal');
  }

  private spawnTile(): SpawnResult | null {
    const lane = this.getCurrentSpawnLane();
    if (!lane) return null;

    const tile = this.upcomingTile ?? this.createQueuedTile();
    const plans = this.grid.insertTileFromLane(tile, lane);
    if (!plans) return null;

    this.upcomingTile = this.createQueuedTile();
    return { tile, lane, plans };
  }

  private getCurrentSpawnLane(): SpawnLane | null {
    if (this.spawnLane && this.grid.isSpawnLaneOpen(this.spawnLane)) return this.spawnLane;
    this.spawnLane = this.pickSpawnLane();
    this.renderer?.showSpawnLane(this.spawnLane);
    return this.spawnLane;
  }

  private refreshSpawnLane() {
    this.spawnLane = this.pickSpawnLane();
    this.renderer?.showSpawnLane(this.spawnLane);
  }

  private pickSpawnLane(): SpawnLane | null {
    const lanes = this.grid.validSpawnLanes();
    if (lanes.length === 0) return null;
    return lanes[Math.floor(Math.random() * lanes.length)];
  }

  private spawnInitialTile(): TileModel | null {
    const empty = this.grid.emptyCells();
    if (empty.length === 0) return null;
    const position = empty[Math.floor(Math.random() * empty.length)];
    const tile = this.createGoalAwareTile(position.row, position.col);
    this.grid.placeTile(tile);
    return tile;
  }

  private createQueuedTile(): TileModel {
    const forcedColors = this.getGoalSupplyColors();

    if (forcedColors.length === 0 && this.canQueueMetalTile() && (this.level.queuedMetalChance ?? 0) > Math.random()) {
      return createMetalTile(-1, -1);
    }

    return this.createGoalAwareTile(-1, -1, forcedColors);
  }

  private createGoalAwareTile(row: number, col: number, forcedColors = this.getGoalSupplyColors()): TileModel {
    const tile = createRandomTile(row, col, this.level, {
      forcedColors,
      preferredColors: this.getGoalPreferredColors(forcedColors),
    });
    this.recordGoalSupply(tile);
    return tile;
  }

  private getGoalSupplyColors(): ColorKey[] {
    const availableSegments = this.countAvailableGoalSegments();
    const supplyProgress = this.getGoalSupplyProgress();

    return this.goals
      .map((goal) => {
        const scheduledTarget = Math.ceil(goal.target * supplyProgress);
        const requiredFromSupply = scheduledTarget - (this.goalSupply[goal.color] ?? 0);
        const requiredFromBoard = supplyProgress >= 1 ? goal.target - goal.matched - (availableSegments[goal.color] ?? 0) : 0;
        return {
          color: goal.color,
          need: Math.max(requiredFromSupply, requiredFromBoard),
        };
      })
      .filter((goal) => goal.need > 0)
      .sort((a, b) => b.need - a.need)
      .slice(0, this.level.maxSegments)
      .map((goal) => goal.color);
  }

  private getGoalPreferredColors(forcedColors: ColorKey[]): ColorKey[] {
    if (forcedColors.length > 0) return forcedColors;
    if (this.getGoalSupplyProgress() < 0.72) return [];
    return this.goals.filter((goal) => goal.matched < goal.target).map((goal) => goal.color);
  }

  private getGoalSupplyProgress() {
    const levelProgress = Math.max(0, Math.min(1, (this.level.id - 1) / (MAX_GOAL_PACING_LEVEL - 1)));
    const startingRatio = this.mix(0.34, 0.1, levelProgress);
    const curve = this.mix(0.72, 2.05, levelProgress);
    const pacedMoves = Math.max(1, this.level.moves - FINAL_GOAL_SUPPLY_MOVES_LEFT);
    const movesSpent = this.level.moves - this.movesLeft;
    const moveProgress = Math.max(0, Math.min(1, movesSpent / pacedMoves));

    return startingRatio + (1 - startingRatio) * moveProgress ** curve;
  }

  private mix(from: number, to: number, progress: number) {
    return from + (to - from) * progress;
  }

  private countAvailableGoalSegments(): Partial<Record<ColorKey, number>> {
    const counts: Partial<Record<ColorKey, number>> = {};
    const tiles = this.grid.getTiles();
    const tileIds = new Set(tiles.map((tile) => tile.id));
    const visibleSupply = this.upcomingTile && !tileIds.has(this.upcomingTile.id) ? [...tiles, this.upcomingTile] : tiles;

    for (const tile of visibleSupply) {
      if (tile.kind === 'metal') continue;

      for (const segment of tile.segments) {
        if (!this.goals.some((goal) => goal.color === segment.color)) continue;
        counts[segment.color] = (counts[segment.color] ?? 0) + 1;
      }
    }

    return counts;
  }

  private recordGoalSupply(tile: TileModel) {
    if (tile.kind === 'metal') return;

    for (const segment of tile.segments) {
      if (!this.goals.some((goal) => goal.color === segment.color)) continue;
      this.goalSupply[segment.color] = (this.goalSupply[segment.color] ?? 0) + 1;
    }
  }

  private canQueueMetalTile() {
    if ((this.level.queuedMetalChance ?? 0) <= 0) return false;
    if (this.grid.emptyCells().length <= 0) return false;

    const currentMetalTiles = this.grid.getTiles().filter((tile) => tile.kind === 'metal').length;

    return currentMetalTiles < MAX_METAL_TILES_ON_BOARD;
  }

  private resize() {
    const width = Math.max(320, this.host.clientWidth);
    const height = Math.max(320, this.host.clientHeight);
    this.renderer?.resize(width, height, this.grid.getTiles());
  }

  private hasWon() {
    return this.goals.every((goal) => goal.matched >= goal.target);
  }

  private shouldLose() {
    if (this.hasWon()) return false;
    if (this.movesLeft <= 0) return true;
    return this.grid.isFull() && !this.resolver.hasAnyMatch(this.grid);
  }

  private getStars() {
    if (!this.hasWon()) return 0;
    const moveRatio = this.movesLeft / this.level.moves;
    if (moveRatio > 0.45) return 3;
    if (moveRatio > 0.18) return 2;
    return 1;
  }

  private emitSnapshot() {
    this.onSnapshot({
      level: this.level,
      movesLeft: this.movesLeft,
      goals: this.goals.map((goal) => ({ ...goal })),
      upcomingTile: this.upcomingTile
        ? {
            ...this.upcomingTile,
            segments: this.upcomingTile.segments.map((segment) => ({ ...segment })),
          }
        : null,
      status: this.status,
      stars: this.getStars(),
    });
  }
}
