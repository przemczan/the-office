import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { toHistoryResponse } from "../adapters/http/work-responses.js";
import { workFilesSpaceMentions } from "../adapters/postgres/files-space-links.schema.js";
import { byThePerson } from "../domain/author.js";
import type { FilesSpaceWorkChange, MentioningRecordKind } from "../domain/files-space-links.js";
import { withTaskEdits } from "../domain/record-edits.js";
import { TaskDescriptionChanged } from "../domain/task-events.js";
import { ANN_LEE, BEN_ITO } from "../domain/work.fixtures.js";
import { FilesSpaceLinkRepository } from "../ports/files-space-link-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { ThreadTurns } from "../ports/thread-turns.js";
import {
  StageResultsForTests,
  TaskStageRunsNowForTests,
  type ThreadTurnsForTests,
} from "../ports/work-ports.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { FilesSpaceWorkChanges } from "./files-space-work-changes.js";
import { HandoverNoteMentions } from "./handover-note-mentions.js";
import { IdeaService } from "./idea-service.js";
import { InitiativeService } from "./initiative-service.js";
import { TaskRecords } from "./task-records.js";
import { TaskService } from "./task-service.js";
import { ThreadWorkPlaces } from "./thread-work-places.js";
import { WorkLinkedFrom } from "./work-linked-from.js";

let folder: string;
let work: WorkApplication;
let database: Database;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-files-space-work-"));
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(folder);
  database = work.app.get<Database>(DATABASE);
});

afterEach(async () => {
  await work.app.close();
});

const PLANNER = byThePerson({ roleKey: "planner" });
const space = randomUUID();
const fileUrl = (entryId: string) => `/files-spaces/${space}/files/${entryId}`;
const folderUrl = (entryId: string) =>
  `https://office.example/files-spaces/${space}/folders/${entryId}`;

async function aTask(fields: { description?: string; plan?: string; initiativeId?: string } = {}) {
  const task = await work.app.get(TaskService).create(
    {
      title: `Files ${randomUUID()}`,
      projectId: `project-${randomUUID()}`,
      priority: "normal",
      description: fields.description,
    },
    ANN_LEE,
    fields.plan === undefined
      ? undefined
      : { plan: { plan: fields.plan }, definitionOfDone: ["It is done."] },
  );
  return task;
}

async function mentionsOf(kind: MentioningRecordKind, recordId: string) {
  return database
    .select()
    .from(workFilesSpaceMentions)
    .where(
      and(
        eq(workFilesSpaceMentions.recordKind, kind),
        eq(workFilesSpaceMentions.recordId, recordId),
      ),
    );
}

describe("Mentions in Work's texts", () => {
  it("keeps a Description's with who wrote it, keeping a still mentioned entry's first writer", async () => {
    const [report, designs] = [randomUUID(), randomUUID()];
    const task = await aTask({ description: `See [it](${fileUrl(report)}).` });

    expect(await mentionsOf("description", task.id)).toEqual([
      expect.objectContaining({ entryId: report, filesSpaceId: space, mentionedBy: ANN_LEE }),
    ]);

    await work.app
      .get(TaskService)
      .changeDescription(task.id, `Still ${fileUrl(report)} and ${folderUrl(designs)}`, BEN_ITO);
    const both = await mentionsOf("description", task.id);
    expect(both.map(({ entryId, mentionedBy }) => [entryId, mentionedBy])).toEqual(
      expect.arrayContaining([
        [report, ANN_LEE],
        [designs, BEN_ITO],
      ]),
    );
    expect(both).toHaveLength(2);

    await work.app.get(TaskService).changeDescription(task.id, "Nothing linked now.", BEN_ITO);
    expect(await mentionsOf("description", task.id)).toEqual([]);
  });

  it("keeps a Plan's as it is written, by whoever wrote it", async () => {
    const [first, second] = [randomUUID(), randomUUID()];
    const task = await aTask({ plan: `1. Read ${fileUrl(first)}` });
    expect((await mentionsOf("plan", task.id)).map(({ entryId }) => entryId)).toEqual([first]);

    await work.app.get(TaskRepository).update(task.id, (stored) =>
      withTaskEdits(
        {
          task: { ...stored, plan: `1. Read ${fileUrl(second)}` },
          event: new TaskDescriptionChanged(stored.id),
        },
        stored,
        PLANNER,
      ),
    );

    expect(await mentionsOf("plan", task.id)).toEqual([
      expect.objectContaining({ entryId: second, mentionedBy: PLANNER }),
    ]);
  });

  it("keeps an Idea's notes', and its shaped Task's Description's", async () => {
    const report = randomUUID();
    const ideas = work.app.get(IdeaService);
    const idea = await ideas.capture(
      { title: `Idea ${randomUUID()}`, notes: `From ${fileUrl(report)}`, projectId: undefined },
      ANN_LEE,
    );
    expect((await mentionsOf("idea-notes", idea.id)).map(({ entryId }) => entryId)).toEqual([
      report,
    ]);

    await ideas.edit(
      idea.id,
      { title: idea.title, notes: "No link.", projectId: undefined },
      BEN_ITO,
    );
    expect(await mentionsOf("idea-notes", idea.id)).toEqual([]);

    await ideas.edit(
      idea.id,
      { title: idea.title, notes: `Back: ${fileUrl(report)}`, projectId: undefined },
      BEN_ITO,
    );
    const task = await ideas.shape(idea.id, `project-${randomUUID()}`, ANN_LEE);
    expect(await mentionsOf("description", task.id)).toEqual([
      expect.objectContaining({ entryId: report, mentionedBy: ANN_LEE }),
    ]);
  });

  it("keeps an Initiative's outcome's", async () => {
    const report = randomUUID();
    const initiatives = work.app.get(InitiativeService);
    const { initiative } = await initiatives.create(
      { name: `Initiative ${randomUUID()}`, outcome: `Ship ${fileUrl(report)}` },
      ANN_LEE,
    );
    expect(await mentionsOf("initiative-outcome", initiative.id)).toEqual([
      expect.objectContaining({ entryId: report, mentionedBy: ANN_LEE }),
    ]);

    const other = randomUUID();
    await initiatives.writeOutcome(initiative.id, `Ship ${fileUrl(other)}`, "straight", BEN_ITO);
    expect(await mentionsOf("initiative-outcome", initiative.id)).toEqual([
      expect.objectContaining({ entryId: other, mentionedBy: BEN_ITO }),
    ]);
  });
});

describe("a Handover note's Mentions", () => {
  it("are recorded once per ended Stage run, and a missed run's at the next call", async () => {
    const task = await aTask();
    const [report, designs] = [randomUUID(), randomUUID()];
    const [firstRun, secondRun] = [randomUUID(), randomUUID()];
    const ended = new Date("2026-12-10T09:00:00.000Z");
    const results = work.app.get(StageResultsForTests);
    const note = (stageRunId: string, text: string) => ({
      stageRunId,
      stageName: "Implement",
      roleKey: "developer",
      note: text,
      endedAt: ended,
    });
    results.allResults.set(task.id, {
      lines: [],
      handoverNotes: [note(firstRun, `Wrote ${fileUrl(report)}`)],
    });
    const mentions = work.app.get(HandoverNoteMentions);

    await Promise.all([mentions.recordFor(task.id), mentions.recordFor(task.id)]);
    await mentions.recordFor(task.id);
    expect(await mentionsOf("handover-note", task.id)).toEqual([
      expect.objectContaining({
        entryId: report,
        stageRunId: firstRun,
        mentionedBy: { kind: "person", roleKey: "developer" },
        mentionedAt: ended,
      }),
    ]);

    // The second run's end went unheard; the next call records it.
    results.allResults.set(task.id, {
      lines: [],
      handoverNotes: [
        note(firstRun, `Wrote ${fileUrl(report)}`),
        note(secondRun, `Read ${folderUrl(designs)}`),
      ],
    });
    await mentions.recordFor(task.id);
    const recorded = await mentionsOf("handover-note", task.id);
    expect(recorded.map(({ stageRunId, entryId }) => [stageRunId, entryId])).toEqual(
      expect.arrayContaining([
        [firstRun, report],
        [secondRun, designs],
      ]),
    );
    expect(recorded).toHaveLength(2);
  });
});

describe("Work's Linked from", () => {
  it("lists each place linking an entry once, by its first link or Mention", async () => {
    const report = randomUUID();
    const task = await aTask({ description: `See ${fileUrl(report)}` });
    const other = await aTask({ plan: `Use ${fileUrl(report)}` });
    const { initiative } = await work.app
      .get(InitiativeService)
      .create({ name: `Initiative ${randomUUID()}`, outcome: "Ship it." }, ANN_LEE);
    await work.app.get(FilesSpaceLinkRepository).add([
      {
        id: randomUUID(),
        owner: { kind: "initiative", initiativeId: initiative.id },
        filesSpaceId: space,
        entryId: report,
        addedBy: BEN_ITO,
        addedAt: new Date("2020-01-02T08:00:00.000Z"),
      },
      {
        id: randomUUID(),
        owner: { kind: "task", taskId: task.id },
        filesSpaceId: space,
        entryId: report,
        addedBy: ANN_LEE,
        // Before the Description's Mention, so the Task shows by its link.
        addedAt: new Date("2020-01-02T08:30:00.000Z"),
      },
    ]);
    const linkedFrom = work.app.get(WorkLinkedFrom);

    const { places, total } = await linkedFrom.linkedFrom(report);
    expect(total).toBe(3);
    expect(places).toEqual([
      expect.objectContaining({ kind: "task", id: other.id, as: "mention" }),
      expect.objectContaining({
        kind: "task",
        id: task.id,
        as: "attachment",
        by: "the user Ann Lee",
        title: task.title,
      }),
      expect.objectContaining({
        kind: "initiative",
        id: initiative.id,
        as: "attachment",
        by: "the user Ben Ito",
        title: initiative.name,
      }),
    ]);

    const linking = await linkedFrom.placesLinking([report, randomUUID()]);
    expect(linking).toHaveLength(3);
    expect(new Set(linking.map(({ place }) => place.id))).toEqual(
      new Set([task.id, other.id, initiative.id]),
    );
  });
});

describe("The work's places", () => {
  it("are widened by a user's link on the Task or its Initiative, never by an Agent's", async () => {
    const { initiative } = await work.app
      .get(InitiativeService)
      .create({ name: `Initiative ${randomUUID()}`, outcome: "Ship it." }, ANN_LEE);
    const task = await aTask();
    const [byUser, byAgent, onInitiative] = [randomUUID(), randomUUID(), randomUUID()];
    const link = (
      entryId: string,
      owner: { kind: "task"; taskId: string } | { kind: "initiative"; initiativeId: string },
      addedBy = ANN_LEE,
    ) => ({
      id: randomUUID(),
      owner,
      filesSpaceId: space,
      entryId,
      addedBy,
      addedAt: new Date(),
    });
    await work.app
      .get(FilesSpaceLinkRepository)
      .add([
        link(byUser, { kind: "task", taskId: task.id }),
        link(byAgent, { kind: "task", taskId: task.id }, byThePerson({ roleKey: "developer" })),
        link(onInitiative, { kind: "initiative", initiativeId: initiative.id }),
      ]);
    const places = work.app.get(ThreadWorkPlaces);

    expect((await places.ofWork({ kind: "task", id: task.id })).linkedEntries).toEqual([
      { filesSpaceId: space, entryId: byUser },
    ]);
    expect((await places.ofWork({ kind: "initiative", id: initiative.id })).linkedEntries).toEqual([
      { filesSpaceId: space, entryId: onInitiative },
    ]);
  });
});

function turns(): ThreadTurnsForTests {
  return work.app.get(ThreadTurns) as ThreadTurnsForTests;
}

function change(path: string): FilesSpaceWorkChange {
  return { change: "write", filesSpaceId: space, entryId: randomUUID(), path, toPath: null };
}

describe("Agents' changes on the work's History", () => {
  it("are one entry per Stage run, listing each file", async () => {
    const task = await aTask();
    const [runId, stageThread] = [randomUUID(), randomUUID()];
    work.app.get(TaskStageRunsNowForTests).unfinished.set(task.id, {
      id: runId,
      number: 1,
      stageName: "Implement",
      threadId: stageThread,
      engineId: undefined,
    });
    const changes = work.app.get(FilesSpaceWorkChanges);
    const notice = (path: string, minute: number) => ({
      work: { kind: "task" as const, id: task.id },
      threadId: stageThread,
      roleKey: "developer",
      change: change(path),
      at: new Date(Date.now() + minute * 60_000),
    });

    await changes.record(notice("/Shared/a.md", 1));
    // A later turn of the Stage Thread joins the run's entry all the same.
    turns().turnsStartedAt.set(stageThread, new Date(Date.now() + 2 * 60_000));
    await changes.record(notice("/Shared/b.md", 3));

    const history = (await work.app.get(TaskService).history(task.id)).filter(
      (entry) => entry.kind === "files-space-changes",
    );
    expect(history).toEqual([
      expect.objectContaining({
        stageRunId: runId,
        threadId: stageThread,
        by: { kind: "person", roleKey: "developer" },
        changes: [
          expect.objectContaining({ path: "/Shared/a.md" }),
          expect.objectContaining({ path: "/Shared/b.md" }),
        ],
      }),
    ]);
    expect(toHistoryResponse(history)).toEqual([
      expect.objectContaining({
        kind: "files-space-changes",
        by: "the person in the Role developer",
        stageRunId: runId,
      }),
    ]);
    const record = await work.app.get(TaskRecords).recordText(task.id);
    expect(record).toContain(
      "Made 2 changes in a Files space, by the person in the Role developer",
    );
    expect(record).toContain("  - write /Shared/b.md");
  });

  it("are one entry per turn of another Thread", async () => {
    const { initiative } = await work.app
      .get(InitiativeService)
      .create({ name: `Initiative ${randomUUID()}`, outcome: "Ship it." }, ANN_LEE);
    const thread = randomUUID();
    const changes = work.app.get(FilesSpaceWorkChanges);
    const notice = (path: string, at: Date) => ({
      work: { kind: "initiative" as const, id: initiative.id },
      threadId: thread,
      roleKey: "cto",
      change: change(path),
      at,
    });
    const now = Date.now();

    turns().turnsStartedAt.set(thread, new Date(now));
    await changes.record(notice("/Plans/one.md", new Date(now + 1000)));
    await changes.record(notice("/Plans/two.md", new Date(now + 2000)));
    // The next turn began after the first turn's entry.
    turns().turnsStartedAt.set(thread, new Date(Date.now() + 60_000));
    await changes.record(notice("/Plans/three.md", new Date(now + 4000)));

    const history = (await work.app.get(InitiativeService).history(initiative.id)).filter(
      (entry) => entry.kind === "files-space-changes",
    );
    expect(
      history.map((entry) =>
        entry.kind === "files-space-changes" ? entry.changes.map(({ path }) => path) : [],
      ),
    ).toEqual([["/Plans/one.md", "/Plans/two.md"], ["/Plans/three.md"]]);
    expect(
      history.every(
        (entry) => entry.kind === "files-space-changes" && entry.stageRunId === undefined,
      ),
    ).toBe(true);
  });
});
