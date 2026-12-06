import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, EMPTY_INPUT, stepGame, type Input, type Level, type Player } from '../lib/game';
import { HIGH_SHELF_LEVEL, PLAY_LEVELS, SAMPLE_LEVELS } from '../lib/levels';
import { foregroundCovers, mergeObjectSupports, normalizeVisionObjects, objectSupportPlatforms, parseStoredObjects, parseVisionObjects } from '../lib/object-data';
import { findPanoramaOverlap, type GrayFrame } from '../lib/panorama';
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

test('High Shelf: a normal jump cannot reach the 110 px ledge, but the solo boost can', () => {
  const normal = createGame(HIGH_SHELF_LEVEL, { solo: true });
  normal.players[0].x = 520;
  let normalApex = normal.players[0].y;
  stepGame(normal, HIGH_SHELF_LEVEL, [{ ...EMPTY_INPUT, jump: true }, EMPTY_INPUT]);
  for (let tick = 0; tick < 120; tick++) {
    normalApex = Math.min(normalApex, normal.players[0].y);
    stepGame(normal, HIGH_SHELF_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  assert.ok(normalApex > HIGH_SHELF_LEVEL.platforms[1].y, 'the 85 px jump stays below the high ledge');
  assert.notEqual(normal.players[0].groundId, 'high-ledge');

  const state = createGame(HIGH_SHELF_LEVEL, { solo: true });
  const player = state.players[0];
  for (let tick = 0; tick < 180 && player.x < 520; tick++) {
    stepGame(state, HIGH_SHELF_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  assert.ok(player.x >= 520);
  const boost = stepGame(state, HIGH_SHELF_LEVEL, [{ ...EMPTY_INPUT, help: true }, EMPTY_INPUT]);
  assert.ok(boost.some(({ type }) => type === 'boost'));
  for (let tick = 0; tick < 180 && player.groundId !== 'high-ledge'; tick++) {
    stepGame(state, HIGH_SHELF_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  assert.equal(player.groundId, 'high-ledge');
  assert.equal(state.checkpointActive, true);
  assert.ok(player.x > 600, 'the landing is on the high ledge');

  const doorCenter = HIGH_SHELF_LEVEL.exit.x + HIGH_SHELF_LEVEL.exit.width / 2;
  for (let tick = 0; tick < 120 && player.x < doorCenter; tick++) {
    stepGame(state, HIGH_SHELF_LEVEL, [{ ...EMPTY_INPUT, right: true }, EMPTY_INPUT]);
  }
  for (let tick = 0; tick < 30 && !state.cleared; tick++) {
    stepGame(state, HIGH_SHELF_LEVEL, [EMPTY_INPUT, EMPTY_INPUT]);
  }
  assert.equal(state.cleared, true);
});

test('the solo playlist contains the three starter levels and High Shelf', () => {
  assert.deepEqual(PLAY_LEVELS.map(({ id }) => id), ['cafe-counter', 'long-table', 'last-order', 'high-shelf']);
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

test('photo objects are bounded, validated, normalized, and only appropriate supports become platforms', () => {
  const level = {
    width: 960,
    height: 540,
    platforms: [
      { id: 'floor', x: 0, y: 480, width: 960, height: 60, kind: 'solid' as const, material: 'wood' as const },
      { id: 'edge', x: 100, y: 300, width: 300, height: 8, kind: 'oneway' as const, material: 'wood' as const },
    ],
  };
  const contour = [0.1, 0.2, 0.3, 0.2, 0.3, 0.5, 0.1, 0.5];
  const raw = {
    objects: [
      { label: 'plant', depth: 'foreground', material: 'ceramic', confidence: 0.9, contours: [contour], support: { usable: true, x: 0.1, y: 0.56, width: 0.2 } },
      { label: 'wall', depth: 'background', material: 'paper', confidence: 0.8, contours: [contour], support: { usable: true, x: 0.1, y: 0.2, width: 0.2 } },
      { label: 'box', depth: 'midground', material: 'wood', confidence: 0.9, contours: [contour], support: { usable: true, x: 0.3, y: 0.56, width: 0.2 } },
      ...Array.from({ length: 20 }, (_, index) => ({
        label: `object ${index}`, depth: 'midground', material: 'wood', confidence: 0.7,
        contours: [[0.02 + index * 0.04, 0.2, 0.04 + index * 0.04, 0.2, 0.04 + index * 0.04, 0.3, 0.02 + index * 0.04, 0.3]],
        support: { usable: true, x: 0.02 + index * 0.04, y: 0.3, width: 0.03 },
      })),
    ],
  };
  const parsed = parseVisionObjects(raw);
  assert.equal(parsed.length, 16, 'the object input is capped');
  assert.equal(parsed[0].support?.width, 0.2);
  assert.equal(parsed[1].support, null, 'background objects never get a playable support');
  assert.ok(parsed[2].support, 'a valid midground support is retained');
  assert.equal(parseVisionObjects({ objects: [{ label: 'degenerate', depth: 'midground', material: 'wood', confidence: 0.9, contours: [[0.1, 0.1, 0.1, 0.1, 0.1, 0.1]], support: { usable: false, x: 0, y: 0, width: 0 } }] }).length, 0, 'degenerate contours are rejected');
  const routeShaped = parseVisionObjects({ objects: [{
    label: 'shoe', depth: 'foreground', material: 'paper', confidence: 0.9,
    contours: [[{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.2 }, { x: 0.3, y: 0.5 }, { x: 0.1, y: 0.5 }]],
    support: { x: 0.1, y: 0.56, width: 0.2 },
  }] });
  assert.equal(routeShaped.length, 1, 'already-validated point contours are accepted');
  assert.equal(routeShaped[0].support?.width, 0.2, 'the detection route normalized support survives the client parse');
  const normalized = normalizeVisionObjects(raw, level);
  assert.equal(normalized[0].support?.x, 96);
  assert.equal(normalized[0].support?.y, 300, 'the support snaps to the nearby visible edge');
  const supports = objectSupportPlatforms(normalized);
  assert.ok(supports.length >= 1 && supports.length <= 8);
  assert.equal(supports[0].id, 'object-support-object-1');
  assert.equal(mergeObjectSupports(level.platforms, normalized).filter((platform) => platform.id === supports[0].id).length, 0, 'an existing edge suppresses a duplicate object support');
  assert.equal(mergeObjectSupports(level.platforms.filter((platform) => platform.id === 'floor'), normalized).filter((platform) => platform.id === supports[0].id).length, 1);
  assert.equal(foregroundCovers(normalized, 150, 200), true, 'a point inside a foreground contour is covered');
  assert.equal(foregroundCovers(normalized, 800, 100), false, 'open space is not covered');
  assert.equal(foregroundCovers([{ ...normalized[0], depth: 'background' }], 150, 350), false, 'background scenery never hides the player');
  assert.equal(parseStoredObjects(null, 960, 540).length, 0, 'older levels without object data remain valid');
  assert.equal(parseStoredObjects([{ label: 'bad', contours: [[0, 0, 1, 0, 1, 1]], support: { x: -20, y: 0, width: 4, height: 8 } }], 960, 540).length, 0);
});


test('a player falls onto a validated photo-object support and stays grounded', () => {
  const object = {
    id: 'object-1', label: 'bench', depth: 'midground' as const, material: 'wood' as const, confidence: 0.9,
    contours: [[{ x: 300, y: 300 }, { x: 500, y: 300 }, { x: 500, y: 360 }, { x: 300, y: 360 }]],
    support: { x: 320, y: 300, width: 180, height: 8 },
  };
  const platforms = mergeObjectSupports([
    { id: 'floor', x: 0, y: 400, width: 960, height: 140, kind: 'solid' as const, material: 'wood' as const },
  ], [object]);
  const level: Level = {
    id: 'support-physics', title: 'Support physics', image: '/cafe.jpg', width: 960, height: 540,
    platforms, objects: [object], start: { x: 400, y: 200 }, checkpoint: null,
    exit: { x: 700, y: 350, width: 120, height: 50 },
  };
  const state = createGame(level, { solo: true });
  for (let frame = 0; frame < 240 && !state.players[0].grounded; frame++) {
    stepGame(state, level, [EMPTY_INPUT, EMPTY_INPUT], 16);
  }
  assert.equal(state.players[0].grounded, true, 'the falling player lands on the object support');
  assert.equal(state.players[0].groundId, 'object-support-object-1');
  assert.equal(state.players[0].y, 300, 'the player stands on the visible support top');
});

function syntheticFrame(width: number, height: number): GrayFrame {
  const data = new Uint8ClampedArray(width * height);
  let seed = 0x51f15e;
  for (let index = 0; index < data.length; index++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[index] = seed >>> 24;
  }
  return { width, height, data };
}

function cropFrame(source: GrayFrame, width: number, offsetX: number): GrayFrame {
  const data = new Uint8ClampedArray(width * source.height);
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < width; x++) data[y * width + x] = source.data[y * source.width + x + offsetX];
  }
  return { width, height: source.height, data };
}

test('panorama overlap accepts genuinely overlapping frames and rejects poor or duplicate frames', () => {
  const source = syntheticFrame(1000, 180);
  const first = cropFrame(source, 300, 0);
  const overlapping = cropFrame(source, 300, 220);
  const good = findPanoramaOverlap(first, overlapping);
  assert.equal(good.weak, false);
  assert.ok(Math.abs(good.overlap - 80) <= 2, `expected an 80-sample overlap, got ${good.overlap}`);
  assert.equal(good.offsetY, 0);

  const poor = findPanoramaOverlap(first, cropFrame(source, 300, 290));
  assert.equal(poor.weak, true, 'a 10-sample overlap is outside the accepted range');

  const duplicate = findPanoramaOverlap(first, first);
  assert.equal(duplicate.weak, true, 'duplicate frames are not silently laid out');
});
