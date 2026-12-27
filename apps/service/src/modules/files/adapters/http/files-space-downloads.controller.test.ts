import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import {
  filesSpaceBinItemSchema,
  filesSpaceFolderPageSchema,
  filesSpaceSchema,
  type FilesSpace,
} from "@the-office/contracts";
import yauzl from "yauzl";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { SANDBOXED_HTML_CONTENT_SECURITY_POLICY } from "../../../../platform/http/sandboxed-html.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { EngineModule, ScriptedEngine, ScriptedEngineModule } from "../../../engine/index.js";
import { FilesModule } from "../../files.module.js";
import type { FileKind } from "../../ports/file-kinds.js";
import { FileKindsForTests } from "../../ports/files-ports.fixtures.js";
import { ProjectFolders } from "../../ports/project-folders.js";
import { ProjectNamesForTests } from "../../ports/project-spaces.fixtures.js";
import { SessionPeople } from "../../ports/session-people.js";
import {
  AttachmentContentsForTests,
  RoleAuthoritiesForTests,
  WorkPlacesForTests,
  WorkWorktreesForTests,
} from "../../ports/work-places.fixtures.js";

@Injectable()
class NoProjectFolders extends ProjectFolders {
  list(): Promise<readonly { readonly name: string; readonly path: string }[]> {
    return Promise.resolve([]);
  }
}

@Injectable()
class JudgedFileKinds extends FileKindsForTests {
  override judge(name: string, firstBytes: Uint8Array, whole: boolean): FileKind {
    if (name.endsWith(".html")) return { mediaType: "text/html", text: true };
    return super.judge(name, firstBytes, whole);
  }
}

@Injectable()
class NobodyInSessions extends SessionPeople {
  personInSession(): Promise<undefined> {
    return Promise.resolve(undefined);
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

@Module({
  providers: [
    NoProjectFolders,
    JudgedFileKinds,
    NobodyInSessions,
    ProjectNamesForTests,
    WorkPlacesForTests,
    WorkWorktreesForTests,
    AttachmentContentsForTests,
    RoleAuthoritiesForTests,
  ],
  exports: [
    NoProjectFolders,
    JudgedFileKinds,
    NobodyInSessions,
    ProjectNamesForTests,
    WorkPlacesForTests,
    WorkWorktreesForTests,
    AttachmentContentsForTests,
    RoleAuthoritiesForTests,
  ],
})
class FilesPortsForTests {}

let app: INestApplication;
let url: string;
let officeData: string;

beforeEach(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-files-downloads-"));
  ({ app, url } = await startTestApplication({
    database: true,
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(officeData),
      FilesModule.register({
        imports: [FilesPortsForTests],
        projectFolders: NoProjectFolders,
        projectNames: ProjectNamesForTests,
        fileKinds: JudgedFileKinds,
        sessionPeople: NobodyInSessions,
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
});

afterEach(async () => {
  await app.close();
  await rm(officeData, { recursive: true, force: true });
});

/**
 * A local-disk Files space holding `notes.txt`, `page.html` and `guides/setup.md`, with their entry
 * ids.
 */
async function filled(): Promise<{ filesSpace: FilesSpace; ids: Record<string, string> }> {
  const response = await fetch(`${url}/api/files-spaces`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `Docs ${randomUUID()}`,
      storage: { kind: "local-disk", folder: null },
    }),
  });
  const filesSpace = filesSpaceSchema.parse(await response.json());
  const folder = join(officeData, "files", filesSpace.id);
  await mkdir(join(folder, "guides"), { recursive: true });
  await writeFile(join(folder, "notes.txt"), "0123456789");
  await writeFile(join(folder, "page.html"), "<p>Hello</p>");
  await writeFile(join(folder, "guides", "setup.md"), "# Setup");
  const root = filesSpaceFolderPageSchema.parse(
    await (await fetch(`${url}/api/files-spaces/${filesSpace.id}/folders/root`)).json(),
  );
  const ids = Object.fromEntries(root.entries.map(({ name, id }) => [name, id]));
  return { filesSpace, ids };
}

function zipEntries(zip: Buffer): Promise<string[]> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(zip, { lazyEntries: true }, (error, file) => {
      if (error) return reject(error);
      const names: string[] = [];
      file.on("entry", (entry: yauzl.Entry) => {
        names.push(entry.fileName);
        file.readEntry();
      });
      file.on("end", () => {
        resolve(names);
      });
      file.on("error", reject);
      file.readEntry();
    });
  });
}

describe("downloads over HTTP", () => {
  it("sends a text file whole as plain text, and one range as 206", async () => {
    const { filesSpace, ids } = await filled();
    const address = `${url}/api/files-spaces/${filesSpace.id}/entries/${ids["notes.txt"]}/content`;

    const whole = await fetch(address);
    const part = await fetch(address, { headers: { Range: "bytes=2-4" } });

    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(whole.headers.get("content-length")).toBe("10");
    expect(await whole.text()).toBe("0123456789");
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(part.headers.get("content-length")).toBe("3");
    expect(await part.text()).toBe("234");
  });

  it("sends an HTML file as HTML under the sandboxing policy, and only a text file without it", async () => {
    const { filesSpace, ids } = await filled();
    const contentOf = (name: string) =>
      fetch(`${url}/api/files-spaces/${filesSpace.id}/entries/${ids[name]}/content`);

    const html = await contentOf("page.html");
    const text = await contentOf("notes.txt");

    expect(html.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(html.headers.get("content-security-policy")).toBe(
      SANDBOXED_HTML_CONTENT_SECURITY_POLICY,
    );
    expect(html.headers.get("connection-allowlist")).toBe("(response-origin)");
    expect(await html.text()).toBe("<p>Hello</p>");
    expect(text.headers.get("content-security-policy")).not.toBe(
      SANDBOXED_HTML_CONTENT_SECURITY_POLICY,
    );
  });

  it("answers 416 with the size for a range past the end", async () => {
    const { filesSpace, ids } = await filled();

    const response = await fetch(
      `${url}/api/files-spaces/${filesSpace.id}/entries/${ids["notes.txt"]}/content`,
      { headers: { Range: "bytes=50-" } },
    );

    expect(response.status).toBe(416);
    expect(response.headers.get("content-range")).toBe("bytes */10");
  });

  it("sends a folder and a file as one zip", async () => {
    const { filesSpace, ids } = await filled();

    const response = await fetch(
      `${url}/api/files-spaces/${filesSpace.id}/zip?entries=${ids["guides"]},${ids["notes.txt"]}`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toContain(".zip");
    expect((await zipEntries(Buffer.from(await response.arrayBuffer()))).toSorted()).toEqual([
      "guides/setup.md",
      "notes.txt",
    ]);
  });

  it("sends a file in the bin as its content is sent, typed by its bytes, and refuses a folder", async () => {
    const { filesSpace, ids } = await filled();
    const binned = new Map<string, string>();
    for (const name of ["notes.txt", "page.html", "guides"]) {
      const response = await fetch(`${url}/api/files-spaces/${filesSpace.id}/bin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: ids[name] }),
      });
      expect(response.status).toBe(201);
      binned.set(name, filesSpaceBinItemSchema.parse(await response.json()).id);
    }
    const contentOf = (binItemId: string | undefined, headers: Record<string, string> = {}) =>
      fetch(`${url}/api/files-spaces/${filesSpace.id}/bin/${binItemId}/content`, { headers });

    const text = await contentOf(binned.get("notes.txt"));
    const part = await contentOf(binned.get("notes.txt"), { Range: "bytes=2-4" });
    const html = await contentOf(binned.get("page.html"));
    const folder = await contentOf(binned.get("guides"));
    const missing = await contentOf(randomUUID());

    expect(text.status).toBe(200);
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(text.headers.get("content-length")).toBe("10");
    expect(await text.text()).toBe("0123456789");
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(await part.text()).toBe("234");
    expect(html.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(html.headers.get("content-security-policy")).toBe(
      SANDBOXED_HTML_CONTENT_SECURITY_POLICY,
    );
    expect(folder.status).toBe(422);
    expect(missing.status).toBe(404);
  });

  it("answers 400 for no entries and 404 for an entry there isn't", async () => {
    const { filesSpace } = await filled();

    const none = await fetch(`${url}/api/files-spaces/${filesSpace.id}/zip`);
    const missing = await fetch(
      `${url}/api/files-spaces/${filesSpace.id}/zip?entries=${randomUUID()}`,
    );

    expect(none.status).toBe(400);
    expect(missing.status).toBe(404);
  });
});
