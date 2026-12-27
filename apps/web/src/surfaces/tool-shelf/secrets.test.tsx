import type { ShelfTool, ShelfToolSecret } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  typed,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { AccessTab } from "./access-tab.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { ReviewInAddress } from "./review-dialog.tsx";
import { TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const PUT = `PUT ${PATH}/secrets`;
const VALUE = "pr1ces-k3y";
const PRICES: ShelfToolSecret = {
  name: "Prices key",
  site: "api.example.com",
  reason: "To read your prices.",
  sentInTheOpen: false,
  set: null,
};
const METER: ShelfToolSecret = {
  name: "Meter key",
  site: "http://192.168.1.20:8123",
  reason: "To read the meter.",
  sentInTheOpen: true,
  set: { by: "Ana", at: new Date("2025-12-24T10:00:00").toISOString() },
};

const withSecrets = (...secrets: ShelfToolSecret[]): ShelfTool => ({
  ...TOOL,
  versionInUse: 1,
  sites: [],
  secrets,
  versions: [{ ...toolVersion(1), sites: [] }],
});
const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(tool: ShelfTool, shown: ReactNode, answers: Answers = {}, address = "/") {
  const sent = stubService({
    [`GET ${PATH}/refused-sites`]: ok({ sites: [] }),
    [`GET ${PATH}/data`]: ok({ dataFormat: 1, values: 0, bytes: 0, changedAt: null, copies: [] }),
    "GET /api/projects": ok([]),
    "GET /api/shared-tabs": ok({ sharedTabs: [] }),
    ...answers,
  });
  const { page, queryClient } = await openPage(address, {
    "/": () => <OpenToolContext value={tool}>{shown}</OpenToolContext>,
  });
  return {
    page,
    queryClient,
    changes: () => sent.filter(({ request }) => !request.startsWith("GET")),
  };
}

const rowOf = (page: ParentNode, name: string): Element => {
  const row = page.querySelector(`[role="group"][aria-label="${name}"]`)?.closest("li");
  if (!row) throw new Error(`There is no row for ${name}.`);
  return row;
};
const openWindow = (): HTMLElement | null => document.querySelector('[role="dialog"]');
async function press(scope: ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope, name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope, name)?.click());
}

describe("the Secrets of the Access tab", () => {
  it("say what each is for, who set it, and that versions wait once one is set", async () => {
    const { page } = await opened(withSecrets(PRICES, METER), <AccessTab />);

    expect(shownText(page)).toContain("Secrets · 1 set, 1 not set");
    const notSet = shownText(rowOf(page, PRICES.name));
    for (const words of ["for api.example.com", "The tool says: To read your prices.", "Not set"]) {
      expect(notSet).toContain(words);
    }
    expect(shownText(rowOf(page, METER.name))).toMatch(/Set by Ana on .*24/);
    expect(shownText(page)).toContain("From now on each version a person makes waits for you.");
  });

  it("aren't there for a tool that names none", async () => {
    const { page } = await opened(withSecrets(), <AccessTab />);
    expect(shownText(page)).not.toContain("Secrets");
  });

  it("send what is typed for the version read, and keep it nowhere in the page", async () => {
    const tool = withSecrets(PRICES);
    const { page, queryClient, changes } = await opened(tool, <AccessTab />, { [PUT]: ok(tool) });
    await press(rowOf(page, PRICES.name), "Set");
    expect(shownText(openWindow()!)).toContain(
      "Sent only to api.example.com, by The Office. The tool and Agents never see it.",
    );
    expect(shownText(openWindow()!)).not.toContain("without encryption");
    expect(openWindow()!.querySelector("input")?.type).toBe("password");

    typed(openWindow()!, PRICES.name, VALUE);
    await press(openWindow()!, "Save");
    await until(() => expect(openWindow()).toBeNull());
    expect(changes()).toEqual([
      { request: PUT, body: { version: 1, name: PRICES.name, value: VALUE } },
    ]);
    await until(() => expect(queryClient.getMutationCache().getAll()).toEqual([]));
  });

  it("warn before one goes to a device without encryption, and show why it wasn't saved", async () => {
    const { page } = await opened(withSecrets(METER), <AccessTab />, {
      [PUT]: () => ({ status: 422, body: { message: "Stop sharing this tab first." } }),
    });
    await press(rowOf(page, METER.name), "Change");
    expect(shownText(openWindow()!)).toContain("It is sent without encryption");

    typed(openWindow()!, METER.name, VALUE);
    await press(openWindow()!, "Save");
    await until(() => expect(shownText(openWindow()!)).toContain("Stop sharing this tab first."));
  });

  it("are removed once the user confirms it", async () => {
    const REMOVE = `DELETE ${PATH}/secrets?name=Meter+key`;
    const tool = withSecrets(METER);
    const { page, changes } = await opened(tool, <AccessTab />, { [REMOVE]: ok(tool) });
    await press(rowOf(page, METER.name), "Remove");
    expect(changes()).toEqual([]);

    await press(openWindow()!, "Remove");
    await until(() => expect(openWindow()).toBeNull());
    expect(changes().map(({ request }) => request)).toEqual([REMOVE]);
  });
});

describe("the review of a version with secrets", () => {
  it("says which the user types on the Access tab, and which stay set", async () => {
    const tool = withSecrets(METER);
    const waiting = {
      ...toolVersion(2),
      sites: [],
      secrets: [
        { ...PRICES, set: false },
        { ...METER, set: true },
      ],
    };
    await opened(
      { ...tool, waitingVersion: 2, versions: [waiting, ...tool.versions] },
      <ReviewInAddress />,
      {},
      "/?review=2",
    );
    const listed = [...openWindow()!.querySelectorAll(".tool-sites li")].map(shownText);
    expect(listed).toHaveLength(2);
    expect(listed[0]).toContain("Not set: you type it on its Access tab.");
    expect(listed[1]).toContain("Set already.");
  });
});
