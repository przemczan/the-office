import type { ShelfTool, ShelfToolVersion } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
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
import { AccessTab } from "./access-tab.tsx";
import { openLimits } from "./named-sites.ts";
import { OpenToolContext } from "./open-tool-context.ts";
import { ReviewInAddress } from "./review-dialog.tsx";
import { TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";
import { asksForWords, needsReview } from "./version-review.ts";

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const USE = `POST ${PATH}/versions/2/use-reviewed`;
const NPM = { site: "registry.npmjs.org", reason: "To read versions." };
const GITHUB = { site: "github.com", reason: "To open a release." };
const STATS = { key: "read-stats", reason: "To draw the month." } as const;

const versionNaming = (number: number, sites: ShelfToolVersion["sites"]): ShelfToolVersion => ({
  ...toolVersion(number),
  asksFor: [STATS],
  sites,
});
/** Held to one site, with a version waiting that names `sites`. */
const heldWith = (sites: ShelfToolVersion["sites"]): ShelfTool => ({
  ...TOOL,
  waitingVersion: 2,
  access: [
    {
      ...STATS,
      setting: "allowed",
      projects: { projects: null, officeWide: true },
      installedApps: null,
      people: null,
      givenBy: null,
    },
  ],
  sites: [{ ...NPM, allowed: true }],
  versions: [versionNaming(2, sites), versionNaming(1, [NPM])],
});
const ADDS_A_SITE = heldWith([NPM, GITHUB]);
const NAMES_NONE = heldWith(null);

const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(tool: ShelfTool, shown: ReactNode, answers: Answers = {}, address = "/") {
  const sent = stubService({
    [`GET ${PATH}/refused-sites`]: ok({ sites: [] }),
    [`GET ${PATH}/data`]: ok({ dataFormat: 1, values: 0, bytes: 0, changedAt: null, copies: [] }),
    "GET /api/projects": ok([]),
    "GET /api/shared-tabs": ok({ sharedTabs: [] }),
    ...answers,
  });
  const { page } = await openPage(address, {
    "/": () => <OpenToolContext value={tool}>{shown}</OpenToolContext>,
  });
  return { page, sent };
}

const reviewed = (tool: ShelfTool) =>
  opened(tool, <ReviewInAddress />, { [USE]: ok(tool) }, "/?review=2");
const review = (): HTMLElement => {
  const open = document.querySelector<HTMLElement>('[role="dialog"]');
  if (open === null) throw new Error("No review is open.");
  return open;
};
const overTheBar = (): string => shownText(review().querySelector(".dialog-above-bar")!);
const barButtons = (): string[] =>
  [...review().querySelectorAll(".dialog-bar button")].map(shownText);
const changes = (sent: readonly Sent[]): Sent[] =>
  sent.filter(({ request }) => !request.startsWith("GET"));

async function press(scope: ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope, name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope, name)?.click());
}
async function setSite(scope: ParentNode, site: string, to: "Off" | "Allowed"): Promise<void> {
  const row = scope.querySelector(`[role="group"][aria-label="Send things to ${site}"]`);
  if (!row) throw new Error(`There is no row for ${site}.`);
  await press(row, to);
}

describe("the review of a version that adds a site", () => {
  it("is needed and says so, though no access is new", () => {
    expect(needsReview({ ...ADDS_A_SITE, waitingVersion: null }, ADDS_A_SITE.versions[0]!)).toBe(
      true,
    );
    expect(asksForWords(ADDS_A_SITE, ADDS_A_SITE.versions[0]!)).toBe(
      "It asks to send things to github.com.",
    );
  });

  it("shows each site with its reason, the added one new, and what stays open", async () => {
    const { sent } = await reviewed(ADDS_A_SITE);

    const words = shownText(review());
    expect(words).toContain("It asks for 1 more");
    expect(words).toContain("The tool says: To open a release.");
    const listed = [...review().querySelectorAll(".tool-sites li")].map(shownText);
    expect(listed).toHaveLength(2);
    expect(listed[0]).not.toContain("New");
    expect(listed[1]).toContain("New");
    expect(overTheBar()).toContain(
      "Tip splitter can send what it reads to these 2 sites, and to no other: registry.npmjs.org and github.com. 3 ways stay open",
    );
    expect(words).toContain("In a browser other than Chrome or Edge");

    await press(review(), "Allow 1 and use version 2");
    expect(changes(sent)).toEqual([
      { request: USE, body: { access: {}, projects: {}, sites: [NPM.site, GITHUB.site] } },
    ]);
  });

  it("says a person it asks can search the web, while it may ask one", () => {
    const words = "Whoever it asks can search the web, so what it tells them can leave that way.";
    expect(openLimits([{ key: "read-tasks" }, { key: "ask-people" }], [])).toContain(words);
    expect(openLimits([{ key: "read-tasks" }], [])).not.toContain(words);
  });

  it("puts it in use without the site once that is Off", async () => {
    const { sent } = await reviewed(ADDS_A_SITE);
    await setSite(review(), GITHUB.site, "Off");

    expect(overTheBar()).toContain("to this site, and to no other: registry.npmjs.org.");
    expect(barButtons()).toEqual(["Use version 2", "Keep version 1", "Close"]);
    await press(review(), "Use version 2");
    expect(changes(sent)).toEqual([
      { request: USE, body: { access: {}, projects: {}, sites: [NPM.site] } },
    ]);
  });
});

describe("the review of a version that names no sites any more", () => {
  it("warns of the whole internet, and allows it only by the red button", async () => {
    const { sent } = await reviewed(NAMES_NONE);

    expect(shownText(review())).toContain(
      "It could send what earlier versions read and saved anywhere on the internet.",
    );
    expect(overTheBar()).toContain("could send anything it holds anywhere on the internet.");
    expect(barButtons()).toEqual([
      "Allow the whole internet and use version 2",
      "Use without it",
      "Keep version 1",
      "Close",
    ]);
    await press(review(), "Allow the whole internet and use version 2");
    expect(changes(sent)).toEqual([
      { request: USE, body: { access: {}, projects: {}, sites: null } },
    ]);
  });

  it("leaves the tool held when it is used without it", async () => {
    const { sent } = await reviewed(NAMES_NONE);
    await press(review(), "Use without it");
    expect(changes(sent)).toEqual([{ request: USE, body: {} }]);
  });
});

describe("the Access tab of a tool held to named sites", () => {
  const PUT = `PUT ${PATH}/sites`;
  const REFUSED_ONE: ShelfTool = {
    ...ADDS_A_SITE,
    versionInUse: 2,
    waitingVersion: null,
    sites: [
      { ...NPM, allowed: true },
      { ...GITHUB, allowed: false },
    ],
  };

  it("allows a site refused on the review, for the version shown", async () => {
    const { page, sent } = await opened(REFUSED_ONE, <AccessTab />, { [PUT]: ok(REFUSED_ONE) });
    expect(shownText(page)).toContain("It can send things to this site, and to no other.");
    expect(shownText(page)).not.toContain("anywhere on the internet");

    await setSite(page, GITHUB.site, "Allowed");
    expect(changes(sent)).toEqual([
      { request: PUT, body: { version: 2, site: GITHUB.site, allowed: true } },
    ]);
  });

  it("says nothing of where a tool with no version in use sends, but that its review shows it", async () => {
    const waits: ShelfTool = {
      ...TOOL,
      versionInUse: null,
      waitingVersion: 1,
      versions: [versionNaming(1, [NPM])],
    };
    const { page } = await opened(waits, <AccessTab />);
    expect(shownText(page)).toContain(
      "No version is in use yet, so it can't send anything anywhere. The review of version 1 shows where it could.",
    );
    expect(shownText(page)).not.toContain("Any address on the internet");
  });

  it("adds up what it was refused, and folds what stays open", async () => {
    const { page } = await opened(REFUSED_ONE, <AccessTab />, {
      [`GET ${PATH}/refused-sites`]: ok({
        sites: [
          { site: "objects.example.com", times: 3 },
          { site: "cdn.example.com", times: 1 },
        ],
      }),
    });
    await until(() =>
      expect(shownText(page)).toContain(
        "Refused in the last 7 days: objects.example.com, 3 times; cdn.example.com, once.",
      ),
    );

    expect(page.querySelector(".tool-open-limits")).toBeNull();
    await press(page, "3 ways stay open");
    expect(page.querySelectorAll(".tool-open-limits li")).toHaveLength(3);
  });

  it("offers the whole internet to a version that names no sites", async () => {
    const leftHeld: ShelfTool = {
      ...NAMES_NONE,
      versionInUse: 2,
      waitingVersion: null,
      sites: [{ site: NPM.site, reason: null, allowed: true }],
    };
    const { page, sent } = await opened(leftHeld, <AccessTab />, { [PUT]: ok(leftHeld) });
    expect(shownText(page)).toContain("Version 2 names no sites");

    await press(page, "Allow the whole internet");
    expect(changes(sent)).toEqual([{ request: PUT, body: { version: 2, sites: null } }]);
  });
});
