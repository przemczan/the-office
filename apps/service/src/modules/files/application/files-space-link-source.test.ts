import { randomUUID } from "node:crypto";
import { text } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import { SessionPeople } from "../ports/session-people.js";
import { RoleAuthoritiesForTests } from "../ports/work-places.fixtures.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";
import { FilesSpaceLinkSource, readFilesWords } from "./files-space-link-source.js";

/** Session `session-dev` is the developer's, `session-qa` the tester's; any other is nobody's. */
class SessionPeopleForTests extends SessionPeople {
  personInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(
      { "session-dev": "developer", "session-qa": "tester" }[sessionId] ?? undefined,
    );
  }

  askedByInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  threadInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  taskInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  initiativeInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
  }
}

async function setup() {
  const files = filesTestbed();
  const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/a.md", "a");
    disk.putFile("guides/b.md", "bb");
    disk.putFile("guides/c.md", "ccc");
    disk.putFile("guides/deep/setup.md", "# Setup");
    disk.putFile("notes.txt", "notes");
  });
  const roles = new RoleAuthoritiesForTests();
  roles.readFiles.set("developer", { kind: "allowed" });
  roles.readFiles.set("tester", { kind: "ask-me" });
  const source = new FilesSpaceLinkSource(
    files.linkStates,
    files.fileReads,
    files.filesSpaceIndex,
    new SessionPeopleForTests(),
    roles,
  );
  const at = (path: string) => ({
    filesSpaceId: filesSpace.id,
    entryId: files.index.atPath(filesSpace.id, path)?.id ?? "",
  });
  return { files, filesSpace, roles, source, at };
}

describe("FilesSpaceLinkSource", () => {
  it("answers each link's state with its entry by its address", async () => {
    const { source, at, filesSpace } = await setup();
    const notes = at("notes.txt");

    expect(await source.statesOf([notes, { ...notes, entryId: randomUUID() }])).toEqual([
      {
        state: "there",
        filesSpaceName: "Docs",
        entry: expect.objectContaining({
          filesSpaceId: filesSpace.id,
          entryId: notes.entryId,
          name: "notes.txt",
          path: "notes.txt",
          kind: "file",
          size: 5,
        }) as unknown,
      },
      { state: "gone", name: null },
    ]);
  });

  it("copies a file there now, with its origin, and refuses a folder or a file not there", async () => {
    const { files, filesSpace, source, at } = await setup();

    const copy = await source.copyOf(at("notes.txt"));

    expect(copy).toMatchObject({
      name: "notes.txt",
      mediaType: "text/plain",
      size: 5,
      origin: { filesSpaceId: filesSpace.id, filesSpaceName: "Docs", path: "notes.txt" },
    });
    expect(await text(await copy.open())).toBe("notes");
    await expect(source.copyOf(at("guides"))).rejects.toThrow(
      "guides is a folder: a folder can't be attached as a copy, only linked.",
    );
    const notes = at("notes.txt");
    await files.binService.delete({ filesSpaceId: filesSpace.id, entryId: notes.entryId }, ANN);
    await expect(source.copyOf(notes)).rejects.toThrow(
      /notes\.txt can't be attached as a copy\. It is in the bin of Docs/,
    );
  });

  it("lists a folder one level deep up to the limit, then how many more, for Read files Allowed", async () => {
    const { source, at } = await setup();

    expect(await source.readFolder("session-dev", at("guides"), 3)).toEqual({
      readable: true,
      name: "guides",
      path: "guides",
      filesSpaceName: "Docs",
      entries: [
        { entryId: at("guides/deep").entryId, name: "deep", kind: "folder", size: 0 },
        { entryId: at("guides/a.md").entryId, name: "a.md", kind: "file", size: 1 },
        { entryId: at("guides/b.md").entryId, name: "b.md", kind: "file", size: 2 },
      ],
      more: 1,
    });
  });

  it("gives the name alone and why, for Read files not Allowed, a file, a link not there or nobody's session", async () => {
    const { files, filesSpace, roles, source, at } = await setup();

    expect(await source.readFolder("session-qa", at("guides"), 50)).toEqual({
      readable: false,
      name: "guides",
      why: "Read files asks for approval on your Role card: list it with list_files_space_folder, which asks.",
    });
    roles.readFiles.set("tester", { kind: "never" });
    expect(await source.readFolder("session-qa", at("guides"), 50)).toMatchObject({
      readable: false,
      why: "Read files is Never on your Role card, so you can't read it.",
    });
    expect(await source.readFolder("session-other", at("guides"), 50)).toMatchObject({
      readable: false,
      name: "guides",
    });
    expect(await source.readFolder("session-dev", at("notes.txt"), 50)).toEqual({
      readable: false,
      name: "notes.txt",
      why: "It is a file, not a folder: read it with read_files_space_file.",
    });
    const guides = at("guides");
    const item = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: guides.entryId },
      ANN,
    );
    await files.binService.deleteForGood(filesSpace.id, [item.id], ANN);
    expect(await source.readFolder("session-dev", guides, 50)).toEqual({
      readable: false,
      name: "guides",
      why: "It was deleted for good from the bin.",
    });
  });
});

describe("readFilesWords", () => {
  it("lets Allowed read, reading a row with values on own work and others' as others'", () => {
    expect(readFilesWords({ kind: "allowed" })).toBeUndefined();
    expect(readFilesWords({ kind: "consult" })).toMatch(/asks for approval/);
    expect(readFilesWords({ kind: "own-and-others", others: { kind: "allowed" } })).toBeUndefined();
    expect(readFilesWords({ kind: "own-and-others", others: { kind: "never" } })).toMatch(/Never/);
  });
});
