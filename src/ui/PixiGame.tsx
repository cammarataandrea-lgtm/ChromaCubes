import { useEffect, useRef } from 'react';
import { GameEngine } from '../game/GameEngine';
import type { GameSnapshot, LevelDefinition } from '../game/types';

interface PixiGameProps {
  level: LevelDefinition;
  runId: number;
  paused: boolean;
  onSnapshot: (snapshot: GameSnapshot) => void;
}

export default function PixiGame({ level, runId, paused, onSnapshot }: PixiGameProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const engine = new GameEngine({ host, level, onSnapshot });
    engineRef.current = engine;
    void engine.init();

    return () => {
      engine.destroy();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [level, runId, onSnapshot]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  return <div ref={hostRef} className="pixi-host" />;
}
