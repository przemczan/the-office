import { sql } from "drizzle-orm";
import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { ConfirmedHostKey, HostKey, UserMention } from "../../domain/server.js";

/** `confirmedAt` as JSON keeps it. */
export type StoredConfirmedHostKey = Omit<ConfirmedHostKey, "confirmedAt"> & {
  readonly confirmedAt: string;
};

/** The Servers (spec §2.18, "Server"): host keys here are public, and no Server has a key of its own. */
export const servers = pgTable(
  "servers",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    port: integer("port").notNull(),
    confirmedHostKey: jsonb("confirmed_host_key").$type<StoredConfirmedHostKey>(),
    hostKeyToConfirm: jsonb("host_key_to_confirm").$type<HostKey>(),
    unreachableReason: text("unreachable_reason"),
    testedAt: timestamp("tested_at", { withTimezone: true }).notNull(),
    addedBy: jsonb("added_by").$type<UserMention>().notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
  },
  (table) => [uniqueIndex("servers_name").on(sql`lower(${table.name})`)],
);
