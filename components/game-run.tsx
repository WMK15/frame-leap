'use client';

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { Button, Dialog } from './ui';
import { Playfield } from './playfield';
import { createGame, EMPTY_INPUT, helpLabel, stepGame, type GameEvent, type GameState, type Input, type Level, type Seat } from '../lib/game';

type Action = 'left' | 'right' | 'jump' | 'help' | 'checkpoint';
type Held = { seat: Seat; action: 'left' | 'right' };
const neutral = (): Input => ({ ...EMPTY_INPUT });

export function GameRun({ level, state, seat, practice, solo = false, names, connected, sound, onSound, onInput, onEvents, onFinish, onLeave, leaveLabel }: {
  level: Level; state: RefObject<GameState | null>; seat: Seat; practice: boolean; names: [string, string];
  solo?: boolean; leaveLabel?: string;
  connected: boolean; sound: boolean; onSound: () => void; onInput: (input: Input) => void;
  onEvents: (events: GameEvent[]) => void; onFinish: () => void; onLeave: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [localSeat, setLocalSeat] = useState<Seat>(0);
  const [hint, setHint] = useState('Help');
  const [boostReady, setBoostReady] = useState(true);
  const [goal, setGoal] = useState(0);
  const [heldButtons, setHeldButtons] = useState({ left: false, right: false });
  const twoPlayerPractice = practice && !solo;
  const activeSeat = solo ? 0 : practice ? localSeat : seat;
  const active = useRef(activeSeat);
  const paused = useRef(false);
  const held = useRef(new Map<string, Held>());
  const local = useRef<[Input, Input]>([neutral(), neutral()]);
  const send = useRef(onInput);
  const fireSound = useRef(onEvents);
  const finish = useRef(onFinish);
  const gameArea = useRef<HTMLElement>(null);
  active.current = activeSeat;
  paused.current = menu;
  send.current = onInput;
  fireSound.current = onEvents;
  finish.current = onFinish;

  function directions(player: Seat) {
    const actions = [...held.current.values()].filter((value) => value.seat === player);
    return { left: actions.some((value) => value.action === 'left'), right: actions.some((value) => value.action === 'right') };
  }

  function dispatch(player: Seat, pulse?: Exclude<Action, 'left' | 'right'>) {
    const movement = directions(player);
    const payload = { ...EMPTY_INPUT, ...movement };
    if (pulse) payload[pulse] = true;
    if (practice) {
      const prior = local.current[player];
      local.current[player] = { ...prior, ...movement };
      if (pulse) local.current[player][pulse] = true;
    } else {
      send.current(payload);
    }
    if (player === active.current) {
      setHeldButtons((previous) => previous.left === movement.left && previous.right === movement.right ? previous : movement);
    }
  }

  function press(player: Seat, action: Action, key: string) {
    if (paused.current && action !== 'checkpoint') return;
    if (action === 'left' || action === 'right') {
      if (held.current.has(key)) return;
      held.current.set(key, { seat: player, action });
      dispatch(player);
    } else {
      dispatch(player, action);
    }
  }

  function release(key: string) {
    const previous = held.current.get(key);
    if (!previous) return;
    held.current.delete(key);
    dispatch(previous.seat);
  }

  function releaseAll() {
    held.current.clear();
    local.current = [neutral(), neutral()];
    if (!practice) send.current(neutral());
    setHeldButtons({ left: false, right: false });
  }

  useEffect(() => {
    gameArea.current?.focus({ preventScroll: true });
    if (practice) state.current = createGame(level, { solo });
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || paused.current) return;
      const key = event.key.toLowerCase();
      const target = event.target as Element | null;
      if (target?.closest('input,textarea,select,[contenteditable]') || (key === ' ' && target?.closest('button'))) return;
      const actions: Record<string, Action> = {
        a: 'left', d: 'right', w: 'jump', e: 'help', h: 'help',
        arrowleft: 'left', arrowright: 'right', arrowup: 'jump', shift: 'help', ' ': 'jump',
      };
      const action = actions[key];
      if (!action) return;
      event.preventDefault();
      let player = active.current;
      if (twoPlayerPractice && (key.startsWith('arrow') || key === 'shift')) player = 1;
      if (twoPlayerPractice && ['a', 'd', 'w', 'e'].includes(key)) player = 0;
      press(player, action, `key:${key}`);
    }
    function handleKeyUp(event: KeyboardEvent) { release(`key:${event.key.toLowerCase()}`); }
    function visibility() { if (document.hidden) releaseAll(); }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseAll);
    window.addEventListener('pagehide', releaseAll);
    document.addEventListener('visibilitychange', visibility);

    const heartbeat = window.setInterval(() => {
      if (!practice && !paused.current && held.current.size) dispatch(active.current);
      if (solo || !state.current) return;
      setHint(helpLabel(state.current, level, active.current));
      setGoal(state.current.goalCount);
    }, 120);
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    const step = 1000 / 60;
    function tick(now: number) {
      if (!last) last = now;
      elapsed += Math.min(now - last, 4 * step);
      last = now;
      if (paused.current || document.hidden) elapsed = 0;
      while (state.current && elapsed >= step) {
        const hadBoost = state.current.boostAvailable;
        const events = stepGame(state.current, level, local.current);
        local.current = local.current.map((value) => ({ ...EMPTY_INPUT, left: value.left, right: value.right })) as [Input, Input];
        if (solo && hadBoost !== state.current.boostAvailable) setBoostReady(state.current.boostAvailable);
        if (events.length) fireSound.current(events);
        if (state.current.cleared) { finish.current(); return; }
        elapsed -= step;
      }
      frame = requestAnimationFrame(tick);
    }
    if (practice) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(heartbeat);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseAll);
      window.removeEventListener('pagehide', releaseAll);
      document.removeEventListener('visibilitychange', visibility);
      held.current.clear();
      if (!practice) send.current(neutral());
    };
  }, [level, practice, solo, state, twoPlayerPractice]);

  useEffect(() => { if (!connected) releaseAll(); }, [connected]);

  function control(action: Action) {
    const end = (event: PointerEvent<HTMLButtonElement>) => release(`pointer:${event.pointerId}`);
    return {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press(active.current, action, `pointer:${event.pointerId}`);
      },
      onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
      onClick: (event: { detail: number }) => {
        if (event.detail !== 0 || action === 'left' || action === 'right') return;
        press(active.current, action, 'button');
      },
    };
  }

  function toggleMenu(open: boolean) {
    if (open) releaseAll();
    setMenu(open);
  }

  return (
    <main className="game-screen" tabIndex={-1} ref={gameArea} aria-label={level.title}>
      <div className="game-viewport"><Playfield level={level} state={state} seat={activeSeat} names={names} solo={solo} /></div>
      {!solo && <div className="game-status" aria-live="polite">{!connected ? 'Reconnecting…' : practice ? `Testing as ${names[activeSeat]}` : goal ? `Door ${goal}/2` : ''}</div>}
      <Button className="game-menu-button" variant="ink" onClick={() => toggleMenu(true)}>Menu</Button>
      <div className="game-controls" aria-label="Game controls">
        <div className="direction-controls">
          <Button className="touch-control" variant="ink" aria-label="Move left" aria-pressed={heldButtons.left} {...control('left')}><i className="move-chevron move-chevron--left" aria-hidden="true" /></Button>
          <Button className="touch-control" variant="ink" aria-label="Move right" aria-pressed={heldButtons.right} {...control('right')}><i className="move-chevron move-chevron--right" aria-hidden="true" /></Button>
        </div>
        <div className="jump-controls">
          <Button className="touch-control game-help" variant={solo && !boostReady ? 'cream' : 'mint'} aria-disabled={solo && !boostReady || undefined} {...control('help')}>{solo ? 'Boost' : hint}</Button>
          <Button className="touch-control game-jump" variant="amber" {...control('jump')}>Jump</Button>
        </div>
      </div>
      <Dialog open={menu} onOpenChange={toggleMenu} title="Game menu">
        <div className="game-menu-actions">
          <Button variant="amber" onClick={() => toggleMenu(false)}>Resume</Button>
          {twoPlayerPractice && <Button variant="cream" onClick={() => { setLocalSeat(activeSeat === 0 ? 1 : 0); toggleMenu(false); }}>Switch player</Button>}
          <Button variant="cream" onClick={() => { dispatch(activeSeat, 'checkpoint'); toggleMenu(false); }}>Return to checkpoint</Button>
          <Button variant="cream" aria-pressed={sound} onClick={onSound}>{sound ? 'Sound on' : 'Sound off'}</Button>
          <Button variant="cream" onClick={onLeave}>{leaveLabel ?? (practice ? 'Back to editor' : 'Leave game')}</Button>
        </div>
      </Dialog>
    </main>
  );
}
