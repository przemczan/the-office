import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  ConnectedDeviceState,
  DeviceConnector,
  DeviceUser,
  DisconnectedBecause,
} from "../../domain/connected-device.js";

/**
 * Each Android emulator (spec §2.13.1), the shut-down ones kept as their Task's history: a table of
 * its own, not a kind in `connected_devices`, whose kinds and states the release before reads.
 */
export const androidEmulators = pgTable(
  "android_emulators",
  {
    id: uuid("id").primaryKey(),
    taskId: uuid("task_id").notNull(),
    projectId: text("project_id").notNull(),
    /** The Android version it runs, as its image names itself: "API 37.2 · Google APIs". */
    androidVersion: text("android_version").notNull(),
    state: text("state").$type<ConnectedDeviceState>().notNull(),
    disconnectedBecause: text("disconnected_because").$type<DisconnectedBecause>(),
    disconnectedBy: jsonb("disconnected_by").$type<DeviceUser>(),
    problem: text("problem"),
    endpoint: text("endpoint"),
    startedBy: jsonb("started_by").$type<DeviceConnector>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
    bootedAt: timestamp("booted_at", { withTimezone: true }),
    /** When bytes last travelled over its adb. */
    usedAt: timestamp("used_at", { withTimezone: true }),
    /** When it entered its state; null on a record of the release before. */
    stateSince: timestamp("state_since", { withTimezone: true }),
  },
  (table) => [
    index("android_emulators_task").on(table.taskId, table.startedAt),
    // One per Task at a time (spec §2.13.1, "Android emulator").
    uniqueIndex("android_emulators_open_of_task")
      .on(table.taskId)
      .where(sql`${table.state} <> 'disconnected'`),
  ],
);

/** Android emulators at once and their Idle time (spec §2.13.1, Defaults), in one row once Settings saves them. */
export const androidEmulatorSettings = pgTable(
  "android_emulator_settings",
  {
    id: smallint("id").primaryKey().default(1),
    emulatorsAtOnce: integer("emulators_at_once").notNull().default(1),
    idleMinutes: integer("idle_minutes").notNull().default(15),
  },
  (table) => [
    check("android_emulator_settings_one_row", sql`${table.id} = 1`),
    check("android_emulator_settings_at_once", sql`${table.emulatorsAtOnce} between 1 and 4`),
    check("android_emulator_settings_idle", sql`${table.idleMinutes} between 5 and 120`),
  ],
);
