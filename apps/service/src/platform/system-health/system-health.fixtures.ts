import { ManualSchedule } from "../schedule/schedule.fixtures.js";
import { FakeWorkstation } from "../workstation/workstation.fixtures.js";
import { OfficeProcess, type EventLoopDelay } from "./office-process.js";
import { HEALTH_READING_INTERVAL_MS, SystemHealthRecorder } from "./system-health-recorder.js";

/** A process whose CPU time, memory and event loop delay the test sets. */
export class FakeOfficeProcess extends OfficeProcess {
  cpuMs = 0;
  delay: EventLoopDelay = { p99Ms: 0, maxMs: 0 };
  residentBytes = 300 * 1024 ** 2;
  heapUsedBytes = 120 * 1024 ** 2;
  started = false;

  start(): void {
    this.started = true;
  }

  stop(): void {
    this.started = false;
  }

  takeEventLoopDelay(): EventLoopDelay {
    const delay = this.delay;
    this.delay = { p99Ms: 0, maxMs: 0 };
    return delay;
  }

  cpuTimeMs(): number {
    return this.cpuMs;
  }

  memory(): { readonly residentBytes: number; readonly heapUsedBytes: number } {
    return { residentBytes: this.residentBytes, heapUsedBytes: this.heapUsedBytes };
  }
}

export const START = new Date("2026-03-01T10:00:00.000Z");

export interface RecorderForTests {
  readonly recorder: SystemHealthRecorder;
  readonly schedule: ManualSchedule;
  readonly workstation: FakeWorkstation;
  readonly officeProcess: FakeOfficeProcess;
  /** Moves both clocks on by `ms`, 5 s unless told: the workstation's and the Schedule's. */
  pass(ms?: number): void;
  /** Moves the clocks on 5 s and takes a reading. */
  readingAfterAStep(): ReturnType<SystemHealthRecorder["takeReading"]>;
}

/** A recorder on a two-core fake workstation and a fake process, its clocks at `START`. */
export function recorderForTests(): RecorderForTests {
  const schedule = new ManualSchedule();
  schedule.setTime(START);
  const workstation = new FakeWorkstation(true);
  const officeProcess = new FakeOfficeProcess();
  const recorder = new SystemHealthRecorder(schedule, workstation, officeProcess);
  const pass = (ms = HEALTH_READING_INTERVAL_MS): void => {
    workstation.clock += ms;
    schedule.setTime(new Date(schedule.now().getTime() + ms));
  };
  return {
    recorder,
    schedule,
    workstation,
    officeProcess,
    pass,
    readingAfterAStep: () => {
      pass();
      return recorder.takeReading();
    },
  };
}

/** How long a request's record may come after its answer was read. */
const RECORDED_WITHIN_MS = 2_000;

/**
 * How many database queries the one request `send` makes needs, transactions' `begin` and `commit`
 * among them: the count System health records for the route `method template` (`/api/tasks/:id`).
 * The app needs `SystemHealthModule` beside its database. Send one request to a route at a time.
 */
export async function queriesOfRequest(
  recorder: SystemHealthRecorder,
  method: string,
  template: string,
  send: () => Promise<unknown>,
): Promise<number> {
  // Lets the record of a request answered just before come first.
  await new Promise((resolve) => setImmediate(resolve));
  const others: string[] = [];
  const stops: (() => void)[] = [];
  const counted = new Promise<number>((resolve) => {
    stops.push(
      recorder.onRequest((itsMethod, itsTemplate, _durationMs, queries) => {
        if (itsMethod === method && itsTemplate === template) resolve(queries);
        else others.push(`${itsMethod} ${itsTemplate ?? "Unmatched"}`);
      }),
    );
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    await send();
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(
              `No request to ${method} ${template} was recorded; seen: ${others.join(", ") || "none"}`,
            ),
          ),
        RECORDED_WITHIN_MS,
      );
    });
    return await Promise.race([counted, late]);
  } finally {
    clearTimeout(timer);
    for (const stop of stops) stop();
  }
}
