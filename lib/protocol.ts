import type { GameEvent, GameState, Level, Seat } from './game';

export type SeatInfo = { name: string; connected: boolean; ready: boolean };

export type RoomSnapshot = {
  code: string;
  host: Seat;
  seats: [SeatInfo | null, SeatInfo | null];
  level: Level;
  phase: 'lobby' | 'loading' | 'playing' | 'cleared';
  runId: string;
  index: number;
  total: number;
  canPublish: boolean;
  canUnpublish: boolean;
};

export type GameSnapshot = { runId: string; state: GameState; events: GameEvent[] };

export type CourseCard = {
  id: string;
  title: string;
  image: string;
  author: string;
  publishedAt: string;
};

export type Command =
  | { type: 'create'; name: string; level?: Level; courseId?: string }
  | { type: 'join'; code: string; name: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'name'; name: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'loaded'; runId: string }
  | { type: 'start' }
  | { type: 'next'; runId: string }
  | { type: 'replay'; runId: string; fromStart?: boolean }
  | { type: 'leave' }
  | { type: 'publish'; runId: string }
  | { type: 'unpublish'; runId: string }
  | { type: 'browse' };

export type CommandResult =
  | { ok: false; error: string }
  | { ok: true; room?: RoomSnapshot; seat?: Seat; token?: string; courses?: CourseCard[]; course?: CourseCard };

export type PlayerInput = { runId: string; left: boolean; right: boolean; jump?: boolean; help?: boolean; checkpoint?: boolean };

export type ServerToClientEvents = {
  room: (room: RoomSnapshot) => void;
  game: (snapshot: GameSnapshot) => void;
  'room-closed': (message: string) => void;
};

export type ClientToServerEvents = {
  command: (command: Command, reply: (result: CommandResult) => void) => void;
  input: (input: PlayerInput) => void;
};
