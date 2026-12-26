import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../platform/websocket/event-stream.module.js";
import { EngineModule, ScriptedEngine, ScriptedEngineModule } from "../../engine/index.js";
import { FilesSpaces } from "../application/files-spaces.js";
import { KeptFolders } from "../application/kept-folders.js";
import type { MadeBy } from "../domain/files-space-events.js";
import { FilesModule } from "../files.module.js";
import { FileKindsForTests, ProjectFoldersForTests } from "../ports/files-ports.fixtures.js";
import { FilesSpaceIndexRepository } from "../ports/files-space-index-repository.js";
import { ProjectNamesForTests } from "../ports/project-spaces.fixtures.js";
import {
  AttachmentContentsForTests,
  RoleAuthoritiesForTests,
  WorkPlacesForTests,
  WorkWorktreesForTests,
} from "../ports/work-places.fixtures.js";

@Injectable()
class NoProjectFolders extends ProjectFoldersForTests {
  constructor() {
    super([]);
  }
}

@Injectable()
class NobodyInSessions {}

const PORTS = [
  NoProjectFolders,
  FileKindsForTests,
  NobodyInSessions,
  ProjectNamesForTests,
  WorkPlacesForTests,
  WorkWorktreesForTests,
  AttachmentContentsForTests,
  RoleAuthoritiesForTests,
];

@Module({ providers: PORTS, exports: PORTS })
class FilesPortsForTests {}

const TOOL: MadeBy = {
  author: { kind: "office", tool: { id: "tool-radar", name: "Release radar" } },
  askedBy: null,
};
const WHOLE = { from: 0, to: undefined, limit: 1000 };

let app: INestApplication;
let folder: string;
let kept: KeptFolders;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-kept-folders-"));
  ({ app } = await startTestApplication({
    database: true,
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(join(folder, "data")),
      FilesModule.register({
        imports: [FilesPortsForTests],
        projectFolders: NoProjectFolders,
        projectNames: ProjectNamesForTests,
        fileKinds: FileKindsForTests,
        sessionPeople: NobodyInSessions as never,
        workPlaces: WorkPlacesForTests,
        workWorktrees: WorkWorktreesForTests,
        attachmentContents: AttachmentContentsForTests,
        roleAuthorities: RoleAuthoritiesForTests,
      }),
    ],
    moduleOverrides: [
      { module: EngineModule, useModule: ScriptedEngineModule.register(new ScriptedEngine([])) },
    ],
  }));
  kept = app.get(KeptFolders);
});

afterEach(async () => {
  await app.close();
  await rm(folder, { recursive: true, force: true });
});

/** A Files space on a folder of its own holding `tools`, with that folder's id. */
async function aFilesSpace(name: string) {
  const root = join(folder, name);
  await mkdir(join(root, "tools"), { recursive: true });
  const { id } = await app.get(FilesSpaces).add(
    {
      name: `${name} ${folder}`,
      settings: { kind: "local-disk" },
      rootFolder: root,
      credentials: {},
    },
    TOOL,
  );
  const [tools] = await app.get(FilesSpaceIndexRepository).atKeys(id, ["tools"]);
  return { root, place: { filesSpaceId: id, folderId: tools?.id ?? "" } };
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe("KeptFolders on a local disk and Postgres", () => {
  it("takes writes and lists at once in one missing folder, and counts what it holds", async () => {
    const { root, place } = await aFilesSpace("nas");
    const { folderId } = await kept.make(place, "Release radar", TOOL);
    const names = Array.from({ length: 12 }, (_, at) => `${at}.md`);

    await Promise.all(
      names.flatMap((name) => [
        kept.write(folderId, `new/deep/${name}`, bytes(name), null, TOOL),
        kept.list(folderId, "new/deep", undefined),
      ]),
    );

    expect((await readdir(join(root, "tools/Release radar/new/deep"))).toSorted()).toEqual(
      names.toSorted(),
    );
    const listed = await kept.list(folderId, "new/deep", undefined);
    const one = listed?.entries.find(({ name }) => name === "10.md");
    await kept.write(folderId, "new/deep/10.md", bytes("longer now"), one?.changeTag ?? "", TOOL);
    await kept.delete(folderId, "new", null, TOOL);
    await mkdir(join(root, "tools/Release radar/outside/in"), { recursive: true });
    await writeFile(join(root, "tools/Release radar/outside/in/a.md"), "abc");
    await kept.list(folderId, "", undefined);
    const inBin = names.join("").length - "10.md".length + "longer now".length + "10.md".length;
    expect(await kept.size(folderId)).toEqual({ files: 1, bytes: 3, binBytes: inBin });
  });

  it("moves a folder to another Files space, keeping its ids, and settles a rename", async () => {
    const nas = await aFilesSpace("nas");
    const cloud = await aFilesSpace("cloud");
    const { folderId } = await kept.make(nas.place, "Release radar", TOOL);
    await kept.write(folderId, "deep/a.md", bytes("a"), null, TOOL);
    const file = await kept.entry(folderId, "deep/a.md");

    const moved = await kept.moveWhole(
      {
        folderId,
        toFilesSpaceId: cloud.place.filesSpaceId,
        toFolderId: cloud.place.folderId,
        landing: () => Promise.resolve(),
        signal: new AbortController().signal,
      },
      TOOL,
    );

    expect(moved).toMatchObject({ state: "moved", leftBehind: null });
    expect(await readdir(join(nas.root, "tools"))).toEqual([]);
    expect(await readFile(join(cloud.root, "tools/Release radar/deep/a.md"), "utf8")).toBe("a");
    expect((await kept.entry(folderId, "deep/a.md"))?.entryId).toBe(file?.entryId);

    await rename(join(cloud.root, "tools/Release radar"), join(cloud.root, "tools/Moved"));
    const at = (path: string) => ({ filesSpaceId: cloud.place.filesSpaceId, path });
    expect(
      await kept.settleMove(folderId, at("tools/Release radar"), at("tools/Moved"), TOOL),
    ).toMatchObject({ state: "moved", folder: { path: "tools/Moved" }, leftBehind: null });
    const read = await kept.read(folderId, "deep/a.md", WHOLE);
    expect(new TextDecoder().decode(read?.bytes)).toBe("a");
    expect((await kept.entry(folderId, "deep/a.md"))?.entryId).toBe(file?.entryId);
  });
});
