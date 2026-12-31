import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ConnectedDevice, EmulatorTurn } from "@the-office/contracts";
import { Icon, type MenuItem } from "@the-office/ui";
import { Fragment, type ReactNode } from "react";
import { deviceQueries, shutDownEmulator, startEmulator } from "../../api/devices.ts";
import { nowQueries } from "../../api/notifications.ts";
import { roleQueries } from "../../api/people.ts";
import { placeInLineWords } from "../../shell/device-state-words.ts";
import { ADB_SERIAL } from "../../shell/devices/android-usb/android-usb-words.ts";
import { roleName } from "../../shell/person-name.ts";
import { useToast } from "../../shell/toasts.tsx";
import { useClock } from "../../shell/use-clock.ts";
import {
  EMULATOR_SHUT_DOWN,
  EMULATOR_STARTING,
  EMULATOR_WAITS_FOR_RUN_ENVIRONMENT,
  EMULATORS_AT_ONCE,
  emulatorUsedWords,
  FIRE_ALARM_IS_ON,
  firstSentence,
  lineWaitsForWords,
  OUT_OF_THE_LINE,
  READING_WORKSTATION,
  shutsDownSoonWords,
  START_EMULATOR,
  START_EMULATOR_ABOUT,
  TASK_HAS_AN_EMULATOR,
} from "./device-words.ts";

// The Android emulator's parts of the Devices section (spec screens/task-page.md, "The Android
// emulator"; 2.13.1).

/**
 * Connect a device's last choice, greyed with why in place of its line. The workstation is read
 * only while the menu is open, for the version the Task's Project chose.
 */
export function useEmulatorChoice({
  projectId,
  menuOpen,
  taskHasOne,
  onStart,
}: {
  readonly projectId: string;
  readonly menuOpen: boolean;
  readonly taskHasOne: boolean;
  readonly onStart: () => void;
}): MenuItem {
  const fireAlarm = useQuery({ ...nowQueries.now(), enabled: menuOpen }).data?.fireAlarm ?? null;
  const workstation = useQuery({
    ...deviceQueries.emulatorWorkstation(projectId),
    enabled: menuOpen,
  });
  // A failed read leaves the choice open: the service refuses a start in its own words.
  const why = taskHasOne
    ? TASK_HAS_AN_EMULATOR
    : fireAlarm !== null
      ? FIRE_ALARM_IS_ON
      : workstation.isPending && !workstation.isError
        ? READING_WORKSTATION
        : workstation.data?.missing
          ? firstSentence(workstation.data.missing)
          : undefined;
  const label = (
    <span className="devices-kind devices-kind-wraps">
      {START_EMULATOR}
      <span className="devices-kind-why">{why ?? START_EMULATOR_ABOUT}</span>
    </span>
  );
  return why === undefined ? { label, onSelect: onStart } : { disabled: true, label };
}

/** Starts the Task's emulator, its devices read again once the service answered either way. */
export function useStartEmulator(taskId: string): UseMutationResult<ConnectedDevice, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => startEmulator(taskId),
    onSettled: () => queryClient.invalidateQueries(deviceQueries.ofTask(taskId)),
  });
}

/** Shut down, or Leave the line, asks nothing first: a new one starts clean in about a minute. */
export function useShutDownEmulator(
  taskId: string,
): UseMutationResult<ConnectedDevice, Error, ConnectedDevice> {
  const showToast = useToast();
  return useMutation({
    mutationFn: (_emulator: ConnectedDevice) => shutDownEmulator(taskId),
    onSuccess: (_ended, { state }) =>
      showToast(state === "waiting-for-turn" ? OUT_OF_THE_LINE : EMULATOR_SHUT_DOWN),
  });
}

/** What an emulator's row says under its name in each state. */
export function EmulatorLine({ device }: { readonly device: ConnectedDevice }): ReactNode {
  if (device.state === "waiting-for-turn") {
    const turn = device.emulator?.turn;
    return turn ? <TurnLines turn={turn} /> : null;
  }
  if (device.state === "starting") {
    return <span className="devices-row-state">{EMULATOR_STARTING}</span>;
  }
  if (device.state === "waiting-for-run-environment") {
    return <span className="devices-row-state">{EMULATOR_WAITS_FOR_RUN_ENVIRONMENT}</span>;
  }
  if (device.state !== "connected" || device.endpoint === null) return null;
  return (
    <span className="devices-row-serial">
      {ADB_SERIAL} <code className="devices-row-endpoint">{device.endpoint}</code>
      {" · "}
      {emulatorUsedWords(device.emulator?.usedAt ?? null)}
    </span>
  );
}

const TASKS_LISTED = new Intl.ListFormat("en", { type: "conjunction" });

/** What a turn waits for: its place and the Tasks that hold the emulators, linked, or what is short. */
function TurnLines({ turn: { place, waitsFor } }: { readonly turn: EmulatorTurn }): ReactNode {
  if (waitsFor !== null && waitsFor.kind !== "emulators") {
    return <span className="devices-row-state">{lineWaitsForWords(waitsFor)}</span>;
  }
  const tasks = waitsFor?.tasks ?? [];
  return (
    <>
      <span className="devices-row-state">
        {placeInLineWords(place)}.
        {tasks.length > 0 && (
          <>
            {" In use by "}
            {TASKS_LISTED.formatToParts(tasks.map(({ id }) => id)).map(({ type, value }, index) => {
              const task = type === "element" && tasks.find(({ id }) => id === value);
              return (
                <Fragment key={index}>
                  {task ? (
                    <Link
                      to="/tasks/$taskId"
                      params={{ taskId: task.id }}
                      search={{ recordTab: "devices" }}
                    >
                      {task.title}
                    </Link>
                  ) : (
                    value
                  )}
                </Fragment>
              );
            })}
            .
          </>
        )}
      </span>
      {waitsFor !== null && (
        <span className="devices-row-meta">
          <Link to="/settings/office-limits" search={{ tab: "at-once" }}>
            {EMULATORS_AT_ONCE}
          </Link>
        </span>
      )}
    </>
  );
}

/** In its last 5 minutes unused, when it is shut down; nothing before. */
export function EmulatorShutsDownSoon({ device }: { readonly device: ConnectedDevice }): ReactNode {
  const now = useClock();
  const words = shutsDownSoonWords(device.emulator?.shutsDownAt ?? null, now);
  return (
    words !== undefined && (
      <span className="devices-row-notice" data-tone="warning">
        <Icon name="clock" size={14} />
        {words}
      </span>
    )
  );
}

/** What a device's record keeps of who connected or disconnected it. */
type DeviceActor = ConnectedDevice["disconnectedBy"];

/** Names who acted on the device: a person by their Role, else the user as `nameOf` names them. */
export function useActorNames(
  { connectedBy, disconnectedBy }: ConnectedDevice,
  nameOf: (user: DeviceActor) => string,
): (actor: DeviceActor) => string {
  const byAPerson = connectedBy.person !== undefined || disconnectedBy?.person !== undefined;
  const roles = useQuery({ ...roleQueries.list(), enabled: byAPerson }).data;
  return (actor) => (actor?.person === undefined ? nameOf(actor) : roleName(actor.person, roles));
}

/** Who started it, or asked for it while it waits: a person by their Role, else the user. */
export function EmulatorStartedBy({
  device,
  nameOf,
}: {
  readonly device: ConnectedDevice;
  readonly nameOf: (actor: DeviceActor) => string;
}): ReactNode {
  return (
    <>
      {device.state === "waiting-for-turn" ? "asked for by" : "started by"}{" "}
      {nameOf(device.connectedBy)}
    </>
  );
}
