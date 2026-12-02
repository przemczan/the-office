import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  commitOnOrigin,
  gitIn,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import {
  PUBLISHING_TEST,
  PublishingTestbed,
  commitMessage,
} from "../adapters/git/publishing-testbed.fixtures.js";
import type { Project } from "../domain/project.js";
import type { Publication } from "../domain/publication.js";

// A Publish a branch Task's Publish (spec §2.3.4), on real git: the Task's worktree holds its
// source branch, which lands on its target by a merge or opens a pull request into it.
let testbed: PublishingTestbed;
let repository: TemporaryRepository;
let project: Project;
let targets = 0;

beforeAll(async () => {
  testbed = await PublishingTestbed.create();
  ({ repository } = testbed);
  project = testbed.pullRequestProject();
});

beforeEach(() => {
  testbed.pullRequests.reset();
  testbed.records.kept.clear();
  testbed.issueLinks.links.clear();
});

afterAll(async () => {
  await testbed.remove();
});

/** A target branch at the origin's main, on the origin too unless `localOnly`. */
function aTarget({ localOnly = false } = {}): string {
  targets += 1;
  const target = `release-${targets}`;
  gitIn(repository.path, "fetch", "--quiet", "origin");
  gitIn(repository.path, "branch", target, "origin/main");
  if (!localOnly) gitIn(repository.path, "push", "--quiet", "origin", target);
  return target;
}

interface Publisher {
  readonly publisher: string;
  readonly source: string;
  readonly sourceCommit: string;
}

/** A Publish a branch Task whose source is a branch with one commit adding `file`. */
async function aPublisher(
  target: string,
  choice: {
    action?: "merge" | "open-pull-request";
    commits?: "squash" | "keep";
    file?: string;
  } = {},
): Promise<Publisher> {
  const held = await testbed.aTaskWithACommit(project, choice.file);
  const publisher = `publisher-${held.taskId}`;
  testbed.taskBases.branchPublications.set(publisher, {
    source: held.branch,
    target,
    action: choice.action,
    commits: choice.commits,
  });
  await testbed.worktrees.open(project, publisher);
  return { publisher, source: held.branch, sourceCommit: held.commit };
}

function publish({ publisher }: Publisher): Promise<Publication> {
  return testbed.publishing.publish(project, publisher, commitMessage, "publishing-mode");
}

function rev(revision: string): string {
  return gitIn(repository.path, "rev-parse", revision);
}

function parentsOf(commit: string): string[] {
  return gitIn(repository.path, "rev-list", "--parents", "-n", "1", commit).split(" ").slice(1);
}

describe("A Publish a branch Task merging with Squash into one commit", PUBLISHING_TEST, () => {
  it("lands one commit of the source's tree on an unmoved target and pushes both", async () => {
    const target = aTarget();
    const before = rev(target);
    const task = await aPublisher(target);

    const publication = await publish(task);

    expect(publication).toMatchObject({
      kind: "merged",
      branch: task.source,
      into: { remote: "origin", branch: target },
      subject: commitMessage.subject,
      head: task.sourceCommit,
      baseTakenIn: "not-needed",
    });
    const commit = (publication as { commit: string }).commit;
    expect(parentsOf(commit)).toEqual([before]);
    expect(rev(`${commit}^{tree}`)).toBe(rev(`${task.sourceCommit}^{tree}`));
    expect(gitIn(repository.path, "log", "-1", "--format=%B", commit)).toBe(commitMessage.whole);
    expect(testbed.localCommitOf(target)).toBe(commit);
    expect(testbed.originCommitOf(target)).toBe(commit);
    expect(testbed.originCommitOf(task.source)).toBe(task.sourceCommit);
    expect(rev(`refs/office/landed/${task.publisher}`)).toBe(commit);
    expect(rev(`refs/office/published-from/${task.publisher}`)).toBe(rev(`${task.sourceCommit}^`));
    expect(rev(`refs/office/published/${task.publisher}`)).toBe(task.sourceCommit);
    expect(testbed.pullRequests.requests).toEqual([]);
    // The Changes tab still shows the published diff, read from the published tip.
    const changes = await testbed.worktrees.changes(project, task.publisher);
    expect(changes.diff).toContain("+from the Task");
  });

  it("takes a moved target into the source by one merge commit, then lands one commit on it", async () => {
    const target = aTarget();
    const task = await aPublisher(target);
    const moved = await commitOnOrigin(repository, target, `beside-${task.publisher}.txt`);

    const publication = await publish(task);

    expect(publication).toMatchObject({ kind: "merged", baseTakenIn: "by-merge" });
    const { commit, head } = publication as { commit: string; head: string };
    expect(parentsOf(head)).toEqual([task.sourceCommit, moved]);
    expect(testbed.localCommitOf(task.source)).toBe(head);
    expect(testbed.originCommitOf(task.source)).toBe(head);
    expect(parentsOf(commit)).toEqual([moved]);
    expect(testbed.localCommitOf(target)).toBe(commit);
    expect(testbed.originCommitOf(target)).toBe(commit);
    expect(rev(`${commit}^{tree}`)).toBe(rev(`${head}^{tree}`));
    // Changes shows the one commit that landed, never the target's own move.
    expect(rev(`refs/office/published-from/${task.publisher}`)).toBe(moved);
    const changes = await testbed.worktrees.changes(project, task.publisher);
    expect(changes.diff).toContain("+from the Task");
    expect(changes.diff).not.toContain(`beside-${task.publisher}.txt`);
  });

  it("moves a target no remote has by itself, and pushes only the source", async () => {
    const target = aTarget({ localOnly: true });
    const task = await aPublisher(target);

    const publication = await publish(task);

    expect(publication.kind).toBe("merged");
    expect(testbed.localCommitOf(target)).toBe((publication as { commit: string }).commit);
    expect(testbed.originCommitOf(target)).toBeUndefined();
    expect(testbed.originCommitOf(task.source)).toBe(task.sourceCommit);
  });

  it("words the commit by the given message alone, whatever issues the Task has linked", async () => {
    const target = aTarget();
    const task = await aPublisher(target);
    await testbed.issueLinks.claim({
      id: randomUUID(),
      projectId: project.id,
      remoteUrl: await testbed.originUrl(),
      number: 7,
      taskId: task.publisher,
      title: "Issue 7",
      url: "https://github.com/notnullsoft/admin/issues/7",
      author: { login: "octocat", url: "https://github.com/octocat" },
      importedAt: new Date(),
      importedBy: { kind: "office" },
      closedOnHostAt: null,
      taskEndedAt: null,
      checkedAt: null,
    });

    await publish(task);

    expect(gitIn(repository.path, "log", "-1", "--format=%B", target)).toBe(commitMessage.whole);
  });
});

describe("A Publish a branch Task merging with Keep the commits", PUBLISHING_TEST, () => {
  it("carries the commits unchanged: a merge commit takes the moved target in, then the target fast-forwards", async () => {
    const target = aTarget();
    const task = await aPublisher(target, { commits: "keep" });
    const moved = await commitOnOrigin(repository, target, `beside-${task.publisher}.txt`);

    const publication = await publish(task);

    expect(publication).toMatchObject({ kind: "merged", baseTakenIn: "by-merge" });
    const { commit, head } = publication as { commit: string; head: string };
    expect(publication).not.toHaveProperty("subject");
    expect(commit).toBe(head);
    expect(parentsOf(head)).toEqual([task.sourceCommit, moved]);
    expect(testbed.localCommitOf(target)).toBe(head);
    expect(testbed.originCommitOf(target)).toBe(head);
    expect(testbed.originCommitOf(task.source)).toBe(head);
    expect(rev(`refs/office/landed/${task.publisher}`)).toBe(head);
    // The source moving on after Publish leaves Changes on what shipped.
    gitIn(repository.path, "update-ref", `refs/heads/${task.source}`, moved);
    const changes = await testbed.worktrees.changes(project, task.publisher);
    expect(changes.diff).toContain("+from the Task");
    expect(changes.diff).not.toContain(`beside-${task.publisher}.txt`);
  });

  it("fast-forwards an unmoved target to the source's tip", async () => {
    const target = aTarget();
    const task = await aPublisher(target, { commits: "keep" });

    const publication = await publish(task);

    expect(publication).toMatchObject({
      kind: "merged",
      commit: task.sourceCommit,
      head: task.sourceCommit,
      baseTakenIn: "not-needed",
    });
    expect(testbed.originCommitOf(target)).toBe(task.sourceCommit);
  });
});

describe("A Publish a branch Task's Publish that can't land", PUBLISHING_TEST, () => {
  it("ends Conflict naming the files, leaving the target and the source as they were", async () => {
    const target = aTarget();
    const file = `conflict-${targets}.txt`;
    const before = rev(target);
    const task = await aPublisher(target, { file });
    const moved = await commitOnOrigin(repository, target, file, "from the target\n");

    const publication = await publish(task);

    expect(publication).toMatchObject({
      kind: "base-moved",
      base: { remote: "origin", branch: target },
      conflictedFiles: [file],
    });
    expect(testbed.originCommitOf(target)).toBe(moved);
    expect(testbed.localCommitOf(target)).toBe(before);
    expect(testbed.localCommitOf(task.source)).toBe(task.sourceCommit);
    expect(testbed.originCommitOf(task.source)).toBeUndefined();
  });

  it("refuses a target checked out in a worktree, saying where", async () => {
    const target = aTarget();
    const task = await aPublisher(target);
    const elsewhere = `${repository.folder}/holds-${target}`;
    gitIn(repository.path, "worktree", "add", "--quiet", elsewhere, target);
    const before = rev(target);

    const publication = await publish(task);

    gitIn(repository.path, "worktree", "remove", "--force", elsewhere);
    expect(publication).toMatchObject({
      kind: "failed",
      error: expect.stringContaining(`The Target branch ${target} is checked out in`),
    });
    expect(rev(target)).toBe(before);
    expect(testbed.originCommitOf(task.source)).toBeUndefined();
  });

  it("has nothing to publish when the target holds every commit of the source", async () => {
    const task = await aPublisher(aTarget());
    const target = `contains-${task.publisher}`;
    gitIn(repository.path, "branch", target, task.sourceCommit);
    testbed.taskBases.branchPublications.set(task.publisher, { source: task.source, target });

    await expect(publish(task)).resolves.toEqual({
      kind: "nothing-to-publish",
      branch: task.source,
      base: { remote: "origin", branch: target },
    });
  });
});

describe("A Publish a branch Task opening a pull request", PUBLISHING_TEST, () => {
  it("pushes the source without force and opens it into the target, recording Squash as the recommended method", async () => {
    const target = aTarget();
    const task = await aPublisher(target, { action: "open-pull-request", commits: "squash" });
    const before = rev(target);
    testbed.published.length = 0;

    const publication = await publish(task);

    expect(publication).toEqual({
      kind: "pull-request-opened",
      branch: task.source,
      url: "https://github.com/notnullsoft/admin/pull/1",
    });
    expect(testbed.originCommitOf(task.source)).toBe(task.sourceCommit);
    expect(testbed.originCommitOf(target)).toBe(before);
    expect(testbed.pullRequests.requests).toEqual([
      {
        remoteUrl: await testbed.originUrl(),
        baseBranch: target,
        branch: task.source,
        title: commitMessage.subject,
        body: commitMessage.body,
      },
    ]);
    const [recorded] = await testbed.records.listOpen(project.id);
    expect(recorded).toMatchObject({
      taskId: task.publisher,
      baseBranch: target,
      branch: task.source,
      recommendedMergeMethod: "squash",
    });
    expect(testbed.published.map((event) => event.constructor.name)).toContain("PullRequestOpened");
    expect(rev(`refs/office/published/${task.publisher}`)).toBe(task.sourceCommit);
  });

  it("records Keep the commits as a merge commit", async () => {
    const task = await aPublisher(aTarget(), { action: "open-pull-request", commits: "keep" });

    await publish(task);

    const [recorded] = await testbed.records.listOpen(project.id);
    expect(recorded?.recommendedMergeMethod).toBe("merge");
  });

  it("words a Keep the commits pull request by the source's one commit when the Task has no message of its own", async () => {
    const task = await aPublisher(aTarget(), { action: "open-pull-request", commits: "keep" });
    const subject = gitIn(repository.path, "log", "-1", "--format=%s", task.sourceCommit);

    await testbed.publishing.publish(
      project,
      task.publisher,
      { ...commitMessage, written: false },
      "publishing-mode",
    );

    expect(testbed.pullRequests.requests).toMatchObject([{ title: subject, body: "" }]);
  });

  it("keeps the Task's own message for a Keep the commits pull request, and the default for several commits", async () => {
    const written = await aPublisher(aTarget(), { action: "open-pull-request", commits: "keep" });
    await publish(written);
    const several = await aPublisher(aTarget(), { action: "open-pull-request", commits: "keep" });
    gitIn(
      testbed.worktrees.pathOf(project, several.publisher),
      "-c",
      "user.name=Someone",
      "-c",
      "user.email=someone@example.com",
      "commit",
      "--quiet",
      "--allow-empty",
      "-m",
      "Second",
    );
    const byDefault = { ...commitMessage, written: false };
    await testbed.publishing.publish(project, several.publisher, byDefault, "publishing-mode");

    expect(testbed.pullRequests.requests.map(({ title }) => title)).toEqual([
      commitMessage.subject,
      commitMessage.subject,
    ]);
  });

  it("finds the pull request already open from the source to the same target, not one to another", async () => {
    testbed.pullRequests.reusesOpen = true;
    const task = await aPublisher(aTarget(), { action: "open-pull-request" });
    const first = await publish(task);
    const again = await publish(task);
    const other = aTarget();
    testbed.taskBases.branchPublications.set(task.publisher, {
      source: task.source,
      target: other,
      action: "open-pull-request",
    });
    const another = await publish(task);

    expect(again).toEqual(first);
    expect(another).toMatchObject({
      kind: "pull-request-opened",
      url: "https://github.com/notnullsoft/admin/pull/3",
    });
  });

  it("is refused in plain words when the remote lacks the target, before anything is pushed", async () => {
    const target = aTarget({ localOnly: true });
    const task = await aPublisher(target, { action: "open-pull-request" });

    await expect(publish(task)).resolves.toEqual({
      kind: "failed",
      error: `The Target branch ${target} isn't on origin, so a pull request can't be opened into it. Push it there first, then run Publish again.`,
    });
    expect(testbed.originCommitOf(task.source)).toBeUndefined();
    expect(testbed.pullRequests.requests).toEqual([]);
  });

  it("is refused before the push when no pull request can be opened", async () => {
    const target = aTarget();
    const task = await aPublisher(target, { action: "open-pull-request" });
    testbed.pullRequests.blocker = "No one is signed in with GitHub.";

    await expect(publish(task)).resolves.toMatchObject({
      kind: "failed",
      error: expect.stringContaining("No one is signed in with GitHub."),
    });
    expect(testbed.originCommitOf(task.source)).toBeUndefined();
    expect(testbed.pullRequests.requests).toEqual([]);
  });

  it("ends Conflict naming the files when the source would conflict with the target, pushing nothing", async () => {
    const target = aTarget();
    const file = `pr-conflict-${targets}.txt`;
    const task = await aPublisher(target, { action: "open-pull-request", file });
    await commitOnOrigin(repository, target, file, "from the target\n");

    await expect(publish(task)).resolves.toMatchObject({
      kind: "base-moved",
      conflictedFiles: [file],
    });
    expect(testbed.originCommitOf(task.source)).toBeUndefined();
  });

  it("words the pull request by the given message alone, whatever issues the Task has linked", async () => {
    const task = await aPublisher(aTarget(), { action: "open-pull-request" });
    await testbed.issueLinks.claim({
      id: randomUUID(),
      projectId: project.id,
      remoteUrl: await testbed.originUrl(),
      number: 9,
      taskId: task.publisher,
      title: "Issue 9",
      url: "https://github.com/notnullsoft/admin/issues/9",
      author: { login: "octocat", url: "https://github.com/octocat" },
      importedAt: new Date(),
      importedBy: { kind: "office" },
      closedOnHostAt: null,
      taskEndedAt: null,
      checkedAt: null,
    });

    await publish(task);

    expect(testbed.pullRequests.requests.map(({ body }) => body)).toEqual([commitMessage.body]);
  });
});
