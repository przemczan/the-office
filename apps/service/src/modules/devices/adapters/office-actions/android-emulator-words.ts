import type { TurnOfEmulator } from "../../application/emulator-line.js";
import type { ConnectedDevice } from "../../domain/connected-device.js";

const CALL_AGAIN =
  "Call start_android_emulator again to go on waiting: it keeps its place. You may do other work first.";

/** What the Agent reads of its Task's emulator as its start answers (spec §2.13.1, "The Agent's tools"). */
export function emulatorStartWords(
  device: ConnectedDevice,
  turn: TurnOfEmulator | undefined,
): string {
  switch (device.state) {
    case "connected":
      return [
        `The emulator is Connected: ${device.name}, adb serial ${device.endpoint}. adb in the run environment uses it by itself, as ANDROID_SERIAL holds it, unless another Android phone is connected too or the Project sets ANDROID_SERIAL: then give adb -s ${device.endpoint}.`,
        "To let the app reach a server in the run environment, run adb reverse tcp:<port> tcp:<port>; the app then reaches it at 127.0.0.1:<port>. 10.0.2.2 answers nothing here, so a debug build set to it needs 127.0.0.1. Run it again after adb reconnects.",
        "It is shut down when it isn't used for a while; shut it down with shut_down_android_emulator once you are done.",
      ].join("\n");
    case "waiting-for-run-environment":
      return "Android is running, and waits for the Task's run environment, which isn't running. Run any command with run_project_command to start it, then call start_android_emulator again for the adb serial.";
    case "waiting-for-turn":
      return `The emulator still waits for a turn. ${turnWords(turn)} ${CALL_AGAIN}`;
    case "disconnected":
      return `The emulator ended: ${device.problem ?? "it was shut down before it was Connected."}`;
    case "starting":
    case "connecting":
      return `The emulator is still starting. ${CALL_AGAIN}`;
  }
}

export function emulatorShutDownWords(): string {
  return "The Task's Android emulator is shut down and wiped.";
}

function turnWords(turn: TurnOfEmulator | undefined): string {
  if (turn === undefined) return "";
  const place = `It is number ${turn.place} in line.`;
  switch (turn.waitsFor?.kind) {
    case undefined:
      return place;
    case "all-clear":
      return `${place} The fire alarm is on, so the line waits for the all clear.`;
    case "emulators":
      return `${place} In use by ${turn.waitsFor.tasks.map(({ title }) => `«${title}»`).join(", ")}.`;
    case "memory":
    case "disk":
      return `${place} It waits for ${turn.waitsFor.kind}: it needs ${turn.waitsFor.neededGb} GB free, and ${turn.waitsFor.freeGb} GB is.`;
  }
}
