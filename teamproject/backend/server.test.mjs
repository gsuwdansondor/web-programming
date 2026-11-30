import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openRooms } from './rooms.mjs';
import { createArcadeServer } from './server.mjs';

const day = 24 * 60 * 60 * 1000;

test('two clients play a server-verified duel and SQLite survives restart', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'memory-match-test-'));
  let clock = day;
  const filename = join(folder, 'arcade.sqlite');
  const config = { now: () => clock, random: () => .999999 };
  let rooms;
  let server;
  t.after(async () => {
    if (server?.listening) {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }
    rooms?.close();
    for (const file of readdirSync(folder)) unlinkSync(join(folder, file));
    rmdirSync(folder);
  });
  rooms = openRooms(filename, config);
  server = createArcadeServer(rooms, { allowedOrigins: ['https://example.edu'] });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;

  async function request(path, { body, token, origin } = {}) {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(origin ? { Origin: origin } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(), headers: response.headers };
  }

  const health = await request('/api/health', { origin: 'https://example.edu' });
  assert.deepEqual(health.body, { status: 'ok', database: 'sqlite' });
  assert.equal(health.headers.get('Access-Control-Allow-Origin'), 'https://example.edu');
  assert.equal((await request('/api/health', { origin: 'https://other.example' })).status, 403);
  const page = await fetch(base + '/teamproject/rooms.html');
  assert.match(await page.text(), /<h1>Online rooms<\/h1>/);
  assert.equal((await request('/teamproject/backend/rooms.mjs')).status, 404);

  assert.equal((await request('/api/rooms', { body: { difficulty: '__proto__', name: 'Host' } })).status, 400);
  const created = await request('/api/rooms', { body: { name: 'Player A', difficulty: 'easy' } });
  assert.equal(created.status, 201);
  const { room, token } = created.body;
  assert.equal(room.status, 'waiting');
  assert.ok(room.cards.every(card => card.symbol === null));
  const route = '/api/rooms/' + room.code;
  assert.equal((await request(route)).status, 401);
  assert.equal((await request(route + '/flip', { token, body: { index: 0, version: room.version } })).status, 409);

  const joined = await request(route + '/join', { body: { name: 'Player B' } });
  assert.equal(joined.status, 200);
  const guest = joined.body.token;
  assert.notEqual(guest, token);
  assert.equal(joined.body.room.status, 'playing');
  assert.equal((await request(route + '/join', { body: { name: 'Player C' } })).status, 409);

  let board = (await request(route, { token })).body;
  assert.equal(board.viewer, 0);
  const move = (who, index, version = board.version) =>
    request(route + '/flip', { token: who, body: { index, version } });
  assert.equal((await move(guest, 0)).status, 409);
  assert.equal((await move(token, 100)).status, 409);

  const first = await move(token, 0);
  assert.equal(first.status, 200);
  assert.equal(first.body.cards[0].symbol, '☀');
  assert.equal(first.body.cards[1].symbol, null);
  assert.equal((await move(token, 2)).status, 409, 'reject stale board version');
  board = first.body;
  board = (await move(token, 2)).body;
  assert.equal(board.phase, 'mismatch');
  assert.equal((await request(route, { token: guest })).body.cards[2].symbol, '☾');

  clock += 1501;
  board = (await request(route, { token: guest })).body;
  assert.equal(board.turn, 1);
  assert.ok(board.cards.every(card => card.symbol === null));
  for (let index = 0; index < 12; index++) {
    const result = await move(guest, index);
    assert.equal(result.status, 200);
    board = result.body;
  }
  assert.equal(board.status, 'finished');
  assert.deepEqual(board.players.map(player => player.pairs), [0, 6]);
  assert.equal((await move(guest, 0)).status, 409);
  const history = (await request('/api/results')).body.results;
  assert.deepEqual(history, [{
    difficulty: 'easy', playerOne: 'Player A', playerTwo: 'Player B',
    pairsOne: 0, pairsTwo: 6, moves: 7, finishedAt: clock,
  }]);

  rooms.close();
  rooms = openRooms(filename, config);
  assert.deepEqual(rooms.listResults().map(row => ({ ...row })), history);
  assert.equal(rooms.getRoom(room.code, token).status, 'finished');
  clock += 2 * 60 * 60 * 1000;
  assert.throws(() => rooms.getRoom(room.code, token), { status: 404 });
});
