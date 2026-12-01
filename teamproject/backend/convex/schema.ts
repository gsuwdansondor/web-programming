import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { event, game, level, match, seats } from "./values";

export default defineSchema({
  rooms: defineTable({
    code: v.string(),
    level, seats, game,
    version: v.number(),
    round: v.number(),
    expiresAt: v.number(),
    feed: v.array(event),
    ready: v.array(v.boolean()),
  }).index("by_code", ["code"]),
  matches: defineTable(match.fields).index("by_finishedAt", ["finishedAt"]),
});
