import type { INestApplication } from "@nestjs/common";
import {
  DETACH_OFFICE_CLONE_ACTION,
  DISCARD_CLONE_CHANGES_ACTION,
  FAST_FORWARD_BRANCH_ACTION,
  gitStateOperationSchema,
  projectRefusalSchema,
} from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { SIGNED_IN_FOR_TESTS } from "../../../../platform/http/signed-in-requests.fixtures.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { ProjectServerValues } from "../../../mcp-servers/index.js";
import { CiRunWatch } from "../../application/ci-run-watch.js";
import {
  GitStateOperations,
  type GitStateOperationAnswer,
  type GitStateOperationRequest,
} from "../../application/git-state-operations.js";
import { IssueImport } from "../../application/issue-import.js";
import { ProjectFeatures } from "../../application/project-features.js";
import { ProjectImages } from "../../application/project-images.js";
import { ProjectIssueHosts } from "../../application/project-issue-hosts.js";
import { ProjectService } from "../../application/project-service.js";
import { PullRequestActions } from "../../application/pull-request-actions.js";
import { RepositoryFiles } from "../../application/repository-files.js";
import { RunEnvironmentSetUpRegistry } from "../../application/run-environment-set-up-registry.js";
import { SessionPeople } from "../../application/session-people.js";
import { WorkflowStarts } from "../../application/workflow-starts.js";
import {
  startedRecordOf,
  type GitStateOperationKind,
  type GitStateOperationRecord,
} from "../../domain/git-state-operation.js";
import { ProjectNotFound } from "../../domain/project-not-found.js";
import { ProjectRepository } from "../../ports/project-repository.js";
import { PullRequestRepository } from "../../ports/pull-request-repository.js";
import { ProjectOfficeActionsController } from "../http/project-office-actions.controller.js";
import { ProjectGitStateOfficeActions } from "./project-git-state-office-actions.js";
import { ProjectResponder } from "../http/project-responder.js";
import { ProjectOfficeActions } from "./project-office-actions.js";

const PROJECT = { id: "shop", name: "Shop", path: "/office/repositories/github.com/acme/shop" };
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const TO = "fedcba9876543210fedcba9876543210fedcba98";
const WHY = "The base branch is behind its remote.";

/**
 * GitStateOperations as a test sets it: each operation's refusals by name (none unless set), each
 * operation done unless `failure` is set, its record kept; every call kept in `calls`.
 */
class GitStateOperationsForTests {
  readonly refusals = new Map<string, readonly string[]>();
  readonly records: GitStateOperationRecord[] = [];
  readonly calls: { readonly operation: string; readonly request: GitStateOperationRequest }[] = [];
  failure: string | undefined;
  commits: { readonly count: number; readonly subjects: readonly string[] } | undefined;

  async discardCloneChangesRefusals(projectId: string) {
    return this.refusalsOf("discard", projectId);
  }

  async detachOfficeCloneRefusals(projectId: string) {
    return this.refusalsOf("detach", projectId);
  }

  async fastForwardBranchRefusals(projectId: string) {
    return this.refusalsOf("fast-forward", projectId);
  }

  async discardCloneChanges(
    projectId: string,
    { expectedHead, paths }: { readonly expectedHead: string; readonly paths: readonly string[] },
    request: GitStateOperationRequest,
  ): Promise<GitStateOperationAnswer> {
    return this.operate("discard", projectId, request, "discard-clone-changes", {
      folder: PROJECT.path,
      branch: "main",
      before: { head: expectedHead, branch: "main", paths },
      after: { head: expectedHead, branch: "main", paths },
    });
  }

  async detachOfficeClone(
    projectId: string,
    { expectedHead }: { readonly expectedHead: string },
    request: GitStateOperationRequest,
  ): Promise<GitStateOperationAnswer> {
    return this.operate("detach", projectId, request, "detach-office-clone", {
      folder: PROJECT.path,
      branch: "main",
      before: { head: expectedHead, branch: "main" },
      after: { head: expectedHead, branch: null },
    });
  }

  async fastForwardBranch(
    projectId: string,
    { branch, from, to }: { readonly branch: string; readonly from: string; readonly to: string },
    request: GitStateOperationRequest,
  ): Promise<GitStateOperationAnswer> {
    return this.operate("fast-forward", projectId, request, "fast-forward-branch", {
      folder: null,
      branch,
      before: { head: from, branch },
      after: { head: to, branch },
    });
  }

  async find(id: string) {
    return this.records.find((record) => record.id === id);
  }

  async ownCheckoutOf(projectId: string) {
    this.known(projectId);
    return { folder: PROJECT.path, branch: "main" };
  }

  async commitsBetween(projectId: string) {
    this.known(projectId);
    return this.commits;
  }

  private async refusalsOf(operation: string, projectId: string): Promise<readonly string[]> {
    this.known(projectId);
    return this.refusals.get(operation) ?? [];
  }

  private async operate(
    name: string,
    projectId: string,
    request: GitStateOperationRequest,
    operation: GitStateOperationKind,
    state: Pick<GitStateOperationRecord, "folder" | "branch" | "before"> & {
      readonly after: NonNullable<GitStateOperationRecord["after"]>;
    },
  ): Promise<GitStateOperationAnswer> {
    this.known(projectId);
    this.calls.push({ operation: name, request });
    const reasons = this.refusals.get(name);
    if (reasons !== undefined) return { outcome: "refused", reasons };
    const id = `operation-${this.records.length + 1}`;
    const started = startedRecordOf({
      id,
      projectId,
      taskId: null,
      operation,
      folder: state.folder,
      branch: state.branch,
      why: request.why,
      author: request.author,
      before: state.before,
      startedAt: new Date("2026-12-08T10:00:00.000Z"),
    });
    const endedAt = new Date("2026-12-08T10:00:01.000Z");
    if (this.failure !== undefined) {
      this.records.push({ ...started, outcome: "failed", detail: this.failure, endedAt });
      return { outcome: "failed", operationId: id, detail: this.failure };
    }
    this.records.push({ ...started, outcome: "done", after: state.after, endedAt });
    return { outcome: "done", operationId: id, before: state.before, after: state.after };
  }

  private known(projectId: string): void {
    if (projectId !== PROJECT.id) throw new ProjectNotFound(projectId);
  }
}

describe("discard_clone_changes, detach_office_clone and fast_forward_branch", () => {
  let app: INestApplication;
  let url: string;
  let operations: GitStateOperationsForTests;

  beforeAll(async () => {
    ({ app, url } = await startTestApplication({
      controllers: [ProjectOfficeActionsController],
      providers: [
        // What the other Office actions of Projects carry out with isn't used by these tests.
        ...[
          ProjectRepository,
          CiRunWatch,
          WorkflowStarts,
          ProjectFeatures,
          ProjectImages,
          ProjectIssueHosts,
          IssueImport,
          RepositoryFiles,
          ProjectServerValues,
          PullRequestActions,
          PullRequestRepository,
          ProjectResponder,
        ].map((provide) => ({ provide, useValue: {} })),
        {
          provide: ProjectService,
          useValue: {
            read: async (id: string) => {
              if (id !== PROJECT.id) throw new ProjectNotFound(id);
              return PROJECT;
            },
          },
        },
        { provide: GitStateOperations, useClass: GitStateOperationsForTests },
        RunEnvironmentSetUpRegistry,
        OfficeToolRegistry,
        SessionPeople,
        ProjectGitStateOfficeActions,
        ProjectOfficeActions,
      ],
    }));
    app.get(SessionPeople).provide({
      personInSession: async (sessionId) => (sessionId === "s-1" ? "caretaker" : undefined),
      cardInSession: async () => undefined,
      taskInSession: async () => undefined,
      threadInSession: async (sessionId) => `thread-of-${sessionId}`,
      askedByInSession: async () => ({ userId: "user-ann", name: "Ann Lee" }),
    });
  });

  beforeEach(() => {
    operations = app.get(GitStateOperations) as unknown as GitStateOperationsForTests;
    operations.refusals.clear();
    operations.records.length = 0;
    operations.calls.length = 0;
    operations.failure = undefined;
    operations.commits = undefined;
  });

  afterAll(async () => {
    await app.close();
  });

  function post(path: string, body: unknown): Promise<Response> {
    return fetch(`${url}/api${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  function toolOf(name: string): OfficeTool & { authority: NonNullable<OfficeTool["authority"]> } {
    const [tool] = app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
    if (tool?.authority === undefined) throw new Error(`${name} has no authority.`);
    return tool as OfficeTool & { authority: NonNullable<OfficeTool["authority"]> };
  }

  describe("the routes", () => {
    it("discard in The Office's clone, answering the record as the signed-in user's", async () => {
      const response = await post(`/projects/${PROJECT.id}/office-clone/discard`, {
        expectedHead: HEAD,
        paths: ["notes.txt"],
        why: WHY,
      });

      expect(response.status).toBe(200);
      expect(gitStateOperationSchema.parse(await response.json())).toEqual({
        id: "operation-1",
        projectId: PROJECT.id,
        taskId: null,
        operation: "discard-clone-changes",
        folder: PROJECT.path,
        branch: "main",
        why: WHY,
        madeBy: { kind: "user", userId: SIGNED_IN_FOR_TESTS.userId },
        askedBy: null,
        allowedBy: null,
        before: { head: HEAD, branch: "main", paths: ["notes.txt"] },
        after: { head: HEAD, branch: "main", paths: ["notes.txt"] },
        outcome: "done",
        detail: null,
        startedAt: "2026-12-08T10:00:00.000Z",
        endedAt: "2026-12-08T10:00:01.000Z",
      });
    });

    it("detach the clone and fast-forward a branch, the branch in the body", async () => {
      const detached = await post(`/projects/${PROJECT.id}/office-clone/detach`, {
        expectedHead: HEAD,
        why: WHY,
      });
      const forwarded = await post(`/projects/${PROJECT.id}/branches/fast-forward`, {
        branch: "main",
        from: HEAD,
        to: TO,
        why: WHY,
      });

      expect(detached.status).toBe(200);
      expect(gitStateOperationSchema.parse(await detached.json())).toMatchObject({
        operation: "detach-office-clone",
        after: { head: HEAD, branch: null },
      });
      expect(forwarded.status).toBe(200);
      expect(gitStateOperationSchema.parse(await forwarded.json())).toMatchObject({
        operation: "fast-forward-branch",
        folder: null,
        before: { head: HEAD, branch: "main" },
        after: { head: TO, branch: "main" },
      });
    });

    it("answer a failed operation 200 with its record, failed in git's words", async () => {
      operations.failure = "fatal: Not possible to fast-forward, aborting.";

      const response = await post(`/projects/${PROJECT.id}/branches/fast-forward`, {
        branch: "main",
        from: HEAD,
        to: TO,
        why: WHY,
      });

      expect(response.status).toBe(200);
      expect(gitStateOperationSchema.parse(await response.json())).toMatchObject({
        outcome: "failed",
        detail: "fatal: Not possible to fast-forward, aborting.",
        after: null,
      });
    });

    it("refuse 422 with every reason", async () => {
      operations.refusals.set("detach", ["/office/repositories/… is already detached."]);

      const response = await post(`/projects/${PROJECT.id}/office-clone/detach`, {
        expectedHead: HEAD,
        why: WHY,
      });

      expect(response.status).toBe(422);
      expect(projectRefusalSchema.parse(await response.json()).reasons).toEqual([
        "/office/repositories/… is already detached.",
      ]);
    });

    it("answer 404 for a Project that doesn't exist", async () => {
      const response = await post(`/projects/nowhere/office-clone/detach`, {
        expectedHead: HEAD,
        why: WHY,
      });

      expect(response.status).toBe(404);
    });

    it("answer 400 for a commit that isn't a full id, or a blank why", async () => {
      const short = await post(`/projects/${PROJECT.id}/branches/fast-forward`, {
        branch: "main",
        from: "0123abc",
        to: TO,
        why: WHY,
      });
      const blank = await post(`/projects/${PROJECT.id}/office-clone/detach`, {
        expectedHead: HEAD,
        why: "   ",
      });

      expect(short.status).toBe(400);
      expect(blank.status).toBe(400);
      expect(operations.calls).toEqual([]);
    });
  });

  describe("the tools", () => {
    it("tell the Agent to read first, and that they never delete a branch or push", () => {
      for (const action of [
        DISCARD_CLONE_CHANGES_ACTION,
        DETACH_OFFICE_CLONE_ACTION,
        FAST_FORWARD_BRANCH_ACTION,
      ]) {
        const { description } = toolOf(action.name);
        expect(description).toContain("read_git_state");
        expect(description).toContain("It never deletes a branch and never pushes.");
      }
    });

    it("are refused by their check before a call is held, and judged afresh on the repeat", async () => {
      const { authority } = toolOf(DETACH_OFFICE_CLONE_ACTION.name);
      const input = { projectId: PROJECT.id, expectedHead: HEAD, why: WHY };
      operations.refusals.set("detach", ["The HEAD of the clone changed since it was read."]);

      expect(await authority.check?.(input, anOfficeToolCall("s-1"))).toBe(
        "The HEAD of the clone changed since it was read.",
      );
      operations.refusals.clear();
      expect(await authority.check?.(input, anOfficeToolCall("s-1"))).toBeUndefined();
      operations.refusals.set("detach", ["The clone has changes nobody committed."]);
      // The repeat after Allow once asks the check again, which refuses with the state of its time.
      expect(await authority.check?.(input, anOfficeToolCall("s-1"))).toBe(
        "The clone has changes nobody committed.",
      );
      expect(
        await authority.check?.({ ...input, projectId: "nowhere" }, anOfficeToolCall("s-1")),
      ).toBe('There is no Project "nowhere".');
      expect(operations.calls).toEqual([]);
    });

    it("count a discard in the clone's paths, which the card's fold lists", async () => {
      const paths = Array.from({ length: 21 }, (_, at) => `file-${at + 1}.txt`);

      expect(
        await toolOf(DISCARD_CLONE_CHANGES_ACTION.name).authority.approvalLines?.(
          { projectId: PROJECT.id, expectedHead: HEAD, paths, why: WHY },
          anOfficeToolCall("s-1"),
        ),
      ).toEqual([
        "Discard the uncommitted changes in Shop's own checkout (The Office's clone)",
        `Folder: ${PROJECT.path}`,
        "Stays at 0123456789ab",
        "21 paths go, each listed under Paths below",
        "Ignored files, such as dependencies, stay",
        `Why: ${WHY}`,
      ]);
    });

    it("list a detach's folder and the branch it frees", async () => {
      expect(
        await toolOf(DETACH_OFFICE_CLONE_ACTION.name).authority.approvalLines?.(
          { projectId: PROJECT.id, expectedHead: HEAD, why: WHY },
          anOfficeToolCall("s-1"),
        ),
      ).toEqual([
        `Folder: ${PROJECT.path}`,
        "main is free; the checkout stays at 0123456789ab",
        `Why: ${WHY}`,
      ]);
    });

    it("list a fast-forward's move with up to 5 subjects, or the move alone when git can't count", async () => {
      const { authority } = toolOf(FAST_FORWARD_BRANCH_ACTION.name);
      const input = { projectId: PROJECT.id, branch: "main", from: HEAD, to: TO, why: WHY };
      operations.commits = { count: 7, subjects: ["Seven", "Six", "Five", "Four", "Three"] };

      expect(await authority.approvalLines?.(input, anOfficeToolCall("s-1"))).toEqual([
        "main: 0123456789ab → fedcba987654, 7 commits",
        "Seven",
        "Six",
        "Five",
        "Four",
        "Three",
        `Why: ${WHY}`,
      ]);
      operations.commits = undefined;
      expect(await authority.approvalLines?.(input, anOfficeToolCall("s-1"))).toEqual([
        "main: 0123456789ab → fedcba987654",
        `Why: ${WHY}`,
      ]);
    });

    it("answer what changed with the operation's id, made by the person from their Thread", async () => {
      const answer = await toolOf(FAST_FORWARD_BRANCH_ACTION.name).run(
        { projectId: PROJECT.id, branch: "main", from: HEAD, to: TO, why: WHY },
        { ...anOfficeToolCall("s-1"), allowedBy: { userId: "user-ben", name: "Ben Ito" } },
      );

      expect(answer).toEqual({
        isError: false,
        text: "Fast-forwarded main from 0123456789ab to fedcba987654; the ref alone moved (operation operation-1).",
      });
      expect(operations.calls[0]?.request.author).toEqual({
        madeBy: { kind: "person", roleKey: "caretaker", threadId: "thread-of-s-1" },
        askedBy: "user-ann",
        allowedBy: "user-ben",
      });
    });

    it("record the Consultant's Role key when their Allow once let the call run", async () => {
      await toolOf(DETACH_OFFICE_CLONE_ACTION.name).run(
        { projectId: PROJECT.id, expectedHead: HEAD, why: WHY },
        { ...anOfficeToolCall("s-1"), allowedByConsultant: "reviewer" },
      );

      expect(operations.calls[0]?.request.author.allowedBy).toBe("reviewer");
    });

    it("answer a refusal and a failure in words", async () => {
      operations.refusals.set("discard", ["Nothing is uncommitted in the clone."]);
      const refused = await toolOf(DISCARD_CLONE_CHANGES_ACTION.name).run(
        { projectId: PROJECT.id, expectedHead: HEAD, paths: ["a"], why: WHY },
        anOfficeToolCall("s-1"),
      );
      operations.refusals.clear();
      operations.failure = "fatal: cannot lock ref";
      const failed = await toolOf(DETACH_OFFICE_CLONE_ACTION.name).run(
        { projectId: PROJECT.id, expectedHead: HEAD, why: WHY },
        anOfficeToolCall("s-1"),
      );

      expect(refused).toEqual({ isError: true, text: "Nothing is uncommitted in the clone." });
      expect(failed).toEqual({
        isError: false,
        text: "It failed, in git's words (operation operation-1): fatal: cannot lock ref",
      });
    });
  });
});
