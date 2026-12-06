import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { parseVisionObjects, type VisionObject } from '../../../lib/object-data';
import { parseVisionLedges, type VisionLedge } from '../../../lib/vision';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 55;

const MODEL = 'gpt-5-mini';
const MAX_BODY_CHARS = 700_000;
const MAX_IMAGE_BYTES = 480_000;
const WINDOW_MS = 60_000;
const PER_CLIENT = 4;
const GLOBAL = 24;
const MAX_ACTIVE = 3;
const TIMEOUT_MS = 45_000;

const attempts = new Map<string, number[]>();
let globalAttempts: number[] = [];
let active = 0;

function prune(now: number): void {
  for (const [key, times] of attempts) {
    const kept = times.filter((time) => now - time < WINDOW_MS);
    if (kept.length) attempts.set(key, kept);
    else attempts.delete(key);
  }
  globalAttempts = globalAttempts.filter((time) => now - time < WINDOW_MS);
}

function allow(client: string): boolean {
  const now = Date.now();
  prune(now);
  const recent = attempts.get(client) ?? [];
  if (active >= MAX_ACTIVE || recent.length >= PER_CLIENT || globalAttempts.length >= GLOBAL) return false;
  recent.push(now);
  attempts.set(client, recent);
  globalAttempts.push(now);
  return true;
}

function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const raw = forwarded || request.headers.get('x-real-ip') || 'unknown';
  return createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function decodeImage(value: unknown): { dataUrl: string; mime: string } | null {
  if (typeof value !== 'string') return null;
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) return null;
  const bytes = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return null;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if ((match[1] === 'image/jpeg' && !jpeg) || (match[1] === 'image/png' && !png)) return null;
  return { dataUrl: `data:${match[1]};base64,${bytes.toString('base64')}`, mime: match[1] };
}

function schema() {
  return {
    type: 'object',
    properties: {
      ledges: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
            width: { type: 'number' },
            material: { type: 'string', enum: ['wood', 'paper', 'ceramic'] },
            confidence: { type: 'number' },
          },
          required: ['x', 'y', 'width', 'material', 'confidence'],
          additionalProperties: false,
        },
      },
      objects: {
        type: 'array',
        maxItems: 16,
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            depth: { type: 'string', enum: ['foreground', 'midground', 'background'] },
            material: { type: 'string', enum: ['wood', 'paper', 'ceramic'] },
            confidence: { type: 'number' },
            contours: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              items: {
                type: 'array',
                minItems: 12,
                maxItems: 32,
                items: { type: 'number' },
              },
            },
            support: {
              type: 'object',
              properties: {
                usable: { type: 'boolean' },
                x: { type: 'number' },
                y: { type: 'number' },
                width: { type: 'number' },
              },
              required: ['usable', 'x', 'y', 'width'],
              additionalProperties: false,
            },
          },
          required: ['label', 'depth', 'material', 'confidence', 'contours', 'support'],
          additionalProperties: false,
        },
      },
    },
    required: ['ledges', 'objects'],
    additionalProperties: false,
  };
}

async function requestScene(dataUrl: string, signal: AbortSignal): Promise<{ ledges: VisionLedge[]; objects: VisionObject[] }> {
  const base = (process.env.MANUS_API_URL || process.env.BUILT_IN_FORGE_API_URL || '').replace(/\/$/, '');
  const key = process.env.MANUS_API_KEY || process.env.BUILT_IN_FORGE_API_KEY;
  if (!base || !key) throw new Error('Vision service is not configured.');

  const response = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: 'You analyze an exact playable photo crop for a photo-based 2.5D platform game. Return only the requested JSON. Be literal about what is visibly present; never invent objects, silhouettes or surfaces.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: [
                'This is the exact playable photo crop. Identify a broad inventory of distinct, confidently recognizable physical objects, including repeated instances as separate entries. Use general object labels, not a fixed vocabulary or café-specific assumptions. Return 8 to 16 objects when that many are visible, and fewer only when the photo genuinely has fewer.',
                'When the photo shows a cafe, look closely for distinct mugs, cups, saucers, teapots, glasses, bottles, plates, pastry trays, menus, napkin holders, counters, stools, chairs, shelves, and other visible objects. Include multiple instances individually when their outlines are distinguishable.',
                'When Christmas decorations are visible, include distinct wrapped presents, ornaments, garlands, wreaths, stockings, miniature trees, and lights. Treat hanging, fragile, round, or irregular decorations as scenery or foreground layers. Give a present a foothold only when its visible top is broad and flat. These examples are context cues for visible objects, never a category list or a reason to invent an object.',
                'For every object, return a compact outline from its actual visible silhouette: 1 to 3 contours, each a flat array [x1,y1,x2,y2,...] of 6 to 16 normalized points from 0 to 1. Follow the visible boundary, including curves, handles, legs, foliage and occlusion edges. A four-corner bounding box is not an acceptable contour; use at least six points even for a boxy object. Do not return outlines around empty space, degenerate outlines, or points outside the image. Separate disconnected visible parts into separate contours.',
                'depth is foreground when the object visually sits in front of a character, midground when it sits beside the playable plane, and background for scenery. Do not turn every object into a barrier. Set support.usable=true only when the object has a wide, flat, visibly usable top edge a small character could stand on; otherwise set usable=false and x=0,y=0,width=0. Background/scenery objects never need support.',
                'Material is wood, paper, or ceramic and selects an existing landing sound. Confidence is 0 to 1.',
                'Also identify 2 to 6 prominent, wide horizontal ledges a small character could stand on. Use normalized coordinates: x is the left edge, y is the top edge, width is the horizontal span. Material and confidence have the same meaning. Do not invent surfaces that are not visible.',
              ].join(' '),
            },
            { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
          ],
        },
      ],
      reasoning: { effort: 'low' },
      max_completion_tokens: 4600,
      response_format: { type: 'json_schema', json_schema: { name: 'photo_scene', strict: true, schema: schema() } },
    }),
  });

  const body = await response.text();
  if (!response.ok) throw new Error(`Vision request failed (${response.status}).`);
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw new Error('Vision returned an unreadable response.'); }
  const payload = data as { error?: { message?: string }; choices?: { message?: { content?: string } }[] };
  if (payload.error) throw new Error('Vision service returned an error.');
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('Vision returned no scene.');
  let parsed: unknown;
  try { parsed = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, '')); }
  catch { throw new Error('Vision returned invalid JSON.'); }
  return {
    ledges: parseVisionLedges(parsed),
    objects: parseVisionObjects(parsed),
  };
}

export async function POST(request: Request) {
  if (!allow(clientKey(request))) return fail(429, 'Too many photo detections. Wait a moment and try again.');

  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().includes('application/json')) return fail(415, 'Send a JSON photo request.');
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY_CHARS) return fail(413, 'That photo is too large.');

  let text: string;
  try { text = await request.text(); } catch { return fail(400, 'Could not read the photo request.'); }
  if (text.length > MAX_BODY_CHARS) return fail(413, 'That photo is too large.');
  let body: { image?: unknown };
  try { body = JSON.parse(text) as { image?: unknown }; } catch { return fail(400, 'Could not read the photo request.'); }
  const image = decodeImage(body.image);
  if (!image) return fail(415, 'Use a JPEG or PNG photo under 480 KB.');

  active += 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const scene = await requestScene(image.dataUrl, controller.signal);
    return NextResponse.json({ ...scene, model: MODEL }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (controller.signal.aborted) return fail(504, 'Photo detection timed out. Local ledges are still available.');
    const message = error instanceof Error ? error.message : 'Photo detection failed.';
    console.error('Vision detection failed:', message.replace(/\([^)]*\)/g, '(request)'));
    return fail(502, 'Photo detection is unavailable. Local ledges are still available.');
  } finally {
    clearTimeout(timer);
    active -= 1;
  }
}
