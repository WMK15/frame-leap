import { PLAYER_HEIGHT, PLAYER_WIDTH, type Level, type Material, type Platform } from './game';

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('This photo could not be opened. Try a JPEG, PNG, or another photo.'));
    image.src = source;
  });
}

function surfaceId() {
  return Math.random().toString(36).slice(2, 12);
}

export function makePlatform(x: number, y: number, width: number, height: number, kind: Platform['kind'], material: Material): Platform {
  return { id: surfaceId(), x, y, width, height, kind, material };
}

/** Find horizontal contrast boundaries on a small in-memory copy of the approved photo. */
function suggestPlatforms(image: HTMLCanvasElement): Platform[] {
  const scan = document.createElement('canvas');
  scan.width = 240;
  scan.height = Math.min(165, Math.max(48, Math.round(240 * image.height / image.width)));
  const ctx = scan.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const { width, height } = scan;
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let pixel = 0; pixel < gray.length; pixel++) {
    const cell = pixel * 4;
    gray[pixel] = data[cell] * 0.299 + data[cell + 1] * 0.587 + data[cell + 2] * 0.114;
  }

  const lines: { x: number; y: number; width: number; score: number }[] = [];
  for (let y = Math.round(height * 0.16); y < height - 5; y++) {
    let start = -1;
    let last = -1;
    let strength = 0;
    for (let x = 2; x < width - 1; x++) {
      const contrast = Math.abs(gray[(y - 2) * width + x] - gray[(y + 2) * width + x]);
      if (contrast >= 29) {
        if (start < 0) start = x;
        last = x;
        strength += contrast;
      } else if (start >= 0 && (x - last > 3 || x === width - 2)) {
        const span = last - start + 1;
        if (span >= 23) lines.push({ x: start, y, width: span, score: strength });
        start = -1;
        strength = 0;
      }
    }
    if (start >= 0 && last - start >= 23) lines.push({ x: start, y, width: last - start + 1, score: strength });
  }

  const selected: typeof lines = [];
  for (const line of lines.sort((a, b) => b.score - a.score)) {
    if (selected.some((other) => Math.abs(other.y - line.y) < 8
      && line.x < other.x + other.width + 5 && other.x < line.x + line.width + 5)) continue;
    selected.push(line);
    if (selected.length === 5) break;
  }
  return selected.map((line) => makePlatform(
    Math.round(line.x / width * image.width), Math.round(line.y / height * image.height),
    Math.round(line.width / width * image.width), 8, 'oneway', 'wood',
  ));
}

export function placeOnSurface(level: Pick<Level, 'platforms' | 'width' | 'height'>, x: number, y: number, tolerance = 45, span = 66) {
  const half = span / 2;
  let best: { x: number; y: number; distance: number } | null = null;
  for (const platform of level.platforms) {
    const min = Math.max(half, platform.x + half);
    const max = Math.min(level.width - half, platform.x + platform.width - half);
    if (max < min || platform.y < PLAYER_HEIGHT + 2) continue;
    const center = Math.round(Math.max(min, Math.min(max, x)));
    const distance = Math.hypot(center - x, platform.y - y);
    if (distance > tolerance || (best && best.distance <= distance)) continue;
    const blocked = level.platforms.some((box) => box.kind === 'solid'
      && box.x < center + half && box.x + box.width > center - half
      && box.y < platform.y && box.y + box.height > platform.y - PLAYER_HEIGHT - 1);
    if (!blocked) best = { x: center, y: platform.y, distance };
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function doorway(x: number, y: number): Level['exit'] {
  const width = PLAYER_WIDTH * 3;
  const height = Math.min(y, PLAYER_HEIGHT + 15);
  return { x: x - width / 2, y: y - height, width, height };
}

function buildPhotoLevel(image: HTMLImageElement, title: string): Level {
  const scale = Math.min(540 / image.naturalHeight, 2500 / image.naturalWidth, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  if (canvas.width < 240 || canvas.height < 200) throw new Error('Choose a wider photo with room for a route.');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not prepare the photo.');
  ctx.fillStyle = '#fff1d4';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { width, height } = canvas;
  const floorY = Math.round(height * 0.88);
  const floor = makePlatform(0, floorY, width, height - floorY, 'solid', 'wood');
  const suggestions = suggestPlatforms(canvas).filter((platform) => platform.y < floorY - 8);
  const raw = canvas.toDataURL('image/jpeg', 0.82);
  const largest = [...suggestions].sort((a, b) => (b.x + b.width) - (a.x + a.width));
  const platforms = [floor, ...suggestions];
  const interesting = largest.find((platform) => platform.width >= 78);
  const finish = interesting
    ? placeOnSurface({ platforms, width, height }, interesting.x + interesting.width / 2, interesting.y, 45, 78)
    : null;
  return {
    id: surfaceId(), title,
    image: raw.length < 830_000 ? raw : canvas.toDataURL('image/jpeg', 0.65), width, height, platforms,
    start: { x: Math.round(width * 0.15), y: floorY }, checkpoint: null,
    exit: finish ? doorway(finish.x, finish.y) : doorway(Math.round(width * 0.8), floorY),
  };
}

export async function levelFromPhoto(file: File): Promise<Level> {
  if (file.size > 30 * 1024 * 1024) throw new Error('Choose a photo under 30 MB.');
  const url = URL.createObjectURL(file);
  try {
    return buildPhotoLevel(await loadImage(url), 'My photo level');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Turn the accepted stitched panorama into the exact playable level image. */
export async function levelFromPanorama(dataUrl: string): Promise<Level> {
  return buildPhotoLevel(await loadImage(dataUrl), 'My panorama level');
}

/**
 * Build the one small image the vision endpoint receives. It is the exact
 * playable crop, re-encoded through a canvas so camera metadata cannot travel
 * with it, and capped at 960 x 540 for a bounded request.
 */
export async function visionPhoto(level: Level): Promise<string> {
  const image = await loadImage(level.image);
  const scale = Math.min(960 / image.naturalWidth, 540 / image.naturalHeight, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the photo for detection.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function roomPhoto(level: Level): Promise<Level> {
  if (level.image.startsWith('data:image/')) return level;
  const image = await loadImage(level.image);
  const canvas = document.createElement('canvas');
  canvas.width = level.width;
  canvas.height = level.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the room photo.');
  context.drawImage(image, 0, 0, level.width, level.height);
  return { ...level, image: canvas.toDataURL('image/jpeg', 0.82) };
}

export function validateLevel(level: Level): string | null {
  if (!level.title.trim()) return 'Give the level a title.';
  if (!level.platforms.length) return 'Add a landing before testing.';
  const start = placeOnSurface(level, level.start.x, level.start.y, 2);
  const exit = placeOnSurface(level, level.exit.x + level.exit.width / 2, level.exit.y + level.exit.height, 2, level.exit.width);
  if (!start) return 'Place Start on a ledge with room for both players.';
  if (!exit) return 'Place the Door on a ledge with room for both players.';
  if (Math.hypot(start.x - exit.x, start.y - exit.y) < 75) return 'Move the Start and Door farther apart.';
  return null;
}
