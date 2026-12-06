import type { Level, Material, Platform } from './game';
import { parseVisionObjects, type VisionObject } from './object-data';
import { makePlatform } from './photo';

export type VisionLedge = {
  x: number;
  y: number;
  width: number;
  material: Material;
  confidence: number;
};

export type VisionScene = {
  ledges: VisionLedge[];
  objects: VisionObject[];
};

const MATERIALS = new Set<Material>(['wood', 'paper', 'ceramic']);
const MAX_LEDGES = 8;

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Validate a model response before it can become editable game geometry. */
export function parseVisionLedges(value: unknown): VisionLedge[] {
  const source = value && typeof value === 'object' && Array.isArray((value as { ledges?: unknown }).ledges)
    ? (value as { ledges: unknown[] }).ledges
    : [];
  const ledges: VisionLedge[] = [];
  for (const item of source.slice(0, MAX_LEDGES)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const x = number(row.x);
    const y = number(row.y);
    const width = number(row.width);
    const confidence = number(row.confidence);
    const material = row.material;
    if (x === null || y === null || width === null || confidence === null) continue;
    if (!MATERIALS.has(material as Material) || confidence < 0.35) continue;
    if (x < 0 || x > 1 || y < 0 || y > 1 || width < 0.05 || width > 1) continue;
    ledges.push({
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
      width: Math.max(0.05, Math.min(1 - x, width)),
      material: material as Material,
      confidence: Math.max(0, Math.min(1, confidence)),
    });
  }
  return ledges;
}

function overlapsX(a: { x: number; width: number }, b: { x: number; width: number }): boolean {
  return a.x < b.x + b.width + 5 && b.x < a.x + a.width + 5;
}

/**
 * Map normalized model coordinates onto the exact playable image. The model is
 * deliberately allowed to be rough; a nearby local contrast line is the snap
 * target when one exists.
 */
export function normalizeVisionLedges(raw: unknown, level: Pick<Level, 'width' | 'height' | 'platforms'>): Platform[] {
  const floorY = level.platforms
    .filter((platform) => platform.kind === 'solid')
    .reduce((lowest, platform) => Math.max(lowest, platform.y), level.height * 0.88);
  const localLines = level.platforms.filter((platform) => platform.kind === 'oneway');
  const selected: Platform[] = [];

  for (const ledge of parseVisionLedges(raw)) {
    const x = Math.round(ledge.x * level.width);
    const width = Math.max(60, Math.round(ledge.width * level.width));
    let y = Math.round(ledge.y * level.height);
    if (y >= floorY - 10 || x >= level.width - 40) continue;

    const snap = localLines
      .filter((line) => overlapsX({ x, width }, line) && Math.abs(line.y - y) <= 22)
      .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    if (snap) y = snap.y;

    const candidate = makePlatform(x, y, Math.min(width, level.width - x), 8, 'oneway', ledge.material);
    if (selected.some((platform) => Math.abs(platform.y - candidate.y) < 12 && overlapsX(platform, candidate))) continue;
    selected.push(candidate);
    if (selected.length >= MAX_LEDGES) break;
  }
  return selected;
}

export async function detectPhotoLedges(image: string, signal: AbortSignal): Promise<VisionLedge[]> {
  const scene = await detectPhotoScene(image, signal);
  return scene.ledges;
}

export async function detectPhotoScene(image: string, signal: AbortSignal): Promise<VisionScene> {
  const response = await fetch('/api/detect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
    signal,
  });
  if (!response.ok) {
    const message = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(message?.error || 'Photo detection is unavailable.');
  }
  const payload = await response.json() as unknown;
  return {
    ledges: parseVisionLedges(payload),
    objects: parseVisionObjects(payload),
  };
}
