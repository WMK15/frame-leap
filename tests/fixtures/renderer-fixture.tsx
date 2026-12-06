import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Playfield } from '../../components/playfield';
import { createGame, type GameState, type Level } from '../../lib/game';

function fixturePhoto(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 180;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#2b5f8a';
  context.fillRect(0, 0, 320, 180);
  context.fillStyle = '#c53b2e';
  context.beginPath();
  context.moveTo(100, 40);
  context.lineTo(220, 40);
  context.lineTo(220, 120);
  context.lineTo(180, 120);
  context.lineTo(180, 160);
  context.lineTo(100, 160);
  context.closePath();
  context.fill();
  context.strokeStyle = '#21231d';
  context.lineWidth = 3;
  context.stroke();
  return canvas.toDataURL('image/png');
}

const image = fixturePhoto();
const foreground = [{ x: 100, y: 40 }, { x: 220, y: 40 }, { x: 220, y: 120 }, { x: 180, y: 120 }, { x: 180, y: 160 }, { x: 100, y: 160 }];

function levelAt(startX: number): Level {
  return {
    id: `fixture-${startX}`,
    title: `Fixture ${startX}`,
    image,
    width: 320,
    height: 180,
    platforms: [
      { id: 'floor', x: 0, y: 160, width: 320, height: 20, kind: 'solid', material: 'wood' },
      { id: 'object-support-fixture', x: 100, y: 120, width: 80, height: 8, kind: 'oneway', material: 'wood' },
    ],
    objects: [{ id: 'object-1', label: 'red foreground', depth: 'foreground', material: 'wood', confidence: 1, contours: [foreground], support: null }],
    start: { x: startX, y: 160 },
    exit: { x: 280, y: 126, width: 30, height: 34 },
    checkpoint: null,
  };
}

function Fixture({ id, startX }: { id: string; startX: number }) {
  const level = levelAt(startX);
  const state = useRef<GameState | null>(createGame(level, { solo: true }));
  return (
    <div className="fixture" data-fixture={id} style={{ position: 'relative', width: 390, height: 844, display: 'inline-block' }}>
      <Playfield level={level} state={state} seat={0} names={['A', 'B']} solo />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <div style={{ display: 'flex', gap: 8 }}>
    <Fixture id="covered" startX={140} />
    <Fixture id="open" startX={40} />
    <Fixture id="gap" startX={200} />
  </div>,
);
