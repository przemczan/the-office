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
import { AtOnceCard } from "./at-once-tab.tsx";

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
