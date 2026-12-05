// What is alive in the sample office when the shots are taken: the scripted sessions that run,
// wait for the user or consult, started one at a time in the order `sessions.jsonl` lists them.
import { expect, type Locator, type Page } from "@playwright/test";
import { pipelineListSchema, type Stage } from "@the-office/contracts";
import { queryOfficeDatabase } from "../office-database.ts";
import { PEOPLE, type SampleOffice } from "./seed.ts";

/** The scripted sessions answer as fast as the service opens them, but a Stage's walk takes a while. */
const OPENING = { timeout: 60_000 };

/** Stages every live Task begins at, and the person who works it when the library's isn't. */
const STARTED_AT = {
  "offline-orders": { stageKey: "implement" },
  "address-crash": { stageKey: "review-and-fix" },
  "postgres-17": { stageKey: "implement", role: "devops" },
} as const;

export interface LiveSessions {
  /** The Thread of the chat with the CTO, Oscar, which `chat.png` shows. */
  readonly chatThreadId: string;
}

/** Every session of the sample office, opened in the order `sessions.jsonl` has them. */
export async function startLiveSessions(page: Page, office: SampleOffice): Promise<LiveSessions> {
  await queryOfficeDatabase(`update projects set project_limit = 2 where id = $1`, [
    office.projects.infinity.id,
  ]);
  for (const [key, started] of Object.entries(STARTED_AT)) {
    await startedTask(page, office, key, started);
  }
  for (const key of ["export-csv", "rate-limit"]) {
    const planned = await page.request.post(`/api/tasks/${office.taskIds[key]}/make-a-plan`, {
      data: { autoMode: false },
    });
    expect(planned.ok(), await planned.text()).toBe(true);
    await expect
      .poll(() => openDecisions(page), OPENING)
      .toBeGreaterThanOrEqual(key === "export-csv" ? 1 : 2);
  }
  await chatMessage(page, "cto", "Can the nightly backup restore a Postgres 16 dump into 17?");
  const chatThreadId = await chatThreadShown(page);
  // The three Stage Threads, the two planning Threads, the CTO's chat and the Consultation.
  await expect.poll(() => threadCount(), OPENING).toBeGreaterThanOrEqual(7);
  await chatMessage(page, "office-manager", "Give me a summary of the week.");
  return { chatThreadId };
}

async function startedTask(
  page: Page,
  office: SampleOffice,
  key: string,
  { stageKey, role }: { readonly stageKey: string; readonly role?: string },
): Promise<void> {
  const id = office.taskIds[key] ?? "";
  const library = pipelineListSchema.parse(await (await page.request.get("/api/pipelines")).json());
  const all = library.find(({ id: pipelineId }) => pipelineId === office.pipelineId)?.stages ?? [];
  const fromHere = all.slice(all.findIndex((stage) => stage.key === stageKey));
  const keys = new Set(fromHere.map((stage) => stage.key));
  // Without the Stages before it, a route back has nowhere to lead: the walk starts without it.
  const asWorked = fromHere.map(
    (stage) =>
      ({
        ...stage,
        ...(role && stage.key === stageKey ? { role } : {}),
        routes: (stage.routes ?? []).filter(({ to }) => to === null || keys.has(to)),
      }) as Stage,
  );
  await queryOfficeDatabase(
    `update tasks set state = 'ready', plan = 'Plan.', plan_confirmed = true,
       definition_of_done = array['Done.'], definition_of_done_confirmed = true where id = $1`,
    [id],
  );
  const edited = await page.request.put(`/api/tasks/${id}/stages`, { data: { stages: asWorked } });
  expect(edited.ok(), await edited.text()).toBe(true);
  const start = await page.request.post(`/api/tasks/${id}/start`);
  expect(start.ok(), await start.text()).toBe(true);
  await expect.poll(async () => (await threadOf(id)) !== undefined, OPENING).toBe(true);
}

/** The Stage Thread of the Task's run, once its session opened. */
export async function threadOf(taskId: string): Promise<string | undefined> {
  const [row] = await queryOfficeDatabase(
    `select thread_id from stage_runs where task_id = $1 and thread_id is not null limit 1`,
    [taskId],
  );
  return row?.["thread_id"] as string | undefined;
}

async function openDecisions(page: Page): Promise<number> {
  const response = await page.request.get("/api/decisions/open");
  const open = (await response.json()) as unknown;
  return Array.isArray(open) ? open.length : 0;
}

async function threadCount(): Promise<number> {
  const [row] = await queryOfficeDatabase(`select count(*)::int as n from threads`, []);
  return Number(row?.["n"] ?? 0);
}

/** One message to a person in their chat, in a Thread of its own, as the user sends it. */
async function chatMessage(page: Page, roleKey: keyof typeof PEOPLE, text: string): Promise<void> {
  const name = PEOPLE[roleKey];
  await page.goto("/people");
  await page.getByRole("button", { name: `Open the chat with ${name}` }).click();
  const chat = chatWith(page, name);
  await newThread(chat);
  await expect(chat.getByRole("img", { name: "Context: no session yet" })).toBeVisible();
  const message = chat.getByRole("textbox", { name: "Message" });
  await message.fill(text);
  await message.press("Enter");
  await expect(chat.getByRole("img", { name: /^Context: / }).first()).toBeVisible(OPENING);
}

export function chatWith(page: Page, name: string): Locator {
  return page.getByRole("complementary", { name: `Chat with ${name}` });
}

async function newThread(chat: Locator): Promise<void> {
  await chat.getByRole("button", { name: "New thread", exact: true }).click();
}

/** The Thread the chat drawer shows, which the shell keeps for the browser tab. */
export async function chatThreadShown(page: Page): Promise<string> {
  const chat = await page.evaluate(() => sessionStorage.getItem("the-office.chat"));
  const { roleKey, tabs = [] } = JSON.parse(chat ?? "{}") as {
    roleKey?: string;
    tabs?: { roleKey: string; threadId?: string }[];
  };
  return tabs.find((tab) => tab.roleKey === roleKey)?.threadId ?? "";
}
