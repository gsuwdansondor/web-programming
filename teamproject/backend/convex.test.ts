import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api } from "./convex/_generated/api";
import schema from "./convex/schema";

const modules = import.meta.glob("./convex/**/*.ts");
const host = "1".repeat(64);
const guest = "2".repeat(64);

test("two players share a board, save the result and rematch in the same room", async () => {
  vi.useFakeTimers();
  try {
    const app = convexTest(schema, modules);
    let room = await app.mutation(api.rooms.createRoom, {
      name: "Host", difficulty: "easy", token: host,
    });
    const code = room.code;
    expect(room.status).toBe("waiting");
    expect(room.cards.every(card => card.symbol === null)).toBe(true);

    room = await app.mutation(api.rooms.joinRoom, { code, name: "Guest", token: guest });
    expect(room.status).toBe("playing");
    await expect(app.query(api.rooms.getRoom, { code, token: "3".repeat(64) })).rejects.toThrow();
    await expect(app.mutation(api.rooms.playCard, {
      code, token: guest, version: room.version, index: 0,
    })).rejects.toThrow();

    const cards = await app.run(async ctx => {
      const state = await ctx.db.query("rooms").withIndex("by_code", q => q.eq("code", code)).unique();
      return state!.game.cards;
    });
    const firstMismatch = cards.findIndex(card => card.symbol !== cards[0].symbol);
    const initialVersion = room.version;
    room = await app.mutation(api.rooms.playCard, { code, token: host, index: 0, version: initialVersion });
    expect(room.cards[0].symbol).toBe(cards[0].symbol);
    await expect(app.mutation(api.rooms.playCard, {
      code, token: host, index: firstMismatch, version: initialVersion,
    })).rejects.toThrow();
    room = await app.mutation(api.rooms.playCard, {
      code, token: host, index: firstMismatch, version: room.version,
    });
    expect(room.phase).toBe("mismatch");
    const view = await app.query(api.rooms.getRoom, { code, token: guest });
    expect(view.cards[firstMismatch].symbol).toBe(cards[firstMismatch].symbol);
    await vi.advanceTimersByTimeAsync(1501);
    await app.finishInProgressScheduledFunctions();

    room = await app.query(api.rooms.getRoom, { code, token: guest });
    expect(room.turn).toBe(1);
    expect(room.cards.every(card => card.symbol === null)).toBe(true);
    expect(room.feed.at(-1)?.kind).toBe("turn");
    const pairs = new Map<string, number[]>();
    cards.forEach((card, index) => pairs.set(card.symbol, [...pairs.get(card.symbol) ?? [], index]));
    for (const index of [...pairs.values()].flat()) {
      room = await app.mutation(api.rooms.playCard, { code, token: guest, index, version: room.version });
    }
    expect(room.status).toBe("finished");
    expect(room.players[1].pairs).toBe(6);
    expect(room.feed.at(-1)?.kind).toBe("finish");
    const result = await app.query(api.rooms.latestMatches, {});
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ playerOne: "Host", playerTwo: "Guest", pairsOne: 0, pairsTwo: 6, round: 1 });

    const requested = await app.mutation(api.rooms.readyForRematch, { code, token: host });
    expect(requested.ready).toEqual([true, false]);
    const rematch = await app.mutation(api.rooms.readyForRematch, { code, token: guest });
    expect(rematch).toMatchObject({ status: "playing", code, round: 2, turn: 1, ready: [false, false] });
    expect(rematch.cards.every(card => card.symbol === null)).toBe(true);
    expect(await app.query(api.rooms.latestMatches, {})).toEqual(result);
  } finally {
    vi.useRealTimers();
  }
});
