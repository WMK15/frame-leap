import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, EMPTY_INPUT, stepGame, type Input, type Level, type Player } from '../lib/game';
import { COUNTERWEIGHT_LEVEL, PLAY_LEVELS, SAMPLE_LEVELS } from '../lib/levels';
import { normalizeVisionLedges, parseVisionLedges } from '../lib/vision';

const stage: Level = {
  id: 'test-stage', title: 'Test stage', image: '/cafe.jpg', width: 960, height: 540,
  platforms: [{ id: 'floor', x: 0, y: 400, width: 960, height: 140, kind: 'solid', material: 'wood' }],
  start: { x: 120, y: 400 },
  checkpoint: { x: 280, y: 350, width: 110, height: 50 },
  exit: { x: 700, y: 350, width: 120, height: 50 },
};

test('touching a checkpoint banks each player, and return moves only the caller', () => {
  const state = createGame(stage);
  state.players[0].x = 300;
  stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.deepEqual(state.checkpointReached, [true, false]);
  assert.equal(state.checkpointActive, false);
  state.players[0].x = 510;
  state.players[1].x = 330;
  stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.equal(state.checkpointActive, true);
  state.players[1].x = 550;
  const events = stepGame(state, stage, [{ ...EMPTY_INPUT, checkpoint: true }, EMPTY_INPUT]);
  assert.equal(state.players[0].x, 321);
  assert.equal(state.players[1].x, 550);
  assert.deepEqual(events, [{ type: 'respawn', seat: 0 }]);
});

test('both grounded players have to stay at the door before a single clear', () => {
  const state = createGame(stage);
  state.players[0].x = 730;
  for (let i = 0; i < 60; i++) stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.equal(state.goalCount, 1);
  assert.equal(state.cleared, false);
  state.players[1].x = 760;
  for (let i = 0; i < 17; i++) stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.equal(state.cleared, false);
  assert.deepEqual(stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]), [{ type: 'clear' }]);
  assert.equal(state.cleared, true);
  assert.deepEqual(stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]), []);
});

test('solo banks and clears with just the visible player', () => {
  const state = createGame(stage, { solo: true });
  state.players[1].x = 750;
  state.players[0].x = 300;
  stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.equal(state.checkpointActive, true);
  assert.deepEqual(state.checkpointReached, [true, false]);
  assert.equal(state.goalCount, 0);

  state.players[0].x = 500;
  assert.deepEqual(stepGame(state, stage, [{ ...EMPTY_INPUT, checkpoint: true }, EMPTY_INPUT]), [{ type: 'respawn', seat: 0 }]);
  assert.equal(state.players[0].x, 335);

  state.players[0].x = 730;
  for (let i = 0; i < 17; i++) stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.equal(state.goalCount, 1);
  assert.equal(state.cleared, false);
  assert.deepEqual(stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]), [{ type: 'clear' }]);
});

test('solo boost works in the air and recharges only after landing', () => {
  const state = createGame(stage, { solo: true });
  const boost = { ...EMPTY_INPUT, help: true };
  stepGame(state, stage, [{ ...EMPTY_INPUT, jump: true }, EMPTY_INPUT]);
  assert.equal(state.players[0].grounded, false);
  assert.deepEqual(stepGame(state, stage, [boost, EMPTY_INPUT]).map(({ type }) => type), ['boost']);
  assert.equal(state.boostAvailable, false);
  assert.deepEqual(stepGame(state, stage, [boost, EMPTY_INPUT]), []);
  for (let i = 0; i < 80; i++) stepGame(state, stage, [EMPTY_INPUT, EMPTY_INPUT]);
  assert.equal(state.players[0].grounded, true);
  assert.equal(state.boostAvailable, true);
});

test('a solo fall returns to the active checkpoint and restores boost', () => {
  const ledge = { ...stage, platforms: [{ ...stage.platforms[0], width: 520 }] };
  const state = createGame(ledge, { solo: true });
  state.players[0].x = 335;
  stepGame(state, ledge, [EMPTY_INPUT, EMPTY_INPUT]);
  state.players[0].x = 500;
  stepGame(state, ledge, [{ ...EMPTY_INPUT, right: true, help: true }, EMPTY_INPUT]);
  assert.equal(state.boostAvailable, false);

  let fell = false;
  for (let i = 0; i < 120 && !fell; i++) {
    const events = stepGame(state, ledge, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
    fell = events.some(({ type }) => type === 'respawn');
  }
  assert.equal(fell, true);
  assert.equal(state.players[0].x, 335);
  assert.equal(state.boostAvailable, true);
});

for (const [index, level] of SAMPLE_LEVELS.entries()) {
  test(`one player can finish ${level.title} with movement, jump and boost`, () => {
    const state = createGame(level, { solo: true });
    const follow = (rightTo: number, arrive: (player: Player) => boolean, action?: 'help' | 'jump') => {
      for (let tick = 0; tick < 150 && !arrive(state.players[0]); tick++) {
        const input: Input = { ...EMPTY_INPUT, right: state.players[0].x < rightTo };
        if (action && tick === 0) input[action] = true;
        stepGame(state, level, [input, EMPTY_INPUT]);
      }
      assert.ok(arrive(state.players[0]));
    };
    const books = level.platforms.find(({ id }) => id === 'books')!;
    const mug = level.platforms.find(({ id }) => id === 'mug')!;
    const finish = level.exit.x + level.exit.width / 2;

    if (index !== 1) follow(books.x + books.width - 90, ({ groundId }) => groundId === 'books', 'help');
    follow(books.x + books.width - 14, ({ x }) => x >= books.x + books.width - 19);
    follow(mug.x + 76, ({ groundId }) => groundId === 'mug', 'help');
    if (index !== 0) {
      follow(mug.x + mug.width - 20, ({ x }) => x >= mug.x + mug.width - 26);
      follow(finish, ({ groundId }) => groundId === 'box', 'jump');
    }
    follow(finish, () => state.cleared);
  });
}

test('Counterweight: a normal jump cannot reach the 110 px ledge, but the solo boost can', () => {
  const normal = createGame(COUNTERWEIGHT_LEVEL, { solo: true });
  normal.players[0].x = 520;
  let normalApex = normal.players[0].y;
  stepGame(normal, COUNTERWEIGHT_LEVEL, [{ ...EMPTY_INPUT, jump: true }, EMPTY_INPUT]);
  for (let tick = 0; tick < 120; tick++) {
    normalApex = Math.min(normalApex, normal.players[0].y);
    stepGame(normal, COUNTERWEIGHT_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  assert.ok(normalApex > COUNTERWEIGHT_LEVEL.platforms[1].y, 'the 85 px jump stays below the high ledge');
  assert.notEqual(normal.players[0].groundId, 'high-ledge');

  const state = createGame(COUNTERWEIGHT_LEVEL, { solo: true });
  const player = state.players[0];
  for (let tick = 0; tick < 180 && player.x < 520; tick++) {
    stepGame(state, COUNTERWEIGHT_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  assert.ok(player.x >= 520);
  const boost = stepGame(state, COUNTERWEIGHT_LEVEL, [{ ...EMPTY_INPUT, help: true }, EMPTY_INPUT]);
  assert.ok(boost.some(({ type }) => type === 'boost'));
  for (let tick = 0; tick < 180 && player.groundId !== 'high-ledge'; tick++) {
    stepGame(state, COUNTERWEIGHT_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  assert.equal(player.groundId, 'high-ledge');
  assert.equal(state.checkpointActive, true);
  assert.ok(player.x > 600, 'the landing is on the high ledge');

  const doorCenter = COUNTERWEIGHT_LEVEL.exit.x + COUNTERWEIGHT_LEVEL.exit.width / 2;
  for (let tick = 0; tick < 120 && player.x < doorCenter; tick++) {
    stepGame(state, COUNTERWEIGHT_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  for (let tick = 0; tick < 30 && !state.cleared; tick++) {
    stepGame(state, COUNTERWEIGHT_LEVEL, [EMPTY_INPUT, EMPTY_INPUT]);
  }
  assert.equal(state.cleared, true);
});

test('the solo playlist contains the three starter courses and Counterweight', () => {
  assert.deepEqual(PLAY_LEVELS.map(({ id }) => id), ['cafe-counter', 'long-table', 'last-order', 'counterweight']);
});

test('vision ledges are capped, validated, and snapped to nearby photo edges', () => {
  const level = {
    width: 960,
    height: 540,
    platforms: [
      { id: 'floor', x: 0, y: 480, width: 960, height: 60, kind: 'solid' as const, material: 'wood' as const },
      { id: 'edge', x: 100, y: 300, width: 300, height: 8, kind: 'oneway' as const, material: 'wood' as const },
    ],
  };
  const raw = {
    ledges: [
      { x: 0.1, y: 0.57, width: 0.3, material: 'paper', confidence: 0.9 },
      { x: 0.6, y: 0.5, width: 0.2, material: 'stone', confidence: 0.9 },
      { x: 0.05, y: 0.2, width: 0.25, material: 'wood', confidence: 0.2 },
      ...Array.from({ length: 10 }, (_, index) => ({ x: 0.02 + index * 0.08, y: 0.3 + index * 0.03, width: 0.08, material: 'ceramic', confidence: 0.8 })),
    ],
  };
  assert.equal(parseVisionLedges(raw).length, 6, 'the input cap and invalid-row filters are applied');
  const normalized = normalizeVisionLedges(raw, level);
  assert.ok(normalized.length <= 8);
  assert.equal(normalized[0].y, 300, 'the rough line snaps to the nearby detected edge');
  assert.equal(normalized[0].material, 'paper');
  assert.ok(normalized.every((platform) => platform.y < 480));
});
