import {
  FILES_SPACE_UPLOAD_PART_BYTES,
  type FilesSpaceEntry,
  type FilesSpaceUpload,
  type FilesSpaceWriteRefusal,
  type FilesSpaceWritten,
  type NewFilesSpaceUpload,
} from "@the-office/contracts";
import { describe, expect, it, vi } from "vitest";
import { ApiError, RefusedAs } from "../../api/api-client.ts";
import type { Clash, ClashAnswer, UploadTarget } from "./files-space-progress-context.ts";
import { answerLost, breaksNameRule, filesSpaceFull, overSizeLimit } from "./files-space-words.ts";
import {
  progressSummary,
  storedUnfinishedUploads,
  UploadQueue,
  type UnfinishedUpload,
  type UnfinishedUploads,
  type UploadApi,
} from "./upload-queue.ts";

const PART = FILES_SPACE_UPLOAD_PART_BYTES;
const FILES_SPACE = "00000000-0000-4000-8000-000000000001";
const TARGET: UploadTarget = {
  filesSpaceId: FILES_SPACE,
  filesSpaceName: "Design docs",
  folderId: null,
  folderName: "Design docs",
};

function fileOf(name: string, size: number, lastModified = 1): File {
  return new File([new Uint8Array(size)], name, { lastModified });
}

function written(name: string, kind: "file" | "folder" = "file"): FilesSpaceWritten {
  const entry: FilesSpaceEntry = {
    id: `entry-${name}`,
    filesSpaceId: FILES_SPACE,
    name,
    path: name,
    kind,
    size: 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: null,
    text: null,
    nameProblems: [],
    itemCount: null,
  };
  return { entry };
}

function refused(refusal: FilesSpaceWriteRefusal, status = 409): RefusedAs<FilesSpaceWriteRefusal> {
  return new RefusedAs(status, refusal.message, refusal);
}

const ALREADY_THERE = (path: string) =>
  refused({ kind: "name-already-there", message: `${path} is already there.`, path });

/** A service holding each upload's parts in memory, with hooks a test sets to refuse or fail. */
class FakeService {
  uploads = new Map<string, { upload: FilesSpaceUpload; parts: number[]; name: string }>();
  begins: NewFilesSpaceUpload[] = [];
  completes: { uploadId: string; onClash: string | undefined }[] = [];
  aborted: string[] = [];
  folders: { parent: string | null; name: string }[] = [];
  existingFolders = new Map<string, string>();
  /** The files in the root by name, to their size, as a complete writes them. */
  files = new Map<string, number>();
  nextId = 0;
  beginRefusal: ((upload: NewFilesSpaceUpload) => Error | undefined) | undefined;
  completeRefusal: ((onClash: string | undefined) => Error | undefined) | undefined;
  partFailure: ((part: number) => Error | undefined) | undefined;
  /** Writes the file, then fails as a lost connection would, losing the answer. */
  loseCompleteAnswer = false;

  api: UploadApi = {
    beginUpload: async (_filesSpaceId, upload) => {
      this.begins.push(upload);
      const failure = this.beginRefusal?.(upload);
      if (failure) throw failure;
      const id = `upload-${++this.nextId}`;
      const partCount = Math.ceil(upload.size / PART);
      const shown: FilesSpaceUpload = {
        id,
        filesSpaceId: FILES_SPACE,
        path: upload.name,
        size: upload.size,
        partSize: PART,
        partCount,
        partsReceived: 0,
        expiresAt: new Date(0).toISOString(),
      };
      this.uploads.set(id, { upload: shown, parts: [], name: upload.name });
      return shown;
    },
    sendUploadPart: async (_filesSpaceId, uploadId, part, bytes) => {
      const failure = this.partFailure?.(part);
      if (failure) throw failure;
      const held = this.held(uploadId);
      if (part !== held.upload.partsReceived + 1) throw new Error(`Part ${part} out of order`);
      held.parts.push(bytes.size);
      held.upload = { ...held.upload, partsReceived: part };
      return held.upload;
    },
    readUpload: async (_filesSpaceId, uploadId) => this.held(uploadId).upload,
    completeUpload: async (_filesSpaceId, uploadId, complete = {}) => {
      this.completes.push({ uploadId, onClash: complete.onClash });
      const failure = this.completeRefusal?.(complete.onClash);
      if (failure) throw failure;
      const held = this.held(uploadId);
      if (held.upload.partsReceived !== held.upload.partCount) throw new Error("Parts missing");
      if (complete.onClash === "skip") return { entry: null };
      this.files.set(held.name, held.upload.size);
      if (this.loseCompleteAnswer) {
        this.loseCompleteAnswer = false;
        this.uploads.delete(uploadId);
        throw new TypeError("Failed to fetch");
      }
      return written(held.name);
    },
    abortUpload: async (_filesSpaceId, uploadId) => {
      this.aborted.push(uploadId);
    },
    makeFolder: async (_filesSpaceId, parent, name) => {
      this.folders.push({ parent, name });
      if (this.existingFolders.has(`${parent}/${name}`)) throw ALREADY_THERE(name);
      return written(`${parent ?? "root"}/${name}`, "folder");
    },
    findFolder: async (_filesSpaceId, parent, name) =>
      this.existingFolders.get(`${parent}/${name}`) ?? null,
    findFile: async (_filesSpaceId, _parent, name) => this.files.get(name) ?? null,
  };

  held(uploadId: string) {
    const held = this.uploads.get(uploadId);
    if (!held) throw new Error(`No upload ${uploadId}`);
    return held;
  }
}

function memoryUnfinished(): UnfinishedUploads & { kept: Map<string, UnfinishedUpload> } {
  const kept = new Map<string, UnfinishedUpload>();
  return {
    kept,
    get: (key) => kept.get(key),
    set: (key, upload) => void kept.set(key, upload),
    delete: (key) => void kept.delete(key),
  };
}

function queueOver(
  service: FakeService,
  {
    askClash = async () => ({ choice: "keep-both", forTheRest: false }),
    unfinished = memoryUnfinished(),
    waitToRetry = async () => undefined,
    uploadSizeLimit = 5_000_000_000,
  }: {
    askClash?: (clash: Clash, signal: AbortSignal) => Promise<ClashAnswer>;
    unfinished?: UnfinishedUploads;
    waitToRetry?: () => Promise<void>;
    uploadSizeLimit?: number;
  } = {},
) {
  let ids = 0;
  return new UploadQueue({
    api: service.api,
    uploadSizeLimit: () => uploadSizeLimit,
    askClash,
    unfinishedUploads: unfinished,
    waitToRetry,
    newId: () => `row-${++ids}`,
    now: () => 1_000,
  });
}

describe("UploadQueue", () => {
  it("sends a file in 8 MiB parts, the last one smaller, then completes it", async () => {
    const service = new FakeService();
    const queue = queueOver(service);

    queue.upload([{ file: fileOf("big.bin", 2 * PART + 5), relativePath: "big.bin" }], TARGET);
    await queue.settled();

    const [held] = service.uploads.values();
    expect(held?.parts).toEqual([PART, PART, 5]);
    expect(service.completes).toEqual([{ uploadId: "upload-1", onClash: undefined }]);
    expect(queue.rows()).toMatchObject([
      { name: "big.bin", state: { kind: "done" }, bytes: { done: 2 * PART + 5 } },
    ]);
  });

  it("goes one file after another", async () => {
    const service = new FakeService();
    const queue = queueOver(service);

    queue.upload(
      [
        { file: fileOf("a.txt", 3), relativePath: "a.txt" },
        { file: fileOf("b.txt", 4), relativePath: "b.txt" },
      ],
      TARGET,
    );
    expect(queue.rows().map((row) => row.state.kind)).toEqual(["running", "waiting"]);
    await queue.settled();

    expect(service.begins.map((begin) => begin.name)).toEqual(["a.txt", "b.txt"]);
    expect(queue.rows().map((row) => row.state.kind)).toEqual(["done", "done"]);
  });

  it("refuses a file over the size limit or breaking the name rule before sending it", async () => {
    const service = new FakeService();
    const queue = queueOver(service, { uploadSizeLimit: 1_000_000 });

    queue.upload(
      [
        { file: fileOf("huge.bin", 1_000_001), relativePath: "huge.bin" },
        { file: fileOf("a.txt", 1), relativePath: "bad:folder/a.txt" },
        { file: fileOf("ok.txt", 1), relativePath: "ok.txt" },
      ],
      TARGET,
    );
    await queue.settled();

    expect(queue.rows()).toMatchObject([
      { state: { kind: "failed", reason: overSizeLimit(1_000_000), final: true } },
      {
        state: {
          kind: "failed",
          reason: breaksNameRule("A name can't hold any of / \\ : * ? \" < > |."),
          final: true,
        },
      },
      { state: { kind: "done" } },
    ]);
    expect(service.begins.map((begin) => begin.name)).toEqual(["ok.txt"]);
  });

  it("refuses .office only at the root", async () => {
    const service = new FakeService();
    const queue = queueOver(service);

    queue.upload([{ file: fileOf("a", 1), relativePath: ".office/a" }], TARGET);
    queue.upload([{ file: fileOf("b", 1), relativePath: ".office/b" }], {
      ...TARGET,
      folderId: "00000000-0000-4000-8000-000000000009",
    });
    await queue.settled();
    await queue.settled();

    expect(queue.rows().map((row) => row.state.kind)).toEqual(["failed", "done"]);
  });

  it("resumes an unfinished upload of the same file after the parts the service has", async () => {
    const service = new FakeService();
    const unfinished = memoryUnfinished();
    const file = fileOf("big.bin", 3 * PART);
    service.partFailure = (part) => (part === 2 ? new Error("Refused") : undefined);
    const first = queueOver(service, { unfinished });
    first.upload([{ file, relativePath: "big.bin" }], TARGET);
    await first.settled();
    expect(first.rows()).toMatchObject([{ state: { kind: "failed", final: false } }]);
    expect(unfinished.kept.size).toBe(1);

    // Picked again later, in a new page.
    service.partFailure = undefined;
    const second = queueOver(service, { unfinished });
    second.upload([{ file, relativePath: "big.bin" }], TARGET);
    await second.settled();

    expect(service.begins).toHaveLength(1);
    expect(service.held("upload-1").parts).toEqual([PART, PART, PART]);
    expect(second.rows()).toMatchObject([{ state: { kind: "done" } }]);
    expect(unfinished.kept.size).toBe(0);
  });

  it("goes on by itself after a lost connection, from the last part", async () => {
    const service = new FakeService();
    let lost = true;
    service.partFailure = (part) => {
      if (part === 2 && lost) {
        lost = false;
        return new TypeError("Failed to fetch");
      }
      return undefined;
    };
    const states: string[] = [];
    const queue = queueOver(service, {
      waitToRetry: async () => {
        states.push(queue.rows()[0]?.state.kind ?? "");
      },
    });

    queue.upload([{ file: fileOf("big.bin", 2 * PART), relativePath: "big.bin" }], TARGET);
    await queue.settled();

    expect(states).toEqual(["connection-lost"]);
    expect(service.begins).toHaveLength(1);
    expect(service.held("upload-1").parts).toEqual([PART, PART]);
    expect(queue.rows()).toMatchObject([{ state: { kind: "done" } }]);
  });

  it("tries a failed upload again from where it stopped", async () => {
    const service = new FakeService();
    service.partFailure = (part) => (part === 2 ? new Error("Refused") : undefined);
    const queue = queueOver(service);
    queue.upload([{ file: fileOf("big.bin", 2 * PART), relativePath: "big.bin" }], TARGET);
    await queue.settled();
    const [row] = queue.rows();
    expect(row?.state).toEqual({ kind: "failed", reason: "Refused", final: false });

    service.partFailure = undefined;
    queue.tryAgain(row?.id ?? "");
    await queue.settled();

    expect(service.begins).toHaveLength(1);
    expect(queue.rows()).toMatchObject([{ state: { kind: "done" } }]);
  });

  it("fails a full storage in the Files space's words, with Try again", async () => {
    const service = new FakeService();
    service.beginRefusal = () => refused({ kind: "full", message: "Full." }, 507);
    const queue = queueOver(service);

    queue.upload([{ file: fileOf("a.txt", 1), relativePath: "a.txt" }], TARGET);
    await queue.settled();

    expect(queue.rows()).toMatchObject([
      { state: { kind: "failed", reason: filesSpaceFull("Design docs"), final: false } },
    ]);
  });

  it("fails a 422 refusal for good, without Try again", async () => {
    const service = new FakeService();
    service.beginRefusal = () => new ApiError(422, "The path is too long.");
    const queue = queueOver(service);

    queue.upload([{ file: fileOf("a.txt", 1), relativePath: "a.txt" }], TARGET);
    await queue.settled();

    expect(queue.rows()).toMatchObject([
      { state: { kind: "failed", reason: "The path is too long.", final: true } },
    ]);
  });

  it("marks an upload done when Complete wrote it but its answer was lost", async () => {
    const service = new FakeService();
    service.loseCompleteAnswer = true;
    const queue = queueOver(service);

    queue.upload([{ file: fileOf("a.txt", 3), relativePath: "a.txt" }], TARGET);
    await queue.settled();

    // Not begun again, which would clash with the file itself.
    expect(service.begins).toHaveLength(1);
    expect(queue.rows()).toMatchObject([{ state: { kind: "done" }, bytes: { done: 3 } }]);
  });

  it("fails for good when Complete's answer was lost and the file isn't found as sent", async () => {
    const service = new FakeService();
    service.loseCompleteAnswer = true;
    const queue = queueOver(service, {
      waitToRetry: async () => {
        // Replaced meanwhile by another of another size.
        service.files.set("a.txt", 99);
      },
    });

    queue.upload([{ file: fileOf("a.txt", 3), relativePath: "a.txt" }], TARGET);
    await queue.settled();

    expect(service.begins).toHaveLength(1);
    expect(queue.rows()).toMatchObject([
      { state: { kind: "failed", reason: answerLost("Design docs"), final: true } },
    ]);
  });

  it("cancels an upload: the row goes and the service's upload is aborted", async () => {
    const service = new FakeService();
    const queue = queueOver(service);
    let cancelWhile: (() => void) | undefined;
    service.partFailure = (part) => {
      if (part === 2) cancelWhile?.();
      return undefined;
    };
    queue.upload([{ file: fileOf("big.bin", 3 * PART), relativePath: "big.bin" }], TARGET);
    cancelWhile = () => queue.cancel(queue.rows()[0]?.id ?? "");
    await queue.settled();

    expect(queue.rows()).toEqual([]);
    expect(service.aborted).toEqual(["upload-1"]);
    expect(service.completes).toEqual([]);
  });

  it("makes an uploaded folder's folders first, and uses one already there", async () => {
    const service = new FakeService();
    service.existingFolders.set("null/Photos", "photos-id");
    const queue = queueOver(service);

    queue.upload(
      [
        { file: fileOf("a.jpg", 1), relativePath: "Photos/2026/a.jpg" },
        { file: fileOf("b.jpg", 1), relativePath: "Photos/2026/b.jpg" },
      ],
      TARGET,
    );
    await queue.settled();

    expect(service.folders).toEqual([
      { parent: null, name: "Photos" },
      { parent: "photos-id", name: "2026" },
    ]);
    expect(service.begins.map((begin) => begin.folderId)).toEqual([
      "entry-photos-id/2026",
      "entry-photos-id/2026",
    ]);
    expect(queue.rows().map((row) => row.toFolderName)).toEqual(["2026", "2026"]);
  });
});

function takenNames(names: string[]) {
  return (upload: NewFilesSpaceUpload) =>
    upload.onClash === "ask" && names.includes(upload.name)
      ? ALREADY_THERE(upload.name)
      : undefined;
}

describe("A name already there", () => {
  it("asks, and begins again with the choice", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["a.txt"]);
    const askClash = vi.fn<(clash: Clash) => Promise<ClashAnswer>>(async () => ({
      choice: "replace",
      forTheRest: false,
    }));
    const queue = queueOver(service, { askClash });

    queue.upload([{ file: fileOf("a.txt", 1), relativePath: "a.txt" }], TARGET);
    await queue.settled();

    expect(askClash.mock.calls[0]?.[0]).toEqual({
      name: "a.txt",
      entryKind: "file",
      folderName: "Design docs",
      write: "upload",
      moreCount: 0,
    });
    expect(service.begins.map((begin) => begin.onClash)).toEqual(["ask", "replace"]);
    expect(service.completes).toEqual([{ uploadId: "upload-1", onClash: "replace" }]);
  });

  it("holds an answer for the rest of the batch, without asking again", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["a.txt", "b.txt", "c.txt"]);
    const askClash = vi.fn<(clash: Clash) => Promise<ClashAnswer>>(async () => ({
      choice: "skip",
      forTheRest: true,
    }));
    const queue = queueOver(service, { askClash });

    queue.upload(
      ["a.txt", "b.txt", "c.txt"].map((name) => ({ file: fileOf(name, 1), relativePath: name })),
      TARGET,
    );
    await queue.settled();

    expect(askClash).toHaveBeenCalledTimes(1);
    expect(askClash.mock.calls[0]?.[0]).toMatchObject({ moreCount: 2 });
    expect(queue.rows().map((row) => row.state.kind)).toEqual(["skipped", "skipped", "skipped"]);
    // Skip uploads nothing: each is begun asking, and skipped on its clash.
    expect(service.begins.map((begin) => begin.onClash)).toEqual(["ask", "ask", "ask"]);
    expect(service.completes).toEqual([]);
  });

  it("skips for the rest only the names already there, uploading the free ones", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["a.txt"]);
    const askClash = vi.fn<(clash: Clash) => Promise<ClashAnswer>>(async () => ({
      choice: "skip",
      forTheRest: true,
    }));
    const queue = queueOver(service, { askClash });

    queue.upload(
      ["a.txt", "b.txt", "c.txt"].map((name) => ({ file: fileOf(name, 1), relativePath: name })),
      TARGET,
    );
    await queue.settled();

    expect(askClash).toHaveBeenCalledTimes(1);
    expect(queue.rows().map((row) => row.state.kind)).toEqual(["skipped", "done", "done"]);
    expect(service.completes.map((complete) => complete.uploadId)).toEqual([
      "upload-1",
      "upload-2",
    ]);
  });

  it("sends Replace or Keep both for the rest with each begin, as they act only on a clash", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["a.txt"]);
    const queue = queueOver(service, {
      askClash: async () => ({ choice: "keep-both", forTheRest: true }),
    });

    queue.upload(
      ["a.txt", "b.txt"].map((name) => ({ file: fileOf(name, 1), relativePath: name })),
      TARGET,
    );
    await queue.settled();

    expect(service.begins.map((begin) => begin.onClash)).toEqual(["ask", "keep-both", "keep-both"]);
    expect(queue.rows().map((row) => row.state.kind)).toEqual(["done", "done"]);
  });

  it("closes the clash's window as its row is cancelled, and goes on with the rest", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["a.txt"]);
    let asking: (() => void) | undefined;
    const closed: ClashAnswer[] = [];
    const queue = queueOver(service, {
      askClash: (_clash, signal) =>
        new Promise((resolve) => {
          signal.addEventListener("abort", () => {
            closed.push(null);
            resolve(null);
          });
          asking?.();
        }),
    });
    asking = () => queue.cancel(queue.rows()[0]?.id ?? "");

    queue.upload(
      ["a.txt", "b.txt"].map((name) => ({ file: fileOf(name, 1), relativePath: name })),
      TARGET,
    );
    await queue.settled();

    expect(closed).toEqual([null]);
    expect(queue.rows().map((row) => [row.name, row.state.kind])).toEqual([["b.txt", "done"]]);
  });

  it("asks for each when the answer isn't for the rest", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["a.txt", "b.txt"]);
    const askClash = vi.fn<(clash: Clash) => Promise<ClashAnswer>>(async () => ({
      choice: "keep-both",
      forTheRest: false,
    }));
    const queue = queueOver(service, { askClash });

    queue.upload(
      ["a.txt", "b.txt"].map((name) => ({ file: fileOf(name, 1), relativePath: name })),
      TARGET,
    );
    await queue.settled();

    expect(askClash).toHaveBeenCalledTimes(2);
    expect(queue.rows().map((row) => row.state.kind)).toEqual(["done", "done"]);
  });

  it("answers a name taken by the time the upload completes", async () => {
    const service = new FakeService();
    service.completeRefusal = (onClash) =>
      onClash === undefined ? ALREADY_THERE("a.txt") : undefined;
    const queue = queueOver(service);

    queue.upload([{ file: fileOf("a.txt", 1), relativePath: "a.txt" }], TARGET);
    await queue.settled();

    expect(service.completes.map((complete) => complete.onClash)).toEqual([undefined, "keep-both"]);
    expect(queue.rows()).toMatchObject([{ state: { kind: "done" } }]);
  });

  it("cancels what is still to go once the window is closed; uploaded files stay", async () => {
    const service = new FakeService();
    service.beginRefusal = takenNames(["b.txt"]);
    const queue = queueOver(service, { askClash: async () => null });

    queue.upload(
      ["a.txt", "b.txt", "c.txt"].map((name) => ({ file: fileOf(name, 1), relativePath: name })),
      TARGET,
    );
    await queue.settled();

    expect(queue.rows().map((row) => [row.name, row.state.kind])).toEqual([["a.txt", "done"]]);
    expect(service.begins.map((begin) => begin.name)).toEqual(["a.txt", "b.txt"]);
  });
});

describe("Transfers", () => {
  it("shows a move's progress from its events until it is finished", () => {
    const queue = queueOver(new FakeService());
    const transfer = queue.trackTransfer({
      kind: "move",
      filesSpaceId: FILES_SPACE,
      name: "Photos",
      entryKind: "folder",
      toFolderName: "Archive",
    });
    expect(progressSummary(queue.rows())).toMatchObject({
      kind: "move",
      folders: 1,
      running: true,
    });

    queue.transferProgress(transfer.transferId, { done: 120, total: 340 }, { done: 1, total: 4 });
    expect(progressSummary(queue.rows())).toMatchObject({
      done: 120,
      total: 340,
      folders: null,
      share: 0.25,
    });

    transfer.finish("done");
    expect(queue.rows()).toMatchObject([{ state: { kind: "done" } }]);
    expect(progressSummary(queue.rows())).toMatchObject({ done: 340, share: 1, running: false });

    queue.clearEnded();
    expect(progressSummary(queue.rows())).toBeNull();
  });
});

describe("storedUnfinishedUploads", () => {
  it("keeps an upload for 24 hours", () => {
    const items = new Map<string, string>();
    let now = 0;
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    };
    const stored = storedUnfinishedUploads(storage, "key", () => now);
    stored.set("a", { uploadId: "upload-1", savedAt: 0 });

    now = 23 * 60 * 60 * 1000;
    expect(stored.get("a")).toEqual({ uploadId: "upload-1", savedAt: 0 });
    now = 24 * 60 * 60 * 1000;
    expect(stored.get("a")).toBeUndefined();
  });
});
