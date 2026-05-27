import { GRID_SIZE, type Direction, type MovePlan, type Position, type SpawnLane, type TileModel } from './types';

export class GridSystem {
  private cells: Array<Array<TileModel | null>>;

  constructor() {
    this.cells = this.createEmptyCells();
  }

  reset() {
    this.cells = this.createEmptyCells();
  }

  getTiles(): TileModel[] {
    return this.cells.flat().filter((tile): tile is TileModel => Boolean(tile));
  }

  getTileAt(row: number, col: number): TileModel | null {
    if (!this.isInside(row, col)) return null;
    return this.cells[row][col];
  }

  placeTile(tile: TileModel) {
    this.cells[tile.row][tile.col] = tile;
  }

  removeTile(tile: TileModel) {
    if (this.cells[tile.row][tile.col]?.id === tile.id) {
      this.cells[tile.row][tile.col] = null;
    }
  }

  emptyCells(): Position[] {
    const positions: Position[] = [];
    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        if (!this.cells[row][col]) positions.push({ row, col });
      }
    }
    return positions;
  }

  isFull(): boolean {
    return this.emptyCells().length === 0;
  }

  validSpawnLanes(): SpawnLane[] {
    const lanes: SpawnLane[] = [];
    const sides: SpawnLane['side'][] = ['left', 'right', 'top', 'bottom'];

    for (const side of sides) {
      for (let index = 0; index < GRID_SIZE; index += 1) {
        const lane = { side, index };
        if (this.isSpawnLaneOpen(lane)) lanes.push(lane);
      }
    }

    return lanes;
  }

  isSpawnLaneOpen(lane: SpawnLane): boolean {
    return this.getSpawnHoleIndex(lane) >= 0;
  }

  insertTileFromLane(tile: TileModel, lane: SpawnLane): MovePlan[] | null {
    const line = this.getSpawnLine(lane);
    const holeIndex = this.getSpawnHoleIndex(lane);
    if (holeIndex < 0) return null;

    const plans: MovePlan[] = [];

    for (let index = holeIndex - 1; index >= 0; index -= 1) {
      const fromCell = line[index];
      const toCell = line[index + 1];
      const movingTile = this.getTileAt(fromCell.row, fromCell.col);
      if (!movingTile) continue;

      const from = { row: movingTile.row, col: movingTile.col };
      movingTile.row = toCell.row;
      movingTile.col = toCell.col;
      this.cells[toCell.row][toCell.col] = movingTile;
      plans.push({ tile: movingTile, from, to: toCell });
    }

    const entry = line[0];
    tile.row = entry.row;
    tile.col = entry.col;
    this.cells[entry.row][entry.col] = tile;

    return plans;
  }

  planMove(direction: Direction): MovePlan[] {
    const plans: MovePlan[] = [];
    const nextCells = this.createEmptyCells();

    for (const line of this.getLines(direction)) {
      const tiles = line
        .map((position) => this.getTileAt(position.row, position.col))
        .filter((tile): tile is TileModel => Boolean(tile));

      let targetIndex = 0;

      tiles.forEach((tile) => {
        if (tile.kind === 'metal' && (tile.screws ?? 0) > 0) {
          const lockedIndex = line.findIndex((position) => position.row === tile.row && position.col === tile.col);
          nextCells[tile.row][tile.col] = tile;
          targetIndex = lockedIndex + 1;
          return;
        }

        while (targetIndex < line.length && nextCells[line[targetIndex].row][line[targetIndex].col]) {
          targetIndex += 1;
        }

        const target = line[targetIndex];
        targetIndex += 1;
        if (!target) return;

        const from = { row: tile.row, col: tile.col };
        tile.row = target.row;
        tile.col = target.col;
        nextCells[target.row][target.col] = tile;

        if (from.row !== target.row || from.col !== target.col) {
          plans.push({ tile, from, to: target });
        }
      });
    }

    this.cells = nextCells;
    return plans;
  }

  private getLines(direction: Direction): Position[][] {
    const lines: Position[][] = [];

    for (let axis = 0; axis < GRID_SIZE; axis += 1) {
      const line: Position[] = [];
      for (let step = 0; step < GRID_SIZE; step += 1) {
        const forward = step;
        const backward = GRID_SIZE - 1 - step;

        if (direction === 'left') line.push({ row: axis, col: forward });
        if (direction === 'right') line.push({ row: axis, col: backward });
        if (direction === 'up') line.push({ row: forward, col: axis });
        if (direction === 'down') line.push({ row: backward, col: axis });
      }
      lines.push(line);
    }

    return lines;
  }

  private getSpawnHoleIndex(lane: SpawnLane): number {
    const line = this.getSpawnLine(lane);

    for (let index = 0; index < line.length; index += 1) {
      const tile = this.getTileAt(line[index].row, line[index].col);
      if (!tile) return index;
      if (tile.kind === 'metal' && (tile.screws ?? 0) > 0) return -1;
    }

    return -1;
  }

  private getSpawnLine(lane: SpawnLane): Position[] {
    const line: Position[] = [];

    for (let step = 0; step < GRID_SIZE; step += 1) {
      const forward = step;
      const backward = GRID_SIZE - 1 - step;

      if (lane.side === 'left') line.push({ row: lane.index, col: forward });
      if (lane.side === 'right') line.push({ row: lane.index, col: backward });
      if (lane.side === 'top') line.push({ row: forward, col: lane.index });
      if (lane.side === 'bottom') line.push({ row: backward, col: lane.index });
    }

    return line;
  }

  private isInside(row: number, col: number): boolean {
    return row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE;
  }

  private createEmptyCells(): Array<Array<TileModel | null>> {
    return Array.from({ length: GRID_SIZE }, () => Array.from<TileModel | null>({ length: GRID_SIZE }).fill(null));
  }
}
