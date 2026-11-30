import { v } from "convex/values";

export const level = v.union(v.literal("easy"), v.literal("medium"), v.literal("hard"));
export const phase = v.union(v.literal("playing"), v.literal("mismatch"), v.literal("won"));
export const status = v.union(v.literal("waiting"), v.literal("playing"), v.literal("finished"));
export const seats = v.array(v.object({ name: v.string(), tokenHash: v.string() }));
export const event = v.object({
  kind: v.union(v.literal("room"), v.literal("join"), v.literal("match"), v.literal("turn"), v.literal("finish"), v.literal("ready")),
  text: v.string(),
  version: v.number(),
});
export const game = v.object({
  config: v.object({ pairs: v.number(), time: v.number(), hints: v.number(), columns: v.number() }),
  mode: v.literal("duel"),
  cards: v.array(v.object({ symbol: v.string(), matched: v.boolean() })),
  open: v.array(v.number()), moves: v.number(), pairs: v.number(), streak: v.number(),
  points: v.number(), hints: v.number(), time: v.number(), phase, player: v.number(),
  scores: v.array(v.number()),
});
export const roomView = v.object({
  code: v.string(), level, version: v.number(), round: v.number(), status, phase,
  viewer: v.number(), turn: v.number(), moves: v.number(), columns: v.number(),
  players: v.array(v.object({ name: v.string(), pairs: v.number() })),
  cards: v.array(v.object({
    symbol: v.union(v.string(), v.null()), matched: v.boolean(), open: v.boolean(),
  })),
  feed: v.array(event), ready: v.array(v.boolean()),
});
export const match = v.object({
  difficulty: level, playerOne: v.string(), playerTwo: v.string(),
  pairsOne: v.number(), pairsTwo: v.number(), moves: v.number(),
  finishedAt: v.number(), round: v.number(),
});
