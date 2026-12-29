import type { Project, ProjectBuildCache, ProjectTestInstances } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildCacheBlock } from "./build-cache-block.tsx";
import { buttonWith, pressed, PROJECT, rendered } from "./off-board-task.fixtures.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const ON: Project = { ...PROJECT, runEnvironment: "on" };
const TEST_INSTANCES: ProjectTestInstances = {
  runEnvironmentOn: true,
  targets: [
    {
      key: "app",
      name: "Android app",
      kind: "build-to-install",
      entryPoint: { kind: "gradle-task", task: "assembleDebug", arguments: [] },
      installs: null,
    },
  ],
  branches: [],
  initiatives: [],
};

/** Serves the build cache, or its refusal in the words given, and an empty one once cleared. */
function servingBuildCache(buildCache: ProjectBuildCache | string) {
  const fetched = vi.fn<(url: string, request?: RequestInit) => Promise<Response>>((url) => {
    if (url.endsWith("/test-instances")) return Promise.resolve(Response.json(TEST_INSTANCES));
    if (url.endsWith("/clear"))
      return Promise.resolve(Response.json({ exists: false, sizeBytes: null }));
    return Promise.resolve(
      typeof buildCache === "string"
        ? Response.json({ message: buildCache, reasons: [buildCache] }, { status: 422 })
        : Response.json(buildCache),
    );
  });
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

function needed<T>(found: T | null | undefined): T {
  if (found === null || found === undefined) throw new Error("Not on the page.");
  return found;
}

describe("the Project page's Build cache volume block", () => {
  it("shows nothing for a Project with no volume", async () => {
    servingBuildCache({ exists: false, sizeBytes: null });
    const { page } = await rendered(<BuildCacheBlock project={ON} />);
    expect(page.textContent).not.toContain("Build cache volume");
  });

  it("shows its size and clears it once the user confirmed that the signing key goes", async () => {
    const fetched = servingBuildCache({ exists: true, sizeBytes: 2_400_000_000 });
    const { page, queryClient } = await rendered(<BuildCacheBlock project={ON} />);
    expect(page.textContent).toContain("2.4 GB");

    act(() => needed(buttonWith(page, "Clear")).click());
    const posts = () => fetched.mock.calls.filter(([, request]) => request?.method === "POST");
    expect(posts()).toHaveLength(0);
    const dialog = needed(document.querySelector<HTMLElement>('[role="dialog"]'));
    expect(dialog.textContent).toContain("The Android debug signing key goes with it");
    await pressed(needed(buttonWith(dialog, "Clear")), queryClient);

    expect(posts().map(([url]) => url)).toEqual(["/api/projects/admin-panel/build-cache/clear"]);
    expect(page.textContent).not.toContain("2.4 GB");
  });

  it("says when its size can't be read yet, and still clears it", async () => {
    servingBuildCache({ exists: true, sizeBytes: null });
    const { page } = await rendered(<BuildCacheBlock project={ON} />);
    expect(page.textContent).toContain("Can't be read until");
    expect(needed(buttonWith(page, "Clear")).disabled).toBe(false);
  });

  it("says why it wasn't read only where a build would make one", async () => {
    servingBuildCache("Docker isn't running.");
    const { page } = await rendered(<BuildCacheBlock project={ON} />);
    expect(page.textContent).toContain("Docker isn't running.");

    document.body.innerHTML = "";
    const off = await rendered(<BuildCacheBlock project={PROJECT} />);
    expect(off.page.textContent).not.toContain("Docker isn't running.");
  });
});
