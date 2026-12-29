import type { Project, ProjectSharedCache, SharedCacheSetting } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonWith, pressed, PROJECT, rendered, serving } from "./off-board-task.fixtures.tsx";
import { SharedCacheBlock } from "./shared-cache-block.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const WITH_COMMANDS: Project = {
  ...PROJECT,
  runEnvironment: "on",
  commands: [
    {
      key: "warm-gradle",
      name: "Warm Gradle",
      kind: "build",
      commandLine: "./gradlew check",
      rerunCommandLine: "",
    },
  ],
};

const NEVER_FILLED: ProjectSharedCache = {
  setting: { commandKey: null, commandsBefore: [], files: [] },
  contents: null,
  fill: { state: "none" },
  lastFailure: null,
};

const CHOSEN: SharedCacheSetting = {
  commandKey: "warm-gradle",
  commandsBefore: ["install"],
  files: ["gradle/libs.versions.toml"],
};

const FILLED: ProjectSharedCache = {
  ...NEVER_FILLED,
  setting: CHOSEN,
  contents: {
    filledAt: "2026-12-01T10:00:00.000Z",
    commit: "0123456789abcdef0123456789abcdef01234567",
    sizeBytes: 1_341_000_000,
    volumes: ["gradle-home", "konan-home"],
  },
};

/** Serves the Shared cache, answering a save with what was sent and Fill now and Clear as given. */
function servingSharedCache(
  sharedCache: ProjectSharedCache,
  answers: { readonly fill?: ProjectSharedCache; readonly clear?: ProjectSharedCache } = {},
) {
  return serving((url, request) => {
    if (url.endsWith("/shared-cache/fill")) return answers.fill;
    if (url.endsWith("/shared-cache/clear")) return answers.clear;
    if (request?.method === "PUT") return JSON.parse(String(request.body));
    return sharedCache;
  });
}

function changed(field: HTMLSelectElement | HTMLTextAreaElement, value: string): void {
  act(() => {
    const prototype =
      field instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(
      new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
  });
}

function needed<T>(found: T | null | undefined): T {
  if (found === null || found === undefined) throw new Error("Not on the page.");
  return found;
}

describe("the Project page's Shared cache block", () => {
  it("saves the command and the files, and offers no fill until they are saved", async () => {
    const fetched = servingSharedCache(NEVER_FILLED);
    const { page, queryClient } = await rendered(<SharedCacheBlock project={WITH_COMMANDS} />);
    expect(page.textContent).toContain("Empty: new Tasks start with empty caches");
    expect(needed(buttonWith(page, "Fill now")).disabled).toBe(true);
    expect(needed(buttonWith(page, "Clear")).disabled).toBe(true);

    changed(needed(page.querySelector("select")), "warm-gradle");
    changed(needed(page.querySelector("textarea")), " gradle/libs.versions.toml \n\n");
    expect(needed(buttonWith(page, "Fill now")).title).toBe("Save or undo your changes first.");
    await pressed(needed(buttonWith(page, "Save")), queryClient);

    const put = needed(fetched.mock.calls.find(([, request]) => request?.method === "PUT"));
    expect(put[0]).toBe("/api/projects/admin-panel/shared-cache");
    expect(JSON.parse(String(put[1]?.body))).toEqual({
      commandKey: "warm-gradle",
      commandsBefore: [],
      files: ["gradle/libs.versions.toml"],
    });
  });

  it("shows what it holds, and that a fill asked for waits", async () => {
    servingSharedCache(FILLED, { fill: { ...FILLED, fill: { state: "waiting" } } });
    const { page, queryClient } = await rendered(<SharedCacheBlock project={WITH_COMMANDS} />);
    expect(page.textContent).toContain("1.3 GB (gradle-home, konan-home), filled 1 Dec");
    expect(page.textContent).toContain("from 0123456789ab.");
    await pressed(needed(buttonWith(page, "Fill now")), queryClient);
    expect(page.textContent).toContain("Waiting: starts once no Stage needs the run environment");
  });

  it("shows why the last fill failed, with its output, and that the old one is still used", async () => {
    servingSharedCache({
      ...FILLED,
      lastFailure: {
        failedAt: "2026-12-02T10:00:00.000Z",
        because: "warm-gradle failed with exit code 1.",
        output: "Could not resolve com.example:gone:1.0",
      },
    });
    const { page } = await rendered(<SharedCacheBlock project={WITH_COMMANDS} />);
    expect(page.textContent).toContain("warm-gradle failed with exit code 1.");
    expect(page.textContent).toContain("Tasks go on with what it held before.");
    expect(page.querySelector("pre")?.textContent).toBe("Could not resolve com.example:gone:1.0");
  });

  it("clears only once confirmed", async () => {
    const fetched = servingSharedCache(FILLED, { clear: { ...FILLED, contents: null } });
    const { page, queryClient } = await rendered(<SharedCacheBlock project={WITH_COMMANDS} />);
    act(() => needed(buttonWith(page, "Clear")).click());
    const posts = () => fetched.mock.calls.filter(([, request]) => request?.method === "POST");
    expect(posts()).toHaveLength(0);
    const dialog = needed(document.querySelector<HTMLElement>('[role="dialog"]'));
    expect(dialog.textContent).toContain("Tasks that already have their own copy keep it.");
    await pressed(needed(buttonWith(dialog, "Clear")), queryClient);
    expect(posts().map(([url]) => url)).toEqual(["/api/projects/admin-panel/shared-cache/clear"]);
    expect(page.textContent).toContain("Empty: new Tasks start with empty caches");
  });

  it("offers Clear but no fill while Run environment is Off", async () => {
    servingSharedCache(FILLED);
    const off: Project = { ...WITH_COMMANDS, runEnvironment: "off" };
    const { page } = await rendered(<SharedCacheBlock project={off} />);
    const fillNow = needed(buttonWith(page, "Fill now"));
    expect(fillNow.disabled).toBe(true);
    expect(fillNow.title).toBe("It is filled only while Run environment is On.");
    expect(needed(buttonWith(page, "Clear")).disabled).toBe(false);
  });

  it("flags a chosen command the Project no longer has", async () => {
    servingSharedCache(FILLED);
    const { page } = await rendered(<SharedCacheBlock project={{ ...PROJECT, commands: [] }} />);
    expect(page.querySelector("select")?.value).toBe("warm-gradle");
    expect(page.textContent).toContain("warm-gradle isn't one of the Project's commands anymore.");
  });
});
