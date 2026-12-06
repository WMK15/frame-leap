'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, Dialog, Input, Label } from '../components/ui';
import { GameRun } from '../components/game-run';
import { PhotoEditor } from '../components/photo-editor';
import { playGameEvents, unlockAudio } from '../lib/audio';
import type { GameEvent, GameState, Level } from '../lib/game';
import { PLAY_LEVELS, SAMPLE_LEVELS } from '../lib/levels';
import { roomPhoto } from '../lib/photo';
import type { Command, CommandResult, CourseCard } from '../lib/protocol';
import { useRoom } from '../lib/use-room';
import './editor.css';

type Screen = 'title' | 'join' | 'editor' | 'gallery';
type LocalRun = { levels: Level[]; index: number; attempt: number; cleared: boolean; kind: 'starter' | 'custom' | 'practice' };
const NAME_KEY = 'frame-leap-player-name';
const ONLINE_ROOMS = process.env.NEXT_PUBLIC_FRAME_LEAP_MODE === 'online';

function Scene({ src, className = 'room-scene' }: { src: string; className?: string }) {
  return <div className={className} aria-hidden="true">
    {/* Uploaded and generated photos arrive pre-sized for the stage. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src || '/cafe.jpg'} alt="" draggable={false} />
  </div>;
}

function Panel({ image, children }: { image?: string; children: ReactNode }) {
  return <main className="room-screen"><Scene src={image ?? '/cafe.jpg'} /><section className="room-panel">{children}</section></main>;
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>('title');
  const [galleryBack, setGalleryBack] = useState<'title' | 'join'>('title');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(true);
  const [draft, setDraft] = useState<Level>(SAMPLE_LEVELS[0]);
  const [localRun, setLocalRun] = useState<LocalRun | null>(null);
  const [cards, setCards] = useState<CourseCard[]>([]);
  const [chosenCourse, setChosenCourse] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);
  const [published, setPublished] = useState<CourseCard | null>(null);
  const localFrame = useRef<GameState | null>(null);
  const enabled = useRef(sound);
  enabled.current = sound;
  const room = useRoom(handleSound, ONLINE_ROOMS);

  function handleSound(events: GameEvent[]) {
    if (enabled.current) playGameEvents(events);
  }

  useEffect(() => {
    try { setName(window.localStorage.getItem(NAME_KEY)?.slice(0, 24) ?? ''); } catch { /* Storage is optional. */ }
    if (!ONLINE_ROOMS) return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('room');
    if (invite) { setCode(invite.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()); setScreen('join'); }
    const course = params.get('course');
    if (course) { setChosenCourse(course); setScreen('gallery'); }
  }, []);

  useEffect(() => {
    if (screen !== 'gallery' || !room.online) return;
    let active = true;
    void room.command({ type: 'browse' }).then((response) => {
      if (!active) return;
      if (response.ok) setCards(response.courses ?? []);
      else setError(response.error);
    });
    return () => { active = false; };
  }, [screen, room.online]);

  function saveName(value: string) {
    setName(value.slice(0, 24));
    try { window.localStorage.setItem(NAME_KEY, value.slice(0, 24)); } catch { /* Storage is optional. */ }
  }

  function go(next: Screen) {
    setScreen(next);
    setError('');
    setStatus('');
    room.dismissNotice();
  }

  function openGallery(from: 'title' | 'join') {
    setGalleryBack(from);
    setChosenCourse('');
    go('gallery');
  }

  async function act(command: Command): Promise<CommandResult> {
    setError('');
    const response = await room.command(command);
    if (!response.ok) setError(response.error);
    return response;
  }

  async function create(kind: 'custom' | 'starter' | 'gallery', courseId?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    setPublished(null);
    room.dismissNotice();
    if (sound) unlockAudio();
    try {
      const level = kind === 'custom' ? await roomPhoto(draft) : undefined;
      await act({ type: 'create', name: name.trim() || 'Host', level, courseId });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not prepare the level.');
    } finally { setBusy(false); }
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    if (busy || code.trim().length < 4) return;
    setBusy(true);
    setPublished(null);
    room.dismissNotice();
    if (sound) unlockAudio();
    try { await act({ type: 'join', code, name: name.trim() || 'Guest' }); }
    finally { setBusy(false); }
  }

  async function leave() {
    await room.command({ type: 'leave' });
    room.dropRoom();
    go('title');
  }

  async function copy(text: string, success: string) {
    setError('');
    try { await navigator.clipboard.writeText(text); setStatus(success); }
    catch { setStatus(text); }
  }

  function toggleSound() {
    if (!sound) unlockAudio();
    setSound(!sound);
  }

  function playLocal(kind: LocalRun['kind']) {
    if (sound) unlockAudio();
    const levels = kind === 'starter' ? PLAY_LEVELS : [draft];
    setLocalRun({ kind, levels, index: 0, attempt: 0, cleared: false });
  }

  const notice = error || room.notice;
  const feedback = <>{notice && <p className="error-message" role="alert">{notice}</p>}{status && <p className="app-status" role="status">{status}</p>}</>;
  const nameField = (id: string) => <div className="form-field"><Label htmlFor={id}>Your name</Label><Input id={id} value={name} maxLength={24} autoComplete="nickname" placeholder="Your name" onChange={(event) => saveName(event.target.value)} /></div>;
  const shell = (content: ReactNode) => <div className="frame-app"><div className="frame-shell">{content}</div></div>;

  if (localRun) {
    const { levels, index, attempt, cleared, kind } = localRun;
    const level = levels[index];
    const starter = kind === 'starter';
    const showNext = index + 1 < levels.length;
    const setComplete = starter && !showNext;
    const leaveLabel = starter ? 'Back to title' : 'Back to editor';
    const leaveLocal = () => setLocalRun(null);
    const playAt = (next: number) => setLocalRun({ ...localRun, index: next, cleared: false, attempt: attempt + 1 });

    if (cleared) return shell(<Panel image={level.image}>
      <h1 className="room-title">{setComplete ? 'Set complete' : kind === 'practice' ? 'Both made it' : 'Level clear'}</h1>
      <p className="result-course">{level.title}{starter ? ` · ${index + 1}/${levels.length}` : ''}</p>
      <div className="button-row">
        <Button variant="cream" onClick={leaveLocal}>{leaveLabel}</Button>
        <Button variant="amber" onClick={() => playAt(showNext ? index + 1 : 0)}>{showNext ? 'Next level' : setComplete ? 'Replay set' : 'Replay level'}</Button>
      </div>
    </Panel>);
    return <GameRun key={attempt} level={level} state={localFrame} seat={0} practice solo={kind !== 'practice'} leaveLabel={leaveLabel}
      names={[name.trim() || 'Player 1', 'Player 2']} connected sound={sound} onSound={toggleSound} onInput={() => undefined}
      onEvents={handleSound} onFinish={() => setLocalRun({ ...localRun, cleared: true })} onLeave={leaveLocal} />;
  }

  if (room.room) {
    const current = room.room;
    const host = current.host === room.seat;
    const me = current.seats[room.seat];
    const names: [string, string] = [current.seats[0]?.name ?? 'Player 1', current.seats[1]?.name ?? 'Player 2'];
    if (current.phase === 'playing') return <GameRun key={current.runId} level={current.level} state={room.game} seat={room.seat}
      practice={false} names={names} connected={room.online && current.seats.every((slot) => slot?.connected)} sound={sound}
      onSound={toggleSound} onInput={room.input} onEvents={handleSound} onFinish={() => undefined} onLeave={() => void leave()} />;

    if (current.phase === 'cleared') {
      const next = current.index + 1 < current.total;
      const setComplete = !next && current.total > 1;
      return shell(<Panel image={current.level.image}>
        <h1 className="room-title">{setComplete ? 'Set complete' : 'Both made it'}</h1>
        <p className="result-course">{current.level.title}{current.total > 1 ? ` · ${current.index + 1}/${current.total}` : ''}</p>
        {host ? <div className="button-row">
          {next && <Button variant="amber" onClick={() => void act({ type: 'next', runId: current.runId })}>Next level</Button>}
          <Button variant={next ? 'cream' : 'amber'} onClick={() => void act({ type: 'replay', runId: current.runId, fromStart: setComplete })}>{setComplete ? 'Replay set' : 'Replay level'}</Button>
          {current.canPublish && <Button variant="cream" onClick={() => setPublishOpen(true)}>Publish level</Button>}
        </div> : <p>Waiting for {names[current.host]}.</p>}
        {published && <Button variant="cream" onClick={() => void copy(`${window.location.origin}/?course=${encodeURIComponent(published.id)}`, 'Level link copied.')}>Copy level link</Button>}
        {host && current.canUnpublish && <Button variant="cream" onClick={() => {
          void act({ type: 'unpublish', runId: current.runId }).then((response) => {
            if (response.ok) { setPublished(null); setStatus('Level removed from the gallery.'); }
          });
        }}>Unpublish level</Button>}
        <Button variant="cream" onClick={() => void leave()}>Leave room</Button>
        {feedback}
        <Dialog open={publishOpen} onOpenChange={setPublishOpen} title="Publish level">
          <p>Publish this photo and the approved level to the gallery?</p>
          <div className="button-row"><Button variant="cream" onClick={() => setPublishOpen(false)}>Back</Button><Button variant="amber" onClick={() => {
            setPublishOpen(false);
            void act({ type: 'publish', runId: current.runId }).then((response) => {
              if (response.ok && response.course) { setPublished(response.course); setStatus('Level published.'); }
            });
          }}>Publish</Button></div>
        </Dialog>
      </Panel>);
    }

    return shell(<Panel image={current.level.image}>
      <h1 className="room-title">Room <span className="room-code">{current.code}</span></h1>
      <p className="result-course">{current.level.title}</p>
      <ul className="seats">
        {current.seats.map((player, index) => <li className="seat-row" key={index}>
          <strong className="seat-name">{player?.name ?? 'Open seat'}</strong>
          <span>{player ? !player.connected ? 'Reconnecting' : player.ready ? 'Ready' : 'In room' : 'Waiting'}</span>
        </li>)}
      </ul>
      <div className="button-row"><Button variant="cream" onClick={() => void copy(`${window.location.origin}/?room=${current.code}`, 'Invite link copied.')}>Copy invite</Button><Button variant="cream" onClick={() => void copy(current.code, 'Room code copied.')}>Copy code</Button></div>
      {current.phase === 'loading' ? <>
        <p role="status">{!room.online || current.seats.some((player) => !player?.connected) ? 'Waiting for players to reconnect…' : 'Loading the level on both devices…'}</p>
      </> : <>
        <form className="name-edit" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void act({ type: 'name', name }); }}>
          {nameField('lobby-name')}
          <Button variant="cream" type="submit" disabled={!name.trim() || name.trim() === me?.name}>Save name</Button>
        </form>
        <div className="button-row">
          <Button variant={host ? 'cream' : 'amber'} onClick={() => { if (sound) unlockAudio(); void act({ type: 'ready', ready: !me?.ready }); }}>{me?.ready ? 'Unready' : 'Ready'}</Button>
          {host && <Button variant="amber" disabled={!current.seats.every((player) => player?.connected && player.ready)} onClick={() => { if (sound) unlockAudio(); void act({ type: 'start' }); }}>Start run</Button>}
        </div>
      </>}
      {room.loadError && <p className="error-message" role="alert">{room.loadError}</p>}
      <div className="button-row">
        {room.loadError && <Button variant="amber" disabled={!room.online} onClick={room.retryImage}>Retry loading</Button>}
        <Button variant="cream" onClick={() => void leave()}>Leave room</Button>
      </div>
      {feedback}
    </Panel>);
  }

  if (screen === 'editor') return shell(<>
    <PhotoEditor level={draft} onLevel={setDraft} name={name} onName={saveName} busy={busy} onBack={() => go('title')}
      onSolo={() => playLocal('custom')} onPreview={ONLINE_ROOMS ? () => playLocal('practice') : undefined}
      onOpen={ONLINE_ROOMS ? () => void create('custom') : undefined} onSample={ONLINE_ROOMS ? () => void create('starter') : undefined} />
    {notice && <p className="editor-room-error error-message" role="alert">{notice}</p>}
  </>);

  if (screen === 'gallery') return shell(<main className="gallery-screen">
    <Button variant="cream" onClick={() => go(galleryBack)}>Back</Button>
    <h1>{galleryBack === 'title' ? 'Host game' : 'Levels'}</h1>
    <div className="gallery-name">{nameField('gallery-name')}</div>
    <div className="course-list">
      <article className="course-card"><Scene src="/cafe.jpg" className="course-photo" /><h2>Starter set</h2><Button variant="amber" disabled={busy} onClick={() => void create('starter')}>Open room</Button></article>
      {cards.map((card) => <article key={card.id} className="course-card" data-featured={card.id === chosenCourse}>
        <Scene src={card.image} className="course-photo" /><h2>{card.title}</h2><p>{card.author}</p>
        <Button variant="amber" disabled={busy} onClick={() => void create('gallery', card.id)}>Open room</Button>
      </article>)}
    </div>
    {chosenCourse && room.online && cards.length > 0 && !cards.some((card) => card.id === chosenCourse) && <p className="error-message">This level is unavailable. Pick another level.</p>}
    {feedback}
  </main>);

  if (screen === 'join') return shell(<Panel>
    <h1 className="room-title">Join game</h1>
    <form className="form-stack" onSubmit={(event) => void join(event)}>
      {nameField('join-name')}
      <div className="form-field"><Label htmlFor="room-code-field">Room code</Label><Input id="room-code-field" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
        value={code} minLength={4} maxLength={8} autoComplete="off" placeholder="Enter code" onChange={(event) => setCode(event.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase())} required /></div>
      <div className="button-row join-actions"><Button variant="cream" onClick={() => go('title')}>Back</Button><Button variant="amber" type="submit" disabled={busy || code.length < 4}>{busy ? 'Joining…' : 'Join'}</Button></div>
    </form>
    <Button variant="cream" onClick={() => openGallery('join')}>Browse levels</Button>
    {feedback}
  </Panel>);

  return shell(<main className="title-screen">
    <section className="title-panel">
      <h1 className="wordmark" aria-label="Frame Leap"><span>Frame</span><span>Leap</span></h1>
      <div className="title-actions">
        <Button variant="amber" onClick={() => playLocal('starter')}>Play solo</Button>
        <Button variant="cream" onClick={() => go('editor')}>Make a level</Button>
        {ONLINE_ROOMS && <div className="title-room-actions">
          <Button variant="outline" onClick={() => openGallery('title')}>Host game</Button>
          <Button variant="outline" onClick={() => go('join')}>Join game</Button>
        </div>}
      </div>
      <p className="title-note"><strong>Four photo levels.</strong> Play solo starts with the three café stages and ends on the Manus-authored High Shelf level.</p>
      <p className="title-credit">High Shelf level by Manus · Sound by Mirelo AI · Generated café scenery · Barlow Condensed (OFL)</p>
      {feedback}
    </section>
    <Scene src="/cafe.jpg" />
  </main>);
}
