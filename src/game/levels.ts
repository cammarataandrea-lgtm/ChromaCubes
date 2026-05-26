import type { LevelDefinition } from './types';

export const LEVELS: LevelDefinition[] = [
  {
    id: 1,
    name: 'Bloom 1',
    moves: 18,
    goals: [
      { color: 'blue', target: 8 },
      { color: 'green', target: 6 },
    ],
    startingTiles: 6,
    maxSegments: 2,
    palette: ['blue', 'green', 'yellow', 'red'],
  },
  {
    id: 2,
    name: 'Bloom 2',
    moves: 20,
    goals: [
      { color: 'yellow', target: 8 },
      { color: 'red', target: 6 },
    ],
    startingTiles: 7,
    maxSegments: 3,
    palette: ['blue', 'green', 'yellow', 'red', 'pink'],
  },
  {
    id: 3,
    name: 'Bloom 3',
    moves: 22,
    goals: [
      { color: 'blue', target: 10 },
      { color: 'pink', target: 6 },
      { color: 'green', target: 6 },
    ],
    startingTiles: 8,
    maxSegments: 3,
    palette: ['blue', 'green', 'yellow', 'red', 'pink'],
    metalTiles: [{ row: 1, col: 1 }],
  },
  {
    id: 4,
    name: 'Bloom 4',
    moves: 24,
    goals: [
      { color: 'violet', target: 8 },
      { color: 'red', target: 8 },
      { color: 'yellow', target: 8 },
    ],
    startingTiles: 8,
    maxSegments: 4,
    palette: ['blue', 'green', 'yellow', 'red', 'pink', 'violet'],
    queuedMetalChance: 0.18,
  },
  {
    id: 5,
    name: 'Bloom 5',
    moves: 26,
    goals: [
      { color: 'blue', target: 12 },
      { color: 'green', target: 10 },
      { color: 'violet', target: 8 },
    ],
    startingTiles: 9,
    maxSegments: 4,
    palette: ['blue', 'green', 'yellow', 'red', 'pink', 'violet'],
  },
];
