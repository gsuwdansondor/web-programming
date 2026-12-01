import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { create, flip, levels, settle } from '../engine.mjs';

const roomAge = 2 * 60 * 60 * 1000;
const revealTime = 1500;
const roomLimit = 500;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function makeSeat(input) {
  const name = typeof input === 'string' ? input.trim().normalize('NFKC') : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,23}$/u.test(name)) {
    throw new ApiError(400, 'Use a nickname of 1–24 letters, digits, spaces, hyphens or underscores.');
  }
  const token = randomBytes(32).toString('base64url');
  return { token, seat: { name, digest: digest(token) } };
}

const digest = token => createHash('sha256').update(token).digest('hex');
const secureRandom = () => randomInt(0x1000000) / 0x1000000;
const newCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');

export function openRooms(filename, { now = Date.now, random = secureRandom } = {}) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL;');
  db.exec(schema);
  const read = db.prepare('SELECT state FROM rooms WHERE code = ? AND expires_at > ?');
  const prune = db.prepare('DELETE FROM rooms WHERE expires_at <= ?');
  const count = db.prepare('SELECT COUNT(*) AS total FROM rooms');
  const insert = db.prepare('INSERT OR IGNORE INTO rooms (code, expires_at, state) VALUES (?, ?, ?)');
  const write = db.prepare('UPDATE rooms SET expires_at = ?, state = ? WHERE code = ?');
  const record = db.prepare(`INSERT INTO matches
    (id, difficulty, player_one, player_two, pairs_one, pairs_two, moves, finished_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const recent = db.prepare(`SELECT difficulty, player_one AS playerOne, player_two AS playerTwo,
    pairs_one AS pairsOne, pairs_two AS pairsTwo, moves, finished_at AS finishedAt
    FROM matches ORDER BY finished_at DESC, id LIMIT 10`);
  const ping = db.prepare('SELECT 1 AS ok');

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = work();
      db.exec('COMMIT;');
      return result;
    } catch (error) {
      db.exec('ROLLBACK;');
      throw error;
    }
  }

  function requireRoom(code, currentTime) {
    const row = read.get(code, currentTime);
    if (!row) throw new ApiError(404, 'This room does not exist or has expired.');
    return JSON.parse(row.state);
  }

  function authorize(room, token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new ApiError(401, 'Join this room first.');
    }
    const key = digest(token);
    const viewer = room.seats.findIndex(seat => seat.digest === key);
    if (viewer < 0) throw new ApiError(401, 'This player session does not belong to the room.');
    return viewer;
  }

  function save(room) {
    write.run(room.expiresAt, JSON.stringify(room), room.code);
  }

  function revealExpired(room, currentTime) {
    if (!room.settleAt || currentTime < room.settleAt) return;
    settle(room.game);
    room.settleAt = null;
    room.version++;
    save(room);
  }

  function view(room, viewer) {
    const { game, seats, code, level, version } = room;
    const status = seats.length < 2 ? 'waiting' : game.phase === 'won' ? 'finished' : 'playing';
    return {
      code, level, version, status, viewer, turn: game.player, phase: game.phase,
      moves: game.moves, columns: game.config.columns,
      players: seats.map(({ name }, index) => ({ name, pairs: game.scores[index] })),
      cards: game.cards.map((card, index) => {
        const open = game.open.includes(index);
        return { symbol: card.matched || open ? card.symbol : null, matched: card.matched, open };
      }),
    };
  }

  function createRoom({ name, difficulty }) {
    if (typeof difficulty !== 'string' || !Object.hasOwn(levels, difficulty)) {
      throw new ApiError(400, 'Choose Easy, Medium, or Hard.');
    }
    const { token, seat } = makeSeat(name);
    const currentTime = now();
    return transaction(() => {
      prune.run(currentTime);
      if (count.get().total >= roomLimit) throw new ApiError(503, 'The arcade is full. Try again later.');
      const room = {
        id: randomUUID(), code: '', level: difficulty, seats: [seat], version: 0,
        expiresAt: currentTime + roomAge, settleAt: null,
        game: create(difficulty, 'duel', random),
      };
      for (let attempt = 0; attempt < 16; attempt++) {
        room.code = newCode();
        if (insert.run(room.code, room.expiresAt, JSON.stringify(room)).changes) {
          return { token, room: view(room, 0) };
        }
      }
      throw new ApiError(503, 'Could not assign a room code. Please try again.');
    });
  }

  function joinRoom(code, name) {
    const { token, seat } = makeSeat(name);
    const currentTime = now();
    return transaction(() => {
      const room = requireRoom(code, currentTime);
      if (room.seats.length === 2) throw new ApiError(409, 'Both seats are already taken.');
      if (room.seats[0].name.toLowerCase() === seat.name.toLowerCase()) {
        throw new ApiError(400, 'Choose a different nickname from your opponent.');
      }
      room.seats.push(seat);
      room.version++;
      room.expiresAt = currentTime + roomAge;
      save(room);
      return { token, room: view(room, 1) };
    });
  }

  function getRoom(code, token) {
    const currentTime = now();
    const room = requireRoom(code, currentTime);
    const viewer = authorize(room, token);
    if (!room.settleAt || currentTime < room.settleAt) return view(room, viewer);

    return transaction(() => {
      const latest = requireRoom(code, currentTime);
      const latestViewer = authorize(latest, token);
      revealExpired(latest, currentTime);
      return view(latest, latestViewer);
    });
  }

  function playCard(code, token, { index, version }) {
    if (!Number.isSafeInteger(index) || index < 0 || !Number.isSafeInteger(version) || version < 0) {
      throw new ApiError(400, 'Choose a valid card from the current board.');
    }
    const currentTime = now();
    return transaction(() => {
      const room = requireRoom(code, currentTime);
      const viewer = authorize(room, token);
      const { game } = room;
      if (room.version !== version) throw new ApiError(409, 'The board has changed. Try again.');
      if (room.seats.length !== 2 || game.phase !== 'playing' || game.player !== viewer) {
        throw new ApiError(409, 'Wait until it is your turn.');
      }
      if (!game.cards[index] || game.cards[index].matched || game.open.includes(index)) {
        throw new ApiError(409, 'Choose a face-down card.');
      }

      flip(game, index);
      room.version++;
      room.expiresAt = currentTime + roomAge;
      if (game.phase === 'mismatch') room.settleAt = currentTime + revealTime;
      if (game.phase === 'won') {
        record.run(room.id, room.level, ...room.seats.map(seat => seat.name),
          ...game.scores, game.moves, currentTime);
      }
      save(room);
      return view(room, viewer);
    });
  }

  return {
    createRoom, joinRoom, getRoom, playCard,
    listResults: () => recent.all(),
    healthy: () => ping.get().ok === 1,
    close: () => db.close(),
  };
}
