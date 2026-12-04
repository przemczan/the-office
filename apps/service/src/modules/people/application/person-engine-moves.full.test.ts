import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EngineReferenceMoves, FIRST_CLAUDE_CODE_ENGINE } from "../../engine/index.js";
import { PostgresRoleRepository } from "../adapters/postgres/postgres-role-repository.js";
import { aRole, aRoleCard } from "../domain/role.fixtures.js";
import { RoleCardChanged } from "../domain/role-events.js";
import { PersonEngineMoves } from "./person-engine-moves.js";

let app: INestApplication;
let repository: PostgresRoleRepository;
let moves: PersonEngineMoves;
let published: RoleCardChanged[];

beforeAll(async () => {
  ({ app } = await startTestApplication({ database: true, providers: [PostgresRoleRepository] }));
  repository = app.get(PostgresRoleRepository);
  const events = new EventBus();
  events.subscribe(RoleCardChanged, (event) => {
    published.push(event);
  });
  moves = new PersonEngineMoves(repository, events, new EngineReferenceMoves());
});

afterAll(async () => {
  await app.close();
});

async function aPersonOn(engineId: string | null, letGo = false): Promise<string> {
  const key = `role-${randomUUID()}`;
  const role = aRole({ key, card: aRoleCard({ engineId }) });
  await repository.add(letGo ? { ...role, letGoAt: new Date() } : role);
  return key;
}

describe("PersonEngineMoves", () => {
  it("tells of each person on the removed engine, with the replacement", async () => {
    const key = await aPersonOn("codex");
    await aPersonOn(FIRST_CLAUDE_CODE_ENGINE.id);

    const moved = await moves.personEngineMovesOf({
      engineId: "codex",
      replacement: FIRST_CLAUDE_CODE_ENGINE,
    });

    expect(moved).toContainEqual({
      project: null,
      work: null,
      person: { roleKey: key, name: "Ada" },
      from: "codex",
      to: FIRST_CLAUDE_CODE_ENGINE.id,
    });
    expect(moved.every(({ from }) => from === "codex")).toBe(true);
  });

  it("moves them, let go or not, to the replacement as one more card version, and leaves the others", async () => {
    const key = await aPersonOn("codex");
    const letGoKey = await aPersonOn("codex", true);
    const other = await aPersonOn(FIRST_CLAUDE_CODE_ENGINE.id);
    published = [];

    await moves.movePersonEngines({ engineId: "codex", replacement: FIRST_CLAUDE_CODE_ENGINE });

    expect((await repository.find(key))?.card.engineId).toBe(FIRST_CLAUDE_CODE_ENGINE.id);
    expect((await repository.find(key))?.cardVersion).toBe(2);
    expect((await repository.find(letGoKey))?.card.engineId).toBe(FIRST_CLAUDE_CODE_ENGINE.id);
    expect((await repository.find(other))?.cardVersion).toBe(1);
    expect(published.map(({ role }) => role.key)).toEqual(expect.arrayContaining([key, letGoKey]));
  });

  it("moves them to the place's engine when it was the only engine, and again harmlessly", async () => {
    const key = await aPersonOn("codex");

    await moves.movePersonEngines({ engineId: "codex", replacement: null });
    await moves.movePersonEngines({ engineId: "codex", replacement: null });

    expect(await repository.find(key)).toMatchObject({ cardVersion: 2, card: { engineId: null } });
  });
});
