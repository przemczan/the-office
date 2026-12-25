import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Client, SmbError, type StorageHandle } from "@clinth/smb3-client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  externalCallsForTests,
  recordingExternalCalls,
} from "../../../../platform/external-calls/external-calls.fixtures.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { describeStoragePort, failureKind } from "../../ports/files-space-storage.contract.js";
import type { FilesSpaceStorage, WriteMode } from "../../ports/files-space-storage.js";
import {
  requiredSmbConnection,
  SMB_TESTS_SKIPPED,
  TestShare,
  testSmbConnection,
} from "./smb-storage.fixtures.js";
import { SmbStorage } from "./smb-storage.js";

const connection = testSmbConnection();

// The library can't cap the dialect, so both shares run at the newest one Samba offers, 3.1.1;
// SMB 2.1 isn't tested end to end (files/MAP.md).
describe.skipIf(connection === undefined)(
  `SmbStorage on the test server${connection === undefined ? ` (${SMB_TESTS_SKIPPED})` : ""}`,
  () => {
    let signed: TestShare;
    let encrypted: TestShare;

    beforeAll(() => {
      const smb = requiredSmbConnection();
      signed = new TestShare(smb, smb.signedShare);
      encrypted = new TestShare(smb, smb.encryptedShare);
    });

    afterEach(async () => {
      vi.restoreAllMocks();
      await signed.cleanUp();
      await encrypted.cleanUp();
    });

    describeStoragePort("an SMB share requiring signing", (options) => signed.storage(options));
    describeStoragePort("an SMB share requiring encryption", (options) =>
      encrypted.storage(options),
    );

    async function opened(share: TestShare = signed) {
      const settings = await share.options();
      const storage = share.open(settings);
      return { storage, root: `${share.share}/${settings.rootPath}` };
    }

    it("writes into .office/uploads/ on the share, renaming the file into place as it completes", async () => {
      const { storage, root } = await opened();
      const token = await storage.beginWrite("report.txt", start(4, "if-free"));
      await storage.writePart(token, 1, partOf("abcd"));

      const uploads = await signed.withClient((client) =>
        client.readdir(`${root}/.office/uploads`),
      );
      expect(uploads).toEqual([token["upload"]]);
      expect(await storage.stat("report.txt")).toBeUndefined();

      await storage.completeWrite(token);

      expect(
        await signed.withClient((client) => client.readdir(`${root}/.office/uploads`)),
      ).toEqual([]);
      expect(
        await signed.withClient((client) => client.readFile(`${root}/report.txt`, "utf8")),
      ).toBe("abcd");
    });

    it("answers already there for a name that differs only in case", async () => {
      const { storage } = await opened();
      await writeWhole(storage, "Notes.txt", "first");

      expect(await failureKind(writeWhole(storage, "notes.txt", "second"))).toBe("already-there");
      expect(await failureKind(storage.makeFolder("NOTES.TXT"))).toBe("already-there");
      expect(await textOf(await storage.read("Notes.txt"))).toBe("first");
    });

    it("fails as not allowed on a file another client holds without sharing", async () => {
      const { storage, root } = await opened();
      await writeWhole(storage, "locked.txt", "held");
      const holder = signed.client();
      await holder.connect();
      try {
        const handle = await holder.openStorage(`${root}/locked.txt`, { shareAccess: 0 });

        expect(await failureKind(storage.delete("locked.txt"))).toBe("not-allowed");
        expect(await failureKind(writeWhole(storage, "locked.txt", "new", "replace"))).toBe(
          "not-allowed",
        );
        await handle.close();
      } finally {
        holder.abort();
      }
      expect(await textOf(await storage.read("locked.txt"))).toBe("held");
    });

    it("deletes a folder with files and folders in it whole, as another client sees it", async () => {
      const { storage, root } = await opened();
      await storage.makeFolder("full");
      await storage.makeFolder("full/inner");
      await writeWhole(storage, "full/a.txt", "a");
      await writeWhole(storage, "full/inner/b.txt", "b");

      await storage.delete("full");

      expect(await signed.withClient((client) => client.readdir(root))).toEqual([".office"]);
    });

    it.each([
      ["a file", "copied.txt"],
      ["a folder", "copied"],
    ])("leaves nothing in .office/uploads/ when copying %s fails", async (_kind, source) => {
      const { storage, root } = await opened();
      await storage.makeFolder("copied");
      await writeWhole(storage, "copied.txt", "abc");
      await writeWhole(storage, "copied/inner.txt", "abc");
      vi.spyOn(Client.prototype, "rename").mockRejectedValueOnce(new Error("rename refused"));

      expect(await failureKind(storage.copy(source, "copy"))).toBe("refused-by-the-storage");

      expect(
        await signed.withClient((client) => client.readdir(`${root}/.office/uploads`)),
      ).toEqual([]);
      expect(await storage.stat("copy")).toBeUndefined();
    });

    it("fails as not allowed with a wrong password, which no message holds", async () => {
      const password = `wrong-${randomUUID()}`;
      const storage = signed.open({ ...(await signed.options()), password });

      const failure = await storage.list("").catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(StorageFailure);
      expect((failure as StorageFailure).kind).toBe("not-allowed");
      expect((failure as StorageFailure).message).not.toContain(password);
    });

    it("fails as not found on a share that isn't there, naming it", async () => {
      const storage = signed.open({ ...(await signed.options()), share: "no-such-share" });

      const failure = await storage.list("").catch((error: unknown) => error);

      expect(failure).toMatchObject({ kind: "not-found" });
      expect((failure as StorageFailure).message).toMatch(
        /^The share no-such-share doesn't exist/u,
      );
    });

    it("fails in plain words on a root folder that isn't on the share, making none", async () => {
      const settings = await signed.options();
      const missing = `${settings.rootPath}/missing`;
      const storage = signed.open({ ...settings, rootPath: missing });

      const failure = await storage.list("").catch((error: unknown) => error);

      expect(failure).toMatchObject({ kind: "not-found" });
      expect((failure as StorageFailure).message).toMatch(
        new RegExp(`^The root folder ${missing} doesn't exist on the share`, "u"),
      );
      expect(
        await signed.withClient((client) => client.readdir(`${signed.share}/${settings.rootPath}`)),
      ).not.toContain("missing");
    });

    it("keeps the encrypted share from a client that won't encrypt", async () => {
      const refused = await encrypted
        .withClient((client) => client.readdir(encrypted.share), { encryption: "disabled" })
        .then(
          () => "read",
          () => "refused",
        );

      expect(refused).toBe("refused");
    });
  },
);

describe("SmbStorage closed while it signs in", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lets that connection go, failing its call as unreachable, and the next call connects again", async () => {
    let signedIn: (() => void) | undefined;
    const connect = vi
      .spyOn(Client.prototype, "connect")
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            signedIn = resolve;
          }),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
      );
    const abort = vi.spyOn(Client.prototype, "abort");
    const storage = new SmbStorage(
      {
        server: "smb.invalid",
        domain: "",
        userName: "office-test",
        password: "office-test-secret",
        share: "files",
        rootPath: "",
      },
      externalCallsForTests(),
    );

    const underWay = storage.list("");
    storage.destroy();
    signedIn?.();

    expect(await failureKind(underWay)).toBe("unreachable");
    expect(abort).toHaveBeenCalledTimes(1);
    expect(await failureKind(storage.list(""))).toBe("unreachable");
    expect(connect).toHaveBeenCalledTimes(2);
  });
});

describe("SmbStorage on a share or root folder that isn't there", () => {
  const PASSWORD = "office-test-secret";
  const STATUS_OBJECT_NAME_NOT_FOUND = 0xc0000034;
  const STATUS_OBJECT_PATH_NOT_FOUND = 0xc000003a;
  const STATUS_BAD_NETWORK_NAME = 0xc00000cc;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function storageOn(rootPath: string, externalCalls = externalCallsForTests()): SmbStorage {
    vi.spyOn(Client.prototype, "connect").mockResolvedValue(undefined);
    vi.spyOn(Client.prototype, "abort").mockReturnValue(undefined);
    return new SmbStorage(
      {
        server: "nas.example",
        domain: "OFFICE",
        userName: "office-test",
        password: PASSWORD,
        share: "files",
        rootPath,
      },
      externalCalls,
    );
  }

  function refusedWith(status: number) {
    // The server's message as some carry it, with the password in it, which no refusal may show.
    return new SmbError({ status, message: `not found for office-test:${PASSWORD}` });
  }

  it.each([STATUS_OBJECT_NAME_NOT_FOUND, STATUS_OBJECT_PATH_NOT_FOUND])(
    "lists or stats a root folder that isn't on the share as not found, naming it and the share (status %s)",
    async (status) => {
      const storage = storageOn("team\\docs");
      vi.spyOn(Client.prototype, "readdir").mockRejectedValue(refusedWith(status));
      vi.spyOn(Client.prototype, "stat").mockRejectedValue(refusedWith(status));
      const message =
        "The root folder team/docs doesn't exist on the share \\\\nas.example\\files. Create it there first.";

      expect(await storage.list("").catch((error: unknown) => error)).toEqual(
        new StorageFailure("not-found", message),
      );
      expect(await storage.stat("").catch((error: unknown) => error)).toEqual(
        new StorageFailure("not-found", message),
      );
    },
  );

  it("lists a share that isn't there as not found, naming the share and the server", async () => {
    const storage = storageOn("");
    vi.spyOn(Client.prototype, "readdir").mockRejectedValue(refusedWith(STATUS_BAD_NETWORK_NAME));

    expect(await storage.list("").catch((error: unknown) => error)).toEqual(
      new StorageFailure(
        "not-found",
        "The share files doesn't exist on nas.example. Check its name.",
      ),
    );
  });

  it("records signing in and the call after it, a folder that isn't there answered", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    const storage = storageOn("team", externalCalls);
    vi.spyOn(Client.prototype, "stat").mockRejectedValue(refusedWith(STATUS_OBJECT_NAME_NOT_FOUND));

    expect(await storage.stat("reports")).toBeUndefined();

    expect(recorded).toMatchObject([
      { call: { service: "Files space storage", operation: "connect" }, failed: false },
      { call: { service: "Files space storage", operation: "read details" }, failed: false },
    ]);
  });

  it("records writing a part without its source's time, and nothing when the source breaks", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    const storage = storageOn("team", externalCalls);
    const handle = {
      write: vi.fn<StorageHandle["write"]>().mockResolvedValue(undefined),
      close: () => Promise.resolve(),
    };
    vi.spyOn(Client.prototype, "openStorage").mockResolvedValue(handle as unknown as StorageHandle);
    const token = {
      upload: randomUUID(),
      path: "report.txt",
      mode: "if-free",
      size: "4",
      partSize: "4",
    };

    expect(await failureKind(storage.writePart(token, 1, Readable.from(brokenSource())))).toBe(
      "unreachable",
    );
    expect(recorded).toEqual([]);

    await storage.writePart(token, 1, Readable.from(slowSource()));

    expect(handle.write).toHaveBeenCalledExactlyOnceWith(0, Buffer.from("abcd"));
    expect(recorded.map(({ call, failed }) => [call.operation, failed])).toEqual([
      ["connect", false],
      ["write file", false],
    ]);
    expect(recorded[1]?.durationMs).toBeLessThan(200);
  });

  it("keeps the server's words, without the password, for a folder below the root", async () => {
    const storage = storageOn("team");
    vi.spyOn(Client.prototype, "readdir").mockRejectedValue(
      refusedWith(STATUS_OBJECT_NAME_NOT_FOUND),
    );
    vi.spyOn(Client.prototype, "stat").mockRejectedValue(refusedWith(STATUS_OBJECT_NAME_NOT_FOUND));

    const failure = await storage.list("reports").catch((error: unknown) => error);

    expect(failure).toMatchObject({ kind: "not-found" });
    expect((failure as StorageFailure).message).toContain("not found for office-test:");
    expect((failure as StorageFailure).message).not.toContain(PASSWORD);
    expect((failure as StorageFailure).message).not.toContain("Create it there first");
    expect(await storage.stat("reports")).toBeUndefined();
  });
});

function start(size: number, mode: WriteMode) {
  return { size, mode, partSize: Math.max(size, 1) };
}

async function* slowSource() {
  await new Promise((resolve) => setTimeout(resolve, 300));
  yield Buffer.from("abcd");
}

async function* brokenSource() {
  yield Buffer.from("ab");
  throw Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
}

function partOf(text: string): Readable {
  return Readable.from([Buffer.from(text)]);
}

async function writeWhole(
  storage: FilesSpaceStorage,
  path: string,
  text: string,
  mode: WriteMode = "if-free",
): Promise<void> {
  const token = await storage.beginWrite(path, start(Buffer.byteLength(text), mode));
  await storage.writePart(token, 1, partOf(text));
  await storage.completeWrite(token);
}

async function textOf(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}
