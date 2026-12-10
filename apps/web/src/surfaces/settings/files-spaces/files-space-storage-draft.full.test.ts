import { describe, expect, it } from "vitest";
import {
  draftOf,
  draftProblems,
  NEW_FILES_SPACE_DRAFT,
  newFilesSpaceOf,
  rootFolderWords,
  storageChangeKindOf,
  storageChangeOf,
} from "./files-space-storage-draft.ts";
import {
  LOCAL_FILES_SPACE,
  S3_FILES_SPACE,
  SMB_FILES_SPACE,
} from "./files-spaces-settings.fixtures.ts";

describe("the Storage card's draft", () => {
  it("fills each kind's fields from the saved Files space, never its credential", () => {
    expect(draftOf(S3_FILES_SPACE)).toMatchObject({
      kind: "s3-compatible",
      endpoint: "https://s3.example.com",
      region: "eu-central-003",
      bucket: "office-assets",
      accessKeyId: "003a8f",
      secretAccessKey: undefined,
    });
    expect(draftOf(SMB_FILES_SPACE)).toMatchObject({
      kind: "smb",
      server: "nas.local",
      share: "office",
      userName: "office",
      rootFolder: "projects",
      password: undefined,
    });
    expect(draftOf(LOCAL_FILES_SPACE)).toMatchObject({
      kind: "local-disk",
      localFolder: "default",
    });
  });

  it("adds an S3-compatible Files space with its secret access key, AWS S3 with no endpoint", () => {
    const draft = {
      ...NEW_FILES_SPACE_DRAFT,
      name: " Assets ",
      kind: "s3-compatible" as const,
      bucket: "b",
      accessKeyId: "id",
      secretAccessKey: "secret",
    };

    expect(newFilesSpaceOf(draft)).toEqual({
      name: "Assets",
      storage: {
        kind: "s3-compatible",
        endpoint: null,
        region: "",
        bucket: "b",
        pathStyle: false,
        accessKeyId: "id",
        rootFolder: "",
        secretAccessKey: "secret",
      },
    });
  });

  it("holds Save on a new S3 or SMB Files space without its credential, not on a saved one", () => {
    const s3 = { ...NEW_FILES_SPACE_DRAFT, name: "A", kind: "s3-compatible" as const };
    expect(draftProblems({ ...s3, bucket: "b", accessKeyId: "id" }, undefined)).toEqual([
      "Give the secret access key.",
    ]);
    expect(draftProblems(draftOf(S3_FILES_SPACE), S3_FILES_SPACE)).toEqual([]);
    // Another kind keeps none of the old credentials.
    expect(draftProblems({ ...draftOf(S3_FILES_SPACE), kind: "smb" }, S3_FILES_SPACE)).toContain(
      "Give the password.",
    );
  });

  it("leaves an empty credential out of a storage change, so the one set is kept", () => {
    expect(storageChangeOf({ ...draftOf(SMB_FILES_SPACE), password: "" })).toEqual({
      storage: SMB_FILES_SPACE.storage,
    });
    expect(storageChangeOf({ ...draftOf(SMB_FILES_SPACE), password: "new" })).toEqual({
      storage: { ...SMB_FILES_SPACE.storage, password: "new" },
    });
  });

  it("tells a sign-in change from a place or root folder change, as the service does", () => {
    const s3 = draftOf(S3_FILES_SPACE);
    expect(storageChangeKindOf(s3, S3_FILES_SPACE)).toBe("none");
    expect(storageChangeKindOf({ ...s3, accessKeyId: "other" }, S3_FILES_SPACE)).toBe("sign-in");
    expect(storageChangeKindOf({ ...s3, secretAccessKey: "new" }, S3_FILES_SPACE)).toBe("sign-in");
    expect(storageChangeKindOf({ ...s3, bucket: "other" }, S3_FILES_SPACE)).toBe("place");
    expect(storageChangeKindOf({ ...s3, rootFolder: "team/" }, S3_FILES_SPACE)).toBe("place");
    expect(storageChangeKindOf({ ...s3, kind: "local-disk" }, S3_FILES_SPACE)).toBe("place");
    const local = draftOf(LOCAL_FILES_SPACE);
    expect(
      storageChangeKindOf({ ...local, localFolder: "named", folder: "/srv" }, LOCAL_FILES_SPACE),
    ).toBe("place");
  });

  it("words a row's root folder, a local disk's default folder by its id", () => {
    expect(rootFolderWords(LOCAL_FILES_SPACE)).toBe(`files/${LOCAL_FILES_SPACE.id}/`);
    expect(rootFolderWords(S3_FILES_SPACE)).toBe("/");
    expect(rootFolderWords(SMB_FILES_SPACE)).toBe("projects");
  });
});
