import type { INestApplication } from "@nestjs/common";
import { GIT_STATE_OPERATIONS_SHOWN, gitStateOperationsSchema } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GitStateOperationRepository } from "../../ports/git-state-operation-repository.js";
import { UserNamesForTests } from "../../ports/user-names.fixtures.js";
import { projectsHttp, startProjectsApplication } from "../../projects.controller.fixtures.js";
import {
  createTemporaryRepository,
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../git/temporary-repository.fixtures.js";

let repository: TemporaryRepository;
let app: INestApplication;
let url: string;

beforeAll(async () => {
  repository = await createTemporaryRepository();
});

afterAll(async () => {
  await repository.remove();
});

beforeEach(async () => {
  ({ app, url } = await startProjectsApplication(repository));
});

afterEach(async () => {
  await app.close();
});

const { addProject } = projectsHttp(() => ({ app, url, published: [], repository }));

const ANN = "0b5a5c6e-2222-4222-8222-222222222222";

function seed(projectId: string, at: number, userId: string | undefined) {
  return app.get(GitStateOperationRepository).start({
    id: crypto.randomUUID(),
    projectId,
    taskId: null,
    operation: "detach-office-clone",
    folder: "/office/repositories/shop",
    branch: "main",
    why: "Free the branch.",
    author:
      userId === undefined
        ? { madeBy: { kind: "person", roleKey: "caretaker" } }
        : { madeBy: { kind: "user", userId } },
    before: { head: "a".repeat(40), branch: "main" },
    startedAt: new Date(at),
  });
}

describe("GET /api/projects/:id/git-state-operations", REAL_GIT_TEST, () => {
  it("answers the newest operations first, at most the number shown, with users named", async () => {
    const project = await addProject();
    app.get(UserNamesForTests).names.set(ANN, "Ann Lee");
    const start = Date.parse("2100-01-01T10:00:00.000Z");
    const ids: string[] = [];
    for (let at = 0; at < GIT_STATE_OPERATIONS_SHOWN + 2; at += 1) {
      ids.push((await seed(project.id, start + at * 1000, at === 21 ? ANN : undefined)).id);
    }

    const response = await fetch(`${url}/api/projects/${project.id}/git-state-operations`);

    expect(response.status).toBe(200);
    const { operations } = gitStateOperationsSchema.parse(await response.json());
    expect(operations.map(({ id }) => id)).toEqual(ids.slice(2).toReversed());
    expect(operations).toHaveLength(GIT_STATE_OPERATIONS_SHOWN);
    expect(operations[0]).toMatchObject({
      operation: "detach-office-clone",
      madeByName: "Ann Lee",
    });
  });

  it("answers an empty list for a Project with none", async () => {
    const project = await addProject();

    const response = await fetch(`${url}/api/projects/${project.id}/git-state-operations`);

    expect(response.status).toBe(200);
    expect(gitStateOperationsSchema.parse(await response.json())).toEqual({ operations: [] });
  });

  it("answers 404 for a Project that isn't there", async () => {
    const response = await fetch(`${url}/api/projects/nope/git-state-operations`);
    expect(response.status).toBe(404);
  });
});
