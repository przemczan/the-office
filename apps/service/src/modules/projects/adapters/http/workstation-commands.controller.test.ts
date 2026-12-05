import type { INestApplication } from "@nestjs/common";
import { projectWebEventSchema, workstationCommandRunsSchema } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { WorkstationCommands } from "../../application/workstation-commands.js";
import { projectsHttp, startProjectsApplication } from "../../projects.controller.fixtures.js";
import {
  createTemporaryRepository,
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../git/temporary-repository.fixtures.js";

let repository: TemporaryRepository;
let app: INestApplication;
let url: string;
const published: DomainEvent[] = [];

beforeAll(async () => {
  repository = await createTemporaryRepository();
});

afterAll(async () => {
  await repository.remove();
});

beforeEach(async () => {
  ({ app, url } = await startProjectsApplication(repository));
  published.length = 0;
  app.get(EventBus).subscribeToEveryEvent((event) => void published.push(event));
});

afterEach(async () => {
  await app.close();
});

const { addProject } = projectsHttp(() => ({ app, url, published, repository }));

describe("GET /api/projects/:id/workstation-commands", REAL_GIT_TEST, () => {
  it("lists the Project's runs newest first, with absent fields left out, and announces each run", async () => {
    const project = await addProject();
    const asked = {
      projectId: project.id,
      why: "check the shell",
      askedBy: { roleKey: "developer", name: "Dev" },
      threadId: "thread-1",
    };
    const first = await app.get(WorkstationCommands).run({ ...asked, commandLine: "echo one" });
    const second = await app
      .get(WorkstationCommands)
      .run({ ...asked, commandLine: "echo two", approvedBy: "Ann" });

    const response = await fetch(`${url}/api/projects/${project.id}/workstation-commands`);

    expect(response.status).toBe(200);
    const { runs } = workstationCommandRunsSchema.parse(await response.json());
    expect(runs.map((run) => run.id)).toEqual([second.id, first.id]);
    expect(runs[0]).toMatchObject({ approvedBy: "Ann", outcome: "passed", exitCode: 0 });
    expect(runs[0]?.output).toContain("two");
    expect(runs[1]).not.toHaveProperty("approvedBy");
    expect(runs[1]).not.toHaveProperty("taskId");
    const events = published
      .filter((event) => event.constructor.name === "WorkstationCommandFinished")
      .map((event) => projectWebEventSchema.parse(app.get(WebEventForwarding).toWebEvent(event)));
    expect(events).toEqual([
      expect.objectContaining({
        type: "project.workstation-command-finished",
        projectId: project.id,
      }),
      expect.objectContaining({
        type: "project.workstation-command-finished",
        projectId: project.id,
      }),
    ]);
  });

  it("answers 404 for a Project that isn't there", async () => {
    const response = await fetch(`${url}/api/projects/nope/workstation-commands`);
    expect(response.status).toBe(404);
  });
});
