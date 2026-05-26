import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { getSegmentRects } from '../game/layout';
import { LEVELS } from '../game/levels';
import { TILE_COLORS } from '../game/palette';
import type { GameSnapshot, GoalProgress, LevelDefinition, TileModel } from '../game/types';
import PixiGame from './PixiGame';

export default function App() {
  const [levelIndex, setLevelIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [paused, setPaused] = useState(false);
  const [levelSelectOpen, setLevelSelectOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const level = LEVELS[levelIndex];

  const handleSnapshot = useCallback((next: GameSnapshot) => {
    setSnapshot(next);
  }, []);

  const goals = snapshot?.goals ?? level.goals.map((goal) => ({ ...goal, matched: 0 }));
  const movesLeft = snapshot?.movesLeft ?? level.moves;
  const status = snapshot?.status ?? 'ready';
  const upcomingTile = snapshot?.upcomingTile ?? null;

  const overlay = useMemo(() => {
    if (levelSelectOpen) return 'levels';
    if (paused) return 'paused';
    if (status === 'won') return 'won';
    if (status === 'lost') return 'lost';
    return null;
  }, [levelSelectOpen, paused, status]);

  const restart = () => {
    setPaused(false);
    setLevelSelectOpen(false);
    setRunId((id) => id + 1);
  };

  const nextLevel = () => {
    setPaused(false);
    setLevelSelectOpen(false);
    setLevelIndex((index) => Math.min(index + 1, LEVELS.length - 1));
    setRunId((id) => id + 1);
  };

  const selectLevel = (index: number) => {
    setPaused(false);
    setLevelSelectOpen(false);
    setLevelIndex(index);
    setRunId((id) => id + 1);
  };

  return (
    <main className="app-shell">
      <section className="game-frame" aria-label="Chroma Bloom game">
        <header className="topbar">
          <div className="next-topbar">
            <NextTilePreview tile={upcomingTile} />
          </div>
          <MovesBadge movesLeft={movesLeft} totalMoves={level.moves} />
          <button className="icon-button settings-button" type="button" aria-label="Settings" onClick={() => setPaused(true)}>
            <SettingsIcon />
          </button>
        </header>

        <div className="goals-heading">Goals:</div>
        <div className="goals-row">
          {goals.map((goal) => (
            <GoalChip key={goal.color} goal={goal} />
          ))}
        </div>

        <div className="playfield">
          <PixiGame level={level} runId={runId} paused={paused || Boolean(levelSelectOpen)} onSnapshot={handleSnapshot} />
        </div>
      </section>

      {overlay && (
        <Overlay
          mode={overlay}
          level={level}
          levelIndex={levelIndex}
          snapshot={snapshot}
          onClose={() => {
            setPaused(false);
            setLevelSelectOpen(false);
          }}
          onRestart={restart}
          onNext={nextLevel}
          onOpenLevels={() => {
            setPaused(false);
            setLevelSelectOpen(true);
          }}
          onSelectLevel={selectLevel}
        />
      )}
    </main>
  );
}

function Stat({ label, value, urgent = false }: { label: string; value: string; urgent?: boolean }) {
  return (
    <div className={`stat ${urgent ? 'is-urgent' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function MovesBadge({ movesLeft, totalMoves }: { movesLeft: number; totalMoves: number }) {
  const low = movesLeft <= Math.max(4, Math.ceil(totalMoves * 0.22));
  const danger = movesLeft <= 2;

  return (
    <div className={`moves-badge ${low ? 'is-low' : ''} ${danger ? 'is-danger' : ''}`} aria-live="polite">
      <span>Moves:</span>
      <strong key={movesLeft}>{movesLeft}</strong>
    </div>
  );
}

function NextTilePreview({ tile }: { tile: TileModel | null }) {
  return (
    <div className="next-tile-card" aria-label="Next tile">
      <span className="next-label">Next</span>
      {tile ? <TilePreview tile={tile} className="next-tile" /> : <div className="next-tile next-tile-empty" />}
    </div>
  );
}

function SettingsIcon() {
  return <img className="settings-icon" src="/art/settings.png" alt="" aria-hidden="true" />;
}

function GoalChip({ goal }: { goal: GoalProgress }) {
  const color = TILE_COLORS[goal.color];
  const progress = Math.min(1, goal.matched / goal.target);
  const tile = useMemo<TileModel>(
    () => ({
      id: `goal-${goal.color}`,
      row: 0,
      col: 0,
      pattern: 'single',
      kind: 'color',
      segments: [{ id: `goal-${goal.color}-segment`, color: goal.color }],
    }),
    [goal.color],
  );

  return (
    <div
      className="goal-chip"
      style={{ '--goal-color': color.css, '--goal-deep': color.deep } as CSSProperties}
    >
      <TilePreview tile={tile} className="goal-swatch" />
      <span className="goal-copy">
        {progress >= 1 ? <strong className="goal-check">✓</strong> : <strong>{goal.matched}/{goal.target}</strong>}
      </span>
      <span className="goal-meter">
        <span style={{ transform: `scaleX(${progress})` }} />
      </span>
    </div>
  );
}

function TilePreview({ tile, className }: { tile: TileModel; className?: string }) {
  if (tile.kind === 'metal') {
    const screws = tile.screws ?? 0;

    return (
      <span className={`tile-preview tile-preview-metal ${className ?? ''}`} aria-hidden="true">
        <img className="tile-preview-metal-base" src="/art/metal_tile.png" alt="" />
        {screws >= 1 && <img className="tile-preview-screw tile-preview-screw-one" src="/art/screw_1.png" alt="" />}
        {screws >= 2 && <img className="tile-preview-screw tile-preview-screw-two" src="/art/screw_2.png" alt="" />}
      </span>
    );
  }

  return (
    <span className={`tile-preview ${className ?? ''}`} aria-hidden="true">
      <span className="tile-preview-segments">
        {getSegmentRects(tile).map((rect) => (
          <i
            key={rect.segment.id}
            className="tile-preview-segment"
            style={
              {
                backgroundColor: TILE_COLORS[rect.segment.color].css,
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.width * 100}%`,
                height: `${rect.height * 100}%`,
              } as CSSProperties
            }
          />
        ))}
      </span>
    </span>
  );
}

interface OverlayProps {
  mode: 'paused' | 'won' | 'lost' | 'levels';
  level: LevelDefinition;
  levelIndex: number;
  snapshot: GameSnapshot | null;
  onClose: () => void;
  onRestart: () => void;
  onNext: () => void;
  onOpenLevels: () => void;
  onSelectLevel: (index: number) => void;
}

const CONFETTI_COLORS = ['#37a6ff', '#37d67a', '#ffd84d', '#ff5a66', '#8c70ff', '#ff67c4'];
const CONFETTI_PIECES = Array.from({ length: 50 }, (_, index) => {
  const direction = index % 2 === 0 ? 1 : -1;
  const swayDistance = 5 + ((index * 7) % 12);
  const driftDistance = 12 + ((index * 13) % 28);

  return {
    left: `${4 + ((index * 19) % 92)}%`,
    swayX: `${direction * -swayDistance}vw`,
    driftX: `${direction * driftDistance}vw`,
    startY: `-${12 + ((index * 5) % 28)}vh`,
    endY: `${104 + ((index * 3) % 22)}vh`,
    delay: `${(index % 16) * 0.07}s`,
    duration: `${3.05 + (index % 7) * 0.22}s`,
    rotate: `${(index * 37) % 180}deg`,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  };
});
const FIREWORKS = [
  { left: '20%', top: '26%', delay: '80ms', color: '#ffd84d' },
  { left: '78%', top: '30%', delay: '280ms', color: '#37a6ff' },
  { left: '50%', top: '18%', delay: '460ms', color: '#ff5a66' },
];
const VICTORY_TILE: TileModel = {
  id: 'victory-tile',
  row: 0,
  col: 0,
  pattern: 'quad',
  kind: 'color',
  segments: [
    { id: 'victory-blue', color: 'blue' },
    { id: 'victory-red', color: 'red' },
    { id: 'victory-green', color: 'green' },
    { id: 'victory-yellow', color: 'yellow' },
  ],
};

function VictoryCelebration() {
  return (
    <div className="victory-effects" aria-hidden="true">
      <div className="confetti-field">
        {CONFETTI_PIECES.map((piece, index) => (
          <i
            key={index}
            className="confetti-piece"
            style={
              {
                '--confetti-left': piece.left,
                '--confetti-sway-x': piece.swayX,
                '--confetti-drift-x': piece.driftX,
                '--confetti-start-y': piece.startY,
                '--confetti-end-y': piece.endY,
                '--confetti-delay': piece.delay,
                '--confetti-duration': piece.duration,
                '--confetti-rotate': piece.rotate,
                '--confetti-color': piece.color,
              } as CSSProperties
            }
          />
        ))}
      </div>
      {FIREWORKS.map((firework, index) => (
        <span
          key={index}
          className="firework"
          style={
            {
              '--firework-left': firework.left,
              '--firework-top': firework.top,
              '--firework-delay': firework.delay,
              '--firework-color': firework.color,
            } as CSSProperties
          }
        >
          {Array.from({ length: 14 }).map((_, ray) => (
            <i key={ray} style={{ '--ray-angle': `${ray * (360 / 14)}deg` } as CSSProperties} />
          ))}
        </span>
      ))}
    </div>
  );
}

function Overlay({ mode, level, levelIndex, snapshot, onClose, onRestart, onNext, onOpenLevels, onSelectLevel }: OverlayProps) {
  if (mode === 'levels') {
    return (
      <div className="overlay">
        <section className="modal level-modal" aria-label="Level select">
          <div className="modal-head">
            <div>
              <small>Level Select</small>
              <h1>Bloom Path</h1>
            </div>
            <button className="close-button" type="button" aria-label="Close" onClick={onClose}>
              x
            </button>
          </div>
          <div className="level-grid">
            {LEVELS.map((item, index) => (
              <button
                key={item.id}
                className={`level-card ${index === levelIndex ? 'is-active' : ''}`}
                type="button"
                onClick={() => onSelectLevel(index)}
              >
                <span>{item.name}</span>
                <strong>{item.moves} moves</strong>
                <small>{item.goals.map((goal) => TILE_COLORS[goal.color].label).join(' + ')}</small>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const title = mode === 'won' ? 'Victory' : mode === 'lost' ? 'Out of Moves' : 'Settings';
  const stars = snapshot?.stars ?? 0;

  return (
    <div className={`overlay ${mode === 'won' ? 'overlay-victory' : ''}`}>
      {mode === 'won' && <VictoryCelebration />}
      <section className={`modal result-modal result-${mode}`} aria-label={title}>
        {mode === 'won' ? <TilePreview tile={VICTORY_TILE} className="result-bloom result-bloom-tile" /> : <div className="result-bloom" />}
        <small>{level.name}</small>
        <h1>{title}</h1>
        {mode === 'won' && (
          <div className="stars" aria-label={`${stars} star rating`}>
            {Array.from({ length: 3 }).map((_, index) => (
              <span key={index} className={index < stars ? 'is-lit' : ''} />
            ))}
          </div>
        )}
        <div className="summary-row">
          <Stat label="Moves" value={(snapshot?.movesLeft ?? level.moves).toString()} />
        </div>
        <div className="modal-actions">
          {mode === 'paused' && (
            <button className="primary-button" type="button" onClick={onClose}>
              Resume
            </button>
          )}
          {mode === 'paused' && (
            <button className="secondary-button" type="button" onClick={onOpenLevels}>
              Levels
            </button>
          )}
          {mode === 'won' && levelIndex < LEVELS.length - 1 && (
            <button className="primary-button" type="button" onClick={onNext}>
              Next Level
            </button>
          )}
          <button className="secondary-button" type="button" onClick={onRestart}>
            Retry
          </button>
        </div>
      </section>
    </div>
  );
}
