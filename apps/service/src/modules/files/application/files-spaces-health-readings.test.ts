import { describe, expect, it } from "vitest";
import { StorageFailure } from "../domain/storage-failure.js";
import { filesTestbed } from "./files-application.fixtures.js";
import { FilesSpacesHealthReadings } from "./files-spaces-health-readings.js";

const S3_ID = "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a";

function readingsOf(files: ReturnType<typeof filesTestbed>): FilesSpacesHealthReadings {
  return new FilesSpacesHealthReadings(files.repository, files.storages);
}

describe("FilesSpacesHealthReadings", () => {
  it("reads a local disk's space left from its storage, as OK, recording when it answered", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    storage.spaceLeftAnswer = 42_000_000_000;
    files.schedule.setTime(new Date("2003-04-05T11:00:00Z"));

    expect(await readingsOf(files).read()).toEqual([
      {
        id: filesSpace.id,
        name: "Docs",
        kind: "local-disk",
        unreachable: null,
        lastAnsweredAt: new Date("2003-04-05T11:00:00Z"),
        spaceLeft: 42_000_000_000,
      },
    ]);
    expect(storage.calls.at(-1)).toBe("spaceLeft");
  });

  it("answers Not reported for an S3-compatible Files space, calling nothing", async () => {
    const files = filesTestbed();
    const answeredAt = new Date("2003-04-05T09:00:00Z");
    await files.repository.add(
      {
        id: S3_ID,
        name: "Bucket",
        settings: {
          kind: "s3-compatible",
          endpoint: null,
          region: "eu-west-1",
          bucket: "office",
          pathStyle: false,
          accessKeyId: "AKIA",
        },
        rootFolder: null,
        credentialsSet: ["secretAccessKey"],
        unreachable: null,
        lastAnsweredAt: answeredAt,
        addedBy: { kind: "office" },
        addedAt: answeredAt,
      },
      {},
    );

    expect(await readingsOf(files).read()).toEqual([
      {
        id: S3_ID,
        name: "Bucket",
        kind: "s3-compatible",
        unreachable: null,
        lastAnsweredAt: answeredAt,
        spaceLeft: "not-reported",
      },
    ]);
    expect(files.adapters.opened).toEqual([]);
  });

  it("marks a storage that doesn't answer Unreachable, its space left Not reported, and clears it once it answers", async () => {
    const files = filesTestbed();
    const { filesSpace, storage } = await files.addLocal("Docs", "/data/docs");
    const addedAt = files.schedule.now();
    storage.spaceLeftAnswer = 1_000;
    storage.fail = new StorageFailure("unreachable", "The disk is gone.");
    files.schedule.setTime(new Date("2003-04-05T11:00:00Z"));

    expect(await readingsOf(files).read()).toEqual([
      {
        id: filesSpace.id,
        name: "Docs",
        kind: "local-disk",
        unreachable: { error: "The disk is gone.", since: new Date("2003-04-05T11:00:00Z") },
        lastAnsweredAt: addedAt,
        spaceLeft: "not-reported",
      },
    ]);

    storage.fail = undefined;
    expect(await readingsOf(files).read()).toMatchObject([
      { unreachable: null, lastAnsweredAt: new Date("2003-04-05T11:00:00Z"), spaceLeft: 1_000 },
    ]);
  });

  it("marks an unmounted disk Unreachable, though its empty folder answers a space left", async () => {
    const files = filesTestbed();
    const { storage } = await files.addLocal("NAS", "/data/nas");
    storage.spaceLeftAnswer = 1_000;
    storage.drop(".office");

    expect(await readingsOf(files).read()).toMatchObject([
      {
        unreachable: { error: expect.stringContaining("isn't mounted") },
        spaceLeft: "not-reported",
      },
    ]);
  });
});
