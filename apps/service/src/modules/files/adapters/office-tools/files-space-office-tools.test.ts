import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FILES_SPACE_TOOL_NAMES } from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { filesTestbed, type FilesTestbed } from "../../application/files-application.fixtures.js";
import type { FilesSpace } from "../../domain/files-space.js";
import { StorageCredential } from "../../domain/storage-credential.js";
import type { FilesSpaceStorageForTests } from "../../ports/files-ports.fixtures.js";
import { WorkWorktreesForTests } from "../../ports/work-places.fixtures.js";
import { SessionPeople } from "../../ports/session-people.js";
import { FilesSpaceOfficeTools } from "./files-space-office-tools.js";

/** `session-1` is the developer's on Task `task-7`, in a worktree; `chat-1` is on no work. */
class SessionPeopleForTests extends SessionPeople {
  personInSession(): Promise<string | undefined> {
    return Promise.resolve("developer");
  }

  askedByInSession(): Promise<{ readonly userId: string; readonly name: string } | undefined> {
    return Promise.resolve({ userId: "user-ann", name: "Ann Lee" });
  }

  threadInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(`thread-of-${sessionId}`);
  }

  taskInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(sessionId === "session-1" ? "task-7" : undefined);
  }

  initiativeInSession(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }
}

let files: FilesTestbed;
let registry: OfficeToolRegistry;
let folder: string;
let worktree: string;
let outside: string;
let filesSpace: FilesSpace;
let storage: FilesSpaceStorageForTests;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-files-space-tools-"));
  worktree = join(folder, "worktree");
  outside = join(folder, "outside");
  await mkdir(worktree);
  await mkdir(outside);
  files = filesTestbed();
  ({ filesSpace, storage } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("notes.txt", "hello\nworld");
    disk.putFile("Projects/Alpha/plan.md", "# Plan");
    disk.putFolder("Other");
  }));
  const worktrees = new WorkWorktreesForTests();
  worktrees.sessions.set("session-1", worktree);
  registry = new OfficeToolRegistry();
  new FilesSpaceOfficeTools(
    registry,
    files.filesSpaces,
    files.projectSpaces,
    files.filesSpaceIndex,
    files.fileReads,
    files.search,
    files.binService,
    files.worktrees,
    files.worksPlaces,
    worktrees,
    new SessionPeopleForTests(),
    files.fileKinds,
  ).onModuleInit();
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function tool(name: string): OfficeTool {
  const [found] = registry.named([name], RUN_EVERY_CALL);
  if (!found) throw new Error(`${name} is not registered.`);
  return found;
}

function run(name: string, input: unknown, sessionId = "session-1") {
  const found = tool(name);
  return found.run(found.input.parse(input), anOfficeToolCall(sessionId));
}

function idAt(path: string): string {
  const entry = files.index.atPath(filesSpace.id, path);
  if (!entry) throw new Error(`Nothing at ${path}.`);
  return entry.id;
}

async function isThere(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

function save(onClash?: string) {
  return run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
    fromPath: "notes.txt",
    filesSpaceId: filesSpace.id,
    folderId: null,
    ...(onClash !== undefined && { onClash }),
  });
}

function placesOf(folderId: string | null, sessionId = "session-1") {
  const found = tool(FILES_SPACE_TOOL_NAMES.saveToFilesSpace);
  return found.authority?.placesOf?.(
    { fromPath: "dist/report.pdf", filesSpaceId: filesSpace.id, folderId },
    anOfficeToolCall(sessionId),
  );
}

describe("the Files space's hand-written tools", () => {
  it("are registered in their areas, each but list_files_spaces ruled by its group", () => {
    const groups = Object.fromEntries(
      Object.values(FILES_SPACE_TOOL_NAMES).map((name) => [
        name,
        [tool(name).area, tool(name).authority?.group],
      ]),
    );
    expect(groups).toEqual({
      list_files_spaces: ["core", undefined],
      list_files_space_folder: ["filesSpace", "readFiles"],
      read_files_space_file: ["filesSpace", "readFiles"],
      search_files_spaces: ["filesSpace", "readFiles"],
      list_files_space_bin: ["filesSpace", "readFiles"],
      copy_to_worktree: ["filesSpace", "readFiles"],
      save_to_files_space: ["filesSpace", "writeFiles"],
    });
  });
});

describe("list_files_spaces", () => {
  it("names each credential as set or not set, never its value", async () => {
    await files.repository.add(
      {
        id: "8f3e5c1a-0000-4000-8000-000000000001",
        name: "Bucket",
        settings: {
          kind: "s3-compatible",
          endpoint: null,
          region: "eu-west-1",
          bucket: "reports",
          pathStyle: false,
          accessKeyId: "AKIAEXAMPLE",
        },
        rootFolder: null,
        credentialsSet: ["secretAccessKey"],
        unreachable: null,
        lastAnsweredAt: null,
        addedBy: { kind: "office" },
        addedAt: new Date("2003-04-05T10:00:00Z"),
      },
      { secretAccessKey: StorageCredential.of("s3cr3t-value")! },
    );

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.listFilesSpaces, {});

    expect(isError).toBe(false);
    expect(text).toContain(
      "Bucket (Files space 8f3e5c1a-0000-4000-8000-000000000001) · S3-compatible",
    );
    expect(text).toContain("secretAccessKey set");
    expect(text).toContain(`Docs (Files space ${filesSpace.id}) · local disk · reachable`);
    expect(text).not.toContain("s3cr3t-value");
  });
});

describe("read_files_space_file", () => {
  it("reads a text file by its path, by numbered lines, with its change tag", async () => {
    const { changeTag } = (await storage.stat("notes.txt")) ?? {};

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.readFile, {
      filesSpaceId: filesSpace.id,
      path: "notes.txt",
    });

    expect(isError).toBe(false);
    expect(changeTag).toBeTruthy();
    expect(text).toContain(`change tag ${changeTag ?? ""}`);
    expect(text).toContain("hello");
    expect(text).toContain("world");
  });

  it("refuses a folder, pointing at its listing", async () => {
    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.readFile, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("Other"),
    });

    expect(isError).toBe(true);
    expect(text).toContain("list_files_space_folder");
  });
});

describe("copy_to_worktree", () => {
  it("copies a file to a new path in the worktree, making its folders", async () => {
    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("notes.txt"),
      toPath: "docs/notes.txt",
    });

    expect(isError).toBe(false);
    expect(text).toContain("commit it only if the work means to");
    expect(await readFile(join(worktree, "docs/notes.txt"), "utf8")).toBe("hello\nworld");
  });

  it("copies a folder with all it holds", async () => {
    await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("Projects"),
      toPath: "inputs",
    });

    expect(await readFile(join(worktree, "inputs/Alpha/plan.md"), "utf8")).toBe("# Plan");
  });

  it.each([
    ["outside the worktree", "../escaped.txt", "outside the Task's worktree"],
    ["into .git", ".git/hooks/notes.txt", ".git"],
    ["into a nested repository's .git, whatever the case", "sub/.GIT/config", ".git"],
    ["an absolute path", "/etc/notes.txt", "inside the Task's worktree"],
    ["an absolute path written with backslashes", "\\etc\\notes.txt", "inside the Task's worktree"],
  ])("refuses a path %s", async (_case, toPath, words) => {
    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("notes.txt"),
      toPath,
    });

    expect(isError).toBe(true);
    expect(text).toContain(words);
    expect(await isThere(join(folder, "escaped.txt"))).toBe(false);
  });

  it("refuses a path already there, leaving it as it was", async () => {
    await writeFile(join(worktree, "notes.txt"), "mine");

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("notes.txt"),
      toPath: "notes.txt",
    });

    expect(isError).toBe(true);
    expect(text).toContain("already in the worktree");
    expect(await readFile(join(worktree, "notes.txt"), "utf8")).toBe("mine");
  });

  it("never follows a symbolic link in the worktree that leads outside it", async () => {
    await symlink(outside, join(worktree, "link"));

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("notes.txt"),
      toPath: "link/notes.txt",
    });

    expect(isError).toBe(true);
    expect(text).toContain("symbolic link");
    expect(await isThere(join(outside, "notes.txt"))).toBe(false);
  });

  it("refuses a dangling symbolic link at the path, writing nothing through it", async () => {
    await symlink(join(outside, "planted.txt"), join(worktree, "notes.txt"));

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("notes.txt"),
      toPath: "notes.txt",
    });

    expect(isError).toBe(true);
    expect(text).toContain("symbolic link");
    expect(await isThere(join(outside, "planted.txt"))).toBe(false);
  });

  it("refuses a folder holding a .git folder, writing nothing", async () => {
    storage.putFile("Repo/.git/config", "[core]");
    storage.putFile("Repo/readme.md", "hi");
    await files.filesSpaceIndex.rescan(filesSpace.id, {
      author: { kind: "office" },
      askedBy: null,
    });

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("Repo"),
      toPath: "made/repo",
    });

    expect(isError).toBe(true);
    expect(text).toContain(".git");
    expect(await isThere(join(worktree, "made"))).toBe(false);
  });

  it("removes the folders it made when the copy fails halfway", async () => {
    storage.putFile("Half/a.txt", "a");
    await files.filesSpaceIndex.rescan(filesSpace.id, {
      author: { kind: "office" },
      askedBy: null,
    });
    storage.putFile("Half/b.txt", "b");
    const read = storage.read.bind(storage);
    storage.read = (path, range) =>
      path === "Half/b.txt" ? Promise.reject(new Error("The disk went away.")) : read(path, range);

    await expect(
      run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
        filesSpaceId: filesSpace.id,
        entryId: idAt("Half"),
        toPath: "made/half",
      }),
    ).rejects.toThrow("The disk went away.");

    expect(await isThere(join(worktree, "made"))).toBe(false);
  });

  it("refuses a file over the Upload size limit before writing anything", async () => {
    await files.settingsStore.save({ uploadSizeLimit: 1_000_000, binPeriodDays: 30 });
    storage.putFile("Big/big.bin", new Uint8Array(1_000_001));
    storage.putFile("Big/small.txt", "small");
    await files.filesSpaceIndex.rescan(filesSpace.id, {
      author: { kind: "office" },
      askedBy: null,
    });

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, {
      filesSpaceId: filesSpace.id,
      entryId: idAt("Big"),
      toPath: "big",
    });

    expect(isError).toBe(true);
    expect(text).toContain("over the Upload size limit");
    expect(await isThere(join(worktree, "big"))).toBe(false);
  });

  it("is refused in a Thread with no Task's worktree, before any approval", async () => {
    const found = tool(FILES_SPACE_TOOL_NAMES.copyToWorktree);
    const input = { filesSpaceId: filesSpace.id, entryId: idAt("notes.txt"), toPath: "a.txt" };

    expect(await found.authority?.check?.(input, anOfficeToolCall("chat-1"))).toContain(
      "no Task's worktree",
    );
    expect((await run(FILES_SPACE_TOOL_NAMES.copyToWorktree, input, "chat-1")).isError).toBe(true);
  });
});

describe("save_to_files_space", () => {
  it("uploads a worktree file into a folder, recording the person who saved it", async () => {
    await writeFile(join(worktree, "report.txt"), "done");

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "report.txt",
      filesSpaceId: filesSpace.id,
      folderId: idAt("Other"),
    });

    expect(isError).toBe(false);
    expect(text).toContain("Saved Other/report.txt");
    expect(storage.textAt("Other/report.txt")).toBe("done");
    expect(files.history.entries.at(-1)).toMatchObject({
      change: "upload",
      path: "Other/report.txt",
    });
    expect(files.history.entries.at(-1)?.madeBy).toMatchObject({
      author: { kind: "person", roleKey: "developer", askedBy: { userId: "user-ann" } },
      askedBy: { kind: "task", id: "task-7" },
    });
  });

  it("leaves out a symbolic link inside a folder, never following it", async () => {
    await mkdir(join(worktree, "out"));
    await writeFile(join(worktree, "out/a.txt"), "a");
    await writeFile(join(outside, "secret.txt"), "secret");
    await symlink(join(outside, "secret.txt"), join(worktree, "out/secret.txt"));

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "out",
      filesSpaceId: filesSpace.id,
      folderId: null,
    });

    expect(isError).toBe(false);
    expect(text).toContain("Left out");
    expect(storage.textAt("out/a.txt")).toBe("a");
    expect(storage.textAt("out/secret.txt")).toBeUndefined();
  });

  it("refuses a path that is itself a symbolic link", async () => {
    await symlink(join(outside), join(worktree, "away"));

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "away",
      filesSpaceId: filesSpace.id,
      folderId: null,
    });

    expect(isError).toBe(true);
    expect(text).toContain("symbolic link");
  });

  it("refuses a path outside the worktree", async () => {
    await writeFile(join(folder, "escaped.txt"), "x");

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "../escaped.txt",
      filesSpaceId: filesSpace.id,
      folderId: null,
    });

    expect(isError).toBe(true);
    expect(text).toContain("outside the Task's worktree");
    expect(storage.textAt("escaped.txt")).toBeUndefined();
  });

  it("refuses a file over the Upload size limit before sending anything", async () => {
    await files.settingsStore.save({ uploadSizeLimit: 1_000_000, binPeriodDays: 30 });
    await mkdir(join(worktree, "dist"));
    await writeFile(join(worktree, "dist/small.txt"), "small");
    await writeFile(join(worktree, "dist/big.bin"), new Uint8Array(1_000_001));

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "dist",
      filesSpaceId: filesSpace.id,
      folderId: null,
    });

    expect(isError).toBe(true);
    expect(text).toContain("dist/big.bin");
    expect(storage.textAt("dist/small.txt")).toBeUndefined();
  });

  it("refuses a folder holding a name the Files space can't take before sending anything", async () => {
    await mkdir(join(worktree, "dist"));
    await writeFile(join(worktree, "dist/a.txt"), "a");
    await writeFile(join(worktree, "dist/b:c.txt"), "b");

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "dist",
      filesSpaceId: filesSpace.id,
      folderId: null,
    });

    expect(isError).toBe(true);
    expect(text).toContain("dist/b:c.txt");
    expect(text).toContain("nothing was saved");
    expect(storage.textAt("dist/a.txt")).toBeUndefined();
    expect(files.index.atPath(filesSpace.id, "dist")).toBeUndefined();
  });

  it("refuses a path through a folder that is a symbolic link", async () => {
    await writeFile(join(outside, "secret.txt"), "secret");
    await symlink(outside, join(worktree, "away"));

    const { text, isError } = await run(FILES_SPACE_TOOL_NAMES.saveToFilesSpace, {
      fromPath: "away/secret.txt",
      filesSpaceId: filesSpace.id,
      folderId: null,
    });

    expect(isError).toBe(true);
    expect(text).toContain("symbolic link");
    expect(storage.textAt("secret.txt")).toBeUndefined();
  });

  describe("onto a name already there", () => {
    beforeEach(async () => {
      await writeFile(join(worktree, "notes.txt"), "new");
    });

    it("asks by default, naming it", async () => {
      const { text, isError } = await save();

      expect(isError).toBe(true);
      expect(text).toContain("notes.txt is already in Docs");
      expect(storage.textAt("notes.txt")).toBe("hello\nworld");
    });

    it("skips it", async () => {
      const { text, isError } = await save("skip");

      expect(isError).toBe(false);
      expect(text).toContain("Skipped");
      expect(storage.textAt("notes.txt")).toBe("hello\nworld");
    });

    it("keeps both", async () => {
      await save("keep-both");

      expect(storage.textAt("notes.txt")).toBe("hello\nworld");
      expect(storage.textAt("notes (2).txt")).toBe("new");
    });

    it("replaces it, the file there going to the bin", async () => {
      await save("replace");

      expect(storage.textAt("notes.txt")).toBe("new");
      expect((await files.bin.inBin(filesSpace.id)).map(({ wasAt }) => wasAt)).toEqual([
        "notes.txt",
      ]);
    });
  });

  describe("its place", () => {
    beforeEach(async () => {
      files.projectNames.names.set("project-alpha", "Alpha");
      await files.projectSpaces.set(
        "project-alpha",
        { filesSpaceId: filesSpace.id, folderId: idAt("Projects/Alpha") },
        { author: { kind: "office" }, askedBy: null },
      );
      files.workPlaces.sessions.set("session-1", {
        work: { kind: "task", id: "task-7" },
        projectIds: ["project-alpha"],
        linkedEntries: [],
      });
    });

    it("is the work's places in its Project space and below it", async () => {
      expect(await placesOf(idAt("Projects/Alpha"))).toEqual(["works-places"]);
    });

    it("is elsewhere outside it, and in a chat everywhere", async () => {
      expect(await placesOf(null)).toEqual(["elsewhere"]);
      expect(await placesOf(idAt("Projects/Alpha"), "chat-1")).toEqual(["elsewhere"]);
    });
  });
});
