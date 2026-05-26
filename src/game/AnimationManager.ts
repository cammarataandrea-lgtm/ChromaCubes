import { gsap } from 'gsap';

export class AnimationManager {
  to(target: gsap.TweenTarget, vars: gsap.TweenVars): Promise<void> {
    return new Promise((resolve) => {
      gsap.to(target, {
        ...vars,
        onComplete: () => {
          vars.onComplete?.();
          resolve();
        },
      });
    });
  }

  wait(durationSeconds: number): Promise<void> {
    return new Promise((resolve) => {
      gsap.delayedCall(durationSeconds, resolve);
    });
  }

  kill(target: gsap.TweenTarget) {
    gsap.killTweensOf(target);
  }
}
