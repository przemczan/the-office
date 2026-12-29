import { DEFAULT_TEST_INSTANCE_SETTINGS } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import { READY_WORKSTATION } from "../../../shell/devices/emulator-workstation.fixtures.ts";
import { AtOnceCard, AtOnceTab } from "./at-once-tab.tsx";

afterEach(closePage);

const LIMITS = {
  runEnvironmentsAtOnce: 2,
  cpuLimit: "automatic",
  fixedCpus: 4,
  memoryMegabytes: 4096,
  processes: 1024,
  hostCores: 8,
  automatic: { checksCpus: 6, otherServicesCpus: 2 },
};

function answers(more: Answers = {}): Answers {
  return {
    "GET /api/settings/office-wide-limit": () => ({ status: 200, body: { officeWideLimit: 2 } }),
    "GET /api/settings/run-environments": () => ({ status: 200, body: LIMITS }),
    "PUT /api/settings/run-environments": (body) => ({
      status: 200,
      body: { ...LIMITS, ...(body as object) },
    }),
    "GET /api/settings/test-instances": () => ({
      status: 200,
      body: DEFAULT_TEST_INSTANCE_SETTINGS,
    }),
    "PUT /api/settings/test-instances": (body) => ({ status: 200, body }),
    "GET /api/settings/actions": () => ({ status: 200, body: { actionsAtOnce: 2 } }),
    "PUT /api/settings/actions": (body) => ({ status: 200, body }),
    "GET /api/settings/android-emulators": () => ({
      status: 200,
      body: { emulatorsAtOnce: 2, idleMinutes: 20 },
    }),
    "PUT /api/settings/android-emulators": (body) => ({ status: 200, body }),
    "GET /api/android-emulators/in-use": () => ({ status: 200, body: { inUse: 1, waiting: 0 } }),
    "GET /api/android-emulators/workstation": () => ({ status: 200, body: READY_WORKSTATION }),
    "GET /api/run-environments/in-use": () => ({ status: 200, body: { inUse: 1 } }),
    "GET /api/test-instances/in-use": () => ({ status: 200, body: { inUse: 0 } }),
    "GET /api/action-runs/in-use": () => ({ status: 200, body: { inUse: 2 } }),
    ...more,
  };
}

function shownValue(page: HTMLElement, label: string): string | null | undefined {
  return page.querySelector(`output[aria-label="${label}"]`)?.textContent;
}

async function shown(): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": AtOnceCard });
  await until(() => expect(shownValue(page, "Actions at once")).toBe("2"));
  await until(() => expect(page.textContent).toContain("2 of 2running"));
  return page;
}

describe("Settings › Office limits' At once card", () => {
  it("shows each limit beside how many are in use, amber near the limit", async () => {
    stubService(answers());
    const page = await shown();

    expect(page.textContent).toContain("1 of 2running");
    expect(page.querySelectorAll(".limit-use[data-near]")).toHaveLength(1);
    expect(page.textContent).toContain("Saves as you change it");
  });

  it("saves Actions at once at each step", async () => {
    const sent = stubService(answers());
    const page = await shown();

    act(() => buttonNamed(page, "Raise Actions at once")?.click());

    await until(() => expect(shownValue(page, "Actions at once")).toBe("3"));
    expect(sent.find(({ request }) => request === "PUT /api/settings/actions")?.body).toEqual({
      actionsAtOnce: 3,
    });
  });

  it("saves Run environments at once with the rest of the set as read", async () => {
    const sent = stubService(answers());
    const page = await shown();

    act(() => buttonNamed(page, "Lower run environments at once")?.click());

    await until(() =>
      expect(
        sent.find(({ request }) => request === "PUT /api/settings/run-environments")?.body,
      ).toEqual({
        runEnvironmentsAtOnce: 1,
        cpuLimit: "automatic",
        fixedCpus: 4,
        memoryMegabytes: 4096,
        processes: 1024,
      }),
    );
    await until(() =>
      expect(page.textContent).toContain("Fewer run environments than running Tasks"),
    );
    expect(page.textContent).toContain("Running Tasks past 1 wait on their checks");
  });

  it("saves Test instances at once with the rest of the set as read", async () => {
    const sent = stubService(answers());
    const page = await shown();

    act(() => buttonNamed(page, "Raise test instances at once")?.click());

    await until(() =>
      expect(
        sent.find(({ request }) => request === "PUT /api/settings/test-instances")?.body,
      ).toEqual({
        ...DEFAULT_TEST_INSTANCE_SETTINGS,
        testInstancesAtOnce: DEFAULT_TEST_INSTANCE_SETTINGS.testInstancesAtOnce + 1,
      }),
    );
  });

  it("saves Android emulators at once with their Idle time as read", async () => {
    const sent = stubService(answers());
    const page = await shown();
    await until(() => expect(shownValue(page, "Android emulators at once")).toBe("2"));
    await until(() =>
      expect(page.textContent).toContain(
        "Each takes about 5.5 GB of this computer's 18 GB of memory. A Task past them waits its turn. Lowering it shuts none down.",
      ),
    );
    expect(page.textContent).not.toContain("hasn't the memory");

    act(() => buttonNamed(page, "Raise Android emulators at once")?.click());

    await until(() => expect(shownValue(page, "Android emulators at once")).toBe("3"));
    expect(
      sent.find(({ request }) => request === "PUT /api/settings/android-emulators")?.body,
    ).toEqual({ emulatorsAtOnce: 3, idleMinutes: 20 });
  });

  it("warns when the emulators would need more than all the memory", async () => {
    stubService(
      answers({
        "GET /api/settings/android-emulators": () => ({
          status: 200,
          body: { emulatorsAtOnce: 4, idleMinutes: 15 },
        }),
      }),
    );
    const page = await shown();

    await until(() =>
      expect(page.textContent).toContain("This computer hasn't the memory for 4 emulators"),
    );
    expect(page.textContent).toContain(
      "They need 22 GB, and it has 18 GB: the last ones would always wait.",
    );
  });

  it("warns when even one emulator would need more than all the memory", async () => {
    stubService(
      answers({
        "GET /api/settings/android-emulators": () => ({
          status: 200,
          body: { emulatorsAtOnce: 1, idleMinutes: 15 },
        }),
        "GET /api/android-emulators/workstation": () => ({
          status: 200,
          body: { ...READY_WORKSTATION, memoryGb: 4 },
        }),
      }),
    );
    const page = await shown();

    await until(() =>
      expect(page.textContent).toContain("This computer hasn't the memory for 1 emulator"),
    );
    expect(page.textContent).toContain(
      "It needs 5.5 GB, and this computer has 4 GB: it would always wait.",
    );
  });

  it("says how many emulators wait, and lists them last In use", async () => {
    stubService(
      answers({
        "GET /api/android-emulators/in-use": () => ({
          status: 200,
          body: { inUse: 2, waiting: 1 },
        }),
      }),
    );
    const { page } = await openPage("/", { "/": AtOnceTab });

    await until(() => expect(page.textContent).toContain("2 of 2running · 1 waiting"));
    const last = [...page.querySelectorAll("aside .limits-now-line")].at(-1);
    expect(last?.textContent).toBe(
      "Android emulators2 of 2Starting, Connected or waiting for the run environment.",
    );
  });

  it("shows a refusal under the card", async () => {
    stubService(
      answers({
        "PUT /api/settings/actions": () => ({
          status: 400,
          body: { message: "Actions at once is a whole number from 1 to 6." },
        }),
      }),
    );
    const page = await shown();

    act(() => buttonNamed(page, "Lower Actions at once")?.click());

    await until(() =>
      expect(page.textContent).toContain("Actions at once is a whole number from 1 to 6."),
    );
  });
});
