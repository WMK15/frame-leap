import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { parseVisionLedges, type VisionLedge } from '../../../lib/vision';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MODEL = 'gpt-5-mini';
const MAX_BODY_CHARS = 700_000;
const MAX_IMAGE_BYTES = 480_000;
const WINDOW_MS = 60_000;
const PER_CLIENT = 4;
const GLOBAL = 24;
const MAX_ACTIVE = 3;
const TIMEOUT_MS = 20_000;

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
    },
    required: ['ledges'],
    additionalProperties: false,
  };
}

async function requestLedges(dataUrl: string, signal: AbortSignal): Promise<VisionLedge[]> {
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
          content: 'You detect safe horizontal landing surfaces for a photo-based platform game. Return only the requested JSON.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'This is the exact playable photo crop. Identify 2 to 6 prominent, wide horizontal ledges or countertop edges a small character could stand on. Use normalized coordinates from 0 to 1: x is the left edge, y is the top edge, width is the horizontal span. Prefer obvious flat surfaces. Material is wood, paper, or ceramic. Confidence is 0 to 1. Do not invent surfaces that are not visible.',
            },
            { type: 'image_url', image_url: { url: dataUrl, detail: 'low' } },
          ],
        },
      ],
      reasoning: { effort: 'low' },
      max_completion_tokens: 1100,
      response_format: { type: 'json_schema', json_schema: { name: 'photo_ledges', strict: true, schema: schema() } },
    }),
  });

  const body = await response.text();
  if (!response.ok) throw new Error(`Vision request failed (${response.status}).`);
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw new Error('Vision returned an unreadable response.'); }
  const payload = data as { error?: { message?: string }; choices?: { message?: { content?: string } }[] };
  if (payload.error) throw new Error('Vision service returned an error.');
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('Vision returned no ledges.');
  let parsed: unknown;
  try { parsed = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, '')); }
  catch { throw new Error('Vision returned invalid JSON.'); }
  return parseVisionLedges(parsed);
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
    const ledges = await requestLedges(image.dataUrl, controller.signal);
    return NextResponse.json({ ledges, model: MODEL }, { headers: { 'Cache-Control': 'no-store' } });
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
