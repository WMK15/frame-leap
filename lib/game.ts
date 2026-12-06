export type Seat = 0 | 1;
export type Material = 'wood' | 'paper' | 'ceramic';

export type Zone = { x: number; y: number; width: number; height: number };
export type Platform = Zone & {
  id: string;
  kind: 'solid' | 'oneway';
  material: Material;
};

export type PhotoPoint = { x: number; y: number };
export type PhotoDepth = 'foreground' | 'midground' | 'background';

/**
 * A model-detected photo object. Contours stay normalized so the same object
 * data can be used by the editor, the canvas renderer and persisted rooms.
 * A support, when present, is in world coordinates and is also represented by
 * an editable one-way platform.
 */
export type PhotoObject = {
  id: string;
  label: string;
  contours: PhotoPoint[][];
  depth: PhotoDepth;
  material: Material;
  support: Zone | null;
  confidence: number;
};

export type Level = {
  id: string;
  title: string;
  image: string;
  width: number;
  height: number;
  platforms: Platform[];
  start: { x: number; y: number };
  checkpoint: Zone | null;
  exit: Zone;
  objects?: PhotoObject[];
};

export type Input = {
  left: boolean;
  right: boolean;
  jump: boolean;
  help: boolean;
  checkpoint: boolean;
};

export type Player = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  groundId: string | null;
  braced: boolean;
  facing: -1 | 1;
};

export type GameState = {
  players: [Player, Player];
  solo: boolean;
  boostAvailable: boolean;
  checkpointReached: [boolean, boolean];
  checkpointActive: boolean;
  cleared: boolean;
  goalCount: number;
  goalTime: number;
  tick: number;
};

export type GameEvent = {
  type: 'land' | 'boost' | 'pull' | 'respawn' | 'clear';
  seat?: Seat;
  material?: Material;
};

export const PLAYER_WIDTH = 26;
export const PLAYER_HEIGHT = 34;
export const EMPTY_INPUT: Input = {
  left: false,
  right: false,
  jump: false,
  help: false,
  checkpoint: false,
};

const SEATS = [0, 1] as const;
const SOLO_SEATS = [0] as const;
const STEP = 1 / 60;
const HALF_WIDTH = PLAYER_WIDTH / 2;
const SPEED = 250;
const GRAVITY = 1350;
const JUMP_SPEED = 480;
const BOOST_SPEED = 650;
const BOOST_REACH = 52;
const PULL_REACH_X = 130;
const PULL_REACH_Y = 170;
const EPSILON = 0.00001;

type Position = { x: number; y: number };
type Hit = { time: number; axis: 'x' | 'y' };

function partnerOf(seat: Seat): Seat {
  return seat === 0 ? 1 : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function overlapsPlatform(x: number, platform: Platform): boolean {
  return x + HALF_WIDTH > platform.x + EPSILON
    && x - HALF_WIDTH < platform.x + platform.width - EPSILON;
}

function supportAt(level: Level, x: number, feet: number): Platform | undefined {
  return level.platforms.find((platform) => Math.abs(feet - platform.y) < EPSILON
    && overlapsPlatform(x, platform));
}

function axisTimes(position: number, delta: number, min: number, max: number) {
  if (Math.abs(delta) < EPSILON) {
    return position > min + EPSILON && position < max - EPSILON
      ? { entry: -Infinity, exit: Infinity }
      : null;
  }
  const first = (min - position) / delta;
  const second = (max - position) / delta;
  return { entry: Math.min(first, second), exit: Math.max(first, second) };
}

function sweepSolid(from: Position, dx: number, dy: number, platform: Platform): Hit | null {
  const x = axisTimes(from.x, dx, platform.x - HALF_WIDTH, platform.x + platform.width + HALF_WIDTH);
  const y = axisTimes(from.y, dy, platform.y, platform.y + platform.height + PLAYER_HEIGHT);
  if (!x || !y) return null;

  const entry = Math.max(x.entry, y.entry);
  const exit = Math.min(x.exit, y.exit);
  if (entry < -EPSILON || entry > 1 || exit <= Math.max(0, entry) + EPSILON) return null;
  return { time: Math.max(0, entry), axis: x.entry > y.entry ? 'x' : 'y' };
}

function sweepOneWay(from: Position, dx: number, dy: number, platform: Platform): Hit | null {
  if (dy <= 0 || from.y > platform.y + EPSILON || from.y + dy < platform.y) return null;

  const time = clamp((platform.y - from.y) / dy, 0, 1);
  return overlapsPlatform(from.x + dx * time, platform) ? { time, axis: 'y' } : null;
}

function firstHit(level: Level, from: Position, dx: number, dy: number): Hit | null {
  let result: Hit | null = null;

  if (dx < 0 && from.x + dx < HALF_WIDTH) {
    result = { time: (HALF_WIDTH - from.x) / dx, axis: 'x' };
  }
  if (dx > 0 && from.x + dx > level.width - HALF_WIDTH) {
    result = { time: (level.width - HALF_WIDTH - from.x) / dx, axis: 'x' };
  }
  if (dy < 0 && from.y + dy < PLAYER_HEIGHT) {
    const time = (PLAYER_HEIGHT - from.y) / dy;
    if (!result || time < result.time) result = { time, axis: 'y' };
  }

  for (const platform of level.platforms) {
    const hit = platform.kind === 'solid'
      ? sweepSolid(from, dx, dy, platform)
      : sweepOneWay(from, dx, dy, platform);
    if (hit && (!result || hit.time < result.time)) result = hit;
  }
  return result;
}

function movePlayer(player: Player, level: Level, dt: number): Platform | undefined {
  player.vy += GRAVITY * dt;
  let remaining = dt;

  // A hit cancels motion along its normal. The remaining motion can slide along the face.
  for (let contact = 0; contact < 3 && remaining > EPSILON; contact += 1) {
    const dx = player.vx * remaining;
    const dy = player.vy * remaining;
    if (Math.abs(dx) < EPSILON && Math.abs(dy) < EPSILON) break;

    const hit = firstHit(level, player, dx, dy);
    const time = hit?.time ?? 1;
    player.x += dx * time;
    player.y += dy * time;
    if (!hit) break;

    if (hit.axis === 'x') player.vx = 0;
    else player.vy = 0;
    remaining *= 1 - time;
  }

  const support = player.vy >= 0 ? supportAt(level, player.x, player.y) : undefined;
  player.grounded = Boolean(support);
  player.groundId = support?.id ?? null;
  if (!support) player.braced = false;
  return support;
}

function bodyIsClear(level: Level, position: Position): boolean {
  if (position.x < HALF_WIDTH || position.x > level.width - HALF_WIDTH || position.y < PLAYER_HEIGHT) {
    return false;
  }
  return !level.platforms.some((platform) => platform.kind === 'solid'
    && overlapsPlatform(position.x, platform)
    && position.y > platform.y + EPSILON
    && position.y - PLAYER_HEIGHT < platform.y + platform.height - EPSILON);
}

function newPlayer(level: Level, seat: Seat, checkpointActive: boolean, solo = false): Player {
  const offset = solo ? 0 : seat === 0 ? -14 : 14;
  let x = clamp(level.start.x + offset, HALF_WIDTH, level.width - HALF_WIDTH);
  let y = Math.max(PLAYER_HEIGHT, level.start.y);

  const zone = checkpointActive ? level.checkpoint : null;
  if (zone) {
    const center = zone.x + zone.width / 2;
    const checkpointX = clamp(center + offset, HALF_WIDTH, level.width - HALF_WIDTH);
    const bottom = zone.y + zone.height;
    const support = level.platforms
      .filter((platform) => overlapsPlatform(checkpointX, platform)
        && platform.y >= zone.y && platform.y <= bottom + 8
        && bodyIsClear(level, { x: checkpointX, y: platform.y }))
      .find((platform) => Math.abs(platform.y - bottom) < 9);

    if (support) {
      x = checkpointX;
      y = support.y;
    }
  }

  const support = supportAt(level, x, y);
  return {
    x, y, vx: 0, vy: 0,
    grounded: Boolean(support),
    groundId: support?.id ?? null,
    braced: false,
    facing: 1,
  };
}

export function createGame(level: Level, { solo = false }: { solo?: boolean } = {}): GameState {
  return {
    players: [newPlayer(level, 0, false, solo), newPlayer(level, 1, false)],
    solo,
    boostAvailable: solo,
    checkpointReached: [false, false],
    checkpointActive: false,
    cleared: false,
    goalCount: 0,
    goalTime: 0,
    tick: 0,
  };
}

function withinPullReach(upper: Player, lower: Player): boolean {
  const rise = lower.y - upper.y;
  return upper.grounded && lower.grounded && rise >= 24 && rise <= PULL_REACH_Y
    && Math.abs(upper.x - lower.x) <= PULL_REACH_X;
}

function pullTarget(level: Level, upper: Player, lower: Player): Position | null {
  const support = level.platforms.find((platform) => platform.id === upper.groundId);
  if (!support) return null;

  const side = lower.x < upper.x ? -1 : 1;
  const width = Math.min(HALF_WIDTH, support.width / 2);
  const minX = Math.max(HALF_WIDTH, support.x + width);
  const maxX = Math.min(level.width - HALF_WIDTH, support.x + support.width - width);

  for (const targetX of [upper.x + side * (PLAYER_WIDTH + 4), upper.x - side * (PLAYER_WIDTH + 4), upper.x]) {
    const target = { x: clamp(targetX, minX, maxX), y: support.y };
    if (!bodyIsClear(level, target)) continue;

    // Follow a clear vertical path to the ledge, then move across its top.
    const raised = { x: lower.x, y: target.y };
    const blocked = level.platforms.some((platform) => platform.kind === 'solid'
      && (sweepSolid(lower, 0, target.y - lower.y, platform)
        || sweepSolid(raised, target.x - lower.x, 0, platform)));
    if (!blocked) return target;
  }
  return null;
}

export function helpLabel(state: GameState, level: Level, seat: Seat): string {
  if (state.solo) return 'Boost';
  const player = state.players[seat];
  const partner = state.players[partnerOf(seat)];
  if (withinPullReach(player, partner)) {
    return pullTarget(level, player, partner) ? 'Pull up' : 'Pull blocked';
  }
  return player.braced ? 'Release' : 'Brace';
}

function applyHelp(state: GameState, level: Level, seat: Seat, events: GameEvent[]) {
  const player = state.players[seat];
  const partnerSeat = partnerOf(seat);
  const partner = state.players[partnerSeat];
  if (!player.grounded) return;

  if (withinPullReach(player, partner)) {
    const target = pullTarget(level, player, partner);
    if (!target) return;

    const support = supportAt(level, target.x, target.y);
    Object.assign(partner, target, {
      vx: 0, vy: 0, grounded: Boolean(support), groundId: support?.id ?? null, braced: false,
    });
    player.braced = false;
    events.push({ type: 'pull', seat, material: support?.material });
    return;
  }

  player.braced = !player.braced;
}

function canBoost(player: Player, partner: Player): boolean {
  return player.grounded && partner.grounded && partner.braced
    && player.groundId === partner.groundId && Math.abs(player.x - partner.x) <= BOOST_REACH;
}

function inZone(player: Player, zone: Zone): boolean {
  const centerY = player.y - PLAYER_HEIGHT / 2;
  return player.x >= zone.x && player.x <= zone.x + zone.width
    && centerY >= zone.y && centerY <= zone.y + zone.height;
}

function respawnPlayer(state: GameState, level: Level, seat: Seat, events: GameEvent[]) {
  state.players[seat] = newPlayer(level, seat, state.checkpointActive, state.solo);
  if (state.solo) state.boostAvailable = true;
  events.push({ type: 'respawn', seat });
}

function advance(state: GameState, level: Level, inputs: [Input, Input], dt: number, events: GameEvent[]) {
  const seats = state.solo ? SOLO_SEATS : SEATS;
  for (const seat of seats) {
    const player = state.players[seat];
    const input = inputs[seat];
    if (input.checkpoint) {
      respawnPlayer(state, level, seat, events);
      continue;
    }
    if (input.help && !state.solo) applyHelp(state, level, seat, events);
    if (input.left !== input.right || input.jump) player.braced = false;
  }

  const boosted = seats.map((seat) => !state.solo && !inputs[seat].checkpoint && inputs[seat].jump
    && canBoost(state.players[seat], state.players[partnerOf(seat)]));

  for (const seat of seats) {
    const player = state.players[seat];
    const input = inputs[seat];
    if (input.checkpoint) continue;
    const direction = Number(input.right) - Number(input.left);
    player.vx = player.braced ? 0 : direction * SPEED;
    if (direction !== 0) player.facing = direction > 0 ? 1 : -1;

    const soloBoost = state.solo && input.help && state.boostAvailable;
    const boost = soloBoost || boosted[seat];
    if (soloBoost || (input.jump && player.grounded)) {
      const material = level.platforms.find((platform) => platform.id === player.groundId)?.material;
      player.vy = boost ? -BOOST_SPEED : -JUMP_SPEED;
      player.grounded = false;
      player.groundId = null;

      if (boost) {
        if (soloBoost) state.boostAvailable = false;
        else state.players[partnerOf(seat)].braced = false;
        events.push({ type: 'boost', seat, material });
      }
    }

    const wasGrounded = player.grounded;
    const support = movePlayer(player, level, dt);
    if (support && !wasGrounded) {
      if (state.solo) state.boostAvailable = true;
      events.push({ type: 'land', seat, material: support.material });
    }

    if (player.y > level.height + 64) {
      respawnPlayer(state, level, seat, events);
      continue;
    }

    if (level.checkpoint && player.grounded && inZone(player, level.checkpoint)) {
      state.checkpointReached[seat] = true;
    }
  }

  if (seats.every((seat) => state.checkpointReached[seat])) state.checkpointActive = true;

  state.goalCount = seats.filter((seat) => {
    const player = state.players[seat];
    return player.grounded && inZone(player, level.exit);
  }).length;
  state.goalTime = state.goalCount === seats.length ? state.goalTime + dt : 0;
  if (state.goalTime + EPSILON >= 0.3) {
    state.cleared = true;
    events.push({ type: 'clear' });
  }
}

export function stepGame(state: GameState, level: Level, inputs: [Input, Input], dt = STEP): GameEvent[] {
  if (state.cleared || !Number.isFinite(dt) || dt <= 0) return [];

  const events: GameEvent[] = [];
  let remaining = Math.min(dt, 0.1);
  let currentInputs = inputs;
  state.tick += 1;

  while (remaining > EPSILON && !state.cleared) {
    const elapsed = Math.min(STEP, remaining);
    advance(state, level, currentInputs, elapsed, events);
    remaining -= elapsed;
    currentInputs = [
      { ...EMPTY_INPUT, left: inputs[0].left, right: inputs[0].right },
      { ...EMPTY_INPUT, left: inputs[1].left, right: inputs[1].right },
    ];
  }

  return events;
}
