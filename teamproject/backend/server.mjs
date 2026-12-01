import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ApiError, openRooms } from './rooms.mjs';

const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
};
const assets = new Map([
  ['rooms.html', 'html'],
  ['rooms.css', 'css'],
  ['rooms.mjs', 'mjs'],
  ['arcade.css', 'css'],
]);
const assetSecurity = "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const bodyLimit = 2048;
const codePattern = '[A-HJ-NP-Z2-9]{6}';
const roomPath = new RegExp(`^/api/rooms/(${codePattern})(?:/(join|flip))?$`);

function send(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

async function json(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    request.resume();
    throw new ApiError(415, 'Send a JSON request.');
  }
  if (Number(request.headers['content-length']) > bodyLimit) {
    request.resume();
    throw new ApiError(413, 'Request body is too large.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes <= bodyLimit) chunks.push(chunk);
  }
  if (bytes > bodyLimit) throw new ApiError(413, 'Request body is too large.');
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError();
    return body;
  } catch {
    throw new ApiError(400, 'Send a valid JSON object.');
  }
}

const bearer = request => /^Bearer ([A-Za-z0-9_-]+)$/.exec(request.headers.authorization ?? '')?.[1];

function matchesOrigin(request, origin) {
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol)
      && url.origin === origin && url.host === request.headers.host;
  } catch {
    return false;
  }
}

export function createArcadeServer(rooms, { allowedOrigins = [] } = {}) {
  const origins = new Set(allowedOrigins);
  return createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    try {
      const { method, url } = request;
      const pathname = new URL(url, 'http://localhost').pathname;

      if (pathname.startsWith('/api/')) {
        const origin = request.headers.origin;
        if (origin && !origins.has(origin) && !matchesOrigin(request, origin)) {
          request.resume();
          throw new ApiError(403, 'This website is not allowed to access the arcade API.');
        }
        response.setHeader('Vary', 'Origin');
        if (origin && origins.has(origin)) {
          response.setHeader('Access-Control-Allow-Origin', origin);
          response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        }
        if (method === 'OPTIONS') {
          response.writeHead(204).end();
          return;
        }
        if (method === 'GET' && pathname === '/api/health') {
          send(response, 200, { status: rooms.healthy() ? 'ok' : 'unavailable', database: 'sqlite' });
          return;
        }
        if (method === 'GET' && pathname === '/api/results') {
          send(response, 200, { results: rooms.listResults() });
          return;
        }
        if (method === 'POST' && pathname === '/api/rooms') {
          send(response, 201, rooms.createRoom(await json(request)));
          return;
        }
        const match = roomPath.exec(pathname);
        if (match) {
          const [, code, action] = match;
          if (method === 'GET' && !action) {
            send(response, 200, rooms.getRoom(code, bearer(request)));
            return;
          }
          if (method === 'POST' && action === 'join') {
            const { name } = await json(request);
            send(response, 200, rooms.joinRoom(code, name));
            return;
          }
          if (method === 'POST' && action === 'flip') {
            send(response, 200, rooms.playCard(code, bearer(request), await json(request)));
            return;
          }
        }
      } else if (['GET', 'HEAD'].includes(method)) {
        if (pathname === '/' || pathname === '/teamproject/' || pathname === '/teamproject') {
          response.writeHead(302, { Location: '/teamproject/rooms.html' }).end();
          return;
        }
        const file = /^\/teamproject\/([^/]+)$/.exec(pathname)?.[1];
        if (assets.has(file)) {
          const content = await readFile(new URL(`../${file}`, import.meta.url));
          response.writeHead(200, {
            'Content-Type': mime[assets.get(file)],
            'Content-Security-Policy': assetSecurity,
            'Cache-Control': 'no-cache',
          });
          response.end(method === 'HEAD' ? undefined : content);
          return;
        }
      }
      request.resume();
      throw new ApiError(404, 'This route does not exist.');
    } catch (error) {
      const exposed = error instanceof ApiError;
      if (!exposed) console.error(error);
      send(response, exposed ? error.status : 500, {
        error: exposed ? error.message : 'The arcade server could not complete this request.',
      });
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 4174);
  const host = process.env.HOST || '127.0.0.1';
  const filename = process.env.DB_PATH
    ? resolve(process.env.DB_PATH)
    : fileURLToPath(new URL('./data/arcade.sqlite', import.meta.url));
  mkdirSync(dirname(filename), { recursive: true });
  const rooms = openRooms(filename);
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean);
  const server = createArcadeServer(rooms, { allowedOrigins });
  server.listen(port, host, () => console.log(`Memory Match Arcade listening on http://${host}:${port}/`));
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => server.close(() => rooms.close()));
  }
}
