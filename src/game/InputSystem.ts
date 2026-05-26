import type { Direction } from './types';

const SWIPE_THRESHOLD = 26;

export class InputSystem {
  private startX = 0;
  private startY = 0;
  private enabled = true;
  private readonly onDirection: (direction: Direction) => void;
  private readonly target: HTMLElement;

  constructor(target: HTMLElement, onDirection: (direction: Direction) => void) {
    this.target = target;
    this.onDirection = onDirection;
    this.bind();
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  destroy() {
    this.target.removeEventListener('pointerdown', this.handlePointerDown);
    this.target.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private bind() {
    this.target.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    this.target.addEventListener('pointerup', this.handlePointerUp, { passive: true });
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private handlePointerDown = (event: PointerEvent) => {
    this.startX = event.clientX;
    this.startY = event.clientY;
  };

  private handlePointerUp = (event: PointerEvent) => {
    if (!this.enabled) return;

    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      this.onDirection(dx > 0 ? 'right' : 'left');
    } else {
      this.onDirection(dy > 0 ? 'down' : 'up');
    }
  };

  private handleKeyDown = (event: KeyboardEvent) => {
    if (!this.enabled) return;
    if (event.key === 'ArrowLeft') this.onDirection('left');
    if (event.key === 'ArrowRight') this.onDirection('right');
    if (event.key === 'ArrowUp') this.onDirection('up');
    if (event.key === 'ArrowDown') this.onDirection('down');
  };
}
