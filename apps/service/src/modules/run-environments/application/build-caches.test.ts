import { rm } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ScriptedContainerRuntime } from "../adapters/scripted/scripted-container-runtime.js";
import {
  RunEnvironmentProjectNotFound,
  RunEnvironmentSettingRefused,
} from "../domain/run-environment-setting-refused.js";
import { buildCacheLabels, buildCacheVolumeOf, officeLabels } from "../domain/run-environment.js";
import { imageNameOf } from "../domain/run-environment-image.js";
import type { BuildCaches } from "./build-caches.js";
import {
  runEnvironmentsTestbed,
  type RunEnvironmentsTestbed,
} from "./run-environments.fixtures.js";

const INSTANCE_ID = "0b3e2d1c-4a5f-4e6d-8c7b-9a0f1e2d3c4b";

let runtime: ScriptedContainerRuntime;
let testbed: RunEnvironmentsTestbed;
let buildCaches: BuildCaches;

const volumeOf = (projectId: string): string =>
  buildCacheVolumeOf(testbed.folders.instance, projectId);

beforeEach(async () => {
  runtime = new ScriptedContainerRuntime();
  testbed = await runEnvironmentsTestbed(runtime);
  ({ buildCaches } = testbed);
});

afterEach(async () => {
  await rm(testbed.folder, { recursive: true, force: true });
});

describe("BuildCaches", () => {
  it("reads whether a Project has a volume, and its size once an image can read it", async () => {
    expect(await buildCaches.read("shop")).toEqual({
      exists: false,
      sizeBytes: undefined,
    });

    await buildCaches.take(INSTANCE_ID, "shop");
    expect(await buildCaches.read("shop")).toMatchObject({ exists: true, sizeBytes: undefined });

    await runtime.buildImage(
      {
        image: imageNameOf("shop", "0123"),
        context: testbed.folder,
        dockerfile: "Dockerfile",
        args: {},
        secrets: {},
        labels: officeLabels(testbed.folders.instance),
      },
      `${testbed.folder}/build.log`,
    );
    runtime.volumeBytes = 4096;
    expect(await buildCaches.read("shop")).toMatchObject({ exists: true, sizeBytes: 4096 });
    await expect(buildCaches.read("none")).rejects.toBeInstanceOf(RunEnvironmentProjectNotFound);
  });

  it("refuses to clear a volume a build uses, and removes it once the build has ended", async () => {
    await buildCaches.take(INSTANCE_ID, "shop");
    await expect(buildCaches.clear("shop")).rejects.toBeInstanceOf(RunEnvironmentSettingRefused);
    expect(await runtime.volumeExists(volumeOf("shop"))).toBe(true);

    buildCaches.giveBack(INSTANCE_ID);
    expect(await buildCaches.clear("shop")).toMatchObject({ exists: false });
    expect(await runtime.volumeExists(volumeOf("shop"))).toBe(false);
  });

  it("answers in words a volume the runtime won't remove", async () => {
    await runtime.createVolume(
      volumeOf("shop"),
      buildCacheLabels(testbed.folders.instance, "shop"),
    );
    runtime.failing.add("remove volumes");

    await expect(buildCaches.clear("shop")).rejects.toMatchObject({
      reasons: ["The volumes couldn't be removed."],
    });
  });

  it("sweeps the volumes of Projects gone alone, never one only labelled as a build cache", async () => {
    const { instance } = testbed.folders;
    const lookalike = `office-${instance}-task_cache`;
    await runtime.createVolume(volumeOf("shop"), buildCacheLabels(instance, "shop"));
    await runtime.createVolume(volumeOf("gone"), buildCacheLabels(instance, "gone"));
    await runtime.createVolume(volumeOf("gone-too"), buildCacheLabels(instance, "gone-too"));
    await runtime.createVolume(lookalike, buildCacheLabels(instance, "gone"));
    runtime.failing.add("remove volumes");

    await buildCaches.sweep();
    expect(await runtime.volumeExists(volumeOf("gone-too"))).toBe(false);

    await buildCaches.sweep();
    expect(await runtime.volumeExists(volumeOf("gone"))).toBe(false);
    expect(await runtime.volumeExists(volumeOf("shop"))).toBe(true);
    expect(await runtime.volumeExists(lookalike)).toBe(true);
  });
});
