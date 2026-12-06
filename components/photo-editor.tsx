'use client';

import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button, Input, Label } from './ui';
import { ArMap } from './ar-map';
import type { Level, Material } from '../lib/game';
import { doorway, levelFromPhoto, makePlatform, placeOnSurface, validateLevel } from '../lib/photo';
import { SAMPLE_LEVELS } from '../lib/levels';

type Tool = 'pan' | 'ledge' | 'solid' | 'start' | 'exit' | 'checkpoint' | 'erase';
type Point = { x: number; y: number };

const tools: { id: Tool; name: string }[] = [
  { id: 'pan', name: 'Pan' }, { id: 'ledge', name: 'One-way' }, { id: 'solid', name: 'Solid' },
  { id: 'start', name: 'Start' }, { id: 'exit', name: 'Door' }, { id: 'checkpoint', name: 'Checkpoint' },
  { id: 'erase', name: 'Erase' },
];

export function PhotoEditor({ level, onLevel, name, onName, busy, onSolo, onPreview, onOpen, onBack, onSample }: {
  level: Level; onLevel: (level: Level) => void; name: string; onName: (name: string) => void;
  busy: boolean; onSolo: () => void; onPreview?: () => void; onOpen?: () => void; onBack: () => void; onSample?: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; tool: Tool; start: Point } | null>(null);
  const past = useRef<Level[]>([]);
  const [tool, setTool] = useState<Tool>('pan');
  const [material, setMaterial] = useState<Material>('wood');
  const [anchor, setAnchor] = useState<Point | null>(null);
  const [selection, setSelection] = useState<Point | null>(null);
  const [notice, setNotice] = useState('');
  const [reading, setReading] = useState(false);

  function change(next: Level) {
    past.current = [...past.current.slice(-19), level];
    onLevel(next);
  }

  async function openPhoto(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setNotice('');
    try {
      const next = await levelFromPhoto(file);
      change(next);
      setAnchor(null);
      setTool('pan');
      setNotice(next.platforms.length > 1 ? 'Review the suggested ledges, then place Start and Door.' : 'Draw ledges, then place Start and Door.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open the photo.');
    } finally {
      setReading(false);
    }
  }

  function position(event: Pick<PointerEvent, 'clientX' | 'clientY'>): Point {
    const rect = map.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.round(Math.max(0, Math.min(level.width, (event.clientX - rect.left) / rect.width * level.width))),
      y: Math.round(Math.max(0, Math.min(level.height, (event.clientY - rect.top) / rect.height * level.height))),
    };
  }

  function place(p: Point, kind: 'start' | 'exit' | 'checkpoint') {
    const target = placeOnSurface(level, p.x, p.y, 65, kind === 'start' ? 66 : 78);
    if (!target) {
      setNotice('Choose a ledge with room for both players.');
      return;
    }
    setNotice('');
    if (kind === 'start') change({ ...level, start: target });
    else if (kind === 'exit') change({ ...level, exit: doorway(target.x, target.y) });
    else change({ ...level, checkpoint: doorway(target.x, target.y) });
  }

  function removeAt(p: Point) {
    const surface = [...level.platforms].reverse().find((item) => p.x >= item.x - 5
      && p.x <= item.x + item.width + 5 && p.y >= item.y - 16 && p.y <= item.y + item.height + 16);
    if (!surface) {
      setNotice('Tap a marked platform to remove it.');
      return;
    }
    setNotice('');
    change({ ...level, platforms: level.platforms.filter(({ id }) => id !== surface.id) });
  }

  function begin(event: PointerEvent<HTMLDivElement>) {
    const marker = (event.target as Element).closest<HTMLElement>('[data-marker]')?.dataset.marker as Tool | undefined;
    const action = marker ?? tool;
    if (action === 'pan' || reading || gesture.current) return;
    const point = position(event);
    gesture.current = { id: event.pointerId, tool: action, start: point };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelection(point);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id === event.pointerId) setSelection(position(event));
  }

  function cancel() {
    gesture.current = null;
    setSelection(null);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    cancel();
    const end = position(event);
    const action = active.tool;
    if (action === 'start' || action === 'exit' || action === 'checkpoint') return place(end, action);
    if (action === 'erase') return removeAt(end);
    if (level.platforms.length >= 64) {
      setNotice('Remove a platform before adding another.');
      return;
    }
    const moved = Math.hypot(end.x - active.start.x, end.y - active.start.y) > 18;
    const first = anchor ?? active.start;
    if (!moved && !anchor) {
      setAnchor(end);
      setNotice('Pick the other end of the platform.');
      return;
    }
    const width = Math.abs(end.x - first.x);
    const solid = action === 'solid';
    const top = solid ? Math.min(end.y, first.y) : Math.round((end.y + first.y) / 2);
    const height = solid ? Math.abs(end.y - first.y) : Math.min(10, level.height - top);
    setAnchor(null);
    if (width < 18 || height < 4) {
      setNotice('Draw a wider landing.');
      return;
    }
    setNotice('');
    change({ ...level, platforms: [...level.platforms, makePlatform(Math.min(end.x, first.x), top, width, height, solid ? 'solid' : 'oneway', material)] });
  }

  function run(action: () => void) {
    const error = validateLevel(level);
    setNotice(error ?? '');
    if (!error) action();
  }

  const percent = (value: number, total: number) => `${100 * value / total}%`;
  const markerStyle = (point: Point): CSSProperties => ({ left: percent(point.x, level.width), top: percent(point.y, level.height) });
  const door = { x: level.exit.x + level.exit.width / 2, y: level.exit.y + level.exit.height };

  return (
    <main className="editor-screen" aria-labelledby="editor-title">
      <header className="editor-header">
        <Button variant="cream" onClick={onBack}>Back</Button>
        <h1 id="editor-title">Make a course</h1>
        <div className="button-row">
          <Button variant="cream" onClick={() => camera.current?.click()} disabled={reading}>Take photo</Button>
          <Button variant="cream" onClick={() => library.current?.click()} disabled={reading}>Import photo</Button>
          <ArMap level={level} />
        </div>
        <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={(event) => { void openPhoto(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
        <input hidden ref={library} type="file" accept="image/*" onChange={(event) => { void openPhoto(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      </header>
      <div className="editor-scroll" aria-label="Course photo" tabIndex={0}>
        <div className={`editor-map ${tool === 'pan' ? 'editor-map--pan' : ''}`} ref={map}
          style={{ aspectRatio: `${level.width} / ${level.height}`, '--map-aspect': level.width / level.height } as CSSProperties}
          onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}>
          {/* Local photo uploads are already cropped and compressed before display. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="Photo with the course's marked platforms" src={level.image} draggable={false} />
          {level.platforms.map((item) => <span key={item.id} aria-hidden="true" className={`editor-surface editor-surface--${item.kind}`}
            style={{ ...markerStyle(item), width: percent(item.width, level.width), height: percent(item.height, level.height) }} />)}
          <button type="button" className="editor-marker editor-marker--start" data-marker="start" style={markerStyle(level.start)} onClick={(event) => { if (!event.detail) setTool('start'); }}>Start</button>
          <button type="button" className="editor-marker editor-marker--door" data-marker="exit" style={markerStyle(door)} onClick={(event) => { if (!event.detail) setTool('exit'); }}>Door</button>
          {level.checkpoint && <button type="button" className="editor-marker editor-marker--checkpoint" data-marker="checkpoint"
            style={markerStyle({ x: level.checkpoint.x + level.checkpoint.width / 2, y: level.checkpoint.y + level.checkpoint.height })}
            onClick={(event) => { if (!event.detail) setTool('checkpoint'); }}>Checkpoint</button>}
          {(selection || anchor) && <span aria-hidden="true" className="editor-cursor" style={markerStyle((selection ?? anchor)!)} />}
        </div>
      </div>
      <div className="editor-dock">
        <div className="button-row" aria-label="Editing tools">
          {tools.map(({ id, name: label }) => <Button key={id} variant={tool === id ? 'ink' : 'cream'} aria-pressed={tool === id}
            onClick={() => { setTool(id); setAnchor(null); setNotice(''); }}>{label}</Button>)}
          <Button variant="cream" disabled={!past.current.length} onClick={() => {
            const previous = past.current.pop();
            if (previous) onLevel(previous);
            setAnchor(null);
            setNotice('');
          }}>Undo</Button>
        </div>
        <div className="editor-fields" data-solo={!onOpen || undefined}>
          <div className="form-field"><Label htmlFor="editor-title-input">Course title</Label><Input id="editor-title-input" value={level.title} maxLength={80} onChange={(event) => onLevel({ ...level, title: event.target.value })} /></div>
          {onOpen && <div className="form-field"><Label htmlFor="editor-player">Your name</Label><Input id="editor-player" value={name} maxLength={24} autoComplete="nickname" placeholder="Host" onChange={(event) => onName(event.target.value)} /></div>}
          <div className="form-field"><Label htmlFor="editor-material">Material</Label><select id="editor-material" className="ui-input" value={material} onChange={(event) => setMaterial(event.target.value as Material)}><option value="wood">Wood</option><option value="paper">Paper</option><option value="ceramic">Ceramic</option></select></div>
        </div>
        {notice && <p className="error-message" role="status">{notice}</p>}
        <div className="button-row editor-actions">
          <Button variant={onOpen ? 'cream' : 'amber'} disabled={reading || busy} onClick={() => run(onSolo)}>Play solo</Button>
          <Button variant="cream" onClick={() => { change(SAMPLE_LEVELS[0]); setNotice(''); }}>Use sample photo</Button>
          {onPreview && <Button variant="cream" disabled={reading || busy} onClick={() => run(onPreview)}>Test co-op</Button>}
          {onSample && <Button variant="cream" disabled={busy} onClick={onSample}>Play starter set</Button>}
          {onOpen && <Button variant="amber" disabled={reading || busy} onClick={() => run(onOpen)}>{busy ? 'Opening room…' : 'Open room'}</Button>}
        </div>
      </div>
    </main>
  );
}
