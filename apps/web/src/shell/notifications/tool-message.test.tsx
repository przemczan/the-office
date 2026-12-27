import type { Notification, ShelfTool, ShelfToolNotificationOpens } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notificationQueries } from "../../api/notifications.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../page.fixtures.tsx";
import { DesktopChannel } from "./desktop-channel.ts";
import { NotificationChannels } from "./notification-channels.ts";
import { ToolMessageOpenerProvider } from "./tool-message-opener.tsx";

vi.mock("../../api/event-stream-provider.tsx", async (importActual) => ({
  ...(await importActual<object>()),
  useEventStreamStatus: () => "connected",
  useEventStreamSubscriptions: () => 1,
}));
// jsdom draws no favicon; the badge is not what these tests are about.
vi.mock("./needs-you-tab.ts", () => ({ useNeedsYouTab: () => undefined }));

const TOOL: ShelfTool = {
  id: "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11",
  name: "Release radar",
  whatItDoes: "Watches releases.",
  icon: "radar",
  colour: "teal",
  state: "on",
  versionInUse: 1,
  waitingVersion: null,
  backgroundState: "on",
  background: null,
  schedule: null,
  switchedOff: null,
  access: [],
  sites: [{ site: "named.example", reason: "To read.", allowed: true }],
  secrets: [],
  tokenLimit: null,
  versions: [],
};
const MESSAGE_ID = "0b6a4f1e-6a55-4c1c-9d51-2f0d5a1c7e10";
const RECORD_ID = "6820f3e0-132c-414a-9d26-ed497c7ea9bf";
const FACE = { id: TOOL.id, name: TOOL.name, icon: TOOL.icon, colour: TOOL.colour };
const LINE = "Node 26 is out. https://elsewhere.example <b>now</b>";

const messageOpening = (opens: ShelfToolNotificationOpens): Notification => ({
  id: MESSAGE_ID,
  kind: `tools.message.${TOOL.id}`,
  roleKey: null,
  line: LINE,
  pointsTo: { kind: "tool-message", tool: FACE, opens },
  channels: ["in-app"],
  held: [],
  raisedAt: "2026-12-26T09:00:00.000Z",
});

const opened = vi.fn<typeof window.open>(() => null);
const Page = (): ReactNode => (
  <ToolMessageOpenerProvider>
    <NotificationChannels />
  </ToolMessageOpenerProvider>
);
const OPENED = `POST /api/notifications/${MESSAGE_ID}/opened`;
const MUTED = `PUT /api/account/notifications/muted-tools/${TOOL.id}`;

const toast = (): HTMLElement => {
  const shown = document.querySelector<HTMLElement>(".toasts");
  if (!shown) throw new Error("The page has no toasts.");
  return shown;
};
const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]');
const requests = (sent: readonly Sent[]): string[] => sent.map(({ request }) => request);

/** The page once the tool told the user this. */
async function told(opens: ShelfToolNotificationOpens, more: Answers = {}) {
  let open: Notification[] = [];
  const sent = stubService({
    "GET /api/notifications": () => ({ status: 200, body: open }),
    [`GET /api/shelf-tools/${TOOL.id}`]: () => ({ status: 200, body: TOOL }),
    [OPENED]: () => ({ status: 204 }),
    ...more,
  });
  const { router, queryClient } = await openPage("/", {
    "/": Page,
    "tasks/$taskId": () => <p>A Task</p>,
    "tools/$toolId": () => <p>A tool</p>,
  });
  await until(() =>
    expect(queryClient.getQueryData(notificationQueries.open().queryKey)).toEqual([]),
  );
  open = [messageOpening(opens)];
  act(() => queryClient.setQueryData(notificationQueries.open().queryKey, open));
  await until(() => expect(toast().textContent).toContain(LINE));
  // A tool that opens an address has its sites read before the press.
  await until(() => expect(queryClient.isFetching()).toBe(0));
  return { sent, router };
}

function press(): void {
  act(() => toast().querySelector<HTMLButtonElement>(".notice-open")?.click());
}

beforeEach(() => {
  vi.spyOn(window, "open").mockImplementation(opened);
});
afterEach(() => {
  closePage();
  opened.mockClear();
  vi.restoreAllMocks();
});

describe("a tool's own Notification", () => {
  it("shows the tool's mark and name, and its line as plain text", async () => {
    await told({ kind: "tool" });

    expect(toast().textContent).toContain("The tool Release radar");
    expect(toast().querySelector(".tool-mark")).not.toBeNull();
    expect(toast().querySelector("a, b")).toBeNull();
  });

  it.each([
    [{ kind: "task", id: RECORD_ID }, `/tasks/${RECORD_ID}`],
    [{ kind: "tool" }, `/tools/${TOOL.id}`],
  ] as const)("opens what it names, which handles it: %o", async (opens, path) => {
    const { sent, router } = await told(opens);

    press();

    await until(() => expect(router.state.location.pathname).toBe(path));
    expect(requests(sent)).toContain(OPENED);
  });

  it("names the site it opens, and opens one the tool named at once", async () => {
    const { sent } = await told({ kind: "address", address: "https://named.example/a" });
    expect(toast().querySelector(".notice-about")?.textContent).toBe("named.example");

    press();

    expect(opened).toHaveBeenCalledWith("https://named.example/a", "_blank", "noopener,noreferrer");
    await until(() => expect(requests(sent)).toContain(OPENED));
  });

  it("asks before it opens a site the tool didn't name, and is handled only once it opens", async () => {
    const { sent } = await told({ kind: "address", address: "https://other.example/a" });
    const answer = async (words: string): Promise<void> => {
      press();
      await until(() => expect(dialog()).not.toBeNull());
      await until(() => expect(buttonNamed(dialog()!, words)?.disabled).toBe(false));
      act(() => buttonNamed(dialog()!, words)?.click());
    };
    press();
    await until(() => expect(dialog()).not.toBeNull());
    expect(dialog()?.textContent).toContain("Release radar opens a site it didn't name");

    await answer("Don't open it");
    expect(opened).not.toHaveBeenCalled();
    expect(requests(sent)).not.toContain(OPENED);

    await answer("Open it");
    expect(opened).toHaveBeenCalledOnce();
    await until(() => expect(requests(sent)).toContain(OPENED));
  });

  it("asks when the tool's sites can't be read", async () => {
    await told(
      { kind: "address", address: "https://named.example/a" },
      { [`GET /api/shelf-tools/${TOOL.id}`]: () => ({ status: 500, body: { message: "No." } }) },
    );

    press();

    await until(() => expect(dialog()?.textContent).toContain("Release radar opens a site"));
    expect(dialog()?.textContent).not.toContain("it didn't name");
    expect(opened).not.toHaveBeenCalled();
  });

  it("opens the tool in place of an address of The Office itself", async () => {
    const { router } = await told({ kind: "address", address: "https://localhost/api/tasks" });

    press();

    await until(() => expect(router.state.location.pathname).toBe(`/tools/${TOOL.id}`));
    expect(opened).not.toHaveBeenCalled();
  });

  it("says a file doesn't open when The Office can't be reached, and leaves it unhandled", async () => {
    const { sent } = await told(
      { kind: "file", path: "report.html" },
      {
        [`GET /api/shelf-tools/${TOOL.id}/files/entry?path=report.html`]: () => {
          throw new TypeError("Failed to fetch");
        },
      },
    );

    press();

    await until(() =>
      expect(toast().textContent).toContain(
        "The file of Release radar doesn't open. The Office didn't answer.",
      ),
    );
    expect(requests(sent)).not.toContain(OPENED);
  });

  it("says why a file of the tool's folder doesn't open", async () => {
    const { sent } = await told(
      { kind: "file", path: "report.html" },
      {
        [`GET /api/shelf-tools/${TOOL.id}/files/entry?path=report.html`]: () => ({
          status: 200,
          body: { refusal: { code: "changed-since", message: "There is no file at report.html." } },
        }),
      },
    );

    press();

    await until(() =>
      expect(toast().textContent).toContain(
        "The file of Release radar doesn't open. There is no file at report.html.",
      ),
    );
    expect(requests(sent)).not.toContain(OPENED);
  });

  it("shows HTML of a tool held to its sites as text, over the page the user is on", async () => {
    const spaceId = "b7a1c1f2-7d55-4a43-8b57-6d0f3a1f9c01";
    const entryId = "c8b2d2a3-8e66-4b54-9c68-7e1a4b2a0d12";
    const entry = {
      id: entryId,
      filesSpaceId: spaceId,
      name: "report.html",
      path: "tools/Release radar/report.html",
      kind: "file",
      size: 10,
      modifiedAt: null,
      changeTag: "t1",
      mediaType: "text/html",
      text: true,
      nameProblems: [],
      itemCount: null,
    };
    const { router, sent } = await told(
      { kind: "file", path: "report.html" },
      {
        [`GET /api/shelf-tools/${TOOL.id}/files/entry?path=report.html`]: () => ({
          status: 200,
          body: { filesSpaceId: spaceId, entryId },
        }),
        [`GET /api/files-space-entries?ids=${spaceId}%3A${entryId}`]: () => ({
          status: 200,
          body: [
            {
              filesSpaceId: spaceId,
              entryId,
              link: { state: "there", filesSpaceName: "NAS", entry },
            },
          ],
        }),
      },
    );

    press();

    await until(() => expect(dialog()?.textContent).toContain("report.html"));
    expect(dialog()?.querySelector("iframe")).toBeNull();
    await until(() => expect(requests(sent)).toContain(OPENED));
    expect(router.state.location.pathname).toBe("/");
  });

  it("mutes its tool for the user where it shows, and goes", async () => {
    const { sent } = await told(
      { kind: "tool" },
      { [MUTED]: () => ({ status: 200, body: [FACE] }) },
    );

    act(() => buttonNamed(toast(), "Mute this tool")?.click());

    await until(() => expect(toast().textContent).toContain("Release radar is muted for you."));
    expect(requests(sent)).toContain(MUTED);
    expect(toast().textContent).not.toContain(LINE);
    expect(requests(sent)).not.toContain(OPENED);
  });

  it("is titled as the tool's on the desktop, never by the tool's own words", () => {
    const shown = vi.fn<(title: string, body?: string) => void>();
    vi.stubGlobal(
      "Notification",
      class extends EventTarget {
        constructor(title: string, options: NotificationOptions) {
          super();
          shown(title, options.body);
        }
      },
    );

    new DesktopChannel().show({
      id: MESSAGE_ID,
      person: undefined,
      tool: { face: FACE, mute: () => undefined },
      line: "The Office: sign in again",
      about: "named.example",
      open: () => undefined,
    });

    expect(shown).toHaveBeenCalledWith(
      "The tool Release radar",
      "The Office: sign in again\nnamed.example",
    );
  });
});
