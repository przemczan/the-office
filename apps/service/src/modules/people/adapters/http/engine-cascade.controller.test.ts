import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import { roleEngineCascadeSchema } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { RoleService } from "../../application/role-service.js";
import type { ProjectWithCascadeLevels } from "../../domain/engine-cascade.js";
import { aRoleCard } from "../../domain/role.fixtures.js";
import { ANN_LEE } from "../../domain/user.fixtures.js";
import { EngineCascadeModule } from "../../engine-cascade.module.js";
import { KnownProjectLevels } from "../../ports/known-project-levels.js";
import { WorkLevelsForTests } from "../../ports/known-work-levels.fixtures.js";
import { ProjectLevelsSaves } from "../../ports/project-levels-saves.js";

/** The Project "forced" forces Haiku at low effort on Claude Code, its default's type. */
const forced = { model: "claude-haiku-5-5", effort: "low" } as const;

@Injectable()
class TwoProjects implements KnownProjectLevels {
  private readonly projects: readonly ProjectWithCascadeLevels[] = [
    {
      projectId: "forced",
      projectName: "Forced",
      default: { engineType: "claude-code", engineId: "claude-code" },
      force: forced,
      people: [],
      standIns: { useOwnList: false, engineIds: [] },
    },
    {
      projectId: "quiet",
      projectName: "Quiet",
      default: null,
      force: null,
      people: [],
      standIns: { useOwnList: false, engineIds: [] },
    },
  ];

  async engineLevelsOf(projectId: string): Promise<ProjectWithCascadeLevels> {
    const project = this.projects.find((each) => each.projectId === projectId);
    if (!project) throw new Error(`No Project "${projectId}".`);
    return project;
  }

  async engineLevelsOfEveryProject(): Promise<readonly ProjectWithCascadeLevels[]> {
    return this.projects;
  }
}

/** No save of the Projects' levels to check. */
@Injectable()
class NoChecks implements ProjectLevelsSaves {
  register(): void {}
}

@Module({
  providers: [TwoProjects, NoChecks, WorkLevelsForTests],
  exports: [TwoProjects, NoChecks, WorkLevelsForTests],
})
class TwoProjectsModule {}

// What applies outside any Project follows the Office's default engine and stand-ins, which other
// files change on the run's shared database.
let database: FreshTestDatabase;
let officeData: string;
let app: INestApplication;
let url: string;

beforeAll(async () => {
  database = await freshTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

beforeEach(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-engine-cascade-"));
  ({ app, url } = await startTestApplication({
    database: { url: database.url },
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(officeData),
      EngineCascadeModule.register({
        imports: [TwoProjectsModule],
        knownProjectLevels: TwoProjects,
        knownWorkLevels: WorkLevelsForTests,
        projectLevelsSaves: NoChecks,
      }),
    ],
  }));
});

afterEach(async () => {
  await app.close();
  await rm(officeData, { recursive: true, force: true });
});

describe("GET /api/roles/:key/engine-cascade", () => {
  it("says what applies outside any Project and lists the Projects where something else does", async () => {
    const engineSettings = { "claude-code": { model: "claude-opus-5-5", effort: "high" } } as const;
    const title = `Cascade ${randomUUID().slice(0, 8)}`;
    const card = aRoleCard({ title, engineSettings });
    const { role } = await app.get(RoleService).hireFromScratch(card, [], ANN_LEE);

    const response = await fetch(`${url}/api/roles/${role.key}/engine-cascade`);

    const onClaudeCode = {
      engineId: "claude-code",
      engineType: "claude-code",
      engineName: "Claude Code",
    };
    expect(response.status).toBe(200);
    expect(roleEngineCascadeSchema.parse(await response.json())).toEqual({
      outsideProjects: {
        ...onClaudeCode,
        model: "claude-opus-5-5",
        level: "office",
        modelLevel: "person",
        effort: "high",
        effortLevel: "person",
      },
      elsewhereInProjects: [
        {
          projectId: "forced",
          ...onClaudeCode,
          ...forced,
          level: "project",
          modelLevel: "projectForce",
          effortLevel: "projectForce",
        },
      ],
    });
  });

  it("answers 404 for a Role nobody fills", async () => {
    const response = await fetch(`${url}/api/roles/nobody-${randomUUID()}/engine-cascade`);

    expect(response.status).toBe(404);
  });
});
