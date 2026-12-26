import { describe, expect, it } from "vitest";
import {
  filesSpaceEntryLinkOf,
  filesSpaceEntryLinksIn,
  filesSpaceEntryPath,
  recordLinkOf,
  recordLinksIn,
  recordPath,
  type FilesSpaceEntryLink,
  type RecordLink,
} from "./record-links.js";

const TASK = "0f8e7c1a-2b3d-4e5f-8a9b-0c1d2e3f4a5b";
const THREAD = "1a2b3c4d-5e6f-4a1b-9c2d-3e4f5a6b7c8d";
const DECISION = "2b3c4d5e-6f7a-4b2c-8d3e-4f5a6b7c8d9e";
const IDEA = "3c4d5e6f-7a8b-4c3d-9e4f-5a6b7c8d9e0f";
const INITIATIVE = "4d5e6f7a-8b9c-4d4e-8f5a-6b7c8d9e0f1a";
const SERVER = "8b9c0d1e-2f3a-4b8c-8d9e-0f1a2b3c4d5e";
const PROJECT = "9c0d1e2f-3a4b-4c9d-9e0f-1a2b3c4d5e6f";
const SHELF_TOOL = "1e2f3a4b-5c6d-4e1f-9a2b-3c4d5e6f7a8b";
const INSTALLED_APP = "0d1e2f3a-4b5c-4d0e-8f1a-2b3c4d5e6f7a";

describe("record links", () => {
  it.each<RecordLink>([
    { kind: "task", taskId: TASK },
    { kind: "initiative", initiativeId: INITIATIVE },
    { kind: "idea", ideaId: IDEA },
    { kind: "decision", taskId: TASK, threadId: THREAD, decisionId: DECISION },
    { kind: "decision", taskId: TASK, threadId: undefined, decisionId: DECISION },
    { kind: "server", serverId: SERVER },
    { kind: "installed-app", projectId: PROJECT, installedAppId: INSTALLED_APP },
    { kind: "shelf-tool", toolId: SHELF_TOOL },
  ])("reads back the $kind its path points to", (link) => {
    expect(recordLinkOf(recordPath(link))).toEqual(link);
  });

  it("reads a pasted URL from any host the web app is served on", () => {
    expect(recordLinkOf(`https://192.168.1.20:4310/tasks/${TASK}`)).toEqual({
      kind: "task",
      taskId: TASK,
    });
  });

  it("reads a Shelf tool's link on any of its tabs, and not Removed tools", () => {
    expect(recordLinksIn(`See [@Release radar](/tools/${SHELF_TOOL}/versions).`)).toEqual([
      { kind: "shelf-tool", toolId: SHELF_TOOL },
    ]);
    expect(recordLinkOf("/tools/removed")).toBeUndefined();
  });

  it("takes no other page, and no id that isn't one", () => {
    expect(recordLinkOf("/work/ideas")).toBeUndefined();
    expect(recordLinkOf("/work/initiatives")).toBeUndefined();
    expect(recordLinkOf("/work/initiatives/not-an-id")).toBeUndefined();
    expect(recordLinkOf("/tasks/not-an-id")).toBeUndefined();
    expect(recordLinkOf(`/tasks/${TASK}?decision=nope`)).toBeUndefined();
    expect(recordLinkOf(`/people/${TASK}`)).toBeUndefined();
    expect(recordLinkOf("https://example.com/docs")).toBeUndefined();
  });

  it("finds each record a message links to once, Markdown links and pasted URLs alike", () => {
    const text = [
      `Compare [@Export CSV](/tasks/${TASK}) with [@Decision on Export CSV](/tasks/${TASK}?taskThread=${THREAD}&decision=${DECISION}),`,
      `see /tasks/${TASK} again, http://localhost:4310/work/ideas?idea=${IDEA}`,
      `and [@Offline sync](/work/initiatives/${INITIATIVE}).`,
    ].join("\n");

    expect(recordLinksIn(text)).toEqual([
      { kind: "task", taskId: TASK },
      { kind: "decision", taskId: TASK, threadId: THREAD, decisionId: DECISION },
      { kind: "idea", ideaId: IDEA },
      { kind: "initiative", initiativeId: INITIATIVE },
    ]);
  });
});

describe("a Server's and an Installed app's links", () => {
  it("reads a Server's link from when Servers was in Settings as the Server's", () => {
    expect(recordLinkOf(`/settings/servers/${SERVER}`)).toEqual({
      kind: "server",
      serverId: SERVER,
    });
  });

  it("reads an Installed app's link on any of its tabs, with a run open too", () => {
    const app = { kind: "installed-app", projectId: PROJECT, installedAppId: INSTALLED_APP };
    const path = `/projects/${PROJECT}/installed-apps/${INSTALLED_APP}`;
    expect(recordLinkOf(`${path}/logs`)).toEqual(app);
    expect(recordLinkOf(`${path}?run=${TASK}`)).toEqual(app);
  });

  it("takes neither list, the form that adds a Server, nor another page of the Project", () => {
    expect(recordLinkOf("/servers")).toBeUndefined();
    expect(recordLinkOf("/servers/new")).toBeUndefined();
    expect(recordLinkOf("/settings/servers/new")).toBeUndefined();
    expect(recordLinkOf(`/projects/${PROJECT}`)).toBeUndefined();
    expect(recordLinkOf(`/projects/${PROJECT}/installed-apps`)).toBeUndefined();
  });

  it("finds each in a message once, old addresses and tabs alike", () => {
    const text = [
      `[@home-server](/servers/${SERVER}) is slow, see http://localhost:4310/settings/servers/${SERVER}.`,
      `[@Shop](/projects/${PROJECT}/installed-apps/${INSTALLED_APP}) and`,
      `https://office.example/projects/${PROJECT}/installed-apps/${INSTALLED_APP}/logs, not /servers/new.`,
    ].join("\n");
    expect(recordLinksIn(text)).toEqual([
      { kind: "server", serverId: SERVER },
      { kind: "installed-app", projectId: PROJECT, installedAppId: INSTALLED_APP },
    ]);
  });
});

describe("Files space entry links", () => {
  const FILES_SPACE = "5e6f7a8b-9c0d-4e5f-9a6b-7c8d9e0f1a2b";
  const FILE = "6f7a8b9c-0d1e-4f6a-8b7c-8d9e0f1a2b3c";
  const FOLDER = "7a8b9c0d-1e2f-4a7b-9c8d-9e0f1a2b3c4d";

  it.each<FilesSpaceEntryLink>([
    { kind: "file", filesSpaceId: FILES_SPACE, entryId: FILE },
    { kind: "folder", filesSpaceId: FILES_SPACE, entryId: FOLDER },
  ])("reads back the $kind its path points to", (link) => {
    expect(filesSpaceEntryLinkOf(filesSpaceEntryPath(link))).toEqual(link);
  });

  it("takes no other page, and no id that isn't one", () => {
    expect(filesSpaceEntryLinkOf(`/files-spaces/${FILES_SPACE}`)).toBeUndefined();
    expect(filesSpaceEntryLinkOf(`/files-spaces/${FILES_SPACE}/bin/${FILE}`)).toBeUndefined();
    expect(filesSpaceEntryLinkOf(`/files-spaces/${FILES_SPACE}/files/report.pdf`)).toBeUndefined();
    expect(filesSpaceEntryLinkOf(`/tasks/${TASK}`)).toBeUndefined();
  });

  it("finds each file and folder a text links to once, by id, and never a path written as text", () => {
    const text = [
      `See [report.pdf](/files-spaces/${FILES_SPACE}/files/${FILE}),`,
      `https://office.example:4310/files-spaces/${FILES_SPACE}/folders/${FOLDER}.`,
      `Again [it](/files-spaces/${FILES_SPACE}/files/${FILE}) and docs/report.pdf.`,
    ].join("\n");
    expect(filesSpaceEntryLinksIn(text)).toEqual([
      { kind: "file", filesSpaceId: FILES_SPACE, entryId: FILE },
      { kind: "folder", filesSpaceId: FILES_SPACE, entryId: FOLDER },
    ]);
  });
});
