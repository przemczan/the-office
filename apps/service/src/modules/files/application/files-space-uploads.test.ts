import { Logger } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { setUp as officeLoggerForTests } from "../../../platform/telemetry/office-logger.fixtures.js";
import {
  FilesSpaceFileUploaded,
  FilesSpaceRefusedAsFull,
  FilesSpaceWriteSucceeded,
} from "../domain/files-space-events.js";
import {
  FilesSpaceFull,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { StorageCredential } from "../domain/storage-credential.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { UNFINISHED_UPLOAD_HOURS, UPLOAD_PART_BYTES } from "../domain/upload.js";
import { FilesSpaceUploadRepositoryForTests } from "../ports/files-space-uploads.fixtures.js";
import { ANN, eventLike, filesTestbed } from "./files-application.fixtures.js";
import { FilesSpaceUploads, UNFINISHED_UPLOADS_SWEEP } from "./files-space-uploads.js";

/** A file just over one part: a whole part of `a`, then `tail`. */
function twoParts(tail = "end"): { size: number; parts: [Uint8Array, Uint8Array] } {
  const first = new Uint8Array(UPLOAD_PART_BYTES).fill(0x61);
  const second = new TextEncoder().encode(tail);
  return { size: first.length + second.length, parts: [first, second] };
}

async function uploadsTestbed(fill?: Parameters<ReturnType<typeof filesTestbed>["addLocal"]>[2]) {
  const files = filesTestbed();
  const repository = new FilesSpaceUploadRepositoryForTests();
  const uploads = new FilesSpaceUploads(
    files.writes,
    files.storages,
    repository,
    files.settingsStore,
    files.schedule,
  );
  uploads.onApplicationBootstrap();
  const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs", fill);
  files.published.length = 0;
  return { files, repository, uploads, filesSpace, storage };
}

/** A file uploaded onto notes.txt, there already, completed with `onClash`. */
async function completedOver(onClash: "replace" | "keep-both" | "skip") {
  const testbed = await uploadsTestbed((disk) => disk.putFile("notes.txt", "old"));
  const { uploads, filesSpace } = testbed;
  await expect(
    uploads.begin(
      {
        filesSpaceId: filesSpace.id,
        folderId: null,
        name: "notes.txt",
        size: 3,
        onClash: "ask",
      },
      ANN,
    ),
  ).rejects.toBeInstanceOf(FilesSpaceNameTaken);
  const begun = await uploads.begin(
    {
      filesSpaceId: filesSpace.id,
      folderId: null,
      name: "notes.txt",
      size: 3,
      onClash: "keep-both",
    },
    ANN,
  );
  await uploads.part(
    {
      filesSpaceId: filesSpace.id,
      uploadId: begun.id,
      part: 1,
      content: new TextEncoder().encode("new"),
    },
    ANN,
  );
  const entry = await uploads.complete(filesSpace.id, begun.id, onClash, ANN);
  return { ...testbed, entry };
}

describe("FilesSpaceUploads", () => {
  it("writes a file in parts that shows in its folder only once complete", async () => {
    const { files, repository, uploads, filesSpace, storage } = await uploadsTestbed();
    const { size, parts } = twoParts();

    const begun = await uploads.begin(
      { filesSpaceId: filesSpace.id, folderId: null, name: "film.mp4", size, onClash: "ask" },
      ANN,
    );
    expect(begun).toMatchObject({ path: "film.mp4", size, partsReceived: 0 });
    await uploads.part(
      { filesSpaceId: filesSpace.id, uploadId: begun.id, part: 1, content: parts[0] },
      ANN,
    );
    await uploads.part(
      { filesSpaceId: filesSpace.id, uploadId: begun.id, part: 2, content: parts[1] },
      ANN,
    );
    expect(storage.things.has("film.mp4")).toBe(false);
    expect(files.index.atPath(filesSpace.id, "film.mp4")).toBeUndefined();

    const entry = await uploads.complete(filesSpace.id, begun.id, undefined, ANN);

    expect(entry).toMatchObject({ name: "film.mp4", path: "film.mp4", kind: "file", size });
    expect(storage.things.get("film.mp4")?.bytes.length).toBe(size);
    expect(repository.uploads.size).toBe(0);
    expect(storage.unfinishedWrites).toBe(0);
    expect(files.history.entries).toEqual([
      expect.objectContaining({
        change: "upload",
        entryId: entry?.id,
        path: "film.mp4",
        detail: { folderId: entry?.parentId },
      }),
    ]);
    expect(files.published).toContainEqual(
      eventLike(new FilesSpaceFileUploaded(filesSpace.id, entry?.id ?? "", "film.mp4", false, ANN)),
    );
  });

  it("resumes after the parts received, taking one sent again, refusing one ahead", async () => {
    const { uploads, filesSpace, storage } = await uploadsTestbed();
    const { size, parts } = twoParts("resumed");
    const begun = await uploads.begin(
      { filesSpaceId: filesSpace.id, folderId: null, name: "big.bin", size, onClash: "ask" },
      ANN,
    );
    const part = (number: number, content: Uint8Array) =>
      uploads.part({ filesSpaceId: filesSpace.id, uploadId: begun.id, part: number, content }, ANN);

    await expect(part(2, parts[1])).rejects.toEqual(
      new FilesSpaceRefused(["Send part 1 of big.bin before part 2."]),
    );
    await part(1, parts[0]);
    await part(1, parts[0]);
    expect(await uploads.get(filesSpace.id, begun.id)).toMatchObject({ partsReceived: 1 });
    await expect(uploads.complete(filesSpace.id, begun.id, undefined, ANN)).rejects.toEqual(
      new FilesSpaceRefused(["big.bin has 1 of its 2 parts; send the rest first."]),
    );

    await part(2, parts[1]);
    await uploads.complete(filesSpace.id, begun.id, undefined, ANN);

    expect(
      Buffer.from(storage.things.get("big.bin")?.bytes ?? [])
        .subarray(-7)
        .toString(),
    ).toBe("resumed");
  });

  it("refuses a file over the Upload size limit before any part, naming the limit", async () => {
    const { files, repository, uploads, filesSpace, storage } = await uploadsTestbed();
    files.settingsStore.settings = { uploadSizeLimit: 2_000_000, binPeriodDays: 30 };

    const beginning = uploads.begin(
      {
        filesSpaceId: filesSpace.id,
        folderId: null,
        name: "huge.iso",
        size: 2_500_000,
        onClash: "ask",
      },
      ANN,
    );

    await expect(beginning).rejects.toEqual(
      new FilesSpaceRefused(["huge.iso is 2.5 MB, over the Upload size limit of 2 MB."]),
    );
    expect(repository.uploads.size).toBe(0);
    expect(storage.unfinishedWrites).toBe(0);
  });

  it("drops the upload's parts when the storage is full, naming the Files space", async () => {
    const { files, repository, uploads, filesSpace, storage } = await uploadsTestbed();
    const { size, parts } = twoParts();
    const begun = await uploads.begin(
      { filesSpaceId: filesSpace.id, folderId: null, name: "full.bin", size, onClash: "ask" },
      ANN,
    );
    storage.writePart = () => Promise.reject(new StorageFailure("full", "No space left on device"));

    const sending = uploads.part(
      { filesSpaceId: filesSpace.id, uploadId: begun.id, part: 1, content: parts[0] },
      ANN,
    );

    await expect(sending).rejects.toBeInstanceOf(FilesSpaceFull);
    expect(repository.uploads.size).toBe(0);
    expect(storage.unfinishedWrites).toBe(0);
    const refusedAt = files.published.findIndex(
      (event) => event instanceof FilesSpaceRefusedAsFull,
    );
    expect(files.published[refusedAt]).toEqual(
      eventLike(new FilesSpaceRefusedAsFull(filesSpace.id, "Docs", "full.bin", ANN)),
    );
    expect(
      files.published.slice(refusedAt).some((event) => event instanceof FilesSpaceWriteSucceeded),
    ).toBe(false);

    // The next write that lands says so, which handles the Notification of a full storage.
    await files.files.makeFolder(
      { filesSpaceId: filesSpace.id, folderId: null, name: "Room", onClash: "ask" },
      ANN,
    );
    expect(files.published.at(-1)).toEqual(eventLike(new FilesSpaceWriteSucceeded(filesSpace.id)));
  });

  it("drops uploads begun over 24 hours ago, hourly", async () => {
    const { files, repository, uploads, filesSpace, storage } = await uploadsTestbed();
    const begun = await uploads.begin(
      { filesSpaceId: filesSpace.id, folderId: null, name: "old.txt", size: 3, onClash: "ask" },
      ANN,
    );
    expect(files.schedule.intervalOf(UNFINISHED_UPLOADS_SWEEP)).toBe(60 * 60 * 1000);

    await files.schedule.advanceBy(UNFINISHED_UPLOAD_HOURS * 60 * 60 * 1000 - 1);
    await files.schedule.runRepeating(UNFINISHED_UPLOADS_SWEEP);
    expect(repository.uploads.size).toBe(1);

    await files.schedule.advanceBy(1);
    await files.schedule.runRepeating(UNFINISHED_UPLOADS_SWEEP);
    expect(repository.uploads.size).toBe(0);
    expect(storage.unfinishedWrites).toBe(0);
    await expect(uploads.get(filesSpace.id, begun.id)).rejects.toBeInstanceOf(FilesSpaceNotFound);
  });

  it("logs a sweep's storage error with the Files space's credentials masked", async () => {
    const secret = "pa55-word-of-the-share";
    const { files, repository, uploads, filesSpace, storage } = await uploadsTestbed();
    await files.repository.storeCredentials(filesSpace.id, "current", {
      password: StorageCredential.of(secret)!,
    });
    await uploads.begin(
      { filesSpaceId: filesSpace.id, folderId: null, name: "old.txt", size: 3, onClash: "ask" },
      ANN,
    );
    storage.fail = new StorageFailure("not-allowed", `Session setup refused for ${secret}`);
    await files.schedule.advanceBy(UNFINISHED_UPLOAD_HOURS * 60 * 60 * 1000);
    const { logger, records } = officeLoggerForTests();
    Logger.overrideLogger(logger);
    try {
      await uploads.sweep();
    } finally {
      Logger.overrideLogger(false);
    }

    const logged = JSON.stringify(
      records.getFinishedLogRecords().map(({ body, attributes }) => ({ body, attributes })),
    );
    expect(logged).toContain("Session setup refused for [secret Docs password]");
    expect(logged).not.toContain(secret);
    expect(repository.uploads.size).toBe(1);
  });

  describe("onto a name already there", () => {
    it("Replace sends the file there to the bin and keeps its id", async () => {
      const { files, filesSpace, storage, entry } = await completedOver("replace");
      const [before] = files.bin.items.values();

      expect(storage.textAt("notes.txt")).toBe("new");
      expect(before).toMatchObject({ entryId: entry?.id, reason: "replaced", name: "notes.txt" });
      expect(files.published).toContainEqual(
        eventLike(
          new FilesSpaceFileUploaded(filesSpace.id, entry?.id ?? "", "notes.txt", true, ANN),
        ),
      );
    });

    it("Keep both lands at a numbered name", async () => {
      const { storage, entry } = await completedOver("keep-both");

      expect(entry).toMatchObject({ name: "notes (2).txt" });
      expect(storage.textAt("notes.txt")).toBe("old");
      expect(storage.textAt("notes (2).txt")).toBe("new");
    });

    it("Skip uploads nothing and drops the parts", async () => {
      const { repository, storage, entry, files } = await completedOver("skip");

      expect(entry).toBeNull();
      expect(storage.textAt("notes.txt")).toBe("old");
      expect(storage.unfinishedWrites).toBe(0);
      expect(repository.uploads.size).toBe(0);
      expect(files.history.entries).toEqual([]);
    });
  });
});
