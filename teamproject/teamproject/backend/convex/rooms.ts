import { ConvexError, v } from "convex/values";
import type { Infer } from "convex/values";
import { create, flip, settle } from "../../engine.mjs";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { event, game, level, match, roomView } from "./values";

const roomAge = 2 * 60 * 60 * 1000;
const revealTime = 1500;
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const credentials = { code: v.string(), token: v.string() };
type Room = Doc<"rooms">;
type Game = Infer<typeof game>;
type Event = Infer<typeof event>;

function fail(status: number, message: string): never {
  throw new ConvexError({ status, message });
}

function newGame(difficulty: Infer<typeof level>): Game {
  return create(difficulty, "duel") as Game;
}

function nickname(input: string): string {
  const name = input.trim().normalize("NFKC");
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,23}$/u.test(name)) {
    fail(400, "Use a nickname of 1–24 letters, digits, spaces, hyphens or underscores.");
  }
  return name;
}

async function hash(token: string): Promise<string> {
  if (!/^[a-f0-9]{64}$/.test(token)) fail(401, "Join this room first.");
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function findRoom(ctx: QueryCtx, input: string): Promise<Room> {
  const code = input.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) fail(400, "Enter a valid six-character room code.");
  const room = await ctx.db.query("rooms").withIndex("by_code", q => q.eq("code", code)).unique();
  if (!room || room.expiresAt <= Date.now()) fail(404, "This room does not exist or has expired.");
  return room;
}

async function seatIndex(room: Room, token: string): Promise<number> {
  const value = await hash(token);
  const index = room.seats.findIndex(seat => seat.tokenHash === value);
  if (index === -1) fail(401, "This player session does not belong to the room.");
  return index;
}

function addEvent(feed: Event[], kind: Event["kind"], text: string, version: number): Event[] {
  return [...feed.slice(-7), { kind, text, version }];
}

function view(room: Room, viewer: number): Infer<typeof roomView> {
  const { code, level, game, round, version, ready, feed } = room;
  return {
    code, level, round, version, ready, feed, viewer, turn: game.player,
    status: room.seats.length < 2 ? "waiting" : game.phase === "won" ? "finished" : "playing",
    phase: game.phase, moves: game.moves, columns: game.config.columns,
    players: room.seats.map((seat, index) => ({ name: seat.name, pairs: game.scores[index] })),
    cards: game.cards.map((card, index) => {
      const open = game.open.includes(index);
      return { matched: card.matched, open, symbol: open || card.matched ? card.symbol : null };
    }),
  };
}

export const createRoom = mutation({
  args: { name: v.string(), difficulty: level, token: v.string() },
  returns: roomView,
  handler: async (ctx, args) => {
    const name = nickname(args.name);
    const tokenHash = await hash(args.token);
    let code = "";
    for (let attempt = 0; attempt < 8; attempt++) {
      const next = Array.from({ length: 6 }, () => codeAlphabet[Math.floor(Math.random() * codeAlphabet.length)]).join("");
      if (!(await ctx.db.query("rooms").withIndex("by_code", q => q.eq("code", next)).first())) {
        code = next;
        break;
      }
    }
    if (!code) fail(503, "Could not assign a room code. Please try again.");
    const record = {
      code, level: args.difficulty, seats: [{ name, tokenHash }], game: newGame(args.difficulty),
      version: 0, round: 1, expiresAt: Date.now() + roomAge, ready: [false, false],
      feed: addEvent([], "room", name + " opened the room.", 0),
    };
    const id = await ctx.db.insert("rooms", record);
    await ctx.scheduler.runAfter(roomAge, internal.rooms.expire, { roomId: id });
    return view({ ...record, _id: id, _creationTime: Date.now() }, 0);
  },
});

export const joinRoom = mutation({
  args: { ...credentials, name: v.string() },
  returns: roomView,
  handler: async (ctx, args) => {
    const room = await findRoom(ctx, args.code);
    const tokenHash = await hash(args.token);
    const ownSeat = room.seats.findIndex(seat => seat.tokenHash === tokenHash);
    if (ownSeat >= 0) return view(room, ownSeat);
    if (room.seats.length === 2) fail(409, "Both seats are already taken.");
    const name = nickname(args.name);
    if (room.seats[0].name.toLowerCase() === name.toLowerCase()) fail(400, "Choose a different nickname.");
    room.seats.push({ name, tokenHash });
    room.version++;
    room.expiresAt = Date.now() + roomAge;
    room.feed = addEvent(room.feed, "join", name + " joined the duel.", room.version);
    await ctx.db.patch(room._id, { seats: room.seats, version: room.version, expiresAt: room.expiresAt, feed: room.feed });
    return view(room, 1);
  },
});

export const getRoom = query({
  args: credentials,
  returns: roomView,
  handler: async (ctx, args) => {
    const room = await findRoom(ctx, args.code);
    return view(room, await seatIndex(room, args.token));
  },
});

export const playCard = mutation({
  args: { ...credentials, index: v.number(), version: v.number() },
  returns: roomView,
  handler: async (ctx, args) => {
    const room = await findRoom(ctx, args.code);
    const viewer = await seatIndex(room, args.token);
    const { game } = room;
    if (room.version !== args.version) fail(409, "The board changed. Choose again.");
    if (room.seats.length < 2 || game.player !== viewer || game.phase !== "playing") {
      fail(409, "Wait until it is your turn.");
    }
    const card = game.cards[args.index];
    if (!Number.isSafeInteger(args.index) || !card || card.matched || game.open.includes(args.index)) {
      fail(400, "Choose a face-down card.");
    }

    const previousPairs = game.pairs;
    flip(game, args.index);
    // flip mutates the game, including its phase.
    const nextPhase = (game as Game).phase;
    room.version++;
    room.expiresAt = Date.now() + roomAge;
    if (game.pairs > previousPairs) {
      const text = room.seats[viewer].name + " matched " + card.symbol + (game.streak >= 2 ? " · streak ×" + game.streak : "");
      room.feed = addEvent(room.feed, "match", text, room.version);
    }
    if (nextPhase === "mismatch") {
      await ctx.scheduler.runAfter(revealTime, internal.rooms.passTurn, { roomId: room._id, version: room.version });
    }
    if (nextPhase === "won") {
      const [pairsOne, pairsTwo] = game.scores;
      const [playerOne, playerTwo] = room.seats.map(seat => seat.name);
      await ctx.db.insert("matches", {
        difficulty: room.level, playerOne, playerTwo, pairsOne, pairsTwo,
        moves: game.moves, finishedAt: Date.now(), round: room.round,
      });
      const winner = pairsOne === pairsTwo ? "Draw." : (pairsOne > pairsTwo ? playerOne : playerTwo) + " won.";
      room.feed = addEvent(room.feed, "finish", winner, room.version);
    }
    await ctx.db.patch(room._id, { game, version: room.version, expiresAt: room.expiresAt, feed: room.feed });
    return view(room, viewer);
  },
});

export const passTurn = internalMutation({
  args: { roomId: v.id("rooms"), version: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room || room.version !== args.version || room.game.phase !== "mismatch") return null;
    settle(room.game);
    const version = room.version + 1;
    await ctx.db.patch(room._id, {
      game: room.game, version,
      feed: addEvent(room.feed, "turn", "Turn passed to " + room.seats[room.game.player].name + ".", version),
    });
    return null;
  },
});

export const readyForRematch = mutation({
  args: credentials,
  returns: roomView,
  handler: async (ctx, args) => {
    const room = await findRoom(ctx, args.code);
    const viewer = await seatIndex(room, args.token);
    if (room.game.phase !== "won") fail(409, "Finish this duel to start a rematch.");
    if (room.ready[viewer]) return view(room, viewer);

    room.ready[viewer] = true;
    room.version++;
    room.expiresAt = Date.now() + roomAge;
    if (room.ready.every(Boolean)) {
      room.game = newGame(room.level);
      room.game.player = room.round % 2;
      room.round++;
      room.ready = [false, false];
      room.feed = addEvent([], "room", "Round " + room.round + " · " + room.seats[room.game.player].name + " starts.", room.version);
    } else {
      room.feed = addEvent(room.feed, "ready", room.seats[viewer].name + " is ready for a rematch.", room.version);
    }
    await ctx.db.patch(room._id, { game: room.game, version: room.version, round: room.round,
      expiresAt: room.expiresAt, ready: room.ready, feed: room.feed });
    return view(room, viewer);
  },
});

export const latestMatches = query({
  args: {},
  returns: v.array(match),
  handler: async ctx => {
    const rows = await ctx.db.query("matches").withIndex("by_finishedAt").order("desc").take(10);
    return rows.map(({ _id, _creationTime, ...result }) => result);
  },
});

export const expire = internalMutation({
  args: { roomId: v.id("rooms") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room) return null;
    const remaining = room.expiresAt - Date.now();
    if (remaining > 0) await ctx.scheduler.runAfter(remaining, internal.rooms.expire, args);
    else await ctx.db.delete(room._id);
    return null;
  },
});
