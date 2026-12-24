import type { CiFailureSettings, Project } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { closePage, openPage, stubService, until, type Sent } from "../../shell/page.fixtures.tsx";
import { CiFailuresBlock } from "./ci-failures-block.tsx";
import { projectWith } from "./engine-block.fixtures.tsx";

const SAVE = "PUT /api/projects/shop/ci-failure-settings";
const CREATE_TASKS = "Failed CI runs create Tasks";
const AUTO_MODE = "Those Tasks have Auto mode on";
const NO_CODE_HOST = "CI runs need a code host The Office reads.";

afterEach(closePage);

async function openBlock(
  ciFailureSettings: CiFailureSettings,
  codeHost: string | null = "GitHub",
): Promise<{ readonly page: HTMLElement; readonly sent: Sent[] }> {
  const project: Project = { ...projectWith({}), ciFailureSettings, codeHost };
  const sent = stubService({
    [SAVE]: (body) => ({
      status: 200,
      body: { ...project, ciFailureSettings: body },
    }),
  });
  const { page } = await openPage("/", { "/": () => <CiFailuresBlock project={project} /> });
  return { page, sent };
}

function switchIn(page: HTMLElement, group: string): HTMLElement {
  const found = page.querySelector(`[role="group"][aria-label="${group}"] [role="switch"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`No switch in ${group}.`);
  return found;
}

const isDisabled = (page: HTMLElement, group: string): boolean =>
  switchIn(page, group).tabIndex === -1;

const savedIn = (sent: readonly Sent[]): unknown[] =>
  sent.filter(({ request }) => request === SAVE).map(({ body }) => body);

describe("the CI section", () => {
  it("switches failed CI runs creating Tasks on, with Auto mode held off until then", async () => {
    const { page, sent } = await openBlock({ createTasks: false, autoMode: false });

    expect(page.textContent).not.toContain(NO_CODE_HOST);
    expect(isDisabled(page, AUTO_MODE)).toBe(true);
    act(() => switchIn(page, AUTO_MODE).click());
    act(() => switchIn(page, CREATE_TASKS).click());

    await until(() => expect(savedIn(sent)).toEqual([{ createTasks: true, autoMode: false }]));
  });

  it("switches Auto mode on for those Tasks", async () => {
    const { page, sent } = await openBlock({ createTasks: true, autoMode: false });

    act(() => switchIn(page, AUTO_MODE).click());

    await until(() => expect(savedIn(sent)).toEqual([{ createTasks: true, autoMode: true }]));
  });

  it("switches Auto mode off with the Tasks", async () => {
    const { page, sent } = await openBlock({ createTasks: true, autoMode: true });

    act(() => switchIn(page, CREATE_TASKS).click());

    await until(() => expect(savedIn(sent)).toEqual([{ createTasks: false, autoMode: false }]));
  });

  it("says a Project on no code host has no CI runs, and can't be switched on", async () => {
    const { page } = await openBlock({ createTasks: false, autoMode: false }, null);

    expect(page.textContent).toContain(NO_CODE_HOST);
    expect(isDisabled(page, CREATE_TASKS)).toBe(true);
    expect(isDisabled(page, AUTO_MODE)).toBe(true);
  });

  it("can still be switched off on no code host", async () => {
    const { page, sent } = await openBlock({ createTasks: true, autoMode: false }, null);

    expect(isDisabled(page, AUTO_MODE)).toBe(true);
    act(() => switchIn(page, CREATE_TASKS).click());

    await until(() => expect(savedIn(sent)).toEqual([{ createTasks: false, autoMode: false }]));
  });
});
