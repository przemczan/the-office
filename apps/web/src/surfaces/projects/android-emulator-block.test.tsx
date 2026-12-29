import type { AndroidEmulatorWorkstation, Project } from "@the-office/contracts";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { READY_WORKSTATION } from "../../shell/devices/emulator-workstation.fixtures.ts";
import {
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { AndroidEmulatorBlock } from "./android-emulator-block.tsx";
import { VERSION_HINT } from "./android-emulator-words.ts";
import { PROJECT as SOME_PROJECT } from "./engine-block.fixtures.tsx";

// jsdom has no ResizeObserver; the select's list only needs it to exist.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});
afterEach(closePage);

const PROJECT: Project = {
  ...SOME_PROJECT,
  runEnvironment: "on",
  features: { ...SOME_PROJECT.features, "connected-devices": true },
};
const SWITCHED_OFF = { ...PROJECT.features, "connected-devices": false };
const CHANGE = `PUT /api/projects/${PROJECT.id}/android-version`;

function serving(workstation: AndroidEmulatorWorkstation = READY_WORKSTATION): Sent[] {
  return stubService({
    "GET /api/android-emulators/workstation": () => ({ status: 200, body: workstation }),
    [CHANGE]: (body) => ({ status: 200, body: { ...PROJECT, ...(body as object) } }),
  });
}

async function cardOf(project: Project = PROJECT): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": () => <AndroidEmulatorBlock project={project} /> });
  await until(() => expect(page.querySelector('[role="combobox"]')).not.toBeNull());
  return page;
}

function select(page: HTMLElement): HTMLButtonElement {
  return page.querySelector<HTMLButtonElement>('[role="combobox"]')!;
}

function choices(page: HTMLElement): HTMLElement[] {
  act(() => select(page).click());
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

describe("the Android emulator card", () => {
  it("offers Newest installed, with what it is now, then each installed version", async () => {
    serving();
    const page = await cardOf();

    expect(shownText(select(page))).toBe("Newest installed");
    expect(shownText(page)).toContain(
      `A Task of ${PROJECT.name} can start a clean Android phone on the workstation, from its Devices or by its Agent.`,
    );
    expect(shownText(page)).toContain(VERSION_HINT);
    expect(shownText(page)).toContain("Saves as you change it");
    expect(page.querySelector('a[href^="/settings"]')).toBeNull();
    expect(choices(page).map(shownText)).toEqual([
      "Newest installedAPI 37.2 · Google APIs",
      "API 37.2 · Google APIs",
      "API 36 · Google APIs",
    ]);
  });

  it.each([
    {
      from: null,
      pick: 2,
      saves: "API 36 · Google APIs",
      toast: "API 36 · Google APIs",
    },
    { from: "API 36 · Google APIs", pick: 0, saves: null, toast: "the newest version" },
  ])("saves the version chosen at once: $toast", async ({ from, pick, saves, toast }) => {
    const sent = serving();
    const page = await cardOf({ ...PROJECT, androidVersion: from });

    const picked = choices(page)[pick]!;
    act(() => picked.click());

    await until(() =>
      expect(shownText(document.body)).toContain(
        `${PROJECT.name}'s emulators run ${toast} from the next start.`,
      ),
    );
    expect(sent.find(({ request }) => request === CHANGE)?.body).toEqual({ androidVersion: saves });
  });

  it("keeps a chosen version that is gone, marked, and warns", async () => {
    serving();
    const page = await cardOf({ ...PROJECT, androidVersion: "API 34 · Google APIs" });

    expect(shownText(select(page))).toBe("API 34 · Google APIs · not installed");
    expect(select(page).disabled).toBe(false);
    expect(shownText(page)).toContain(
      "API 34 · Google APIs isn't installed on this workstation any more. Choose another.",
    );
  });

  it("says what else the workstation lacks, linked to Settings, with a version still to choose", async () => {
    const noKvm = "This workstation can't run an emulator: /dev/kvm is missing.";
    serving({
      ...READY_WORKSTATION,
      version: null,
      missing: noKvm,
      checks: [
        ...READY_WORKSTATION.checks.slice(0, 3),
        { what: "virtualization", found: null, missing: noKvm },
      ],
    });
    const page = await cardOf();

    expect(shownText(page)).toContain(noKvm);
    expect(page.querySelector('a[href="/settings/office-limits?tab=services"]')).not.toBeNull();
    expect(select(page).disabled).toBe(false);
  });

  it("greys the select when no version is found", async () => {
    const none = "No Android version is installed at /opt/android-sdk.";
    serving({
      ...READY_WORKSTATION,
      version: null,
      missing: none,
      versions: [],
      checks: [{ what: "versions", found: null, missing: none }],
    });
    const page = await cardOf();

    expect(select(page).disabled).toBe(true);
    expect(shownText(page)).toContain(none);
  });

  it("greys the select while Run environment isn't On, saying so", async () => {
    serving();
    const page = await cardOf({ ...PROJECT, runEnvironment: "off", features: SWITCHED_OFF });

    expect(select(page).disabled).toBe(true);
    expect(shownText(page)).toContain(
      "Needs Run environment On: a Task's commands reach the emulator from there.",
    );
  });

  it("isn't shown while Connected devices are switched off", async () => {
    serving();
    const project = { ...PROJECT, features: SWITCHED_OFF };
    const { page } = await openPage("/", { "/": () => <AndroidEmulatorBlock project={project} /> });

    expect(shownText(page)).toBe("");
  });
});
