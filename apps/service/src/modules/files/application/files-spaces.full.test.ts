import { describe, expect, it } from "vitest";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import {
  FilesSpaceBecameUnreachable,
  FilesSpaceSettingsChanged,
} from "../domain/files-space-events.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { StorageCredential } from "../domain/storage-credential.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";

describe("FilesSpaces, beyond the main cases", () => {
  it("adds a default local-disk Files space in its own folder under the Office data directory", async () => {
    const files = filesTestbed();

    const filesSpace = await files.filesSpaces.add(
      { name: "  Docs  ", settings: { kind: "local-disk" }, rootFolder: null, credentials: {} },
      ANN,
    );

    expect(filesSpace.name).toBe("Docs");
    expect(files.adapters.storages.has(`/srv/office-data/files/${filesSpace.id}`)).toBe(true);
  });

  it("judges a named folder by where its symbolic links lead", async () => {
    const files = filesTestbed();
    files.adapters.links.set("/home/ann/docs", "/srv/office-data/sessions/docs");

    const adding = files.filesSpaces.add(
      {
        name: "Docs",
        settings: { kind: "local-disk" },
        rootFolder: "/home/ann/docs",
        credentials: {},
      },
      ANN,
    );

    await expect(adding).rejects.toEqual(
      new FilesSpaceRefused([
        "The folder is inside the Office data directory, which holds The Office's own files; only its files/ folder holds Files spaces.",
      ]),
    );
  });

  it("refuses, in a test instance of The Office, a folder in its data directory whose symbolic link leads outside", async () => {
    const files = filesTestbed([], new OfficeTestInstance(true));
    files.adapters.links.set("/srv/office-data/files/shared", "/home/ann/shared");

    const adding = files.filesSpaces.add(
      {
        name: "Shared",
        settings: { kind: "local-disk" },
        rootFolder: "/srv/office-data/files/shared",
        credentials: {},
      },
      ANN,
    );

    await expect(adding).rejects.toEqual(
      new FilesSpaceRefused([
        "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't save a local-disk Files space outside its own data directory.",
      ]),
    );
    expect(await files.filesSpaces.list()).toEqual([]);
  });

  it("refuses a kind of storage not offered yet", async () => {
    const files = filesTestbed();

    const adding = files.filesSpaces.add(
      {
        name: "Share",
        settings: { kind: "smb", server: "nas", share: "docs", domain: "", userName: "ann" },
        rootFolder: "",
        credentials: { password: StorageCredential.of("secret")! },
      },
      ANN,
    );

    await expect(adding).rejects.toBeInstanceOf(FilesSpaceRefused);
    expect(await files.filesSpaces.list()).toEqual([]);
  });

  it("forgets the Files space again when its first read fails", async () => {
    const files = filesTestbed();
    const storage = files.adapters.storageAt("/data/docs");
    storage.putFile("a.txt", "a");
    const realStat = storage.stat.bind(storage);
    storage.stat = (path) =>
      path === "a.txt"
        ? Promise.reject(new StorageFailure("unreachable", "The disk went away."))
        : realStat(path);

    const adding = files.filesSpaces.add(
      { name: "Docs", settings: { kind: "local-disk" }, rootFolder: "/data/docs", credentials: {} },
      ANN,
    );

    await expect(adding).rejects.toEqual(new FilesSpaceRefused(["The disk went away."]));
    expect(await files.filesSpaces.list()).toEqual([]);
    expect(files.index.entries.size).toBe(0);
    expect(files.published).toEqual([]);
  });

  it("opens the storage with the credentials kept for it", async () => {
    const files = filesTestbed();
    const { filesSpace } = await files.addLocal("Docs", "/data/docs");
    await files.repository.storeCredentials(filesSpace.id, "current", {
      password: StorageCredential.of("kept")!,
    });

    await files.storages.withStorage(filesSpace, (storage) => storage.spaceLeft());

    expect(files.adapters.opened.at(-1)?.credentials.password?.reveal()).toBe("kept");
  });

  it("marks it Unreachable once for one error, keeps the first time with a newer error, and not for a missing file", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    const failing = () =>
      files.storages.withStorage(filesSpace, (opened) => opened.list("")).catch(() => undefined);
    const since = files.schedule.now();

    await files.storages
      .withStorage(filesSpace, (opened) => opened.read("missing.txt"))
      .catch(() => undefined);
    expect((await files.filesSpaces.get(filesSpace.id)).unreachable).toBeNull();

    storage.fail = new StorageFailure("unreachable", "Timed out.");
    await failing();
    await files.schedule.advanceBy(60_000);
    await failing();
    storage.fail = StorageFailure.credentialsRefused("Access denied.");
    await failing();

    expect((await files.filesSpaces.get(filesSpace.id)).unreachable).toEqual({
      error: "Access denied.",
      since,
    });
    expect(
      files.published.filter((event) => event instanceof FilesSpaceBecameUnreachable),
    ).toHaveLength(2);
  });

  it("leaves it reachable when the storage refuses one file rather than its credentials", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    storage.fail = new StorageFailure("not-allowed", "The file is locked by another user.");

    await expect(
      files.storages.withStorage(filesSpace, (opened) => opened.list("")),
    ).rejects.toThrow("Docs: The file is locked by another user.");

    expect((await files.filesSpaces.get(filesSpace.id)).unreachable).toBeNull();
  });

  it("answers Try again's failure naming the Files space, leaving it Unreachable", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    storage.fail = new StorageFailure("unreachable", "No route to host.");

    await expect(files.filesSpaces.tryAgain(filesSpace.id)).rejects.toThrow(
      "Docs: No route to host.",
    );
    expect((await files.filesSpaces.get(filesSpace.id)).unreachable?.error).toBe(
      "No route to host.",
    );
  });

  it("answers a Files space that isn't there as not found", async () => {
    const files = filesTestbed();

    await expect(files.filesSpaces.get("nope")).rejects.toBeInstanceOf(FilesSpaceNotFound);
    await expect(files.filesSpaces.remove("nope", ANN)).rejects.toBeInstanceOf(FilesSpaceNotFound);
  });

  it("saves the Office settings, or refuses them with every problem", async () => {
    const files = filesTestbed();

    const saved = await files.settings.set({ uploadSizeLimit: 2_000_000, binPeriodDays: 7 }, ANN);
    const refused = await files.settings
      .set({ uploadSizeLimit: 1, binPeriodDays: 0 }, ANN)
      .catch((error: unknown) => error);

    expect(saved).toEqual({ uploadSizeLimit: 2_000_000, binPeriodDays: 7 });
    expect(await files.settings.read()).toEqual(saved);
    expect((refused as FilesSpaceRefused).reasons).toHaveLength(2);
    expect(
      files.published.filter((event) => event instanceof FilesSpaceSettingsChanged),
    ).toHaveLength(1);
  });
});
