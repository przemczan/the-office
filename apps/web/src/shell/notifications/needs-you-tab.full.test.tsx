import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { NeedsYouItem, Now, WaitingForYouItem } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nowQueries } from "../../api/notifications.ts";
import { useNeedsYouTab } from "./needs-you-tab.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// The queries tell the page of each change at once, not on a later tick, so each step renders.
notifyManager.setScheduler((notify) => notify());
// jsdom draws no images, so the favicons stay plain but where a test draws them itself.
HTMLImageElement.prototype.decode = () => Promise.reject(new Error("jsdom draws no images"));

const TASK_ID = "6820f3e0-132c-414a-9d26-ed497c7ea9bf";
const STEADY = "(1) The Office";
const BLINK = "1 needs you";

function decision(decisionId: string): NeedsYouItem {
  return {
    kind: "decision",
    decisionId,
    taskId: TASK_ID,
    projectId: "billing",
    waitingSince: "2026-11-13T09:00:00.000Z",
    offBoardTask: null,
  };
}
const FIRST = decision("0b6a4f1e-6a55-4c1c-9d51-2f0d5a1c7e10");
const SECOND = decision("1c7b5a2f-7b66-4d2d-8e62-3a1e6b2d8f21");

let queryClient: QueryClient;
let root: Root;
let visibility: DocumentVisibilityState;
let reducedMotion: boolean;

function NeedsYouTab(): null {
  useNeedsYouTab();
  return null;
}

function needsYou(items: readonly NeedsYouItem[]): void {
  act(() => {
    queryClient.setQueryData(nowQueries.now().queryKey, { needsYou: items } as unknown as Now);
  });
}

function showTab(shown: boolean): void {
  visibility = shown ? "visible" : "hidden";
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

/** The titles the tab shows over the next few seconds. */
function titlesOver(seconds: number): string[] {
  const titles = [document.title];
  for (let second = 0; second < seconds; second++) {
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    titles.push(document.title);
  }
  return titles;
}

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  reducedMotion = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) => ({ matches: reducedMotion, media: query }) as MediaQueryList,
  );
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  needsYou([]);
  root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <NeedsYouTab />
      </QueryClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("counts Needs you in the title, and says just the Office while nothing waits", () => {
  expect(document.title).toBe("The Office");

  needsYou([FIRST, SECOND]);

  expect(document.title).toBe("(2) The Office");
});

it("blinks every second when a new item arrives while the tab is hidden", () => {
  showTab(false);
  needsYou([FIRST]);

  expect(titlesOver(3)).toEqual([STEADY, BLINK, STEADY, BLINK]);
});

it("stops blinking once the tab shows again", () => {
  showTab(false);
  needsYou([FIRST]);
  titlesOver(1);

  showTab(true);

  expect(titlesOver(2)).toEqual([STEADY, STEADY, STEADY]);
});

it("stops blinking once nothing waits", () => {
  showTab(false);
  needsYou([FIRST]);
  titlesOver(1);

  needsYou([]);

  expect(titlesOver(2)).toEqual(["The Office", "The Office", "The Office"]);
});

it("doesn't blink for an item arriving while the tab is visible", () => {
  needsYou([FIRST]);
  showTab(false);

  expect(titlesOver(2)).toEqual([STEADY, STEADY, STEADY]);
});

it("doesn't blink again for items already seen, only for a new one", () => {
  showTab(false);
  needsYou([FIRST]);
  showTab(true);
  showTab(false);
  needsYou([FIRST]);

  expect(titlesOver(1)).toEqual([STEADY, STEADY]);

  needsYou([FIRST, SECOND]);

  expect(titlesOver(1)).toEqual(["(2) The Office", "2 need you"]);
});

it("doesn't blink for what waits when the page loads", () => {
  act(() => root.unmount());
  queryClient.clear();
  showTab(false);
  needsYou([FIRST]);
  root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <NeedsYouTab />
      </QueryClientProvider>,
    ),
  );

  expect(titlesOver(2)).toEqual([STEADY, STEADY, STEADY]);
});

it("never blinks with reduced motion preferred", () => {
  reducedMotion = true;
  showTab(false);
  needsYou([FIRST]);

  expect(titlesOver(2)).toEqual([STEADY, STEADY, STEADY]);
});

it("blinks for a new Decision on an Initiative, and not again for one already seen", () => {
  const onInitiative: NeedsYouItem = {
    kind: "initiative-decision",
    decisionId: "2d8c6b3a-8c77-4e3e-9f73-4b2f7c3e9a32",
    initiativeId: "3e9d7c4b-9d88-4f4f-8a84-5c3a8d4fab43",
    threadId: "4fae8d5c-ae99-4a5a-9b95-6d4b9e5abc54",
    projectIds: ["billing", "search"],
    waitingSince: "2026-11-13T09:00:00.000Z",
  };
  showTab(false);
  needsYou([onInitiative]);

  expect(titlesOver(1)).toEqual([STEADY, BLINK]);

  showTab(true);
  showTab(false);
  needsYou([{ ...onInitiative, waitingSince: "2026-11-13T09:05:00.000Z" }]);

  expect(titlesOver(1)).toEqual([STEADY, STEADY]);
});

it("counts the Stages waiting for a Stand-in Engine as one item, blinking only when it comes", () => {
  const standInChoice: NeedsYouItem = {
    kind: "stand-in-choice",
    projectIds: ["billing", "search"],
    waitingSince: "2026-11-13T09:00:00.000Z",
    count: 3,
  };
  showTab(false);
  needsYou([standInChoice]);

  expect(titlesOver(1)).toEqual([STEADY, BLINK]);

  showTab(true);
  showTab(false);
  needsYou([{ ...standInChoice, waitingSince: "2026-11-13T09:05:00.000Z", count: 2 }]);

  expect(titlesOver(1)).toEqual([STEADY, STEADY]);
});

it("counts only Needs you in the title, never what is Waiting for you", () => {
  const officeUpdate: WaitingForYouItem = {
    kind: "office-update",
    target: {
      kind: "commit",
      commit: "abc1234def5678",
      shortCommit: "abc1234",
      subject: "fix: a thing",
      committedAt: "2026-11-13T09:00:00.000Z",
    },
    projectIds: [],
    waitingSince: "2026-11-13T09:00:00.000Z",
  };
  showTab(false);
  act(() => {
    queryClient.setQueryData(nowQueries.now().queryKey, {
      needsYou: [],
      waitingForYou: [officeUpdate],
    } as unknown as Now);
  });

  expect(titlesOver(2)).toEqual(["The Office", "The Office", "The Office"]);

  act(() => {
    queryClient.setQueryData(nowQueries.now().queryKey, {
      needsYou: [FIRST],
      waitingForYou: [officeUpdate, { ...officeUpdate, projectIds: ["billing"] }],
    } as unknown as Now);
  });

  expect(titlesOver(1)).toEqual([STEADY, BLINK]);
});

describe("the count on the favicons", () => {
  const LIGHT = "http://localhost/icon-light.svg";
  const DARK = "http://localhost/icon-dark.svg";
  const drawImage = vi.fn<(image: HTMLImageElement, ...box: number[]) => void>();
  let links: HTMLLinkElement[];

  beforeEach(() => {
    drawImage.mockClear();
    links = [LIGHT, DARK].map((href) => {
      const link = document.createElement("link");
      link.rel = "icon";
      link.href = href;
      document.head.append(link);
      return link;
    });
    vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue();
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(640);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(698);
    let drawn = "";
    const context = {
      drawImage: (image: HTMLImageElement, ...box: number[]) => {
        drawn = image.src;
        drawImage(image, ...box);
      },
      beginPath: () => undefined,
      arc: () => undefined,
      fill: () => undefined,
      fillText: (text: string) => {
        drawn += `#${text}`;
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => context) as unknown as HTMLCanvasElement["getContext"],
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(
      () => `data:image/png,${drawn}`,
    );
  });

  afterEach(() => {
    for (const link of links) link.remove();
  });

  async function shownIcons(): Promise<string[]> {
    await act(() => vi.advanceTimersByTimeAsync(0));
    return links.map((link) => link.href);
  }

  it("badges both, each over its own file, and puts both back when nothing waits", async () => {
    needsYou([FIRST, SECOND]);
    expect(await shownIcons()).toEqual([`data:image/png,${LIGHT}#2`, `data:image/png,${DARK}#2`]);

    needsYou([FIRST]);
    expect(await shownIcons()).toEqual([`data:image/png,${LIGHT}#1`, `data:image/png,${DARK}#1`]);

    needsYou([]);
    expect(await shownIcons()).toEqual([LIGHT, DARK]);
  });

  it("draws the building whole and centred at its own proportions", async () => {
    needsYou([FIRST, SECOND, decision("5a0b9e6d-bfaa-4b6b-8ca6-7e5caf6bcd65")]);
    await shownIcons();

    expect(drawImage).toHaveBeenCalledTimes(2);
    for (const [, x, y, width, height] of drawImage.mock.calls) {
      expect(height).toBe(64);
      expect(y).toBe(0);
      expect(width).toBeCloseTo((64 * 640) / 698);
      expect(x).toBeCloseTo((64 - (64 * 640) / 698) / 2);
    }
  });
});
