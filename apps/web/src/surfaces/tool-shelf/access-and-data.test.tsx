import type { ShelfTool, ShelfToolData, ShelfToolDataCopy } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
} from "../../shell/page.fixtures.tsx";
import { AccessTab } from "./access-tab.tsx";
import { DataTab } from "./data-tab.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { CTO_ROLE, TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";
import { VersionsTab } from "./versions-tab.tsx";

afterEach(() => {
  closePage();
  vi.restoreAllMocks();
});

const PATH = `/api/shelf-tools/${TOOL_ID}`;

/** Version 6 in use keeps its data in a second shape; a copy from before it is kept. */
const NEW_SHAPE: ShelfTool = {
  ...TOOL,
  versionInUse: 6,
  versions: [toolVersion(6, 2), toolVersion(5), toolVersion(4)],
};
const COPY: ShelfToolDataCopy = {
  id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01",
  before: { kind: "version", version: 6 },
  takenAt: "2026-12-18T09:40:00.000Z",
  keptUntil: "2027-01-17T09:40:00.000Z",
  dataFormat: 1,
  values: 5,
  bytes: 1024,
};
const NEWER_COPY: ShelfToolDataCopy = {
  ...COPY,
  id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c02",
  before: { kind: "clear" },
  dataFormat: 2,
};
const DATA: ShelfToolData = {
  dataFormat: 2,
  values: 48,
  bytes: 1024 * 1024,
  changedAt: "2026-12-26T10:00:00.000Z",
  copies: [NEWER_COPY, COPY],
};

const opened = (tool: ShelfTool, tab: ReactNode) =>
  openPage("/", { "/": () => <OpenToolContext value={tool}>{tab}</OpenToolContext> });

async function press(scope: ParentNode | undefined, name: string): Promise<void> {
  const button = scope && buttonNamed(scope, name);
  if (!button) throw new Error(`There is no button named ${name}.`);
  await act(async () => button.click());
}

function rowWith(page: ParentNode, words: string): Element | undefined {
  return [...page.querySelectorAll("li")].find((row) => row.textContent?.includes(words));
}

const dialog = (): Element => {
  const open = document.querySelector('[role="dialog"]');
  if (open === null) throw new Error("No window is open.");
  return open;
};

const asks = (setting: "off" | "allowed"): ShelfTool => ({
  ...TOOL,
  access: [
    {
      key: "reach-home-network",
      reason: "Reads <b>the meter</b>.",
      setting,
      projects: null,
      installedApps: null,
      people: null,
      givenBy: null,
    },
  ],
});

const givenBy = (roleKey: string | null, setting: "off" | "allowed" = "allowed"): ShelfTool => ({
  ...TOOL,
  access: asks(setting).access.map((row) => ({
    ...row,
    givenBy: { roleKey, user: "Ann", at: "2025-12-24T10:00:00" },
  })),
});

const useVersion = async (data: ShelfToolData, version: number) => {
  const using = {
    ...NEW_SHAPE,
    access: [
      {
        key: "reach-home-network",
        reason: "Reads the meter.",
        setting: "allowed",
        projects: null,
        installedApps: null,
        people: null,
        givenBy: null,
      },
    ] as const,
  };
  const answer = () => ({ status: 200, body: using });
  const sent = stubService({
    [`GET ${PATH}/data`]: () => ({ status: 200, body: data }),
    [`PUT ${PATH}/version-in-use`]: answer,
    [`POST ${PATH}/versions/${version}/use-reviewed`]: answer,
  });
  const { page } = await opened({ ...using, access: [...using.access] }, <VersionsTab />);
  await until(() => expect(sent).toHaveLength(1));
  await press(rowWith(page, `Change ${version}`), "Use this version");
  return { page, changes: () => sent.filter(({ request }) => !request.startsWith("GET")) };
};

describe("the Access tab", () => {
  it("says a tool that doesn't ask for the home network can't reach it", async () => {
    stubService({});
    const { page } = await opened(TOOL, <AccessTab />);

    expect(page.textContent).toContain("Version 1 doesn't ask for your home network");
    expect(page.querySelector('[role="tablist"]')).toBeNull();
  });

  it("says who gave an access and when, naming a person in the row too", async () => {
    stubService({
      "GET /api/roles": () => ({
        status: 200,
        body: [CTO_ROLE],
      }),
    });
    const { page } = await opened(givenBy("cto"), <AccessTab />);
    await until(() => expect(page.textContent).toContain("Given by Andy, asked by Ann."));
    expect(page.querySelector('[aria-label="Given by Andy on 24 Dec 2025"]')).not.toBeNull();

    closePage();
    const { page: byUser } = await opened(givenBy(null), <AccessTab />);
    expect(byUser.querySelector('[aria-label="Given by Ann on 24 Dec 2025"]')).not.toBeNull();
    expect(byUser.textContent).not.toContain("asked by");

    closePage();
    const { page: off } = await opened(givenBy("cto", "off"), <AccessTab />);
    expect(off.querySelector('[aria-label^="Given by"]')).toBeNull();
  });

  it("allows the home network at once, with the tool's own reason and the warning", async () => {
    const sent = stubService({
      [`PUT ${PATH}/access`]: () => ({ status: 200, body: asks("allowed") }),
    });
    const { page } = await opened(asks("off"), <AccessTab />);
    expect(page.textContent).toContain("The tool says: Reads <b>the meter</b>.");
    expect(page.textContent).not.toContain("It can send anything it reads");

    await press(page, "Allowed");

    expect(sent).toEqual([
      {
        request: `PUT ${PATH}/access`,
        body: { version: TOOL.versionInUse, key: "reach-home-network", setting: "allowed" },
      },
    ]);
    closePage();
    const { page: allowed } = await opened(asks("allowed"), <AccessTab />);
    expect(allowed.textContent).toContain("It can send anything it reads anywhere on the internet");
  });
});

describe("the Data tab", () => {
  it("clears after asking, and brings back only a copy the version in use can read", async () => {
    const bringBack = `POST ${PATH}/data/copies/${COPY.id}/bring-back`;
    const sent = stubService({
      [`GET ${PATH}/data`]: () => ({ status: 200, body: DATA }),
      [`DELETE ${PATH}/data`]: () => ({ status: 204 }),
      [bringBack]: () => ({ status: 204 }),
    });
    const { page } = await opened({ ...NEW_SHAPE, versionInUse: 5 }, <DataTab />);
    await until(() => expect(page.textContent).toContain("1 MB of 20 MB"));
    expect(page.textContent).toContain("48 values, last changed");

    const tooNew = rowWith(page, "Before Clear");
    expect(tooNew && buttonNamed(tooNew, "Bring back")?.disabled).toBe(true);
    expect(tooNew?.textContent).toContain("Version 5 can't read it");

    await press(page, "Clear");
    expect(sent.map(({ request }) => request)).not.toContain(`DELETE ${PATH}/data`);
    await press(dialog(), "Clear");
    expect(sent.map(({ request }) => request)).toContain(`DELETE ${PATH}/data`);
    await until(() => expect(document.querySelector('[role="dialog"]')).toBeNull());

    await press(rowWith(page, "Before version 6"), "Bring back");
    await press(dialog(), "Bring back");
    expect(sent.map(({ request }) => request)).toContain(bringBack);
  });

  it("shows why a download was refused", async () => {
    const refusal = "Stop sharing this tab first.";
    stubService({
      [`GET ${PATH}/data`]: () => ({ status: 200, body: { ...DATA, copies: [] } }),
      [`GET ${PATH}/data/values`]: () => ({
        status: 422,
        body: { statusCode: 422, message: refusal, reasons: [refusal] },
      }),
    });
    const { page } = await opened(NEW_SHAPE, <DataTab />);
    await until(() => expect(page.textContent).toContain("No copies"));

    await press(page, "Download");

    await until(() => expect(page.textContent).toContain(refusal));
  });
});

describe("using an earlier version", () => {
  it("offers the newest copy it can read first, or the data as it is now", async () => {
    const { page, changes } = await useVersion(DATA, 5);
    expect(rowWith(page, "Saved data changed shape here")?.textContent).toContain("kept until");
    const choices = [...dialog().querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(choices.map(({ checked }) => checked)).toEqual([true, false]);
    expect(shownText(dialog())).toContain("The copy from before version 6");

    await act(async () => choices[1]?.click());
    await act(async () => choices[0]?.click());
    await press(dialog(), "Use version 5");

    expect(changes()).toEqual([
      { request: `POST ${PATH}/versions/5/use-reviewed`, body: { data: { copyId: COPY.id } } },
    ]);
  });

  it("starts with the present data when no copy it can read is kept, and says so", async () => {
    const { changes } = await useVersion({ ...DATA, copies: [NEWER_COPY] }, 5);
    expect(dialog().querySelector('input[type="radio"]')).toBeNull();
    expect(shownText(dialog())).toContain("no copy version 5 can read is kept");

    await press(dialog(), "Use version 5");

    expect(changes()).toEqual([
      { request: `POST ${PATH}/versions/5/use-reviewed`, body: { data: { copyId: null } } },
    ]);
  });

  it("asks nothing of the data while nothing is saved", async () => {
    const { changes } = await useVersion({ ...DATA, values: 0, bytes: 0 }, 5);
    expect(shownText(dialog())).toContain("Your saved data stays as it is.");

    await press(dialog(), "Use version 5");

    expect(changes()).toEqual([{ request: `PUT ${PATH}/version-in-use`, body: { version: 5 } }]);
  });
});
