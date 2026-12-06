import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { loadCatalogImage } from './lib/catalog';
import type { ClientToServerEvents, ServerToClientEvents } from './lib/protocol';
import { createRooms } from './lib/rooms';

const dev = process.env.NODE_ENV !== 'production' && !process.argv.includes('--production');
if (dev && process.argv.includes('--online')) {
  process.env.NEXT_PUBLIC_FRAME_LEAP_MODE = 'online';
}
if (!process.env.NODE_ENV) {
  Object.assign(process.env, { NODE_ENV: dev ? 'development' : 'production' });
}
const hostname = process.env.HOSTNAME_BIND || '0.0.0.0';
const port = Number(process.env.PORT || 3000);

async function main(): Promise<void> {
  const { default: next } = await import('next');
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = createServer(async (request, response) => {
    try {
      const path = request.url?.split('?')[0];
      const course = path?.match(/^\/api\/community\/([a-f0-9-]{36})\/image$/);
      const revision = path?.match(/^\/api\/room-photo\/([a-f0-9-]{36})$/);
      if ((course || revision) && (request.method === 'GET' || request.method === 'HEAD')) {
        const image = course
          ? await loadCatalogImage(course[1])
          : revision && findPhoto(revision[1]);
        if (!image) {
          response.writeHead(404, { 'Cache-Control': 'no-store' }).end();
          return;
        }
        const etag = course ? `"${course[1]}"` : undefined;
        const headers = {
          'Cache-Control': etag ? 'public, no-cache' : 'private, max-age=3600, immutable',
          'X-Content-Type-Options': 'nosniff',
          ...(etag && { ETag: etag }),
        };
        if (etag && request.headers['if-none-match'] === etag) {
          response.writeHead(304, headers).end();
          return;
        }
        response.writeHead(200, {
          ...headers,
          'Content-Type': `image/${image.type}`,
          'Content-Length': image.bytes.byteLength,
        });
        response.end(request.method === 'HEAD' ? undefined : image.bytes);
        return;
      }
      await handle(request, response);
    } catch (error) {
      console.error('HTTP request failed', error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    maxHttpBufferSize: 1_000_000,
    serveClient: false,
  });
  const findPhoto = createRooms(io);
  server.on('error', (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  server.listen(port, hostname, () => {
    console.log(`Frame Leap listening on http://localhost:${port}`);
  });
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
