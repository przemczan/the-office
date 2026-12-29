import { and, asc, desc, eq, ne } from "drizzle-orm";
import { emulatorInLine } from "../../domain/android-emulator.js";
import type { ConnectedDevice, ConnectedDeviceChange } from "../../domain/connected-device.js";
import { androidEmulators } from "./android-emulators.schema.js";
import { isUniqueViolation, type Queries } from "./queries.js";

type Row = typeof androidEmulators.$inferSelect;

const OPEN = ne(androidEmulators.state, "disconnected");

/** Keeps the record unless the Task has an open one, answering that one instead. */
export async function insertEmulator(
  database: Queries,
  emulator: ConnectedDevice,
  tries = 2,
): Promise<{ readonly heldBy?: ConnectedDevice }> {
  const row = emulatorRowOf(emulator);
  try {
    await database.transaction(async (savepoint) => {
      await savepoint.insert(androidEmulators).values(row);
    });
    return {};
  } catch (error) {
    if (!isUniqueViolation(error) || tries <= 1) throw error;
  }
  const [holder] = await database
    .select()
    .from(androidEmulators)
    .where(and(eq(androidEmulators.taskId, row.taskId), OPEN));
  // Shut down between the refusal and this read, so try once more.
  if (holder === undefined) return insertEmulator(database, emulator, tries - 1);
  return { heldBy: emulatorOf(holder) };
}

export async function findEmulator(
  database: Queries,
  id: string,
): Promise<ConnectedDevice | undefined> {
  const [row] = await database.select().from(androidEmulators).where(eq(androidEmulators.id, id));
  return row && emulatorOf(row);
}

/** Applies the change inside the transaction, holding the row. */
export async function updateEmulator(
  transaction: Queries,
  id: string,
  change: (emulator: ConnectedDevice) => ConnectedDeviceChange,
): Promise<ConnectedDeviceChange> {
  const [row] = await transaction
    .select()
    .from(androidEmulators)
    .where(eq(androidEmulators.id, id))
    .for("update");
  const changed = row && change(emulatorOf(row));
  if (changed === undefined) return undefined;
  await transaction
    .update(androidEmulators)
    .set(emulatorRowOf(changed.device))
    .where(eq(androidEmulators.id, id));
  return changed;
}

/** The Task's emulators, the newest first, those shut down too. */
export async function emulatorsOfTask(
  database: Queries,
  taskId: string,
): Promise<readonly ConnectedDevice[]> {
  const rows = await database
    .select()
    .from(androidEmulators)
    .where(eq(androidEmulators.taskId, taskId))
    .orderBy(desc(androidEmulators.startedAt), desc(androidEmulators.id));
  return rows.map(emulatorOf);
}

export async function openEmulatorsOfProject(
  database: Queries,
  projectId: string,
): Promise<readonly ConnectedDevice[]> {
  const rows = await database
    .select()
    .from(androidEmulators)
    .where(and(eq(androidEmulators.projectId, projectId), OPEN));
  return rows.map(emulatorOf);
}

export async function allOpenEmulators(database: Queries): Promise<readonly ConnectedDevice[]> {
  const rows = await database
    .select()
    .from(androidEmulators)
    .where(OPEN)
    .orderBy(asc(androidEmulators.startedAt), asc(androidEmulators.id));
  return rows.map(emulatorOf);
}

function emulatorRowOf(emulator: ConnectedDevice): Row {
  if (emulator.taskId === null) throw new Error(`The emulator ${emulator.id} has no Task.`);
  return {
    id: emulator.id,
    taskId: emulator.taskId,
    projectId: emulator.projectId,
    androidVersion: emulator.name,
    state: emulator.state,
    disconnectedBecause: emulator.disconnectedBecause,
    disconnectedBy: emulator.disconnectedBy,
    problem: emulator.problem,
    endpoint: emulator.endpoint,
    startedBy: emulator.connectedBy,
    startedAt: emulator.connectedAt,
    disconnectedAt: emulator.disconnectedAt,
    bootedAt: emulator.emulator?.bootedAt ?? null,
    usedAt: emulator.emulator?.usedAt ?? null,
    stateSince: emulator.emulator?.stateSince ?? null,
  };
}

function emulatorOf(row: Row): ConnectedDevice {
  const { device } = emulatorInLine({
    id: row.id,
    taskId: row.taskId,
    projectId: row.projectId,
    androidVersion: row.androidVersion,
    startedBy: row.startedBy,
    startedAt: row.startedAt,
  });
  return {
    ...device,
    state: row.state,
    disconnectedBecause: row.disconnectedBecause,
    disconnectedBy: row.disconnectedBy,
    problem: row.problem,
    endpoint: row.endpoint,
    disconnectedAt: row.disconnectedAt,
    emulator: { bootedAt: row.bootedAt, usedAt: row.usedAt, stateSince: row.stateSince },
  };
}
