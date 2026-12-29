import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutputMask, type SharedCacheFillSource } from "../../projects/index.js";
import { ScriptedContainerRuntime } from "../adapters/scripted/scripted-container-runtime.js";
import { RunEnvironmentSettingRefused } from "../domain/run-environment-setting-refused.js";
import { DEFAULT_RUN_ENVIRONMENT_OPTIONS, officeLabels } from "../domain/run-environment.js";
import { sharedCacheVolumeOf, sharedCacheVolumePrefix } from "../domain/shared-cache.js";
import { FireAlarmSignals } from "../ports/fire-alarm-signals.js";
import { SharedCacheSources } from "../ports/shared-cache-sources.js";
import {
  runEnvironmentsTestbed,
  writeFiles,
  type RunEnvironmentsTestbed,
} from "./run-environments.fixtures.js";
import { DUE_CHECK_JOB, SharedCacheFills } from "./shared-cache-fills.js";

const compose = (label: string): Record<string, string> => ({
  ".devcontainer/devcontainer.json": `{ "dockerComposeFile": "compose.yaml", "service": "app", "overrideCommand": true }`,
  ".devcontainer/compose.yaml": `services:\n  app:\n    image: node:22\n    volumes:\n      - gradle-home:/root/.gradle\nvolumes:\n  gradle-home:\n    labels:\n      ${label}: "true"\n`,
});

const SECRET = "s3cret-token";

const SHOP: SharedCacheFillSource = {
  projectId: "shop",
  projectName: "Shop",
  runEnvironmentOn: true,
  setting: { commandKey: "warm", commandsBefore: [], files: ["gradle"] },
  commands: [{ name: "Warm", commandLine: "./gradlew check" }],
  missingCommands: [],
  environment: { set: [], unset: [], prependPath: [] },
  mask: new OutputMask([{ name: "TOKEN", value: SECRET }]),
  install: { installCommand: "", installInputs: [], installVariables: [] },
};

class SourcesForTests extends SharedCacheSources {
  projects: SharedCacheFillSource[] = [SHOP];
  digest: string | undefined = "files-1";
  files = compose("office.shared-cache");
  fetchFails = false;
  swept = false;
  readonly removed: string[] = [];

  constructor(private readonly folder: string) {
    super();
  }

  all(): Promise<readonly SharedCacheFillSource[]> {
    return Promise.resolve(this.projects);
  }

  find(projectId: string): Promise<SharedCacheFillSource | undefined> {
    return Promise.resolve(this.projects.find((each) => each.projectId === projectId));
  }

  baseDigest(): Promise<string | undefined> {
    return Promise.resolve(this.digest);
  }

  freshBase(): Promise<string> {
    return this.fetchFails
      ? Promise.reject(new Error(`Fetching main with ${SECRET} failed.`))
      : Promise.resolve("c0ffee");
  }

  async checkOut(_projectId: string, fillId: string): Promise<string> {
    const checkout = join(this.folder, fillId);
    await mkdir(checkout, { recursive: true });
    await writeFiles(checkout, this.files);
    return checkout;
  }

  logFileOf(fillId: string): string {
    return join(this.folder, `${fillId}.log`);
  }

  remove(fillId: string): Promise<void> {
    this.removed.push(fillId);
    return Promise.resolve();
  }

  sweep(): Promise<void> {
    this.swept = true;
    return Promise.resolve();
  }

  onSettingChanged(): void {}
}

class FireAlarmForTests extends FireAlarmSignals {
  on = false;
  soundAsap: () => void = () => undefined;
  allClear: () => void = () => undefined;

  isOn(): Promise<boolean> {
    return Promise.resolve(this.on);
  }

  onSoundedAsap(listener: () => void): void {
    this.soundAsap = listener;
  }

  onAllClear(listener: () => void): void {
    this.allClear = listener;
  }
}

let runtime: ScriptedContainerRuntime;
let testbed: RunEnvironmentsTestbed;
let sources: SourcesForTests;
let alarm: FireAlarmForTests;
let fills: SharedCacheFills;

const checkDue = (): Promise<void> => testbed.schedule.runRepeating(DUE_CHECK_JOB);

/** The volumes of this Office's Shared caches the runtime holds. */
async function cacheVolumes(): Promise<string[]> {
  const { instance } = testbed.folders;
  return (await runtime.listByLabel(officeLabels(instance)))
    .map(({ id }) => id)
    .filter((id) => id.startsWith(sharedCacheVolumePrefix(instance)));
}

async function settled(): Promise<void> {
  await vi.waitFor(async () => {
    expect((await fills.read("shop")).fill).toEqual({ state: "none" });
  });
}

async function running(): Promise<void> {
  await vi.waitFor(async () => {
    expect((await fills.read("shop")).fill.state).toBe("running");
    expect(runtime.executions.length).toBeGreaterThan(0);
  });
}

beforeEach(async () => {
  runtime = new ScriptedContainerRuntime();
  testbed = await runEnvironmentsTestbed(runtime, {
    ...DEFAULT_RUN_ENVIRONMENT_OPTIONS,
    runEnvironmentsAtOnce: 1,
  });
  sources = new SourcesForTests(join(testbed.folder, "fills"));
  alarm = new FireAlarmForTests();
  fills = new SharedCacheFills(
    sources,
    testbed.sharedCaches,
    testbed.actionRunEnvironments,
    testbed.sharedCacheCopies,
    runtime,
    testbed.folders,
    testbed.slots,
    alarm,
    testbed.schedule,
    testbed.events,
  );
});

afterEach(async () => {
  await rm(testbed.folder, { recursive: true, force: true });
});

describe("SharedCacheFills", () => {
  it("fills from empty volumes when the files changed, then not again for the same files", async () => {
    await fills.begin();
    await checkDue();
    await settled();

    const { contents, lastFailure } = await fills.read("shop");
    expect(contents).toMatchObject({ commit: "c0ffee", sizeBytes: 1024, volumes: ["gradle-home"] });
    expect(lastFailure).toBeUndefined();
    const [volume = ""] = await cacheVolumes();
    // Taken down before it is copied, so nothing writes meanwhile.
    const down = runtime.steps.findIndex((step) => step.endsWith("keeping volumes"));
    const copy = runtime.steps.findIndex((step) => step.endsWith(` into ${volume}`));
    expect(down).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(down);
    expect(runtime.steps.some((step) => step.startsWith("create "))).toBe(false);
    expect(sources.removed).toHaveLength(1);

    await checkDue();
    expect(runtime.executions).toHaveLength(1);
  });

  it("replaces the old one, whose volumes go, once the files changed again", async () => {
    await fills.begin();
    await checkDue();
    await settled();
    const [before] = await cacheVolumes();

    sources.digest = "files-2";
    await checkDue();
    await settled();

    const after = await cacheVolumes();
    expect(after).toHaveLength(1);
    expect(after[0]).not.toBe(before);
  });

  it("keeps the old one when the command fails, says why, masked, and doesn't try again", async () => {
    await fills.begin();
    await checkDue();
    await settled();
    const before = await cacheVolumes();

    sources.digest = "files-2";
    runtime.onExec = () =>
      Promise.resolve({ exitCode: 1, output: `using ${SECRET}\nBUILD FAILED\n` });
    await checkDue();
    await settled();
    await checkDue();

    const { contents, lastFailure } = await fills.read("shop");
    expect(contents).toBeDefined();
    expect(lastFailure?.because).toBe("Warm failed with exit code 1.");
    expect(lastFailure?.output).toContain("BUILD FAILED");
    expect(lastFailure?.output).not.toContain(SECRET);
    expect(await cacheVolumes()).toEqual(before);
    expect(runtime.executions).toHaveLength(2);
  });

  it("says why a fetch or a copy failed, leaving no unfinished volume", async () => {
    await fills.begin();
    sources.fetchFails = true;
    await checkDue();
    await settled();
    expect((await fills.read("shop")).lastFailure?.because).toBe(
      "Fetching main with [secret TOKEN] failed.",
    );

    sources.fetchFails = false;
    runtime.failing.add("copy");
    await fills.fillNow("shop");
    await settled();
    expect((await fills.read("shop")).lastFailure?.because).toContain("couldn't be copied");
    expect(await cacheVolumes()).toEqual([]);
  });

  it("says so when no volume has the label", async () => {
    sources.files = compose("another.label");
    await fills.begin();
    await fills.fillNow("shop");
    await settled();

    expect((await fills.read("shop")).lastFailure?.because).toContain("office.shared-cache");
    expect(runtime.executions).toEqual([]);
  });

  it("gives its slot at once to a Task that comes for one, and starts again once it is free", async () => {
    runtime.keepExecsRunning();
    await fills.begin();
    await fills.fillNow("shop");
    await running();

    const onWaiting = vi.fn<() => void>();
    await testbed.slots.take("task-1", onWaiting);

    expect(onWaiting).not.toHaveBeenCalled();
    await vi.waitFor(async () => {
      expect(await fills.read("shop")).toMatchObject({
        fill: { state: "waiting" },
        lastFailure: undefined,
      });
    });

    runtime.keepExecsRunning(() => false);
    await testbed.slots.release("task-1");
    await vi.waitFor(async () => {
      expect((await fills.read("shop")).contents).toBeDefined();
    });
  });

  it("stops as the fire alarm is sounded and waits for the all clear", async () => {
    runtime.keepExecsRunning();
    await fills.begin();
    await fills.fillNow("shop");
    await running();

    alarm.on = true;
    alarm.soundAsap();
    await vi.waitFor(async () => {
      expect((await fills.read("shop")).fill).toEqual({ state: "waiting" });
    });

    runtime.keepExecsRunning(() => false);
    alarm.on = false;
    alarm.allClear();
    await vi.waitFor(async () => {
      expect((await fills.read("shop")).contents).toBeDefined();
    });
  });

  it("refuses Fill now with every reason", async () => {
    sources.projects = [
      { ...SHOP, runEnvironmentOn: false, setting: { ...SHOP.setting, commandKey: null } },
    ];

    await expect(fills.fillNow("shop")).rejects.toMatchObject({
      reasons: [expect.stringContaining("Run environment"), expect.stringContaining("Choose")],
    });
    await expect(fills.fillNow("shop")).rejects.toBeInstanceOf(RunEnvironmentSettingRefused);
  });

  it("clears its own volumes alone, and doesn't fill again for the same files", async () => {
    await fills.begin();
    await checkDue();
    await settled();
    const labels = { ...officeLabels(testbed.folders.instance), "office.shared-cache": "true" };
    runtime.leave({ kind: "volume", id: "office-x-task-1_gradle-home", labels });

    expect((await fills.clear("shop")).contents).toBeUndefined();

    await vi.waitFor(async () => expect(await cacheVolumes()).toEqual([]));
    expect(await runtime.volumeExists("office-x-task-1_gradle-home")).toBe(true);
    await checkDue();
    expect(runtime.executions).toHaveLength(1);
  });

  it("sweeps what no Project's Shared cache holds as The Office starts", async () => {
    const { instance } = testbed.folders;
    const contents = {
      filledAt: new Date(),
      commit: "c0ffee",
      sizeBytes: 1,
      generation: "kept",
      volumes: ["gradle-home"],
    };
    const row = { attemptedDigest: undefined, fillAsked: false, lastFailure: undefined };
    await testbed.sharedCaches.save({ ...row, projectId: "shop", contents });
    await testbed.sharedCaches.save({ ...row, projectId: "gone", contents });
    const volume = (projectId: string, generation: string): string =>
      sharedCacheVolumeOf(instance, projectId, generation, "gradle-home");
    for (const id of [volume("shop", "kept"), volume("shop", "old"), volume("gone", "kept")]) {
      runtime.leave({ kind: "volume", id, labels: officeLabels(instance) });
    }

    await fills.begin();

    expect(sources.swept).toBe(true);
    expect(await cacheVolumes()).toEqual([volume("shop", "kept")]);
    expect(await testbed.sharedCaches.find("gone")).toBeUndefined();
  });
});
