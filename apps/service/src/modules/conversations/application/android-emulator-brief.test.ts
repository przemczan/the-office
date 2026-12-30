import { describe, expect, it } from "vitest";
import { authorityInEffect, type AuthorityInEffect } from "../../people/index.js";
import { defaultPromptTexts } from "../../prompt-templates/index.js";
import type { Brief } from "../domain/brief.js";
import { CONVERSATIONS_PROMPT_TEMPLATES } from "../domain/conversations-prompt-templates.js";
import { BriefAndroidEmulatorRegistry } from "./brief-android-emulator-registry.js";
import { StageThreads } from "./stage-threads.js";
import { madeWithStandIns } from "./stand-in-dependencies.fixtures.js";

const PROMPTS = defaultPromptTexts(CONVERSATIONS_PROMPT_TEMPLATES);
const BRIEF: Brief = { text: "## The Task\n\nExport the report.", tokens: 10 };

async function stageBrief(
  registry: BriefAndroidEmulatorRegistry,
  authority: AuthorityInEffect = authorityInEffect("developer", {}),
  run: "anything" | "project-commands" = "anything",
): Promise<Brief> {
  const threads = madeWithStandIns(StageThreads, [
    [BriefAndroidEmulatorRegistry, registry],
  ]) as unknown as {
    withOtherModulesParts(
      prompts: typeof PROMPTS,
      brief: Brief,
      request: unknown,
      authority: AuthorityInEffect,
    ): Promise<Brief>;
  };
  const request = {
    home: { kind: "task", taskId: "task-1" },
    roleKey: "developer",
    session: { profile: { run: { kind: run } } },
  };
  return threads.withOtherModulesParts(PROMPTS, BRIEF, request, authority);
}

function registryAnswering(couldStart: boolean): BriefAndroidEmulatorRegistry {
  const registry = new BriefAndroidEmulatorRegistry();
  registry.register({ couldStartFor: () => Promise.resolve(couldStart) });
  return registry;
}

describe("the Android emulator in an Agent Stage's Brief", () => {
  it("says how to use one where one could start", async () => {
    const { text } = await stageBrief(registryAnswering(true));

    for (const tool of [
      "start_android_emulator",
      "take_emulator_screenshot",
      "record_emulator_screen",
      "shut_down_android_emulator",
    ]) {
      expect(text).toContain(tool);
    }
    expect(text).toContain("adb install");
    expect(text).not.toContain("only the Project's own commands");
  });

  it("doesn't point a person who may run only the Project's commands at adb", async () => {
    const { text } = await stageBrief(
      registryAnswering(true),
      authorityInEffect("reviewer", {}),
      "project-commands",
    );

    expect(text).toContain("start_android_emulator");
    expect(text).toContain("You may run only the Project's own commands, so not adb");
    expect(text).not.toContain("adb install");
  });

  it("is left out where none could start, or nothing is registered", async () => {
    expect(await stageBrief(registryAnswering(false))).toBe(BRIEF);
    expect(await stageBrief(new BriefAndroidEmulatorRegistry())).toBe(BRIEF);
  });

  it("is left out where the person's Android emulators is Never", async () => {
    const never = authorityInEffect("developer", { androidEmulators: { kind: "never" } });

    expect(await stageBrief(registryAnswering(true), never)).toBe(BRIEF);
  });
});
