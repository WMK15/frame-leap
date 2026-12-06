import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, EMPTY_INPUT, stepGame, type Level } from '../lib/game';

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
