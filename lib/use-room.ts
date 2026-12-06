'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { GameEvent, GameState, Seat } from './game';
import { loadImage } from './photo';
import type { ClientToServerEvents, Command, CommandResult, PlayerInput, RoomSnapshot, ServerToClientEvents } from './protocol';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type Session = { code: string; seat: Seat; token: string };
const SESSION_KEY = 'frame-leap-seat';

function remembered(): Session | null {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const session = value as Session;
    return typeof session.code === 'string' && typeof session.token === 'string' && (session.seat === 0 || session.seat === 1) ? session : null;
  } catch {
    return null;
  }
}

function remember(session: Session | null) {
  try {
    if (session) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Some embedded and private browsing contexts disable session storage.
  }
}

function request(socket: GameSocket | null, command: Command): Promise<CommandResult> {
  if (!socket?.connected) return Promise.resolve({ ok: false, error: 'Connecting to the room server. Try again in a moment.' });
  return new Promise((resolve) => {
    socket.timeout(8000).emit('command', command, (error, response) => {
      resolve(error ? { ok: false, error: 'The room did not respond. Try again.' } : response);
    });
  });
}

export function useRoom(onEvents: (events: GameEvent[]) => void, enabled = true) {
  const socket = useRef<GameSocket | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const game = useRef<GameState | null>(null);
  const sound = useRef(onEvents);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [seat, setSeat] = useState<Seat>(0);
  const [online, setOnline] = useState(false);
  const [notice, setNotice] = useState('');
  const [reloadImage, setReloadImage] = useState(0);
  const [loadFailure, setLoadFailure] = useState<{ runId: string; message: string } | null>(null);
  sound.current = onEvents;

  function applyRoom(next: RoomSnapshot) {
    if (snapshotRef.current?.runId !== next.runId) game.current = null;
    snapshotRef.current = next;
    setRoom(next);
  }

  function dropRoom() {
    remember(null);
    snapshotRef.current = null;
    game.current = null;
    setRoom(null);
  }

  function adopt(response: Extract<CommandResult, { ok: true }>) {
    if (response.seat !== undefined && response.room && response.token) {
      setSeat(response.seat);
      remember({ code: response.room.code, seat: response.seat, token: response.token });
    }
    if (response.room) applyRoom(response.room);
  }

  useEffect(() => {
    if (!enabled) return;
    const client: GameSocket = io({ autoConnect: false });
    socket.current = client;
    let connection = 0;
    client.on('connect', () => {
      const currentConnection = ++connection;
      const session = remembered();
      if (!session) {
        setOnline(true);
        return;
      }
      void request(client, { type: 'resume', code: session.code, token: session.token }).then((response) => {
        if (socket.current !== client || currentConnection !== connection) return;
        if (response.ok) adopt(response);
        else { dropRoom(); setNotice(response.error); }
        setOnline(true);
      });
    });
    client.on('disconnect', () => {
      connection++;
      setOnline(false);
    });
    client.on('room', applyRoom);
    client.on('game', (update) => {
      if (snapshotRef.current?.runId !== update.runId || (game.current && game.current.tick >= update.state.tick)) return;
      game.current = update.state;
      sound.current(update.events);
    });
    client.on('room-closed', (message) => {
      dropRoom();
      setNotice(message);
    });
    client.connect();
    return () => {
      client.removeAllListeners();
      client.disconnect();
      socket.current = null;
    };
  }, [enabled]);

  const asset = room?.level.image;
  const runId = room?.runId;
  const waitingForLevel = room?.phase === 'lobby' || room?.phase === 'loading';
  useEffect(() => {
    if (!runId || !asset || !online || !waitingForLevel) return;
    let current = true;
    const stillWaiting = () => current && snapshotRef.current?.runId === runId
      && (snapshotRef.current.phase === 'lobby' || snapshotRef.current.phase === 'loading');
    void loadImage(asset).then(async () => {
      if (!stillWaiting()) return;
      const response = await request(socket.current, { type: 'loaded', runId });
      if (stillWaiting()) setLoadFailure(response.ok ? null : { runId, message: response.error });
    }, () => {
      if (stillWaiting()) setLoadFailure({ runId, message: 'The level photo could not load.' });
    });
    return () => { current = false; };
  }, [asset, runId, online, reloadImage, waitingForLevel]);

  function retryImage() {
    setLoadFailure(null);
    setReloadImage((count) => count + 1);
  }

  async function command(value: Command) {
    const response = await request(socket.current, value);
    if (response.ok) {
      adopt(response);
      if (value.type === 'leave') dropRoom();
    }
    return response;
  }

  function input(value: Omit<PlayerInput, 'runId'>) {
    const id = snapshotRef.current?.runId;
    if (id && socket.current?.connected) socket.current.emit('input', { ...value, runId: id });
  }

  const loadError = loadFailure && loadFailure.runId === runId ? loadFailure.message : '';
  return { room, seat, online, notice, loadError, game, command, input, dismissNotice: () => setNotice(''), retryImage, dropRoom };
}
