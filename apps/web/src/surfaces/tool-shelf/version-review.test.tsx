import type {
  ShelfTool,
  ShelfToolData,
  ShelfToolRowProjects,
  ShelfToolVersion,
} from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { ThreadDraftsProvider } from "../../shell/conversation/thread-drafts.tsx";
import { ShelfToolVersionCard } from "../../shell/conversation/shelf-tool-version-card.tsx";
import { AccessTab } from "./access-tab.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { OpenToolPage } from "./open-tool-page.tsx";
import { ReviewInAddress } from "./review-dialog.tsx";
import { pickedWords } from "./row-projects.ts";
import { projectsNamed, TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";
import { ToolShelfPage } from "./tool-shelf-page.tsx";
import { ToolTab } from "./tool-tab.tsx";
import { VersionsTab } from "./versions-tab.tsx";

vi.mock("../../shell/chat/use-chat.tsx", () => ({
  useChat: () => ({ open: vi.fn<() => void>() }),
}));

afterEach(() => {
  closePage();
  sessionStorage.clear();
});

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const WARNING = "Tip splitter can send anything it reads anywhere on the internet.";
const COPY_ID = "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01";

const PROJECTS = { key: "read-projects", reason: "To group by Project." } as const;
const TASKS = { key: "read-tasks", reason: "To <b>list</b> what is Done." } as const;
const STATS = { key: "read-stats", reason: "To draw the month." } as const;
const NETWORK = { key: "reach-home-network", reason: "To read the meter." } as const;

const NOTHING: ShelfToolRowProjects = { projects: [], officeWide: false };
const EVERY: ShelfToolRowProjects = { projects: null, officeWide: false };

const version = (number: number, more: Partial<ShelfToolVersion> = {}): ShelfToolVersion => ({
  ...toolVersion(number),
  ...more,
});

/** Version 2 waits, asking for Tasks and Stats beside the Projects version 1 may read. */
const ASKS_MORE: ShelfTool = {
  ...TOOL,
  waitingVersion: 2,
  access: [
    {
      ...PROJECTS,
      setting: "allowed",
      projects: EVERY,
      installedApps: null,
      people: null,
      givenBy: null,
    },
  ],
  versions: [
    version(2, { asksFor: [PROJECTS, TASKS, STATS] }),
    version(1, { asksFor: [PROJECTS] }),
  ],
};
/** The same with nothing allowed yet. */
const ASKS_FIRST: ShelfTool = {
  ...ASKS_MORE,
  versionInUse: null,
  waitingVersion: 1,
  access: [],
  versions: [version(1, { asksFor: [TASKS, NETWORK] })],
};
const NO_DATA: ShelfToolData = {
  dataFormat: 1,
  values: 0,
  bytes: 0,
  changedAt: null,
  copies: [],
};
const NEWER_DATA: ShelfToolData = {
  dataFormat: 2,
  values: 48,
  bytes: 1024,
  changedAt: "2026-12-26T10:00:00.000Z",
  copies: [
    {
      id: COPY_ID,
      before: { kind: "version", version: 2 },
      takenAt: "2026-12-18T09:40:00.000Z",
      keptUntil: "2027-01-17T09:40:00.000Z",
      dataFormat: 1,
      values: 5,
      bytes: 512,
    },
  ],
};

const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(
  tool: ShelfTool,
  {
    tab,
    review,
    data = NO_DATA,
    answers = {},
  }: {
    readonly tab?: ReactNode;
    readonly review?: number;
    readonly data?: ShelfToolData;
    readonly answers?: Answers;
  } = {},
) {
  const sent = stubService({
    [`GET ${PATH}/data`]: ok(data),
    "GET /api/projects": ok([]),
    "GET /api/shared-tabs": ok({ sharedTabs: [] }),
    ...answers,
  });
  const { page, router } = await openPage(review === undefined ? "/" : `/?review=${review}`, {
    "/": () => (
      <OpenToolContext value={tool}>
        {tab}
        <ReviewInAddress />
      </OpenToolContext>
    ),
  });
  return { page, router, sent };
}

const review = (): HTMLElement => {
  const open = document.querySelector<HTMLElement>('[role="dialog"]');
  if (open === null) throw new Error("No review is open.");
  return open;
};
const isReviewOpen = (): boolean => document.querySelector('[role="dialog"]') !== null;

async function press(scope: ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope, name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope, name)?.click());
}

/** Sets one access, by its title, to Off or Allowed. */
async function set(scope: ParentNode, access: string, setting: "Off" | "Allowed"): Promise<void> {
  const group = scope.querySelector(`[role="group"][aria-label="${access}"]`);
  if (!group) throw new Error(`There is no setting for ${access}.`);
  await press(group, setting);
}

const cards = (page: ParentNode): string[] =>
  [...page.querySelectorAll(".tool-access-group h3")].map(shownText);

const inShell = (shown: ReactNode) => () => (
  <ThreadDraftsProvider>
    <PageHeadingProvider setPageHeading={() => undefined}>{shown}</PageHeadingProvider>
  </ThreadDraftsProvider>
);

/** Ticks or unticks a checkbox of the picking open, by its value. */
async function tick(value: string): Promise<void> {
  await until(() => expect(checkbox(value)?.disabled).toBe(false));
  await act(async () => checkbox(value)?.click());
}
const checkbox = (value: string): HTMLInputElement | null =>
  review().querySelector(`input[value="${value}"]`);

const barButtons = (): string[] =>
  [...review().querySelectorAll(".dialog-bar button")].map(shownText);
const changes = (sent: readonly Sent[]): Sent[] =>
  sent.filter(({ request }) => !request.startsWith("GET"));

describe("a version's review", () => {
  it("lists what it asks for beyond what is allowed, each with the tool's own reason", async () => {
    await opened(ASKS_MORE, { review: 2 });

    const words = shownText(review());
    expect(words).toContain("Allow access");
    expect(words).toContain("It asks for 2 more");
    expect(words).toContain("The tool says: To <b>list</b> what is Done.");
    expect(words).toContain("The tool says: To draw the month.");
    expect(words).not.toContain(PROJECTS.reason);
    expect(review().querySelector(".tool-review-badges")?.textContent).toBe("Read Projects");
    expect(barButtons()).toEqual([
      "Allow 2 and use version 2",
      "Use without it",
      "Keep version 1",
      "Close",
    ]);
  });

  it("warns outside the body that scrolls until nothing is left to read", async () => {
    await opened(ASKS_FIRST, { review: 1 });
    const warning = () => review().querySelector(".dialog-above-bar")?.textContent;
    expect(warning()).toContain(WARNING);
    expect(review().querySelector(".dialog-body")?.textContent).not.toContain(WARNING);

    await set(review(), "Read Tasks", "Off");
    expect(warning()).toContain(WARNING);
    expect(barButtons()[0]).toBe("Allow 1 and use version 1");
    await set(review(), "Reach your home network", "Off");

    expect(warning()).toBe("");
    expect(barButtons()).toEqual(["Use version 1", "Close"]);
  });

  it("goes on warning with every row at Off while something is allowed already", async () => {
    await opened(ASKS_MORE, { review: 2 });
    await set(review(), "Read Tasks", "Off");
    await set(review(), "Read Stats", "Off");

    expect(shownText(review())).toContain(WARNING);
  });

  it("gives what is set, and closes on the version in use", async () => {
    const use = `POST ${PATH}/versions/2/use-reviewed`;
    const { router, sent } = await opened(ASKS_MORE, {
      review: 2,
      answers: { [use]: ok({ ...ASKS_MORE, versionInUse: 2, waitingVersion: null }) },
    });
    await set(review(), "Read Stats", "Off");
    await press(review(), "Allow 1 and use version 2");

    expect(changes(sent)).toEqual([
      {
        request: use,
        body: {
          access: { "read-tasks": "allowed", "read-stats": "off" },
          projects: { "read-tasks": NOTHING },
        },
      },
    ]);
    await until(() => expect(isReviewOpen()).toBe(false));
    expect(router.state.location.search).toEqual({});
  });

  it("starts a create at Asked first, which reads nothing to send on", async () => {
    const use = `POST ${PATH}/versions/2/use-reviewed`;
    const create = { key: "create-tasks", reason: "To plan the update." } as const;
    const asksToCreate: ShelfTool = {
      ...ASKS_MORE,
      access: [],
      versions: [version(2, { asksFor: [create] }), version(1)],
    };
    const { sent } = await opened(asksToCreate, {
      review: 2,
      answers: { [use]: ok(asksToCreate) },
    });
    expect(shownText(review())).not.toContain(WARNING);
    await press(review(), "Allow 1 and use version 2");

    expect(changes(sent)).toEqual([
      {
        request: use,
        body: { access: { "create-tasks": "asked" }, projects: { "create-tasks": NOTHING } },
      },
    ]);
  });

  it("asks before a press outside loses what was set, and closes at once with nothing set", async () => {
    const pressOutside = (): void => {
      for (const type of ["pointerdown", "pointerup", "click"]) {
        act(() =>
          review().parentElement?.dispatchEvent(
            new MouseEvent(type, { bubbles: true, cancelable: true }),
          ),
        );
      }
    };
    await opened(ASKS_MORE, { review: 2 });
    await set(review(), "Read Stats", "Off");
    pressOutside();
    expect(shownText(review())).toContain("Close without saving?");
    await press(review(), "Cancel");

    await set(review(), "Read Stats", "Allowed");
    pressOutside();
    await until(() => expect(isReviewOpen()).toBe(false));
  });

  it("asks again for what the person whose version it is gave, though it is allowed now", async () => {
    const [asksMore, ...earlier] = ASKS_MORE.versions;
    const own = { ...asksMore!, asksFor: [PROJECTS] };
    const givenByItsMakers = { access: [PROJECTS.key], sites: [] };
    await opened({ ...ASKS_MORE, versions: [own, ...earlier] }, { review: 2 });
    expect(shownText(review())).not.toContain(PROJECTS.reason);

    closePage();
    const versions = [{ ...own, givenByItsMakers }, ...earlier];
    await opened({ ...ASKS_MORE, versions }, { review: 2 });
    expect(shownText(review())).toContain("It asks for 1 more");
    expect(shownText(review())).toContain(PROJECTS.reason);
  });

  it("uses the version without what it asks for, or keeps the one in use", async () => {
    const use = `POST ${PATH}/versions/2/use-reviewed`;
    const keep = `POST ${PATH}/versions/2/keep-unused`;
    const answers = { [use]: ok(ASKS_MORE), [keep]: ok({ ...ASKS_MORE, waitingVersion: null }) };
    const { sent } = await opened(ASKS_MORE, { review: 2, answers });
    await press(review(), "Use without it");
    expect(changes(sent)).toEqual([{ request: use, body: {} }]);

    closePage();
    const { sent: sentToKeep } = await opened(ASKS_MORE, { review: 2, answers });
    await press(review(), "Keep version 1");
    expect(changes(sentToKeep)).toEqual([{ request: keep, body: {} }]);
  });

  it("picks a row's Projects in a step of its own window, whose Cancel changes nothing", async () => {
    const use = `POST ${PATH}/versions/2/use-reviewed`;
    const { sent } = await opened(ASKS_MORE, {
      review: 2,
      answers: { [use]: ok(ASKS_MORE), "GET /api/projects": ok(projectsNamed("shop", "site")) },
    });
    expect(shownText(review())).toContain(
      "2 rows have nothing picked yet. You can use the version all the same.",
    );

    await press(review(), "Read Tasks: In no Project yet");
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(review().querySelector("h2")?.textContent).toBe("Where it may read Tasks");
    expect(checkbox("office-wide")).toBeNull();
    await tick("shop");
    await press(review(), "Cancel");
    expect(buttonNamed(review(), "Read Tasks: In no Project yet")).toBeDefined();

    await press(review(), "Read Tasks: In no Project yet");
    await tick("shop");
    await press(review(), "Save");
    expect(buttonNamed(review(), "Read Tasks: In 1 Project")).toBeDefined();
    expect(shownText(review())).toContain("1 row has nothing picked yet");
    await press(review(), "1 row has nothing picked yet");
    expect(document.activeElement).toBe(buttonNamed(review(), "Read Stats: In no Project yet"));
    await press(review(), "Allow 2 and use version 2");

    expect(changes(sent)).toEqual([
      {
        request: use,
        body: {
          access: { "read-tasks": "allowed", "read-stats": "allowed" },
          projects: {
            "read-tasks": { projects: ["shop"], officeWide: false },
            "read-stats": NOTHING,
          },
        },
      },
    ]);
  });

  it("picks for all rows that aren't Off, with Office-wide on those that have it alone", async () => {
    const use = `POST ${PATH}/versions/2/use-reviewed`;
    const { sent } = await opened(ASKS_MORE, { review: 2, answers: { [use]: ok(ASKS_MORE) } });
    await press(review(), "Pick Projects for all rows");
    expect(shownText(review())).toContain("The same Projects on 2 rows.");
    await tick("every");
    await tick("office-wide");
    await press(review(), "Save");

    expect(shownText(review())).not.toContain("nothing picked yet");
    await press(review(), "Allow 2 and use version 2");
    expect(changes(sent)).toEqual([
      {
        request: use,
        body: {
          access: { "read-tasks": "allowed", "read-stats": "allowed" },
          projects: { "read-tasks": EVERY, "read-stats": { projects: null, officeWide: true } },
        },
      },
    ]);
  });

  it("asks which data an older version starts with beside what it asks for, and says why it waits", async () => {
    const use = `POST ${PATH}/versions/1/use-reviewed`;
    const tool: ShelfTool = {
      ...TOOL,
      versionInUse: 2,
      waitingVersion: 1,
      versions: [
        version(2, { dataFormat: 2 }),
        version(1, {
          asksFor: [TASKS],
          waitsFor: [
            { kind: "older-data", by: "Michael" },
            { kind: "maker-lacks", lacks: ["reach-home-network", "read-stats"] },
          ],
        }),
      ],
    };
    const { sent } = await opened(tool, {
      review: 1,
      data: NEWER_DATA,
      answers: { [use]: ok(tool) },
    });
    await until(() => expect(shownText(review())).toContain("The copy from before version 2"));
    expect(shownText(review())).toContain("Using it was asked for by Michael");
    expect(shownText(review())).toContain("may not reach your home network or read the Stats");

    await press(review(), "Allow 1 and use version 1");

    expect(changes(sent)).toEqual([
      {
        request: use,
        body: {
          access: { "read-tasks": "allowed" },
          projects: { "read-tasks": NOTHING },
          data: { copyId: COPY_ID },
        },
      },
    ]);
  });

  it("stays open with the service's words when it refuses", async () => {
    const refusal = "Stop sharing this tab first.";
    await opened(ASKS_MORE, {
      review: 2,
      answers: {
        [`POST ${PATH}/versions/2/use-reviewed`]: () => ({
          status: 422,
          body: { statusCode: 422, message: refusal, reasons: [refusal] },
        }),
      },
    });
    await press(review(), "Allow 2 and use version 2");

    await until(() => expect(shownText(review())).toContain(refusal));
  });

  it("gives nothing from a tab an Agent may operate, and still keeps the version in use", async () => {
    const id = "3b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";
    sessionStorage.setItem("the-office.shared-tab", id);
    const share = {
      id,
      thread: { id, kind: "chat", title: "Tips", path: "/now" },
      access: "read-and-write",
      startedAt: "2026-12-26T10:00:00.000Z",
      route: "/tools",
      pageTitle: null,
      state: "open",
    };
    await opened(ASKS_MORE, {
      review: 2,
      answers: { "GET /api/shared-tabs": ok({ sharedTabs: [share] }) },
    });

    await until(() => expect(buttonNamed(review(), "Stop sharing")).toBeDefined());
    expect(buttonNamed(review(), "Allow 2 and use version 2")?.disabled).toBe(true);
    expect(buttonNamed(review(), "Use without it")?.disabled).toBe(true);
    expect(buttonNamed(review(), "Keep version 1")?.disabled).toBe(false);
  });

  it.each([1, 9])("opens nothing for version %i, in use already or not kept", async (number) => {
    await opened(ASKS_MORE, { review: number });

    expect(isReviewOpen()).toBe(false);
  });
});

describe("Use this version", () => {
  it("opens the review for one that asks for more or has a reason to wait, else the small window", async () => {
    const tool: ShelfTool = {
      ...TOOL,
      versionInUse: 4,
      versions: [
        version(4),
        version(3, { asksFor: [TASKS] }),
        version(2, { waitsFor: [{ kind: "made-from-waiting", version: 1 }] }),
        version(1),
      ],
    };
    const { page, router } = await opened(tool, { tab: <VersionsTab /> });
    const use = async (number: number) => {
      const row = [...page.querySelectorAll("li")].find((each) =>
        each.textContent?.includes(`Change ${number}`),
      );
      await press(row!, "Use this version");
    };

    await use(3);
    await until(() => expect(shownText(review())).toContain("Allow access"));
    expect(router.state.location.search).toEqual({ review: 3 });
    await press(review(), "Close");
    await until(() => expect(isReviewOpen()).toBe(false));

    await use(2);
    await until(() => expect(shownText(review())).toContain("Review version 2"));
    expect(shownText(review())).toContain("It was made from version 1");
    await press(review(), "Close");
    await until(() => expect(isReviewOpen()).toBe(false));

    await use(1);
    expect(shownText(review())).toContain("Use version 1?");
  });
});

describe("a tool whose version waits", () => {
  it("opens no page while no version is in use", async () => {
    const { page, sent } = await opened(ASKS_FIRST, { tab: <ToolTab /> });

    expect(page.textContent).toContain("Version 1 waits for you");
    expect(page.textContent).toContain("It asks for your Tasks and your home network.");
    expect(buttonNamed(page, "Review")).toBeDefined();
    expect(changes(sent)).toEqual([]);
  });

  it("wears Waits for you on its tile, its head and its row, and counts it on the Versions tab", async () => {
    stubService({
      [`GET ${PATH}`]: ok(ASKS_FIRST),
      "GET /api/shelf-tools": ok({ tools: [ASKS_FIRST], examples: [], removedCount: 0 }),
    });
    const { page, router } = await openPage("/tools", {
      "/tools": inShell(<ToolShelfPage />),
      "/tools/$toolId": inShell(<OpenToolPage />),
    });
    await until(() => expect(page.querySelector(".tool-tile")).not.toBeNull());
    expect(page.querySelector(".tool-tile")?.textContent).toContain("Waits for youVersion 1");

    await act(() => router.navigate({ to: "/tools/$toolId", params: { toolId: TOOL_ID } }));
    await until(() => expect(page.querySelector(".tool-head")).not.toBeNull());
    expect(page.querySelector(".tool-head")?.textContent).toContain("Waits for you");
    expect(page.querySelector(".tool-tabs")?.textContent).toContain("Versions1");

    closePage();
    const { page: versions } = await opened(ASKS_MORE, { tab: <VersionsTab /> });
    const row = versions.querySelector("li");
    expect(row?.textContent).toContain("Waits for you");
    expect(row && buttonNamed(row, "Review")).toBeDefined();
  });

  it("offers its review and the version in use on its chat card", async () => {
    stubService({ [`GET ${PATH}`]: ok(ASKS_MORE) });
    const { page } = await openPage("/", {
      "/": () => (
        <ShelfToolVersionCard
          card={{
            id: "1",
            at: "2026-12-26T10:00:00.000Z",
            kind: "shelf-tool-version",
            roleKey: "cto",
            toolId: TOOL_ID,
            toolName: "Tip splitter",
            version: 2,
          }}
        />
      ),
    });
    await until(() => expect(page.textContent).toContain("Waits for you"));

    expect(
      [...page.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Review", `/tools/${TOOL_ID}?review=2`],
      ["Open version 1", `/tools/${TOOL_ID}`],
    ]);
  });
});

describe("the Access tab's rows", () => {
  const PROJECTS_PATH = `PUT ${PATH}/projects`;
  const IDEAS = { key: "create-ideas", reason: "To note them." } as const;
  const READS: ShelfTool = {
    ...TOOL,
    access: [
      {
        ...PROJECTS,
        setting: "off",
        projects: NOTHING,
        installedApps: null,
        people: null,
        givenBy: null,
      },
      {
        ...TASKS,
        setting: "allowed",
        projects: { projects: ["shop"], officeWide: false },
        installedApps: null,
        people: null,
        givenBy: null,
      },
      {
        ...IDEAS,
        setting: "asked",
        projects: NOTHING,
        installedApps: null,
        people: null,
        givenBy: null,
      },
    ],
  };

  it("gives one access and takes another back at once", async () => {
    const give = `PUT ${PATH}/access`;
    const takeBack = `DELETE ${PATH}/access/read-tasks`;
    const { page, sent } = await opened(READS, {
      tab: <AccessTab />,
      answers: { [give]: ok(READS), [takeBack]: ok(READS) },
    });
    expect(page.textContent).toContain("Set reading to Off");

    await set(page, "Read Projects", "Allowed");
    await set(page, "Read Tasks", "Off");

    expect(changes(sent)).toEqual([
      { request: give, body: { version: 1, key: "read-projects", setting: "allowed" } },
      expect.objectContaining({ request: takeBack }),
    ]);
  });

  it("stand in groups under one line that counts them and leads to the first with nothing picked", async () => {
    const { page } = await opened(READS, { tab: <AccessTab /> });
    expect(cards(page)).toEqual([
      "Reads · 1 allowed, 1 off",
      "Creates, changes and starts · 1 asked first",
      "Where it can send things",
    ]);
    expect(shownText(page.querySelector(".tool-access-summary")!)).toContain(
      "1 allowed, 1 asked first, 1 off. 1 row has nothing picked yet.",
    );
    expect(page.querySelectorAll(".tool-own-choice")).toHaveLength(2);

    await press(page, "1 row has nothing picked yet");
    expect(document.activeElement).toBe(buttonNamed(page, "Capture Ideas: In no Project yet"));
  });

  it("changes one row's Projects, and shows one no longer in The Office by its id", async () => {
    const { page, sent } = await opened(READS, {
      tab: <AccessTab />,
      answers: { [PROJECTS_PATH]: ok(READS), "GET /api/projects": ok(projectsNamed("site")) },
    });
    await press(page, "Read Tasks: In 1 Project");
    await until(() => expect(checkbox("site")).not.toBeNull());
    expect(checkbox("shop")?.checked).toBe(true);
    await tick("every");
    expect(checkbox("site")?.disabled).toBe(true);
    await tick("every");
    await tick("site");
    await press(review(), "Save");

    await until(() => expect(isReviewOpen()).toBe(false));
    expect(changes(sent)).toEqual([
      {
        request: PROJECTS_PATH,
        body: { keys: ["read-tasks"], projects: ["site", "shop"], officeWide: false },
      },
    ]);
  });

  it("changes all rows that aren't Off at once, and stays open with why when refused", async () => {
    const refusal = "Stop sharing this tab first.";
    const { page, sent } = await opened(READS, {
      tab: <AccessTab />,
      answers: { [PROJECTS_PATH]: () => ({ status: 422, body: { message: refusal } }) },
    });
    await press(page, "Pick Projects for all rows");
    await tick("office-wide");
    await press(review(), "Save");

    await until(() => expect(shownText(review())).toContain(refusal));
    expect(changes(sent)).toEqual([
      {
        request: PROJECTS_PATH,
        body: { keys: ["read-tasks", "create-ideas"], projects: [], officeWide: true },
      },
    ]);
  });

  it("searches over 10 Projects, and keeps those ticked that it doesn't find", async () => {
    const names = Array.from({ length: 11 }, (_, index) => `project-${index}`);
    const { page, sent } = await opened(READS, {
      tab: <AccessTab />,
      answers: { [PROJECTS_PATH]: ok(READS), "GET /api/projects": ok(projectsNamed(...names)) },
    });
    await press(page, "Capture Ideas: In no Project yet");
    await tick("project-3");
    const search = review().querySelector<HTMLInputElement>('input[type="search"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setValue?.call(search, "T-10");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(checkbox("project-3")).toBeNull();
    await tick("project-10");
    await press(review(), "Save");

    expect(changes(sent)[0]?.body).toEqual({
      keys: ["create-ideas"],
      projects: ["project-3", "project-10"],
      officeWide: false,
    });
  });

  it("fold by group on a phone, the first with something to pick open", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.startsWith("(max-width"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { page } = await opened(READS, { tab: <AccessTab /> });
    const heads = [...page.querySelectorAll<HTMLButtonElement>(".tool-access-group .fold-button")];
    const unfolded = () => heads.map((head) => head.getAttribute("aria-expanded"));
    expect(unfolded()).toEqual(["false", "true", "false"]);
    expect(heads[1]?.textContent).toContain("1 to pick");

    await act(async () => heads[1]?.click());
    expect(unfolded()).toEqual(["false", "false", "false"]);
    await press(page, "1 row has nothing picked yet");
    expect(unfolded()).toEqual(["false", "true", "false"]);
  });

  it("says a tool that asks for nothing asks for nothing, and one not in use yet may do nothing", async () => {
    const { page } = await opened(TOOL, { tab: <AccessTab /> });
    expect(page.textContent).toContain("It asks for nothing of The Office.");
    closePage();

    const { page: waiting } = await opened(ASKS_FIRST, { tab: <AccessTab /> });
    expect(waiting.textContent).toContain("Version 1 waits for you");
    expect(waiting.textContent).not.toContain("null");
  });
});

describe("what a row's own choice says", () => {
  it.each([
    [{ projects: ["shop", "site"], officeWide: true }, "In 2 Projects and Office-wide"],
    [{ projects: null, officeWide: false }, "In every Project, later ones too"],
    [{ projects: null, officeWide: true }, "In every Project, later ones too, and Office-wide"],
    [{ projects: [], officeWide: true }, "Office-wide alone"],
    [{ projects: [], officeWide: false }, "In no Project yet"],
  ])("%j: %s", (picked, words) => {
    expect(pickedWords(picked)).toBe(words);
  });
});
