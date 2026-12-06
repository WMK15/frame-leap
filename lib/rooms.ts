import { randomInt, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Server, Socket } from 'socket.io';
import { decodePhoto, listCatalog, loadCatalogCourse, publishCatalogLevel, unpublishCatalogLevel } from './catalog';
import type { Photo } from './catalog';
import { createGame, EMPTY_INPUT, stepGame } from './game';
import type { GameEvent, GameState, Input, Level, Platform, Seat, Zone } from './game';
import { SAMPLE_LEVELS } from './levels';
import type {
  ClientToServerEvents, CommandResult, CourseCard, RoomSnapshot, ServerToClientEvents,
} from './protocol';

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
type Success = Extract<CommandResult, { ok: true }>;
type Session = {
  name: string;
  socket: GameSocket | null;
  token: string;
  disconnectedAt: number;
  ready: boolean;
  loaded: boolean;
  input: Input;
  inputAt: number;
};
type Room = {
  code: string;
  host: Seat;
  seats: [Session | null, Session | null];
  levels: readonly Level[];
  index: number;
  runId: string;
  phase: RoomSnapshot['phase'];
  state: GameState;
  events: GameEvent[];
  photo: { id: string; asset: Photo; draft: boolean } | null;
  published: CourseCard | null;
  publishing: Promise<CourseCard> | null;
  unpublishing: Promise<void> | null;
};

const SEATS = [0, 1] as const;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RESUME_MS = 90_000;
const INPUT_EXPIRY_MS = 700;
const STEP_MS = 1000 / 60;
const MAX_ROOMS = 100;

class RoomError extends Error {}

function invalid(message: string): never {
  throw new RoomError(message);
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function label(value: unknown, max: number, error: string): string {
  if (typeof value !== 'string') return invalid(error);
  const result = value.trim();
  if (!result || result.length > max || /[\u0000-\u001f\u007f]/u.test(result)) {
    return invalid(error);
  }
  return result;
}

function numberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function zone(value: unknown, width: number, height: number): Zone {
  if (!record(value)) return invalid('The course has an invalid rectangle.');
  const { x, y, width: w, height: h } = value;
  if (!numberBetween(x, 0, width) || !numberBetween(y, 0, height)
    || !numberBetween(w, 1, width - x) || !numberBetween(h, 1, height - y)) {
    return invalid('Keep every course rectangle within the photo.');
  }
  return { x, y, width: w, height: h };
}

function customLevel(value: unknown): { level: Level; photo: Photo } {
  if (!record(value)) return invalid('The course could not be read.');
  const { width, height, image, start, platforms, checkpoint, exit } = value;
  if (!numberBetween(width, 240, 4096) || !numberBetween(height, 200, 4096)) {
    return invalid('The course dimensions are outside the supported range.');
  }
  const photo = typeof image === 'string' ? decodePhoto(image) : null;
  if (!photo) {
    return invalid('Choose a JPEG, PNG, or WebP photo under 700 KB and 4 megapixels.');
  }
  if (!record(start) || !numberBetween(start.x, 0, width)
    || !numberBetween(start.y, 0, height)) {
    return invalid('Set a start point inside the photo.');
  }
  if (!Array.isArray(platforms) || !platforms.length || platforms.length > 64) {
    return invalid('Add between 1 and 64 platforms.');
  }
  const ids = new Set<string>();
  const safePlatforms: Platform[] = platforms.map((platform: unknown) => {
    const area = zone(platform, width, height);
    const { id, kind, material } = platform as Record<string, unknown>;
    const name = label(id, 64, 'A platform has an invalid ID.');
    if (ids.has(name)) return invalid('Each platform needs its own ID.');
    ids.add(name);
    if (kind !== 'solid' && kind !== 'oneway') return invalid('Choose a valid platform type.');
    if (material !== 'wood' && material !== 'paper' && material !== 'ceramic') {
      return invalid('Choose a valid platform material.');
    }
    return { ...area, id: name, kind, material };
  });
  const id = randomUUID();
  const level: Level = {
    id,
    title: label(value.title, 80, 'Enter a course title between 1 and 80 characters.'),
    width,
    height,
    image: `/api/room-photo/${id}`,
    platforms: safePlatforms,
    start: { x: start.x, y: start.y },
    checkpoint: checkpoint === null ? null : zone(checkpoint, width, height),
    exit: zone(exit, width, height),
  };
  return { level, photo };
}

function newSession(name: unknown): Session {
  return {
    name: label(name, 24, 'Enter a player name between 1 and 24 characters.'),
    socket: null,
    token: randomUUID(),
    disconnectedAt: 0,
    ready: false,
    loaded: false,
    input: { ...EMPTY_INPUT },
    inputAt: 0,
  };
}

function currentLevel(room: Room): Level {
  return room.levels[room.index];
}

function roomSnapshot(room: Room): RoomSnapshot {
  const [first, second] = room.seats.map((seat) => seat && ({
    name: seat.name,
    connected: Boolean(seat.socket),
    ready: seat.ready,
  }));
  return {
    code: room.code,
    host: room.host,
    seats: [first, second],
    level: currentLevel(room),
    phase: room.phase,
    runId: room.runId,
    index: room.index,
    total: room.levels.length,
    canPublish: room.phase === 'cleared' && room.photo?.draft === true && !room.published,
    canUnpublish: Boolean(room.published),
  };
}

export function createRooms(io: GameServer): (id: string) => Photo | null {
  const rooms = new Map<string, Room>();
  const memberships = new Map<GameSocket, { room: Room; seat: Seat }>();

  function newCode(): string {
    let code: string;
    do {
      code = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    } while (rooms.has(code));
    return code;
  }

  function currentRoom(code: unknown): Room {
    if (typeof code !== 'string' || code.length > 12) return invalid('Enter a valid room code.');
    return rooms.get(code.trim().toUpperCase()) ?? invalid('That room could not be found.');
  }

  function emitRoom(room: Room): void {
    io.to(room.code).emit('room', roomSnapshot(room));
  }

  function emitGame(room: Room): void {
    const snapshot = { runId: room.runId, state: room.state, events: room.events };
    room.events = [];
    io.to(room.code).emit('game', snapshot);
  }

  function resetInput(session: Session): void {
    session.input = { ...EMPTY_INPUT };
    session.inputAt = 0;
  }

  function attach(socket: GameSocket, room: Room, seat: Seat, session: Session): Success {
    if (session.socket && session.socket !== socket) {
      const previous = session.socket;
      memberships.delete(previous);
      void previous.leave(room.code);
      previous.emit('room-closed', 'This seat reconnected on another tab.');
    }
    room.seats[seat] = session;
    session.socket = socket;
    session.disconnectedAt = 0;
    resetInput(session);
    memberships.set(socket, { room, seat });
    void socket.join(room.code);
    emitRoom(room);
    if (room.phase === 'playing' || room.phase === 'cleared') {
      socket.emit('game', { runId: room.runId, state: room.state, events: [] });
    }
    return { ok: true, room: roomSnapshot(room), seat, token: session.token };
  }

  function close(room: Room, message: string): void {
    rooms.delete(room.code);
    for (const session of room.seats) {
      if (!session?.socket) continue;
      memberships.delete(session.socket);
      void session.socket.leave(room.code);
      session.socket.emit('room-closed', message);
    }
  }

  function removeSeat(room: Room, seat: Seat): void {
    if (room.photo?.draft && room.host === seat) {
      close(room, 'The photo owner left the room. Ask them for a new code.');
      return;
    }
    room.seats[seat] = null;
    if (!room.seats.some(Boolean)) {
      rooms.delete(room.code);
      return;
    }
    if (room.host === seat) room.host = seat === 0 ? 1 : 0;
    emitRoom(room);
  }

  function detach(socket: GameSocket, explicit: boolean): void {
    const membership = memberships.get(socket);
    if (!membership) return;
    const { room, seat } = membership;
    const session = room.seats[seat];
    if (!session || session.socket !== socket) return;
    memberships.delete(socket);
    void socket.leave(room.code);
    session.socket = null;
    session.disconnectedAt = performance.now();
    resetInput(session);
    room.state.players[seat].braced = false;
    if (!explicit) {
      emitRoom(room);
      return;
    }
    if (room.phase === 'lobby') removeSeat(room, seat);
    else close(room, `${session.name} left the room.`);
  }

  function startWhenLoaded(room: Room): void {
    if (room.phase !== 'loading' || !room.seats.every((seat) => seat?.socket && seat.loaded)) {
      return;
    }
    room.phase = 'playing';
    emitRoom(room);
    emitGame(room);
  }

  function resetRun(room: Room, index: number): void {
    room.index = index;
    room.runId = randomUUID();
    room.state = createGame(currentLevel(room));
    room.events = [];
    for (const session of room.seats) {
      if (session) {
        session.loaded = false;
        resetInput(session);
      }
    }
    room.phase = 'loading';
    emitRoom(room);
  }

  async function command(socket: GameSocket, value: unknown): Promise<Success> {
    if (!record(value)) return invalid('This room action could not be read.');
    if (value.type === 'browse') return { ok: true, courses: await listCatalog() };
    if (value.type === 'leave') {
      detach(socket, true);
      return { ok: true };
    }
    const membership = memberships.get(socket);
    switch (value.type) {
      case 'create': {
        if (membership) return invalid('Leave your current room before creating another.');
        if (rooms.size >= MAX_ROOMS) return invalid('All rooms are busy. Try again in a moment.');
        const session = newSession(value.name);
        if (value.level !== undefined && value.courseId !== undefined) {
          return invalid('Choose one source for the room.');
        }
        const custom = value.level === undefined ? null : customLevel(value.level);
        let levels: readonly Level[] = SAMPLE_LEVELS;
        let photo: Room['photo'] = null;
        if (custom) {
          levels = [custom.level];
          photo = { id: custom.level.id, asset: custom.photo, draft: true };
        } else if (value.courseId !== undefined) {
          if (typeof value.courseId !== 'string') return invalid('This course could not be found.');
          const course = await loadCatalogCourse(value.courseId);
          if (!course) return invalid('This course could not be found.');
          const photoId = randomUUID();
          levels = [{ ...course.level, image: `/api/room-photo/${photoId}` }];
          photo = { id: photoId, asset: course.photo, draft: false };
        }
        if (memberships.has(socket) || !socket.connected) return invalid('Reconnect to make a room.');
        if (rooms.size >= MAX_ROOMS) return invalid('All rooms are busy. Try again in a moment.');
        const room: Room = {
          code: newCode(),
          host: 0,
          seats: [null, null],
          levels,
          index: 0,
          runId: randomUUID(),
          phase: 'lobby',
          state: createGame(levels[0]),
          events: [],
          photo,
          published: null,
          publishing: null,
          unpublishing: null,
        };
        rooms.set(room.code, room);
        return attach(socket, room, 0, session);
      }
      case 'join': {
        if (membership) return invalid('Leave your current room before joining another.');
        const room = currentRoom(value.code);
        if (room.phase !== 'lobby') return invalid('That game has already started.');
        const seat = SEATS.find((index) => !room.seats[index]);
        if (seat === undefined) return invalid('That room already has two players.');
        return attach(socket, room, seat, newSession(value.name));
      }
      case 'resume': {
        const room = currentRoom(value.code);
        if (membership && membership.room !== room) {
          return invalid('Leave your current room before resuming another.');
        }
        const seat = SEATS.find((index) => room.seats[index]?.token === value.token);
        const session = seat === undefined ? null : room.seats[seat];
        if (!session || seat === undefined || (membership && membership.seat !== seat)
          || (!session.socket && performance.now() - session.disconnectedAt >= RESUME_MS)) {
          return invalid('Your seat expired. Ask your partner for a new room code.');
        }
        const result = attach(socket, room, seat, session);
        startWhenLoaded(room);
        return { ...result, room: roomSnapshot(room) };
      }
    }

    if (!membership) return invalid('Join a room first.');
    const { room, seat } = membership;
    const session = room.seats[seat];
    if (!session) return invalid('Your seat could not be found.');
    const requireHost = () => {
      if (room.host !== seat) invalid('Only the room host can do that.');
    };
    const requireRun = () => {
      if (value.runId !== room.runId) invalid('This action is for an earlier run.');
    };

    switch (value.type) {
      case 'name':
        session.name = label(value.name, 24, 'Enter a player name between 1 and 24 characters.');
        emitRoom(room);
        break;
      case 'ready':
        if (room.phase !== 'lobby' || typeof value.ready !== 'boolean') {
          return invalid('Ready is only available in the lobby.');
        }
        session.ready = value.ready;
        emitRoom(room);
        break;
      case 'loaded':
        requireRun();
        session.loaded = true;
        startWhenLoaded(room);
        break;
      case 'start':
        requireHost();
        if (room.phase !== 'lobby' || !room.seats.every((player) => player?.socket && player.ready)) {
          return invalid('Both players need to be connected and ready.');
        }
        room.phase = 'loading';
        if (room.seats.every((player) => player?.loaded)) startWhenLoaded(room);
        else emitRoom(room);
        break;
      case 'next':
        requireHost();
        requireRun();
        if (room.phase !== 'cleared' || room.index + 1 >= room.levels.length) {
          return invalid('There is no next course yet.');
        }
        resetRun(room, room.index + 1);
        break;
      case 'replay':
        requireHost();
        requireRun();
        if (room.phase !== 'playing' && room.phase !== 'cleared') {
          return invalid('Wait for the current course to load.');
        }
        if (value.fromStart === true && (room.phase !== 'cleared' || room.index + 1 !== room.levels.length)) {
          return invalid('Finish the set before replaying it from the start.');
        }
        resetRun(room, value.fromStart === true ? 0 : room.index);
        break;
      case 'publish': {
        requireHost();
        requireRun();
        if (room.phase !== 'cleared' || !room.state.cleared || !room.photo?.draft) {
          return invalid('Clear your photo course together before publishing.');
        }
        if (room.unpublishing) return invalid('Wait until the course is removed from the gallery.');
        if (room.published) return { ok: true, course: room.published };
        room.publishing ??= publishCatalogLevel(currentLevel(room), session.name, room.photo.asset);
        try {
          const course = await room.publishing;
          room.published = course;
          emitRoom(room);
          return { ok: true, course };
        } finally {
          room.publishing = null;
        }
      }
      case 'unpublish': {
        requireHost();
        requireRun();
        if (!room.published) return invalid('This course is already private.');
        room.unpublishing ??= unpublishCatalogLevel(room.published.id);
        try {
          await room.unpublishing;
          room.published = null;
          emitRoom(room);
          return { ok: true };
        } finally {
          room.unpublishing = null;
        }
      }
      default:
        return invalid('This room action is unknown.');
    }
    return { ok: true };
  }

  io.on('connection', (socket) => {
    socket.on('command', (value, reply) => {
      if (typeof reply !== 'function') return;
      void command(socket, value).then(reply, (error: unknown) => {
        if (!(error instanceof RoomError)) console.error('Room command failed', error);
        reply({ ok: false, error: error instanceof RoomError ? error.message : 'Unable to complete that room action.' });
      });
    });
    socket.on('input', (value: unknown) => {
      const membership = memberships.get(socket);
      if (!membership || !record(value)) return;
      const { room, seat } = membership;
      const session = room.seats[seat];
      if (!session || room.phase !== 'playing' || value.runId !== room.runId) return;
      session.inputAt = performance.now();
      session.input = {
        left: value.left === true,
        right: value.right === true,
        jump: session.input.jump || value.jump === true,
        help: session.input.help || value.help === true,
        checkpoint: session.input.checkpoint || value.checkpoint === true,
      };
    });
    socket.on('disconnect', () => detach(socket, false));
  });

  function inputs(room: Room, now: number): [Input, Input] {
    const read = (seat: Seat): Input => {
      const session = room.seats[seat];
      if (!session || now - session.inputAt > INPUT_EXPIRY_MS) return EMPTY_INPUT;
      const current = session.input;
      session.input = { ...EMPTY_INPUT, left: current.left, right: current.right };
      return current;
    };
    return [read(0), read(1)];
  }

  let previous = performance.now();
  let accumulator = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    accumulator += Math.min(now - previous, STEP_MS * 4);
    previous = now;
    while (accumulator >= STEP_MS) {
      for (const room of rooms.values()) {
        if (room.phase !== 'playing' || !room.seats.every((session) => session?.socket)) continue;
        room.events.push(...stepGame(room.state, currentLevel(room), inputs(room, now)));
        if (room.state.cleared) {
          room.phase = 'cleared';
          emitGame(room);
          emitRoom(room);
        } else if (room.state.tick % 3 === 0) {
          emitGame(room);
        }
      }
      accumulator -= STEP_MS;
    }
  }, 12);
  timer.unref();

  const cleanup = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      for (const seat of SEATS) {
        const session = room.seats[seat];
        if (!session || session.socket || now - session.disconnectedAt < RESUME_MS) continue;
        if (room.phase === 'lobby') removeSeat(room, seat);
        else {
          close(room, `${session.name}'s seat expired. Create a new room to play again.`);
          break;
        }
      }
    }
  }, 5_000);
  cleanup.unref();

  return (id) => {
    for (const room of rooms.values()) {
      if (room.photo?.id === id) return room.photo.asset;
    }
    return null;
  };
}
