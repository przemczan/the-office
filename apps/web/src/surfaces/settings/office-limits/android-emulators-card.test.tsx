import type { AndroidEmulatorWorkstation } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { READY_WORKSTATION } from "../../../shell/devices/emulator-workstation.fixtures.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Sent,
} from "../../../shell/page.fixtures.tsx";
import { AndroidEmulatorsCard } from "./android-emulators-card.tsx";

afterEach(closePage);

function serving(workstation: AndroidEmulatorWorkstation): Sent[] {
  return stubService({
    "GET /api/settings/android-emulators": () => ({
      status: 200,
      body: { emulatorsAtOnce: 2, idleMinutes: 15 },
    }),
    "PUT /api/settings/android-emulators": (body) => ({ status: 200, body }),
    "GET /api/android-emulators/workstation": () => ({ status: 200, body: workstation }),
  });
}

/** Each line of On this computer: how it stands and its words. */
function linesOf(page: HTMLElement): (readonly [string | null, string | null])[] {
  return [...page.querySelectorAll(".workstation-check")].map(
    (line) => [line.getAttribute("data-state"), line.textContent] as const,
  );
}

async function shown(): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": AndroidEmulatorsCard });
  await until(() => expect(linesOf(page)).not.toEqual([]));
  return page;
}

describe("Settings › Office limits' Android emulators card", () => {
  it("shows what this computer has, Ready", async () => {
    serving(READY_WORKSTATION);
    const page = await shown();

    expect(linesOf(page)).toEqual([
      ["found", "Android SDK/opt/android-sdk"],
      ["found", "Emulator37.3.10"],
      ["found", "Android versionsAPI 37.2 · Google APIsAPI 36 · Google APIs"],
      ["found", "Virtualization/dev/kvm"],
      ["found", "The emulator's guardpasta and nft"],
    ]);
    expect(page.textContent).toContain("Ready");
    expect(page.textContent).toContain("Saves as you change it");
  });

  it("saves the Idle time by 5 minutes with Android emulators at once as read", async () => {
    const sent = serving(READY_WORKSTATION);
    const page = await shown();
    await until(() => expect(page.querySelector("output")?.textContent).toBe("15 min"));

    act(() => buttonNamed(page, "Raise the Android emulators' Idle time")?.click());

    await until(() => expect(page.querySelector("output")?.textContent).toBe("20 min"));
    expect(
      sent.find(({ request }) => request === "PUT /api/settings/android-emulators")?.body,
    ).toEqual({ emulatorsAtOnce: 2, idleMinutes: 20 });
  });

  it("says what is missing and what wasn't looked for because of it", async () => {
    const noSdk = "No Android SDK was found on this workstation.";
    serving({
      ...READY_WORKSTATION,
      version: null,
      missing: noSdk,
      versions: [],
      checks: [
        { what: "sdk", found: null, missing: noSdk },
        { what: "emulator", found: null, missing: null },
        { what: "versions", found: null, missing: null },
        ...READY_WORKSTATION.checks.slice(3),
      ],
    });
    const page = await shown();

    expect(linesOf(page).slice(0, 3)).toEqual([
      ["missing", `Android SDK${noSdk}`],
      ["not-looked-for", "EmulatorNot looked for yet."],
      ["not-looked-for", "Android versionsNot looked for yet."],
    ]);
    expect(page.textContent).toContain("Something is missing");
    expect(page.textContent).not.toContain("Ready");
  });

  it("shows only that it can't run one yet on a Docker Compose install", async () => {
    const compose = "An Office installed with Docker Compose can't run an Android emulator yet.";
    serving({
      ...READY_WORKSTATION,
      version: null,
      missing: compose,
      versions: [],
      checks: [{ what: "installation", found: null, missing: compose }],
    });
    const page = await shown();

    expect(linesOf(page)).toEqual([["missing", compose]]);
    expect(page.textContent).not.toContain("Idle time");
  });
});
