import type { ColorKey } from './types';

export const TILE_COLORS: Record<ColorKey, { hex: number; css: string; deep: string; label: string }> = {
  blue: { hex: 0x37a6ff, css: '#37a6ff', deep: '#1166de', label: 'Blue' },
  green: { hex: 0x37d67a, css: '#37d67a', deep: '#11954f', label: 'Green' },
  yellow: { hex: 0xffd84d, css: '#ffd84d', deep: '#d59206', label: 'Yellow' },
  red: { hex: 0xff5a66, css: '#ff5a66', deep: '#c9273c', label: 'Red' },
  pink: { hex: 0xff67c4, css: '#ff67c4', deep: '#ba2490', label: 'Pink' },
  violet: { hex: 0x8c70ff, css: '#8c70ff', deep: '#5137c9', label: 'Violet' },
};

export const BOARD_COLORS = {
  socket: 0x0b1017,
  socketRim: 0x121820,
  shadow: 0x05070b,
  board: 0x10151c,
  boardStroke: 0x2b303d,
};
