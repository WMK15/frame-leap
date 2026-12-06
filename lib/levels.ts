import type { Level } from './game';

export const SAMPLE_LEVELS: Level[] = [
  {
    id: 'cafe-counter',
    title: 'Café Counter',
    image: '/cafe.jpg',
    width: 960,
    height: 540,
    platforms: [
      { id: 'table', x: 0, y: 400, width: 960, height: 140, kind: 'solid', material: 'wood' },
      { id: 'books', x: 100, y: 326, width: 309, height: 12, kind: 'oneway', material: 'paper' },
      { id: 'mug', x: 530, y: 235, width: 155, height: 12, kind: 'oneway', material: 'ceramic' },
      { id: 'box', x: 809, y: 321, width: 151, height: 12, kind: 'oneway', material: 'wood' },
    ],
    start: { x: 180, y: 400 },
    checkpoint: { x: 225, y: 278, width: 120, height: 48 },
    exit: { x: 575, y: 186, width: 87, height: 49 },
  },
  {
    id: 'long-table',
    title: 'The Long Table',
    image: '/cafe.jpg',
    width: 1200,
    height: 614,
    platforms: [
      { id: 'table-left', x: 0, y: 455, width: 520, height: 159, kind: 'solid', material: 'wood' },
      { id: 'books', x: 125, y: 371, width: 398, height: 12, kind: 'oneway', material: 'paper' },
      { id: 'mug', x: 652, y: 267, width: 204, height: 12, kind: 'oneway', material: 'ceramic' },
      { id: 'box', x: 998, y: 365, width: 202, height: 32, kind: 'solid', material: 'wood' },
    ],
    start: { x: 240, y: 371 },
    checkpoint: { x: 691, y: 218, width: 111, height: 49 },
    exit: { x: 1059, y: 316, width: 95, height: 49 },
  },
  {
    id: 'last-order',
    title: 'Last Order',
    image: '/cafe.jpg',
    width: 1280,
    height: 675,
    platforms: [
      { id: 'table-left', x: 0, y: 500, width: 470, height: 175, kind: 'solid', material: 'wood' },
      { id: 'books', x: 133, y: 407, width: 422, height: 14, kind: 'oneway', material: 'paper' },
      { id: 'mug', x: 690, y: 294, width: 223, height: 12, kind: 'oneway', material: 'ceramic' },
      { id: 'box', x: 1060, y: 401, width: 220, height: 36, kind: 'solid', material: 'wood' },
    ],
    start: { x: 180, y: 500 },
    checkpoint: { x: 724, y: 245, width: 108, height: 49 },
    exit: { x: 1120, y: 352, width: 86, height: 49 },
  },
];

/**
 * High Shelf, the fourth level, adapted from the original Counterweight
 * playtest for this engine. The counter is 110 px below the high ledge: a
 * normal jump (85 px) cannot reach it, but the solo boost (156 px) can. Land
 * on the ledge, walk into the door zone, and hold it for the finish.
 */
export const HIGH_SHELF_LEVEL: Level = {
  id: 'high-shelf',
  title: 'High Shelf',
  image: '/counterweight-cafe.webp',
  width: 960,
  height: 540,
  platforms: [
    { id: 'counter', x: 0, y: 460, width: 960, height: 80, kind: 'solid', material: 'wood' },
    { id: 'high-ledge', x: 600, y: 350, width: 300, height: 18, kind: 'oneway', material: 'wood' },
  ],
  start: { x: 150, y: 460 },
  checkpoint: { x: 620, y: 301, width: 120, height: 49 },
  exit: { x: 760, y: 301, width: 100, height: 49 },
};

export const PLAY_LEVELS: Level[] = [...SAMPLE_LEVELS, HIGH_SHELF_LEVEL];
