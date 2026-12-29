import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { ATTACHMENT_SIZE_LIMIT, SCREENSHOT_SIZE_LIMIT } from "../../work/index.js";
import { RECORDING_LIMIT_SECONDS, THE_TASK_HAS_NONE } from "../domain/android-emulator.js";
import { ConnectedDeviceChanged } from "../domain/connected-device-events.js";
import { ConnectedDeviceRefused } from "../domain/connected-device-refused.js";
import type { ConnectedDevice } from "../domain/connected-device.js";
import { ScreenCaptureFiles } from "../ports/screen-capture-files.js";
import {
  ADB_STEP_TIMEOUT_MS,
  AdbInRunEnvironment,
  type StepEnd,
} from "./adb-in-run-environment.js";
import { RecordingsGoingOn } from "./recordings-going-on.js";
import { TaskEmulators } from "./task-emulators.js";

/** Where Android writes the recording, out of the folders the phone's own apps show. */
const FILE_ON_THE_PHONE = "/data/local/tmp/the-office-recording.mp4";
const BITS_PER_SECOND = 2_000_000;
/** A `screenrecord` that can't record says so well within this. */
const STARTED_AFTER_MS = 1_500;
/** What Android may take to write the end of the file, on top of the recording itself. */
const LIMIT_MARGIN_MS = 20_000;
const READ_TIMEOUT_MS = 60_000;
/** What an MP4 file holds from its 5th byte. */
const MP4_MARK = "ftyp";

const NOT_CONNECTED =
  "The Task's emulator isn't Connected. Call start_android_emulator, which answers once it is.";
const NOTHING_RECORDS = "Nothing is being recorded. Start a recording first.";
const RECORDS_ALREADY =
  "The screen is being recorded already, or its last recording isn't saved yet. Stop that one first.";
const CUT_OFF =
  "The recording was cut off, as when the run environment or adb stops, so there is no file. Start it again.";
const DIDNT_STOP = "The recording didn't stop. Try again.";
const NOT_READ =
  "The recording couldn't be read from the emulator. Stop it again to try once more.";
const TOO_LARGE = "The recording is over the 50 MB an Attachment may have. Make a shorter one.";

export interface SavedScreenshot {
  /** From the worktree's root. */
  readonly path: string;
  readonly png: Uint8Array;
}

export interface SavedRecording {
  /** From the worktree's root. */
  readonly path: string;
  readonly seconds: number;
}

/** A recording from its start until it is saved, also while it waits at Android's own limit. */
interface Recording {
  readonly startedAt: Date;
  /** Resolves as Android stops recording; never rejects. */
  readonly end: Promise<{ readonly step: StepEnd | undefined; readonly at: Date }>;
}

/**
 * An Agent's screenshots and recordings of its Task's Android emulator, saved in the Task's
 * screenshots folder (spec §2.13.1, "Screenshots and recordings"). A screenshot comes from the
 * emulator itself; a recording is Android's `screenrecord`, run over adb.
 */
@Injectable()
export class EmulatorCaptures implements OnModuleInit {
  private readonly logger = new Logger(EmulatorCaptures.name);
  private readonly locks = new KeyedLocks();
  /** By the emulator's id. */
  private readonly recordings = new Map<string, Recording>();

  constructor(
    private readonly emulators: TaskEmulators,
    private readonly adb: AdbInRunEnvironment,
    private readonly files: ScreenCaptureFiles,
    private readonly goingOn: RecordingsGoingOn,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(ConnectedDeviceChanged, ({ deviceId, state }) => {
      if (state !== "disconnected") return;
      this.recordings.delete(deviceId);
      this.goingOn.ended(deviceId);
    });
  }

  /** Saves the screen as `<name>.png`. It is use. */
  async screenshot(taskId: string, name: string): Promise<SavedScreenshot> {
    const emulator = await this.emulatorOf(taskId);
    const running = await this.emulators.running(emulator.id);
    if (running === undefined) throw new ConnectedDeviceRefused([NOT_CONNECTED]);
    const png = await running.screenshot(SCREENSHOT_SIZE_LIMIT).catch((error: unknown) => {
      throw new ConnectedDeviceRefused([error instanceof Error ? error.message : String(error)]);
    });
    await this.emulators.used(emulator.id);
    return { path: await this.files.save(ofTask(emulator, taskId), `${name}.png`, png), png };
  }

  /** Starts recording the screen, for at most `RECORDING_LIMIT_SECONDS`. It is use. */
  async startRecording(taskId: string): Promise<void> {
    const { id, serial, place } = await this.connectedOf(taskId);
    await this.locks.run(id, async () => {
      if (this.recordings.has(id)) throw new ConnectedDeviceRefused([RECORDS_ALREADY]);
      const startedAt = this.schedule.now();
      const recorded = this.adb.shell(
        place,
        serial,
        [
          "screenrecord",
          "--bit-rate",
          String(BITS_PER_SECOND),
          "--time-limit",
          String(RECORDING_LIMIT_SECONDS),
          FILE_ON_THE_PHONE,
        ],
        RECORDING_LIMIT_SECONDS * 1000 + LIMIT_MARGIN_MS,
      );
      const recording: Recording = {
        startedAt,
        end: recorded.catch(() => undefined).then((step) => ({ step, at: this.schedule.now() })),
      };
      const failed = await this.within(STARTED_AFTER_MS, recording.end);
      if (failed !== undefined) throw new ConnectedDeviceRefused([whyItFailed(failed.step)]);
      this.recordings.set(id, recording);
      this.goingOn.started(id, startedAt);
      void recording.end
        .then(() => this.stoppedRecording(id, recording))
        .catch((error: unknown) => {
          this.logger.error(`The end of the emulator ${id}'s recording wasn't told.`, error);
        });
      await this.emulators.used(id);
      await this.emulators.tell(id);
    });
  }

  /** Stops the recording, unless Android's limit did, and saves it as `<name>.mp4`. It is use. */
  async stopRecording(taskId: string, name: string): Promise<SavedRecording> {
    const { id, serial, place, emulator } = await this.connectedOf(taskId);
    return this.locks.run(id, async () => {
      const recording = this.recordings.get(id);
      if (recording === undefined) throw new ConnectedDeviceRefused([NOTHING_RECORDS]);
      if (this.goingOn.sinceOf(id) !== undefined) {
        // Interrupted, it writes the end of the file, which it needs to play.
        await this.adb.shell(place, serial, ["pkill", "-INT", "screenrecord"]);
      }
      const end = await this.within(ADB_STEP_TIMEOUT_MS, recording.end);
      if (end === undefined) throw new ConnectedDeviceRefused([DIDNT_STOP]);
      if (end.step?.exitCode !== 0) throw this.lost(id, whyItFailed(end.step));
      const video = await this.adb.readFile(place, serial, FILE_ON_THE_PHONE, {
        timeoutMs: READ_TIMEOUT_MS,
        maxBytes: ATTACHMENT_SIZE_LIMIT,
      });
      if (video === undefined) throw new ConnectedDeviceRefused([NOT_READ]);
      if (video.length > ATTACHMENT_SIZE_LIMIT) throw this.lost(id, TOO_LARGE);
      if (video.toString("latin1", 4, 8) !== MP4_MARK) throw this.lost(id, CUT_OFF);
      const path = await this.files.save(ofTask(emulator, taskId), `${name}.mp4`, video);
      this.recordings.delete(id);
      await this.adb.shell(place, serial, ["rm", "-f", FILE_ON_THE_PHONE]);
      await this.emulators.used(id);
      const milliseconds = end.at.getTime() - recording.startedAt.getTime();
      return { path, seconds: Math.round(milliseconds / 1000) };
    });
  }

  private async stoppedRecording(id: string, recording: Recording): Promise<void> {
    if (this.recordings.get(id) !== recording) return;
    this.goingOn.ended(id);
    await this.emulators.tell(id);
  }

  /** Forgets a recording that can't be saved, so the next may start; answers why. */
  private lost(id: string, why: string): ConnectedDeviceRefused {
    this.recordings.delete(id);
    return new ConnectedDeviceRefused([why]);
  }

  private async emulatorOf(taskId: string): Promise<ConnectedDevice> {
    const emulator = await this.emulators.openOf(taskId);
    if (emulator === undefined) throw new ConnectedDeviceRefused([THE_TASK_HAS_NONE]);
    return emulator;
  }

  private async connectedOf(taskId: string) {
    const emulator = await this.emulatorOf(taskId);
    if (emulator.state !== "connected" || emulator.endpoint === null) {
      throw new ConnectedDeviceRefused([NOT_CONNECTED]);
    }
    return {
      id: emulator.id,
      serial: emulator.endpoint,
      place: this.adb.inTask(taskId, emulator.projectId),
      emulator,
    };
  }

  /** What `awaited` resolves to within the time, else undefined. */
  private async within<Value>(ms: number, awaited: Promise<Value>): Promise<Value | undefined> {
    let wait: Wait | undefined;
    const elapsed = new Promise<undefined>((resolve) => {
      wait = this.schedule.once(
        "android-emulator-recording",
        new Date(this.schedule.now().getTime() + ms),
        () => Promise.resolve(resolve(undefined)),
      );
    });
    try {
      return await Promise.race([awaited, elapsed]);
    } finally {
      wait?.cancel();
    }
  }
}

function ofTask({ projectId }: ConnectedDevice, taskId: string) {
  return { projectId, taskId };
}

function whyItFailed(step: StepEnd | undefined): string {
  if (step?.exitCode === undefined) return CUT_OFF;
  const said = step.output.trim();
  return said === ""
    ? `Android didn't record the screen (exit code ${step.exitCode}).`
    : `Android didn't record the screen: ${said}`;
}
