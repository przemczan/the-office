import { expect, type Page } from "@playwright/test";
import { ideaSchema, type InitiativeState } from "@the-office/contracts";
import { queryOfficeDatabase } from "./office-database.ts";

/**
 * An Initiative in any state, made in the database from an Idea of its own; a Done or Dropped one
 * ended at `endedAt`; gives its id. Shaping the Idea instead would open the CTO's shaping session
 * once people.e2e.ts has hired one, taking that file's next script from `sessions.jsonl`.
 */
export async function seedInitiative(
  page: Pick<Page, "request">,
  name: string,
  {
    state,
    createdAt,
    endedAt = null,
    outcome = "",
  }: {
    readonly state: InitiativeState;
    readonly createdAt: string;
    readonly endedAt?: string | null;
    readonly outcome?: string;
  },
): Promise<string> {
  const idea = await page.request.post("/api/ideas", {
    data: { title: name, notes: "", projectId: null },
  });
  expect(idea.status()).toBe(201);
  const { id: ideaId } = ideaSchema.parse(await idea.json());
  const initiativeId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into initiatives
       (id, name, outcome, state, origin_idea_id, created_by, created_at, ended_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [initiativeId, name, outcome, state, ideaId, { kind: "user" }, createdAt, endedAt],
  );
  return initiativeId;
}
