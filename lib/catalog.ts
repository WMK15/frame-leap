import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Level } from './game';
import { mergeObjectSupports, parseStoredObjects } from './object-data';
import type { CourseCard } from './protocol';

const DIRECTORY = process.env.FRAME_LEAP_DATA_DIR || join(process.cwd(), '.frame-leap-data');
const COURSE_ID = /^[a-f0-9-]{36}$/;
const PHOTO_DATA = /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+={0,2})$/i;
const MAX_PHOTO_BYTES = 700_000;
const MAX_PHOTO_SIDE = 3072;
const MAX_PHOTO_PIXELS = 4_194_304;
const JPEG_FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9,
  0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export type Photo = { type: 'jpeg' | 'png' | 'webp'; bytes: Buffer };

type StoredCourse = {
  summary: CourseCard;
  level: Level;
  imageType: Photo['type'];
};

function isMissing(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT';
}

function photoDimensions({ type, bytes }: Photo): [number, number] | null {
  if (type === 'png') {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (bytes.length < 33 || !bytes.subarray(0, 8).equals(signature)
      || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (type === 'jpeg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let offset = 2;
    while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
      const marker = bytes[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const length = bytes.readUInt16BE(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length) break;
      if (JPEG_FRAME_MARKERS.has(marker) && length >= 8) {
        return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
      }
      offset += length + 2;
    }
    return null;
  }
  if (bytes.length < 25 || bytes.toString('ascii', 0, 4) !== 'RIFF'
    || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && bytes.length >= 30 && !(bytes[20] & 0b10)) {
    return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  }
  if (chunk === 'VP8 ' && bytes.length >= 30 && bytes.readUIntBE(23, 3) === 0x9d012a) {
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
  if (chunk === 'VP8L' && bytes[20] === 0x2f) {
    const sizes = bytes.readUInt32LE(21);
    return [(sizes & 0x3fff) + 1, ((sizes >>> 14) & 0x3fff) + 1];
  }
  return null;
}

export function decodePhoto(image: string): Photo | null {
  if (image.length > 950_000) return null;
  const match = PHOTO_DATA.exec(image);
  if (!match) return null;

  const type = match[1].toLowerCase() as Photo['type'];
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_PHOTO_BYTES || bytes.length < 12) return null;
  const photo = { type, bytes };
  const dimensions = photoDimensions(photo);
  if (!dimensions) return null;
  const [width, height] = dimensions;
  if (width < 1 || height < 1 || width > MAX_PHOTO_SIDE || height > MAX_PHOTO_SIDE
    || width * height > MAX_PHOTO_PIXELS) return null;
  return photo;
}

async function readCourse(id: string): Promise<StoredCourse | null> {
  if (!COURSE_ID.test(id)) return null;
  try {
    const course: StoredCourse = JSON.parse(
      await readFile(join(DIRECTORY, `${id}.json`), 'utf8'),
    );
    return course.summary.id === id ? course : null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function listCatalog(): Promise<CourseCard[]> {
  let files: string[];
  try {
    files = await readdir(DIRECTORY);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }

  const ids = files.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
  const courses = await Promise.allSettled(ids.map(readCourse));
  return courses.flatMap((result) => result.status === 'fulfilled' && result.value
    ? [result.value.summary]
    : []).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export async function loadCatalogCourse(id: string): Promise<{ level: Level; photo: Photo } | null> {
  const course = await readCourse(id);
  if (!course) return null;
  try {
    const bytes = await readFile(join(DIRECTORY, `${id}.image`));
    const objects = parseStoredObjects(course.level.objects, course.level.width, course.level.height);
    const level: Level = {
      ...course.level,
      platforms: mergeObjectSupports(course.level.platforms, objects),
      objects: objects.length ? objects : undefined,
    };
    return { level, photo: { type: course.imageType, bytes } };
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function loadCatalogImage(id: string): Promise<Photo | null> {
  const course = await loadCatalogCourse(id);
  return course?.photo ?? null;
}

export async function unpublishCatalogLevel(id: string): Promise<void> {
  if (!COURSE_ID.test(id)) throw new Error('Invalid course ID.');
  try {
    await rename(join(DIRECTORY, `${id}.json`), join(DIRECTORY, `${id}.unlisted`));
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

export async function publishCatalogLevel(
  level: Level,
  author: string,
  photo: Photo,
): Promise<CourseCard> {
  const id = randomUUID();
  const summary: CourseCard = {
    id,
    title: level.title,
    author,
    publishedAt: new Date().toISOString(),
    image: `/api/community/${id}/image`,
  };
  const course: StoredCourse = {
    summary,
    level: { ...level, image: summary.image },
    imageType: photo.type,
  };

  await mkdir(DIRECTORY, { recursive: true });
  const imagePath = join(DIRECTORY, `${id}.image`);
  const manifestPath = join(DIRECTORY, `${id}.json`);
  const pendingPath = join(DIRECTORY, `${id}.pending`);

  try {
    await writeFile(imagePath, photo.bytes, { flag: 'wx' });
    await writeFile(pendingPath, JSON.stringify(course), { flag: 'wx' });
    await rename(pendingPath, manifestPath);
  } catch (error) {
    await Promise.allSettled([rm(pendingPath, { force: true }), rm(imagePath, { force: true })]);
    throw error;
  }
  return summary;
}
