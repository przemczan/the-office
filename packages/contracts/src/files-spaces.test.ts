import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILES_SPACE_SETTINGS,
  FILES_SPACE_NOTIFICATION_KINDS,
  filesSpaceLinkSchema,
  filesSpaceLinksQuerySchema,
  filesSpaceNarrowingQuerySchema,
  filesSpaceSchema,
  filesSpaceSettingsSchema,
  filesSpaceWebEventSchema,
  filesSpaceZipQuerySchema,
  type FilesSpace,
  type FilesSpaceEntry,
  type FilesSpaceLinkState,
} from "./files-spaces.js";
import { notificationKindSchema } from "./notifications.js";

const FILES_SPACE_ID = "0b4f1f6e-6a39-4f1e-9d0f-1c2a3b4c5d6e";
const ENTRY_ID = "7d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6";
const AT = "2026-12-09T10:00:00.000Z";

const ENTRY: FilesSpaceEntry = {
  id: ENTRY_ID,
  filesSpaceId: FILES_SPACE_ID,
  name: "notes.md",
  path: "docs/notes.md",
  kind: "file",
  size: 6_000_000_000,
  modifiedAt: AT,
  changeTag: '"9b2cf535f27731c974343645a3985328"',
  mediaType: "text/markdown",
  text: true,
  nameProblems: [],
  itemCount: null,
};

function filesSpaceOn(
  storage: FilesSpace["storage"],
  credentials: FilesSpace["credentials"],
): unknown {
  return {
    id: FILES_SPACE_ID,
    name: "Assets",
    storage,
    credentials,
    unreachable: null,
    lastAnsweredAt: AT,
    copy: null,
    lastCopy: null,
    projectSpaces: [],
    addedAt: AT,
  };
}

describe("the Files space's contracts", () => {
  it("reads a Files space on each kind of storage", () => {
    const storages: readonly [FilesSpace["storage"], FilesSpace["credentials"]][] = [
      [{ kind: "local-disk", folder: null }, {}],
      [
        {
          kind: "s3-compatible",
          endpoint: null,
          region: "eu-central-1",
          bucket: "office-files",
          pathStyle: false,
          accessKeyId: "AKIAEXAMPLE",
          rootFolder: "assets/",
        },
        { secretAccessKey: { set: true } },
      ],
      [
        {
          kind: "smb",
          server: "nas.local:4450",
          share: "team",
          domain: "WORKGROUP",
          userName: "office",
          rootFolder: "Projects",
        },
        { password: { set: false } },
      ],
    ];
    for (const [storage, credentials] of storages) {
      expect(filesSpaceSchema.parse(filesSpaceOn(storage, credentials))).toMatchObject({
        storage,
        credentials,
      });
    }
  });

  it("refuses a credential's value", () => {
    const withSecret = filesSpaceOn(
      {
        kind: "s3-compatible",
        endpoint: "https://minio.local",
        region: "us-east-1",
        bucket: "files",
        pathStyle: true,
        accessKeyId: "minio",
        rootFolder: "",
      },
      { secretAccessKey: { set: true, value: "s3cr3t" } } as FilesSpace["credentials"],
    );
    expect(filesSpaceSchema.safeParse(withSecret).success).toBe(false);
  });

  it("reads an entry with a size past 32 bits", () => {
    const parsed = filesSpaceLinkSchema.parse({
      filesSpaceId: FILES_SPACE_ID,
      entryId: ENTRY_ID,
      link: { state: "there", filesSpaceName: "Assets", entry: ENTRY },
    });
    expect(parsed.link).toEqual({ state: "there", filesSpaceName: "Assets", entry: ENTRY });
  });

  it("reads every state a link shows", () => {
    const states: readonly FilesSpaceLinkState[] = [
      { state: "there", filesSpaceName: "Assets", entry: ENTRY },
      {
        state: "in-bin",
        filesSpaceName: "Assets",
        kind: "file",
        name: "notes.md",
        wasAt: "docs/notes.md",
        deleteForGoodAt: AT,
      },
      { state: "deleted", name: "notes.md" },
      { state: "gone", name: null },
      { state: "files-space-removed" },
      {
        state: "unreachable",
        filesSpaceName: "Assets",
        unreachable: { error: "Connection refused", since: AT },
      },
    ];
    for (const link of states) {
      expect(
        filesSpaceLinkSchema.parse({ filesSpaceId: FILES_SPACE_ID, entryId: ENTRY_ID, link }).link,
      ).toEqual(link);
    }
  });

  it("reads each link's address from the query", () => {
    const other = "1f2e3d4c-5b6a-4789-8a9b-0c1d2e3f4a5b";
    expect(
      filesSpaceLinksQuerySchema.parse({
        ids: `${FILES_SPACE_ID}:${ENTRY_ID},${FILES_SPACE_ID}:${other}`,
      }).ids,
    ).toEqual([
      { filesSpaceId: FILES_SPACE_ID, entryId: ENTRY_ID },
      { filesSpaceId: FILES_SPACE_ID, entryId: other },
    ]);
    expect(filesSpaceLinksQuerySchema.safeParse({ ids: ENTRY_ID }).success).toBe(false);
    expect(filesSpaceZipQuerySchema.parse({ entries: `${ENTRY_ID},` }).entries).toEqual([ENTRY_ID]);
    expect(filesSpaceZipQuerySchema.safeParse({ entries: "" }).success).toBe(false);
  });

  it("narrows the bin and the History by a folder or a file, never both", () => {
    expect(filesSpaceNarrowingQuerySchema.safeParse({ folderId: ENTRY_ID }).success).toBe(true);
    expect(
      filesSpaceNarrowingQuerySchema.safeParse({ folderId: ENTRY_ID, entryId: ENTRY_ID }).success,
    ).toBe(false);
  });

  it("reads each web event", () => {
    const events = [
      { type: "files-space.changed", occurredAt: AT, filesSpaceId: FILES_SPACE_ID },
      {
        type: "files-space-folder.changed",
        occurredAt: AT,
        filesSpaceId: FILES_SPACE_ID,
        folderId: ENTRY_ID,
      },
      {
        type: "files-space-transfer.progress",
        occurredAt: AT,
        transferId: ENTRY_ID,
        filesSpaceId: FILES_SPACE_ID,
        files: { done: 3, total: 10 },
        bytes: { done: 1_000, total: 9_000_000_000 },
      },
      { type: "files-space-settings.changed", occurredAt: AT },
    ];
    for (const event of events) {
      expect(filesSpaceWebEventSchema.parse(event)).toEqual(event);
    }
  });

  it("keeps the settings within their ranges, the defaults among them", () => {
    expect(filesSpaceSettingsSchema.parse(DEFAULT_FILES_SPACE_SETTINGS)).toEqual({
      uploadSizeLimit: 5_000_000_000,
      binPeriodDays: 30,
    });
    expect(
      filesSpaceSettingsSchema.safeParse({ uploadSizeLimit: 80_000_000_001, binPeriodDays: 30 })
        .success,
    ).toBe(false);
    expect(
      filesSpaceSettingsSchema.safeParse({ uploadSizeLimit: 1_000_000, binPeriodDays: 366 })
        .success,
    ).toBe(false);
  });

  it("names its Notification kinds among the Office's", () => {
    for (const kind of FILES_SPACE_NOTIFICATION_KINDS) {
      expect(notificationKindSchema.parse(kind)).toBe(kind);
    }
  });
});
