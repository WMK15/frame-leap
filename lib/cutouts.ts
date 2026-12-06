import type { Level, PhotoObject, Zone } from './game';
import { objectBounds } from './object-data';

export type PhotoCutout = {
  object: PhotoObject;
  canvas: HTMLCanvasElement;
  bounds: Zone;
  alphaCoverage: number;
};

const MAX_CUTOUTS = 12;
const MAX_CUTOUT_EDGE = 720;
const MAX_CUTOUT_PIXELS = 520_000;
const TOTAL_CUTOUT_PIXELS = 2_400_000;

/**
 * Cut once when the playable image loads. The source image is drawn into a
 * level-sized cache, then each object contour clips a tight transparent crop.
 * The total output is bounded so a wide panorama cannot create a large atlas.
 */
export function buildPhotoCutouts(level: Level, image: HTMLImageElement): { cutouts: PhotoCutout[]; alphaCoverage: number } {
  const objects = level.objects?.filter((object) => object.depth !== 'background') ?? [];
  if (!objects.length || !image.naturalWidth) return { cutouts: [], alphaCoverage: 0 };
  const source = document.createElement('canvas');
  source.width = Math.max(1, level.width);
  source.height = Math.max(1, level.height);
  const sourceContext = source.getContext('2d');
  if (!sourceContext) return { cutouts: [], alphaCoverage: 0 };
  sourceContext.drawImage(image, 0, 0, source.width, source.height);

  const cutouts: PhotoCutout[] = [];
  let budget = TOTAL_CUTOUT_PIXELS;
  let opaque = 0;
  let sampled = 0;
  for (const object of objects) {
    if (cutouts.length >= MAX_CUTOUTS || budget <= 0) break;
    const bounds = objectBounds(object);
    if (!bounds || !object.contours.length) continue;
    const scale = Math.min(1, MAX_CUTOUT_EDGE / Math.max(bounds.width, bounds.height));
    const width = Math.max(1, Math.ceil(bounds.width * scale));
    const height = Math.max(1, Math.ceil(bounds.height * scale));
    if (width * height > MAX_CUTOUT_PIXELS || width * height > budget) continue;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) continue;
    context.setTransform(scale, 0, 0, scale, -bounds.x * scale, -bounds.y * scale);
    context.beginPath();
    for (const contour of object.contours) {
      if (contour.length < 3) continue;
      context.moveTo(contour[0].x, contour[0].y);
      for (let index = 1; index < contour.length; index++) context.lineTo(contour[index].x, contour[index].y);
      context.closePath();
    }
    context.save();
    context.clip();
    context.drawImage(source, 0, 0);
    context.restore();

    const pixels = context.getImageData(0, 0, width, height).data;
    for (let index = 3; index < pixels.length; index += 16) {
      sampled += 1;
      if (pixels[index] > 24) opaque += 1;
    }
    budget -= width * height;
    cutouts.push({ object, canvas, bounds, alphaCoverage: sampled ? opaque / sampled : 0 });
  }
  return { cutouts, alphaCoverage: sampled ? opaque / sampled : 0 };
}
