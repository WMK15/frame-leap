'use client';

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button, Input, Label } from './ui';
import { ArMap } from './ar-map';
import { PanoramaCapture } from './panorama-capture';
import { PLAYER_HEIGHT, type Level, type Material, type Platform } from '../lib/game';
import { doorway, levelFromPanorama, levelFromPhoto, makePlatform, placeOnSurface, validateLevel, visionPhoto } from '../lib/photo';
import { SAMPLE_LEVELS } from '../lib/levels';
import { foregroundCovers, mergeObjectSupports, normalizeVisionObjects } from '../lib/object-data';
import { detectPhotoScene, normalizeVisionLedges } from '../lib/vision';
import type { PanoramaPhoto } from '../lib/panorama';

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
  const vision = useRef<{ token: number; controller: AbortController | null; edited: boolean }>({ token: 0, controller: null, edited: false });
  const [tool, setTool] = useState<Tool>('pan');
  const [material, setMaterial] = useState<Material>('wood');
  const [anchor, setAnchor] = useState<Point | null>(null);
  const [selection, setSelection] = useState<Point | null>(null);
  const [notice, setNotice] = useState('');
  const [reading, setReading] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [visionStatus, setVisionStatus] = useState('');
  const [panoramaOpen, setPanoramaOpen] = useState(false);

  useEffect(() => () => {
    vision.current.token += 1;
    vision.current.controller?.abort();
  }, []);

  function markEdited() {
    if (vision.current.controller) vision.current.edited = true;
  }

  function change(next: Level, fromVision = false) {
    if (!fromVision) markEdited();
    past.current = [...past.current.slice(-19), level];
    onLevel(next);
  }

  function cancelVision() {
    vision.current.token += 1;
    vision.current.controller?.abort();
    vision.current.controller = null;
    setDetecting(false);
  }

  function containsSurface(platform: Platform, point: Point): boolean {
    return point.x >= platform.x - 6 && point.x <= platform.x + platform.width + 6
      && Math.abs(point.y - platform.y) <= 12;
  }

  function applyVision(source: Level, ai: Platform[], photoObjects: Level['objects'] = []) {
    const solids = source.platforms.filter((platform) => platform.kind === 'solid');
    const floorY = solids.reduce((lowest, platform) => Math.max(lowest, platform.y), Math.round(source.height * 0.88));
    const preserved = source.platforms.filter((platform) => platform.kind === 'solid'
      || containsSurface(platform, source.start)
      || containsSurface(platform, { x: source.exit.x + source.exit.width / 2, y: source.exit.y + source.exit.height }));
    const platforms = [...preserved];
    for (const ledge of ai) {
      if (!platforms.some((platform) => Math.abs(platform.y - ledge.y) < 10
        && platform.x < ledge.x + ledge.width + 6 && ledge.x < platform.x + platform.width + 6)) platforms.push(ledge);
    }
    const withObjects = mergeObjectSupports(platforms, photoObjects ?? []);

    let next: Level = { ...source, platforms: withObjects, objects: photoObjects?.length ? photoObjects : undefined };
    let start = placeOnSurface(next, source.start.x, source.start.y, 2)
      ?? placeOnSurface(next, Math.round(next.width * 0.15), floorY, 45, 66);
    if (!start) start = { x: Math.round(next.width * 0.15), y: floorY };
    if (foregroundCovers(photoObjects, start.x, start.y - PLAYER_HEIGHT / 2)) {
      for (const offset of [40, -40, 80, -80, 120, -120, 160, -160]) {
        const candidate = placeOnSurface(next, Math.max(33, Math.min(next.width - 33, source.start.x + offset)), source.start.y, 65, 66);
        if (candidate && !foregroundCovers(photoObjects, candidate.x, candidate.y - PLAYER_HEIGHT / 2)) {
          start = candidate;
          break;
        }
      }
    }
    let exit = placeOnSurface(next, source.exit.x + source.exit.width / 2, source.exit.y + source.exit.height, 2, source.exit.width);
    if (!exit || Math.hypot(exit.x - start.x, exit.y - start.y) < 75) {
      exit = placeOnSurface(next, Math.round(next.width * 0.8), floorY, 45, 78);
    }
    if (!exit) exit = { x: Math.round(next.width * 0.8), y: floorY };
    if (foregroundCovers(photoObjects, exit.x, exit.y - PLAYER_HEIGHT / 2)) {
      for (const offset of [40, -40, 80, -80, 120, -120]) {
        const candidate = placeOnSurface(next, Math.max(39, Math.min(next.width - 39, source.exit.x + offset)), source.exit.y + source.exit.height, 65, 78);
        if (candidate && !foregroundCovers(photoObjects, candidate.x, candidate.y - PLAYER_HEIGHT / 2)) {
          exit = candidate;
          break;
        }
      }
    }
    next = { ...next, start, exit: doorway(exit.x, exit.y) };
    change(next, true);
  }

  async function startVision(source: Level) {
    const token = vision.current.token + 1;
    const controller = new AbortController();
    vision.current = { token, controller, edited: false };
    setDetecting(true);
    setVisionStatus('');
    const timer = window.setTimeout(() => controller.abort(), 55_000);
    try {
      const image = await visionPhoto(source);
      if (vision.current.token !== token) return;
      const raw = await detectPhotoScene(image, controller.signal);
      if (vision.current.token !== token) return;
      if (vision.current.edited) {
        setVisionStatus('AI result skipped to keep your edits. Local ledges are ready.');
        return;
      }
      const ai = normalizeVisionLedges(raw, source);
      const photoObjects = normalizeVisionObjects(raw, source);
      if (!ai.length && !photoObjects.length) {
        setVisionStatus('AI found no clear ledges or objects. Local ledges are ready to edit.');
        return;
      }
      applyVision(source, ai, photoObjects);
      setVisionStatus(`AI suggested ${ai.length} ledges and ${photoObjects.length} photo objects. Adjust them or draw your own.`);
    } catch {
      if (vision.current.token !== token) return;
      setVisionStatus(controller.signal.aborted
        ? 'AI detection timed out. Local ledges are ready to edit.'
        : 'AI detection is unavailable. Local ledges are ready to edit.');
    } finally {
      window.clearTimeout(timer);
      if (vision.current.token === token) {
        vision.current.controller = null;
        setDetecting(false);
      }
    }
  }

  async function openPhoto(file: File | undefined) {
    if (!file) return;
    cancelVision();
    setReading(true);
    setNotice('');
    setVisionStatus('');
    try {
      const next = await levelFromPhoto(file);
      change(next, true);
      setAnchor(null);
      setTool('pan');
      setNotice(next.platforms.length > 1 ? 'Review the suggested ledges, then place Start and Door.' : 'Draw ledges, then place Start and Door.');
      setReading(false);
      void startVision(next);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open the photo.');
    } finally {
      setReading(false);
    }
  }

  async function acceptPanorama(photo: PanoramaPhoto) {
    setPanoramaOpen(false);
    cancelVision();
    setReading(true);
    setNotice('');
    setVisionStatus('');
    try {
      const next = await levelFromPanorama(photo.dataUrl);
      change(next, true);
      setAnchor(null);
      setTool('pan');
      setNotice('Panorama accepted. Review the ledges, scroll sideways to check both edges, then play.');
      setReading(false);
      void startVision(next);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not prepare the panorama.');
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
  const wide = level.width / level.height > 2.4;

  return (
    <main className="editor-screen" aria-labelledby="editor-title" aria-busy={detecting || reading}>
      <header className="editor-header" inert={detecting || undefined}>
        <Button variant="cream" onClick={onBack}>Back</Button>
        <h1 id="editor-title">Make a level</h1>
        <div className="button-row">
          <Button variant="cream" onClick={() => camera.current?.click()} disabled={reading}>Take photo</Button>
          <Button variant="cream" onClick={() => { cancelVision(); setPanoramaOpen(true); }} disabled={reading}>Capture panorama</Button>
          <Button variant="cream" onClick={() => library.current?.click()} disabled={reading}>Import photo</Button>
          <ArMap level={level} />
        </div>
        <p className="vision-note">AI detects ledges from your photo. One resized JPEG is sent to this site&apos;s server for that check; it is not saved or published.</p>
        {wide && <p className="panorama-editor-hint">Wide panorama · scroll sideways to edit both edges.</p>}
        <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={(event) => { void openPhoto(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
        <input hidden ref={library} type="file" accept="image/*" onChange={(event) => { void openPhoto(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      </header>
      <div className="editor-photo-shell" inert={detecting || undefined}>
        <div className={`editor-scroll${wide ? ' editor-scroll--wide' : ''}`} aria-label={wide ? 'Level photo, scroll sideways to edit both edges' : 'Level photo'} tabIndex={0}>
          <div className={`editor-map ${tool === 'pan' ? 'editor-map--pan' : ''}${wide ? ' editor-map--wide' : ''}`} ref={map}
            style={{ aspectRatio: `${level.width} / ${level.height}`, '--map-aspect': level.width / level.height } as CSSProperties}
            onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}>
            {/* Local photo uploads are already cropped and compressed before display. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="Photo with the level's marked platforms" src={level.image} draggable={false} />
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
      </div>
      <div className="editor-dock" inert={detecting || undefined}>
        <div className="button-row" aria-label="Editing tools">
          {tools.map(({ id, name: label }) => <Button key={id} variant={tool === id ? 'ink' : 'cream'} aria-pressed={tool === id}
            onClick={() => { setTool(id); setAnchor(null); setNotice(''); }}>{label}</Button>)}
          <Button variant="cream" disabled={!past.current.length} onClick={() => {
            markEdited();
            const previous = past.current.pop();
            if (previous) onLevel(previous);
            setAnchor(null);
            setNotice('');
          }}>Undo</Button>
        </div>
        <div className="editor-fields" data-solo={!onOpen || undefined}>
          <div className="form-field"><Label htmlFor="editor-title-input">Level title</Label><Input id="editor-title-input" value={level.title} maxLength={80} onChange={(event) => { markEdited(); onLevel({ ...level, title: event.target.value }); }} /></div>
          {onOpen && <div className="form-field"><Label htmlFor="editor-player">Your name</Label><Input id="editor-player" value={name} maxLength={24} autoComplete="nickname" placeholder="Host" onChange={(event) => onName(event.target.value)} /></div>}
          <div className="form-field"><Label htmlFor="editor-material">Material</Label><select id="editor-material" className="ui-input" value={material} onChange={(event) => setMaterial(event.target.value as Material)}><option value="wood">Wood</option><option value="paper">Paper</option><option value="ceramic">Ceramic</option></select></div>
        </div>
        {visionStatus && <p className="vision-status" role="status" aria-live="polite">{visionStatus}</p>}
        {notice && <p className="error-message" role="status">{notice}</p>}
        <div className="button-row editor-actions">
          <Button variant={onOpen ? 'cream' : 'amber'} disabled={reading || busy || detecting} onClick={() => run(onSolo)}>Play solo</Button>
          <Button variant="cream" onClick={() => { change(SAMPLE_LEVELS[0]); setNotice(''); }}>Use sample photo</Button>
          {onPreview && <Button variant="cream" disabled={reading || busy} onClick={() => run(onPreview)}>Test co-op</Button>}
          {onSample && <Button variant="cream" disabled={busy} onClick={onSample}>Play starter set</Button>}
          {onOpen && <Button variant="amber" disabled={reading || busy} onClick={() => run(onOpen)}>{busy ? 'Opening room…' : 'Open room'}</Button>}
        </div>
      </div>
      {detecting && <div className="detect-overlay" role="status" aria-live="polite">
        <div className="detect-card"><span className="detect-spinner" aria-hidden="true" />Detecting ledges…</div>
      </div>}
      {panoramaOpen && <PanoramaCapture
        onCancelAction={() => setPanoramaOpen(false)}
        onAcceptAction={(photo) => void acceptPanorama(photo)}
        onImportAction={() => { setPanoramaOpen(false); library.current?.click(); }}
      />}
    </main>
  );
}
