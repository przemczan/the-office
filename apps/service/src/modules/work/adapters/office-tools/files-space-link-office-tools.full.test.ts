import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ATTACH_FILES_SPACE_LINKS_TO_IDEA_ACTION } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { FilesSpaceEntries } from "../../application/files-space-entries.js";
import { FilesSpaceEntriesForTests } from "../../application/files-space-entries.fixtures.js";
import { FilesSpaceLinkService } from "../../application/files-space-link-service.js";
import { IdeaService } from "../../application/idea-service.js";
import { TaskService } from "../../application/task-service.js";
import type { Task } from "../../domain/task.js";
import { ANN_LEE } from "../../domain/work.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../../work-application.fixtures.js";
import { ATTACH_FILE } from "./attachment-office-tools.js";
import { READ_ATTACHMENT } from "./work-office-tools.js";

/** A session of the person the fixtures name "planner". */
const SESSION = "stage-session";

let folder: string;
let work: WorkApplication;
let source: FilesSpaceEntriesForTests;
let task: Task;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-files-space-link-tools-"));
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(folder);
  source = new FilesSpaceEntriesForTests();
  work.app.get(FilesSpaceEntries).register(source);
  task = await work.app
    .get(TaskService)
    .create(
      { title: "Read the specs", projectId: `project-${randomUUID()}`, priority: "normal" },
      ANN_LEE,
    );
});

afterEach(async () => {
  await work.app.close();
});

function call(name: string, input: Record<string, unknown>, sessionId = SESSION) {
  const [tool] = work.app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
  if (!tool) throw new Error(`No Office tool ${name}.`);
  return tool.run(tool.input.parse(input), anOfficeToolCall(sessionId));
}

describe("attach_file with a Files space link", () => {
  it("links a folder in the person's name, once", async () => {
    const designs = source.folder("Designs", 2);

    const first = await call(ATTACH_FILE, { taskId: task.id, ...designs });
    const again = await call(ATTACH_FILE, { taskId: task.id, ...designs });

    expect(first).toMatchObject({
      isError: false,
      text: expect.stringMatching(/^Attached Designs/),
    });
    expect(again.text).toMatch(/linked to the Task already/);
    const listed = await work.app
      .get(FilesSpaceLinkService)
      .listOf({ kind: "task", taskId: task.id });
    expect(listed).toMatchObject([
      {
        kind: "files-space-link",
        name: "Designs",
        addedBy: { kind: "person", roleKey: "planner" },
      },
    ]);
  });

  it("refuses a path given with a Files space's ids", async () => {
    const result = await call(ATTACH_FILE, {
      taskId: task.id,
      path: "docs/report.md",
      ...source.file("spec.md", "# Spec"),
    });

    expect(result).toMatchObject({ isError: true, text: expect.stringMatching(/exactly one/) });
  });
});

/** Links the file or folder to the test's Task, answering the link's id. */
async function linked(address: { filesSpaceId: string; entryId: string }): Promise<string> {
  const {
    added: [link],
  } = await work.app
    .get(FilesSpaceLinkService)
    .addLinks({ kind: "task", taskId: task.id }, [address], ANN_LEE);
  if (!link) throw new Error("Not linked.");
  return link.id;
}

describe("read_attachment on a Files space link", () => {
  it("lists a folder's first 50 entries, and how many more", async () => {
    const id = await linked(source.folder("Designs", 53, "work/Designs"));

    const { text } = await call(READ_ATTACHMENT, { attachmentId: id });

    expect(text).toContain(`Attached to Task ${task.id}: Read the specs.`);
    expect(text).toContain("work/Designs in Specs holds:");
    expect(text).toContain("- file-50.txt (file, 10 bytes)");
    expect(text).not.toContain("file-51.txt");
    expect(text).toContain("and 3 more");
  });

  it("names a folder the session may not read, and why", async () => {
    const id = await linked(source.folder("Designs", 2));
    source.refusedSessions.add(SESSION);

    const { text } = await call(READ_ATTACHMENT, { attachmentId: id });

    expect(text).toContain("Designs can't be read: your Authority doesn't let you read Specs.");
  });

  it("sends a file to read_files_space_file, by its ids", async () => {
    const spec = source.file("spec.md", "# Spec");
    const id = await linked(spec);

    const { text } = await call(READ_ATTACHMENT, { attachmentId: id });

    expect(text).toContain(
      `Read it with read_files_space_file, by its Files space id ${spec.filesSpaceId} and entry id ${spec.entryId}.`,
    );
  });
});

describe("the Files space Office actions", () => {
  it("links a file to an Idea", async () => {
    const idea = await work.app
      .get(IdeaService)
      .capture({ title: "Specs", notes: "", projectId: undefined }, ANN_LEE);

    const result = await call(ATTACH_FILES_SPACE_LINKS_TO_IDEA_ACTION.name, {
      ideaId: idea.id,
      entries: [source.file("spec.md", "# Spec")],
    });

    expect(result).toMatchObject({
      isError: false,
      text: expect.stringMatching(/^Attached spec\.md/),
    });
  });
});
