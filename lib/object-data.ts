import {
  PLAYER_HEIGHT,
  type Level,
  type Material,
  type PhotoDepth,
  type PhotoObject,
  type PhotoPoint,
  type Platform,
  type Zone,
} from './game';

export const MAX_PHOTO_OBJECTS = 16;
export const MAX_OBJECT_CONTOURS = 3;
export const MAX_CONTOUR_NUMBERS = 32;
export const MIN_OBJECT_CONFIDENCE = 0.35;
export const MIN_SUPPORT_CONFIDENCE = 0.5;
export const MIN_SUPPORT_WIDTH = 48;
export const MAX_OBJECT_SUPPORTS = 8;

export type RawVisionSupport = { usable?: unknown; x?: unknown; y?: unknown; width?: unknown };
export type RawVisionObject = {
  label?: unknown;
  depth?: unknown;
  material?: unknown;
  confidence?: unknown;
  contours?: unknown;
  support?: unknown;
};

export type VisionObject = {
  label: string;
  contours: PhotoPoint[][];
  depth: PhotoDepth;
  material: Material;
  support: { x: number; y: number; width: number } | null;
  confidence: number;
};

const DEPTHS = new Set<PhotoDepth>(['foreground', 'midground', 'background']);
const MATERIALS = new Set<Material>(['wood', 'paper', 'ceramic']);

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function area(points: PhotoPoint[]): number {
  let total = 0;
  for (let index = 0; index < points.length; index++) {
    const next = points[(index + 1) % points.length];
    total += points[index].x * next.y - next.x * points[index].y;
  }
  return Math.abs(total) / 2;
}

function parseContour(value: unknown): PhotoPoint[] | null {
  // The detection route has already validated some responses into point arrays;
  // accept those as well as the flat number arrays returned by the model.
  if (Array.isArray(value) && value.length >= 3 && value.every((point) => point && typeof point === 'object')) {
    const points: PhotoPoint[] = [];
    for (const point of value.slice(0, 16)) {
      const x = number((point as { x?: unknown }).x);
      const y = number((point as { y?: unknown }).y);
      if (x === null || y === null || x < 0 || x > 1 || y < 0 || y > 1) return null;
      points.push({ x, y });
    }
    return area(points) >= 0.0006 ? points : null;
  }
  if (!Array.isArray(value) || value.length < 6 || value.length > MAX_CONTOUR_NUMBERS || value.length % 2) return null;
  const points: PhotoPoint[] = [];
  for (let index = 0; index < value.length; index += 2) {
    const x = number(value[index]);
    const y = number(value[index + 1]);
    if (x === null || y === null || x < 0 || x > 1 || y < 0 || y > 1) return null;
    points.push({ x, y });
  }
  if (area(points) < 0.0006) return null;
  return points;
}

function parseContours(value: unknown): PhotoPoint[][] {
  if (!Array.isArray(value)) return [];
  const contours: PhotoPoint[][] = [];
  for (const item of value.slice(0, MAX_OBJECT_CONTOURS)) {
    const contour = parseContour(item);
    if (contour) contours.push(contour);
  }
  return contours;
}

function parseSupport(value: unknown, level?: Pick<Level, 'width' | 'height'>): { x: number; y: number; width: number } | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as RawVisionSupport;
  const alreadyNormalized = row.usable === undefined;
  if (row.usable !== true && !alreadyNormalized) return null;
  const x = number(row.x);
  const y = number(row.y);
  const width = number(row.width);
  if (x === null || y === null || width === null) return null;
  if (x < 0 || x > 1 || y < 0.02 || y > 0.99 || width < 0.04 || width > 1) return null;
  if (x + width > 1.001) return null;
  if (!level) return { x, y, width };
  const worldWidth = Math.max(MIN_SUPPORT_WIDTH, Math.round(width * level.width));
  const worldX = clamp(Math.round(x * level.width), 0, level.width - worldWidth);
  const worldY = clamp(Math.round(y * level.height), PLAYER_HEIGHT + 2, level.height - 1);
  return { x: worldX / level.width, y: worldY / level.height, width: Math.min(worldWidth / level.width, 1) };
}

/** Validate the model response. Coordinates are normalized; support is only returned when usable. */
export function parseVisionObjects(value: unknown): VisionObject[] {
  const source = value && typeof value === 'object' && Array.isArray((value as { objects?: unknown }).objects)
    ? (value as { objects: unknown[] }).objects
    : [];
  const objects: VisionObject[] = [];
  for (const item of source.slice(0, MAX_PHOTO_OBJECTS)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as RawVisionObject;
    const label = typeof row.label === 'string' ? row.label.trim().replace(/\s+/g, ' ').slice(0, 48) : '';
    const depth = row.depth;
    const material = row.material;
    const confidence = number(row.confidence);
    if (!label || !DEPTHS.has(depth as PhotoDepth) || !MATERIALS.has(material as Material)) continue;
    if (confidence === null || confidence < MIN_OBJECT_CONFIDENCE) continue;
    const contours = parseContours(row.contours);
    if (!contours.length) continue;
    const rawSupport = parseSupport(row.support);
    const support = rawSupport && depth !== 'background' && confidence >= MIN_SUPPORT_CONFIDENCE
      && rawSupport.width >= 0.05 && rawSupport.y >= 0.06
      ? rawSupport
      : null;
    objects.push({
      label,
      contours,
      depth: depth as PhotoDepth,
      material: material as Material,
      support,
      confidence: clamp(confidence, 0, 1),
    });
  }
  return objects;
}

function worldContours(object: VisionObject, level: Pick<Level, 'width' | 'height'>): PhotoPoint[][] {
  return object.contours.map((contour) => contour.map((point) => ({
    x: clamp(point.x, 0, 1) * level.width,
    y: clamp(point.y, 0, 1) * level.height,
  })));
}

function snapSupport(
  support: { x: number; y: number; width: number },
  level: Pick<Level, 'width' | 'height' | 'platforms'>,
): { x: number; y: number; width: number } {
  let y = support.y;
  const local = level.platforms
    .filter((platform) => platform.kind === 'oneway')
    .filter((platform) => Math.abs(platform.y - y) <= 20
      && platform.x < support.x + support.width && platform.x + platform.width > support.x)
    .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  if (local) y = local.y;
  const width = clamp(Math.round(support.width), MIN_SUPPORT_WIDTH, level.width);
  return {
    x: clamp(Math.round(support.x), 0, level.width - width),
    y: clamp(Math.round(y), PLAYER_HEIGHT + 2, level.height - 1),
    width,
  };
}

/** Map normalized model objects onto the exact playable level and snap supports to nearby edges. */
export function normalizeVisionObjects(value: unknown, level: Pick<Level, 'width' | 'height' | 'platforms'>): PhotoObject[] {
  const parsed = parseVisionObjects(value);
  return parsed.map((object, index) => {
    const support = object.support ? snapSupport({
      x: object.support.x * level.width,
      y: object.support.y * level.height,
      width: object.support.width * level.width,
    }, level) : null;
    return {
      id: `object-${index + 1}`,
      label: object.label,
      contours: worldContours(object, level),
      depth: object.depth,
      material: object.material,
      support: support ? { ...support, height: 8 } : null,
      confidence: object.confidence,
    };
  });
}

function sanitizeWorldContours(value: unknown, width: number, height: number): PhotoPoint[][] {
  if (!Array.isArray(value)) return [];
  const contours: PhotoPoint[][] = [];
  for (const item of value.slice(0, MAX_OBJECT_CONTOURS)) {
    if (!Array.isArray(item) || item.length < 3 || item.length > 24) continue;
    const points: PhotoPoint[] = [];
    for (const point of item) {
      if (!point || typeof point !== 'object') continue;
      const x = number((point as { x?: unknown }).x);
      const y = number((point as { y?: unknown }).y);
      if (x === null || y === null || x < 0 || x > width || y < 0 || y > height) {
        points.length = 0;
        break;
      }
      points.push({ x, y });
    }
    if (points.length >= 3 && area(points) > 12) contours.push(points);
  }
  return contours;
}

function sanitizeWorldSupport(value: unknown, width: number, height: number): Zone | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const x = number(row.x);
  const y = number(row.y);
  const w = number(row.width);
  const h = number(row.height);
  if (x === null || y === null || w === null || h === null) return null;
  if (x < 0 || y < 0 || w < MIN_SUPPORT_WIDTH || h < 4 || h > 24 || x + w > width + 0.01 || y + h > height + 0.01) return null;
  return { x, y, width: w, height: h };
}

/**
 * Validate optional objects already stored in a room or gallery level. Missing
 * or malformed optional data is dropped so older levels remain playable.
 */
export function parseStoredObjects(value: unknown, width: number, height: number): PhotoObject[] {
  if (!Array.isArray(value)) return [];
  const objects: PhotoObject[] = [];
  for (const item of value.slice(0, MAX_PHOTO_OBJECTS)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const label = typeof row.label === 'string' ? row.label.trim().replace(/\s+/g, ' ').slice(0, 48) : '';
    const depth = row.depth;
    const material = row.material;
    const confidence = number(row.confidence);
    if (!label || !DEPTHS.has(depth as PhotoDepth) || !MATERIALS.has(material as Material)) continue;
    if (confidence === null || confidence < MIN_OBJECT_CONFIDENCE) continue;
    const contours = sanitizeWorldContours(row.contours, width, height);
    if (!contours.length) continue;
    const support = sanitizeWorldSupport(row.support, width, height);
    const id = typeof row.id === 'string' && /^[a-z0-9-]{1,48}$/i.test(row.id) ? row.id : `object-${objects.length + 1}`;
    objects.push({
      id,
      label,
      contours,
      depth: depth as PhotoDepth,
      material: material as Material,
      support,
      confidence: clamp(confidence, 0, 1),
    });
  }
  return objects;
}

function overlapsX(a: Zone, b: Zone): number {
  const overlap = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  return overlap / Math.max(1, Math.min(a.width, b.width));
}

/** Only appropriate objects become one-way landings, and never every detected object. */
export function objectSupportPlatforms(objects: readonly PhotoObject[], existing: readonly Platform[] = []): Platform[] {
  const platforms: Platform[] = [];
  for (const object of objects) {
    if (platforms.length >= MAX_OBJECT_SUPPORTS) break;
    if (!object.support || object.depth === 'background' || object.support.width < MIN_SUPPORT_WIDTH) continue;
    const candidate: Platform = {
      id: `object-support-${object.id}`,
      ...object.support,
      kind: 'oneway',
      material: object.material,
    };
    if ([...existing, ...platforms].some((platform) => platform.id === candidate.id
      || (Math.abs(platform.y - candidate.y) < 9 && overlapsX(platform, candidate) > 0.55))) continue;
    platforms.push(candidate);
  }
  return platforms;
}

export function mergeObjectSupports(platforms: readonly Platform[], objects: readonly PhotoObject[]): Platform[] {
  return [...platforms, ...objectSupportPlatforms(objects, platforms)];
}

export function objectBounds(object: PhotoObject): Zone | null {
  if (!object.contours.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const contour of object.contours) {
    for (const point of contour) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function pointInContour(point: PhotoPoint, contour: readonly PhotoPoint[]): boolean {
  let inside = false;
  for (let index = 0, previous = contour.length - 1; index < contour.length; previous = index++) {
    const a = contour[index];
    const b = contour[previous];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** True when a foreground cutout would cover this playable point. */
export function foregroundCovers(objects: readonly PhotoObject[] | undefined, x: number, y: number): boolean {
  return Boolean(objects?.some((object) => object.depth === 'foreground'
    && object.contours.some((contour) => pointInContour({ x, y }, contour))));
}
