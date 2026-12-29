import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ConnectedDevice } from "@the-office/contracts";
import { Alert, type MenuItem } from "@the-office/ui";
import type { ReactNode } from "react";
import {
  connectRefusalOf,
  deviceQueries,
  shutDownEmulator,
  startEmulator,
} from "../../api/devices.ts";
import { nowQueries } from "../../api/notifications.ts";
import { roleQueries } from "../../api/people.ts";
import { ADB_SERIAL } from "../../shell/devices/android-usb/android-usb-words.ts";
import { roleName } from "../../shell/person-name.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ConnectRefused } from "./connect-refused.tsx";
import {
  EMULATOR_SHUT_DOWN,
  EMULATOR_STARTING,
  EMULATOR_WAITS_FOR_RUN_ENVIRONMENT,
  FIRE_ALARM_IS_ON,
  firstSentence,
  READING_WORKSTATION,
  RUNS_FOR_ANOTHER_TASK,
  START_EMULATOR,
  START_EMULATOR_ABOUT,
  START_REFUSED,
  TASK_HAS_AN_EMULATOR,
} from "./device-words.ts";

// The Android emulator's parts of the Devices section (spec screens/task-page.md, "The Android
// emulator"; 2.13.1).

/**
 * Connect a device's last choice, greyed with why in place of its line. The workstation is read
 * only while the menu is open.
 */
export function useEmulatorChoice({
  menuOpen,
  taskHasOne,
  onStart,
}: {
  readonly menuOpen: boolean;
  readonly taskHasOne: boolean;
  readonly onStart: () => void;
}): MenuItem {
  const fireAlarm = useQuery({ ...nowQueries.now(), enabled: menuOpen }).data?.fireAlarm ?? null;
  const workstation = useQuery({ ...deviceQueries.emulatorWorkstation(), enabled: menuOpen });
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

/** Shut down asks nothing first: a new one starts clean in about a minute. */
export function useShutDownEmulator(): UseMutationResult<ConnectedDevice, Error, ConnectedDevice> {
  const showToast = useToast();
  return useMutation({
    mutationFn: (emulator: ConnectedDevice) => shutDownEmulator(emulator.id),
    onSuccess: () => showToast(EMULATOR_SHUT_DOWN),
  });
}

/** A refused start: another Task's emulator names it, linked; the rest reads as any refusal. */
export function EmulatorRefused({ error }: { readonly error: Error }): ReactNode {
  const otherTask = connectRefusalOf(error)?.otherTask;
  if (!otherTask) {
    return <ConnectRefused error={error} deviceName={START_EMULATOR} title={START_REFUSED} />;
  }
  return (
    <Alert tone="danger" title={START_REFUSED}>
      <p className="devices-refusal">
        {RUNS_FOR_ANOTHER_TASK.before}
        <Link to="/tasks/$taskId" params={{ taskId: otherTask.id }}>
          {otherTask.title}
        </Link>
        {RUNS_FOR_ANOTHER_TASK.after}
      </p>
    </Alert>
  );
}

/** What an emulator's row says under its name in each state. */
export function EmulatorLine({ device }: { readonly device: ConnectedDevice }): ReactNode {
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
    </span>
  );
}

/** Who started it: a person by their Role, else the user. */
export function EmulatorStartedBy({
  device,
  nameOf,
}: {
  readonly device: ConnectedDevice;
  readonly nameOf: (user: ConnectedDevice["disconnectedBy"]) => string;
}): ReactNode {
  const { person } = device.connectedBy;
  const roles = useQuery({ ...roleQueries.list(), enabled: person !== undefined }).data;
  return (
    <>started by {person === undefined ? nameOf(device.connectedBy) : roleName(person, roles)}</>
  );
}
