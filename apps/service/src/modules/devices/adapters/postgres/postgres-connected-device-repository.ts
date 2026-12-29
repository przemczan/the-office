import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  isOpen,
  type ConnectedDevice,
  type ConnectedDeviceChange,
  type RunHolder,
} from "../../domain/connected-device.js";
import { ConnectedDeviceRepository } from "../../ports/connected-device-repository.js";
import {
  allOpenEmulators,
  emulatorsOfTask,
  findEmulator,
  insertEmulator,
  openEmulatorsOfProject,
  updateEmulator,
} from "./android-emulator-records.js";
import { connectedDevices } from "./connected-devices.schema.js";
import { isUniqueViolation, type Queries } from "./queries.js";

type Row = typeof connectedDevices.$inferSelect;

const OPEN = ne(connectedDevices.state, "disconnected");

/**
 * Connected devices in `connected_devices`, and Android emulators in a table of their own, which
 * the release before never reads (spec §2.13.1, "Implementation notes").
 */
@Injectable()
export class PostgresConnectedDeviceRepository extends ConnectedDeviceRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  insert(device: ConnectedDevice): Promise<{ readonly heldBy?: ConnectedDevice }> {
    return device.kind === "android-emulator"
      ? insertEmulator(this.database, device)
      : insertConnectedDevice(this.database, device);
  }

  async find(id: string): Promise<ConnectedDevice | undefined> {
    const [row] = await this.database
      .select()
      .from(connectedDevices)
      .where(eq(connectedDevices.id, id));
    return row ? connectedDeviceOf(row) : findEmulator(this.database, id);
  }

  update(
    id: string,
    change: (device: ConnectedDevice) => ConnectedDeviceChange,
  ): Promise<ConnectedDeviceChange> {
    return this.database.transaction(async (transaction) => {
      const [row] = await transaction
        .select()
        .from(connectedDevices)
        .where(eq(connectedDevices.id, id))
        .for("update");
      if (!row) return updateEmulator(transaction, id, change);
      const changed = change(connectedDeviceOf(row));
      if (changed === undefined) return undefined;
      await transaction
        .update(connectedDevices)
        .set(connectedDeviceRowOf(changed.device))
        .where(eq(connectedDevices.id, id));
      return changed;
    });
  }

  async listOfTask(taskId: string): Promise<readonly ConnectedDevice[]> {
    const rows = await this.database
      .select()
      .from(connectedDevices)
      .where(eq(connectedDevices.taskId, taskId))
      .orderBy(desc(connectedDevices.connectedAt), desc(connectedDevices.id));
    const emulators = await emulatorsOfTask(this.database, taskId);
    return [...rows.map(connectedDeviceOf), ...emulators].toSorted(
      (first, second) => second.connectedAt.getTime() - first.connectedAt.getTime(),
    );
  }

  async openOfTask(taskId: string): Promise<readonly ConnectedDevice[]> {
    const rows = await this.database
      .select()
      .from(connectedDevices)
      .where(and(eq(connectedDevices.taskId, taskId), OPEN))
      .orderBy(asc(connectedDevices.connectedAt), asc(connectedDevices.id));
    const emulators = await emulatorsOfTask(this.database, taskId);
    return oldestFirst([...rows.map(connectedDeviceOf), ...emulators.filter(isOpen)]);
  }

  async openOfProject(projectId: string): Promise<readonly ConnectedDevice[]> {
    const rows = await this.database
      .select()
      .from(connectedDevices)
      .where(and(eq(connectedDevices.projectId, projectId), OPEN))
      .orderBy(asc(connectedDevices.connectedAt));
    return oldestFirst([
      ...rows.map(connectedDeviceOf),
      ...(await openEmulatorsOfProject(this.database, projectId)),
    ]);
  }

  openOfProjectDevice(projectDeviceId: string): Promise<ConnectedDevice | undefined> {
    return openOfProjectDevice(this.database, projectDeviceId);
  }

  async allOpen(): Promise<readonly ConnectedDevice[]> {
    const rows = await this.database
      .select()
      .from(connectedDevices)
      .where(OPEN)
      .orderBy(asc(connectedDevices.connectedAt));
    return oldestFirst([
      ...rows.map(connectedDeviceOf),
      ...(await allOpenEmulators(this.database)),
    ]);
  }
}

function oldestFirst(devices: readonly ConnectedDevice[]): readonly ConnectedDevice[] {
  return devices.toSorted(
    (first, second) => first.connectedAt.getTime() - second.connectedAt.getTime(),
  );
}

/**
 * Keeps the record unless an open one holds its device key, answering that one instead; in a
 * transaction, the insert runs in a savepoint of its own, so a refusal leaves the rest standing.
 */
export async function insertConnectedDevice(
  database: Queries,
  device: ConnectedDevice,
  tries = 2,
): Promise<{ readonly heldBy?: ConnectedDevice }> {
  try {
    await database.transaction(async (savepoint) => {
      await savepoint.insert(connectedDevices).values(connectedDeviceRowOf(device));
    });
    return {};
  } catch (error) {
    if (!isUniqueViolation(error) || tries <= 1) throw error;
  }
  const [holder] = await database
    .select()
    .from(connectedDevices)
    .where(and(eq(connectedDevices.deviceKey, device.deviceKey), OPEN));
  // Disconnected between the refusal and this read: the device is free again, so try once more.
  if (holder === undefined) return insertConnectedDevice(database, device, tries - 1);
  return { heldBy: connectedDeviceOf(holder) };
}

/** The record not Disconnected lent from, or held as, the Project device, if one holds it. */
export async function openOfProjectDevice(
  database: Queries,
  projectDeviceId: string,
): Promise<ConnectedDevice | undefined> {
  const [row] = await database
    .select()
    .from(connectedDevices)
    .where(and(eq(connectedDevices.projectDeviceId, projectDeviceId), OPEN))
    .orderBy(asc(connectedDevices.connectedAt))
    .limit(1);
  return row && connectedDeviceOf(row);
}

/** The row of a record, its holder in the column of its kind. */
export function connectedDeviceRowOf(device: ConnectedDevice): Row {
  return {
    id: device.id,
    taskId: device.taskId,
    actionRunId: device.runHolder?.kind === "action-run" ? device.runHolder.actionRunId : null,
    testInstanceId:
      device.runHolder?.kind === "test-instance" ? device.runHolder.testInstanceId : null,
    holderName: device.runHolder?.name ?? null,
    relayTab: device.relayTab,
    everConnected: device.everConnected,
    projectId: device.projectId,
    projectDeviceId: device.projectDeviceId,
    kind: device.kind,
    name: device.name,
    deviceKey: device.deviceKey,
    state: device.state,
    disconnectedBecause: device.disconnectedBecause,
    disconnectedBy: device.disconnectedBy,
    problem: device.problem,
    endpoint: device.endpoint,
    rfc2217Url: device.rfc2217Url,
    baudRate: device.baudRate,
    roundTripMs: device.roundTripMs,
    notice: device.notice,
    connectedBy: device.connectedBy,
    connectedAt: device.connectedAt,
    disconnectedAt: device.disconnectedAt,
  };
}

/** The record of a row, its run holder named by `holder_name`. */
export function connectedDeviceOf(row: Row): ConnectedDevice {
  return {
    id: row.id,
    taskId: row.taskId,
    runHolder: runHolderOf(row),
    relayTab: row.relayTab,
    everConnected: row.everConnected,
    projectId: row.projectId,
    projectDeviceId: row.projectDeviceId,
    kind: row.kind,
    name: row.name,
    deviceKey: row.deviceKey,
    state: row.state,
    disconnectedBecause: row.disconnectedBecause,
    disconnectedBy: row.disconnectedBy,
    problem: row.problem,
    endpoint: row.endpoint,
    rfc2217Url: row.rfc2217Url,
    baudRate: row.baudRate,
    roundTripMs: row.roundTripMs,
    notice: row.notice,
    emulator: null,
    connectedBy: row.connectedBy,
    connectedAt: row.connectedAt,
    disconnectedAt: row.disconnectedAt,
  };
}

function runHolderOf(row: Row): RunHolder | null {
  const name = row.holderName ?? "";
  if (row.actionRunId !== null) return { kind: "action-run", actionRunId: row.actionRunId, name };
  if (row.testInstanceId !== null) {
    return { kind: "test-instance", testInstanceId: row.testInstanceId, name };
  }
  return null;
}
