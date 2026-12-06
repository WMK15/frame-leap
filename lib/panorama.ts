import { loadImage } from './photo';

export type GrayFrame = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type PanoramaShot = {
  dataUrl: string;
  width: number;
  height: number;
  gray: GrayFrame;
  sharpness: number;
};

export type PanoramaOverlap = {
  overlap: number;
  offsetY: number;
  score: number;
  weak: boolean;
};

export type PanoramaPhoto = {
  dataUrl: string;
  width: number;
  height: number;
  shots: number;
  overlap: number;
  score: number;
  weak: boolean;
};

const MIN_OVERLAP = 0.2;
const MAX_OVERLAP = 0.7;
const MAX_VERTICAL = 0.08;
const WEAK_SCORE = 32;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Align two small grayscale copies. The returned overlap is in samples, not
 * source pixels; the caller scales it back to the captured frame size.
 */
export function findPanoramaOverlap(a: GrayFrame, b: GrayFrame): PanoramaOverlap {
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  if (width < 24 || height < 12) return { overlap: 0, offsetY: 0, score: 255, weak: true };

  const minOverlap = Math.max(6, Math.floor(width * MIN_OVERLAP));
  const maxOverlap = Math.max(minOverlap, Math.floor(width * MAX_OVERLAP));
  const maxShift = Math.max(1, Math.round(height * MAX_VERTICAL));
  let best: PanoramaOverlap = { overlap: minOverlap, offsetY: 0, score: Infinity, weak: true };

  for (let overlap = minOverlap; overlap <= maxOverlap; overlap += 2) {
    const aStart = width - overlap;
    for (let offsetY = -maxShift; offsetY <= maxShift; offsetY += 2) {
      const top = Math.max(2, 2 - offsetY);
      const bottom = Math.min(height - 2, height - 2 - offsetY);
      if (bottom - top < 8) continue;
      let sumA = 0;
      let sumB = 0;
      let sumAA = 0;
      let sumBB = 0;
      let sumAB = 0;
      let count = 0;
      for (let y = top; y < bottom; y += 2) {
        const aRow = (y + offsetY) * width + aStart;
        const bRow = y * width;
        for (let x = 0; x < overlap; x += 2) {
          const av = a.data[aRow + x];
          const bv = b.data[bRow + x];
          sumA += av;
          sumB += bv;
          sumAA += av * av;
          sumBB += bv * bv;
          sumAB += av * bv;
          count += 1;
        }
      }
      if (count < 60) continue;
      const denominator = Math.sqrt((count * sumAA - sumA * sumA) * (count * sumBB - sumB * sumB));
      const correlation = denominator > 1e-6 ? (count * sumAB - sumA * sumB) / denominator : 0;
      const score = clamp((1 - correlation) * 127.5, 0, 255);
      if (score < best.score) best = { overlap, offsetY, score, weak: false };
    }
  }

  const atSearchEdge = best.overlap <= minOverlap || best.overlap >= maxOverlap;
  return { ...best, weak: best.weak || atSearchEdge || best.score > WEAK_SCORE };
}

function grayscale(canvas: HTMLCanvasElement): GrayFrame {
  const sample = document.createElement('canvas');
  sample.width = 240;
  sample.height = Math.max(24, Math.round(240 * canvas.height / canvas.width));
  const context = sample.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser could not prepare the panorama.');
  context.drawImage(canvas, 0, 0, sample.width, sample.height);
  const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
  const data = new Uint8ClampedArray(sample.width * sample.height);
  for (let index = 0; index < data.length; index++) {
    const cell = index * 4;
    data[index] = Math.round(pixels[cell] * 0.299 + pixels[cell + 1] * 0.587 + pixels[cell + 2] * 0.114);
  }
  return { width: sample.width, height: sample.height, data };
}

function sharpnessOf(gray: GrayFrame): number {
  let score = 0;
  for (let y = 1; y < gray.height - 1; y += 2) {
    for (let x = 1; x < gray.width - 1; x += 2) {
      const cell = y * gray.width + x;
      score += Math.abs(gray.data[cell] - gray.data[cell - 1]) + Math.abs(gray.data[cell] - gray.data[cell - gray.width]);
    }
  }
  return score;
}

/** Capture one landscape crop from the live video at a bounded output size. */
export function shotFromVideo(video: HTMLVideoElement): PanoramaShot {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) throw new Error('The camera preview is not ready yet.');
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  const targetAspect = 16 / 9;
  let cropX = 0;
  let cropY = 0;
  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;
  if (sourceWidth / sourceHeight > targetAspect) {
    cropWidth = Math.round(sourceHeight * targetAspect);
    cropX = Math.round((sourceWidth - cropWidth) / 2);
  } else {
    cropHeight = Math.round(sourceWidth / targetAspect);
    cropY = Math.round((sourceHeight - cropHeight) / 2);
  }
  const scale = Math.min(960 / cropWidth, 540 / cropHeight, 1);
  const width = Math.max(1, Math.round(cropWidth * scale));
  const height = Math.max(1, Math.round(cropHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not capture the camera frame.');
  context.drawImage(video, cropX, cropY, cropWidth, cropHeight, 0, 0, width, height);
  const gray = grayscale(canvas);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    width,
    height,
    gray,
    sharpness: sharpnessOf(gray),
  };
}

/** Capture a few bounded frames and keep the sharpest one. */
export async function captureSharpest(video: HTMLVideoElement, frames = 3): Promise<PanoramaShot> {
  let best: PanoramaShot | null = null;
  for (let index = 0; index < frames; index++) {
    if (index) await new Promise((resolve) => window.setTimeout(resolve, 70));
    const shot = shotFromVideo(video);
    if (!best || shot.sharpness > best.sharpness) best = shot;
  }
  if (!best) throw new Error('The camera did not produce a frame.');
  return best;
}

async function canvasFromDataUrl(dataUrl: string): Promise<HTMLCanvasElement> {
  const image = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare the panorama.');
  context.drawImage(image, 0, 0);
  return canvas;
}

/**
 * Stitch adjacent shots in order. Each pair is aligned on downscaled grayscale
 * copies; the seam is blended and the final image is capped to the game's
 * existing 2500 x 540 world limits.
 */
export async function stitchShots(shots: PanoramaShot[]): Promise<PanoramaPhoto> {
  if (shots.length < 2) throw new Error('Take at least two overlapping shots.');
  const canvases = await Promise.all(shots.map((shot) => canvasFromDataUrl(shot.dataUrl)));
  let output = canvases[0];
  let weak = false;
  let scoreTotal = 0;
  let overlapTotal = 0;

  for (let index = 1; index < shots.length; index++) {
    const next = canvases[index];
    const alignment = findPanoramaOverlap(shots[index - 1].gray, shots[index].gray);
    weak ||= alignment.weak;
    scoreTotal += alignment.score;
    const overlap = Math.max(24, Math.min(output.width - 24, Math.round(alignment.overlap / shots[index - 1].gray.width * next.width)));
    overlapTotal += overlap / Math.min(output.width, next.width);
    const offsetY = Math.round(alignment.offsetY / shots[index - 1].gray.height * next.height);
    const x = Math.max(0, output.width - overlap);
    const bY = -offsetY;
    const top = Math.min(0, bY);
    const bottom = Math.max(output.height, bY + next.height);
    const combined = document.createElement('canvas');
    combined.width = x + next.width;
    combined.height = bottom - top;
    const context = combined.getContext('2d');
    if (!context) throw new Error('This browser could not stitch the panorama.');
    context.drawImage(output, 0, -top);
    context.drawImage(next, x, bY - top);
    // Fade the previous shot over the seam so a small exposure shift does not
    // leave a hard vertical line in the playable image.
    const old = output;
    const slices = 12;
    for (let slice = 0; slice < slices; slice++) {
      const sourceX = old.width - overlap + (overlap * slice) / slices;
      const sourceWidth = overlap / slices;
      context.globalAlpha = 1 - slice / (slices - 1);
      context.drawImage(old, sourceX, 0, sourceWidth, old.height, x + (overlap * slice) / slices, -top, sourceWidth, old.height);
    }
    context.globalAlpha = 1;
    output = combined;
  }

  const scale = Math.min(2500 / output.width, 540 / output.height, 1);
  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = Math.max(1, Math.round(output.width * scale));
  finalCanvas.height = Math.max(1, Math.round(output.height * scale));
  const finalContext = finalCanvas.getContext('2d');
  if (!finalContext) throw new Error('This browser could not finish the panorama.');
  finalContext.fillStyle = '#fff1d4';
  finalContext.fillRect(0, 0, finalCanvas.width, finalCanvas.height);
  finalContext.drawImage(output, 0, 0, finalCanvas.width, finalCanvas.height);
  const dataUrl = finalCanvas.toDataURL('image/jpeg', 0.86);
  return {
    dataUrl,
    width: finalCanvas.width,
    height: finalCanvas.height,
    shots: shots.length,
    overlap: overlapTotal / (shots.length - 1),
    score: scoreTotal / (shots.length - 1),
    weak,
  };
}
