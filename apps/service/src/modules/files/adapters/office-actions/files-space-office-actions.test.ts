import type { INestApplication } from "@nestjs/common";
import {
  COPY_IN_FILES_SPACE_ACTION,
  DELETE_IN_FILES_SPACE_ACTION,
  MAKE_FILES_SPACE_FOLDER_ACTION,
  MOVE_IN_FILES_SPACE_ACTION,
  RENAME_FILES_SPACE_ACTION,
  RESCAN_FILES_SPACE_ACTION,
  RESTORE_FROM_BIN_ACTION,
  SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION,
  SET_FILES_SPACE_SETTINGS_ACTION,
  SET_PROJECT_SPACE_ACTION,
  WRITE_FILES_SPACE_FILE_ACTION,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { FilesSpaceAttachmentSaves } from "../../application/files-space-attachment-saves.js";
import { FilesSpaceBin } from "../../application/files-space-bin.js";
import { FilesSpaceFiles } from "../../application/files-space-files.js";
import { FilesSpaceIndex } from "../../application/files-space-index.js";
import { FilesSpaceOfficeSettings } from "../../application/files-space-office-settings.js";
import { FilesSpaceTransfers } from "../../application/files-space-transfers.js";
import { FilesSpaceWorksPlaces } from "../../application/files-space-works-places.js";
import { FilesSpaces } from "../../application/files-spaces.js";
import { ProjectSpaces } from "../../application/project-spaces.js";
import {
  eventLike,
  filesTestbed,
  type FilesTestbed,
} from "../../application/files-application.fixtures.js";
import { FilesSpaceRescanned, FilesSpaceSettingsChanged } from "../../domain/files-space-events.js";
import { AttachmentContents } from "../../ports/attachment-contents.js";
import { ProjectNames } from "../../ports/project-names.js";
import { SessionPeople } from "../../ports/session-people.js";
import { FilesSpaceOfficeActionsController } from "../http/files-space-office-actions.controller.js";
import { FilesSpaceSettingsController } from "../http/files-space-settings.controller.js";
import { FilesSpaceOfficeActions } from "./files-space-office-actions.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };

/** Session `session-1` is the developer's, on Task `task-7`, asked by Ann. */
class SessionPeopleForTests extends SessionPeople {
  personInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(sessionId === "session-1" ? "developer" : undefined);
  }

  askedByInSession(
    sessionId: string,
  ): Promise<{ readonly userId: string; readonly name: string } | undefined> {
    return Promise.resolve(sessionId === "session-1" ? ANN : undefined);
  }

  threadInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(sessionId === "session-1" ? "thread-1" : undefined);
  }

  taskInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(sessionId === "session-1" ? "task-7" : undefined);
  }

  initiativeInSession(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }
}

let app: INestApplication;
let url: string;
let files: FilesTestbed;

beforeEach(async () => {
  files = filesTestbed();
  ({ app, url } = await startTestApplication({
    controllers: [FilesSpaceSettingsController, FilesSpaceOfficeActionsController],
    providers: [
      { provide: FilesSpaceOfficeSettings, useValue: files.settings },
      { provide: FilesSpaceIndex, useValue: files.filesSpaceIndex },
      { provide: FilesSpaces, useValue: files.filesSpaces },
      { provide: FilesSpaceFiles, useValue: files.files },
      { provide: FilesSpaceTransfers, useValue: files.transfers },
      { provide: FilesSpaceBin, useValue: files.binService },
      { provide: ProjectSpaces, useValue: files.projectSpaces },
      { provide: ProjectNames, useValue: files.projectNames },
      { provide: FilesSpaceWorksPlaces, useValue: files.worksPlaces },
      { provide: FilesSpaceAttachmentSaves, useValue: files.attachmentSaves },
      { provide: AttachmentContents, useValue: files.attachments },
      { provide: SessionPeople, useValue: new SessionPeopleForTests() },
      { provide: OfficeToolRegistry, useValue: new OfficeToolRegistry() },
      FilesSpaceOfficeActions,
    ],
  }));
});

afterEach(async () => {
  await app.close();
});

function toolNamed(name: string): OfficeTool {
  const [found] = app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
  if (!found) throw new Error(`${name} is not registered.`);
  return found;
}

function read(path: string): Promise<Response> {
  return fetch(`${url}/api${path}`);
}

function send(method: "PUT" | "POST", path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("the Files space settings through their routes", () => {
  it("reads the defaults, then keeps a change for the signed-in user", async () => {
    const defaults = await read("/settings/files-spaces");
    expect(await defaults.json()).toEqual({ uploadSizeLimit: 5_000_000_000, binPeriodDays: 30 });

    const response = await send("PUT", "/settings/files-spaces", {
      uploadSizeLimit: 2_000_000,
      binPeriodDays: 7,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ uploadSizeLimit: 2_000_000, binPeriodDays: 7 });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceSettingsChanged({
          author: { kind: "user", user: expect.objectContaining({ userId: expect.any(String) }) },
          askedBy: null,
        }),
      ),
    );
  });

  it("refuses a Bin period out of its range, 400 naming it, keeping the settings", async () => {
    const response = await send("PUT", "/settings/files-spaces", {
      uploadSizeLimit: 2_000_000,
      binPeriodDays: 366,
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { message: string }).message).toContain("Bin period");
    expect(await files.settings.read()).toEqual({
      uploadSizeLimit: 5_000_000_000,
      binPeriodDays: 30,
    });
  });
});

describe("set_files_space_settings as an Office tool", () => {
  it("is in the group of its declaration", () => {
    expect(toolNamed(SET_FILES_SPACE_SETTINGS_ACTION.name).authority?.group).toBe(
      SET_FILES_SPACE_SETTINGS_ACTION.group,
    );
  });

  it("saves the settings for the person, with the user who asked and their Task", async () => {
    const tool = toolNamed(SET_FILES_SPACE_SETTINGS_ACTION.name);

    const result = await tool.run(
      tool.input.parse({ uploadSizeLimit: 3_000_000, binPeriodDays: 14 }),
      anOfficeToolCall("session-1"),
    );

    expect(result).toEqual({ text: expect.stringContaining("14 days") as string, isError: false });
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceSettingsChanged({
          author: { kind: "person", roleKey: "developer", askedBy: ANN },
          askedBy: { kind: "task", id: "task-7" },
          threadId: "thread-1",
        }),
      ),
    );
  });

  it("answers the Agent in words when nobody keeps the session", async () => {
    const tool = toolNamed(SET_FILES_SPACE_SETTINGS_ACTION.name);

    const result = await tool.run(
      tool.input.parse({ uploadSizeLimit: 3_000_000, binPeriodDays: 14 }),
      anOfficeToolCall("session-unknown"),
    );

    expect(result).toEqual({
      text: "The Office doesn't know whose session this is.",
      isError: true,
    });
  });

  it("drafts the change beside the settings in force and applies it for the user", async () => {
    const tool = toolNamed(SET_FILES_SPACE_SETTINGS_ACTION.name);
    const input = tool.input.parse({ uploadSizeLimit: 5_000_000_000, binPeriodDays: 10 });

    const draft = await tool.draft?.(input);

    expect(draft?.subject).toMatchObject({ kind: "office-setting", id: "files-spaces" });
    expect(draft?.fields).toContainEqual(
      expect.objectContaining({ label: expect.any(String), before: "30", after: "10" }),
    );
    const applied = await tool.applyFor?.(input, { user: ANN, proposedBy: "developer" });
    expect(applied?.isError).toBe(false);
    expect((await files.settings.read()).binPeriodDays).toBe(10);
    expect((await tool.draft?.(input))?.fingerprint).not.toEqual(draft?.fingerprint);
  });
});

describe("rescan_files_space", () => {
  it("reads a file written outside The Office into the index, through its route", async () => {
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    storage.putFile("later/notes.txt", "written outside");

    const response = await send("POST", `/files-spaces/${filesSpace.id}/rescan`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: filesSpace.id, name: "Docs" });
    expect(files.index.atPath(filesSpace.id, "later/notes.txt")).toBeDefined();
  });

  it("answers the Agent in words, recording the person's Rescan", async () => {
    const { filesSpace } = await files.addLocal("Docs", "/data/docs");
    const tool = toolNamed(RESCAN_FILES_SPACE_ACTION.name);

    const result = await tool.run(
      tool.input.parse({ id: filesSpace.id }),
      anOfficeToolCall("session-1"),
    );

    expect(result.isError).toBe(false);
    expect(result.text).toContain("Docs");
    expect(files.published).toContainEqual(
      eventLike(
        new FilesSpaceRescanned(filesSpace.id, "Docs", {
          author: { kind: "person", roleKey: "developer", askedBy: ANN },
          askedBy: { kind: "task", id: "task-7" },
          threadId: "thread-1",
        }),
      ),
    );
  });

  it("answers an unknown Files space, 404 to the web and in words to the Agent", async () => {
    const id = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
    const tool = toolNamed(RESCAN_FILES_SPACE_ACTION.name);

    const response = await send("POST", `/files-spaces/${id}/rescan`);
    const result = await tool.run(tool.input.parse({ id }), anOfficeToolCall("session-1"));

    expect(response.status).toBe(404);
    expect(result).toEqual({ text: `There is no Files space "${id}".`, isError: true });
  });
});

async function teamFiles() {
  files.projectNames.names.set("shop", "Shop");
  const { filesSpace } = await files.addLocal("Team files", "/data/team", (disk) => {
    disk.putFolder("projects/shop");
  });
  const folder = files.index.atPath(filesSpace.id, "projects/shop");
  if (folder === undefined) throw new Error("No projects/shop.");
  return { filesSpace, folderId: folder.id };
}

describe("set_project_space", () => {
  it("is under Projects and settings › Project settings, with the Project as its subject", () => {
    const tool = toolNamed(SET_PROJECT_SPACE_ACTION.name);

    expect(tool.authority?.group).toBe("projectSettings");
    expect(SET_PROJECT_SPACE_ACTION.area).toBe("projectsAndSettings");
    expect(SET_PROJECT_SPACE_ACTION.subject({ projectId: "shop", projectSpace: null })).toEqual({
      kind: "project",
      id: "shop",
    });
  });

  it("sets and unsets through its route, answering the setting", async () => {
    const { filesSpace, folderId } = await teamFiles();

    const set = await send("PUT", "/projects/shop/project-space", {
      projectSpace: { filesSpaceId: filesSpace.id, folderId },
    });

    expect(set.status).toBe(200);
    expect(await set.json()).toEqual({
      projectId: "shop",
      projectSpace: {
        filesSpaceId: filesSpace.id,
        filesSpaceName: "Team files",
        folderId,
        path: "projects/shop",
        state: "there",
      },
    });
    const unset = await send("PUT", "/projects/shop/project-space", { projectSpace: null });
    expect(await unset.json()).toEqual({ projectId: "shop", projectSpace: null });
    expect(await files.projectSpaces.of("shop")).toBeUndefined();
  });

  it("drafts the change beside the setting now and applies it through the same handler", async () => {
    const { filesSpace, folderId } = await teamFiles();
    const tool = toolNamed(SET_PROJECT_SPACE_ACTION.name);
    const input = tool.input.parse({
      projectId: "shop",
      projectSpace: { filesSpaceId: filesSpace.id, folderId },
    });

    const draft = await tool.draft?.(input);

    expect(draft?.subject).toMatchObject({ kind: "project", id: "shop", title: "Shop" });
    expect(draft?.fields).toHaveLength(1);
    const applied = await tool.applyFor?.(input, { user: ANN, proposedBy: "devops" });
    expect(applied?.isError).toBe(false);
    expect(await files.projectSpaces.of("shop")).toMatchObject({ folderId });
    expect((await tool.draft?.(input))?.fingerprint).not.toEqual(draft?.fingerprint);
  });
});

/** Docs, with Projects/Alpha the Project space of the Task's Project and Shared/brief.md linked. */
async function docsOfTheWork() {
  const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("Projects/Alpha/plan.md", "# Plan");
    disk.putFile("Other/notes.md", "notes");
    disk.putFile("Shared/brief.md", "brief");
  });
  const idAt = (path: string): string => {
    const entry = files.index.atPath(filesSpace.id, path);
    if (!entry) throw new Error(`Nothing at ${path}.`);
    return entry.id;
  };
  files.projectNames.names.set("alpha", "Alpha");
  await files.projectSpaces.set(
    "alpha",
    { filesSpaceId: filesSpace.id, folderId: idAt("Projects/Alpha") },
    { author: { kind: "office" }, askedBy: null },
  );
  files.workPlaces.sessions.set("session-1", {
    work: { kind: "task", id: "task-7" },
    projectIds: ["alpha"],
    linkedEntries: [{ filesSpaceId: filesSpace.id, entryId: idAt("Shared/brief.md") }],
  });
  return { id: filesSpace.id, idAt };
}

function placesOf(name: string, input: Record<string, unknown>, sessionId = "session-1") {
  const tool = toolNamed(name);
  return tool.authority?.placesOf?.(input, anOfficeToolCall(sessionId));
}

describe("the Write files actions' places", () => {
  it("rules a write in the Project space as the work's places, and the root as elsewhere", async () => {
    const { id, idAt } = await docsOfTheWork();

    expect(
      await placesOf(MAKE_FILES_SPACE_FOLDER_ACTION.name, {
        id,
        folderId: idAt("Projects/Alpha"),
        name: "drafts",
      }),
    ).toEqual(["works-places"]);
    expect(
      await placesOf(WRITE_FILES_SPACE_FILE_ACTION.name, {
        id,
        folderId: null,
        name: "loose.md",
        content: "x",
      }),
    ).toEqual(["elsewhere"]);
  });

  it("counts a file a user linked, written over in its own folder", async () => {
    const { id, idAt } = await docsOfTheWork();

    expect(
      await placesOf(WRITE_FILES_SPACE_FILE_ACTION.name, {
        id,
        folderId: idAt("Shared"),
        name: "brief.md",
        content: "x",
      }),
    ).toEqual(["works-places"]);
    expect(
      await placesOf(DELETE_IN_FILES_SPACE_ACTION.name, { id, entryId: idAt("Shared/brief.md") }),
    ).toEqual(["works-places"]);
  });

  it("rules a Keep both onto a linked file's name as elsewhere, as it lands beside it", async () => {
    const { id, idAt } = await docsOfTheWork();
    const input = { id, folderId: idAt("Shared"), name: "brief.md", content: "x" };

    expect(
      await placesOf(WRITE_FILES_SPACE_FILE_ACTION.name, { ...input, onClash: "keep-both" }),
    ).toEqual(["elsewhere"]);
    expect(
      await placesOf(WRITE_FILES_SPACE_FILE_ACTION.name, { ...input, onClash: "replace" }),
    ).toEqual(["works-places"]);
    expect(
      await placesOf(MAKE_FILES_SPACE_FOLDER_ACTION.name, {
        id,
        folderId: idAt("Projects/Alpha"),
        name: "drafts",
        onClash: "keep-both",
      }),
    ).toEqual(["works-places"]);
  });

  it("rules a move from elsewhere into the work's places by both its places", async () => {
    const { id, idAt } = await docsOfTheWork();
    const input = { id, entryId: idAt("Other/notes.md"), toFolderId: idAt("Projects/Alpha") };

    expect(await placesOf(MOVE_IN_FILES_SPACE_ACTION.name, input)).toEqual([
      "elsewhere",
      "works-places",
    ]);
    expect(await placesOf(COPY_IN_FILES_SPACE_ACTION.name, input)).toEqual([
      "elsewhere",
      "works-places",
    ]);
  });

  it("rules a restore by where it goes back", async () => {
    const { id, idAt } = await docsOfTheWork();
    const item = await files.binService.delete(
      { filesSpaceId: id, entryId: idAt("Projects/Alpha/plan.md") },
      { author: { kind: "office" }, askedBy: null },
    );

    expect(await placesOf(RESTORE_FROM_BIN_ACTION.name, { id, binItemId: item.id })).toEqual([
      "works-places",
    ]);
  });

  it("rules everything as elsewhere in a Thread on no work, and a Files space's rename always", async () => {
    const { id, idAt } = await docsOfTheWork();

    expect(
      await placesOf(
        DELETE_IN_FILES_SPACE_ACTION.name,
        { id, entryId: idAt("Projects/Alpha/plan.md") },
        "chat-1",
      ),
    ).toEqual(["elsewhere"]);
    expect(await placesOf(RENAME_FILES_SPACE_ACTION.name, { id, name: "Renamed" })).toEqual([
      "elsewhere",
    ]);
  });
});

const ATTACHMENT = "6f1d2c3b-4a5e-4f60-8a7b-000000000001";

/** A file Attachment `ATTACHMENT` named `name`. */
function anAttachment(name = "brief.md", content = "# Brief"): void {
  files.attachments.files.set(ATTACHMENT, { name, mediaType: "text/markdown", content });
}

describe("save_attachment_to_files_space", () => {
  it("saves the Attachment's file into the folder through its route, a name there answered", async () => {
    const { id, idAt } = await docsOfTheWork();
    anAttachment();
    const path = `/attachments/${ATTACHMENT}/files-space-saves`;

    const saved = await send("POST", path, { id, folderId: idAt("Projects/Alpha") });
    const again = await send("POST", path, { id, folderId: idAt("Projects/Alpha") });
    const skipped = await send("POST", path, {
      id,
      folderId: idAt("Projects/Alpha"),
      onClash: "skip",
    });

    expect(saved.status).toBe(201);
    expect(await saved.json()).toMatchObject({
      entry: { name: "brief.md", path: "Projects/Alpha/brief.md", size: 7 },
    });
    expect(again.status).toBe(409);
    expect(skipped.status).toBe(201);
    expect(await skipped.json()).toEqual({ entry: null });
  });

  it("refuses a link Attachment and answers one there isn't 404", async () => {
    const { id } = await docsOfTheWork();
    files.attachments.links.set(ATTACHMENT, "The design board");
    const missing = "6f1d2c3b-4a5e-4f60-8a7b-000000000002";

    const link = await send("POST", `/attachments/${ATTACHMENT}/files-space-saves`, {
      id,
      folderId: null,
    });
    const none = await send("POST", `/attachments/${missing}/files-space-saves`, {
      id,
      folderId: null,
    });

    expect(link.status).toBe(422);
    expect(none.status).toBe(404);
  });

  it("is ruled by where the Attachment's name lands, and answers the Agent in words", async () => {
    const { id, idAt } = await docsOfTheWork();
    anAttachment("brief.md");
    const tool = toolNamed(SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION.name);

    expect(
      await placesOf(SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION.name, {
        attachmentId: ATTACHMENT,
        id,
        folderId: idAt("Shared"),
        onClash: "replace",
      }),
    ).toEqual(["works-places"]);
    expect(
      await placesOf(SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION.name, {
        attachmentId: ATTACHMENT,
        id,
        folderId: idAt("Other"),
        onClash: "ask",
      }),
    ).toEqual(["elsewhere"]);
    const result = await tool.run(
      tool.input.parse({ attachmentId: ATTACHMENT, id, folderId: idAt("Other") }),
      anOfficeToolCall("session-1"),
    );
    expect(result.isError).toBe(false);
    expect(result.text).toContain("Other/brief.md");
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "upload",
      path: "Other/brief.md",
      madeBy: { author: { kind: "person", roleKey: "developer" } },
    });
  });
});
