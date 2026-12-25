import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../platform/events/event-bus.js";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { ProjectAdded, ProjectRenamed } from "../domain/project-events.js";
import type { Project } from "../domain/project.js";
import { aProject } from "../domain/project.fixtures.js";
import type { CodeHost } from "../ports/code-host.js";
import type { Git } from "../ports/git.js";
import type { ProjectRepository } from "../ports/project-repository.js";
import { CodeHosts } from "./code-hosts.js";
import { ExternalCallProjects } from "./external-call-projects.js";
import { ProjectIssueHosts } from "./project-issue-hosts.js";

const GITHUB = "https://github.com/";
const gitHub = {
  name: "GitHub",
  reaches: (remoteUrl: string) => remoteUrl.startsWith(GITHUB),
  repositoryOf: (remoteUrl: string) => {
    const [owner = "", name = ""] = remoteUrl.slice(GITHUB.length).split("/");
    return { owner, name };
  },
} as unknown as CodeHost;

const shop = aProject({ id: "shop", name: "Shop", path: "/code/shop" });
const site = aProject({ id: "site", name: "Site", path: "/code/site" });
const SHOP_REPOSITORY = { repository: { owner: "office", name: "shop" } };

describe("ExternalCallProjects", () => {
  let projects: Project[];
  /** Each Project folder's remote, as its git config has it. */
  let remotes: Record<string, string>;
  let events: EventBus;
  let list: ReturnType<typeof vi.fn<ProjectRepository["list"]>>;
  let git: {
    [Read in "trackingMarkOf" | "upstreamOf" | "fetchUrlOf"]: ReturnType<typeof vi.fn<Git[Read]>>;
  };
  let issueHosts: ProjectIssueHosts;
  let index: ExternalCallProjects;

  beforeEach(() => {
    projects = [shop, site];
    remotes = { "/code/shop": `${GITHUB}office/Shop`, "/code/site": `${GITHUB}office/site` };
    events = new EventBus();
    list = vi.fn<ProjectRepository["list"]>(async () => projects);
    git = {
      trackingMarkOf: vi.fn<Git["trackingMarkOf"]>(async (path) => remotes[path]),
      upstreamOf: vi.fn<Git["upstreamOf"]>(async () => ({ remote: "origin", branch: "main" })),
      fetchUrlOf: vi.fn<Git["fetchUrlOf"]>(async (path) => remotes[path] ?? ""),
    };
    const codeHosts = new CodeHosts([gitHub]);
    issueHosts = new ProjectIssueHosts(git as unknown as Git, codeHosts);
    index = new ExternalCallProjects(
      externalCallsForTests(),
      { list } as unknown as ProjectRepository,
      issueHosts,
      codeHosts,
      events,
      new OfficeDataDirectory("/office"),
    );
  });

  /** Starts the index and waits until it has read every Project. */
  async function started(): Promise<void> {
    index.onApplicationBootstrap();
    await index.fill();
  }

  it("names a Project by its id, folder, worktree and repository, with no query and no git", async () => {
    await started();
    list.mockClear();
    for (const read of Object.values(git)) read.mockClear();

    expect(index.nameOf({ projectId: "shop" })).toBe("Shop");
    expect(index.nameOf({ folder: "/code/shop" })).toBe("Shop");
    expect(index.nameOf({ folder: "/code/shop/apps/web" })).toBe("Shop");
    expect(index.nameOf({ folder: "/office/worktrees/site/a-task" })).toBe("Site");
    expect(index.nameOf(SHOP_REPOSITORY)).toBe("Shop");

    expect(list).not.toHaveBeenCalled();
    for (const read of Object.values(git)) expect(read).not.toHaveBeenCalled();
  });

  it("names no Project for a folder or repository that is none's", async () => {
    await started();

    expect(index.nameOf({ folder: "/code/shopping" })).toBeUndefined();
    expect(index.nameOf({ folder: "/tmp/office-repository-1" })).toBeUndefined();
    expect(index.nameOf({ folder: "/office/worktrees/gone/a-task" })).toBeUndefined();
    expect(index.nameOf({ repository: { owner: "other", name: "shop" } })).toBeUndefined();
    expect(index.nameOf({ projectId: "gone" })).toBeUndefined();
  });

  it("names the nearest Project of a folder inside two", async () => {
    projects = [shop, aProject({ id: "web", name: "Web", path: "/code/shop/web" })];
    await started();

    expect(index.nameOf({ folder: "/code/shop/web/src" })).toBe("Web");
  });

  it("names no Project for a repository two share, though each folder still tells", async () => {
    remotes["/code/site"] = `${GITHUB}office/shop`;
    await started();

    expect(index.nameOf(SHOP_REPOSITORY)).toBeUndefined();
    expect(index.nameOf({ folder: "/code/site" })).toBe("Site");
  });

  it("names no Project by repository until every Project's is read", async () => {
    let answer: ((url: string) => void) | undefined;
    git.fetchUrlOf.mockImplementation((path) =>
      path === "/code/site"
        ? new Promise((resolve) => (answer = resolve))
        : Promise.resolve(remotes[path] ?? ""),
    );
    index.onApplicationBootstrap();
    await vi.waitFor(() => expect(git.fetchUrlOf).toHaveBeenCalledTimes(2));

    expect(index.nameOf(SHOP_REPOSITORY)).toBeUndefined();
    expect(index.nameOf({ folder: "/code/shop" })).toBe("Shop");
    answer?.(`${GITHUB}office/site`);
    await vi.waitFor(() => expect(index.nameOf(SHOP_REPOSITORY)).toBe("Shop"));
  });

  it("follows a renamed Project, an added one and a remote that changed", async () => {
    projects = [shop];
    await started();

    await events.publish(new ProjectRenamed("shop", "Store"));
    expect(index.nameOf({ folder: "/code/shop" })).toBe("Store");
    expect(index.nameOf(SHOP_REPOSITORY)).toBe("Store");

    await events.publish(new ProjectAdded(site));
    await vi.waitFor(() =>
      expect(index.nameOf({ repository: { owner: "office", name: "site" } })).toBe("Site"),
    );

    remotes["/code/shop"] = `${GITHUB}office/store`;
    await issueHosts.of(shop);
    expect(index.nameOf(SHOP_REPOSITORY)).toBeUndefined();
    expect(index.nameOf({ repository: { owner: "office", name: "store" } })).toBe("Store");
  });

  it("starts with the Projects unread when they can't be listed", async () => {
    list.mockRejectedValue(new Error("The database is down"));

    index.onApplicationBootstrap();
    await vi.waitFor(() => expect(list).toHaveBeenCalled());

    expect(index.nameOf({ projectId: "shop" })).toBeUndefined();
  });
});
