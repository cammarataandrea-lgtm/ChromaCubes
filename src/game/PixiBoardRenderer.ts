import { gsap } from 'gsap';
import { Application, Assets, Container, Graphics, NineSliceSprite, Sprite, Texture } from 'pixi.js';
import { getSegmentRects } from './layout';
import { BOARD_COLORS, TILE_COLORS } from './palette';
import {
  GRID_SIZE,
  type ColorKey,
  type Direction,
  type HelicopterTarget,
  type MatchResolution,
  type MovePlan,
  type ReformResult,
  type SpawnLane,
  type TileModel,
} from './types';

interface RectState {
  x: number;
  y: number;
  width: number;
  height: number;
  topLeft: boolean;
  topRight: boolean;
  bottomRight: boolean;
  bottomLeft: boolean;
}

interface TileView {
  tileId: string;
  container: Container;
  shadow: Graphics;
  body: Graphics;
  artRoot: Container;
  segmentsRoot: Container;
  segmentsMask: Graphics;
  gloss: Graphics;
  rim: Graphics;
  segments: Map<string, Container>;
  segmentStates: Map<string, RectState>;
  idleSeed: number;
}

interface GameArtTextures {
  board: Texture;
  cellEmpty: Texture;
  tileBase: Texture;
  metalTile: Texture;
  screw1: Texture;
  screw2: Texture;
  helicopterBase: Texture;
  helicopterPropeller: Texture;
  helicopterTop: Texture;
}

const BOARD_PADDING_RATIO = 0.055;
const BOARD_NINE_SLICE = 66;
const SCREW_SCALE = 0.3;

const loadTexture = (url: string) => Assets.load<Texture>(url);

export async function loadGameArtTextures(): Promise<GameArtTextures> {
  const [board, cellEmpty, tileBase, metalTile, screw1, screw2, helicopterBase, helicopterPropeller, helicopterTop] = await Promise.all([
    loadTexture('/art/board.png'),
    loadTexture('/art/cell_empty.png'),
    loadTexture('/art/tile_base.png'),
    loadTexture('/art/metal_tile.png'),
    loadTexture('/art/screw_1.png'),
    loadTexture('/art/screw_2.png'),
    loadTexture('/art/helicopter_base.png'),
    loadTexture('/art/helicopter_propeller.png'),
    loadTexture('/art/helicopter_top.png'),
  ]);

  return {
    board,
    cellEmpty,
    tileBase,
    metalTile,
    screw1,
    screw2,
    helicopterBase,
    helicopterPropeller,
    helicopterTop,
  };
}

export class PixiBoardRenderer {
  readonly app: Application;

  private readonly stage = new Container();
  private readonly board = new Container();
  private readonly boardArtLayer = new Container();
  private readonly socketLayer = new Container();
  private readonly arrowLayer = new Container();
  private readonly tileLayer = new Container();
  private readonly particleLayer = new Container();
  private readonly tileViews = new Map<string, TileView>();
  private spawnLane: SpawnLane | null = null;
  private boardSize = 320;
  private cellSize = 68;
  private gap = 10;
  private padding = 14;
  private boardX = 0;
  private boardY = 0;
  private elapsed = 0;

  constructor(app: Application, private readonly art: GameArtTextures) {
    this.app = app;
    this.stage.addChild(this.board);
    this.board.addChild(this.boardArtLayer, this.socketLayer, this.arrowLayer, this.tileLayer, this.particleLayer);
    this.app.stage.addChild(this.stage);
    this.app.ticker.add(this.tick);
  }

  destroy() {
    this.app.ticker.remove(this.tick);
    this.clearSpawnArrow();
    gsap.killTweensOf(this.board);
    for (const view of this.tileViews.values()) {
      gsap.killTweensOf(view.container);
      gsap.killTweensOf(view.container.scale);
    }
    this.stage.destroy({ children: true });
    this.tileViews.clear();
  }

  resize(width: number, height: number, tiles: TileModel[]) {
    this.app.renderer.resize(width, height);
    const safeWidth = Math.max(280, width);
    const safeHeight = Math.max(280, height);
    const baseBoardSize = Math.min(safeWidth - 92, safeHeight - 44, 470);
    this.boardSize = Math.min(baseBoardSize * 1.1, safeWidth - 28, safeHeight - 18, 520);
    this.padding = this.boardSize * BOARD_PADDING_RATIO;
    this.gap = Math.max(9, this.boardSize * 0.018);
    this.cellSize = (this.boardSize - this.padding * 2 - this.gap * (GRID_SIZE - 1)) / GRID_SIZE;
    this.boardX = (width - this.boardSize) / 2;
    this.boardY = Math.max(0, (height - this.boardSize) * 0.32);
    this.board.position.set(this.boardX, this.boardY);
    this.drawBoard();
    this.drawSpawnArrow();
    this.syncTiles(tiles, false);
  }

  syncTiles(tiles: TileModel[], animateNew = false) {
    const liveIds = new Set(tiles.map((tile) => tile.id));

    for (const [tileId, view] of this.tileViews.entries()) {
      if (!liveIds.has(tileId)) {
        view.container.destroy({ children: true });
        this.tileViews.delete(tileId);
      }
    }

    for (const tile of tiles) {
      let view = this.tileViews.get(tile.id);
      if (!view) {
        view = this.createTileView(tile);
        this.tileViews.set(tile.id, view);
        this.tileLayer.addChild(view.container);
        this.setTilePosition(tile, view, false);
        if (animateNew) this.animateSpawn(tile);
      } else {
        this.setTilePosition(tile, view, false);
      }
      this.drawTile(tile, view, false);
    }
  }

  async animateMoves(plans: MovePlan[], direction: Direction) {
    if (plans.length === 0) {
      await this.nudge(direction);
      return;
    }

    const tweens: Promise<unknown>[] = [];

    for (const plan of plans) {
      const view = this.tileViews.get(plan.tile.id);
      if (!view) continue;
      const target = this.cellCenter(plan.to.row, plan.to.col);
      const horizontal = direction === 'left' || direction === 'right';
      tweens.push(
        new Promise<void>((resolve) => {
          gsap.to(view.container, {
            x: target.x,
            y: target.y,
            duration: 0.24,
            ease: 'power3.out',
            onComplete: resolve,
          });
        }),
      );
      gsap.fromTo(
        view.container.scale,
        { x: horizontal ? 1.08 : 0.94, y: horizontal ? 0.94 : 1.08 },
        { x: 1, y: 1, duration: 0.38, ease: 'elastic.out(1, 0.62)' },
      );
    }

    await Promise.all(tweens);
  }

  showSpawnLane(lane: SpawnLane | null) {
    this.spawnLane = lane;
    this.drawSpawnArrow();
  }

  async animateLaneSpawn(tile: TileModel, lane: SpawnLane, plans: MovePlan[]) {
    const tweens: Promise<unknown>[] = [];
    const horizontal = lane.side === 'left' || lane.side === 'right';

    for (const plan of plans) {
      const view = this.tileViews.get(plan.tile.id);
      if (!view) continue;
      const from = this.cellCenter(plan.from.row, plan.from.col);
      const target = this.cellCenter(plan.to.row, plan.to.col);
      view.container.position.set(from.x, from.y);
      tweens.push(
        new Promise<void>((resolve) => {
          gsap.to(view.container, {
            x: target.x,
            y: target.y,
            duration: 0.28,
            ease: 'power3.out',
            onComplete: resolve,
          });
        }),
      );
      gsap.fromTo(
        view.container.scale,
        { x: horizontal ? 1.08 : 0.94, y: horizontal ? 0.94 : 1.08 },
        { x: 1, y: 1, duration: 0.4, ease: 'elastic.out(1, 0.62)' },
      );
    }

    const view = this.tileViews.get(tile.id);
    if (view) {
      const start = this.spawnStartPoint(lane);
      const target = this.cellCenter(tile.row, tile.col);
      view.container.position.set(start.x, start.y);
      view.container.alpha = 1;
      view.container.scale.set(1);
      tweens.push(
        new Promise<void>((resolve) => {
          gsap.to(view.container, {
            x: target.x,
            y: target.y,
            duration: 0.3,
            ease: 'power3.out',
            onComplete: resolve,
          });
        }),
      );
    }

    await Promise.all(tweens);
    this.emitBurst(tile.col + 0.5, tile.row + 0.5, 0xffffff, 0.55);
  }

  async animateMatches(resolution: MatchResolution) {
    const matchedViews = resolution.segments
      .map((segment) => this.tileViews.get(segment.tileId)?.segments.get(segment.segmentId))
      .filter((graphic): graphic is Container => Boolean(graphic));

    if (matchedViews.length === 0) return;

    for (const segment of resolution.segments) {
      this.emitBurst(segment.gridX, segment.gridY, TILE_COLORS[segment.color].hex, 1);
    }

    this.shake(4);

    await Promise.all(
      matchedViews.map(
        (graphic) =>
          new Promise<void>((resolve) => {
            gsap
              .timeline({ onComplete: resolve })
              .to(graphic.scale, { x: 1.18, y: 0.82, duration: 0.08, ease: 'power2.out' })
              .to(graphic.scale, { x: 1.34, y: 1.34, duration: 0.1, ease: 'back.out(2.4)' })
              .to(graphic, { alpha: 0, duration: 0.12, ease: 'power2.in' }, '<0.02');
          }),
      ),
    );
  }

  async animateHelicopter(target: HelicopterTarget, color: ColorKey, origin: { gridX: number; gridY: number }) {
    const start = this.gridPoint(origin.gridX, origin.gridY);
    const end = this.gridPoint(target.gridX, target.gridY);
    const heli = new Container();
    const base = new Sprite(this.art.helicopterBase);
    const propeller = new Sprite(this.art.helicopterPropeller);
    const top = new Sprite(this.art.helicopterTop);
    const heliSize = this.cellSize * 0.9;

    base.anchor.set(0.5);
    base.width = heliSize * 0.78;
    base.height = heliSize * 0.92;
    base.position.set(0, heliSize * 0.12);

    propeller.anchor.set(0.5);
    propeller.width = heliSize * 0.96;
    propeller.height = heliSize * 0.96;
    propeller.position.set(0, -heliSize * 0.12);

    top.anchor.set(0.5);
    top.width = heliSize * 0.28;
    top.height = heliSize * 0.28;
    top.position.copyFrom(propeller.position);

    heli.addChild(base, propeller, top);
    heli.position.set(start.x, start.y);
    heli.scale.set(0.5);
    heli.alpha = 0;
    this.particleLayer.addChild(heli);

    gsap.to(propeller, { rotation: Math.PI * 8, duration: 0.44, ease: 'none', repeat: -1 });

    const travel = { progress: 0 };
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const arcHeight = Math.min(this.cellSize * 1.25, Math.max(this.cellSize * 0.42, distance * 0.22));
    const control = {
      x: (start.x + end.x) / 2,
      y: Math.min(start.y, end.y) - arcHeight,
    };
    const setFlightPosition = () => {
      const t = travel.progress;
      const inv = 1 - t;
      heli.position.set(
        inv * inv * start.x + 2 * inv * t * control.x + t * t * end.x,
        inv * inv * start.y + 2 * inv * t * control.y + t * t * end.y,
      );
    };

    await new Promise<void>((resolve) => {
      gsap
        .timeline({ onComplete: resolve })
        .to(heli, { alpha: 1, duration: 0.08, ease: 'power1.out' }, 0)
        .to(heli.scale, { x: 1.2, y: 1.2, duration: 0.2, ease: 'power2.out' }, 0)
        .to(travel, { progress: 1, duration: 0.68, ease: 'power3.in', onUpdate: setFlightPosition }, 0.05)
        .to(heli.scale, { x: 1, y: 1, duration: 0.46, ease: 'power1.inOut' }, 0.28)
        .to(heli, { rotation: 0.16, duration: 0.18, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 0.28);
    });

    this.emitBurst(target.gridX, target.gridY, TILE_COLORS[target.color].hex, 1.35);
    this.shake(5);
    gsap.killTweensOf(propeller);
    heli.destroy({ children: true });
  }

  async animateReform(result: ReformResult) {
    for (const removed of result.removedTiles) {
      const view = this.tileViews.get(removed.id);
      if (!view) continue;
      gsap.to(view.container.scale, { x: 0, y: 0, duration: 0.16, ease: 'back.in(1.8)' });
      gsap.to(view.container, {
        alpha: 0,
        duration: 0.16,
        onComplete: () => {
          view.container.destroy({ children: true });
          this.tileViews.delete(removed.id);
        },
      });
    }

    const tweens = result.changedTiles.map((tile) => {
      const view = this.tileViews.get(tile.id);
      if (!view) return Promise.resolve();
      return this.drawTile(tile, view, true);
    });

    await Promise.all(tweens);
  }

  animateSpawn(tile: TileModel) {
    const view = this.tileViews.get(tile.id);
    if (!view) return;
    gsap.killTweensOf(view.container.scale);
    view.container.alpha = 1;
    view.container.scale.set(0.1);
    gsap.to(view.container.scale, { x: 1, y: 1, duration: 0.48, ease: 'elastic.out(1, 0.58)' });
    this.emitBurst(tile.col + 0.5, tile.row + 0.5, 0xffffff, 0.6);
  }

  animateMetalHit(tile: TileModel, explode: boolean, removedScrew?: number) {
    const view = this.tileViews.get(tile.id);
    if (!view) return;

    const center = { gridX: tile.col + 0.5, gridY: tile.row + 0.5 };
    this.emitBurst(center.gridX, center.gridY, explode ? 0xffd84d : 0xcfd6e2, explode ? 1.45 : 0.8);
    if (!explode && removedScrew) this.animateRemovedScrew(tile, view, removedScrew);
    this.shake(explode ? 7 : 4);

    gsap
      .timeline()
      .to(view.container, { rotation: -0.08, duration: 0.05, ease: 'power2.out' })
      .to(view.container, { rotation: 0.08, duration: 0.06, ease: 'power2.out' })
      .to(view.container, { rotation: 0, duration: 0.12, ease: 'elastic.out(1, 0.45)' });

    if (explode) {
      gsap.to(view.container.scale, { x: 1.22, y: 1.22, duration: 0.1, ease: 'power2.out' });
      gsap.to(view.container, { alpha: 0, duration: 0.18, delay: 0.08, ease: 'power2.in' });
    }
  }

  celebrate() {
    for (let i = 0; i < 42; i += 1) {
      const color = Object.values(TILE_COLORS)[i % Object.values(TILE_COLORS).length].hex;
      this.emitBurst(Math.random() * GRID_SIZE, Math.random() * GRID_SIZE, color, 1.35);
    }
    gsap.fromTo(this.board.scale, { x: 0.98, y: 0.98 }, { x: 1, y: 1, duration: 0.8, ease: 'elastic.out(1, 0.38)' });
  }

  defeat() {
    this.shake(8);
    gsap.to(this.board, { alpha: 0.82, duration: 0.18, yoyo: true, repeat: 1 });
  }

  private clearArtRoot(view: TileView) {
    view.artRoot.removeChildren().forEach((child) => child.destroy({ children: true }));
  }

  private addSprite(parent: Container, texture: Texture, x: number, y: number, width: number, height: number) {
    const sprite = new Sprite(texture);
    sprite.position.set(x, y);
    sprite.width = width;
    sprite.height = height;
    parent.addChild(sprite);
    return sprite;
  }

  private addCenteredSprite(parent: Container, texture: Texture, x: number, y: number, size: number) {
    return this.addSprite(parent, texture, x - size / 2, y - size / 2, size, size);
  }

  private addNineSlice(parent: Container, texture: Texture, x: number, y: number, width: number, height: number, slice: number) {
    const sprite = new NineSliceSprite({
      texture,
      leftWidth: slice,
      topHeight: slice,
      rightWidth: slice,
      bottomHeight: slice,
      width,
      height,
    });
    sprite.position.set(x, y);
    parent.addChild(sprite);
    return sprite;
  }

  private drawBoard() {
    this.boardArtLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.addNineSlice(this.boardArtLayer, this.art.board, 0, 0, this.boardSize, this.boardSize, BOARD_NINE_SLICE);

    this.socketLayer.removeChildren().forEach((child) => child.destroy());
    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        const position = this.cellTopLeft(row, col);
        this.addSprite(this.socketLayer, this.art.cellEmpty, position.x, position.y, this.cellSize, this.cellSize);
      }
    }
  }

  private createTileView(tile: TileModel): TileView {
    const container = new Container();
    const shadow = new Graphics();
    const body = new Graphics();
    const artRoot = new Container();
    const segmentsRoot = new Container();
    const segmentsMask = new Graphics();
    const gloss = new Graphics();
    const rim = new Graphics();
    segmentsRoot.mask = segmentsMask;
    container.addChild(shadow, body, segmentsRoot, artRoot, gloss, rim, segmentsMask);

    return {
      tileId: tile.id,
      container,
      shadow,
      body,
      artRoot,
      segmentsRoot,
      segmentsMask,
      gloss,
      rim,
      segments: new Map(),
      segmentStates: new Map(),
      idleSeed: Math.random() * 100,
    };
  }

  private drawTile(tile: TileModel, view: TileView, animated: boolean): Promise<void> {
    const tileInset = Math.max(2, this.cellSize * 0.018);
    const tileSize = this.cellSize - tileInset * 2;
    const radius = this.cellSize * 0.075;
    const thickness = Math.max(5, this.cellSize * 0.11);

    if (tile.kind === 'metal') {
      this.clearSegmentViews(view);
      this.renderMetalTile(tile, view, tileInset, tileSize, radius);
      return Promise.resolve();
    }

    const targetRects = getSegmentRects(tile).map((rect) => {
      return {
        id: rect.segment.id,
        color: rect.segment.color,
        x: tileInset + rect.x * tileSize,
        y: tileInset + rect.y * tileSize,
        width: rect.width * tileSize,
        height: rect.height * tileSize,
        topLeft: rect.x === 0 && rect.y === 0,
        topRight: rect.x + rect.width === 1 && rect.y === 0,
        bottomRight: rect.x + rect.width === 1 && rect.y + rect.height === 1,
        bottomLeft: rect.x === 0 && rect.y + rect.height === 1,
      };
    });

    view.shadow.clear();
    view.shadow
      .roundRect(tileInset, tileInset + thickness, tileSize, tileSize, radius)
      .fill({ color: BOARD_COLORS.shadow, alpha: 0.48 });

    view.body.clear();
    view.body
      .roundRect(tileInset, tileInset + thickness * 0.45, tileSize, tileSize, radius)
      .fill({ color: 0x05070b, alpha: 0.26 });

    view.segmentsMask.clear();
    view.segmentsMask.roundRect(tileInset, tileInset, tileSize, tileSize, radius).fill({ color: 0xffffff, alpha: 1 });

    this.clearArtRoot(view);
    this.addSprite(view.artRoot, this.art.tileBase, tileInset, tileInset, tileSize, tileSize);

    view.gloss.clear();

    view.rim.clear();
    view.rim
      .roundRect(tileInset, tileInset, tileSize, tileSize, radius)
      .stroke({ color: 0x05070b, alpha: 0.38, width: Math.max(1.5, this.cellSize * 0.018) });

    this.clearSegmentViews(view, new Set(targetRects.map((rect) => rect.id)));

    const tweens: Promise<void>[] = [];
    for (const rect of targetRects) {
      let graphic = view.segments.get(rect.id);
      if (!graphic) {
        graphic = new Container();
        view.segments.set(rect.id, graphic);
        view.segmentsRoot.addChild(graphic);
      }

      const state = view.segmentStates.get(rect.id) ?? { ...rect };
      state.topLeft = rect.topLeft;
      state.topRight = rect.topRight;
      state.bottomRight = rect.bottomRight;
      state.bottomLeft = rect.bottomLeft;
      view.segmentStates.set(rect.id, state);
      graphic.alpha = 1;
      graphic.scale.set(1);
      this.renderSegment(graphic, state, TILE_COLORS[rect.color].hex);

      if (animated) {
        tweens.push(
          new Promise((resolve) => {
            gsap.to(state, {
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
              duration: 0.28,
              ease: 'back.out(1.7)',
              onUpdate: () => this.renderSegment(graphic!, state, TILE_COLORS[rect.color].hex),
              onComplete: resolve,
            });
          }),
        );
      } else {
        Object.assign(state, rect);
        this.renderSegment(graphic, state, TILE_COLORS[rect.color].hex);
      }
    }

    return Promise.all(tweens).then(() => undefined);
  }

  private renderMetalTile(tile: TileModel, view: TileView, tileInset: number, tileSize: number, radius: number) {
    const screws = tile.screws ?? 0;

    view.shadow.clear();
    view.shadow
      .roundRect(tileInset, tileInset + this.cellSize * 0.11, tileSize, tileSize, radius)
      .fill({ color: BOARD_COLORS.shadow, alpha: 0.5 });

    view.segmentsMask.clear();
    view.body.clear();
    this.clearArtRoot(view);
    this.addSprite(view.artRoot, this.art.metalTile, tileInset, tileInset, tileSize, tileSize);

    view.gloss.clear();

    view.rim.clear();
    view.rim
      .roundRect(tileInset, tileInset, tileSize, tileSize, radius)
      .stroke({ color: 0x59606d, alpha: 0.78, width: Math.max(1.5, this.cellSize * 0.018) });

    if (screws >= 1) this.addCenteredSprite(view.artRoot, this.art.screw1, tileInset + tileSize * 0.3, tileInset + tileSize * 0.66, tileSize * SCREW_SCALE);
    if (screws >= 2) this.addCenteredSprite(view.artRoot, this.art.screw2, tileInset + tileSize * 0.68, tileInset + tileSize * 0.3, tileSize * SCREW_SCALE);
  }

  private animateRemovedScrew(tile: TileModel, view: TileView, removedScrew: number) {
    const tileInset = Math.max(2, this.cellSize * 0.018);
    const tileSize = this.cellSize - tileInset * 2;
    const screwSize = tileSize * SCREW_SCALE;
    const isSecondScrew = removedScrew >= 2;
    const localX = tileInset + tileSize * (isSecondScrew ? 0.68 : 0.3);
    const localY = tileInset + tileSize * (isSecondScrew ? 0.3 : 0.66);
    const texture = isSecondScrew ? this.art.screw2 : this.art.screw1;
    const screw = this.addCenteredSprite(view.artRoot, texture, localX, localY, screwSize);

    screw.anchor.set(0.5);
    screw.position.set(localX, localY);
    const baseScaleX = screw.scale.x;
    const baseScaleY = screw.scale.y;

    this.emitBurst(tile.col + localX / this.cellSize, tile.row + localY / this.cellSize, 0xd7dbe5, 0.8);

    gsap
      .timeline({ onComplete: () => screw.destroy() })
      .to(screw.scale, { x: baseScaleX * 1.8, y: baseScaleY * 1.8, duration: 0.14, ease: 'back.out(2.5)' })
      .to(screw, { alpha: 0, rotation: isSecondScrew ? 0.7 : -0.7, duration: 0.18, ease: 'power2.in' }, '<0.04');
  }

  private drawScrew(graphic: Graphics, x: number, y: number, radius: number, angle: number) {
    graphic.circle(x, y + radius * 0.08, radius * 1.04).fill({ color: 0x4a4f5d, alpha: 0.48 });
    graphic.circle(x, y, radius).fill({ color: 0x9197a6, alpha: 0.94 }).stroke({ color: 0x686e7d, alpha: 0.92, width: 2.2 });
    graphic.circle(x, y, radius * 0.72).stroke({ color: 0xd3d7e1, alpha: 0.24, width: 1.6 });
    const w = radius * 1.34;
    const h = radius * 0.24;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const points = [
      { x: -w / 2, y: -h / 2 },
      { x: w / 2, y: -h / 2 },
      { x: w / 2, y: h / 2 },
      { x: -w / 2, y: h / 2 },
    ].map((point) => ({ x: x + point.x * c - point.y * s, y: y + point.x * s + point.y * c }));
    graphic
      .moveTo(points[0].x, points[0].y)
      .lineTo(points[1].x, points[1].y)
      .lineTo(points[2].x, points[2].y)
      .lineTo(points[3].x, points[3].y)
      .closePath()
      .fill({ color: 0x666c7a, alpha: 0.9 });
  }

  private clearSegmentViews(view: TileView, activeIds = new Set<string>()) {
    for (const [segmentId, graphic] of view.segments.entries()) {
      if (!activeIds.has(segmentId)) {
        graphic.destroy({ children: true });
        view.segments.delete(segmentId);
        view.segmentStates.delete(segmentId);
      }
    }
  }

  private renderSegment(container: Container, state: RectState, color: number) {
    container.removeChildren().forEach((child) => child.destroy({ children: true }));

    const face = new Graphics();
    face.rect(0, 0, state.width, state.height).fill({ color, alpha: 1 });
    container.addChild(face);
    container.pivot.set(state.width / 2, state.height / 2);
    container.position.set(state.x + state.width / 2, state.y + state.height / 2);
  }

  private drawCorneredRect(graphic: Graphics, x: number, y: number, width: number, height: number, radius: number, corners: RectState) {
    const r = Math.min(radius, width / 2, height / 2);
    const topLeft = corners.topLeft ? r : 0;
    const topRight = corners.topRight ? r : 0;
    const bottomRight = corners.bottomRight ? r : 0;
    const bottomLeft = corners.bottomLeft ? r : 0;

    return graphic
      .moveTo(x + topLeft, y)
      .lineTo(x + width - topRight, y)
      .arcTo(x + width, y, x + width, y + topRight, topRight)
      .lineTo(x + width, y + height - bottomRight)
      .arcTo(x + width, y + height, x + width - bottomRight, y + height, bottomRight)
      .lineTo(x + bottomLeft, y + height)
      .arcTo(x, y + height, x, y + height - bottomLeft, bottomLeft)
      .lineTo(x, y + topLeft)
      .arcTo(x, y, x + topLeft, y, topLeft)
      .closePath();
  }

  private drawSpawnArrow() {
    this.clearSpawnArrow();
    if (!this.spawnLane) return;

    const { x, y, rotation, pulseX, pulseY } = this.spawnArrowPose(this.spawnLane);
    const size = Math.min(46, Math.max(34, this.cellSize * 0.46));
    const arrow = new Container();
    const shadow = new Graphics();
    const body = new Graphics();
    const radius = size * 0.1;

    shadow
      .moveTo(size * 0.64, size * 0.08)
      .arcTo(-size * 0.42, size * 0.54, -size * 0.42, -size * 0.38, radius)
      .arcTo(-size * 0.42, -size * 0.38, size * 0.64, size * 0.08, radius)
      .closePath()
      .fill({ color: 0x05070b, alpha: 0.68 });

    body
      .moveTo(size * 0.64, 0)
      .arcTo(-size * 0.46, size * 0.48, -size * 0.46, -size * 0.48, radius)
      .arcTo(-size * 0.46, -size * 0.48, size * 0.64, 0, radius)
      .closePath()
      .fill({ color: 0xcfd3ed, alpha: 0.98 })
      .stroke({ color: 0x111722, alpha: 0.92, width: 3.5 });

    arrow.position.set(x, y);
    arrow.rotation = rotation;
    arrow.addChild(shadow, body);
    this.arrowLayer.addChild(arrow);
    gsap.to(arrow, { x: x + pulseX, y: y + pulseY, duration: 0.72, ease: 'sine.inOut', repeat: -1, yoyo: true });
  }

  private clearSpawnArrow() {
    this.arrowLayer.removeChildren().forEach((child) => {
      gsap.killTweensOf(child);
      child.destroy({ children: true });
    });
  }

  private spawnArrowPose(lane: SpawnLane) {
    const gridWidth = GRID_SIZE * this.cellSize + (GRID_SIZE - 1) * this.gap;
    const offset = this.gap * 1.85;
    const pulse = Math.max(5, this.cellSize * 0.08);

    if (lane.side === 'left') {
      const center = this.cellCenter(lane.index, 0);
      return { x: this.padding - offset, y: center.y, rotation: 0, pulseX: pulse, pulseY: 0 };
    }

    if (lane.side === 'right') {
      const center = this.cellCenter(lane.index, GRID_SIZE - 1);
      return { x: this.padding + gridWidth + offset, y: center.y, rotation: Math.PI, pulseX: -pulse, pulseY: 0 };
    }

    if (lane.side === 'top') {
      const center = this.cellCenter(0, lane.index);
      return { x: center.x, y: this.padding - offset, rotation: Math.PI / 2, pulseX: 0, pulseY: pulse };
    }

    const center = this.cellCenter(GRID_SIZE - 1, lane.index);
    return { x: center.x, y: this.padding + gridWidth + offset, rotation: -Math.PI / 2, pulseX: 0, pulseY: -pulse };
  }

  private spawnStartPoint(lane: SpawnLane) {
    const gridWidth = GRID_SIZE * this.cellSize + (GRID_SIZE - 1) * this.gap;
    const offset = this.gap + this.cellSize * 0.5;

    if (lane.side === 'left') {
      const center = this.cellCenter(lane.index, 0);
      return { x: this.padding - offset, y: center.y };
    }

    if (lane.side === 'right') {
      const center = this.cellCenter(lane.index, GRID_SIZE - 1);
      return { x: this.padding + gridWidth + offset, y: center.y };
    }

    if (lane.side === 'top') {
      const center = this.cellCenter(0, lane.index);
      return { x: center.x, y: this.padding - offset };
    }

    const center = this.cellCenter(GRID_SIZE - 1, lane.index);
    return { x: center.x, y: this.padding + gridWidth + offset };
  }

  private setTilePosition(tile: TileModel, view: TileView, animated: boolean) {
    const center = this.cellCenter(tile.row, tile.col);
    if (animated) {
      gsap.to(view.container, { x: center.x, y: center.y, duration: 0.2, ease: 'power3.out' });
    } else {
      view.container.position.set(center.x, center.y);
    }
    view.container.pivot.set(this.cellSize / 2, this.cellSize / 2);
  }

  private emitBurst(gridX: number, gridY: number, color: number, force: number) {
    const center = this.gridPoint(gridX, gridY);
    const count = Math.round(7 * force);

    for (let i = 0; i < count; i += 1) {
      const particle = new Graphics();
      const size = 4 + Math.random() * 5;
      particle.circle(0, 0, size).fill({ color, alpha: 0.95 });
      particle.position.set(center.x, center.y);
      this.particleLayer.addChild(particle);

      const angle = Math.random() * Math.PI * 2;
      const distance = (24 + Math.random() * 42) * force;
      gsap.to(particle, {
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance,
        alpha: 0,
        duration: 0.42 + Math.random() * 0.18,
        ease: 'power2.out',
        onComplete: () => particle.destroy(),
      });
      gsap.fromTo(particle.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: 0.16, ease: 'back.out(2)' });
    }
  }

  private async nudge(direction: Direction) {
    const offset = direction === 'left' || direction === 'up' ? -7 : 7;
    const x = direction === 'left' || direction === 'right' ? offset : 0;
    const y = direction === 'up' || direction === 'down' ? offset : 0;
    await new Promise<void>((resolve) => {
      gsap
        .timeline({ onComplete: resolve })
        .to(this.board, { x: this.boardX + x, y: this.boardY + y, duration: 0.07, ease: 'power2.out' })
        .to(this.board, { x: this.boardX, y: this.boardY, duration: 0.18, ease: 'elastic.out(1, 0.42)' });
    });
  }

  private shake(intensity: number) {
    gsap.killTweensOf(this.board);
    gsap
      .timeline()
      .to(this.board, { x: this.boardX + intensity, y: this.boardY - intensity * 0.5, duration: 0.04 })
      .to(this.board, { x: this.boardX - intensity * 0.8, y: this.boardY + intensity * 0.55, duration: 0.05 })
      .to(this.board, { x: this.boardX, y: this.boardY, duration: 0.12, ease: 'power2.out' });
  }

  private cellTopLeft(row: number, col: number) {
    return {
      x: this.padding + col * (this.cellSize + this.gap),
      y: this.padding + row * (this.cellSize + this.gap),
    };
  }

  private cellCenter(row: number, col: number) {
    const topLeft = this.cellTopLeft(row, col);
    return {
      x: topLeft.x + this.cellSize / 2,
      y: topLeft.y + this.cellSize / 2,
    };
  }

  private gridPoint(gridX: number, gridY: number) {
    return {
      x: this.padding + gridX * this.cellSize + Math.max(0, gridX - 0.5) * this.gap,
      y: this.padding + gridY * this.cellSize + Math.max(0, gridY - 0.5) * this.gap,
    };
  }

  private tick = () => {
    this.elapsed += this.app.ticker.deltaMS / 1000;
    for (const view of this.tileViews.values()) {
      view.container.rotation = Math.sin(this.elapsed * 1.35 + view.idleSeed) * 0.004;
    }
  };
}
